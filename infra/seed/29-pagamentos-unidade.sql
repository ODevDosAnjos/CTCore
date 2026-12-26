-- Contas de recebimento (RF-PAG-01, issues 97 e 1006): Barra conectada (referência fictícia, conta padrão da organização) e Tijuca com acesso expirado.
-- Cada "update" só mexe em quem ainda não escolheu conta, então o seed é repetível.
insert into payment_account (id, organization_id, nickname, reference, lost_reason, status_at, is_default)
select md5('ctcore-seed-payment-account-barra')::uuid, organization_id, 'Barra', 'seed-conta-barra', null, timestamptz '2026-10-01T12:00:00Z', true
from unit where short_name = 'mare-alta-barra'
on conflict do nothing;

insert into payment_account (id, organization_id, nickname, reference, lost_reason, status_at)
select md5('ctcore-seed-payment-account-tijuca')::uuid, organization_id, 'Tijuca', null, 'TOKEN_EXPIRED', timestamptz '2026-10-05T12:00:00Z'
from unit where short_name = 'mare-alta-tijuca'
on conflict do nothing;

update unit_settings s set payment_account_id = a.id
from unit u, payment_account a
where u.id = s.unit_id and a.organization_id = s.organization_id and s.payment_account_id is null and not s.payment_online_disabled
  and ((u.short_name = 'mare-alta-barra' and a.id = md5('ctcore-seed-payment-account-barra')::uuid)
    or (u.short_name = 'mare-alta-tijuca' and a.id = md5('ctcore-seed-payment-account-tijuca')::uuid));
