# 883 — Técnica · Job backend do CI encosta no limite de 13 minutos do verify

Origem: issue #883 (técnica, módulo: técnica, `liberada` e `urgente`); continuação da #231 (limites de tempo) e da #763 (limite do passo abaixo do limite do job). Branch: `item/883-job-backend-do-ci-limite-13-min`.

Tempos: especificar 3 min · construir 8 min · verificar 5 min (regressão 1 min; 1 rodada) · entregar 2 min

## 1. Objetivo

O passo `./mvnw -B verify` do job `backend` (`.github/workflows/ci.yml`) é cortado aos 13 min mesmo sem teste vermelho (7 ocorrências registradas na issue, entre elas `BUILD SUCCESS` em 13:04 min). Cada corte custa nova execução de 13 a 15 min e o backend do CI deixou de fechar dentro do limite. O item mede a duração e dá folga ao limite, com o motivo registrado.

Fora do escopo: o job `frontend` (#771); paralelizar ITs (compartilham banco e `truncate`, regra "Testes e banco"); dividir o `verify` em dois jobs (JaCoCo precisa dos dados de unitários e ITs juntos); testes instáveis como o `EnrollmentIT` (#882, #701).

## 2. Requisitos

- R1: a duração do `verify` fica medida (últimos runs da `dev` e dos PRs) e registrada no arquivo do item, com o ponto em que cada marco chega.
- R2: o limite do passo `./mvnw -B verify` e o do job `backend` ficam com folga sobre o pior run medido, mantendo o passo abaixo do job para os envios de evidência rodarem (#763) (D1).
- R3: o motivo e os números ficam em comentário no `ci.yml`, ao lado do limite.
- R4: o README (seção "CI (GitHub Actions)") mostra o novo limite do job `backend`.
- R5: nada mais muda nos workflows nem nos testes (D2).

## 3. Critérios de aceite

- CA1 (R1): dado `gh run list`/`gh run view` do workflow CI, quando o item mede o passo do `verify`, então o arquivo do item traz a duração de pelo menos 10 runs (dev e PRs), o máximo, a mediana e quantos foram cortados.
- CA2 (R2): dado `ci.yml`, então o passo `./mvnw -B verify` tem `timeout-minutes: 22` e o job `backend` tem `timeout-minutes: 27` (D1), o passo menor que o job.
- CA3 (R3): dado `ci.yml`, então há comentário junto ao limite com a causa (#883) e o máximo medido.
- CA4 (R4): dado o README, então o parágrafo de limites da seção "CI (GitHub Actions)" (linha 98) diz 27 min para `backend` (os demais valores do parágrafo já divergem do `ci.yml`; só `backend` entra aqui).
- CA5 (R5): dado o diff do item, então só mudam `ci.yml`, `README.md` e este arquivo.
- CA6 (R2): dado o PR do item, então o job `backend` termina verde e o `verify` dentro do novo limite; a duração real vai no comentário de merge.

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam.
- Infra: `.github/workflows/ci.yml`, job `backend`: `timeout-minutes: 15` (linha 34) passa a 27 e o do passo `./mvnw -B verify` (linha 46) de 13 a 22; o comentário da linha 43 ganha a causa e o máximo medido.
- Documentação: `README.md`, seção "CI (GitHub Actions)": o parágrafo de limites troca `backend` 15 por 27 (`backend` e `e2e` hoje estão juntos nele: separar).
- Medição: `gh run list --workflow ci.yml --limit 40 --json databaseId,event,headBranch` e `gh run view <id> --json jobs` (início e fim do passo `./mvnw -B verify`). Se o `verify.log` do artefato `backend-test-evidence` estiver acessível, pegar a duração dos 5 ITs mais lentos para o registro (sem mudar código).
- Reuso: o limite em dois níveis da #763 e a tabela da #231.
- Riscos: limite maior só adia o corte se o tempo continuar crescendo (o verify subiu de ~8 min em 10/12 para mais de 13 em 12/12, com lentidão uniforme de cerca de 20%); a medição de R1 indica se é runner lento ou crescimento da suíte, e a conclusão vai para a decisão D3. Limite alto também atrasa a detecção de um travamento verdadeiro (custo de até 22 min por run travado).

## 5. Tarefas

- [x] T1: medir a duração do passo `verify` nos últimos runs (dev e PRs) e gravar a tabela, máximo, mediana e cortados em "Construção" — cobre CA1 — prova: `gh run view <id> --json jobs` por run.
- [x] T2: ajustar `timeout-minutes` do passo (22) e do job `backend` (27) em `ci.yml`, ajustando o valor se a medição de T1 pedir folga diferente (registrar em Decisões), e atualizar o comentário com a causa e o máximo medido — cobre CA2, CA3 — prova: `grep -n "timeout-minutes" .github/workflows/ci.yml` e `git diff` só com essas linhas.
- [x] T3: atualizar no README o limite do `backend` (parágrafo da linha 98) — cobre CA4 — prova: leitura da seção "CI (GitHub Actions)".
- [x] T4: conferir que o diff do item só tem `ci.yml`, `README.md` e o arquivo do item — cobre CA5 — prova: `git diff --stat origin/dev`.
- [ ] T5: PR com `backend` verde e duração do `verify` registrada no comentário de merge — cobre CA6 — prova: `gh pr checks` (fase 5).

## 6. Decisões

- D1: limites 22 min (passo) e 27 min (job). Motivo: o pior run medido passa de 13 min e a lentidão observada é de uns 20% sobre ~11,5 min, então 22 dá folga de cerca de 70% sobre o pior caso conhecido sem esconder travamento por horas; o job leva 5 min a mais para checkout, cache Maven e envio das evidências. Alternativas: 18/23 (folga curta, volta a cortar se a suíte crescer mais um pouco) e dividir em dois jobs (descartada pelo JaCoCo e pelo custo de reorganizar a esteira). Se T1 mostrar máximo acima de 15 min, subir proporcionalmente e registrar.
- D2: não reduzir o tempo da suíte neste item. Paralelismo do failsafe conflita com a regra de banco limpo por IT, e reaproveitar contexto Spring exige revisar ~220 ITs; isso é trabalho de outra issue `técnica` se T1 apontar crescimento da suíte (e não só runner lento). Fora do item: abrir essa issue no marco "Manutenção · Dívida técnica", sem `liberada`, só se a medição confirmar crescimento.
- D3: a conclusão sobre a causa (runner lento ou suíte crescendo) vai em "Construção", com os números de T1.
- Suposição: o runner `ubuntu-latest` continua com a variação atual de tempo; se passar de 22 min, o limite deve ser revisto junto com a redução da suíte (D2).

## Construção

- T1 — medição, sem arquivo — prova: `gh run list --workflow ci.yml --limit 40` + `gh run view <id> --json jobs` (passo `./mvnw -B verify`, fim menos início) → 26 runs concluídos (1 em andamento, 1 com erro 502 do GitHub, ignorados). Minutos: 8,1 · 8,2 · 8,3 · 9,8 · 9,9 · 10,0 · 10,1 · 10,1 · 10,7 · 11,0 · 11,1 · 11,5 · 11,5 · 11,6 · 11,9 · 12,0 · 12,0 · 12,0 · 12,1 · 12,1 · 12,4 · 12,5 · 13,2 · 13,2 · 13,2 · 13,2. Mediana 11,6; máximo 13,2 (é o corte, o tempo real é maior; a issue registra `BUILD SUCCESS` em 13:04 antes de outro run cortado); cortados no limite de 13 min: 4 de 26 (os de 8,1 a 8,3 são falhas de teste, não de tempo). Os 4 mais recentes de cada ponta: os 10 runs mais antigos têm média de cerca de 10,2 min e os 10 mais novos, cerca de 11,8.
- T2 — `.github/workflows/ci.yml` — job `backend` 15 → 27 min; passo `./mvnw -B verify` 13 → 22 min; comentário com a causa e os números — prova: `grep -n "timeout-minutes: 2[27]" .github/workflows/ci.yml` → linhas 34 (27) e 47 (22); `git diff` só nessas linhas e no comentário (CRLF mantido).
- T3 — `README.md` — parágrafo de limites: `backend` 27 min (passo do `verify` 22), `e2e` segue 15 — prova: `git diff README.md` → 1 linha.
- T4 — prova: `git diff --stat` → só `.github/workflows/ci.yml` e `README.md` (mais este arquivo, ainda sem commit).

Conclusão (D3): a duração subiu de forma gradual (média de 10,2 para 11,8 min entre os runs mais antigos e os mais novos), com variação de mais de 4 min entre runs do mesmo código; o conjunto indica mistura de runner mais lento e suíte crescendo, sem prova de crescimento forte. Por isso não foi aberta issue de redução da suíte (D2 só pede se a medição confirmar crescimento). Máximo medido (13,2, cortado) ficou dentro da faixa prevista na D1 (abaixo de 15): limites 22/27 mantidos.
Testes do item: nenhum (só configuração e documentação); conferência por `grep` e `git diff` acima. T5 é da fase 5 (CI do PR).
Desvios: nenhum. Não é do item: nada.

## Verificação

### Rodada 1 — OK — 2026-12-12, estado 7e9769166eb7a0fbd678a121ed8366487b5e0bff

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | T1 traz 26 runs, máximo 13,2, mediana 11,6, 4 cortados; conferido por amostra com `gh run view` (12,3 · 8,3 · 11,5 · 10,1 min batem) |
| CA2 | PASSOU | `grep -n timeout-minutes ci.yml`: linha 34 = 27 (job backend), linha 47 = 22 (passo verify); 22 < 27 |
| CA3 | PASSOU | comentário `# #883: ...` na linha 45 com causa e números (8 a 13 min, mediana 11,6, 26 runs) |
| CA4 | PASSOU | README linha 98: `backend` 27 min (passo 22), `e2e` 15 separado |
| CA5 | PASSOU | `git diff --stat`: só ci.yml (3 linhas), README.md (1) e este arquivo |
| CA6 | NÃO CONFERIDO (CI do PR) | depende do PR; é da fase 5 (T5) |

Comandos: `git diff --stat` e diff completo do estado (ok); `grep timeout-minutes` (ok); `bash infra/scripts/changed-areas.test.sh` (ok); `gh run view` em 5 runs (durações conferem). Sem testes de código: o item só muda configuração e documentação. Validação YAML por parser não rodou (sem Python na máquina); o diff é só de valores numéricos e um comentário, o CI do PR confere.
Achados:
- sugestão, código, `.github/workflows/ci.yml` linha 45 — o comentário diz "máximo" implicitamente 13; o 13,2 medido é o corte, não o tempo real; já dito em T1, sem impacto.

## Entrega

Muda só o limite de tempo do CI: o passo `./mvnw -B verify` do job `backend` passa de 13 para 22 min e o job de 15 para 27 min (`.github/workflows/ci.yml`), com o comentário da causa e os números medidos (26 runs: mediana 11,6 min, máximo 13,2, 4 cortados). README, seção "CI (GitHub Actions)", acompanha o novo limite do `backend`.

Verificado: rodada 1 OK (estado `7e9769166eb7a0fbd678a121ed8366487b5e0bff`), diff de entrega só com `ci.yml`, `README.md` e este arquivo. Sem testes de código. A validação do YAML pelo parser não rodou localmente; o CI do PR a confere.

Decisões: D1 (22/27 min) e D3 (causa: mistura de runner mais lento e suíte crescendo, sem prova de crescimento forte) estão em "Decisões" e "Construção". Não foi aberta issue de redução da suíte (D2).

Limitações: o limite alto adia a detecção de um travamento verdadeiro em até 22 min por run; se a suíte crescer além disso, o limite é revisto junto com D2.

Regressão local: não rodou nesta fase (a base `dev` não avançou desde a verificação).

