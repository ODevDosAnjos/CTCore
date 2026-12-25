# #407 · Suíte test:cov do front estoura 20 s com o paralelismo padrão: medir e estabilizar

Origem: issue #407 (`gh issue view 407`), com os três comentários do dono.
Tempos: especificar 6 · construir 76 (1 correção) · verificar 14 (regressão 8, 2 rodadas) · entregar 3

## 1. Objetivo

Fazer o `test:cov` do job `frontend` do CI passar sem "Test timed out", com um limite de processos medido e proporcional aos núcleos, sem deixar o `ci-gate` mais lento. Serve aos agentes e ao dono: hoje o CI é o único lugar onde a suíte inteira roda (AGENTS.md, "Quem roda o quê").

Fora do item:

- `PortalStates` "sem permissão no 403" (#1102): falha em 170 ms por asserção, não por estouro de tempo.
- Folga do job `frontend` sobre o `timeout-minutes` e divisão do job (#771).
- `AgendaPage` CA15 (#749).

Medido na especificação (25/12/2026):

- `frontend/vite.config.ts`: `maxWorkers` 6 no CI e 3 fora dele, `testTimeout` 20000. O runner `ubuntu-latest` de repositório público tem 4 vCPUs, ou seja, 6 processos em 4 núcleos.
- Passo `test:cov` em 8 execuções recentes verdes: 456, 457, 464, 472, 627, 640, 645 e 716 s (mediana perto de 550 s). Job inteiro: até 805 s, com limite de 900 s.
- Nas 40 execuções reprovadas mais recentes do CI, nenhum log do `frontend` traz "Test timed out". Os estouros recentes registrados são locais, com a máquina a 100%.

## 2. Requisitos

- R1: o `test:cov` passa 10 vezes seguidas no CI sem estouro de tempo, na configuração que fica na `dev` (D1).
- R2: o limite de processos no CI é proporcional aos núcleos (porcentagem), salvo se a medição mostrar que nenhuma porcentagem atende R3 (D2).
- R3: o tempo do `test:cov` no CI é comparado antes e depois e não fica mais lento sem necessidade.
- R4: o `testTimeout` global continua em 20000.
- R5: a cobertura exigida (limites de `coverage.thresholds`) não muda.

## 3. Critérios de aceite

- CA1 (R1): com a configuração escolhida, 10 execuções do `test:cov` no CI, no mesmo commit, têm zero "Test timed out". Reprovação por outra causa já com issue aberta (ex.: #1102) é anotada e a execução é repetida; ela não conta como estouro.
- CA2 (R2): `vite.config.ts` tem no CI um `maxWorkers` em porcentagem; fora do CI continua 3, e `VITEST_MAX_WORKERS` continua valendo. Se o resultado for manter 6, o arquivo do item traz a tabela que justifica.
- CA3 (R3): o arquivo do item traz a mediana do passo `test:cov` da configuração atual (6) e da escolhida, medidas na mesma rodada. Meta: escolhida menor ou igual à atual. Faixa aceitável: até 10% acima. Plano B: fora da faixa, a configuração não entra e fica a melhor que estiver na faixa (no limite, os 6 atuais).
- CA4 (R4, R5): o diff do item não muda `testTimeout` nem `coverage`.
- CA5 (limpeza): o workflow temporário de medição não existe no diff final do PR.

## 4. Plano técnico

- Teste/CI, `.github/workflows/tmp-407.yml` (a criar e apagar no próprio item): `on: push` só no branch `item/407-testcov-estouro-20s`; um job em `ubuntu-latest`, `timeout-minutes: 30`, `fail-fast: false`, `max-parallel: 8` (para não tomar os runners dos outros agentes); mesmos `checkout`, `setup-node` e `npm ci` do job `frontend` de `ci.yml`; depois `npx vitest run --coverage --maxWorkers=${{ matrix.workers }}` em `frontend/`. A opção de linha de comando vale sobre o `vite.config.ts`, sem mudar código para medir.
  - Rodada 1: `workers: [6, "100%", "75%", "50%"]` × `run: [1,2,3]`.
  - Rodada 2: a escolhida × `run: [1..10]`.
  - Tempo: duração do passo pela API (`gh api repos/ODevDosAnjos/ctcore/actions/runs/<id>/jobs`). Estouros: `gh run view <id> --log | grep -c "Test timed out"`.
- Configuração, `frontend/vite.config.ts`, `test.maxWorkers`: trocar o `6` do CI pela porcentagem escolhida e reescrever o comentário com os números medidos.
- Não mudam: `ci.yml`, `package.json`, `src/test/setup.ts`, back-end, banco, API e telas.
- Reutiliza: `VITEST_MAX_WORKERS` e o `maxWorkers` de #519/#1028.
- Riscos: menos processos deixam o job mais lento e perto do limite de 900 s (coberto por CA3); a variação entre runners é grande (456 a 716 s), por isso a comparação é na mesma rodada; empurrar o arquivo de workflow exige o escopo `workflow` no token do `gh`.

Telas que este item pode mudar: nenhuma.

## 5. Tarefas

- [x] T1: criar `tmp-407.yml`, commit e push no branch, rodar a rodada 1 (12 execuções) e registrar em "Construção" a tabela configuração × tempos × estouros, com o ID da execução. Cobre CA3. Prova: `gh run view <id> --json conclusion,jobs`.
- [x] T2: escolher a porcentagem (zero estouros; entre essas, a menor mediana, respeitando a faixa de CA3) e aplicá-la em `vite.config.ts`. Cobre CA2, CA3, CA4. Prova: `npm run lint && npm run typecheck` e, em `frontend/`, `npx vitest run src/components/tokens.test.ts`.
- [x] T3: rodada 2, 10 execuções da escolhida. Se algum arquivo estourar em 2 ou mais das 10, corrigir esse teste (sem `testTimeout` global) e repetir; se os estouros forem espalhados, tentar a próxima porcentagem na faixa, uma vez. Cobre CA1. Prova: `gh run view <id> --log | grep -c "Test timed out"` igual a 0.
- [x] T4: apagar `tmp-407.yml`, registrar os números finais e comentar em #771 o efeito no tempo do job. Cobre CA5. Prova: `git diff --stat origin/dev...HEAD` sem `.github/`.

## 6. Decisões

- D1 (decisão do agente; muda o critério de aceite): "verde 10 vezes seguidas" é provado no CI, por 10 execuções do mesmo commit, e mede estouro de tempo. Motivo: a suíte inteira não roda mais local em nenhuma fase (dono, 22/12) e 10 rodadas locais passam de 3 horas; falhas de outra causa têm issue própria. Alternativa: 10 rodadas locais, contrária ao AGENTS.md.
- D2 (decisão do agente): a porcentagem vale só no CI; fora dele ficam os 3 processos por agente (dono, 22/12). Alternativa: porcentagem também local, que com 4 agentes muda a conta aprovada.
- D3: #1102, #771 e #749 ficam fora, cada um na própria issue. Alternativa: juntar, o que mistura causas diferentes.
- Suposição: os estouros vêm de processos demais para os núcleos. Se a rodada 1 não mostrar estouro em nenhuma configuração, inclusive 6, a escolha é só pelo tempo, e 6 fica se nenhuma porcentagem estiver na faixa.

## Construção

Runner `ubuntu-latest` com 4 vCPUs (`nproc` = 4). Passo `test:cov` medido pela API de jobs; estouros por `grep -c "Test timed out"` no log de cada job.

Rodada 1, run 51798248000 (commit `6ec49037`):

| maxWorkers | tempos (s), execuções 1, 2, 3 | mediana (s) | estouros | reprovações |
| --- | --- | --- | --- | --- |
| 6 | 721, 741, 537 | 721 | 0 | nenhuma |
| 100% | 518, 596, 543 | 543 | 0 | nenhuma |
| 75% | 480, 719, 469 | 480 | 0 | execução 1: PortalStates (#1102) |
| 50% | 613, 561, 622 | 613 | 0 | nenhuma |

Rodada 2, run 51801908792 (commit `5bd9cf8c`, 75%), execuções 1 a 10: 721, 488, 767, 479, 482, 739, 685, 723, 560, 744 s; mediana 703 s; zero estouros nas 10. A execução 4 reprovou por PortalStates (#1102, asserção), repetida 2 vezes: reprovou igual na primeira (546 s) e passou na segunda (571 s), ambas sem estouro. As demais passaram com 4586 testes.

- T1 — arquivos: `.github/workflows/tmp-407.yml` (temporário) — prova: `gh run view 51798248000` → 11 jobs verdes, 1 vermelho (#1102), zero estouros
- T2 — arquivos: `frontend/vite.config.ts` (`maxWorkers` do CI: 6 → "75%") — prova: `npm run lint` e `npm run typecheck` verdes; `npx vitest run src/components/tokens.test.ts` → 63 passed
- T3 — prova: `gh run view 51801908792` → 10 de 10 com zero "Test timed out"
- T4 — `tmp-407.yml` apagado (commit `4c477ecb`); comentário em #771 — prova: `git diff --stat origin/dev...HEAD` → só `frontend/vite.config.ts`

Testes do item: as execuções acima; nenhum teste novo (mudança só de configuração).
Desvios:
- Commits e push feitos nesta fase (`6ec49037`, `5bd9cf8c`, `4c477ecb`), porque T1 e T3 só rodam no CI com o arquivo no branch.
- A comparação de CA3 (721 → 480 s) vem de 3 execuções por configuração; nas 10 execuções de 75% a mediana foi 703 s. A variação entre runners (cerca de 480 ou 720 s) é maior que a diferença entre configurações: o que está provado é que 75% não estoura e não piora, não que acelera.
- Nenhuma configuração estourou, nem 6 (suposição da seção 6): a escolha foi pelo tempo.
- O branch sai de `origin/dev` anterior à correção da #1102 (`481db7ac`, #1129); a entrega traz a `dev` antes do PR.

### Correção da entrega

Rodada de correção 1 (causa: `ambiente`). CI do PR #1130, run 51808622470: o job `frontend` foi cancelado no limite de 15 min, com o `test:cov` verde (393 arquivos, 4588 testes; passo com cerca de 737 s). As medições do item rodaram no `tmp-407.yml`, com limite de 30 min.

- `timeout-minutes` do job `frontend`: 15 → 25 — arquivos: `.github/workflows/ci.yml`, `README.md` (lista de limites) — prova: só o CI do PR (não há teste local do limite); ainda não rodou.
- Desvio: a seção 1 ("Fora do item", folga do job em #771) e o plano ("Não mudam: `ci.yml`") deixam de valer só quanto a este número. Decisão do agente: subir o limite, como o `README.md` manda quando um job estoura. Alternativas: reduzir a suíte (é a #771, que continua aberta) ou repetir o CI até caber (o estouro volta). O cancelamento aos 15 min já acontecia com 6 processos (PR 1024, comentário em #771).

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 97ccd74b34c03a7bc3b35985bd41993cdbc1f8d2

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Logs de todos os jobs e tentativas do run 51801908792 (75%, commit `5bd9cf8c`) baixados pela API: zero "Test timed out"/"Hook timed out"/"Worker exited". 9 execuções passaram com 4586 testes; a 4 reprovou 2 vezes só em `PortalStates` "sem permissão no 403" (#1102, fechada, correção na `dev`) e passou na 3ª tentativa. |
| CA2 | PASSOU | Diff de `vite.config.ts`: CI `"75%"`, fora do CI 3, `VITEST_MAX_WORKERS` mantido. `CI=1 npx vitest run src/components/tokens.test.ts` aceita o valor (63 passaram). |
| CA3 | PASSOU | Durações do passo pela API (run 51798248000): 6 → 721, 741, 537 (mediana 721); 75% → 480, 719, 469 (mediana 480). Tabela do item confere. Nas 10 de 75% a mediana é 703, ainda menor ou igual a 721. |
| CA4 | PASSOU | Diff não toca `testTimeout` (20000) nem `coverage`. |
| CA5 | PASSOU | `git diff --stat 20678b49 97ccd74b`: só `vite.config.ts` e o arquivo do item; `tmp-407.yml` não está na árvore. |

Comandos (em `frontend/`): `npm run lint`, `npm run typecheck`, `npm run build` verdes; `npm run test:estrutura` → 977 passaram (45 arquivos); `npx vitest run src/components/tokens.test.ts` → 63 passaram. `vitest related` não se aplica: o único arquivo alterado é a configuração, que puxaria a suíte inteira (só CI). Sem tela, e2e e visual não se aplicam; sem mudança no back-end.
Achados:
- sugestão, código, `frontend/vite.config.ts` comentário do `maxWorkers` — "480 s" vem de 3 execuções; nas 10 de 75% a mediana foi 703 s (variação entre runners maior que o ganho). O comentário poderia dizer que não há ganho garantido.

### Rodada 2 — OK — 25/12/2026, estado 5d9b93eca33af9486394e0119ffa5a75396e8ef9

Depois da correção 1 da entrega (`timeout-minutes` do job `frontend`: 15 → 25).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Mantido da rodada 1 (`vite.config.ts` sem mudança desde `5bd9cf8c`). No CI do PR, run 51808622470, o log do job `frontend` tem 393 arquivos de teste passando e zero "Test timed out"/"Hook timed out"/"Worker exited". |
| CA2 | PASSOU | `CI=1 npx vitest run src/components/tokens.test.ts` → 63 passaram com `"75%"`. |
| CA3 | PASSOU | Mantido da rodada 1. |
| CA4 | PASSOU | Diff contra `481db7ac` não toca `testTimeout` nem `coverage`. |
| CA5 | PASSOU | `git diff --stat 481db7ac 5d9b93ec`: `ci.yml`, `README.md`, `vite.config.ts` e o arquivo do item; sem `tmp-407.yml`. |

Correção conferida: `ci.yml` muda só `timeout-minutes` do job `frontend` (25) e o `README.md` diz o mesmo número. No run 51808622470 o job foi cancelado aos 15 min com o `test:cov` terminando aos 14 min 55 s do job (passo de 737 s); o maior passo medido no item foi 767 s, então 25 min deixa folga. O limite novo só é provado pelo CI do PR, que ainda não rodou com ele; como o diff toca `.github/`, o PR também vai rodar os jobs de back-end.
Comandos (em `frontend/`): `npm run lint`, `npm run typecheck`, `npm run build` verdes; `npm run test:estrutura` → 979 passaram (45 arquivos); `tokens.test.ts` → 63 passaram, com e sem `CI=1`. Sem tela nem mudança no back-end.
Achados:
- sugestão, especificação, seções 1 e 4 do item — ainda dizem que o limite do job fica na #771 e que `ci.yml` não muda; o desvio está registrado em "Correção da entrega". Citar o 15 → 25 na descrição do PR.
- sugestão, código, `frontend/vite.config.ts` (mantida da rodada 1).

## Entrega

- Muda: `frontend/vite.config.ts`, `maxWorkers` do CI de 6 para `"75%"`. Fora do CI continua 3 e `VITEST_MAX_WORKERS` segue valendo. Sem mudança de `testTimeout`, de `coverage`, de testes ou de telas.
- Prova: verificação rodada 1 OK (estado `97ccd74b`); 10 execuções do `test:cov` no CI com 75% e zero "Test timed out" (run 51801908792). `lint`, `typecheck`, `build` e `test:estrutura` verdes.
- Decisões (ver "Decisões" acima): D1 (10 execuções no CI, não local), D2 (porcentagem só no CI), D3 (#1102, #771 e #749 fora). Nenhuma configuração estourou; a escolha foi pelo tempo (mediana 703 s com 75%, contra 721 s com 6).
- Limitações: o ganho de tempo não é garantido, porque a variação entre runners (480 a 720 s) é maior que a diferença entre configurações. O workflow temporário `tmp-407.yml` entrou e saiu da branch (commits `6ec49037`, `5bd9cf8c`, `4c477ecb`), e o diff final não o tem.
- Regressão local: não rodada na entrega; a construção não roda a regressão e o CI do PR é a prova (`AGENTS.md`, "Quem roda o quê").
