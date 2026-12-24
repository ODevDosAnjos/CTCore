# 110 — Inativar, reativar e cancelar cobranças acumuladas

Origem: issue #110 (RF-INA-02, com RN-INA-06 e 07; ação em lote do comentário vindo da #799). Branch: `item/110-inativar-reativar-cancelar`.
Tempos: especificar 3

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

- [ ] T1: migração, motivos, `ManualDeactivation.inactivate` e lote, rotas, `blockedAt` no bloqueio — cobre CA1, CA2, CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ManualDeactivationIT -Djacoco.skip=true`
- [ ] T2: reativação manual, carência, prazo do zero (`block_from`) — cobre CA2, CA3, CA4 — prova: o mesmo comando com `-Dit.test=ManualReactivationIT,OverdueBlockJobIT,BlockWarningIT`
- [ ] T3: pagamento reativa a Bloqueada pela gestão; cancelar não reativa — cobre CA5, CA6 — prova: o mesmo comando com `-Dit.test=ReactivationIT`
- [ ] T4: contrato e especificação — apoio de CA1 a CA7 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `bash infra/scripts/numeracao.sh`

Etapa 2: front-end (de `frontend/`).

- [ ] T5: MSW, cartão "Situação do aluno" e as três janelas — cobre CA6, CA8 — prova: `npx vitest run src/features/students/RecordEnrollment.test.tsx`
- [ ] T6: "Inativar" na barra de seleção — cobre CA7, CA9 — prova: `npx vitest run src/features/students/studentBatch.test.ts src/features/students/StudentsPage.test.tsx`
- [ ] T7: e2e da ficha (inativar, carência, reativar, dentro da moldura, 360 px e axe) e referências visuais novas e alteradas das telas acima — cobre CA8 — prova: `npm run e2e:full -- ficha` e `npm run test:visual:docker -- --update-snapshots -g "ficha-|alunos-selecao" --workers=2`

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
