-- Issue 137 (RF-PNL-03, RN-PNL-01, RN-PNL-07): the detail of one organization for the panel, read across organizations only through this function (as V96 and V97).
-- It returns fixed fields: names, cities, counts, amounts, states and dates, plus the holder document (the server masks a CPF). Never an e-mail, phone, address,
-- card or gateway reference, or any student data. The header, risk, seats and invoice of the cycle come from platform_organization_rows (V97).
-- Revert (manual): drop function platform_organization_detail(uuid).
create function platform_organization_detail(p_id uuid)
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
                'name', p.name, 'role', p.role, 'status', p.status, 'last_access_at', p.last_access_at,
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
        'subscription', (select jsonb_build_object('status', s.status, 'cycle_start', s.cycle_start, 'cycle_end', s.cycle_end,
                'courtesy_until', s.courtesy_until, 'cancel_requested_at', s.cancel_requested_at)
            from subscription s where s.organization_id = p_id),
        'discount_active', (select jsonb_build_object('kind', x.kind, 'value', x.value, 'cycles_used', x.cycles_used, 'cycles_total', x.cycles_total, 'source', x.source)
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
            from organization_feature f where f.organization_id = p_id and f.enabled), '[]'::jsonb));
$$;

do $$
declare grantee_name text;
begin
    revoke all on function platform_organization_detail(uuid) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'subscription_refund' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function platform_organization_detail(uuid) to %I', grantee_name);
    end loop;
end $$;
