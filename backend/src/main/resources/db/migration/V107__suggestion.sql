-- Issue 797 (RF-AJU-06): suggestions of the management (Coordinator and Administrator) to the platform.
-- The platform's own table (no RLS, like platform_notice): it keeps the organization and the account, and the API filters by both.
-- The status changes only by script of the owner (infra/scripts/suggestion-status.sh) until the Platform Panel (issue 800): the runtime role gets no update and no delete.
-- The e-mail registry also accepts SUGGESTION (list of V101 plus SUGGESTION).
-- Revert (manual): drop table suggestion; restore email_message_template_check with the list in V101.
create table suggestion (
    id              uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization (id),
    account_id      uuid not null references account (id),
    area            text not null check (area in ('home', 'operation', 'people', 'finance', 'reports', 'settings')),
    body            varchar(1000) not null check (char_length(body) between 10 and 1000),
    status          text not null default 'RECEIVED' check (status in ('RECEIVED', 'IN_REVIEW', 'PLANNED', 'DONE', 'WONT_DO')),
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
create index suggestion_by_account on suggestion (account_id, created_at desc);

do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'platform_staff' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke update, delete on suggestion from %I', grantee_name);
    end loop;
end $$;

alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION'));
