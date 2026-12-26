# 1054 — Teste instável: e2e duas-etapas mede a rolagem a 360 px antes de o layout assentar

Origem: issue #1054. Branch: `item/1054-e2e-duas-etapas-rolagem-360`.
Tempos: especificar 6 · construir 5 · verificar 10 (regressão 8) · entregar 3

## 1. Objetivo

Acabar com a falha intermitente da conferência de rolagem lateral a 360 px em `duas-etapas.spec.ts`, corrigindo o teste.

Fora do escopo: mudar a tela "Minha Conta", o `useBelowSm`, a moldura ou a configuração do Playwright; outros specs que medem rolagem.

## 2. Requisitos

- R1: a primeira medição de rolagem lateral só acontece depois que a aba Segurança trocou para o layout de celular.
- R2: a regra continua a mesma: nada de rolagem lateral a 360 px, sem tolerância, tempo limite maior, nova tentativa extra ou espera fixa.

## 3. Critérios de aceite

- CA1 (R1): depois de `setViewportSize({ width: 360, ... })`, o spec espera as listas "Sessões Ativas" e "Atividade Recente" (que só existem no layout estreito) ficarem visíveis antes de medir.
- CA2 (R2): as duas asserções `noScroll() <= 0` continuam como estão, uma medição cada, e o spec inteiro passa em 10 repetições seguidas (`--repeat-each=10`).

## 4. Plano técnico

- **Causa (reproduzida em 23/12/2026):** `SessionsSection` e `RecentActivity` trocam tabela por lista pelo `useBelowSm` (`matchMedia` + estado do React), e não por CSS. Logo depois do `setViewportSize(360)` o React ainda não recebeu o aviso, e as tabelas do desktop continuam na tela. Sonda temporária com o aviso de `matchMedia` atrasado em 400 ms: 264 px de sobra na medição imediata, com a tabela de sessões (borda direita em 444 px) entre os elementos largos; 500 ms depois, 0 px e nenhuma tabela. Os valores batem com os da issue (240, 264 e 276 px).
- **Mudança:** em `frontend/e2e/duas-etapas.spec.ts`, entre o `setViewportSize` e a primeira medição, `await expect(main.getByRole("list", { name: "Sessões Ativas" })).toBeVisible();` e o mesmo para "Atividade Recente", com comentário curto (escrever "issue 1054", sem `#`).
- Dados, API, interface, segurança, textos: não mudam. A tela assenta sem rolagem; a sobra dura só até o React redesenhar.
- **Telas que este item pode mudar:** nenhuma. Sem referências visuais.
- **Paralelo:** só `módulo: técnica`; o único arquivo é o spec acima.
- **Risco:** se os nomes das listas mudarem, o teste falha de forma clara.

## 5. Tarefas

- [x] T1: esperar o layout de celular no spec — cobre CA1, CA2 — prova: `cd frontend && npm run lint && npm run typecheck && npm run e2e:full -- e2e/duas-etapas.spec.ts --repeat-each=10`

## 6. Decisões

- D1: corrigir só o teste. A sobra existe por um quadro durante a troca de largura, que uma pessoa não percebe; trocar o `useBelowSm` por CSS mudaria componentes por causa de um teste.
- D2: esperar as listas do layout estreito e medir uma vez, em vez do `expect.poll` sugerido na issue: o `poll` aceitaria qualquer instante sem sobra, e a espera pelo layout mantém a asserção exatamente como é.

## 7. Construção

- T1: `frontend/e2e/duas-etapas.spec.ts` espera as listas "Sessões Ativas" e "Atividade Recente" antes da primeira medição; as duas asserções de rolagem ficaram como estavam. Prova: `npm run lint` e `npm run typecheck` sem erro; `npm run e2e:full -- e2e/duas-etapas.spec.ts --repeat-each=10` → 30 passaram em 1,2 min.
- Regressão: a construção não roda a regressão (AGENTS.md); só o que está acima. Sem desvios.

## 8. Verificação

### Rodada 1 — OK — ba9f4e74d32f51abb35f13ca6d11715a11f453ed

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | O spec espera as duas listas entre o `setViewportSize(360)` e a primeira medição. `SessionsSection.tsx` e `RecentActivity.tsx` só rendem `ul` com esses nomes quando `useBelowSm` é verdadeiro. |
| CA2 | PASSOU | As duas asserções `noScroll() <= 0` não mudaram (diff só acrescenta 3 linhas); `--repeat-each=10`: 30 passaram, o caso a 360 px 10 vezes. |

Comandos (em `frontend/`): `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:estrutura` sem erro; `npm run e2e:full -- e2e/duas-etapas.spec.ts --repeat-each=10` → 30 passaram em 1,1 min (vez na fila após 97 s). `vitest related` não se aplica (só mudou spec do Playwright); sem tela mudada, sem visual; back-end não tocado.

Especificação confere com a issue (10 vezes seguidas, sem afrouxar a regra). Achados obrigatórios: nenhum. Sugestões: nenhuma.

## 9. Entrega

- **O que muda:** `frontend/e2e/duas-etapas.spec.ts` espera as listas do layout estreito ("Sessões Ativas" e "Atividade Recente") antes de medir a rolagem lateral a 360 px. Só teste; a regra (sem rolagem, sem tolerância) não muda. Nenhuma tela nem referência visual.
- **Causa:** a troca de tabela por lista é feita pelo React (`useBelowSm`); a medição logo após o `setViewportSize` ainda via as tabelas do desktop.
- **Verificação:** rodada 1 OK; `lint`, `typecheck`, `build`, `test:estrutura` e o spec com `--repeat-each=10` (30 passaram).
- **Decisões:** corrigir só o teste, esperando o layout em vez de `expect.poll` (D1 e D2).
- **Limitações:** nenhuma.
