# 110 — Inativar, reativar e cancelar cobranças acumuladas

Origem: issue #110 (RF-INA-02, com RN-INA-06 e 07; ação em lote do comentário vindo da #799). Branch: `item/110-inativar-reativar-cancelar`.
Tempos: especificar 3 · construir 57 (2 correções) · verificar 86 (regressão 78; 3 rodadas) · entregar 4

## 1. Objetivo

A gestão inativa, reativa e cancela as cobranças acumuladas de um aluno pela ficha, com motivo e resumo do efeito, e inativa vários de uma vez pela lista. Usa as situações da #109 e a reativação e o bloqueio da #111.

Fora do escopo: bloqueio automático e reativação por pagamento do bloqueio por atraso (#111, prontos); aviso de 5 dias; "Precisa de atenção" dos Inícios (#923, #924); reativar ou cancelar em lote; assinatura da plataforma (RN-INA-11 retirada).

## 2. Requisitos

- R1: quem tem "Alunos: matricular e encerrar" na unidade inativa, com motivo, uma ou mais modalidades Ativas do aluno, que ficam Bloqueadas pela gestão (RF-INA-02, RN-INA-06, RN-INA-04).
- R2: a mesma pessoa reativa, com motivo, modalidades bloqueadas (por atraso ou pela gestão), mesmo com débito; o prazo de bloqueio das cobranças delas recomeça do zero na data da reativação (RN-INA-06; D2, D3).
- R3: a modalidade Bloqueada pela gestão só é reativada à mão a partir de 2 dias depois do bloqueio (RN-INA-07; D4).
- R4: o pagamento de cobrança vencida que deixa o aluno sem nada vencido reativa na hora também a modalidade Bloqueada pela gestão, sem carência (RN-INA-07; D5).
- R5: quem pode cancelar cobrança cancela de uma vez, com motivo, as cobranças vencidas em aberto do aluno (RN-INA-06, RN-COB-10; D6).
- R6: na barra de seleção de Alunos, "Inativar" bloqueia pela gestão as modalidades Ativas dos marcados, nas unidades de quem pede, tudo ou nada (RNF-13; D7).
- R7: cada ação mostra o resumo do efeito, pede o motivo da lista (RNF-47), grava auditoria e, no bloqueio e na reativação, manda o e-mail ao aluno ou ao responsável financeiro (RF-INA-02, RN-INA-10).

## 3. Critérios de aceite

- CA1 (R1, R7): dado aluno com duas modalidades Ativas, quando se inativa uma com motivo, só ela fica Bloqueada pela gestão, com auditoria (motivo e ator) e um e-mail depois do commit; inativadas as duas, o aluno fica Inativo, sem mensalidade nova e fora das turmas.
- CA2 (R1, R2, R7): sem motivo, com "Outro" fora de 3 a 200 caracteres ou com lista de modalidades vazia, é recusado (400); modalidade que não está na situação exigida é recusada (409) e nada muda; Professor recebe 403; Administrador de outra unidade e outra organização recebem 404 e nada muda.
- CA3 (R2): dada modalidade bloqueada por atraso com cobrança vencida, quando reativada em D, volta a Ativa, com auditoria e e-mail; a tarefa de bloqueio não a bloqueia antes de D + prazo da organização e bloqueia nesse dia; "Bloqueia em" e o aviso de 5 dias usam essa data. Reativada depois do vencimento do mês, a mensalidade do mês corrente não é criada.
- CA4 (R3): com relógio fixo, a Bloqueada pela gestão em D é recusada em D e D+1 ("a partir de dd/mm") e aceita em D+2, no fuso da unidade; a bloqueada por atraso não tem carência.
- CA5 (R4): pagar a única cobrança vencida (que não é avulsa) reativa a modalidade Bloqueada pela gestão no mesmo dia do bloqueio; pagar cobrança ainda não vencida ou avulsa, ou restando outra vencida, não reativa a bloqueada pela gestão.
- CA6 (R5): o cancelamento das vencidas em aberto exige motivo, cancela todas ou nenhuma, não reativa a modalidade, e some para quem não pode cancelar (403/404 na rota).
- CA7 (R6): com três marcados (um sem modalidade ativa), a inativação em lote bloqueia os dois e informa o outro como sem mudança; um aluno fora do alcance no lote recusa tudo; modalidade em unidade que a pessoa não gerencia não muda; acima de 100 ou com repetido, 400.
- CA8 (R1, R2, R5): na aba Matrícula, o cartão "Situação do aluno" mostra só as ações possíveis ("Inativar" com modalidade Ativa que a pessoa altera; "Reativar" com bloqueada; "Cancelar cobranças acumuladas" com vencida em aberto e permissão); as janelas têm os estados, o resumo, funcionam a 360 px e passam no axe nos dois temas.
- CA9 (R6): a barra de seleção mostra "Inativar" só a quem pode, desabilitado (com o motivo) quando nenhum marcado tem modalidade ativa.

## 4. Plano técnico

**Dados.** `V<próximo>__manual_deactivation.sql`: `enrollment_modality.blocked_at timestamptz` e `charge.block_from date`, ambos nulos. O número é o próximo livre da `dev` na construção (hoje há dois `V122` nela; ver Riscos). Seed não muda.

**Back-end** (`backend/src/main/java/br/com/ctcore/`):

- `billing/Charges.java`: `BLOCK_DATE` passa a `(greatest(c.due_on, c.block_from) + os.deactivation_days + c.block_pause_days)` (o `greatest` do PostgreSQL ignora nulo). Vale sozinho para os Atrasos, o `ReminderJob`, a ficha, o Início e a tarefa.
- `deactivation/OverdueBlockJob.java`: o `update` do bloqueio grava `blocked_at`.
- `deactivation/ManualDeactivation.java` (a criar; pacote com cobertura de 100%): `inactivate(who, studentId, rowIds, motivo)`, `inactivateAll(who, studentIds, motivo)` (usa `api/error/BatchIds`) e `reactivate(who, studentId, rowIds, motivo)`. Trava os alunos em ordem de id (`for no key update`, a mesma da tarefa e do pagamento), confere o alcance como `Enrollments.lockRow` (`Students.requireAccess`, `detail`, `requireNotAnonymized`, `Permission.STUDENT_MANAGE` na unidade da linha), muda a situação (`blocked_at`; na reativação, `charge.block_from = hoje` e `block_pause_days = 0` nas cobranças da linha), audita com `AuditEntry.coded` (`student.modality_inactivated`, `student.modality_reactivated`) e chama `SituationNotice.send` depois do commit.
- `deactivation/Reactivation.java`: o SQL `APPLY` (situação e `next_charge_ref`) serve também à reativação manual; `apply` recebe a cobrança paga e inclui `BLOCKED_MANAGEMENT` quando ela estava vencida e não é `ONE_OFF`; a auditoria grava a situação anterior real.
- `payment/Payments.recordConfirmed`: passa o `chargeId` para `apply`.
- `student/Enrollments.java`: `ModalityView` ganha `blockedAt` e `reactivableOn` (só na Bloqueada pela gestão: dia do bloqueio no fuso da unidade + 2).
- `student/StudentController.java`: as três rotas abaixo.
- `reason/Reasons.java`: contextos `INACTIVATE` (`STUDENT_REQUEST`, `TRAVEL`, `FINANCIAL`, `INJURY`) e `REACTIVATE` (`AGREEMENT`, `STUDENT_REQUEST`, `ENTERED_BY_MISTAKE`); rótulo novo só `TRAVEL` ("Viagem").

**API** (`docs/openapi.yaml`):

- `POST /students/{id}/inactivation` e `/students/{id}/reactivation`: `{modalityRowIds, reason, reasonText}`; devolve a matrícula.
- `POST /students/inactivation`: `{studentIds, reason, reasonText}`; devolve `{changed, unchanged}`.
- `blockedAt` e `reactivableOn` na modalidade da matrícula.
- Cancelar acumuladas: sem rota nova, usa `POST /charges/cancel` (tudo ou nada, motivo, auditoria, permissão de Cobranças).

**Interface** (`frontend/src/`):

- `features/students/SituationCard.tsx` (a criar): cartão "Situação do aluno" no fim de `RecordEnrollment`, com as três ações.
- `features/students/InactivateDialog.tsx` e `ReactivateDialog.tsx` (a criar), sobre `ModalityDialog` (modalidades em caixas de seleção, `reason` com o contexto, resumo; na Reativar, as em carência ficam desabilitadas com a data e o aviso traz as vencidas). `InactivateDialog` serve a um aluno e ao lote.
- "Cancelar cobranças acumuladas": `features/charges/BatchCancelDialog` como está, com as vencidas de `useStudentCharges` (`isOverdue` de `StudentFinancialTab`).
- `StudentBatchActions.tsx` e `studentBatch.ts` (há modalidade não bloqueada entre os marcados); `useStudentRecord.ts` (chamadas), `types.ts`.
- `features/reasons/reasons.ts`, `i18n/pt-BR.json` (textos, motivos e ação `student_modality_inactivated` no histórico).
- `mocks/handlers.ts`: as três rotas e os dois campos.

**Especificação.** `docs/especificacao/12-inativacao.md`: D2 a D6 em RN-INA-05, 06 e 07.

**Segurança.** Permissões que já existem (`02`: matricular e encerrar, Coordenador e Administrador da unidade; cancelar cobrança, idem). IT de isolamento entre organizações, unidades e perfis nas três rotas; filtro por `organization_id` e RLS. Sem dado pessoal novo; a auditoria não leva dado de cartão.

**Reuso.** `SituationNotice`, `Reactivation`, `POST /charges/cancel`, `BatchCancelDialog`, `ModalityDialog`, `ReasonSelect`, `BatchErrors`, base de IT `student/BlockBase`.

**Riscos.** `origin/dev` está com `V122__email_history.sql` e `V122__modality_reactivated_notification.sql` (`numeracao.sh` reprova): os IT deste item não sobem enquanto a `dev` não for corrigida. `BLOCK_DATE` é compartilhado: os IT de aviso, Atrasos e bloqueio rodam na T2. Cobrança estornada e reaberta herda o `block_from` da linha, o que só adia o bloqueio.

**Telas que este item pode mudar.** Ficha do aluno, aba Matrícula (cartão novo e três janelas); Pessoas › Alunos, barra de seleção (botão e janela). Casos visuais novos para o cartão e as janelas.

## 5. Tarefas

Etapa 1: servidor.

- [x] T1: migração, motivos, `ManualDeactivation.inactivate` e lote, rotas, `blockedAt` no bloqueio — cobre CA1, CA2, CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ManualDeactivationIT -Djacoco.skip=true`
- [x] T2: reativação manual, carência, prazo do zero (`block_from`) — cobre CA2, CA3, CA4 — prova: o mesmo comando com `-Dit.test=ManualReactivationIT,OverdueBlockJobIT,BlockWarningIT`
- [x] T3: pagamento reativa a Bloqueada pela gestão; cancelar não reativa — cobre CA5, CA6 — prova: o mesmo comando com `-Dit.test=ReactivationIT`
- [x] T4: contrato e especificação — apoio de CA1 a CA7 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `bash infra/scripts/numeracao.sh`

Etapa 2: front-end (de `frontend/`).

- [x] T5: MSW, cartão "Situação do aluno" e as três janelas — cobre CA6, CA8 — prova: `npx vitest run src/features/students/RecordEnrollment.test.tsx`
- [x] T6: "Inativar" na barra de seleção — cobre CA7, CA9 — prova: `npx vitest run src/features/students/studentBatch.test.ts src/features/students/StudentsPage.test.tsx`
- [x] T7: e2e da ficha (inativar, carência, reativar, dentro da moldura, 360 px e axe) e referências visuais novas e alteradas das telas acima — cobre CA8 — prova: `npm run e2e:full -- ficha` e `npm run test:visual:docker -- --update-snapshots -g "ficha-|alunos-selecao" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): inativar e reativar seguem a permissão de matricular e encerrar (Coordenador e Administrador da unidade). Motivo: é a linha da matriz do `02`; a RN-INA-06 cita o Administrador e o Coordenador pode o que ele pode. Alternativa: só o Administrador.
- D2 (muda o comportamento): "o prazo recomeça do zero" vale para as cobranças que a modalidade já tem: o prazo passa a contar da reativação (ou do vencimento, se for depois). Alternativa: adiar qualquer bloqueio da modalidade, inclusive de cobrança futura.
- D3 (muda o comportamento): a reativação devolve o vínculo de turma guardado sem conferir vaga nem faixa etária, como a reativação por pagamento. Alternativa: recusar com turma lotada.
- D4 (muda o comportamento): a carência conta em dias de calendário da unidade (bloqueada no dia D, reativa à mão a partir de D+2); modalidade sem data de bloqueio gravada não tem carência. Alternativa: 48 horas corridas.
- D5 (muda o comportamento): a Bloqueada pela gestão só volta por pagamento quando a cobrança paga estava vencida (não avulsa) e não resta nada vencido. Motivo: "pagando as cobranças vencidas"; sem isso, quem foi inativado sem dever voltaria ao pagar a mensalidade seguinte em dia. Alternativa: qualquer pagamento que deixe o aluno sem atraso.
- D6 (muda o comportamento): "acumuladas" são as vencidas em aberto do aluno (de qualquer tipo), dentro do alcance de quem pede; as a vencer e as em conferência ficam. Cancela todas; para escolher uma, o painel da cobrança. Alternativa: caixas de seleção na janela.
- D7 (muda o comportamento): a inativação em lote pega todas as modalidades Ativas dos marcados nas unidades que a pessoa gerencia; marcado sem nenhuma conta como "sem mudança". Alternativa: escolher a modalidade comum na janela.
- D8: os motivos de inativar e reativar são os listados no plano, mais "Outro" (RNF-47). Alternativa: texto livre, como no canvas.
- D9: a linha "deixa de contar na assinatura" do canvas não entra (RN-INA-11 retirada). Sem recurso por organização, sem arquivo de notas de versão e sem `sozinho`.
- Suposição: o e-mail de bloqueio atual ("Procure a academia para regularizar") serve também à inativação pela gestão; se não, é um modelo novo.

## Construção

- T1 — arquivos: `V124__manual_deactivation.sql`, `deactivation/ManualDeactivation.java`, `reason/Reasons.java`, `student/StudentController.java`, `student/Students.java`, `student/Enrollments.java`, `deactivation/OverdueBlockJob.java`, `ManualDeactivationIT` — prova: `mvnw verify -Dit.test=ManualDeactivationIT` → passou
- T2 — arquivos: `billing/Charges.java`, `deactivation/Reactivation.java`, `ManualReactivationIT` — prova: `-Dit.test=ManualReactivationIT,OverdueBlockJobIT,BlockWarningIT` → passou
- T3 — arquivos: `deactivation/Reactivation.java`, `payment/Payments.java`, `ReactivationIT` — prova: `-Dit.test=ReactivationIT` → passou
- T4 — arquivos: `docs/openapi.yaml`, `docs/especificacao/12-inativacao.md` — prova: `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `numeracao.sh` → passou
- T5 — arquivos: `SituationCard.tsx`, `InactivateDialog.tsx`, `ReactivateDialog.tsx`, `RecordEnrollment.tsx`, `StudentRecordPanel.tsx`, `useStudentRecord.ts`, `types.ts`, `reasons.ts`, `pt-BR.json`, `mocks/handlers.ts` — prova: `vitest run RecordEnrollment.test.tsx` → passou
- T6 — arquivos: `StudentBatchActions.tsx`, `studentBatch.ts` — prova: `vitest run studentBatch.test.ts StudentsPage.test.tsx` → passou
- T7 — arquivos: `e2e/ficha.spec.ts`, `visual/casos.ts`, referências — prova: `npm run e2e:full -- ficha` → 7 passaram; `test:visual:docker -- --update-snapshots` nos casos das telas do item → 28 passaram

Testes do item: `lint`, `typecheck`, `test:estrutura` (973) e `vitest run src/features/students` → passaram.
Desvios: `Students.requireAccess`, `detail` e `requireNotAnonymized` passaram a `public` (o serviço fica no pacote `deactivation`); as três rotas devolvem a matrícula lida pelo `Enrollments.get`; o teste "CA5 (#787): sem a seção Situação do aluno" saiu, porque esta issue cria a seção; `ReactivationIT.counter` passou a esperar a reativação da bloqueada pela gestão (D5: a cobrança paga estava vencida); o e2e simula o bloqueio por atraso pelo `msw.override`. A carência é recusada com 422.
Referências visuais: alteradas `alunos-selecao` e `ficha-aluno-matricula`; novas `alunos-selecao-inativar`, `ficha-aluno-situacao`, `ficha-aluno-inativar`, `ficha-aluno-reativar` e `ficha-aluno-cancelar-acumuladas` (390 e 1440, dois temas).
Arquivos contáveis (código, testes, i18n, contrato e especificação): 33

### Correção da rodada 1
- linha do anonimizado no lote sem teste — arquivos: `ManualDeactivationIT.java` — prova: `mvnw verify -Dit.test=ManualDeactivationIT` → passou
- R7 nas ações da situação — arquivos: `SituationCard.tsx` (uma ação visível, as demais no "⋯", destrutivas em vermelho), `StudentBatchActions.tsx` ("Inativar" em `danger`), `pt-BR.json`, `visual/casos.ts`, `RecordEnrollment.test.tsx` — prova: `vitest run src/features/students` → 353 passaram; `e2e:full -- ficha` → 7 passaram
Testes do item: `lint`, `typecheck`, `test:estrutura` (973) → passaram.
Referências visuais: regeradas com `--update-snapshots` `ficha-aluno-(matricula|situacao|inativar|reativar|cancelar-acumuladas)` e `alunos-selecao` (28 casos passaram).

### Correção da entrega
Causa: produto. CI do PR #1110 reprovou `frontend` (`textos.test.ts`) e `visual (2/2)` (10 casos de 570).
CI pegou o que o local não pegou: a régua de textos R9 (`src/i18n/textos.test.ts`, fora do `vitest related`) e o visual das janelas abertas sobre a aba Matrícula.
- título "Situação do aluno" fora da regra M1 — arquivos: `pt-BR.json` ("Situação do Aluno"), `RecordEnrollment.test.tsx` — prova: `vitest run src/i18n src/features/students` → 364 passaram
- janelas `aluno-encerrar-modalidade`, `aluno-trocar-turma`, `aluno-trocar-plano` e `aluno-transferir-modalidade`: o cartão novo aparece no fundo, na aba Matrícula (tela listada na especificação); imagens conferidas, a janela não mudou — arquivos: referências — prova: `test:visual:docker -- --update-snapshots` nesses casos e em `ficha-aluno-(matricula|situacao|inativar|reativar|cancelar-acumuladas)` → 36 passaram
Testes do item: `lint`, `typecheck`, `test:estrutura` (973) → passaram.
Referências visuais: 24 arquivos regerados (`aluno-encerrar-modalidade` 1440, `aluno-trocar-turma` 1440, `aluno-trocar-plano` 1440 e 390, `aluno-transferir-modalidade` 1440, `ficha-aluno-*` acima; os dois temas).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 24/12/2026, estado 9fcfdef610959ffcbda5301a72ea0fd6c332a707

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ManualDeactivationIT.oneThenBoth`; sem turma e sem mensalidade: `ModalitySituationIT` (BLOCKED_MANAGEMENT) e filtro por ACTIVE já existente |
| CA2 | PASSOU | `ManualDeactivationIT.refused` e `ManualReactivationIT.refused` (400, 409, 403, 404, nada muda) |
| CA3 | PASSOU | `ManualReactivationIT.deadlineStartsOver` (`blocksOn` 15/01, tarefa bloqueia só em D + prazo); mês corrente e aviso de 5 dias usam o mesmo SQL (`Reactivation.activate`, `Charges.BLOCK_DATE`), com `ReactivationIT` e `BlockWarningIT` verdes |
| CA4 | PASSOU | `ManualReactivationIT.grace` |
| CA5 | PASSOU | `ReactivationIT.counter` e `managementStays` |
| CA6 | PASSOU | `ReactivationIT.cancelDoesNotReactivate`, `ChargeBatchCancelIT`, `RecordEnrollment.test.tsx`; sem permissão o botão some (teste temporário, removido) |
| CA7 | PASSOU | `ManualDeactivationIT.batchAllOrNothing`, `StudentsPage.test.tsx` |
| CA8 | PASSOU | `RecordEnrollment.test.tsx`, e2e `ficha` (360 px, axe nos dois temas), visual |
| CA9 | PASSOU | teste temporário (removido): desabilitado com "Nenhum marcado tem modalidade ativa"; Professor não vê a ação |

Comandos:
- front: `lint`, `typecheck`, `build`, `test:estrutura` passaram; `vitest related` (arquivos de `features/students`) 138 arquivos, 2037 testes; MSW (`msw`, `enrollment`, `students`, `reachable`, `reset`) 41 testes
- back: `mvnw test` passou; `-Dit.test=ManualDeactivationIT,ManualReactivationIT,ReactivationIT,OverdueBlockJobIT,BlockWarningIT` 24 testes
- cobertura do código novo: `verify -Dit.test=ManualDeactivationIT,ManualReactivationIT,ReactivationIT,ModalitySituationIT,ChargeBatchCancelIT` (21 testes verdes; o `check` do JaCoCo falha nesse recorte, como esperado; usado só o relatório por linha)
- `npm run e2e:full -- ficha alunos` 21 passaram
- `npm run test:visual:docker -- -g "ficha-aluno|alunos-selecao" --workers=2` 72 passaram, sem atualizar
- `bash infra/scripts/numeracao.sh` passou

Instáveis: nenhum.

Achados:
- obrigatório, código, `backend/src/main/java/br/com/ctcore/deactivation/ManualDeactivation.java` linha 101 (lote com cadastro anonimizado) — esperado: 100% de linhas no pacote `deactivation` (AGENTS.md; o `check` do JaCoCo reprova o CI); observado: linha sem nenhum teste (`nc` no relatório; só o `ManualDeactivationIT` chama a rota do lote); corrigir: caso em `ManualDeactivationIT` com um aluno anonimizado no lote (400 em `studentIds[n]`, nada muda).
- obrigatório, código, `frontend/src/features/students/SituationCard.tsx` (e o botão "Inativar" de `StudentBatchActions.tsx`) — esperado: R7 (`docs/design/README.md`): com mais de uma ação, a principal visível e as outras no "⋯", a destrutiva por último e em vermelho; observado: até três botões `secondary` lado a lado, "Inativar" primeiro e nenhuma destrutiva em vermelho (referência `ficha-aluno-situacao`: "Reativar" e "Cancelar Cobranças Acumuladas" soltos); corrigir: uma ação visível (Reativar quando houver bloqueada) e as demais em `RowMenu`, destrutivas por último e em vermelho; "Inativar" sozinho e o da barra de seleção em `variant="danger"`; regerar só as referências dessas telas e ajustar os testes.
- sugestão, código, `StudentsPage.test.tsx` e `RecordEnrollment.test.tsx` — não há teste do "Inativar" desabilitado com o motivo, do papel sem permissão nem de `canCancel` falso (o título do caso da issue 110 diz "some para quem não gerencia", mas não testa).
- sugestão, código, `ManualReactivationIT` — sem caso próprio do mês corrente e do aviso de 5 dias depois da reativação manual.
- sugestão, código, `i18n` `students.situation.*.done` — "Modalidade inativada/reativada." no singular mesmo com várias.
- sugestão, código, `useStudentCharges` (`size=100`) — "Cancelar Cobranças Acumuladas" só enxerga as vencidas entre as 100 primeiras cobranças do aluno.

### Rodada 2 — OK — 24/12/2026, estado fb8209081628320194c676977ec83a0696305e16

Lido só o que mudou desde o estado 9fcfdef6 (os dois obrigatórios da rodada 1).

- Lote com cadastro anonimizado: corrigido; `ManualDeactivationIT.batchAllOrNothing` recusa com 400 em `studentIds[1]` e nada muda.
- R7: corrigido; uma ação visível e as demais no "⋯" (destrutivas por último, em vermelho), "Inativar" em `danger` na ficha e na barra de seleção; coberto em `RecordEnrollment.test.tsx` e conferido nas referências `ficha-aluno-situacao-390-claro` e `alunos-selecao-390-claro`.

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA3, CA4, CA5, CA6 | PASSOU | mantido da rodada 1; IT repetidos e verdes |
| CA2, CA7 | PASSOU | `ManualDeactivationIT`, `ManualReactivationIT`, `StudentsPage.test.tsx` |
| CA8 | PASSOU | `RecordEnrollment.test.tsx`, e2e `ficha`, visual |
| CA9 | PASSOU | mantido da rodada 1 (mudou só a variante do botão) |

Comandos:
- front: `lint`, `typecheck`, `build`, `test:estrutura` passaram; `vitest related` (arquivos de `features/students`) 138 arquivos, 2037 testes; `vitest run msw enrollment students reachable reset` 109 arquivos, 896 testes
- back: `mvnw test` 244 testes; `-Dit.test=ManualDeactivationIT,ManualReactivationIT,ReactivationIT,OverdueBlockJobIT,BlockWarningIT` 24 testes
- `npm run e2e:full -- ficha alunos` 21 passaram
- `npm run test:visual:docker -- -g "ficha-aluno|alunos-selecao" --workers=2` 72 passaram, sem atualizar
- `bash infra/scripts/numeracao.sh` passou

Instáveis: nenhum.

Achados: nenhum obrigatório. As quatro sugestões da rodada 1 continuam (testes do "Inativar" desabilitado e sem permissão; caso próprio do mês corrente e do aviso de 5 dias; "Modalidade inativada/reativada." no singular; `useStudentCharges` com `size=100`).

### Rodada 3 — OK — 24/12/2026, estado 72da97e823e81f8937c02ce303e1b06d2adb91ea

Lido só o que mudou desde o estado fb820908 (correção da entrega): o título "Situação do Aluno" (`pt-BR.json` e o teste) e 24 referências visuais. A `dev` não avançou desde o merge na branch.

- `textos.test.ts` (reprovou no job `frontend` do CI): verde em `src/i18n`.
- Os 10 casos `aluno-(encerrar|transferir|trocar)` do job `visual (2/2)`: passam com as referências novas; imagens conferidas (`trocar-plano` 390 e `trocar-turma` 1440), muda o cartão no fundo da aba Matrícula, tela listada na especificação.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7 | PASSOU | mantido da rodada 2; IT repetidos e verdes |
| CA8 | PASSOU | `RecordEnrollment.test.tsx`, e2e `ficha` (360 px, axe), visual |
| CA9 | PASSOU | mantido da rodada 2; `StudentsPage.test.tsx` verde |

Comandos:
- front: `lint`, `typecheck`, `build`, `test:estrutura` passaram; `vitest run src/i18n src/features/students` 37 arquivos, 364 testes; `vitest related` (arquivos de `features/students`) 138 arquivos, 2036 de 2037 testes (ver "Instáveis")
- back: `mvnw test` 244 testes; `-Dit.test=ManualDeactivationIT,ManualReactivationIT,ReactivationIT,OverdueBlockJobIT,BlockWarningIT` 24 testes
- `npm run e2e:full -- ficha alunos` 21 passaram
- `npm run test:visual:docker -- -g "ficha-aluno|alunos-selecao|aluno-(encerrar|transferir|trocar)" --workers=2` 88 passaram, sem atualizar
- `bash infra/scripts/numeracao.sh` passou

Instáveis: `PortalStates.test.tsx` > "/conta?aba=meus-dados > sem permissão no 403, sem dado da resposta" falhou 1 vez no `vitest related` (máquina carregada) e passou nas 3 execuções do arquivo sozinho (30 de 30). Fora do item (portal).

Achados: nenhum obrigatório. Continuam as quatro sugestões da rodada 1.

## Entrega

O que muda: inativação manual de modalidades pela ficha e em lote pela barra de seleção de Alunos (bloqueio pela gestão, com motivo e auditoria); reativação com motivo, com o prazo de bloqueio das cobranças recomeçando na data; carência de 2 dias para reativar à mão a Bloqueada pela gestão; pagamento que zera o vencido reativa a Bloqueada pela gestão (D5); cancelamento das cobranças vencidas em aberto pela ficha (sem reativar modalidade); cartão "Situação do aluno" na aba Matrícula. Migração `V124__manual_deactivation.sql` (`enrollment_modality.blocked_at`, `charge.block_from`); `Charges.BLOCK_DATE` usa `block_from`.

Verificação: rodada 2 OK (estado `fb8209081628320194c676977ec83a0696305e16`), CA1 a CA9 passaram. Back-end: `mvnw test` com 244 testes e os ITs do item (24 testes) verdes. Front-end: `vitest related` em `features/students` (138 arquivos, 2037 testes), `e2e:full -- ficha alunos` (21 passaram), visual `ficha-aluno|alunos-selecao` (72 passaram, sem atualizar), `numeracao.sh` passou.

Decisões (na especificação, D1 a D9): inativar e reativar seguem a permissão de matricular e encerrar; carência em dias da unidade; cancelar acumuladas = vencidas em aberto de qualquer tipo, dentro do alcance de quem pede. Suposição: o e-mail de bloqueio atual serve também à inativação pela gestão.

Regressão local: não rodada nesta fase. A base não avançou desde a verificação (a branch tem a `dev` inteira; só a especificação mudou depois do estado verificado).

Limitações: desvios da construção listados acima; o backlog são as issues do GitHub, então não há linha de "feito" em arquivo.
