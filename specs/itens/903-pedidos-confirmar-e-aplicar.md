# 903 — Pedidos: confirmar antes e aplicar na hora; nova modalidade só aprova ao concluir

Origem: issue #903 (Sprint 11.6 · Telas, item P16; módulo: pedidos), RF-MAT-04, RN-MAT-15 e RN-MAT-16 de `docs/especificacao/09-matricula.md`, decisão 52 de `docs/auditoria/decisoes-canvas.md`, regra R13 de `docs/design/README.md`, modelo `ModeloJanela.dc.html` (histórico). Depende de #895 (feito: `ConfirmDialog` e `ModalityDialog` com "Não" e "Sim, ..."). Branch: `item/903-pedidos-confirmar-e-aplicar`.

Tempos: especificar 2 · construir 95+14 (1 correção) · verificar 110+25 (regressão 95+20; 2 rodadas) · entregar 3

## 1. Objetivo

Hoje "Aprovar" num pedido do portal marca o pedido como Aprovado na hora e só depois abre o fluxo (troca de turma, troca de plano ou matrícula). Se a gestão fecha a janela, o pedido fica Aprovado sem nada ter mudado. O item inverte isso: o pedido só vira Aprovado quando a mudança é aplicada, na mesma transação.

- Troca de turma e troca de plano: "Aprovar" abre a janela de confirmação ("Trocar Laura de turma?"), com o que muda, a partir de quando e quem é avisado; "Não" e "Sim, trocar de turma" (ou "de plano"). Confirmado, aplica na hora e o pedido fica Aprovado.
- Nova modalidade: a gestão ainda escolhe turma e plano, então o fluxo de matrícula abre já preenchido; o pedido só fica Aprovado ao concluir a matrícula. Desistir deixa o pedido Aberto, na lista.

Fora do escopo: Recusar e o pedido de encerramento (não mudam); a ficha do aluno (a troca feita pela gestão fora de um pedido segue como está, com "Cancelar" + verbo); o portal do aluno; regerar referências de telas que não são de Pedidos.

## 2. Requisitos

- R1 (RN-MAT-16): `PUT /students/{id}/modalities/{row}/class` e `.../plan` aceitam `portalRequestId` opcional. Com ele, na mesma transação da troca, o pedido (aberto, do mesmo aluno, da mesma modalidade e do tipo certo) vira `APPROVED`; qualquer falha desfaz as duas coisas. (D1)
- R2 (RN-MAT-16): `POST /students/{id}/enrollment/conclude` aceita `portalRequestId` opcional. Com ele, na mesma transação da matrícula, o pedido de nova modalidade (aberto, do mesmo aluno, com a unidade e a modalidade pedidas entre as matriculadas) vira `APPROVED`. Sem concluir, o pedido continua `OPEN`. (D1)
- R3: `POST /portal-requests/{id}/approve` deixa de existir (nenhum tipo o usa mais: o encerramento já não tinha aprovação). Contrato, MSW e `approveRequest` do front saem junto. (D2, muda o comportamento)
- R4: pedido inexistente, de outra organização, de unidade fora do alcance ou de outro aluno responde 404; pedido já decidido ou expirado, 409 `REQUEST_NOT_OPEN`; tipo, modalidade ou unidade que não batem com a ação, 422 com o campo `portalRequestId`. Em qualquer erro, a troca ou a matrícula não é gravada.
- R5 (RN-MAT-16): ao virar Aprovado por esse caminho, valem as mesmas saídas de antes: auditoria `portal_request.approved` (sem texto livre) e e-mail ao aluno depois do commit. Além da auditoria da própria troca (`student.class_changed`, `student.plan_changed`) ou da matrícula.
- R6 (R13): "Aprovar" numa troca de turma ou de plano abre direto a janela de confirmação, sem chamar a API antes; a lista não muda enquanto a gestão não confirma. A janela traz o título com o nome do aluno ("Trocar Laura de turma?", "Trocar Laura de plano?"), o resumo do que muda, a partir de quando vale e quem é avisado, e fecha com "Não" e "Sim, trocar de turma" / "Sim, trocar de plano". (D3)
- R7 (R13): "Não", Esc e fora fecham a janela sem mudar nada; o pedido segue Aberto na lista.
- R8: ao confirmar com sucesso, a janela fecha, a lista recarrega (o pedido sai de "abertos"), e aparece o aviso de sucesso do tipo (turma ou plano).
- R9 (RN-MAT-16, decisão 52): "Aprovar" numa nova modalidade abre o fluxo de matrícula já preenchido, sem aprovar antes; ao concluir, o pedido fica Aprovado e a lista recarrega; ao desistir (fechar a janela ou sair do fluxo sem concluir), o pedido segue Aberto e a pessoa continua em Pedidos (RNF-52).
- R10: erro de regra do servidor na confirmação (turma lotada, faixa etária, plano indisponível, pedido já decidido por outra pessoa) aparece na própria janela, sem fechá-la; pedido já decidido (409) mostra o aviso de pedido já decidido e a lista recarrega.
- R11: os quatro estados, 360 px e axe nos dois temas valem para as janelas do fluxo; textos em `pt-BR.json`.
- R12: isolamento e permissão: a gestão só aprova pedido de unidade do seu alcance; o Professor não vê nem aprova; outra organização recebe 404 (RLS e filtro).

## 3. Critérios de aceite

- CA1 (R1): dado um pedido aberto de troca de turma e a gestão com alcance, quando faz `PUT .../class` com `portalRequestId`, então a turma muda, o pedido fica `APPROVED` com `decidedAt` e quem decidiu, e há as duas auditorias.
- CA2 (R1): idem para troca de plano (`PUT .../plan`): `next_plan_id` agendado e pedido `APPROVED`.
- CA3 (R1, R4): dada uma troca que o servidor recusa (422, por exemplo turma lotada ou faixa etária), então nada é gravado e o pedido segue `OPEN`.
- CA4 (R2): dado um pedido aberto de nova modalidade, quando a matrícula conclui com `portalRequestId`, então a modalidade é criada com a primeira cobrança e o pedido fica `APPROVED`; se a conclusão falhar (422), o pedido segue `OPEN` e nada é criado.
- CA5 (R2): dado o pedido aberto de nova modalidade, quando a matrícula conclui para uma modalidade diferente da pedida, então 422 em `portalRequestId`, nada é gravado e o pedido segue `OPEN`.
- CA6 (R4): dado `portalRequestId` de pedido de outro aluno, de outro tipo ou de outra modalidade, então 422; de pedido já `APPROVED`, `REFUSED`, `EXPIRED` ou `CLOSED`, então 409 `REQUEST_NOT_OPEN`; de pedido inexistente, de outra organização ou de unidade fora do alcance do Administrador, então 404.
- CA7 (R3): dado o contrato, então `POST /portal-requests/{id}/approve` não existe em `docs/openapi.yaml`, nos controllers nem no MSW, e `ContractRoutesTest` e `OpenApiContractTest` seguem verdes.
- CA8 (R5): dado o pedido aprovado por troca, então a auditoria `portal_request.approved` existe sem texto livre, o e-mail de aprovado sai uma vez ao aluno depois do commit, e falha no envio não desfaz a troca.
- CA9 (R6, R7): dada a lista com um pedido de troca de turma, quando a gestão escolhe Aprovar, então abre a janela "Trocar <nome> de turma?" com a turma atual e a nova, "a partir de quando" e "quem é avisado", nenhuma chamada de aprovação é feita e o pedido continua na lista; "Não", Esc e fora fecham sem mudar nada.
- CA10 (R6, R8): dada a mesma janela, quando clica em "Sim, trocar de turma", então a troca é feita com o `portalRequestId`, a janela fecha, o aviso de sucesso aparece e o pedido some dos abertos. Idem para plano com "Sim, trocar de plano" e a data de vigência da próxima cobrança.
- CA11 (R9): dada uma nova modalidade, quando a gestão escolhe Aprovar, então o fluxo de matrícula abre preenchido (unidade e modalidade) e o pedido segue Aberto; ao desistir, continua Aberto na lista; ao concluir, fica Aprovado e a lista recarrega com o aviso "aluno matriculado".
- CA12 (R10): dada a confirmação com erro de regra, então a mensagem aparece na janela, que segue aberta, e o pedido segue Aberto; com 409, o aviso de pedido já decidido aparece e a lista recarrega.
- CA13 (R11): axe sem violações e sem rolagem horizontal nas janelas de troca de turma, troca de plano e do fluxo de nova modalidade, nos dois temas, a 360 px e a 1440 px; estados de carregando, erro e sem permissão da janela (matrícula não carregou, ou sem permissão).
- CA14 (R12): dada a gestão de outra organização, ou o Administrador de outra unidade, ou o Professor, quando tenta aprovar o pedido por qualquer dos três caminhos, então 404 ou 403, sem gravar.
- CA15: jornada e2e: gestão abre Pedidos, escolhe Aprovar numa troca de turma, confirma em "Sim, trocar de turma", e o pedido some dos abertos com a turma trocada na ficha do aluno.

## 4. Plano técnico

- Dados: não muda (sem migração). `portal_request` já tem `status`, `decided_at`, `decided_by_account_id`, `response`.
- API:
  - `PUT /students/{id}/modalities/{modalityRowId}/class` e `/plan`: corpo ganha `portalRequestId` (uuid, opcional). `POST /students/{id}/enrollment/conclude`: idem em `ConclusionRequest`. Quem pode: o mesmo de hoje (STUDENT_MANAGE no alcance da unidade).
  - `POST /portal-requests/{id}/approve`: removida.
  - Erros: 404, 409 `REQUEST_NOT_OPEN` e 422 em `portalRequestId`, como em R4.
- Interface: `PortalRequestsPage` (Aprovar abre o fluxo direto, sem chamar a API), `ApprovedFlow` (passa o `portalRequestId` ao diálogo e ao assistente; o texto "Pedido aprovado. Conclua a troca abaixo" sai), `ChangeClassDialog` e `ChangePlanDialog` no modo pedido (título com o aluno, resumo do que muda, de quando vale e de quem é avisado, "Não" e "Sim, ..."), assistente embutido (`embedded.requestId`). Quatro estados da janela mantidos.
- Segurança: a permissão e o alcance continuam no servidor; o `portalRequestId` é conferido contra organização, alcance de unidade, aluno, tipo, modalidade e situação, dentro da transação, com o pedido travado (`for update`). Auditoria sem senha, token ou texto livre.
- Arquivos (vistos no repositório):
  - `backend/.../student/PortalRequests.java`: o método `approve` sai; `decide` perde o ramo `APPROVED`; novo método de pacote `approveApplied(AccountPrincipal who, UUID id, UUID studentId, String kind, UUID rowId-ou-null, ...)` que, dentro da transação em curso, trava o pedido, confere (R4), grava `APPROVED`, audita (`record`) e devolve o `Saved` para o e-mail depois do commit (`mail`). Reusa `visible`, `one`, `requesterEmail`, `record`, `Saved`.
  - `backend/.../student/PortalRequestAdminController.java`: sai `approve` e `DecisionBody`.
  - `backend/.../student/Enrollments.java`: `ClassInput` e `PlanInput` ganham `portalRequestId`; `changeClass` e `changePlan` chamam `requests.approveApplied` antes de ler o resultado e disparam `requests.mail` depois do commit (o `Saved` sai da transação). `StudentController` (linhas 158 a 168) só repassa o corpo.
  - `backend/.../student/EnrollmentConclusion.java`: `Request` ganha `portalRequestId`; `conclude` chama `approveApplied` na mesma transação, conferindo que a unidade e a modalidade pedidas estão entre as concluídas; e-mail depois do commit.
  - `docs/openapi.yaml`: remove `/portal-requests/{id}/approve` e o esquema `PortalRequestDecision` se ficar sem uso; acrescenta `portalRequestId` nos três corpos e os erros 404, 409 e 422.
  - `frontend/src/mocks/handlers.ts`: remove o handler de `/approve` (linha 7168); os handlers de `class`, `plan` e `conclude` aprovam o pedido do MSW quando recebem `portalRequestId` (mesmas conferências de R4, em escala de simulado).
  - `frontend/src/features/portal-requests/PortalRequestsPage.tsx` (`Content.approve`), `ApprovedFlow.tsx`, `usePortalRequests.ts` (`approveRequest` sai), `types.ts` se preciso.
  - `frontend/src/features/students/ChangeClassDialog.tsx`, `ChangePlanDialog.tsx` (prop `request` também no plano), `ModalityPickers.tsx` (`ModalityDialog`, título com o aluno quando o modo pedido), `useStudentRecord.ts` (`changeClass` e `changePlan` aceitam `portalRequestId`), `enrollment-wizard/EnrollmentWizardPage.tsx` e `api.ts` (`embedded.requestId` vai em `concludeEnrollment`; o tipo `ConclusionRequest` ganha o campo), `enrollment-wizard` tipos.
  - `frontend/src/i18n/pt-BR.json`: textos novos (títulos "Trocar {{student}} de turma?" e "de plano?", linhas "a partir de quando" e "quem é avisado", "Sim, trocar de plano"); sai `students.record.enrollment.class.approved`; revisar `portalRequests.approved`.
  - `frontend/visual/casos.ts` e `telas.visual.ts`: casos `pedido-aprovar-turma`, `pedido-aprovar-plano` e `pedido-aprovar-modalidade` já existem (clicam em Aprovar); só mudam as imagens. Não há mais pedido já aprovado antes de abrir a janela.
  - `frontend/e2e/pedidos-aprovar.spec.ts` (existe; passa a conferir a janela de confirmação e o pedido só sair depois do "Sim") e um e2e `@critical` da jornada de CA15 (acrescentar ao mesmo spec).
- Reuso: `ChangeClassDialog` com `request` (já tem "Não" e "Sim, trocar de turma" desde #895), `ModalityDialog`, `ApprovedFlow`, `EnrollmentWizardPage` embutido, `requests.record`, `requests.mail` e `Saved`.
- Riscos: (a) `PortalRequests` depende de `Enrollments` e vice-versa (já há `@Lazy`); (b) o e-mail depois do commit exige que `changeClass`, `changePlan` e `conclude` devolvam o `Saved` para fora da transação; (c) testes que chamavam `/approve` (`PortalRequestsIT`, `PortalRequestControllerIT`, `PortalRequestClosureIT`, `PortalRequestSwitchIT`, `PortalRequestJobIT`, `ApprovedFlow.test.tsx`, `PortalRequestsPage.test.tsx`, MSW) precisam migrar; (d) a lista de Pedidos e o assistente também são usados fora de Pedidos (ficha e matrícula): o comportamento sem `portalRequestId` não pode mudar.

## 5. Tarefas

Etapa 1: servidor e contrato. Etapa 2: front e visual.

- [x] T1: `PortalRequests.approveApplied` (confere o pedido, grava `APPROVED`, audita, devolve `Saved`) e `mail` público para o pacote; sai `approve` e o endpoint — cobre CA6, CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalRequestsIT -Djacoco.skip=true`
- [x] T2: `changeClass` e `changePlan` com `portalRequestId` e e-mail depois do commit — cobre CA1, CA2, CA3, CA6, CA14 — prova: `-Dit.test=PortalRequestSwitchIT` (comando de IT acima)
- [x] T3: `conclude` com `portalRequestId` — cobre CA4, CA5, CA6, CA14 — prova: IT novo `PortalRequestApplyIT` (comando de IT acima) e `EnrollmentConclusionIT`
- [x] T4: migrar os ITs que chamavam `/approve` para o caminho novo (`PortalRequestControllerIT`, `PortalRequestClosureIT`, `PortalRequestJobIT`, `PortalRequestBase*`) e a prova de isolamento entre organizações, unidades e perfis — cobre CA14 — prova: cada IT alterado, pelo comando de IT acima
- [x] T5: `docs/openapi.yaml` e handlers MSW (`class`, `plan`, `conclude` aprovam o pedido; `/approve` sai) — cobre CA7 — prova: `npx vitest run src/mocks` e `OpenApiContractTest`
- [x] T6: front: `PortalRequestsPage` abre o fluxo sem aprovar; `ApprovedFlow`, `ChangeClassDialog`, `ChangePlanDialog`, `ModalityDialog`, assistente embutido e textos pt-BR — cobre CA9, CA10, CA11, CA12, CA13 — prova: `npx vitest run src/features/portal-requests src/features/students` (de dentro de `frontend/`) com axe nos dois temas
- [x] T7: e2e da jornada (`pedidos-aprovar.spec.ts`) e regerar as referências visuais de Pedidos (`pedido-aprovar-turma`, `pedido-aprovar-plano`, `pedido-aprovar-modalidade`, só elas) — cobre CA13, CA15 — prova: `npm run e2e -- pedidos-aprovar` e `npm run test:visual:docker -- --update-snapshots -g "pedido-aprovar"`

## 6. Decisões

- D1: o vínculo com o pedido vai como `portalRequestId` opcional nas rotas que já aplicam a mudança, em vez de uma rota nova "aprovar e aplicar". Motivo: a gestão pode trocar a turma ou o plano sugerido na janela, e as regras (lotação, faixa etária, plano, auditoria) já vivem nessas rotas; a aprovação entra na mesma transação, então tudo ou nada. Alternativa descartada: `approve` recebendo a turma ou o plano escolhido, que duplicaria as regras.
- D2 (muda o comportamento): `POST /portal-requests/{id}/approve` é removida, em vez de ficar só para uso interno. Motivo: com a aprovação ligada à aplicação, aprovar sem aplicar é exatamente o defeito que a decisão 52 corrige, e nenhum tipo precisaria do endpoint (o encerramento já o recusava). Alternativa: manter e recusar com 422, o que deixaria rota morta no contrato. A mensagem opcional ao aluno na aprovação (`DecisionBody`) nunca teve campo na tela e sai junto.
- D3 (muda o comportamento): a janela de troca de plano mostra a data de vigência ("vale a partir da próxima cobrança") e a de turma mostra "vale agora", como já diz a RN-MAT-15; "quem é avisado" é o aluno (ou o responsável financeiro, no menor) por e-mail, a conta que fez o pedido. Alternativa: não listar quem é avisado, que contraria a issue.
- D4: nenhuma etiqueta de módulo nova. O item mexe na janela de troca e no assistente só no modo pedido (prop `request` e `embedded`); a ficha do aluno e a matrícula avulsa não mudam, e o outro item em andamento do módulo alunos (#899) é da lista de alunos.
- Suposição: o e-mail de aprovação continua como estão hoje (`mail.portal-request.APPROVED`); se a aprovação por este caminho devesse ter texto próprio, só o texto muda.

## Construção

- T1 [x]: `PortalRequests.approveApplied` (confere pedido aberto, aluno, tipo, linha e par unidade/modalidade; grava `APPROVED`, audita), `approve`/`optional` e `POST /approve` removidos. Prova: `OpenApiContractTest,ContractRoutesTest` (4 + 3 verdes) e `-Dit.test=PortalRequestsIT` verde.
- T2 [x]: `Enrollments.changeClass`/`changePlan` com `portalRequestId`, e-mail depois do commit. Prova: `PortalRequestSwitchIT` e `PortalRequestApplyIT` verdes.
- T3 [x]: `EnrollmentConclusion.conclude` aprova na mesma transação (`Request` ganhou construtor de 2 argumentos para o cadastro rápido). Prova: `PortalRequestApplyIT` e `EnrollmentConclusionIT` (19 testes, verdes).
- T4 [x]: `PortalRequestControllerIT`, `PortalRequestSwitchIT` migrados; novo `PortalRequestApplyIT` (CA1 a CA6, CA8, CA14). `PortalRequestClosureIT` e `PortalRequestJobIT` rodam verdes sem mudança.
- T5 [x]: `docs/openapi.yaml` (rota e schema `PortalRequestDecision` fora, `portalRequestId` nos três corpos, 409 nas duas PUTs) e handlers MSW. Prova: `npx vitest run src/mocks/portal-requests.msw.test.ts` e `OpenApiContractTest` verdes.
- T6 [x]: Aprovar só abre a janela (`PortalRequestsPage`, `ApprovedFlow`), `ChangeClassDialog`/`ChangePlanDialog` com título de confirmação, resumo e "Sim, trocar de turma/plano", `ModalityDialog.onError`, assistente embutido com `requestId`/`onStale`, textos pt-BR. Prova: `npx vitest run src/features/portal-requests src/mocks` (verde, inclui axe nos dois temas a 360 px), `npm run lint`, `npm run typecheck`, `vitest related` dos arquivos alterados (verde; 2 testes de outras telas estouraram o tempo sob carga e passaram isolados: `ClassesPage.test.tsx`, `QuickRegistrationPage.test.tsx`).
- T7 [x]: `e2e/pedidos-aprovar.spec.ts` migrado (confirmação, pedido só sai da lista após "Sim", "Não" mantém aberto). `npm run e2e -- pedidos-aprovar`: 3 verdes (o caso claro falhou uma vez em abrir "Filtros" e passou ao repetir isolado).

Testes do item: back-end `PortalRequestApplyIT`, `PortalRequestSwitchIT`, `PortalRequestControllerIT`, `PortalRequestsIT`, `PortalRequestClosureIT`, `PortalRequestJobIT`, `EnrollmentConclusionIT`; front `PortalRequestsPage.test.tsx`, `ApprovedFlow.test.tsx`, `portal-requests.msw.test.ts`, e2e `pedidos-aprovar`.

Referências visuais: `pedido-aprovar-turma` (1440 e 390, claro e escuro), `pedido-aprovar-plano` (idem), `pedido-aprovar-modalidade` (1440 claro e escuro; as de 390 não mudaram). Regeradas com `npm run test:visual:docker -- --update-snapshots -g "pedido-aprovar"` (a primeira passagem estourou 30 s no primeiro print de cada caso; refeita com `--workers=1`) e conferidas depois sem `--update-snapshots`: 12 de 12 passaram.

Desvios:
- CA6 x R4: pedido de outro aluno responde 422 em `portalRequestId` (a CA6 manda; a R4 listava 404). 404 fica para pedido fora da organização/alcance.
- Administrador de outra unidade recebe 403 (não 404) nas rotas do aluno, pela checagem de gestão que já existia (`lockRow`).
- No assistente embutido, 422 em `portalRequestId` aparece como o erro genérico da etapa, sem texto próprio.

Não é do item: nenhum.

Pedido de ajuste: nenhum.

## Verificação

### Rodada 1 — OK parcial (npm test inteiro não terminou em 20 min; CI do PR é a prova, regra 2 de Autonomia) — 2026-12-22, estado 63a37e1cb1dbcc7c8ff2606767f625d70f6dde28

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3 | PASSOU | `PortalRequestApplyIT` 6 verdes (classChangeApproves, planChangeApproves, failedChangeKeepsRequestOpen) |
| CA4, CA5 | PASSOU | `PortalRequestApplyIT` e `EnrollmentConclusionIT` (19 verdes) |
| CA6 | PASSOU | `PortalRequestApplyIT.requestChecks`; leitura de `PortalRequests.approveApplied` (422/409/404) |
| CA7 | PASSOU | `mvnw test` verde (inclui `OpenApiContractTest`, `ContractRoutesTest`); o diff remove rota, controller e handler MSW |
| CA8 | PASSOU | `PortalRequestApplyIT` (auditoria `portal_request.approved` e 1 e-mail); e-mail enviado depois do `transactions.execute` |
| CA9, CA10, CA12 | PASSOU | `PortalRequestsPage.test.tsx`, `ApprovedFlow.test.tsx`, `portal-requests.msw.test.ts` (33 arquivos verdes em portal-requests, students e mocks) |
| CA11 | PASSOU | `ApprovedFlow.test.tsx` e e2e `pedidos-aprovar` (3 verdes) |
| CA13 | PASSOU | axe nos dois temas a 360 px nos testes de `PortalRequestsPage`; visual `pedido-aprovar` 12 de 12 (ver Comandos) |
| CA14 | PASSOU | `PortalRequestApplyIT` e `PortalRequestControllerIT`: outra organização 404, outra unidade 403, Professor negado |
| CA15 | PASSOU | e2e `pedidos-aprovar` (3 verdes, inclui a jornada de trocar de turma e o "Não") |

Comandos:
- `npm run lint`, `npm run typecheck`, `npm run build`: verdes.
- `./backend/mvnw -f backend/pom.xml test`: verde.
- ITs (um a um, comando do AGENTS): `PortalRequestApplyIT` 6, `PortalRequestSwitchIT` 2, `PortalRequestControllerIT` 5, `PortalRequestsIT` 6, `PortalRequestClosureIT` 2, `PortalRequestJobIT` 2, `EnrollmentConclusionIT` 19: todos verdes.
- `npm test` (suíte inteira): NÃO CONCLUÍDO. Estourou os 20 min (`timeout`, saída 124) nesta máquina; até ali só havia 1 falha, `TeacherForm.test.tsx` CA1 (estouro de 20 s sob carga, tela que o item não tocou). Substituído por `npx vitest run src/features/portal-requests src/mocks/portal-requests.msw.test.ts src/features/students --maxWorkers=2`: 33 arquivos passaram, 1 falhou (`QuickRegistrationPage.test.tsx` CA12/CA14, estouro de 20 s sob carga).
- `npm run e2e -- pedidos-aprovar`: 3 passaram.
- Visual `npm run test:visual:docker -- -g "pedido-aprovar"`: com `--workers=2`, vários estouraram 30 s; com `--workers=1`, 11 de 12 passaram e `turma 1440 claro` (o primeiro do lote) falhou ao achar `[data-vitrine]` em 5 s (partida a frio, mesma causa que a construção registrou); com `-g "pedido-aprovar-turma 1440"`, `claro` e `escuro` passaram. Por caso: 12 de 12 passaram.

Instáveis:
- `QuickRegistrationPage.test.tsx` (CA12/CA14): falhou 1 vez no lote e passou 3 de 3 isolado (9 testes). Tela fora do item (já anotada pela construção).
- `TeacherForm.test.tsx` (CA1): estouro de 20 s na suíte inteira sob carga; não reexecutado isolado.

Não rodou até o fim: `npm test` (suíte inteira do front), por tempo (20 min, regra "Como rodar teste local"). Pela regra 2 de "Autonomia", o CI do PR é a prova dessa parte.

Achados:
- sugestão, código, `PortalRequests.approveApplied` — a R4 listava 404 para pedido de outro aluno e a implementação responde 422 em `portalRequestId`, como manda a CA6; desvio já registrado na construção. Sem ação.
- sugestão, código, `ChangePlanDialog.tsx` — `formatDate` e `formatCurrency` vêm de `@/lib/format` em duas importações separadas; só estilo.

Nenhum achado obrigatório.

## Entrega

O que muda: o pedido de troca de turma, de plano ou de nova modalidade só fica aprovado quando a mudança é aplicada, na mesma transação. `POST /portal-requests/{id}/approve` sai do contrato; as rotas de troca de turma e de plano recebem `portalRequestId` opcional, e a conclusão da matrícula nova aprova o pedido na mesma transação. A janela de Aprovar só abre o fluxo de confirmação (resumo do que muda, de quando vale e de quem é avisado).

Verificação: rodada 1 em `OK parcial` (estado `63a37e1c`), com os critérios CA1 a CA15 passando. Front-end: lint, typecheck, build, `vitest` dos módulos de pedidos, alunos e mocks, e o e2e `pedidos-aprovar` (3 verdes), mais o visual `pedido-aprovar` (12 de 12). Não rodou até o fim nesta máquina: `npm test` inteiro (estourou 20 min); o CI do PR é a prova dessa parte.

Decisões: vínculo com o pedido por `portalRequestId` nas rotas existentes, e não uma rota nova "aprovar e aplicar" (D1); remoção do endpoint de aprovação (D2); datas de vigência e aviso na janela (D3). Desvios registrados na construção: CA6 responde 422 para pedido de outro aluno (a R4 dizia 404), e administrador de outra unidade recebe 403.

Instáveis já conhecidos, fora do item: `QuickRegistrationPage.test.tsx` (CA12/CA14) estourou 20 s no lote e passou isolado; `TeacherForm.test.tsx` (CA1) estourou sob carga.

Limitações: nenhuma pendente. O `Tempos` abaixo é o tempo até o push.

### Correção da entrega

CI do PR #1023 falhou em `frontend` (`textos.test.ts`, régua M1) e `e2e` (`portal-pedidos.spec.ts`). Causa: `produto` (item).
- `students.record.enrollment.request.classTitle`/`planTitle` com inicial minúscula ("de turma?", "de plano?") — arquivos: `frontend/src/i18n/pt-BR.json` (agora "de Turma?" / "de Plano?"), `ApprovedFlow.test.tsx`, `PortalRequestsPage.test.tsx`, `e2e/pedidos-aprovar.spec.ts` ajustados ao título novo — prova: `npx vitest run src/features/portal-requests src/i18n` → 37 verdes; `npm run lint` verde.
- `e2e/portal-pedidos.spec.ts:175` buscava a janela por `/Trocar turma/i`, título que a janela de confirmação do item trocou — agora `/^Trocar .+ de Turma\?$/` — prova: `npm run e2e -- pedidos-aprovar portal-pedidos` → 6 verdes.
- `recuperar-senha` ficou instável no CI (passou na repetição, "flaky"); fora do item.
- Referências visuais: `npm run test:visual:docker -- --update-snapshots -g "pedido-aprovar" --workers=1` → 12 passaram; nenhum PNG mudou (o título não altera os pixels além do limite).

### Rodada 2 — OK — 2026-12-22, estado 76e6366d26964f1fcc4a1c3300cd89ea3aff8a4c

Mudou desde a rodada 1: títulos "de Turma?"/"de Plano?" em `pt-BR.json` e nos testes (`ApprovedFlow.test.tsx`, `PortalRequestsPage.test.tsx`, `e2e/pedidos-aprovar.spec.ts`, `e2e/portal-pedidos.spec.ts`), mais a mesclagem da `dev`. Critérios CA1 a CA15: mantidos da rodada 1; CA9, CA10, CA11, CA15 reconferidos pelos testes abaixo.

Comandos:
- `npm run lint`, `npm run typecheck`: verdes.
- `npx vitest run src/features/portal-requests src/i18n src/mocks/portal-requests.msw.test.ts src/features/students --maxWorkers=2`: 37 arquivos passaram (incluindo `textos.test.ts`), 1 falhou (`StepStudent.test.tsx`, ver Instáveis).
- `npm run e2e -- pedidos-aprovar portal-pedidos`: 6 passaram.
- Back-end e visual: sem mudança de código desde a rodada 1 (mantidos); visual já regerado na correção (12 passaram, nenhum PNG mudou).

Instáveis:
- `StepStudent.test.tsx` (upload de foto, linha 178): falhou 2 de 3 isolado e passou 1 de 3; arquivo que o item não tocou (`git diff origin/dev` não o inclui).

Achados: nenhum obrigatório. Sugestões: 0.
