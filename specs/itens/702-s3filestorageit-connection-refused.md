# 702 — Técnica · S3FileStorageIT falha com Connection refused em execução local do verify

Origem: issue #702 (achada na #690). Branch: `item/702-s3filestorageit-connection-refused`.
Tempos: especificar 29 (2) · construir 34 (2) · verificar 7 (regressão 5) (1) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Que o `verify` não falhe mais em `S3FileStorageIT` por `Connection refused`, para quem roda o back-end local. A especificação indica que a condição da falha já saiu da `dev` (D1); o item prova isso e registra a causa, sem mudar código se a falha não voltar. O estouro da espera de subida do SeaweedFS com a máquina carregada, visto na construção, é tratado como ambiente (D5).

Fora do escopo: produção (`S3FileStorage`, `StorageConfig`), `infra/docker-compose.yml`, outros testes instáveis e a lentidão de subida do SeaweedFS (cerca de 22 s).

### O que foi apurado

- A medição da #690 rodou sobre `02f0594` (24/11). Ali `S3FileStorageIT` subia um SeaweedFS **próprio**, além do de `OrganizationBase`.
- A #763 (`fe117aa6`, 27/11) acabou com o segundo contêiner: o IT usa `OrganizationBase.storageEndpoint()`, um só para toda a execução.
- Partida a frio, 3 de 3: `/status` só responde 200 depois que o servidor S3 subiu (cerca de 22 s), e criar o bucket e gravar logo em seguida respondem 200. A espera atual (`Wait.forHttp("/status")`) não deixa janela.
- Na `dev` atual: `S3FileStorageIT` sozinho, 3 de 3 verde; `organization.*IT` com `storage.*IT`, 126 testes, verde.
- CI: nas 150 execuções com falha mais recentes do `ci.yml`, nenhuma linha de erro cita `S3FileStorageIT`; há pelo menos 5 jobs `backend` (`mvnw -B verify`) verdes em 24/12 e 25/12.
- Não há log nem pilha das falhas originais: o mecanismo exato do `Connection refused` não está provado.

## 2. Requisitos

- R1: `S3FileStorageIT` passa em 5 execuções seguidas, local, usando o contêiner de `OrganizationBase` (D4).
- R2: `S3FileStorageIT` passa em 5 execuções de `verify` no CI.
- R3: a causa apurada, o que foi provado e o que é suposição ficam registrados neste arquivo.
- R4: nenhuma estabilização por retry, `Thread.sleep` ou timeout maior sem motivo medido e registrado.

## 3. Critérios de aceite

- CA1 (R1): dado o Docker ativo, quando `S3FileStorageIT` roda 5 vezes seguidas, uma por chamada, então as 5 terminam com `BUILD SUCCESS` e 6 testes, 0 falhas e 0 erros. Execução em que o contêiner nem sobe (`ContainerLaunchException` no SeaweedFS ou no PostgreSQL) é falha de ambiente: não conta como passou nem como defeito, fica registrada, e o que faltar para as 5 fica "NÃO CONFERIDO (ambiente)", com o CI do PR como prova (D5).
- CA2 (R2): dado o código atual da `dev`, quando se olham 5 jobs `backend` verdes do `ci.yml` (incluído o do PR do item), então todos passaram por `mvnw -B verify`, com os identificadores registrados.
- CA3 (R3): a seção "Construção" traz o resultado de cada execução de CA1 e a causa, separando o provado do suposto.
- CA4 (R4): o diff do item não tem retry, `Thread.sleep` nem timeout novo.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda.
- Segurança: não se aplica.
- Arquivos: só este arquivo de item. Nenhum código.
- Reuso: contêiner único de `backend/src/test/java/br/com/ctcore/organization/OrganizationBase.java` (`STORAGE`, `storageEndpoint()`), já usado por `AuthBase` e `S3FileStorageIT`.
- Se `S3FileStorageIT` falhar com o contêiner já de pé (teste vermelho, `Connection refused` ou `failed to respond`): guardar `backend/target/failsafe-reports/*S3FileStorageIT*` e o `docker logs` do contêiner SeaweedFS (seguir o log durante a execução, porque o Ryuk remove o contêiner no fim), parar a construção e pedir `especificar 702 --ajustar` com a pilha. Não corrigir no escuro. Falha de subida segue CA1: não repetir o mesmo comando mais de uma vez.
- Riscos: a falha original apareceu em 6 de 10 `verify` completos, com duas séries ao mesmo tempo na mesma máquina; CA1 quase não carrega a máquina, e o uso junto com os outros ITs fica provado só pelo CI (CA2). Se a falha voltar, aparece no `verify` e é registrada nesta issue ou numa nova.

## 5. Tarefas

- [x] T1: rodar `S3FileStorageIT` 5 vezes seguidas, uma por chamada e em primeiro plano, e registrar resultado e tempo de cada uma — cobre CA1, CA3 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=S3FileStorageIT -Djacoco.skip=true`
- [x] T2: registrar em "Construção" os jobs `backend` verdes do CI e a causa apurada, e conferir que o diff não tem código — cobre CA2, CA3, CA4 — prova: `gh run view <id> --json jobs` de cada execução e `git diff --stat origin/dev`

## 6. Decisões

- D1: não mudar código. Motivo: o segundo contêiner, presente quando a falha foi medida, saiu na #763, a partida a frio não mostra janela de prontidão e a falha não se repetiu desde então nas execuções vistas. Alternativa descartada: acrescentar espera por escrita no S3 ou retry, sem falha reproduzida que mostre que resolve algo.
- D2: removida, substituída por D4. O subconjunto (130 das 302 classes `*IT`) não terminou em 20 minutos na construção.
- D3: a prova do CI aceita execuções já feitas sobre o código atual, sem reexecutar o mesmo job 5 vezes: o item não muda código.
- D4 (critério de aceite; decisão do agente; ajuste pedido em "Construção"): a prova local são 5 execuções só de `S3FileStorageIT`. Pergunta: como provar o "Pronto quando" local, se o subconjunto de D2 não cabe no limite? Opções: (a) só `S3FileStorageIT`; (b) um subconjunto menor de ITs que usam o armazenamento; (c) só o CI. Escolhida (a): é o teste que a issue cita, sobe o mesmo contêiner de `OrganizationBase` e cabe no limite; (b) não tem corte natural e continua sujeito à carga; o uso junto com os outros ITs fica com o CI (CA2).
- D5 (escopo; decisão do agente; ajuste pedido em "Construção"): não aumentar a espera de subida em `OrganizationBase`; o estouro é ambiente. Pergunta: a falha de subida entra no item? Opções: (a) `withStartupTimeout` maior; (b) tratar como ambiente. Escolhida (b): é outro erro, visto em uma única execução, com a máquina carregada a ponto de o PostgreSQL também estourar por tempo de leitura na mesma sessão; a subida normal leva cerca de 25 s contra a espera padrão de 60 s; e não há medida de quanto tempo bastaria, então um número maior seria chute (R4). Se repetir com a máquina sem outra carga, vale abrir o ajuste com a medição.
- Suposição: o `Connection refused` vinha do contêiner próprio do IT ou da carga de dois SeaweedFS com duas séries de `verify` ao mesmo tempo. Se estiver errada, a falha volta em T1 ou depois, e vale o passo de falha do plano.

## Construção

A `dev` foi trazida por fast-forward antes dos testes (`5a7359c9`, #110; o branch não tinha commit).

- T1 — não marcada: não rodou até o fim (máquina carregada por outras sessões; havia outros SeaweedFS, PostgreSQL e o container do visual no ar). Nenhuma das 5 execuções foi concluída. Execução 1, comando da T1: encerrada em 1201 s (`exit 124`, limite de 20 min), 167 testes rodados, 0 falhas, 5 erros `CannotGetJdbcConnectionException` (`SocketTimeoutException: Read timed out` no PostgreSQL) em `identity`; não chegou ao pacote `storage`; nenhum `Connection refused`. Não repetida.
- T2 — arquivos: este — prova: `gh run view <id> --json jobs` e `git diff --stat origin/dev` (vazio; nenhum código) → ok.

Medição extra, para o ajuste (não é a T1): `verify` só com `organization.*IT,storage.*IT`, uma vez → `BUILD FAILURE` em 180 s, 121 testes, 116 erros. O SeaweedFS compartilhado não subiu: `ContainerLaunchException`, `Timed out waiting for URL to be accessible (.../status should return HTTP 200)`, `SocketTimeoutException: Read timed out` (`OrganizationBase.java:40`, espera padrão do Testcontainers). Com a falha no inicializador estático, `S3FileStorageIT` terminou com `NoClassDefFoundError`. O log do contêiner saiu vazio.

Jobs `backend` (`mvnw -B verify`) verdes no CI: 51713444987 (`dev`, `5a7359c9`), 51689481767 (`dev`, `6c327fe6`), 51710556315 (#110), 51708448975 (#375), 51701042319 (#110). O PR do item ainda não existe.

Causa:
- Provado: na `dev` atual, sob carga, o SeaweedFS compartilhado pode não responder `/status` dentro da espera de subida, e todos os ITs que dependem de `OrganizationBase` falham. No CI, os 5 jobs acima passaram.
- Não provado: o `Connection refused` da #690 não se reproduziu; a origem dele (contêiner próprio do IT ou dois SeaweedFS com duas séries ao mesmo tempo) continua suposição.

Testes do item: não há código novo; T1 não concluída.
Desvios: fast-forward da `dev`; a medição extra acima.

Pedido de ajuste: CA1, D1 e D2 (R1).
- D2 diz que o subconjunto cabe no limite de 20 minutos. Não coube: são 130 das 302 classes `*IT`, e a execução 1 não chegou ao fim em 20 min nesta máquina com agentes em paralelo (condição prevista no `AGENTS.md`). CA1 precisa de um conjunto menor ou de outra prova.
- D1 (sem mudança de código) e o passo "Se falhar" do plano: `S3FileStorageIT` falhou localmente, por outro erro (tempo de subida do SeaweedFS, não `Connection refused`). A especificação precisa decidir se isso entra no item (por exemplo, `withStartupTimeout` em `OrganizationBase`, que o R4 só aceita com motivo medido) ou se é tratado como ambiente.

### Retomada após o ajuste (D4, D5)

O pedido de ajuste acima foi atendido pela especificação (D4 e D5).

- T1 — arquivos: este — prova: comando da T1, 5 chamadas seguidas em primeiro plano, com `HEAD` igual a `origin/dev` (`5a7359c9`) → 5 de 5 `BUILD SUCCESS`, 6 testes, 0 falhas, 0 erros. Tempos: 54 s, 51 s, 48 s, 51 s, 49 s. Nenhum `Connection refused` nem `ContainerLaunchException`. Havia um SeaweedFS e dois PostgreSQL de outra sessão no ar (não tocados).

Testes do item: as 5 execuções acima; não há código novo (`git status`: só este arquivo). CA2: o job `backend` do PR do item ainda não existe; é conferido na entrega.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 9093a7d1b509c0b73b1a15c2d713e52fe3bda034

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | 5 execuções seguidas do comando da T1, uma por chamada: 5 de 5 `BUILD SUCCESS`, 6 testes, 0 falhas, 0 erros (44, 43, 37, 44 e 46 s); sem `Connection refused` nem `ContainerLaunchException` |
| CA2 | PASSOU | log dos jobs `backend` 159863167403, 159784371738, 159853633140, 159857200063 e 159822617983 (execuções 51713444987, 51689481767, 51710556315, 51708448975 e 51701042319): passo `mvnw -B verify` verde e `S3FileStorageIT` com 6 testes, 0 falhas. O job do PR do item ainda não existe (só no CI): conferir na entrega, antes do merge |
| CA3 | PASSOU | "Construção" traz o resultado das 5 execuções e a causa, separando "Provado" de "Não provado" |
| CA4 | PASSOU | `git diff --stat` de `5a7359c9` até o estado: só este arquivo |

Comandos: `verify -Dit.test=S3FileStorageIT` 5 vezes (acima); `./backend/mvnw -f backend/pom.xml test` → 244 testes, 0 falhas, `BUILD SUCCESS` (59 s). Front-end (`lint`, `typecheck`, `build`, testes, e2e, visual): não se aplica, nenhum arquivo do front nem tela tocados.

Achados:
- sugestão, especificação/registro, "Construção", linha "Jobs `backend` (`mvnw -B verify`) verdes no CI" — os números citados são de execuções (run), não de jobs (os de job estão na tabela acima); a execução 51701042319 terminou `failure` no total, com o job `backend` verde.

## Entrega

O que muda: nenhum código do produto nem de teste. Só este arquivo de item (a especificação, a construção e a verificação).

Resultado: a falha `Connection refused` da #690 não se repetiu nas 5 execuções locais de `S3FileStorageIT` (CA1) nem nos 5 jobs `backend` verdes do CI da `dev` (CA2). A causa exata continua não provada (ver "Causa"). Por D1, nenhuma correção foi feita.

Verificação: rodada 1, `OK`, estado `9093a7d1b509c0b73b1a15c2d713e52fe3bda034`. O estado atual difere só deste arquivo.

Base: `dev` em `5a7359c9`, igual à branch no início da entrega; não houve merge de base nem regressão nova.

Decisões que o revisor precisa conhecer: D4 (prova local só de `S3FileStorageIT`, porque o subconjunto de D2 não coube no limite) e D5 (falha de subida do SeaweedFS tratada como ambiente, sem aumentar a espera).

Limitações: CA2 pedia o job `backend` do próprio PR; ele só existe depois do push e é conferido pelo CI do PR antes do merge. Não há `specs/backlog.md` no repositório (a `AGENTS.md` diz que saiu), então a situação não é marcada num backlog.
