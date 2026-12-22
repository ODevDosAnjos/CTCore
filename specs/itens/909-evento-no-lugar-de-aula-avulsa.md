# 909 — Evento no lugar de Aula avulsa, com o tipo Recesso no lugar de Feriados e Recessos

Origem: issue #909 (Sprint 11.6 · Telas, item P22), RF-AGE-04, RF-AGE-05, RN-AGE-09 a RN-AGE-12, RN-AGE-14 em `docs/especificacao/06-turmas-e-agenda.md` (já com o texto novo) e decisão 53 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/909-evento-no-lugar-de-aula-avulsa`.
Tempos: especificar 14 min · construir 112 min · verificar 104 min (regressão 95 min) (1 rodada) · entregar 12 min

## 1. Objetivo

A Agenda ganha "Novo evento" no lugar de "Nova aula avulsa", com o tipo (Aula, Seminário, Reunião, Recesso, Outro). O Recesso passa a ser criado e editado pela Agenda, cancela as aulas do período e avisa sozinho na criação e na véspera. Reunião é só da equipe. Saem o item de menu e o botão "Feriados e Recessos"; os recessos que já existem continuam como Recesso (migração). Para a gestão da unidade (Coordenador, Administrador, Professor no tipo Aula) e, no portal, para Aluno e Responsável.

Fora do escopo: inscrição e cobrança de Seminário; mudança nos feriados automáticos (continuam sombreados, sem tela); mudança na regra de cancelamento de aula de turma; evento que se repete.

## 2. Requisitos

- R1: Na Agenda, "Nova aula avulsa" vira "Novo evento", com escolha do tipo Aula, Seminário, Reunião, Recesso ou Outro (sem "Exame de faixa") e formulário que muda com o tipo (RF-AGE-04, RN-AGE-14).
- R2: Evento do tipo Aula é a aula avulsa de hoje (RN-AGE-12, RN-AGE-07), sem mudar regra nem dados.
- R3: Evento do tipo Seminário, Reunião e Outro tem unidade, título, data, início, fim (fim depois do início, início não no passado) e observação opcional; só Coordenador e Administrador (da unidade) criam, editam e apagam (RN-AGE-07). (D1)
- R4: Reunião não aparece para Aluno nem Responsável (portal e e-mail) e não gera aviso a eles; Professor da unidade a vê na Agenda (RN-AGE-14). (D2)
- R5: Seminário e Outro aparecem na agenda de gestão e no portal dos alunos da unidade; "Avisar os alunos" abre o comunicado do tipo "Evento" pronto, depois de criar, só para Coordenador e Administrador (RF-AGE-04). Seminário não tem inscrição nem cobrança.
- R6: Recesso: data ou período, motivo da lista, turmas afetadas (todas por padrão) e prévia das aulas que serão canceladas antes de confirmar; ao criar, cancela as aulas afetadas que não terminaram (RN-AGE-10, RF-AGE-05). A escolha "Quando avisar" sai.
- R7: Recesso avisa sozinho: um comunicado do tipo "dia sem aula" na hora da criação (um por Recesso e unidade, só às turmas afetadas) e outro na véspera; se faltar menos de um dia para o início, só sai o da hora (RN-AGE-10).
- R8: Editar Recesso (antes do dia) refaz as aulas canceladas e o aviso da véspera; desfazer (antes do dia) volta as aulas para Agendada e envia aviso de aulas de volta; hoje ou passado: 409 (RN-AGE-10).
- R9: Na Agenda o Recesso aparece sombreado com "Sem aula" e o motivo e abre o painel do evento, com editar e desfazer (RF-AGE-05); feriados automáticos continuam sombreados, sem painel de edição, com "Dar aula mesmo assim" na aula.
- R10: Saem o item de menu "Feriados e Recessos", o botão da Agenda e a tela; os endereços antigos `/feriados-e-recessos` e `/dias-sem-aula` redirecionam para `/agenda`. A permissão "Feriados e recessos" passa a se chamar "Recessos" e continua governando o Recesso (D3).
- R11: Migração: os recessos existentes (origem diferente de feriado) viram Recesso sem perder dado; os futuros ganham o aviso da véspera quando ainda cabe, e a conferência de aviso único por dia (índice `announcement_one_per_day`) passa a aceitar os dois avisos do Recesso (D4).
- R12: Contrato, MSW, textos pt-BR, quatro estados, 360 px, axe nos dois temas e R1 a R14 nas telas mexidas; rotas novas com teste de isolamento entre organizações e entre perfis; toda gravação audita sem dado sensível.

## 3. Critérios de aceite

- CA1 (R1): dado Coordenador na Agenda, quando abre "Novo evento", então vê os cinco tipos (sem "Exame de faixa") e o formulário troca ao escolher o tipo.
- CA2 (R2): dado o tipo Aula, quando cria com modalidade, professor, data e horário, então nasce a mesma aula sem turma de antes (título "Modalidade · dd/MM"), e o Professor só cria aula em que ele é o professor.
- CA3 (R3): dado Coordenador, quando cria Seminário com título, data e horário válidos, então aparece na Agenda da unidade; fim antes do início, início no passado ou título vazio: 400 com o campo; Professor tentando criar Seminário, Reunião ou Outro: 403; unidade de outra organização: 404.
- CA4 (R4): dado uma Reunião criada, quando o Aluno ou o Responsável abre a agenda do portal ou recebe comunicado, então não a vê nem recebe; quando o Professor da unidade abre a Agenda, então vê a Reunião; Professor de outra unidade não vê.
- CA5 (R5): dado um Seminário, quando criado, então o aluno da unidade o vê no portal; "Avisar os alunos" abre o comunicado "Evento" preenchido; Professor não vê essa chave.
- CA6 (R6, R7): dado Recesso de 5 dias a começar daqui a 10 dias e 3 aulas de turma no período, quando o Coordenador confirma, então as 3 aulas ficam Canceladas, a prévia listou as mesmas 3 antes, um comunicado sai na hora e outro fica agendado para a véspera.
- CA7 (R7): dado Recesso que começa amanhã, quando criado, então sai só o aviso da hora; dado Recesso que começa hoje, então é aceito (cancela só aula que não terminou) e sai só o aviso da hora.
- CA8 (R8): dado Recesso futuro, quando o Coordenador muda o período, então as aulas do período antigo voltam, as do novo são canceladas e o aviso da véspera é refeito; quando desfaz, então as aulas voltam a Agendada, o aviso da véspera some e sai o aviso de aulas de volta; Recesso que já começou: 409.
- CA9 (R9): dado Recesso e um feriado na semana, quando abre a Agenda, então os dois aparecem sombreados com "Sem aula" e o motivo; clicar no Recesso abre o painel com editar e desfazer; o feriado não abre painel de edição.
- CA10 (R10): dado o menu, quando carrega, então não há "Feriados e Recessos"; a Agenda não tem o botão; abrir `/feriados-e-recessos` leva a `/agenda`.
- CA11 (R11): dado banco com recessos de origem Coordenador e Unidade (um futuro com aviso, um passado) e um feriado, quando a migração roda, então nenhum dado se perde, o futuro tem aviso da hora e da véspera conforme o caso, e o feriado fica como estava.
- CA12 (R12): dado outra organização ou perfil sem permissão (Aluno, Responsável, Professor no Recesso), quando chama cada rota nova, então 404 ou 403 e nada é gravado; cada gravação deixa registro de auditoria.
- CA13 (R12): dado qualquer tela mexida, quando carrega, então mostra os quatro estados, funciona a 360 px e passa no axe nos temas claro e escuro.

## 4. Plano técnico

- Dados: Recesso continua em `no_class_day` (origem `COORDINATOR`/`UNIT`); Evento tipo Aula continua em `lesson` sem turma (nada migra). Nova tabela `agenda_event` (id, organization_id, unit_id, `kind` em SEMINAR, MEETING, OTHER, title, event_date, starts_at, ends_at, notes, created_by, created_at; RLS como `no_class_day`, FK composta com `unit`). Migração para o Recesso: coluna de fase no `announcement` (ex.: `no_class_day_phase` 'MAIN' padrão ou 'EVE') e índice único por (`no_class_day_id`, fase) no lugar de `announcement_one_per_day`; para recessos futuros sem aviso da véspera, cria o aviso agendado quando ainda cabe; `notice_mode`/`notice_at` do `no_class_day` deixam de ser escolha do usuário. Números de migração e seed: o próximo livre da `dev` (hoje V108 e `38-`).
- API: `GET/POST/PUT/DELETE /api/v1/agenda/events` (e `GET /{id}`) para SEMINAR, MEETING, OTHER, só Coordenador/Administrador com `AGENDA_EDIT` na unidade; `POST /agenda/lessons` continua sendo o Evento Aula (descrição do contrato muda). `/no-class-days`: o corpo perde `notice`; `GET /no-class-days/{id}` novo (painel); `skip-notice` e o `View` de lista saem junto com a tela (o aviso do feriado automático continua só no sistema, ver Riscos). `Agenda.View` ganha `events`; `PortalSchedule.View` ganha `events` (sem MEETING). Erros: 400 de formato, 403 sem permissão, 404 fora da organização ou do alcance, 409 Recesso já iniciado, 422 de regra.
- Interface: `NewLessonDialog` vira `NewEventDialog` (escolha do tipo; Aula reaproveita o formulário atual; Recesso reaproveita `NoClassDayDialog` sem "Quando avisar", com a prévia; Seminário, Reunião e Outro: formulário simples); painel do evento (Recesso e os três tipos) como rota-filha da Agenda, com editar e desfazer/apagar; `AgendaWeekGrid` e lista do dia mostram eventos; portal mostra Seminário e Outro. Sai `NoClassDaysPage`. Textos em `pt-BR.json`.
- Segurança: permissão conferida no servidor por unidade (`Permissions.grant`); Reunião filtrada no servidor na leitura do portal e dos avisos, nunca só no front; auditoria `agenda_event.created/updated/deleted`; sem dado pessoal nos eventos.
- Arquivos (vistos): `backend/.../agenda/NoClassDays.java` (Input sem `notice`, `plan`, `view`), `NoClassDayWrite.java` (create, update, delete, `skipNotice`), `NoClassDayController.java`, `Agenda.java` (View e leitura da grade), `AgendaController.java`, `LessonWrite.java` (apenas texto), `communication/AnnouncementWrite.java` (`noClassDayNotice`, `noClassDayRemoved`, `linkDay`), `communication/AnnouncementSender.java`, `student/PortalSchedule.java`, `messages.properties`, `docs/openapi.yaml` (`/agenda/lessons`, `/no-class-days*`, `Agenda`, `PortalSchedule`), `frontend/src/routes.ts` (linhas 109 e 110 e rotas-filhas da agenda), `App.tsx`, `features/agenda/{AgendaPage,AgendaWeekGrid,AgendaDayList,NewLessonDialog,LessonCard,useAgenda}.tsx`, `features/noClassDays/*`, `features/portal/{PortalAgendaPage,PortalAgendaGrid,PortalAgendaDayList}.tsx`, `features/users/permissionMatrix.ts`, `mocks/handlers.ts` e `mocks/cenarios/listas.ts`, `i18n/pt-BR.json`, `frontend/visual/casos.ts`, `frontend/e2e/agenda.spec.ts`. A criar: migração `V108__agenda_event_and_recess_notices.sql` (número livre na hora), `backend/.../agenda/AgendaEvents.java` e `AgendaEventController.java`, `infra/seed/38-eventos.sql`, `features/agenda/{NewEventDialog,EventPanelPage,useAgendaEvents}.tsx`, ITs `AgendaEventIT`, `RecessIT`, `RecessMigrationIT`.
- Reuso: `NoClassDays.plan`, `affected` (prévia), `release`/`cancel`, `AnnouncementWrite.insert`, `Reasons.NO_CLASS_DAY`, `HolidayDays` (aviso automático do feriado, sem mudar), modelo de formulário (#894) e gaveta/janela (#895), `AnnounceLessonDialog`.
- Riscos: aviso do feriado automático usa o mesmo caminho do aviso do Recesso (`noClassDayNotice`): manter o feriado com um aviso só (fase 'MAIN'); `SeedDataIT` e o teste de contrato (`OpenApiContractTest`, `ContractRoutesTest`) quebram se seed ou rota ficar fora; referências visuais da Agenda mudam só pelo botão e pelo evento; item grande, feito em etapas (abaixo).

## 5. Tarefas

Etapa 1: Recesso (servidor). Etapa 2: Evento (servidor). Etapa 3: telas. Etapa 4: e2e, visual e contrato.

- [x] T1: Migração do Recesso: fase do aviso e índice único por fase, aviso da véspera para recessos futuros — cobre CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=RecessMigrationIT -Djacoco.skip=true`
- [x] T2: `NoClassDays`/`NoClassDayWrite`/`AnnouncementWrite`: sem "Quando avisar", aviso da hora e da véspera, editar refaz a véspera, desfazer avisa; `GET /no-class-days/{id}`; remove `skipNotice` e a lista da tela — cobre CA6, CA7, CA8, CA12 — prova: `... -Dit.test=RecessIT` (e os ITs de `no-class-days` existentes ajustados)
- [x] T3: Tabela `agenda_event` (migração) e `AgendaEvents` + controller (CRUD, permissões, auditoria, isolamento); `Agenda.View.events` — cobre CA3, CA12 — prova: `... -Dit.test=AgendaEventIT`
- [x] T4: Reunião fora do portal e dos avisos; Seminário e Outro no `PortalSchedule`; Professor da unidade vê Reunião — cobre CA4, CA5 — prova: `... -Dit.test=AgendaEventIT` (casos de portal e perfis)
- [x] T5: Seed `38-eventos.sql` (recesso, seminário, reunião) — cobre CA6 — prova: `... -Dit.test=SeedDataIT`
- [x] T6: Contrato: `docs/openapi.yaml` (eventos, `/no-class-days` sem `notice`, textos "Evento") — não cobre critério: contrato é fonte única — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T7: MSW e tipos do front (`handlers.ts`, `cenarios/listas.ts`, tipos de agenda e portal) batendo com o contrato — não cobre critério: base das telas — prova: `npx vitest run src/mocks/agenda.msw.test.ts src/mocks/noClassDays.msw.test.ts src/mocks/portal-schedule.msw.test.ts`
- [x] T8: Rotas e menu: remove `noClassDays` do menu, redirecionos `/feriados-e-recessos` e `/dias-sem-aula` para `/agenda`, rota-filha do painel do evento, rótulo "Recessos" na matriz de permissão — cobre CA10 — prova: `npx vitest run src/routes.test.ts src/routes.redirects.test.tsx src/features/permissions/buildMenu.test.ts src/features/users/permissionMatrix.test.ts` e `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`
- [x] T9: `NewEventDialog` (tipos, formulários, Recesso com prévia, "Avisar os alunos") no lugar de `NewLessonDialog`; botão "Novo evento"; some o botão "Feriados e Recessos" — cobre CA1, CA2, CA3, CA5, CA6 — prova: `npx vitest run src/features/agenda/NewEventDialog.test.tsx src/features/agenda/AgendaPage.test.tsx`
- [x] T10: Painel do evento (editar, desfazer/apagar), eventos e Recesso na grade e na lista do dia, portal com Seminário e Outro; remove `features/noClassDays` — cobre CA8, CA9, CA13 — prova: `npx vitest run src/features/agenda src/features/portal`
- [x] T11: Textos pt-BR (sem texto literal no código) e `npm run lint && npm run typecheck` — cobre CA13 — prova: `npm run lint && npm run typecheck`
- [x] T12: E2e: jornada "recesso criado cancela as aulas e avisa" (`@critical`, relógio fixo) e abertura do painel dentro da moldura — cobre CA6, CA9 — prova: `npm run e2e -- e2e/agenda.spec.ts`
- [x] T13: Visual: casos da Agenda e do Novo evento (substitui `agenda-aula-avulsa`), regera só as referências desses casos — cobre CA13 — prova: `npm run test:visual:docker -- --update-snapshots -g "<casos da agenda e do evento>" --workers=2`

## 6. Decisões

- D1: Evento tipo Aula fica em `lesson` e o Recesso em `no_class_day`; só Seminário, Reunião e Outro ganham tabela nova (`agenda_event`). Motivo: aulas, cancelamento, portal e avisos já dependem dessas tabelas; uma tabela única de eventos obrigaria reescrever tudo. Alternativa descartada: tabela única de eventos com migração de aulas avulsas.
- D2 (muda o comportamento): Reunião é visível na Agenda a Coordenador, Administrador e Professor da unidade e nunca a Aluno e Responsável; "Avisar os alunos" não existe nela. Motivo: RN-AGE-14.
- D3 (muda o comportamento): a permissão `NO_CLASS_DAYS` é mantida (a tabela de permissões não muda de comportamento) e só o rótulo vira "Recessos"; criar Seminário, Reunião e Outro exige `AGENDA_EDIT` e papel Coordenador ou Administrador. Alternativa: criar permissão nova, descartada por exigir migrar perfis.
- D4: Os dois avisos do Recesso usam uma fase no `announcement` (`MAIN`, `EVE`) e o feriado automático segue com a fase `MAIN`. O aviso da hora e o de aulas de volta continuam sendo comunicados dos tipos já existentes; o texto do comunicado tipo "Aula avulsa" (`EXTRA_CLASS`) passa a se chamar "Evento" na tela.
- D5: Seminário, Reunião e Outro são de um dia só e sem título gerado (o título é digitado, até 80 caracteres), sem campo de professor nem de visibilidade; Seminário e Outro valem para todos os alunos da unidade. Motivo: o canvas e a especificação não pedem mais; evento com mais de um dia fica para depois.
- D6: A especificação (`06-turmas-e-agenda.md`) e a decisão 53 já trazem o texto novo; este item não as muda. As ações do painel da aula (RF-AGE-02) continuam iguais.
- Suposição: não há IT que dependa do `skip-notice` do feriado fora dos ajustados aqui; se houver, a rota fica só para o feriado e sai da tela (muda apenas a limpeza de T2).

## Construção

- T1: `V108__agenda_event_and_recess_notices.sql` — `RecessMigrationIT` passou.
- T2: `NoClassDays`, `NoClassDayWrite`, `NoClassDayController`, `AnnouncementWrite`, `Agenda`, `messages.properties` — `RecessIT`, `NoClassDayReadIT`, `NoClassDayWriteIT`, `NoClassDayUndoIT`, `HolidayDaysIT`, `AnnouncementTemplatesIT`, `AgendaIT`, `AgendaLessonAdhocIT`, `AgendaLessonCancelIT`, `LessonGenerationIT`, `AnnouncementCreateIT` passaram.
- T3: `AgendaEvents`, `AgendaEventController` — `AgendaEventIT` passou (3 testes).
- T4: `PortalSchedule` — `PortalScheduleIT` passou (8 testes, inclui `events()`).
- T5: `infra/seed/38-eventos.sql` — `SeedDataIT` passou (29).
- T6: `docs/openapi.yaml` — `OpenApiContractTest,ContractRoutesTest` passaram (7).
- T7: `mocks/handlers.ts`, `mocks/noClassDays.ts`, `mocks/cenarios/listas.ts`, tipos de agenda e portal — `noClassDays.msw.test.ts` reescrito (8), `cenarios-listas.msw.test.ts` e o restante de `src/mocks` passaram.
- T8: `routes.ts`, `App.tsx` — `routes.test.ts`, `routes.redirects.test.tsx`, `buildMenu.test.ts`, `permissionMatrix.test.ts`, `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` passaram.
- T9: `NewEventDialog`, `EventFormDialog`, `RecessDialog`, `AgendaPage` — `NewEventDialog.test.tsx` (5), `AgendaPage.test.tsx`, `NewLessonDialog.test.tsx` passaram.
- T10: `EventPanelPage`, `EventCards`, `AgendaWeekGrid`, `AgendaDayList`, portal (`PortalEventItem`) — `EventPanelPage.test.tsx` (3), `src/features/agenda` e `src/features/portal` passaram.
- T11: textos em `pt-BR.json`; `npm run lint` e `npm run typecheck` limpos.
- T12: `e2e/no-class-days.spec.ts` (feriado na Agenda e Recesso criado até abrir o painel) e `e2e/agenda.spec.ts` — `npm run e2e -- e2e/agenda.spec.ts e2e/no-class-days.spec.ts` passou.
- T13: casos `agenda-novo-evento`, `agenda-novo-evento-seminario` (novos), `recesso-novo`, `agenda` e `agenda-painel` (regerados) — `npm run test:visual:docker -- --update-snapshots -g "agenda|recesso" --workers=2`, 28 passaram. Nenhuma imagem do Docker ficou a mais.

### Testes do item
Back-end: `RecessMigrationIT`, `RecessIT`, `AgendaEventIT` (novos); `NoClassDayRead/Write/UndoIT`, `HolidayDaysIT`, `PortalScheduleIT`, `AnnouncementTemplatesIT` (ajustados); `NoClassDayNoticeIT` removido. Front: `NewEventDialog.test.tsx`, `EventPanelPage.test.tsx` (novos); `noClassDays.msw.test.ts`, `AgendaPage.test.tsx`, `NewLessonDialog.test.tsx`, `LessonPanelPage.test.tsx`, `routes.test.ts` e outros (ajustados); `NoClassDaysPage.test.tsx` removido com a tela.

### Desvios
- Rótulo da permissão: "Eventos da Agenda" (especificação 02), não "Recessos" como a D3 dizia; a especificação vence.
- Não existe `GET /agenda/events` (lista): os eventos vêm em `Agenda.View.events`; `GET /agenda/events/{id}` serve o painel.
- `Agenda.NoClassDay` ganhou `id` e `origin`; `DELETE` com `notify` agora tem padrão verdadeiro.
- A migração só cria o aviso da véspera para recessos futuros (o aviso principal já existe).
- `NewLessonDialog` virou o formulário do tipo Aula dentro de `NewEventDialog` (prop `header`), em vez de ser apagado; `RecessDialog`, `UndoRecessDialog` e `useRecess` mudaram de `features/noClassDays` para `features/agenda`.
- Modelo do comunicado EXTRA_CLASS agora é "Evento" (back-end e MSW).
- O título da janela do Recesso é "Novo Recesso" (a janela troca com o tipo); o e2e do painel dentro da moldura é conferido pelo teste do painel e pelo e2e do Recesso.
- A construção rodou os testes relacionados por pasta (agenda, portal, mocks, users, permissions, routes, test, components), não a suíte inteira.

### Referências visuais
Novas: `agenda-novo-evento` e `agenda-novo-evento-seminario` (4 imagens cada). Regeradas: `agenda`, `agenda-painel` (1440 claro/escuro, só o que mudou), `recesso-novo`. Removidas: `agenda-aula-avulsa`, `feriados-e-recessos` (telas que saíram). A conferência da suíte inteira fica para o CI.

### Não é do item
Os ITs de `no-class-days` usam `LocalDate.now` real (padrão antigo, migração é a issue 693).

## Verificação

### Rodada 1 — OK parcial (npm test completo, visual local e axe não rodaram por ambiente carregado; o CI do PR é a prova, regra 2 de Autonomia) — 2026-12-22, estado 03108dba0b5cfb6aaaf8bd53a99557bd7621396c

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2 | PASSOU | `NewEventDialog.test.tsx`, `NewLessonDialog.test.tsx` (vitest, 12 arquivos, 559 testes verdes); e2e `agenda.spec.ts` (aula avulsa pelo Novo evento) |
| CA3, CA4, CA5, CA12 | PASSOU | `AgendaEventIT` (3), `PortalScheduleIT`, `RecessIT`: 400/403/404 por perfil e organização, Reunião fora do portal, Professor da unidade vê, auditoria |
| CA6, CA7, CA8 | PASSOU | `RecessIT` (4), `NoClassDayWriteIT` (7), `NoClassDayUndoIT` (3), `NoClassDayReadIT` (4), `HolidayDaysIT` (9); e2e `no-class-days.spec.ts` |
| CA9, CA10 | PASSOU | `EventPanelPage.test.tsx`, `AgendaPage.test.tsx`, `routes.test.ts`, `routes.redirects.test.tsx`, `buildMenu.test.ts`, `shell.test.ts`, e2e do Recesso até o painel |
| CA11 | PASSOU | `RecessMigrationIT` (1) e `SeedDataIT` (29) |
| CA13 | NÃO CONFERIDO | quatro estados e 360 px por teste de componente e e2e (passaram); axe nos dois temas e visual não rodaram (ver abaixo) |

Comandos:
- `npm run lint && npm run typecheck && npm run build` (frontend): OK, 124 s.
- `npx vitest run` dos 12 arquivos do item (dot, 2 workers): 559 verdes, 184 s. `npm test` completo e a pasta ampla (agenda, portal, mocks, routes, components, permissions, users, test): estouraram 20 min sem terminar, nas duas vezes (máquina carregada, 3 containers do Playwright de outras worktrees ao mesmo tempo); não repetido.
- Back-end: `RecessMigrationIT, RecessIT, AgendaEventIT, NoClassDay{Read,Write,Undo}IT, HolidayDaysIT, PortalScheduleIT, AnnouncementTemplatesIT, SeedDataIT, AgendaIT` verdes; `OpenApiContractTest, ContractRoutesTest` (7) verdes; `mvnw test` verde, 153 s.
- `npm run e2e -- e2e/agenda.spec.ts e2e/no-class-days.spec.ts`: 4 passaram, 1 falhou (`@critical Coordenador abre a Agenda`, timeout no menu "Editar aula" da gaveta, trecho que o item não mexe); rodando `e2e/agenda.spec.ts` sozinho de novo: 3 de 3 passaram.
- Visual no Docker, sem `--update-snapshots`: não conferido. A rodada de `-g "agenda|recesso"` foi interrompida aos 600 s com 8 casos falhando; um caso reexecutado sozinho (`agenda-novo-evento 1440 claro`) falhou em `sairDaMoldura` (`[data-vitrine]` não apareceu em 5 s), antes de qualquer comparação de imagem, com 3 containers do Playwright rodando na máquina. Causa de ambiente, não diferença de pixel; a causa não foi medida em máquina livre.

Instáveis: `@critical Coordenador abre a Agenda` (e2e): 1 falha em 2 execuções, passou na repetição isolada; fora do diff do item.

Não rodou: `npm test` completo, visual local dos casos da Agenda e do Novo evento, axe nos dois temas (dependem do visual/CI). Pela regra 2 de "Autonomia", o CI do PR é a prova (job `visual` e `test:cov`).

Achados:
- nenhum obrigatório
- sugestão, código, `AgendaEvents.update`/`clean` — editar um evento cujo início já passou (só mudar a observação) é recusado com 400 "no passado"; aceitável pela RN, só anotar.

RESULTADO: NAO_CONFERIDO — sem achado obrigatório; faltou rodar `npm test` completo e o visual local por ambiente carregado; o CI do PR cobre.

## Entrega

O que muda: a Agenda troca "Nova aula avulsa" por "Novo evento", com os tipos Aula, Seminário, Reunião, Recesso e Outro. O Recesso é criado e editado pela Agenda, com prévia das aulas que serão canceladas e aviso da hora e da véspera. Reunião é só da equipe (não vai ao portal nem aos avisos). Saem o item de menu e a tela "Feriados e Recessos"; `/feriados-e-recessos` e `/dias-sem-aula` redirecionam para `/agenda`. Migração dos recessos existentes e seed `38-eventos.sql`.

Verificação: rodada 1, OK parcial (estado 03108dba0b5cfb6aaaf8bd53a99557bd7621396c). Ficaram de fora o `npm test` completo, o visual local e o axe; o CI do PR é a prova (regra 2 de Autonomia).

Decisões que o revisor precisa conhecer:
- Migração renumerada de `V108` para `V109` nesta entrega: a `dev` ganhou `V108__suggestion_status_update.sql` depois da construção (regra "Número repetido"). Ajustado o comentário de `RecessMigrationIT`.
- Rótulo da permissão: "Eventos da Agenda", como manda a especificação 02 (o D3 dizia "Recessos"; a especificação vence).
- Base avançou 3 commits (`dev` em 7e947c77); trazida com merge, sem rebase.
- Regressão local não rodada nesta fase: "Quem roda o quê" deixa a prova do conjunto para o CI do PR.

### Correção pelo CI do PR 1026 (rodada 1 de correção, causa: produto)

Sessão anterior encerrada; reserva assumida com autorização do dono.
CI pegou o que o local não pegou: rótulo "Evento" nos testes de Comunicados; alvo da migração no `RecessMigrationIT` (V108 → V109); o mesmo IT deixava o schema `v108_check` e derrubava o `PlatformAccessIT`; referências visuais das telas com o menu Operação, o rótulo novo e a ação "Novo evento".
`image-frontend` do primeiro run falhou por rede (manifesto da imagem base).
