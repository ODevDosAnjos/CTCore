-- Issue 1274 (RN-ORG-18): the functions each academy turns on and off. Without a row the initial value written in the code (AcademyFunction) wins, so there
-- is nothing to backfill, neither for new academies nor for new functions. The layer above stays platform_feature and organization_feature (RN-PNL-07).
-- Revert (manual): drop table organization_function;
create table organization_function (
    organization_id uuid not null references organization(id),
    function_key text not null check (function_key ~ '^[a-z][a-z0-9-]{0,63}$'),
    enabled boolean not null,
    updated_at timestamptz not null,
    primary key (organization_id, function_key)
);

alter table organization_function enable row level security;
alter table organization_function force row level security;
create policy organization_scope on organization_function
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- Turning off is a value, never a deleted row.
do $$
declare g record;
begin
    for g in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'organization_function' and privilege_type = 'DELETE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete on organization_function from %I', g.grantee);
    end loop;
end $$;
