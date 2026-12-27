# 938 — Técnica · permissionMatrix.test.ts vermelho na dev (announcements)

Origem: issue #938 (técnica, módulo: técnica, marco Manutenção · Dívida técnica; `liberada` e `urgente`: quebra a `dev`). Branch: `item/938-permission-matrix-dev-vermelha`.

Tempos: especificar 6 · construir 3 · verificar 11 (regressão 9) · entregar 1 (1 rodada)

## 1. Objetivo

Voltar o `frontend/src/features/users/permissionMatrix.test.ts` (CA1 e CA3) ao verde na `dev`. A especificação `02` mudou na #888 (decisões de 09 a 11/12/2026) antes do código, e o teste, que compara `02` com o CSV do back-end e com os textos da tela, passou a ver duas diferenças que são só "especificação à frente do código":

1. **Comunicados (enviar):** `02` diz Professor `—` (decisão 51, RF-ACE-05); o CSV `permission-table.csv` e o `MATRIX` ainda dão `FULL/CLASSES#0` ao Professor. Quem tira a permissão do código é a #904.
2. **Eventos da agenda:** `02` renomeou "Feriados e Recessos" para "Eventos da agenda"; o rótulo em `pt-BR.json` (`permissionsTable.rows.noClassDays.label`) ainda é o antigo. Quem renomeia é a #909.

Fora do item: tirar a permissão do back-end, da tela ou do OpenAPI (#904); renomear tela, menu ou rótulo (#909); mudar `02` ou o CSV.

Telas que este item pode mudar: nenhuma (só um teste).

## 2. Requisitos

- R1: o teste continua comparando `02`, o CSV e os rótulos, e reprova qualquer divergência nova.
- R2: as duas divergências conhecidas ficam numa lista explícita no teste, cada uma com a issue que a resolve, e só valem para a linha citada.
- R3: a lista de exceções some quando a #904 e a #909 entrarem (comentário no teste diz para apagar a entrada).

## 3. Critérios de aceite

- CA1 (R1, R2): `npx vitest run src/features/users/permissionMatrix.test.ts` passa com os 6 casos.
- CA2 (R1): mudar à mão o rótulo de outra linha ou o `*` de outra linha faz o teste reprovar (as exceções não afrouxam as demais).

## 4. Plano técnico

- Front-end: `frontend/src/features/users/permissionMatrix.test.ts`: constante `AGUARDA` (`{ announcements: "#904", noClassDays: "#909" }`); no CA1 o rótulo esperado da linha cujo `id` está em `AGUARDA` é o rótulo atual de `pt-BR.json` em vez do de `02`; no CA3 a linha em `AGUARDA` é pulada.
- Back-end, `docs/`, OpenAPI, MSW, i18n: não mudam (mudar o rótulo quebraria `PermissionsTablePage.test.tsx` e a referência visual da tabela, e é trabalho da #909).
- Risco: a exceção esconder a divergência para sempre; mitigado pelo comentário e pelas issues #904 e #909 abertas e `liberada`.

## 5. Tarefas

- [x] T1: ajustar o teste como no plano (cobre CA1, CA2). Prova: `cd frontend && npx vitest run src/features/users/permissionMatrix.test.ts`; `npm run lint && npm run typecheck`.

## 6. Decisões

- D1: a especificação `02` vale (decisão 51 e #888); o código está atrasado até a #904 e a #909. Escolhido registrar a divergência no teste, e não reverter `02`, nem mexer no CSV (o back-end ainda aplica a permissão e os `*IT` dependem dela), nem fazer o trabalho da #904. Alternativa: fazer a #904 aqui (muda back-end, tela e contrato; é item de produto, não de `dev` vermelha).
- D2: não renomear o rótulo `noClassDays` aqui; alternativa descartada por quebrar teste de tela e referência visual fora do escopo.
- Não é pendência para o dono: não muda regra de negócio.

## Construção

- T1 — arquivos: `frontend/src/features/users/permissionMatrix.test.ts` (constante `AGUARDA`; CA1 usa o rótulo atual de `pt-BR.json` só nas linhas listadas; CA3 pula essas linhas) — prova: `npx vitest run src/features/users/permissionMatrix.test.ts` → 6 de 6 passam; `npm run lint` e `npm run typecheck` → sem erros.
Testes do item: os 6 casos acima; `npx vitest run src/test` → 7 arquivos, 37 testes passam (guardas de tokens e classes).
CA2: lido do código, não rodado à mão: a exceção é por `id` (`announcements`, `noClassDays`); qualquer outra linha continua comparada com `02`.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-12, estado 43a67c89ebd4

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npx vitest run src/features/users/permissionMatrix.test.ts` → 6 de 6 |
| CA2 | PASSOU | lido no diff: a exceção é por `id` (`announcements`, `noClassDays`); as demais linhas seguem comparadas com 02 no CA1 e no CA3 (não mutado à mão: a verificação não altera arquivos) |

Comandos: `npm run lint`, `typecheck`, `build` → sem erros; `npm test` → 315 arquivos, 3717 testes passam. Item só toca um teste: sem e2e nem visual.
Achados: nenhum.
Sugestões: 0

## Entrega

- O que muda: só `frontend/src/features/users/permissionMatrix.test.ts`. As duas divergências conhecidas (Professor em Comunicados, #904; rótulo "Eventos da agenda", #909) viram uma lista explícita `AGUARDA` no teste; as demais linhas seguem comparadas com `02`. Nenhuma tela, rota, API ou tradução muda.
- Verificação: rodada 1 `OK` (estado 43a67c89ebd4). Teste do item 6 de 6; `lint`, `typecheck`, `build` e `npm test` (315 arquivos, 3717 testes) sem erros.
- Decisões: D1 e D2 de "Decisões" (a `02` vale; rótulo e back-end ficam para #904 e #909).
- Limitação: o CA2 foi conferido lendo o diff, não mutando o teste à mão.
- Regressão local: não rodada na entrega (a base `dev` está no mesmo commit da branch, então nada entrou desde a verificação).
- Backlog: o repositório não tem arquivo de backlog (`AGENTS.md`), então não há linha para marcar como `feito`.
