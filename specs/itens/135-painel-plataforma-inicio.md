# 135 — RF-PNL-01 · Painel da plataforma: Início

Origem: issue #135 (marco 1.0, módulo: painel) e `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-01, RN-PNL-01, RN-PNL-05), `02-contas-e-acesso.md` (RN-ACE-17). Canvas: `docs/design/canvas/PainelInicio.dc.html`. Branch: `item/135-painel-plataforma-inicio`.
Tempos: especificar 3 · construir 69 · verificar 20 (regressão 17) (1 rodada) · entregar 5

## 1. Objetivo

Dar à equipe da plataforma (Dono e Suporte) a primeira tela do painel: **Plataforma › Início**, em `/plataforma`, com os blocos de receita e perda de clientes, funil de vendas, uso do produto e saúde técnica, e a lista de alertas da RN-PNL-05. Só números e nomes de organização (RN-PNL-01).

Como este é o primeiro item do painel e **não existe nada dele no código** (nenhuma conta da equipe, rota `/plataforma`, moldura ou guarda; conferido em `Role.java`, `SessionService`, `routes.ts`, `RoleShell.tsx`), o item entrega também a base mínima que a tela precisa: a conta da equipe e seu acesso, a moldura do painel e a rota do servidor. Convidar e desativar a equipe é da #145; as demais telas do menu, de outras issues (D1).

Fora do escopo: lista e detalhe de organizações (#136, #137), selo "Em risco" e cartão "Em risco" (RN-PNL-04), chamados e cartão "Chamados abertos" (#134, #144), modo suporte (#133), "Escolher blocos" (D3), convite da equipe (#145), tela "Caixa de saída", e a gravação dos eventos de demonstração e de "Criar minha academia" (#170, #146).

## 2. Requisitos

- R1: existe a conta da equipe da plataforma, com papel Dono ou Suporte, sem vínculo com organização; ela entra pelo login comum, e a sessão dela é da área da plataforma (D1).
- R2: duas etapas é obrigatória para a equipe (RN-ACE-17); sem ela ativa, a sessão só alcança a configuração, a leitura da sessão e a saída.
- R3: `GET /api/v1/platform/overview` responde só à equipe da plataforma (Dono e Suporte); Coordenador, Administrador, Professor, Aluno e Responsável recebem 403 e sem sessão recebe 401.
- R4: o bloco de receita e perda de clientes traz receita mensal prevista do mês e a variação sobre o mês anterior, organizações pagantes, cadastros e cancelamentos do mês (D2).
- R5: o bloco de funil traz, para os últimos 30 dias, aberturas da demonstração, cliques em "Criar minha academia", cadastros e pagos, cada um com a quantidade e o percentual sobre a primeira etapa (D4).
- R6: o bloco de uso do produto traz organizações com acesso da gestão nos últimos 7 dias, alunos ativos e cobranças pagas no mês (D5).
- R7: o bloco de saúde técnica traz erros por hora, e-mails na fila, falhas de webhook de hoje e divergências da conciliação em aberto (D6).
- R8: a lista de alertas (RN-PNL-05) traz: cadastro novo (últimos 30 dias) que repete CNPJ ou CPF, telefone do Coordenador ou pagador de quem já teve reembolso; organização com muitas trocas de vaga de Administrador em sequência; divergências da conciliação; falhas de webhook (D7).
- R9: nada na resposta nem na tela traz dado pessoal de aluno, e a resposta não revela CPF, CNPJ, telefone nem e-mail de ninguém; o alerta de reembolso mostra só o nome da organização nova e o mês do reembolso (RN-PNL-01).
- R10: a tela tem moldura própria do painel (menu só com Início, RNF-57), os quatro estados, funciona a partir de 360 px, passa no axe nos dois temas, tem os textos em `pt-BR.json` e segue o padrão de rotas e telas (RNF-56).
- R11: a leitura do Início não altera dado; a gravação de evento do funil (serviço `FunnelEvents`, chamado depois pelas #170 e #146) grava só o tipo e o instante, sem dado pessoal.

## 3. Critérios de aceite

- CA1 (R1, R2): dado uma conta da equipe sem duas etapas ativa, quando faz login e chama `GET /platform/overview`, então recebe `TWO_FACTOR_SETUP_REQUIRED`; com duas etapas ativa, `GET /auth/session` traz `platform: { role }` e a sessão tem área da plataforma, sem vínculo ativo.
- CA2 (R3): dado cada perfil (Coordenador, Administrador, Professor, Aluno, Responsável) e uma requisição sem sessão, quando chamam `GET /platform/overview`, então 403 e 401; Dono e Suporte recebem 200; conta da equipe desativada recebe 403.
- CA3 (R4): dado três organizações pagantes com faturas no mês e uma no mês anterior, uma criada e outra cancelada no mês, quando a equipe abre o Início, então a receita prevista é a soma das faturas com vencimento no mês (menos as reembolsadas), a variação é o percentual sobre o mês anterior (sem variação quando o anterior é zero), e pagantes, cadastros e cancelamentos batem com os dados.
- CA4 (R5): dado eventos do funil dentro e fora dos últimos 30 dias, organizações criadas e primeiras faturas pagas no período, quando abre o Início, então só os 30 dias contam, o percentual é sobre as aberturas da demonstração e é 0 quando elas são 0.
- CA5 (R6): dado organizações com e sem acesso da gestão nos últimos 7 dias e alunos ativos e inativos, quando abre o Início, então só as com acesso recente e só os ativos são contados, de todas as organizações.
- CA6 (R7): dado e-mails PENDING, FAILED e SENT, falhas de webhook de hoje e de ontem e divergências abertas e resolvidas, quando abre o Início, então a fila conta só PENDING, as falhas só as de hoje (fuso de Brasília) e as divergências só as abertas.
- CA7 (R8): dado organização nova com o mesmo CNPJ de outra que recebeu reembolso, outra com o mesmo telefone do Coordenador, outra com o mesmo pagador, uma sem coincidência e uma que se cadastrou há mais de 30 dias, quando abre o Início, então os três primeiros viram alerta de reembolso (com o mês do reembolso) e os outros dois não.
- CA8 (R8): dado organização com 6 ou mais mudanças no total de vagas de Administrador em 48 horas e outra com 2, quando abre o Início, então só a primeira vira alerta de padrão estranho, com a quantidade.
- CA9 (R8): dado alertas de pagamento abertos do tipo divergência e falha de webhook em duas organizações e um já resolvido, quando abre o Início, então cada organização e tipo abertos aparecem uma vez, com o nome da organização, e o resolvido não.
- CA10 (R9): dado dados de alunos, CPF, CNPJ, telefone e e-mail nos casos acima, quando a resposta é lida como texto, então nenhum desses valores aparece.
- CA11 (R10): dado a equipe logada, quando abre `/plataforma`, então vê a moldura do painel com o menu "Início" e o nome e papel da pessoa, o bloco de cada grupo e a lista de alertas; com a lista vazia mostra "Nenhum alerta"; em carregamento, erro (com "Tentar de novo") e sem permissão mostra o estado certo na área central; a 360 px e nos dois temas passa no axe.
- CA12 (R10): dado um Coordenador ou aluno logado, quando abre `/plataforma`, então vê "página não encontrada" na moldura dele, e a equipe da plataforma que abre `/` ou outro endereço da gestão cai em `/plataforma`.
- CA13 (R11): dado a chamada de `FunnelEvents.record`, quando grava, então a linha tem só tipo e instante; tipo inválido é recusado.

## 4. Plano técnico

Estas regras valem para as três camadas: `docs/especificacao/17-painel-da-plataforma.md` e a RN-ACE-17 não mudam (o comentário de `TwoFactorService.requiredFor` já prevê a equipe).

- Dados (migração `V<próximo livre>__platform_panel.sql`, número conferido na construção com `bash infra/scripts/numeracao.sh`):
  - `platform_staff (account_id uuid primary key references account(id), role text check in ('OWNER','SUPPORT'), active boolean default true, created_at)`: tabela da plataforma, sem organização e sem RLS (como `subscription_price`); sem escrita pelo runtime além do que a #145 abrir.
  - `funnel_event (id, kind text check in ('DEMO_OPENED','SIGNUP_CLICKED'), occurred_at timestamptz default now())`, tabela da plataforma, índice por `occurred_at`; só inclusão.
  - `subscription_refund`: colunas `phone_hash text` e `payer_hash text`, nulas (SHA-256 do telefone só com dígitos do Coordenador e do e-mail de cobrança em minúsculas, no momento do reembolso; mesma técnica do `holder_document_hash`). Linhas antigas ficam nulas e só entram na comparação do documento.
  - funções `security definer` (`set search_path = public, pg_temp`, `revoke all ... from public`, concedidas ao papel de execução como as vizinhas `active_organization_ids()` e `admin_seat_count`, conferindo na construção) que leem entre organizações sem relaxar a RLS: `platform_revenue(from date, to date)`, `platform_funnel(from timestamptz)`, `platform_usage(...)`, `platform_health(...)` e `platform_alerts(...)`. Só devolvem contagens, somas, nomes de organização e mês; nunca documento, telefone ou e-mail.
  - semente `infra/seed/<próximo livre>-plataforma.sql`: um Dono e um Suporte fictícios (domínio `.test`, `on conflict do nothing`), o `SeedDataIT` os aplica.
- API (`docs/openapi.yaml`, tag `platform`):
  - `GET /api/v1/platform/overview` (Dono e Suporte): `{ revenue: { forecastCents, previousForecastCents, variationPercent|null, payingOrganizations, signups, cancellations }, funnel: { periodDays: 30, steps: [{ key, count, percent }] }, usage: { activeOrganizations7d, activeStudents, paidChargesMonth }, health: { errorsPerHour, emailQueue, webhookFailuresToday, openDivergences }, alerts: [{ kind: REFUND_REPEAT|SEAT_SWAP|DIVERGENCE|WEBHOOK_FAILURE, organizationName, detail params (month, count) , occurredAt }] }`. Erros: 401, 403 (`FORBIDDEN`), 403 `TWO_FACTOR_SETUP_REQUIRED`.
  - `GET /api/v1/auth/session` ganha `platform: { role } | null` (campo novo, opcional). Login: a sessão da conta sem vínculo e com linha em `platform_staff` ativa nasce com `area = 'PLATFORM'` (conferir o `check` da coluna `area` de `account_session` e ampliar na migração, se houver).
- Servidor (arquivos):
  - `identity/PlatformStaff.java` (a criar: `find(accountId)`, retorna papel ativo ou vazio, dentro de `accountTx.forAccount`), `identity/SessionService.java` (`create`: área `PLATFORM` quando não há vínculo e é equipe; `areaOf`; `SessionView` com `platform`), `identity/TwoFactorService.java` (`requiredFor`: soma a equipe ativa, D2 do comentário), `identity/AuthController.java` (devolve `platform`).
  - `platform/PlatformOverviewController.java` (a criar: guarda `PlatformStaff` e responde 403 aos demais), `platform/PlatformOverview.java` (a criar: serviço que monta o resultado com `Clock` injetado e o fuso `America/Sao_Paulo` para mês, dia e 48 horas; limites em constantes: janela do funil 30, acesso 7, trocas de vaga 6 em 48 horas, cadastro novo 30), `platform/FunnelEvents.java` (a criar: `record(kind)`).
  - `subscription/SubscriptionRefunds.java`: grava `phone_hash` e `payer_hash` ao registrar o reembolso.
  - `monitoring/OperationalMetrics.java`: `errorsPerHour()` pelo `MeterRegistry` (`http.server.requests`, status 5xx, desde a subida do servidor; ver Riscos), e `emailQueue` lido do banco, não do gauge.
  - `config/SecurityConfig.java`: `/api/v1/platform/**` exige sessão (já é o padrão: protegido); a guarda de papel fica no controlador.
- Interface:
  - `frontend/src/routes.ts`: `area: "platform"` e a rota `platform.home` em `/plataforma` (menu só com Início; demais itens do canvas não entram, RNF-57); `RoleShell.tsx`: sessão com `platform` e sem vínculo usa `PlatformShell`; `frontend/src/features/platform/PlatformShell.tsx` (a criar, a partir do modelo de moldura do `ManagementShell`: menu lateral escuro, nome e papel, duas etapas, sair; a tela nunca importa a moldura), `PlatformHomePage.tsx` (a criar, com `StatCard`/`Table`/`Alert` dos componentes base, sem classe de cor solta), `usePlatformOverview.ts`, `SessionProvider.tsx` (tipo `platform`), `frontend/src/lib/` de formato (`formatCurrency`, percentual) já existente.
  - `frontend/src/mocks/platform.ts` + `handlers.ts` (a alterar): `GET /platform/overview` e o login/sessão da equipe, com cenários vazio, erro, sem permissão e cheio (alertas dos quatro tipos); `frontend/src/i18n/pt-BR.json` (textos `platform.*`, `menu.platform.*`).
  - Visual: caso `plataforma-inicio` (claro e escuro) em `frontend/visual`, com o MSW; a referência é nova e entra no PR (é a tela nova do item).
- Segurança: perfil conferido no servidor (R3); a sessão da equipe não tem `organization_id` (a RLS continua fechada: a leitura entre organizações passa só pelas funções acima, que devolvem agregados); duas etapas obrigatória (R2); `FunnelEvents` sem dado pessoal; nada de segredo em log; hashes só para comparar.
- Reuso: `SessionService`, `TwoFactorGateFilter`, `AuditActor.Type.PLATFORM_OWNER/SUPPORT` (já existem, para as ações das próximas issues), `subscription_refund.holder_document_hash`, `admin_seat_log`, `payment_alert`, `email_message`, `OperationalMetrics`, `Subscriptions.today(clock)`, `RoleShell`/`ManagementShell` como modelo, `useQueryParams`.
- Riscos: (a) erros por hora em memória zera a cada subida e, com mais de uma instância, mostra a da que responde (ponytail: aceitar até a #193 trazer o monitoramento em produção; a tela diz "desde a subida"); (b) a base de login da equipe mexe em `SessionService`, `TwoFactorService` e `RoleShell`, usados por todos: rodar os testes dessas classes e o `shell.test.ts`; (c) módulos em comum com itens `em andamento` (identidade, assinatura): ver D8; (d) número de migração ou seed já usado na `dev`; (e) as funções `security definer` são o único caminho entre organizações: o `PlatformIsolationIT` prova que o papel normal continua sem ver outra organização.
- Telas que este item pode mudar: só a nova `Plataforma › Início` (`/plataforma`) e a moldura da plataforma. Nenhuma tela existente muda de visual; `RoleShell` e `routes.ts` só ganham um ramo.

## 5. Tarefas

Item grande, em três etapas no mesmo PR; cada etapa fecha com `lint`, `typecheck` e os testes dela verdes e um commit na branch.

**Etapa 1: conta da equipe, acesso e guarda**
- [x] T1: migração (`platform_staff`, `funnel_event`, colunas do reembolso, ampliar `area` se preciso) e semente da equipe — não cobre critério: base dos demais; prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true` e `bash infra/scripts/numeracao.sh`
- [x] T2: `PlatformStaff`, área `PLATFORM` na sessão, `platform` em `/auth/session`, duas etapas obrigatória para a equipe, `FunnelEvents` — cobre CA1, CA13 — prova: `-Dit.test=PlatformAccessIT` (a criar; a mesma forma de comando da T1)

**Etapa 2: números e alertas no servidor**
- [x] T3: funções SQL e `PlatformOverview` (receita, funil, uso, saúde) — cobre CA3, CA4, CA5, CA6 — prova: `-Dit.test=PlatformOverviewIT`
- [x] T4: alertas da RN-PNL-05 e `SubscriptionRefunds` gravando `phone_hash` e `payer_hash` — cobre CA7, CA8, CA9, CA10 — prova: `-Dit.test=PlatformAlertsIT` e `-Dit.test=SubscriptionBillingIT`
- [x] T5: `PlatformOverviewController`, OpenAPI e isolamento de perfis — cobre CA2 — prova: `-Dit.test=PlatformIsolationIT` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

**Etapa 3: tela**
- [x] T6: MSW (`platform.ts`, handlers, cenários) e `pt-BR.json` — não cobre critério: base da tela; prova: `cd frontend && npx vitest run src/mocks/platform.msw.test.ts src/i18n`
- [x] T7: `PlatformShell`, rota `/plataforma`, `RoleShell`, `routes.ts`, `PlatformHomePage` com os quatro estados — cobre CA11, CA12 — prova: `cd frontend && npx vitest run src/features/platform src/routes.test.ts src/components/layout/shell.test.ts src/test/baseComponentClasses.test.ts`
- [x] T8: caso visual `plataforma-inicio` e e2e `plataforma.spec.ts` (equipe logada abre dentro da moldura) — cobre CA11 e o padrão de rotas e telas — prova: `cd frontend && npm run e2e -- plataforma.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "plataforma-inicio"`
- Lint e tipos (`npm run lint && npm run typecheck` em `frontend/`) fecham a construção; a regressão, o visual completo e a cobertura ficam para a verificação e o CI.

## 6. Decisões

- D1 (decidido pelo agente; muda o comportamento): o item cria a base da equipe da plataforma (conta com papel Dono ou Suporte em `platform_staff`, sem vínculo; login comum; área `PLATFORM`; moldura e guarda do painel), porque o painel não existe e RF-PNL-01 não se entrega sem ela. Alternativas: abrir uma issue só da base e bloquear esta (descartada: a regra do item é uma issue só, e o convite da equipe, #145, já depende desta base); sessão da equipe com vínculo falso em organização da plataforma (descartada: quebraria a RLS e o isolamento). Convite e desativação ficam na #145, com a semente do item como primeira conta.
- D2 (decidido pelo agente): receita mensal prevista do mês = soma de `total_cents` das faturas com vencimento no mês e situação diferente de `REFUNDED`; a variação compara com a mesma conta do mês anterior. Pagantes = assinaturas `ACTIVE`, `OVERDUE`, `READ_ONLY` e `CANCEL_SCHEDULED` (cortesia e aguardando pagamento não pagam). Cadastros = `organization.joined_at` no mês; cancelamentos = `subscription.canceled_at` no mês. Alternativa: tabela de histórico mensal (descartada: não há necessidade antes de existir o relatório).
- D3 (decidido pelo agente; muda o comportamento): o botão "Escolher blocos" do canvas não entra: os blocos da RF-PNL-01 são fixos (RNF-57, "o que não funciona não aparece"; personalizar por pessoa exigiria preferência salva que nenhuma issue pede). "Escolhidos pelo Dono" lê-se como "os blocos que o Dono definiu na especificação".
- D4 (decidido pelo agente): funil dos últimos 30 dias: aberturas e cliques vêm de `funnel_event` (gravados pela demonstração #170 e pelo site #146, ainda não feitos, então valem 0 até lá); cadastros = organizações criadas no período; pagos = organizações cuja primeira fatura foi paga no período. Percentual sobre as aberturas (0 se zero). A etapa sem dado aparece com 0, não escondida.
- D5 (decidido pelo agente): "uso do produto", que a especificação não detalha, = organizações com acesso da gestão nos últimos 7 dias (`account_link.last_access_at` de vínculo de gestão), alunos ativos e cobranças pagas no mês. Suposição: se o dono quiser outras métricas (por exemplo, `UsageMetrics`), troca-se só o bloco.
- D6 (decidido pelo agente): saúde técnica: fila de e-mails = `email_message` PENDING; falhas de webhook = `payment_alert` do tipo `WEBHOOK_FAILURE` criadas hoje; divergências = `DIVERGENCE` abertas; erros por hora = respostas 5xx desde a subida do servidor divididas pelas horas no ar (ponytail: sem série histórica; upgrade na #193).
- D7 (decidido pelo agente; muda o comportamento): alertas calculados na leitura, sem tabela nem "dispensar". Limites: cadastro novo = últimos 30 dias; "muitas trocas" = 6 ou mais mudanças no total de vagas de Administrador em 48 horas (o canvas cita 18 em 2 dias; a RN-PNL-05 fala em troca de vaga para fugir do pico). Para telefone e pagador, o reembolso passa a guardar hashes (`phone_hash`, `payer_hash`); reembolsos antigos só comparam o documento. Cartões "Em risco" e "Chamados abertos" do canvas ficam fora até as issues das suas regras (RNF-57); o link "Ver" dos alertas entra com o detalhe da organização (#137).
- D8 (decidido pelo agente): módulos além de `módulo: painel`: o item mexe em login, sessão e duas etapas (identidade) e no reembolso da assinatura; o maestro confere se há issue `em andamento` com esses módulos antes de construir, e acrescenta as etiquetas. Notas de versão: não se aplicam (a equipe da plataforma é interna; as academias não veem a mudança). "Recurso nasce desligado por organização": não se aplica (área da plataforma, não recurso por organização).
- D9 (decidido pelo agente): `GET /platform/overview` é uma rota só com os quatro blocos e os alertas, para a tela carregar uma vez; cada bloco é independente na tela, mas o erro é de página (estado de erro com "Tentar de novo").
- Suposição: as funções `security definer` conseguem ser executadas pelo papel de execução (como as vizinhas); se o papel for diferente, a migração concede a ele. Se o `check` de `account_session.area` não existir, a T1 só acrescenta o valor `PLATFORM` ao código.

## Construção

Início: 12:44.

### Etapa 1
- T1 — arquivos: `backend/src/main/resources/db/migration/V96__platform_panel.sql` (platform_staff, funnel_event, `phone_hash`/`payer_hash`, área `PLATFORM`, cinco funções `security definer` e `platform_hash`), `infra/seed/34-plataforma.sql` (Dono e Suporte em `@ctcore.test`), `SeedDataIT` (22 → 24 contas) — prova: `verify -Dit.test=SeedDataIT` → 29 testes passam; `bash infra/scripts/numeracao.sh` → sem repetição
- T2 — arquivos: `identity/PlatformStaff.java`, `identity/SessionService.java` (área `PLATFORM`, `platform` na `SessionView`), `identity/TwoFactorService.java` (`requiredFor` soma a equipe ativa), `isolation/OrganizationScopeFilter.java` (`/api/v1/platform/` não abre escopo de organização, a rota decide pelo papel), `platform/FunnelEvents.java`, `PlatformAccessIT` — prova: `-Dit.test=PlatformAccessIT` → 3 passam; também `SeedLoginIT,TwoFactorGateIT,SingleManagementSessionIT,AuthRoutesIT,TwoFactorServiceIT` → passam

### Etapa 2
- T3 — arquivos: `platform/PlatformOverview.java`, `monitoring/OperationalMetrics.java` (`errorsPerHour`), `PlatformBase`, `PlatformOverviewIT` — prova: `-Dit.test=PlatformOverviewIT` → 4 passam (receita com variação e sem mês anterior, funil, uso, saúde)
- T4 — arquivos: `subscription/SubscriptionRefunds.java` (`phone_hash`, `payer_hash`), `PlatformAlertsIT`, `SubscriptionLifecycleIT` (hashes gravados no reembolso) — prova: `-Dit.test=PlatformAlertsIT` → 4 passam; `-Dit.test=SubscriptionBillingIT,SubscriptionLifecycleIT` → 31 testes passam
- T5 — arquivos: `platform/PlatformOverviewController.java`, `docs/openapi.yaml` (`/platform/overview`, `PlatformOverview`, `platform` em `SessionView`), `PlatformIsolationIT` — prova: `-Dit.test=PlatformIsolationIT` → 2 passam; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passam
Desvios: o guarda de papel ficou em `PlatformOverview.read` (lança 403), sem classe `PlatformStaffGuard`; os ITs de números ficam em `platform/` e o de isolamento em `identity/` (usa os apoios de `AuthBase`). A tag `platform` do OpenAPI não entrou (nenhuma outra rota usa tags).

### Etapa 3
- T6 — arquivos: `frontend/src/mocks/platform.ts`, `mocks/handlers.ts` (conta `plataforma@exemplo.com` com duas etapas e sessão sem vínculo com `platform`, `GET /platform/overview` com 403 para quem não é da equipe), `mocks/platform.msw.test.ts`, `i18n/pt-BR.json` (`platform.*`) — prova: `npx vitest run src/mocks/platform.msw.test.ts src/i18n` → 15 passam
- T7 — arquivos: `features/platform/{PlatformShell,PlatformHomePage,usePlatformOverview}`, `PlatformHomePage.test.tsx`, `routes.ts` (área `platform`, rota `platformHome` sem `item`, para a busca não listar), `RoleShell` (sessão com `platform` e sem vínculo → `PlatformShell`), `RequireArea`, `App.tsx` (`/plataforma`, `/` e endereço desconhecido da equipe vão ao painel; quem tem vínculo vê "página não encontrada"), `SessionProvider` (tipo), `UserMenu` (`noAccount`: a equipe não tem Minha conta) — prova: `npx vitest run src/features/platform src/routes.test.ts src/components/layout/shell.test.ts src/test/baseComponentClasses.test.ts` → passam (9 do painel, com axe nos dois temas); também `src/features/search src/components src/features/permissions src/features/notifications src/features/auth src/i18n` → 107 arquivos, 1005 testes passam
- T8 — arquivos: `frontend/e2e/plataforma.spec.ts`, `visual/casos.ts` (`plataforma-inicio`), `visual/telas.visual.ts` (entrada da equipe com as duas etapas) — prova: `npm run e2e -- plataforma.spec.ts` → 1 passa; `npm run test:visual:docker -- --update-snapshots -g "plataforma-inicio"` → 4 casos gerados
Referências visuais: `frontend/visual/referencias/plataforma-inicio-{1440,390}-{claro,escuro}.png` (4 novas, só da tela do item; a primeira geração do 1440 estourou o tempo de 30 s com a máquina ocupada e foi refeita com 1 worker).
Testes do item: `lint` e `typecheck` limpos; testes acima verdes. Uma rodada de `vitest related` sobre `handlers.ts` (suíte quase inteira, ocupa a máquina) teve falha de `searchScreens` (a rota nova com `item` entrava na busca; corrigido tirando o `item`) e um teste de `StepStudent` que passou isolado (lentidão).
Desvios: `roleLabel` não vai à `AppLayout` (a barra lateral escreveria "Gestão · Dono"); o perfil aparece só no menu do avatar. O menu tem o grupo e o item "Início" (a moldura exige grupo).

## Verificação

### Rodada 1 — OK — 2026-12-16, estado 0ad14e49c9428dbaae68495353f8b1c150948c7a

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformAccessIT` (3 testes) |
| CA2 | PASSOU | `PlatformIsolationIT` (2 testes: Dono/Suporte 200, 401 sem sessão; cinco perfis e equipe desativada 403) |
| CA3 | PASSOU | `PlatformOverviewIT` (receita com variação e sem mês anterior) |
| CA4 | PASSOU | `PlatformOverviewIT` (funil) |
| CA5 | PASSOU | `PlatformOverviewIT` (uso) |
| CA6 | PASSOU | `PlatformOverviewIT` (saúde) |
| CA7 | PASSOU | `PlatformAlertsIT` (documento, telefone, pagador, sem coincidência, fora dos 30 dias) |
| CA8 | PASSOU | `PlatformAlertsIT` |
| CA9 | PASSOU | `PlatformAlertsIT` |
| CA10 | PASSOU | `PlatformAlertsIT` (resposta lida como texto); `SubscriptionLifecycleIT` grava os hashes |
| CA11 | PASSOU | `PlatformHomePage.test.tsx` (blocos, vazio, erro com nova tentativa, 403, axe nos dois temas); e2e `plataforma.spec.ts`; visual `plataforma-inicio` 4 casos (1440 e 390, claro e escuro) contra as referências commitadas |
| CA12 | PASSOU | `PlatformHomePage.test.tsx` (CA12 e redirecionamento da equipe) |
| CA13 | PASSOU | `PlatformAccessIT` (CA13) |

Comandos:
- `mvnw test` → 218 passam
- `verify -Dit.test=PlatformAccessIT,PlatformOverviewIT,PlatformAlertsIT,PlatformIsolationIT,SubscriptionLifecycleIT,SeedDataIT,OpenApiContractTest,ContractRoutesTest` → 63 passam
- `bash infra/scripts/numeracao.sh` → sem repetição (V96 e seed 34 livres na `dev` atual, que avançou só a #130)
- `npm run lint && npm run typecheck && npm run build` → verdes
- `npm test` → 4108 de 4109 passam; 1 falha em `StepStudent.test.tsx` (CA4 da foto), ver Instáveis
- `npm run e2e -- plataforma.spec.ts` → 1 passa
- `npm run test:visual:docker -- -g "plataforma-inicio" --workers=2` (sem `--update-snapshots`) → 4 passam
- Ficam para o CI: suíte visual inteira, `verify` completo com JaCoCo, `e2e` inteiro, `test:cov`.

Instáveis: `StepStudent.test.tsx` > "CA4 (item 659): o corte da foto..." (tela de alunos, fora do item): falhou 1 de 3 execuções isoladas do arquivo com `--maxWorkers=2` (passou nas outras 2), além da falha na suíte inteira. A construção já tinha visto lentidão neste arquivo. Para o maestro registrar na issue de instabilidade (#724, se aberta).
Achados:
- nenhum obrigatório; nenhuma sugestão.

## Entrega

- O que muda: a base da equipe da plataforma (conta Dono ou Suporte em `platform_staff`, login comum, área `PLATFORM`, duas etapas obrigatórias), a moldura do painel e a rota `/plataforma` com a tela "Início" (blocos de receita e perda, funil, uso, saúde técnica e alertas da RN-PNL-05), o endpoint `GET /api/v1/platform/overview` e o reembolso passando a guardar `phone_hash` e `payer_hash`.
- Verificação: rodada 1 OK (estado `0ad14e49`), todos os CA1 a CA13 passaram (ver "Verificação").
- Base: `origin/dev` avançou com a #130 (`4cbc9705`); trazida por merge, sem conflito. A regressão local não foi rodada de novo nesta fase (`AGENTS.md`, "Quem roda o quê": a regressão reduzida é da verificação, e o CI do PR prova o conjunto com a base).
- Backlog: o `AGENTS.md` diz que não existe arquivo de backlog (a fila são as issues do GitHub); o passo de marcar `feito` no backlog não se aplica, e a conclusão fica registrada pelo PR e pelo merge.
- Decisões que quem ler precisa saber: as decisões D1 a D9 acima (em especial D1, a base da equipe, e D7, os alertas calculados na leitura).
- Limitações: erros por hora são em memória desde a subida do servidor (D6; a #193 traz a série); a referência visual `plataforma-inicio` é nova.
