-- Conexão de pagamentos da unidade (RF-PAG-01, issue 97): Tijuca com token expirado e Barra conectada (referência fictícia).
-- Cada "update" só mexe em quem ainda não tem situação, então o seed é repetível.
update unit_settings s set payment_lost_reason = 'TOKEN_EXPIRED', payment_status_at = timestamptz '2026-10-05T12:00:00Z'
from unit u
where u.id = s.unit_id and u.short_name = 'mare-alta-tijuca' and s.payment_account_reference is null and s.payment_lost_reason is null;

update unit_settings s set payment_account_reference = 'seed-conta-barra', payment_status_at = timestamptz '2026-10-01T12:00:00Z'
from unit u
where u.id = s.unit_id and u.short_name = 'mare-alta-barra' and s.payment_account_reference is null and s.payment_lost_reason is null;
