-- Checkout Pro (issue 1005): o pagamento recusado da tentativa antiga do seed 28. Encerrado de propósito (o simulador é em memória).
-- "on conflict do nothing" deixa o seed repetível.
insert into provider_payment (provider_payment_id, reference, organization_id, unit_id, method, status, amount_cents)
select 'seed-attempt-1', id, organization_id, unit_id, 'PIX', 'REFUSED', amount_cents
from payment_attempt where id = md5('ctcore-seed-payment-attempt-1')::uuid
on conflict do nothing;
