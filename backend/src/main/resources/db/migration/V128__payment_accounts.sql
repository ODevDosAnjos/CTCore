-- Issue 1006 (RF-PAG-01, RN-PAG-01/02/17/18): the payment account belongs to the organization. Each unit uses the default account (no choice stored),
-- another one (payment_account_id) or none (payment_online_disabled). The view unit_payment_account is the only place that resolves the account of a unit.
-- Each payment attempt keeps the account it was created in. The reference is never exposed.
-- Revert (manual): add the columns of V82 and payment_account_reference (V3) back to unit_settings and fill them from the view; restore
-- platform_organization_rows (V97) and platform_organization_detail (V102); drop view unit_payment_account, function payment_account_reference(uuid),
-- payment_attempt.payment_account_id, unit_settings.payment_account_id, unit_settings.payment_online_disabled and table payment_account.
create table payment_account (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    nickname text not null check (char_length(btrim(nickname)) between 1 and 60),
    reference text check (btrim(reference) <> ''),
    lost_reason text check (lost_reason in ('DISCONNECTED', 'TOKEN_EXPIRED')),
    status_at timestamptz not null,
    connected_by text,
    is_default boolean not null default false,
    created_at timestamptz not null default now(),
    check ((reference is null) = (lost_reason is not null)),
    unique (organization_id, id)
);
create unique index payment_account_nickname on payment_account (organization_id, lower(nickname));
create unique index payment_account_default on payment_account (organization_id) where is_default;

alter table unit_settings add column payment_account_id uuid,
    add column payment_online_disabled boolean not null default false,
    add constraint unit_settings_payment_account_fk foreign key (organization_id, payment_account_id) references payment_account(organization_id, id),
    add constraint unit_settings_payment_choice_check check (payment_account_id is null or not payment_online_disabled);
alter table payment_attempt add column payment_account_id uuid,
    add constraint payment_attempt_account_fk foreign key (organization_id, payment_account_id) references payment_account(organization_id, id);

-- One account per unit that is or was connected, keeping state, date and author; the oldest connected one is the default. Forced RLS would hide every
-- row from an owner without BYPASSRLS (as V58), so it is lifted for the copy.
alter table unit no force row level security;
alter table unit_settings no force row level security;
alter table payment_attempt no force row level security;

create temporary table migrated_account on commit drop as
select s.unit_id, s.organization_id, gen_random_uuid() as id, left(btrim(u.name), 60) as name,
       row_number() over (partition by s.organization_id, lower(left(btrim(u.name), 60)) order by s.unit_id) as repeated,
       nullif(btrim(s.payment_account_reference), '') as reference, s.payment_lost_reason,
       coalesce(s.payment_status_at, now()) as status_at, s.payment_connected_by
from unit_settings s join unit u on u.id = s.unit_id
where nullif(btrim(s.payment_account_reference), '') is not null or s.payment_lost_reason is not null;

insert into payment_account (id, organization_id, nickname, reference, lost_reason, status_at, connected_by, is_default, created_at)
select m.id, m.organization_id, case when m.repeated = 1 then m.name else left(m.name, 54) || ' (' || m.repeated || ')' end,
       m.reference, case when m.reference is null then m.payment_lost_reason end, m.status_at, case when m.reference is not null then m.payment_connected_by end,
       coalesce(m.id = (select d.id from migrated_account d where d.organization_id = m.organization_id and d.reference is not null
                        order by d.status_at, d.unit_id limit 1), false),
       m.status_at
from migrated_account m;

update unit_settings s set payment_account_id = m.id from migrated_account m where m.unit_id = s.unit_id;
update payment_attempt a set payment_account_id = coalesce(s.payment_account_id,
        (select d.id from payment_account d where d.organization_id = a.organization_id and d.is_default))
    from unit_settings s where s.unit_id = a.unit_id;

alter table unit force row level security;
alter table unit_settings force row level security;
alter table payment_attempt force row level security;

alter table payment_account enable row level security;
alter table payment_account force row level security;
create policy organization_scope on payment_account
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

create view unit_payment_account with (security_invoker = true) as
select s.unit_id, s.organization_id,
       case when s.payment_online_disabled then 'NONE' when s.payment_account_id is null then 'DEFAULT' else 'ACCOUNT' end as choice,
       a.id as account_id, a.nickname,
       case when s.payment_online_disabled then 'NOT_USED' when a.id is null then 'NOT_CONNECTED'
            when a.reference is not null then 'CONNECTED' else a.lost_reason end as state,
       a.status_at, a.connected_by
from unit_settings s
left join payment_account a on a.organization_id = s.organization_id and not s.payment_online_disabled
    and (a.id = s.payment_account_id or (s.payment_account_id is null and a.is_default));

-- The provider notice has no session: it brings the account id, and this function (owner rights) returns only the reference of that account.
create function payment_account_reference(p_id uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
    select reference from payment_account where id = p_id
$$;

do $$
declare grantee_name text;
begin
    revoke all on function payment_account_reference(uuid) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'payment_account' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function payment_account_reference(uuid) to %I', grantee_name);
        execute format('revoke delete on payment_account from %I', grantee_name);
    end loop;
end $$;

-- The panel ignores, for the connection situation, the units that do not use online payment.
create or replace function platform_organization_rows(p_now timestamptz)
returns table (id uuid, name text, coordinator_name text, city text, units integer, seats_now integer, seats_peak integer,
    discount_kind text, discount_value bigint, invoice_cents bigint, status text, courtesy_until date,
    mp_state text, mp_since timestamptz, last_access_at timestamptz, joined_at timestamptz, incomplete boolean,
    risk_access boolean, risk_overdue boolean, risk_mp boolean, risk_students boolean)
language sql stable security definer set search_path = public, pg_temp
as $$
    select o.id, o.name,
           (select a.name from account_link l join account a on a.id = l.account_id
            where l.organization_id = o.id and l.role = 'COORDINATOR' and l.status = 'ACTIVE' order by l.starts_on nulls last, l.id limit 1),
           (select u.city from unit u where u.organization_id = o.id and u.active order by u.name, u.id limit 1),
           m.total::integer,
           (select count(*)::integer from admin_seat x where x.organization_id = o.id),
           case when s.organization_id is null then null else greatest(
               coalesce((select g.seats from admin_seat_log g where g.organization_id = o.id and g.occurred_at < (s.cycle_start::timestamp at time zone 'America/Sao_Paulo')
                         order by g.occurred_at desc, g.id desc limit 1), 0),
               coalesce((select max(g.seats) from admin_seat_log g where g.organization_id = o.id
                         and g.occurred_at >= (s.cycle_start::timestamp at time zone 'America/Sao_Paulo')
                         and g.occurred_at < (s.cycle_end::timestamp at time zone 'America/Sao_Paulo')), 0)) end,
           d.kind, d.value, i.total_cents, s.status, s.courtesy_until,
           case when m.lost > 0 then 'DISCONNECTED' when m.used > 0 and m.connected = m.used then 'CONNECTED' else 'NOT_CONNECTED' end,
           m.lost_since, acc.last_at, o.joined_at,
           not exists (select 1 from training_class c join unit u on u.id = c.unit_id and u.organization_id = c.organization_id
                       where c.organization_id = o.id and u.active and c.status = 'ACTIVE')
               or not exists (select 1 from student st where st.organization_id = o.id),
           coalesce(acc.last_at, o.joined_at) < p_now - interval '14 days',
           coalesce(s.status in ('OVERDUE', 'READ_ONLY'), false),
           coalesce(m.lost_since <= p_now - interval '7 days', false),
           s.organization_id is not null and st_base.n > 0 and st_now.n * 5 <= st_base.n * 4
    from organization o
    left join subscription s on s.organization_id = o.id
    left join lateral (select x.kind, x.value from subscription_discount x where x.organization_id = o.id and x.ended_at is null
                       and (x.cycles_total is null or x.cycles_used < x.cycles_total) order by x.created_at, x.id limit 1) d on true
    left join lateral (select v.total_cents from subscription_invoice v where v.organization_id = o.id and v.cycle_start = s.cycle_start) i on true
    left join lateral (select count(*) as total,
                              count(*) filter (where pa.state is distinct from 'NOT_USED') as used,
                              count(*) filter (where pa.state = 'CONNECTED') as connected,
                              count(*) filter (where pa.state in ('DISCONNECTED', 'TOKEN_EXPIRED')) as lost,
                              min(pa.status_at) filter (where pa.state in ('DISCONNECTED', 'TOKEN_EXPIRED')) as lost_since
                       from unit u left join unit_payment_account pa on pa.unit_id = u.id where u.organization_id = o.id and u.active) m on true
    left join lateral (select max(l.last_access_at) as last_at from account_link l
                       where l.organization_id = o.id and l.role in ('COORDINATOR', 'ADMINISTRATOR') and l.status = 'ACTIVE') acc on true
    left join lateral (select count(distinct e.student_id) as n from enrollment_modality e where e.organization_id = o.id
                       and e.started_at <= p_now and (e.ended_at is null or e.ended_at > p_now)) st_now on true
    left join lateral (select count(distinct e.student_id) as n from enrollment_modality e where e.organization_id = o.id
                       and e.started_at <= (s.cycle_start - interval '2 months')::timestamp at time zone 'America/Sao_Paulo'
                       and (e.ended_at is null or e.ended_at > (s.cycle_start - interval '2 months')::timestamp at time zone 'America/Sao_Paulo')) st_base on true
$$;

create or replace function platform_organization_detail(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public, pg_temp
as $$
    select jsonb_build_object(
        'document', (select o.holder_document from organization o where o.id = p_id),
        'units', coalesce((select jsonb_agg(jsonb_build_object(
                'name', u.name, 'city', u.city, 'active', u.active,
                'payment_state', case when pa.state = 'CONNECTED' then 'CONNECTED'
                                      when pa.state in ('DISCONNECTED', 'TOKEN_EXPIRED') then 'DISCONNECTED' else 'NOT_CONNECTED' end,
                'payment_since', case when pa.state in ('DISCONNECTED', 'TOKEN_EXPIRED') then pa.status_at end,
                'administrators', coalesce((select jsonb_agg(a.name order by a.name)
                        from account_link_unit lu join account_link l on l.id = lu.link_id and l.organization_id = lu.organization_id
                        join account a on a.id = l.account_id
                        where lu.unit_id = u.id and l.role = 'ADMINISTRATOR' and l.status = 'ACTIVE'), '[]'::jsonb))
                order by u.active desc, u.name, u.id)
            from unit u left join unit_payment_account pa on pa.unit_id = u.id where u.organization_id = p_id), '[]'::jsonb),
        'people', coalesce((select jsonb_agg(jsonb_build_object(
                'account_id', p.account_id, 'name', p.name, 'role', p.role, 'status', p.status, 'last_access_at', p.last_access_at,
                'units', coalesce((select jsonb_agg(distinct u.name)
                        from account_link l2 join account_link_unit lu on lu.link_id = l2.id and lu.organization_id = l2.organization_id
                        join unit u on u.id = lu.unit_id
                        where l2.organization_id = p_id and l2.account_id = p.account_id and l2.status in ('ACTIVE', 'PENDING')), '[]'::jsonb),
                'seats', (select count(*) from admin_seat s where s.organization_id = p_id and s.account_id = p.account_id))
                order by (p.role = 'COORDINATOR') desc, p.name, p.account_id)
            from (select a.id as account_id, a.name,
                         case when bool_or(l.role = 'COORDINATOR') then 'COORDINATOR' else 'ADMINISTRATOR' end as role,
                         case when bool_or(l.status = 'ACTIVE') then 'ACTIVE' else 'PENDING' end as status,
                         max(l.last_access_at) as last_access_at
                  from account_link l join account a on a.id = l.account_id
                  where l.organization_id = p_id and l.role in ('COORDINATOR', 'ADMINISTRATOR') and l.status in ('ACTIVE', 'PENDING')
                  group by a.id, a.name) p), '[]'::jsonb),
        'subscription', (select jsonb_build_object('suspended_at', s.suspended_at, 'status', s.status, 'cycle_start', s.cycle_start, 'cycle_end', s.cycle_end,
                'courtesy_until', s.courtesy_until, 'cancel_requested_at', s.cancel_requested_at)
            from subscription s where s.organization_id = p_id),
        'discount_active', (select jsonb_build_object('id', x.id, 'kind', x.kind, 'value', x.value, 'cycles_used', x.cycles_used, 'cycles_total', x.cycles_total, 'source', x.source)
            from subscription_discount x where x.organization_id = p_id and x.ended_at is null and (x.cycles_total is null or x.cycles_used < x.cycles_total)
            order by x.created_at, x.id limit 1),
        'coupon', (select jsonb_build_object('code', c.code, 'kind', c.kind, 'value', c.value, 'cycles_total', c.cycles_total)
            from subscription_discount x join coupon c on c.id = x.coupon_id
            where x.organization_id = p_id and x.source = 'COUPON' order by x.created_at, x.id limit 1),
        'invoices', coalesce((select jsonb_agg(jsonb_build_object(
                'cycle_start', v.cycle_start, 'cycle_end', v.cycle_end, 'due_date', v.due_date, 'base_cents', v.base_cents, 'seats', v.seats,
                'discount_cents', v.discount_cents, 'total_cents', v.total_cents, 'status', v.status, 'paid_at', v.paid_at, 'payment_method', v.payment_method)
                order by v.cycle_start desc)
            from (select * from subscription_invoice i where i.organization_id = p_id order by i.cycle_start desc limit 12) v), '[]'::jsonb),
        'features', coalesce((select jsonb_agg(f.feature_key order by f.feature_key)
            from organization_feature f where f.organization_id = p_id and f.enabled), '[]'::jsonb),
        'feature_catalog', coalesce((select jsonb_agg(c.feature_key order by c.feature_key) from platform_feature c), '[]'::jsonb));
$$;

alter table unit_settings drop column payment_account_reference, drop column payment_lost_reason, drop column payment_status_at, drop column payment_connected_by;
