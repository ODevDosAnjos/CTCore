-- Issue 136 (RF-PNL-02, RN-PNL-01, RN-PNL-04): one row per organization for the panel list, read across organizations only through this function (as V96).
-- It returns only names, counts, amounts, states and dates: never a document, phone or e-mail, and no student data.
-- Revert (manual): drop function platform_organization_rows(timestamptz).
create function platform_organization_rows(p_now timestamptz)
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
           case when m.lost > 0 then 'DISCONNECTED' when m.total > 0 and m.connected = m.total then 'CONNECTED' else 'NOT_CONNECTED' end,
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
                              count(*) filter (where us.payment_account_reference is not null) as connected,
                              count(*) filter (where us.payment_account_reference is null and us.payment_lost_reason is not null) as lost,
                              min(us.payment_status_at) filter (where us.payment_account_reference is null and us.payment_lost_reason is not null) as lost_since
                       from unit u left join unit_settings us on us.unit_id = u.id where u.organization_id = o.id and u.active) m on true
    left join lateral (select max(l.last_access_at) as last_at from account_link l
                       where l.organization_id = o.id and l.role in ('COORDINATOR', 'ADMINISTRATOR') and l.status = 'ACTIVE') acc on true
    left join lateral (select count(distinct e.student_id) as n from enrollment_modality e where e.organization_id = o.id
                       and e.started_at <= p_now and (e.ended_at is null or e.ended_at > p_now)) st_now on true
    left join lateral (select count(distinct e.student_id) as n from enrollment_modality e where e.organization_id = o.id
                       and e.started_at <= (s.cycle_start - interval '2 months')::timestamp at time zone 'America/Sao_Paulo'
                       and (e.ended_at is null or e.ended_at > (s.cycle_start - interval '2 months')::timestamp at time zone 'America/Sao_Paulo')) st_base on true
$$;

do $$
declare grantee_name text;
begin
    revoke all on function platform_organization_rows(timestamptz) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'subscription_refund' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function platform_organization_rows(timestamptz) to %I', grantee_name);
    end loop;
end $$;
