-- RF-MAT-06: quick registration creates students without an address (D1) and keeps the guardian typed in the grid as a provisional pair (D3).
-- Revert: `set not null` on the six address columns only works while no student without address exists; fix forward with a new migration.
alter table student
    alter column postal_code drop not null,
    alter column street drop not null,
    alter column number drop not null,
    alter column district drop not null,
    alter column city drop not null,
    alter column state drop not null,
    add column pending_guardian_name text,
    add column pending_guardian_phone text,
    add constraint student_pending_guardian_both check ((pending_guardian_name is null) = (pending_guardian_phone is null));
