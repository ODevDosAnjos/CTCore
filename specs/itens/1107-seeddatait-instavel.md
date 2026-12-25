# 1107 — Teste instável: SeedDataIT falha com lembrete a mais ou deadlock no truncate

Origem: issue #1107. Branch: `item/1107-seeddatait-instavel`.
Tempos: especificar 1 · construir 38 · verificar 24 (regressão 22; 1 rodada) · entregar 4

## 1. Objetivo

O `SeedDataIT` passa sempre, sem depender de quanto a classe demora. Causa lida no código: a classe liga o agendador (`ctcore.scheduler.enabled=true`, por causa do caso das aulas, #890), o que arma todos os `@Scheduled`; os de atraso fixo disparam 30 s (`EmailRetryJob`) a 2 min (`PaymentReconciliation`) depois da subida, em outra thread, no meio dos testes. O `ReminderJob` (PT1M) cria lembretes sobre o seed (7 em vez de 1) e as transações das tarefas disputam trava com o `truncate ... cascade` (deadlock).

Fora do escopo: código de produção; `DailyCatchUpIT` e `SchedulerLockIT` (ligam o agendador, sem falha registrada; o segundo precisa dele de verdade); o que os testes afirmam.

## 2. Requisitos

- R1: nenhuma tarefa `@Scheduled` roda sozinha durante o `SeedDataIT`; o agendador fica sob controle do teste (D1).
- R2: o caso das aulas (`lessonsFromCatchUp`, #890 CA5) continua rodando a `DailyCatchUp` real, sem mudar afirmação.
- R3: o `SeedDataIT` passa 10 vezes seguidas.

## 3. Critérios de aceite

- CA1 (R1): dada uma espera temporária de 65 s em `cleanAllWithChargeReminder`, entre o `apply` e o `insert` (não vai no commit), quando o teste roda sem a correção, então falha com contagem de `charge_reminder` maior que 1; com a correção, passa. Se a reprodução sem correção não falhar, o registro diz isso e a hora local (os lembretes só saem depois de `reminders_hour`, 9 h no fuso da unidade).
- CA2 (R2): dado o diff final, quando roda o `SeedDataIT`, então todos os testes passam, incluindo `lessonsFromCatchUp`, sem teste removido, `@Disabled`, retry ou espera.
- CA3 (R3): dado o diff final, quando o `SeedDataIT` roda 10 vezes seguidas, então as 10 passam.

## 4. Plano técnico

- Dados, API, interface, segurança: não mudam. Telas que este item pode mudar: nenhuma.
- Arquivos: só `backend/src/test/java/br/com/ctcore/db/SeedDataIT.java`. Acrescentar o campo `@org.springframework.test.context.bean.override.mockito.MockitoBean(name = "taskScheduler") org.springframework.scheduling.TaskScheduler taskScheduler;` (o bean `taskScheduler` é o da autoconfiguração do Spring Boot 3.5; o projeto não declara outro) e ajustar o comentário da classe. O mock recebe os agendamentos e não executa nada.
- Reuso: `@MockitoBean`, já usado nos ITs (`identity/AuthBase`). As propriedades e o `@DirtiesContext` ficam: a `DailyCatchUp` e o `LockProvider` só existem com o agendador ligado, e o `SchedulerContextTest` exige o `@DirtiesContext`.
- A rodada da partida (`catch-up-on-start`) roda uma vez, na thread que sobe o contexto, antes dos testes; não concorre com eles.
- Riscos: se o mock não substituir o agendador usado pelos `@Scheduled`, o CA1 continua falhando e mostra isso.

## 5. Tarefas

- [x] T1: reproduzir com a espera temporária do CA1, pôr o `@MockitoBean` do `taskScheduler`, repetir e retirar a espera — cobre CA1, CA2 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`
- [x] T2: rodar o `SeedDataIT` 10 vezes seguidas e registrar o resultado de cada uma — cobre CA3 — prova: o comando da T1, 10 vezes (limite de 20 min por comando)

## 6. Decisões

- D1: trocar o `taskScheduler` por um mock só no `SeedDataIT`. Alternativas descartadas: desligar `ctcore.scheduler.enabled` e montar a `DailyCatchUp` à mão (14 dependências e um `LockProvider` próprio no teste); propriedade nova em produção para os atrasos (código de produção só para teste).
- Suposição: o deadlock vem das mesmas tarefas; não foi reproduzido. Se voltar a ocorrer com o agendador sob mock, há outra origem e a issue é reaberta com o log do PostgreSQL.

## Construção

- T1 — arquivo: `backend/src/test/java/br/com/ctcore/db/SeedDataIT.java` (`@MockitoBean` do `taskScheduler` e comentário da classe) — prova: com a espera temporária de 65 s e sem a correção, `-Dit.test=SeedDataIT#cleanAllWithChargeReminder` → FALHOU, `expected: 1 but was: 7` (12:03, hora local); com a correção, mesma espera e comando → 1/1 passou (12:07). Espera retirada.
- T2 — prova: `verify ... -Dit.test=SeedDataIT`, 10 vezes seguidas sobre o diff final (12:08 a 12:31) → execuções 1 a 10: 30/30 testes, 0 falhas, `BUILD SUCCESS` em todas.

Testes do item: `SeedDataIT` → 30/30. `lint` e `typecheck`: não se aplicam (só um IT do back-end, compilado pelo `verify`).
Desvios: a reprodução do CA1 precisou rodar só o método (`SeedDataIT#cleanAllWithChargeReminder`). Na classe inteira com a espera e sem a correção, os 30 testes passaram (11:54 a 12:00): o `ReminderJob` dispara uma vez, 1 min depois da subida (e só de novo 15 min depois), e a janela não caiu sobre a espera.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado f3563c316863ca0809ef3ab298ff294ee6f4ca63

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | cópia do estado em pasta temporária, espera de 65 s entre `apply` e `insert`, `-Dit.test=SeedDataIT#cleanAllWithChargeReminder`: com a correção 1/1 passou (12:51); sem o `@MockitoBean`, falhou com `expected: 1 but was: 7` (12:54) |
| CA2 | PASSOU | `SeedDataIT` 30/30, `lessonsFromCatchUp` incluído; o diff só acrescenta o mock e o comentário, sem teste removido, `@Disabled`, retry ou espera |
| CA3 | PASSOU | 10 execuções seguidas de `verify -Dit.test=SeedDataIT` (12:33 a 12:49): 30/30 em todas, nenhum `deadlock` nos logs |

Comandos: `./backend/mvnw -f backend/pom.xml test` → 244 testes, 0 falhas; `verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true` 10 vezes → 10 sucessos; reprodução do CA1 (acima). Front-end e visual não se aplicam (diff só em um IT do back-end).
Achados: nenhum. O deadlock do card não foi reproduzido; que venha das mesmas tarefas segue como suposição (ver "Decisões").

## Entrega

- O que muda: `SeedDataIT` ganha um `@MockitoBean` no `taskScheduler`. Os `@Scheduled` (`ReminderJob`, `EmailRetryJob`, `PaymentReconciliation`) deixam de disparar no meio dos testes; o caso das aulas (`lessonsFromCatchUp`) continua rodando a `DailyCatchUp` real. Só um arquivo de teste, sem código de produção.
- Verificação: rodada 1, OK (estado `f3563c316863ca0809ef3ab298ff294ee6f4ca63`). CA1 reproduzido sem a correção (`expected: 1 but was: 7`) e passando com ela; CA2 `SeedDataIT` 30/30; CA3 10 execuções seguidas, 30/30 em todas.
- Decisão de construção (D1): mock do `taskScheduler` no lugar de desligar o agendador ou criar propriedade nova de atraso em produção (ver "Decisões").
- Regressão local: não rodada nesta fase (o `AGENTS.md` deixa a regressão reduzida só para a verificação). A base `origin/dev` avançou um commit (#1006) desde a branch; o merge é trazido com `git merge origin/dev`, sem rebase, e o CI do PR roda sobre a branch já com a base.
- Limitação: o deadlock do card não foi reproduzido. Se voltar com o agendador sob mock, há outra origem e a issue #1107 é reaberta com o log do PostgreSQL.
- Backlog: não há `specs/backlog.md` (o `AGENTS.md` diz que a fila são as issues do GitHub); o fechamento é pela issue no merge.
