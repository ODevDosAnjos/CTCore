# 1065 — Cobranças: botão da coluna Tipo reprova label-content-name-mismatch no axe (desktop)

Origem: issue #1065 (achado da #799). Branch: `item/1065-coluna-tipo-axe`.
Tempos: especificar 3 (2 rodadas) · construir 24 (2 rodadas) · verificar 13 (regressão 10) (1 rodada) · entregar 1

<!-- Fase 2: especificação. -->

## 1. Objetivo

Fazer o nome acessível do botão da coluna Tipo, na tabela de Cobranças, conter o texto visível (WCAG 2.5.3), para quem usa comando de voz ou leitor de tela e para o axe passar em 1440 px.

Fora do escopo: cartão do celular (o nome já contém o texto visível, o nome do aluno), outras telas, mudança visual, componentes base.

## 2. Requisitos

- R1: o nome acessível do botão da coluna Tipo contém o texto visível (o tipo da cobrança) e continua dizendo que abre a cobrança, de quem e de qual referência (D1).
- R2: a tabela de Cobranças, com e sem linha marcada, não tem violação no axe a 1440 px.

## 3. Critérios de aceite

- CA1 (R1): dado uma mensalidade de Ana Souza na tabela, quando se lê o nome do botão da coluna Tipo, então ele é "Abrir cobrança de Ana Souza: <referência>, Mensalidade" e clicar nele continua abrindo o painel.
- CA2 (R2): dado a lista de Cobranças a 1440 px com uma cobrança marcada, quando o axe roda, então não há violação.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: tela Cobranças (`/cobrancas`), só o `aria-label` de `TypeCell`; nada visível muda, sem referência visual a regerar. Segue o padrão de rotas e telas (rota e moldura intactas).
- Segurança: não se aplica.
- Arquivos a alterar:
  - `frontend/src/i18n/pt-BR.json`: chave nova `charges.panel.openType` = "Abrir cobrança de {{student}}: {{reference}}, {{type}}", ao lado de `charges.panel.open`.
  - `frontend/src/features/charges/ChargeCards.tsx`, `TypeCell`: `aria-label` usa `openType`, com `type` igual ao texto visível (`charges.types.<tipo>`). `ChargeCard` não muda.
  - `frontend/src/features/charges/ChargesPage.test.tsx`: caso do CA1.
  - `frontend/e2e/cobrancas.spec.ts`, teste "Cobranças: cancelar em lote pela barra de seleção": depois do axe a 360 px, passar a 1440×900, rodar `violations` e voltar a 360×800; tirar o comentário sobre o "aviso antigo do axe na célula Tipo".
- Reuso: `violations` do próprio spec (a regra `label-content-name-mismatch` do axe-core 4.14 não é experimental, roda no `axe.run()` padrão).
- Riscos: testes e `visual/casos.ts` acham o botão por "Abrir cobrança de"; o trecho continua no começo do nome. Outra violação que só aparece em 1440 px reprovaria o e2e do CA2: se for da própria tela de Cobranças, corrigir no item.
- Telas que este item pode mudar: Cobranças (só o nome acessível).

## 5. Tarefas

- [x] T1: chave `openType`, `aria-label` de `TypeCell` e teste do nome na tabela — cobre CA1 — prova: `npx vitest run src/features/charges/ChargesPage.test.tsx` (em `frontend/`), mais `npm run lint && npm run typecheck`.
- [x] T2: axe a 1440 px no e2e da barra de seleção e remoção do comentário antigo — cobre CA2 — prova: `npm run e2e:full -- cobrancas` (em `frontend/`).

## 6. Decisões

- D1: o tipo entra no fim do nome, separado por vírgula, em chave só da tabela. Mantém "Abrir cobrança de" no começo, usado por testes e casos visuais, e não toca o cartão. Descartado: começar o nome pelo tipo (mudaria os seletores existentes) e tirar o `aria-label` (todos os botões se chamariam "Mensalidade"). Parênteses não servem: o axe-core 4.14 apaga o que está entre eles antes de comparar o nome com o texto visível (`removeParentheticals`). Ajustado a pedido da construção (T2 falhou com o tipo entre parênteses); refazer a chave `openType` e o nome esperado no teste do CA1. Em cobrança sem modalidade e sem descrição o tipo aparece duas vezes no nome; aceito.

## Construção

- T1 — arquivos: `frontend/src/i18n/pt-BR.json`, `frontend/src/features/charges/ChargeCards.tsx`, `frontend/src/features/charges/ChargesPage.test.tsx` — prova: `npx vitest run src/features/charges` → 13 arquivos, 169 testes passaram; `npm run lint` e `npm run typecheck` → sem erros.
- T2 — arquivo: `frontend/e2e/cobrancas.spec.ts` — prova: `npm run e2e:full -- cobrancas` → 9 passaram (sem violação no axe a 360 e a 1440 px). Na primeira tentativa, com o tipo entre parênteses, 1 falhou.

Testes do item: os dois comandos acima passaram. Regressão e visual não rodam nesta fase; nada visível mudou, nenhuma referência regerada.

Desvios: `npx vitest related src/features/charges/ChargeCards.tsx --run` puxava quase a suíte inteira, passou de 10 min e foi encerrado sem resultado; no lugar rodou a pasta `src/features/charges`.

Pedido de ajuste (atendido pela especificação, ver D1): D1, CA1 (e o texto de `openType` no plano) — CA1 e CA2 não valem juntos. O axe-core 4.14 descarta o que está entre parênteses antes de comparar o nome com o texto visível (`curateTokens` chama `removeParentheticals` em `node_modules/axe-core/axe.js`), então o tipo "(Mensalidade)" some do nome e a violação continua. Sugestão: separar o tipo por vírgula, "Abrir cobrança de {{student}}: {{reference}}, {{type}}", que mantém o começo usado por testes e casos visuais. Mudam a chave `openType`, o texto do CA1, D1 e o nome esperado no teste; o resto do código fica.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado ae8b61523962ba57b60af731ad7a0f164ca41859

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ChargesPage.test.tsx` "issue 1065 CA1" (nome exato, texto visível "Mensalidade", clique abre o painel), na pasta `src/features/charges`: 169 de 169 passaram |
| CA2 | PASSOU | `npm run e2e:full -- cobrancas`: 9 de 9; o caso da barra de seleção roda o axe a 1440×900 com a tabela visível e a cobrança marcada (a seleção segue até o cancelar em lote) |

Comandos (em `frontend/`):
- `npm run lint`, `npm run typecheck`, `npm run build`: sem erros
- `npm run test:estrutura`: 994 de 994 passaram
- `npx vitest run src/features/charges`: 13 arquivos, 169 de 169 (no lugar de `vitest related`, que em `ChargeCards.tsx` puxa quase a suíte inteira)
- `npm run e2e:full -- cobrancas`: 9 de 9
- `npm run test:visual:docker -- -g "cobranc" --workers=2`, sem `--update-snapshots`: 92 de 92 casos passaram (`cobranca-*` e `cobrancas*`), nenhuma referência alterada

Especificação e card: os dois pontos do "Pronto quando" estão em R1 e R2. Diff: só os quatro arquivos do plano e o arquivo do item.

Achados: nenhum.

## Entrega

- O que muda: o botão da coluna Tipo da tabela de Cobranças passa a ter nome acessível com o tipo no fim: "Abrir cobrança de <aluno>: <referência>, <tipo>". O texto visível (tipo) bate com o nome, então o axe não reprova `label-content-name-mismatch` a 1440 px. Cartão, API e dados não mudam.
- Como foi verificado: `npx vitest run src/features/charges` (169 de 169, inclui o caso do CA1), `npm run e2e:full -- cobrancas` (9 de 9, inclui o axe a 1440 px e a 360 px), `npm run test:estrutura` (994 de 994), `lint`, `typecheck` e `build` sem erro, e visual `-g "cobranc"` sem regerar referência (92 de 92).
- Decisão D1 (em "Decisões"): o tipo vai no fim, separado por vírgula. Parênteses foram descartados porque o axe-core 4.14 apaga o que está entre parênteses antes de comparar com o texto visível.
- Limitação: em cobrança sem modalidade e sem descrição, o tipo aparece duas vezes no nome acessível. Aceito.
- Desvio: `npx vitest related` em `ChargeCards.tsx` puxa quase a suíte inteira; no lugar rodou-se a pasta `src/features/charges`.
- Regressão local da verificação: 10 min; falhas: nenhuma registrada na rodada 1.
