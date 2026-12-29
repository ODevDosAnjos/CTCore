# backend

API do ctcore: Java 21, Spring Boot 3, Maven, Flyway e PostgreSQL com row-level security. A API REST fica em `/api/v1` e segue o OpenAPI de `../docs/`.

## Requisitos

- Java 21. O Maven vem junto pelo wrapper (`./mvnw`; no Windows, `mvnw.cmd`).
- Docker ativo: os testes de integração (`*IT`) sobem um PostgreSQL 16 com Testcontainers, e rodar a aplicação usa o banco do `../infra/`.

## Comandos

Todos a partir da raiz do repositório.

| O que | Comando |
| --- | --- |
| Compilar | `./backend/mvnw -f backend/pom.xml compile` |
| Testes rápidos (`*Test`, sem Docker) | `./backend/mvnw -f backend/pom.xml test` |
| Tudo: testes rápidos e de integração | `./backend/mvnw -f backend/pom.xml verify` |
| Cobertura (JaCoCo): relatório em `backend/target/site/jacoco/index.html`; o `verify` falha abaixo de 80% de linhas, ou de 100% nos pacotes `billing`, `payment`, `subscription`, `deactivation`, `isolation` e `payable` | `./backend/mvnw -f backend/pom.xml verify` |
| Rodar com o perfil `local` | `./backend/mvnw -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local`, depois dos passos 1 e 2 de "Sistema inteiro" (`docs/desenvolvimento/ambiente-local.md`) |

O perfil `local` desliga o redirecionamento para HTTPS, traz a chave de desenvolvimento das duas etapas, entrega os e-mails na caixa falsa e dispensa a conferência das variáveis; fora dele a aplicação exige HTTPS (confia em `X-Forwarded-Proto`). O endereço de quem acessa segue outra regra: `docs/operacao/ambientes.md`, "Endereço de quem acessa".

## Variáveis de ambiente

Os padrões servem ao ambiente local de `../infra/` (valores de desenvolvimento, não são segredo). Em qualquer outro ambiente, defina por variável de ambiente: fora do perfil `local`, `config/EnvironmentGuard` impede a subida com valor de desenvolvimento (`docs/operacao/ambientes.md`, "Variáveis obrigatórias").

| Variável | Padrão |
| --- | --- |
| `DB_HOST` | `localhost` |
| `POSTGRES_PORT` | `5432` |
| `POSTGRES_DB` | `ctcore` |
| `POSTGRES_USER` | `ctcore` |
| `POSTGRES_PASSWORD` | `ctcore_dev` |
| `DB_RUNTIME_USER` | `ctcore_app` |
| `DB_RUNTIME_PASSWORD` | `ctcore_app_dev` |
| `DB_MIGRATION_USER` | valor de `POSTGRES_USER` |
| `DB_MIGRATION_PASSWORD` | valor de `POSTGRES_PASSWORD` |
| `APP_BASE_URL` | `http://localhost:5173`; base dos links dos e-mails |
| `POSTAL_CODE_MODE` | `simulated`; aceita também `off` e `real` ("Conexões externas", abaixo) |
| `CTCORE_SEED` | vazio; ver `docs/operacao/homologacao.md` |
| `CTCORE_SEED_DIR` | `/app/seed`; ver `docs/operacao/homologacao.md` |
| `CTCORE_ENV` | vazio; ver `docs/operacao/homologacao.md` |
| `TRUSTED_PROXY_HOPS` | `0`; quantos proxies da hospedagem acrescentam endereço ao `X-Forwarded-For` (`docs/operacao/ambientes.md`) |
| `FRONT_PROXY_SECRET` | vazio; segredo que o front manda para a API reconhecer que a chamada passou por ele (`docs/operacao/ambientes.md`) |
| `TWO_FACTOR_ENCRYPTION_KEY` | sem padrão; só o perfil `local` traz uma chave fixa de desenvolvimento |
| `PAYMENT_LINK_KEY` | sem padrão; só o perfil `local` traz um valor fixo de desenvolvimento. Segredo do link de pagamento sem login, base64 de 32 bytes ou mais (`docs/operacao/ambientes.md`) |
| `MAILBOX_URL` | só no perfil `local`: `http://localhost:${MAILPIT_WEB_PORT:8025}`, a caixa de e-mail falsa; vazia, os e-mails ficam só na memória. Só aceita `localhost`, `127.0.0.1` ou `[::1]`; fora do perfil `local` é ignorada |
| `PLATFORM_SUGGESTIONS_EMAIL` | `sugestoes@ctcore.example`; caixa da equipe da plataforma que recebe as sugestões da gestão (issue 797) |
| `PLATFORM_SUPPORT_EMAIL` | `suporte@ctcore.example`; caixa do suporte da plataforma que recebe os chamados (issue 134) |
| `PLATFORM_OWNER_EMAIL` | vazio; sem Dono ativo, na subida a conta deste e-mail vira o primeiro Dono da plataforma (RN-PNL-11). A senha é definida em "Esqueci minha senha", que em produção depende do e-mail real (#176) |

Antes de iniciar a aplicação ou sua imagem, execute `bash infra/scripts/prepare-runtime-db.sh` da raiz, com PostgreSQL do compose ativo. Precisa rodar antes da primeira migração. Funciona com volumes existentes, sem apagá-los, e rodar de novo não muda permissão nenhuma. Cria runtime sem superusuário/BYPASSRLS, propriedade ou associação administrativa, e só define as permissões padrão das tabelas novas; o resto é das migrações, que revogam de quem já tem permissão (`RuntimeRoleIT`). Ao personalizar credenciais, exporte as variáveis para o script e o Java; este não carrega `infra/.env`. Para a imagem, passe as mesmas variáveis com `docker run -e`. O seed continua administrativo e idempotente. Os volumes do compose (`ctcore_postgres-data`, `ctcore_storage-data`) são compartilhados por todo clone com o nome de projeto `ctcore`: em clones e provas use `docker compose -p <outro-nome>` antes de qualquer `down -v` (ver `docs/desenvolvimento/ambiente-local.md`).

`isolation/OrganizationPrincipal` é o contrato de quem está autenticado: organização, unidade selecionada e unidades autorizadas são verificadas pelo servidor. Headers não concedem escopo. Recursos autenticados em `/api/v1/` sem esse principal recebem 403; infraestrutura pública permanece disponível. `OrganizationContext` dura a requisição; `OrganizationTransactions` usa contexto local à transação e impede troca dentro dela. Sem escopo, leituras ficam vazias e escritas são negadas.

## Teste-modelo de isolamento e permissão (RNF-05, RNF-31)

Toda rota nova tem teste de isolamento entre organizações e entre perfis. Siga um `*IsolationIT` do mesmo módulo; exemplo: `payable/PayableIsolationIT`. A permissão é conferida no serviço com `Permissions.require(who, Permission.X, unidade)` e vem de `PermissionTable`. Para rodar só ele: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<Rota>IsolationIT -Djacoco.skip=true`.

O que provar:

- leitura cruzada: a organização A pede um id da B e recebe a mesma resposta de id inexistente, sem nenhum dado da B;
- alteração cruzada: A tenta alterar B, é negada e B fica como estava;
- anônimo recebe 401 e quem não tem organização recebe 403, sem efeito;
- perfil negado recebe 403 e nada é gravado; perfil permitido grava só na própria organização;
- ids e cabeçalhos forjados (`organizationId`, `X-Organization-Id`) não mudam o resultado.

`isolation/RouteIsolationModelIT` é uma base opcional que já traz esses cenários: estenda a classe, traga o controller com `@Import` e implemente os pontos de extensão (`PermissionRouteIT` é um exemplo).

## Padrões que todo item segue

- Migrações em `src/main/resources/db/migration` (`V<n>__nome.sql`); nunca editar uma migração já mergeada, corrigir em uma nova. `id uuid primary key default gen_random_uuid()`, datas em `timestamptz` (UTC), valores em centavos (`bigint`).
- Todo erro da API tem o corpo `{ code, message, changed, fields, traceId }` (`api/error`); mensagens em `messages.properties`.
- Tudo é protegido por padrão (`config/SecurityConfig`); senhas com Argon2id; sessão no cookie `SESSION` (o nome do contrato). Mudanças de dado exigem o token CSRF: toda resposta, mesmo um 401 sem sessão, garante o cookie `XSRF-TOKEN` (`config/SpaCsrfTokenRequestHandler`), e o SPA devolve o valor dele no cabeçalho `X-XSRF-TOKEN`.
- Contrato: `OpenApiContractTest` confere erros e páginas contra `docs/openapi.yaml`; `ContractRoutesTest` exige que toda rota de controller esteja sob `/api/v1` e em `paths`, com o mesmo método, e que o cookie e o cabeçalho de CSRF do contrato sejam os do servidor.
- Testes: `*Test` rodam no surefire; `*IT` (com Docker) rodam no failsafe, na fase `verify`.

## Contas e sessões (RN-ACE-01 a RN-ACE-20)

Pacote `identity`. Uma conta por pessoa (e-mail único sem diferenciar maiúsculas), vários vínculos (`account_link`) com organização e papel. A conta nasce do cadastro público da academia (`SignupActivation`), de convite (`InviteService`), da equipe da plataforma (`PlatformTeam`; o primeiro Dono, em `FirstOwnerBootstrap`) ou do provisionamento interno (`AccountService.provision`).

- **Rotas** em `/api/v1/auth` (lista em `docs/openapi.yaml`). Públicas: `login`, `login/two-factor`, pedido e uso de `password-reset`, consulta e aceite de `invitations`; a lista que vale é a de `config/SecurityConfig`. As rotas `/auth` não abrem o contexto de organização (`OrganizationScopeFilter`); cada uma usa a conta da sessão.
- **Sessão no servidor**: cookie `SESSION` (HttpOnly, Secure, SameSite=Lax, sem Max-Age) com valor aleatório; no banco (`account_session`) só o SHA-256. Vale 30 dias sem uso se todos os vínculos ativos são Aluno/Responsável e 12 horas nos demais casos; cada uso renova (gravação no máximo a cada minuto). A cadeia é sem estado (`SessionAuthenticationFilter` + `AccountPrincipal`); a organização do contexto vem do vínculo ativo, e sem vínculo ativo as rotas de organização dão 403.
- **Serviços usados pelas rotas de equipe, unidades e alunos**: `InviteService.invite/resend/cancel`, `LinkService.end`, `AccountService.deactivate/provision`. Desativar a conta e remover o último vínculo de gestão encerram todas as sessões; trocar a senha encerra as outras.
- **Códigos**: convite, link de nova senha e sessão usam 32 bytes aleatórios em base64url e só o hash fica no banco. Convite vale 7 dias, link de senha 1 hora, ambos de uso único.
- **Banco**: `account_link`, `account_link_unit` e `account_invite` têm RLS com três escopos (organização do contexto, conta `app.account_id`, código do convite `app.invite_code_hash`), abertos por `OrganizationTransactions` e `AccountTransactions`. Banco local que já aplicou uma V6 antiga precisa de `docker compose down -v`.
- **Propriedades**: `ctcore.security.login.max-failures` (5), `lockout` (15m), `ip-max-failures` (20); `ctcore.app.base-url` (base dos links dos e-mails). Lista de senhas conhecidas: `src/main/resources/passwords/common-passwords.txt`.
- **Testes**: `AuthRoutesIT`, `AuthIsolationIT`, `InviteIT`, `AccountIT` (precisam de Docker) e `PasswordPolicyTest`, `InviteRulesTest`, `LoginLockoutTest`.

## E-mail (RNF-14, RN-ACE-22)

Pacote `mail`. Todo e-mail passa por `EmailService.send(para, EmailTemplate, args...)`: grava em `email_message`, envia na hora pelo `EmailSender` e, se falhar, a linha fica `PENDING` com o erro (só o nome da exceção, sem endereço) e `EmailRetryJob` (a cada 30 s, com trava do agendador e `for update skip locked`) reenvia com espera crescente. Quem chama nunca recebe exceção do envio. A linha de uma organização só é lida e gravada no contexto dela (#1196): o `EmailService` o abre por mensagem, e o que percorre todas as organizações usa as funções da V138.

- **Estados**: `PENDING`, `SENT`, `FAILED` (esgotou as tentativas), `DISABLED` (conexão `email` desligada: nada é enviado nem contado como falha). `SENT` e `DISABLED` com mais de 30 dias são apagadas.
- **Texto**: apagado ao enviar; nos modelos com código (`INVITE`, `PASSWORD_RESET`) também na falha definitiva. `EmailService.requeue(id)` recoloca na fila uma `FAILED` que ainda tem texto; as demais lançam `IllegalStateException`. Convite perdido: reenviar o convite (gera código novo).
- **Alerta**: `WARN` a cada falha (id, modelo, tentativa), contador `ctcore.email.failures` e medidor `ctcore.email.queue.pending`.
- **Propriedades**: `ctcore.email.max-attempts` (5) e `ctcore.email.backoff` (`1m,5m,30m,2h`, espera após a 1ª, 2ª, 3ª e 4ª falha).
- **Novo modelo**: um valor em `EmailTemplate` (prefixo da chave e se leva código) e `<prefixo>.subject` / `<prefixo>.body` em `messages.properties`; `{0}`, `{1}`... são os argumentos de `send`.
- **Registro e categorias (#78)**: `EmailTemplate` declara a categoria: `ALWAYS` (sempre enviado) ou `ANNOUNCEMENT` (o aluno ou responsável desliga por organização em `PUT /api/v1/auth/email-preferences`). `EmailService.send(organizacao, para, modelo, args...)` grava `organization_id` e registra `SKIPPED` sem enviar (motivo em `last_error`: `OPT_OUT` ou `EMAIL_PROBLEM`, endereço "Com problema"). `EmailBounces.register(idDaMensagem)` marca a mensagem `BOUNCED` (nunca reenviada) e o endereço "Com problema"; o provedor real o chama na conexão real. `ChargeNoticeJob` (a cada 15 min) avisa uma vez cada cobrança em aberto a até 10 dias do vencimento (`charge.notified_at`); `PlanWrite.update` avisa o reajuste de valor. `SKIPPED` e `BOUNCED` antigos são apagados como `SENT`.
- **Lembretes de cobrança (#79)**: `ReminderJob` (a cada 15 min, com `SchedulerLock`) envia ao pagador os lembretes ligados da RN-COB-17, cada um no seu dia (colunas `reminder_*_enabled` e `reminder_*_days` de `unit_settings`; padrão 3 dias antes, no dia, 3 e 10 dias depois, todos ligados), a partir de `reminders_hour` na hora da unidade e só com `reminders_enabled`; o aviso de bloqueio (5 dias antes) é fixo, também por SMS quando nenhum e-mail de lembrete da cobrança foi aberto (`email_message.opened_at`, preenchido por `EmailOpens.register`, que o provedor real chama na conexão real; até lá o SMS sai sempre que há telefone, só na Caixa de saída) e no máximo 3 SMS por aluno e mês (`sms_log`). Cada lembrete fica em `charge_reminder` (histórico, sem endereço nem texto); `POST /api/v1/charges/reminders` é o envio manual e `GET /api/v1/charges/overdue` a lista de atrasados.
- **Novo acesso** (`identity/NewAccessNotifier`): login em aparelho (hash do `User-Agent`) ainda não visto na conta, e a conta já tinha outro, envia `NEW_ACCESS`. O primeiro aparelho não avisa. A cidade vem de `IpLocator`; até a conexão real o único é `NoIpLocator` ("local não identificado").
- **Testes**: `EmailServiceIT`, `NewAccessIT` (Docker) e `DeviceLabelTest`.

## Tarefas agendadas e recursos

**Agendador.** `@Scheduled` do Spring, com trava no PostgreSQL (ShedLock, tabela `shedlock`, relógio do banco): com vários servidores, só um executa cada tarefa por disparo. A trava expira sozinha (`lockAtMostFor`, padrão 10 min) se o servidor cair. Propriedade `ctcore.scheduler.enabled` (padrão `true`): em `false` não há agendamento nem trava (testes sem banco, ou servidor que não deve rodar tarefas).

**Rodada na partida (#890).** O plano gratuito dorme e perde o horário das tarefas diárias, então `DailyCatchUp` (pacote `scheduling`), ao subir o servidor (`ApplicationReadyEvent`), roda todas as tarefas de cron diário (a lista está na classe, e o `DailyCatchUpIT` reprova a que faltar) cuja data de última rodada em `daily_task_run`, no fuso da tarefa, é anterior a hoje. Usa a mesma trava do agendador (mesmo nome de trava), uma falha vai para o log e não registra a rodada (tenta de novo na próxima partida), e subir de novo no mesmo dia não repete. O agendador das horas marcadas não grava em `daily_task_run`, então uma partida depois do horário repete a tarefa uma vez, sem duplicar (cada tarefa é idempotente). Propriedade `ctcore.scheduler.catch-up-on-start` (padrão `true`; `false` no perfil de teste, onde o teste chama `run()` com `Clock` fixo); vale só com `ctcore.scheduler.enabled=true`. O seed `31-aulas.sql` apaga o registro da tarefa de aulas, então a partida seguinte ao seed gera as aulas das turmas do seed.

Criar uma tarefa com trava (o `name` é único por tarefa; use fuso explícito no cron):

```java
@Component
class DailyJob {
    @Scheduled(cron = "0 0 3 * * *", zone = "America/Sao_Paulo")
    @SchedulerLock(name = "daily-job", lockAtMostFor = "PT30M")
    void run() { /* ... */ }
}
```

O agendador usa um thread só: uma tarefa longa atrasa as outras. `spring.task.scheduling.pool.size` muda isso e hoje não está definida.

**Aulas da agenda (RN-AGE-01).** `LessonGenerationJob` (pacote `agenda`) roda às 03:00 UTC e mantém 8 semanas de aulas das turmas ativas, uma organização por vez. O seed não cria aulas: elas vêm da rodada na partida (`DailyCatchUp`, acima), do próximo disparo das 03:00 UTC ou da hora ao criar uma turma ou mudar os horários dela pela tela (`ClassScheduleChange`). `runOnce()` dispara a geração de todas as organizações ativas e é o que os testes usam (`LessonGenerationIT`); não há rota para chamá-lo. Ver `docs/desenvolvimento/dados-ficticios.md`, "Aulas na Agenda".

**Recursos por organização** (`features/FeatureFlags`, tabela `organization_feature`). Sem linha, o recurso está desligado (RN-PNL-07). Cada recurso tem uma constante de chave (`[a-z][a-z0-9-]*`, até 64) no item que o cria; não há cache, a mudança vale na próxima consulta.

```java
static final String ONLINE_PAYMENT = "online-payment";

if (featureFlags.isEnabled(organizationId, ONLINE_PAYMENT)) { /* ... */ }
featureFlags.setEnabled(organizationId, ONLINE_PAYMENT, true); // só a rota do Dono, com auditoria
```

## Logs e monitoramento

**Formato e retenção (RNF-11).** Os logs saem em JSON (formato `logstash` do Spring Boot), uma linha por evento, no console e no arquivo `logs/ctcore.log` (pasta pela variável `LOG_DIR`; ignorada pelo git). O arquivo gira todo dia (`ctcore-AAAA-MM-DD.N.log.gz`) e guarda 30 dias. Nos ambientes publicados o disco do container é apagado a cada deploy ou reinício, então lá vale o log do console guardado pelo painel da hospedagem, até o lançamento (RNF-11, #962). Cada linha traz `@timestamp`, `level`, `logger_name`, `message` e `traceId`, o mesmo do cabeçalho `X-Trace-Id` e do corpo do erro. Para ler no terminal: `jq . logs/ctcore.log`. O **código de rastreio** que o usuário vê na tela (RNF-61) são os 8 primeiros caracteres do `traceId`: `grep <código> logs/ctcore.log` acha a requisição. A tela que quebra no front é registrada por `POST /api/v1/client-errors` (rota e classe do erro, sem texto livre).

**Dado sensível nunca vai para o log.** `logging/SensitiveDataMasker` troca por `[REDACTED]`, na mensagem, nos argumentos, no MDC e na pilha de exceção: senha, token (`token=`, `Bearer ...`), CPF completo e número de cartão. A aplicação também nunca loga cabeçalhos, corpo nem query string de requisição. Ao logar um dado novo e sensível, acrescente a regra em `SensitiveDataMasker` e o teste em `SensitiveDataMaskerTest`.

**Saúde e métricas.** Ficam na porta de gestão (`MANAGEMENT_PORT`, padrão `8081`), fora de `/api/v1` e do OpenAPI; essa porta não deve ser publicada para a internet. Só estas rotas existem; as demais do Actuator respondem 404.

| Rota | O que dá |
| --- | --- |
| `/actuator/health` | saúde da aplicação, sem detalhes |
| `/actuator/health/liveness` | processo vivo |
| `/actuator/health/readiness` | pronta para atender (inclui o banco; 503 se cair) |
| `/actuator/prometheus` | métricas em formato Prometheus: `http_server_requests_seconds_*` (erros por `status`, lentidão por `_bucket`), JVM e pool de conexões |

**Métricas de negócio** (`monitoring/OperationalMetrics`). Injete o bean e chame: `emailQueue(long pendentes)` informa a fila de e-mail (`ctcore_email_queue_pending`); `webhookFailed()` conta cada aviso do provedor de pagamento que falhou ao ser processado, inclusive o de cadastro (`ctcore_webhook_failures_total`; quem chama é `payment/PaymentNotices`). Nunca ponha dado pessoal em nome ou rótulo de métrica.

## Auditoria (RN-AUD-01 a RN-AUD-03)

`audit/AuditService.record(AuditEntry)` é o único caminho de gravação de `audit_log`. Toda operação que altera dado chama o serviço **dentro da mesma transação** (`OrganizationTransactions.execute`): se a operação desfaz, o registro desfaz; sem transação aberta o serviço lança erro. A organização vem de `OrganizationContext` (nunca de parâmetro); só autor `PLATFORM_SUPPORT` ou `PLATFORM_OWNER` grava sem organização.

```java
audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, accountId, "ADMIN"),
        "student.update", "student", id, unitId, before, after, motivo, ip));
```

Passe o objeto inteiro em `before`/`after`: o serviço guarda só os campos alterados (criação: só `after`; exclusão: só `before`) e remove chaves de senha, token, segredo, chave de API e cartão em qualquer nível (`AuditSanitizer`; chave nova e sensível exige acrescentar a regra e o teste). A tabela é só de inclusão (gatilho recusa update, delete e truncate, também para o usuário de migração) e tem row-level security. O log técnico traz só ação, entidade e id.

## Arquivos por organização (RN-ORG-03)

Para guardar ou entregar um arquivo, injete `storage/FileStorage` e chame `put(nome, bytes, contentType)`, `readUrl(nome)` (URL assinada que expira em 5 minutos) ou `delete(nome)`. A organização vem só do `OrganizationContext`; o objeto fica em `org/<organizationId>/<nome>`. O nome é relativo à pasta (sem `/`, `\`, `..`, controle; até 200 caracteres) e arquivo vazio ou acima de 5 MB é recusado. Outra organização não encontra o arquivo (`FileStorage.NotFound`) e, sem organização no contexto, tudo é negado. Não há URL pública permanente: guarde só o nome e gere a URL a cada leitura.

| Propriedade (`ctcore.storage.*`) | Variável | Padrão (compose) |
| --- | --- | --- |
| `endpoint` | `STORAGE_ENDPOINT` | `http://localhost:${STORAGE_PORT:8333}` |
| `bucket` | `STORAGE_BUCKET` | `ctcore` |
| `region` | `STORAGE_REGION` | `us-east-1` |
| `access-key` / `secret-key` | `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` | `dev` / `dev-secret` (fictícios; credenciais em `infra/storage/s3.json`) |
| `url-expiry` | `STORAGE_URL_EXPIRY` | `5m` |

O bucket é criado ao subir; se o armazenamento estiver fora do ar, a aplicação sobe e registra um aviso.

## Conexões externas (portas e versões simuladas)

Cada conexão externa é uma interface em `br.com.ctcore.integration`; nenhuma regra cita fornecedor (RNF-39). Todas têm a versão simulada e a desligada; só o CEP tem adaptador real (`POSTAL_CODE_MODE=real`). Os demais adaptadores reais (únicos que podem citar fornecedor, em `integration/real/`) vêm nas issues de conexão real (etiqueta `entrega 2 · conexões`).

| Porta | Simulada | Desligada (`isEnabled()` falso) |
| --- | --- | --- |
| `PaymentGateway` | link de pagamento e pagamentos em memória; link idempotente pela referência | operações lançam `IllegalStateException`: consulte `isEnabled()` antes |
| `EmailSender`, `SmsSender`, `PushSender` | grava na Caixa de saída, devolve `SENT`; no perfil `local`, o e-mail vai também para a caixa falsa (`LocalMailboxEmailSender`) e, com ela parada, espera na fila | devolve `NOT_SENT`, nada é gravado |
| `ChallengeVerifier` | sempre aprova | aprova |
| `MapLocator` | coordenadas fixas para alguns CEPs, vazio para os demais | vazio |
| `PostalCodeLookup` | endereço fixo para alguns CEPs, vazio para os demais; a real consulta o serviço de CEP e, em falha ou após 3 s, devolve vazio | vazio |
| `UsageMetrics` | não envia nada | não faz nada |

**Configuração.** Uma chave por conexão, `ctcore.integrations.<conexão>.mode` (ou a variável de ambiente `CTCORE_INTEGRATIONS_<CONEXÃO>_MODE`), com `simulated` (padrão) ou `off`; o CEP aceita também `real` e tem a variável `POSTAL_CODE_MODE`:

`ctcore.integrations.payment.mode`, `.email.mode`, `.sms.mode`, `.push.mode`, `.challenge.mode`, `.map.mode`, `.metrics.mode`, `.postal-code.mode`.

`real` só é aceito em `postal-code`; nas demais, ele e qualquer outro valor derrubam a subida com mensagem que cita a chave e os valores aceitos; não há troca silenciosa para a simulada. Quem usa uma conexão consulta `isEnabled()` e segue o "Sem esta conexão" da própria funcionalidade.

**Caixa de saída** (`Outbox`). Guarda e-mail, SMS e push simulados (tipo, destinatário, assunto ou texto, data/hora do `Clock`; o SMS traz o código de confirmação). Em memória: some no reinício, não é compartilhada entre instâncias, guarda no máximo 1000 mensagens (as mais antigas saem) e só é preenchida no modo simulado. O log registra só tipo e id, nunca o texto.

**Simulador de pagamento.** `createCheckout(conta, referência, centavos, meios, validade)` cria o link da página de pagamento e é idempotente pela referência: a mesma devolve o mesmo link; com outro valor ou outra conta, lança `IllegalArgumentException`. O pagamento nasce quando alguém paga o link na página simulada, já `APPROVED`, `REFUSED` ou `PENDING`; link cancelado ou vencido, ou meio que ele não oferece, lança `IllegalStateException`.

Estados do pagamento: `PENDING`, `APPROVED`, `REFUSED`, `EXPIRED`, `REFUNDED`, `DISPUTED`, `CHARGED_BACK`. `approve`, `refuse` e `expire` saem de `PENDING`; `refund` e `dispute` saem de `APPROVED`; `resolveDispute` sai de `DISPUTED` e leva a `CHARGED_BACK` (quem pagou ganhou) ou de volta a `APPROVED`. Outra transição lança `IllegalStateException` sem mudar o estado; pagamento inexistente lança `NoSuchElementException`. `resendNotice` devolve o pagamento como está, sem alterá-lo.

## Imagem Docker

`docker build -f backend/Dockerfile -t ctcore-backend .`, na raiz do repositório (Dockerfile multi-stage, jar sem testes, JRE 21, usuário sem privilégio). Sobe só com variáveis de ambiente; o comando está em `docs/operacao/imagens-e-publicacao.md`, e o papel do banco vem antes. A API fica em `8080`; `/actuator/health` e `/actuator/health/readiness` ficam na porta de gestão `8081` (D8), que não deve ser publicada para a internet. O CI constrói esta imagem no job `image-backend`, quando a etapa `backend` roda. Publicação: `docs/operacao/imagens-e-publicacao.md`.

### Chave das duas etapas

`TWO_FACTOR_ENCRYPTION_KEY` é a chave AES-256 (base64 de 32 bytes, ex.: `openssl rand -base64 32`) que criptografa o segredo das duas etapas. Fora do perfil `local` a aplicação não sobe sem ela. Perder ou trocar a chave invalida todos os segredos guardados: as contas com duas etapas deixam de conseguir o segundo passo e precisam do desbloqueio do suporte. Guarde-a como as demais credenciais.
