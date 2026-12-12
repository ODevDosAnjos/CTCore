-- RN-AGE-09 (issue 657): feriados nacionais viram dias sem aula automaticos (origem HOLIDAY, um por unidade e data, com o codigo do feriado);
-- o "Ignorar" sai (os ignorados voltam a valer) e o aviso automatico nao tem autor (aparece "Sistema", RNF-46).
-- Os feriados ja confirmados (origem HOLIDAY) passam a ser os automaticos da mesma data: a tarefa diaria grava o holiday_code deles.
-- Revert (manual): delete from announcement where author_account_id is null; alter table announcement alter column author_account_id set not null;
-- drop index no_class_day_holiday; alter table no_class_day drop column holiday_code; recriar no_class_day_ignored_holiday como na V53 (sem os dados).
drop table no_class_day_ignored_holiday;

alter table no_class_day add column holiday_code text;
create unique index no_class_day_holiday on no_class_day (organization_id, unit_id, starts_on) where origin = 'HOLIDAY';

alter table announcement alter column author_account_id drop not null;
