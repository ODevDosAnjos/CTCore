-- Issue 890: as aulas do seed vêm do LessonGenerator, na rodada que o servidor faz ao subir (DailyCatchUp), sem repetir a regra em SQL.
-- Apagar o registro da tarefa faz a próxima partida gerar as aulas das turmas do seed, mesmo que a tarefa já tenha rodado hoje.
delete from daily_task_run where task_name = 'lesson-generation';
