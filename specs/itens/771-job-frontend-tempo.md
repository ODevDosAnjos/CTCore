# #771 · Técnica · Job frontend do CI estoura o limite de 10 minutos

Origem: issue #771 (`gh issue view 771`), com os dois comentários do dono. Branch: `item/771-job-frontend-tempo`.
Tempos: especificar 6 · construir 11 · verificar 7 (regressão 5; 1 rodada) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Garantir que o job `frontend` do CI não seja cancelado por tempo com os testes verdes, com pelo menos 30% de folga sobre o limite, e registrar onde o tempo vai. A folga já foi criada pela #407 (`timeout-minutes` 15 → 25, PR #1130); este item mede e prova, sem mudar código.

Fora do escopo: acelerar a suíte, dividir o `test:cov` em partes ou em outro job, e os limites dos jobs `e2e`, `visual` e `backend`.

Medido na especificação (25/12/2026):

- `.github/workflows/ci.yml`, job `frontend`: `timeout-minutes: 25` (1500 s); o `README.md` diz o mesmo. Folga de 30% significa job de até 1050 s.
- 128 execuções verdes do job entre 22 e 25/12: de 498 a 899 s (o maior, 40% de folga sobre 1500 s).
- Onde o tempo vai, em 3 execuções (51812115835, 51808965566, 51806176592): `test:cov` 470 a 729 s (perto de 80% do job); `npm ci` 15 a 50 s; `lint` 25 a 35 s; `build` 19 a 26 s; `typecheck` 16 a 23 s; preparação e envio da cobertura, cerca de 15 s.

## 2. Requisitos

- R1: o job `frontend` termina em até 70% do limite (1050 s com 25 min) em 3 execuções seguidas. (D1, D2)
- R2: o arquivo do item registra o tempo por passo do job.
- R3: a cobertura exigida não muda.

## 3. Critérios de aceite

- CA1 (R1): dado o `ci.yml` da `dev` com o limite de 25 min, quando se consultam 3 execuções seguidas e verdes do job `frontend` feitas com esse limite, então cada uma dura no máximo 1050 s. Meta: até 1050 s. Faixa aceitável: a mesma (é o critério da issue). Plano B: se alguma passar, subir `timeout-minutes` do job para 30 em `ci.yml` e no `README.md` (limite de 1260 s) e medir de novo. Execução cancelada por push novo (`concurrency`) não conta.
- CA2 (R2): o arquivo do item traz a tabela passo × segundos das 3 execuções de CA1.
- CA3 (R3): o diff do item não toca `frontend/vite.config.ts`, `package.json` nem o passo `test:cov`.

## 4. Plano técnico

- Dados, API, interface: não muda.
- Segurança: não se aplica.
- CI: não muda, salvo o plano B de CA1 (`.github/workflows/ci.yml`, job `frontend`, `timeout-minutes`; `README.md`, lista de limites na seção do CI).
- Arquivos: só este arquivo do item.
- Reuso: o limite de 25 min e o `maxWorkers` de 75% da #407.
- Como medir: `gh run list --workflow ci.yml --json databaseId,createdAt,conclusion` e `gh api repos/ODevDosAnjos/ctcore/actions/runs/<id>/jobs` (duração do job e de cada passo). Servem as execuções de commits que têm o limite de 25 min (run 51812115835, do PR #1130, em diante). Se faltarem para chegar a 3, repetir o job de uma delas: `gh run rerun --job <id do job>` (no run 51812115835, o job é o 160179474712).
- O PR deste item só muda `specs/`, então o CI dele pula o job `frontend` (`infra/scripts/changed-areas.sh`): a prova são as execuções acima, não o CI do PR.
- Riscos: a suíte cresce (3168 testes em 27/11, 4588 em 25/12) e o runner varia quase 2 vezes; a folga encurta com o tempo. Se o job voltar a passar de 1050 s, abrir issue para dividir o `test:cov` em partes.

Telas que este item pode mudar: nenhuma.

## 5. Tarefas

- [x] T1: coletar 3 execuções seguidas do job `frontend` com o limite de 25 min, registrar em "Construção" a tabela de tempo total e por passo com o ID de cada execução, aplicar o plano B se alguma passar de 1050 s e comentar o resultado na #771. Cobre CA1, CA2, CA3. Prova: `gh api repos/ODevDosAnjos/ctcore/actions/runs/<id>/jobs` e `git diff --stat origin/dev` sem `frontend/`.

## 6. Decisões

- D1 (decisão do agente): nenhuma mudança de código ou de CI. Das opções da issue (separar o `test:cov`, acelerar a suíte, subir o limite), "subir o limite" já está na `dev` pela #407 e deixa 40% de folga no pior caso medido. Alternativa: dividir o `test:cov` em partes, que exige juntar a cobertura entre jobs para manter os limites de 80% e 100%; fica para quando o tempo voltar a encostar. Acelerar a suíte já foi medido na #407 e o ganho é menor que a variação entre runners.
- D2 (decisão do agente; muda o critério de aceite): as "3 execuções seguidas" podem ser execuções já feitas com o limite novo, ou repetições do job, em vez de 3 execuções do PR deste item, que pula o job `frontend`. Alternativa: mexer em `frontend/` só para disparar o job, o que põe mudança sem motivo no código.
- Suposição: o limite "10 minutos" do título é o antigo; o que vale é o `timeout-minutes` atual. Se o dono quiser o job abaixo de 10 min, é outro item (dividir a suíte).

## Construção

- T1 — arquivos: só este arquivo do item (e comentário na #771) — prova: `gh api repos/ODevDosAnjos/ctcore/actions/jobs/<id>` e `git diff --stat origin/dev` → 3 execuções verdes seguidas com o limite de 25 min, a maior com 690 s (meta 1050 s); diff sem `frontend/`, `ci.yml` nem `README.md`. Plano B não foi preciso.

Tempo por passo do job `frontend`, em segundos (25/12/2026):

| Passo | run 51812115835 (job 160179474712) | run 51814945080 (job 160188677206) | run 51812115835, repetição (job 160190721682) |
| --- | --- | --- | --- |
| Set up job | 1 | 1 | 1 |
| checkout | 8 | 8 | 7 |
| setup-node | 1 | 5 | 0 |
| `npm ci` | 50 | 53 | 39 |
| `lint` | 28 | 26 | 23 |
| `typecheck` | 19 | 18 | 14 |
| `build` | 21 | 19 | 16 |
| `test:cov` | 555 | 542 | 449 |
| envio da cobertura | 3 | 1 | 2 |
| passos finais | 1 | 1 | 1 |
| **Job inteiro** | **690** | **676** | **554** |
| Folga sobre 1500 s | 54% | 55% | 63% |

- O job inteiro é a diferença entre início e fim do job; a soma dos passos difere em poucos segundos (arredondamento e intervalos entre passos). O `test:cov` é perto de 80% do tempo.
- Entre a primeira e a segunda houve o run 51813724453, cancelado por push novo (`concurrency`), que não conta (CA1).

Testes do item: nenhum (sem mudança de código); a prova são as execuções acima.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 7eef453a296dae87118653fb70f7b9109f036b0d

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | API `actions/runs/<id>/attempts/<n>/jobs`: jobs 160179474712 (690 s), 160188677206 (676 s) e 160190721682 (554 s), todos `success`, todos com `timeout-minutes: 25`; meta 1050 s. Nenhum job `frontend` falho entre eles (51813724453 cancelado por push novo). A execução seguinte, 51815875425, também passou (593 s) |
| CA2 | PASSOU | tabela em "Construção" conferida passo a passo com a API: os valores batem |
| CA3 | PASSOU | `git diff --stat 9a5b1348 <estado>`: só este arquivo do item |

Comandos: `npm run lint` (ok), `npm run typecheck` (ok), `npm run build` (ok), `npm run test:estrutura` (981 de 981). Testes do item, `vitest related`, back-end, e2e e visual: nada a rodar, o diff não toca código nem tela.
Achados: nenhum.

## Entrega

- O que muda: só este arquivo do item. Nenhum código, CI ou `README.md`. Medição do job `frontend` com o limite de 25 min (`timeout-minutes`, feito na #407): 3 execuções verdes, de 554 a 690 s, contra a meta de 1050 s (70% de 25 min).
- Como foi verificado: rodada 1 `OK` (estado 7eef453a), CA1 a CA3 passaram; `lint`, `typecheck`, `build` e `test:estrutura` (981 de 981) ok.
- Decisões: D1 e D2 (ver "Decisões"). D2 muda o critério de aceite: as execuções medidas são de runs já feitos com o limite de 25 min, não do PR deste item (que pula o job `frontend`).
- Limitações: a folga de 70% vale hoje; a suíte cresce (3168 testes em 27/11, 4588 em 25/12). Se o job voltar a passar de 1050 s, o plano é uma issue para dividir o `test:cov`.
- Regressão: não rodou aqui (o item não toca código). Falhas: nenhuma.
- Não há arquivo `specs/backlog.md`; o `AGENTS.md` diz que o backlog são as issues, então a marcação "feito" é o fechamento da #771 no merge.
