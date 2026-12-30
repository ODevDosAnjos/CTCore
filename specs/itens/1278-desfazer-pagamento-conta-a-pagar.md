# 1278 — Contas a pagar: desfazer um pagamento registrado errado

Origem: issue #1278 (RN-CPG-07, RF-CPG-01 e RF-CPG-02; `docs/especificacao/23-contas-a-pagar.md`, texto do PR #1262). Branch: `item/1278-desfazer-pagamento-conta-a-pagar`.

Tempos: especificar 0 (plano aprovado) · construir 25 · verificar 52 (quase tudo na fila da trava)

**Depende do PR #1262.** A RN-CPG-07 só existe lá; este item não edita `docs/especificacao` (ver "Pendências").

## 1. Objetivo

A conta paga por engano volta para "A pagar" ou "Vencida", com motivo, sem perder o pagamento: valor, data, meio, comprovante, autor e hora ficam no histórico da conta, com quem desfez e quando.

Fora do escopo: prazo ou bloqueio de mês passado para desfazer; desfazer em grupo (#1280); o atalho da auditoria abrir a conta (#1296); qualquer mudança em `PayableSummaries` ou na descrição de `/payables/summary` (#1265).

## 2. Requisitos

- R1 (RN-CPG-07): desfazer devolve a conta paga para "A pagar" ou "Vencida", pelo vencimento na data da unidade, com motivo da lista (paguei a conta errada, valor errado, data ou meio errado, outro).
- R2 (RN-CPG-07): o pagamento desfeito, com o comprovante, fica no histórico, riscado, com quem desfez e quando.
- R3 (RN-CPG-07): o Resumo do mês da data do pagamento deixa de contá-lo.
- R4 (RN-CPG-07): na recorrente, a conta do mês seguinte fica como está; desfazer e pagar de novo não cria outra.
- R5 (RN-CPG-07, RN-CPG-01): quem pode pagar pode desfazer; Professor, Aluno e Responsável recebem 403; outra organização ou unidade fora do alcance, 404.
- R6 (RN-CPG-06, RNF-46): a ação vai para a auditoria, sem a chave do arquivo.
- R7: dois cliques, ou pagamento refeito por outra pessoa enquanto a janela estava aberta, dão 409 sem gravar nada.

## 3. Critérios de aceite

- CA1 (R1): conta paga com vencimento anterior a hoje (data da unidade) volta `OVERDUE`; hoje ou depois, `PAYABLE`; os campos do pagamento ficam vazios.
- CA2 (R1): motivo ausente, fora da lista ou "Outro" sem texto: 422, nada muda.
- CA3 (R2): depois de desfazer, `GET /payables/{id}` traz o pagamento com valor, data, meio, quem registrou, quando, motivo, quem desfez e quando; o comprovante abre o arquivo original; vários desfeitos saem do mais novo para o mais antigo.
- CA4 (R3): o Resumo do mês do pagamento perde o valor e a categoria, e a conta volta em "A pagar até o fim do mês".
- CA5 (R4): fixa, variável e remuneração de professor não ganham conta repetida.
- CA6 (R5): permissões e isolamento, inclusive RLS e sem `UPDATE` nem `DELETE` na tabela do histórico.
- CA7 (R7): conta em aberto, cancelada, já desfeita ou com `paidAt` diferente do visto: 409 `PAYABLE_PAYMENT_CHANGED`, também com pedidos simultâneos.
- CA8 (R6): um registro `payable.payment_undone` por desfazer.
- CA9 (R2): a gaveta do histórico abre dentro da moldura, funciona a 360 px e passa no axe nos dois temas; fechar volta à lista com os filtros.
- CA10: em Somente leitura, desfazer é recusado e o histórico continua legível.

## 4. Plano técnico

Plano aprovado antes da construção (P1 a P5 e T1 a T4 nas "Decisões"). Resumo: tabela `payable_undone_payment` (`V151`), só inserção e leitura para o papel da aplicação, com RLS forçada; o pagamento que vale continua em `payable`. `POST /payables/{id}/undo-payment` trava a conta (`for update`), compara o `paidAt`, copia o pagamento e limpa a conta na mesma transação. `GET /payables/{id}` passa a devolver `undonePayments`. No front, "Desfazer Pagamento" e "Ver Histórico" no "⋯", a janela e a gaveta `/contas-a-pagar/:id`.

Telas que este item pode mudar: Contas a Pagar (menu "⋯" e a coluna de ações em "Todas as unidades"), janela "Desfazer Pagamento" (`contas-a-pagar-desfazer`, caso novo) e gaveta do histórico (`contas-a-pagar-historico`, caso novo). O Resumo do mês muda só nos números.

## 5. Tarefas

- [x] T1: migração, rota, detalhe com o histórico, motivos, erro e OpenAPI — CA1 a CA8, CA10.
- [x] T2: janela, gaveta, menu, rota, textos e MSW — CA3, CA7, CA9.
- [x] T3: testes do servidor e do front, e2e e os dois casos visuais (o e2e foi escrito e não rodou local; fica para o CI).

## 6. Decisões

- P1: o histórico é uma gaveta com endereço próprio, aberta por "Ver Histórico" (RNF-59, regra 3 de rotas).
- P2: em "Todas as unidades" o menu "⋯" aparece só com "Ver Histórico" (consulta, RN-ORG-08); a coluna de ações passa a existir ali.
- P3: não há prazo para desfazer nem bloqueio de mês passado; o número de um mês passado muda.
- P4: "Desfazer Pagamento" não é destrutiva: nada se perde.
- P5: o atalho da auditoria continua abrindo a lista (anotar na #1296).
- T1: o pagamento visto é identificado pelo `paidAt`, texto com microssegundos que a tela devolve como recebeu.
- T2: o histórico vai no `GET /payables/{id}`, sem rota própria.
- T3: um só código de erro, `PAYABLE_PAYMENT_CHANGED`.
- T4: o seed não muda (mudar `infra/seed/*.sql` faz o staging recriar o banco). Desvio da RF-CPG-01, que cita o seed: o mock e os testes cobrem o caso.
- No 409 a janela fica aberta com a mensagem e a lista recarrega por trás.

## Construção

- Migração `V151__payable_undone_payment.sql` (a maior da `origin/dev` 3b340873 é a V150); `bash infra/scripts/numeracao.sh` → passou.
- Servidor: `payable/{PayableWrite,Payables,PayableController}.java`, `reason/Reasons.java`, `api/error/ErrorCode.java`, `messages.properties`, `docs/openapi.yaml`; testes `PayableUndoPaymentIT` (novo), `PayableIsolationIT`, `PayableSummaryIT`, `PayableListIT`, `PayableGenerationJobIT` e `TeacherPayIT`.
- Front: `features/payables/{UndoPaymentDialog,PayablePanel}.tsx` (novos) com os testes, `PayablesPage.tsx`, `payableFormat.ts` (recebeu o `TONE_STATUS`, que a gaveta também usa), `types.ts`, `usePayables.ts`, `routes.ts`, `App.tsx`, `features/reasons/reasons.ts`, `i18n/pt-BR.json`, `mocks/payables.ts`, `fumaca/telas.fumaca.ts`, `e2e/contas-a-pagar.spec.ts`, `visual/casos.ts`.
- `npm run lint` e `npm run typecheck` (depois da última edição) → passaram.

## Verificação

A regressão local parou no meio por decisão do dono: os testes ficam para o CI do PR.

Rodou local:

| Comando | Resultado |
|---|---|
| `mvnw verify -Dit.test=Payable*IT,TeacherPayIT,OrganizationScopeCatalogIT -Djacoco.skip=true` (Maven em container) | 62 testes, 0 falhas |
| `mvnw test` | 383 testes, 0 falhas |
| `PayableUndoPaymentIT` sem a conferência do `paidAt` (mutação, depois desfeita) | falharam `onlyThePaymentSeen` e `paidAgainWhileWaiting`, como deviam |
| `vitest run src/features/payables src/mocks/payables.msw.test.ts src/components/errors visual/casos.test.ts` | 425 passaram e 1 falhou: o caso de desfazer de `payables.msw.test.ts` pegava a conta paga por outro teste |
| `npm run test:estrutura` | 54 arquivos, 1063 testes, todos passaram |
| `test:visual:docker -- --update-snapshots -g "contas-a-pagar-(desfazer\|historico)"` | 8 imagens novas, conferidas uma a uma |

A falha do `payables.msw.test.ts` foi corrigida (a conta agora é escolhida pelo nome); **a correção não rodou local; fica para o CI**.

Não rodou local; fica para o CI: `npm run build`, e2e `contas-a-pagar.spec.ts` (os dois casos novos nunca rodaram), conferência visual dos demais casos de contas a pagar, `test:cov`, JaCoCo (100% no pacote `payable`) e a mutação sem o `for update` (a prova de que os testes de concorrência falham sem a trava).

Referências visuais: `contas-a-pagar-desfazer` (4) e `contas-a-pagar-historico` (4), novas. Nenhuma existente foi regerada.

## Pendências

Depois do merge do PR #1262, em `docs/especificacao/23-contas-a-pagar.md`:

- em "Dados", depois de "Cancelamento": `- **Pagamento desfeito:** o valor, a data, o meio, o comprovante, quem registrou e quando (como eram), o motivo, quem desfez e quando. Só se acrescenta; nada é alterado nem apagado.`
- na RF-CPG-02, no menu "⋯": `Pagar, Desfazer pagamento (na paga), Confirmar valor (variável), Editar, Ver histórico, Parar recorrência e Cancelar, a destrutiva por último. "Ver histórico" abre a conta numa gaveta, com o pagamento que vale, os desfeitos (riscados) e o cancelamento; em "Todas as unidades" é a única ação do menu.`

Fora do escopo, só registrado:

- Editar uma conta que já tem sucessora para um vencimento depois do dela faz a recorrência parar em silêncio (`RecurringPayables`, `on conflict do nothing`) e, em `TeacherPay`, viola o índice único `payable_successor`. Já acontece com conta vencida em aberto; anotar na #1296.
- Remuneração de professor inativo: a conta desfeita pode ser paga ou cancelada, mas não editada.
- Mudar a remuneração do professor passa a mudar a conta desfeita, em aberto e não vencida (RN-PRO-10).
- A URL do comprovante vale 5 minutos; gaveta aberta por mais tempo pode ter link vencido.
- Desfazer muda o Resumo do mês passado; a devolução da #1265 não muda o mês de origem.
