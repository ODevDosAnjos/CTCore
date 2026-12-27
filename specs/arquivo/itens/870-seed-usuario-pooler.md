# 870 — Seed de homologação aceita usuário do pooler do Supabase (papel.projeto)

Origem: issue #870. Branch: `item/870-seed-usuario-pooler`.
Tempos: especificar 2 · construir 3 · verificar 3 (regressão 2; 1 rodada) · entregar 2

## 1. Objetivo

Fazer o deploy de homologação voltar a subir com o PostgreSQL no Supabase pelo Session pooler: o usuário de login é `papel.id-do-projeto`, mas o seed precisa do nome do papel (`papel`) em `REVOKE`, `GRANT` e na consulta de privilégios.

Fora do escopo: `application.yml`, comportamento do seed (`HomologationSeed`), variáveis de ambiente, telas e outros arquivos.

Telas que este item pode mudar: nenhuma.

## 2. Requisitos

- R1: `HomologationSeedConfig.roleName(String loginUser)`, estático, devolve o texto antes do primeiro `.`; sem ponto, devolve o mesmo texto; vazio ou nulo devolve vazio.
- R2: o `HomologationSeed` recebe `roleName(spring.datasource.username)` como papel da API; a conexão continua usando o usuário completo.
- R3: o seed com usuário sem ponto se comporta como antes.

## 3. Critérios de aceite

- CA1 (R1): `roleName("ctcore_app.abc123")` → `ctcore_app`; `roleName("ctcore_app")` → `ctcore_app`; `roleName("")` → `""`; `roleName(null)` → `""`.
- CA2 (R2): em `homologationSeedStrategy`, o terceiro argumento de `new HomologationSeed(...)` é `roleName(runtimeUser)` (conferência no diff; `application.yml` sem mudança).
- CA3 (R3): `HomologationSeedIT` continua verde, sem ser alterado.

## 4. Plano técnico

- Dados: não muda (sem migração).
- API: não muda.
- Interface: não muda.
- Segurança: o papel continua passando por `ident()` (aspas escapadas) antes de entrar no SQL; nenhum privilégio novo. O id do projeto do Supabase não entra em código, teste nem PR: usar só o fictício `abc123` (repositório público).
- Arquivos:
  - `backend/src/main/java/br/com/ctcore/seed/HomologationSeedConfig.java`: acrescentar `static String roleName(String loginUser)` (visível no pacote), com comentário curto sobre o formato `papel.projeto` do Supavisor, e usá-lo em `homologationSeedStrategy`.
  - a criar: `backend/src/test/java/br/com/ctcore/seed/HomologationSeedConfigTest.java` (teste de unidade, sem Spring).
- Reuso: `ident()` e o tratamento de usuário vazio já existentes em `HomologationSeed`.
- Riscos: papel local cujo nome tenha `.` seria cortado (D1). Não há prova local contra o Supabase; a confirmação do deploy é do dono.

## 5. Tarefas

- [x] T1: criar `roleName`, usá-lo em `homologationSeedStrategy` e criar `HomologationSeedConfigTest` com os quatro casos — cobre CA1, CA2 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=HomologationSeedConfigTest`
- [x] T2: rodar o IT do seed, sem alterá-lo (Docker ativo) — cobre CA3 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=HomologationSeedIT -Djacoco.skip=true`

## 6. Decisões

- D1: cortar no primeiro `.`, como a issue pede, sem opção de configuração nem variável nova. Os papéis do projeto (`ctcore_app`) não têm ponto. Alternativa descartada: variável só para o nome do papel (a issue põe variáveis de ambiente fora do escopo).
- Suposição: só o `HomologationSeedConfig` usa o usuário de login como nome de papel no back-end (busca por `spring.datasource.username` e `DB_RUNTIME_USER` em `backend/src/main`: só ele e o `application.yml`). Se o deploy falhar em outro ponto, é achado novo.

## Construção

- T1 — arquivos: `backend/src/main/java/br/com/ctcore/seed/HomologationSeedConfig.java`, `backend/src/test/java/br/com/ctcore/seed/HomologationSeedConfigTest.java` (novo) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=HomologationSeedConfigTest` → 1 teste (4 casos), 0 falhas; antes de criar `roleName` o teste falhava na compilação. CA2 conferido no diff: terceiro argumento é `roleName(runtimeUser)`; `application.yml` sem mudança.
- T2 — arquivos: nenhum — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=HomologationSeedIT -Djacoco.skip=true` → 8 testes, 0 falhas.

Testes do item: os dois acima, verdes. `lint` e `typecheck` são do front-end, que o item não toca.
Desvios: nenhum.
Arquivos contáveis: 2.
Não é do item: `specs/revisoes/sprint-10.5.md` (sem commit, já estava assim).

## Verificação

### Rodada 1 — OK — 08/12/2026, estado e0d298bd580f52e6f66dfcab7b92e16424487da3

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `HomologationSeedConfigTest` rodou no `mvnw test`: 1 teste com os quatro casos, 0 falhas |
| CA2 | PASSOU | diff: terceiro argumento de `new HomologationSeed(...)` é `roleName(runtimeUser)`; `application.yml` fora do diff |
| CA3 | PASSOU | `HomologationSeedIT`: 8 testes, 0 falhas; arquivo fora do diff |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 191 testes, 0 falhas, BUILD SUCCESS
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=HomologationSeedIT -Djacoco.skip=true` → 8 testes, 0 falhas, BUILD SUCCESS
- Front-end não tocado: sem `lint`, `typecheck`, `build`, `npm test`, e2e nem visual.

Achados: nenhum. A confirmação do deploy contra o Supabase não é critério do item (risco registrado no plano).

## Entrega

O que muda: `HomologationSeedConfig.roleName(String)` devolve o texto antes do primeiro `.` do usuário de login (`papel.projeto`, formato do Session pooler do Supabase). O seed usa esse nome como papel da API (`REVOKE`, `GRANT` e consulta de privilégios); a conexão continua com o usuário completo. Teste de unidade novo: `HomologationSeedConfigTest` (4 casos).

Verificação: rodada 1 OK (estado `e0d298bd`). Regressão local da verificação: `mvnw test` (191 testes, 0 falhas) e `HomologationSeedIT` (8 testes, 0 falhas).

Decisão: corte no primeiro `.`, sem variável nova (D1). Papel local com ponto seria cortado; os papéis do projeto não têm ponto.

Limitação: não há prova local contra o Supabase real; a confirmação do deploy é do dono.

Fora do commit: `specs/revisoes/sprint-10.5.md` (não é do item, já estava sem commit).
