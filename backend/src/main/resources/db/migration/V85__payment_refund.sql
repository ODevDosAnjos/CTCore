-- RF-PAG-08 (issue 104, RN-PAG-14/15/16): total or partial refund of a confirmed payment, and the card dispute that the bank decides.
-- payment_refund is insert-only (no UPDATE, no DELETE for the runtime role). A canceled receipt is derived (a payment_refund points to it, D3): receipt stays
-- insert-only; a partial refund inserts a new receipt with the same number and the next suffix (A, B, ...), the net amount and a note.
-- payment gets back only UPDATE (status), so a total refund or a chargeback marks it REFUNDED and frees payment_one_confirmed.
-- Revert (manual, loses the refunds and the suffixed receipts): drop view payment_latest_receipt; drop table payment_refund; delete from receipt where suffix <> '';
-- alter table receipt drop constraint receipt_unit_number_suffix, drop constraint receipt_organization_id_id_key, drop column suffix, drop column amount_cents,
-- drop column note, add unique (payment_id), add unique (unit_id, number); revoke update (status) on payment from the runtime role; recreate public_receipt (V39)
-- and receipt_pdf_data (V41); restore payment_attempt_status_check and payment_alert_kind_check (V81) and notification_type_check (V81) without the new values.
alter table receipt
    add column suffix text not null default '' check (suffix ~ '^[A-Z]?$'),
    add column amount_cents bigint check (amount_cents is null or amount_cents >= 0),
    add column note text check (note is null or char_length(note) <= 200);
alter table receipt drop constraint receipt_payment_id_key;
alter table receipt drop constraint receipt_unit_id_number_key;
alter table receipt add constraint receipt_unit_number_suffix unique (unit_id, number, suffix);
alter table receipt add constraint receipt_organization_id_id_key unique (organization_id, id);

create table payment_refund (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    payment_id uuid not null,
    charge_id uuid not null,
    unit_id uuid not null,
    amount_cents bigint not null check (amount_cents > 0),
    kind text not null check (kind in ('TOTAL', 'PARTIAL')),
    origin text not null check (origin in ('MANAGEMENT', 'CHARGEBACK')),
    reason_code text,
    reason text check (reason is null or char_length(reason) <= 200),
    refunded_by_account_id uuid references account(id),
    refunded_at timestamptz not null,
    canceled_receipt_id uuid not null unique,
    new_receipt_id uuid,
    unique (organization_id, id),
    check ((kind = 'PARTIAL') = (new_receipt_id is not null)),
    check (origin = 'CHARGEBACK' or reason_code is not null),
    foreign key (organization_id, payment_id) references payment(organization_id, id),
    foreign key (organization_id, charge_id) references charge(organization_id, id),
    foreign key (organization_id, unit_id) references unit(organization_id, id),
    foreign key (organization_id, canceled_receipt_id) references receipt(organization_id, id),
    foreign key (organization_id, new_receipt_id) references receipt(organization_id, id)
);
create index payment_refund_by_payment on payment_refund (payment_id);
create index payment_refund_by_charge on payment_refund (organization_id, charge_id);

alter table payment_refund enable row level security;
alter table payment_refund force row level security;
create policy organization_scope on payment_refund
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- Same technique as V39/V81: take DELETE and UPDATE on payment_refund back from every grantee other than the owner; give back UPDATE of payment.status only.
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'payment_refund' and privilege_type in ('DELETE', 'UPDATE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete, update on payment_refund from %I', grantee_name);
    end loop;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'payment' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant update (status) on payment to %I', grantee_name);
    end loop;
end $$;

-- The receipt in force of each payment: the one with the highest suffix ('' < 'A' < 'B'). canceled: a refund canceled it (total refund or chargeback).
-- security_invoker: the reader's RLS applies, as on the tables.
create view payment_latest_receipt with (security_invoker = true) as
select distinct on (r.payment_id) r.organization_id, r.payment_id, r.id as receipt_id, r.number, r.suffix, r.code, r.amount_cents, r.note, r.created_at,
       exists (select 1 from payment_refund f where f.canceled_receipt_id = r.id) as canceled
from receipt r
order by r.payment_id, r.suffix desc;

-- The return type changes (suffix, note, cancellation), so drop and create. Same owner rights and same exposure as V39 and V41.
drop function public_receipt(text);
create function public_receipt(p_code text)
returns table (unit_name text, number integer, suffix text, reference text, amount_cents bigint, paid_at timestamptz, payer_initials text, note text,
               canceled_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
    select u.name, r.number, r.suffix,
           case when c.type = 'MONTHLY' and c.reference_month is not null
                then m.name || ' · ' || (array['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'])[extract(month from c.reference_month)::int]
                     || '/' || extract(year from c.reference_month)::int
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

drop function receipt_pdf_data(text);
create function receipt_pdf_data(p_code text)
returns table (organization_id uuid, logo text, unit_name text, cnpj text, address text, timezone text, number integer, code text, amount_cents bigint,
               fee_passed_cents bigint, method text, paid_at timestamptz, student_name text, payer_name text, payer_cpf text, reference text, suffix text, note text,
               canceled_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
    select r.organization_id, o.logo_url, u.name, u.cnpj, u.address, u.timezone, r.number, r.code, coalesce(r.amount_cents, p.amount_cents), p.fee_passed_cents,
           p.method, p.paid_at, s.name, coalesce(g.name, s.name), coalesce(g.cpf, s.cpf),
           case when c.type = 'MONTHLY' and c.reference_month is not null
                then m.name || ' · ' || (array['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'])[extract(month from c.reference_month)::int]
                     || '/' || extract(year from c.reference_month)::int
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

-- RN-PAG-16: the bank decided the dispute for the payer (CHARGED_BACK); the dispute opens a DISPUTE alert and notifies the unit managers.
alter table payment_attempt drop constraint payment_attempt_status_check;
alter table payment_attempt add constraint payment_attempt_status_check
    check (status in ('CREATED', 'APPROVED', 'REFUSED', 'EXPIRED', 'REFUNDED', 'DISPUTED', 'CHARGED_BACK'));
alter table payment_alert drop constraint payment_alert_kind_check;
alter table payment_alert add constraint payment_alert_kind_check check (kind in ('DIVERGENCE', 'WEBHOOK_FAILURE', 'DISPUTE'));

alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED'));
