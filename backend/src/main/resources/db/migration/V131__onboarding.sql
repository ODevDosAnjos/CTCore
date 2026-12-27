-- RF-CAD-04 (issue 149): progress of the welcome assistant, one row per organization born from a sign-up (no backfill, D1).
-- Revert (manual, only progress data is lost): drop table onboarding;
create table onboarding (
    organization_id uuid primary key references organization(id),
    current_step int not null default 1 check (current_step between 1 and 7),
    skipped int[] not null default '{}',
    deferred_session_id uuid,
    concluded_at timestamptz,
    welcome_sent_at timestamptz,
    day2_sent_at timestamptz,
    day5_sent_at timestamptz,
    created_at timestamptz not null
);

alter table onboarding enable row level security;
alter table onboarding force row level security;
create policy organization_scope on onboarding
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- RN-CAD-07: the three welcome e-mails (revert: restore the list of V126).
alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION',
                        'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'PLATFORM_INVITE', 'PLATFORM_ADDED',
                        'ONBOARDING_WELCOME', 'ONBOARDING_CLASSES', 'ONBOARDING_PAYMENT'));
