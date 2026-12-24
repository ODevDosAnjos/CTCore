-- Issue 109 (RF-INA-01, RN-INA-09, RN-INA-10): blocked situations of the modality, the link ended by the former-student retention and the situation e-mails.
-- Revert (manual): drop column account_link.retention_ended_at; recreate enrollment_modality_active with status = 'ACTIVE'; restore both checks with the previous lists.
alter table enrollment_modality drop constraint enrollment_modality_status_check;
alter table enrollment_modality add constraint enrollment_modality_status_check
    check (status in ('ACTIVE', 'BLOCKED_OVERDUE', 'BLOCKED_MANAGEMENT', 'ENDED'));
drop index enrollment_modality_active;
-- RN-MAT-01: one open (not ended) modality of each kind per student.
create unique index enrollment_modality_active on enrollment_modality (student_id, modality_id) where status <> 'ENDED';

alter table account_link add column retention_ended_at timestamptz;

alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION',
                        'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED'));
