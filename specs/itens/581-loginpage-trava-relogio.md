# 581 — Teste instável: LoginPage 'trava com horário (#445)' falha na suíte completa

Origem: issue #581 (a #563 foi juntada nela). Branch: `item/581-loginpage-trava-relogio`.
Tempos: especificar 3 · construir 4 · verificar 11 (regressão 8) · entregar 1

## 1. Objetivo

Confirmar e registrar que o caso "CA4 e CA5" da trava de login em `frontend/src/features/auth/LoginPage.test.tsx` não depende mais da velocidade da máquina, e fechar a issue. A causa (`retryAt = Date.now() + 1500`) já foi corrigida pela #519 (commit `d4730dda`, 19/11/2026), depois da abertura desta issue (15/11/2026): hoje a folga é de 60 s e o fim da trava é disparado pelo próprio teste.

Fora do escopo: mudar a regra do login (#445) ou o código do produto; migrar os testes antigos para relógio fixo (#693).

## 2. Requisitos

- R1: o horário da trava usado no teste tem folga grande (ou relógio simulado), e o fim da trava não depende do tempo real.
- R2: o teste passa em execuções repetidas, sozinho e na suíte completa.

## 3. Critérios de aceite

- CA1 (R1): em `LoginPage.test.tsx`, todo `retryAt` válido fica pelo menos 60 s no futuro, acima do `testTimeout` de 20 s do `frontend/vite.config.ts`, e o fim da trava é chamado pelo teste (`act(() => release())`), sem espera real.
- CA2 (R2): `npx vitest run src/features/auth/LoginPage.test.tsx`, três vezes seguidas, sem falha.
- CA3 (R2): três execuções do CI na `dev` posteriores à `d4730dda` em que o passo de `test:cov` do front-end rodou e passou, com os links neste arquivo.

## 4. Plano técnico

- Nenhum arquivo de código, teste ou configuração muda. O item entrega só este arquivo, com as provas, e o PR que fecha a issue.
- Front-end, back-end, dados e API: não mudam. Telas que este item pode mudar: nenhuma.
- Se CA1, CA2 ou CA3 não se confirmar, a especificação volta por `--ajustar`.
- Risco: a suíte completa não roda local (decisão do dono, 22/12/2026); a prova dela é do CI.

## 5. Tarefas

- [x] T1: conferir no teste a folga do `retryAt` e o disparo do fim da trava — cobre CA1 — prova: `git grep -nE "retryAt|testTimeout|release\(\)" -- frontend/src/features/auth/LoginPage.test.tsx frontend/vite.config.ts`
- [x] T2: rodar o arquivo do teste três vezes, de dentro de `frontend/` — cobre CA2 — prova: `npx vitest run src/features/auth/LoginPage.test.tsx`
- [x] T3: registrar três execuções verdes do CI na `dev` com `test:cov` — cobre CA3 — prova: `gh run list --workflow ci.yml --branch dev --status success` e `gh run view <id> --json jobs`

## 6. Decisões

- D1: sem mudança de código. A folga de 60 s da #519 atende ao "Pronto quando" ("relógio simulado (ou folga grande)"). Alternativa: passar para `vi.setSystemTime`, descartada porque a migração dos testes antigos para relógio fixo é a #693.
- D2 (critério de aceite): "a suíte completa passa 3 vezes seguidas" é provado por três execuções do CI na `dev`, porque a suíte inteira do front não roda mais local (AGENTS.md, decisão do dono de 22/12/2026). Alternativa: rodar local, contrariando a regra.

## Construção

- T1: nenhum arquivo alterado. `git grep` em `LoginPage.test.tsx` e `vite.config.ts`: o único `retryAt` válido é `Date.now() + 60_000` (linha 274), o fim da trava é `act(() => release())` (linha 284) e `testTimeout` é 20000. O teste ainda lê `Date.now()` (a migração para relógio fixo é da #693). CA1 confere.
- T2: nenhum arquivo alterado. `npx vitest run src/features/auth/LoginPage.test.tsx`, três vezes seguidas: 22 de 22 testes passaram em cada uma. CA2 confere.
- T3: nenhum arquivo alterado. Três execuções do CI com o passo `npm run test:cov` do job `frontend` concluído com sucesso, todas sobre commits da `dev` posteriores à `d4730dda` (evento `pull_request` com head `dev`, o PR de `dev` para `main`). CA3 confere.
  - `98e1f54d`: https://github.com/ODevDosAnjos/CTCore/actions/runs/51447176523
  - `b869ff44`: https://github.com/ODevDosAnjos/CTCore/actions/runs/51442744421
  - `acfa26aa`: https://github.com/ODevDosAnjos/CTCore/actions/runs/51436043380
- Regressão: a construção não a roda (AGENTS.md). `npm run lint` e `npm run typecheck` sem erro. Sem código alterado, não há `*IT` nem outro teste do item; a suíte inteira é do CI.
- Desvios: nenhum. Arquivos contáveis (código, testes e i18n): 0.

## Verificação

### Rodada 1 — OK — faa49721314725f0e14cbb1b5459735f3851f0e2

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `LoginPage.test.tsx`: os dois `retryAt` válidos (linhas 274 e 306) são `Date.now() + 60_000`; `testTimeout` é 20000; o único teste que espera o fim da trava o dispara com `act(() => release())` (linha 284). O da linha 306 (axe) não espera o fim. |
| CA2 | PASSOU | `npx vitest run src/features/auth/LoginPage.test.tsx` três vezes: 22/22 em cada. |
| CA3 | PASSOU | `gh run view` das execuções 51447176523, 51442744421 e 51436043380: `success`, passo `npm run test:cov` do job `frontend` com `success`; os três commits (`98e1f54d`, `b869ff44`, `acfa26aa`) descendem da `d4730dda`. São execuções de PR com head `dev`. |

Comandos (em `frontend/`): `npm run lint`, `npm run typecheck`, `npm run build` sem erro; `npm run test:estrutura` 957/957; testes do item 22/22 (três vezes). `vitest related`, back-end, e2e e visual não se aplicam: o diff é só este arquivo.

Especificação x issue: R1 e R2 cobrem o "Pronto quando"; a troca de "suíte completa 3 vezes" pelo CI está em D2 e no comentário `Decisão do agente:` da issue.

Achados obrigatórios: nenhum.

Sugestões: (1) em "Construção", T1 diz que o único `retryAt` válido é o da linha 274, mas há outro igual na linha 306. A branch está 1 commit atrás de `origin/dev` (`e094c2ac`, #1072), que não toca o item.

Resultado: OK.

## Entrega

- O que muda: nada no produto, nos testes nem na configuração; o item entrega só este arquivo, com a prova de que a instabilidade já foi corrigida pela #519 (`d4730dda`): o `retryAt` do teste fica 60 s no futuro e o fim da trava é disparado pelo próprio teste.
- Verificação (rodada 1, OK): `LoginPage.test.tsx` 22/22 três vezes; `lint`, `typecheck`, `build` e `test:estrutura` sem falha; três execuções verdes do CI com `test:cov` sobre commits da `dev` posteriores à correção (links em "Construção").
- Decisões: sem mudança de código (a migração para relógio fixo é da #693); "suíte completa 3 vezes" é provado pelo CI, porque a suíte inteira do front não roda mais local.
- Limitações: o teste ainda lê `Date.now()` (#693). Telas e referências visuais: nenhuma.

Closes #581
