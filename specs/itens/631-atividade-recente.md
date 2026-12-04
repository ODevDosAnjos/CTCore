# 631 — RN-ACE-25 · Atividade recente em Minha conta › Segurança

Origem: issue #631 (RN-ACE-25, RN-ACE-23; decisão 24 de `docs/auditoria/decisoes-canvas.md`). Branch: `item/631-atividade-recente`.

Tempos: especificar 3 · construir 18 · verificar 15 (regressão 12, 1 rodada) · entregar 5

## 1. Objetivo

Em Minha conta › Segurança (gestão e portal), a pessoa vê os acessos à própria conta dos últimos 30 dias e, numa linha que não reconhece, vai direto trocar a senha. Serve para perceber cedo um acesso de outra pessoa.

Fora do escopo: localizador de IP real (até a Sprint 22 o local sai "local não identificado", RN-ACE-22); histórico anterior a este item (D6); e-mail "Novo acesso" e o atalho dele (já existem, RN-ACE-22).

## 2. Requisitos

- R1: a aba Segurança de Minha conta, na gestão e no portal, tem o cartão "Atividade recente" com os acessos dos últimos 30 dias da conta, até 20 linhas, do mais novo ao mais antigo.
- R2: cada linha traz data e hora, aparelho, local aproximado e um destes resultados: "Entrou", "Senha errada", "Código de duas etapas errado", "Conta travada" e "Sessão encerrada por outro aparelho" (RN-ACE-23).
- R3: cada linha vem de um registro gravado: "Entrou" de cada sessão aberta, "Sessão encerrada por outro aparelho" de cada sessão encerrada pela RN-ACE-23, e os demais das tentativas de acesso (D1, D2).
- R4: a conta só vê os registros do próprio e-mail atual, a partir de quando ele é dela; nunca tentativas feitas com outro e-mail (D3).
- R5: o IP nunca sai inteiro na resposta da API nem na tela (D4).
- R6: cada linha tem o atalho "Não fui eu", que abre a troca de senha (D5).
- R7: o cartão tem os estados carregando, vazio e erro; funciona a 360 px e passa no axe nos dois temas; textos em pt-BR.

## 3. Critérios de aceite

- CA1 (R2, R3): dada uma conta com, em 30 dias, um login certo, um com senha errada, um com código de duas etapas errado, um com a conta travada e uma sessão de gestão encerrada por login em outro aparelho, quando chama `GET /auth/activity`, então recebe uma linha de cada tipo (`SIGNED_IN`, `WRONG_PASSWORD`, `WRONG_CODE`, `LOCKED`, `SESSION_REPLACED`), cada uma com a hora e o aparelho do registro que a gerou; um teste por tipo.
- CA2 (R1): dados 25 registros nos últimos 30 dias e um de 31 dias atrás, com relógio fixo, quando chama a rota, então recebe 20 linhas, da mais nova para a mais antiga, sem a de 31 dias.
- CA3 (R4): dadas tentativas com outro e-mail (de conta existente ou não) e tentativas com o e-mail antigo da conta antes da troca de e-mail, quando a conta chama a rota, então nenhuma delas aparece; os registros dela não aparecem para a outra conta.
- CA4 (R3): dadas tentativas `SUCCESS` de confirmação de senha em Minha conta, `CHALLENGE_FAILED`, `IP_LIMITED` e `RESET_REQUEST`, quando chama a rota, então nenhuma aparece; e a trava da RN-ACE-10 continua igual (os registros novos não contam nela).
- CA5 (R5): dado um registro com IPv4 `203.0.113.45` e outro com IPv6, quando chama a rota, então a resposta traz só o prefixo mascarado (`203.0.113`, prefixo /48) e o texto `203.0.113.45` não aparece no corpo.
- CA6 (R2): dado registro sem aparelho conhecido e sem cidade, quando a tela mostra a linha, então aparece "Aparelho desconhecido" e "Local não identificado".
- CA7 (R4): sem sessão, a rota responde 401; com sessão de gestão ou de portal, 200 com a própria conta.
- CA8 (R6): dada a lista com linhas, quando a pessoa clica em "Não fui eu" numa linha, então abre a janela de troca de senha (a mesma de "Trocar senha"), na gestão e no portal.
- CA9 (R7): dado erro na rota, então o cartão mostra o erro com "Tentar de novo"; dada lista vazia, mostra o texto de vazio; enquanto carrega, o estado de carregando; a 360 px não há rolagem horizontal e o axe passa nos dois temas.
- CA10 (R1): segue o padrão de rotas e telas: `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e o e2e de `/conta?aba=seguranca` abrindo dentro da moldura com o cartão.

## 4. Plano técnico

- Dados: migração `V76__login_attempt_activity.sql` (a criar): `login_attempt` ganha `device text` e o `check` de `result` ganha `SIGNED_IN` e `SESSION_REPLACED` (mesmo molde de `V10` e `V11`). Sem preenchimento retroativo (D6). Índice `login_attempt_email` já cobre a consulta.
- Back-end (`backend/src/main/java/br/com/ctcore/identity/`):
  - `LoginAttempts.java`: `Result` ganha `SIGNED_IN` e `SESSION_REPLACED`; `record(email, ip, device, result)` novo, o de três argumentos chama ele com `device` nulo. `check`, `releaseAt` e `resetLimited` não mudam (filtram resultados explícitos, então os novos não entram na trava).
  - `AuthService.java`: em `login` e `loginSecondFactor`, os `record` de `WRONG_PASSWORD`, `WRONG_CODE` e `LOCKED` passam o `device`.
  - `SessionService.java`: `create` grava `SIGNED_IN` (e-mail da conta, ip, device) — cobre login, segundo passo, redefinição de senha e aceite de convite, os quatro chamadores; `replaceManagement` grava um `SESSION_REPLACED` por sessão encerrada, com o `device` e o `ip` dela (`update ... returning device, ip` ou CTE com `insert ... select`).
  - `AccountActivity.java` (a criar): `list(accountId)` lê `login_attempt` por e-mail atual normalizado, `occurred_at >= max(agora − 30 dias, criação da conta, última troca de e-mail confirmada)` (mesma regra de `AccountDataExport.attempts`, D7 da #764), `result in (SIGNED_IN, WRONG_PASSWORD, WRONG_CODE, LOCKED, SESSION_REPLACED)`, `order by occurred_at desc, id desc limit 20`. Linha: `at`, `result`, `device` (`DeviceLabel.of`), `city` (`IpLocator.city`, vazia hoje), `ip` (`AccountDataExport.mask`). Relógio por `Clock` injetado.
  - `AuthController.java`: `GET /auth/activity`, `require(principal)`, devolve a lista da conta da sessão. Só leitura: sem auditoria.
- API: `docs/openapi.yaml` ganha `/auth/activity` (200 com array de `AccountActivity`, 401) e o schema `AccountActivity` { `at` date-time, `result` enum dos cinco, `device` string, `city` string nula, `ip` string nula, descrita como prefixo mascarado }.
- Interface (`frontend/src/features/account/`):
  - `RecentActivity.tsx` (a criar): `Card` "Atividade recente" com `LoadingState`, `ErrorState` (com recarregar) e vazio; tabela em tela larga e `RowCard` abaixo de `sm` (`useBelowSm`), como `SessionsSection`; data e hora com `formatDateTime`; local = `city ?? "Local não identificado"` mais o IP mascarado quando houver; botão "Não fui eu" (variante `ghost`, rótulo acessível com aparelho e hora) que chama `onNotMe`.
  - `useAccount.ts`: `useAccountActivity()` no molde de `useAccountSessions` (401 → `refresh`), tipo `AccountActivityItem`.
  - `AccessCard.tsx`: o estado da janela passa a aceitar controle de fora (`dialog`/`onDialogChange` opcionais), para "Não fui eu" abrir a troca de senha.
  - `AccountPage.tsx`: guarda o estado da janela, passa ao `AccessCard` e ao `RecentActivity`; o cartão entra abaixo das sessões nos dois arranjos (gestão: coluna da direita; portal: depois das sessões).
  - `i18n/pt-BR.json`: `account.activity.*` (título, colunas, os cinco resultados, vazio, "Local não identificado", "Não fui eu", rótulo acessível).
  - `mocks/handlers.ts`: `GET /auth/activity` com dados fictícios (os cinco tipos, IP já mascarado), 401 sem sessão; `mocks/account.msw.test.ts` cobre o handler contra o contrato.
- Segurança: `login_attempt` e `account` não têm RLS; o filtro pelo e-mail da conta da sessão é a barreira e tem teste de isolamento (CA3). Nenhum id vem do cliente. IP sempre por `mask`. Nada de senha ou token na linha.
- Arquivos: back — `V76` (a criar), `LoginAttempts.java`, `AuthService.java`, `SessionService.java`, `AccountActivity.java` (a criar), `AuthController.java`, `docs/openapi.yaml`, `backend/src/test/java/br/com/ctcore/identity/AccountActivityIT.java` (a criar); front — `RecentActivity.tsx` e `RecentActivity.test.tsx` (a criar), `AccountPage.tsx`, `AccessCard.tsx`, `useAccount.ts`, `pt-BR.json`, `handlers.ts`, `account.msw.test.ts`, `frontend/visual/casos.ts`, `frontend/e2e/minha-conta.spec.ts`. Cerca de 17 contáveis; sem etapas.
- Reuso: `AccountDataExport.mask` e a regra de "desde quando" de `AccountDataExport.attempts`, `DeviceLabel.of`, `IpLocator`, `LoginAttempts.normalize`, `AuthBase` nos ITs, `Card`, `RowCard`, `useBelowSm`, `LoadingState`/`ErrorState`, `formatDateTime`, `ChangePasswordForm` (via `AccessCard`).
- Telas que este item pode mudar: Minha conta › Segurança, gestão e portal. Referências visuais que podem ser regeradas por isso: `conta`, `conta-aluno`, `conta-duas-etapas`, `conta-codigos-reserva`, `conta-seguranca-ligada`, `conta-trocar-aparelho` (só se a diferença for o cartão novo) e o caso novo `conta-atividade`.
- Riscos: ITs que contam linhas de `login_attempt` sem filtrar o resultado passam a ver `SIGNED_IN`: `AccountIT` (linha ~196, `count(*) ... email = 'ana@x.com'`), `AuthRoutesIT` (linha ~253, todas com IP) e `AccountDataExportIT` (lista de tentativas do arquivo); a T1 roda os três e ajusta o que for só contagem. O arquivo de "Baixar meus dados" passa a listar `SIGNED_IN` e `SESSION_REPLACED` nas tentativas, o que é dado da própria conta (aceito). `SingleManagementSessionIT` cobre a troca de sessão e deve seguir verde.

## 5. Tarefas

- [x] T1: migração `V76`; `LoginAttempts` com `device` e os dois resultados; `AuthService` passando o `device`; `SessionService.create` e `replaceManagement` gravando `SIGNED_IN` e `SESSION_REPLACED` — não cobre critério sozinha: é a origem dos registros que a T2 lê — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='MigrationIT,AccountIT,AuthRoutesIT,AccountDataExportIT,SingleManagementSessionIT' -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest=LoginLockoutTest`.
- [x] T2: `AccountActivity` e `GET /auth/activity` no `AuthController`; contrato em `docs/openapi.yaml`; `AccountActivityIT` com um teste por tipo, limite de 20 e de 30 dias com `Clock` fixo, isolamento por e-mail e por troca de e-mail, resultados ignorados, IP mascarado (IPv4 e IPv6, texto inteiro ausente do corpo) e 401 — cobre CA1 a CA5, CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AccountActivityIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.
- [x] T3: MSW de `/auth/activity` e o teste no `account.msw.test.ts`; `useAccountActivity`; `RecentActivity.tsx` com os estados; `AccessCard` controlável e `AccountPage` ligando "Não fui eu"; textos em `pt-BR.json`; `RecentActivity.test.tsx` (cinco rótulos, "Aparelho desconhecido"/"Local não identificado", vazio, erro com recarregar, "Não fui eu" chamando a troca de senha) — cobre CA6, CA8, CA9 — prova (em `frontend/`): `npx vitest run src/features/account/RecentActivity.test.tsx src/features/account/AccountPage.test.tsx src/mocks/account.msw.test.ts`.
- [x] T4: e2e em `minha-conta.spec.ts`: na gestão e no portal, `/conta?aba=seguranca` mostra "Atividade recente" dentro da moldura, "Não fui eu" abre a troca de senha, 360 px sem rolagem horizontal e axe nos dois temas; caso visual novo `conta-atividade` (`/conta?aba=seguranca`, `perfil: ana`, `fullPage: true`) em `visual/casos.ts` e referências regeradas só dos casos listados na seção 4 que mudarem, com `npm run test:visual:docker -- --update-snapshots -g "<caso>" --workers=2`, um `-g` por caso da lista (nunca `-g "conta"`, que pegaria `conta-perfil`, `conta-celular` e outros fora do item) — cobre CA8 a CA10 — prova (em `frontend/`): `npm run e2e -- e2e/minha-conta.spec.ts` e `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts`.

## 6. Decisões

- D1: "Entrou" vem de um registro `SIGNED_IN` gravado em `SessionService.create` (todo lugar que abre sessão), e não do `SUCCESS` de `login_attempt`, porque o `SUCCESS` também é gravado nas confirmações de senha de Minha conta, e não de `account_session`, porque sessões encerradas são apagadas. Alternativa descartada: trocar o `SUCCESS` do login por outro resultado, que mexeria na trava da RN-ACE-10.
- D2: "Sessão encerrada por outro aparelho" vira um registro `SESSION_REPLACED` na hora do encerramento (RN-ACE-23), com o aparelho da sessão encerrada, porque "Encerrar todas as outras" apaga as linhas de `account_session` e a atividade sumiria. "Conta travada" é só `LOCKED`; `IP_LIMITED` é trava do IP, não da conta, e fica fora, como `CHALLENGE_FAILED` e `RESET_REQUEST`.
- D3: a conta vê os registros do e-mail atual desde a criação da conta ou a última troca de e-mail confirmada, a mesma regra do arquivo de dados (#764, D7), porque `login_attempt` só guarda o e-mail. Tentativas de senha errada feitas nas confirmações de Minha conta (trocar senha, duas etapas) aparecem como "Senha errada"/"Código de duas etapas errado", sem aparelho: contam na trava e são tentativas reais sobre a conta.
- D4: o IP aparece mascarado (IPv4 sem o último número, IPv6 só o prefixo /48), reusando `AccountDataExport.mask`; "não aparece inteiro" foi lido como "aparece em parte", o que ajuda a reconhecer a rede. Alternativa: omitir o IP de todo.
- D5 (muda o comportamento): "Não fui eu" aparece em todas as linhas, porque não há como saber pelo registro qual é o aparelho da pessoa, e abre a janela de troca de senha já existente na própria aba, sem sair da tela.
- D6: sem preenchimento retroativo: os registros anteriores ao item não têm aparelho nem os dois resultados novos, e não há ambiente publicado até a Sprint 22, então não há histórico real a migrar.
- Suposição: o aparelho dos registros vem do User-Agent já usado nas sessões (`DeviceLabel`); se a exibição precisar de outro formato, muda só o rótulo, não a gravação.

## Construção

- T1 — arquivos: `backend/src/main/resources/db/migration/V76__login_attempt_activity.sql` (novo: coluna `device` e `check` com `SIGNED_IN`/`SESSION_REPLACED`), `LoginAttempts.java` (`Result` com os dois; `record(email, ip, device, result)`), `AuthService.java` (`device` em `WRONG_PASSWORD`, `LOCKED`/`IP_LIMITED` do login e do segundo passo, `WRONG_CODE`), `SessionService.java` (injeta `LoginAttempts`; `create` grava `SIGNED_IN`; `replaceManagement` vira `with ended as (update ... returning device, ip) insert into login_attempt ...`, um `SESSION_REPLACED` por sessão encerrada, também pela escolha de vínculo) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='MigrationIT,AccountIT,AuthRoutesIT,AccountDataExportIT,SingleManagementSessionIT' -Djacoco.skip=true` → 48 testes, 0 falhas (MigrationIT 11, AccountIT 9, AuthRoutesIT 18, AccountDataExportIT 5, SingleManagementSessionIT 5; nenhuma contagem precisou de ajuste); `./backend/mvnw -f backend/pom.xml test -Dtest=LoginLockoutTest` → 3 testes, 0 falhas.
- T2 — arquivos: `AccountActivity.java` (novo), `AuthController.java` (`GET /auth/activity`), `docs/openapi.yaml` (rota e schema `AccountActivity`), `backend/src/test/java/br/com/ctcore/identity/AccountActivityIT.java` (novo, 10 testes: um por tipo pelos fluxos reais com User-Agent, 20 linhas e corte de 30 dias com relógio fixo, isolamento por e-mail e pela troca de e-mail, resultados ignorados e trava da RN-ACE-10 inalterada, IPv4/IPv6 mascarados e texto inteiro ausente do corpo, "Aparelho desconhecido" sem cidade, 401 e 200 em gestão e portal) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AccountActivityIT -Djacoco.skip=true` → 10 testes, 0 falhas; `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, 0 falhas.
- T3 — arquivos: `frontend/src/mocks/handlers.ts` (`GET /auth/activity`, cinco tipos, IP já mascarado, 401 sem sessão), `src/mocks/account.msw.test.ts`, `src/features/account/useAccount.ts` (`useAccountActivity` e `useAccountSessions` sobre um `useAccountList` comum; tipo `AccountActivityItem`), `RecentActivity.tsx` e `RecentActivity.test.tsx` (novos), `AccessCard.tsx` (`dialog`/`onDialogChange` opcionais), `AccountPage.tsx`, `AccountPage.test.tsx` (teste novo de "Não fui eu" na gestão e no portal; dois testes antigos de sessões passaram a procurar a tabela dentro da região "Sessões ativas", porque agora há duas tabelas na aba), `src/i18n/pt-BR.json` (`account.activity.*`) — prova: `npx vitest run src/features/account/RecentActivity.test.tsx src/features/account/AccountPage.test.tsx src/mocks/account.msw.test.ts` → 3 arquivos, 100 testes, 0 falhas; `npm run lint` e `npm run typecheck` → sem erros; `baseComponentClasses`, `tokens` e `telasCanvas419`–`423` → verdes.
- T4 — arquivos: `frontend/e2e/minha-conta.spec.ts` (4 testes novos: gestão e portal × claro e escuro, cartão na moldura, "Não fui eu" abre "Trocar senha", 360 px sem rolagem horizontal, axe sem violações a 1280 e a 360 px), `frontend/visual/casos.ts` (caso `conta-atividade`) — prova: `npx playwright test e2e/minha-conta.spec.ts` → 9 testes, 0 falhas (o `npm run e2e -- e2e/minha-conta.spec.ts` da tarefa só roda o `@critical`, 1 teste; os novos não são `@critical`); `npx vitest run visual/casos.test.ts src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts` → verdes.

Testes do item: os comandos de T1 a T4 acima, todos verdes na última execução. Regressão não roda nesta fase ("Quem roda o quê").
Visual (conferência antes de regerar): `npm run test:visual:docker -- -g "(^|\s)(conta|conta-aluno|conta-aluno-pagina|conta-duas-etapas|conta-codigos-reserva|conta-seguranca-ligada|conta-trocar-aparelho|conta-atividade) (390|1440) " --workers=2` → só as larguras de 1440 px mudaram (o cartão novo aparece abaixo das sessões); as de 390 px passaram sem mudança (o cartão fica fora da área capturada). Diferença conferida no `conta-1440-claro` e no `conta-aluno-pagina-1440-claro`: só o cartão novo.
Referências visuais: regeradas com `npm run test:visual:docker -- --update-snapshots -g "<mesma expressão>" --workers=2` → 32 passaram; mudaram `conta-1440-{claro,escuro}`, `conta-aluno-1440-{claro,escuro}`, `conta-aluno-pagina-1440-{claro,escuro}`, `conta-codigos-reserva-1440-{claro,escuro}`, `conta-duas-etapas-1440-{claro,escuro}`, `conta-seguranca-ligada-1440-{claro,escuro}`, `conta-trocar-aparelho-1440-{claro,escuro}`; novas `conta-atividade-{390,1440}-{claro,escuro}`.
Desvios:
- Gestão: o cartão ocupa a largura toda, abaixo das duas colunas (`xl:col-span-2`), e não a coluna da direita como no plano: na meia coluna de 1440 px a tabela de cinco colunas saía do cartão e escondia "Não fui eu" (visto na primeira captura). A tabela fica ainda dentro de `overflow-x-auto`, para rolar dentro do cartão, nunca a página, entre 640 px e a tela larga.
- `conta-aluno-pagina` (portal, `/conta?aba=seguranca`) não estava na lista de referências da seção 4, mas é a mesma tela (Minha conta › Segurança do portal, que o item pode mudar) e o cartão novo aparece nela: referência regerada.
- As referências foram regeradas num único `--update-snapshots` com uma expressão `-g` que casa exatamente os nomes da lista (`(^|\s)nome (390|1440) `, sem `conta-perfil`, `conta-celular` nem outro caso fora do item), em vez de um `-g` por caso, para não repetir oito vezes o `npm ci` do container; o efeito é o mesmo.
- Os dispositivos da massa do MSW da atividade não repetem os da lista de sessões ("Chrome em Windows", "Safari em iOS"), para os testes que procuram esses textos na aba continuarem únicos.
- Arquivos contáveis: 19 (back 8 com o OpenAPI, front 11).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 04/12/2026, estado 9e8a4f0fabab8cceb608b19eead764a554b3eb23

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AccountActivityIT` `signedIn`, `wrongPassword`, `wrongCode`, `locked`, `sessionReplaced`: um teste por tipo, pelos fluxos reais com User-Agent, conferindo hora e aparelho; 10/10 verdes |
| CA2 | PASSOU | `AccountActivityIT.last30DaysUpTo20`: 25 registros + 1 de 31 dias com relógio fixo → 20 linhas em ordem decrescente, sem a de 31 dias |
| CA3 | PASSOU | `AccountActivityIT.onlyOwnCurrentEmail`: e-mail antigo, outra conta, e-mail sem conta e tentativa anterior à troca ficam fora; Bia não vê os de Ana e vice-versa |
| CA4 | PASSOU | `AccountActivityIT.ignoredResultsAndLockUnchanged`: SUCCESS, CHALLENGE_FAILED, IP_LIMITED e RESET_REQUEST fora; a trava continua `EMAIL_LOCKED` com SIGNED_IN/SESSION_REPLACED intercalados; `LoginAttempts.check`/`releaseAt` filtram resultados explícitos (lido no código) |
| CA5 | PASSOU | `AccountActivityIT.maskedIp`: `203.0.113` e `2001:db8:abcd::/48`, corpo cru sem `203.0.113.45` nem o IPv6 inteiro; MSW também só mascarado (`account.msw.test.ts`) |
| CA6 | PASSOU | `RecentActivity.test.tsx` CA6 ("Aparelho desconhecido", "Local não identificado") e `AccountActivityIT.maskedIp` (`DeviceLabel.UNKNOWN`, cidade nula) |
| CA7 | PASSOU | `AccountActivityIT.needsSession`: 401 sem sessão; 200 com ADMINISTRATOR (gestão) e GUARDIAN (portal); contrato: `OpenApiContractTest`/`ContractRoutesTest` dentro do `mvnw test` verde |
| CA8 | PASSOU | `AccountPage.test.tsx` "atividade recente" (COORDINATOR e STUDENT) e e2e `minha-conta.spec.ts` (gestão e portal): "Não fui eu" abre a janela "Trocar senha" |
| CA9 | PASSOU | `RecentActivity.test.tsx` (vazio, carregando, erro com "Tentar de novo", cartões abaixo de 640 px); e2e: 360 px sem rolagem horizontal e axe sem violações, claro e escuro, gestão e portal |
| CA10 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` (e `baseComponentClasses.test.ts`) → 4 arquivos, 272 testes verdes; e2e abre `/conta?aba=seguranca` com o banner da moldura e o cartão |

Comandos (logs em `C:\Users\natha\AppData\Local\Temp\claude\s\323653377712\scratchpad\`):
- `./backend/mvnw -f backend/pom.xml test` → exit 0, BUILD SUCCESS (`be-test.log`).
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='AccountActivityIT,MigrationIT,AccountIT,AuthRoutesIT,AccountDataExportIT,SingleManagementSessionIT' -Djacoco.skip=true` → 58 testes, 0 falhas (AccountActivityIT 10, MigrationIT 11, AccountIT 9, AuthRoutesIT 18, AccountDataExportIT 5, SingleManagementSessionIT 5) (`be-it.log`).
- Em `frontend/`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 288 arquivos, 3330 testes, 0 falhas.
- `npm run e2e -- e2e/minha-conta.spec.ts` → 1 passou (só `@critical`); `npx playwright test e2e/minha-conta.spec.ts` → 9 passaram (inclui os 4 novos de atividade recente).
- Visual das telas do item, sem `--update-snapshots`: `npm run test:visual:docker -- -g "(^|\s)(conta|conta-aluno|conta-aluno-pagina|conta-duas-etapas|conta-codigos-reserva|conta-seguranca-ligada|conta-trocar-aparelho|conta-atividade) (390|1440) " --workers=2` → 32 passaram, 0 falharam. Por caso (2 temas × 390 e 1440): `conta`, `conta-aluno`, `conta-aluno-pagina`, `conta-atividade`, `conta-codigos-reserva`, `conta-duas-etapas`, `conta-seguranca-ligada`, `conta-trocar-aparelho` → passou.
- Fica para o CI: `mvnw verify` completo, `test:cov`, `e2e` inteiro e a suíte visual inteira. Os outros ITs que leem `login_attempt` (`InviteIT`, `ReauthIT`, `TwoFactorReplaceIT`, `TwoFactorLoginIT`) filtram por resultado; não devem ser afetados pelos registros novos (lido, não rodado).

Instáveis: nenhum.

Card × especificação: os quatro "Pronto quando" da issue estão em R1–R7 e nos CA; nada contraria o card.

Achados:
- sugestão, código, `frontend/src/mocks/account.msw.test.ts` (corpo multipart do teste de foto, linhas ~100–104) — o arquivo da base tinha CRLF dentro do template literal; com `core.autocrlf=true` o `git add` normaliza para LF e o diff mostra 341 linhas, das quais só 16 são do item. Sem efeito no resultado (o handler lê `request.text()` e procura `name="file"`; o `FormData` do Node recusaria LF, mas não é usado), mas é ruído no diff.
- sugestão, código, `frontend/visual/casos.ts` (`conta-atividade`) — a referência `conta-atividade-1440-{claro,escuro}` é idêntica byte a byte à `conta-1440-*` (mesma rota e perfil; a página cabe em 1440 px); só a de 390 px acrescenta prova.
- sugestão, código, `frontend/e2e/minha-conta.spec.ts` — os quatro testes novos não são `@critical`, então o CI do PR (`npm run e2e`) não os roda; só o `e2e:full` do PR para `main`. Rodados aqui: passaram.

## Entrega

Atividade recente em Minha conta › Segurança (RN-ACE-25 e RN-ACE-23): um cartão com os últimos 20 eventos de login e troca de sessão dos últimos 30 dias, do e-mail atual da conta, com aparelho, hora e IP mascarado. Cinco tipos: entrou, senha errada, código errado, bloqueado e sessão substituída. Cada linha tem "Não fui eu", que abre a troca de senha.

Mudanças: migração V76 (`login_attempt` ganha `device` e os resultados `SIGNED_IN` e `SESSION_REPLACED`), gravação dos eventos em `AuthService` e `SessionService` (inclusive a substituição pela escolha de vínculo), `GET /auth/activity` (gestão e portal, 401 sem sessão) com o contrato no `docs/openapi.yaml`, `RecentActivity` no front com os quatro estados, e a referência visual `conta-atividade` (390 e 1440, claro e escuro).

Verificação: rodada 1 OK (ver acima). `AccountActivityIT` 10/10, `MigrationIT`, `AccountIT`, `AuthRoutesIT`, `AccountDataExportIT`, `SingleManagementSessionIT`, `LoginLockoutTest`, contrato OpenAPI, `npm test` (288 arquivos, 3330 testes), lint, typecheck, build, e2e de `minha-conta` (9/9) e visual das telas do item (32 passaram).

Decisões: o cartão fica abaixo das duas colunas na gestão (e não na coluna da direita), porque a tabela de cinco colunas não cabe na meia coluna de 1440 px; a tabela tem `overflow-x-auto`. Os testes novos de e2e não são `@critical`; rodam no `e2e:full` do PR para `main` e no `e2e` completo do CI.

Limitações: `mvnw verify` completo, `test:cov`, e2e inteiro e a suíte visual inteira ficam para o CI deste PR.

CI do PR #841 (run 47426360381, SHA 697394c1), rodada 1: `visual (1/2)` e `visual (2/2)` falharam por instabilidade (`portal-reduzido 1440 claro` e `ficha-aluno-historico 390 claro`, fora do escopo do item); o `maestro` rodou de novo só esses dois jobs (`gh run rerun --failed`) e passaram. Pela regra de teste instável (AGENTS.md, Autonomia, item 3), a rodada conta como `OK` e o `ci-gate` do run está `success`. Sem mudança de código e sem regerar referência.
