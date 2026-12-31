-- Issue 1275 (RN-INA-01, 03, 12): blocking for overdue becomes a function the academy turns on (organization_function, off without a row). Nobody is blocked
-- by surprise: block_starts_on is the first day the academy may block (set when turned on, when the deadline changes and when it comes back from a stop),
-- charge.block_not_before holds one charge whose warning went out late, and each warning remembers the date it announced. unpaid_alert_at keeps the bell of
-- "2 monthly charges unpaid" from ringing again (the notification rows are purged after 30 days, so they are no memory). No data is loaded.
-- Revert (manual): recreate charge_reminder_once (V43 text); alter table charge_reminder drop column block_on; alter table charge drop column
-- block_not_before; alter table organization_settings drop column block_starts_on; alter table enrollment_modality drop column unpaid_alert_at; restore the
-- V145 list of notification_type_check.
alter table organization_settings add column block_starts_on date;
alter table charge add column block_not_before date;
alter table charge_reminder add column block_on date;
alter table enrollment_modality add column unpaid_alert_at timestamptz;

-- One warning per announced date, not one per charge: a new date gets a new warning.
drop index charge_reminder_once;
create unique index charge_reminder_once on charge_reminder (charge_id, kind, coalesce(offset_days, 0), coalesce(block_on, date '1970-01-01'), channel)
    where kind <> 'MANUAL';

alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED',
        'SUBSCRIPTION_INVOICE_DUE', 'SUBSCRIPTION_STATUS_CHANGE', 'SUBSCRIPTION_COURTESY_ENDING', 'SUBSCRIPTION_PRICE_CHANGE', 'DATA_DELETION_REQUEST',
        'PLATFORM_NOTICE', 'PAYMENT_DUPLICATE', 'PAYMENT_UNMATCHED', 'MODALITY_REACTIVATED', 'SUBSCRIPTION_PRICE_CANCELED', 'TRIAL_REQUEST',
        'CLASS_WITHOUT_TEACHER', 'TWO_UNPAID_MONTHS'));
