-- Issue 1005 (RN-PAG-06, RN-PAG-10, RN-PAG-11): payment on the provider page (Checkout Pro). payment_attempt is now the link (provider_id = link id, unknown until the
-- provider answers; method unknown until confirmation) and each payment made on it is a row of provider_payment. No card data is stored.
-- Revert (manual): drop function payment_reference_owner(uuid) and recreate payment_attempt_owner (V81); drop table provider_payment; drop columns checkout_url;
-- restore the constraints of payment_attempt, payment_duplicate, payment and payment_refund (V39, V81, V83, V85).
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
insert into provider_payment (provider_payment_id, reference, organization_id, unit_id, method, status, amount_cents, refunded_cents, created_at, updated_at)
select provider_id, id, organization_id, unit_id, method, case status when 'CREATED' then 'PENDING' else status end, amount_cents,
       case when status = 'REFUNDED' then amount_cents else 0 end, created_at, coalesce(resolved_at, created_at)
from payment_attempt;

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

-- The provider notice has no session: the payment brings our reference, and this function (owner rights) returns only who owns it.
drop function payment_attempt_owner(text);
create function payment_reference_owner(p_reference uuid)
returns table (kind text, organization_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
    select 'CHARGE', organization_id from payment_attempt where id = p_reference
$$;
