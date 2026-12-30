# 1279 — Cobrança avulsa para vários alunos ou uma turma, e pagamento em grupo

Origem: issue #1279 (decisão do dono de 29/12/2026). Branch: `item/1279-cobranca-e-pagamento-em-grupo`.

**Depende do PR #1298** (#1267, pagamento em Somente leitura), mesclado nesta branch: o pagamento em grupo entra na mesma lista de exceções. **As regras novas (RN-COB-11, RF-COB-04, RF-COB-07, RNF-63) estão no PR #1262** (`fa27561a`); este item não edita `docs/especificacao/`.

## 1. Objetivo

Criar a cobrança avulsa de uma vez para vários alunos marcados ou para uma turma, e registrar de uma vez o pagamento de várias cobranças marcadas, tudo ou nada e sem duplicar ao reenviar.

Fora do escopo: pagamento em grupo na tela de Atrasos (D9); mudança nas ações individuais, na geração mensal e na primeira cobrança.

## 2. Requisitos

- R1 (RN-COB-11): uma cobrança avulsa por aluno, mesmo valor, vencimento e descrição; até 100 marcados ou 200 de uma turma; a tela mostra a lista, a quantidade e o total e deixa tirar alguém.
- R2 (RF-COB-04, RN-COB-12): várias cobranças pagas com o mesmo meio e a mesma data, cada uma com o próprio recibo; a tela mostra a lista e o total antes.
- R3 (RNF-13): tudo ou nada; a resposta diz todas as falhas, sem nome de aluno fora do alcance.
- R4 (RNF-12): reenviar o mesmo pedido não cria nem paga de novo.
- R5 (RNF-63, RN-ASS-28): mesma regra, permissão e auditoria da ação individual; em Somente leitura, o pagamento passa e a criação não.

## 3. Critérios de aceite

- CA1 (R1): vários e turma criam uma cobrança por aluno, com o pagador certo, sem mexer na mensalidade.
- CA2 (R3): um problema no meio da lista não grava nada (nem cobrança, nem pagamento, nem recibo, nem auditoria, nem pedido).
- CA3 (R4): mesmo pedido em sequência e em paralelo dá um efeito só; corpo diferente com o mesmo id é 409.
- CA4 (R5): Professor, Aluno e Responsável 403; sem sessão 401; outra unidade e outra academia 404.
- CA5 (R2): um pagamento e um recibo por cobrança, com a sequência de cada unidade; os recibos vão para a fila de e-mail.
- CA6 (R1, R2): telas com os quatro estados, a partir de 360 px, axe nos dois temas, dentro da moldura.

## 4. Plano técnico

- `POST /api/v1/charges/one-off` e `POST /api/v1/charges/payments`, com `requestId` obrigatório. Tabela `batch_request` (V156): chave por organização, hash do corpo e resultado.
- Travas: `batch_request`, alunos por id, cobranças por id, contador de recibo na ordem das unidades.
- O pagamento chama `Payments.settle` uma vez por cobrança, numa transação só; os e-mails entram na fila do `EmailRetryJob`.
- Turma: alunos Ativos na turma (principal ou outro horário); o servidor confere cada um de novo.

## 5. Tarefas

- [x] T1 Base: V156, `BatchRequests`, `BatchIds` com limite, `BatchRequestsIT` (compila; não rodou local, fica para o CI).
- [x] T2 Criação em grupo no servidor (`createBatch`, rota, OpenAPI), `OneOffBatchIT` e `OneOffBatchIsolationIT` (compila; não rodou local, fica para o CI).
- [x] T3 Pagamento em grupo no servidor (`registerBatch`, fila de e-mail, Somente leitura, OpenAPI), `PaymentBatchIT`, `PaymentBatchIsolationIT`, casos novos no `PaymentLockOrderIT`, `ReadOnlyPaymentsIT` e testes do filtro (compila; não rodou local, fica para o CI).
- [ ] T4 MSW e funções do front.
- [ ] T5 Tela de criação e barra de Alunos.
- [ ] T6 Tela de pagamento e barra de Cobranças.
- [ ] T7 e2e, casos visuais e referências.

## 6. Decisões

Aprovadas pelo usuário (todas as recomendações do plano):

- D1: vários alunos se escolhem marcando em Alunos; a turma, na janela Nova cobrança.
- D2: repetição por tabela `batch_request`, e não por id derivado.
- D3: bloqueados não entram na turma; a janela avisa.
- D4: quem saiu da turma antes da confirmação derruba o lote, com o nome; quem entrou depois não é cobrado.
- D5: o erro mostra todas as falhas.
- D6: os e-mails do lote vão para a fila; a tela diz "serão enviados".
- D7: um e-mail por recibo.
- D8: um aviso no sino por cobrança.
- D9: pagamento em grupo só em Cobranças.
- D10: o pagamento pode misturar unidades.
- D11: valor mudado no lote é 409, com o nome.
