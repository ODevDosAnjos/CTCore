-- RF-PAG-01 (issue 97, RN-PAG-01/02/04a/17/17a/18): payment connection state, online method switches and the Pix-key fallback switch, per unit.
-- State is derived: payment_account_reference filled = connected; else payment_lost_reason; else never connected. The reference is never exposed.
-- Revert (manual): alter table unit_settings drop constraint unit_settings_online_methods_check, drop column payment_lost_reason, drop column payment_status_at, drop column payment_connected_by,
-- drop column online_pix_enabled, drop column online_credit_card_enabled, drop column online_debit_card_enabled, drop column online_bank_slip_enabled,
-- drop column online_automatic_debit_enabled, drop column pix_key_fallback_enabled.
alter table unit_settings
    add column payment_lost_reason text check (payment_lost_reason in ('DISCONNECTED', 'TOKEN_EXPIRED')),
    add column payment_status_at timestamptz,
    add column payment_connected_by text,
    add column online_pix_enabled boolean not null default true,
    add column online_credit_card_enabled boolean not null default true,
    add column online_debit_card_enabled boolean not null default true,
    add column online_bank_slip_enabled boolean not null default true,
    add column online_automatic_debit_enabled boolean not null default true,
    add column pix_key_fallback_enabled boolean not null default true;

alter table unit_settings add constraint unit_settings_online_methods_check check (
    online_pix_enabled or online_credit_card_enabled or online_debit_card_enabled or online_bank_slip_enabled or online_automatic_debit_enabled);

-- Connected units already in the database get a connection date.
update unit_settings set payment_status_at = now() where payment_account_reference is not null;
