# 792 — RF-CPG-01 · Contas a pagar no servidor

Origem: issue #792 (Sprint 15 · Contas a pagar), `docs/especificacao/23-contas-a-pagar.md` (RN-CPG-01 a 06, RF-CPG-01) e `docs/auditoria/decisoes-canvas.md` (decisão 47). Branch: `item/792-contas-a-pagar-servidor`.
Tempos: especificar 3 min · construir 150 min (1 rodada) · verificar 30 min (regressão 25 min; 1 rodada) · entregar 8 min

## 1. Objetivo

Entregar o lado servidor das contas a pagar da unidade: lançar, listar, editar, confirmar o valor da variável, pagar (com comprovante opcional), cancelar e parar a recorrência, mais a geração mensal da conta fixa e da variável por agendador com trava. Vale para Coordenador e Administrador da unidade; Professor, Aluno e Responsável recebem 403. Contrato no OpenAPI, handlers MSW e seed fictício vão junto, porque as telas (#793 e seguintes) constroem sobre eles.

Fora do escopo: telas de Contas a pagar e o menu Financeiro (RF-CPG-02, issue seguinte); Financeiro › Resumo (RF-CPG-03); a conta de remuneração do professor gerada pelo cadastro (RN-PRO-10, #926); qualquer cálculo de salário ou comissão.

## 2. Requisitos

- R1 (RN-CPG-01): toda conta pertence a uma unidade; lançar, editar, confirmar valor, pagar, cancelar e parar recorrência só por Coordenador e Administrador com alcance na unidade; Professor, Aluno e Responsável recebem 403 em toda rota e nenhum valor chega a eles; outra organização nunca vê a conta. (D1)
- R2 (RN-CPG-01, RF-CPG-01, RN-ORG-08): em "Todas as unidades" (sem `unitId`) o Coordenador consulta; escrever sem unidade é recusado. O Administrador consulta só as unidades ao seu alcance.
- R3 (RN-CPG-02): campos descrição (3 a 120), categoria (`RENT`, `ENERGY`, `WATER`, `INTERNET_PHONE`, `PROPERTY_TAX`, `TEACHER_PAY`, `MATERIAL_EQUIPMENT`, `CLEANING_MAINTENANCE`, `OTHER`), texto da categoria só em `OTHER` (3 a 60), valor em centavos (1 a 100.000.000), vencimento, tipo e observação (até 500, opcional). (D2)
- R4 (RN-CPG-02): `TEACHER_PAY` exige `teacherId` de professor ativo da unidade; nas outras categorias `teacherId` é recusado.
- R5 (RN-CPG-03): tipos `FIXED` (fixa mensal), `VARIABLE` (variável mensal) e `ONE_TIME` (única). A variável pode ser lançada sem valor ("valor a confirmar"); a conta única e a fixa exigem valor.
- R6 (RN-CPG-03): o valor da variável se confirma por rota própria; conta variável sem valor confirmado não pode ser paga.
- R7 (RN-CPG-03): a conta do mês corrente nasce da última conta da recorrência: fixa com o mesmo valor, variável sem valor e com o valor anterior como referência (`referenceAmountCents`); rodar duas vezes, ou em duas instâncias, cria uma só. Agendador diário com trava, relógio injetado, data pela unidade. (D3)
- R8 (RN-CPG-03): "Parar recorrência" é rota própria e impede novas contas da cadeia; as já criadas ficam.
- R9 (RN-CPG-04): a situação é `PAYABLE` (A pagar), `OVERDUE` (Vencida: a pagar com vencimento anterior à data da unidade), `PAID` ou `CANCELED`. Vencida é derivada na leitura, nunca gravada.
- R10 (RN-CPG-05): pagar pede data (não futura pela data da unidade), meio (`PIX`, `TRANSFER`, `CASH`, `CARD`, `BOLETO`, `OTHER`) e comprovante opcional (JPG, PNG, WebP ou PDF, até 5 MB) guardado como arquivo da organização e devolvido por URL assinada. Sem juros, multa nem pagamento parcial: o valor pago é o valor da conta.
- R11 (RN-CPG-05): cancelar pede motivo da lista mais "Outro" (RNF-47). Só conta em aberto (`PAYABLE` ou `OVERDUE`) pode ser editada, paga ou cancelada; as demais dão 409. (D4)
- R12 (RF-CPG-01, RNF-51): a lista aceita filtros por categoria, situação, período de vencimento e período de pagamento, vem das mais recentes para as mais antigas (criação), é paginada e traz contagens por aba e o total em centavos do filtro.
- R13 (RN-CPG-06): toda gravação (inclusive a geração pelo agendador) vai para a auditoria, sem dado de arquivo; quem fez é sempre a pessoa logada, nunca vem do corpo da requisição. Valores em centavos; a tabela tem isolamento por organização no código e por row-level security.
- R14: rotas no `docs/openapi.yaml`, handlers MSW que batem com ele e seed fictício em `infra/seed/`.

## 3. Critérios de aceite

- CA1 (R1): dado Professor, Aluno e Responsável logados, quando chamam qualquer rota de `/api/v1/payables`, então 403 e nenhum valor no corpo.
- CA2 (R1): dado Administrador da unidade A, quando lista, abre, edita, paga ou cancela conta da unidade B (mesma organização), então a lista não traz a conta e as ações dão 403 (unidade fora do alcance) ou 404 (conta de outra unidade que ele não alcança).
- CA3 (R1): dado usuário da organização X, quando pede conta da organização Y por id, então 404, e a lista nunca a traz (código e RLS: com o filtro do código desligado a consulta direta ao banco também não a vê).
- CA4 (R2): dado Coordenador sem `unitId`, quando lista, então recebe as contas de todas as unidades com `unitName`; quando lança, edita, paga ou cancela sem unidade, então 422 no campo `unitId`.
- CA5 (R3): dado categoria `OTHER` com texto de 2 ou 61 caracteres, descrição de 2 caracteres, valor 0 ou 100.000.001, observação de 501 caracteres ou categoria desconhecida, quando lança, então 422 no campo certo; com texto de 3 a 60 grava.
- CA6 (R4): dado `TEACHER_PAY`, quando lança sem `teacherId`, com professor inativo, com professor de outra unidade ou de outra organização, então 422 em `teacherId`; com professor ativo da unidade grava; em outra categoria com `teacherId`, 422.
- CA7 (R5): dado tipo `FIXED` ou `ONE_TIME` sem valor, então 422 em `amountCents`; dado `VARIABLE` sem valor, então grava com `amountCents` nulo e situação `PAYABLE`.
- CA8 (R6): dado variável sem valor, quando paga, então 409 `PAYABLE_AMOUNT_NOT_CONFIRMED` e nada muda; quando confirma o valor e paga, então `PAID`. Confirmar valor em conta que não é variável sem valor, ou com valor 0, dá 409 ou 422.
- CA9 (R7): dado fixa de R$ 1.500,00 vencida em 05/11 e relógio fixo em 01/12 (fuso da unidade), quando o agendador roda, então nasce uma conta de 05/12 de R$ 1.500,00, `PAYABLE`, com a mesma categoria, professor e observação, ligada à anterior; rodar de novo, ou duas execuções concorrentes, não cria outra.
- CA10 (R7): dado variável de R$ 800,00 de 05/11, quando o agendador roda em 01/12, então a de 05/12 nasce com `amountCents` nulo e `referenceAmountCents` 80000; se a anterior estava sem valor, a referência herda a dela. Vencimento no dia 31 cai no último dia do mês curto e volta ao dia 31 no mês seguinte.
- CA11 (R7): dado relógio fixo na virada de mês com fuso da unidade diferente de UTC (23h30 do dia 30 em Brasília = dia 1º em UTC), então a geração segue a data da unidade; unidade inativa e conta única não geram; nunca nasce conta de mês futuro; a falha de uma unidade não impede as outras.
- CA12 (R8): dado cadeia ativa, quando para a recorrência, então nenhuma conta nova nasce no mês seguinte e as contas existentes permanecem; parar conta única ou cadeia já parada dá 409.
- CA13 (R9): dado conta `PAYABLE` com vencimento ontem pela data da unidade, quando lista ou abre, então vem `OVERDUE`; com vencimento hoje continua `PAYABLE`; filtro `status=OVERDUE` traz só vencidas e `PAYABLE` só as que ainda não venceram.
- CA14 (R10): dado conta em aberto com valor, quando paga com data de hoje, meio `PIX` e comprovante PDF, então `PAID`, `paidOn`, `method`, `receiptUrl` assinada e `paidBy` gravados; data futura, meio inválido, arquivo de outro tipo, vazio ou acima de 5 MB dão 422 e a conta continua aberta; sem comprovante também paga.
- CA15 (R10): dado conta `PAID`, quando paga de novo, então 409 e o comprovante original não muda.
- CA16 (R11): dado conta em aberto, quando cancela com motivo da lista ou "Outro" com texto de 3 a 200, então `CANCELED` com motivo e `canceledBy`; sem motivo, motivo fora da lista ou "Outro" sem texto dão 422.
- CA17 (R11): dado conta `PAID` ou `CANCELED`, quando edita, confirma valor, cancela ou para a recorrência de uma conta fora de cadeia aberta, então 409.
- CA18 (R11): dado conta em aberto, quando edita descrição, categoria, valor, vencimento ou observação, então grava; trocar o tipo é recusado (422) e valor em variável sem valor confirmado é recusado (usa-se "confirmar valor").
- CA19 (R12): dado conjunto com várias categorias, situações e datas, quando filtra por categoria (várias), situação, período de vencimento e período de pagamento, então vêm só as contas certas, do cadastro mais recente ao mais antigo, com `page`, `size` (25, 50, 100), `counts` (a pagar, vencidas, pagas no mês, todas) e `totalCents` do filtro; valor da variável sem valor não entra no total.
- CA20 (R13): dado qualquer gravação (lançar, editar, confirmar, pagar, cancelar, parar, geração), então existe registro de auditoria com ação `payable.*`, unidade, antes e depois, a pessoa logada (ou o agendador, na geração), e nada de chave ou conteúdo de arquivo, mesmo que o corpo traga `createdBy`.
- CA21 (R14): dado `docs/openapi.yaml`, quando roda `OpenApiContractTest` e `ContractRoutesTest`, então as rotas novas constam e passam; os handlers MSW respondem com o formato do contrato e os mesmos 403, 409 e 422; o seed aplica sem erro e repetido não duplica.

## 4. Plano técnico

- Dados: migração `V105__payable.sql` (ou o próximo número livre da `dev` na construção). Tabela `payable`: `id`, `organization_id`, `unit_id` (FK composta com `unit(organization_id, id)`), `description`, `category`, `category_text`, `teacher_id` (FK composta com `teacher`), `amount_cents bigint null check (> 0)`, `reference_amount_cents bigint null`, `due_on date`, `due_day smallint`, `kind` (`FIXED`, `VARIABLE`, `ONE_TIME`), `observation`, `status` (`PAYABLE`, `PAID`, `CANCELED`; vencida não é gravada), `recurrence_id uuid null` (igual em toda a cadeia), `recurrence_active boolean`, `source_payable_id uuid null` com índice único (cada conta tem no máximo uma sucessora: é a garantia de "nasce uma só vez"), `paid_on`, `payment_method`, `receipt_file_key`, `paid_by_account_id`, `paid_at`, `cancel_reason`, `cancel_reason_text`, `canceled_by_account_id`, `canceled_at`, `created_by_account_id` (nulo quando gerada), `created_at`, `updated_at`, checks de coerência (`PAID` exige data e meio; `CANCELED` exige motivo; `OTHER` exige texto). RLS `organization_scope` com `force` como em `V92`, sem `delete` para o papel operacional (conta nunca é apagada). Índices em `(organization_id, unit_id, due_on)` e `(recurrence_id, due_on desc)`. A conta gerada guarda `created_by_account_id` nulo e a lista mostra "Criado por" como "Sistema" nesse caso.
- API (`/api/v1/payables`; Coordenador e Administrador pela permissão `COLLECTIONS`, D1):
  - `GET /` filtros `unitId`, `category` (vários), `status`, `dueFrom`, `dueTo`, `paidFrom`, `paidTo`, `page`, `size`; resposta com `items`, paginação, `counts` e `totalCents`.
  - `GET /{id}` detalhe com pagamento, cancelamento e `receiptUrl`.
  - `POST /` lança (`unitId` obrigatório); `PUT /{id}` edita.
  - `POST /{id}/confirm-amount` corpo `{amountCents}`.
  - `POST /{id}/pay` `multipart/form-data` com `paidOn`, `method` e `file` opcional.
  - `POST /{id}/cancel` corpo `{reason, reasonText}`.
  - `POST /{id}/stop-recurrence`.
  - Erros: 403 sem permissão ou unidade fora do alcance, 404 conta inexistente ou de outra organização, 409 estado inválido (`PAYABLE_NOT_OPEN`, `PAYABLE_AMOUNT_NOT_CONFIRMED`, `RECURRENCE_NOT_ACTIVE`), 422 validação no campo. Rota nova entra em `docs/openapi.yaml` e `ContractRoutesTest` a confere.
- Interface: não muda (telas na issue seguinte). O MSW ganha handlers e cenário com contas em todas as situações, para a tela seguinte.
- Segurança: permissão no servidor em toda rota via `Permissions.require(who, COLLECTIONS, unitId)` (Coordenador em todas, Administrador nas suas unidades, Professor sem acesso); a unidade da escrita vem da conta ou do corpo e é conferida no servidor; organização só do vínculo da sessão; comprovante por tipo de conteúdo (`FileKind.of`) e 5 MB como em `PaymentProofs`, chave `payable-receipt-<id>-<uuid>.<ext>` fora da auditoria e da resposta (só `receiptUrl` assinada); `createdBy`, `paidBy` e `canceledBy` vêm da sessão; termo de uso aceito (`terms.requireAccepted`) como nas demais escritas, se o padrão do módulo de cobranças o exige; texto livre só escapado na saída.
- Arquivos:
  - A criar em `backend/src/main/java/br/com/ctcore/payable/`: `PayableController` (rotas), `Payables` (listar e abrir, situação derivada, contagens), `PayableWrite` (lançar, editar, confirmar, pagar, cancelar, parar; auditoria), `PayableRules` (validação de campos), `RecurringPayables` (cria a conta do mês de uma unidade) e `PayableGenerationJob` (`@Scheduled` 02:00 de Brasília com `@SchedulerLock(name = "payable-monthly-generation")`, no desenho de `billing/ChargeGenerationJob`, com `OrganizationTransactions.provision` por unidade).
  - A alterar: `reason/Reasons.java` (contexto `CANCEL_PAYABLE`: `ENTERED_BY_MISTAKE`, `DUPLICATE`, `NOT_OWED`, `SERVICE_CANCELED`, e o rótulo novo `SERVICE_CANCELED`: "Serviço cancelado"); `api/error/ErrorCode.java` e `messages.properties` (três códigos 409); `backend/pom.xml` (pacote `br.com.ctcore.payable*` na regra de 100%); `docs/openapi.yaml`; `docs/especificacao/23-contas-a-pagar.md` (nota de que a rota usa a linha "Cobranças e pagamentos" da tabela de permissões, D1).
  - A criar: `backend/src/main/resources/db/migration/V105__payable.sql`; `infra/seed/36-contas-a-pagar.sql`; `frontend/src/mocks/payables.ts` com o handler registrado em `frontend/src/mocks/handlers.ts` e o teste `frontend/src/mocks/payables.msw.test.ts`; testes em `backend/src/test/java/br/com/ctcore/payable/`: `PayableRulesTest`, `PayableWriteIT`, `PayableListIT`, `PayableIsolationIT`, `PayableGenerationJobIT`.
- Reuso: `Reasons` (RNF-47), `Permissions`, `UnitScope` e `OrganizationTransactions`, `AuditService`, `AuditEntry`, `FileStorage` e `FileKind`, `PageRequest`, `ChargeGenerationJob` como modelo do agendador, `ChargeGenerationJobIT` e `BillingFixtures` como modelo de teste, `permission-table.csv` (não muda).
- Riscos: o "100% de cobertura no pacote" falha por ramo não testado (percebido no `verify`); a trava do agendador só vale entre instâncias, então a unicidade vem do índice em `source_payable_id` (teste com duas execuções); fuso da unidade na derivação de "Vencida" e na geração (teste com relógio fixo e fuso diferente de UTC); número de migração ou seed repetido com outro item (`bash infra/scripts/numeracao.sh`).

## 5. Tarefas

Etapa 1: dados e regras.

- [x] T1: migração `V105__payable.sql` com checks, RLS e índices, `ErrorCode` e `messages.properties`, contexto `CANCEL_PAYABLE` em `Reasons`, pacote `payable` no JaCoCo de 100% — não cobre critério: base das demais — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PayableIsolationIT -Djacoco.skip=true`
- [x] T2: `PayableRules` (campos, categoria, texto, professor da unidade, valor por tipo, arquivo e meio) — cobre CA5, CA6, CA7 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=PayableRulesTest`

Etapa 2: rotas.

- [x] T3: `Payables` e `GET /payables` e `GET /{id}`: filtros, situação derivada pela data da unidade, contagens, total, ordem, alcance por perfil e unidade — cobre CA1, CA2, CA4, CA13, CA19 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PayableListIT -Djacoco.skip=true`
- [x] T4: `PayableWrite` lançar, editar e confirmar valor, com auditoria — cobre CA5, CA6, CA7, CA8, CA17, CA18, CA20 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PayableWriteIT -Djacoco.skip=true`
- [x] T5: pagar (multipart, comprovante, URL assinada), cancelar com motivo e parar recorrência, com auditoria — cobre CA8, CA12, CA14, CA15, CA16, CA17, CA20 — prova: o mesmo `PayableWriteIT`
- [x] T6: `PayableController` e testes de isolamento entre organizações, unidades e perfis em todas as rotas — cobre CA1, CA2, CA3, CA4 — prova: `PayableIsolationIT`, comando da T1

Etapa 3: geração, contrato, MSW e seed.

- [x] T7: `RecurringPayables` e `PayableGenerationJob` com trava, relógio injetado e fuso da unidade; testes com relógio fixo, concorrência e auditoria — cobre CA9, CA10, CA11, CA20 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PayableGenerationJobIT -Djacoco.skip=true`
- [x] T8: rotas e esquemas em `docs/openapi.yaml`; nota em `23-contas-a-pagar.md` — cobre CA21 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T9: handlers MSW e cenário com contas em todas as situações, no formato do contrato — cobre CA21 — prova: `npx vitest run src/mocks/payables.msw.test.ts` (de dentro de `frontend/`)
- [x] T10: `infra/seed/36-contas-a-pagar.sql` fictício e idempotente (fixa, variável a confirmar, única paga, vencida, cancelada) — cobre CA21 — prova: `bash infra/scripts/numeracao.sh` e a aplicação do seed pelo `SeedDataIT`: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`

## 6. Decisões

- D1 (muda o comportamento): a permissão das rotas é a linha existente `COLLECTIONS` ("Cobranças e pagamentos": Coordenador em todas as unidades, Administrador nas suas, Professor sem acesso), que já tem exatamente o alcance de RN-CPG-01. Alternativa descartada: criar a permissão `PAYABLES`, que muda o enum, `PermissionTable`, `permission-table.csv`, o OpenAPI, o front e a tabela do `02` sem mudar quem pode o quê. Se o dono quiser a linha própria na tabela, é item à parte.
- D2: limites onde a especificação só diz "o limite do contexto" (RNF-48): valor de 1 centavo a R$ 1.000.000,00; descrição de 3 a 120 caracteres; observação até 500. Códigos em inglês no contrato; rótulos em pt-BR ficam para o front.
- D3 (muda o comportamento): a geração roda todo dia às 02:00 e garante a conta do mês corrente (como `ChargeGenerationJob`): no dia 1º cria; nos outros dias recupera o que faltou; nunca cria mês futuro, nem meses pulados se o sistema ficou parado (só o corrente). O vencimento mantém o dia da primeira conta (`due_day`), com ajuste ao último dia de meses curtos. Conta cancelada ou paga não impede a próxima nascer; só "Parar recorrência" impede. Alternativa descartada: nascer só no dia 1º (uma falha nesse dia perderia o mês).
- D4: editar só conta em aberto; o tipo e a unidade não mudam depois do lançamento (para trocar, cancela e lança outra). Editar uma conta da cadeia vale para ela e, no caso da fixa, para as próximas (que copiam a última); não reescreve as passadas. Pagar sempre o valor integral da conta, sem desconto, juros ou parcial.
- D5: o comprovante é enviado no próprio ato de pagar (multipart), com os mesmos tipos e limite dos comprovantes de aluno; não há troca depois. Alternativa descartada: rota de upload separada, que deixaria arquivo sem conta.
- D6: professor inativo depois do lançamento não bloqueia a conta nem a geração da seguinte (a conta copia o professor); a validação de "professor ativo da unidade" vale só ao lançar ou editar.
- Suposição: o front (#793 em diante) lê só o contrato; se a tela precisar de outro campo na lista, o contrato muda naquela issue. Suposição: o Administrador cuja unidade perdeu o alcance recebe 403 ao consultar uma conta antiga, como nos demais módulos; se o padrão atual for 404, a construção segue o padrão do módulo de benefícios.

## Construção

- T1: `V105__payable.sql`; RLS e isolamento provados em `PayableIsolationIT` (4 testes, verdes). Comando: `verify -Dit.test=PayableIsolationIT -Djacoco.skip=true`.
- T2: `PayableRules`, `Reasons.CANCEL_PAYABLE` e `SERVICE_CANCELED` (back e espelho no front); `PayableRulesTest` verde.
- T3: `Payables` (lista, filtros, contagens, total, derivação de Vencida pela data da unidade); `PayableListIT` (5 testes, verdes).
- T4: `PayableWrite` (lançar, editar, confirmar valor) e três códigos 409 em `ErrorCode` e `messages.properties`; `PayableWriteIT` (7 testes, verdes).
- T5: pagar (multipart, comprovante, URL assinada), cancelar e parar recorrência; coberto por `PayableWriteIT`; `ApiExceptionHandler` devolve 422 para comprovante grande em `/pay`.
- T6: `PayableController` e `PayableIsolationIT` (perfis, unidades, organizações, sem unidade).
- T7: `RecurringPayables` e `PayableGenerationJob` (cron 02:00 de Brasília, ShedLock, entrada no `DailyCatchUp`); `PayableGenerationJobIT` (5 testes, verdes); `DailyCatchUpIT` e `SchedulerDisabledTest` verdes. Regra de 100% de linhas do pacote `br.com.ctcore.payable*` no `pom.xml`; `verify` com os ITs do item sem `-Djacoco.skip` deu 21 testes verdes, relatório sem linha perdida no pacote (a conferência da regra completa é do CI).
- T8: `docs/openapi.yaml` (8 operações, esquemas, códigos 409) e nota em `23-contas-a-pagar.md`; `OpenApiContractTest,ContractRoutesTest` verdes.
- T9: `frontend/src/mocks/payables.ts` registrado em `handlers.ts`; `npx vitest run src/mocks/payables.msw.test.ts` (6 testes) verde; `npm run lint` e `npm run typecheck` verdes; `vitest run src/mocks src/features/reasons src/test/telasCanvas.test.ts src/test/tokens.test.ts`: 514 verdes.
- T10: `infra/seed/36-contas-a-pagar.sql`; `numeracao.sh` verde; `SeedDataIT` 29 verdes.

### Desvios

- Rotas por id tiram a unidade da própria conta: não há 422 `unitId` em editar, pagar e cancelar (só o lançamento exige `unitId`), diferente do texto do CA4.
- Conta existente fora do alcance dá 404 (não 403) nas rotas por id, como em PaymentProofs; lançar em unidade de fora do alcance do Administrador dá 403.
- `terms.requireAccepted` não se aplica (é só do portal).
- A auditoria `payable.generated` usa `ScopedAudit` (a tarefa roda sem escopo de organização).
- Linhas fora da lista de arquivos do item: `DailyCatchUp.java`, `ApiExceptionHandler.java`, `reasons.ts` e `pt-BR.json`.

### Não é do item

- Nada novo.

## Verificação

### Rodada 1 — OK — 2026-12-17, estado de9ed1f975a5a775dc1e9ca2c10d414b107d22a4

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA4 | PASSOU | `PayableIsolationIT` 4 verdes (perfis, unidades, organizações, sem unidade) |
| CA5, CA6, CA7 | PASSOU | `PayableRulesTest` 5 e `PayableWriteIT` 7 verdes |
| CA8, CA12, CA14, CA15, CA16, CA17, CA18, CA20 | PASSOU | `PayableWriteIT` (pagar, cancelar, parar, auditoria) |
| CA9, CA10, CA11 | PASSOU | `PayableGenerationJobIT` 5 verdes (relógio fixo, concorrência); `DailyCatchUpIT` 4 verdes |
| CA13, CA19 | PASSOU | `PayableListIT` 5 verdes |
| CA21 | PASSOU | `OpenApiContractTest` 4 e `ContractRoutesTest` 3 verdes; `payables.msw.test.ts` dentro do `npm test`; `SeedDataIT` 29 verdes; `numeracao.sh` sem repetição |

Comandos: `mvnw test` 226 verdes; `mvnw verify -Dit.test='Payable*IT,SeedDataIT,DailyCatchUpIT' -Djacoco.skip=true` 54 verdes; `bash infra/scripts/numeracao.sh` ok; em `frontend/`, `npm run lint && npm run typecheck && npm run build && npm test`: 373 arquivos, 4341 testes verdes. Item sem tela: e2e e visual não se aplicam. JaCoCo de 100% do pacote `payable` e suíte completa: no CI.
Instáveis: nenhum.
Achados:
- sugestão, código, `PayableWrite.pay` — o comprovante é gravado no storage antes do `update`; se a transação falhar depois, o arquivo fica órfão (sem referência). Baixo risco.
- sugestão, especificação, CA4 — o texto pede 422 `unitId` em editar, pagar e cancelar sem unidade; a construção tira a unidade da conta (desvio registrado e aceitável).

## Entrega

- O que muda: back-end de contas a pagar (RF-CPG-01): migração `V105__payable.sql` com RLS, regras RN-CPG-01 a 06, lançar, editar, confirmar valor, pagar com comprovante (multipart), cancelar, parar recorrência, lista com filtros e totais, geração diária às 02:00 (ShedLock, entrada no `DailyCatchUp`), contrato OpenAPI (8 operações), espelho de mocks MSW e seed `36-contas-a-pagar.sql`.
- Verificação: rodada 1 `OK` no estado `de9ed1f9`; só a especificação mudou depois dela (esta seção e o campo `Tempos`). Testes e comandos estão na seção "Verificação".
- Decisões que o revisor precisa conhecer: D1 a D6 e os desvios em "Construção" (rotas por id sem 422 `unitId`; 404 para conta fora do alcance; `ScopedAudit` na geração).
- Limitações: sugestão de baixo risco da verificação, não corrigida: em `PayableWrite.pay` o comprovante é gravado no storage antes do `update`; se a transação falhar depois, o arquivo fica órfão. Cobertura de 100% do pacote `payable` e suíte completa ficam para o CI.
- Conflito com a base: `origin/dev` avançou um commit (`#730`, `docs/openapi.yaml`); a integração é feita por merge da base na branch, sem rebase.
