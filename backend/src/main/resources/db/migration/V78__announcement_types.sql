-- RN-COM-04 (issue 658): tipos "Aula avulsa" (EXTRA_CLASS) e "Outro" (OTHER) no comunicado.
-- Revert (manual): alter table announcement drop constraint announcement_type_check, add constraint announcement_type_check
-- check (type in ('CANCELED_CLASS', 'TEACHER_CHANGE', 'SCHEDULE_CHANGE', 'NO_CLASS_DAY', 'GENERAL'));
alter table announcement drop constraint announcement_type_check;
alter table announcement add constraint announcement_type_check check (type in
    ('CANCELED_CLASS', 'EXTRA_CLASS', 'TEACHER_CHANGE', 'SCHEDULE_CHANGE', 'NO_CLASS_DAY', 'GENERAL', 'OTHER'));
