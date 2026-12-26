-- RF-GRA-02 (issue 106): dados do registro de graduação, a chave "Avisar o aluno" da organização (RN-GRA-10) e o e-mail de nova graduação (RN-COM-11).
-- Revert (manual): alter table student_graduation drop column teacher_id, drop column skip_reason_code, drop column skip_reason_text, drop column note,
-- drop column notify; alter table organization_settings drop column notify_graduation; restore email_message_template_check with the list in V86.
alter table student_graduation
    add column teacher_id uuid,
    add column skip_reason_code text,
    add column skip_reason_text text check (skip_reason_text is null or char_length(skip_reason_text) between 3 and 200),
    add column note text check (note is null or char_length(note) <= 500),
    add column notify boolean not null default true,
    add foreign key (organization_id, teacher_id) references teacher(organization_id, id);

alter table organization_settings add column notify_graduation boolean not null default true;

alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION'));
