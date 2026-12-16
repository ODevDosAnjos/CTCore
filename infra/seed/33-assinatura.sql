-- Assinatura da plataforma (issue 127): as organizações de exemplo com assinatura ativa e a fatura do ciclo corrente paga (valores fictícios, em centavos).
-- Idempotente: on conflict do nothing. Organização n = md5('ctcore-seed-org-' || n)::uuid.
insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, activated_at, status_changed_at)
select md5('ctcore-seed-org-' || o.n)::uuid, 'ACTIVE', date '2026-12-01', date '2027-01-01', 1, timestamptz '2026-12-01T12:00:00Z', timestamptz '2026-12-01T12:00:00Z'
from (values (1), (2)) as o(n)
where exists (select 1 from organization where id = md5('ctcore-seed-org-' || o.n)::uuid)
on conflict do nothing;

insert into subscription_invoice (organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, discount_cents, total_cents, status, paid_at,
    payment_method)
select s.organization_id, s.cycle_start, s.cycle_end, date '2026-12-11', 15000, 0, 5000, 0, 0, 15000, 'PAID', timestamptz '2026-12-02T12:00:00Z', 'PIX'
from subscription s
where s.organization_id in (md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-org-2')::uuid)
on conflict do nothing;

-- Dados de cobranca (issue 128): e-mail das faturas e titular ficticios, so onde ainda estao vazios (idempotente).
update organization set billing_email = 'faturas-' || substr(id::text, 1, 8) || '@exemplo.test'
where id in (md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-org-2')::uuid) and billing_email is null;
