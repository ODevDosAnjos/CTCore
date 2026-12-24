# 851 — Teste instável: AccountPage "carregando, erro com Tentar de novo e sessão expirada" falha na suíte completa

Origem: issue #851 (técnica, marco Manutenção · Dívida técnica, autor `ODevDosAnjos`). Branch: `item/851-accountpage-estados-instavel`.
Tempos: especificar 1 min · construir 12 min · verificar 18 min (regressão 6 min; 1 rodada) · entregar 3 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Estabilizar o caso "carregando, erro com Tentar de novo e sessão expirada" de `AccountPage.test.tsx`, que falhou sob carga (itens 657, 661, 798 e no CI do #104) com `Found multiple elements with the text: Carregando…` e passa isolado, para o CI dos PRs não parar por ele.

Fora do escopo: código de produção e MSW; outros casos do arquivo ou de outros testes; `asyncUtilTimeout`, `testTimeout`, `retry` e `maxWorkers`.

Causa lida no código, a confirmar na T1 (H1): a aba Segurança tem dois "Carregando…" ao mesmo tempo, o de "Sessões Ativas" (preso no portão do teste) e o da atividade recente (`/auth/activity`). O caso faz `waitFor(() => screen.getByText("Carregando…"))`, que só passa depois que a atividade responde. Sob carga, se ela não responde dentro dos 10 s do `asyncUtilTimeout`, o `waitFor` estoura com o erro de múltiplos elementos.

## 2. Requisitos

- R1: a causa da falha é demonstrada ao forçar o mecanismo, com a primeira linha do erro registrada (D1).
- R2: o caso confere o "Carregando…" dentro da região "Sessões Ativas", sem depender de a atividade recente ter respondido, mantendo o que já confere depois (erro com "Tentar de Novo", clique, botão some), sem retry, tempo maior nem espera fixa (D2).
- R3: o arquivo passa em execuções repetidas.

## 3. Critérios de aceite

- CA1 (R1): dado o teste atual e `/auth/activity` sem responder (`delay("infinite")`, temporário), quando o caso roda, então "Construção" registra se falhou, a primeira linha do erro e a conclusão; a alteração temporária não fica no diff.
- CA2 (R2): dado o mesmo atraso, quando o caso corrigido roda, então passa; o diff não traz `retry`, `testTimeout`, `maxWorkers`, `timeout` nem `setTimeout` novos e não remove asserção.
- CA3 (R3): dado o arquivo corrigido, quando a pasta `features/account` roda 10 vezes seguidas, então `AccountPage.test.tsx` passa nas 10.

"Passa de forma estável na suíte completa" fecha no job `frontend` do CI do PR (D3).

## 4. Plano técnico

- Dados, API, segurança: não mudam. Interface: não muda. Telas que este item pode mudar: nenhuma.
- Arquivo (visto): `frontend/src/features/account/AccountPage.test.tsx`, só o caso "carregando, erro com Tentar de novo e sessão expirada" (`describe` "AccountPage: sessões (CA6, CA13)").
- Correção de H1: trocar o `waitFor(... screen.getByText("Carregando…") ...)` por `expect(within(screen.getByRole("region", { name: /^Sessões Ativas$/i })).getByText("Carregando…")).toBeInTheDocument()` (ou `findByRole` na região, se ela não existir logo após `ready()`), e ajustar o comentário da linha de cima.
- Forçar H1: nos handlers extras do `setup` do caso, `http.get("/api/v1/auth/activity", async () => { await delay("infinite"); ... })`, temporário.
- Reuso: o mesmo seletor de região que os casos vizinhos do arquivo já usam; padrão da #837 (`specs/itens/837-dailyreceipts-ca7-instavel.md`).
- Riscos: a causa no CI ser outra; aí a falha volta e a evidência nova vai para a issue de instabilidade (`AGENTS.md`, Autonomia 2).

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: forçar H1 no teste atual e registrar o erro — cobre CA1 — prova: `cd frontend && npx vitest run src/features/account/AccountPage.test.tsx`
- [x] T2: corrigir o caso, repetir a forçagem sobre o teste corrigido e retirá-la — cobre CA2 — prova: `cd frontend && npx vitest run src/features/account/AccountPage.test.tsx`
- [x] T3: rodar 10 vezes a pasta `account`, e `lint` e `typecheck` — cobre CA3 — prova: `cd frontend && for i in $(seq 10); do npx vitest run src/features/account || break; done && npm run lint && npm run typecheck`

## 6. Decisões

- D1: a causa é medida forçando o mecanismo, e não pela suíte inteira, que não roda mais local (`AGENTS.md`, 22/12/2026). Alternativa descartada: `npm test` repetido até falhar.
- D2: corrige-se o escopo da asserção no teste; nada de tempo maior. Os dois cartões carregando ao mesmo tempo é o comportamento certo da tela. Alternativa descartada: `getAllByText`, que passaria mesmo sem o "Carregando…" das sessões.
- D3: a estabilidade na suíte completa é provada pelas repetições da pasta (local) mais o CI do PR; o que só o CI prova fica "NÃO CONFERIDO", sem impedir o `OK` (`AGENTS.md`, Autonomia 2).

## Construção

- T1 — arquivos: nenhum no diff (`delay("infinite")` temporário em `/api/v1/auth/activity` em `frontend/src/features/account/AccountPage.test.tsx`) — prova: `npx vitest run src/features/account/AccountPage.test.tsx` → 1 falhou, 90 passaram; primeira linha: `TestingLibraryElementError: Found multiple elements with the text: Carregando…`. H1 confirmada: a falha é a mesma da issue.
- T2 — arquivos: `frontend/src/features/account/AccountPage.test.tsx` (asserção escopada na região "Sessões Ativas", comentário ajustado) — prova: mesmo comando com o atraso ainda forçado → 91 passaram; atraso e import `delay` retirados (conferido no `git diff`).
- T3 — prova: `npx vitest run src/features/account` 10 vezes seguidas → 10 de 10 verdes (7 arquivos, 167 testes); `npm run lint` e `npm run typecheck` → saída 0.

Testes do item: os acima → passaram. "Estável na suíte completa": NÃO CONFERIDO local, fica para o job `frontend` do CI (D3).
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-24, estado a43ba1713db609c86119508e5b6d723bb40a6323

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | registro em "Construção" confirmado de forma independente: cópia temporária do teste da base com `/auth/activity` sem responder → 1 falhou, `TestingLibraryElementError: Found multiple elements with the text: Carregando…`; o diff não traz o atraso |
| CA2 | PASSOU | cópia temporária do teste corrigido com o mesmo atraso → 1 passou; o diff só troca a asserção (mesma checagem, escopada na região "Sessões Ativas"), sem `retry`, `testTimeout`, `maxWorkers`, `timeout` nem `setTimeout` |
| CA3 | PASSOU | `npx vitest run src/features/account` 10 vezes em sequência → 10 de 10 verdes (7 arquivos, 167 testes) |

Comandos (em `frontend/`): `npm run lint`, `npm run typecheck`, `npm run build` → 0; `npm run test:estrutura` → 45 arquivos, 960 testes; `npx vitest related src/features/account/AccountPage.test.tsx --run` → 91 testes; as cópias `zzverif*.test.tsx` usadas em CA1 e CA2 foram apagadas. Sem tela no item: e2e e visual não se aplicam. "Estável na suíte completa": no job `frontend` do CI do PR (D3).
Achados: nenhum.

## Entrega

- O que muda: um caso de `AccountPage.test.tsx` ("carregando, erro com Tentar de novo e sessão expirada"). O "Carregando…" esperado passa a ser conferido dentro da região "Sessões Ativas", em vez de procurar o texto em toda a tela. Sem código de produto, MSW ou outro teste.
- Causa medida (D1): com a atividade recente presa, o caso original falha com `TestingLibraryElementError: Found multiple elements with the text: Carregando…`, porque a aba Segurança tem dois "Carregando…" ao mesmo tempo.
- Verificado: CA1, CA2 e CA3 da verificação (rodada 1, OK), com `lint`, `typecheck`, `build`, `test:estrutura` e `vitest related` do arquivo.
- Limitação: estabilidade na suíte completa do front não roda local; fica para o job `frontend` do CI do PR (D3).
- Regressão local: não rodou nesta fase (regra da verificação; a base não avançou).
- Desvios: nenhum.
