# 866 — RNF-35 · Esteira pula os testes quando o PR altera muitos arquivos

Origem: issue #866. Branch: `item/866-esteira-pula-testes`.
Tempos: especificar 2 · construir 1 · verificar 2 (regressão 1; 1 rodada) · entregar 2

## 1. Objetivo

Fazer a seleção por pasta da esteira decidir certo com qualquer quantidade de arquivos alterados, para nenhum PR passar no `ci-gate` com os testes pulados (aconteceu no PR #865, com 1.045 arquivos).

Fora do escopo: mudar quais pastas ligam cada área, as regras do `ci-gate` e corrigir falha que o CI venha a achar no código do #664 (D3).

Telas que este item pode mudar: nenhuma.

## 2. Requisitos

- R1: `changed-areas.sh` marca cada área como `true` sempre que a lista de arquivos alterados tiver um arquivo dela ou de caminho compartilhado, seja qual for o tamanho da lista.
- R2: `changed-areas.test.sh` tem um caso com lista maior que o buffer do pipe (64 KiB), que falha com o script anterior.
- R3: o teste da seleção por pasta roda no CI a cada PR (D2).

## 3. Critérios de aceite

- CA1 (R1, R2): dado um commit que altera `backend/a`, `frontend/a` e arquivos de outra pasta, ordenados depois deles, cujos nomes somam mais de 64 KiB, quando o script roda com alvo `dev`, então a saída é `backend=true` e `frontend=true`; com o script anterior o mesmo caso falha.
- CA2 (R1): dado os 7 casos que o teste já tem, quando `bash infra/scripts/changed-areas.test.sh` roda, então todos continuam passando, inclusive os que esperam `false`.
- CA3 (R3): dado o PR do item, quando o CI roda, então o job `security` executa `changed-areas.test.sh` com sucesso, os jobs `backend`, `frontend`, `e2e`, `visual`, `image-backend` e `image-frontend` rodam (nenhum `skipped`) e o `ci-gate` fica verde. Prova só no CI do PR, registrada no comentário de merge; não é prova local.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda.
- Segurança: não se aplica (o script só lê nomes de arquivo do Git; nada novo de permissão ou segredo).
- Arquivos:
  - `infra/scripts/changed-areas.sh`, função `has` (linha 13): trocar o pipe `printf | grep -Eq` por `grep -Eq "$1" <<<"$files"`. É o único ponto; `ci.yml` (job `changes`) e `publish.yml` chamam este script e são corrigidos juntos.
  - `infra/scripts/changed-areas.test.sh`: caso novo depois dos atuais. Alterar `backend/a` e `frontend/a`, criar uns 1.000 arquivos vazios em `zz/` com nomes de cerca de 150 caracteres, sem subprocesso por arquivo (`printf -v n '%0150d' "$i"; : > "zz/$n"`), commitar e comparar a saída. `check()` só altera um arquivo, então o caso é um bloco próprio.
  - `.github/workflows/ci.yml`, job `security`: um passo `bash infra/scripts/changed-areas.test.sh`, ao lado das provas do gitleaks e do OSV.
- Reuso: repositório temporário e formato de mensagem do próprio `changed-areas.test.sh`.
- Riscos: o caso novo não reproduzir a falha (lista pequena) e passar à toa; percebe-se rodando-o contra o script antes da correção. Conferido nesta fase no Git Bash local: com cerca de 300 KB o pipe atual perde o acerto (status 141).

## 5. Tarefas

- [x] T1: escrever o caso de lista grande no teste, ver que falha com o script atual (`FALHOU`, obtido `backend=false frontend=false`) e então corrigir a função `has` — cobre CA1, CA2 — prova: `bash infra/scripts/changed-areas.test.sh`
- [x] T2: acrescentar o passo do teste ao job `security` do `ci.yml` — cobre CA3 — prova: conferir o diff (`git diff .github/workflows/ci.yml`: um passo só, nenhum outro job alterado); o resultado é do CI do PR

## 6. Decisões

- D1: usar here-string (`<<<`), a opção sugerida na issue: sem pipe não há `Broken pipe`. Alternativa descartada: tirar o `-q` do `grep` (funciona, mas deixa o pipe que causou o defeito).
- D2: rodar `changed-areas.test.sh` no CI. Hoje nenhum job o executa, então a prova no Linux e a proteção contra a volta do defeito não aconteceriam. É um passo de uma linha. Alternativa descartada: só rodar local.
- D3: se o CI deste PR ficar vermelho por falha vinda do #664 (mesclado com esses jobs pulados) e não pelo diff deste item, vale a regra 6 de "Autonomia" do `AGENTS.md`: provar na `dev` limpa, abrir issue `técnica` prioritária e deixar o PR parado até a `dev` ficar verde. Motivo: o item entrega a esteira, não a correção do produto.

## Construção

- T1: arquivos: `infra/scripts/changed-areas.test.sh`, `infra/scripts/changed-areas.sh`. Prova: `bash infra/scripts/changed-areas.test.sh` com o script anterior → `FALHOU lista grande: obtido 'backend=false frontend=false '` (saída 1); com a correção → 8 casos `ok` (saída 0).
- T2: arquivo: `.github/workflows/ci.yml` (job `security`). Prova: `git diff .github/workflows/ci.yml` → só o passo novo (2 linhas). Execução do passo e dos demais jobs (CA3): só no CI do PR.

Testes do item: `bash infra/scripts/changed-areas.test.sh` → 8 de 8 `ok`. `lint` e `typecheck` não se aplicam (nenhum arquivo de `backend/` ou `frontend/` mudou).
Desvios: nenhum.
Arquivos contáveis: 3.

## Verificação

### Rodada 1 — OK — 08/12/2026, estado 1acb4eaff132ec6f5d0fd4bec199b568a4f0c308

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | caso "lista grande" `ok` no Git Bash (3 de 3) e em Linux (imagem `mcr.microsoft.com/playwright:v1.64.1-noble`, bash 5.2, 5 de 5); o mesmo teste com o script da base `a7fc1dd8` → `FALHOU lista grande: obtido 'backend=false frontend=false '` (5 de 5 no Linux) |
| CA2 | PASSOU | os 7 casos anteriores `ok` nas mesmas execuções, inclusive os que esperam `false` |
| CA3 | NÃO CONFERIDO (limitação aceita: só no CI do PR) | local: o passo está no job `security`; `changed-areas.sh a7fc1dd8 <estado> dev` → `backend=true frontend=true`, então nenhum job será pulado. Execução e `ci-gate` verde: CI do PR |

Comandos: `bash infra/scripts/changed-areas.test.sh` (3 vezes, saída 0, 8 casos `ok`); mesmo teste em container Linux `--rm` com o script novo e o da base (container removido; a imagem já existia). `lint`, `typecheck`, `build`, testes rápidos, e2e e visual não se aplicam (nada em `backend/` nem `frontend/`).
Especificação x card: os dois itens de "O que entregar" e os dois de "Pronto quando" estão em CA1 a CA3.
Achados:
- sugestão, código, `infra/scripts/changed-areas.sh` linha 12 (anterior ao item) — `git diff --name-only` com detecção de renomeação lista só o destino: mover um arquivo de `backend/` ou `frontend/` para outra pasta não liga a área de origem. `--no-renames` resolve.

## Entrega

- O que muda: `changed-areas.sh` deixa de passar a lista de arquivos alterados por um pipe para `grep` (`has` lê por here-string). Antes, com lista acima de 64 KiB, o `grep -q` saía antes da hora e a área de `backend/` ou `frontend/` saía `false`, então a esteira pulava os testes (PR #865, 1.045 arquivos).
- `changed-areas.test.sh` ganha o caso "lista grande" (cerca de 1.000 arquivos de nome longo em `zz/`, com `backend/a` e `frontend/a` alterados). Com o script anterior falha (`FALHOU lista grande: obtido 'backend=false frontend=false '`); com a correção passa.
- `ci.yml`, job `security`: um passo que roda `bash infra/scripts/changed-areas.test.sh` a cada PR.
- Verificado: `changed-areas.test.sh` com 8 casos `ok` (Git Bash, 3 execuções; Linux em container `--rm`, versão nova e da base). CA3 (execução dos jobs e `ci-gate` verde) só no CI deste PR, como a especificação prevê.
- Decisões: here-string em vez de tirar o `-q` (D1); teste no CI (D2); se o CI falhar por causa do #664 e não deste diff, vale a regra 6 de "Autonomia" (D3).
- Limitações: nenhuma correção de produto; o achado de renomeação (`--no-renames`, em `changed-areas.sh`, linha 12) é sugestão de verificação e fica fora deste item.
- Regressão: a `dev` não avançou desde a base do item; a da verificação vale. Nenhuma falha registrada.
