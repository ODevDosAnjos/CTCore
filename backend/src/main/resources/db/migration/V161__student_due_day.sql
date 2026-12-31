-- Issue 1269 (RN-COB-01/02/05, RN-MAT-03/22): the due day belongs to the student (day of enrollment, 29 to 31 become 28), the monthly charge is born
-- 10 days before its due date and stores the period it covers, and the database refuses two live periods of the same modality that cross.
-- unit_settings.due_day leaves (and enrollment_modality.next_charge_ref with it).
-- Needs the btree_gist extension (trusted: the migration role needs CREATE on the database, not superuser).
-- Revert (manual): add unit_settings.due_day (int not null default 10, 5 to 28) and enrollment_modality.next_charge_ref (date); drop charge_period_once,
-- charge_generated_once, charge_monthly_period, charge.period_start, period_end, full_months, prorated_days, enrollment.due_day and
-- enrollment_modality.next_period_start, next_due_on; recreate charge_monthly_once (V39), public_receipt (V85) and receipt_pdf_data (V118).
-- With "force" an owner without BYPASSRLS would see no row (same as V142).
alter table unit no force row level security;
alter table unit_settings no force row level security;
alter table enrollment no force row level security;
alter table enrollment_modality no force row level security;
alter table charge no force row level security;

create extension if not exists btree_gist with schema public;

-- D6: who is already enrolled keeps the day the academy uses today.
alter table enrollment add column due_day smallint;
update enrollment e set due_day = coalesce((select s.due_day from unit_settings s where s.organization_id = e.organization_id), 10);
alter table enrollment alter column due_day set not null, add constraint enrollment_due_day_check check (due_day between 1 and 28);

-- next_period_start: up to where the modality is already charged; next_due_on: due date of the next monthly charge.
alter table enrollment_modality add column next_period_start date, add column next_due_on date;
-- The month still to charge: the pointer, never before the current month (the old task never charged a month already gone) nor a month already charged.
with pointer as (
    select em.id, e.due_day,
           greatest(coalesce(em.next_charge_ref, date_trunc('month', now() at time zone u.timezone)::date),
                    date_trunc('month', now() at time zone u.timezone)::date,
                    (select (max(c.reference_month) + interval '1 month')::date from charge c
                     where c.enrollment_modality_id = em.id and c.type = 'MONTHLY')) as month
    from enrollment_modality em
    join enrollment e on e.id = em.enrollment_id
    join unit u on u.id = em.unit_id
)
update enrollment_modality em set next_due_on = p.month + (p.due_day - 1), next_period_start = p.month + (p.due_day - 1)
from pointer p where p.id = em.id;
alter table enrollment_modality alter column next_period_start set not null, alter column next_due_on set not null,
    add constraint enrollment_modality_next_charge_check check (next_due_on >= next_period_start);
alter table enrollment_modality drop column next_charge_ref;

-- The covered period: from period_start up to the day before period_end.
alter table charge add column period_start date, add column period_end date,
    add column full_months smallint check (full_months >= 0),
    add column prorated_days smallint not null default 0 check (prorated_days >= 0);
-- A charge that exists covers from its due date to one month later, cut at the next live due date of the modality, so periods never cross.
update charge c set period_start = c.due_on, full_months = 1,
    period_end = greatest(c.due_on + 1,
        least((c.due_on + interval '1 month')::date,
              (select min(n.due_on) from charge n where n.enrollment_modality_id = c.enrollment_modality_id and n.type = 'MONTHLY'
                  and n.status not in ('CANCELED', 'REFUNDED') and n.due_on > c.due_on),
              (select em.next_due_on from enrollment_modality em where em.id = c.enrollment_modality_id)))
where c.type = 'MONTHLY';
alter table charge add constraint charge_monthly_period check (type <> 'MONTHLY'
    or (period_start is not null and period_end is not null and full_months is not null
        and period_start <= due_on and due_on < period_end and full_months + prorated_days > 0));

-- One per month gives way to "periods do not cross": the days of a new modality and its first full charge fall in the same month.
drop index charge_monthly_once;
alter table charge add constraint charge_period_once
    exclude using gist (enrollment_modality_id with =, daterange(period_start, period_end, '[)') with &&)
    where (type = 'MONTHLY' and status not in ('CANCELED', 'REFUNDED'));
-- The task never recreates a charge that was canceled or refunded.
create unique index charge_generated_once on charge (enrollment_modality_id, due_on) where type = 'MONTHLY' and origin = 'GENERATION';

alter table unit_settings drop column due_day;

-- The charge of days only says how many days, on the receipt too.
create or replace function public_receipt(p_code text)
returns table (unit_name text, number integer, suffix text, reference text, amount_cents bigint, paid_at timestamptz, payer_initials text, note text,
               canceled_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
    select u.name, r.number, r.suffix,
           case when c.type = 'MONTHLY' and c.reference_month is not null
                then m.name || ' · ' || (array['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'])[extract(month from c.reference_month)::int]
                     || '/' || extract(year from c.reference_month)::int
                     || case when c.full_months = 0 then ' · ' || c.prorated_days || case when c.prorated_days = 1 then ' dia' else ' dias' end else '' end
                else coalesce(c.description, '') end,
           coalesce(r.amount_cents, p.amount_cents), p.paid_at,
           upper(left(w[1], 1)) || '.' || case when cardinality(w) > 1 then ' ' || upper(left(w[cardinality(w)], 1)) || '.' else '' end,
           r.note, f.refunded_at
    from receipt r
    join payment p on p.id = r.payment_id
    join charge c on c.id = p.charge_id
    join unit u on u.id = r.unit_id
    join student s on s.id = c.student_id
    left join enrollment_modality em on em.id = c.enrollment_modality_id
    left join modality m on m.id = em.modality_id
    left join guardian g on g.id = c.payer_guardian_id
    left join payment_refund f on f.canceled_receipt_id = r.id
    cross join lateral regexp_split_to_array(btrim(coalesce(g.name, s.name)), '\s+') w
    where r.code = p_code
$$;

create or replace function receipt_pdf_data(p_code text)
returns table (organization_id uuid, logo text, unit_name text, cnpj text, address text, timezone text, number integer, code text, amount_cents bigint,
               method text, paid_at timestamptz, student_name text, payer_name text, payer_cpf text, reference text, suffix text, note text,
               canceled_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
    select r.organization_id, o.logo_url, u.name, u.cnpj, u.address, u.timezone, r.number, r.code, coalesce(r.amount_cents, p.amount_cents),
           p.method, p.paid_at, s.name, coalesce(g.name, s.name), coalesce(g.cpf, s.cpf),
           case when c.type = 'MONTHLY' and c.reference_month is not null
                then m.name || ' · ' || (array['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'])[extract(month from c.reference_month)::int]
                     || '/' || extract(year from c.reference_month)::int
                     || case when c.full_months = 0 then ' · ' || c.prorated_days || case when c.prorated_days = 1 then ' dia' else ' dias' end else '' end
                else coalesce(c.description, '') end,
           r.suffix, r.note, f.refunded_at
    from receipt r
    join organization o on o.id = r.organization_id
    join payment p on p.id = r.payment_id
    join charge c on c.id = p.charge_id
    join unit u on u.id = r.unit_id
    join student s on s.id = c.student_id
    left join enrollment_modality em on em.id = c.enrollment_modality_id
    left join modality m on m.id = em.modality_id
    left join guardian g on g.id = c.payer_guardian_id
    left join payment_refund f on f.canceled_receipt_id = r.id
    where r.code = p_code
$$;

alter table charge force row level security;
alter table enrollment_modality force row level security;
alter table enrollment force row level security;
alter table unit_settings force row level security;
alter table unit force row level security;
