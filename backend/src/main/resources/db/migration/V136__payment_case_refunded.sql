-- Issue 1173 (RN-PAG-14, RN-PAG-19): how much of a payment case the provider has already given back. A refund consumes the money that settled nothing (open cases, and
-- the ones management marked as refunded before the notice) before it touches the charges that payment settled.
-- No new table, policy or grant: payment_duplicate already has forced RLS (V81), and the runtime role has UPDATE and no DELETE on it.
-- Revert (manual): alter table payment_duplicate drop column refunded_cents (its check goes along).
alter table payment_duplicate
    add column refunded_cents bigint not null default 0,
    add constraint payment_duplicate_refunded_check check (refunded_cents between 0 and amount_cents);

-- Cases closed by the system as refunded were given back in full. Forced RLS would hide every row from an owner without BYPASSRLS (as in V127), so it is lifted here.
alter table payment_duplicate no force row level security;
update payment_duplicate set refunded_cents = amount_cents where status = 'REFUNDED' and resolved_by_account_id is null;
alter table payment_duplicate force row level security;
