# 795 — Menu Financeiro: entrada de Contas a pagar

Origem: issue #795. Branch: `item/795-menu-financeiro-contas-a-pagar`.
Tempos: especificar 5 · construir 20 · verificar 19 (regressão 18; 1 rodada) · entregar n/d (não medido)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Coordenador e Administrador passam a abrir Contas a pagar pelo menu lateral, grupo Financeiro. A tela (#793) e o Resumo do mês (#794) já existem e hoje só abrem pelo endereço.

Fora do escopo: item de menu do Resumo do mês; renomear outros itens; qualquer mudança em servidor, contrato, MSW ou seed; atualizar a linha "Financeiro › Mensalidades" de `docs/design/textos.md`.

Telas que este item pode mudar:

- Contas a pagar (`/contas-a-pagar`) e Resumo do mês (`/contas-a-pagar/resumo`): item marcado no menu, trilha e título da barra no celular.
- Moldura: todas as telas em que o grupo Financeiro está aberto no menu (Cobranças e filhas, Atrasos, Recebimentos, Planos, Benefícios, Contas a pagar) ganham uma linha no menu lateral.

## 2. Requisitos

- R1 (issue 795; decisão 55 de `docs/auditoria/decisoes-canvas.md`): o grupo Financeiro do menu lista, nesta ordem, Cobranças, Atrasos, Recebimentos, Contas a Pagar, Planos e Benefícios.
- R2: a entrada Contas a Pagar segue a permissão `COLLECTIONS`: aparece para Coordenador e Administrador e não aparece sem a permissão nem para o Professor.
- R3: em `/contas-a-pagar` e em `/contas-a-pagar/resumo` o item marcado no menu é Contas a Pagar; o Resumo não tem item próprio.
- R4: a trilha é "Financeiro › Contas a Pagar" na lista e "Financeiro › Contas a Pagar › Resumo do Mês" no Resumo, sem trecho repetido, e o link "Contas a Pagar" do Resumo mantém os filtros da lista. (D2)
- R5 (RF-BUS-01): a busca global acha a tela Contas a Pagar por nome e sinônimos, para quem tem acesso. (D3)

## 3. Critérios de aceite

- CA1 (R1): dado o catálogo real, quando o menu é montado para Coordenador ou Administrador, então o Financeiro é `collections, overdue, dailyReceipts, payables, plans, benefits`.
- CA2 (R2): dado `COLLECTIONS: NONE` ou o perfil Professor, quando o menu é montado, então `payables` não aparece.
- CA3 (R3): dado o mapa de rotas, `activeItemOf` de `/contas-a-pagar` e de `/contas-a-pagar/resumo` é `payables`.
- CA4 (R4): dado o Resumo aberto pelo botão da lista filtrada, então "Contas a Pagar" aparece uma vez na trilha, como link para a lista com os mesmos filtros, seguido de "Resumo do Mês".
- CA5 (R5): quando se busca "despesas" com Coordenador, então vem a tela Contas a Pagar; com `COLLECTIONS: NONE`, não vem.
- CA6 (R1, R3): no navegador, Financeiro › Contas a Pagar no menu abre a tela dentro da moldura, com `aria-current="page"` no item, sem violação no axe nos dois temas.
- CA7 (R1): as referências visuais das telas com o Financeiro aberto mostram o item novo e passam sem `--update-snapshots`.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: entrada no menu lateral (e no menu em tela cheia do celular, que sai do mesmo mapa), trilha do Resumo e sinônimos da busca.
- Segurança: mesma permissão `COLLECTIONS` da rota; o servidor já é a barreira. Nenhuma rota nova.
- Arquivos (todos existentes):
  - `frontend/src/routes.ts`: trocar `sub("payables", ...)` por `m("payables", "/contas-a-pagar", "COLLECTIONS", "finance", "FileText")`, posicionado antes de `plans` e depois de `dailyReceipts` (a ordem do vetor é a ordem do menu); em `payablesSummary`, `menu` passa de `"collections"` para `"payables"`; ajustar os dois comentários.
  - `frontend/src/i18n/pt-BR.json`: `menu.items.payables` = "Contas a Pagar"; `search.screens.payables` = "contas a pagar, conta, contas, despesa, despesas, aluguel, fornecedor".
  - `frontend/src/features/payables/PayablesSummaryPage.tsx`, `PayablesSummaryPage`: `useScreenTrail({ list: { pathname: hrefOf("payables"), search }, parts: [{ label: t("payables.summary.trail") }] })`.
  - Testes: `frontend/src/features/permissions/buildMenu.test.ts`, `frontend/src/routes.redirects.test.tsx`, `frontend/src/features/search/searchScreens.test.ts`, `frontend/src/features/payables/PayablesSummaryPage.test.tsx`, `frontend/e2e/menu-lateral.spec.ts`, `frontend/e2e/contas-a-pagar.spec.ts`.
  - Documentos: `docs/especificacao/23-contas-a-pagar.md` (parágrafo "Menu": lista de R1) e `docs/design/README.md` (linha "Menu lateral, barra de cima...": incluir Contas a Pagar).
  - Referências em `frontend/visual/referencias` (só as que mudarem).
- Reuso: helper `m()` de `routes.ts`; `ScreenTrail.list` de `components/layout/screenTrail.ts`; ícone `FileText` já importado em `components/layout/icons.ts`. Casos visuais já existem; nenhum caso novo.
- Riscos: trilha com "Contas a Pagar" repetido no Resumo (CA4); `routes.ts` e `pt-BR.json` são compartilhados e ficam fora do `vitest related` (rodar os testes citados); a diferença no menu é pequena, conferir que as referências de 1440 px mudaram de fato.

## 5. Tarefas

- [x] T1: entrada no mapa, texto do menu, sinônimos da busca e trilha do Resumo, com os testes de menu, rotas, busca e Resumo — cobre CA1, CA2, CA3, CA4, CA5 — prova: `npx vitest run src/features/permissions/buildMenu.test.ts src/routes.redirects.test.tsx src/features/search/searchScreens.test.ts src/features/payables/PayablesSummaryPage.test.tsx && npm run test:estrutura` (de dentro de `frontend/`)
- [x] T2: e2e: "Contas a Pagar" na lista do Financeiro em `menu-lateral.spec.ts` e abertura pelo menu, com item marcado, em `contas-a-pagar.spec.ts` — cobre CA6 — prova: `npm run e2e:full -- contas-a-pagar menu-lateral`
- [x] T3: parágrafo "Menu" do `23` e linha do menu em `docs/design/README.md` — não cobre critério: mantém a especificação e o padrão iguais ao menu — prova: `npx vitest run src/components/design-readme.test.ts`
- [x] T4: regerar as referências da moldura e listar no PR as que mudaram — cobre CA7 — prova: `npm run test:visual:docker -- --update-snapshots -g "cobranc|plano|benefic|contas-a-pagar" --workers=2` e depois o mesmo sem `--update-snapshots`

## 6. Decisões

- D1 (muda o comportamento): ordem e nomes do Financeiro seguem a decisão do dono de 09/12/2026 (decisão 55) e o menu atual, em que "Em atraso" aparece como "Atrasos" (decisão 75). O parágrafo "Menu" do `23` (Mensalidades, sem Atrasos nem Recebimentos) está desatualizado e é corrigido. Alternativa descartada: nenhuma.
- D2: com o item próprio, a moldura já escreve "Contas a Pagar" na trilha; o Resumo passa a informar só "Resumo do Mês" e o destino da lista com os filtros. Alternativa descartada: manter o Resumo marcando "Cobranças" (item errado no menu).
- D3: a busca global monta as telas a partir dos itens do menu, então a entrada nova precisa de sinônimos em `search.screens`. Fora das listas fixas "Telas mais usadas" e "Ações rápidas".
- D4: ícone `FileText` (já no pacote); o subitem do menu mostra só texto.
- D5: o item muda a moldura, então a issue recebe a etiqueta `sozinho` (AGENTS.md, "Trabalho em paralelo"); já tem `módulo: base` e `módulo: contas a pagar`.

## Construção

- T1 — arquivos: `frontend/src/routes.ts`, `frontend/src/i18n/pt-BR.json`, `frontend/src/features/payables/PayablesSummaryPage.tsx` e os testes `buildMenu.test.ts`, `routes.redirects.test.tsx`, `searchScreens.test.ts`, `PayablesSummaryPage.test.tsx` — prova: `npx vitest run` dos quatro (com `design-readme.test.ts`) → 38 passaram; `npm run test:estrutura` → 957 passaram
- T2 — arquivos: `frontend/e2e/menu-lateral.spec.ts`, `frontend/e2e/contas-a-pagar.spec.ts` (dois temas, com axe) — prova: `npm run e2e:full -- contas-a-pagar menu-lateral` → 13 passaram
- T3 — arquivos: `docs/especificacao/23-contas-a-pagar.md`, `docs/design/README.md` — prova: `design-readme.test.ts`, na linha da T1 → passou
- T4 — arquivos: 90 imagens em `frontend/visual/referencias` — prova: `npm run test:visual:docker -- --update-snapshots -g "cobranc|plano|benefic|contas-a-pagar" --workers=2` → 164 passaram; o mesmo sem `--update-snapshots` → 164 passaram
Testes do item: os acima; `npx vitest run src/features/payables src/components/layout` → 471 passaram; `npm run lint` e `npm run typecheck` → sem erros
Desvios: nenhum
Referências visuais: 90 arquivos regerados, todos de casos `cobranca*`, `plano*`, `beneficio*` e `contas-a-pagar*`: os de 1440 px (item novo no menu) e 14 de 390 px de `contas-a-pagar*` (título da barra passa a "Contas a Pagar")

## Verificação

### Rodada 1 — OK — 23/12/2026, estado fc0d455fccf690e2a62dd8664139f478f7da984e

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `buildMenu.test.ts` e `routes.redirects.test.tsx` (ordem do Financeiro com `payables`), verdes |
| CA2 | PASSOU | `buildMenu.test.ts` (Professor sem grupo Financeiro); `routes.redirects.test.tsx` e `searchScreens.test.ts` (sem a permissão o item não vem) |
| CA3 | PASSOU | `routes.redirects.test.tsx`: `activeItemOf` das duas rotas é `payables` |
| CA4 | PASSOU | `PayablesSummaryPage.test.tsx` (link com os filtros e ordem da trilha); referência `contas-a-pagar-resumo-1440-claro` mostra "Contas a Pagar" uma vez na trilha |
| CA5 | PASSOU | `searchScreens.test.ts` |
| CA6 | PASSOU | `npm run e2e:full -- contas-a-pagar menu-lateral`: 13 passaram (menu, moldura, `aria-current`, axe nos dois temas) |
| CA7 | PASSOU | `npm run test:visual:docker -- -g "cobranc\|plano\|benefic\|contas-a-pagar" --workers=2`, sem `--update-snapshots`: 164 passaram; abertas `beneficios-1440-escuro` e `contas-a-pagar-resumo-1440-claro` e `-390-claro`, com o item e o título novos. As referências de 1440 px com "plano" no nome que não mudaram são de aluno, pedido e portal, sem o menu Financeiro |

Comandos: em `frontend/`, `npm run lint`, `npm run typecheck`, `npm run build` e `npm run test:estrutura` sem falhas; `npx vitest run` dos 4 testes do item e `design-readme.test.ts`, 38 passaram; `npx vitest related src/features/payables/PayablesSummaryPage.tsx --run`, 100 arquivos e 1713 testes passaram (`routes.ts` e `pt-BR.json` fora, por serem compartilhados); e2e e visual acima. Back-end não tocado. Suíte visual inteira, `test:cov` e e2e inteiro: no CI do PR.

Regras gerais de tela R1 a R15: a mudança é uma linha de menu e a trilha; R2 (nada repetido) e R10 conferidas, as demais não se aplicam.

Achados:

- sugestão, código, comentário do PR — nas referências de 390 px de `contas-a-pagar*`, além do título da barra, a aba "Cobranças" deixa de ficar marcada (mesmo comportamento de Atrasos, Planos e Benefícios); a linha "Referências visuais" da Construção cita só o título.
- sugestão, especificação, `docs/design/textos.md` — a linha da Mensalidade ainda cita "Financeiro › Mensalidades" (deixada fora do escopo na seção 1).

## Entrega

O item entra no menu lateral, no grupo Financeiro, entre Recebimentos e Planos: Cobranças, Atrasos, Recebimentos, Contas a Pagar, Planos e Benefícios. A entrada segue a permissão `COLLECTIONS`. No Resumo do mês, a trilha passa a ser "Financeiro › Contas a Pagar › Resumo do Mês", com o link "Contas a Pagar" que mantém os filtros da lista. A busca global acha a tela por nome e sinônimos.

Verificação: rodada 1 OK (estado `fc0d455fccf690e2a62dd8664139f478f7da984e`), com lint, typecheck, build e `test:estrutura`; testes do item e `npx vitest related` da tela; e2e `contas-a-pagar` e `menu-lateral` (13 passaram); visual dos casos `cobranc|plano|benefic|contas-a-pagar` sem `--update-snapshots` (164 passaram). Suíte visual inteira, `test:cov` e e2e inteiro ficam para o CI do PR.

Decisões: ordem e nomes do Financeiro seguem a decisão 55 e a 75 (D1 a D5 da seção 6). Sem mudança em servidor, contrato, MSW ou seed.

Limitações e sugestões não feitas (registradas, fora do escopo do item):
- Nas referências de 390 px de `contas-a-pagar*`, a aba "Cobranças" deixa de ficar marcada, igual a Atrasos, Planos e Benefícios. É o comportamento esperado da moldura, não defeito.
- `docs/design/textos.md` ainda cita "Financeiro › Mensalidades" na linha da Mensalidade (fora do escopo da seção 1).
