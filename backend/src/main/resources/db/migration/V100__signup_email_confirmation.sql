-- Issue 147 (RF-CAD-02): e-mail confirmation of the pending sign-up. signup_confirmation is a platform table (no organization, no RLS, like signup): one row per e-mail sent,
-- only the hash of the code is kept. The runtime role inserts and reads it and only updates used_at and expires_at; on signup it only updates email_confirmed_at.
-- Revert (manual): drop table signup_confirmation; alter table signup drop column email_confirmed_at; restore the signup_attempt kind check without 'CONFIRM'.
alter table signup add column email_confirmed_at timestamptz;

alter table signup_attempt drop constraint signup_attempt_kind_check;
alter table signup_attempt add constraint signup_attempt_kind_check check (kind in ('SIGNUP', 'COUPON', 'CONFIRM'));

create table signup_confirmation (
    id uuid primary key default gen_random_uuid(),
    signup_id uuid not null references signup(id),
    code_hash text not null unique,
    sent_at timestamptz not null,
    expires_at timestamptz not null,
    used_at timestamptz,
    ip text
);
create index signup_confirmation_by_signup on signup_confirmation (signup_id, sent_at);

do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'signup' and privilege_type = 'INSERT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant update (email_confirmed_at) on signup to %I', grantee_name);
        execute format('revoke update, delete on signup_confirmation from %I', grantee_name);
        execute format('grant update (used_at, expires_at) on signup_confirmation to %I', grantee_name);
    end loop;
end $$;

-- The e-mail registry accepts the new template (list of V89 plus SIGNUP_CONFIRM). Revert: restore the list in V89.
alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM'));
