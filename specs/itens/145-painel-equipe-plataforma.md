# 145 · RF-PNL-11 · Painel: equipe da plataforma

Origem: issue #145. Branch: `item/145-painel-equipe-plataforma`.
Tempos: especificar 5 · construir 70 (1 rodada de correção) · verificar 33 (regressão 29; 2 rodadas) · entregar 3

## 1. Objetivo

O Dono convida e desativa, pelo painel, quem faz parte da equipe da plataforma (Dono e Suporte), sem mexer no banco (RN-PNL-11).

Fora: trocar o papel de quem já está ativo (desativar e convidar de novo), reenviar convite, lista de desativados, envio real de e-mail (#176), "Minha conta" da equipe, impedir que uma academia convide o e-mail de alguém da equipe.

### Telas que este item pode mudar

- Nova: Plataforma › Equipe (`/plataforma/equipe`) e a janela "Convidar para a equipe".
- Moldura do painel (item novo "Equipe" no menu, só para o Dono): referências `plataforma-inicio`, `-organizacoes`, `-organizacao`, `-organizacao-acoes`, `-sugestoes`, `-sugestoes-vazio`, `-avisos`, `-avisos-notas`, `-avisos-novo`, `-cupons`, `-cupons-novo`, `-catalogo`, `-catalogo-graduacao`. Só o menu pode mudar nelas.

## 2. Requisitos

- R1. Só Dono ativo lista, convida e desativa; Suporte, contas de organização e anônimos são recusados no servidor. (RF-PNL-11)
- R2. A lista mostra os membros ativos: nome, e-mail, papel, duas etapas (ativa ou pendente) e último acesso. (D4)
- R3. O Dono convida por nome, e-mail e papel (Dono ou Suporte); a pessoa recebe um e-mail e passa a fazer parte da equipe. (RF-PNL-11, D1)
- R4. Conta nova define a senha pelo link do e-mail, válido por 7 dias e de uso único; conta que já tem senha entra com ela, sem mudança. (D1)
- R5. Não entra na equipe conta desativada, com vínculo ativo ou pendente com organização, nem quem já é membro ativo; quem foi desativado pode ser convidado de novo, com o papel escolhido. (RN-PNL-10, D3)
- R6. As duas etapas são exigidas de todo membro antes de qualquer rota do painel. (RN-ACE-17)
- R7. Desativar tira o acesso na hora: encerra as sessões e cancela os links de senha abertos. Ninguém desativa a si mesmo, e sempre sobra um Dono ativo. (RF-PNL-11, D5)
- R8. Convidar e desativar vão para a auditoria, sem organização, senha ou código.

## 3. Critérios de aceite

- CA1 (R1, R2). Dono lista: vêm só os ativos, com os cinco dados. Suporte, Coordenador e sessão anônima recebem 403/401 nas três rotas e nada é gravado. Suporte não vê "Equipe" no menu.
- CA2 (R3, R4, R6). Convidar e-mail sem conta: conta `ACTIVE` sem senha, linha de equipe com o papel, e-mail com `/redefinir-senha/<código>` (vence em 7 dias). Pelo link a senha é definida; o painel responde 403 `TWO_FACTOR_SETUP_REQUIRED` até ativar as duas etapas. Link usado ou vencido é recusado; "Esqueci minha senha" continua servindo.
- CA3 (R3, R4). Convidar e-mail com conta sem vínculo (maiúsculas diferentes): vira membro, mesmo `password_hash` e nome, nenhuma conta nova, e-mail com `/entrar`, sem código.
- CA4 (R5). E-mail de conta desativada ou com vínculo ativo ou pendente: 400 no campo `email`. Membro ativo: 409. Em nenhum caso há gravação nem e-mail.
- CA5 (R5). Nome vazio ou com mais de 120 caracteres, e-mail inválido ou papel fora de `OWNER`/`SUPPORT`: 400 no campo.
- CA6 (R7). Desativar um Suporte com sessão aberta: a sessão dele deixa de valer (401), o link pendente é recusado, o painel responde 403 num novo login e ele some da lista. Convidado de novo, volta ativo.
- CA7 (R7). Desativar a si mesmo: 409. Id desconhecido ou já desativado: 404. Na tela, a própria linha não tem "Desativar".
- CA8 (R8). `platform_staff.invited` e `platform_staff.deactivated`, ator `PLATFORM_OWNER` com a conta, sem organização; o conteúdo tem só o papel.
- CA9 (R1 a R3, R7). A tela abre dentro da moldura, com os quatro estados, sem rolagem lateral a 360 px, sem violação do axe nos dois temas; desativar pede confirmação.

## 4. Plano técnico

**Dados.** Migração `V<próximo livre>__platform_team.sql` (hoje V126), no padrão da V121:
- `grant insert, update on platform_staff` aos papéis que hoje têm `select` (a V96 deixou só leitura, à espera deste item);
- `platform_staff_rows()` `security definer`, com `execute` só para esses papéis: `account_id, name, email, role, two_factor, last_access_at` dos ativos (`account_two_factor` tem row-level security).

Sem tabela nova. O convite usa `password_reset` com validade de 7 dias.

**Back-end** (`backend/src/main/java/br/com/ctcore/`).
- A criar `platform/PlatformTeam.java` e `PlatformTeamController.java` (`PlatformStaff` já existe e continua sendo só a conferência de papel; usar `staff.requireOwner` e `staff.actor`).
- Convidar, em uma transação `OrganizationTransactions.provision(null, …)` (como `PlatformCoupons`): `pg_advisory_xact_lock(hashtext('platform.first_owner'))` (mesma trava de `FirstOwnerBootstrap`); conta por `lower(email)`; `set_config('app.account_id', …, true)` antes de ler `account_link`; recusas do R5; conta nova `ACTIVE` sem senha (`INVITED` sem vínculo vira `ACTIVE`); `insert … on conflict (account_id) do update set role = …, active = true`; se não há senha, cancela os `password_reset` abertos e cria um com 7 dias; auditoria. E-mail depois do commit.
- Desativar, na mesma trava: reconferir que quem chama ainda é Dono ativo (dois Donos se desativando ao mesmo tempo), recusar o próprio id, `active = false`, `SessionService.endAll(id, null)`, cancelar `password_reset` abertos, auditoria.
- `mail/EmailTemplate`: `PLATFORM_INVITE` (`mail.platform-invite`, segredo, link) e `PLATFORM_ADDED` (`mail.platform-added`, link, sem segredo), com textos em `messages.properties`; envio por `EmailService.send` com `ctcore.app.base-url`, como `EmailAccountMailer`.
- Atualizar os comentários de `identity/PlatformStaff` e `platform/FirstOwnerBootstrap` ("o papel operacional só lê").
- Reuso sem mudar: `AuthService.reset` (senha), `TwoFactorService.requiredFor` e `TwoFactorGateFilter` (já incluem a equipe), `SessionService` (área `PLATFORM`).

**API** (`docs/openapi.yaml`), só Dono:
- `GET /platform/staff` → `[{ accountId, name, email, role, twoFactor, lastAccessAt }]`.
- `POST /platform/staff` `{ name, email, role }` → 201 `{ id }`; 400 `VALIDATION` por campo (inclui conta não elegível, em `email`), 409 `CONFLICT` (já é membro), 403.
- `POST /platform/staff/{id}/deactivation` → 204; 404, 409 (a própria conta), 403.

**Front-end** (`frontend/src/`).
- A criar `features/platform/PlatformTeamPage.tsx` (e `.test.tsx`), `PlatformTeamDialog.tsx`, `usePlatformTeam.ts`, seguindo `PlatformCouponsPage`/`PlatformCouponDialog` (`DataTable`, `RowCard` abaixo de `sm`, `RowMenu`, `ConfirmDialog`, estados).
- `routes.ts` (`platformTeam`, `/plataforma/equipe`, área `platform`), `App.tsx`, `PlatformShell.tsx` (item só para `OWNER`, depois de Sugestões; `activeId`), `platformWrite.ts` (escopo `staff`), `i18n/pt-BR.json` (`platform.team.*`, `platform.menu.team`).
- MSW: a criar `mocks/platformTeam.ts`; rotas em `mocks/handlers.ts` (a constante `platformStaff` de lá é a conta de teste, não mexer no nome).
- Título "Plataforma › Equipe", botão "Convidar", janela "Convidar para a equipe" com o aviso das duas etapas. Último acesso vazio: "Nunca entrou".
- `visual/casos.ts`: `plataforma-equipe` e `plataforma-equipe-convidar`; a criar `e2e/plataforma-equipe.spec.ts`.

**Segurança e riscos.** A API passa a gravar em `platform_staff`: a barreira é `requireOwner` em toda escrita, com IT de perfil. O link vale 7 dias (como o convite, RN-ACE-13) e só o hash é guardado. O código não vai para log nem auditoria. A recusa por vínculo só aparece ao Dono, que já vê as organizações. Nada de dado de organização é lido (RN-PNL-01).

## 5. Tarefas

Etapa 1 (servidor):
- [x] T1. Detalhar a RF-PNL-11 em `docs/especificacao/17-painel-da-plataforma.md` com D1 a D5. Existe porque a regra vem antes do código. Prova: diff.
- [x] T2. Migração, `PlatformTeam`, controller, e-mails e OpenAPI. CA1 a CA8. Prova: `backend/src/test/java/br/com/ctcore/identity/PlatformTeamIT.java` (a criar, citando RF-PNL-11): `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlatformTeamIT -Djacoco.skip=true`; e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.

Etapa 2 (tela):
- [x] T3. MSW, hook, tela, janela, rota, menu e textos. CA1 (menu), CA7, CA9. Prova: `npx vitest related src/features/platform/PlatformTeamPage.tsx --run` e `npm run test:estrutura`.
- [x] T4. E2e da tela dentro da moldura (convidar, desativar, 360 px, axe nos dois temas). CA9. Prova: `npm run e2e:full -- plataforma-equipe`.
- [x] T5. Casos visuais novos e referências regeradas (as duas novas e as do painel que o menu muda, conferindo que só o menu mudou). CA9. Prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma" --workers=2`.

## 6. Decisões

- D1 (muda o comportamento; decidido pelo agente). **Como funciona o convite.** (a) tabela e tela próprias de aceite; (b) a pessoa já entra na equipe e recebe um link para criar a senha, pelo mecanismo de "nova senha", com 7 dias. Escolhida (b): é o mesmo caminho do primeiro Dono (RN-PNL-11), sem tabela nem tela nova, e sem acesso antes de senha e duas etapas. Quem já tem conta só recebe o aviso e entra com a senha que tem (como a RN-ACE-07), sem etapa de aceite. Consequência: a lista não mostra "convite pendente"; "duas etapas pendente" indica quem ainda não entrou, e o link vencido se resolve por "Esqueci minha senha".
- D2 (muda o comportamento; decidido pelo agente). **Quem vê a tela:** só o Dono, também para listar ("gerir a equipe", tabela de papéis). Alternativa: Suporte em leitura, sem pedido no requisito.
- D3 (muda o comportamento; decidido pelo agente). **Quem não entra:** conta desativada ou com vínculo ativo ou pendente com organização, a mesma regra do primeiro Dono (RN-PNL-10). Reconvidar um desativado reativa. Trocar papel é desativar e convidar.
- D4 (decidido pelo agente). Desativados saem da lista (a tela do canvas não tem situação); a história fica na auditoria.
- D5 (muda o comportamento; decidido pelo agente). Ninguém desativa a si mesmo. Como só um Dono ativo desativa, sempre sobra um. O Dono pode desativar outro Dono.
- D6. O item do menu muda só a moldura do painel, do módulo `painel`; não pede `sozinho`.
- Suposição: sem nota de versão, porque a mudança não é visível para as academias.

## Construção

- T1 — arquivos: `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-11) — prova: diff.
- T2 — arquivos: `V126__platform_team.sql`, `platform/PlatformTeam.java`, `PlatformTeamController.java`, `mail/EmailTemplate.java`, `messages.properties`, `docs/openapi.yaml`, comentários de `PlatformStaff` e `FirstOwnerBootstrap`, `identity/PlatformTeamIT.java` — prova: `verify -Dit.test=PlatformTeamIT` → 8 testes, 0 falhas; `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passou.
- T3 — arquivos: `PlatformTeamPage.tsx` (e `.test.tsx`), `PlatformTeamDialog.tsx`, `usePlatformTeam.ts`, `platformWrite.ts`, `PlatformShell.tsx`, `App.tsx`, `routes.ts`, `pt-BR.json`, `mocks/platformTeam.ts`, `mocks/handlers.ts`, `PlatformHomePage.test.tsx` (item novo no menu) — prova: `npm run test:estrutura` → 980 passaram; `vitest run src/features/platform src/mocks/platform src/mocks/msw.test.ts` → 106 testes, 1 falha (lista do menu), corrigida e `PlatformHomePage.test.tsx` → 9 passaram.
- T4 — arquivos: `e2e/plataforma-equipe.spec.ts` — prova: `npm run e2e:full -- plataforma-equipe` → 3 passaram.
- T5 — arquivos: `visual/casos.ts` e referências — prova: `test:visual:docker -- --update-snapshots -g "plataforma" --workers=2` → 60 passaram; comparação pixel a pixel das 26 alteradas: só a área x 28–89, y 404–451 (item "Equipe" do menu) mudou.

Testes do item: `lint` e `typecheck` → sem erro; `PlatformTeamPage.test.tsx` → 7 passaram; `baseComponentClasses` → 3 passaram; `infra/scripts/numeracao.sh` → passou; demais nas tarefas acima.

Desvios: o `vitest related` da página (prova da T3) puxa quase a suíte inteira, porque o `App` a importa; foi encerrado em 20 min sem resultado e trocado pelos testes da tela e da pasta do painel (arquivo compartilhado, AGENTS.md). A migração também amplia o `email_message_template_check` com os dois modelos novos (o plano não citava). O código de link recusado é `RESET_LINK_INVALID`.

Referências visuais: novas `plataforma-equipe-*` e `plataforma-equipe-convidar-*` (8); regeradas, só pelo item novo do menu, as 1440 claro e escuro de `plataforma-inicio`, `-organizacoes`, `-organizacao`, `-organizacao-acoes`, `-sugestoes`, `-sugestoes-vazio`, `-avisos`, `-avisos-notas`, `-avisos-novo`, `-cupons`, `-cupons-novo`, `-catalogo`, `-catalogo-graduacao` (26).

### Correção da entrega

Causa: produto. O CI do PR 1117 reprovou `frontend` e `e2e`. CI pegou o que o local não pegou: a régua de textos (`src/i18n/textos.test.ts`) e o menu do painel em `e2e/plataforma.spec.ts`.

- quatro textos de `platform.team` em Title Case (M1) — arquivos: `pt-BR.json`, `PlatformTeamPage.test.tsx`, `e2e/plataforma-equipe.spec.ts` — prova: `npx vitest run src/i18n src/features/platform` → 87 passaram; `lint` e `typecheck` → sem erro
- item "Equipe" na lista do menu — arquivo: `e2e/plataforma.spec.ts` — prova: `npm run e2e:full -- plataforma` → 13 passaram; depois dos textos, `-- plataforma-equipe` → 3 passaram

Referências visuais: regeradas pelos textos novos `plataforma-equipe-390-*` e `plataforma-equipe-convidar-*` (6), com `-g "plataforma-equipe" --update-snapshots` → 8 passaram.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 6ede55368e22c65f8204dc524341c8385549c957

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformTeamIT.permissionAndList` (só ativos; 401/403 nas três rotas, sem gravar); Suporte sem o item em `PlatformTeamPage.test`; `two_factor` verdadeiro e último acesso preenchido conferidos com `platform_staff_rows()` chamada pelo papel operacional num Postgres descartável com as migrações V1 a V126 |
| CA2 | PASSOU | `PlatformTeamIT.newAccount` e `expiredLink`; "Esqueci minha senha": `AuthService.requestReset` gera link para conta `ACTIVE` sem senha (lido, sem mudança no item) |
| CA3 | PASSOU | `PlatformTeamIT.existingAccount` |
| CA4 | PASSOU | `PlatformTeamIT.refused` |
| CA5 | PASSOU | `PlatformTeamIT.validation` |
| CA6 | PASSOU | `PlatformTeamIT.deactivate` |
| CA7 | PASSOU | `PlatformTeamIT.selfAndUnknown` e `deactivate` (404 no já desativado); própria linha sem ações em `PlatformTeamPage.test` |
| CA8 | PASSOU | `PlatformTeamIT.deactivate` (ações, ator, sem organização, só o papel) |
| CA9 | PASSOU | e2e 3 de 3 (moldura, 360 px, axe nos dois temas, confirmação); `PlatformTeamPage.test` (vazio, erro, sem permissão, cartões); carregando: `LoadingState` no código; visual 60 de 60 |

Comandos:
- `mvnw test` → 244 testes, 0 falhas (inclui os de contrato).
- `mvnw verify -Dit.test=PlatformTeamIT` → 8 testes, 0 falhas.
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → sem erro.
- `vitest run src/features/platform src/mocks/platform src/mocks/msw.test.ts src/test/baseComponentClasses` → 16 arquivos, 107 testes passaram (no lugar do `vitest related`, porque os demais alterados são compartilhados).
- `npm run e2e:full -- plataforma-equipe` → 3 passaram.
- `npm run test:visual:docker -- -g "plataforma" --workers=2` (sem atualizar) → 60 passaram.
- `bash infra/scripts/numeracao.sh` → sem repetição.

Regras de tela R1 a R15: sem achado.

Achados:
- sugestão, código, `PlatformTeamIT.permissionAndList` — afirmar `twoFactor` verdadeiro e `lastAccessAt` preenchido na linha do Dono; hoje o IT só vê os valores falso e nulo.
- sugestão, código, `PlatformTeamPage.tsx` (cartão abaixo de 640 px) — o selo "Pendente"/"Ativa" aparece sem o rótulo "Duas etapas", e não diz a que se refere.

### Rodada 2 — OK — 25/12/2026, estado 7e6a6b85db3ab5916dbbe9ec76bee5536e054b72

Conferida a correção da entrega (CI do PR 1117 em `2fa9692e`: 1 falha em `frontend`, `src/i18n/textos.test.ts`; 1 em `e2e`, menu em `plataforma.spec.ts`). Desde a rodada 1 mudaram quatro textos em `pt-BR.json`, os testes que os citam, a lista do menu no e2e, 6 referências de `plataforma-equipe` e o registro no arquivo do item.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA8 | PASSOU | `PlatformTeamIT` 8 de 8, rodado de novo; testes da pasta do painel |
| CA9 | PASSOU | e2e `plataforma` (13, inclui a tela e o menu); visual `plataforma` 60 de 60 sem atualizar; `textos.test.ts` verde |

Comandos (reforço "Tempo e falhas de CI": `src/i18n`, testes dos arquivos compartilhados e e2e das telas com o menu do painel):
- `npm run lint`, `typecheck`, `build` → sem erro; `test:estrutura` → 980 passaram.
- `vitest run src/i18n src/features/platform src/mocks/platform src/mocks/msw.test.ts src/routes src/test/baseComponentClasses` → 22 arquivos, 193 passaram.
- `npm run e2e:full -- plataforma` → 13 passaram.
- `npm run test:visual:docker -- -g "plataforma" --workers=2` → 60 passaram.
- `mvnw test` → 244, 0 falhas; `verify -Dit.test=PlatformTeamIT` → 8, 0 falhas; `numeracao.sh` → sem repetição.

Achados: nenhum obrigatório; as duas sugestões da rodada 1 continuam.

## Entrega

Painel da plataforma ganha a tela Equipe (`/plataforma/equipe`, só para o Dono): lista quem é Dono ou Suporte ativo, convida por e-mail e desativa. Quem é convidado entra na equipe e recebe um link de criação de senha (7 dias), pelo mesmo mecanismo do primeiro Dono; a tela e o menu "Equipe" aparecem só para o Dono. Migração `V126__platform_team.sql` (amplia o check de modelos de e-mail com os dois novos), rotas em `/api/v1` com contrato no `openapi.yaml`, auditoria de cada convite e desativação, e MSW para a tela.

Verificação: rodada 1 OK (estado 6ede55368e22c65f8204dc524341c8385549c957); rodada 2 OK (estado 7e6a6b85db3ab5916dbbe9ec76bee5536e054b72), correção da entrega após o CI do PR 1117 (textos da régua e menu do e2e). Testes do back-end `PlatformTeamIT` (8), `mvnw test` (244) e contrato; front com lint, typecheck, build, `test:estrutura`, testes da pasta do painel; e2e `plataforma-equipe` (3); visual `-g "plataforma"` (60, sem atualizar).

Decisões do agente (todas com `decidido pelo agente`): D1 convite por link de senha, sem tabela de aceite; D2 só o Dono vê a tela; D3 desativado ou vinculado a organização não entra, reconvidar reativa; D4 desativados saem da lista; D5 ninguém desativa a si mesmo; D6 o item do menu só muda a moldura do painel.

Desvios: o `vitest related` da página puxa quase a suíte inteira (o `App` a importa); foi trocado pelos testes da pasta do painel e das telas do item, como o AGENTS.md prevê para arquivo compartilhado. Referências `plataforma-*-1440` regeradas só pelo item novo do menu (26 imagens, diferença só na área do item "Equipe").

Limitações: a lista não mostra convite pendente (o convite é a própria entrada na equipe; "duas etapas pendente" indica quem não entrou). Os dois achados de sugestão da verificação ficam registrados e não bloqueiam.
