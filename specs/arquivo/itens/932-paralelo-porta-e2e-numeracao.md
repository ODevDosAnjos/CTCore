# 932 — Técnica · Trabalho em paralelo: porta do e2e por worktree e numeração sem colisão

Origem: issue #932 (técnica, decisão do dono de 11/12/2026), `AGENTS.md` ("Trabalho em paralelo", "Comandos"). Branch: `item/932-paralelo-porta-e2e-numeracao`.

Tempos: especificar 5 · construir 17 (1 correção) · verificar 78 (regressão 70) (2 rodadas) · entregar 4 (estimado, sem marca de início)

## 1. Objetivo

Deixar mais de um agente rodar o loop ao mesmo tempo, cada um numa worktree: (1) o e2e de cada worktree sobe o Vite na própria porta, sem usar por engano o servidor de outra; (2) um comando rápido, rodado no CI, reprova migração do Flyway ou seed com número repetido, que o Git não acusa e hoje só o CI descobriria tarde. Depois disso, o `AGENTS.md` deixa de dizer que só um agente roda.

Fora do escopo: o teste visual (roda no container, porta 5174 dentro dele, sem o problema); renumerar o que já existe; a regra de renumeração do item (já está no `AGENTS.md`, "Número repetido"); mudança de qualquer tela, API ou banco.

Telas que este item pode mudar: nenhuma. Nenhum caso visual, e2e (spec), MSW ou OpenAPI muda.

## 2. Requisitos

- R1: fora do CI, a porta do e2e vem de `E2E_PORT`; sem ela, é derivada do caminho da pasta `frontend/` (faixa 5200 a 5299), sempre a mesma para a mesma pasta e, na prática, diferente entre worktrees (D1).
- R2: no CI (`CI` definido) a porta continua 5173 (e `E2E_PORT` é ignorada).
- R3: `baseURL`, comando do Vite e `url` do `webServer` usam a mesma porta; `reuseExistingServer` só reaproveita o servidor dessa porta (D2).
- R4: `infra/scripts/numeracao.sh` reprova duas migrações com a mesma versão (`V<n>__`) e dois seeds com o mesmo número (`NN-`), nomeando os arquivos em conflito, e passa na `dev` atual.
- R5: o script tem prova (`numeracao.test.sh`, no padrão dos outros `*.test.sh`) com casos de migração repetida, seed repetido e árvore sem repetição.
- R6: o CI roda a prova e a conferência no job `security` (roda em todo PR, qualquer pasta tocada).
- R7: `AGENTS.md` perde a frase "Até a issue técnica ... só um agente roda" e cita a conferência em "Comandos" e em "Número repetido".

## 3. Critérios de aceite

- CA1 (R1): com `CI` e `E2E_PORT` ausentes, a porta calculada fica entre 5200 e 5299 e é igual em duas execuções; duas pastas diferentes (ex.: duas worktrees do repositório) dão portas diferentes.
- CA2 (R1): com `E2E_PORT=5250` fora do CI, a porta é 5250.
- CA3 (R2): com `CI=true`, a porta é 5173 mesmo com `E2E_PORT` definida.
- CA4 (R1, R3): duas worktrees rodando `npm run e2e` ao mesmo tempo sobem o Vite em portas diferentes e as duas passam; prova registrada no arquivo do item (portas, spec rodado e resultado).
- CA5 (R4, R5): árvore com `V5__a.sql` e `V5__b.sql` reprova (saída cita os dois arquivos); árvore com `07-a.sql` e `07-b.sql` em `infra/seed` reprova; árvore sem repetição passa.
- CA6 (R4): `bash infra/scripts/numeracao.sh` na raiz da `dev` atual sai com 0.
- CA7 (R6): o `ci.yml` tem os dois passos (prova e conferência) no job `security`.
- CA8 (R7): `grep "só um agente roda" AGENTS.md` não acha nada; "Comandos" cita `bash infra/scripts/numeracao.sh`.

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam.
- `frontend/playwright.config.ts` (visto): trocar o `5173` fixo (baseURL, `command`, `url`) por uma constante `porta`: `CI` → 5173; senão `Number(process.env.E2E_PORT)` se válida; senão 5200 + soma dos códigos do `process.cwd()` normalizado (barras e caixa, para igualar no Windows) módulo 100. A função fica em `frontend/e2e/porta.ts` (a criar; `e2e` já está no `tsconfig.node.json`; o Playwright só carrega `*.spec.ts` como teste) para ter teste unitário.
- `frontend/src/test/e2ePorta.test.ts` (a criar): CA1 a CA3 em Vitest, com `process.env` e caminhos passados como argumento (função pura `portaDoE2e(env, pasta)`), sem ler o disco.
- `infra/scripts/numeracao.sh` (a criar): `numeracao.sh [raiz]` (padrão: raiz do repositório). Lista `backend/src/main/resources/db/migration/V*__*.sql`, extrai a versão (`V<n>`, `n` inteiro) e `infra/seed/NN-*.sql`, extrai `NN` (inteiro, para `07` e `7` colidirem); com `sort | uniq -d`, imprime cada número repetido com os arquivos e sai 1; senão imprime "Numeração sem repetição" e sai 0. Só `bash` e coreutils (roda no Git Bash e no ubuntu do CI).
- `infra/scripts/numeracao.test.sh` (a criar): monta árvores temporárias (`mktemp -d`) no padrão de `osv-high.test.sh` (função `check nome código trecho`) com os casos da CA5.
- `.github/workflows/ci.yml` (visto, job `security`, linhas ~180-192): dois passos novos junto das outras provas: "Prova da conferência de numeração" (`bash infra/scripts/numeracao.test.sh`) e "Numeração de migrações e seeds sem repetição" (`bash infra/scripts/numeracao.sh`). O checkout de PR é o merge com a `dev`, então pega a colisão contra o que a `dev` ganhou depois do branch.
- `AGENTS.md` (visto): remover a frase da linha 60 ("Até a issue técnica ... só um agente roda."); em "Número repetido", citar o comando; em "Comandos", linha nova para `bash infra/scripts/numeracao.sh` (e `numeracao.test.sh`) e nota da porta do e2e (`E2E_PORT`, faixa 5200-5299, CI 5173).
- `README.md` linha 78 e `frontend/README.md` linha 10: sem mudança (falam de `npm run dev`, que continua 5173); `frontend/README.md` ganha uma linha sobre `E2E_PORT` na tabela de comandos.
- Reuso: padrão dos `*.test.sh` existentes; `playwright.visual.config.ts` não muda (porta 5174 só dentro do container).
- Riscos: dois caminhos podem cair na mesma porta (1 em 100): aí o segundo e2e reaproveita o servidor do primeiro; saída documentada: `E2E_PORT=<outra>` (D2). Windows: `process.cwd()` vem com `\` e letra de unidade em caixa variável, por isso a normalização.

## 5. Tarefas

- [x] T1: criar `infra/scripts/numeracao.sh` e `numeracao.test.sh` (R4, R5; CA5, CA6). Prova: `bash infra/scripts/numeracao.test.sh && bash infra/scripts/numeracao.sh`.
- [x] T2: passos no `ci.yml` (R6; CA7). Prova: `grep -n numeracao .github/workflows/ci.yml` mostra os dois passos.
- [x] T3: `frontend/e2e/porta.ts` + `frontend/src/test/e2ePorta.test.ts` e uso em `playwright.config.ts` (R1 a R3; CA1 a CA3). Prova: `cd frontend && npx vitest run src/test/e2ePorta.test.ts` e `npm run lint && npm run typecheck`.
- [x] T4: `AGENTS.md` e `frontend/README.md` (R7; CA8). Prova: `grep` da CA8.
- [x] T5: prova do CA4: duas worktrees (esta e uma temporária de `origin/dev`, removida ao fim) rodando `npm run e2e -- e2e/<um spec @critical curto>` ao mesmo tempo; registrar portas e resultado em "Construção". Uma delas pode usar a pasta atual e a outra `E2E_PORT` diferente caso as portas calculadas coincidam (registrar). Não vale a suíte inteira.

## 6. Decisões

- D1: a derivação é uma soma simples dos códigos do caminho módulo 100, não um hash criptográfico. Motivo: determinística, curta, sem dependência. Alternativa: `crypto.createHash` (mesmo efeito, mais código).
- D2: `reuseExistingServer` fica `!CI` como hoje; o que muda é que a porta agora é da pasta, então só se reaproveita servidor da própria pasta, exceto na colisão de 1 em 100, resolvida com `E2E_PORT`. Alternativa: nunca reaproveitar (mais seguro, mas quebra o uso de `npm run dev` já aberto na porta, que o dono usa hoje com `E2E_PORT`); fica como está.
- D3: a conferência roda só no job `security` (sempre executa), não nos jobs `backend`/`frontend` condicionados por pasta, porque o seed e a migração podem vir de itens que só tocam `infra/seed`. Alternativa: no `changed-areas`, mais acoplamento sem ganho.
- D4: números comparados como inteiro (`07` = `7`), para não deixar passar `V7__` e `V07__`. Migração do Flyway com `V07__` hoje não existe; só protege.
- D5: a conferência vê só o que está na árvore do PR (merge com a `dev`); não consulta branches de outros agentes. A reserva de número entre agentes continua sendo o "próximo livre da `dev`" do `AGENTS.md`; o script é a rede de segurança.

## Construção

- T1 — arquivos: `infra/scripts/numeracao.sh`, `infra/scripts/numeracao.test.sh` — prova: `bash infra/scripts/numeracao.test.sh && bash infra/scripts/numeracao.sh` → 5 casos ok (sem repetição, migração igual, `V7`/`V07`, seed igual, saída cita os dois arquivos); `numeracao.sh` na árvore atual: "Numeração sem repetição", saída 0.
- T2 — arquivos: `.github/workflows/ci.yml` — prova: `grep -n numeracao .github/workflows/ci.yml` → linhas 190 e 192, dois passos no job `security`.
- T3 — arquivos: `frontend/e2e/porta.ts`, `frontend/src/test/e2ePorta.test.ts`, `frontend/playwright.config.ts` — prova: `npx vitest run src/test/e2ePorta.test.ts` → 4 de 4 passam; `npm run lint` e `npm run typecheck` sem erro.
- T4 — arquivos: `AGENTS.md`, `frontend/README.md` — prova: `grep -c "só um agente roda" AGENTS.md` → 0; "Comandos" cita `bash infra/scripts/numeracao.sh`; "Número repetido" também.
- T5 — prova do CA4: duas worktrees (esta e uma temporária do mesmo HEAD com os dois arquivos da porta copiados, já removida) rodaram ao mesmo tempo `npm run e2e -- e2e/area-indisponivel.spec.ts`. Portas calculadas: 5270 (esta) e 5271 (temporária), sem `E2E_PORT`. Resultado: as duas `1 passed`. Observação: a primeira tentativa da temporária usou `node_modules` por junção (cache do Vite compartilhado com esta) e falhou por timeout só em concorrência; com `node_modules` próprio (cópia) passou. Não é defeito do item: cada worktree real tem o próprio `npm ci`.

Testes do item: `bash infra/scripts/numeracao.test.sh` → ok; `npx vitest run src/test/e2ePorta.test.ts` → 4 passam; `npm run lint` e `npm run typecheck` → limpos; e2e do spec acima nas duas worktrees → passa.
Regressão: não roda nesta fase (AGENTS.md, "Quem roda o quê").
Desvios: nenhum.
Não é do item: nenhum.

### Correção da entrega
- CI do PR #934: `image-frontend` falhou em `npm run build` (`TS2307: Cannot find module '../../e2e/porta'`), porque `frontend/.dockerignore` exclui `e2e/` e o teste em `src/test` e o `playwright.config.ts` importavam `e2e/porta.ts` (causa: produto; o local não pegou por ter `e2e/`). Corrigido movendo o arquivo para `frontend/playwright.porta.ts` (onde o plano e a T3 dizem `frontend/e2e/porta.ts`, vale este caminho) — arquivos: `frontend/playwright.porta.ts` (renomeado), `frontend/playwright.config.ts`, `frontend/src/test/e2ePorta.test.ts`, `frontend/tsconfig.node.json` — prova: `npm run lint`, `npm run typecheck`, `npm run build` limpos; `npx tsc -b --noEmit` com `e2e/` removido temporariamente (como na imagem) → 0 erros; `npx vitest run src/test/e2ePorta.test.ts` → 4 passam.
- CI pegou o que o local não pegou: build da imagem do front sem a pasta `e2e/`.

## Verificação

### Rodada 1 — OK — 2026-12-11, estado 2340d08fc09b5d1f8300b61ee71df619349fffef

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `e2ePorta.test.ts`: faixa 5200-5299, estável, duas pastas diferem (4 de 4 passam) |
| CA2 | PASSOU | mesmo teste, `E2E_PORT=5250` → 5250 |
| CA3 | PASSOU | mesmo teste, `CI=true` + `E2E_PORT` → 5173 |
| CA4 | PASSOU | registro da construção (portas 5270 e 5271, `1 passed` nas duas); reconferido aqui: `npm run e2e -- e2e/area-indisponivel.spec.ts` → 1 passed (13,6 s) na porta derivada da pasta |
| CA5 | PASSOU | `bash infra/scripts/numeracao.test.sh` → 5 casos ok (migração igual, `V7`/`V07`, seed igual, cita os dois arquivos, sem repetição) |
| CA6 | PASSOU | `bash infra/scripts/numeracao.sh` na árvore atual → "Numeração sem repetição", saída 0 (nenhuma migração fora do padrão `V<n>__`) |
| CA7 | PASSOU | `ci.yml` diff: dois passos no job `security` |
| CA8 | PASSOU | `grep -c "só um agente roda" AGENTS.md` → 0; "Comandos" e "Número repetido" citam `bash infra/scripts/numeracao.sh` |

Comandos: `bash infra/scripts/numeracao.test.sh` ok; `numeracao.sh` ok; `npx vitest run src/test/e2ePorta.test.ts` 4 passam; `npm run lint` e `npm run typecheck` limpos; `npm run build` ok; `npm test` 315 arquivos, 3717 testes passam; e2e do spec acima passa. Back-end não tocado (sem `mvnw`). Visual: item sem tela.
Instáveis: nenhum.
Achados:
- sugestão, código, `numeracao.sh` — não cobre versões Flyway com ponto/sublinhado (`V1_1__`); `10#1_1` abortaria. Hoje não existem, e a prova D4 só cobre inteiros.

### Rodada 2 — OK — 2026-12-11, estado 05d21b6d7de317d8b8bb49fe120239ca88b107cd

Escopo: confere a correção da entrega (CI do PR #934: `image-frontend` sem a pasta `e2e/`) e mantém o resto da rodada 1. Diff desde a rodada 1: `e2e/porta.ts` renomeado para `playwright.porta.ts`, imports em `playwright.config.ts` e `e2ePorta.test.ts`, `playwright.porta.ts` no `tsconfig.node.json`; nada mais.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA3 | PASSOU | `npx vitest run src/test/e2ePorta.test.ts` → 4 passam (novo caminho do import) |
| CA4 | PASSOU | mantido da rodada 1 (duas worktrees, 5270 e 5271); reconferido: `npm run e2e -- e2e/area-indisponivel.spec.ts` → 1 passed |
| CA5, CA6 | PASSOU | `numeracao.test.sh` 5 casos ok; `numeracao.sh` → "Numeração sem repetição", saída 0 |
| CA7 | PASSOU | `ci.yml` linhas 190 e 192, job `security` |
| CA8 | PASSOU | `grep -c "só um agente roda" AGENTS.md` → 0; linhas 66 e 130 citam o comando |
| Achado do CI | PASSOU | nada em `src/`, `tsconfig*.json` nem `vite.config.ts` importa de `e2e/`; `frontend/.dockerignore` exclui só `e2e`, e `playwright.porta.ts` fica no contexto do build; `npm run build` ok |

Comandos: `npm run lint`, `npm run typecheck`, `npm run build` limpos; `npx vitest run` → 315 arquivos, 3717 testes passam; e2e do spec acima passa; `numeracao.test.sh` e `numeracao.sh` ok. Back-end não tocado. Visual: item sem tela. O build da imagem Docker não foi reproduzido localmente (o CI do PR é a prova).
Instáveis: nenhum.
Achados:
- sugestão (mantida da rodada 1), código, `numeracao.sh` — não cobre versões Flyway com ponto/sublinhado (`V1_1__`); hoje não existem.

## Entrega

- O que muda: o e2e sobe o Vite numa porta por pasta (faixa 5200 a 5299, `E2E_PORT` para forçar; no CI continua 5173); o job `security` do CI roda `infra/scripts/numeracao.sh` (com a prova `numeracao.test.sh`), que reprova migração Flyway (`V<n>__`) ou seed (`NN-`) com número repetido; `AGENTS.md` perde a frase "só um agente roda" e cita os comandos novos.
- Verificação: rodada 2 OK, estado `05d21b6d7de317d8b8bb49fe120239ca88b107cd` (rodada 1 OK antes dela). A rodada 2 é a correção do CI do PR #934 (rename de `e2e/porta.ts` para `playwright.porta.ts`). Depois dela a entrega só acrescenta o campo `entregar`, esta seção e o commit.
- Decisões (ver "Decisões"): D1 soma módulo 100 da pasta; D2 `reuseExistingServer` continua `!CI`; D3 conferência no job `security`; D4 números comparados como inteiro; D5 conferência só com a árvore do PR.
- Limitações: duas pastas podem cair na mesma porta (1 em 100); o segundo e2e reaproveita o servidor do primeiro, e a saída é `E2E_PORT=<outra>`. Sugestão da verificação sobre versões com ponto ou sublinhado (`V1_1__`) não aplicada: não existem hoje.
- Regressão local: a base (`origin/dev`) não avançou desde a rodada 1 (`d1048abd`), então a regressão não roda de novo aqui; a da verificação vale, e a completa roda no CI do PR.
- Passo 3 (backlog): `specs/backlog.md` não existe mais (`AGENTS.md`, "Backlog"), então não há linha a marcar.
