-- Issue 1290 (RN-COB-21): the payment link of a charge that opens without login. The code is derived on the server (HMAC with PAYMENT_LINK_KEY) and only
-- its SHA-256 is stored, one row per charge.
-- Revert (manual, the links already sent stop working): drop function public_charge_link(text); drop table charge_pay_link; restore
-- signup_attempt_kind_check (V133).
create table charge_pay_link (
    organization_id uuid not null references organization(id),
    charge_id uuid not null,
    code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
    -- Who paid the charge when the link was last sent; null: the student. No foreign key: the guardian may be unlinked or removed later.
    payer_guardian_id uuid,
    created_at timestamptz not null,
    primary key (organization_id, charge_id),
    -- Undoing an import deletes its charges (undo_import_batch, V132); the link goes with them.
    foreign key (organization_id, charge_id) references charge(organization_id, id) on delete cascade
);

alter table charge_pay_link enable row level security;
alter table charge_pay_link force row level security;
create policy organization_scope on charge_pay_link
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
-- The function below runs as the owner, and FORCE also binds an owner without BYPASSRLS (as V138): without this it would find nothing.
create policy owner_functions on charge_pay_link for select to current_user using (true);

-- The public address /pagar/{code} arrives without an organization: this returns only which charge of which organization the hash belongs to.
create function public_charge_link(p_hash text) returns table (organization_id uuid, charge_id uuid)
language sql stable security definer set search_path = public, pg_temp
as $$
    select l.organization_id, l.charge_id from charge_pay_link l where l.code_hash = p_hash
$$;

do $$
declare grantee_name text;
begin
    revoke all on function public_charge_link(text) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'charge' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function public_charge_link(text) to %I', grantee_name);
    end loop;
end $$;

-- The two limits by IP of the public page: wrong codes and started payments.
alter table signup_attempt drop constraint signup_attempt_kind_check;
alter table signup_attempt add constraint signup_attempt_kind_check
    check (kind in ('SIGNUP', 'COUPON', 'CONFIRM', 'PAY', 'TRIAL', 'PAY_LINK', 'PAY_LINK_START'));
