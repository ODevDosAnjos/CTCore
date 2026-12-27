-- RF-CPG-01 (RN-CPG-01 a 06, #792): accounts payable of a unit. "Overdue" is never stored (derived on read from due_on and the unit date); an account is never deleted.
-- A chain of monthly accounts shares recurrence_id; source_payable_id points to the previous one and its unique index lets each account have one successor only.
-- Revert (manual): drop table payable;
create table payable (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    unit_id uuid not null,
    description text not null check (char_length(description) between 3 and 120),
    category text not null check (category in ('RENT', 'ENERGY', 'WATER', 'INTERNET_PHONE', 'PROPERTY_TAX', 'TEACHER_PAY', 'MATERIAL_EQUIPMENT', 'CLEANING_MAINTENANCE', 'OTHER')),
    category_text text check (char_length(category_text) between 3 and 60),
    teacher_id uuid,
    amount_cents bigint check (amount_cents between 1 and 100000000),
    reference_amount_cents bigint check (reference_amount_cents between 1 and 100000000),
    due_on date not null,
    due_day smallint not null check (due_day between 1 and 31),
    kind text not null check (kind in ('FIXED', 'VARIABLE', 'ONE_TIME')),
    observation text check (char_length(observation) <= 500),
    status text not null default 'PAYABLE' check (status in ('PAYABLE', 'PAID', 'CANCELED')),
    recurrence_id uuid,
    recurrence_active boolean not null default false,
    source_payable_id uuid,
    paid_on date,
    payment_method text check (payment_method in ('PIX', 'TRANSFER', 'CASH', 'CARD', 'BOLETO', 'OTHER')),
    receipt_file_key text,
    paid_by_account_id uuid references account(id),
    paid_at timestamptz,
    cancel_reason text,
    cancel_reason_text text,
    canceled_by_account_id uuid references account(id),
    canceled_at timestamptz,
    created_by_account_id uuid references account(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (organization_id, id),
    foreign key (organization_id, unit_id) references unit(organization_id, id),
    foreign key (organization_id, teacher_id) references teacher(organization_id, id),
    check ((category = 'OTHER') = (category_text is not null)),
    check ((category = 'TEACHER_PAY') = (teacher_id is not null)),
    check (kind = 'VARIABLE' or amount_cents is not null),
    check ((kind = 'ONE_TIME') = (recurrence_id is null)),
    check (status <> 'PAID' or (paid_on is not null and payment_method is not null and amount_cents is not null and paid_by_account_id is not null)),
    check (status <> 'CANCELED' or cancel_reason is not null),
    check (cancel_reason is null or (cancel_reason = 'OTHER') = (cancel_reason_text is not null))
);
create unique index payable_successor on payable (source_payable_id) where source_payable_id is not null;
create index payable_unit_due on payable (organization_id, unit_id, due_on);
create index payable_chain on payable (recurrence_id, due_on desc);

alter table payable enable row level security;
alter table payable force row level security;
create policy organization_scope on payable
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- Same technique as V92: take DELETE back from every grantee other than the owner.
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'payable' and privilege_type = 'DELETE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete on payable from %I', grantee_name);
    end loop;
end $$;
