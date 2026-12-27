-- Issue 135 (RF-PNL-01, RN-PNL-01, RN-PNL-05, RN-ACE-17): platform staff, funnel events and the cross-organization numbers of the panel Home.
-- platform_staff and funnel_event are the platform's own tables (no organization, no RLS, like subscription_price). The runtime role only reads staff
-- (the invite, issue 145, opens the write) and only inserts funnel events. The functions run with the owner's rights (as active_organization_ids) and return
-- only counts, sums, organization names and months: never a document, phone or e-mail.
-- Revert (manual): drop functions platform_revenue, platform_funnel, platform_usage, platform_health, platform_alerts; drop tables funnel_event, platform_staff;
-- alter table subscription_refund drop column phone_hash, drop column payer_hash; restore account_session_area_check without 'PLATFORM'.
create table platform_staff (
    account_id uuid primary key references account(id),
    role text not null check (role in ('OWNER', 'SUPPORT')),
    active boolean not null default true,
    created_at timestamptz not null default now()
);

create table funnel_event (
    id uuid primary key default gen_random_uuid(),
    kind text not null check (kind in ('DEMO_OPENED', 'SIGNUP_CLICKED')),
    occurred_at timestamptz not null default now()
);
create index funnel_event_by_time on funnel_event (occurred_at);

-- SHA-256 of the phone digits of the Coordinator and of the lowercase billing e-mail, at the moment of the refund (same technique as holder_document_hash).
alter table subscription_refund add column phone_hash text;
alter table subscription_refund add column payer_hash text;

alter table account_session drop constraint account_session_area_check;
alter table account_session add constraint account_session_area_check check (area in ('MANAGEMENT', 'PORTAL', 'PLATFORM'));

create function platform_hash(p_text text) returns text
language sql immutable set search_path = public, pg_temp
as $$ select case when p_text is null or p_text = '' then null else encode(sha256(convert_to(p_text, 'UTF8')), 'hex') end $$;

-- p_month: first day of the month; p_prev and p_next: first day of the previous and of the next month. Invoice dates are local dates; the month of a timestamp is the Brasilia one.
create function platform_revenue(p_prev date, p_month date, p_next date)
returns table (forecast_cents bigint, previous_cents bigint, paying integer, signups integer, cancellations integer)
language sql stable security definer set search_path = public, pg_temp
as $$
    select (select coalesce(sum(total_cents), 0)::bigint from subscription_invoice where status <> 'REFUNDED' and due_date >= p_month and due_date < p_next),
           (select coalesce(sum(total_cents), 0)::bigint from subscription_invoice where status <> 'REFUNDED' and due_date >= p_prev and due_date < p_month),
           (select count(*)::integer from subscription where status in ('ACTIVE', 'OVERDUE', 'READ_ONLY', 'CANCEL_SCHEDULED')),
           (select count(*)::integer from organization where (joined_at at time zone 'America/Sao_Paulo')::date >= p_month and (joined_at at time zone 'America/Sao_Paulo')::date < p_next),
           (select count(*)::integer from subscription where (canceled_at at time zone 'America/Sao_Paulo')::date >= p_month and (canceled_at at time zone 'America/Sao_Paulo')::date < p_next)
$$;

create function platform_funnel(p_from timestamptz)
returns table (demo integer, click integer, signups integer, paid integer)
language sql stable security definer set search_path = public, pg_temp
as $$
    select (select count(*)::integer from funnel_event where kind = 'DEMO_OPENED' and occurred_at >= p_from),
           (select count(*)::integer from funnel_event where kind = 'SIGNUP_CLICKED' and occurred_at >= p_from),
           (select count(*)::integer from organization where joined_at >= p_from),
           (select count(*)::integer from (select min(paid_at) as first_paid from subscription_invoice where paid_at is not null group by organization_id) f
            where f.first_paid >= p_from)
$$;

create function platform_usage(p_since timestamptz, p_month_from timestamptz, p_month_to timestamptz)
returns table (active_organizations integer, active_students integer, paid_charges integer)
language sql stable security definer set search_path = public, pg_temp
as $$
    select (select count(distinct organization_id)::integer from account_link
            where status = 'ACTIVE' and role in ('COORDINATOR', 'ADMINISTRATOR', 'TEACHER') and last_access_at >= p_since),
           (select count(distinct student_id)::integer from enrollment_modality where status = 'ACTIVE'),
           (select count(distinct charge_id)::integer from payment where status = 'CONFIRMED' and paid_at >= p_month_from and paid_at < p_month_to)
$$;

create function platform_health(p_day_from timestamptz, p_day_to timestamptz)
returns table (email_queue integer, webhook_failures integer, open_divergences integer)
language sql stable security definer set search_path = public, pg_temp
as $$
    select (select count(*)::integer from email_message where status = 'PENDING'),
           (select count(*)::integer from payment_alert where kind = 'WEBHOOK_FAILURE' and created_at >= p_day_from and created_at < p_day_to),
           (select count(*)::integer from payment_alert where kind = 'DIVERGENCE' and resolved_at is null)
$$;

-- RN-PNL-05. quantity: the seat changes of SEAT_SWAP; month: the month of the earlier refund of REFUND_REPEAT.
create function platform_alerts(p_new_since timestamptz, p_seat_since timestamptz, p_seat_min integer)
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
    order by 5 desc, 2
$$;

do $$
declare grantee_name text; fn text;
begin
    foreach fn in array array['platform_revenue(date, date, date)', 'platform_funnel(timestamptz)', 'platform_usage(timestamptz, timestamptz, timestamptz)',
            'platform_health(timestamptz, timestamptz)', 'platform_alerts(timestamptz, timestamptz, integer)'] loop
        execute format('revoke all on function %s from public', fn);
        for grantee_name in select distinct grantee from information_schema.role_table_grants
            where table_schema = 'public' and table_name = 'subscription_refund' and privilege_type = 'SELECT'
              and grantee <> current_user and grantee <> 'PUBLIC' loop
            execute format('grant execute on function %s to %I', fn, grantee_name);
        end loop;
    end loop;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'platform_staff' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke insert, update, delete on platform_staff from %I', grantee_name);
    end loop;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'funnel_event' and privilege_type in ('UPDATE', 'DELETE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke update, delete on funnel_event from %I', grantee_name);
    end loop;
end $$;
