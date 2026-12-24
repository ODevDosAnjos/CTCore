# 696 — Técnica · Migrar ITs de organization e terms para Clock fixo (medição da #693)

Origem: issue #696. Branch: `item/696-clock-fixo-organization-terms`.
Tempos: especificar 6 · construir 60 · verificar 12 (2 rodadas) (regressão 7) · entregar 2 (aprox., desde o início desta fase)

## 1. Objetivo

Os ITs de `organization` e `terms` que falharam com a JVM adiantada (#693) deixam de misturar o relógio do banco com o da aplicação: o teste fixa o `Clock` e grava as datas a partir dele. Serve ao CI e ao dono (a `dev` não fica vermelha pelo calendário).

Fora do escopo: código de produção e migrações; decidir a regra geral de relógio do banco (#699); outros ITs de `organization` com `now()` que não estão na lista da issue; #697 e #698.

## 2. Requisitos

- R1: antes de mudar cada IT, a causa da falha é confirmada (comentário do dono na issue).
- R2: nos arquivos do item (os 6 ITs e `CoordinationTransferBase`), nenhum SQL ou código de teste usa `now()`, `current_date`, `Instant.now()` ou `LocalDate.now()`; datas gravadas pelo teste vêm de um `Clock` fixo.
- R3: onde a aplicação compara ou ordena a data com o `Clock`, o teste substitui o bean `Clock` por um fixo ou controlado por ele.
- R4: cada teste continua afirmando o mesmo, sem retry e sem timeout ou espera maior.
- R5: os ITs passam na data real e com o relógio da JVM em 14/12/2026 e 31/12/2026; falha que venha só do mecanismo de medição fica registrada com a causa.

## 3. Critérios de aceite

- CA1 (R1): a seção "Construção" traz, para cada um dos 6 ITs, a causa confirmada da falha da #693 (teste falho, mensagem, origem).
- CA2 (R2): a busca por `now\(|current_date|current_timestamp|Instant\.now|LocalDate\.now` nos 7 arquivos não acha nada.
- CA3 (R3, R4): dado o `Clock` fixo em data diferente da do banco, quando rodam `CoordinationTransferIT`, `CoordinationTransferKeepUnitsIT`, `UnitDeactivationIT`, `LastChangeIT`, `OrganizationProfileIT` e `TermsIT`, então todos passam, inclusive token de reautenticação vencido (`REAUTH_REQUIRED`) e a ordem da "última alteração".
- CA4 (R4): o diff não muda nenhuma asserção, não acrescenta retry e não aumenta espera ou timeout.
- CA5 (R5): com a JVM adiantada para 14/12/2026 e para 31/12/2026, os 6 ITs passam; a única falha admitida é a que a construção provar ser do libfaketime com o contêiner em horário real (ex.: URL assinada do armazenamento em `logoReplace`), registrada no item. Se o ambiente não rodar em 1 hora, fica `NAO_CONFERIDO` (D4).

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam. Telas que este item pode mudar: nenhuma.
- Só testes, em `backend/src/test/java/br/com/ctcore/`:
  - `organization/CoordinationTransferBase.java`: `@Import(UnitCreateIT.FixedClock.class)`; `expires_at` da sessão e do token e `enabled_at` passam a parâmetro calculado de `UnitCreateIT.FixedClock.NOW`.
  - `organization/CoordinationTransferIT.java`: token vencido = `NOW` menos 1 minuto.
  - `organization/CoordinationTransferKeepUnitsIT.java`: `expires_at` e `ends_on` a partir de `NOW`.
  - `organization/UnitDeactivationIT.java`: mesmo `@Import` e mesmas trocas.
  - `organization/LastChangeIT.java`: `@TestConfiguration` aninhado com `Clock` controlado pelo teste (`@Primary`), que avança 1 s antes de cada requisição de escrita (`ok(...)`) e antes de `audited(...)`; `audited` grava `occurred_at` com ele. `Clock` parado não serve: `LastChange` ordena por `occurred_at` e haveria empate.
  - `organization/OrganizationProfileIT.java`: só `enabled_at` passa a parâmetro. Sem `Clock` fixo (D3).
  - `terms/TermsIT.java`: não tem `now()` e `Terms` não usa data; só muda se T1 achar causa de data.
- Reuso: `UnitCreateIT.FixedClock` (mesmo pacote; o mesmo contexto Spring serve as classes que o importam). Modelo de relógio controlado: `AccountIT.MutableClock` (não é visível fora de `identity`).
- Causas lidas no código, a confirmar em T1:
  - `REAUTH_REQUIRED`: `reauth_token.expires_at` é `now()` do banco + 5 min e `CriticalActionGuard` compara com o `Clock` da aplicação.
  - `LastChangeIT`: a linha de `audited()` usa `now()` do banco e as demais, o `Clock` (`AuditService`); com a JVM adiantada a ordem se inverte.
  - `logoReplace`: a URL é assinada com o relógio da JVM e o armazenamento a confere com o relógio real; o bean `Clock` não alcança a assinatura.
  - `TermsIT.concurrent`: sem data no caminho; suspeita de o libfaketime afetar o relógio monotônico (`Thread.sleep`).
- Risco: ordenação por `occurred_at` empatada em outro teste que passe a usar `Clock` parado (conferido: por isso D3).

## 5. Tarefas

- [x] T1: confirmar a causa de cada falha, rodando os 6 ITs antes da mudança em contêiner descartável `maven:3.9-eclipse-temurin-21` + `faketime` (mecanismo da #693, `FAKETIME` em 14/12/2026, com `FAKETIME_DONT_FAKE_MONOTONIC=1`; limite de 1 hora; contêiner e imagem removidos ao fim) — cobre CA1 — prova: saída com os testes falhos registrada em "Construção"
- [x] T2: fixar o `Clock` e trocar os `now()` em `CoordinationTransferBase`, `CoordinationTransferIT`, `CoordinationTransferKeepUnitsIT` e `UnitDeactivationIT` — cobre CA2, CA3, CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=CoordinationTransferIT,CoordinationTransferKeepUnitsIT,UnitDeactivationIT" -Djacoco.skip=true`
- [x] T3: relógio controlado em `LastChangeIT` e parâmetro em `OrganizationProfileIT` — cobre CA2, CA3, CA4 — prova: o mesmo comando com `-Dit.test=LastChangeIT,OrganizationProfileIT,TermsIT`
- [ ] T4: rodar os 6 ITs com a JVM em 14/12/2026 e 31/12/2026 (ambiente de T1) — cobre CA5 — prova: resultado por data em "Construção"

## 6. Decisões

- D1: relógio do banco vs `Clock` (assunto da #699, aberta e sem vínculo "bloqueada por"): neste item vale a alternativa B (os testes gravam as datas a partir do `Clock`; produção não muda). É a única que cabe num item só de teste e não fecha a porta para a A. A regra geral e o texto do `AGENTS.md` continuam com a #699. Alternativas: A ou híbrido, que mudam produção.
- D2: reusar `UnitCreateIT.FixedClock` em vez de criar um `Clock` compartilhado. Alternativa: classe de apoio nova.
- D3: `OrganizationProfileIT` não substitui o bean `Clock`: a única data do teste é `enabled_at` (só conferida como preenchida) e `lastLink` ordena auditoria por `occurred_at`, que empataria com relógio parado. `TermsIT` fica como está se T1 confirmar que a falha não é de data. Alternativa: `Clock` fixo nas duas sem efeito no que falhou.
- D4: se o contêiner com libfaketime não funcionar em 1 hora, T1 e T4 ficam `NAO_CONFERIDO`; a confirmação da causa passa a ser a leitura do código (seção 4) e o CI do PR é a prova (regra 2 de "Autonomia"). O `Clock` fixo em data diferente da do banco (CA3) já exercita a separação dos relógios.

## Construção

- T1: contêiner `maven:3.9-eclipse-temurin-21` + `faketime` (`FAKETIME_DONT_FAKE_MONOTONIC=1`), código de antes da mudança, `FAKETIME=@2026-12-14 12:00:00`, o mesmo comando de T2 com os 6 ITs: 61 testes, 3 falhas. Como hoje é 23/12/2026, 14/12 deixa a JVM **atrás** do banco (na #693 ela estava à frente).
  - `CoordinationTransferIT.reauth`: `[expired] expected: 403 but was: 204`. Origem: `expires_at` = `now() - 1 min` do banco, ainda no futuro para o `Clock` da aplicação. Com a JVM à frente, o mesmo desencontro vence o token válido (`REAUTH_REQUIRED`, #693).
  - `UnitDeactivationIT.reauth`: `[expired<uuid>] expected: 403 but was: 204`. Mesma origem.
  - `OrganizationProfileIT.logoReplace`: `expected: 200 but was: 403` no download da URL assinada. Origem: assinatura com o relógio da JVM, conferida pelo armazenamento no relógio real (libfaketime; o bean `Clock` não alcança).
  - `CoordinationTransferKeepUnitsIT`, `LastChangeIT` e `TermsIT` passaram nesta data. Causa só por leitura do código (D4): `KeepUnits`, token de reautenticação `now() + 5 min` contra o `Clock` (`REAUTH_REQUIRED` com a JVM à frente); `LastChange`, `occurred_at` de `audited()` com `now()` do banco e o resto com o `Clock`; `TermsIT.concurrent`, sem data no caminho: não reproduzida, arquivo sem mudança (D3).
- T2: `CoordinationTransferBase`, `CoordinationTransferIT`, `CoordinationTransferKeepUnitsIT`, `UnitDeactivationIT` (em `backend/src/test/java/br/com/ctcore/organization/`): datas como parâmetro de `UnitCreateIT.FixedClock.NOW` (20/10/2026, o banco em 23/12/2026). Prova: `mvnw verify` dos 6 ITs, na data real: 10 + 5 + 7 verdes.
- T3: `LastChangeIT` com `Clock` que anda 1 s por gravação; `OrganizationProfileIT` com `enabled_at` parametrizado. Mesma execução: `LastChangeIT` 7, `OrganizationProfileIT` 21, `TermsIT` 11, todos verdes. Total: 61 testes, 0 falhas.
- Busca do CA2 nos 7 arquivos: nada. Nenhuma asserção, retry, espera ou timeout mudou. 6 arquivos contáveis, só testes.
- T4: **não rodou: travou** (`NAO_CONFERIDO`, D4). Nenhum resultado com a JVM adiantada. Três execuções pararam em `Running br.com.ctcore.organization.LastChangeIT` até o `timeout`: 31/12 com o código de antes (20 min; o motor do Docker respondeu `500` a `docker ps`/`top` por mais de 10 min e voltou sozinho), 31/12 com o código novo (~10 min) e 14/12 com o código novo (8 min). Causa não confirmada; como o código de antes também parou, a suspeita é o ambiente (Docker carregado por outros agentes e/ou libfaketime), não a mudança: `LastChangeIT` passa fora do contêiner (T3). Limite de 1 h do D4 esgotado. O CI do PR é a prova (regra 2 de "Autonomia").
- Limpeza: contêiner `ct696-faketime` e imagem `maven:3.9-eclipse-temurin-21` removidos.
- Regressão: não rodada na construção (é da verificação).


## Verificação

### Rodada 1 — NAO_CONFERIDO — ecb242590ba3d37e2cec9c0ed3e8c507af4f3310

| Critério | Status | Evidência |
|---|---|---|
| CA1 | NÃO CONFERIDO | 3 ITs com causa reproduzida (T1). `KeepUnits` e `LastChange` só por leitura, conferida aqui no código (`CriticalActionGuard`: `expires_at > :now` com o `Clock`; `AuditService`: `occurred_at` de `OffsetDateTime.now(clock)`). `TermsIT.concurrent` sem causa identificada nem reproduzida. |
| CA2 | PASSOU | `grep` nos 7 arquivos sem chamada de relógio (com `-i` só casa `pool.shutdownNow()`). |
| CA3 | PASSOU | 61 ITs, 0 falhas, `Clock` em 20/10/2026 e banco em 23/12/2026; inclui token vencido e ordem da "última alteração". |
| CA4 | PASSOU | Diff lido: nenhuma asserção, retry, espera ou timeout mudou. |
| CA5 | NÃO CONFERIDO | Nenhuma execução com a JVM adiantada (T4 travou, D4). Não repetido nesta rodada: comando já travou 3 vezes e o limite de 1 h esgotou. |

Comandos:
- `mvnw verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<6 ITs> -Djacoco.skip=true`: BUILD SUCCESS, 61 testes (10+5+7+21+7+11), 0 falhas, 126 s.
- `mvnw test`: BUILD SUCCESS, 243 testes, 0 falhas, 74 s.
- Front, e2e e visual: não se aplicam (só testes do back-end).

Achados obrigatórios: nenhum. Sugestões: nenhuma. `references/checklist.md` da skill não existe no plugin instalado; o diff foi conferido pelas regras do `AGENTS.md`.

Resultado: `NAO_CONFERIDO` por ambiente (CA5 e a parte de CA1 que depende dele). Não é defeito do item; vale a regra 2 de "Autonomia" (CI do PR como prova).

### Rodada 2 — NAO_CONFERIDO — 850e65a5f4049a308f7c167b53ee456977b9053d

Desde a árvore da rodada 1 só este arquivo mudou (`git diff --stat`); o código é o mesmo.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | NÃO CONFERIDO | mantido da rodada 1 |
| CA2 | PASSOU | `grep -i` nos 7 arquivos: só `pool.shutdownNow()` (`LastChangeIT`), que não lê relógio. |
| CA3 | PASSOU | 61 ITs, 0 falhas, rodados de novo. |
| CA4 | PASSOU | mantido da rodada 1 (código idêntico) |
| CA5 | NÃO CONFERIDO | T4 não se repete (regra 2 de "Autonomia"); o CI do PR é a prova. |

Comandos:
- `mvnw verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<6 ITs> -Djacoco.skip=true`: BUILD SUCCESS, 61 testes, 0 falhas.
- `mvnw test`: BUILD SUCCESS, 243 testes, 0 falhas.

Achados obrigatórios: nenhum. Sugestões: nenhuma.

Resultado: `NAO_CONFERIDO` por ambiente (CA5 e a parte de CA1 que depende dele). Não é defeito do item; segue para a entrega com o CI do PR como prova.

## Entrega

- O que muda: seis ITs de `organization` (`CoordinationTransferBase`, `CoordinationTransferIT`, `CoordinationTransferKeepUnitsIT`, `UnitDeactivationIT`, `LastChangeIT` e `OrganizationProfileIT`) deixam de usar o relógio do banco na mistura com o da aplicação: o `Clock` é fixado em 20/10/2026 (o `FixedClock` de `UnitCreateIT`) e as datas gravadas saem dele. Nenhuma asserção, retry, espera ou timeout mudou. Nenhum código de produção nem migração.
- Como foi verificado: `mvnw verify` dos seis ITs na data real (61 testes, 0 falhas) e `mvnw test` (243 testes, 0 falhas). A execução com a JVM adiantada (CA5, T4) travou três vezes no ambiente local (ver Construção); a prova dela é o CI do PR (regra 2 de "Autonomia").
- Resultado da verificação: `NAO_CONFERIDO` por ambiente nas duas rodadas (sem defeito do item); a entrega segue com o CI do PR como prova.
- Decisões: D1 (relógio do banco fica com a #699, alternativa B neste item), D2 (reuso de `UnitCreateIT.FixedClock`), D3 (`OrganizationProfileIT` sem `Clock` novo no bean; `TermsIT` intocado) e D4 (teste da JVM adiantada não rodou localmente).
- Regressão local: não rodada nesta fase; a reduzida foi a da verificação e o conjunto completo é do CI do PR.
- Limitação: o teste com a JVM adiantada (que reproduzia a falha da #693) só se prova no CI.
