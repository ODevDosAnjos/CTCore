-- Pagamento online (RN-PAG, #96): uma tentativa recusada antiga sobre a cobrança em aberto do aluno 1 (18-cobrancas.sql). Recusada e antiga de
-- propósito: a conciliação não a consulta (o simulador é em memória e não a conheceria). "on conflict do nothing" deixa o seed repetível.
insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, status, created_at, resolved_at, pix_code, expires_at)
select md5('ctcore-seed-payment-attempt-1')::uuid, c.organization_id, c.unit_id, 'PIX', c.amount_cents, 'seed-attempt-1', 'REFUSED',
       timestamptz '2026-10-02T15:00:00Z', timestamptz '2026-10-02T15:01:00Z', 'SIMULADOR-PIX-seed-attempt-1', timestamptz '2026-10-02T15:30:00Z'
from charge c where c.id = md5('ctcore-seed-charge-2')::uuid
on conflict do nothing;

insert into payment_attempt_charge (organization_id, attempt_id, charge_id, amount_cents)
select a.organization_id, a.id, md5('ctcore-seed-charge-2')::uuid, a.amount_cents
from payment_attempt a where a.id = md5('ctcore-seed-payment-attempt-1')::uuid
on conflict do nothing;
