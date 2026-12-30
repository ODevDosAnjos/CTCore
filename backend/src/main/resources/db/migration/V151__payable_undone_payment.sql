-- Issue 1278 (RN-CPG-07): a payment undone in accounts payable. The account row keeps only the payment in force; undoing copies it here in the same
-- transaction and clears it there. Rows are only inserted. No unit_id: the reach always comes from the account, whose unit TeacherPay may change.
-- Revert (manual): drop table payable_undone_payment;
create table payable_undone_payment (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization(id),
    payable_id uuid not null,
    amount_cents bigint not null check (amount_cents between 1 and 100000000),
    paid_on date not null,
    payment_method text not null check (payment_method in ('PIX', 'TRANSFER', 'CASH', 'CARD', 'BOLETO', 'OTHER')),
    receipt_file_key text,
    paid_by_account_id uuid not null references account(id),
    paid_at timestamptz,
    reason text not null check (reason in ('PAID_WRONG_ACCOUNT', 'PAID_WRONG_VALUE', 'PAID_WRONG_DATE_OR_METHOD', 'OTHER')),
    reason_text text,
    undone_by_account_id uuid not null references account(id),
    undone_at timestamptz not null,
    foreign key (organization_id, payable_id) references payable(organization_id, id),
    check ((reason = 'OTHER') = (reason_text is not null))
);
create index payable_undone_payment_payable on payable_undone_payment (organization_id, payable_id, undone_at desc);

alter table payable_undone_payment enable row level security;
alter table payable_undone_payment force row level security;
create policy organization_scope on payable_undone_payment
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- What was undone is never changed or deleted by the application.
do $$
declare g record;
begin
    for g in select distinct grantee, privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'payable_undone_payment' and privilege_type in ('UPDATE', 'DELETE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke %s on payable_undone_payment from %I', g.privilege_type, g.grantee);
    end loop;
end $$;
