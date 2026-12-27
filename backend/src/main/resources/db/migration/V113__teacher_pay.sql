-- RN-PRO-10 (#926): how a teacher is paid. The monthly account is a payable chain; pay_recurrence_id stays after switching off, to resume the same chain.
-- Revert (manual): alter table teacher drop column pay_kind, drop column pay_amount_cents, drop column pay_due_day, drop column pay_unit_id, drop column pay_recurrence_id;
alter table teacher
    add column pay_kind text not null default 'NONE' check (pay_kind in ('NONE', 'FIXED', 'VARIABLE')),
    add column pay_amount_cents bigint check (pay_amount_cents between 1 and 100000000),
    add column pay_due_day smallint check (pay_due_day between 1 and 31),
    add column pay_unit_id uuid,
    add column pay_recurrence_id uuid unique,
    add foreign key (organization_id, pay_unit_id) references unit(organization_id, id),
    add check ((pay_kind = 'NONE') = (pay_unit_id is null)),
    add check ((pay_kind = 'NONE') = (pay_due_day is null)),
    add check ((pay_kind = 'FIXED') = (pay_amount_cents is not null));
