# 1267 — Assinatura em Somente leitura: permitir registrar pagamento e conferir comprovante

Origem: issue #1267 (decisão do dono de 29/12/2026). Branch: `item/1267-pagamento-em-somente-leitura`.
Tempos: construir 20 · verificar 60 (regressão 55, a maior parte à espera da trava da máquina)

**Depende do PR #1262** (especificação, commit `fa27561a`): a RN-ASS-28, o novo texto da faixa e a RF-ASS-05 revista só existem lá. Este item não edita `docs/especificacao/`. O #1262 deve entrar na `dev` antes deste item.

## 1. Objetivo

Com a assinatura em Somente leitura, a gestão registra pagamento de aluno e confirma ou recusa comprovante. Todo o resto continua recusado.

Fora do escopo: "Marcar como Resolvido" do pagamento em duplicidade ou sem baixa (D1); travar "Cancelar", "Renegociar" e "Estornar" nos menus, que hoje parecem ativos e só travam o envio (D2); qualquer rota nova, migração, seed ou mudança de permissão e de auditoria.

Telas que este item pode mudar: a faixa de Somente leitura (toda tela da gestão nessa situação); Cobranças › Em conferência; ficha do aluno › Financeiro; janela Registrar Pagamento.

## 2. Requisitos

- R1 (RN-ASS-28): em Somente leitura, a API aceita da gestão `POST /api/v1/charges/{id}/payments`, `POST /api/v1/payment-proofs/{id}/confirm` e `POST /api/v1/payment-proofs/{id}/refuse`, e nenhuma outra escrita que já não aceitasse.
- R2 (RN-ASS-28): Suspensa, Cancelada e Encerrada continuam recusando tudo, inclusive essas três.
- R3 (RF-ASS-05): os botões de registrar pagamento e de conferir comprovante ficam ativos nas telas; o somente consulta do suporte continua valendo.
- R4: a faixa diz "Você consulta, exporta e registra pagamentos; o resto volta quando a fatura for paga."

## 3. Critérios de aceite

- CA1 (R1): as três rotas passam para Coordenador e Administrador, com o efeito e a auditoria de sempre.
- CA2 (R1): varrendo todas as rotas da aplicação, as escritas que passam em Somente leitura são exatamente a lista literal (as três mais as isentas de antes); as outras respondem `SUBSCRIPTION_READ_ONLY`. Método, caminho ou id diferentes dos exatos são recusados.
- CA3 (R2): em Suspensa, Cancelada e Encerrada as três respondem `SUBSCRIPTION_SUSPENDED` e nada muda.
- CA4 (R1): outra organização e unidade fora do alcance recebem 404; Professor, Aluno e Responsável, 403.
- CA5 (R3): janela Registrar Pagamento, Em conferência e ficha do aluno com os botões ativos; "Nova cobrança" segue travada; suporte sem liberação segue travado.
- CA6 (R3): na ficha, "Recibo" e "Abrir" também ficam ativos (D3).
- CA7 (R4): texto da faixa.
- CA8: OpenAPI e MSW dizem o mesmo que o servidor.

## 4. Plano técnico

- Servidor: `SubscriptionGuardFilter.decide` ganha `&& !paymentWrite(method, path)` na linha de `blocksWrites()`, depois de `blocksAll()`. `paymentWrite` só aceita `POST` e o caminho inteiro (`matches()`) com id em formato de UUID, sobre o caminho cru. As rotas **não** entram em `exempt()`, que as abriria em Suspensa.
- Front: `ReadOnlyFree` (já existia) em volta da `RegisterPaymentDialog` (cobre os quatro pontos que a abrem), de `PaymentProofsPage` e do botão de ação da ficha, que passa a `writes={key === "pay"}`. Componente base não muda.
- Texto: `subscription` › faixa de Somente leitura em `pt-BR.json`.
- MSW: conjunto exato de método e rota em `handlers.ts`; a expressão de prefixos livres não muda.
- Contrato: uma frase na descrição das três rotas em `docs/openapi.yaml`.

## 5. Tarefas

- [x] T1 Barreira do servidor, com testes (filtro, varredura de rotas, IT das três rotas, suporte). CA1 a CA4.
- [x] T2 Telas, texto, MSW e contrato, com testes. CA5 a CA8.

## 6. Decisões

Aprovadas pelo usuário (todas as recomendações do plano):

- D1: "Marcar como Resolvido" continua recusado: a regra lista só três ações. Efeito: a baixa pode ser feita, mas o caso fica aberto até a fatura ser paga.
- D2: "Cancelar", "Renegociar" e "Estornar" continuam como estão nos menus (o envio é travado e o servidor recusa). Anotar no follow-up #1296.
- D3: "Recibo" e "Abrir" liberados na ficha: são consulta. Com isso também ficam ativos no somente consulta do suporte.
- D4: o suporte com liberação e motivo registra pagamento em Somente leitura, porque as escritas dele seguem a assinatura.
- T1: a liberação fica no filtro, por método e caminho exatos.
- T2: no front, `ReadOnlyFree`, sem propriedade nova no `Button`.

Efeito aceito: nas três rotas o Professor passa a receber `FORBIDDEN` em vez de `SUBSCRIPTION_READ_ONLY` (continua 403).

## Construção

- T1: `SubscriptionGuardFilter.java`; testes em `SubscriptionGuardFilterTest`, `SubscriptionGuardIT` (varredura de todas as rotas), `payment/ReadOnlyPaymentsIT` (novo) e `SupportWriteIT`.
- T2: `RegisterPaymentDialog.tsx`, `PaymentProofsPage.tsx`, `StudentFinancialTab.tsx`, `pt-BR.json`, `mocks/handlers.ts`, `docs/openapi.yaml`; testes dos arquivos tocados e um caso novo em `e2e/assinatura.spec.ts`.
- Sem mudança o teste novo falha: no servidor, o unitário das três rotas, a varredura, `SupportWriteIT` e 3 dos 4 casos do `ReadOnlyPaymentsIT` (o quarto guarda a Suspensa e passa antes e depois); no front, 8 casos do Vitest e o e2e novo (a janela abre com o envio desabilitado).

## Verificação

### Rodada 1 — OK

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ReadOnlyPaymentsIT.managementPaysAndReviews`, `SupportWriteIT.paymentInReadOnly` |
| CA2 | PASSOU | `SubscriptionGuardIT.readOnlySweepsEveryWriteRoute` (40 escritas passam, lista literal), `SubscriptionGuardFilterTest.readOnlyNearMisses`. Com a liberação ampliada para `cancel` (experiência desfeita), os dois e `ReadOnlyPaymentsIT.cancelAndRefundStayBlocked` reprovam |
| CA3 | PASSOU | `ReadOnlyPaymentsIT.withoutAccessNothingPasses`, `SubscriptionGuardFilterTest.paymentWritesStayBlocked` |
| CA4 | PASSOU | `ReadOnlyPaymentsIT.isolationAndProfiles` |
| CA5 | PASSOU | `RegisterPaymentDialog.test`, `PaymentProofsPage.test` (360 px e axe nos dois temas), `ReadOnlyContext.test`, e2e `assinatura.spec` (dentro da moldura) |
| CA6 | PASSOU | `StudentFinancialTab.test` |
| CA7 | PASSOU | `SubscriptionBanner.test` e as referências visuais |
| CA8 | PASSOU | `subscription.msw.test` e as descrições do contrato |

Comandos (o Maven roda num JDK 21 em container; a máquina não tem Java):

- `mvnw verify -Dtest=SubscriptionGuardFilterTest -Dit.test=SubscriptionGuardIT,ReadOnlyPaymentsIT,SupportWriteIT -Djacoco.skip=true`: 7 unitários e 16 ITs, 0 falhas.
- `mvnw test`: 385 testes, 0 falhas.
- `npm run lint`, `typecheck`, `build`: passaram. `npm run test:estrutura`: 1060 testes, 0 falhas.
- `npx vitest run` (assinatura, pagamentos, comprovantes, ficha, cobranças, matrícula e o MSW da assinatura): 254 de 255; o que falhou era o caso novo de Cobranças, que usava a lista filtrada por atraso (a linha paga saía e levava a janela). Sem o filtro, o arquivo dele passou (10 de 10).
- `npm run e2e:full -- assinatura.spec.ts pagamento.spec.ts comprovantes.spec.ts`: 18 passaram, com o caso novo dentro da moldura.
- Visual: regeradas `assinatura-faixa-somente-leitura` e `cobrancas-somente-leitura` (1440 e 390, claro e escuro), conferidas uma a uma: muda o texto da faixa; abaixo dela só cantos arredondados com 1 tom de diferença. Conferência sem `--update-snapshots` de `somente-leitura|cobrancas-conferencia|ficha-aluno-financeiro`: 20 de 20.
- `mvnw verify` completo, `test:cov`, e2e inteiro e a suíte visual inteira: só no CI.
