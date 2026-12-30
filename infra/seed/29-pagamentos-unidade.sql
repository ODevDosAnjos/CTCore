-- Conta de recebimento (RF-PAG-01, issues 97, 1006 e 1268): a academia 1 tem uma conta só, conectada (referência fictícia) e em uso.
-- "on conflict do nothing" deixa o seed repetível.
insert into payment_account (id, organization_id, nickname, reference, lost_reason, status_at, is_default)
select md5('ctcore-seed-payment-account-1')::uuid, id, 'Mercado Pago', 'seed-conta-1', null, timestamptz '2026-10-01T12:00:00Z', true
from organization where id = md5('ctcore-seed-org-1')::uuid
on conflict do nothing;
