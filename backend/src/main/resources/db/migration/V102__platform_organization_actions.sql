-- Issue 138 (RF-PNL-04, RN-PNL-07): the actions of the panel on one organization.
-- (a) subscription.suspended_at: the platform's suspension mark (the situation stays a pure function of the dates, plus this mark).
-- (b) platform_feature: the catalog of features that can be turned on per organization; it starts empty, each item that creates a feature adds its key. No RLS (platform
--     table, as platform_staff); the runtime role only reads it.
-- (c) platform_organization_detail now also returns the active discount id, each person's account id, the suspension mark and the catalog (internal ids, no personal data).
-- Revert (manual): drop table platform_feature; alter table subscription drop column suspended_at; restore platform_organization_detail from V99.
alter table subscription add column suspended_at timestamptz;

create table platform_feature (
    feature_key varchar(64) primary key check (feature_key ~ '^[a-z][a-z0-9-]{0,63}$'),
    created_at  timestamptz not null default now()
);

create or replace function platform_organization_detail(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public, pg_temp
as $$
    select jsonb_build_object(
        'document', (select o.holder_document from organization o where o.id = p_id),
        'units', coalesce((select jsonb_agg(jsonb_build_object(
                'name', u.name, 'city', u.city, 'active', u.active,
                'payment_state', case when us.payment_account_reference is not null then 'CONNECTED'
                                      when us.payment_lost_reason is not null then 'DISCONNECTED' else 'NOT_CONNECTED' end,
                'payment_since', case when us.payment_account_reference is null and us.payment_lost_reason is not null then us.payment_status_at end,
                'administrators', coalesce((select jsonb_agg(a.name order by a.name)
                        from account_link_unit lu join account_link l on l.id = lu.link_id and l.organization_id = lu.organization_id
                        join account a on a.id = l.account_id
                        where lu.unit_id = u.id and l.role = 'ADMINISTRATOR' and l.status = 'ACTIVE'), '[]'::jsonb))
                order by u.active desc, u.name, u.id)
            from unit u left join unit_settings us on us.unit_id = u.id where u.organization_id = p_id), '[]'::jsonb),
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

do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'platform_staff' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke insert, update, delete on platform_feature from %I', grantee_name);
        execute format('grant select on platform_feature to %I', grantee_name);
    end loop;
end $$;
