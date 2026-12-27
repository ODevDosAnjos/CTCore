# 1186 — Cobranças: prévia, renegociação, bloqueio e lembrete manual

Origem: issue #1186 (chave D3, épico #1170). Branch: `item/1186-cobrancas-previa-renegociacao-bloqueio-lembrete`, a partir de `origin/epico/1170-correcoes` em `7ba3d0a6` (já com #1173, #1174, #1175 e #1177). As linhas citadas são desse commit.
Tempos: especificar não registrado · construir 25 (com espera na fila de testes)

Item pequeno: cinco arquivos de produção no back-end, um PR, sem etapas. Os quatro problemas continuam no código atual; a #1173 e a #1174 não corrigiram nenhum.

## 1. Objetivo

A prévia mostra o valor que vai nascer; aviso de bloqueio só sai para cobrança que bloqueia; renegociar nunca tira uma dívida do bloqueio nem a passa para outra modalidade; o lembrete manual respeita as 24 horas também com pedidos simultâneos.

Fora do escopo:
- repartir a renegociação por modalidade (D1);
- qualquer tela, tipo ou texto do front;
- os achados vizinhos da seção 4.8.

## 2. Requisitos

- R1 (COB-01): a prévia e o cancelamento pela prévia calculam o benefício na data em que a mensalidade nasce (dia 1º), não na de hoje.
- R2 (COB-05): só conta para o bloqueio (dias para bloquear, "bloqueia em breve", aviso por e-mail e SMS) a cobrança presa a uma modalidade, a mesma condição de quem bloqueia.
- R3 (COB-04, PAG-05): renegociar juntas cobranças de modalidades diferentes, ou mensalidade com avulsa ou taxa, é recusado e nada muda.
- R4 (COB-07): de vários lembretes manuais simultâneos da mesma cobrança, sai um.

## 3. Critérios de aceite

Falham no código de hoje: CA1, CA2, CA4, CA5, CA6 e CA8.

- CA1 (R1): dado 20/03/2027, plano de R$ 200,00 e benefício de 50% válido até 31/03, quando a prévia de abril é aberta, então a linha traz desconto 0 e R$ 200,00, e a tarefa de 01/04 gera o mesmo valor. Outro benefício válido até 01/04 entra nas duas.
- CA2 (R1): dado benefício de 100% válido até 31/03, quando a prévia é aberta em 20/03, então a mensalidade aparece nas linhas, e não em "Não serão cobrados", e cancelá-la pela prévia funciona (hoje: 422).
- CA3 (R1, guarda): dado benefício válido até 03/04 e a tarefa rodando só em 05/04, quando ela recupera abril, então o benefício não entra, como hoje.
- CA4 (R2): dada uma avulsa renegociada, e uma taxa de matrícula renegociada, com a parcela vencida há 25 dias, prazo de 30 e conta conectada, quando a lista Em atraso é aberta, então `daysToBlock` é nulo e `faixa=BLOCKING_SOON` não as traz.
- CA5 (R2): dadas as mesmas parcelas no dia do aviso, quando a tarefa de lembretes roda, então não há `BLOCK_WARNING` por e-mail nem por SMS. A parcela de mensalidade continua com `daysToBlock`, aviso e bloqueio.
- CA6 (R3): dadas mensalidades em aberto de duas modalidades do mesmo aluno e unidade, ou uma mensalidade e uma avulsa que vence antes, quando são renegociadas juntas, então 400 no campo `chargeIds`, as originais seguem abertas, sem parcela e sem auditoria.
- CA7 (R3, guarda): duas cobranças da mesma modalidade, ou avulsa com taxa, continuam podendo ser renegociadas juntas; as parcelas herdam a modalidade, ou nenhuma.
- CA8 (R4): dada uma cobrança em atraso, quando seis pedidos de lembrete chegam ao mesmo tempo, então um responde `SENT` e cinco `RECENT`, com um e-mail, uma linha `MANUAL` e uma auditoria.
- CA9: a especificação, o contrato e o mock dizem o mesmo que o servidor sobre R2 e R3.

## 4. Plano técnico

### 4.1 Prévia (R1)

**Causa.** `billing/MonthlyGeneration.java:121`: `plan` compõe o valor com `today`. Na tarefa, hoje é a data da geração. Na prévia (`:190`) e em `cancelNext` (`:257`), a geração é o dia 1º seguinte (`ref`).

**Solução.** Só em `plan`, na chamada de `ChargePricing.compose`:
```java
// RN-COB-03: vale o benefício da data da geração: hoje na tarefa, o dia 1º que vem na prévia e no cancelamento por ela.
LocalDate generatesOn = ref.isAfter(today) ? ref : today;
```
Declarar antes do laço e passar no lugar de `today`. `:today` da consulta (maioridade e pagador) fica como está.

**Descartadas.** Passar sempre `ref`: a tarefa atrasada (CA3) daria um benefício já vencido. Mudar só em `preview`, como sugere o achado: a tela mostraria a mensalidade e o cancelamento a recusaria com 422 (CA2).

**Quem mais usa.** `plan` só tem esses três chamadores; a tarefa não muda, porque nela `ref` nunca passa de hoje. O Início ("Previsto para o dia 1º") lê a mesma rota e fica certo junto. `FirstCharges` e `PortalInfo` chamam `compose` por conta própria e não mudam.

### 4.2 O que conta para o bloqueio (R2)

**Causa.** A lista de tipos está repetida em três lugares, sem exigir modalidade: `billing/Charges.java:127` (`blocking`), `billing/OverdueCharges.java:158` (`daysToBlock`) e `billing/ReminderJob.java:89` (aviso). A parcela de avulsa ou taxa nasce `INSTALLMENT` sem modalidade. `OverdueBlockJob:37` casa por `enrollment_modality_id` e nunca bloqueia por ela. **Corrigir só `blocking()`, como sugere o achado, não basta:** os outros dois não passam por ela.

**Solução.** Em `Charges`, uma constante usada nos três:
```java
/** RN-INA-01, 02: tipos que contam para o bloqueio, presos a uma modalidade; a parcela de avulsa ou de taxa não tem modalidade e não conta. Alias {@code c}. */
static final String BLOCKING_TYPE = "(c.type in ('MONTHLY', 'INSTALLMENT', 'READJUSTMENT_DIFF') and c.enrollment_modality_id is not null)";
```
Os três usos estão no pacote `billing`. Ajustar o comentário de `blocking()`.

**Descartada.** Exigir modalidade só na parcela, para poupar os testes de 4.7: mensalidade sem modalidade não existe no sistema, e a condição tem de ser a mesma de quem bloqueia.

**Quem mais usa.**
| Uso | Efeito |
|---|---|
| `Charges.blockingSoon` → faixa `BLOCKING_SOON` e contagem do Início (`CoordinatorHome:128`, e por ela a do Administrador) | parcela de avulsa ou taxa sai da contagem |
| `OverdueBlockJob:37`, `Enrollments:339` ("Bloqueia em") | nenhum: já exigem a modalidade |
| `BlockWarningSms` | nenhuma mudança no código; só é chamado depois do aviso |
| `ChargeNoticeJob` | nenhum |

### 4.3 Renegociação (R3)

**Causa.** `billing/ChargeActions.java:265` escolhe a de vencimento mais antigo e `:292` grava a modalidade dela em todas as parcelas.

**Solução.** Recusar (D1). Logo depois da conferência "do mesmo aluno e da mesma unidade" (`:266-268`):
```java
// RN-COB-09, RN-INA-01: as parcelas têm uma modalidade só; misturar tiraria dívida do bloqueio ou a passaria para outra modalidade.
if (found.stream().anyMatch(c -> !Objects.equals(c.modalityRow(), head.modalityRow()))) {
    throw new ApiValidationException("chargeIds", "da mesma modalidade, sem misturar mensalidade com avulsa ou taxa");
}
```
Avulsa e taxa têm modalidade nula e podem ir juntas: nenhuma conta para o bloqueio. A ordem das travas da #1173 (`ChargeLocks.lock`, `:261`) não muda.

Comparar a linha da matrícula, e não o nome da modalidade, é proposital: a mesma arte matriculada de novo é outra linha, e é a linha que o bloqueio lê.

### 4.4 Lembrete manual (R4)

**Causa.** `billing/OverdueCharges.java:183-185`: o `exists` do lembrete recente está na mesma consulta do `for update`. Quem espera a trava relê a cobrança, mas não o `exists`, que fica com a foto de antes da espera.

**Solução.** Tirar o `exists` (e o parâmetro `since`) da consulta que trava, tirar `recent` de `Locked` e, depois das conferências de 404, fazer uma segunda consulta, que já enxerga o que foi gravado durante a espera:
```sql
select distinct charge_id from charge_reminder where organization_id = :org and charge_id in (:ids)
  and kind = 'MANUAL' and status = 'SENT' and created_at > :since
```
Guardar num `Set<UUID>` e trocar `l.recent()` por `recent.contains(id)`. `:now` continua na primeira consulta (data da unidade). O índice `charge_reminder_by_charge` atende. As linhas seguem travadas por id, na mesma ordem.

**Descartada.** Índice único no banco: não expressa "24 horas" e pediria migração.

### 4.5 Migração, dados antigos e seed

**Sem migração.** As parcelas de avulsa que já existem param de receber aviso na hora, porque a regra é lida, não gravada. Parcelas que já nasceram misturadas não são corrigidas: não dá para saber que parte é de cada modalidade, a tela nunca as criou e não há produção.

`infra/seed/18-cobrancas.sql:75-81`: as três parcelas do aluno 18 vêm de uma mensalidade, mas nascem sem modalidade; com R2 deixariam de contar no ambiente local. Acrescentar `enrollment_modality_id` à lista de colunas e `c.enrollment_modality_id` ao `select`. Nenhuma contagem do `SeedDataIT` muda.

### 4.6 Especificação, contrato, mock e telas

**Especificação** (primeiro):
- `10-cobrancas.md`, RN-COB-09. Depois de "divide uma ou mais cobranças em até 6 parcelas mensais.", acrescentar: "Cobranças renegociadas juntas são do mesmo aluno, da mesma unidade e da mesma modalidade; avulsa e taxa de matrícula não se juntam a mensalidade. As parcelas ficam na modalidade das originais e contam para o bloqueio como elas (RN-INA-01, RN-INA-02)."
- `10-cobrancas.md`, RN-COB-17. "só para mensalidade, parcela e diferença de reajuste" vira "só para mensalidade, parcela de mensalidade e diferença de reajuste".
- `10-cobrancas.md`, RF-COB-03. Depois de "o total e a quantidade do que nasce no próximo dia 1º", acrescentar: ", com o benefício que ainda estará válido nesse dia (RN-COB-03)".
- `12-inativacao.md`, RN-INA-02. "cobranças avulsas, taxa de matrícula," vira "cobranças avulsas, taxa de matrícula e as parcelas de renegociação delas,".

**`docs/openapi.yaml`**, só descrições:
- `/charges/renegotiate`: "do mesmo aluno e da mesma unidade" vira "do mesmo aluno, da mesma unidade e da mesma modalidade, sem misturar mensalidade com avulsa ou taxa". O 400 já é declarado.
- `/charges/overdue`: `daysToBlock` nulo também para parcela de avulsa ou de taxa; na `faixa`, "parcela" vira "parcela de mensalidade".
- `/billing/generation-preview`: o desconto é o do benefício válido no dia 1º.

**`frontend/src/mocks/handlers.ts`**, só na rota `/charges/renegotiate` (`:6696`): depois da linha do mesmo aluno e unidade, recusar quando houver mais de um `modalityRowId`, com a mesma mensagem.

**Telas: nada muda.** `RenegotiatePage` envia uma cobrança; a prévia e Em atraso só recebem outro valor. Nenhuma referência visual muda. Duas diferenças do mock ficam como estão, para a #1194: a prévia dele ignora a validade do benefício, e o cenário tem uma parcela sem modalidade com `daysToBlock: 0` (`cenarios/cobrancas.ts:40`). Corrigir a segunda mudaria a coluna Modalidade na tela.

### 4.7 Testes

**Que vão quebrar**, porque criam mensalidade ou parcela sem modalidade, o que o sistema não faz:
- `BlockWarningIT:27,81`, `ProofBlockDateIT:31`, `OverdueChargesIT:120,138`, `MinorRecipientIT:46`, `CoordinatorHomeIT:180`, `PaymentCasesIT:199`.
- `BlockWarningIT:81` e `BLOCKING_SOON` antes de conectar a conta não quebram, mas passariam pelo motivo errado (falta de modalidade, não de conta). Ajustar também.

Ajuste único, em `BillingFixtures`: `monthly(JdbcTemplate db, UUID charge)` lê organização, unidade e aluno da cobrança, usa a modalidade que o aluno já tem na unidade ou cria uma com `EnrollmentFixtures.enroll(..., "ACTIVE", 0, null)`, e grava `type = 'MONTHLY'` e `enrollment_modality_id`. Reusar a linha importa: o mesmo aluno tem várias cobranças nesses testes. Em `PaymentCasesIT`, chamar antes do `update` que põe `INSTALLMENT`. Em `CoordinatorHomeIT` o aluno já tem modalidade. **Nenhuma asserção muda.**

`frontend/src/mocks/charge-actions.msw.test.ts` ("várias cobranças somam"): junta a mensalidade `ids[0]` com a avulsa `ids[1]`. Trocar os dois pares por `[ids[1], ids[2]]` e a última chamada, de uma cobrança só, por `ids[0]`. Os totais continuam iguais (todas valem R$ 200,00).

**Novos:**
- `GenerationPreviewIT`: CA1, na forma de `nextFirstOfMonth`, que já compara prévia e geração; CA2 (linhas); CA3 com `runUnit` em `2027-04-05`.
- `NextChargeAdjustIT`: CA2 (cancelar).
- `OverdueChargesIT`: CA4. `BlockWarningIT`: CA5. Criar as parcelas pela rota de renegociar onde a base do teste permite; senão, `INSTALLMENT` sem modalidade direto no banco. Incluir a parcela com modalidade como controle.
- `ChargeRenegotiationIT`: CA6 (duas modalidades; mensalidade com avulsa mais antiga) e CA7. Segunda modalidade: `EnrollmentFixtures.enroll(..., kind 1, ...)`.
- `ChargeReminderSendIT`: CA8. **O pool dos testes tem uma conexão só** (`PostgresIT:42`): seis pedidos fariam fila fora do banco e o teste passaria com o defeito. Seguir `PaymentLockOrderIT:215-242`: aumentar o pool para 6 e devolvê-lo a 1 no `finally`, com `softEvictConnections`; segurar a cobrança com `for update` numa conexão à parte; disparar os seis; esperar seis sessões `ctcore_app` paradas em trava; soltar.
- `charge-actions.msw.test.ts`: misturar dá 400 em `chargeIds`.

### 4.8 Achados vizinhos, não corrigidos aqui

A coordenação decide se viram comentário em issue aberta.
1. **Conceder benefício:** a janela diz "vale a partir de [mês seguinte]" mesmo quando a validade acaba antes (`BenefitWrite.effectiveFrom:74`); esse benefício nunca é aplicado. Com R1, a prévia passa a mostrar isso.
2. **Modalidade encerrada ou já bloqueada:** cobrança em aberto dela ainda recebe aviso de bloqueio, embora `OverdueBlockJob` só bloqueie modalidade ativa.
3. **Reativação:** parcela de avulsa vencida segura a volta da modalidade (`Reactivation.PENDING` só exclui `ONE_OFF`), e RN-INA-05 diz que avulsa não conta.

### 4.9 Riscos e cruzamentos

- **Isolamento, permissão e auditoria:** nada muda. A consulta nova filtra `organization_id`, além do RLS. A recusa de R3 vem depois do 404 de alcance e não revela cobrança alheia.
- **API:** quem renegocia cobranças misturadas direto pela API passa a receber 400.

| Item | Arquivo em comum | O que fazer |
|---|---|---|
| #1190 | `ReminderJob` (consulta de organizações e construtor; aqui, só a linha 89) | mescla sem conflito esperado |
| #1190 | `BlockWarningIT`, `ProofBlockDateIT`, `MinorRecipientIT` (montagem das tarefas; aqui, a criação da cobrança) | conferir na mescla |
| #1190 | `OverdueBlockJob`, `ChargeNoticeJob` | não tocados aqui |
| #1196 | `ReminderJob:69-70` e a leitura de `firstDueOn` em `ChargeActions:255` | linhas diferentes das daqui |
| #1179 | `handlers.ts`; `FirstCharges` não é tocado aqui | uma linha, na rota de renegociar |
| #1194 | `handlers.ts` e `openapi.yaml` | só descrições e uma linha |

## 5. Tarefas

- [x] T1: especificação (4.6) — CA9 — prova: leitura do diff.
- [x] T2: `BillingFixtures.monthly` e os testes que a usam, com o código de produção ainda intacto (seguem verdes); depois os testes novos do back-end, vistos falhar — CA1 a CA8.
- [x] T3: `MonthlyGeneration`, `Charges`, `OverdueCharges`, `ReminderJob` e `ChargeActions` — CA1 a CA8.
- [x] T4: seed, OpenAPI, mock e teste do mock — CA9.

Prova de T2 e T3, numa chamada só:
`./backend/mvnw -f backend/pom.xml verify -Dtest=OpenApiContractTest,ContractRoutesTest -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=GenerationPreviewIT,NextChargeAdjustIT,MonthlyGenerationIT,OverdueChargesIT,BlockWarningIT,ReminderJobIT,ProofBlockDateIT,MinorRecipientIT,ChargeRenegotiationIT,ChargeActionsIsolationIT,ChargePanelIT,ChargeReminderSendIT,ChargeReminderIsolationIT,CoordinatorHomeIT,PaymentCasesIT,OverdueBlockJobIT,OverdueFlowIT,ModalitySituationIT,SeedDataIT" -Djacoco.skip=true`

Prova de T4, em `frontend/`: `npm run lint`, `npm run typecheck` e `npx vitest run src/mocks/charge-actions.msw.test.ts src/mocks/charge-reminders.msw.test.ts src/mocks/cenarios-cobrancas.msw.test.ts`. `handlers.ts` puxa quase a suíte inteira, por isso fica fora do `vitest related`.

## 6. Decisões

Aprovadas pela coordenação do épico em 26/12/2026: D1 (a), D2 e D3 como propostas.

- **D1 (muda o comportamento da API; a tela não muda): renegociar modalidades diferentes juntas.**
  - (a) **Recusar com 400. Recomendada.** A dívida fica nas cobranças originais e continua contando para o bloqueio certo. A gestão renegocia uma de cada vez, que é o que a tela já faz. A decisão 13 do dono (`docs/auditoria/decisoes-canvas.md:44`) não aprovou renegociar várias e pede que o rateio e o efeito no bloqueio entrem antes na especificação.
  - (b) Repartir as parcelas por modalidade. O pedido de 3 parcelas criaria 6 com duas modalidades, o limite de 6 e os centavos precisariam de regra nova, e a resposta deixaria de ter o número pedido.
  - (c) Usar a modalidade da mais antiga que tenha uma. Resolve avulsa com mensalidade, mas a avulsa passa a bloquear (contra RN-INA-02) e duas modalidades continuam erradas.
  - **Para reverter:** tirar um `if` em `ChargeActions.renegotiate`, a linha igual no mock e a frase da RN-COB-09. Não há dado gravado nem migração. Para adotar (b) depois, a repartição entra no lugar desse `if`.
- **D2 (sem mudança visível): avulsa com taxa de matrícula continua permitida**, porque nenhuma das duas conta para o bloqueio. Alternativa: só cobranças do mesmo tipo.
- **D3 (sem mudança visível): parcelas misturadas que já existam não são corrigidas** (4.5).

## Construção

- **T1:** RN-COB-09, RN-COB-17, RF-COB-03 e RN-INA-02. Prova: leitura do diff.
- **T2, testes antes da correção:** 67 testes, 61 verdes e 6 falhas, todas dos testes novos. Os antigos, já com `BillingFixtures.monthly`, passaram sem mudar asserção.
  - CA1 e CA2: a bolsa que vence em 31/03 aparecia em "Não serão cobrados", e o cancelamento dava `UNPROCESSABLE`.
  - CA4 e CA5: a parcela de avulsa tinha dias para bloquear, e saíam 2 avisos em vez de 1.
  - CA6: 201 em vez de 400.
  - CA8: na primeira versão do teste, os seis pedidos não chegavam juntos à trava, porque o pool não abria seis conexões de uma vez. Com um pedido disparado por vez, o código antigo respondeu seis `SENT`.
- **T3:** `MonthlyGeneration`, `Charges`, `OverdueCharges`, `ReminderJob`, `ChargeActions`. Prova, depois de trazer a branch do épico com a #1179: o comando da seção 5, com `FirstChargesIT` e `SecondChargeIT` a mais por causa dela: 148 testes de integração e 7 de contrato, sem falha.
- **T4:** seed, OpenAPI, mock e teste do mock. Prova: `lint`, `typecheck` e os três arquivos do mock, mais `RenegotiatePage.test.tsx`, sem falha.
- **Nível de isolamento (4.4):** `OrganizationTransactions` usa `TransactionTemplate` sem nível próprio e nenhuma configuração o muda; vale o padrão do PostgreSQL, READ COMMITTED.
- **Desvios:** nenhum no comportamento.

## Verificação

### Rodada 1 — OK

- Leitura do diff de produção inteiro: a mesma condição (`Charges.BLOCKING_TYPE`) vale nos três lugares que falam de bloqueio; a consulta do lembrete recente vem depois da trava.
- Vale a rodada da construção, feita sobre a #1179: 148 testes de integração e 7 de contrato, 0 falhas; no front, `lint`, `typecheck` e 32 testes. Depois dela só entrou a #1193, sem código de produção.
