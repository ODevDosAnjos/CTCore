# 114 — RF-AUD-01 · Configurações › Auditoria

Origem: issue #114 (RF-AUD-01, RN-AUD-05; `docs/especificacao/03-auditoria-e-lgpd.md`; canvas `Historico.dc.html`, só o conteúdo da aba). Branch: `item/114-configuracoes-auditoria`.
Tempos: especificar 4 (2 rodadas) · construir 39 (2 rodadas) · verificar 61 (regressão 52, 2 rodadas) · entregar 4

## 1. Objetivo

Aba Auditoria em Configurações › Dados e segurança: o Coordenador e o Administrador veem quem fez o quê, quando e onde, com filtros por período, pessoa, unidade e área.

Fora do escopo: painel do registro com antes e depois, motivo e atalho (RF-AUD-02, #115); exportar CSV (RF-AUD-03, #116); as abas Importar e exportar e Acesso do suporte; o Histórico da ficha do aluno (já existe, RF-ALU-03, não muda); mudar o que é gravado na auditoria.

## 2. Requisitos

- R1 (RF-AUD-01): a lista mostra, do mais recente para o mais antigo e paginada, quando, quem (nome e perfil), o que aconteceu, onde e a área.
- R2 (RF-AUD-01, D5): filtros por período, pessoa, unidade e área, combináveis e gravados no endereço.
- R3 (RN-AUD-05, D1): o Coordenador vê a organização inteira; o Administrador, só registros das suas unidades; Professor e perfis do portal não veem.
- R4: nenhum registro de outra organização aparece (filtro no código e RLS).
- R5 (R9 das regras de tela, D3): nenhum código de ação, de entidade ou de perfil aparece na tela.
- R6 (RF-ORG-09, D6): a aba Auditoria é a primeira de Dados e segurança e o Administrador passa a ter o item no menu; Duas etapas continua só do Coordenador.

## 3. Critérios de aceite

- CA1 (R1): dado o Coordenador e registros em datas diferentes, quando chama `GET /api/v1/audit`, então recebe página de 25, do mais recente para o mais antigo, cada item com data e hora, nome e perfil de quem fez, ação, nome do objeto quando houver (D4), unidade (nula = toda a organização) e área; sem `before`, `after`, `ip` nem motivo.
- CA2 (R1): dado registro de Sistema, Portal, Site ou equipe da plataforma, então o tipo do ator vem no item e a tela mostra "Sistema", "Portal", "Site", "Suporte da Plataforma" ou "Equipe da Plataforma"; dos dois últimos, sem nome de pessoa.
- CA3 (R2): dado `from`/`to`, `actorId`, `unitId` ou `area`, sozinhos ou juntos, então só vêm os registros que atendem a todos (dias no fuso `America/Sao_Paulo`, pontas incluídas); `total` acompanha.
- CA4 (R2): dado `area` desconhecida, data inválida, `to` antes de `from`, `page` menor que 1 ou `size` fora de 25/50/100, então erro com o campo, pelo mesmo padrão de `EmailHistory.parse` (422).
- CA5 (R3): dado o Administrador da unidade A, então não vê registros da unidade B nem registros sem unidade; `unitId=B` devolve lista vazia; pessoas e unidades das opções de filtro vêm só do alcance dele.
- CA6 (R3): dado Professor, Aluno ou Responsável, quando chama a lista ou as opções, então 403; sem sessão, 401.
- CA7 (R4): dado Coordenador da organização X, então nada da organização Y aparece na lista nem nas opções, inclusive com `actorId` ou `unitId` de Y (lista vazia).
- CA8 (R5): toda ação que o back-end grava tem texto em pt-BR e área; um teste reprova ação nova sem texto ou prefixo sem área; ação desconhecida na tela mostra "Outra Alteração".
- CA9 (R1, R2): a aba tem carregando, vazio, sem resultado, erro e sem permissão; funciona a 360 px (cartões) e passa no axe nos dois temas; filtros sobrevivem a recarregar a página.
- CA10 (R6): o Coordenador vê as abas Auditoria (padrão) e Duas etapas; o Administrador vê o item Dados e segurança no menu e só a aba Auditoria; o Professor não tem o item e, ao digitar o endereço, é levado ao Início dele, na moldura do portal, sem nada da auditoria (D7).

## 4. Plano técnico

- Dados: não muda (sem migração; `audit_log` de V5 com os índices `audit_log_org_time` e `audit_log_org_entity`; nada a acrescentar em `infra/seed`).
- API (`docs/openapi.yaml`):
  - `GET /api/v1/audit?from&to&actorId&unitId&area&page&size` → `PageResponse` de `{id, at, actorType, actorName, actorProfile, action, subject, unit: {id, name} | null, area}`.
  - `GET /api/v1/audit/filters` → `{people: [{id, name}], units: [{id, name}]}`: contas distintas com registro no alcance (só `actor_type` `ACCOUNT` e `PORTAL`) e unidades do alcance.
  - `area`: `STUDENTS`, `FINANCIAL`, `AGENDA`, `COMMUNICATION`, `SETTINGS`, `ACCESS`. Leitura não grava auditoria.
- Back-end:
  - A criar `backend/src/main/java/br/com/ctcore/audit/AuditArea.java`: enum com os prefixos de ação (parte antes do ponto) de cada área, mais as exceções por ação (D2).
  - A criar `audit/AuditLog.java` e `audit/AuditLogController.java`, no modelo de `student/EmailHistory` e `EmailHistoryController`: `requireManagement` (Coordenador ou Administrador) e `permissions.effective(who).get(Permission.AUDIT) != Access.NONE` (não usar `permissions.require(..., null)`); `OrganizationTransactions`; `a.organization_id = :org` sempre; para o Administrador, `a.unit_id in (:reach)` com `who.units()` (vazio = UUID zero). `unitId` fora do alcance devolve vazio (nunca "sem filtro"). `PageRequest.of`, `MultiFilter.date`, ordem `occurred_at desc, id desc`.
  - `subject`: subconsulta só das linhas da página, por `entity_type`: `student`, `charge` (nome do aluno da cobrança), `teacher`, `training_class`, `plan`, `account`. `entity_id` é texto e nem sempre UUID (nome de imagem, chave de recurso): converter só com `case when a.entity_id ~ '^[0-9a-f-]{36}$' then a.entity_id::uuid end`.
- Interface (dentro de `ManagementShell`, sem rota nova):
  - A criar `frontend/src/features/data-security/AuditTab.tsx` com `ListPage`, `RowCard`, `period` e `sections` (pessoa, unidade, área; uma opção cada, `single`), no modelo de `features/emails/EmailList.tsx`; sem busca se `ListPage` permitir omitir `searchPlaceholder`; sem prefixo de consulta (única lista da página, mas trocar de aba não pode levar filtro para Duas etapas). Na tabela, data e hora em colunas separadas (R1 das regras de tela), com `formatDate` e `formatTime` e os textos `audit.columns.date` e `audit.columns.time` (no lugar de `when`), como em `EmailList.tsx`; o cartão do celular pode mostrar as duas na mesma linha.
  - `DataSecurityPage.tsx`: `useTabParam` com `["auditoria", "duas-etapas"]`; a aba `duas-etapas` só entra com `REQUIRE_ADMIN_TWO_FACTOR` (`usePermissions`).
  - `routes.ts`: a rota `dataSecurity` passa de `REQUIRE_ADMIN_TWO_FACTOR` para `AUDIT` (menu, índice de Configurações e guarda saem do mapa).
  - Textos em `i18n/pt-BR.json`: `dataSecurity.tabs.audit` e `audit.*` (colunas, áreas, atores, filtros, vazios, `actions.<prefixo_acao>`, `unknown`). O rótulo da ação procura `audit.actions.X` e depois reaproveita `students.record.history.actions.X`. O `subject`, quando existe, aparece depois do texto da ação.
  - MSW: `frontend/src/mocks/handlers.ts` ganha as duas rotas, com dados fictícios de datas fixas, 403 para Professor e portal e recorte por unidade do Administrador.
- Segurança: permissão no servidor nas duas rotas; isolamento por organização e unidade; a resposta não leva valores, IP nem motivo; nome de aluno anonimizado sai como o banco guarda (anonimizado); nome de pessoa da plataforma nunca sai.
- Arquivos: a criar, `AuditArea.java`, `AuditLog.java`, `AuditLogController.java`, `backend/src/test/java/br/com/ctcore/audit/AuditLogIT.java`, `AuditAreaTest.java`, `AuditTab.tsx`, `AuditTab.test.tsx`, `frontend/src/test/auditoriaAcoes.test.ts`, `frontend/e2e/auditoria.spec.ts`; a alterar, `docs/openapi.yaml`, `DataSecurityPage.tsx` e `.test.tsx`, `routes.ts`, `pt-BR.json`, `mocks/handlers.ts`, `features/permissions/buildMenu.test.ts`, `features/units/SettingsIndexPage.test.tsx`, `e2e/duas-etapas.spec.ts`, `visual/casos.ts`.
- Reuso: `PageResponse`, `PageRequest`, `MultiFilter`, `OrganizationTransactions`, `Permissions`; `ListPage`, `RowCard`, `PeriodFilter`, `Tabs`, `useTabParam`; `historicoAcoes.test.ts` como modelo do teste de textos.
- Telas que este item pode mudar: Configurações › Dados e segurança (abas Auditoria e Duas etapas); menu lateral do Administrador (item novo) em toda tela de gestão vista por ele; índice de Configurações do Administrador.
- Riscos: ações montadas em tempo de execução (`"payment_attempt." + status`, variáveis `action`) escapam de uma busca por literal: o teste de textos lista esses casos à mão. Aba padrão muda: testes e o caso visual atuais de Duas etapas passam a usar `?aba=duas-etapas`.

## 5. Tarefas

Etapa 1: servidor e contrato (um commit).

- [x] T1: `AuditArea` com os prefixos e exceções (D2) e `AuditAreaTest`, que lê os fontes e reprova prefixo de ação sem área — cobre CA8 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=AuditAreaTest`
- [x] T2: `AuditLog`, controller, as duas rotas no OpenAPI e `AuditLogIT` (lista, filtros, erros, perfis, unidades, outra organização; banco limpo por `truncate ... cascade`, relógio fixo) — cobre CA1 a CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AuditLogIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

Etapa 2: tela (um commit).

- [x] T3: MSW, textos de todas as ações e `auditoriaAcoes.test.ts` (inclui caso negativo) — cobre CA8 — prova: em `frontend/`, `npx vitest run src/test/auditoriaAcoes.test.ts`
- [x] T4: `AuditTab`, abas em `DataSecurityPage` e permissão da rota, com os testes da tela e dos menus — cobre CA2, CA9, CA10 — prova: `npx vitest run src/features/data-security src/features/permissions/buildMenu.test.ts src/features/units/SettingsIndexPage.test.tsx` e `npm run test:estrutura`
- [x] T5: e2e `auditoria.spec.ts` (abre dentro da moldura, filtro no endereço, 360 px, Administrador) e ajuste de `duas-etapas.spec.ts` — cobre CA9, CA10 — prova: `npm run e2e:full -- auditoria duas-etapas`
- [x] T6: visual: caso `configuracoes-dados-seguranca` passa a ser a Auditoria, caso novo para Duas etapas, e regerar as referências afetadas pelo menu do Administrador, listando no PR as que mudaram — cobre CA9, CA10 — prova: `npm run test:visual:docker -- --update-snapshots --workers=2`
- [x] T7: em `AuditTab.tsx` e `pt-BR.json`, trocar a coluna "Quando" por Data e Hora (R1), ajustar `AuditTab.test.tsx` se preciso e regerar as referências de `configuracoes-dados-seguranca` (achado da rodada 1 da verificação) — cobre CA9 — prova: em `frontend/`, `npx vitest run src/features/data-security/AuditTab.test.tsx` e `npm run test:visual:docker -- --update-snapshots --workers=2 -g "configuracoes-dados-seguranca"`

## 6. Decisões

- D1 (muda o comportamento): o Administrador vê só o registro cuja unidade (`audit_log.unit_id`) é uma das dele; registro sem unidade (organização inteira, contas, e algumas ações de aluno como vínculo de responsável) fica só com o Coordenador. Motivo: leitura literal da RN-AUD-05, sem risco de vazar dado de outra unidade. Alternativa: incluir registros sem unidade de alunos ou contas do alcance dele, com consulta por tipo de entidade.
- D2: área derivada no servidor pelo prefixo da ação. Alunos: `student`, `guardian`, `enrollment`, `portal_request`, `deletion_request`, `term_acceptance`, `benefit`. Financeiro: `charge`, `payment*`, `plan`, `payable`, `subscription*`, `invoice_attempt`, `coupon`. Agenda: `agenda_event`, `no_class_day`, `lesson`, `class`. Comunicação: `announcement`, `portal_announcement`, `notification`, `platform_notice`, `release_note`, `suggestion`. Acesso: `account`, `link`, `invite`, `platform_staff`, `teacher.access_*`, `teacher.invite_resent`, `teacher.management_*`. Configurações: os demais (`organization`, `unit`, `modality`, `age_range`, `teacher`, `terms`, `audit`, `import_file`). Benefício é Alunos, como no canvas e no Histórico da ficha.
- D3 (muda o comportamento): a lista mostra todos os registros, inclusive os de rotina (notificação lida, rascunho de matrícula), porque a auditoria é completa (RN-AUD-02). Alternativa: esconder os internos.
- D4: "O que aconteceu" é o texto da ação mais o nome do objeto (aluno, professor, turma, plano, conta), sem montar frases com valores; antes e depois é do painel (#115).
- D5 (muda o comportamento): sem período escolhido, a lista mostra tudo (5 anos), paginada; o canvas sugere "últimos 7 dias". Motivo: igual às outras listas e sem registro escondido. "Pessoa" lista só contas com registro; Sistema e Site não são opção.
- D6 (muda o comportamento): o Administrador passa a ter Dados e segurança no menu (RN-AUD-05 exige o acesso), e a aba padrão do Coordenador passa a ser Auditoria (ordem do RF-ORG-09). Muda só o mapa de rotas, não o componente da moldura, por isso sem `sozinho`.
- D7 (muda o comportamento; ajuste pedido pela rodada 1 da verificação, causa `especificação`): o Professor que digita o endereço vai para o Início dele, como em todo endereço de gestão (issue 789), em vez de ver "sem permissão" como o CA10 dizia. Motivo: é o padrão de rotas que já existe, e o servidor continua respondendo 403 (CA6). Alternativa: uma tela "sem permissão" só para este endereço, diferente dos demais.
- Suposição: não há arquivo de notas de versão no repositório (elas são publicadas pelo painel da plataforma); o item não cria nenhuma. Se houver, entra na construção.
- Suposição: o volume atual dispensa índice novo para os filtros por pessoa e área; se a lista ficar lenta na organização de referência (RNF-01), entra índice em `(organization_id, actor_id, occurred_at)`.

## Construção

- T1 — arquivos: `audit/AuditArea.java`, `AuditAreaTest.java` — prova: `mvnw test -Dtest='AuditAreaTest,OpenApiContractTest,ContractRoutesTest'` → passou.
- T2 — arquivos: `audit/AuditLog.java`, `AuditLogController.java`, `AuditLogIT.java`, `docs/openapi.yaml` — prova: `mvnw verify -Dit.test=AuditLogIT` → 7 testes, 0 falhas; contrato na prova da T1. Commit da etapa 1: 30666018.
- T3 — arquivos: `i18n/pt-BR.json`, `test/auditoriaAcoes.test.ts`, `mocks/handlers.ts` — prova: `vitest run src/test/auditoriaAcoes.test.ts` → 2 passaram.
- T4 — arquivos: `features/data-security/AuditTab.tsx`, `AuditTab.test.tsx`, `DataSecurityPage.tsx` e `.test.tsx`, `routes.ts`, `routes.test.ts`, `buildMenu.test.ts`, `SettingsIndexPage.test.tsx` — prova: `vitest run` desses arquivos, `auditoriaAcoes` e `routes.test.ts` → 100 passaram; `npm run test:estrutura` → verde.
- T5 — arquivos: `e2e/auditoria.spec.ts`, `e2e/duas-etapas.spec.ts` — prova: `npm run e2e:full -- auditoria duas-etapas` → os 3 de duas-etapas passaram; `auditoria` corrigido (seção de filtro já aberta, clique no lugar de `check`) e rodado de novo → 2 passaram. Segue o padrão de rotas e telas (a tela abre dentro da moldura).
- T6 — arquivos: `visual/casos.ts` e referências — prova: `npm run test:visual:docker -- --update-snapshots --workers=2 -g "administrador|-admin|configuracoes|cobrancas-previa|cobrancas-recebimentos|novidades-sugestoes-vazio|sem-acesso|conta-notificacoes|assinatura-faixa"` → 224 passaram. Conferidas por imagem: Auditoria 1440 claro e 390 escuro, modalidades do Administrador 1440.

Testes do item: `lint` e `typecheck` verdes; unitários, IT e e2e acima.
Contagem de arquivos contáveis: 20.
Desvios:
- D2: o prefixo `term` (ação `term.accepted`) entrou em Alunos, junto de `term_acceptance`.
- CA10: o Professor que digita o endereço é levado ao Início dele, na moldura do portal (issue 789), como nos demais endereços de gestão, em vez de ver "sem permissão".
- A etapa teve commit por exigência do AGENTS.md ("Item é uma issue só").
- O visual foi regerado só pelos casos que podem mostrar o menu do Administrador, não pela suíte inteira.
- `routes.test.ts` (acesso de `dataSecurity` para a gestão) ajustado, fora da lista de arquivos do plano.
Referências visuais:
- `configuracoes-dados-seguranca` (4): a tela passou a abrir na Auditoria.
- `configuracoes-duas-etapas` (4, novas): caso novo da aba Duas etapas.
- `configuracoes` (4): o Administrador ganhou Dados e Segurança no índice.
- `configuracoes-modalidades-administrador` e `configuracoes-unidade-pagamentos-admin` (1440, 4): item novo no menu do Administrador.


### Correção da rodada 1

- CA10 (especificação): já atendido pela fase 2 (D7); o código não mudou.
- T7, coluna "Quando" trocada por Data e Hora (R1); o cartão do celular continua numa linha — arquivos: `AuditTab.tsx`, `AuditTab.test.tsx`, `i18n/pt-BR.json` — prova: `npx vitest run src/features/data-security/AuditTab.test.tsx src/test/auditoriaAcoes.test.ts` → 11 passaram; `npm run lint` e `typecheck` verdes; `npm run test:visual:docker -- --update-snapshots --workers=2 -g "configuracoes-dados-seguranca"` → 4 passaram (1440 claro conferida por imagem).
Referências visuais: `configuracoes-dados-seguranca-1440-claro` e `-escuro` (as de 390 não mudaram).


## Verificação

### Rodada 1 — CORRIGIR_ESPEC — 25/12/2026, estado 2e095bedceded94d34c1f0a5e8319bb09e804f5a

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT.list` (7 testes, 0 falhas); consulta lida: sem before/after, IP nem motivo |
| CA2 | PASSOU | `AuditLogIT.actorTypes`; `AuditTab.test` CA2 |
| CA3 | PASSOU | `AuditLogIT.filters` (pontas no fuso de São Paulo, filtros combinados, `total`) |
| CA4 | PASSOU | `AuditLogIT.invalid` |
| CA5 | PASSOU | `AuditLogIT.reach`; e2e do Administrador |
| CA6 | PASSOU | `AuditLogIT.forbidden` (403 e 401 nas duas rotas) |
| CA7 | PASSOU | `AuditLogIT.isolation` |
| CA8 | PASSOU | `AuditAreaTest`, `auditoriaAcoes.test.ts` (com caso negativo), `AuditTab.test` CA8; única ação composta em execução (`payment_attempt.*`) está listada no teste |
| CA9 | PASSOU | `AuditTab.test` (estados, axe nos dois temas), e2e a 360 px, filtro no endereço |
| CA10 | NÃO PASSOU | Coordenador e Administrador conforme o critério; o Professor que digita o endereço vai para o Início e não vê "sem permissão" (`AuditTab.test`, "o Professor que digita o endereço", e desvio anotado em Construção) |

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → verdes.
- `mvnw test` → 247 testes, 0 falhas; `mvnw verify -Dit.test=AuditLogIT` → 7, 0 falhas.
- `vitest run src/features/data-security buildMenu.test SettingsIndexPage.test routes.test auditoriaAcoes` → 6 arquivos, 100 testes, 0 falhas. O `vitest related` dos arquivos da tela foi encerrado depois de ~8 min: `DataSecurityPage` entra pelo `App` e puxa quase a suíte inteira (AGENTS.md: rodam o teste próprio e os das telas do item; o resto é do CI).
- `npm run e2e:full -- auditoria duas-etapas` → 5 passaram.
- `npm run test:visual:docker -- -g "configuracoes|administrador|-admin" --workers=2`, sem `--update-snapshots` → 184 passaram, 0 falhas (inclui `configuracoes-dados-seguranca`, `configuracoes-duas-etapas`, `configuracoes`, `configuracoes-modalidades-administrador`, `configuracoes-unidade-pagamentos-admin`, 1440 e 390 onde há, claro e escuro).
- Visual: referências da Auditoria conferidas por imagem (1440 claro, 390 escuro). Regras R1 a R15 conferidas: só a R1 falha.

Achados:
- obrigatório, especificação, CA10 (seção 3) — esperado: o Professor no endereço vê "sem permissão"; observado: é levado ao Início, como nos demais endereços de gestão (issue 789); evidência: `AuditTab.test.tsx`, `expectTeacherAtHome`; corrigir: reescrever o CA10 (e R6, se preciso) com o comportamento existente. O código não muda.
- obrigatório, código, `frontend/src/features/data-security/AuditTab.tsx`, coluna `when` (`formatDateTime`) — esperado: regra R1 de `docs/design/README.md` ("data e hora em colunas separadas"), como em `features/emails/EmailList.tsx` (colunas Data e Hora); observado: uma coluna "Quando" com "20/10/2026 10h05"; evidência: `visual/referencias/configuracoes-dados-seguranca-1440-claro.png`; corrigir: duas colunas (`formatDate` e `formatTime`), textos `audit.columns.date`/`time` no lugar de `when`, ajustar a frase "Data e hora com `formatDateTime`" do plano técnico e regerar as 4 referências de `configuracoes-dados-seguranca` (o cartão do celular pode continuar numa linha só).
- sugestão, código, `AuditTab.tsx`, coluna `who` — nome e perfil na mesma célula ("Ana (Coordenador)"); pela R1 o perfil pode ganhar coluna própria.
- sugestão, código, `frontend/src/routes.ts`, comentário acima de `dataSecurity` — ainda diz "a única aba pronta é Duas etapas, só do Coordenador"; atualizar.
- sugestão, código, `AuditTab.tsx`, `/audit/filters` — se falhar, Pessoa e Unidade ficam sem opções, sem aviso.
- sugestão, código, `AuditLogIT` — o nome do objeto (`subject`) só é conferido para aluno; falta um caso para professor, turma, plano, conta ou cobrança.

### Rodada 2 — OK — 25/12/2026, estado 082d757411d3c9bd7e576db76c958284e3ada985

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AuditLogIT` rodado de novo: 7 testes, 0 falhas |
| CA2 | PASSOU | `AuditLogIT`; `AuditTab.test` |
| CA3 | PASSOU | `AuditLogIT` |
| CA4 | PASSOU | `AuditLogIT` |
| CA5 | PASSOU | `AuditLogIT`; e2e do Administrador |
| CA6 | PASSOU | `AuditLogIT` |
| CA7 | PASSOU | `AuditLogIT` |
| CA8 | PASSOU | `AuditAreaTest` (em `mvnw test`), `auditoriaAcoes.test.ts`, `AuditTab.test` |
| CA9 | PASSOU | `AuditTab.test`, e2e a 360 px com filtro no endereço, visual |
| CA10 | PASSOU | texto reescrito (D7); `AuditTab.test` (Coordenador, Administrador, Professor levado ao Início) e e2e |

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → verdes.
- `mvnw test` → 247 testes, 0 falhas; `mvnw verify -Dit.test=AuditLogIT` → 7, 0 falhas.
- `vitest run src/features/data-security buildMenu.test SettingsIndexPage.test routes.test auditoriaAcoes` → 6 arquivos, 100 testes, 0 falhas. Sem `vitest related`: os arquivos da tela entram pelo `App` e puxam quase a suíte inteira (AGENTS.md: o resto é do CI).
- `npm run e2e:full -- auditoria duas-etapas` → 5 passaram. Segue o padrão de rotas e telas.
- `npm run test:visual:docker -- -g "configuracoes|administrador|-admin" --workers=2`, sem `--update-snapshots` → 184 passaram, 0 falhas (inclui os 4 casos de `configuracoes-dados-seguranca`).

Achado da rodada 1 sobre a R1: corrigido (colunas Data e Hora, conferidas nas referências 1440 claro e escuro, e no `AuditTab.test`).

A `origin/dev` avançou (#1057, #1096), sem ação de auditoria nova no código de produção; a entrega traz a base como de costume.

Achados: nenhum obrigatório. Seguem abertas as 4 sugestões restantes da rodada 1 (perfil em coluna própria, comentário de `dataSecurity` em `routes.ts`, aviso se `/audit/filters` falhar, `subject` só testado para aluno).

## Entrega

- O que muda: aba Auditoria em Configurações › Dados e segurança (lista paginada de 25, do mais recente, com filtros por período, pessoa, unidade e área gravados no endereço); `GET /api/v1/audit` e `GET /api/v1/audit/filters`; área derivada do prefixo da ação (`AuditArea`); Dados e segurança no menu do Administrador; aba Auditoria como padrão.
- Verificação: rodada 2 OK (estado 082d757411d3c9bd7e576db76c958284e3ada985). Regressão local da verificação: `mvnw test` 247 passaram; `AuditLogIT` 7 passaram; Vitest dos 6 arquivos da tela e das rotas 100 passaram; e2e `auditoria` e `duas-etapas` 5 passaram; visual de `configuracoes` 184 passaram.
- Decisões (em "Decisões"): D1 o Administrador só vê registros com unidade dele; D3 a lista mostra também os registros de rotina; D5 sem período, mostra tudo paginado; D6 Dados e segurança no menu do Administrador; D7 o Professor que digita o endereço vai para o Início.
- Limitações: `vitest related` da tela não rodado localmente (puxa quase a suíte inteira; o CI roda). Seguem abertas as 4 sugestões da rodada 1 (perfil em coluna própria, comentário de `dataSecurity` em `routes.ts`, aviso se `/audit/filters` falhar, `subject` testado só para aluno).
- Regressão local nesta fase: não rodada (a regressão é da verificação; o CI do PR prova o conjunto com a base).
