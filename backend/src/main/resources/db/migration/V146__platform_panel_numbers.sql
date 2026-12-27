-- Issue 1191 (RF-PNL-01, RF-PNL-02, RN-PNL-05): last access per link, cancellations and alerts of the platform panel.
-- Revert (manual): the filled dates and the closed alerts stay (they are true facts); restore platform_revenue and platform_health from V96 and
-- platform_alerts from V127 with "create or replace". The signatures are the same, so the grants of V96 are kept.
-- With "force" an owner without BYPASSRLS would see no row (same as V142).
alter table account_link no force row level security;
alter table payment_alert no force row level security;
alter table payment_duplicate no force row level security;
alter table provider_payment no force row level security;

-- RF-ACE-07: only what can be proved. (1) the last use of a session of that very link; (2) the last login of an account that has a single link in all,
-- in any situation, not before the link started. Whoever has another link, even an ended one, only has the first source. The rest stays empty.
update account_link l set last_access_at = v.at
from (select l2.id, greatest(l2.last_access_at,
             (select max(s.last_used_at) from account_session s where s.active_link_id = l2.id and s.account_id = l2.account_id),
             case when not exists (select 1 from account_link o where o.account_id = l2.account_id and o.id <> l2.id)
                       and (l2.starts_on is null or (a.last_access_at at time zone 'America/Sao_Paulo')::date >= l2.starts_on)
                  then a.last_access_at end) as at
      from account_link l2 join account a on a.id = l2.account_id
      where l2.status = 'ACTIVE') v
where v.id = l.id and v.at is distinct from l.last_access_at;

-- RN-PNL-05: alerts whose cases management already closed, of a payment never recorded. They leave here because the nightly reconciliation does not ask the
-- provider about them (it could settle a charge whose money was already given back by hand). The other open alerts leave on its first run.
update payment_alert p set resolved_at = now()
where p.resolved_at is null and p.kind in ('DIVERGENCE', 'WEBHOOK_FAILURE')
  and exists (select 1 from payment_duplicate d where d.attempt_id = p.attempt_id
              and not exists (select 1 from provider_payment pp where pp.provider_payment_id = d.provider_id))
  and not exists (select 1 from payment_duplicate d where d.attempt_id = p.attempt_id and d.status = 'OPEN');

alter table provider_payment force row level security;
alter table payment_duplicate force row level security;
alter table payment_alert force row level security;
alter table account_link force row level security;

-- Cancellation: once per organization, on the Brasilia day of the first of them: asked by the Coordinator, done by the platform or by the refund. With neither
-- date, canceled by debt: 121 days after the oldest open due date, as SubscriptionSituation.canceledOn (status_changed_at moves again when it closes).
create or replace function platform_revenue(p_prev date, p_month date, p_next date)
returns table (forecast_cents bigint, previous_cents bigint, paying integer, signups integer, cancellations integer)
language sql stable security definer set search_path = public, pg_temp
as $$
    select (select coalesce(sum(total_cents), 0)::bigint from subscription_invoice where status <> 'REFUNDED' and due_date >= p_month and due_date < p_next),
           (select coalesce(sum(total_cents), 0)::bigint from subscription_invoice where status <> 'REFUNDED' and due_date >= p_prev and due_date < p_month),
           (select count(*)::integer from subscription where status in ('ACTIVE', 'OVERDUE', 'READ_ONLY', 'CANCEL_SCHEDULED')),
           (select count(*)::integer from organization where (joined_at at time zone 'America/Sao_Paulo')::date >= p_month and (joined_at at time zone 'America/Sao_Paulo')::date < p_next),
           (select count(*)::integer from (
                select coalesce((least(s.canceled_at, s.cancel_requested_at) at time zone 'America/Sao_Paulo')::date,
                                case when s.status in ('CANCELED', 'CLOSED')
                                     then (select min(i.due_date) + 121 from subscription_invoice i where i.organization_id = s.organization_id and i.status = 'OPEN') end) as day
                from subscription s) c
            where c.day >= p_month and c.day < p_next)
$$;

-- Webhook failures: every notice that failed in the day, not only the first one of an open alert. Divergences: the same set platform_alerts lists.
create or replace function platform_health(p_day_from timestamptz, p_day_to timestamptz)
returns table (email_queue integer, webhook_failures integer, open_divergences integer)
language sql stable security definer set search_path = public, pg_temp
as $$
    select (select count(*)::integer from email_message where status = 'PENDING'),
           (select count(*)::integer from payment_notice where result = 'FAILED' and received_at >= p_day_from and received_at < p_day_to),
           (select count(*)::integer from payment_alert where kind = 'DIVERGENCE' and resolved_at is null)
               + (select count(*)::integer from provider_payment where duplicate and status = 'APPROVED')
$$;

-- One line per organization and kind. A signup that has no organization yet is grouped by itself.
create or replace function platform_alerts(p_new_since timestamptz, p_seat_since timestamptz, p_seat_min integer)
returns table (kind text, organization_name text, month date, quantity integer, occurred_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
    select 'REFUND_REPEAT', o.name, (date_trunc('month', max(r.refunded_at) at time zone 'America/Sao_Paulo'))::date, null::integer, o.joined_at
    from organization o
    join subscription_refund r on r.organization_id <> o.id and (
        r.holder_document_hash = platform_hash(regexp_replace(coalesce(o.holder_document, ''), '\D', '', 'g'))
        or r.payer_hash = platform_hash(lower(o.billing_email))
        or r.phone_hash in (select platform_hash(regexp_replace(coalesce(a.phone, ''), '\D', '', 'g'))
                            from account_link l join account a on a.id = l.account_id
                            where l.organization_id = o.id and l.role = 'COORDINATOR' and l.status = 'ACTIVE'))
    where o.joined_at >= p_new_since
    group by o.id, o.name, o.joined_at
    union all
    select 'SEAT_SWAP', o.name, null, s.changes::integer, s.last_at
    from (select organization_id, count(*) as changes, max(occurred_at) as last_at from admin_seat_log where occurred_at >= p_seat_since group by organization_id) s
    join organization o on o.id = s.organization_id
    where s.changes >= p_seat_min
    union all
    select x.kind, min(x.name), null, null, max(x.at)
    from (select a.kind, o.id as owner, o.name, a.created_at as at
          from payment_alert a join organization o on o.id = a.organization_id
          where a.resolved_at is null
          union all
          select 'DIVERGENCE', coalesce(o.id, s.id), coalesce(o.name, s.academy_name), pp.updated_at
          from provider_payment pp
          left join signup_charge c on c.id = pp.reference
          left join signup s on s.id = c.signup_id
          left join organization o on o.id = coalesce(pp.organization_id, s.organization_id)
          where pp.duplicate and pp.status = 'APPROVED') x
    group by x.kind, x.owner
    order by 5 desc, 2
$$;
