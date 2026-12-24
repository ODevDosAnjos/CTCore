-- RN-PAG-05 (issue 919, decision 49): the student pays the charge amount in every method; the method fee stays with the gym.
-- Revert (manual, the dropped values are lost): add column payment.fee_passed_cents and payment_attempt.fee_cents (bigint not null default 0), add the nine
-- unit_settings.*_fee_cents (bigint not null default 0 check >= 0) and recreate receipt_pdf_data (V85).
drop function receipt_pdf_data(text);
create function receipt_pdf_data(p_code text)
returns table (organization_id uuid, logo text, unit_name text, cnpj text, address text, timezone text, number integer, code text, amount_cents bigint,
               method text, paid_at timestamptz, student_name text, payer_name text, payer_cpf text, reference text, suffix text, note text,
               canceled_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
    select r.organization_id, o.logo_url, u.name, u.cnpj, u.address, u.timezone, r.number, r.code, coalesce(r.amount_cents, p.amount_cents),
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

alter table payment drop column fee_passed_cents;
alter table payment_attempt drop column fee_cents;
alter table unit_settings
    drop column cash_fee_cents,
    drop column pix_fee_cents,
    drop column bank_slip_fee_cents,
    drop column credit_card_fee_cents,
    drop column debit_card_fee_cents,
    drop column automatic_debit_fee_cents,
    drop column manual_pix_fee_cents,
    drop column terminal_card_fee_cents,
    drop column transfer_fee_cents;
