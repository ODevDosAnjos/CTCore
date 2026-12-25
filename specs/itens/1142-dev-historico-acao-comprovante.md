# 1142 — Técnica: dev vermelha — historicoAcoes reprova student.origin_proof_purged (#335)

Origem: issue #1142. Branch: `item/1142-dev-historico-acao-comprovante`.
Tempos: especificar 1 · construir 4 (1 rodada) · verificar 10 (regressão 8; 2 rodadas) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Deixar a `dev` verde de novo: a ação `student.origin_proof_purged`, criada pela #335, é registro de sistema (limpeza de arquivos por organização) e passa a constar como ação interna, para `historicoAcoes.test.ts` deixar de reprová-la.

Fora do escopo: a seleção de jobs do CI (`infra/scripts/changed-areas.sh`), o nome da ação, a limpeza de comprovantes e qualquer texto de tela.

## 2. Requisitos

- R1: `student.origin_proof_purged` consta em `INTERNAL_ACTIONS` de `StudentRecords` e não ganha texto no histórico da ficha.

## 3. Critérios de aceite

- CA1 (R1): dado o código do servidor, quando roda `npx vitest run src/test/historicoAcoes.test.ts`, então os três testes passam, com a lista de internos esperada contendo as duas ações de rascunho e `student.origin_proof_purged`, nenhuma delas com texto em `pt-BR.json`.
- CA2 (R1): dado o PR do item, quando o CI roda, então o job `frontend` e o `ci-gate` passam (prova só no CI).

## 4. Plano técnico

- Dados: não muda.
- API: não muda. O histórico já filtra `entity_type = 'student'` e a ação é gravada com `origin_proof`, então a resposta é a mesma.
- Interface: não muda.
- Segurança: não se aplica; a entrada de auditoria continua sendo gravada.
- Arquivos a alterar:
  - `backend/src/main/java/br/com/ctcore/student/StudentRecords.java`: `INTERNAL_ACTIONS` (acrescentar a ação e ajustar o comentário acima, que hoje fala só do rascunho da matrícula).
  - `frontend/src/test/historicoAcoes.test.ts`: lista esperada em "a lista de internos é a do servidor e não tem texto na tela".
- Reuso: a lista e o teste existentes.
- Riscos: o teste lê a lista por expressão regular (`INTERNAL_ACTIONS = List.of(...)` com os nomes literais dentro); manter a declaração nesse formato, sem constante no lugar do texto.

Telas que este item pode mudar: nenhuma.

## 5. Tarefas

- [x] T1: acrescentar `student.origin_proof_purged` a `INTERNAL_ACTIONS`, ajustar o comentário e a lista esperada do teste — cobre CA1 e CA2 — prova: `npx vitest run src/test/historicoAcoes.test.ts` (em `frontend/`) e `./backend/mvnw -f backend/pom.xml compile`

## 6. Decisões

- D1: usar `INTERNAL_ACTIONS`, como a issue pede. Alternativa descartada: renomear a ação para fora do prefixo `student.`, que mexeria na #335 e no `OriginProofCleanupJobIT`.

## Construção

- T1 — arquivos: `backend/src/main/java/br/com/ctcore/student/StudentRecords.java`, `frontend/src/test/historicoAcoes.test.ts` — prova: `npx vitest run src/test/historicoAcoes.test.ts` → 3 de 3 passam; `./backend/mvnw -q -f backend/pom.xml compile` → saída 0
Testes do item: `npx vitest run src/test/historicoAcoes.test.ts` → 3 de 3; `npm run lint` e `npm run typecheck` → sem erros. CA2 é prova só do CI do PR.
Desvios: nenhum

### Correção da entrega

Causa: `produto`. A `dev` avançou (493caaa9, #1049) com outra ação de sistema sem texto.

- `student.enrollment_draft_purged` entra em `INTERNAL_ACTIONS`, depois de `git merge origin/dev` (commit `Merge origin/dev into item/1142`, sem conflito) — arquivos: `StudentRecords.java`, `historicoAcoes.test.ts` — prova: `npx vitest run src/test/historicoAcoes.test.ts` → 3 de 3; `npm run lint`, `npm run typecheck` e `mvnw compile` → saída 0
- Desvio: R1 e CA1 citam só `student.origin_proof_purged`; a lista esperada passa a ter quatro ações, pela mesma regra (limpeza do sistema, `entity_type = 'enrollment_draft'`, fora do histórico da ficha).

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 4586ca967692eb189f5c7f18819565191b823f12

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npx vitest run src/test/historicoAcoes.test.ts` → 3 de 3; lista esperada com as três ações, e o segundo teste confere que nenhuma tem texto em `pt-BR.json` |
| CA2 | NÃO CONFERIDO (prova só no CI) | job `frontend` e `ci-gate` rodam no PR; o diff toca `backend/` e `frontend/`, então `changed-areas.sh` liga os dois jobs |

Comandos:
- em `frontend/`: `npm run lint`, `npm run typecheck`, `npm run build` → saída 0; `npm run test:estrutura` → 50 arquivos, 994 testes; `npx vitest related src/test/historicoAcoes.test.ts --run` → 3 de 3; teste do item → 3 de 3
- `./backend/mvnw -f backend/pom.xml test` → 245 testes, 0 falhas, BUILD SUCCESS
- IT: nenhum criado ou alterado pelo item. E2e e visual: não se aplicam (nenhuma tela).

Achados:
- sugestão, código, `infra/scripts/changed-areas.sh` — fora do escopo: `historicoAcoes.test.ts` lê o código Java, mas PR só de back-end pula o job `frontend`; a mesma quebra da `dev` pode se repetir. Vale issue `técnica`.

### Rodada 2 — OK — 25/12/2026, estado 18c66fc7ddeeec0ae113964e112271024804df01

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `npx vitest run src/test/historicoAcoes.test.ts` → 3 de 3, já com a `dev` mesclada (493caaa9). A lista esperada tem quatro ações: além das citadas no CA1, `student.enrollment_draft_purged` (#1049; desvio aceito, limpeza do sistema com `entity_type = 'enrollment_draft'`), nenhuma com texto |
| CA2 | NÃO CONFERIDO (prova só no CI) | job `frontend` e `ci-gate` rodam no PR |

Comandos:
- em `frontend/`: `npm run lint`, `npm run typecheck`, `npm run build` → saída 0; `npm run test:estrutura` → 50 arquivos, 994 testes; `npx vitest related src/test/historicoAcoes.test.ts --run` → 3 de 3; teste do item → 3 de 3
- `./backend/mvnw -f backend/pom.xml test` → 245 testes, 0 falhas, BUILD SUCCESS
- IT: nenhum criado ou alterado pelo item. E2e e visual: não se aplicam (nenhuma tela).

Achados:
- sugestão, especificação, arquivo do item (R1, CA1 e "Entrega") — citam só `student.origin_proof_purged`; a descrição do PR deve citar também `student.enrollment_draft_purged`.

## Entrega

- O que muda: `student.origin_proof_purged` (limpeza de comprovantes de origem feita pelo sistema, #335) entra em `INTERNAL_ACTIONS` do `StudentRecords`. Fica na auditoria e não aparece no histórico da ficha. A lista esperada em `historicoAcoes.test.ts` ganha a ação. Não há texto novo em `pt-BR.json`.
- Verificação: rodada 2 `OK` (estado 18c66fc7), com a `dev` já mesclada. `historicoAcoes.test.ts` 3 de 3; `mvnw test` 245 testes sem falha; `test:estrutura` 994 testes.
- Ações na lista esperada: `student.origin_proof_purged` (CA1) e `student.enrollment_draft_purged` (#1049, entrou com a mescla da `dev`; desvio aceito pela mesma regra).
- Decisões: usar `INTERNAL_ACTIONS` como a issue pede (D1).
- Limitações: CA2 (job `frontend` e `ci-gate` no PR) é prova só do CI.
- Sugestão fora do escopo: `infra/scripts/changed-areas.sh` deixa de rodar o job `frontend` em PR só de back-end, embora `historicoAcoes.test.ts` leia o código Java. Vale issue `técnica`.
- Regressão local: não rodada nesta fase (base já igual a `origin/dev`; a da verificação vale).
