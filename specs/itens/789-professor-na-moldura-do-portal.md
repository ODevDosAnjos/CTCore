# 789 — Professor na moldura do portal, com abas próprias

Origem: issue #789 (Sprint 10.5, autor `ODevDosAnjos`); RF-ACE-05 e tabela de permissões em `docs/especificacao/02-contas-e-acesso.md`; RF-POR-01 em `14`; RN-NOT-03 e "O portal não tem sino" em `13`; decisão 41 de `docs/auditoria/decisoes-canvas.md`; RNF-56, RNF-57 e RNF-59. Branch: `item/789-professor-na-moldura-do-portal`.
Tempos: especificar 4 min · construir 76 min (3 rodadas) · verificar 44 min (regressão 32 min) (3 rodadas) · entregar 3 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O vínculo de Professor deixa de abrir o painel de gestão (que para ele tinha quase nada) e passa a usar a **mesma moldura do portal** (`PortalShell`, barra escura com a marca, abas no alto e embaixo no celular, menu do avatar), com as abas **Início** (#124), **Agenda**, **Avisos** (notificações das turmas e comunicados, sem sino) e **Enviar comunicado** (só com a permissão "enviar comunicado" da unidade). As permissões do servidor não mudam; o Professor continua sem alcançar as rotas da gestão (o endereço de gestão leva ao Início dele) e sem ver valor em reais.

Fora do escopo: a chave "Também faz gestão nesta unidade" (#790); a busca (#125); nova regra de permissão; novo tipo de notificação de turma (RN-NOT-04: só entram com o item que cria o fato); leitura por Professor de comunicado (não existe, D5); mudar telas de Aluno e Responsável (a aparência deles não muda).

## 2. Requisitos

- R1 (RF-ACE-05, RF-POR-01): o vínculo de Professor é atendido pela moldura do portal (`PortalShell`), sem menu lateral, sem barra de gestão, sem sino e sem seletor de unidade; Coordenador e Administrador seguem na moldura da gestão, Aluno e Responsável no portal como hoje (D1).
- R2 (RF-POR-01): as abas do Professor, no alto (a partir de 768 px) e embaixo no celular, são Início, Agenda, Avisos e Enviar comunicado; esta só aparece com a permissão "enviar comunicado" (`ANNOUNCEMENTS` diferente de `NONE`). As abas saem do mapa `routes.ts` (RNF-56, regra 2) (D2).
- R3 (RF-AGE-02, RN-AGE-07): Agenda é a tela e o painel da aula que o Professor já tem (as aulas dele, lista simples de alunos com nome, foto, faixa e selo "Substituição"), agora dentro da nova moldura; a ficha pela aula abre só com a permissão "ver ficha do aluno" (`STUDENT_RECORD`) e sem ela o aluno segue como lista simples.
- R4 (RN-NOT-03, RF-POR-01, RN-COM-01): Avisos é uma tela só com duas partes: as notificações do vínculo (agrupadas como no sino, com "Marcar todas como lidas") e os comunicados que o Professor vê (os que enviou e os das turmas dele), só leitura; a seção de comunicados some sem a permissão de comunicados (D6). O contador de não lidas fica só na aba Avisos (D5).
- R5 (RF-COM-02, RN-COM-01): Enviar comunicado é a tela "Novo comunicado" que já existe, na nova moldura, com o destino limitado às turmas dele; o servidor continua recusando turma de outro professor e a unidade inteira.
- R6 (RF-ACE-05, decisão 41): qualquer endereço de gestão aberto pelo Professor (menu, favorito, notificação, endereço antigo) leva ao Início dele; endereço que não existe mostra "Página não encontrada" na moldura; endereço de aba dele sem a permissão correspondente mostra o estado "sem permissão" (D3).
- R7 (RF-POR-01, D4): `GET /portal/shell` passa a atender o Professor com a marca da organização e o contador de Avisos; as demais rotas `/portal/*` seguem negando o Professor (403).
- R8 (RF-ACE-05): o Professor não vê valor em reais, plano, benefício, CPF, endereço nem situação financeira em nenhuma tela, busca ou resposta desta moldura.
- R9 (RF-ACE-10): trocar de vínculo pelo menu do avatar leva ao Início e refaz a moldura certa do novo vínculo (Professor para Administrador e o inverso).
- R10 (AGENTS.md): telas com os quatro estados, a partir de 360 px, axe nos dois temas, textos em pt-BR, "segue o padrão de rotas e telas"; isolamento entre organizações e entre perfis na rota que muda.
- R11 (AGENTS.md, "Escopo das telas"): casos visuais do Professor atualizados e os novos criados; referências do Aluno e do Responsável não mudam.

## 3. Critérios de aceite

- CA1 (R1): dado login do Professor, quando o Início abre, então há a barra escura do portal com a marca, as abas e o avatar, e não há "Menu principal" lateral, sino, seletor de unidade nem trilha; com Coordenador e Administrador a moldura da gestão continua a mesma.
- CA2 (R2): dado o Professor com `ANNOUNCEMENTS` ligada, quando a barra renderiza a 1440 e a 390 px, então as quatro abas aparecem na ordem Início, Agenda, Avisos, Enviar comunicado, com a ativa marcada; com a permissão desligada a quarta aba não existe, no alto nem embaixo.
- CA3 (R2): dado o mapa `routes.ts`, quando se montam as abas de cada perfil, então Aluno e Responsável continuam com Início, Agenda, Financeiro, Avisos e Minhas informações (e no reduzido só Financeiro e Minhas informações), e o Professor com as quatro dele.
- CA4 (R3): dado o Professor em Agenda, quando abre uma aula dele, então o painel mostra a lista simples de alunos e o selo "Substituição" quando é substituto; com `STUDENT_RECORD` ligada o aluno abre a ficha ("Visão do Professor"); desligada, não há link da ficha e o endereço direto da ficha mostra "sem permissão".
- CA5 (R4): dado o Professor com notificações não lidas, quando abre Avisos, então vê as notificações agrupadas e os comunicados, a aba mostra o contador (99+ acima de 99, some em zero) e abrir uma notificação a marca como lida e baixa o contador na hora.
- CA6 (R4): dado o Professor sem a permissão de comunicados, quando abre Avisos, então só há as notificações, sem seção de comunicados nem erro; sem nada, estado vazio; falha de leitura, estado de erro com "Tentar de novo"; 403, estado sem permissão.
- CA7 (R5): dado o Professor com a permissão ligada, quando envia um comunicado para uma turma dele, então o servidor aceita e a tela confirma; com turma de outro professor ou a unidade inteira o servidor recusa (já coberto no back-end, não muda).
- CA8 (R5, R6): dado o Professor com a permissão desligada, quando abre o endereço de Enviar comunicado, então vê o estado "sem permissão" dentro da moldura e o servidor devolve 403 em `POST /announcements`.
- CA9 (R6): dado o Professor, quando abre cada endereço de gestão do mapa (`/alunos`, `/turmas`, `/cobrancas`, `/professores`, `/configuracoes`, `/comunicados` e os demais), então a tela vai para `/` (Início dele) sem mostrar conteúdo da gestão; `/endereco-que-nao-existe` mostra "Página não encontrada" na moldura.
- CA10 (R6): dado Coordenador e Administrador, quando abrem `/avisos`, então veem o estado "sem permissão" (a rota é só do Professor), e as rotas de gestão deles seguem como hoje.
- CA11 (R7): dado `GET /portal/shell` com Professor, quando chama, então responde 200 com `organization` (nome e logo assinada), `reduced` falso, `unreadAnnouncements` igual ao contador de notificações não lidas do vínculo e `unit` nulo; sem sessão 401; Aluno e Responsável mantêm a resposta de hoje; Coordenador e Administrador, 403; e `/portal/home`, `/portal/card`, `/portal/announcements` seguem 403 para o Professor.
- CA12 (R7, R10): dado Professor de outra organização, quando chama `/portal/shell`, então recebe a marca da organização do próprio vínculo, nunca a de outra; com termo pendente de portal (Aluno) o Professor não é afetado.
- CA13 (R8): dado qualquer resposta de `/portal/shell` para o Professor e as telas Início, Agenda, Avisos e Enviar comunicado, então não há campo nem texto de valor, plano, benefício, CPF, endereço ou situação financeira.
- CA14 (R9): dado conta com vínculos de Professor e de Administrador, quando troca de vínculo pelo avatar, então vai ao Início e a moldura muda (portal para gestão e o inverso), sem sobrar aba nem menu do vínculo anterior.
- CA15 (R10): dadas as telas do Professor a 360 px nos dois temas, então não rolam para o lado, passam no axe e mostram os quatro estados; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` ficam verdes e um e2e abre as telas dentro da moldura.
- CA16 (R11): dado `test:visual:docker -g "<telas do item>"`, então `moldura-professor`, `inicio-professor`, `agenda-painel-professor`, `ficha-professor`, `professor-avisos` e `professor-comunicado-novo` passam com as referências novas, e nenhuma referência de `portal-*` (Aluno e Responsável) muda.

## 4. Plano técnico

- Dados: não muda (sem migração).
- API:
  - `GET /portal/shell` (`PortalStudentController.shell`): se o papel é Professor, devolve `PortalShell.teacherView(who)` sem passar por `terms.requireAccepted` (que só vale para portal); os demais papéis seguem como hoje. `PortalShell.teacherView`: marca por `OrganizationProfile.brand(who)`, `reduced` falso, `unit` nulo e `unreadAnnouncements` = `Notifications.unreadCount(who, null)` (mesma janela de 30 dias). Só leitura, sem auditoria.
  - `docs/openapi.yaml`: `/portal/shell` (resumo e descrição: "Responsável, Aluno e Professor"; Professor traz o contador de notificações; Coordenador e Administrador 403), `unit` do schema `PortalShell` já aceita nulo (conferir `nullable`). Nenhuma rota nova (ContractRoutesTest não muda).
  - Permissões e as demais rotas `/portal/*`, `/notifications`, `/announcements`, `/permissions`: não mudam.
- Interface (arquivos vistos no repositório):
  - `routes.ts`: `MANAGEMENT_ROLES` fica como está (usado por `AccountPage` para "Minha conta" do Professor, D9); novo `usesManagementShell(role)` (Coordenador e Administrador); `AppRoute` ganha `teacher?: true` (a rota que o Professor também alcança) nas linhas `home`, `agenda`, `lesson`, `teacherRecord` e `newAnnouncement`; nova linha `{ id: "teacherNotices", path: "/avisos", area: "management", roles: ["TEACHER"], teacher: true }`; novo `portalTabs` (id, rota, ícone, perfis, "só no completo") que substitui o `TABS` de `PortalTabs`; `canAccess` nega ao Professor toda rota sem `teacher` e toda rota `area: "portal"`, e para as dele confere a permissão do servidor.
  - `features/auth/RoleShell.tsx`: gestão só para `usesManagementShell`; Professor entra por `TeacherProviders` + `PortalShell`, sem `RequirePortalTerm`; Aluno e Responsável como hoje.
  - `features/portal/TeacherProviders.tsx` (a criar): lê `/permissions` (`useLoadPermissions`) e dá o `PermissionsContext` e o `UnitScopeProvider` que as telas de Agenda e de comunicado exigem; carregando e erro nas mesmas telas de estado da moldura.
  - `features/portal/PortalShell.tsx` e `PortalTabs.tsx`: abas pelo `portalTabs` filtradas por perfil e por `canAccess` (permissão); papel e rótulo do avatar do Professor; `useLoadPortalShell` e `usePortalShell.ts` não mudam (mesma rota).
  - `features/auth/RequireArea.tsx`: para o Professor, rota sem `teacher` redireciona para `/` (`<Navigate replace>`); rota dele sem permissão continua em `AreaUnavailablePage`.
  - `features/auth/AreaUnavailablePage.tsx`: o atalho do Professor "Ver minhas turmas" (`/turmas`, rota de gestão) vira "Ver minha agenda" (`/agenda`); chave `areaUnavailable.classes` renomeada.
  - `features/notifications/NotificationPanel.tsx`: extrair a lista agrupada (`Row` e grupos) para um componente que o painel do sino e a nova tela usam; o sino da gestão não muda.
  - `features/portal/TeacherNoticesPage.tsx` (a criar): Avisos do Professor (notificações via `useNotificationPanel`; comunicados via `fetchAnnouncements` de `useAnnouncements.ts`, primeira página, mais recentes primeiro, só leitura); quatro estados; `refreshPortalShell()` ao ler, para o contador baixar na hora.
  - `App.tsx`: `screens.teacherNotices`; `Home` não muda.
  - Limpeza do que fica sem uso no lado da gestão: `permissions/buildTabs.ts` (`IDS.TEACHER`), `ManagementShell.tsx` (`"TEACHER"` na lista de `roleLabel`) e os testes dele.
  - `i18n/pt-BR.json`: `portalShell.tabs.agenda/notices/send`, `teacherNotices.*`, `areaUnavailable.agenda`; nada de texto no código.
  - MSW: `mocks/handlers.ts` (`/portal/shell` atende `TEACHER` com contador de `/notifications` do Professor; as demais rotas `/portal/*` seguem 403 para ele, `portalAccess`), e o contrato em `docs/openapi.yaml`.
  - Telas e docs: `docs/design/README.md` (Professor usa a moldura do portal, RNF-60); a vitrine não ganha peça nova (a tela usa componentes existentes).
- Segurança: a barreira continua no servidor (403 em toda rota); o front só esconde. Teste de que o Professor não alcança rota da gestão (CA9) e de isolamento entre organizações e perfis na rota que muda (CA11, CA12). Sem dado novo: marca e contador. Nada de valor financeiro na resposta nova.
- Reuso: `PortalShell`, `PortalTabs`, `UserMenu`, `OrgMark`, `useLoadPermissions`, `UnitScopeProvider`, `AgendaPage`, `LessonPanelPage`, `TeacherRecordPage`, `NewAnnouncementPage`, `TeacherHomePage`, `useNotificationPanel`, `fetchAnnouncements`, `Notifications.unreadCount`, `OrganizationProfile.brand`.
- Riscos: (1) `RequirePortalTerm` e `usePortalShell` chamam rotas só de portal, por isso o Professor não passa por eles (teste da moldura); (2) telas de Agenda e de comunicado exigem `PermissionsContext` e `UnitScopeProvider`, que agora vêm de `TeacherProviders`; falha de montagem aparece como "usePermissions fora da moldura da gestão"; (3) trocar de vínculo precisa refazer os provedores (`key` do vínculo, como hoje); (4) `PortalTabs` muda de estrutura, e a referência visual do Aluno não pode mudar (exceção 2 não vale para elas): conferir os casos `portal-*`; (5) notificações do Professor hoje vêm vazias (nenhum tipo é de turma): o estado vazio é o caso real, o com dados vem do MSW de teste.

## 5. Tarefas

Item grande, em 4 etapas no mesmo PR; cada etapa termina com `lint`, `typecheck` e os testes do item verdes e um commit no branch. Arquivos de código: cerca de 14 (só para medir).

**Etapa 1: servidor, contrato e MSW**

- [x] T1: `PortalShell.teacherView` e ramo do Professor em `PortalStudentController.shell` (sem checar termo); `docs/openapi.yaml` (`/portal/shell`); IT com Professor 200 (marca, `reduced` falso, contador, `unit` nulo), 401, 403 de Coordenador e Administrador, Aluno inalterado, Professor ainda 403 em `/portal/home`, `/portal/announcements` e `/portal/card`, e isolamento entre organizações — cobre CA11, CA12, CA13 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalShellIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: MSW `/portal/shell` para o Professor, com teste do handler — cobre CA11 (lado MSW) — prova: em `frontend/`, `npx vitest run src/mocks/portal-shell.msw.test.ts`

**Etapa 2: mapa de rotas, moldura e guardas**

- [x] T3: `routes.ts` (`usesManagementShell`, `teacher`, `teacherNotices`, `portalTabs`, `canAccess`) e `RequireArea` (redireciona ao Início); testes do mapa e da regra de acesso por perfil, incluindo "o Professor não alcança nenhuma rota da gestão" (varre todas as linhas do mapa) — cobre CA3, CA9, CA10 — prova: `npx vitest run src/routes.test.ts src/features/auth/RequireArea.test.tsx`
- [x] T4: `RoleShell`, `TeacherProviders`, `PortalShell`, `PortalTabs` e `AreaUnavailablePage` (atalho "Ver minha agenda"); limpeza de `buildTabs` e `ManagementShell`; testes da moldura por perfil (Professor sem sino, menu lateral, unidade nem termo; abas com e sem `ANNOUNCEMENTS`; Aluno e Responsável iguais) — cobre CA1, CA2, CA3, CA14 — prova: `npx vitest run src/features/auth src/features/portal/PortalShell.test.tsx src/features/permissions src/components/layout/shell.test.ts src/components/layout/moldura-sem-repeticao.test.tsx`

**Etapa 3: Avisos do Professor**

- [x] T5: extrair a lista de notificações de `NotificationPanel`, criar `TeacherNoticesPage` (notificações e comunicados, quatro estados, contador baixa ao ler) e o texto pt-BR — cobre CA5, CA6, CA13 — prova: `npx vitest run src/features/portal/TeacherNoticesPage.test.tsx src/features/notifications src/i18n`
- [x] T6: telas do Professor na moldura nova: Início, Agenda, painel da aula, ficha e Enviar comunicado com e sem permissão, 360 px e axe nos dois temas — cobre CA4, CA7, CA8, CA15 — prova: `npx vitest run src/features/home/TeacherHomePage.test.tsx src/features/agenda src/features/announcements/NewAnnouncementPage.test.tsx src/test/a11y.test.tsx`

**Etapa 4: e2e, visual e documentos**

- [x] T7: e2e do Professor (`e2e/professor-moldura.spec.ts`: login, Início, Agenda, Avisos, envio de comunicado com a permissão ligada, sem a aba com ela desligada, endereço de gestão leva ao Início, 360 e 1440 px) e ajuste de `e2e/inicio-professor.spec.ts` (hoje espera o "Menu principal") — cobre CA1, CA2, CA5, CA7, CA8, CA9, CA15 — prova: `npm run e2e -- e2e/professor-moldura.spec.ts e2e/inicio-professor.spec.ts`
- [x] T8: casos visuais em `visual/casos.ts`: `professor-avisos` e `professor-comunicado-novo` novos, e regeração local só de `moldura-professor`, `inicio-professor`, `agenda-painel-professor` e `ficha-professor` (`npm run test:visual:docker -- --update-snapshots -g "<caso>"`), com a lista no PR — cobre CA16 — prova: o mesmo comando sem `--update-snapshots` para `-g "professor|moldura-professor"` e para `-g "portal"` (as referências do Aluno e do Responsável não mudam)
- [x] T9: `docs/design/README.md` (o Professor usa a moldura do portal); roda `npm test -- telasCanvas tokens` — não cobre critério: mantém a regra de design e os testes de documento verdes — prova: `npx vitest run src/components/design-readme.test.ts src/test/baseComponentClasses.test.ts`

## 6. Decisões

- D1: o Professor usa o próprio `PortalShell`, escolhido no `RoleShell` pelo papel (`usesManagementShell` falso), com `TeacherProviders` ao redor; não passa por `RequirePortalTerm` (o termo é do Aluno e do Responsável). Motivo: a issue diz "a mesma moldura do portal, não uma moldura nova". Alternativa descartada: criar `TeacherShell` (duplicaria barra, abas e menu do avatar).
- D2: os endereços de Agenda, painel da aula, ficha e Novo comunicado ficam como estão (`/agenda`, `/agenda/aulas/:id`, `/agenda/aulas/:id/alunos/:studentId`, `/comunicados/novo`), marcados `teacher` no mapa; Avisos é `/avisos`. Motivo: nenhuma tela é duplicada e o mapa continua sendo a fonte de menu, abas e guarda. Alternativa descartada: endereços `/professor/...` com telas repetidas.
- D3 (muda o comportamento): rota de gestão aberta pelo Professor redireciona ao Início (como a issue pede); rota dele sem a permissão (ficha sem "ver ficha do aluno", Enviar comunicado sem "enviar comunicado") mostra o estado "sem permissão" na moldura, para manter o quarto estado de tela e não esconder o motivo. Alternativa descartada: redirecionar também esses casos.
- D4: o contrato muda só em `GET /portal/shell`, que ganha o ramo do Professor (marca e contador). Motivo: o Professor não pode ler `GET /organization` (403, só gestão) e a barra do portal precisa da marca; uma rota nova repetiria o que a moldura já lê. Alternativa descartada: rota `/teacher/shell`.
- D5 (muda o comportamento): o contador da aba Avisos do Professor conta só as notificações não lidas do vínculo (RN-NOT-03), como o antigo sino; comunicado não tem leitura por Professor (RN-COM-08 é do aluno), então não conta. Hoje a lista de notificações dele vem vazia (nenhum tipo é de turma, RN-NOT-04), então o contador começa em zero; tipos de turma entram com os itens que criam o fato. Alternativa descartada: criar leitura de comunicado pela equipe (regra nova, fora do escopo).
- D6 (suposição): "comunicados para a equipe" é a lista que o Professor já vê em `GET /announcements` (o que enviou e o destinado às turmas dele, RN-COM-01), mostrada só para leitura, sem filtros nem ações; criar, e o limite diário, ficam em Enviar comunicado. A especificação não define outro público "equipe", e o servidor não tem. Se o dono quis dizer um aviso feito para professores, é regra nova (destino e leitura), a tratar em outro item.
- D7: sem seletor de unidade na barra do portal, as notificações do Avisos vêm sem `unitId` (todas as unidades do vínculo) e o `UnitScopeProvider` interno serve só às telas de comunicado, que já escolhem a unidade pelo destino. Alternativa descartada: pôr o seletor de unidade na barra do portal (função que a issue não pede e a #786 tirou das barras).
- D8: o atalho "Ver minhas turmas" da tela sem acesso levava a `/turmas` (gestão, que o Professor não alcança mais) e vira "Ver minha agenda".
- D9: `AccountPage` e `MyLinks` continuam tratando o Professor como perfil da gestão (Privacidade e "Perfil de professor", RF-ACE-04 e RF-PRO-05); só a escolha da moldura muda.
- D10: a "Visão do Professor" na ficha (`SidePanel`) continua como está (README de design, RNF-59, citada nesta #789).
- Suposição: a ordem das abas do mapa é Início, Agenda, Avisos, Enviar comunicado (a da issue); se o dono quiser outra, é troca de linha em `portalTabs`.

## Construção

- T1 — arquivos: `PortalShell.java` (`teacherView`, usa `Notifications.unreadCount`), `PortalStudentController.java` (ramo do Professor, sem termo), `PortalShellIT.java` (teste novo do Professor e o 403 dele sai da lista), `docs/openapi.yaml` (`/portal/shell`) — prova: `mvnw verify -Dit.test=PortalShellIT -Djacoco.skip=true` → 8 testes, 0 falhas; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → verde; `TeacherPrivacyIT` (toca `/portal/shell`) → 1 teste verde
- T2 — arquivos: `mocks/handlers.ts`, `mocks/portal-shell.msw.test.ts` — prova: `npx vitest run src/mocks/portal-shell.msw.test.ts` → 6 testes verdes
- T3 — arquivos: `routes.ts` (`teacher`, `usesManagementShell`, `teacherGoesHome`, `portalTabs`, `teacherNotices`, `canAccess`; `teacherRecord` passa a pedir `STUDENT_RECORD`), `RequireArea.tsx`, `routes.test.ts`, `RequireArea.test.tsx` — prova: `npx vitest run src/routes.test.ts src/features/auth/RequireArea.test.tsx` → 56 verdes
- T4 — arquivos: `RoleShell.tsx`, `TeacherProviders.tsx` (novo), `PortalShell.tsx`, `PortalTabs.tsx`, `AreaUnavailablePage.tsx` ("Ver minha agenda"), `buildTabs.ts` e `ManagementShell.tsx` (sem Professor), `pt-BR.json`, testes (`PortalShell.test`, `AreaUnavailablePage.test`, `ChooseLinkPage.test`, `buildTabs.test`, `ManagementShell.test`, `OrgMark.test`, `routePattern.test`) — prova: `npx vitest run src/routes.test.ts src/features/auth src/features/portal/PortalShell.test.tsx src/features/permissions src/components/layout` → 36 arquivos, 590 verdes
- T5 — arquivos: `NotificationList.tsx` (novo, lista agrupada extraída), `NotificationPanel.tsx`, `useNotifications.ts` (`markRead` devolve a promessa), `TeacherNoticesPage.tsx` e `.test.tsx` (novos), `pt-BR.json`, `App.tsx` — prova: `npx vitest run src/features/portal/TeacherNoticesPage.test.tsx src/features/notifications src/i18n` → 25 verdes
- T6 — arquivos: `NewAnnouncementPage.tsx` (o Professor volta e confirma em Avisos, não em `/comunicados`), testes de Início, Agenda, painel da aula, ficha, Enviar comunicado e dos demais com Professor ajustados à moldura nova (`portalShellOk`, `expectTeacherAtHome` em `test/portalShell.ts`) — prova: `npx vitest run src/features/home src/features/agenda src/features/announcements src/features/students src/test/a11y.test.tsx` → verde
- T7 — arquivos: `e2e/professor-moldura.spec.ts` (novo), `e2e/inicio-professor.spec.ts`, `area-indisponivel`, `menu-permissoes`, `configuracao-unidade` (esperavam o menu lateral ou a tela sem acesso do Professor) — prova: `npm run e2e -- e2e/professor-moldura.spec.ts e2e/inicio-professor.spec.ts ...` → verde; `npm run e2e:full` dos dois specs (inclui 360 e 1440 px) → 3 + 4 verdes numa segunda rodada (a primeira teve 1 falha do crítico de `inicio-professor` com os workers em paralelo, não repetiu; instável sem mudança no código)
- T8 — arquivos: `visual/casos.ts` (`professor-avisos`, `professor-comunicado-novo`) — prova: `npm run test:visual:docker -- -g "professor|moldura-professor" --workers=2` → 56 passaram; `-g "portal"` → 124 passaram (nenhuma referência de Aluno e Responsável mudou)
- T9 — arquivos: `docs/design/README.md` — prova: `npx vitest run src/components/design-readme.test.ts src/test/baseComponentClasses.test.ts src/components/tokens.test.ts` → verde

Testes do item: unitários do front inteiros (`npx vitest run`) → 302 arquivos, 3571 testes verdes; `npm run lint`, `npm run typecheck`, `npm run build` → verdes; `PortalShellIT` e `TeacherPrivacyIT` → verdes; e2e dos 6 specs que tocam o Professor → verdes.
Regressão: não rodou (é da verificação: `mvnw test` inteiro, `mvnw verify`, `test:cov` e `e2e` inteiro ficam para a verificação e o CI).
Desvios:
- Branch real é `item/789-professor-moldura-portal` (a especificação cita outro nome); nada a fazer.
- D6/R5 pedem a confirmação do envio em tela: o `NewAnnouncementPage` navegava para `/comunicados` (que o Professor não alcança mais); agora vai para `/avisos` (mesmo estado do grupo de WhatsApp, mostrado em Avisos). Não estava na lista de arquivos do plano.
- `teacherRecord` no mapa passou de `AGENDA_VIEW` para `STUDENT_RECORD` (CA4: sem a permissão, "sem permissão" no endereço direto da ficha).
- As notificações do Professor no MSW continuam vazias (como o servidor, RN-NOT-04): o estado com dados vem dos testes (`TeacherNoticesPage.test.tsx`); `professor-avisos` no visual mostra o estado vazio das notificações e a lista de comunicados.
- A prova da troca de vínculo (CA14) está nos testes existentes de `ChooseLinkPage.test.tsx` (#675 CA8, Professor com `key` do vínculo e permissões lidas de novo) e no e2e `escolha-organizacao`; não ganhou teste novo Professor→Administrador.
- Comentários no código escrevem "issue 789" (um `#789` em `PortalTabs.tsx` reprova `portalPages.test.ts`).
Referências visuais: regeradas `moldura-professor`, `inicio-professor`, `agenda-painel-professor`, `ficha-professor` (só os tamanhos e temas que mudaram: ver `git status`) e criadas `professor-avisos` e `professor-comunicado-novo` (1440 e 390, claro e escuro). Nenhuma `portal-*` mudou.
Não é do item: nenhum.
Telas conferidas no visual (sem `--update-snapshots`): Visual local: professor|moldura-professor → passou (56); portal → passou (124).
Limpeza do Docker: imagens iguais antes e depois do teste visual (nada novo ficou).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-07, estado 89426608c4c7a4c94f6dcfdb6be1ca44fd6c2884

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PortalShell.test`, `RoleShell`, e2e `professor-moldura` (sem "Menu principal", sem sino) |
| CA2 | PASSOU | e2e `professor-moldura` (4 abas na ordem; 3 sem `ANNOUNCEMENTS`; 360 e 1440 no `e2e:full` do construtor, 4 abas no 360/1440 do spec) e `PortalShell.test` |
| CA3 | PASSOU | `routes.test.ts`, `npm test` verde (302 arquivos, 3571 testes) |
| CA4 | PASSOU | `routes.ts` (`teacherRecord` pede `STUDENT_RECORD`), testes de Agenda, painel e ficha verdes |
| CA5 | PASSOU | `TeacherNoticesPage.test.tsx` verde; `markRead` + `refreshPortalShell` |
| CA6 | PASSOU | `TeacherNoticesPage.test.tsx` (sem comunicados, vazio, erro, 403) |
| CA7 | PASSOU | e2e `professor-moldura` (envio e confirmação em Avisos); recusa de turma alheia já coberta no back-end |
| CA8 | PASSOU | e2e `professor-moldura` (estado sem permissão em `/comunicados/novo`); 403 do servidor não mudou |
| CA9 | PASSOU | `routes.test.ts` (varre o mapa), e2e `professor-moldura` (seis endereços levam a `/`; inexistente mostra "Página não encontrada") |
| CA10 | PASSOU | `routes.test.ts` / `RequireArea.test.tsx` (`/avisos` só do Professor) |
| CA11 | PASSOU | `PortalShellIT` 8 testes verdes; `portal-shell.msw.test.ts` verde |
| CA12 | PASSOU | `PortalShellIT` (isolamento entre organizações) |
| CA13 | PASSOU | `PortalShellIT` e leitura do diff: resposta só com marca, `reduced`, contador e `unit` |
| CA14 | PASSOU | `ChooseLinkPage.test.tsx` (troca de vínculo com `key`); sem teste novo Professor para Administrador (desvio já registrado na Construção) |
| CA15 | PASSOU | `npm test` (inclui `shell.test`, `noInternalAnchors`, `routePattern`, `a11y`); e2e de largura 360 e 1440 passou |
| CA16 | PASSOU | visual `professor|moldura-professor` 56 passaram; `portal` 124 passaram, sem `--update-snapshots` |

Comandos:
- `npm run lint && npm run typecheck && npm run build && npm test` (frontend) → verdes, 302 arquivos, 3571 testes
- `./backend/mvnw -f backend/pom.xml test` → 190 testes, 0 falhas
- `PortalShellIT` → 8 verdes; `TeacherPrivacyIT` → 1 verde
- `npm run e2e -- professor-moldura inicio-professor area-indisponivel menu-permissoes configuracao-unidade` → 11 passaram, 1 falhou (`inicio-professor.spec.ts:14`)
- `npm run e2e -- e2e/inicio-professor.spec.ts` repetido: falhou 3 vezes em 11 execuções (a 1ª rodada do conjunto, mais 2 repetições)
- `test:visual:docker -g "professor|moldura-professor" --workers=2` → 56 passaram; `-g "portal"` → 124 passaram; imagens do Docker iguais, nada novo ficou

Instáveis: nenhum fora do item (a falha abaixo é do próprio item).

Achados:
- obrigatório, código, `frontend/e2e/inicio-professor.spec.ts` linha 29 (`await expect(page.getByRole("navigation", { name: "Portal" })).toBeVisible()` logo depois de clicar em "Abrir a aula") — esperado: o teste `@critical` passa sempre (ele roda no CI de todo PR); observado: falha em cerca de 1 a cada 3 execuções com "navigation 'Portal' not found". Causa vista no `error-context.md`: a aula abre num diálogo modal (painel da aula) e, com ele aberto, o fundo (inclusive a barra) sai da árvore de acessibilidade, então a asserção depende de ser avaliada antes do modal abrir; evidência: 3 falhas em 11 execuções com o mesmo trecho; corrigir: tirar essa asserção depois do clique (ou conferir a moldura antes de abrir a aula e, depois, só a URL e o diálogo "Jiu-Jitsu Adulto"); repetir 6 vezes o arquivo para provar. A mesma checagem pode existir em `professor-moldura.spec.ts` após abrir aula: não há (não abre aula).
- sugestão, código, `frontend/src/features/portal/TeacherNoticesPage.tsx` (`onOpen`: `void panel.markRead(n.id).then(refreshPortalShell)`) — falha de `markRead` fica sem tratamento (promessa rejeitada solta); capturar o erro como o `markAll` faz.

Achados obrigatórios de especificação: nenhum.

### Correção da rodada 1
- Achado obrigatório (causa: `produto`, teste do item com asserção que corre contra o modal) — arquivos: `frontend/e2e/inicio-professor.spec.ts` (depois de "Abrir a aula" confere só a URL e o diálogo "Jiu-Jitsu Adulto"; a moldura já é conferida antes do clique) — prova: `npm run e2e -- e2e/inicio-professor.spec.ts --repeat-each=6` → 6 passaram
- Sugestão atendida (barata) — arquivos: `frontend/src/features/portal/TeacherNoticesPage.tsx` (`markRead` com falha mostra o mesmo aviso do `markAll`) — prova: `npx vitest run src/features/portal/TeacherNoticesPage.test.tsx` → 7 verdes
Testes: `npm run lint`, `npm run typecheck` → verdes.

### Rodada 2 — OK — 2026-12-07, estado a40f1916bb3b87857080abc11fc42836b1c4fa78

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA16 | PASSOU | mantidos da rodada 1; o diff desde ela toca só `e2e/inicio-professor.spec.ts` e `TeacherNoticesPage.tsx` (tratamento de falha de `markRead`), sem efeito nos critérios |

Comandos:
- `npm run lint && npm run typecheck && npm run build` → verdes
- `npm test` → 302 arquivos, 3571 testes verdes; `TeacherNoticesPage.test.tsx` → 7 verdes
- `npm run e2e -- e2e/inicio-professor.spec.ts --repeat-each=6` → 6 passaram (achado da rodada 1 corrigido)
- `npm run e2e -- professor-moldura inicio-professor area-indisponivel menu-permissoes configuracao-unidade` → 12 passaram
- `./backend/mvnw -f backend/pom.xml test` → 190 testes, 0 falhas (ITs e visual: sem mudança de código desde a rodada 1, mantidos)

Instáveis: nenhum.
Achados: nenhum. Achado obrigatório da rodada 1 (asserção contra o modal): corrigido. Sugestão da rodada 1 (`markRead`): atendida.

### Rodada 3 — OK — 2026-12-07, estado 0a0e91b2794ec5a849876f3eac70b93b881a48da

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA16 | PASSOU | mantidos da rodada 2; o diff desde ela toca só `frontend/visual/casos.ts` e referências dos casos `sem-acesso`, `pagina-nao-encontrada` e `cobrancas-sem-acesso` (removido), sem código de produto |
| CA16 | PASSOU | visual `pagina-nao-encontrada\|sem-acesso\|professor\|moldura-professor` sem `--update-snapshots` -> 64 passaram |

Comandos:
- `npm run lint && npm run typecheck` -> verdes
- `npx vitest run src/test src/components` -> 685 testes verdes
- `npm run test:visual:docker -- -g "pagina-nao-encontrada|sem-acesso|professor|moldura-professor" --workers=2` -> 64 passaram
- Nenhuma referência restante a `cobrancas-sem-acesso` em `frontend/` (só em docs históricos de medição do canvas)

Instáveis: nenhum.
Achados: nenhum. Correção do CI (exceção 2 do Escopo das telas) coerente: `cobrancas-sem-acesso` duplicaria `inicio-professor` pelo CA9; os outros dois casos passaram a usar Administrador e Coordenadora.

## Entrega

- **O que muda:** o Professor passa a usar a moldura do portal (`PortalShell`), com as quatro abas próprias (Início, Agenda, Alunos e Avisos, nessa ordem), sem menu principal e sem sino. A aba Avisos (`/avisos`) lista os comunicados das turmas do professor, marca como lidos e leva ao envio de comunicado novo (`/comunicados/novo`) só quando a permissão existe. Os endereços do Professor estão em `frontend/src/routes.ts`. O back-end (`PortalStudentController`, `PortalShell`) devolve só o necessário para a moldura: marca, indicador `reduced`, contador e unidade.
- **Verificação:** rodada 2 `OK` (estado `a40f1916bb3b87857080abc11fc42836b1c4fa78`), com CA1 a CA16 passando. Local: lint, typecheck, build, `npm test` (302 arquivos, 3571 testes), `PortalShellIT` e `TeacherPrivacyIT`, `mvnw test` (190 testes), e2e dos specs da tela (`professor-moldura`, `inicio-professor`, `area-indisponivel`, `menu-permissoes`, `configuracao-unidade`) e visual das telas do item sem `--update-snapshots` (`professor|moldura-professor` 56 passaram; `portal` 124 passaram).
- **Decisões:** a asserção de moldura do `inicio-professor.spec.ts` ficou antes de abrir a aula (o modal tira o fundo da árvore de acessibilidade); a rodada 1 apontou a falha (3 de 11 execuções) e a rodada 2 corrigiu, com 6 repetições passando. Falha de `markRead` em Avisos agora mostra o mesmo aviso do `markAll`.
- **Limitações:** a suíte visual inteira e o `e2e:full` ficam só para o CI. Referências visuais novas (`professor-avisos-*` e `professor-comunicado-novo-*`, 390 e 1440, claro e escuro) foram geradas para os casos desta tela.
- **Regressão local:** a verificação rodou a reduzida; a base (`dev`) está em `6bedc553` e não avançou, então a entrega não rodou regressão de novo.

### Correção da entrega
- CI do PR #860: job `visual` falhou em 3 casos fora do filtro local (`cobrancas-sem-acesso`, `pagina-nao-encontrada`, `sem-acesso`, 12 imagens), todos com o perfil Professor, que agora cai na moldura do portal (causa: `produto`; exceção 2 do "Escopo das telas", mudança de moldura pedida pela issue; `CI pegou o que o local não pegou`: casos do Professor fora do filtro `professor|moldura-professor`). Telas que o item pode mudar: as de gestão abertas pelo Professor.
- `cobrancas-sem-acesso` (Professor em `/cobrancas`) agora redireciona ao Início (CA9) e duplicaria `inicio-professor`; nenhum perfil sem `COLLECTIONS` alcança a gestão, então o caso e as 4 referências saíram. `sem-acesso` passou a usar o Administrador em `/administradores` (sem `STAFF_USERS`); `pagina-nao-encontrada` passou a usar a Coordenadora (moldura da gestão).
- arquivos: `frontend/visual/casos.ts`; referências regeradas `sem-acesso-*` e `pagina-nao-encontrada-*` (1440 e 390, claro e escuro); removidas `cobrancas-sem-acesso-*` — prova: `npm run test:visual:docker -- --update-snapshots -g "pagina-nao-encontrada|sem-acesso"` → 8 passaram; sem `--update-snapshots` → 8 passaram; `lint`, `typecheck`, `vitest run src/test` → verdes.
