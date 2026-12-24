# 590 — Testes de comunicados falham no CI: AnnouncementSendJobIT e SeedDataIT.announcementsSeed

Origem: issue #590 (juntou a #579). Branch: `item/590-its-comunicados-data-fixa`.
Tempos: especificar 5 · construir 19 (2) · verificar 19 (regressão 16, 2 rodadas) · entregar 3

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Nenhum agendador ligado por um IT continua rodando depois da classe dele: os testes de comunicados deixam de disputar o banco com tarefas de fundo que usam o relógio real.

Fora do escopo: código de produção; o seed; a migração geral de relógio dos testes (#693).

Causa (lida no código):
- `SeedDataIT`, `DailyCatchUpIT` e `SchedulerLockIT` sobem o contexto com `ctcore.scheduler.enabled=true`. O Spring guarda o contexto em cache até o fim da JVM, então as tarefas `@Scheduled` deles seguem rodando contra o mesmo PostgreSQL (um contêiner para toda a execução).
- O `AnnouncementSendJob` de fundo (a cada 1 minuto, relógio real) envia os comunicados que o `AnnouncementSendJobIT` criou com datas de outubro de 2026, já vencidas na data real. O `runOnce()` do teste devolve 0 em vez de 2 (thread `scheduling-1` no log do PR #964).
- A falha de `SeedDataIT.announcementsSeed` (PR #589) tinha a mesma origem, com o seed antigo de datas fixas; a #644 passou o seed para datas relativas a `now()`, e esse caso já não depende da data.

## 2. Requisitos

- R1: nenhum contexto de teste com o agendador ligado sobrevive à classe que o ligou.
- R2: um IT novo que ligue o agendador sem fechar o contexto é reprovado pelos testes rápidos.
- R3: os três testes da issue passam em qualquer data e hora, sem caso removido, desligado ou afrouxado.

## 3. Critérios de aceite

- CA1 (R1): dado `SeedDataIT`, `DailyCatchUpIT` e `SchedulerLockIT`, quando cada classe termina, então o contexto dela é fechado (`@DirtiesContext`) e nenhuma tarefa agendada fica rodando.
- CA2 (R2): dado um arquivo de teste com `ctcore.scheduler.enabled=true` e sem `@DirtiesContext`, quando roda `mvnw test`, então a guarda falha e nomeia o arquivo.
- CA3 (R3): dado os três ITs acima e o `AnnouncementSendJobIT`, quando rodam juntos, então todos passam, com a mesma quantidade de casos de antes (inclui `sendsDueOnce`, `oneFailureDoesNotStopTheOther` e `announcementsSeed`).

O `verify` completo verde ("Pronto quando" da issue) é provado pelo job `backend` do CI (AGENTS.md, "Quem roda o quê"). A falha depende da ordem e do tempo da execução e não é reproduzida local: CA1 e CA2 são a prova.

## 4. Plano técnico

- Dados: não muda. API: não muda. Interface: não muda. Telas que este item pode mudar: nenhuma. Segurança: não se aplica.
- Arquivos, em `backend/src/test/java/br/com/ctcore/`:
  - `db/SeedDataIT.java`, `scheduling/DailyCatchUpIT.java`, `scheduling/SchedulerLockIT.java`: `@DirtiesContext` na classe (padrão `AFTER_CLASS`), com uma linha dizendo por quê.
  - `scheduling/SchedulerContextTest.java` (a criar): teste rápido, sem Spring, que percorre `src/test/java` e reprova arquivo com `ctcore.scheduler.enabled=true` sem a anotação `@DirtiesContext`. O próprio arquivo fica fora da varredura.
- Reuso: `@DirtiesContext`, já usado em `monitoring/HealthIT`.
- Riscos:
  - Fechar o contexto não desfaz o que a tarefa já gravou; a limpeza de cada classe continua como está.
  - Nenhuma classe herda das três (conferido por busca), então não há contexto a mais para recriar.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: criar `SchedulerContextTest` e vê-lo falhar citando os três ITs; anotar os três com `@DirtiesContext` — cobre CA1, CA2. Prova: `./backend/mvnw -f backend/pom.xml test -Dtest=SchedulerContextTest`.
- [x] T2: rodar os quatro ITs juntos — cobre CA3. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='SeedDataIT,DailyCatchUpIT,SchedulerLockIT,AnnouncementSendJobIT' -Djacoco.skip=true`.

## 6. Decisões

- D1: corrigir na origem (fechar o contexto que liga o agendador), não no `AnnouncementSendJobIT` com datas no futuro nem desligando tarefa por tarefa: qualquer IT que grave dado vencido sofreria o mesmo, com qualquer uma das tarefas. Cumpre a regra "Testes e banco" ("agendadores ficam desligados no perfil de teste").
- D2: o `AnnouncementSendJobIT` e o seed não mudam. O teste já usa `Clock` fixo e não depende do `now()` do banco; a hipótese da issue (data no banco) não se confirmou como causa atual.
- D3: guarda por varredura do texto das fontes, sem biblioteca nova. Alternativa: só as três anotações; rejeitada porque a falha volta em silêncio no próximo IT que ligar o agendador.

## Construção

- T1: criado `backend/src/test/java/br/com/ctcore/scheduling/SchedulerContextTest.java`; `./backend/mvnw -f backend/pom.xml test -Dtest=SchedulerContextTest` falhou antes da correção citando `DailyCatchUpIT.java`, `SchedulerLockIT.java` e `SeedDataIT.java`; com `@DirtiesContext` nos três, 1 caso, 0 falhas.
- T2: `verify` só com os quatro ITs (comando da T2): 39 casos, 0 falhas (`AnnouncementSendJobIT` 2, `SeedDataIT` 29, `DailyCatchUpIT` 4, `SchedulerLockIT` 4), BUILD SUCCESS, cerca de 2,5 min. Nenhum caso removido ou alterado.
- Regressão: não roda na construção (AGENTS.md, "Quem roda o quê"); `verify` completo é do job `backend` do CI.
- Desvios: nenhum. `AGENTS.md` sem mudança: a regra "agendadores ficam desligados no perfil de teste" já cobre; a guarda nova só a confere.

### Correção da entrega

Causa (categoria `produto`): `ChargeNoticeJob.run()` e `ReminderJob.run()` (entradas `@Scheduled`) não tinham teste; só eram cobertas pelas tarefas de fundo dos contextos que ficavam em cache. Com os contextos fechados, o pacote `billing` caiu abaixo de 100% no JaCoCo.

- arquivos: `billing/ChargeNoticeIT.java` e `billing/ReminderJobIT.java` chamam `run()` e conferem que não repete o envio; nenhum caso removido.
- prova: `mvnw verify` com os ITs de `billing` (127 casos, 0 falhas; unitários 244, 0 falhas), somado a `ChargeNoticeIT`, `ReminderJobIT` e aos ITs de reajuste e encerramento de matrícula (59 casos, 0 falhas), com o mesmo `jacoco.exec`: nenhuma linha de `br.com.ctcore.billing` sem cobertura. O `BUILD FAILURE` local é a regra de cobertura dos outros pacotes, esperada em execução parcial.
- CI pegou o que o local não pegou: cobertura JaCoCo de `billing` abaixo de 100%.

## Verificação

### Rodada 1 — OK — af4be52b3e97260404fdb2f68519abc89db82bd7

Base: `a4fdfcaf`. Diff: três anotações, uma guarda nova e este arquivo; nenhum código de produção, contrato, seed ou tela.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | Nos quatro ITs em ordem inversa, o `HikariPool` de cada um dos três contextos fecha antes da linha final da própria classe; nenhuma linha de thread `scheduling-*` depois de `SchedulerLockIT` terminar. |
| CA2 | PASSOU | Numa cópia do back-end fora do repositório, sem a anotação em `SeedDataIT`, `SchedulerContextTest` reprovou com `["SeedDataIT.java"]`; na árvore do item, passa dentro do `mvnw test`. |
| CA3 | PASSOU | 39 casos, 0 falhas, nas duas ordens (`AnnouncementSendJobIT` 2, `SeedDataIT` 29, `DailyCatchUpIT` 4, `SchedulerLockIT` 4), com a data real depois de outubro de 2026. O diff não remove nem altera caso. |

Comandos:

- `./backend/mvnw -f backend/pom.xml test`: 226 casos, 0 falhas, BUILD SUCCESS (36 s).
- `verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='SeedDataIT,DailyCatchUpIT,SchedulerLockIT,AnnouncementSendJobIT' -Djacoco.skip=true`: 39 casos, 0 falhas, BUILD SUCCESS (103 s).
- O mesmo com `-Dfailsafe.runOrder=reversealphabetical` (ITs com agendador antes do de comunicados): 39 casos, 0 falhas, BUILD SUCCESS (98 s).
- `mvnw test -Dtest=SchedulerContextTest` na cópia sem a anotação: falha esperada.
- Front-end: não tocado. `verify` completo: job `backend` do CI.

Achados obrigatórios: nenhum. Especificação confere com a issue; o "Pronto quando" do `verify` verde é do CI.

Sugestão (1): a guarda procura o texto `ctcore.scheduler.enabled=true`; um IT que ligue o agendador por `@DynamicPropertySource` (chave e valor separados) escaparia. Hoje nenhum teste usa essa forma.

Resultado: **OK**.

### Rodada 2 — OK — 298441b4390282b6851c834f698e2384e4a5a17b

23/12/2026. Base: `30d23e63`. Desde a rodada 1: mesclagem da `dev`, `ChargeNoticeIT` e `ReminderJobIT` (correção da entrega) e este arquivo. Nenhum código de produção no diff do item.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | mantido da rodada 1; as três anotações não mudaram. |
| CA2 | PASSOU | guarda inalterada; passa nos 244 unitários, já com o que a `dev` trouxe. |
| CA3 | PASSOU | `AnnouncementSendJobIT` 2, `SeedDataIT` 29, `DailyCatchUpIT` 4, `SchedulerLockIT` 4, 0 falhas. |

Correção da falha do CI (cobertura de `billing`): conferida. No `jacoco.csv` da execução abaixo, nenhuma linha de `br.com.ctcore.billing` sem cobertura e nenhuma violação do pacote no `check`. As chamadas a `run()` mantêm a prova de que o envio não repete (`ChargeNoticeIT` 9, `ReminderJobIT` 10, 0 falhas).

Comandos:

- `mvnw verify -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='br/com/ctcore/billing/**/*IT,br/com/ctcore/student/Enrollment*IT,SeedDataIT,DailyCatchUpIT,SchedulerLockIT,AnnouncementSendJobIT'`: 244 unitários e 204 ITs, 0 falhas. O limite de 590 s dado ao comando encerrou o processo depois dos testes (no `failsafe:verify`), antes do relatório.
- `mvnw jacoco:report@report jacoco:check@check` sobre o `jacoco.exec` dessa execução: `billing` 100%; `BUILD FAILURE` só pelo total e pelos pacotes `payable`, `subscription`, `payment` e `isolation`, esperado em execução parcial.
- Front-end: não tocado. `verify` completo: job `backend` do CI.

Achados obrigatórios: nenhum. A sugestão da rodada 1 continua.

Resultado: **OK**.

## Entrega

`SeedDataIT`, `DailyCatchUpIT` e `SchedulerLockIT` ligavam o agendador e o contexto ficava em cache: as tarefas de fundo seguiam rodando, com o relógio real, contra o banco dos outros ITs (era o que enviava os comunicados do `AnnouncementSendJobIT` antes do teste). Os três agora fecham o contexto ao terminar (`@DirtiesContext`), e o teste rápido `SchedulerContextTest` reprova novo teste que ligue o agendador sem isso. Só código de teste; nenhum caso removido ou alterado.

Verificação: `mvnw test` e os quatro ITs juntos, nas duas ordens (39 casos, 0 falhas). O `verify` completo é do job `backend` do CI.

Limitação: a guarda procura o texto `ctcore.scheduler.enabled=true`; quem ligar o agendador por `@DynamicPropertySource` escapa (nenhum teste faz isso hoje). A falha original depende de ordem e tempo e não foi reproduzida local.

Falha no CI do PR #1076 (run 51478041092, job `backend`, `mvnw verify`): cobertura JaCoCo do pacote `br.com.ctcore.billing` abaixo de 100% (`lines covered ratio is 0.99, but expected minimum is 1.00`). Os 1531 testes passaram. A `dev` (30d23e63) passou no CI com o mesmo código de produção. Causa provável: a ordem ou o encerramento do contexto mudou quando as tarefas de fundo rodam nos ITs, e uma linha de billing deixou de ser coberta; não confirmado local. Os `ci-gate` e `backend` ficaram vermelhos por isso.

Closes #590
