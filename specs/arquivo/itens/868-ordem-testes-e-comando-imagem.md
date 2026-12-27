# 868 — RNF-35 · Regressão do back-end depende da ordem dos testes e comando da imagem está errado

Origem: issue #868. Branch: `item/868-ordem-testes-e-comando-imagem`.
Tempos: especificar 1 · construir 7 · verificar 6 (regressão 4, 1 rodada) · entregar 1 (1 rodada)

## 1. Objetivo

Fazer a regressão do back-end passar em qualquer ordem de classes (achado A1 da revisão da Sprint 10.5) e corrigir o comando da imagem do back-end em dois documentos (achado A2), para um clone limpo rodar o que está escrito.

Fora do escopo: limpeza de banco dos ITs que não estendem `UnitBase` (migração geral), código de produção, `Dockerfile`, CI e scripts de publicação (já usam o comando certo).

Telas que este item pode mudar: nenhuma.

## 2. Requisitos

- R1: cada teste dos ITs de unidade começa com o banco limpo e não depende do que outra classe gravou (D1).
- R2: `AGENTS.md` e `backend/README.md` trazem `docker build -f backend/Dockerfile -t ctcore-backend .` para a imagem do back-end.

## 3. Critérios de aceite

- CA1 (R1): dado `UnitCreateRouteIT` rodando antes de `UnitSettingsIT` na mesma execução, quando o comando de T1 roda, então os dois passam (hoje `UnitSettingsIT.portalRequestSwitches` falha).
- CA2 (R1): dado as 12 classes que estendem `UnitBase`, quando rodam juntas, então todas passam.
- CA3 (R2): dado o comando como está escrito em `AGENTS.md` e `backend/README.md`, quando roda na raiz do repositório, então a imagem é construída; `docker build -t ctcore-backend backend` não aparece mais em nenhum dos dois.

## 4. Plano técnico

- Dados: não muda (sem migração).
- API: não muda.
- Interface: não muda.
- Segurança: não se aplica.
- Causa: `unit.short_name` é único no banco inteiro (`V3__organizations_units_settings_limits.sql`). `UnitCreateRouteIT.crossOrganization` cria pela API a unidade "Nova" (nome curto `nova`) e não limpa; `UnitSettingsIT.portalRequestSwitches` insere `nova` direto no banco por `UnitBase.addUnit`.
- Arquivos:
  - `backend/src/test/java/br/com/ctcore/organization/UnitBase.java`: método novo `@BeforeEach void cleanDatabase()` com `truncateCascade(adminJdbc(), "organization", "account")`. Não chamar de `clean`: `SettingsOverviewIT.clean()` o sobrescreveria. `SettingsOverviewIT` fica como está.
  - `AGENTS.md`, seção "Comandos", linha "Imagens (#11)": trocar só o comando do back-end. A frase sobre o CI e o comando do front-end ficam.
  - `backend/README.md`, linha 183: trocar o comando e dizer que roda na raiz do repositório.
- Reuso: `PostgresIT.truncateCascade` (já trata o gatilho append-only de `audit_log`), com as mesmas raízes de `SettingsOverviewIT`; o texto do comando é o do README da raiz e do `ci.yml`.
- Riscos: algum IT de `UnitBase` depender de dado deixado por teste anterior; aparece no comando de CA2. `OrganizationBase` não muda, para não alcançar os ITs de outros pacotes.

## 5. Tarefas

- [x] T1: rodar o comando abaixo antes de mexer e registrar a falha; acrescentar a limpeza em `UnitBase`; rodar de novo — cobre CA1 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='UnitCreateRouteIT,UnitSettingsIT' -Dfailsafe.runOrder=alphabetical -Djacoco.skip=true`
- [x] T2: rodar todas as classes que usam a base alterada — cobre CA2 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='Unit*IT,LastChangeIT,SettingsOverviewIT' -Djacoco.skip=true`
- [x] T3: corrigir o comando em `AGENTS.md` e `backend/README.md` e construir a imagem com ele, seguindo "Docker local" do `AGENTS.md` (uma cópia só de `ctcore-backend`; remover pelo ID apenas o `<none>` que este build deixar) — cobre CA3 — prova: `docker build -f backend/Dockerfile -t ctcore-backend .`

## 6. Decisões

- D1: limpar o banco em `UnitBase`, antes de cada teste, em vez de renomear o `nova` de um dos dois. Motivo: a issue pede banco limpo e independência de ordem (regra "Testes e banco"), e um ponto só cobre as 12 classes. Alternativa descartada: nome curto aleatório no teste (uma linha, mas deixa a dependência para o próximo nome repetido).
- D2: acrescentar `-Dfailsafe.runOrder=alphabetical` ao comando da issue, para garantir que `UnitCreateRouteIT` rode antes, como o "Pronto quando" exige, em vez de depender da ordem do sistema de arquivos.
- D3: a edição do `AGENTS.md` é a correção de um comando errado, pedida na issue do dono; nenhuma regra muda.

## Construção

- T1 — arquivos: `backend/src/test/java/br/com/ctcore/organization/UnitBase.java` — prova: comando de T1 antes → `UnitSettingsIT.portalRequestSwitches` falha com `duplicate key ... unit_short_name_key` (20 testes, 1 erro); depois → 20 testes, 0 falhas.
- T2 — arquivos: nenhum — prova: comando de T2 → 76 testes, 0 falhas (13 classes: as 12 de `UnitBase` e `UnitModalityIT`, que o padrão `Unit*IT` também pega).
- T3 — arquivos: `AGENTS.md`, `backend/README.md` — prova: `docker build -f backend/Dockerfile -t ctcore-backend .` → imagem construída; o comando antigo não aparece mais nos dois. `ctcore-backend` reconstruída, versão anterior (`6139dc2c3eb8`) já não existe e nenhum `<none>` ficou.

Testes do item: os dois comandos acima (T1 e T2). `lint` e `typecheck` não se aplicam (sem mudança no front).
Desvios: nenhum.
Arquivos contáveis: 1.
Não é do item: `specs/revisoes/sprint-10.5.md` (sem commit antes desta fase).

## Verificação

### Rodada 1 — OK — 08/12/2026, estado c8e8aabe88e5e8459e48ebd28bfa0e67167ea295

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | comando de T1 → `UnitCreateRouteIT` (2) rodou antes de `UnitSettingsIT` (18); 20 testes, 0 falhas |
| CA2 | PASSOU | comando de T2 em ordem alfabética e inversa → 76 testes, 0 falhas nas duas (as 12 classes de `UnitBase` e `UnitModalityIT`) |
| CA3 | PASSOU | `docker build -f backend/Dockerfile -t ctcore-backend .` → imagem construída; `git grep` não acha o comando antigo fora de `specs/`. `ctcore-backend` reconstruída (`a7d23c765ebb` → `7c717fdd3e28`), nenhum `<none>` ficou |

Comandos: `./backend/mvnw -f backend/pom.xml test` → 190 testes, 0 falhas; T1 e T2 (duas ordens) → BUILD SUCCESS; `docker build` → ok. Front-end não tocado.
Achados: nenhum. Conferido também: o catálogo global semeado por migração (`modality`, `modality_default_level`) não referencia `organization` nem `account`, então o `truncate ... cascade` não o apaga.

## Entrega

- O que muda: `UnitBase` ganha `@BeforeEach cleanDatabase()` (trunca `organization` e `account` em cascata antes de cada teste), e o comando da imagem do back-end passa a ser `docker build -f backend/Dockerfile -t ctcore-backend .` em `AGENTS.md` e `backend/README.md`. Sem migração, API ou código de produção.
- Verificação: rodada 1 OK (CA1 a CA3). Comandos: `mvnw test` 190 testes, 0 falhas; T1 e T2 em duas ordens, 76 testes, 0 falhas; `docker build` com o comando novo.
- Decisões: D1 (limpeza em `UnitBase` em vez de renomear), D2 (`-Dfailsafe.runOrder=alphabetical` no comando), D3 (correção do comando, sem mudança de regra).
- Limitação: `specs/revisoes/sprint-10.5.md` continua sem commit (não é do item) e ficou fora deste commit.
- Base `dev` sem commits novos quando a entrega começou; sem regressão local extra (regra de "Quem roda o quê").
