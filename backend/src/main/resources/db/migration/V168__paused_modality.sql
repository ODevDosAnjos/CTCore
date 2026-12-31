-- Issue 1277 (RN-INA-13): the paused situation of the modality. enrollment_pause keeps every pause (the open one has no ended_on) and charge.pause_id marks
-- the reduced monthly charge born of one. The reason may carry health data: only management reads it. No data is loaded.
-- Revert (manual): update enrollment_modality set status = 'ACTIVE' where status = 'PAUSED'; restore the V120 check; alter table charge drop column
-- pause_id; drop table enrollment_pause; restore the previous lists of the email_message (V158), portal_notice (V152) and notification (V165) checks.
alter table enrollment_modality drop constraint enrollment_modality_status_check;
alter table enrollment_modality add constraint enrollment_modality_status_check
    check (status in ('ACTIVE', 'BLOCKED_OVERDUE', 'BLOCKED_MANAGEMENT', 'PAUSED', 'ENDED'));

create table enrollment_pause (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    enrollment_modality_id uuid not null,
    student_id uuid not null,
    -- Cleared by the anonymization of the student.
    reason text,
    reason_text text,
    starts_on date not null,
    returns_on date not null,
    mode text not null check (mode in ('NO_CHARGE', 'REDUCED')),
    amount_cents bigint check (amount_cents > 0),
    created_by_account_id uuid references account(id),
    created_at timestamptz not null,
    eve_sent_for date,
    ended_on date,
    ended_how text check (ended_how in ('DATE', 'EARLY', 'CLOSED')),
    ended_by_account_id uuid references account(id),
    unique (organization_id, id),
    check (returns_on > starts_on),
    check ((mode = 'REDUCED') = (amount_cents is not null)),
    check ((ended_on is null) = (ended_how is null)),
    foreign key (organization_id, enrollment_modality_id) references enrollment_modality(organization_id, id),
    foreign key (organization_id, student_id) references student(organization_id, id)
);
create unique index enrollment_pause_open on enrollment_pause (organization_id, enrollment_modality_id) where ended_on is null;
create index enrollment_pause_student on enrollment_pause (organization_id, student_id);
create index enrollment_pause_return on enrollment_pause (organization_id, returns_on) where ended_on is null;

alter table enrollment_pause enable row level security;
alter table enrollment_pause force row level security;
create policy organization_scope on enrollment_pause
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- A pause is history: it ends, it is never deleted.
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'enrollment_pause' and privilege_type = 'DELETE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete on enrollment_pause from %I', grantee_name);
    end loop;
end $$;

alter table charge add column pause_id uuid;
alter table charge add constraint charge_pause_fk foreign key (organization_id, pause_id) references enrollment_pause(organization_id, id);

alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION',
                        'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'PLATFORM_INVITE', 'PLATFORM_ADDED',
                        'ONBOARDING_WELCOME', 'ONBOARDING_CLASSES', 'ONBOARDING_PAYMENT',
                        'LESSON_CANCELED', 'CLASS_CHANGED', 'CLASS_CLOSED', 'TERM_PENDING', 'TWO_FACTOR_RESET', 'SUPPORT_TICKET',
                        'LOGIN_CODE', 'LOGIN_CODE_PASSWORD', 'MODALITY_PAUSED', 'PAUSE_EVE'));

alter table portal_notice drop constraint portal_notice_type_check;
alter table portal_notice add constraint portal_notice_type_check
    check (type in ('CHARGE_CREATED', 'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'PAYMENT_CONFIRMED',
        'PAYMENT_REFUSED', 'PROOF_REFUSED', 'PLAN_PRICE_CHANGED', 'LESSON_CANCELED', 'CLASS_CHANGED', 'CLASS_CLOSED', 'REQUEST_APPROVED', 'REQUEST_REFUSED',
        'REQUEST_EXPIRED', 'REQUEST_CLOSED', 'GRADUATION', 'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'STUDENT_MAJORITY',
        'MODALITY_PAUSED', 'PAUSE_CHANGED', 'PAUSE_EVE', 'PAUSE_ENDED'));

alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED',
        'SUBSCRIPTION_INVOICE_DUE', 'SUBSCRIPTION_STATUS_CHANGE', 'SUBSCRIPTION_COURTESY_ENDING', 'SUBSCRIPTION_PRICE_CHANGE', 'DATA_DELETION_REQUEST',
        'PLATFORM_NOTICE', 'PAYMENT_DUPLICATE', 'PAYMENT_UNMATCHED', 'MODALITY_REACTIVATED', 'SUBSCRIPTION_PRICE_CANCELED', 'TRIAL_REQUEST',
        'CLASS_WITHOUT_TEACHER', 'TWO_UNPAID_MONTHS', 'PAUSE_ENDED'));
