# 967 — Técnica · Teste instável: StepStudent.test.tsx CA4 (corte da foto) falha na suíte completa

Origem: issue #967. Branch: `item/967-teste-instavel-stepstudent-corte-foto`.
Tempos: especificar 3 · construir 3 · verificar 5 (regressão 3) · entregar 3

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

`StepStudent.test.tsx` deixa de depender da ordem em que a sessão e as unidades chegam: o caso "CA4 (item 659)" passa de forma estável na suíte completa, e o CI dos PRs para de falhar por ele.

Fora do escopo: código de produção; outros arquivos de teste; o `e2e/assinatura.spec.ts:16` citado num comentário da issue.

Causa (lida no código): o teste monta o `StepStudent` sem esperar a sessão, o que o app nunca faz (`RequireSession` só monta a tela com a sessão pronta). A consulta `/units/reachable` sai com o vínculo vazio na chave (`useQueryScope`), o formulário aparece, `setup` retorna; quando a sessão chega, a chave muda, a consulta recomeça e a tela volta a "Carregando…". O `getByLabelText("Arquivo da Foto")` cai nessa janela.

## 2. Requisitos

- R1: no teste, o `StepStudent` só é montado com a sessão pronta, como no app; quando `setup` retorna, o formulário não volta a "Carregando…".
- R2: a espera depende do estado da tela e da sessão, não de tempo; nenhuma asserção existente é removida ou afrouxada.

## 3. Critérios de aceite

- CA1 (R1): dado o `setup` retornado, quando passam os pedidos pendentes, então o campo "Arquivo da Foto" continua na tela e `/units/reachable` foi pedido uma única vez (hoje são duas).
- CA2 (R2): dado o arquivo do teste, quando roda 3 vezes seguidas local, então todos os casos passam nas 3, sem espera por tempo no código commitado.

A estabilidade na suíte completa é provada pelo job `frontend` do CI (regra 2 de "Autonomia"); a suíte inteira não roda local.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Arquivos: só `frontend/src/features/students/enrollment-wizard/StepStudent.test.tsx` (1 arquivo contável).
  - Criar no teste um componente de poucas linhas que usa `useSession()` e só renderiza os filhos com `state.status === "ready"`; envolver o `<Harness>` com ele, dentro do `SessionProvider`.
  - `setup` e os casos ficam como estão: o `findByLabelText(/Nome completo/i)` passa a resolver só depois da sessão.
- Reuso: `useSession` de `@/features/auth/SessionProvider`.
- Riscos: nenhum em produção. Outros testes que montem telas sem o guarda podem ter a mesma corrida; não foram conferidos.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: montar o `Harness` só com a sessão pronta — cobre CA1, CA2. Prova de CA1, temporária e não commitada: contar os pedidos a `/units/reachable` e esperar os pendentes depois do `setup` (antes da correção: 2; depois: 1). Prova de CA2, de dentro de `frontend/`: `npx vitest run src/features/students/enrollment-wizard/StepStudent.test.tsx` 3 vezes, mais `npm run lint` e `npm run typecheck`.

## 6. Decisões

- D1: corrigir na montagem do teste, não só trocar o `getByLabelText` do CA4 por `findByLabelText` (caminho sugerido no comentário da issue). A troca deixaria a tela ainda poder recarregar no meio deste e dos outros casos. Alternativa descartada: mudar o `useApiQuery` para esperar a sessão, porque no app o `RequireSession` já garante isso.
- D2 (suposição): o aviso do MSW "request without a matching request handler", visto na mesma execução do CI, não é a causa da falha. Se for, o CI volta a falhar e a ocorrência volta à issue.

## Construção

- T1: `frontend/src/features/students/enrollment-wizard/StepStudent.test.tsx` (componente `Ready` em volta do `Harness`). Prova de CA1 (caso temporário, retirado depois): `/units/reachable` pedido 2 vezes antes e 1 vez depois, com o campo "Arquivo da Foto" na tela. Prova de CA2: `npx vitest run src/features/students/enrollment-wizard/StepStudent.test.tsx` 3 vezes, 15 de 15 em cada uma.
- `npm run lint` e `npm run typecheck`: passaram. Suíte inteira, build e demais provas: não rodam na construção (CI do PR).
- Contagem de arquivos contáveis: 1. Desvios: nenhum.

## Verificação

### Rodada 1 — OK — ca4102f362d0be552e91775414cced1a279715df

Base: `df5be764` (igual a `origin/dev`). Diff de código: só `StepStudent.test.tsx`.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 (R1) | PASSOU | Caso temporário meu (apagado depois): com a correção, `/units/reachable` pedido 1 vez, "Arquivo da Foto" presente no retorno do `setup` e em 60 amostras seguintes. Com o arquivo do `HEAD`, o mesmo caso conta 2 pedidos. |
| CA2 (R2) | PASSOU | 3 execuções seguidas do arquivo, 15 de 15 em cada; no diff nenhuma asserção foi removida ou mudada e não há espera por tempo. |

Comandos, de `frontend/`:

- `npx vitest run src/features/students/enrollment-wizard/StepStudent.test.tsx` (3 vezes): 15/15, 15/15, 15/15.
- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:estrutura`: saíram com 0.
- `npx vitest related src/features/students/enrollment-wizard/StepStudent.test.tsx --run`: 15/15.
- E2e, visual e back-end: não se aplicam (nenhuma tela nem código de produção mudou).

A estabilidade na suíte completa fica com o job `frontend` do CI, como a seção 3 prevê; a falha original não foi reproduzida local.

Achados obrigatórios: nenhum. Sugestões: nenhuma.

## Entrega

- O que muda: só o teste `StepStudent.test.tsx`. O passo do aluno é montado apenas com a sessão pronta, como no app; antes, a chegada da sessão refazia `/units/reachable` e a tela voltava a "Carregando…" no meio do caso CA4.
- Verificação: rodada 1 OK (arquivo 3 vezes, 15 de 15; lint, typecheck, build, test:estrutura e vitest related verdes).
- Decisão: corrigida a montagem do teste, não só o `getByLabelText` do CA4 (D1). Nenhum código de produção nem tela muda.
- Limitação: a falha original não foi reproduzida local; a estabilidade na suíte completa é provada pelo job `frontend` do CI.
