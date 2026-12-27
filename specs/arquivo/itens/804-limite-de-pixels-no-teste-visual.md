# 804 — Teste visual: limite pequeno de pixels no lugar da tolerância zero

Origem: issue #804 (Sprint 10.5, etiqueta `técnica`; "fazer antes da #775"). Branch: `item/804-limite-de-pixels-no-teste-visual`.
Tempos: especificar 5 min · construir 6 min · verificar 9 min (regressão 8 min, 1 rodada) · entregar 3 min

## 1. Objetivo

O teste visual reprova qualquer pixel diferente (`maxDiffPixelRatio: 0`). Na #774, quase todas as rodadas de correção vieram de ruído do teste (14 px em `dia-sem-aula-novo 390 claro`), não de defeito do produto. O item troca a tolerância zero por um limite absoluto pequeno de pixels, escolhido por medição nos artefatos `visual-diff` do CI, mantendo `threshold: 0.05`.

Fora do escopo: máscaras, `retries`, mudança no código das telas, nas referências ou em `visual:canvas` (comparação com o canvas, que tem limite próprio). Os dois projetos de `playwright.visual.config.ts` (#564) ficam como estão.

## 2. Requisitos

- R1: `expect.toHaveScreenshot` em `frontend/playwright.visual.config.ts` usa `maxDiffPixels` em vez de `maxDiffPixelRatio: 0`, com `threshold: 0.05` mantido (D1, D2).
- R2: o valor de `maxDiffPixels` sai da medição nos artefatos `visual-diff` dos últimos runs do CI: fica acima do maior ruído sem mudança de produto e abaixo da menor mudança real (D3).
- R3: os números medidos (maior ruído, menor mudança real, limite escolhido) ficam registrados num comentário da issue #804.
- R4: a suíte visual inteira passa no CI sem regerar nenhuma referência.

## 3. Critérios de aceite

- CA1 (R1): dado o diff, então a única mudança em `playwright.visual.config.ts` é `maxDiffPixelRatio: 0` virar `maxDiffPixels: <N>`; `threshold`, `animations`, `caret`, `retries` e os dois projetos não mudam, e não há `mask` nem `waitForTimeout`.
- CA2 (R2, R3): dado o comentário na #804, então ele traz o maior ruído medido (px e caso), a menor mudança real medida (px e caso), as execuções analisadas e o limite escolhido, com `ruído < limite < menor mudança real`.
- CA3 (R2): dado o limite, quando uma mudança de cor de botão ou o hover de caixinha (cerca de 60 px, medido na #774) é comparado, então reprova; o ruído de 14 px passa.
- CA4 (R4): dado o PR, então `git diff --stat` não mostra arquivo em `frontend/visual/referencias` e o job `visual` do CI (suíte inteira) passa; o resultado vai no comentário de merge (`Visual do CI: suíte inteira → passou`).

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam.
- Arquivos: `frontend/playwright.visual.config.ts` (linha `expect`: `maxDiffPixelRatio: 0` vira `maxDiffPixels: <N>`; atualizar o comentário do motivo). Para registro, os especificados antigos (`specs/itens/416-*`, `564-*`) não mudam.
- Medição: `gh run list --workflow ci.yml --branch dev` e as branches recentes (#774); `gh run download <run> -n visual-diff-<n>` baixa `frontend/test-results` (imagens `*-diff.png`, `*-actual.png`). Contar os pixels diferentes entre `*-expected.png` e `*-actual.png` (o Playwright imprime "N pixels (ratio ...) are different" no log do job: `gh run view <run> --log-failed | grep "pixels"`, mais simples que contar imagem). Só entram falhas sem mudança de produto (ruído) e falhas de mudança real intencional.
- Reuso: o log do Playwright com a contagem de pixels; nada a criar.
- Riscos: se todas as amostras reais forem pequenas (por exemplo, mudança de 1 caractere abaixo de 20 px), o limite 20 deixaria passar mudança real; por isso a medição vem antes do número (D3). Ruído que vem do estado da tela (barra de carregamento, hover) não é corrigido por este item.

## 5. Tarefas

- [x] T1: medir nos artefatos e logs do CI (runs da #774 e da `dev`) o maior ruído sem mudança de produto e a menor mudança real, e escolher o limite — cobre CA2, CA3 — prova: números e comando de cada medição anotados no comentário da #804 (`gh issue comment 804`).
- [x] T2: trocar `maxDiffPixelRatio: 0` por `maxDiffPixels: <N>` em `frontend/playwright.visual.config.ts`, com comentário curto citando a #804 — cobre CA1 — prova: `git diff frontend/playwright.visual.config.ts` e `cd frontend && npm run typecheck`.
- [x] T3: conferir que nenhuma referência mudou — cobre CA4 — prova: `git diff --stat dev -- frontend/visual/referencias` vazio. A suíte inteira roda só no CI (`AGENTS.md`).

## 6. Decisões

- D1: `maxDiffPixels` em vez de `maxDiffPixelRatio`. Motivo: o pedido é um limite absoluto, e o ratio cresce com a altura da tela (390 px e 1440 px teriam tolerâncias diferentes). Alternativa descartada: ratio pequeno (foi o `0.001` do #416).
- D2: remover `maxDiffPixelRatio: 0`, não deixá-lo junto. Motivo: no Playwright os dois limites valem ao mesmo tempo e o ratio 0 continuaria reprovando.
- D3: ponto de partida 20, ajustado pela medição. Faixa aceitável: de 15 a 40 px, sempre acima do maior ruído e abaixo da menor mudança real medida. Plano B: se o ruído medido passar de 40 px ou ficar perto da menor mudança real, manter 20, registrar na issue e abrir issue `técnica` para tratar a causa do ruído (marco "Manutenção · Dívida técnica"), em vez de subir o limite.
- Suposição: os artefatos `visual-diff` dos últimos runs ainda existem (retenção do GitHub). Se tiverem expirado, a medição usa o log do job e os números da #774 que a issue já traz (ruído 14 px, hover cerca de 60 px, botão com outra cor milhares de px); o limite fica em 20.
- Observação para o backlog: a #804 não tem linha em `specs/backlog.md`; ela deve entrar antes da #775 (que a issue pede). Não alterado aqui.

## Construção

- T1 — comentário na issue 804 — prova: `gh run view <run> --log-failed` nos 6 runs da #774; ruído 14 px (dia-sem-aula-novo 390 claro), menor mudança real 40 px (administradores-alterar-unidades) → limite 20.
- T2 — arquivos: `frontend/playwright.visual.config.ts` — prova: `npm run typecheck` → ok. O comentário cita "issue 804" (sem #) por causa da regra de #NNN em comentário do front.
- T3 — prova: `git diff --stat dev -- frontend/visual/referencias` → vazio.
Testes do item: sem teste novo (só configuração); suíte visual inteira só no CI.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 2026-11-30, estado e101c9f2edf71743866b28ca5f48ddd916e0cd5c

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | diff de playwright.visual.config.ts: só `maxDiffPixelRatio: 0` → `maxDiffPixels: 20` e comentário; threshold, animations, caret, projetos intactos; sem mask/waitForTimeout |
| CA2 | PASSOU | comentário na #804 (autor ODevDosAnjos): ruído 14 px (dia-sem-aula-novo 390 claro), menor real 40 px (administradores-alterar-unidades), 6 runs, limite 20 (14 < 20 < 40) |
| CA3 | PASSOU | 20 < 40 e < ~60 (hover): reprova; 14 passa (por aritmética do limite; sem execução visual local, que é só do CI) |
| CA4 | NÃO CONFERIDO (só CI) | `git diff --stat dev -- frontend/visual/referencias` vazio; job `visual` fica para o CI do PR |

Comandos: `npm run lint && typecheck && build` → ok; `npm test` → 3208 passaram.
Visual: no CI do PR.
Achados:
- sugestão, código, playwright.visual.config.ts — o ruído (14 px) tem folga pequena para o limite 20; se aparecer ruído maior no CI, ver D3 (plano B).

## Entrega

- Muda: `frontend/playwright.visual.config.ts` troca `maxDiffPixelRatio: 0` por `maxDiffPixels: 20` (comentário cita a issue 804); `threshold: 0.05` e o resto da configuração ficam iguais. Backlog: linha da #804 em "feito", antes da #775.
- Medição (T1, no comentário da #804): ruído máximo sem mudança de produto 14 px (dia-sem-aula-novo 390 claro); menor mudança real 40 px (administradores-alterar-unidades); limite 20.
- Verificação: rodada 1 OK (lint, typecheck, build, `npm test` 3208 passando). CA4 (suíte visual inteira, sem regerar referências) fica para o job `visual` do CI.
- Limitação: o limite 20 tem folga pequena acima do ruído de 14 px. Se o CI mostrar ruído maior, seguir o plano B da D3.
