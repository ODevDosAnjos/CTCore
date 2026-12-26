# 904 — Professor sem envio de comunicado

Origem: issue #904 (Sprint 11.6 · Telas, item P17; módulos: equipe, comunicados, portal), RF-ACE-05, RF-ACE-09, RF-AGE-03, RN-COM-01 e RN-AGE-05 de `docs/especificacao/` (já alteradas pela #888, decisão 51 de `docs/auditoria/decisoes-canvas.md`). Branch: `item/904-professor-sem-envio-comunicado`.

Tempos: especificar 6 · construir 172 (3 rodadas) · verificar 79 (regressão 70; 2 rodadas) · entregar 2

## 1. Objetivo

O Professor deixa de enviar comunicado. Saem a aba "Enviar comunicado" do portal do Professor, a permissão "enviar comunicado" da unidade (tabela de permissões e Regras da unidade) e o "Avisar turma" do painel da aula. O servidor recusa o envio por Professor. A aula cancelada continua avisando sozinha por e-mail (RN-AGE-05, RN-COM-11). O Professor segue lendo os avisos das suas turmas na aba Avisos.

Fora do escopo: o envio por Coordenador e Administrador; o e-mail automático de aula cancelada (não muda); a chave "Avisar a turma" da edição de aula para a gestão (só deixa de aparecer ao Professor).

## 2. Requisitos

- R1 (RN-COM-01): todas as rotas de envio e de apoio ao envio (`POST /announcements`, `/announcements/preview`, `/announcements/image`, `GET /announcements/targets`, `/templates`, `/daily-limit`, `/authors` e `DELETE /announcements/{id}`) respondem 403 ao Professor, com ou sem chave na unidade. (D1)
- R2 (RN-COM-01, RF-ACE-09): `ANNOUNCEMENTS` do Professor passa a "Não acessa" na tabela de permissões (`PermissionTable`, `GET /permissions`, tabela de consulta e `permission-table.csv`).
- R3 (RF-ORG-04): a chave "enviar comunicado" sai das Permissões do Professor da unidade: `teacherPermissions` no contrato, na tela, no MSW e no servidor passa a ter quatro chaves (`agendaEdit`, `studentContacts`, `trialClasses`, `studentRecord`); `teacherPermissionsOn` vai de 0 a 4. (D2)
- R4 (RF-POR-01): a moldura do portal do Professor tem as abas Início, Agenda e Avisos; some a aba "Enviar" e o endereço de envio deixa de ser da moldura dele. Endereço de envio aberto pelo Professor leva ao Início (RF-ACE-05).
- R5 (RF-AGE-03): o painel da aula não oferece "Avisar turma" ao Professor, e a edição da aula não mostra a chave "Avisar a turma" a quem não envia comunicado.
- R6 (RN-AGE-05, RN-COM-11): cancelar aula continua enviando sozinho o e-mail de aula cancelada, também quando quem cancela é o Professor.
- R7 (RN-COM-01): o Professor continua lendo na aba Avisos os comunicados das suas turmas (`GET /announcements`, só leitura, no alcance que já existe), sem depender de chave. (D1)
- R8: textos, contrato (`docs/openapi.yaml`), MSW e referências visuais acompanham; nenhuma sobra de texto, rota ou chave do envio do Professor.

## 3. Critérios de aceite

- CA1 (R1): dado um Professor (com `teacher_permissions` com a primeira posição ligada ou desligada), quando chama cada rota de R1 que ele antes alcançava, então 403 e nada é gravado nem enviado; em `POST /announcements` não nasce linha em `announcement` nem e-mail.
- CA2 (R1): dado Coordenador e Administrador, quando enviam como hoje (turma, modalidade, unidade, organização), então segue igual (regressão dos ITs de comunicados).
- CA3 (R2): dado `GET /permissions` do Professor, então `ANNOUNCEMENTS` é `NONE`; Coordenador `FULL` e Administrador `FULL` nas unidades dele; o CSV de permissões bate com a tabela.
- CA4 (R3): dado `PUT /units/{id}` e `GET /units/{id}`, então `settings.teacherPermissions` traz só as quatro chaves; corpo antigo com `announcements` é aceito e a chave é ignorada; a visão geral (`teacherPermissionsOn`) conta até 4; a tela Regras da unidade e a tabela de permissões não mostram a chave nem a linha dela como ligável.
- CA5 (R4): dado o Professor, quando abre o portal, então a barra tem Início, Agenda e Avisos; quando abre `/operacao/comunicados/novo` ou `/comunicados/novo`, então vai para o Início.
- CA6 (R5): dado o Professor no painel da aula, então não há "Avisar turma"; dado o Professor na janela Editar aula, então não há a chave "Avisar a turma"; dado Coordenador ou Administrador, então ambos aparecem como hoje.
- CA7 (R6): dado o Professor, quando cancela uma aula da turma dele, então o e-mail automático de aula cancelada é enviado aos alunos (teste existente de cancelamento/NoClassDay segue verde) e nenhum `announcement` é criado por ele.
- CA8 (R7): dado o Professor de uma turma, quando abre Avisos, então vê os comunicados das suas turmas e os que ele já enviou antes (histórico), em só leitura, e não vê nenhum botão de envio; Professor sem turma vê o estado vazio.
- CA9 (R1, R7): dado Professor de outra organização ou de turma que não é dele, então `GET /announcements` não traz comunicado de fora do alcance dele (isolamento entre organizações e perfis preservado).
- CA10 (R8): dado a suíte do front, então `telasCanvas`/rotas (`shell.test.ts`, `routePattern.test.ts`, `noInternalAnchors.test.ts`) seguem verdes sem a aba e sem a rota do Professor; axe nos dois temas e 360 px nas telas mexidas.
- CA11 (R8): dado o teste visual, então as referências `moldura-professor`, `professor-avisos`, `agenda-painel-professor`, `agenda-painel`, `configuracoes-unidade-professor`, `configuracoes-permissoes` e `configuracoes-visao-geral` estão regeradas só se mudaram por causa do item, e o caso `professor-comunicado-novo` sai com as imagens.

## 4. Plano técnico

- Dados: sem migração. `unit_settings.teacher_permissions` segue com 5 posições (as migrações V3 e V32 exigem 5 e muitos ITs escrevem o literal); a posição 0 (antes "comunicados") fica reservada e sem efeito, e o servidor grava sempre `false` nela. (D2)
- API:
  - `PermissionTable`: `row(ANNOUNCEMENTS, ALL_FULL, UNIT_FULL, Grant.NONE)`; sai `ANNOUNCEMENTS` de `TEACHER_FLAG` (os índices 1 a 4 das outras permissões não mudam). Com isso `requireAnnouncements`, `AnnouncementTargets.requireAnnouncements` e `permissions.grant` já respondem 403 ao Professor em todas as rotas de envio.
  - `Announcements.list`: o Professor lê sem a permissão (a regra de alcance `reach` já existe); o resto (`authors`, `dailyLimit`, `cancel`, criação) fica exigindo a permissão. `docs/openapi.yaml`: descrições de `/announcements` dizem que o Professor só lê.
  - `UnitUpdate.TeacherPermissions` perde `announcements` (4 campos); `UnitSettings` (`detail`, `teacher(...)`, `flat`) e `SettingsOverview.teacher` acompanham; a posição 0 do array grava `false`.
  - `docs/openapi.yaml`: `TeacherPermissions` com 4 chaves, `teacherPermissionsOn` máximo 4, descrições de `/announcements*` sem "Professor com a permissão de comunicados".
- Interface:
  - `frontend/src/routes.ts`: sai a aba `send` de `portalTabs` e `teacher: true` das rotas `newAnnouncement` e `newAnnouncementOld`; `teacherNotices` fica.
  - `TeacherNoticesPage.tsx`: a seção de comunicados lê sempre (some o `withAnnouncements` pela permissão); só leitura como hoje.
  - `LessonPanelPage.tsx`, `ClassPanel.tsx`, `AdministratorHomePage.tsx`, `NoClassDaysPage.tsx` já escondem pelo `permissions.ANNOUNCEMENTS`: passam a esconder do Professor pela tabela; conferir. `EditLessonDialog.tsx`: a chave "Avisar a turma" só aparece com `ANNOUNCEMENTS !== "NONE"`.
  - `units/useUnitSettings.ts` (`TEACHER_KEYS`), `unitTabKit.tsx`, `unitDraft.ts`, `UnitSettingsPage`, `SettingsOverviewPage.tsx`, `users/PermissionsTablePage.tsx`: sem a chave `announcements`.
  - `frontend/src/mocks/handlers.ts` (`teacherPermissions`, `teacherPermissionsOn`, tabela de permissões do Professor, `GET /announcements` do Professor sem exigir permissão), `search/searchScreens.ts` (atalho de comunicado só para quem tem a permissão; conferir).
  - `frontend/src/i18n/pt-BR.json`: sai o texto da chave "Enviar Comunicado" das permissões do Professor (linha ~3237), o da aba `send` do portal e os de `professor-comunicado-novo` se só ele os usa; revisar `teacherNotices`.
  - Testes e e2e existentes que citam o envio do Professor migram: `TeacherNoticesPage.test.tsx`, `PortalShell.test.tsx`, `ManagementShell.test.tsx`, `buildMenu.test.ts`, `RequireArea.test.tsx`, `LessonPanelPage.test.tsx`, `ClassPanel.test.tsx`, `PermissionsTablePage.test.tsx`, `UnitSettingsPage.test.tsx`, `SettingsOverviewPage.test.tsx`, `unit-settings.msw.test.ts`, `settings-overview.msw.test.ts`, `e2e/comunicados.spec.ts`, `e2e/professor-moldura.spec.ts`, `e2e/professor-gestao.spec.ts`, `e2e/configuracoes-visao-geral.spec.ts`.
  - `frontend/visual/casos.ts` e `telas.visual.ts`: sai `professor-comunicado-novo`; os demais casos da CA11 só mudam de imagem.
- Back-end, testes: ITs que ligavam `teacher_permissions` para o Professor enviar (`AnnouncementCreateIT`, `AnnouncementCreateRouteIT`, `AnnouncementDailyLimitIT`, `AnnouncementDailyLimitRouteIT`, `AnnouncementTargetsIT`, `AnnouncementsIT`, `AnnouncementsRouteIT`, `AnnouncementTemplatesIT`, `AnnouncementRecipientsIT`) passam a provar o 403 do Professor e a leitura dele; `PermissionControllerIT`, `PermissionsIT` e `backend/src/test/resources/permission-table.csv` (linha `ANNOUNCEMENTS`, teacher `NONE`); `UnitSettingsIT`, `UnitBase`, `SettingsOverviewIT`, `UnitUpdateValidationTest` (4 chaves); `SeedDataIT` e `infra/seed/19-comunicados.sql` só se o seed usar autor Professor (conferir; dado fictício).
- Segurança: o Professor não envia pela API mesmo com a posição 0 do array ligada (a tabela manda); leitura limitada ao alcance dele (autor ou turmas dele), já testada; auditoria do envio não muda para os outros perfis.
- Reuso: `Permissions.grant`/`effective`, `Announcements.reach`, `AnnouncementBase` e os helpers de IT; o gate de tela já pela permissão do servidor.
- Riscos: (a) o front de gestão chama `GET /announcements` pelo mesmo endpoint, então relaxar só o `list` para o Professor não pode abrir `authors` nem o resto; (b) muitos ITs escrevem `{false,true,true,true,false}` para "Professor sem permissão": viram 403 sempre, então esses casos se juntam; (c) a posição 0 reservada precisa ficar documentada no código (comentário em `PermissionTable`); (d) `telasCanvas422.test.ts` e os testes de rota reprovam sobras do endereço de envio do Professor.

## 5. Tarefas

Etapa 1: servidor e contrato. Etapa 2: front, visual e e2e.

- [x] T1: `PermissionTable` (Professor `NONE` em `ANNOUNCEMENTS`, sai de `TEACHER_FLAG`), `Announcements.list` lendo sem a permissão para o Professor, `permission-table.csv` — cobre CA1, CA3, CA8, CA9 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='PermissionTable*Test'` e IT `PermissionsIT` e `PermissionControllerIT` pelo comando de IT do AGENTS.md
- [x] T2: `TeacherPermissions` com 4 chaves em `UnitUpdate`, `UnitSettings`, `SettingsOverview` (posição 0 gravada `false`), `docs/openapi.yaml` — cobre CA4 — prova: `UnitUpdateValidationTest`, ITs `UnitSettingsIT` e `SettingsOverviewIT`, `OpenApiContractTest,ContractRoutesTest`
- [x] T3: migrar os ITs de comunicados e criar prova do 403 do Professor em cada rota de R1 e da leitura dele (`AnnouncementTeacherIT`, a criar, ou dentro dos existentes) e do isolamento — cobre CA1, CA2, CA7, CA8, CA9 — prova: cada IT alterado pelo comando de IT; mais `NoClassDayNoticeIT` e o IT de cancelamento de aula para CA7
- [x] T4: front de rotas e moldura: `routes.ts`, `TeacherNoticesPage`, `EditLessonDialog`, painel da aula e demais gates — cobre CA5, CA6, CA8 — prova: `npx vitest run src/features/portal src/features/agenda src/features/permissions src/features/auth` (de dentro de `frontend/`) e `npx vitest run src/routes src/test`
- [x] T5: front de Regras da unidade e tabela de permissões, visão geral, MSW e `pt-BR.json` — cobre CA3, CA4, CA10 — prova: `npx vitest run src/features/units src/features/users src/mocks`
- [x] T6: e2e migrados e visual: tirar o caso `professor-comunicado-novo`, regerar só as referências da CA11 que mudaram — cobre CA10, CA11 — prova: `npm run e2e -- professor-moldura comunicados professor-gestao configuracoes-visao-geral` e `npm run test:visual:docker -- --update-snapshots -g "<casos da CA11>"`

## 6. Decisões

- D1 (muda o comportamento): o Professor lê comunicados (`GET /announcements`, só dele) sem permissão própria, e todo o resto das rotas de comunicado responde 403 a ele. Motivo: a RN-COM-01 manda ele ler na aba Avisos o que é das turmas dele; apagar a permissão do papel derrubaria essa leitura. Alternativa: rota nova de leitura só para o Professor, que duplicaria a lista e o alcance sem ganho.
- D2: a chave sai do contrato e das telas, mas a coluna `teacher_permissions` continua com 5 posições e a primeira fica reservada (sempre `false`), sem migração. Motivo: evitar migração e troca de índice em dezenas de ITs e seed por uma posição morta; a posição pode sair numa limpeza futura de dívida técnica. Alternativa: migração que tira a posição 0 e renumera os índices (mais arriscada, sem efeito para o usuário).
- D3: aula cancelada pelo Professor segue com o e-mail automático (RN-AGE-05); nenhuma mudança de código além de provar com teste que ele continua.
- D4: etiquetas de módulo (equipe, comunicados, portal) já estão na issue; não há módulo novo.
- Suposição: o seed `19-comunicados.sql` não tem comunicado enviado por Professor; se tiver, o dado histórico fica (a leitura continua mostrando o que ele enviou antes).

## Construção

- T1 — arquivos: `PermissionTable.java`, `Announcements.java` (`list` sem permissão para o Professor), `permission-table.csv`, `PermissionsIT` — prova: `-Dit.test=Announcement*IT,PermissionsIT` → 56 testes, 0 falhas; unitários `PermissionTable*Test` ok.
- T2 — arquivos: `UnitUpdate`, `UnitSettings` (posição 0 reservada, sempre `false`), `SettingsOverview`, `docs/openapi.yaml`, `UnitBase`, `UnitSettingsIT`, `SettingsOverviewIT`, `UnitUpdateValidationTest` — prova: `UnitSettingsIT` 20 ok, `SettingsOverviewIT` 7 ok, `OpenApiContractTest,ContractRoutesTest` ok.
- T3 — arquivos: ITs de comunicados migrados e novo `AnnouncementTeacherIT` (403 em todas as rotas de envio, com e sem a chave, sem criar linha) — prova: 56 testes, 0 falhas; `AgendaLessonCancelIT, AgendaLessonEditIT, NoClassDayNoticeIT, PermissionControllerIT, OrganizationsIT` → 22 ok (CA7: o e-mail de aula cancelada segue).
- T4 — arquivos: `routes.ts`, `TeacherNoticesPage.tsx`, `EditLessonDialog.tsx`, `NewAnnouncementPage.tsx`, `pt-BR.json` e testes de rotas, moldura, menu, portal — prova: `npx vitest run` das pastas portal, agenda, permissions, auth, announcements, routes, test → verde; `npm run typecheck` e `npm run lint` limpos.
- T5 — arquivos: `useUnitSettings.ts`, `unitTabKit.tsx`, `UnitTeacherTab.tsx`, `SettingsOverviewPage.tsx`, `permissionMatrix.ts`, MSW (`handlers.ts`, `permissions.ts`) e testes — prova: `npx vitest run` de units, users, mocks, search → 1728 testes no total das pastas, 0 falhas depois dos ajustes finais (`buildMenu`, `permissionMatrix`, `NewAnnouncementPage` rodados de novo: 14 e 31 ok).
- T6 — arquivos: `e2e/professor-moldura.spec.ts`, `visual/casos.ts` (caso `professor-comunicado-novo` e as 4 imagens removidos), referências regeradas — prova: `npm run e2e -- professor-moldura comunicados professor-gestao configuracoes-visao-geral` → 8 passaram.

Testes do item: back-end 56 + 22 + 20 + 7 + 23 ok; front vitest das pastas tocadas 0 falhas; lint e typecheck limpos.

Referências visuais: regeradas só as que divergiram por mudança pedida (`moldura-professor`, `configuracoes-unidade-professor`, `configuracoes-permissoes`, `configuracoes-visao-geral`, `configuracoes-visao-geral-admin`; 16 imagens); `agenda-painel`, `agenda-painel-professor` e `professor-avisos` passaram sem mudar; removido o caso `professor-comunicado-novo`. O container reescreveu todas as imagens com diferença de bytes sem diferença visual; as 573 fora do item foram restauradas com `git restore` por caminho.

Desvios: no front, `teacherKeyOf` usa `n-1` (a posição 0 do servidor é reservada); `EditLessonDialog` usa `useOptionalPermissions` para esconder "Avisar a turma" sem `ANNOUNCEMENTS`. Corpo antigo com `announcements: true` segue aceito e ignorado.

Não é do item: nenhum.

### Correção da entrega (CI do PR 1029, run 51098076583; causa: produto)

- CI pegou o que o local não pegou: 1 e2e (`configuracao-unidade.spec.ts`, fora dos specs rodados pelo item) ainda esperava o selo "Ligada Nesta Unidade" na linha Comunicados; e 31 casos visuais divergiam da referência commitada (as 4 de `moldura-professor` estavam com o PNG corrompido; as outras, desatualizadas, inclusive telas fora da CA11: `busca-global*` (fundo é a visão geral), `inicio-professor`, `agenda-painel-professor` e `ficha-professor`, todas pela saída da aba Enviar do portal). O registro anterior de visual regerado e conferido (T6 e CA11) não se confirmou no CI.
- e2e — arquivos: `frontend/e2e/configuracao-unidade.spec.ts` (a linha Comunicados existe e não tem link de estado) — prova: `npm run e2e -- configuracao-unidade` → 7 passaram.
- visual — arquivos: 31 imagens em `frontend/visual/referencias` (exatamente os 31 casos que falharam no CI) — prova: `npm run test:visual:docker -- -g "<casos>" --workers=1 --retries=2 --timeout=120000 --update-snapshots=changed` → 13 + 14 passaram (as 4 de `professor-avisos` regeradas numa rodada anterior); 31 PNGs íntegros; `moldura-professor`, `configuracoes-unidade-professor` e `ficha-professor` conferidas a olho. Com outros containers visuais rodando na máquina os casos estouram o tempo; sem atualizar, a conferência fica para o job `visual` do CI.
- `npm run lint` e `npm run typecheck`: limpos.

### Correção da entrega (conflito com a base; causa: produto)

- `git merge origin/dev` (#909, #1022, #1028), commit `fb68741f`: conflitos em `routes.ts`, `routes.test.ts`, `buildMenu.test.ts` e `permissionMatrix.test.ts` resolvidos mantendo a base (Recesso na Agenda, `agendaEvent`) e o item (Professor sem envio; `AGUARDA` vazio).
- Desvio: a janela Nova aula, nova na base (#909), oferecia "Avisar os alunos" ao Professor; `NewLessonDialog.tsx` esconde a chave sem `ANNOUNCEMENTS` (R5), com teste em `NewLessonDialog.test.tsx`. Telas que o item pode mudar: inclui a janela Nova aula do Professor.
- e2e: `professor-moldura.spec.ts` ainda esperava 4 abas (não é `@critical`; o e2e inteiro no PR veio com a base), agora 3. `npm run e2e:full -- professor-moldura professor-gestao inicio-professor area-indisponivel menu-permissoes agenda.spec busca-global` → 27 passaram.
- Referências visuais: `moldura-professor` e `configuracoes-permissoes` (8 imagens) regeradas da tela mesclada (`--update-snapshots=changed`, 8 passaram). Sem atualizar, `professor-avisos`, `agenda-painel*`, `configuracoes-unidade-professor`, `configuracoes-visao-geral*`, `busca-global*`, `inicio-professor`, `ficha-professor` e `agenda-novo-evento*` → 52 passaram.
- `npm run lint` e `npm run typecheck`: limpos. vitest dos testes do item, da Agenda e de `src/test`: 34 arquivos, 828 testes, 0 falhas. Back-end `verify` com os contratos e os ITs de comunicados, permissões, configurações, `AgendaEventIT` e `RecessIT`: 92 ITs, 0 falhas. `numeracao.sh` ok.

## Verificação

### Rodada 1 — OK — 2026-12-22, estado c695e87d3877249c01bfd7743d2246f630365881

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AnnouncementTeacherIT` (2) e ITs de comunicados migrados: 100 testes de IT, 0 falhas |
| CA2 | PASSOU | ITs de comunicados de Coordenador e Administrador verdes (mesmo comando) |
| CA3 | PASSOU | `PermissionsIT`, `PermissionControllerIT` verdes; linha `ANNOUNCEMENTS` do CSV com Professor `NONE` e `PermissionTable` bate |
| CA4 | PASSOU | `UnitSettingsIT`, `SettingsOverviewIT` (7) verdes; diff: 4 chaves, posição 0 gravada `false`; contrato `OpenApiContractTest` dentro do `mvnw test` (226 ok) |
| CA5 | PASSOU | e2e `professor-moldura` (Início/Agenda/Avisos; endereço de envio leva ao Início) e vitest de rotas/moldura |
| CA6 | PASSOU | diff `EditLessonDialog` (chave só com `ANNOUNCEMENTS !== NONE`); testes de ClassPanel/EditLesson no `npm test`; visual `agenda-painel` e `agenda-painel-professor` passaram |
| CA7 | PASSOU | `NoClassDayNoticeIT`, `AgendaLessonCancelIT`, `AgendaLessonEditIT` verdes |
| CA8 | PASSOU | `Announcements.list` sem exigir permissão ao Professor; `TeacherNoticesPage.test.tsx` e visual `professor-avisos` (4 casos) passaram |
| CA9 | PASSOU | `reach` inalterado; ITs `AnnouncementsIT`/`AnnouncementsRouteIT` de isolamento verdes |
| CA10 | PASSOU | `npm test` 4530 passaram (shell, routePattern, noInternalAnchors incluídos); axe nos testes de tela; 2 falhas só sob carga (ver Instáveis) |
| CA11 | PASSOU | visual dos 8 casos da CA11 sem `--update-snapshots`: 32 casos (4 por tela) passaram; caso `professor-comunicado-novo` removido de `casos.ts` |

Comandos:
- `npm run lint && npm run typecheck && npm run build` (frontend): ok
- `./backend/mvnw -f backend/pom.xml test`: 226 testes, 0 falhas
- `mvnw verify -Dtest=NaoExiste ... -Dit.test=<12 Announcement*IT>,PermissionsIT,PermissionControllerIT,UnitSettingsIT,SettingsOverviewIT,NoClassDayNoticeIT,AgendaLessonCancelIT,AgendaLessonEditIT -Djacoco.skip=true`: 100 testes, 0 falhas
- `npm test` (frontend): 4530 passaram, 2 falharam (instáveis, abaixo)
- `npm run e2e -- professor-moldura comunicados professor-gestao configuracoes-visao-geral`: 8 passaram
- `npm run test:visual:docker -- -g "<casos da CA11>" --workers=2`: passaram, sem atualizar referência

Instáveis: `DeleteAccountCard.test.tsx > sem permissão: 403` e `PortalStates.test.tsx > /conta?aba=meus-dados > sem permissão no 403` falharam 1 vez na suíte inteira rodando junto com o Maven; os 2 arquivos, rodados 3 vezes com `--maxWorkers=2`, passaram 3 de 3 (45 testes). Não tocados pelo item (conta). Sob carga, o `maestro` pode abrir issue `técnica` de instabilidade se repetir.
Achados: nenhum obrigatório.
- sugestão, código, `frontend/src/features/users/permissionMatrix.ts` — o `n - 1` entre posição do servidor e `TEACHER_KEYS` é frágil; uma constante nomeada para a posição reservada ajudaria numa limpeza futura.

### Rodada 2 — OK — 2026-12-22, estado 226a22950283d82a4f4f80cbc9f28a725cbf8e4f

Depois das correções da entrega (CI do PR 1029 e conflito com a base, commit `fb68741f`). A rodada 1 não tinha achado obrigatório. Lido o que o item muda sobre `origin/dev` (720edacd): código de produção, contrato, e2e, testes de rota e menu; a janela Nova aula (#909) e os pontos de "Avisar" da Agenda (o Professor só cria Aula; painéis de aula e evento escondem sem `ANNOUNCEMENTS`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AnnouncementTeacherIT` (2) e `Announcement*IT` verdes |
| CA2 | PASSOU | `Announcement*IT` verdes |
| CA3 | PASSOU | `PermissionsIT` (7), `PermissionControllerIT` (2); `permissionMatrix.test.ts` com `AGUARDA` vazio |
| CA4 | PASSOU | `UnitSettingsIT` (20), `UnitSettingsRouteIT` (3), `SettingsOverviewIT` (7); e2e `configuracao-unidade` |
| CA5 | PASSOU | e2e `professor-moldura`, `routes.test.ts` |
| CA6 | PASSOU | vitest dos arquivos alterados (inclui `NewLessonDialog.test.tsx`, Nova aula do Professor sem a chave); visual `agenda-painel*` |
| CA7 | PASSOU | `AgendaLessonCancelIT`, `AgendaLessonEditIT`, `NoClassDayWriteIT`, `RecessIT` verdes (`NoClassDayNoticeIT`, citado na rodada 1, não existe mais na base desde a #909) |
| CA8 | PASSOU | `TeacherNoticesPage.test.tsx`; visual `professor-avisos` |
| CA9 | PASSOU | `AnnouncementTeacherIT`, `AnnouncementsIT`, `AnnouncementsRouteIT` |
| CA10 | PASSOU | `npm run test:estrutura` verde; e2e das telas |
| CA11 | PASSOU | visual dos casos das telas do item sem `--update-snapshots`: 60 passaram; os 42 PNGs alterados estão íntegros |

Comandos:
- `npm run lint && npm run typecheck && npm run build && npm run test:estrutura`: ok
- `npx vitest related <alterados, sem routes.ts, i18n e handlers/permissions do MSW> --run`: 115 arquivos, 1878 passaram, 1 falhou (instável, abaixo)
- `mvnw test`: 226 testes, 0 falhas
- `mvnw verify -Dtest=NaoExiste ... -Dit.test=Announcement*IT,PermissionsIT,PermissionControllerIT,UnitSettingsIT,UnitSettingsRouteIT,SettingsOverviewIT,NoClassDayWriteIT,RecessIT,AgendaEventIT,AgendaLessonCancelIT,AgendaLessonEditIT -Djacoco.skip=true`: 112 testes, 0 falhas
- `npm run e2e:full -- professor-moldura professor-gestao comunicados configuracoes-visao-geral configuracao-unidade agenda.spec`: 28 passaram
- `npm run test:visual:docker -- -g "agenda-painel|agenda-novo-evento|professor-avisos|moldura-professor|configuracoes-unidade-professor|configuracoes-permissoes|configuracoes-visao-geral|busca-global|inicio-professor|ficha-professor" --workers=2`: 60 passaram

Instável: `PortalStates.test.tsx > /conta?aba=meus-dados > sem permissão no 403` falhou 1 vez no conjunto e passou sozinho (31 de 31). É o mesmo caso da rodada 1 e o item não toca a tela: pelo AGENTS.md, teste instável com evidência vai para issue `técnica`.

Achados: nenhum obrigatório.
- sugestão, código (texto do PR), seção "Entrega" deste arquivo: diz que a aba do Professor em Configurações mostra Comunicados como "Sem acesso" fixo (na verdade a chave saiu, R3), fala em quatro rotas (R1 lista sete) e cita a rodada 1 e a base parada; a `entregar` deve atualizar antes do merge.
- sugestão, especificação: falta a lista "Telas que este item pode mudar" com esse nome (hoje está na CA11 e em "Construção").

## Entrega

- Muda: o Professor deixa de enviar comunicado. As sete rotas de envio e de apoio ao envio (R1) respondem 403 para ele; `GET /announcements` segue liberado só para leitura, no alcance dele, e a aba Avisos do portal não tem envio. Saem a aba "Enviar" do portal, o "Avisar turma" do painel da aula, a chave "Avisar a turma" das janelas Editar aula e Nova aula (para quem não envia) e a chave "enviar comunicado" das Regras da unidade (`teacherPermissions` passa a quatro chaves; a tabela de permissões mostra "Não acessa"). Corpo antigo com `announcements: true` é aceito e ignorado. O e-mail automático de aula cancelada segue (CA7).
- Verificação: rodada 2 OK (estado `226a2295`), já com a `dev` mesclada (#909, #1022, #1028): `lint`, `typecheck`, `build`, testes de estrutura, `vitest related`, `mvnw test`, ITs do item (112, 0 falhas), e2e das telas (28) e visual das telas do item sem `--update-snapshots` (60).
- Decisões: D1 (o Professor lê sem permissão própria; o resto é 403) e D2 (a primeira posição de `teacher_permissions` fica reservada, sempre `false`, sem migração); no front, `teacherKeyOf` usa `n-1`.
- Referências visuais regeradas pela saída da aba Enviar e da chave: moldura do Professor, configurações, busca global, Início e ficha do Professor, painel da aula e Avisos, conforme "Construção"; o caso `professor-comunicado-novo` saiu.
- Instável fora do item: `PortalStates.test.tsx` (`/conta?aba=meus-dados`, 403) falhou sob carga e passou sozinho; comentado na #978.
- Limitações: a regressão completa (`verify`, `test:cov`, e2e e visual inteiros) fica para o CI do PR.
