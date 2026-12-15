-- RF-LGP-02 (RN-LGP-05, #118): a request to delete one account's student data in one organization. It only records the request and its 15-day deadline;
-- anonymizing is a later item (#120). No personal data here, only ids. The runtime role has no DELETE.
-- Revert (manual): drop table account_deletion_request; and restore notification_type_check (list in V85) without 'DATA_DELETION_REQUEST'.
create table account_deletion_request (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    account_id uuid not null references account(id),
    status text not null default 'OPEN' check (status in ('OPEN', 'DONE')),
    requested_at timestamptz not null default now(),
    due_at timestamptz not null,
    done_at timestamptz,
    ip text,
    unique (organization_id, id),
    check (due_at > requested_at),
    check ((status = 'DONE') = (done_at is not null))
);
-- Race guard (R5): two simultaneous requests of the same account leave a single open row per organization.
create unique index account_deletion_request_open on account_deletion_request (organization_id, account_id) where status = 'OPEN';
create index account_deletion_request_list on account_deletion_request (organization_id, status, due_at);

alter table account_deletion_request enable row level security;
alter table account_deletion_request force row level security;
create policy organization_scope on account_deletion_request
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- Same technique as V33: take DELETE back from every grantee other than the owner.
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'account_deletion_request' and privilege_type = 'DELETE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete on account_deletion_request from %I', grantee_name);
    end loop;
end $$;

alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED',
        'DATA_DELETION_REQUEST'));
