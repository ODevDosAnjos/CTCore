# 1144 — Técnica: PR só de back-end não roda os testes do front que leem o Java

Origem: issue #1144. Branch: `item/1144-changed-areas-front-java`.
Tempos: especificar 4 · construir 2 · verificar 3 (regressão 1) · entregar 1

## 1. Objetivo

Fazer o PR que muda um arquivo lido por teste do front rodar os testes do front, para o próprio PR acusar a falha antes de ela chegar à `dev` (aconteceu na #335, corrigida na #1142).

Fora do escopo: mudar os testes do front ou o código do produto; rodar `e2e`, `visual` ou `image-frontend` em PR só de back-end; criar detector automático de arquivos lidos pelos testes.

## 2. Requisitos

- R1: PR para `dev` que muda um arquivo de fora de `frontend/` lido por teste do front roda o job `frontend` (Vitest). Os arquivos são: `backend/src/main/**`, `backend/src/test/resources/permission-table.csv`, `infra/seed/**`, `docs/especificacao/02-contas-e-acesso.md` e `docs/design/README.md` (D2).
- R2: essa mudança sozinha não roda `e2e`, `visual` nem `image-frontend` (D1). A seleção que já existe (pasta, arquivos compartilhados, PR para `main`) não muda.

## 3. Critérios de aceite

- CA1 (R1): para cada caminho de R1 alterado sozinho, com alvo `dev`, `changed-areas.sh` imprime `frontend_tests=true`.
- CA2 (R1): no `ci.yml`, o job `frontend` roda quando `frontend_tests == 'true'`.
- CA3 (R2): com mudança só em `backend/src/main`, a saída é `backend=true`, `frontend=false`, `frontend_tests=true`; `e2e`, `visual` e `image-frontend` continuam condicionados a `frontend`.
- CA4 (R2): `frontend_tests=true` sempre que `frontend=true` (inclusive PR para `main`); mudança só em outro documento (`docs/x.md`) ou só em outro teste do back-end (`backend/src/test/...`) dá `frontend_tests=false`.

## 4. Plano técnico

- Dados, API, interface, segurança de aplicação: não mudam. Telas que este item pode mudar: nenhuma.
- `infra/scripts/changed-areas.sh`: terceira saída `frontend_tests`, verdadeira se `fe` for verdadeiro ou se algum arquivo casar com os caminhos de R1; o ramo de `main` também a imprime. Atualizar o comentário "Saída".
- `.github/workflows/ci.yml`: `frontend_tests` em `jobs.changes.outputs`; o `if` do job `frontend` passa a usá-la. Os demais jobs e o `ci-gate` não mudam.
- `infra/scripts/changed-areas.test.sh`: atualizar as saídas esperadas e acrescentar os casos de CA1 e CA4 (criar no repositório temporário os arquivos que eles alteram).
- `README.md` (seção "CI (GitHub Actions)"): a linha do job `frontend` na tabela passa a dizer quando ele roda.
- Riscos: PR só de back-end passa a rodar o job `frontend` inteiro (limite de 25 min), em paralelo ao `backend`, que já demora mais. Teste novo do front que leia outra pasta não é pego sozinho: o caminho entra na lista do script.

## 5. Tarefas

- [x] T1: saída `frontend_tests` em `changed-areas.sh` e casos no teste — cobre CA1, CA3, CA4 — prova: `bash infra/scripts/changed-areas.test.sh`
- [x] T2: usar `frontend_tests` no job `frontend` do `ci.yml` — cobre CA2, CA3 — prova: diff do `ci.yml` (só `outputs` e o `if` do `frontend`); o CI do PR roda tudo porque muda `.github/`
- [x] T3: ajustar a tabela do CI no `README.md` — sem critério: a documentação da seleção por pasta não pode ficar errada — prova: leitura do diff

## 6. Decisões

- D1: nova saída que liga o job `frontend` inteiro, em vez de ligar `frontend=true`. Motivo: `frontend=true` também rodaria `e2e`, `visual` (2 partes) e a imagem, que não leem o back-end. Alternativa descartada: um job só com os arquivos de teste que leem o Java, porque a lista ficaria desatualizada quando surgisse teste novo.
- D2: além de `backend/src/main/java` (citado na issue), entram os outros arquivos que testes do front leem hoje e que não ligavam o job: `messages.properties` (`catalog.test.ts`), `permission-table.csv` e a especificação 02 (`permissionMatrix.test.ts`), `infra/seed` (`semWhatsapp.test.ts`) e `docs/design/README.md` (`design-readme.test.ts`). Motivo: o "Pronto quando" é "o que um teste do front lê" e o furo é o mesmo. `docs/openapi.yaml` já liga os dois lados. `backend/src/main/` vai inteiro, sem separar `java` de `resources`.

## Construção

- T1: `infra/scripts/changed-areas.sh` e `infra/scripts/changed-areas.test.sh`; `bash infra/scripts/changed-areas.test.sh` → passou (13 casos ok, incluindo os de CA1, CA3 e CA4).
- T2: `.github/workflows/ci.yml` (só a saída `frontend_tests` em `outputs` e o `if` do job `frontend`); `git diff .github` conferido → `e2e`, `visual` e `image-frontend` seguem em `frontend`. O CI do PR ainda não rodou.
- T3: `README.md`, linha do job `frontend` na tabela do CI; diff conferido.
- Regressão: `lint`, `typecheck` e testes do back-end e do front não se aplicam (o item não muda código de `backend/` nem de `frontend/`); não rodaram.
- Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 89ef75b93b4848bfa75106acc1116c823ea9a67b

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | `changed-areas.test.sh`: casos `código do back-end`, `tabela de permissões`, `seed de homologação`, `especificação 02` e `README do design` dão `frontend_tests=true` com alvo `dev` |
| CA2 | PASSOU | diff do `ci.yml`: `frontend_tests` em `jobs.changes.outputs` e no `if` do job `frontend`; o `ci-gate` segue aceitando `success` ou `skipped`. O CI do PR ainda não rodou |
| CA3 | PASSOU | caso `código do back-end` → `backend=true frontend=false frontend_tests=true`; `e2e`, `visual` e `image-frontend` continuam com `if` em `frontend` (`ci.yml`) |
| CA4 | PASSOU | casos `só frontend`, `openapi`, `workflow`, `main sem diferença` → `true`; `só docs` e `outro teste do back-end` → `false` |

Comandos:

- `bash infra/scripts/changed-areas.test.sh` → saída 0, 13 casos ok.
- `bash infra/scripts/changed-areas.sh <commit da #335> dev` (2ecedd43) → `backend=true frontend=false frontend_tests=true`: o PR que deixou a `dev` vermelha agora rodaria o Vitest.
- Busca em `frontend/` pelo que os testes leem fora da pasta: `backend/src/main`, `permission-table.csv`, `infra/seed`, especificação 02, `docs/design/README.md` e `docs/openapi.yaml` (já em `shared`). Nenhum caminho fora da lista.
- `git diff --check` → ok.
- `lint`, `typecheck`, `build`, testes do back-end e do front, e2e e visual: não se aplicam (nada muda em `backend/` nem `frontend/`, nenhuma tela).

Achados obrigatórios: nenhum.

Sugestões:

1. (código) `infra/scripts/changed-areas.sh`: `git diff --name-only` mostra só o destino de um arquivo renomeado; um arquivo movido para fora de `backend/src/main/` não ligaria `frontend_tests`. `--no-renames` cobre o caso (comportamento anterior ao item, vale também para `frontend/`).

## Entrega

- O que muda: `changed-areas.sh` ganha a saída `frontend_tests`, e o job `frontend` (Vitest) do CI passa a usá-la. PR que muda só um arquivo lido por teste do front (`backend/src/main/`, `permission-table.csv`, `infra/seed/`, especificação 02, `docs/design/README.md`) agora roda os testes do front no próprio PR. `e2e`, `visual` e `image-frontend` seguem só em mudança do front.
- Verificação: rodada 1 OK; `bash infra/scripts/changed-areas.test.sh` (13 casos) e o script sobre o commit da #335 dá `frontend_tests=true`. Lint, testes, e2e e visual não se aplicam (nada muda em `backend/` nem `frontend/`).
- Decisões: D1, ligar só o job `frontend`, sem `frontend=true`, para não rodar e2e, visual e imagem à toa; D2, além do Java, entram os outros arquivos que testes do front leem hoje.
- Limitações: teste novo do front que leia outro caminho fora de `frontend/` precisa entrar na lista do script.
