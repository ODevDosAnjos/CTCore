-- RF-PAG-06 (issue 102, RN-RSP-02: "o recibo vai para quem pagou"): the account that started the online payment, so the receipt e-mail goes to it.
-- Nullable: attempts created before this migration have no account and fall back to the charge payer. RLS and grants of the table do not change.
-- Revert (manual): alter table payment_attempt drop column created_by_account_id.
alter table payment_attempt add column created_by_account_id uuid references account(id);
