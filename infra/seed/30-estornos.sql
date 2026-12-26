-- Estorno parcial (RF-PAG-08, issue 104): R$ 50,00 devolvidos do pagamento em dinheiro da cobrança de outubro do aluno 1 (18-cobrancas.sql). O recibo
-- SEEDRECEIPT00001 fica cancelado e nasce o 1-A, de R$ 100,00, com a observação do estorno. "on conflict do nothing" deixa o seed repetível.
insert into receipt (id, organization_id, payment_id, unit_id, number, code, suffix, amount_cents, note)
select md5('ctcore-seed-receipt-1-a')::uuid, p.organization_id, p.id, p.unit_id, 1, 'SEEDRECEIPT0001A', 'A', p.amount_cents - 5000,
       'Estorno parcial de R$ 50,00 em 05/10/2026'
from payment p where p.id = md5('ctcore-seed-payment-1')::uuid
on conflict do nothing;

insert into payment_refund (id, organization_id, payment_id, charge_id, unit_id, amount_cents, kind, origin, reason_code, refunded_by_account_id, refunded_at,
                            canceled_receipt_id, new_receipt_id)
select md5('ctcore-seed-refund-1')::uuid, p.organization_id, p.id, p.charge_id, p.unit_id, 5000, 'PARTIAL', 'MANAGEMENT', 'STUDENT_REQUEST',
       md5('ctcore-seed-account-1')::uuid, timestamptz '2026-10-05T15:00:00Z', md5('ctcore-seed-receipt-1')::uuid, md5('ctcore-seed-receipt-1-a')::uuid
from payment p where p.id = md5('ctcore-seed-payment-1')::uuid
on conflict do nothing;
