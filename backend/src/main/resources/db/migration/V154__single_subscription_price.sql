-- Issue 1266 (RN-ASS-20, 24, 25, RF-PNL-02, RF-PNL-06, RN-PNL-05): one monthly price per organization; the paid seat of Administrator is over.
-- Nothing that holds data is dropped: admin_seat, admin_seat_log, the seat columns and the old function signatures stay, so that the previous version
-- of the server keeps running while this one is published and past invoices keep their composition. The application stops reading and writing them.
-- Revert (manual): create again the triggers admin_seat_by_unit and admin_seat_by_link (V93) and admin_seat_by_unit_active (V137), then write the current
-- total of every organization to admin_seat_log (insert into admin_seat_log (organization_id, seats) select organization_id, count(*) from admin_seat
-- group by organization_id, plus a zero for who has a log and no seat left); drop the defaults set here; drop function platform_administrator_counts()
-- and platform_alerts(timestamptz); delete the TERMS version added here (the one above 1 without publisher).

drop trigger admin_seat_by_unit on account_link_unit;
drop trigger admin_seat_by_link on account_link;
drop trigger admin_seat_by_unit_active on unit;

-- New rows no longer name these columns.
alter table subscription_invoice alter column seats set default 0;
alter table subscription_invoice alter column seat_unit_cents set default 0;
alter table subscription_invoice alter column seats_cents set default 0;
alter table subscription_price alter column seat_cents set default 0;

-- RF-PNL-02: people, not (person, unit). An active Administrator link; who is also the active Coordinator of the organization does not count.
create function platform_administrator_counts()
returns table (organization_id uuid, administrators integer)
language sql stable security definer set search_path = public, pg_temp
as $$
    select l.organization_id, count(distinct l.account_id)::integer
    from account_link l
    where l.role = 'ADMINISTRATOR' and l.status = 'ACTIVE'
      and not exists (select 1 from account_link c where c.organization_id = l.organization_id
                      and c.account_id = l.account_id and c.role = 'COORDINATOR' and c.status = 'ACTIVE')
    group by l.organization_id
$$;

-- RN-PNL-05: the alerts of V146 without the seat swap and without its quantity. The three argument version stays for the previous server.
create function platform_alerts(p_new_since timestamptz)
returns table (kind text, organization_name text, month date, occurred_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
    select 'REFUND_REPEAT', o.name, (date_trunc('month', max(r.refunded_at) at time zone 'America/Sao_Paulo'))::date, o.joined_at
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
    select x.kind, min(x.name), null, max(x.at)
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
    order by 4 desc, 2
$$;

do $$
declare grantee_name text;
begin
    revoke all on function platform_administrator_counts() from public;
    revoke all on function platform_alerts(timestamptz) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'subscription_refund' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function platform_administrator_counts() to %I', grantee_name);
        execute format('grant execute on function platform_alerts(timestamptz) to %I', grantee_name);
    end loop;
end $$;

-- The sign-up shows these terms. The change only removes a charge, so it does not ask the Coordinator to accept again (same as V149).
with current as (select version, body from platform_document where kind = 'TERMS' order by version desc limit 1),
old as (select 'Cobrada todo mês: a base da organização mais uma vaga por Administrador, conforme a página de preços.' as text),
clause as (select 'Cobrada todo mês: um valor único por organização, com toda a equipe incluída, conforme a página de preços.' as text)
insert into platform_document (kind, version, body, published_at, requires_acceptance)
select 'TERMS', current.version + 1, replace(current.body, old.text, clause.text), timestamptz '2026-12-29 00:00:00-03', false
from current, old, clause
where strpos(current.body, old.text) > 0;
