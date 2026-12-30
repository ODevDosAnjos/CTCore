-- RNF-12, RNF-63 (issue 1279): one row per batch request (group one-off charges and group payments), so sending it again never creates or pays twice. It holds only
-- ids, the hash of the body and the counts of the result: no personal data and no free text. The runtime role has no DELETE; UPDATE stays to store the result.
-- Revert (manual, no data to lose outside this object): drop table batch_request;
create table batch_request (
    organization_id uuid not null references organization(id),
    id uuid not null,
    action text not null check (action in ('ONE_OFF_CHARGES', 'PAYMENTS')),
    body_hash text not null,
    created_by_account_id uuid not null references account(id),
    result jsonb,
    created_at timestamptz not null default now(),
    primary key (organization_id, id)
);

alter table batch_request enable row level security;
alter table batch_request force row level security;
create policy organization_scope on batch_request
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- Same technique as V39: take DELETE back from every grantee other than the owner.
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'batch_request' and privilege_type = 'DELETE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete on batch_request from %I', grantee_name);
    end loop;
end $$;
