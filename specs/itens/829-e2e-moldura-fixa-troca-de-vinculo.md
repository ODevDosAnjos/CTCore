# 829 — Técnica · e2e moldura-fixa "troca de vínculo lê as permissões de novo" reprova local na dev limpa e passa no CI

Origem: issue #829 (e o comentário do dono nela). Branch: `item/829-e2e-moldura-fixa-local`.

Tempos: especificar 2 · construir 3 · verificar 7 (regressão 6) · entregar 2 (1 rodada)

## 1. Objetivo

Deixar o e2e "troca de vínculo leva ao Início do vínculo novo e lê as permissões de novo" estável no ambiente local, para `npm run e2e` não reprovar sem defeito do item em teste.

Fora do escopo: código de produto, os outros testes de `moldura-fixa.spec.ts` e a configuração do Playwright.

## 2. Requisitos

- R1: o teste passa local 5 de 5 vezes, em sequência, com um worker, e continua verde no CI.
- R2: o teste continua reprovando se as permissões não forem lidas de novo depois da troca de vínculo (D1).

## 3. Critérios de aceite

- CA1 (R1): dado o servidor de desenvolvimento com MSW, quando o caso roda com `--workers=1 --repeat-each=5`, então dá 5 de 5; no PR, o job `e2e` passa.
- CA2 (R2): dado o teste alterado, quando a contagem de `/permissions` não passa de `base` dentro do tempo do `expect` (5 s), então o teste reprova.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Arquivos: `frontend/e2e/moldura-fixa.spec.ts`, no caso "troca de vínculo..." (linha 105): a última asserção, `expect(reads.n).toBeGreaterThan(base)`, passa a `await expect.poll(() => reads.n).toBeGreaterThan(base)`.
- Reuso: o mesmo `expect.poll` que o caso já usa para calcular `base`.
- Riscos: se a falha voltar com o `poll` (leitura nunca chega em 5 s), a causa não é corrida do teste: conferir a troca de vínculo em `SessionProvider` (`clearQueries`) e `useLoadPermissions`, sem aumentar o tempo.

Medição na especificação (24/12/2026, sem diff, base `82b7c7e9`): o caso passou 5 de 5 com o comando de T1. A falha relatada (3 de 3 em `7b8d3f12`) não se reproduz mais; o #889 (cache de consultas) mudou depois disso a leitura das permissões e a troca de vínculo. A asserção direta continua sujeita a corrida, porque o evento do pedido chega à parte do que o DOM mostra.

## 5. Tarefas

- [x] T1: trocar a asserção final por `expect.poll` — cobre CA1, CA2 — prova: em `frontend/`, `npm run e2e:full -- moldura-fixa.spec.ts -g "lê as permissões de novo" --workers=1 --repeat-each=5` (5 de 5), mais `npm run lint && npm run typecheck`. CA2 é conferido pela leitura da asserção (`toBeGreaterThan(base)` mantido); o job `e2e` do CI é do PR.

## 6. Decisões

- D1: usar `expect.poll` na asserção final, mantendo `> base`. Alternativas descartadas: fechar sem mudança (hoje passa, mas a corrida fica no teste), `>= base` (deixaria de provar a releitura) e `waitForTimeout` (tempo fixo).
- D2: a prova usa `npm run e2e:full` com filtro, e não o `npx playwright test e2e/moldura-fixa.spec.ts:105` da issue, porque o AGENTS.md proíbe chamar o Playwright direto (fura a fila dos testes pesados). É o mesmo caso, com as 5 repetições.
- Suposição: a falha de 3 de 3 da issue sumiu com mudanças posteriores na `dev`; a causa dela não foi refeita no commit antigo. Se voltar, vale o que está em "Riscos".

## Construção

- T1 — arquivos: `frontend/e2e/moldura-fixa.spec.ts` (asserção final do caso "troca de vínculo...") — prova: em `frontend/`, `npm run e2e:full -- moldura-fixa.spec.ts -g "lê as permissões de novo" --workers=1 --repeat-each=5` → 5 de 5 (33,6 s); `npm run lint` e `npm run typecheck` → sem erros.

Testes do item: os de T1. O job `e2e` do CI (CA1) é do PR e não rodou aqui.
Desvios: o e2e rodou em primeiro plano com tempo máximo de 10 minutos (limite da ferramenta), abaixo dos 55 do AGENTS.md, com a fila conferida livre antes.
Arquivos contáveis: 1.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado 2d38c6a1f5f265cab8bfa7449c76e3901cc793bc

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | local: caso com `--workers=1 --repeat-each=5` → 5 de 5 (35,9 s); arquivo inteiro → 8 de 8. O job `e2e` do CI é do PR |
| CA2 | PASSOU | leitura do diff: `await expect.poll(() => reads.n).toBeGreaterThan(base)` mantém `> base` e, com o tempo padrão do `expect` (a asserção não passa outro), reprova se a contagem não passar |

Comandos (em `frontend/`): `npm run lint`, `typecheck`, `build`, `test:estrutura` (960 testes) → 0; `npx vitest related e2e/moldura-fixa.spec.ts --run --passWithNoTests` → nenhum teste afetado; `npm run e2e:full -- moldura-fixa.spec.ts -g "lê as permissões de novo" --workers=1 --repeat-each=5` → 5 de 5; `npm run e2e:full -- moldura-fixa.spec.ts --workers=1` → 8 de 8. Visual: não se aplica (nenhuma tela muda). Back-end não tocado.
Desvios: e2e em primeiro plano com tempo máximo de 10 minutos (limite da ferramenta), com a fila conferida livre antes.
Achados: nenhum.

## Entrega

Troca a última asserção do caso "troca de vínculo leva ao Início do vínculo novo e lê as permissões de novo" (`frontend/e2e/moldura-fixa.spec.ts`) de `expect(reads.n).toBeGreaterThan(base)` para `await expect.poll(() => reads.n).toBeGreaterThan(base)`. Nenhuma tela, API ou código de produto muda.

Verificação: rodada 1 OK (estado 2d38c6a1f5f265cab8bfa7449c76e3901cc793bc). Local: caso com 5 repetições 5 de 5; arquivo inteiro 8 de 8; lint, typecheck, build e test:estrutura verdes. CA1 também depende do job `e2e` do CI no PR.

Decisões: D1 e D2 em "Decisões" (`expect.poll`, e prova pelo `e2e:full` com filtro).

Limitações: a causa da falha original (3 de 3 em `7b8d3f12`) não foi refeita no commit antigo; o `poll` cobre a corrida, mas se a leitura nunca chegar em 5 s, a causa é em `SessionProvider`/`useLoadPermissions` (ver "Riscos").

Regressão local: a regressão reduzida da verificação (sem falha nova) não reexecutou nada aqui, porque a base não avançou desde a verificação.
