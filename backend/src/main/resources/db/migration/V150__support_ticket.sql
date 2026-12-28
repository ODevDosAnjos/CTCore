-- Issue 134 (RF-AJU-05, RN-SUP-01): "Falar com o suporte". The reading across organizations belongs to the panel (#144).
-- Revert (manual): drop table support_ticket; restore email_message_template_check without SUPPORT_TICKET.
create table support_ticket (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization(id),
    account_id uuid not null references account(id),
    role varchar(20) not null check (role in ('COORDINATOR', 'ADMINISTRATOR', 'TEACHER')),
    screen varchar(200) not null,
    error_code varchar(64),
    message varchar(2000),
    created_at timestamptz not null
);
create index support_ticket_account_day on support_ticket (account_id, created_at);

alter table support_ticket enable row level security;
alter table support_ticket force row level security;
create policy organization_scope on support_ticket
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- What was sent is never changed or deleted by the application.
do $$
declare g record;
begin
    for g in select distinct grantee, privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'support_ticket' and privilege_type in ('UPDATE', 'DELETE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke %s on support_ticket from %I', g.privilege_type, g.grantee);
    end loop;
end $$;

alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION',
                        'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'PLATFORM_INVITE', 'PLATFORM_ADDED',
                        'ONBOARDING_WELCOME', 'ONBOARDING_CLASSES', 'ONBOARDING_PAYMENT',
                        'LESSON_CANCELED', 'CLASS_CHANGED', 'CLASS_CLOSED', 'TERM_PENDING', 'TWO_FACTOR_RESET', 'SUPPORT_TICKET'));
