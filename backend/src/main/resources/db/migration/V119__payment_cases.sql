-- Issue 922 (RN-PAG-19): payment_duplicate also holds the approved payment that did not settle the charge (kind UNMATCHED), and records how a case was closed.
-- Revert (manual): drop index payment_case_unmatched_open; drop columns kind, resolved_at, resolved_by_account_id; restore the status check without 'SETTLED'
-- and notification_type_check with the list in V103.
alter table payment_duplicate
    add column kind text not null default 'DUPLICATE' check (kind in ('DUPLICATE', 'UNMATCHED')),
    add column resolved_at timestamptz,
    add column resolved_by_account_id uuid references account(id);
alter table payment_duplicate drop constraint payment_duplicate_status_check;
alter table payment_duplicate add constraint payment_duplicate_status_check check (status in ('OPEN', 'REFUNDED', 'CREDITED', 'SETTLED'));
-- Charges.heldByPayment: an open unmatched case keeps the charge out of "overdue".
create index payment_case_unmatched_open on payment_duplicate (charge_id) where kind = 'UNMATCHED' and status = 'OPEN';

alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED',
        'SUBSCRIPTION_INVOICE_DUE', 'SUBSCRIPTION_STATUS_CHANGE', 'SUBSCRIPTION_COURTESY_ENDING', 'SUBSCRIPTION_PRICE_CHANGE', 'DATA_DELETION_REQUEST',
        'PLATFORM_NOTICE', 'PAYMENT_DUPLICATE', 'PAYMENT_UNMATCHED'));
