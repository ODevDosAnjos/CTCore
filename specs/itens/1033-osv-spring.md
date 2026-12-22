# 1033 — Técnica: CI reprova por GHSA-qrf8-rpgm-gx6r e GHSA-53cv-4frm-9p27 (Spring sem correção na linha 3.5)

Origem: issue #1033. Branch: `item/1033-osv-spring`.
Tempos: especificar 2 · construir 1 · verificar 2 (regressão 1) · entregar 1 (1 rodada)

<!-- Fase 2: especificação. -->

## 1. Objetivo

Destravar o job `security` do CI, que reprova todo PR por dois alertas novos do Spring sem versão corrigida nas linhas usadas, com uma exceção temporária no OSV-Scanner para os trechos que o projeto não usa.

Fora do escopo: migrar para o Spring Boot 4 ou o Spring Framework 7; qualquer mudança em código, dependências, workflow ou no filtro de severidade.

## 2. Requisitos

- R1: o `osv-scanner.toml` ignora `GHSA-qrf8-rpgm-gx6r` e `GHSA-53cv-4frm-9p27`, cada um com motivo e prazo (`ignoreUntil`) (D1, D2).
- R2: o código do back-end não usa o que os dois alertas afetam: `EndpointRequest`, `PathRequest`, WebFlux e Jetty.
- R3: o job `security` do CI passa.

## 3. Critérios de aceite

- CA1 (R1): dado o `osv-scanner.toml`, quando lido, então tem um bloco `[[IgnoredVulns]]` para cada um dos dois IDs, com `ignoreUntil = 2027-02-15` e `reason` dizendo que não há correção na linha usada e que o trecho afetado não é usado; as duas exceções anteriores ficam como estão.
- CA2 (R2): dado o `backend/src` e o `backend/pom.xml`, quando se busca `EndpointRequest|PathRequest|webflux|jetty` sem diferenciar maiúsculas, então não há ocorrência.
- CA3 (R3): dado o PR do item, quando o job `security` roda, então passa. Só o CI prova (o `osv-scanner` não está instalado na máquina).

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda.
- Segurança: exceção de alerta de dependência, limitada aos dois IDs e com prazo. `GHSA-qrf8-rpgm-gx6r` (9.1, `spring-boot-autoconfigure` e `spring-boot-actuator-autoconfigure` 3.5.16) exige `EndpointRequest` ou `PathRequest`; `GHSA-53cv-4frm-9p27` (7.5, `spring-web` 6.2.19) exige o adaptador reativo do Jetty. O `SameSite` do cookie de sessão (`SessionCookie`, `ResponseCookie`) roda em servlet e não é afetado.
- Arquivos: `osv-scanner.toml` (raiz; o CI o passa em `--config` no job `security` de `.github/workflows/ci.yml`). Dois blocos novos, com um comentário no padrão dos existentes (#1033, data da conferência, quando reavaliar: migração para o Boot 4 ou correção nas linhas 3.5/6.2).
- Reuso: o formato das exceções já presentes no arquivo (#960).
- Riscos: passar a usar um dos trechos ignorados antes do prazo não gera alerta (o motivo escrito no arquivo é o aviso); outro alerta novo no mesmo job apareceria no CI do PR.

## 5. Tarefas

- [x] T1: acrescentar ao `osv-scanner.toml` as duas exceções — cobre CA1 — prova: `git diff osv-scanner.toml`
- [x] T2: conferir por busca que os trechos afetados não são usados — cobre CA2 — prova: `! grep -rniE 'EndpointRequest|PathRequest|webflux|jetty' backend/src backend/pom.xml` (conferido na especificação em 22/12/2026: sem ocorrência)

CA3 não tem tarefa de construção: a prova é o job `security` do PR.

## 6. Decisões

- D1: exceção com prazo, em vez de migrar para o Spring Boot 4 agora. Os trechos afetados não são usados e a migração é grande demais para destravar o CI (decisão do agente, já registrada na issue).
- D2: prazo `2027-02-15` (cerca de 8 semanas), porque a issue pede prazo curto e um dos alertas tem nota 9.1. Alternativa: `2027-04-15`, como as exceções da #960, para revisar tudo junto. No vencimento o CI volta a reprovar e força a reavaliação.
- D3: a #967 tem o mesmo módulo (`módulo: técnica`) e está em andamento; o item segue porque o alerta também trava o PR dela e os arquivos não se cruzam (decisão do agente, registrada na issue).

Telas que este item pode mudar: nenhuma.

## Construção

- T1 — arquivos: `osv-scanner.toml` — prova: `git diff osv-scanner.toml` → só os dois blocos novos (12 linhas); as duas exceções anteriores sem mudança
- T2 — arquivos: nenhum — prova: `grep -rniE 'EndpointRequest|PathRequest|webflux|jetty' backend/src backend/pom.xml` → sem ocorrência (saída 1), 22/12/2026
Testes do item: não há código nem teste; `lint`, `typecheck` e testes não se aplicam. Não rodou local: `osv-scanner` (CA3, só o job `security` do PR).
Desvios: nenhum

## Verificação

### Rodada 1 — OK — 22/12/2026, estado 76c96aab36e60515548e4e16fa6bcb3d53f01dd5

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `git diff fbdbe352 76c96aab -- osv-scanner.toml`: só dois blocos novos, com os dois IDs, `ignoreUntil = 2027-02-15` e motivo (sem correção na linha; trecho não usado); as duas exceções anteriores sem mudança |
| CA2 | PASSOU | `grep -rniE "EndpointRequest\|PathRequest\|webflux\|jetty" backend/src backend/pom.xml` sem ocorrência (saída 1); `mvnw dependency:tree` sem jetty, webflux ou reactor-netty nem de forma transitiva |
| CA3 | NÃO CONFERIDO (só no CI) | `osv-scanner` roda só no job `security` do PR; não está instalado na máquina |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 226 testes, 0 falhas, BUILD SUCCESS (62 s)
- `./backend/mvnw -f backend/pom.xml dependency:tree` → ok
- OSV (api.osv.dev), os dois IDs: 3.5.16 e spring-web 6.2.19 como "last_affected", sem versão corrigida nas linhas 3.5 e 6.2
- front (lint, typecheck, build, testes, e2e, visual) e ITs: não se aplicam (o diff não tem arquivo de código)
- fora da regressão: `bash infra/scripts/osv-high.test.sh` não roda na máquina (sem `jq`); o item não toca o filtro e o CI roda a prova

Achados: nenhum obrigatório. A autoconfiguração de segurança do actuator, que usaria `EndpointRequest`, não se aplica porque `SecurityConfig` define o próprio `SecurityFilterChain`.
A `origin/dev` está 1 commit à frente (#1031, #967), sem arquivo em comum com o item.

## Entrega

- O que muda: `osv-scanner.toml` ganha duas exceções temporárias, com validade até 15/02/2027: `GHSA-qrf8-rpgm-gx6r` (Spring Boot 3.5.16, sem correção na linha 3.5) e `GHSA-53cv-4frm-9p27` (spring-web 6.2.19, sem correção na linha 6.2). Nenhum código, dependência ou workflow muda.
- Como foi verificado: rodada 1 `OK` (estado `76c96aab`). CA1 e CA2 passaram; CA3 (`osv-scanner` no job `security` do PR) só no CI.
- Decisões: nenhuma. A validade de 15/02/2027 e o motivo de cada exceção seguem a especificação.
- Limitações: as exceções saem quando a migração para o Spring Boot 4 ou uma correção nas linhas 3.5/6.2 chegar; reavaliar até a validade. O trecho ignorado é o que o projeto não usa (`EndpointRequest`, `PathRequest`, WebFlux/Jetty).
- Base: `origin/dev` avançou um commit (#967, só front-end, sem arquivo em comum); trazida com merge, sem reverificar a regressão (a da verificação vale).
