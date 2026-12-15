-- RN-AUD-04, RN-LGP-08 (#113): 5-year audit retention and 30-day import file retention.
-- audit_log stays append-only: the runtime role loses DELETE/UPDATE, and the only way to remove rows is purge_expired_audit(), which the
-- trigger accepts only inside it (transaction-local setting) and only for rows of 5 years or more. TRUNCATE and UPDATE stay refused.
-- Revert (manual): drop function purge_expired_audit(uuid, timestamptz); drop table import_file; restore audit_log_append_only() from V5 and grant delete, update on audit_log to the runtime role.
create or replace function audit_log_append_only() returns trigger language plpgsql as $$
begin
    if tg_op = 'DELETE' and current_setting('ctcore.audit_purge', true) = 'on'
            and old.occurred_at <= now() - interval '5 years' then
        return old;
    end if;
    raise exception 'audit_log is append-only (%)', tg_op using errcode = 'insufficient_privilege';
end $$;

create function purge_expired_audit(p_org uuid, p_cutoff timestamptz) returns integer
language plpgsql security definer set search_path = public, pg_temp
as $$
declare removed integer;
begin
    if p_cutoff > now() - interval '5 years' then
        raise exception 'audit retention is 5 years' using errcode = 'insufficient_privilege';
    end if;
    perform set_config('ctcore.audit_purge', 'on', true);
    with gone as (delete from audit_log where organization_id = p_org and occurred_at <= p_cutoff returning 1)
        select count(*)::integer into removed from gone;
    perform set_config('ctcore.audit_purge', 'off', true);
    return removed;
end $$;
revoke all on function purge_expired_audit(uuid, timestamptz) from public;

do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'audit_log' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete, update on audit_log from %I', grantee_name);
        execute format('grant execute on function purge_expired_audit(uuid, timestamptz) to %I', grantee_name);
    end loop;
end $$;

-- RN-LGP-08: minimal registry of import files so the daily job has something to delete; sprint 17 adds the batch columns.
create table import_file (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    unit_id uuid,
    storage_name text not null check (btrim(storage_name) <> ''),
    created_at timestamptz not null default now(),
    foreign key (organization_id, unit_id) references unit(organization_id, id)
);
create index import_file_created on import_file (created_at);

alter table import_file enable row level security;
alter table import_file force row level security;
create policy organization_scope on import_file
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
