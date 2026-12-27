# 1101 — Técnica · verify do back-end estoura o limite de 22 min no CI

Origem: issue #1101. Branch: `item/1101-verify-backend-tempo-limite`.
Tempos: especificar 4 min · construir 1 min · verificar 4 min (regressão 0 min; 1 rodada) · entregar 3 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Devolver folga ao passo `./mvnw -B verify` do job `backend`, que passou a ser cortado sem teste vermelho e trava qualquer PR que toque o back-end.

Fora do escopo: paralelizar ou dividir a suíte, otimizar testes lentos, mudar testes, `pom.xml` ou os outros jobs.

### Onde o tempo vai (logs de 24/12)

| Fase (segundos) | `dev` rápido (job 159626006240) | `dev` lento (job 159682994702) | PR 1100, cortado (job 159694064606) |
|---|---|---|---|
| compilação (inclui dependências) | 19 | 18 | 37 |
| testes rápidos (surefire, 242) | 31 | 35 | 39 |
| `*IT` (failsafe, ~1560, em série) | 612 | 1108 | cortado, mais de 1250 |
| pacote e JaCoCo | 1 | 2 | — |
| total do passo | 663 | 1163 | 1332 (limite) |

- Os `*IT` são mais de 90% do passo; não há classe única dominante (293 classes; a maior leva cerca de 53 s).
- O mesmo volume de testes levou 612 s e 1108 s: a máquina do GitHub varia quase 2 vezes.
- Outros `verify` verdes do dia: 993, 1074, 1156, 1283 e 1311 s. O corte foi em 1332 s, com 289 das cerca de 293 classes de IT relatadas.
- Memória sobra (mais de 12 GB disponíveis nos três runs).

## 2. Requisitos

- R1: o passo `./mvnw -B verify` do job `backend` pode levar até 35 minutos (D1).
- R2: o limite do job `backend` fica 5 minutos acima do limite do passo (40), para os envios de evidência rodarem se o Maven travar.
- R3: o comentário do `ci.yml` e a seção do README que citam os limites mostram os valores novos.

## 3. Critérios de aceite

- CA1 (R1, R2): dado o `.github/workflows/ci.yml`, quando lido, então o job `backend` tem `timeout-minutes: 40` e o passo `./mvnw -B verify`, `timeout-minutes: 35`; nenhum outro limite muda.
- CA2 (R3): dado o `ci.yml` e o `README.md`, quando lidos, então citam 40 e 35 min para o `backend`, e o comentário cita a issue #1101 e a medição.
- CA3 (R1): dado o PR do item, quando o CI roda, então o job `backend` termina verde. Meta: passo com folga sobre o pior caso medido (cerca de 23 min). Faixa aceitável: `verify` até 28 min (80% do limite). Plano B: acima de 28 min, abrir issue `técnica` para paralelizar os `*IT` (`forkCount` no failsafe) ou dividir o job. Prova só no CI.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda.
- Segurança: não se aplica.
- Arquivos: `.github/workflows/ci.yml` (job `backend`: os dois `timeout-minutes` e o comentário acima do passo, hoje do #883); `README.md` (linha 104, parágrafo dos limites de cada job).
- Reuso: o desenho do #883 (limite do passo abaixo do limite do job).
- Riscos: um Maven travado demora 35 min para ser cortado. Alterar `.github/` faz o `changed-areas.sh` rodar back-end e front-end no PR, o que já dá a prova do CA3.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: no `ci.yml`, subir o passo para 35 e o job `backend` para 40, atualizando o comentário com a medição do #1101 — cobre CA1, CA2, CA3 — prova: `git diff .github/workflows/ci.yml` mostra só essas três linhas.
- [x] T2: no `README.md`, trocar "`backend` 27 min (o passo do `verify` tem 22)" por 40 e 35 — cobre CA2 — prova: `git grep -n "backend. 40 min" README.md`.

Não há código de produto: `lint`, `typecheck` e testes locais não se aplicam.

## 6. Decisões

- D1: aumentar o limite (passo 22 para 35, job 27 para 40), que a issue aceita como mínimo. Dá cerca de 12 min de folga sobre o pior caso, com os testes crescendo a cada item. Alternativas descartadas agora: `forkCount` no failsafe (corta o tempo, mas cada processo sobe o próprio PostgreSQL e pode criar instabilidade; é o plano B) e dividir o job (exige juntar a cobertura do JaCoCo).
- Suposição: a diferença entre 612 s e 1108 s é velocidade da máquina do GitHub, não código (diffs diferentes, número de testes quase igual). Se for código, o plano B antecipa.

## Construção

- T1 — arquivos: `.github/workflows/ci.yml` — prova: `git diff .github/workflows/ci.yml` → só as três linhas (job 27 para 40, comentário, passo 22 para 35).
- T2 — arquivos: `README.md` — prova: `git grep -n "backend. 40 min" README.md` → linha 104.
Testes do item: não há código de produto; `lint`, `typecheck` e testes locais não se aplicam (seção 5). O CA3 só se prova no CI do PR.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado d270a1b53063943dbfc36fd1335fdf7d8a80dbeb

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | diff contra `ec50efe6`: job `backend` 27 para 40 (linha 34) e passo do `verify` 22 para 35 (linha 47); os demais `timeout-minutes` (5, 15, 25, 40, 10, 20, 20, 5) sem mudança |
| CA2 | PASSOU | comentário do `ci.yml` cita #1101, a medição e os 35 min (+5 do job); `README.md` linha 104 cita "`backend` 40 min (o passo do `verify` tem 35)"; `git grep` não acha outra menção a 27 ou 22 min fora de `specs/` e do próprio comentário |
| CA3 | NÃO CONFERIDO (limitação aceita: prova só no CI, "Quem roda o quê") | a `entregar` confere o job `backend` do PR: verde, e `verify` até 28 min; acima disso, plano B (issue `técnica`) |

Comandos:
- `git diff` de `.github/workflows/ci.yml` e `README.md`: só as linhas dos limites.
- Medição reconferida pela API do GitHub: passo `verify` em 663 s, 1163 s e 1332 s (cortado, "timed out after 22 minutes") nos três jobs citados; surefire 242 testes (31, 35, 39 s) e failsafe 612 s, 1108 s e mais de 1250 s, como na seção 1.
- `lint`, `typecheck`, `build`, testes e visual: não se aplicam (nenhum arquivo de `backend/` ou `frontend/` mudou).

Achados:
- sugestão, código, `.github/workflows/ci.yml` comentário #1101 — "o verify levou de 663 a 1311 s": em 24/12 há também runs verdes de 637 a 654 s; o piso correto seria 637 s. Não muda a decisão.

Regressão do item: não há. Instáveis: nenhum.

## Entrega

- O que muda: limite do job `backend` do CI de 27 para 40 min e do passo `./mvnw -B verify` de 22 para 35 min (`.github/workflows/ci.yml`); comentário do `ci.yml` e linha 104 do `README.md` atualizados com a medição. Nenhum código de produto.
- Motivo: em 24/12 o `verify` levou de 663 s a 1311 s (quase 2 vezes de variação, com os `*IT` acima de 90%) e foi cortado aos 22 min sem teste vermelho (#1101).
- Verificação: rodada 1 `OK` (estado `d270a1b5`); CA1 e CA2 passaram; CA3 só se prova no CI deste PR (job `backend` verde, passo `verify` até 28 min; acima disso, plano B: issue `técnica` de dividir o job).
- Decisão do agente: D1 da especificação (aumentar o limite em vez de `forkCount` ou dividir o job). Motivo: é o mínimo que a issue aceita e não mexe no comportamento dos testes.
- Limitação: o backlog deixou de ser arquivo (ver `AGENTS.md`), então não há linha "feito" a marcar; o fechamento da issue #1101 pelo `Closes` do PR é o registro.
- Regressão local: não rodou na entrega (regra "Quem roda o quê": o CI do PR é a prova). A base não avançou desde a verificação.
- Achado da verificação (não muda a decisão): piso real de 637 s em runs verdes de 24/12, abaixo dos 663 s citados.
