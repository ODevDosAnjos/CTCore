# 1096 — Recebimentos do dia: falha ao listar as unidades fica em "Escolha uma Unidade", sem erro

Origem: issue #1096 (marco 1.0, `módulo: cobranças`, autor `ODevDosAnjos`). Branch: `item/1096-recebimentos-erro-unidades`.
Tempos: especificar 1 min · construir 4 min · verificar 17 min (regressão 16 min, 1 rodada) · entregar 2 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Em Financeiro › Recebimentos, mostrar os estados da consulta das unidades ao alcance (`GET /api/v1/units/reachable`): carregando, erro com "Tentar de Novo" e sem permissão. Hoje, nos três casos, a tela mostra "Escolha uma Unidade" sem seletor, e quem a usa fica sem saída.

Fora do escopo: outras telas que leem `useUnitScope`; o `UnitScopeProvider`, a barra superior e a moldura; o caso de lista de unidades vazia (D2).

## 2. Requisitos

- R1: enquanto a consulta das unidades carrega, a área central mostra o estado de carregando, e não "Escolha uma Unidade".
- R2: se a consulta das unidades falha (erro diferente de 403), a área central mostra o estado de erro com "Tentar de Novo", que refaz a consulta das unidades; respondendo bem, a tela segue para o conteúdo normal.
- R3: se a consulta das unidades responde 403, a área central mostra "sem permissão".
- R4: nos três estados, a tela não mostra o seletor de unidade nem o filtro de período e não pede `/billing/daily-receipts`.

## 3. Critérios de aceite

- CA1 (R1, R4): dado `/units/reachable` sem resposta, quando a tela abre, então a área central (`main`) tem o estado de carregando, não tem "Escolha uma Unidade", combobox "Unidade" nem botão "Hoje", e nenhum pedido de recebimentos foi feito.
- CA2 (R2, R4): dado `/units/reachable` com 500, quando a tela abre, então a área central tem o estado de erro com "Tentar de Novo", sem "Escolha uma Unidade" e sem pedido de recebimentos; quando a consulta passa a responder bem e o botão da área central é clicado, então os recebimentos aparecem.
- CA3 (R3, R4): dado `/units/reachable` com 403, quando a tela abre, então a área central mostra "Você Não Tem Acesso", sem "Escolha uma Unidade", sem "Tentar de Novo" e sem pedido de recebimentos.

## 4. Plano técnico

- Dados: não muda.
- API: não muda. `docs/openapi.yaml` já declara 200, 401 e 403 em `/units/reachable`; o MSW também.
- Interface: `DailyReceiptsPage` passa a olhar `scope.status` antes de `!unitId`, com os componentes de estado que a tela já usa. O cabeçalho (título e subtítulo) continua visível. Nenhum texto novo.
- Segurança: não muda; a barreira continua no servidor.
- Telas que este item pode mudar: Financeiro › Recebimentos (`/cobrancas/recebimentos`).
- Arquivos (vistos):
  - `frontend/src/features/charges/DailyReceiptsPage.tsx`, função `Content`, na cadeia que monta `body`: três ramos antes de `!unitId`: `scope.status === "loading"` → `LoadingState variant="card"`; `"forbidden"` → `ForbiddenState variant="card"`; `"error"` → `ErrorState variant="card" onRetry={scope.retry} secondary={<SupportLink />}`. Com `status` diferente de `ready`, `selected` é `null` e `all` é falso, então seletor, filtro e pedido já ficam de fora sem mais mudança.
  - `frontend/src/features/charges/DailyReceiptsPage.test.tsx`: `setup` ganha a opção de responder `/units/reachable` (como já faz com `receipts`); três casos novos.
- Reuso: `useUnitScope()` (`status`, `retry`); `LoadingState`, `ErrorState`, `ForbiddenState` e `SupportLink`, já importados na tela; o mesmo padrão de `QuickRegistrationPage` e `AdministratorHomePage`.
- Riscos:
  - A barra superior (`UnitSwitcher`) também tem "Tentar de Novo" com a consulta em erro: o teste procura o botão dentro de `main`.
  - O caso "CA7: com todas as unidades…" (#837) já espera o texto e o seletor; deve continuar verde sem alteração.
  - Visual: o caso `cobrancas-recebimentos` não muda (só os estados antes de as unidades chegarem); a referência não é regerada.
- Rotas e telas (RNF-56): rota e moldura não mudam. O e2e da tela dentro da moldura já existe em `frontend/e2e/cobrancas.spec.ts` ("Atrasos e Recebimentos pelo menu, dentro da moldura"); roda na verificação, junto com o visual de Recebimentos.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: tratar `scope.status` em `Content` e acrescentar os casos de carregando, erro com nova tentativa e 403 das unidades — cobre CA1, CA2, CA3 — prova: `cd frontend && npx vitest run src/features/charges/DailyReceiptsPage.test.tsx`

## 6. Decisões

- D1: o estado das unidades é tratado na própria tela, pelo `scope.status`, como a issue pede. Alternativa descartada: tratar no `UnitScopeProvider` ou na moldura, que mudaria telas que a issue não cita.
- D2: com a consulta respondida e nenhuma unidade ao alcance, a tela continua como está; a issue pede só carregando, erro e sem permissão. Alternativa descartada: estado vazio próprio, que exigiria texto e regra novos.
- D3: o erro leva o mesmo "Tentar de Novo" e o mesmo link de suporte que o erro dos recebimentos já usa nesta tela. Alternativa descartada: erro sem o suporte, como no Início.

## Construção

- T1 — arquivos: `frontend/src/features/charges/DailyReceiptsPage.tsx`, `frontend/src/features/charges/DailyReceiptsPage.test.tsx` — prova: `npx vitest run src/features/charges/DailyReceiptsPage.test.tsx` → 16 de 16; sem a correção, CA1, CA2 e CA3 falham.
Testes do item: o arquivo acima, 16 de 16; `npm run lint` e `npm run typecheck` sem erro.
Regressão: fica para a verificação.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-25, estado f0ec840951aad8c56eb86fa767936a0f98d9cb07

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | caso "#1096 CA1": `status` na área central, sem texto, seletor, "Hoje" nem pedido; `DailyReceiptsPage.test.tsx` 16 de 16 |
| CA2 | PASSOU | caso "#1096 CA2": 500, "Tentar de Novo" dentro de `main`, sem pedido; depois do clique os recebimentos aparecem |
| CA3 | PASSOU | caso "#1096 CA3": 403, "Você Não Tem Acesso", sem "Tentar de Novo" nem pedido |

Comandos: `npm run lint`, `npm run typecheck`, `npm run build`: sem erro. `npm run test:estrutura`: 50 arquivos, 994 testes. `npx vitest run src/features/charges/DailyReceiptsPage.test.tsx`: 16 de 16. `npm run e2e:full -- cobrancas.spec.ts`: 9 de 9. `npm run test:visual:docker -- -g "cobrancas-recebimentos" --workers=2`, sem atualizar referências:

- Visual: cobrancas-recebimentos 1440 claro → passou
- Visual: cobrancas-recebimentos 1440 escuro → passou
- Visual: cobrancas-recebimentos 390 claro → passou
- Visual: cobrancas-recebimentos 390 escuro → passou

`vitest related`: fora, porque a tela é importada por `App.tsx` e puxa quase a suíte inteira (AGENTS.md, "Arquivo compartilhado fica fora do `vitest related`"). Chegou a ser iniciado, não terminou em cerca de 6 min e foi encerrado; rodou o teste da própria tela.

Regras de tela: R15 atendida (erro no tamanho do bloco, com "Tentar de Novo" na própria tela); o diff não toca R1 a R14 (só estados com componentes já usados, sem texto novo). Rotas e telas: segue o padrão (testes de estrutura e e2e dentro da moldura verdes).

Achados: nenhum.

## Entrega

- O que muda: `Recebimentos do dia` (`/cobrancas/recebimentos`) passa a olhar o estado da consulta das unidades (`scope.status`) antes de pedir o seletor. Carregando mostra o estado de carregamento, erro mostra "Tentar de Novo" (refaz a consulta das unidades) e sem permissão mostra o estado 403. Nos três casos a tela não mostra seletor nem filtro e não pede `/billing/daily-receipts`. Sem texto novo, sem mudança de API, dados ou rota.
- Verificação: rodada 1 `OK` (estado f0ec840951aad8c56eb86fa767936a0f98d9cb07). CA1, CA2 e CA3 passaram; lint, typecheck e build sem erro; `test:estrutura` verde; e2e `cobrancas.spec.ts` 9 de 9; visual de `cobrancas-recebimentos` (4 casos) passou sem atualizar referências.
- Decisões: D1 e D2 da especificação (tratar na própria tela, sem estado vazio novo).
- Limitações: `vitest related` não rodou para a tela (arquivo importado por `App.tsx`, fora pela regra de arquivo compartilhado); o teste da própria tela passou 16 de 16.
