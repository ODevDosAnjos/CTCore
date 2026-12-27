# 1196 — Técnica: isolamento e entradas inválidas (tabelas sem RLS e erros 500)

Origem: issue #1196 (épico #1170, chave G7; achados ISO-02, 03, 04, 06, COB-08, CTR-03, CTR-05, PAG-06, DOCS-12). Branch `item/1196-isolamento-rls-entradas-invalidas`, sobre `origin/epico/1170-correcoes`.
Tempos: especificar não medido · construir 50, com a espera da fila de testes · verificar 10 (regressão contada na construção) · entregar 3

> **Muda o visível, em dois pontos:**
> - **D3:** data antes de 01/01/1900 ou depois de 31/12/2199 passa a dar erro no campo, em todas as telas e rotas que recebem data.
> - **D6:** quem está com sessão aberta passa a abrir as rotas públicas (recibo, cadastro, documentos) mesmo com a organização suspensa, com as duas etapas por ativar ou sendo da plataforma. Sem sessão já podia. O resto continua barrado.

**Tamanho:** cabe num PR, em 3 etapas (um commit cada): **1** e-mails e RLS, **2** datas e lembretes, **3** o resto. Cerca de 30 arquivos de produção, a maioria com uma linha.
**Migração:** `V138__email_message_strict_scope.sql` (só `email_message`). A V137 é da #1190.
**Telas que este item pode mudar:** nenhuma.

Caminhos Java relativos a `backend/src/main/java/br/com/ctcore/`; testes, a `backend/src/test/java/br/com/ctcore/`.

## 1. Objetivo

- Sem organização definida, o banco não mostra nem deixa apagar e-mail de organização nenhuma, e nenhum e-mail deixa de sair por isso.
- Data absurda é recusada na entrada, num ponto só, e um dado ruim numa organização não para os lembretes das outras.
- Entrada inválida responde 4xx com o campo; rota pública funciona com qualquer sessão.
- Tarefa diária nova não fica fora da rodada na partida sem um teste reclamar.

Fora do escopo:
- RLS em `suggestion` (D2: exceção que a especificação já abre; ganha teste que a limita);
- teto por campo, como "vencimento até 5 anos" (D3);
- leitura por organização fora do `try` nas outras tarefas: `ChargeNoticeJob`, `ChargeGenerationJob`, `AnnouncementSendJob` (#1190), `PayableGenerationJob`, `PaymentReconciliation`, `InvoicePayments.reconcile`, `PlatformNoticeMail`, `Prices`. Nenhuma faz conta com data que uma entrada possa estragar;
- a planilha de importação (ainda não lê datas; quando ler, usa `Dates`).

## 2. Requisitos

- **R1.** `email_message`: linha com organização só é lida, alterada, apagada ou gravada no contexto dela. Linha sem organização (e-mail de conta) segue visível.
- **R2.** Envio na hora, reenvio, limpeza, devolução, abertura, medidor da fila, histórico, comunicado, recibo, lembrete e anonimização continuam funcionando.
- **R3.** `suggestion` fica sem RLS por exceção escrita, e um teste reprova qualquer outra tabela com `organization_id` sem RLS.
- **R4.** Toda data recebida fica entre 01/01/1900 e 31/12/2199; fora disso, erro no campo.
- **R5.** Falha ao procurar os lembretes de uma organização vai ao log e não para as seguintes.
- **R6.** Imagem com mais pixels que o máximo da regra é recusada sem decodificar.
- **R7.** Pedido de envio ilegível ou sem o arquivo: 400 no campo. Id nulo em `chargeIds`: 422 no campo (D5).
- **R8.** `/api/v1/public/` ignora a sessão nos quatro filtros.
- **R9.** `signup-daily` e `student-retention-access` entram na rodada na partida, e um teste cobra toda tarefa de cron diário.

## 3. Critérios de aceite

**[falha hoje]** marca o que o código atual reprova.

- **CA1 [falha hoje].** Dadas linhas de A, de B e uma sem organização, quando o papel da aplicação consulta sem contexto, então vê só a sem organização; `delete` sem contexto não apaga as de A e B; `insert` com a organização A sem contexto é recusado.
- **CA2.** No contexto de A: vê as de A e a sem organização; `update` e `delete` nas de B atingem 0 linhas; `insert` em nome de B é recusado.
- **CA3.** Dadas mensagens `PENDING` vencidas de A, de B e de conta, quando o reenvio roda uma vez, então as três ficam `SENT`. Se a gravação de uma falha, as outras saem.
- **CA4.** Limpeza: some a de organização com mais de 12 meses e a de conta com mais de 30 dias; ficam as mais novas e as `PENDING`.
- **CA5.** Envio fora de transação (recibo, convite, transferência, maioridade, desligamento de responsável) grava a organização e fica `SENT`; `POST` da baixa com recibo responde "enviado", não "falhou".
- **CA6 [falha hoje].** Dadas uma `PENDING` em A e uma em B, quando um envio acontece dentro da transação de A, então o medidor `ctcore.email.queue.pending` marca as duas. (Hoje marca só as de A até a rodada seguinte.)
- **CA7.** Devolução e abertura, chamadas só com o id e sem contexto, atualizam a mensagem da organização.
- **CA8.** As funções novas funcionam com dono sem superusuário e sem `BYPASSRLS`.
- **CA9.** Catálogo: as tabelas com `organization_id` sem RLS ativa **e forçada** são exatamente `signup` e `suggestion` (e `admin_seat_log`, que tem RLS ativa sem forçar, ver Construção); nenhuma política libera linha quando o contexto está vazio.
- **CA10 [falha hoje].** `+999999999-12-31` responde 400 (422 onde a rota já usa 422), com o campo e sem gravar, em: cobrança avulsa, renegociação, conta a pagar, evento, aula, dia sem aula, benefício e nascimento.
- **CA11 [falha hoje].** `0001-01-01` em conta a pagar: erro em `dueOn`. **CA12.** Nascimento em `1900-01-01` e graduação antiga são aceitos.
- **CA13 [falha hoje].** Com uma cobrança `due_on = 'infinity'` em A (gravada direto no banco) e uma que vence em 3 dias em B, `ReminderJob.runOnce()` não lança, envia o de B e registra a falha de A só com a classe do erro.
- **CA14 [falha hoje].** PNG de 10000 x 10000: a logo responde "precisa ter 512 x 512" e a foto da unidade responde a proporção, **sem decodificar**.
- **CA15 [falha hoje].** Nome de arquivo com byte nulo, no servidor real: 400 em `file`. `POST /imports/files` sem o arquivo: 400 em `file`.
- **CA16 [falha hoje].** `{"chargeIds":["<uuid>", null]}` em `POST /portal/payments`: 422 em `chargeIds`.
- **CA17 [falha hoje].** Recibo público e `/public/signup/options` dão 200 com: conta da plataforma; conta que ainda deve ativar as duas etapas; Coordenador de organização suspensa.
- **CA18 [falha hoje].** Toda `@Scheduled` de cron diário está em `DailyCatchUp`, com o nome da trava e o fuso iguais.

## 4. Plano técnico

### 4.1 `email_message` (ISO-02) — etapa 1

**Causa.** `V122__email_history.sql:11-14`: a política libera tudo com o contexto vazio, porque reenvio, limpeza e devolução leem todas as organizações.

**Por que a troca só da política quebraria em silêncio.** O contexto só existe **dentro** de `OrganizationTransactions`, mesmo numa requisição de organização. Vários envios acontecem depois do commit. Sem adaptar o código, o `insert` falharia, o `attempt` acharia 0 linhas (mensagem parada) e o recibo diria "falhou".

**Quem lê e grava hoje:**

| Uso | Contexto em que roda | O que fazer |
| --- | --- | --- |
| `EmailService.insert` (:123), `attempt` (:136, :154, :160) | misto: dentro da transação (lembrete, aviso de cobrança, comunicado, e-mails do início guiado) ou depois do commit, sem contexto (recibo, recusa, convite, transferência, maioridade, desligamento de responsável e outros) | abrir o contexto da organização da mensagem |
| `EmailService.requeue` (:171) | só o id, sem contexto; hoje só teste chama | achar a organização pelo id |
| `EmailService.refreshQueue` (:181) | qualquer um | função que conta tudo |
| `EmailRetryJob` (:48, :52) | sem contexto, todas as organizações | funções e contexto por mensagem |
| `ReceiptMailer.send` (:42) | **sem contexto**, depois do commit | ler pelo `EmailService` |
| `EmailBounces.register` (:24), `EmailOpens.register` (:22) | só o id; o provedor chamará na conexão real | achar a organização pelo id |
| `ReminderSender` (:82), `ChargeNoticeJob` (:98), `BlockWarningSms` (:38), `AnnouncementSender` (:59) | já dentro da transação da organização | nada |
| `EmailHistory` (:123, :134), `StudentAnonymization` (:151, LGPD) | já dentro, com filtro por organização | nada |
| `platform_health` (V96:69, painel da plataforma) | função `security definer` | nada; a política do dono (abaixo) a mantém |
| Seeds e `seed.sh` | papel administrativo, sem `FORCE` durante a carga | nada |

E-mails de conta e da plataforma (`send(para, ...)`: senha, novo acesso, cadastro, equipe, sugestão) gravam organização nula e não mudam.

**Migração** `V138__email_message_strict_scope.sql`:

```sql
drop policy organization_scope on email_message;
create policy organization_scope on email_message
    using (organization_id is null or organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id is null or organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
-- The functions below (and platform_health) run as the owner; FORCE also binds an owner without BYPASSRLS.
create policy owner_functions on email_message to current_user using (true) with check (true);

create function email_message_organization(p_id uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp
as $$ select organization_id from email_message where id = p_id $$;

create function email_messages_due(p_now timestamptz, p_limit integer) returns table (id uuid, organization_id uuid)
language sql stable security definer set search_path = public, pg_temp
as $$ select m.id, m.organization_id from email_message m where m.status = 'PENDING' and m.next_attempt_at <= p_now
      order by m.next_attempt_at limit p_limit $$;

create function email_queue_pending() returns bigint
language sql stable security definer set search_path = public, pg_temp
as $$ select count(*) from email_message where status = 'PENDING' $$;

create function purge_email_messages(p_account timestamptz, p_organization timestamptz) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp
as $$ declare n integer; begin
    delete from email_message where status <> 'PENDING'
        and created_at < case when organization_id is null then p_account else p_organization end;
    get diagnostics n = row_count; return n;
end $$;
```

Depois, `revoke all ... from public` e `grant execute` nas quatro, com o laço de papéis da V126 (:14-25). Cabeçalho com o "Revert (manual)". Nenhum dado a corrigir. As funções devolvem só id, organização e contagem: nunca endereço nem texto.

A política `owner_functions` é o que evita a falha silenciosa: num banco cujo dono não tem `BYPASSRLS`, sem ela as funções devolveriam zero e o reenvio pararia sem erro. O papel da aplicação não é dono nem membro do dono (`prepare-runtime-db.sh` confere), então ela não o alcança.

**`mail/EmailService.java`:**
- `private <T> T inScope(UUID org, Supplier<T> work)`: `org == null ? work.get() : transactions.provision(org, work)`. Com organização nula não abre nada, e o construtor sem `transactions` dos testes segue válido.
- `insert`: o `insert` vai em `inScope(organizationId, ...)`; depois chama `attempt(id, organizationId)`.
- `public attempt(UUID id)` passa a buscar a organização com `email_message_organization(:id)` e chama `private attempt(UUID id, UUID org)`. Nesta, o `select` e cada `update` vão em `inScope` **separados**. O envio fica **fora**: sem transação de fora, a conexão não fica presa durante o SMTP, como hoje.
- `requeue`: mesma busca, `update` em `inScope`.
- `refreshQueue`: `select email_queue_pending()`.
- novo `public String status(UUID org, UUID id)`, em `inScope`.

`provision` recusa trocar de organização dentro de uma transação ou de um contexto. Conferi os chamadores de `sendUnfiltered`, os únicos que não passavam por `provision`: `InviteService` (:106, :186, :271, :290, :372) e `:147` por `StudentGuardians:136` e `EnrollmentConclusion:297`, `CoordinationTransfer` (:77, :107), `OnboardingMailJob:97`, `MajorityNoticeJob:72` e `StudentGuardians:271`. Todos acabaram de abrir, ou ainda têm aberta, a mesma organização.

**`mail/EmailRetryJob.java`:** troca `PlatformTransactionManager` por `@Lazy OrganizationTransactions`. `runOnce`: lê `email_messages_due(:now, 50)` e, para cada linha, em `try/catch` próprio (log com id e classe do erro):
`transactions.provision(org, () -> { if (jdbc "select id from email_message where id = :id and status = 'PENDING' and next_attempt_at <= :now for update skip locked" achou) service.attempt(id); return null; })`.
`provision(null, ...)` serve às de conta. A trava por mensagem mantém "duas rodadas não enviam a mesma", e uma falha deixa de desfazer o lote já enviado. Depois, `purge_email_messages` e `refreshQueue`.

**`payment/ReceiptMailer.java:42`:** `String status = email.status(organizationId, id)`. O construtor não muda.

**`student/EmailBounces.java`, `mail/EmailOpens.java`:** recebem `@Lazy OrganizationTransactions`; buscam a organização e fazem o `update` em `provision(org, ...)` (`provision(null, ...)` se nula). Em `EmailBounces`, `problems.mark` continua depois, fora dessa transação.

**Descartado:** contexto especial "tarefa do sistema" (outro ramo que um esquecimento liga); percorrer organizações a cada 30 s (caro, e `active_organization_ids()` omite as sem unidade ativa, cujos e-mails nunca sairiam).

### 4.2 `suggestion` (ISO-02) — etapa 1, só teste e texto

A exceção é melhor aqui, por três motivos:
1. A especificação já a abre: RF-AJU-06 diz "fora do isolamento da organização, como as tabelas da plataforma". O achado diz que não abria; não procede.
2. O limite é de 10 **por conta** por dia, contado em todas as organizações (`Suggestions.java:88`). Com RLS, a contagem veria só a atual e o limite viraria 10 por organização, sem erro.
3. O painel lista, conta e altera sem contexto (`PlatformSuggestions.java:48, 55, 64, 67`). Seriam mais três funções para proteger uma tabela que duas classes leem.

O que a limita: o catálogo (CA9); um teste de fonte novo, em que só `Suggestions` e `PlatformSuggestions` podem citar a tabela em SQL; e os que já existem: `SuggestionIsolationIT` (CA6), `SuggestionIT` (CA8) e `PlatformSuggestionsIT` (CA6), este para as permissões por coluna.

### 4.3 Datas (COB-08, ISO-06) — etapa 2

**Causa.** `LocalDate.parse` aceita `+999999999-12-31`, e o driver grava `infinity`. Nenhuma rota tem teto.

**Por onde entra data.** São três caminhos, e nenhum outro:
1. **JSON tipado** (`LocalDate`, `OffsetDateTime` em corpo): contas a pagar, baixa (`Payments.Input.paidAt`), benefício, graduação (3), matrícula (nascimento, benefício, origem), cadastro, edição e cadastro rápido de aluno, novidades vistas, e na plataforma avisos, notas, cupons e preços. (A cortesia recebe dias, não data.)
2. **Texto convertido no serviço**: filtros por `MultiFilter` (alunos, cobranças, contas a pagar e o pagamento delas, comunicados, benefícios, graduações, pedidos, e-mails, auditoria, relatórios) e as conversões próprias listadas abaixo.
3. **Um parâmetro tipado**: `week` em `student/PortalStudentController.java:126`.

**Ponto único:** `api/Dates.java` (novo):

```java
public static final LocalDate MIN = LocalDate.of(1900, 1, 1), MAX = LocalDate.of(2199, 12, 31);
public static boolean accepts(LocalDate d)
public static LocalDate parse(String text)            // DateTimeParseException também fora do intervalo
public static OffsetDateTime parseDateTime(String text)
public static YearMonth parseMonth(String text)
```

Como `parse` lança a mesma exceção, os `catch` atuais já respondem com o campo e o código de cada rota (400 ou 422). Troca de uma linha em: `api/page/MultiFilter:31`, `payment/DailyReceipts:111`, `agenda/LessonWrite:88`, `agenda/Agenda:310`, `agenda/NoClassDays:97`, `agenda/AgendaEvents:103`, `communication/Announcements:98`, `communication/AnnouncementWrite:261, 270` e o `LocalDate::parse` de `aboutDate`, `billing/ChargeActions:255`, `billing/OneOffCharges:113`, `billing/MonthlyGeneration:242`, `payable/PayableSummaries:84`.

**JSON:** `api/DatesJson.java` (novo), com dois `@JsonComponent` aninhados que delegam a `LocalDateDeserializer.INSTANCE` e `InstantDeserializer.OFFSET_DATE_TIME` e conferem `accepts` (o segundo, por `toLocalDate()`). Fora do intervalo, lançam `DateOutOfRange extends InvalidFormatException`. Em `ApiExceptionHandler.malformed`, se a causa é `DateOutOfRange`, responde `VALIDATION_ERROR` (400) com o caminho do campo (`dueOn`, `modalities[0].benefit.validUntil`) e "data fora do intervalo aceito (1900 a 2199)". O resto continua `MALFORMED_REQUEST`. Escolhi `@JsonComponent` porque também vale nos testes de fatia web. A precedência dele sobre o módulo padrão de datas **não foi executada**: o CA10 de conta a pagar é a prova.

**`week`:** `if (week != null && !Dates.accepts(week)) throw new ApiValidationException("week", "data inválida")`.

**Trava:** `api/DatesSourceTest` lê `src/main/java` e reprova `(LocalDate|OffsetDateTime|YearMonth|Instant|LocalDateTime)(\.|::)parse` fora de `Dates`, salvo o que lê dado do próprio banco: `Agenda` (3), `LessonWrite` (1), `PlatformOrganizations` (2). Reprova também `@DateTimeFormat` fora de `PortalStudentController`.

**Datas antigas legítimas:** 1900 cobre nascimento, graduação e histórico importado. As regras próprias (nascimento no passado, vencimento de hoje em diante) não mudam. O teto passa de 2100 porque `PaymentLockOrderIT:191` usa a rota com `2100-02-10`.

**Dado já gravado:** produção não existe, então sem correção na migração. Para conferir o staging: `select id, organization_id from charge where not isfinite(due_on)`.

### 4.4 `ReminderJob` (COB-08) — etapa 2

`billing/ReminderJob.java:70`: `candidates` fica fora do `try`. Passa a:

```java
List<Candidate> due;
try {
    due = transactions.provision(org, () -> candidates(org, now));
} catch (RuntimeException e) {
    LOG.error("charge reminders failed org={} error={}", org, e.getClass().getSimpleName());
    continue;
}
```

A #1190 troca a linha do `for` e o construtor no mesmo método: conflito pequeno; ficam as duas mudanças.

### 4.5 Imagem (ISO-03) — etapa 3

`organization/LogoImage.java:61-68`. `read` ganha `maxPixels` e o repassa a `decoded`, que abre um `ImageInputStream`, pega o `ImageReader`, lê `getWidth(0)` e `getHeight(0)` e, se `(long) w * h > maxPixels`, devolve as dimensões **sem decodificar**; senão decodifica com o mesmo leitor (arquivo cortado continua "corrompida"). Fechar leitor e fluxo no `finally`.
- `parse(b)`: 512 x 512. `photo(b)`: 4000 x 3000. Acima disso, a regra de quem chama sempre recusa, com a mensagem de hoje.
- `parse(b, false)` não tem chamador em produção (só fazia sentido para imagem de comunicado, que saiu). Remover o parâmetro; do contrário, ele aceitaria imagem não decodificada.

Usam `LogoImage`: logo, fotos de perfil, aluno, professor e unidade. Todas se beneficiam sem mudança. WebP já lê só o cabeçalho.

### 4.6 Erros 500 (ISO-04, CTR-05, PAG-06) — etapa 3

- `api/error/ApiExceptionHandler.java`: `MissingServletRequestPartException` → 400 em `e.getRequestPartName()`, "obrigatório"; `MultipartException` → 400 em `file`, "envio inválido". `MaxUploadSizeExceededException` é filha dela e tem tratamento mais específico, que o Spring prefere (422 em alguns casos, como hoje).
- `payment/PaymentProofs.java:174` (`selection`): acrescentar `|| ids.stream().anyMatch(Objects::isNull)`. Vale para os quatro usos: opções, início do pagamento, instruções e comprovante em lote. As outras listas de cobranças (renegociar, cancelar, lembrar) já recusam nulo.

### 4.7 Rotas públicas com sessão (CTR-03) — etapa 3

O achado aponta só `isolation/OrganizationScopeFilter.java:41`. **Outros dois filtros barram as mesmas rotas**, e com a correção só no primeiro o dono sem duas etapas continuaria em 403:
- `identity/TwoFactorGateFilter.java:40`: conta que ainda deve ativar as duas etapas;
- `subscription/SubscriptionGuardFilter.java:42` (`exempt`): organização suspensa.

Nos três, `/api/v1/public/trial/` (e `/public/documents/` no primeiro) vira `/api/v1/public/`. `PlatformTermsFilter:26` já é assim. As rotas são as de `permitAll` em `SecurityConfig:52-57`, e nenhuma usa a organização da sessão. O recibo é lido por função pelo código. Sem o contexto da sessão, o cadastro também deixa de esbarrar em "organização diferente". `ClientAddressFilter` (#1177) não muda.

### 4.8 Rodada na partida (DOCS-12) — etapa 3

`scheduling/DailyCatchUp.java`: dois parâmetros e duas `Task` no fim da lista: `("student-retention-access", UTC, retentionAccess::runOnce)` e `("signup-daily", SAO_PAULO, signups::runOnce)`. As classes e `runOnce` já são públicas. As duas podem repetir no dia: a primeira só pega vínculo ainda ativo; a segunda marca os lembretes e só apaga o vencido.

### 4.9 Contrato, mock, telas e textos

- `docs/openapi.yaml`: `400` em `POST /imports/files`; em `/portal/payments`, "vazia, mais de 20, repetida ou com id nulo"; nas Convenções, "Data recebida fora de 01/01/1900 a 31/12/2199 é erro no campo".
- MSW e telas: nada muda. As telas já mostram o erro pelo campo.
- `docs/especificacao/01-organizacao-e-isolamento.md`, RN-ORG-02. Atual: "Uma consulta sem organização definida não retorna nada." Acrescentar: "Duas exceções: os e-mails de conta e da plataforma, que não têm organização, e as sugestões da gestão, guardadas na plataforma (RF-AJU-06). O reenvio e a limpeza de e-mails acham as mensagens de todas as organizações por funções próprias do banco, que não devolvem endereço nem texto."
- `backend/README.md`: seção E-mail (contexto por mensagem) e "Rodada na partida" (diz "sete tarefas"; passa a "todas as de cron diário, cobradas por teste").

### 4.10 Testes que existem e vão quebrar

- `student/EmailHistoryIT:237` ("mostra tudo sem contexto", espera 3): fixa o comportamento errado; passa a esperar só `conta@envios.example`.
- `mail/EmailServiceIT:96`: construtor do `EmailRetryJob`.
- `scheduling/DailyCatchUpIT`: não quebra (`createBean` resolve os parâmetros novos).
- `db/SeedDataIT` roda a rodada na partida sobre o seed: agora também apaga cadastro vencido e desliga ex-aluno. **Conferir se alguma contagem muda.**

Os demais testes leem `email_message` com o papel administrativo, que ignora a RLS.

### 4.11 Riscos

- **E-mail sumindo em silêncio** é o risco principal. Cobrem: CA3 e CA5 com o papel real da aplicação, CA8 com dono comum, e as suítes de envio na T2.
- **Troca de versão:** com a migração aplicada e o servidor antigo no ar, um envio fora de transação falha até ele sair. Janela de segundos, só no staging.
- **Concorrência:** a trava passa de lote para mensagem; `EmailServiceIT` CA4 prova.
- **E-mail de conta visível em qualquer contexto:** como hoje. Nenhuma rota lê; o histórico filtra pela organização.
- **Arquivos que cruzam:** `ReminderJob` (#1190), `ChargeActions` e `OneOffCharges` (#1186), `docs/openapi.yaml` (#1194), `DailyCatchUp` (#1190, se mexer). #1179 e #1193: nenhum previsto.

## 5. Tarefas

Prova do back-end: `./backend/mvnw -f backend/pom.xml verify -Dtest=<unitários> -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<ITs>" -Djacoco.skip=true`, pela fila `pesada.sh`. Escrever os testes das três etapas antes e vê-los falhar numa rodada só.

**Etapa 1**
- [x] T1: testes. `db/OrganizationScopeCatalogIT` (novo: CA9 e a fonte de `suggestion`), `mail/EmailScopeIT` (novo: CA1 a CA4, CA6, CA7), `EmailHistoryIT` e `EmailServiceIT` ajustados; CA5 em `ReceiptEmailIT`; CA8 em `seed/HomologationSeedIT`, que já migra com dono sem superusuário nem `BYPASSRLS`: com o papel da aplicação, `email_messages_due` devolve uma mensagem de organização.
- [x] T2: migração, `EmailService`, `EmailRetryJob`, `ReceiptMailer`, `EmailBounces`, `EmailOpens` — ITs: `OrganizationScopeCatalogIT,EmailScopeIT,EmailHistoryIT,EmailServiceIT,EmailRegistryIT,EmailBouncesIT,EmailOpensIT,ReceiptEmailIT,PaymentConfirmationsIT,ChargeNoticeIT,ReminderJobIT,BlockWarningIT,AnnouncementSendJobIT,CoordinationTransferIT,MajorityNoticeJobIT,StudentGuardiansIT,EnrollmentConclusionIT,OnboardingMailJobIT,SituationNoticeIT,NotificationsIT,PlatformOverviewIT,HomologationSeedIT,SuggestionIT,PlatformSuggestionsIT`.

**Etapa 2**
- [x] T3: `api/DatesTest` e `api/DatesSourceTest` (novos); `api/DateLimitsIT` (novo: CA10 a CA12 pelas rotas); CA13 em `ReminderJobIT`. O CA13 confere que `runOnce` **não lança**, porque a ordem das organizações não é garantida e só "B recebeu" poderia passar por sorte.
- [x] T4: `Dates`, `DatesJson`, as trocas de 4.3, `ReminderJob` — ITs: `DateLimitsIT,ReminderJobIT,OneOffChargeIT,PaymentLockOrderIT` e os das telas tocadas (agenda, contas a pagar, comunicados, benefício, graduação).

**Etapa 3**
- [x] T5: testes. `LogoImageTest` (CA14: PNG com cabeçalho de 10000 x 10000 e **sem dados de pixel**; se decodificasse, a mensagem seria "corrompida"); `ApiExceptionHandlerTest` (as duas exceções); CA15 no servidor real em `SessionCookieCsrfTest` (rota de envio no `Probe`, corpo montado byte a byte) e na rota de importação; CA16 no IT do pagamento do portal; CA17 em `PublicReceiptIT` e `SignupIT`; CA18 em `DailyCatchUpIT` (varre `@Scheduled` dos beans, cron com hora fixa e dia `*`, contra a lista real).
- [x] T6: `LogoImage`, `ApiExceptionHandler`, `PaymentProofs`, os três filtros, `DailyCatchUp` — testes: os da T5 e `OrganizationProfileIT,UnitPhotosIT,AccountProfileIT,TwoFactorGateIT,SubscriptionGuardIT,SubscriptionGuardFilterTest,PublicTrialIT,SeedDataIT`.
- [x] T7: contrato, especificação e README — `OpenApiContractTest,ContractRoutesTest` e `bash infra/scripts/numeracao.sh`.

## 6. Decisões

- **D1. `email_message` com RLS estrita, exceto linha sem organização.** Alternativa: manter a V122 e escrever a exceção. Escolhida a RLS: a tabela guarda endereço de aluno, e o custo são quatro funções e cinco classes. Não muda o que se vê.
- **D2. `suggestion` continua sem RLS**, com teste que a limita. Alternativa: RLS com três funções e o limite diário recontado. Motivos em 4.2. Não muda o que se vê.
- **D3. Um intervalo só, 1900 a 2199.** Alternativa: teto por campo ("hoje + 5 ou 10 anos"). O defeito é a data que o banco não sabe calcular; teto por campo é regra de negócio nova e recusaria parcelamento ou benefício longo. **Muda o visível:** data fora do intervalo passa a dar erro.
- **D4. Data fora do intervalo em JSON responde `VALIDATION_ERROR` com o campo**; data malformada continua `MALFORMED_REQUEST`, como hoje.
- **D5. Id nulo em `chargeIds` responde 422, não 400.** A issue pede 400, mas o contrato dessa rota já usa 422 em `chargeIds` para seleção inválida. O campo vai na resposta.
- **D6. Liberar `/public/` também nos filtros de duas etapas e de assinatura.** Sem isso o "funciona com qualquer sessão" não fecha. **Muda o visível:** Coordenador de organização suspensa passa a abrir recibo público logado, o que sem sessão já podia.

## Construção

Teste primeiro: a rodada sem as correções teve 22 falhas nas classes novas e alteradas (5 nos testes rápidos, 17 nos de banco) e 2 erros, dos critérios marcados "falha hoje" e do CA8. Dois deles eram defeito do próprio teste (a tabela `admin_seat_log` e a espera de 60 s do reenvio, no `SignupIT`), então o teste do cadastro com sessão não chegou a ser visto falhar pelo motivo certo. O CA2, o CA4, o CA5, o CA7 e o CA12 já passavam, como previsto: são a guarda contra e-mail parado e contra recusar data legítima.

| Critério | Prova |
| --- | --- |
| CA1 a CA4, CA6, CA7 | `mail/EmailScopeIT` (7 casos, com o papel da aplicação) |
| CA5 | `EmailScopeIT` (três formas de envio) e `payment/ReceiptEmailIT` (recibo do balcão) |
| CA8 | `seed/HomologationSeedIT`, banco com dono sem superusuário nem `BYPASSRLS` |
| CA9 e `suggestion` (D2) | `db/OrganizationScopeCatalogIT` |
| CA10 a CA12 | `api/DateLimitsIT` (10 rotas), `api/DatesTest`, `api/DatesSourceTest`, `student/PortalScheduleIT` (`week`) |
| CA13 | `billing/ReminderJobIT` |
| CA14 | `organization/LogoImageTest` |
| CA15 | `security/SessionCookieCsrfTest` (servidor real), `api/error/ApiExceptionHandlerTest`, `imports/ImportFileIT` |
| CA16 | `payment/PortalPaymentsIT` |
| CA17 (D6) | `security/PublicRoutesIT` |
| CA18 | `scheduling/DailyCatchUpIT` |

Condições da coordenação:
- **O prefixo público não abre rota protegida.** Os três filtros continuam comparando o endereço como antes; só o prefixo mudou. `PublicRoutesIT` percorre as rotas registradas sob `/api/v1/public/` e confere que todas dispensam a sessão. `TwoFactorGateIT` e `SubscriptionGuardIT` conferem que endereço que começa pelo prefixo e aponta para outra rota não passa.
- **O cadastro não toca na organização da sessão.** `SignupIT` faz o cadastro inteiro, até a ativação, com a sessão de um Coordenador: a academia nova nasce, o conteúdo de todas as tabelas da organização da sessão fica idêntico e nenhuma resposta traz dado dela.
- **`SeedDataIT`** passou sem mudar nenhuma contagem com as duas tarefas novas na partida.

Diferenças para o plano:
- CA9: `admin_seat_log` tem RLS ativa, mas não forçada, desde a #127: quem grava é um gatilho do dono, e o papel da aplicação só lê, pela política. O teste a cita à parte, em vez de mudar a tabela.
- O CA17 e a varredura do prefixo ficaram numa classe nova (`PublicRoutesIT`), em vez de `PublicReceiptIT` e `SignupIT`.
- O CA12 é provado por rota no nascimento; para graduação antiga, só pelo `DatesTest`, porque a leitura da data é a mesma.

Rodada final, com a #1186 e a #1190 trazidas da branch do épico: 18 testes rápidos e 552 de banco, nenhuma falha. No `ReminderJob` ficaram as duas mudanças: a lista de organizações em serviço (#1190) e a falha isolada por organização (CA13).

## Verificação

### Rodada 1 — OK

- Leitura do diff de produção: contexto vazio e troca de organização dentro da transação são tratados em `OrganizationTransactions`; as funções da V138 só devolvem id, organização e contagem, e só o papel da aplicação as executa.
- As travas da #1207 (que entraram no PR #1205, já na base) continuam valendo: `TwoFactorGateIT`, `SubscriptionGuardIT` e `PublicRoutesIT` na rodada final.
- Prova aceita: a rodada final da construção, feita sobre a branch do épico atual. `numeracao.sh` sem repetição.
