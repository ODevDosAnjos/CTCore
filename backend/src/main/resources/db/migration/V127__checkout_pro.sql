-- Issue 1005 (RN-PAG-06, RN-PAG-10, RN-PAG-11): payment on the provider page (Checkout Pro). payment_attempt is now the link (provider_id = link id, unknown until the
-- provider answers; method unknown until confirmation) and each payment made on it is a row of provider_payment. No card data is stored.
-- Revert (manual): drop function payment_reference_owner(uuid) and recreate payment_attempt_owner (V81); drop table provider_payment; drop columns checkout_url;
-- drop table invoice_attempt; drop columns checkout_id, checkout_url and expires_at of signup_charge; recreate platform_alerts (V96);
-- restore the constraints of payment_attempt, payment_duplicate, payment, payment_refund, subscription_invoice and signup_charge (V39, V81, V83, V85, V93, V101).
alter table payment_attempt alter column provider_id drop not null;
alter table payment_attempt alter column method drop not null;
alter table payment_attempt add column checkout_url text;
alter table payment_attempt drop constraint payment_attempt_method_check;
alter table payment_attempt add constraint payment_attempt_method_check check (method in ('PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BOLETO', 'MP_BALANCE'));
alter table payment_attempt drop constraint payment_attempt_pix_check;
alter table payment_attempt drop constraint payment_attempt_status_check;
alter table payment_attempt add constraint payment_attempt_status_check
    check (status in ('CREATED', 'APPROVED', 'REFUSED', 'EXPIRED', 'REFUNDED', 'DISPUTED', 'CHARGED_BACK', 'CANCELED'));

create table provider_payment (
    provider_payment_id text primary key,
    reference uuid not null,
    organization_id uuid references organization(id),
    unit_id uuid,
    method text not null check (method in ('PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BOLETO', 'MP_BALANCE')),
    status text not null check (status in ('PENDING', 'APPROVED', 'REFUSED', 'EXPIRED', 'REFUNDED', 'DISPUTED', 'CHARGED_BACK')),
    amount_cents bigint not null check (amount_cents > 0),
    refunded_cents bigint not null default 0 check (refunded_cents >= 0),
    boleto_due_on date,
    boleto_url text,
    duplicate boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index provider_payment_by_reference on provider_payment (reference);

-- Attempts created before this migration: their provider_id was the payment itself, which keeps payment.external_id pointing to it.
-- Forced RLS would hide every row from an owner without BYPASSRLS (as V58), so it is lifted for the copy.
alter table payment_attempt no force row level security;
insert into provider_payment (provider_payment_id, reference, organization_id, unit_id, method, status, amount_cents, refunded_cents, created_at, updated_at)
select provider_id, id, organization_id, unit_id, method, case status when 'CREATED' then 'PENDING' else status end, amount_cents,
       case when status = 'REFUNDED' then amount_cents else 0 end, created_at, coalesce(resolved_at, created_at)
from payment_attempt;
alter table payment_attempt force row level security;

alter table provider_payment enable row level security;
alter table provider_payment force row level security;
-- organization_id is null for the first invoice of a signup, which has no organization yet (as audit_log in V5).
create policy organization_scope on provider_payment
    using (organization_id is not distinct from nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id is not distinct from nullif(current_setting('app.organization_id', true), '')::uuid);

do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'provider_payment' and privilege_type = 'DELETE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete on provider_payment from %I', grantee_name);
    end loop;
end $$;

-- One case per provider payment and charge: the same link can be paid twice.
alter table payment_duplicate drop constraint payment_duplicate_attempt_id_charge_id_key;
alter table payment_duplicate add constraint payment_duplicate_provider_charge unique (provider_id, charge_id);

alter table payment drop constraint payment_method_check;
alter table payment add constraint payment_method_check
    check (method in ('PIX_MP', 'CREDIT_CARD', 'DEBIT_CARD', 'BOLETO', 'MP_BALANCE', 'PIX_KEY', 'CASH', 'CARD_MACHINE', 'TRANSFER'));

-- RN-PAG-14: the refund made at the provider is mirrored, with no reason and no author.
do $$
declare c text;
begin
    for c in select conname from pg_constraint where conrelid = 'payment_refund'::regclass and contype = 'c'
        and (pg_get_constraintdef(oid) like '%reason_code IS NOT NULL%' or conname = 'payment_refund_origin_check') loop
        execute format('alter table payment_refund drop constraint %I', c);
    end loop;
end $$;
alter table payment_refund add constraint payment_refund_origin_check check (origin in ('MANAGEMENT', 'CHARGEBACK', 'PROVIDER'));
alter table payment_refund add constraint payment_refund_management_reason check (origin <> 'MANAGEMENT' or reason_code is not null);

-- RN-ASS-06: the platform invoice is paid on the provider page too; the attempt is the link, its payments are rows of provider_payment.
alter table subscription_invoice drop constraint subscription_invoice_payment_method_check;
alter table subscription_invoice add constraint subscription_invoice_payment_method_check
    check (payment_method in ('PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BOLETO', 'MP_BALANCE'));

create table invoice_attempt (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    invoice_id uuid not null,
    amount_cents bigint not null check (amount_cents > 0),
    idempotency_key text not null,
    checkout_id text,
    checkout_url text,
    expires_at timestamptz not null,
    status text not null default 'CREATED' check (status in ('CREATED', 'APPROVED', 'REFUSED', 'EXPIRED')),
    created_at timestamptz not null,
    unique (organization_id, invoice_id, idempotency_key),
    foreign key (organization_id, invoice_id) references subscription_invoice(organization_id, id)
);
alter table invoice_attempt enable row level security;
alter table invoice_attempt force row level security;
create policy organization_scope on invoice_attempt
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- The first invoice of a signup: the row is the reference of the link; the method is only known when paid.
alter table signup_charge alter column method drop not null;
alter table signup_charge add column checkout_id text;
alter table signup_charge add column checkout_url text;
alter table signup_charge add column expires_at timestamptz;
alter table signup_charge drop constraint signup_charge_method_check;
alter table signup_charge add constraint signup_charge_method_check check (method in ('PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BOLETO', 'MP_BALANCE'));
alter table signup_charge drop constraint signup_charge_status_check;
alter table signup_charge add constraint signup_charge_status_check check (status in ('PENDING', 'PAID', 'REFUSED', 'EXPIRED', 'CANCELED'));
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'signup' and privilege_type = 'INSERT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant update (status, method, gateway_charge_id, checkout_id, checkout_url) on signup_charge to %I', grantee_name);
        execute format('revoke delete on invoice_attempt from %I', grantee_name);
    end loop;
end $$;

-- The provider notice has no session: the payment brings our reference, and this function (owner rights) returns only who owns it.
drop function payment_attempt_owner(text);
create function payment_reference_owner(p_reference uuid)
returns table (kind text, organization_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
    select 'CHARGE', organization_id from payment_attempt where id = p_reference
    union all
    select 'INVOICE', organization_id from invoice_attempt where id = p_reference
    union all
    select 'SIGNUP', null::uuid from signup_charge where id = p_reference
$$;

-- RN-PAG-19 (D6 of issue 1005): a platform or signup invoice paid twice is money to give back; it shows on the platform panel until the provider returns it.
create or replace function platform_alerts(p_new_since timestamptz, p_seat_since timestamptz, p_seat_min integer)
returns table (kind text, organization_name text, month date, quantity integer, occurred_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
    select 'REFUND_REPEAT', o.name, (date_trunc('month', r.refunded_at at time zone 'America/Sao_Paulo'))::date, null::integer, o.joined_at
    from organization o
    join subscription_refund r on r.organization_id <> o.id and (
        r.holder_document_hash = platform_hash(regexp_replace(coalesce(o.holder_document, ''), '\D', '', 'g'))
        or r.payer_hash = platform_hash(lower(o.billing_email))
        or r.phone_hash in (select platform_hash(regexp_replace(coalesce(a.phone, ''), '\D', '', 'g'))
                            from account_link l join account a on a.id = l.account_id
                            where l.organization_id = o.id and l.role = 'COORDINATOR' and l.status = 'ACTIVE'))
    where o.joined_at >= p_new_since
    union all
    select 'SEAT_SWAP', o.name, null, s.changes::integer, s.last_at
    from (select organization_id, count(*) as changes, max(occurred_at) as last_at from admin_seat_log where occurred_at >= p_seat_since group by organization_id) s
    join organization o on o.id = s.organization_id
    where s.changes >= p_seat_min
    union all
    select a.kind, o.name, null, null, a.last_at
    from (select organization_id, kind, max(created_at) as last_at from payment_alert where resolved_at is null group by organization_id, kind) a
    join organization o on o.id = a.organization_id
    union all
    select 'DIVERGENCE', coalesce(o.name, s.academy_name), null, null, pp.updated_at
    from provider_payment pp
    left join signup_charge c on c.id = pp.reference
    left join signup s on s.id = c.signup_id
    left join organization o on o.id = coalesce(pp.organization_id, s.organization_id)
    where pp.duplicate and pp.status = 'APPROVED'
    order by 5 desc, 2
$$;

-- RN-PAG-08, RNF-09 (issue 1005): no card, no Pix code and no automatic debit are kept by the system any more.
-- Revert (manual): add the columns back (V82, V83, V93) and restore unit_settings_online_methods_check.
alter table payment_attempt drop column pix_code;
alter table subscription drop column card_reference, drop column renew_automatically;
alter table unit_settings drop constraint unit_settings_online_methods_check;
alter table unit_settings no force row level security;
update unit_settings set online_pix_enabled = true
    where not (online_pix_enabled or online_credit_card_enabled or online_debit_card_enabled or online_bank_slip_enabled);
alter table unit_settings force row level security;
alter table unit_settings drop column online_automatic_debit_enabled;
alter table unit_settings add constraint unit_settings_online_methods_check check (
    online_pix_enabled or online_credit_card_enabled or online_debit_card_enabled or online_bank_slip_enabled);
