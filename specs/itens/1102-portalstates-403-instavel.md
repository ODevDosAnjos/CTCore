# 1102 — Teste instável: PortalStates "sem permissão no 403" falha na suíte do front-end

Origem: issue #1102 (técnica, marco Manutenção · Dívida técnica, autor `ODevDosAnjos`). Branch: `item/1102-portalstates-403-instavel`.
Tempos: especificar 2 min · construir 5 min · verificar 9 min (regressão 5 min; 1 rodada) · entregar 3 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Estabilizar o caso "sem permissão no 403, sem dado da resposta" da rota `/conta?aba=meus-dados` em `PortalStates.test.tsx`, que derrubou o job `frontend` de três PRs que não tocam o Portal (#1104, #1113, #1119) e o do #1100.

Fora do escopo: código de produção e MSW compartilhado; outras rotas e outros arquivos de teste; `asyncUtilTimeout`, `testTimeout`, `retry` e `maxWorkers`.

Causa, medida nesta fase com um teste temporário (já apagado): `/conta` monta a página "Minha conta", que sempre pede `/auth/sessions` e `/auth/activity`. O `setup` do teste simula a sessão, mas não essas duas rotas, e o MSW padrão responde 401 (sem sessão). O 401 faz `useAccountList` reler a sessão, a tela volta a "Carregando…", a árvore é remontada, as buscas se repetem e o ciclo não para. O título "sem permissão" existe só por alguns milissegundos a cada volta: o `findByRole` o acha e, sob carga, ele já saiu do documento no `toBeInTheDocument` (erro do CI: `element could not be found in the document`, em cerca de 170 ms). Com as duas rotas simuladas, o título fica no documento e a sessão é pedida uma vez só. O `PortalShell.test.tsx` já registra o mesmo laço em comentário.

## 2. Requisitos

- R1: no `setup` de `PortalStates.test.tsx`, `/auth/sessions` e `/auth/activity` respondem 200, sem releitura da sessão em laço (D1).
- R2: o arquivo passa em execuções repetidas, sem perder asserção e sem retry, tempo maior ou espera fixa (D1, D2).

## 3. Critérios de aceite

- CA1 (R1): dado a rota `/conta?aba=meus-dados` com 403 em `/portal/info`, quando a tela mostra "sem permissão", então o título continua no documento 300 ms depois e `/auth/session` foi pedida uma única vez. Conferência com teste temporário, fora do diff.
- CA2 (R2): dado o arquivo corrigido, quando roda 10 vezes seguidas, então passa nas 10, e o diff não traz `retry`, `testTimeout`, `maxWorkers`, `timeout` nem `setTimeout` novos e não remove asserção.

"Passa de forma estável na suíte completa" fecha no job `frontend` do CI do PR (D2).

## 4. Plano técnico

- Dados, API, segurança: não mudam. Interface: não muda. Telas que este item pode mudar: nenhuma.
- Arquivo (visto): `frontend/src/features/portal/PortalStates.test.tsx`, função `setup`. Acrescentar em `server.use` `http.get("/api/v1/auth/sessions", () => HttpResponse.json([]))` e o mesmo para `/api/v1/auth/activity`, com um comentário curto do motivo (sem isto o 401 relê a sessão sem parar).
- Reuso: o mesmo handler que `PortalShell.test.tsx` e `MyDataTab.test.tsx` já usam.
- Riscos: haver outra causa sob carga; aí a falha volta e a evidência vai para a issue de instabilidade (`AGENTS.md`, Autonomia 2).

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: acrescentar os dois handlers no `setup` e conferir com um teste temporário que o título fica e a sessão é pedida uma vez — cobre CA1 — prova: `cd frontend && npx vitest run src/features/portal/PortalStates.test.tsx`
- [x] T2: rodar o arquivo 10 vezes, `lint` e `typecheck` — cobre CA2 — prova: `cd frontend && for i in $(seq 10); do npx vitest run src/features/portal/PortalStates.test.tsx || break; done && npm run lint && npm run typecheck`

## 6. Decisões

- D1: corrige-se o cenário do teste (rotas que faltavam), não o tempo de espera. Alternativas descartadas: `waitFor` em volta da asserção, que esconderia o laço; mudar `useAccountList`, porque em uso real o 401 nas sessões vem junto do 401 em `/auth/session` e leva ao login.
- D2: a suíte inteira não roda local (`AGENTS.md`, 22/12/2026); a estabilidade nela é provada pelo CI do PR, e o que só o CI prova fica "NÃO CONFERIDO", sem impedir o `OK` (Autonomia 2).

## Construção

- T1 — arquivos: `frontend/src/features/portal/PortalStates.test.tsx` (os dois handlers e o comentário) — prova: teste temporário (apagado) → antes da correção falhou (`/auth/session` pedida 7 vezes, título fora do documento 300 ms depois); com a correção passou (1 pedido, título no documento).
- T2 — prova: `npx vitest run src/features/portal/PortalStates.test.tsx` 10 vezes → 10/10, 30 testes em cada; `npm run lint` e `npm run typecheck` → sem erro. Diff: só 3 linhas acrescentadas, sem retry, tempo maior nem asserção removida.
Testes do item: os acima, todos verdes. Suíte inteira do front: só no CI (D2).
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 7580eac4fe3f263cadb5b79ea6de09dbc249c16c

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | teste temporário (apagado): com a correção passou (título no documento 300 ms depois, 1 pedido de `/auth/session`); sem os dois handlers falhou (7 pedidos, título fora do documento) |
| CA2 | PASSOU | `npx vitest run src/features/portal/PortalStates.test.tsx --maxWorkers=2` 10 vezes: 10/10, 30 testes em cada; diff só com 3 linhas acrescentadas, sem retry, tempo maior, espera fixa ou asserção removida |

Comandos: `npm run lint`, `npm run typecheck`, `npm run build` → sem erro; `npm run test:estrutura` → 977/977; `npx vitest related src/features/portal/PortalStates.test.tsx --run` → 30/30. Sem back-end, e2e ou visual: nenhuma tela muda.
Estabilidade na suíte completa: NÃO CONFERIDO (falha só no CI); fecha no job `frontend` do PR (D2, Autonomia 2).
Achados: nenhum.

## Entrega

O que muda: o teste "sem permissão no 403" de `PortalStates.test.tsx` passa a responder `/api/v1/auth/sessions` e `/api/v1/auth/activity` com lista vazia, que é o que a tela `/conta` pede além da busca principal. Sem isso, o 401 relia a sessão sem parar e o título sumia do documento na hora da asserção. Só o arquivo de teste muda (três linhas acrescentadas, com comentário).

Como foi verificado: rodada 1 `OK` (estado `7580eac4`). `npx vitest run src/features/portal/PortalStates.test.tsx` 10 vezes seguidas, 10/10 com 30 testes cada; `lint`, `typecheck`, `build`, `test:estrutura` (977/977) e `vitest related` (30/30). Sem back-end, e2e ou visual, porque nenhuma tela muda.

Decisões: nenhuma nova (ver "Decisões", D1 e D2 do item). A estabilidade na suíte completa do front fica para o job `frontend` do PR, como o `AGENTS.md` pede.

Limitações: a suíte completa não roda local; a prova dela é o CI do PR.
