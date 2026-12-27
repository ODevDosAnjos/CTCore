# 1078 — Teste payables.msw "mês corrente por padrão" reprova no fim do mês

Origem: issue #1078 (pedido do dono). Telas que este item pode mudar: nenhuma.

## Causa
O mock cria as contas na carga do módulo, de "hoje - 18" a "hoje + 10 dias". No fim do mês as que vencem adiante caem no mês seguinte; no começo, a paga cai no anterior.

## Decisões
- No bloco do resumo, relógio fixo no dia 20 (as duas pontas ficam no mês) e módulo dos handlers recarregado depois disso. As asserções não mudam; o mock não muda.

## Prova
- `TZ=UTC npx vitest run src/mocks/payables.msw.test.ts`: sem o conserto, 1 falha (`toConfirmCount` 0); com ele, 9 de 9.
- `eslint` do arquivo e `typecheck` sem erro.
