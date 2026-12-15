-- RN-GRA-12 (issue 108): correção de graduação. A correção é um registro novo (corrects_id); o errado fica marcado (corrected) e nunca é apagado.
-- Revert (manual): drop index student_graduation_one_correction; alter table student_graduation drop column corrects_id, drop column corrected,
-- drop column correction_reason_code, drop column correction_reason_text.
alter table student_graduation
    add column corrects_id uuid,
    add column corrected boolean not null default false,
    add column correction_reason_code text,
    add column correction_reason_text text check (correction_reason_text is null or char_length(correction_reason_text) between 3 and 200),
    add foreign key (organization_id, corrects_id) references student_graduation(organization_id, id);

-- Uma correção por registro, também sob concorrência.
create unique index student_graduation_one_correction on student_graduation (organization_id, corrects_id) where corrects_id is not null;
