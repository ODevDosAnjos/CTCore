-- RF-LGP-04 (RN-LGP-06, issue 120): marks a student whose personal data was irreversibly replaced. Students are never deleted (RN-ALU-08); the update is all the runtime role needs.
-- Revert (manual, the anonymized data cannot come back): alter table student drop column anonymized_at;
alter table student add column anonymized_at timestamptz;
