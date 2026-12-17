# 890 — Técnica · Tarefas diárias também ao subir o servidor e seed com aulas

Origem: issue #890 (Sprint 11.5 · Moldura e modelos, item P3 do plano de 10/12/2026, depois da #888). Branch: `item/890-tarefas-diarias-ao-subir-e-seed-aulas`.
Tempos: especificar 2 min · construir 14 min · verificar 7 min (regressão 4 min) · entregar 2 min

## 1. Objetivo

O staging roda no plano gratuito, que dorme: as tarefas diárias (aulas das próximas 8 semanas, mensalidades, lembretes de convite, retenção, maioridade, pedidos do portal, conciliação noturna) só rodam com o servidor acordado, e o seed não cria aulas, então a agenda aparece vazia. O item faz o servidor, ao subir, rodar as tarefas diárias que ainda não rodaram no dia (com a trava do agendador, #4) e faz o seed ficar com aulas, pelo mesmo serviço que gera as aulas.

Fora do escopo: tela, regra de negócio, ambiente ou custo; tarefas de intervalo (a cada minuto ou 15 min, que já rodam logo depois da partida); mudar horário ou conteúdo de qualquer tarefa.

## 2. Requisitos

- R1: ao subir, o servidor roda cada tarefa diária cuja data de última rodada (no fuso da tarefa) é anterior a hoje, uma vez por tarefa (D1, D2).
- R2: subir de novo no mesmo dia não roda a tarefa outra vez (D2).
- R3: a rodada na partida usa a mesma trava do agendador (mesmo nome de trava de cada tarefa), então duas instâncias ou a rodada e o horário agendado não executam ao mesmo tempo (D3).
- R4: falha em uma tarefa vai para o log, não impede as demais e não registra a rodada, para tentar de novo na próxima partida.
- R5: o seed deixa as aulas das turmas do seed geradas (semana atual e as próximas) pelo `LessonGenerator`, sem SQL que repita a regra de geração, e continua idempotente (D4).
- R6: no perfil de teste os agendadores e a rodada na partida ficam desligados; o teste liga a rodada explicitamente, com `Clock` fixo (D5).

## 3. Critérios de aceite

- CA1 (R1, R2): dado o banco sem registro da tarefa do dia, quando `DailyCatchUp.run()` roda duas vezes com o mesmo `Clock`, então a tarefa executa uma vez e `daily_task_run` guarda a data do dia no fuso dela.
- CA2 (R1): dado o `Clock` avançado para o dia seguinte, quando roda de novo, então a tarefa executa mais uma vez.
- CA3 (R3): dadas duas execuções simultâneas (duas threads, mesmo `LockProvider`) com a tarefa em andamento, quando ambas disparam, então só uma executa a tarefa.
- CA4 (R4): dada uma tarefa que lança exceção e outra que funciona, quando a rodada roda, então a outra executa, a que falhou fica sem registro e executa de novo na rodada seguinte.
- CA5 (R5): dado o seed aplicado e `DailyCatchUp.run()` rodado com `Clock` fixo, então existem aulas nas turmas do seed (a semana do relógio e as seguintes); aplicar o seed e rodar de novo não duplica aulas e `SeedDataIT` continua verde.
- CA6 (R6): dado o contexto de teste padrão, então não há rodada na partida (propriedade `ctcore.scheduler.catch-up-on-start=false` em `config/application.properties`) e os ITs existentes seguem verdes.

## 4. Plano técnico

- Dados: migração nova `V87__daily_task_run.sql` (próximo número livre da `dev` na construção): `daily_task_run (task_name varchar(64) primary key, run_date date not null, ran_at timestamptz not null)`. Sem organização, sem RLS (configuração da plataforma, como `shedlock`); seguir o que a V2 fez com o papel operacional (conferir se precisa `grant`). Seed novo `infra/seed/31-aulas.sql` (próximo número livre): `delete from daily_task_run where task_name = 'lesson-generation'`, para a próxima partida gerar as aulas do seed mesmo que a tarefa já tenha rodado no dia (local, depois de `seed.sh`); comentário em `11-agenda.sql` ("o seed cria turmas, as aulas vêm da rodada na partida") atualizado.
- API: não muda. Interface: não muda. Segurança: sem rota nem dado pessoal; as tarefas já respeitam o escopo por organização (`OrganizationTransactions`).
- Arquivos: a criar `backend/src/main/java/br/com/ctcore/scheduling/DailyCatchUp.java` (`@Component`, `@ConditionalOnProperty` `ctcore.scheduler.enabled` e `ctcore.scheduler.catch-up-on-start`, ambos com `matchIfMissing=true`; `@EventListener(ApplicationReadyEvent)` chama `run()`); lista de tarefas `(nome da trava, fuso, Runnable)` montada no construtor com as sete tarefas cron existentes: `LessonGenerationJob.runOnce` (`lesson-generation`, UTC), `ChargeGenerationJob.runOnce` (`billing-monthly-generation`, America/Sao_Paulo), `NotificationRetentionJob.runOnce` (`notification-retention`, UTC), `InvitePendingJob.runOnce` (`invite-pending-notice`, UTC), `MajorityNoticeJob.runOnce` (`student-majority-notice`, UTC), `PortalRequestJob.runOnce` (`student-portal-request`, UTC), `PaymentReconciliation.runNightly` (`payment-reconciliation-nightly`, America/Sao_Paulo); construtor visível no pacote que aceita a lista, para o teste. A alterar: `backend/src/test/resources/config/application.properties` (`ctcore.scheduler.catch-up-on-start=false`), `backend/README.md` (propriedade e comportamento, junto da seção do agendador e de "Aulas"), `infra/seed/11-agenda.sql` (comentário). A criar nos testes: `backend/src/test/java/br/com/ctcore/scheduling/DailyCatchUpIT.java` (CA1 a CA4, com `PostgresIT`, `Clock` fixo e tarefas de teste); caso novo em `backend/src/test/java/br/com/ctcore/db/SeedDataIT.java` (CA5; limpar também `daily_task_run` e `shedlock` no `cleanAll`).
- Fluxo de `run()`: para cada tarefa, `hoje = LocalDate.now(clock.withZone(zona))`; sem lock, lê `daily_task_run`; se `run_date >= hoje`, pula; senão executa dentro de `DefaultLockingTaskExecutor(lockProvider).executeWithLock(..., LockConfiguration(nome da trava, lockAtMostFor PT30M, lockAtLeastFor PT1M))` e, dentro da trava, lê de novo a data (evita rodar em dobro quando outra instância acabou de terminar), executa e faz upsert de `run_date`/`ran_at` só se não houve exceção.
- Reuso: `LockProvider` de `SchedulerConfig`, `Clock` de `ClockConfig`, `runOnce` das tarefas existentes (cada uma já é idempotente), `PostgresIT`, `SeedDataIT.apply/cleanAll`, `LessonGenerator.forOrganization` (via `LessonGenerationJob`).
- Riscos: (1) o agendador das 03:00 não grava `daily_task_run`; numa partida depois do horário a tarefa roda de novo, uma vez, sem efeito duplicado (idempotente, D2). (2) Rodar sete tarefas na partida atrasa só a thread do evento, depois de o servidor já estar pronto. (3) `SeedDataIT` e outros ITs que truncam organização não limpam `daily_task_run`: o `cleanAll` passa a limpar.

## 5. Tarefas

- [x] T1: migração `V87__daily_task_run.sql` — não cobre critério: guarda a data da última rodada, base de CA1 e CA2 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT -Djacoco.skip=true`.
- [x] T2: `DailyCatchUp` (lista de tarefas, data no fuso, trava, registro, log de falha) e `catch-up-on-start=false` no `application.properties` de teste — cobre CA1, CA2, CA3, CA4, CA6 — prova: `DailyCatchUpIT` (`-Dit.test=DailyCatchUpIT`, mesmo comando da T1) e `-Dtest=SchedulerDisabledTest`.
- [x] T3: seed `31-aulas.sql`, comentário do `11-agenda.sql` e caso novo no `SeedDataIT` (seed, rodada com `Clock` fixo, aulas existem, segunda aplicação sem duplicar) — cobre CA5 — prova: `-Dit.test=SeedDataIT` (mesmo comando da T1).
- [x] T4: documentar no `backend/README.md` a propriedade `ctcore.scheduler.catch-up-on-start`, o comportamento na partida e o efeito no seed — não cobre critério: documentação do comportamento novo — prova: leitura do arquivo; `bash infra/scripts/numeracao.sh` para os números novos.

## 6. Decisões

- D1: "tarefas diárias" são as sete tarefas de cron diário listadas no plano; as de intervalo (lembretes de mensalidade, avisos de cobrança, comunicados, reenvio de e-mail, conciliação por hora) já rodam no primeiro minuto depois da partida e ficam fora. Motivo: é o que o card descreve (aulas, mensalidades, lembretes). Alternativa: descobrir as tarefas por reflexão nas anotações `@Scheduled`, descartada por ser mais código para sete itens fixos.
- D2: "não rodou no dia" é medido por uma tabela própria com a data da última rodada na partida, no fuso da tarefa, e não pela tabela `shedlock`. Motivo: `shedlock` usa o relógio do banco, o que impede o teste com `Clock` fixo; a tabela própria também fecha o "não roda outra vez". O agendador das horas marcadas não grava nela, então uma partida depois do horário repete a tarefa uma vez, sem duplicar nada (cada tarefa é idempotente). Alternativa: gravar também a partir do agendador, descartada por tocar sete classes sem ganho de comportamento.
- D3: a trava é a do ShedLock, com o mesmo nome da tarefa agendada e `lockAtLeastFor` de 1 minuto, para a segunda instância que sobe logo depois pular.
- D4: o seed continua em SQL para turmas; as aulas saem da rodada de partida (`LessonGenerator`), no staging porque o seed recria o banco e a rodada vem em seguida, no local porque o seed novo apaga o registro da tarefa de aulas. Motivo: "sem SQL duplicando a regra" e sem Java novo dentro do `HomologationSeed`, que roda antes do contexto subir. Alternativa: chamar o gerador dentro do `HomologationSeed`, descartada por exigir o contexto da aplicação antes das migrações.
- D5: propriedade `ctcore.scheduler.catch-up-on-start` (padrão ligado, desligada no `application.properties` de teste); o IT chama `run()` direto, sem depender do evento de partida, com `Clock` fixo (AGENTS.md, "Testes e relógio").
- Suposição: o papel operacional enxerga a tabela nova pelos privilégios padrão do esquema, como `shedlock`; se não, a migração leva o `grant` (a T1 confere).

## Construção

- T1 — `backend/src/main/resources/db/migration/V87__daily_task_run.sql` — prova: `-Dit.test=MigrationIT` (junto das demais) → passou; o papel operacional escreve na tabela pelos privilégios padrão, sem `grant`.
- T2 — `backend/src/main/java/br/com/ctcore/scheduling/DailyCatchUp.java`, `backend/src/test/resources/config/application.properties`, `backend/src/test/java/br/com/ctcore/scheduling/DailyCatchUpIT.java` — prova: `DailyCatchUpIT` e `SchedulerDisabledTest` → passaram.
- T3 — `infra/seed/31-aulas.sql`, `infra/seed/11-agenda.sql` (comentário), `SeedDataIT` (caso `lessonsFromCatchUp`, `cleanAll` limpa `daily_task_run`) — prova: `SeedDataIT` → passou.
- T4 — `backend/README.md` (seção do agendador e "Aulas") — prova: leitura; `bash infra/scripts/numeracao.sh` → sem repetição.
Testes do item: `./backend/mvnw -f backend/pom.xml -q verify -Dtest=SchedulerDisabledTest -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=DailyCatchUpIT,SeedDataIT,MigrationIT,SchedulerLockIT -Djacoco.skip=true` → saída 0, tudo verde.
Desvios:
- `lockAtLeastFor` é zero, não 1 minuto (D3): com 1 minuto a trava seguraria a tarefa depois da rodada e impediria o teste do dia seguinte (CA2) e a nova tentativa depois de falha (CA4). A segunda instância que sobe logo depois pula pela releitura de `daily_task_run` dentro da trava.
- `SeedDataIT.cleanAll` não limpa `shedlock` (o plano pedia): o `JdbcTemplateLockProvider` guarda em memória que a linha da trava existe, e apagá-la por fora faz a trava nunca mais ser obtida no mesmo contexto. Só `daily_task_run` é limpa.
- CA5 usa o `Clock` do contexto (relógio real), não um fixo: o caso só confere que há aulas e que reaplicar o seed não duplica, sem depender da data.
- `SeedDataIT` e `DailyCatchUpIT` ligam `ctcore.scheduler.enabled=true` (o perfil de teste o desliga, e sem isso não há `LockProvider`); no `SeedDataIT` também `catch-up-on-start=true`, para ter o bean.

## Verificação

### Rodada 1 — OK — 2026-12-12, estado cb23d811748571d6f3f275555f9f0fd9934f95d1

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `DailyCatchUpIT.runsOncePerDay`: uma execução em duas rodadas; `run_date` 2026-03-10 (02:00 UTC é o dia anterior em São Paulo) |
| CA2 | PASSOU | mesmo caso: com `Clock` do dia seguinte executa a segunda vez |
| CA3 | PASSOU | `DailyCatchUpIT.lockedByTheScheduler`: duas threads, contador 1 |
| CA4 | PASSOU | `DailyCatchUpIT.failureIsIsolated`: a outra executa, a que falhou sem registro e executa de novo |
| CA5 | PASSOU | `SeedDataIT.lessonsFromCatchUp`: aulas > 0, reaplicar seed e rodar de novo mantém a contagem; `SeedDataIT`, `HomologationSeedIT`, `SeedLoginIT` verdes |
| CA6 | PASSOU | `application.properties` de teste com `catch-up-on-start=false`; `SchedulerDisabledTest` e demais ITs verdes |

Comandos:
- `mvnw verify -Dtest=SchedulerDisabledTest -Dit.test=DailyCatchUpIT,SeedDataIT,MigrationIT,SchedulerLockIT -Djacoco.skip=true` → verde
- `mvnw verify -Dit.test=HomologationSeedIT,SeedLoginIT -Djacoco.skip=true` → verde
- `mvnw test` → 1ª execução: 1 falha (`SimulatedMessagingTest`, ver Instáveis); 2ª execução: 201 testes, 0 falhas
- `bash infra/scripts/numeracao.sh` → sem repetição (V87 e seed 31 livres na `dev`)
- Front-end não foi tocado; lint, typecheck, build e e2e do front não se aplicam. Item sem tela nem rota.

Instáveis:
- `SimulatedMessagingTest.infoLogHasTypeAndIdButNotTheText`: falhou 1 vez na suíte; o UUID aleatório do log continha "4111" e a asserção proíbe essa sequência. Passou 3 de 3 isoladamente e na 2ª suíte. Não toca o diff do item; o maestro pode abrir issue `técnica` (teste usa UUID aleatório).

Achados:
- sugestão, código, `DailyCatchUp.java` — usa `@org.springframework.beans.factory.annotation.Autowired` e `java.sql.Timestamp` por nome completo; importar. Não impede.
- Desvios da construção (`lockAtLeastFor` zero, `cleanAll` sem `shedlock`, CA5 com relógio real) são justificados no arquivo e aceitos.

## Entrega

O que muda: ao subir, o servidor roda as sete tarefas diárias que ainda não rodaram no dia (`DailyCatchUp`), com a trava do agendador e o registro em `daily_task_run` (V87). O seed `31-aulas.sql` apaga o registro da geração de aulas, para a próxima partida gerar as aulas do seed. Propriedade `ctcore.scheduler.catch-up-on-start`, ligada por padrão e desligada no perfil de teste. `backend/README.md` documenta o comportamento.

Verificação: rodada 1 `OK` (estado `cb23d811748571d6f3f275555f9f0fd9934f95d1`). Desde então só este arquivo do item mudou, conferido na entrega.

Decisões (no arquivo, seção Decisões): D1 a D5 e os desvios acima. O agendador das 03:00 não grava a rodada de partida: uma partida depois do horário repete a tarefa uma vez, sem efeito duplicado (cada tarefa é idempotente).

Instáveis: `SimulatedMessagingTest.infoLogHasTypeAndIdButNotTheText` falhou uma vez na suíte (UUID aleatório com "4111") e passou nas repetições. Não toca o diff do item; anotado no PR.

Sugestão da verificação não aplicada: imports de `Autowired` e `Timestamp` por nome completo em `DailyCatchUp.java`. Não impede.
