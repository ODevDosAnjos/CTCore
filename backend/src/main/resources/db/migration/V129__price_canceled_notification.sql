-- Issue 140 (D3): notification of a scheduled price canceled before it starts.
-- Revert (manual): recreate notification_type_check with the list in V123.
alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED',
        'SUBSCRIPTION_INVOICE_DUE', 'SUBSCRIPTION_STATUS_CHANGE', 'SUBSCRIPTION_COURTESY_ENDING', 'SUBSCRIPTION_PRICE_CHANGE', 'DATA_DELETION_REQUEST',
        'PLATFORM_NOTICE', 'PAYMENT_DUPLICATE', 'PAYMENT_UNMATCHED', 'MODALITY_REACTIVATED', 'SUBSCRIPTION_PRICE_CANCELED'));
