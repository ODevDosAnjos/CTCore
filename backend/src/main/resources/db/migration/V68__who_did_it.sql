-- RNF-46: the person responsible is always the logged account. benefit.decided_by (a typed name) goes away; lessons and renegotiations record who did it.
-- Revert (manual, loses the new data): alter table benefit add column decided_by text not null default 'Direção' check (char_length(btrim(decided_by)) between 2 and 80);
--   alter table lesson drop column created_by_account_id; alter table charge drop column renegotiated_at, drop column renegotiated_by_account_id;
alter table benefit drop column decided_by;
alter table lesson add column created_by_account_id uuid references account(id);
alter table charge add column renegotiated_at timestamptz, add column renegotiated_by_account_id uuid references account(id);
