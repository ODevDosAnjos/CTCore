-- Issue 146 (RF-CAD-01, RN-CAD-01, RN-CAD-02, RN-CAD-03, RN-CAD-08): pending sign-up (step 1 of the organization sign-up), IP attempts and the coupon table (read only here).
-- coupon, signup and signup_attempt are the platform's own tables (no organization, no RLS, like subscription_price). The runtime role only reads coupon (RF-PNL-12 opens
-- the write) and only inserts and reads signup and signup_attempt (issues 147 and 148 open the updates they need). The functions run with the owner's rights and return
-- only a verdict: never a document or data of the holder.
-- Revert (manual): drop functions signup_lookup, coupon_check; drop tables signup, signup_attempt, coupon.
create table coupon (
    id uuid primary key default gen_random_uuid(),
    code text not null check (btrim(code) <> ''),
    kind text not null check (kind in ('PERCENT', 'FIXED')),
    value bigint not null check (value > 0 and (kind <> 'PERCENT' or value <= 100)),
    cycles_total integer check (cycles_total > 0), -- null: no end
    valid_until date, -- last valid day; null: no end
    max_uses integer check (max_uses >= 0), -- null: unlimited
    active boolean not null default true,
    created_at timestamptz not null default now()
);
create unique index coupon_code_unique on coupon (lower(code));

create table signup (
    id uuid primary key default gen_random_uuid(),
    academy_name text not null,
    holder_document text not null check (holder_document ~ '^([0-9]{11}|[0-9]{14})$'),
    responsible_name text not null,
    email text not null,
    phone text not null,
    password_hash text, -- null when the e-mail already has an account (its password is never touched)
    account_id uuid references account(id),
    students_range text,
    modality_ids uuid[] not null default '{}',
    city text not null,
    uf text not null check (uf ~ '^[A-Z]{2}$'),
    source text not null,
    coupon_id uuid references coupon(id),
    duplicate_confirmed boolean not null default false,
    prior_refund boolean not null default false,
    ip text,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
);

create table signup_attempt (
    id bigint generated always as identity primary key,
    ip text not null,
    kind text not null check (kind in ('SIGNUP', 'COUPON')),
    occurred_at timestamptz not null
);
create index signup_attempt_by_ip on signup_attempt (ip, occurred_at);

-- RN-CAD-02: does an organization with the document exist, and did the document get a refund before (same hash as subscription_refund).
create function signup_lookup(p_document text)
returns table (organization_exists boolean, prior_refund boolean)
language sql stable security definer set search_path = public, pg_temp
as $$
    select exists (select 1 from organization where holder_document = p_document),
           exists (select 1 from subscription_refund where holder_document_hash = platform_hash(p_document))
$$;

-- RN-CAD-08: the coupon and the reason it cannot be used (null: valid). Uses only count after the first payment (subscription.activated_at).
-- p_document may be null: only ALREADY_USED needs it.
create function coupon_check(p_code text, p_document text, p_today date)
returns table (coupon_id uuid, kind text, value bigint, cycles_total integer, reason text)
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare
    cp coupon%rowtype;
    why text;
begin
    select * into cp from coupon where lower(code) = lower(btrim(coalesce(p_code, '')));
    if not found then
        return query select null::uuid, null::text, null::bigint, null::integer, 'NOT_FOUND'::text;
        return;
    end if;
    if not cp.active then
        why := 'INACTIVE';
    elsif cp.valid_until is not null and cp.valid_until < p_today then
        why := 'EXPIRED';
    elsif cp.max_uses is not null and cp.max_uses <= (
            select count(distinct d.organization_id) from subscription_discount d
            join subscription s on s.organization_id = d.organization_id
            where d.coupon_id = cp.id and s.activated_at is not null) then
        why := 'EXHAUSTED';
    elsif p_document is not null and exists (
            select 1 from subscription_discount d
            join subscription s on s.organization_id = d.organization_id
            join organization o on o.id = d.organization_id
            where d.coupon_id = cp.id and s.activated_at is not null and o.holder_document = p_document) then
        why := 'ALREADY_USED';
    end if;
    return query select cp.id, cp.kind, cp.value, cp.cycles_total, why;
end
$$;

do $$
declare grantee_name text; fn text;
begin
    foreach fn in array array['signup_lookup(text)', 'coupon_check(text, text, date)'] loop
        execute format('revoke all on function %s from public', fn);
        for grantee_name in select distinct grantee from information_schema.role_table_grants
            where table_schema = 'public' and table_name = 'subscription_refund' and privilege_type = 'SELECT'
              and grantee <> current_user and grantee <> 'PUBLIC' loop
            execute format('grant execute on function %s to %I', fn, grantee_name);
        end loop;
    end loop;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'coupon' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke insert, update, delete on coupon from %I', grantee_name);
    end loop;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'signup' and privilege_type in ('UPDATE', 'DELETE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke update, delete on signup from %I', grantee_name);
    end loop;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'signup_attempt' and privilege_type in ('UPDATE', 'DELETE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke update, delete on signup_attempt from %I', grantee_name);
    end loop;
end $$;
