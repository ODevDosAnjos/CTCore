# 655 — RF-AGE-01/04 · Agenda de domingo a sábado, filtros da unidade e aula avulsa

Origem: issue #655 (Sprint 10.5, autor `ODevDosAnjos`), RF-AGE-01 e RF-AGE-04 (`docs/especificacao/06-turmas-e-agenda.md`), RF-POR-04 (`14-portal-do-aluno.md`), RN-COM-04 e RN-COM-06 (`13-comunicacao-e-notificacoes.md`), RNF-45, RNF-49, RNF-53 e RNF-54 (`00-visao-geral.md`) e decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/655-agenda`.
Tempos: especificar 10 min · construir 20 min (2 rodadas) · verificar 26 min (regressão 24 min; 2 rodadas) · entregar 2 min (2 rodadas)

## 1. Objetivo

Ajustar Operação › Agenda, a Nova aula avulsa e o aviso da aula avulsa ao que o dono pediu no teste da 10.5: semana de domingo a sábado (gestão e portal), filtro de modalidade só com as modalidades da unidade escolhida, seletor de turma logo abaixo de "Uma turma" e só com turmas da modalidade, título da avulsa gerado, e "Avisar turma" da avulsa abrindo o comunicado "Aula avulsa" com o agendamento da RNF-53. Serve a quem opera a agenda (Coordenador, Administrador, Professor com `AGENDA_EDIT`) e ao aluno no portal.

Fora do escopo: a regra da janela do agendamento na API e o rodapé "Voltar" + um só botão de confirmar na janela "Avisar turma" (já entregues na #658, R7 e R8; aqui só se usa e se prova para a aula avulsa); o aviso depois de editar uma aula avulsa; o texto do modelo "Aula avulsa" (RF-COM-03); mudar `ChoiceCards` (D2); renomear títulos de avulsas já gravadas (D3).

## 2. Requisitos

- R1 (RF-AGE-01): a grade da semana da Agenda e os atalhos e setas de semana usam semanas de domingo a sábado; a coluna de cada dia mostra o nome do dia certo.
- R2 (RF-POR-04): a agenda do portal (grade no computador e lista do dia no celular) usa a semana de domingo a sábado; a API do portal devolve `weekStart` no domingo e `weekEnd` no sábado.
- R3 (RF-AGE-01, RNF-45): a Agenda não tem subtítulo.
- R4 (RF-AGE-01): o filtro de modalidade da Agenda só lista as modalidades ativas oferecidas pela unidade escolhida (API e MSW), e trocar de unidade limpa os filtros de professor e modalidade escolhidos (D4).
- R5 (RF-AGE-04, RNF-49): em "Quem vê na agenda e no portal", o seletor de turma aparece logo abaixo da opção "Uma turma" (D2) e só lista turmas ativas da unidade da modalidade escolhida; trocar a modalidade limpa a turma escolhida; a API recusa (422 em `visibilityClassId`) turma de outra modalidade.
- R6 (RF-AGE-04, RNF-54): a Nova aula avulsa não tem campo de título; o título é gerado pelo servidor a partir da modalidade e da data (`<Modalidade> · dd/MM`, D1) e acompanha a data quando a avulsa é editada para outro dia.
- R7 (RF-AGE-04, RN-COM-04): "Avisar os alunos" ao criar e "Avisar turma" no painel da aula avulsa abrem a janela do comunicado com o tipo "Aula avulsa" (`EXTRA_CLASS`), destino a turma de visibilidade ou, sem ela, a unidade da aula, mostrado como campo de lista já escolhido (D5).
- R8 (RNF-53, RN-COM-06): o aviso da aula avulsa agendado para depois do início da aula é recusado pela API (400 em `sendAt`) e pela tela; na janela, "Agendar" pode ser desfeito ("Voltar") e há um só botão de confirmar.

## 3. Critérios de aceite

- CA1 (R1): dado a Agenda no computador com o relógio fixo numa quarta (ex.: 2026-11-25), quando a tela abre, então a grade vai de domingo 22/11 a sábado 28/11, a primeira coluna é "Dom" e a consulta à API usa `from=2026-11-22&to=2026-11-28`; "Esta semana" e "Próxima semana" e as setas mudam de domingo em domingo.
- CA2 (R1): dado o relógio fixo num domingo, quando a Agenda abre, então a semana mostrada começa nesse domingo (não na segunda anterior).
- CA3 (R2): dado `GET /portal/schedule?week=2026-11-04` (quarta), então `weekStart` é `2026-11-01` e `weekEnd` `2026-11-07`; uma aula de domingo 2026-11-08 cai na semana seguinte; sem `week`, `weekStart` é o domingo da semana de hoje no fuso da unidade.
- CA4 (R2): dado o portal a 1024 px, quando a agenda abre, então a primeira coluna da grade é o domingo; a 360 px, as setas de dia passam de sábado para o domingo da semana seguinte e a lista do dia mostra o domingo como primeiro dia da semana.
- CA5 (R3): dado a Agenda, quando abre, então o cabeçalho tem só o título e as ações, sem subtítulo (teste de componente).
- CA6 (R4): dado a unidade A que oferece Jiu-Jitsu e a unidade B que oferece só Judô, quando `GET /agenda?unitId=<B>`, então `modalities` traz só Judô; no MSW, o mesmo vale.
- CA7 (R4): dado a Agenda com a modalidade Jiu-Jitsu escolhida no filtro, quando a pessoa troca de unidade (no topo ou no seletor da tela), então o filtro de professor e de modalidade fica vazio e a consulta não leva `modalityId`.
- CA8 (R5): dado a Nova aula avulsa, quando a pessoa escolhe "Uma turma", então o seletor de turma aparece logo depois dessa opção no DOM e na tela, sem outra opção entre eles.
- CA9 (R5): dado turmas ativas de Jiu-Jitsu e de Judô na unidade, quando a pessoa escolhe a modalidade Judô, então o seletor só lista as turmas de Judô; sem modalidade escolhida o seletor fica desabilitado; trocar de Judô para Jiu-Jitsu limpa a turma escolhida.
- CA10 (R5): dado `POST /agenda/lessons` com `modalityId` Judô e `visibilityClassId` de uma turma de Jiu-Jitsu, então 422 em `visibilityClassId` e nada é gravado.
- CA11 (R6): dado a Nova aula avulsa, quando abre, então não há campo "Título"; dado `POST /agenda/lessons` sem `title` com modalidade Jiu-Jitsu e data 2026-12-12, então 201 e `title` é "Jiu-Jitsu · 12/12" (no painel, na lista da agenda e na auditoria `lesson.created`).
- CA12 (R6): dado uma aula avulsa "Jiu-Jitsu · 12/12", quando editada para 2026-12-14, então o título passa a "Jiu-Jitsu · 14/12"; a aula de turma editada não muda de título.
- CA13 (R7): dado a Nova aula avulsa com "Avisar os alunos" ligado e "Todas as turmas da unidade", quando salva, então abre a janela do comunicado com o tipo "Aula avulsa", título e texto do modelo `EXTRA_CLASS` e o destino "Unidade" como lista com a unidade da aula escolhida (não editável); com "Uma turma", o destino é a turma.
- CA14 (R7): dado o painel de uma aula avulsa e a pessoa com a permissão de comunicados, quando clica "Avisar turma", então o botão está habilitado e abre a mesma janela de CA13; sem a permissão, o botão fica desabilitado.
- CA15 (R8): dado a janela do aviso da avulsa, quando a pessoa clica "Agendar", então aparecem "Voltar" e um só botão de confirmar ("Enviar agora" some); "Voltar" volta ao rodapé inicial; um horário depois do início da aula mostra o erro no campo e não envia; o envio leva `type: EXTRA_CLASS`, `aboutDate` e `aboutTime` da aula.
- CA16 (R8): dado `POST /announcements` do tipo `EXTRA_CLASS` para a unidade, com `aboutDate`/`aboutTime` de uma aula avulsa e `sendAt` um minuto depois do início dela, então 400 em `sendAt` e nada é gravado; um minuto antes, 201 `SCHEDULED`.

## 4. Plano técnico

- Dados: não muda (a coluna `lesson.title` continua; só passa a ser preenchida pelo servidor).
- API:
  - `GET /api/v1/portal/schedule`: `weekStart` = domingo (`TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY)` em `PortalSchedule.view`), `weekEnd` = sábado.
  - `GET /api/v1/agenda`: não muda no código (`from`/`to` vêm do front; `modalities` já é `unit_modality.offered` + `organization_modality.active`); CA6 ganha caso no IT.
  - `POST /api/v1/agenda/lessons`: `title` sai do `CreateInput` e do contrato; o servidor grava `<modality.name> · dd/MM` (D1). Turma de visibilidade precisa ser ativa, da unidade **e da modalidade** (`training_class.modality_id = :m`), senão 422 em `visibilityClassId`.
  - `PATCH` de edição da aula (`LessonWrite`, `update lesson set lesson_date = ...`): quando `class_id is null`, regrava `title` com a modalidade e a nova data.
  - `POST /api/v1/announcements`: não muda (janela da RNF-53 já existe, #658); só ganha a prova da avulsa (CA16).
  - `docs/openapi.yaml`: `LessonCreateInput` sem `title` (nem em `required`); descrição de `POST /agenda/lessons` cita o título gerado e a turma da modalidade; descrição de `/portal/schedule` (linha ~3706) passa a "domingo a sábado" e "vale o domingo dela".
- Interface:
  - `agendaDates.ts`: `mondayOf` vira `sundayOf` (domingo da semana); `weekDays` começa no domingo. `weekday` continua 1 (segunda) a 7 (domingo), como o servidor.
  - `AgendaPage.tsx`: `thisMonday` → `thisSunday` com `sundayOf`; sem subtítulo no `PageHeader` (conferir, CA5); ao mudar `topUnit` ou `filters.unitId`, zera `teacherId`/`modalityId` (o seletor da tela já zera; falta o do topo).
  - `AgendaWeekGrid.tsx`: rótulo da coluna por `weekday(d)` em vez de `i + 1`.
  - Portal (`PortalAgendaGrid.tsx`, `PortalAgendaPage.tsx`): usam `weekDays(data.weekStart)`; passam a domingo com a API e o MSW, sem outra mudança esperada.
  - `NewLessonDialog.tsx`: sai o campo título e `titleRequired`; opções de "Quem vê" na ordem "Todas as turmas da unidade" e depois "Uma turma", com o seletor `Pick` logo abaixo (D2); turmas filtradas por `modality.id === modalityId`; seletor desabilitado sem modalidade; `setModalityId` limpa `classId`; "Uma turma" só aparece quando a unidade tem turma ativa (como hoje).
  - `useLessonActions.useActiveClasses`: o tipo do item passa a `{ id, name, modality: { id, name } }` (a lista `/classes` já devolve `modality`).
  - `AgendaPage.tsx` `onSaved`: `type: "EXTRA_CLASS"`.
  - `LessonPanelPage.tsx`: `canNotify` sem exigir `lesson.class`; `noticeOf` monta, para a avulsa, destino `CLASS` da `visibilityClass` ou `UNIT` da `lesson.unit`, com `type: "EXTRA_CLASS"` (cancelada continua `CANCELED_CLASS`).
  - `AnnounceLessonDialog.tsx`: o destino deixa de ser `Input` de texto e vira `Select` desabilitado com a única opção já escolhida (rótulo "Unidade" ou "Turma") (D5). Rodapé de agendar e validação já existem (#658).
  - MSW (`mocks/handlers.ts`): `GET /agenda` devolve só as modalidades oferecidas pela unidade (dos dados de unidade do mock); `POST /agenda/lessons` gera o título, recusa turma de outra modalidade e ignora `title`; edição da avulsa regera o título; `GET /portal/schedule` com `weekStart` no domingo.
  - Textos (`i18n/pt-BR.json`): saem `agenda.new.lessonTitle` e `agenda.new.titleRequired` se ficarem sem uso; `agenda.new.classPickNoModality` (a criar, ex.: "Escolha a modalidade primeiro") se o seletor desabilitado precisar de ajuda; rótulos do destino na janela (`announcements.lesson.destUnitLabel`, `destClassLabel`, a criar se não houver).
  - Quatro estados, 360 px e axe: as telas já os têm; não muda a estrutura.
- Segurança: não muda (permissões `AGENDA_EDIT` e de comunicados já conferidas no servidor; o servidor reconfere turma, modalidade e unidade).
- Arquivos:
  - Back-end a alterar: `backend/src/main/java/br/com/ctcore/student/PortalSchedule.java` (`view`), `backend/src/main/java/br/com/ctcore/agenda/LessonWrite.java` (`CreateInput`, `create`, edição), testes `student/PortalScheduleIT.java` (`weekAndZone`), `agenda/AgendaLessonAdhocIT.java` (título, turma de outra modalidade), `agenda/AgendaLessonEditIT.java` (título da avulsa após mudar a data), `agenda/AgendaIT.java` (modalidades por unidade), `communication/AnnouncementCreateIT.java` (CA16).
  - Contrato: `docs/openapi.yaml`.
  - Front-end a alterar: `features/agenda/agendaDates.ts`, `AgendaPage.tsx`, `AgendaWeekGrid.tsx`, `NewLessonDialog.tsx`, `useLessonActions.ts`, `LessonPanelPage.tsx`, `features/announcements/AnnounceLessonDialog.tsx`, `mocks/handlers.ts`, `i18n/pt-BR.json`; testes `AgendaPage.test.tsx`, `NewLessonDialog.test.tsx`, `LessonPanelPage.test.tsx`, `AnnounceLessonDialog.test.tsx`, `features/portal/PortalAgendaPage.test.tsx`; e2e `e2e/agenda.spec.ts`, `e2e/portal-agenda.spec.ts` (o laço que procura "segunda" no portal passa a "domingo").
  - Referências visuais a regerar (mudança pedida): `agenda`, `moldura-professor`, `agenda-aula-avulsa`, `aula-avisar-turma`, `portal-agenda`, `portal-celular-abas`.
- Reuso: `AnnounceLessonDialog` e `sendAtProblem` (#658), `checkWindow` da `AnnouncementWrite` (#658), `ChoiceCards`, `Pick`, `FilterMenu`, `useSelectedUnit`.
- Riscos: testes e e2e que assumem segunda como primeiro dia (`AgendaPage.test`, `PortalAgendaPage.test`, `agenda.spec`, `portal-agenda.spec`, `PortalScheduleIT`) quebram e mudam junto; `noNumberedIssues`/telasCanvas: não escrever "#NNN" em comentário do front (escrever "issue 655"); o `lessonFixture.ts` e casos do MSW com `title` digitado continuam válidos (o campo só deixa de ser enviado).

Telas que este item pode mudar: Operação › Agenda (computador e celular, inclusive a do Professor), painel da aula, Nova aula avulsa, janela "Avisar turma" (aviso da aula), Portal › Agenda (computador e celular).

## 5. Tarefas

Etapa 1 — semana de domingo a sábado e filtros da Agenda.

- [x] T1: back-end do portal: `PortalSchedule` com `previousOrSame(SUNDAY)`; `PortalScheduleIT.weekAndZone` com as datas de CA3; contrato `/portal/schedule` — cobre CA3 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalScheduleIT -Djacoco.skip=true`
- [x] T2: front da semana: `agendaDates` (`sundayOf`, `weekDays`), `AgendaPage` (atalhos e setas), `AgendaWeekGrid` (rótulo por `weekday`), MSW do portal (`weekStart` domingo); testes com relógio fixo (`vi.setSystemTime`) em `AgendaPage.test.tsx` e `PortalAgendaPage.test.tsx`; ajuste de `e2e/agenda.spec.ts` e `e2e/portal-agenda.spec.ts` — cobre CA1, CA2, CA4, CA5 — prova: `cd frontend && npx vitest run src/features/agenda/AgendaPage.test.tsx src/features/portal/PortalAgendaPage.test.tsx`
- [x] T3: filtros por unidade: caso em `AgendaIT` com duas unidades e modalidades diferentes; MSW `GET /agenda` com as modalidades da unidade; `AgendaPage` limpa professor e modalidade ao trocar a unidade do topo; teste em `AgendaPage.test.tsx` — cobre CA6, CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AgendaIT -Djacoco.skip=true` e `cd frontend && npx vitest run src/features/agenda/AgendaPage.test.tsx`

Etapa 2 — aula avulsa e o aviso dela.

- [x] T4: back-end da avulsa: `LessonWrite` sem `title` no `CreateInput`, título gerado na criação e regravado na edição da avulsa, turma de visibilidade da mesma modalidade; contrato `LessonCreateInput`; casos em `AgendaLessonAdhocIT` (troca os casos "título vazio/longo" pelo título gerado e acrescenta turma de outra modalidade) e `AgendaLessonEditIT` — cobre CA10, CA11 (API), CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=AgendaLessonAdhocIT,AgendaLessonEditIT" -Djacoco.skip=true`
- [x] T5: Nova aula avulsa no front: sem título, ordem das opções com o seletor logo abaixo de "Uma turma", turmas pela modalidade, seletor desabilitado sem modalidade, troca de modalidade limpa a turma; `useActiveClasses` com `modality`; MSW de `POST /agenda/lessons`; textos; `NewLessonDialog.test.tsx` — cobre CA8, CA9, CA11 (tela) — prova: `cd frontend && npx vitest run src/features/agenda/NewLessonDialog.test.tsx`
- [x] T6: aviso da avulsa: `onSaved` com `EXTRA_CLASS`; `LessonPanelPage` (`canNotify` e `noticeOf` da avulsa); `AnnounceLessonDialog` com destino em lista desabilitada; testes em `AnnounceLessonDialog.test.tsx` e `LessonPanelPage.test.tsx` (tipo, destino, "Voltar", um só confirmar, horário depois da aula recusado na tela, corpo com `type`/`aboutDate`/`aboutTime`); caso `EXTRA_CLASS` em `AnnouncementCreateIT` — cobre CA13, CA14, CA15, CA16 — prova: `cd frontend && npx vitest run src/features/announcements/AnnounceLessonDialog.test.tsx src/features/agenda/LessonPanelPage.test.tsx` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AnnouncementCreateIT -Djacoco.skip=true`
- [x] T7: referências visuais das telas do item (mudança visual pedida): regerar só os casos `agenda`, `moldura-professor`, `agenda-aula-avulsa`, `aula-avisar-turma`, `portal-agenda` e `portal-celular-abas`, nos dois temas, e conferir cada diferença antes — não cobre critério: o AGENTS.md pede a referência atualizada da tela mexida — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "^(agenda|moldura-professor|agenda-aula-avulsa|aula-avisar-turma|portal-agenda|portal-celular-abas) " --workers=2` (o título do caso é `<nome> <largura> <tema>`; conferir que só esses casos mudaram)

## 6. Decisões

- D1 (muda o comportamento): título da avulsa gerado pelo servidor como `<Modalidade> · dd/MM` (ex.: "Jiu-Jitsu · 12/12"), no padrão do nome gerado da turma ("Judô · Qua 17h"), e regravado quando a edição muda a data, para nunca descrever outro dia (RNF-54). Alternativa descartada: gerar no front e mandar `title` — o nome poderia divergir entre clientes e ficaria velho após a edição.
- D2: o seletor fica "logo abaixo de Uma turma" pondo "Uma turma" como última opção do `ChoiceCards` e o seletor em seguida. Motivo: não mexe no componente base (que afetaria outras telas e a vitrine). Alternativa: aceitar conteúdo por opção dentro do `ChoiceCards`.
- D3: avulsas já gravadas com título digitado ficam como estão (sem migração); só as novas e as editadas de data ganham o título gerado. Alternativa: migração que reescreve todos, desnecessária num sistema sem dado real.
- D4 (muda o comportamento): trocar de unidade (topo ou tela) limpa os filtros de professor e modalidade, para o filtro nunca carregar escolhas de outra unidade. Alternativa: manter e filtrar na hora — deixaria filtros invisíveis aplicados.
- D5: na janela do aviso, o destino é campo de lista (RNF-49) já escolhido e desabilitado (unidade ou turma da aula), porque a aula fixa o destino; trocar de unidade não faz sentido para o aviso de uma aula. Alternativa: lista editável com as unidades do alcance — permitiria avisar a unidade errada.
- D6: o "Pronto quando" "Agendar aviso para depois da aula recusado pela API" é provado com um caso `EXTRA_CLASS` no `AnnouncementCreateIT`, reusando a regra entregue na #658; nada muda na API de comunicados.
- Suposição: a API da Agenda já filtra as modalidades pela unidade (`unit_modality.offered`); o "hoje mostra outras" do teste do dono veio do MSW (que devolve todas) ou dos filtros guardados ao trocar de unidade. Se o IT de CA6 mostrar o contrário, a correção vai para `Agenda.view` no mesmo item.
- D7: o filtro de turmas pela modalidade é feito no front sobre `GET /classes?unitId=&status=ACTIVE` (cada item já traz `modality`, `TrainingClasses.Row`), sem consulta nova; o servidor reconfere na criação (CA10).

## Construção

- T1 — arquivos: `student/PortalSchedule.java` (`previousOrSame(SUNDAY)`, comentário), `student/PortalScheduleIT.java` (`weekAndZone` com as datas de CA3: semana 01/11–07/11, sábado e domingo em semanas diferentes, "hoje" pelo domingo), `docs/openapi.yaml` (`/portal/schedule`: domingo a sábado, "vale o domingo dela") — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalScheduleIT -Djacoco.skip=true` → 7 testes, 0 falhas
- T2 — arquivos: `agendaDates.ts` (`mondayOf` → `sundayOf`; `weekDays` a partir do domingo), `AgendaPage.tsx` (`thisSunday`), `AgendaWeekGrid.tsx` (rótulo por `weekday(d)`), `PortalAgendaPage.tsx` (comentário), MSW `GET /portal/schedule` (`weekStart` no domingo), testes `AgendaPage.test.tsx` (CA1 com relógio em 25/11, CA2 num domingo, CA5 sem subtítulo, `sundayOf`/`weekDays`, datas da semana), `PortalAgendaPage.test.tsx` (fixture de domingo a sábado, primeira coluna Dom, seta do sábado vai ao domingo seguinte, semana sem hoje abre no domingo), `mocks/portal-schedule.msw.test.ts`, `mocks/agenda.msw.test.ts` (`sundayOf`), e2e `portal-agenda.spec.ts` (helper vai ao domingo; sábado → domingo da semana seguinte; primeira coluna Dom) e `no-class-days.spec.ts` (conta de semanas a partir do domingo) — prova: `npx vitest run src/features/agenda/AgendaPage.test.tsx src/features/portal/PortalAgendaPage.test.tsx` → 40 passaram (o caso "CA15: carregando..." de `AgendaPage.test` falhou uma vez por tempo e passou em 2 execuções seguidas sem mudança; ver Desvios)
- T3 — arquivos: `agenda/AgendaIT.java` (`modalitiesOfTheChosenUnit`: unidade A com Jiu-Jitsu, B com Judô), MSW `GET /agenda` (só modalidades oferecidas pela unidade: as ligadas a ela ou com turma ativa nela), `AgendaPage.tsx` (trocar a unidade do topo zera professor e modalidade), testes `AgendaPage.test.tsx` (CA7) e `agenda.msw.test.ts` (CA6: Centro sem Boxe) — prova: `... -Dit.test=AgendaIT ...` → 5 testes, 0 falhas; `npx vitest run src/features/agenda/AgendaPage.test.tsx src/mocks/agenda.msw.test.ts` → 49 passaram. A suposição de D-"Suposição" se confirmou: `Agenda.view` já filtrava; não mudou.
- T4 — arquivos: `agenda/LessonWrite.java` (`CreateInput` sem `title`; `adhocTitle` "<Modalidade> · dd/MM" na criação; turma de visibilidade precisa ser da unidade, ativa e da modalidade, senão 422; edição da avulsa que muda a data regrava o título), `docs/openapi.yaml` (`LessonCreateInput` sem `title`; descrição de `POST /agenda/lessons`), `AgendaLessonAdhocIT.java` (título gerado na resposta, na lista e na auditoria, `title` enviado ignorado; `generatedTitle` com 12/12; casos de título vazio/longo trocados por "turma de outra modalidade" 422; edição para +4 dias regrava o título), `AgendaLessonEditIT.java` (aula de turma editada continua sem título) — prova: `... "-Dit.test=AgendaLessonAdhocIT,AgendaLessonEditIT" ...` → 6 + 8 testes, 0 falhas (a 1ª rodada falhou por erro do teste: a turma de Jiu-Jitsu tinha a Ana como titular e o `klass` a fazia ensinar Jiu-Jitsu; corrigido com outra titular). Contrato: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 4 + 3, 0 falhas
- T5 — arquivos: `NewLessonDialog.tsx` (sem título; "Todas as turmas da unidade" e depois "Uma turma", com o seletor logo abaixo; turmas da modalidade; seletor desabilitado com ajuda sem modalidade; trocar a modalidade limpa a turma), `useLessonActions.ts` (`LessonCreateInput` sem `title`; `ActiveClass` com `modality`), MSW `POST /agenda/lessons` (título gerado, turma de outra modalidade 422, `title` ignorado) e `PUT` (avulsa regera o título), `i18n/pt-BR.json` (saem `agenda.new.lessonTitle` e `titleRequired`; entra `classPickNoModality`; `notifyHelp` cita "Aula avulsa"), testes `NewLessonDialog.test.tsx` (CA8, CA9, CA11 tela, CA13 unidade e turma) e `agenda.msw.test.ts` (título gerado, 422 de outra modalidade, título após editar), e2e `agenda.spec.ts` (sem preencher título; cartão "Jiu-Jitsu · dd/MM") — prova: `npx vitest run src/features/agenda/NewLessonDialog.test.tsx` → 21 passaram; `agenda.msw.test.ts` → 19 passaram
- T6 — arquivos: `AgendaPage.tsx` (`onSaved` com `EXTRA_CLASS`), `LessonPanelPage.tsx` (`canNotify` sem exigir turma; `targetOf`: turma da aula, senão turma de visibilidade, senão unidade; avulsa com `EXTRA_CLASS`), `AnnounceLessonDialog.tsx` (destino em `Select` desabilitado com a única opção escolhida, rótulo "Unidade" ou "Turma"), `i18n/pt-BR.json` (saem `destination`, `destClass`, `destUnit`; entram `destClassLabel`, `destUnitLabel`, `destUnitName`), testes `AnnounceLessonDialog.test.tsx` (CA13/CA15: modelo Aula avulsa, destino fixo, Voltar, um só confirmar, 19:01 recusado, 18:59 envia `type`/`aboutDate`/`aboutTime`), `LessonPanelPage.test.tsx` (CA14 habilitado com unidade e com turma de visibilidade; desabilitado sem `ANNOUNCEMENTS`; faixa da semana "8 a 14 de março"), `communication/AnnouncementCreateIT.java` (`extraClassWindow`, CA16), e2e `comunicados.spec.ts` (destino como lista "Turma") — prova: `npx vitest run src/features/announcements/AnnounceLessonDialog.test.tsx src/features/agenda/LessonPanelPage.test.tsx` → 39 passaram; `... -Dit.test=AnnouncementCreateIT ...` → 9 testes, 0 falhas
- T7 — conferência antes (sem `--update-snapshots`) de todos os casos com rota da Agenda e do portal: 28 falharam, 20 passaram; diferenças conferidas (ex.: `aula-cancelar-1440-claro-diff.png`: só a grade da agenda atrás da janela, deslocada para começar no domingo). Regerados exatamente os 28 — prova: `bash scripts/visual-docker.sh --update-snapshots -g " (moldura-professor|portal-celular-abas|portal-agenda|agenda|agenda-painel|agenda-aula-avulsa|aula-cancelar|aula-editar|aula-editar-seguintes|aula-corrigir|aula-avisar-turma|agenda-painel-professor) " --workers=2` → 48 passaram
Testes do item: `npm run lint` → ok; `npm run typecheck` → ok; `npx vitest run src/features/agenda src/features/announcements src/features/portal/PortalAgendaPage.test.tsx src/mocks/agenda.msw.test.ts src/mocks/portal-schedule.msw.test.ts src/test` → 233 passaram (após o ajuste do MSW da avulsa); ITs do item (PortalScheduleIT, AgendaIT, AgendaLessonAdhocIT, AgendaLessonEditIT, AnnouncementCreateIT) → todos verdes; e2e `npx playwright test e2e/agenda.spec.ts e2e/portal-agenda.spec.ts e2e/comunicados.spec.ts e2e/no-class-days.spec.ts` → 11 passaram. Regressão: não roda nesta fase (AGENTS.md, "Quem roda o quê").
Desvios:
- T7: o `-g "^(...) "` do plano não acha caso (o título que o Playwright filtra inclui o arquivo antes do nome); usado `" (...) "` com espaço antes, chamando `bash scripts/visual-docker.sh` direto. Além dos 6 casos do plano, mudaram `agenda-painel`, `agenda-painel-professor`, `aula-cancelar`, `aula-corrigir`, `aula-editar` e `aula-editar-seguintes` (1440, dois temas): são o painel da aula e janelas abertas sobre a Agenda; a diferença conferida é só a grade de fundo, que passou a começar no domingo (R1). Exceção 1/2 do "Escopo das telas" não se aplica literalmente: é consequência direta da tela citada (Agenda e painel da aula, listados em "Telas que este item pode mudar"), registrada aqui com a imagem de diferença conferida.
- CA6 no MSW: a Unidade Norte do mock é inativa (404), então a prova do MSW é a Unidade Centro sem Boxe (modalidade da organização que ela não oferece), em vez de duas unidades.
- CA12 provado em `AgendaLessonAdhocIT.teacherAndWrites` (edição da avulsa) e `AgendaLessonEditIT.thisLesson` (aula de turma sem título).
- CA11 "12/12": a data de criação nos ITs é relativa a hoje (o servidor recusa início no passado); o formato com 12/12 é provado em `generatedTitle` chamando `LessonWrite.adhocTitle`.
- Instável: `AgendaPage.test.tsx > CA15: carregando, vazio, erro...` falhou uma vez ("Carregando..." não encontrado) e passou em 2 execuções seguidas sem mudança de código; não é do item (teste de tempo de resposta), fica para observação.
- O e2e das telas do item foi rodado aqui para não deixar a troca de semana quebrar a verificação; não substitui a rodada da verificação.
Referências visuais: `frontend/visual/referencias/` — `agenda-1440-{claro,escuro}`, `agenda-aula-avulsa-{1440,390}-{claro,escuro}`, `agenda-painel-1440-{claro,escuro}`, `agenda-painel-professor-1440-{claro,escuro}`, `aula-avisar-turma-{1440,390}-{claro,escuro}`, `aula-cancelar-1440-{claro,escuro}`, `aula-corrigir-1440-{claro,escuro}`, `aula-editar-1440-{claro,escuro}`, `aula-editar-seguintes-1440-{claro,escuro}`, `moldura-professor-1440-{claro,escuro}`, `portal-agenda-1440-{claro,escuro}`, `portal-celular-abas-1440-{claro,escuro}` (28 arquivos).
Arquivos contáveis: 29 (código, testes, i18n, contrato e e2e; sem as imagens).
Não é do item: nada.

### Correção da entrega

- Causa (categoria `produto`, consequência de R1): o caso `ficha-professor` (rota `/agenda/aulas/.../alunos/...`, ficha do aluno aberta pelo Professor sobre a Agenda) faltou na T7 porque o nome dele não tem "agenda". A imagem de diferença do CI (`visual-diff-1`, `ficha-professor-1440-claro-diff.png`) mostra diferença só na grade de fundo da Agenda (cabeçalho Dom/Seg/Ter, faixa "25 a 31 de outubro" e cartões das 19h, deslocados para começar no domingo); o painel da ficha é igual. Mesma exceção já aceita na Entrega para `agenda-painel`, `aula-cancelar` e afins: a tela de fundo é a Agenda, citada em "Telas que este item pode mudar"; nenhum código muda.
- Referência regerada — arquivos: `frontend/visual/referencias/ficha-professor-1440-{claro,escuro}.png` (as de 390 px não mudaram) — prova: `bash scripts/visual-docker.sh --update-snapshots -g " ficha-professor " --workers=2` → 4 passaram, só as duas de 1440 alteradas; conferência sem `--update-snapshots`: `bash scripts/visual-docker.sh -g " ficha-professor " --workers=2` → 4 passaram. Nenhuma imagem Docker nova ficou na máquina (lista antes e depois igual).

## Verificação

### Rodada 1 — OK — 05/12/2026, estado 5716253b4ad86fff7d337b41e31aa63e9485ed36

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AgendaPage.test.tsx` "issue 655 CA1" (relógio em 25/11: `from=2026-11-22`/`to=2026-11-28`, colunas "Dom 22" a "Sáb 28", atalhos e setas de domingo em domingo); e2e `agenda.spec.ts` 2026-11-24 e 2026-11-25 passaram |
| CA2 | PASSOU | `AgendaPage.test.tsx` "issue 655 CA2" (relógio num domingo, `from=2026-11-22`) e "issue 655 CA1, CA2" (`sundayOf`/`weekDays`) |
| CA3 | PASSOU | `PortalScheduleIT.weekAndZone` (`week=2026-11-04` → 01/11 a 07/11; aula de 08/11 na semana seguinte; sem `week`, domingo pelo fuso da unidade); `PortalSchedule.view` com `previousOrSame(SUNDAY)` |
| CA4 | PASSOU | `PortalAgendaPage.test.tsx` (primeira coluna Dom; do sábado a seta vai ao domingo seguinte; semana sem hoje abre no domingo); e2e `portal-agenda.spec.ts` a 360 e 1024 px passou |
| CA5 | PASSOU | `AgendaPage.test.tsx` "issue 655 CA5" (cabeçalho sem `<p>`) |
| CA6 | PASSOU | `AgendaIT.modalitiesOfTheChosenUnit` (A só Jiu-Jitsu, B só Judô); `agenda.msw.test.ts` "issue 655 CA6" (desvio aceito: Centro sem Boxe, Norte é inativa no mock) |
| CA7 | PASSOU | `AgendaPage.test.tsx` "issue 655 CA7" (unidade do topo) e "CA13" (seletor da tela, sem os filtros antigos) |
| CA8 | PASSOU | `NewLessonDialog.test.tsx` "issue 655 CA8" ("Uma turma" é a última opção e o seletor é o controle seguinte no DOM); visual `agenda-aula-avulsa` passou |
| CA9 | PASSOU | `NewLessonDialog.test.tsx` "issue 655 CA9" (desabilitado sem modalidade, só turmas da modalidade, trocar limpa) |
| CA10 | PASSOU | `AgendaLessonAdhocIT` caso "issue 655 CA10: turma de outra modalidade" → 422 em `visibilityClassId`; `LessonWrite.create` confere `unit|ACTIVE|modality` antes do insert |
| CA11 | PASSOU | `NewLessonDialog.test.tsx` (sem campo Título); `AgendaLessonAdhocIT.createsAndAudits` (título gerado na resposta, na lista e na auditoria, `title` enviado ignorado) e `generatedTitle` ("Jiu-Jitsu · 12/12"); e2e `agenda.spec.ts` (cartão "Jiu-Jitsu · dd/MM") |
| CA12 | PASSOU | `AgendaLessonAdhocIT.teacherAndWrites` (edição para +4 dias regrava o título); `AgendaLessonEditIT.thisLesson` (aula de turma segue sem título) |
| CA13 | PASSOU | `NewLessonDialog.test.tsx` "CA10, issue 655 CA13" (unidade, lista desabilitada) e "issue 655 CA13" (turma); `AnnounceLessonDialog.test.tsx` "issue 655 CA13, CA15" (modelo Aula avulsa) |
| CA14 | PASSOU | `LessonPanelPage.test.tsx` "issue 655 CA14" (habilitado com unidade e com turma de visibilidade; desabilitado sem `ANNOUNCEMENTS`); visual `aula-avisar-turma` passou |
| CA15 | PASSOU | `AnnounceLessonDialog.test.tsx` "issue 655 CA13, CA15" (Voltar, um só confirmar, 19:01 recusado sem envio, 18:59 envia `type`/`aboutDate`/`aboutTime`) |
| CA16 | PASSOU | `AnnouncementCreateIT.extraClassWindow` (1 min depois → 400 em `sendAt`, nada gravado; 1 min antes → 201 `SCHEDULED`) |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → exit 0; 190 testes, 0 falhas, 0 erros (inclui `OpenApiContractTest` e `ContractRoutesTest`)
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=PortalScheduleIT,AgendaIT,AgendaLessonAdhocIT,AgendaLessonEditIT,AnnouncementCreateIT" -Djacoco.skip=true` → 35 testes (5 + 6 + 8 + 9 + 7), 0 falhas
- `npm run lint` → ok; `npm run typecheck` → ok; `npm run build` → ok
- `npm test` → 292 arquivos, 3429 testes, todos passaram
- `npx playwright test e2e/agenda.spec.ts e2e/portal-agenda.spec.ts e2e/comunicados.spec.ts e2e/no-class-days.spec.ts` → 11 passaram (segue o padrão de rotas e telas: `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes no `npm test`; a Agenda e o portal abrem na moldura)
- `npm run test:visual:docker -- -g " (moldura-professor|portal-celular-abas|portal-agenda|agenda|agenda-painel|agenda-aula-avulsa|aula-cancelar|aula-editar|aula-editar-seguintes|aula-corrigir|aula-avisar-turma|agenda-painel-professor) " --workers=2` (sem `--update-snapshots`) → 48 passaram, um por caso: `agenda`, `agenda-painel`, `agenda-painel-professor`, `agenda-aula-avulsa`, `aula-avisar-turma`, `aula-cancelar`, `aula-editar`, `aula-editar-seguintes`, `aula-corrigir`, `moldura-professor`, `portal-agenda`, `portal-celular-abas` (larguras e temas de cada caso) → passou. Nenhuma imagem Docker nova ficou na máquina (lista antes e depois igual); a árvore continua `5716253b`.
- Fica para o CI: suíte visual inteira, `mvnw verify` completo com JaCoCo, `e2e` inteiro e `test:cov`.

Achados:
- sugestão, código, `frontend/src/mocks/handlers.ts` (PUT de edição da aula: `if (!found.klass && detail.status !== "COMPLETED") mockAdhoc = ...adhocTitle(...)`) — o MSW regrava o título da avulsa em toda edição; o servidor só quando a data muda (`delta != 0`). Uma avulsa antiga com título digitado (D3) editada só no professor muda de título no MSW e não na API; comparar `b.date` com a data atual antes de regravar.
- sugestão, código, `frontend/src/features/agenda/AgendaPage.test.tsx:153` — o nome do teste ainda diz "cabeçalho com subtítulo da unidade", o contrário da CA5; só o nome está velho (as asserções não conferem subtítulo).
- Desvio registrado na construção e conferido: as referências de `agenda-painel`, `agenda-painel-professor`, `aula-cancelar`, `aula-corrigir`, `aula-editar` e `aula-editar-seguintes` mudaram só na grade de fundo (painel da aula e janelas sobre a Agenda, telas da lista "Telas que este item pode mudar"); não é achado.

Instáveis: nenhum nesta rodada (o `AgendaPage.test.tsx` "CA15: carregando..." citado na construção passou no `npm test`).

### Rodada 2 — OK — 05/12/2026, estado be982a85bdaa28f1147e9da3698a4651058d141d

Rodada depois da falha do CI (PR #850, `visual (2/2)`, `ficha-professor 1440 claro/escuro`). Diff desde a rodada 1 (`5716253b` → `be982a85`): só `frontend/visual/referencias/ficha-professor-1440-{claro,escuro}.png`, `specs/backlog.md` (linha do 655 para "feito", da entrega) e este arquivo. Nenhum código, teste, contrato ou MSW mudou.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA16 | PASSOU | mantidos da rodada 1 (código igual); testes do item e regressão rodados de novo, todos verdes (abaixo) |
| Correção do CI (`ficha-professor`) | PASSOU | referência antiga (`HEAD`) e nova abertas lado a lado: o painel da ficha é idêntico; muda só a grade da Agenda ao fundo (colunas "Dom 25 / Seg 26 / Ter 27" no lugar de "Seg 26 / Ter 27 / Qua 28", faixa "25 a 31 de outubro"), consequência direta de R1; mesma exceção já registrada na Entrega para `agenda-painel` e afins. Visual sem `--update-snapshots` passou nos 4 casos de `ficha-professor`. No CI da rodada anterior, só esses 2 casos falharam (376 passaram) e `backend`, `frontend`, `e2e` e `visual (1/2)` passaram no mesmo código |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 190 testes, 0 falhas, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=PortalScheduleIT,AgendaIT,AgendaLessonAdhocIT,AgendaLessonEditIT,AnnouncementCreateIT" -Djacoco.skip=true` → 35 testes (7 + 5 + 6 + 8 + 9), 0 falhas
- `npm run lint` → ok; `npm run typecheck` → ok; `npm run build` → ok; `npm test` → 292 arquivos, 3429 testes, todos passaram
- `npx playwright test e2e/agenda.spec.ts e2e/portal-agenda.spec.ts e2e/comunicados.spec.ts e2e/no-class-days.spec.ts` → 11 passaram
- `npm run test:visual:docker -- -g " (moldura-professor|portal-celular-abas|portal-agenda|agenda|agenda-painel|agenda-aula-avulsa|aula-cancelar|aula-editar|aula-editar-seguintes|aula-corrigir|aula-avisar-turma|agenda-painel-professor|ficha-professor) " --workers=2` (sem `--update-snapshots`) → 52 passaram (os 48 da rodada 1 e os 4 de `ficha-professor`). Lista de imagens Docker antes e depois igual.
- Fica para o CI: suíte visual inteira, `mvnw verify` completo com JaCoCo, `e2e` inteiro e `test:cov`.

Achados:
- Nenhum obrigatório. As duas sugestões da rodada 1 (MSW regrava o título da avulsa em toda edição; nome velho do teste em `AgendaPage.test.tsx:153`) continuam como estão.

Instáveis: nenhum.

## Entrega

O que muda: a semana da Agenda e do portal passa a ser de domingo a sábado (gestão, portal, API `weekStart`/`weekEnd` e MSW); a Agenda não tem subtítulo; trocar de unidade (topo ou tela) limpa os filtros de professor e modalidade; o filtro de modalidade só lista as modalidades oferecidas pela unidade; "Quem vê" põe "Uma turma" e o seletor de turma logo abaixo, só com turmas da modalidade (422 no servidor se for de outra modalidade); a Nova aula avulsa perde o campo título e o servidor gera `<Modalidade> · dd/MM`, regravado quando a edição muda a data; "Avisar os alunos" e "Avisar turma" da avulsa abrem o comunicado "Aula avulsa" (`EXTRA_CLASS`) com destino fixo e o agendamento da RNF-53.

Como foi verificado: rodada 2 da verificação `OK` (estado `be982a85`; a rodada 1, `5716253b`, vem antes da correção do CI); CA1 a CA16 com prova de teste de componente, IT, MSW ou e2e, conforme a tabela da verificação. Nenhuma mudança de código depois da rodada 1 (o diff contra o estado da rodada 2 é só este arquivo do item). Visual das telas do item: 52 casos passaram sem `--update-snapshots`; referências regeradas da construção (28 arquivos) e da correção do CI (`ficha-professor`, 2 arquivos).

Decisões que quem lê precisa saber:
- Exceção de visual, decidida pelo agente por delegação do dono (pedido no loop, 05/12/2026): os casos `agenda-painel`, `agenda-painel-professor`, `aula-cancelar`, `aula-corrigir`, `aula-editar`, `aula-editar-seguintes` e `ficha-professor` (1440 px, claro e escuro) mudam só no fundo, porque a grade da Agenda, que é tela citada na issue, agora começa no domingo. A janela ou o painel em si é igual (conferido na construção, na verificação e na correção da entrega). Fica aceita como exceção registrada, como a D11 do item 627 e a D9 do item 633.
- D1 a D7 da seção Decisões valem como escritas. Em particular, o título gerado não é migrado nas avulsas antigas (D3).
- Trava de sprint: marco do item é `Sprint 10.5`, igual ao do último item mergeado em `dev`.

Achados da verificação que não foram aplicados (sugestões, sem bloqueio):
- `frontend/src/mocks/handlers.ts`: o MSW regrava o título da avulsa em toda edição; a API só regrava quando a data muda. Comparar a data antes de regravar, para alinhar o MSW à API.
- `frontend/src/features/agenda/AgendaPage.test.tsx:153`: o nome do teste ainda diz "cabeçalho com subtítulo da unidade"; só o nome está velho.

Limitações: o teste `AgendaPage.test.tsx` "CA15: carregando..." falhou uma vez na construção e passou em duas execuções seguidas; fica em observação. A suíte visual inteira, o `mvnw verify` completo, o e2e inteiro e o `test:cov` ficam para o CI.

Correção depois do CI: a falha do PR #850 (run 47490622783, job `visual (2/2)`, SHA 970ae3ff, `ficha-professor 1440 claro/escuro`) veio da grade da Agenda ao fundo, que começa no domingo (consequência de R1). A referência de `ficha-professor` foi regerada só nas duas de 1440 px (as de 390 px não mudaram), com `--update-snapshots -g " ficha-professor "`, e a conferência sem `--update-snapshots` passou nos 4 casos. Causa registrada como `produto` (rodada de correção 1 do item); a exceção de visual acima cobre o caso.
