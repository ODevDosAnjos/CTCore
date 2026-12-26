# 921 — Unidades: lista sem Nome curto e unidade com as abas Dados, Modalidades, Recebimento e Regras

Origem: issue #921 (Sprint 11.6 · Telas, item P34; módulo: configurações) e a nota herdada da P14 no comentário dela; RF-ORG-02, RF-ORG-04, RN-ORG-15 (`docs/especificacao/01`), RN-PAG-04a, RF-PAG-01 (`11`), RN-COB-17, RN-MAT-16a, RF-MOD-03; decisões 64 e 65 de `docs/auditoria/decisoes-canvas.md`; R1 a R15 de `docs/design/README.md`. Depende de #892, #894 e #919 (fechadas). Branch: `item/921-unidade-com-abas`.

Tempos: especificar 2 · construir 42 · verificar 54 (regressão 48) (1 rodada) · entregar 5

## 1. Objetivo

Deixar Configurações › Unidades só com o que a 1.0 usa: a lista perde o Nome curto e a unidade passa de cinco abas para quatro (Dados, Modalidades, Recebimento e Regras), com o fuso deduzido do estado do endereço, para quem cuida da unidade (Coordenador e Administrador).

Fora do escopo: levar a conexão de pagamento para a organização (#1006); links públicos, diretório, aula experimental e autocadastro (Atualizações, #155 a #162 e #169); débito automático (#103); a tabela de permissões dos perfis; apagar as colunas `short_name` do banco; mudar telas do portal.

## 2. Requisitos

- R1 (RF-ORG-02, RN-ORG-15): a lista, a "Nova unidade" e a configuração não mostram nome curto; a API não o devolve nem o altera. (D1)
- R2 (RF-ORG-02): na lista, "Alunos Ativos" continua centralizado.
- R3 (RF-ORG-04): a unidade tem as abas Dados, Modalidades, Recebimento e Regras, com a aba ativa em `?aba=data|modalities|payments|rules`. (D2)
- R4 (RF-ORG-04): a aba Dados não tem campo de fuso, modalidades nem o bloco "Vale para todas as unidades" (que sai de todas as abas).
- R5: o servidor define o fuso da unidade pelo estado do endereço, deduzido do CEP, ao criar e ao salvar; sem CEP, `America/Sao_Paulo`. (D3)
- R6 (RF-MOD-03): a aba Modalidades traz as modalidades oferecidas, gravadas na hora, e o link "Gerenciar Modalidades da Organização".
- R7 (RF-ORG-04, RN-PAG-04a): a aba Recebimento (antes "Cobrança") traz conexão, meios online, chave Pix, "Pix na chave", dia de vencimento e taxa de matrícula, sem débito automático e sem taxas por meio. (D4)
- R8 (RF-ORG-04, RN-COB-17, RN-MAT-16a, RF-ACE-09): a aba Regras tem três seções, nesta ordem: Lembretes, Pedidos pelo Portal e Permissões do Professor (com "Ver Tabela de Permissões"), com os textos de D6.
- R9 (R10): Divulgação sai (diretório, links, limite de aulas experimentais) e a chave do Professor "Ver Aulas Experimentais" não aparece; salvar a unidade não muda os valores guardados desses campos. (D5)

## 3. Critérios de aceite

- CA1 (R1, R2): na lista, tabela e cartão não têm "Nome Curto" e "Alunos Ativos" está no centro; "Nova unidade" não tem o campo; `GET /units`, `GET /units/{id}`, `/units/mine` e `/units/reachable` não trazem `shortName` nem `shortNameAdjusted`; `PATCH /units/{id}/short-name` responde 404; criar unidade continua funcionando, inclusive com nome repetido.
- CA2 (R3): abrir a unidade mostra as quatro abas nessa ordem; `?aba=rules` e F5 mantêm a aba; `?aba=nada`, `?aba=links` e `?aba=teacher` abrem Dados.
- CA3 (R3): o aviso de Mercado Pago e a notificação abrem `?aba=payments`; o atalho de lembretes em Em atraso e o "Voltar à Unidade" da tabela de permissões (e o link de chave desligada) abrem `?aba=rules`.
- CA4 (R3): um erro 400 do servidor em `settings.reminders*`, `settings.portalRequests*` ou `settings.teacherPermissions*` marca e abre a aba Regras; em `settings.dueDay` e demais de cobrança, Recebimento; nos outros, Dados.
- CA5 (R4): a aba Dados não mostra fuso, modalidades nem "Vale para todas as unidades", e nenhuma outra aba mostra o bloco.
- CA6 (R5): salvar (PUT) ou criar unidade com CEP 01001-000 grava `America/Sao_Paulo`; 69005-000, `America/Manaus`; 69900-000, `America/Rio_Branco`; 53990-000, `America/Noronha`; sem CEP, `America/Sao_Paulo`; a mudança de fuso entra na auditoria de `unit.update`; o `timezone` mandado no corpo é ignorado.
- CA7 (R6): na aba Modalidades, marcar grava na hora; a recusa 409 lista as turmas; "Salvar/Descartar" só aparece nessa aba se houver alteração pendente de outra aba.
- CA8 (R7): Recebimento não mostra "Débito Automático"; desligar os quatro meios visíveis bloqueia o salvar na tela e o servidor responde 400 em `settings.onlineMethods`, mesmo com `automaticDebit: true`.
- CA9 (R8): a aba Regras mostra as três seções na ordem; ligar e desligar um lembrete, um pedido e uma permissão e salvar persiste; o conflito de edição (409 `EDIT_CONFLICT`) continua listando as diferenças.
- CA10 (R9): não há aba Divulgação nem "Ver Aulas Experimentais"; depois de salvar, `directoryEnabled`, `trialLinkEnabled`, `selfRegistrationLinkEnabled`, `trialLimit`, `teacherPermissions.trialClasses` e `onlineMethods.automaticDebit` têm o valor anterior.
- CA11 (R1 a R9): as telas alteradas mantêm carregando, vazio, erro e sem permissão (Administrador de outra unidade e Professor continuam sem acesso), funcionam a 360 px, passam no axe nos dois temas e abrem dentro da moldura.

## 4. Plano técnico

**Telas que este item pode mudar:** Configurações › Unidades (lista e janela Desativar), Nova unidade, configuração da unidade (todas as abas); fundo dos casos `busca-global*`, que é a lista de Unidades.

**Banco:** sem migração. `unit.short_name`, `short_name_adjusted` e `unit_short_name_history` ficam como identificador interno, gerado na criação e no cadastro da organização.

**API (`backend/src/main/java/br/com/ctcore/organization/`, `docs/openapi.yaml`, `frontend/src/mocks/handlers.ts`):**

- A criar `UnitTimezone.of(String cep)` (função pura): pelos 8 dígitos, `69900000-69999999` é `America/Rio_Branco`; `69000000-69899999` (AM e RR), `76800000-76999999` (RO) e `78000000-79999999` (MT e MS) são `America/Manaus`; `53990000-53999999` é `America/Noronha`; o resto e nulo, `America/Sao_Paulo`.
- `UnitSettings.update` grava `timezone = UnitTimezone.of(next.postalCode())` e `flat()` passa a incluir `timezone`. `UnitCreation` grava o fuso no insert. MSW faz o mesmo no PUT e no POST.
- Nome curto: apagar `UnitController.adjustShortName`/`ShortNameRequest`, `UnitList.adjustShortName` e `UnitShortNames` (só os testes o usam); tirar `shortName` de `UnitList.UnitSummary`, `UnitSettings.UnitDetail` e `UnitChoice`, e `UnitScope.Reachable`. `ShortName.generate`, `LastChange.UNIT_ACTIONS` e o rótulo de auditoria `unit.short_name.update` ficam (criação e histórico).
- `UnitUpdate.OnlineMethodSwitches.validated`: o "ao menos um meio" deixa de contar `automaticDebit`.
- Contrato, resto do PUT: não muda.

**Interface (`frontend/src/features/units/`):**

- `UnitSettingsPage`: `TABS = ["data","modalities","payments","rules"]`; `tabOfServerField` e `tabOfProblem` (`reminders.*` é `rules`); aba Modalidades com `UnitModalitiesSection`; aba Regras compondo `UnitRemindersTab`, uma seção de pedidos (vinda de `UnitLinksTab`) e `UnitTeacherTab`, cada uma no `Card` que já existe; rodapé Salvar/Descartar oculto em `modalities` sem alteração; tirar de `differences` as linhas de link de aula experimental, autocadastro e limite. `toBody`/`toDraft` continuam mandando os campos escondidos como vieram.
- `UnitDataTab`: sai modalidades, fuso, nome curto e `ShortNameDialog`.
- `UnitPaymentsTab` e `useUnitSettings.ONLINE_KEYS`: a tabela e a regra "ao menos um" usam só os quatro meios visíveis; título do último cartão vira "Mensalidade e Matrícula".
- `UnitTeacherTab`: lista sem `trialClasses`; ganha o link "Ver Tabela de Permissões" (hoje em `OrganizationRulesCard`).
- Apagar `OrganizationRulesCard.tsx`, `UnitLinksTab.tsx`, `ShortNameDialog.tsx` e os testes deles.
- `UnitsPage` (coluna), `NewUnitPage` (campo e `shortNameOf`), `useUnits`, `UnitScopeProvider`, `features/users/UnitChecks.tsx`, `features/teachers/GrantAccessDialog.tsx` (tipos).
- Links: `features/charges/OverduePage.tsx` e `features/users/PermissionsTablePage.tsx` passam a `?aba=rules`.
- i18n `pt-BR.json`: aba `payments` = "Recebimento", `modalities`, `rules`; textos de D6; apagar chaves mortas (`units.shortName`, `units.adjust`, `units.dialog.*`, `units.new.shortName*`, `unitSettings.shortName*`, `timezone*`, `links.*` menos pedidos, `trialLink`, `selfRegistrationLink`, `orgRules.*`, `fees.automaticDebit`, `teacher*.trialClasses` se nada mais usar); `aboutHelp` = "Texto curto sobre a unidade.", `coverRemoveSummary` = "A foto de capa é apagada.", `removeSummary` = "A foto é apagada.". `funcoesFora1Excecoes.ts` fica vazio.

**Especificação:** RF-PAG-01 (`11`) e a citação "Cobrança" em RF-MOD-03, se houver, passam a "Recebimento"; RF-ORG-04 registra que o meio "débito automático" e a chave de aulas experimentais do Professor entram com as funções deles (D4, D5).

**Segurança:** sem rota nova; permissões de unidade não mudam. Uma rota a menos.

**Riscos:** muitos testes citam `shortName` em dados de exemplo (o `typecheck` aponta os tipados); testes e e2e citam as abas antigas; contagem de pendências e cenários do MSW usam o mesmo `unitDetail`.

## 5. Tarefas

Etapa 1 — servidor e contrato

- [x] T1: `UnitTimezone` usado na criação e no PUT, auditoria, contrato e MSW. Cobre CA6. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=UnitSettingsIT,UnitCreateIT -Djacoco.skip=true` (um caso para cada um dos quatro fusos).
- [x] T2: meio online sem contar débito automático, no servidor e no MSW. Cobre CA8. Prova: o mesmo comando com `-Dit.test=UnitSettingsIT`.

Etapa 2 — Nome curto sai

- [x] T3: tirar rota e campos do servidor, contrato, MSW, lista, "Nova unidade", tipos e `ShortNameDialog`; ajustar `UnitListIT`, `UnitBase`, `UnitRouteIT`, `LastChangeIT`, `UnitCreateIT`, `UnitSettingsIT`. Cobre CA1. Prova: esses ITs, `-Dtest='OpenApiContractTest,ContractRoutesTest'`, `npm run typecheck` e `npx vitest run src/features/units src/mocks/units.msw.test.ts`.

Etapa 3 — as quatro abas

- [x] T4: abas, Dados, Modalidades e Recebimento, apagando `OrganizationRulesCard`; links `?aba=`. Cobre CA2 a CA5, CA7, CA8. Prova: `npx vitest run src/features/units src/features/charges/OverduePage.test.tsx src/features/users/PermissionsTablePage.test.tsx src/routes.test.ts`.
- [x] T5: aba Regras com as três seções e os textos, sem Divulgação; exceções de texto vazias; especificação (RF-PAG-01, RF-ORG-04). Cobre CA9, CA10. Prova: `npx vitest run src/features/units src/i18n` e `npm run test:estrutura`.

Etapa 4 — jornada e visual

- [x] T6: ajustar os e2e (`configuracao-unidade`, `unidades`, `nova-unidade`, `modalidades`, `estado-no-endereco` e os que citam nome curto ou abas antigas), com as quatro abas a 360 px dentro da moldura. Cobre CA11. Prova: `npm run e2e:full -- configuracao-unidade unidades nova-unidade modalidades estado-no-endereco`.
- [x] T7: casos visuais em `frontend/visual/casos.ts` e `telas.visual.ts`: sai `-links` e `-professor`, `-lembretes*` viram `-regras*` (o primeiro em página inteira), entra `-modalidades`; regerar só as referências das telas listadas e apagar as órfãs. Cobre CA11. Prova: `npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade|busca-global" --workers=2`.

## 6. Decisões

- D1 (decisão do agente, muda o comportamento): o nome curto sai das telas e da API (inclusive o ajuste único); as colunas ficam no banco como identificador interno. Motivo: a RN-ORG-15 diz que a unidade não tem nome curto, e apagar dado é reservado ao dono. Alternativas: só esconder na tela (deixa a rota de ajuste viva) ou remover as colunas.
- D2 (decisão do agente): ids `data`, `modalities`, `payments`, `rules`; `data` e `payments` mantêm os links já gravados. Endereço antigo (`reminders`, `links`, `teacher`) abre Dados, como manda a regra 4 de rotas; os links do próprio sistema são atualizados.
- D3 (decisão do agente, muda o comportamento): o estado é deduzido das faixas do CEP, sem campo novo nem consulta externa (o endereço da unidade é uma linha só, sem UF). Fernando de Noronha, que é distrito de PE, é o quarto fuso. Alternativas: consultar a porta de CEP (falha externa mudaria o fuso) ou pedir a UF na tela. Sem migração: não há produção e o seed é todo do RJ; unidade antiga se acerta ao ser salva.
- D4 (decisão do agente, muda o comportamento): o meio "Débito Automático" não aparece em Recebimento, porque a função é da #103 (Atualizações) e R10 proíbe mostrar o que não funciona; o valor guardado não muda. A #103 traz a chave de volta.
- D5 (decisão do agente, muda o comportamento): "Ver Aulas Experimentais" não aparece nas permissões do Professor (aula experimental é de Atualizações). Diretório, links e limite ficam guardados no servidor, sem tela.
- D6 (decisão do agente): textos da aba Regras. Seção "Lembretes": `remindersEnabledHelp` = "Cobranças em aberto são lembradas por e-mail nos dias marcados abaixo."; o aviso "Param quando a cobrança é paga, cancelada, renegociada ou vai para conferência." fica dentro da seção. Seção "Pedidos pelo Portal": "O que o aluno pode pedir pelo portal. Com o pedido desligado, ele vê o contato da unidade."; nota "Pedir o encerramento fica sempre disponível. Pedidos já enviados seguem até a resposta.". Seção "Permissões do Professor": "O que os Professores desta unidade podem fazer nas turmas deles."; o aviso do que o Professor nunca vê fica como está.
- D7: o rodapé Salvar/Descartar some na aba Modalidades quando não há nada pendente, porque ali cada caixa já grava.
- D8: não é `sozinho` e não ganha outro módulo: as mudanças em Em atraso, tabela de permissões e janela de acesso do professor são só endereço de link e tipo, sem mudar tela.
- D9: a nota da P14 (faixa de Modalidades citando "Configurações › Unidade") já está resolvida: o texto atual de `modalities.readOnlyBanner` não cita o menu.
- Suposição: não há produção; se houvesse unidade real fora de UTC−3, D3 pediria migração para acertar o fuso sem esperar o salvar.

Segue o padrão de rotas e telas: conferido por `npm run test:estrutura` e pelo e2e da T6.

## Construção

- T1: `UnitTimezone`, `UnitSettings`, `UnitCreation`, contrato, MSW. Prova: `mvnw verify` com `-Dit.test=UnitSettingsIT,UnitCreateIT,UnitListIT,UnitRouteIT,LastChangeIT,UnitReachableIT,UnitSettingsRouteIT -Djacoco.skip=true`: 50 testes, 0 falhas.
- T2: `UnitUpdate`, MSW, contrato. Prova: o caso de `UnitSettingsIT` na execução acima: passou.
- T3: servidor, contrato, MSW, lista, "Nova unidade", tipos, `UnitShortNames` e `ShortNameDialog` apagados. Prova: ITs acima; `OpenApiContractTest,ContractRoutesTest,ShortNameTest,UnitUpdateValidationTest` passaram depois das mudanças do contrato; `typecheck` limpo; vitest abaixo.
- T4: `UnitSettingsPage`, `UnitDataTab`, `UnitPaymentsTab`, links `?aba=rules`, `OrganizationRulesCard` apagado. Prova: vitest abaixo.
- T5: `UnitRequestsCard` (novo), `UnitRemindersTab`, `UnitTeacherTab`, `UnitLinksTab` apagado, i18n, especificação (RF-PAG-01, RF-ORG-04, RF-ACE-09). Prova: vitest abaixo e `npm run test:estrutura`: 45 arquivos, 959 testes.
- T6: `configuracao-unidade`, `unidades`, `nova-unidade`, `modalidades`, `estado-no-endereco`. Prova: `npm run e2e:full` desses specs: 19 passaram.
- T7: `visual/casos.ts`. Prova: `test:visual:docker -- --update-snapshots -g "configuracoes-unidade|busca-global" --workers=2`: 68 passaram. A conferência sem atualizar fica para a verificação.

Testes do item: vitest (`features/units`, `OverduePage`, `PermissionsTablePage`, MSW de unidades e configuração, `i18n`, `features/teachers`, `visual/casos`): 26 arquivos, 609 testes, 0 falhas. `lint` e `typecheck` limpos.

Regressão: não rodada nesta fase (é da verificação).

Arquivos contáveis (backend e frontend, sem imagens): 59.

Desvios:

- A seção de pedidos virou o arquivo `UnitRequestsCard.tsx`.
- `VISIBLE_TEACHER_KEYS` esconde a chave na unidade; `TEACHER_KEYS` não mudou porque a tabela de permissões usa a posição.
- Saiu `ShortName.validate`, sem uso depois de apagada a rota; saíram duas exceções de `textosExcecoes.ts`; chave nova `unitSettings.teacherText`.
- `RF-ACE-09` também ajustada (passou a citar a aba Regras).
- `modalidades.spec` e o caso visual da recusa passaram a abrir a aba Modalidades.
- Commits por etapa no branch, como manda o AGENTS.md.

Referências visuais (`frontend/visual/referencias`):

- Regeradas: `configuracoes-unidade`, `-dados`, `-desativar`, `-modalidades-recusa`, `-nova`, `-pagamentos`, `-pagamentos-admin`, `-pagamentos-desconectado`, `-pagamentos-expirado`, `-unica`, `configuracoes-unidades`, `busca-global`, `-inicial`, `-vazia` (só as imagens que mudaram).
- Novas: `configuracoes-unidade-modalidades`, `-regras`, `-regras-desligado`.
- Apagadas: `configuracoes-unidade-lembretes`, `-lembretes-desligado`, `-links`, `-professor`.

Não é do item: nada.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado 71d5c1f043218dff9f19ce5a2000138bc11871b5

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `UnitRouteIT` (PATCH short-name 404), `UnitCreateIT` (sem `shortName` na criação; nome repetido), `UnitSettingsIT` (detalhe sem `shortName`); lista, `mine` e `reachable` pelos records e pelo contrato (`mvnw test`); `UnitsPage`/`NewUnitPage` no vitest; e2e; referência `configuracoes-unidades` com "Alunos Ativos" no centro e sem a coluna |
| CA2 | PASSOU | `UnitSettingsPage.test` (CA1, CA8 `?aba=`) e e2e (`?aba=links` abre Dados) |
| CA3 | PASSOU | `PaymentBanners.test`, `OverduePage.test`, `PermissionsTablePage.test` e e2e "Voltar à Unidade"; `notificationActions` segue `?aba=payments` |
| CA4 | PASSOU | `UnitSettingsPage.test` (#638 CA8, #748 CA4, CA17) |
| CA5 | PASSOU | `UnitSettingsPage.test` (#921 CA5/CA7), e2e das quatro abas; `OrganizationRulesCard` apagado |
| CA6 | PASSOU | `UnitSettingsIT.timezoneFromPostalCode` (quatro fusos, sem CEP, corpo ignorado, auditoria) e `UnitCreateIT.timezoneFromPostalCode` |
| CA7 | PASSOU | `UnitSettingsPage.test` (rodapé), e2e `modalidades` (grava na hora, recusa 409) |
| CA8 | PASSOU | `UnitSettingsIT` (400 em `settings.onlineMethods` com `automaticDebit: true`); e2e sem "Débito Automático"; bloqueio na tela conferido por teste temporário (os quatro desligados: Salvar desabilitado, nenhum PUT), apagado depois |
| CA9 | PASSOU | e2e (três seções na ordem, lembretes e pedidos), `UnitSettingsPage.test` (CA17 permissões; 409 lista as diferenças) |
| CA10 | PASSOU | `UnitSettingsPage.test` CA17 (PUT mantém links, limite, `trialClasses`, `automaticDebit`) e CA8 (diretório) |
| CA11 | PASSOU | vitest (estados e axe nos dois temas), e2e a 360 px na moldura, visual das telas |

Comandos (em `frontend/` e `backend/`):

- `npm run lint`, `typecheck`, `build`: passaram. `test:estrutura`: 959 testes, 0 falhas.
- `mvnw test`: 242, 0 falhas.
- ITs (`LastChangeIT`, `UnitCreateIT`, `UnitListIT`, `UnitRouteIT`, `UnitReachableIT`, `UnitSettingsRouteIT`, `UnitSettingsIT`): todos passaram; `UnitSettingsIT` só na 3ª execução (ver Instáveis).
- `vitest related` (26 arquivos alterados, sem os compartilhados): 106 arquivos, 1752 testes, 0 falhas. Testes próprios (`features/units`, MSW, `i18n`, `visual`): 19 arquivos, 462, 0 falhas.
- `e2e:full` dos 5 specs do item: 19 passaram.
- Visual `-g "configuracoes-unidade|busca-global"`, sem atualizar: 65 passaram e 3 falharam (`regras` 1440 claro e escuro, `pagamentos-admin` 1440 escuro); os 4 casos 1440 desses dois nomes, repetidos 3 vezes com `--workers=1`: 4/4, 3/4 (`regras` escuro), 4/4. Todo caso bateu com a referência ao menos uma vez.
- R1 a R15: nada novo achado nas telas mexidas ("Última alteração" no topo é anterior ao item).
- `origin/dev` andou um commit (#736), sem arquivo em comum.

Instáveis:

- Visual `configuracoes-unidade-regras` 1440 (claro 1 falha em 4; escuro 2 em 4) e `-pagamentos-admin` 1440 escuro (1 em 4): "Failed to take two consecutive stable screenshots"; a altura do print inteiro alterna (1704/3016 e 1404/2383). Máquina com outros agentes usando o Docker. Mesma família da #707, cujo caso (`-professor`) este item substitui.
- `UnitSettingsIT`: 2 de 3 execuções com o PostgreSQL do contêiner recusando conexão ("in recovery mode", "not yet accepting connections"); ambiente. 3ª: 21/21.

Achados (nenhum obrigatório):

- sugestão, código, `frontend/visual/casos.ts` (`-regras`, `-regras-desligado`) — estabilizar a captura de página inteira: o CI visual roda sem repetição; comentar na #707.
- sugestão, código, `UnitSettingsPage.test.tsx` — não há teste permanente do bloqueio na tela com os quatro meios desligados (CA8).
- sugestão, código, `frontend/src/i18n/pt-BR.json` (`payKinds`) — reformatação sem relação com o item.
- sugestão, código, `visual/telas.visual.ts`, `e2e/{barra-360px,inicio-coordenador,unidade-do-topo}.spec.ts` e testes da agenda — dados simulados ainda mandam `shortName`, que a API não tem mais.

## Entrega

- O que muda: a unidade perde o Nome curto (lista, criação, detalhe, rota de PATCH e validação, contrato e MSW). A tela de configuração da unidade vira abas Dados, Modalidades, Recebimento e Regras, com o link `?aba=<id>`; Débito Automático sai dos meios online, e o fuso horário da unidade é derivado do CEP (`timezoneFromPostalCode`).
- Verificação: rodada 1 OK no estado `71d5c1f043218dff9f19ce5a2000138bc11871b5`. Testes do item, lint, typecheck, build, `test:estrutura`, `mvnw test`, ITs da unidade, e2e dos cinco specs e a conferência visual das telas do item feitos na verificação.
- Regressão local: não rodada na entrega (regra de "Quem roda o quê": a regressão reduzida é só da verificação; a prova do conjunto é o CI do PR).
- Base: `origin/dev` avançou um commit (#736, e2e do portal, sem arquivo em comum); trazido por merge comum, sem conflito.
- Instáveis já anotados na verificação: visual `configuracoes-unidade-regras` e `-pagamentos-admin` (captura de página inteira), e `UnitSettingsIT` por PostgreSQL do contêiner ainda subindo. Não bloqueiam; o CI do PR é a prova.
- Decisões do agente registradas no próprio item (seção Decisões e issue com `decidido pelo agente`).
- Limitação: o backlog é o GitHub (não há arquivo `specs/backlog.md`), então o passo de marcar `feito` no backlog não se aplica.
