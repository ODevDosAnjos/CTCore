# 1193 — Técnica: a dev não quebra mais com PRs verdes, e o CI roda o que os testes leem

Origem: issue #1193, do épico #1170. Branch: `item/1193-dev-verde-ci-le-o-que-testa`, a partir de `epico/1170-correcoes`.
Tempos: especificar e construir não cronometrados · provas pesadas 9 min (Maven 2 × 2, imagens 5)

## 1. Objetivo

Todo estado da `dev` é testado inteiro, uma vez só; queda de registro não reprova código; mudar arquivo lido por teste dispara o teste; as provas de script rodam no CI; `PlatformCouponsIT` não depende da ordem.

Fora do escopo: configuração do repositório no GitHub (do dono, passos na issue); CI nos PRs para a branch do épico (o usuário quer uma suíte só, no fim); abrir issue sozinho quando a `dev` ficar vermelha; `publish.yml` e `publish-image.sh` (só manuais até a #192); o job de fumaça da #1194; outras classes que limpam pouco ao terminar.

## 2. Requisitos

- R1: cada push na `dev` roda o CI completo; enquanto houver PR `dev` → `main` aberto, a suíte não roda duas vezes no mesmo commit.
- R2: PR com base velha não entra na `dev` sem rodar de novo (depende da configuração do dono; passos na issue).
- R3: falha de download de imagem ou do Maven é repetida antes de reprovar.
- R4: `changed-areas.sh` enxerga os arquivos de fora lidos por testes do back-end, e a pasta de origem do arquivo movido.
- R5: `seed.test.sh`, `aguardar-ci.test.sh` e `suggestion-status.test.sh` rodam no job `security`.
- R6: `PlatformCouponsIT` começa com o banco limpo.

## 3. Critérios de aceite

- CA1: dado um merge na `dev`, quando o push chega, então roda um `CI` com todos os jobs e o `ci-gate`. (Hoje não há `push`.)
- CA2: dado um PR `dev` → `main` aberto, quando a `dev` recebe um merge, então existe uma única execução do `CI` para aquele commit, e o `ci-gate` dela aparece no PR.
- CA3: dados dois merges seguidos na `dev`, quando o segundo chega com o CI do primeiro rodando, então o primeiro termina e o segundo espera; no PR de item, push novo continua cancelando o anterior.
- CA4: dado o ECR público respondendo 429, quando a imagem é construída, então a 2ª tentativa usa outro espelho; depois da 3ª falha, reprova. (Prova: `image-build.test.sh`.)
- CA5: dada mudança só em `docs/especificacao/03-auditoria-e-lgpd.md`, `docs/operacao/incidente-de-seguranca.md`, `infra/storage/s3.json` ou `.dockerignore`, então `backend=true`. (Falha hoje: medido.)
- CA6: dado `git mv` de `frontend/…` ou `backend/…` para fora da pasta, então a área de origem roda. (Falha hoje: medido.)
- CA7: as três provas aparecem como passos do `security`.
- CA8: dado `SeedDataIT` antes de `PlatformCouponsIT` na mesma execução, então as duas passam. (Falha hoje: `deactivate` acha 4 cupons.)

## 4. Plano técnico

### 4.1 CI na `dev` sem rodar duas vezes (R1) · `.github/workflows/ci.yml`

Causa: `ci.yml:5-7` só tem `pull_request`. A `dev` só é testada por acaso, enquanto o PR #929 (`dev` → `main`) está aberto.

Solução: **trocar** o gatilho do PR para `main` pelo push na `dev`, em vez de somar os dois:

```yaml
on:
  pull_request:
    branches: [dev]
  # A prova de dev → main é esta: o ci-gate do push fica no commit da dev, que é o topo do PR para a main (#1193).
  push:
    branches: [dev]

concurrency:
  group: ci-${{ github.event.pull_request.number || github.ref }}
  # Na dev o que está rodando termina; só o que espera é trocado pelo mais novo.
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

Por que serve para a `main`: o ruleset `protege-main` exige o status `ci-gate` no commit do topo do PR, sem exigir de qual evento ele vem, e os checks do PR #929 de hoje já ficam no próprio commit da `dev` (conferido em `2878aac4`). A documentação do GitHub diz que vale o commit do topo quando o commit de teste do merge não tem status. A `main` não tem conteúdo que a `dev` não tenha (`git diff origin/dev...origin/main` vazio), então testar a `dev` equivale a testar o merge.

Custo: igual ao de hoje com o #929 aberto (uma execução completa por merge, cerca de 22 min de relógio e 94 min somados de máquina). Sem PR de publicação aberto passa a haver execução onde hoje não há nada; é o que a issue pede.

No push não existe `github.event.pull_request`, então dois passos mudam:

- `changes`: `bash infra/scripts/changed-areas.sh "${{ github.event.pull_request.base.sha || github.sha }}" "${{ github.event.pull_request.head.sha || github.sha }}" "${{ github.base_ref || 'main' }}" >> "$GITHUB_OUTPUT"`. Alvo `main` já devolve tudo `true`; o script não muda para isso. Tem de ser a suíte inteira: esse `ci-gate` libera a publicação (RNF-36).
- `security`, gitleaks: `--log-opts "${{ github.event.pull_request.base.sha || 'origin/main' }}..${{ github.event.pull_request.head.sha || github.sha }}"`. É o mesmo intervalo que o PR para a `main` varre hoje, e não perde commit quando uma execução em espera é substituída (com `github.event.before` perderia). O checkout com `fetch-depth: 0` traz `origin/main`.

Atualizar o comentário da linha 1 ("Roda em todo PR para a dev e em cada push na dev").

Descartadas:
- `push` somado ao PR para a `main`: duas suítes no mesmo commit, e dois `ci-gate` do mesmo workflow no mesmo SHA.
- `push` que se pula quando há PR aberto: exige consultar a API, e o `ci-gate` com tudo pulado ficaria verde no mesmo commit, liberando a `main` sem teste.
- `if` que pula os jobs no PR para a `main`: job pulado por condição conta como sucesso no status exigido. Mesmo risco.
- Só numeração e compilação no push: mais barato, mas não prova a `dev` e deixaria a `main` sem prova.

Efeito colateral aceito (D1): PR para a `main` que **não** venha da `dev` não roda CI e fica travado em "waiting for status". Falha fechada, não aberta; pelo AGENTS.md esse PR não existe.

### 4.2 Base velha (R2)

O código não consegue impedir o merge: quem impede é a proteção da `dev`. O que há hoje (API, 26/12): proteção clássica na `dev`, `ci-gate` exigido, `enforcement_level: non_admins`; sem exigência de base atualizada até onde a API mostra (o detalhe pede administrador). Fila de merge não serve: só existe em repositório de organização, e este é de usuário. Os passos do dono estão na issue.

O repositório não muda nesta parte. A regra escrita no `AGENTS.md` (conferir a base antes do merge) foi sugerida ao dono na issue; não entra aqui (D2).

### 4.3 Download repetido (R3)

Causa: 21 das 67 falhas em 300 execuções. 14 são `429 toomanyrequests: Data limit exceeded` do `public.ecr.aws`, conferido no log de 51933018484. **É franquia de dados por endereço, não excesso de velocidade: repetir no mesmo registro logo depois falha de novo.** Por isso a 2ª tentativa troca de espelho. As outras 7 são o `wget` do Maven em `backend/Dockerfile:7`, que a repetição resolve.

- `backend/Dockerfile` e `frontend/Dockerfile`: antes do primeiro `FROM`, `ARG BASE_REGISTRY=public.ecr.aws/docker/library`; os três `FROM public.ecr.aws/docker/library/…` viram `FROM ${BASE_REGISTRY}/…`. O padrão é o de hoje: Render, README e `publish-image.sh` seguem iguais. O `FROM ghcr.io/nginxinc/…` não muda.
- Novo `infra/scripts/image-build.sh` e a prova `image-build.test.sh`. Espelho: `mirror.gcr.io/library`, cópia do Docker Hub mantida pelo Google; as três etiquetas usadas (`eclipse-temurin:21-jdk`, `21-jre`, `node:24-alpine`) respondem 200 lá hoje. Docker Hub direto foi descartado: a #992 saiu dele.
- `ci.yml`: `image-backend` roda `bash infra/scripts/image-build.sh backend`; `image-frontend`, `bash infra/scripts/image-build.sh frontend`.
- `ci.yml`, job `backend`, antes do `./mvnw -B verify`: passo `Baixar o Maven (repete se o repositório cair)`, `working-directory: backend`, `run: for i in 1 2 3; do ./mvnw -v && exit 0; sleep $((i * 20)); done; exit 1`. É o mesmo download que falha na imagem.

Erro de código também é repetido (o script não distingue). As camadas prontas ficam em cache; pior caso perto de 9 min, dentro dos 20 do job. Distinguir pelo texto do erro seria frágil.

### 4.4 Seleção por pasta (R4) · `changed-areas.sh`

Causa: linha 12, `git diff --name-only` mostra só o destino do arquivo movido; linhas 19-20, o back-end não tem a lista de leituras que o front ganhou na #1144.

Solução: `--no-renames` e a lista `back_reads`, no molde de `front_reads`. Varri os testes dos dois lados. Back-end lê de fora: `docs/openapi.yaml` (já em `shared`), `infra/seed` (já coberto), os dois documentos do `IncidentProcedureTest` e `infra/storage/s3.json` (`OrganizationBase.java:34`). `.dockerignore` da raiz entra por decidir o que vai na imagem. Front: a lista atual está completa. `infra/docker-compose.yml` nenhum teste lê; fica fora até a #1194. `image-build*` entra em `shared` para a mudança nele construir as imagens.

Quem mais usa: `publish.yml` (só manual, pega `backend=` e `frontend=`); a saída não muda de forma.

### 4.5 Provas no CI (R5) · job `security`

Quatro passos `bash infra/scripts/<nome>.test.sh`, depois de "Prova da seleção por pasta": `seed`, `aguardar-ci` (4 s), `suggestion-status`, `image-build`. Todos usam `psql`, `docker` ou `gh` falsos. Rodei os quatro: passam.

### 4.6 `PlatformCouponsIT` (R6)

Causa: a classe só limpa **depois** de cada teste (`AuthBase.baseClean`), então o primeiro método herda o que a classe anterior deixou; e `SeedDataIT.java:50-53` termina limpando só `account`.

- `PlatformCouponsIT.attempts()`: `admin.execute("truncate signup_attempt")` vira `truncateAll()` (`PostgresIT`), que já inclui `signup_attempt` e `coupon`. O `@BeforeEach` da base não grava no banco, então nada se perde.
- `SeedDataIT.cleanTeachers()`: `truncateCascade(jdbc, "account")` vira `truncateAll()`, para o seed não vazar para outras classes. O comentário acima dele passa a dizer isso.

A primeira resolve o critério em qualquer ordem; a segunda corta a origem. Nenhum teste existente quebra: `truncateAll` já roda antes de cada caso do `SeedDataIT`.

### 4.7 Textos que ficariam falsos

- `README.md:93`: "roda em todo PR para `dev` e em cada push na `dev`; o PR de `dev` para `main` usa o `ci-gate` do último push". Linhas 97-98 (tabela): na linha `backend`, acrescentar os quatro caminhos; em `image-*`, "repetem até 3 vezes, trocando de espelho". Linha 106: "no PR para `main` rodam todas" vira "no push da `dev` rodam todas", e `infra/scripts/image-build*` entra na lista.
- `AGENTS.md:150`: "e no PR para `main` rodam todos os jobs" vira "e no push da `dev` rodam todos os jobs (é a prova do PR para a `main`)".
- `docs/especificacao/00-visao-geral.md`: nada muda (RNF-35 e RNF-36 seguem cumpridos).

### 4.8 Onde entra o job da #1194

Entre `visual` e `security`, com `needs: changes` e `if: needs.changes.outputs.backend == 'true' || needs.changes.outputs.frontend == 'true'`; acrescentar o nome na lista `needs` do `ci-gate` (sem isso ele não reprova) e uma linha na tabela do README. A imagem sai de `image-build.sh backend`. No push da `dev` ele roda sozinho, sem mais nada. O que ele ler de fora (`infra/docker-compose.yml`, `prepare-runtime-db.sh`, `seed.sh`) a #1194 põe no `changed-areas.sh` com caso na prova. Conflito provável só nas linhas `needs:` do `ci-gate` e na tabela; a #1193 deve entrar antes.

### 4.9 Riscos

- **O `ci-gate` do push valer no PR para a `main`** vem da documentação e dos checks atuais; só se confirma depois do merge na `dev`. Conferir então no #929: um `ci-gate` verde e nenhuma execução `pull_request`. Se não valer, `branches: [dev, main]` volta a rodar (uma linha), ao custo da suíte dobrada. Nada fica liberado sem teste no meio-tempo.
- O PR do épico para a `dev` toca `.github/`, então roda tudo.
- Quando o repositório voltar a ser privado, cada merge custa cerca de 94 min de cota. Já é assim com o #929 aberto; anotado para o dono.
- `mirror.gcr.io` é cópia sob demanda, sem garantia de ter a etiqueta; por isso a 3ª tentativa volta ao ECR.
- Cruza com: #1194 (`ci.yml`, `README.md`). Nenhum outro item em andamento toca estes arquivos; `SeedDataIT` pode cruzar com quem mexer no seed, em outras linhas.

## 5. Tarefas

1. Provas primeiro: casos novos em `changed-areas.test.sh`, `image-build.test.sh` (ver falhar), depois os scripts. CA4, CA5, CA6. Prova: `bash infra/scripts/changed-areas.test.sh && bash infra/scripts/image-build.test.sh`.
2. Dockerfiles com `BASE_REGISTRY`. Prova: `docker build --check -f backend/Dockerfile .` e `docker build --check frontend` e a construção de cada imagem, uma pelo espelho.
3. `ci.yml` (4.1, 4.3, 4.5). CA1, CA2, CA3, CA7. Prova local: `python3 -c "import yaml;yaml.safe_load(open('.github/workflows/ci.yml'))"` e `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint` (imagem removida depois, como manda o AGENTS.md); os quatro `.test.sh`. CA1 a CA3 só se veem no GitHub.
4. `PlatformCouponsIT` e `SeedDataIT`. CA8. Prova, antes e depois, `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=SeedDataIT,HomologationSeedIT,PlatformCouponsIT" -Djacoco.skip=true` (47 testes; hoje 1 falha). Conferir no log que `SeedDataIT` rodou antes; se não, acrescentar `-Dfailsafe.runOrder=alphabetical`.
5. README e AGENTS.md (4.7, só a correção factual); `specs/itens/1193-dev-verde-ci-le-o-que-testa.md`; `bash infra/scripts/numeracao.sh`.

## 6. Decisões

Nenhuma muda o que o usuário do sistema vê.

- **D1 (muda a trava da publicação na `main`, que é do dono):** o PR de `dev` para `main` deixa de ter execução própria do CI; o `ci-gate` que o ruleset `protege-main` exige passa a ser o do push na `dev`, no mesmo commit. O ruleset não muda. Opções: substituir; somar; pular quando há PR. Escolhida: substituir. Uma suíte por commit, sem caminho em que o `ci-gate` fique verde sem teste. Preço: PR para a `main` vindo de outra branch fica sem CI e travado.
  **Para voltar atrás**, em `.github/workflows/ci.yml`: trocar `branches: [dev]` do `pull_request` por `branches: [dev, main]` e apagar as duas linhas `push:` / `branches: [dev]`. O resto funciona igual com ou sem o push.
- **D2:** a regra "conferir a base antes do merge" não entra no `AGENTS.md` por este item: mudar regra do repositório é do dono. Vai como sugestão na issue.
- **D3:** a 2ª tentativa de imagem usa o `mirror.gcr.io`. Opções: esperar e repetir no ECR (não resolve a franquia); entrar no ECR ou no Docker Hub com conta (credencial, é do dono); espelho. Recomendada: espelho.
- **D4:** sem abertura automática de issue quando a `dev` fica vermelha: pediria permissão de escrita ao workflow. O GitHub avisa por e-mail quem fez o push, e a regra 6 de "Autonomia" já diz o que fazer.

## Construção

- T1 — `changed-areas.sh`, `image-build.sh` (novo) e as provas. Falhou antes: os 6 casos novos de `changed-areas.test.sh` davam tudo `false`; `image-build.test.sh` sem o script. Depois: as duas provas passam.
- T2 — `BASE_REGISTRY` nos dois Dockerfiles. Prova: `docker build` direto, uma imagem por vez: a do back-end com `BASE_REGISTRY=mirror.gcr.io/library` (as duas bases vieram do espelho) e a do front-end com o padrão. As duas construíram. O `docker build --check` foi dispensado: a construção inteira prova mais.
- T3 — `ci.yml`. Prova: `actionlint` sem apontamento; `seed`, `aguardar-ci`, `suggestion-status`, `image-build` e `changed-areas` (`.test.sh`) passam.
- T4 — `PlatformCouponsIT` e `SeedDataIT`. `-Dit.test=SeedDataIT,HomologationSeedIT,PlatformCouponsIT`, nessa ordem nas duas rodadas. Antes: 47 testes, 1 falha (`PlatformCouponsIT.deactivate`). Depois: 47, 0 falhas.
- T5 — `README.md` e a linha do `AGENTS.md` sobre o que roda no push. `numeracao.sh` sem repetição.
- Limpeza: imagens `ctcore-prova-1193-backend`, `ctcore-prova-1193-frontend` e `rhysd/actionlint` removidas; a lista de imagens voltou à de antes.

### Só se confere no GitHub, depois da `dev`

- CA1 a CA3: a execução no push, uma só por commit, e a espera entre dois merges.
- O `ci-gate` do push aparecer verde no PR de `dev` para `main` e nenhuma execução `pull_request` nele. Se não valer, desfazer como na D1.
- R2 continua aberto até o dono ligar as duas opções na proteção da `dev`.

## Verificação

### Rodada 1 — OK

- Leitura do diff inteiro. No push, a seleção por pasta recebe o alvo `main` e roda tudo, e o gitleaks varre `origin/main..<commit>`; no PR, os dois ficam como eram.
- Repetidas as cinco provas de script (`image-build`, `changed-areas`, `seed`, `aguardar-ci`, `suggestion-status`): passam. `numeracao.sh` e gitleaks sem apontamento.
- NÃO CONFERIDO (só no GitHub, depois que o `ci.yml` chegar à `dev`): CA1 a CA3.
