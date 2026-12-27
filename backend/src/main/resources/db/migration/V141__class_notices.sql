-- #1183 (RN-COM-11): class notices and the single pending-term notice.
-- Revert (manual): alter table student drop column term_notice_at; restore email_message_template_check with the list of V131 (after deleting the rows of the new templates).
alter table student add column term_notice_at timestamptz;

-- Who is already enrolled never gets the notice: the first run would write to every student at once.
-- The owner may not have BYPASSRLS: without this it would see no rows.
alter table student no force row level security;
alter table enrollment no force row level security;
update student s set term_notice_at = now()
where exists (select 1 from enrollment e where e.organization_id = s.organization_id and e.student_id = s.id);
alter table enrollment force row level security;
alter table student force row level security;

alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION',
                        'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'PLATFORM_INVITE', 'PLATFORM_ADDED',
                        'ONBOARDING_WELCOME', 'ONBOARDING_CLASSES', 'ONBOARDING_PAYMENT',
                        'LESSON_CANCELED', 'CLASS_CHANGED', 'CLASS_CLOSED', 'TERM_PENDING'));
