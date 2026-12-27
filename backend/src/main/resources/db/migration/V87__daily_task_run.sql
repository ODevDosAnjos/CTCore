-- Issue 890: data da última rodada de cada tarefa diária feita na partida do servidor (DailyCatchUp).
-- Configuração da plataforma, como shedlock: sem organização e sem RLS.
-- Revert (manual): drop table daily_task_run.
create table daily_task_run (
    task_name varchar(64) primary key,
    run_date  date        not null,
    ran_at    timestamptz not null
);
