# 1179 — Matrícula: aluno de outra unidade e data da segunda cobrança

Origem: issue #1179 (épico #1170). Branch: `item/1179-matricula-outra-unidade-segunda-cobranca`.
Tempos: especificar não registrado · construir 111 (26 na etapa 1 e 85 na etapa 2, com a espera da fila de testes) · verificar 10 (regressão 4) · entregar 3

Código de referência: `epico/1170-correcoes` em `462bbde3`. Caminhos curtos: back-end em `backend/src/main/java/br/com/ctcore/`, front em `frontend/src/`.
Aprovado pela coordenação em 26/12/2026, com D1 a D6 nas opções recomendadas. A etapa 1 (T1 a T5) é construída agora; a etapa 2 (T6 e T7) espera a #133.

## Antes de tudo: o item NÃO é só de servidor

Com o servidor corrigido, a tela continua travada, por duas leituras da ficha que devem continuar respondendo 404:

- `features/students/enrollment-wizard/EnrollmentWizardPage.tsx`: com `GET /students/{id}/enrollment` em 404, o assistente mostra erro na etapa Modalidades, antes de pedir a prévia.
- O mesmo arquivo, aberto por "Pedidos › Aprovar": com `GET /students/{id}/record` em 404, mostra erro logo ao abrir.

| Versão | O que entrega | O que fica faltando |
| --- | --- | --- |
| **A (recomendada)** | Servidor (etapa 1) e ajuste pequeno em 4 arquivos do front (etapa 2), sem componente, texto nem referência visual nova | A etapa 2 é mudança de tela: pela regra do `sozinho`, espera a #133 |
| **B, só servidor** | A API fica certa e a segunda cobrança fica certa na tela | O Administrador ainda não consegue matricular nem aprovar o pedido **pela tela**. O primeiro "Pronto quando" não fecha |

Não existe versão só de servidor que destrave a tela sem abrir a ficha: seria preciso responder 200 em `/record` e `/enrollment` a quem não tem alcance. Isso contraria a RN-ALU-06 (só nome e foto) e o `StudentReachIT:105-108`.

As duas etapas ficam no mesmo PR, com um commit cada. Se a #133 demorar, a etapa 1 pode entrar sozinha na branch do épico e a issue fica aberta até a etapa 2 (D1).

## 1. Objetivo

- O Administrador matricula na unidade dele um aluno que treina em outra, pela "Nova matrícula" ou pelo pedido do portal, sem ler a ficha antes.
- A "Segunda Cobrança" da prévia é a que a tarefa do dia 1º vai gerar.

**Fora do escopo:** mudar o alcance de leitura da ficha (RN-ALU-07); trocar turma ou plano, transferir e encerrar; responsáveis (`StudentGuardians.java`); ligação da conta do aluno (#1172); mudança do dia de vencimento da unidade depois da matrícula; migração.

## 2. Requisitos

- **R1.** Na matrícula, o alcance é conferido sobre **as unidades do pedido**, não sobre o aluno. Vale para prévia, conclusão, avisos da turma e `POST /students/{id}/modalities`.
- **R2.** A unidade é conferida **antes** de qualquer resposta que dependa do aluno. Sem isso, o 409 "já tem esta modalidade ativa" serviria para sondar alunos citando unidade alheia.
- **R3.** O comprovante da graduação de origem pode ser enviado para qualquer aluno da organização por quem gere alunos.
- **R4.** Ficha, histórico, matrícula, dados pessoais, responsáveis e rascunho continuam 404 para quem não tem alcance.
- **R5.** Aprovar o pedido de nova modalidade funciona para o Administrador da unidade de destino.
- **R6.** Uma só conta define a segunda cobrança: o primeiro mês **depois do mês da matrícula** cujo vencimento fica a pelo menos 15 dias dela.
- **R7.** Sem mensalidade a gerar naquele mês (RN-COB-04), a prévia não anuncia segunda cobrança.

## 3. Critérios de aceite

"Admin B" é Administrador só da unidade B. "Aluno de A" tem modalidade ativa só na unidade A. **[falha hoje]** marca o que o código atual reprova.

Alcance:

- **CA1 [falha hoje].** Dado o aluno de A, quando o Admin B pede a prévia de uma modalidade em B, então 200, com valores, taxa e débito **só de B**.
- **CA2 [falha hoje].** Dado o mesmo aluno, quando o Admin B conclui, então 201: a modalidade entra na matrícula existente (uma linha em `enrollment`), a primeira cobrança nasce em B e a auditoria `student.modality_added` leva a unidade B.
- **CA3 [falha hoje].** Dado o pedido do portal desse aluno para B, quando o Admin B conclui com `portalRequestId`, então 201 e o pedido fica `APPROVED`.
- **CA4 [falha hoje].** Dado o aluno de A, quando o Admin B consulta os avisos de uma turma de B, então 200; quando envia o comprovante de origem, então 201; e a conclusão com essa chave é aceita.
- **CA5 [falha hoje].** Dado um ex-aluno de A (só modalidade encerrada), quando o Admin B conclui em B, então 201, a matrícula é reaberta e a taxa de B é cobrada (RN-MAT-19).

Recusas (uma por proibição, todas sem gravar nada):

- **CA6.** Unidade fora do alcance: prévia, conclusão e `POST /modalities` do Admin B para a unidade A, ou para A e B juntas, dão 403.
- **CA7 [falha hoje].** Sem sondagem: Admin B pede em A uma modalidade que o aluno já tem ativa em A; a resposta é 403, nunca 409. Vale para o aluno de A e para um aluno que treina em A e em B. (Hoje o segundo caso responde 409.)
- **CA8.** Aluno de outra organização: 404 em prévia, conclusão, avisos, comprovante e `POST /modalities`. Unidade de outra organização na prévia e na conclusão: 404.
- **CA9.** Avisos de turma da unidade A: 403 para o Admin B.
- **CA10.** Ficha **antes** da matrícula: 404 para o Admin B em `GET /students/{id}`, `/record`, `/history`, `/enrollment`, `/graduations` e em `PUT /students/{id}`; `GET /charges?studentId=` não traz nenhuma cobrança de A (a rota filtra por unidade, não dá 404). Repetir depois de uma prévia: continua 404.
- **CA11.** Ficha **depois** da matrícula: `GET /students/{id}/enrollment` dá 200, com `canEdit` falso na linha de A; trocar turma, trocar plano e encerrar a linha de A dão 403.
- **CA12.** Professor, Aluno e Responsável: 403. Sem sessão: 401.

Segunda cobrança:

- **CA13 [falha hoje].** Dado o vencimento e a data da tabela abaixo, quando a conta roda, então o resultado é o da coluna.
- **CA14 [falha hoje].** Dada uma matrícula em 01/02/2026 (mês de 28 dias) numa unidade com vencimento 16, quando se conclui e a geração roda em 01/03/2026, então a cobrança criada vence em 16/03/2026, igual a `secondDueOn` da prévia; e nada é criado em fevereiro.
- **CA15 [falha hoje].** Dada bolsa de 100% sem validade, então `secondChargeCents` é 0 e o Resumo não mostra o cartão "Segunda Cobrança". Dada a mesma bolsa com validade anterior ao dia 1º do mês da segunda, então `secondChargeCents` é o valor do plano e o cartão aparece.

Tela (etapa 2):

- **CA16 [falha hoje].** Dado `/enrollment`, `/record` e `/students/{id}` em 404, quando o Administrador confirma o aluno achado pelo CPF, então chega ao Resumo e conclui; não aparece "Rascunho não salvo".
- **CA17 [falha hoje].** Nas mesmas condições, "Pedidos › Aprovar" abre o assistente em Modalidades, com unidade e modalidade preenchidas, e conclui.
- **CA18.** 403 e 500 em `/enrollment`, e 404 em `/record` no endereço `?aluno=`, continuam mostrando os estados de hoje.

Tabela do CA13 (negrito: hoje dá outra data, no próprio mês da matrícula):

| Matrícula | Dia 5 | Dia 10 | Dia 16 | Dia 28 |
| --- | --- | --- | --- | --- |
| 01/01/2027 | 05/02 | 10/02 | **16/02** (hoje 16/01) | **28/02** (hoje 28/01) |
| 13/01/2027 | 05/02 | 10/02 | 16/02 | **28/02** (hoje 28/01) |
| 14/01/2027 | 05/02 | 10/02 | 16/02 | 28/02 |
| 31/01/2027 | 05/03 | 10/03 | 16/02 | 28/02 |
| 01/02/2027 | 05/03 | 10/03 | **16/03** (hoje 16/02) | **28/03** (hoje 28/02) |
| 13/02/2027 | 05/03 | 10/03 | 16/03 | **28/03** (hoje 28/02) |
| 28/02/2027 | 05/04 | 10/04 | 16/03 | 28/03 |
| 31/12/2027 | 05/02 | 10/02 | 16/01 | 28/01 |

Só vencimento de 16 a 28 falha: de 5 a 15, a data a 15 dias nunca cai no mês da matrícula. Por isso os testes de hoje, com dias 5, 9 e 10, passam.

## 4. Plano técnico

### 4.1 Causa raiz

**Alcance.** O 404 vem sempre de `Students.detail(who, id)` (`student/Students.java:431`), que filtra pelo alcance sobre o aluno. No caminho da matrícula, ele é chamado em:

- `student/EnrollmentConclusion.java:189` (prévia), `:215` (avisos) e `:312` (conclusão);
- `student/Enrollments.java:131` (`addLocked`);
- `student/OriginProof.java:72` (comprovante).

A conferência certa, por unidade, já existe, mas vem depois: `EnrollmentConclusion.java:387` e `Enrollments.java:155`.

**Segunda cobrança.** `EnrollmentConclusion.java:160-164` aceita uma data no mês da matrícula. Esse mês já é a primeira cobrança (RN-MAT-05, RN-COB-05), então `billing/FirstCharges.java:70` empurra a referência um mês, sem avisar a prévia.

**Bolsa.** A prévia não olha o valor da mensalidade seguinte, e `MonthlyGeneration` pula valor zero.

### 4.2 O que cada rota mostra ao Administrador sem alcance

| Rota | Hoje | Passa a |
| --- | --- | --- |
| `GET /students/lookup` | id, nome, foto, situação, etapa do rascunho | igual |
| `POST …/enrollment/preview` | 404 | valores, taxa e débito só das unidades do pedido |
| `GET …/enrollment/class-warnings` | 404 | idade do aluno em anos, faixa, capacidade e lotação da turma da unidade dele |
| `POST …/enrollment/origin-proof` | 404 | só `proofKey` |
| `POST …/enrollment/conclude` | 404 | a matrícula do aluno (já no alcance pela RN-ALU-07), resumo, `inviteStatus`, `termPending` e cobranças criadas |
| `POST /students/{id}/modalities` | 404 | a matrícula do aluno, pelo mesmo motivo |
| `GET/PUT/DELETE /enrollment-drafts` | 404 | igual (D3) |
| Pedidos do portal: lista e aprovação | já conferem a unidade de destino (`PortalRequests.java:426-441`, `:524-530`) | igual; destrava pela conclusão |
| Ficha e demais leituras | 404 | igual até concluir |

Já funcionam sem mudança, porque não dependem do alcance sobre o aluno: benefício (`BenefitWrite` confere a unidade da modalidade), primeira cobrança, convite, boas-vindas e termo (o aceite é no portal).

O que se revela a mais antes de matricular: a **idade**; pela taxa, se é ex-aluno (o lookup já diz); e o 409 de modalidade repetida, inevitável, só para pedido em unidade própria.

### 4.3 Servidor (etapa 1)

**`student/Students.java`.** Extrair o corpo de `detail` para um método privado que recebe o alcance (`null` = sem filtro). Acrescentar, visível só no pacote:

```java
/** RN-ALU-06: o aluno da organização, sem o alcance sobre ele. Só para a matrícula, depois de conferida cada unidade do pedido. */
Detail inOrganization(UUID organizationId, UUID id)   // 404 se não existe na organização
```

`detail(who, id)` mantém assinatura e comportamento. Ele é usado também por edição, inativação, graduações, e-mails, exportação, responsáveis, anonimização e cadastro: nenhum desses muda.

**`student/EnrollmentConclusion.java`.**

- Novo `private void requireUnits(who, inputs)`: para cada item, `requireUnit(org, unitId)` (404) e depois `requireManage(who, unitId)` (403).
- `preview`: `requireUnits`, depois `students.inOrganization(...)` no lugar de `:189`, depois `checkAges` e `compute`, como hoje.
- `concludeInside`: `requireUnits` vira a **primeira linha**, antes do `for update`; sai o laço de `:314`; `:312` passa a `inOrganization`. A variável `student` continua um `Students.Detail`, de que a #1172 depende.
- `warnings`: ler a turma e fazer o `requireManage` primeiro; só depois `inOrganization(...).birthDate()`.
- `compute` não muda no alcance: ele também atende `previewNew`.
- `suggestSecond`:

```java
/** RN-MAT-22: o primeiro vencimento da unidade depois do mês da matrícula (que já é a primeira cobrança) e a pelo menos 15 dias dela. */
static LocalDate suggestSecond(LocalDate enrolledOn, int dueDay) {
    LocalDate next = enrolledOn.withDayOfMonth(1).plusMonths(1).withDayOfMonth(dueDay);
    return next.isBefore(enrolledOn.plusDays(MIN_SECOND_DAYS)) ? next.plusMonths(1) : next;
}
```

- `UnitSummary` ganha `long secondChargeCents` no fim. Em `compute`, somar por unidade o valor de cada modalidade no dia 1º do mês de `second`: `planCents` se não há benefício ou se `validUntil` é anterior a esse dia; senão, `monthly`. É a regra de `ChargePricing.compose`, usada pela geração. A soma só pode ser feita no laço das unidades, onde `second` é conhecido.

**`student/Enrollments.java`.** Em `addLocked`, conferir `permissions.grant(STUDENT_MANAGE, unidade)` de todos os itens **antes** do `for update` e tirar a conferência do laço de `doAdd` (`:155`). Remover `students.detail` (`:131`): o `select … for update` da linha acima já dá 404 para aluno inexistente ou de outra organização.

**`student/OriginProof.java`.** `:72` passa a `inOrganization(who.organizationId(), studentId).registeredUnitId()`. A rota não recebe unidade e só grava um arquivo; o que não for usado sai pela limpeza que já existe (`OriginProofCleanupJob`).

**`billing/FirstCharges.java`.** Remover a linha `:70` e ajustar o comentário: `next_charge_ref` é o mês de `secondDueOn`, sem segunda conta. Conferi por cálculo todos os dias de 2024 a 2031 com vencimentos de 5 a 28 (70.128 casos): a conta nova dá sempre o mês que a geração usa hoje. Logo, **`next_charge_ref` não muda em caso nenhum**; mudam só a data mostrada e a gravada em `enrollment_start.second_due_on`.

**Migração: nenhuma.** `second_due_on` só é gravada, nunca lida. As matrículas antigas cobram no mês certo e guardam uma data que ninguém consulta (D5).

### 4.4 Contrato, mock e telas

**`docs/openapi.yaml`** (etapa 1):

- `preview` (`:4786`), `class-warnings` (`:4812`), `conclude` (`:4833`) e `/students/{id}/modalities` (`:4640`): dizer que o alcance é o da unidade do pedido e que o aluno pode ser de qualquer unidade da organização.
- `origin-proof` (`:4867`): trocar "Aluno fora do alcance ou de outra organização, 404" por "Aluno de outra organização, 404".
- `:4793` e `:10732`: o texto novo da RN-MAT-22. `EnrollmentPreviewUnit` ganha `secondChargeCents` (int64), também em `required`.

**`mocks/handlers.ts`** (etapa 1, porque o teste do mock compara as chaves com o contrato):

- `suggestSecond` com a conta nova; `mockPreview` devolve `secondChargeCents`.
- Novo auxiliar para as rotas de prévia, avisos, conclusão e comprovante: acha o aluno sem `studentInReach`. Em `mockPreview`, conferir a unidade antes de `ageRefused`; nos avisos, 403 para turma fora de `ADMIN_UNIT`. Em `addMockModalities`, conferir a unidade antes do 409.
- `studentFor` não muda: serve a ficha.

**Telas** (etapa 2):

- `enrollment-wizard/EnrollmentWizardPage.tsx`:
  - `EmbeddedWizard` ganha `studentName: string`. Com ele, o assistente não chama `/record`: `student` nasce de `{ id, name, photoUrl: null, enrollmentStatus: "NONE" }`. Ajustar `presetReady` e o bloqueio de `presetId && !chosen`, que hoje dependem de `preset`; o de `!loaded` continua valendo.
  - Na etapa > 0, `enrollment.status === "notFound"` deixa de ser erro. `resumable` já fica falso nesse caso, então nada tenta gravar o rascunho. Modalidade repetida e o limite de 10 passam a ser barrados só na conclusão (409 e 422), e `fail()` já volta à etapa com a mensagem.
- `features/portal-requests/ApprovedFlow.tsx`: passar `studentName: request.studentName`.
- `enrollment-wizard/StepSummary.tsx` e `types.ts`: `secondChargeCents` no tipo; o cartão "Segunda Cobrança" some quando há prévia e o valor é 0.
- Sem a ficha, o Resumo não mostra CPF, contato e endereço do aluno. É o que a RN-ALU-06 pede.

Nenhum texto novo. Nenhuma referência visual muda: `matricula-resumo` tem mensalidade maior que zero.

### 4.5 Especificação

**`docs/especificacao/09-matricula.md`, RN-MAT-22.**
Atual: "Segunda cobrança: é a mensalidade do primeiro mês cujo vencimento (dia da unidade, RN-COB-01) fica a pelo menos 15 dias da matrícula; ela nasce no dia 1º daquele mês (RN-COB-02)."
Novo: "Segunda cobrança: é a mensalidade do primeiro mês **depois do mês da matrícula, que já é o da primeira cobrança,** cujo vencimento (dia da unidade, RN-COB-01) fica a pelo menos 15 dias da matrícula; ela nasce no dia 1º daquele mês (RN-COB-02). **Quando esse mês não gera mensalidade (RN-COB-04), a prévia não anuncia segunda cobrança.**"

**`docs/especificacao/08-alunos…`, RN-ALU-06.** Acrescentar: "Para matricular, o Administrador precisa alcançar a unidade da nova modalidade, não o aluno; até concluir, ele não lê a ficha."

### 4.6 Testes de hoje que mudam

- `billing/FirstChargesIT.sameMonthReference` (CA20, `:102`): passa à mão uma segunda data no mês da matrícula e fixa a correção que sai. Trocar por `EnrollmentConclusion.suggestSecond` não é possível (outro pacote): passar `2026-11-25`, a data que a conta nova dá para 01/10 com dia 25. As demais asserções ficam.
- `mocks/enrollment-wizard.msw.test.ts` e os testes de `StepSummary` e do assistente: incluir `secondChargeCents` nas prévias montadas à mão.
- `EnrollmentConclusionIT.secondDue` compara a prévia com a própria `suggestSecond`, então nunca pegaria o erro. Fica, mas a prova é o CA14.

Conferi e não devem quebrar: `EnrollmentPreviewTest`, `EnrollmentConclusionIT.atomic` e `.profiles`, `ClassWarningsIT.access`, `EnrollmentIT.readsAndReach`, `StudentReachIT`, `EnrollmentDraftIT.access`, `PortalRequestApplyIT.isolation`, `ApprovedFlow.test.tsx`.

### 4.7 Encontro com os outros itens

| Item | Trecho comum | Ordem |
| --- | --- | --- |
| #1172 (B1), aprovado, esperando a #133 | `EnrollmentConclusion.concludeInside`: ela troca `:336` por `access.invite(who, student, ip)` e remove `invite` (`:347-356`); este item mexe em `:307-314`. Linhas diferentes; o elo é a variável `student`. `StudentGuardians.java`: este item **não** o altera. No OpenAPI, as duas mudam a descrição de `conclude` | A etapa 1 da #1179 entra primeiro; a #1172 traz a base depois |
| #1174, já na branch | `FirstCharges.java`: mudou a composição do benefício, não `:69-71` | Nada a esperar |
| #1173 (D1), em construção | `Enrollments.java`: import e a trava em `:562`, longe de `:128-157`; `openapi.yaml` em outra rota | Qualquer ordem |
| #133, `sozinho` | Nenhum commit próprio visível na branch remota, então não dá para comparar arquivos | Etapa 1 pode andar junto; etapa 2 espera |

### 4.8 Riscos

- **Isolamento.** `inOrganization` lê sem o filtro de alcance. Mitigação: visível só no pacote, sempre depois de `requireUnits` (menos no comprovante, que não devolve dado do aluno), e CA6 a CA11. A organização continua protegida pelo filtro e pela RLS.
- **Alcance ganho ao matricular.** Depois de concluir, o Administrador vê a ficha inteira e pode alterar dados pessoais. É a RN-ALU-07 em vigor, não efeito novo (D2).
- **Concorrência.** A trava do aluno continua antes da leitura das modalidades: duas conclusões simultâneas de unidades diferentes seguem dando uma matrícula só e o limite de 10. A permissão não depende da trava.
- **Auditoria.** As ações já gravam a unidade da modalidade. Só o envio do comprovante grava a unidade de cadastro do aluno, como hoje.

## 5. Tarefas

Prova de back-end, trocando `<Classes>`:
`./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`

**Etapa 1 · servidor**

- [x] **T1** (R6, CA13): especificação da RN-MAT-22; `suggestSecond`; tabela em `EnrollmentPreviewTest`. Prova: `./backend/mvnw -f backend/pom.xml test -Dtest=EnrollmentPreviewTest`.
- [x] **T2** (R6, CA14): `FirstCharges` e `FirstChargesIT`. O CA14 vai numa classe nova, `student/SecondChargeIT`, que passa pela conclusão de verdade: relógio fixo em 01/02/2026 pelo padrão de `EmailHistoryIT.FixedClock` (que pede data no passado, por causa das sessões) e a geração criada à mão com o relógio em 01/03/2026, como em `FirstChargesIT.generate`. Prova: `SecondChargeIT,FirstChargesIT,EnrollmentConclusionIT`.
- [x] **T3** (R7, CA15 no servidor): `secondChargeCents`. Prova: `EnrollmentConclusionIT`.
- [x] **T4** (R1 a R5, CA1 a CA12): especificação da RN-ALU-06; `Students`, `EnrollmentConclusion`, `Enrollments`, `OriginProof`. Testes novos em `EnrollmentOtherUnitIT`, com a tabela de recusas; o CA3 em `PortalRequestApplyIT`. Prova: `EnrollmentOtherUnitIT,PortalRequestApplyIT,EnrollmentConclusionIT,EnrollmentIT,ClassWarningsIT,StudentReachIT,EnrollmentDraftIT,EnrollmentNewStudentIT`.
- [x] **T5**: OpenAPI e mock. Prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`; em `frontend/`, `npm run lint && npm run typecheck && npx vitest run src/mocks/enrollment-wizard.msw.test.ts`. Acrescentar ao teste do mock um Administrador matriculando aluno de outra unidade.

**Etapa 2 · tela (depois da #133)**

- [x] **T6** (CA15 a CA18): `EnrollmentWizardPage`, `ApprovedFlow`, `StepSummary`, `types`. Prova: `npm run lint && npm run typecheck && npx vitest related src/features/students/enrollment-wizard/EnrollmentWizardPage.tsx src/features/portal-requests/ApprovedFlow.tsx src/features/students/enrollment-wizard/StepSummary.tsx --run`.
- [x] **T7** (verificação): `npm run e2e:full -- pedidos-aprovar.spec.ts` e `npm run test:visual:docker -- -g "matricula-" --workers=2`, sem atualizar referências.

**Telas que este item pode mudar:** Nova matrícula (Modalidades e Resumo) e Pedidos › Aprovar nova modalidade.

## 6. Decisões

- **D1 (confirmar) · Incluir a tela?** (a) servidor e tela, em duas etapas; (b) só servidor. **Recomendada: (a)**, porque sem ela o problema relatado continua para quem usa. Muda comportamento visível.
- **D2 (confirmar) · O que o Administrador vê depois de matricular.** (a) a ficha inteira, como diz a RN-ALU-07; (b) só a parte da unidade dele. **Recomendada: (a)**: é a regra em vigor para quem treina em duas unidades, e (b) mudaria toda a ficha. O "sem ver o resto da ficha" da issue é lido como "antes de concluir".
- **D3 · Rascunho de aluno de outra unidade.** (a) continua 404; (b) abrir a qualquer unidade. **Recomendada: (a)**: o rascunho guarda escolhas de outra unidade (plano, benefício) e não é preciso para matricular. Efeito visível: o Administrador de B não retoma uma matrícula interrompida de ex-aluno de A. Se a busca mostrar "Continuar matrícula", ela abre em Modalidades, vazia.
- **D4 (confirmar) · Bolsa de 100% na prévia.** (a) `secondChargeCents` e esconder o cartão; (b) deixar para outra issue. **Recomendada: (a)**: é o mesmo defeito (anuncia cobrança que não nasce) e o "Pronto quando" pede que a segunda da prévia seja a gerada. Não uso `secondDueOn` nulo, porque quebraria o contrato e a coluna `not null`. Muda comportamento visível.
- **D5 · Datas antigas em `enrollment_start.second_due_on`.** (a) não corrigir; (b) migração. **Recomendada: (a)**: ninguém lê a coluna e a cobrança sai certa.
- **D6 · `POST /students/{id}/modalities` segue a mesma regra?** (a) sim; (b) só a conclusão. **Recomendada: (a)**: usa o mesmo `addLocked`, e duas regras para o mesmo ato voltariam a divergir.

## Construção

### Etapa 1 · servidor (T1 a T5)

Os testes de back-end foram escritos antes da correção e rodados uma vez só, juntos. Falharam pelo motivo certo:

- CA13: 6 das 32 linhas da tabela, as em negrito (ex.: `2027-01-16` no lugar de `2027-02-16`). CA14: `2026-02-16` no lugar de `2026-03-16`. CA15: a prévia não tinha `secondChargeCents`.
- CA1, CA2, CA4 e CA5: 404 no lugar de 200 ou 201. CA3: 404 no lugar de 201. CA6, CA7 e CA9 (um caso só): 404 no lugar de 403, parando na primeira conferência; por isso o 409 do aluno das duas unidades não chegou a ser visto antes da correção.
- CA8, CA12 e o aluno novo já passavam (não regressão). CA10 falhou por erro do próprio teste (faltava o CPF no corpo da edição, 400), corrigido depois; também é não regressão.

O que foi feito:

- **T1:** RN-MAT-22 na especificação; `EnrollmentConclusion.suggestSecond` parte do mês seguinte ao da matrícula. Prova: `EnrollmentPreviewTest`.
- **T2:** `FirstCharges` usa o mês de `secondDueOn`, sem segunda conta. `FirstChargesIT.sameMonthReference` virou `secondReferenceIsDueMonth`: fixava a correção que saiu, com uma data que a conta nova não produz. Prova: `SecondChargeIT` (CA14, conclusão e geração de verdade).
- **T3:** `secondChargeCents` por unidade. Prova: `SecondChargeIT.scholarship`, que compara com o que a geração de 01/03 cria (o plano previa `EnrollmentConclusionIT`; com o relógio fixo dá para provar a data de validade).
- **T4:** RN-ALU-06 na especificação; `Students.inOrganization` (visível só no pacote); `Enrollments.requireUnits`, chamado antes de qualquer leitura do aluno na prévia, na conclusão e na adição; avisos conferem a turma primeiro; comprovante aceita aluno de qualquer unidade da organização. Prova: `EnrollmentOtherUnitIT` (CA1, CA2, CA4 a CA12) e `PortalRequestApplyIT.targetUnitApproves` (CA3).
- **T5:** OpenAPI, `mocks/handlers.ts` e dois casos novos em `enrollment-wizard.msw.test.ts`. Estes dois não foram vistos falhando.

Provas:

- `mvnw verify` só das classes do item: `EnrollmentPreviewTest` 36, `OpenApiContractTest` e `ContractRoutesTest` 7; de integração, 85 testes em 13 classes. Na primeira rodada, 1 falha: `EnrollmentIT.readsAndReach` (desvio abaixo). Corrigida, a segunda rodada repetiu `EnrollmentPreviewTest` e as 7 classes que passam pela conferência de unidade: 36 e 64 testes, sem falha.
- As outras 6 classes de integração e as 2 de contrato passaram na primeira rodada e não foram repetidas: `FirstChargesIT`, `ClassWarningsIT`, `EnrollmentAgeRangeIT`, `EnrollmentDraftIT`, `OriginProofCleanupJobIT` e `StudentReachIT`.
- Em `frontend/`: `npm run lint` e `npm run typecheck` sem erro; `vitest` do assistente, dos pedidos e dos mocks de matrícula, aluno e cobrança: 27 arquivos, 235 testes, sem falha.
- `bash infra/scripts/numeracao.sh`: sem repetição. Nenhuma migração.

Desvios do plano:

- `POST /students/{id}/modalities` com unidade de outra organização responde 404 também para o Administrador (antes, 403). O plano só conferia a permissão ali; com ela na frente, o Coordenador de outra organização passava a receber 403 no lugar do 404 que `EnrollmentIT.readsAndReach` exige. Conferir primeiro se a unidade existe mantém o teste como estava e iguala as três rotas.
- A conferência ficou em `Enrollments.requireUnits`, usada também por `EnrollmentConclusion`, em vez de duas cópias.

Conferido em `concludeNew` (pedido da aprovação): unidade fora do alcance, sozinha ou como segunda modalidade, continua 403 e não grava o aluno (`EnrollmentOtherUnitIT.newStudentOutOfReach`, que já passava antes).

### Etapa 2 · tela (T6 e T7)

Feita antes da #133, com as telas liberadas pelo dono na branch do épico (26/12/2026). Branch: `item/1179-matricula-outra-unidade-tela`.

- **T6:** `EnrollmentWizardPage` recebe `studentName` na janela e não lê `/record`; 404 em `/enrollment` deixa de ser erro. `ApprovedFlow` passa o nome do pedido. `StepSummary` esconde "Segunda Cobrança" quando `secondChargeCents` é 0. Nenhum texto, componente ou endereço novo.
- **T7:** e2e e visual, uma rodada; nenhuma referência visual mudou.

| Critério | Prova |
| --- | --- |
| CA15 (tela) | `StepSummary.test.tsx`: valor 0 esconde o cartão, valor do plano o mostra |
| CA16 | `EnrollmentWizardPage.test.tsx`: CPF até a conclusão com as três leituras em 404, sem "Rascunho não salvo"; `matricula.spec.ts`: Administrador matricula aluno de outra unidade até abrir a ficha, a 360 px, axe nos dois temas |
| CA17 | `EnrollmentWizardPage.test.tsx`, janela com as três leituras em 404 até concluir; `ApprovedFlow.test.tsx`, nome vindo do pedido |
| CA18 | `EnrollmentWizardPage.test.tsx`: `?aluno=` com 404 (novo), 403 e 500 (já existiam) |

Também provado: modalidade repetida, que a tela não vê antes, volta a Modalidades com a mensagem do 409.

Vistos falhando com o código anterior: CA15, CA16, CA17, o nome na janela e a recusa da modalidade repetida. CA18 já passava (não regressão). O e2e novo não foi rodado contra o código anterior.

Na primeira rodada verde, 2 dos testes novos falharam por causa deles mesmos: a oferta de modalidade do simulado era ligada depois de a tela já tê-la lido. Passaram a ligá-la antes de abrir.

Rodada final, com #1196 e #1172 trazidas da branch do épico, sem conflito:

- `lint`, `typecheck` e `build` sem erro; `vitest` do assistente, dos pedidos e dos mocks: 89 arquivos, 676 testes; `test:estrutura`: 52 arquivos, 1020 testes; nenhuma falha.
- `e2e:full` de `pedidos-aprovar.spec.ts` e `matricula.spec.ts`: 12 passaram.
- Visual local "matricula-", sem atualizar referência: 16 passaram (aluno, modalidades, resumo e concluída; 1440 e 390; claro e escuro).
- O `vitest related` completo (116 arquivos, 1870 testes) rodou antes disso; só falharam os 2 testes acima, já corrigidos.

Desvios e decisões da etapa 2:

- O e2e do Administrador ficou em `matricula.spec.ts`, que já tem os auxiliares da matrícula; não pediu cenário novo no simulado.
- Na janela de Pedidos, a foto do aluno não é mais lida; ela não aparecia em nenhuma etapa da janela.
- CA17 não tem e2e com aluno de outra unidade: é provado no teste do assistente e no da janela.

## Verificação

### Rodada 1 — OK (etapa 1, servidor)

- Leitura do diff de produção: a unidade do pedido é conferida antes de ler o aluno na prévia, na conclusão, na adição e nos avisos; `Students.inOrganization` só é visto pelo pacote e nunca devolve a ficha.
- Com a branch do épico trazida (#1173): 317 testes rápidos e 78 de integração em 11 classes, 0 falhas; `lint`, `typecheck`, `build`, testes de estrutura e o do mock de matrícula, verdes. `numeracao.sh` sem repetição.
- Não repetidos depois do último ajuste: `ClassWarningsIT`, `EnrollmentAgeRangeIT`, `EnrollmentDraftIT`, `OriginProofCleanupJobIT` e `StudentReachIT`, que passaram antes dele. Rodam na suíte do PR do épico para a `dev`.
- D1, D2 e D4 registradas na issue. A etapa 2 (tela) continua por fazer.

### Etapa 2 (tela) — OK

- Leitura do diff: na janela de Pedidos o nome vem do pedido e a ficha não é lida; 403 e 500 continuam como erro, e só o 404 da matrícula deixa seguir; o cartão "Segunda Cobrança" some só com valor 0 vindo do servidor.
- R1 a R15: nenhum componente, texto ou espaçamento novo; e2e a 360 px com axe nos dois temas; visual de "matricula-" sem mudança.
- Prova aceita: a rodada final da construção. A #1171 e a #1182 entraram no épico durante ela; não há conflito.
