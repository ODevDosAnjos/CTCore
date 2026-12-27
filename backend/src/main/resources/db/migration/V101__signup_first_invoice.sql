-- Issue 148 (RF-CAD-03, RN-CAD-04, RN-ASS-25): acceptance and payment of the first invoice, activation and the 7-day clean-up of the pending sign-up.
-- signup_acceptance and signup_charge are platform tables (no organization, no RLS, like signup): nothing of an organization exists until the payment (D2, D7).
-- The card code is never stored: signup_charge keeps only the method, the amount, the provider charge id and the result.
-- Revert (manual): drop tables signup_charge, signup_acceptance; alter table signup drop columns activated_at, organization_id, reminder1_sent_at, reminder5_sent_at;
-- restore the signup_attempt kind check without 'PAY' and email_message_template_check without SIGNUP_REMINDER (V100 text).
alter table signup add column activated_at timestamptz;
alter table signup add column organization_id uuid; -- no foreign key: the sign-up outlives test clean-ups of organization
alter table signup add column reminder1_sent_at timestamptz;
alter table signup add column reminder5_sent_at timestamptz;

alter table signup_attempt drop constraint signup_attempt_kind_check;
alter table signup_attempt add constraint signup_attempt_kind_check check (kind in ('SIGNUP', 'COUPON', 'CONFIRM', 'PAY'));

create table signup_acceptance (
    id uuid primary key default gen_random_uuid(),
    signup_id uuid not null references signup(id),
    kind text not null check (kind in ('TERMS', 'DPA', 'PRIVACY')),
    version integer not null check (version > 0),
    accepted_at timestamptz not null,
    ip text,
    unique (signup_id, kind, version)
);

create table signup_charge (
    id uuid primary key default gen_random_uuid(),
    signup_id uuid not null references signup(id),
    method text not null check (method in ('CREDIT_CARD', 'PIX', 'BOLETO')),
    amount_cents bigint not null check (amount_cents > 0),
    idempotency_key text not null,
    gateway_charge_id text,
    status text not null check (status in ('PENDING', 'PAID', 'REFUSED', 'EXPIRED')),
    price_day date not null,
    created_at timestamptz not null,
    ip text,
    unique (signup_id, idempotency_key)
);
create index signup_charge_by_signup on signup_charge (signup_id);

do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'signup' and privilege_type = 'INSERT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant update (activated_at, organization_id, account_id, password_hash, reminder1_sent_at, reminder5_sent_at) on signup to %I', grantee_name);
        execute format('grant delete on signup to %I', grantee_name);
        execute format('grant delete on signup_confirmation to %I', grantee_name);
        execute format('revoke update on signup_acceptance from %I', grantee_name);
        execute format('revoke update on signup_charge from %I', grantee_name);
        execute format('grant update (status) on signup_charge to %I', grantee_name);
    end loop;
end $$;

-- The e-mail registry accepts the reminder (list of V100 plus SIGNUP_REMINDER). Revert: restore the list in V100.
alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER'));
