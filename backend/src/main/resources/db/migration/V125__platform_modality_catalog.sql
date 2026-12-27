-- Issue 139 (RF-PNL-05): the Platform Panel writes the modality catalog and its default graduation (V19 and V20 had left the runtime role read only) and
-- resolves the requests for new modalities. organization_modality and modality_request have RLS: the panel reads and closes across organizations only through
-- these functions, which return no person data (RN-PNL-01).
-- Revert (manual): drop the three functions; revoke insert on modality and insert, delete on modality_default_level from the runtime role.
create function platform_modality_usage()
returns table (modality_id uuid, organizations bigint)
language sql stable security definer set search_path = public, pg_temp
as $$
    select modality_id, count(*) from organization_modality where active group by modality_id
$$;

create function platform_modality_requests()
returns table (id uuid, name text, note text, organization_id uuid, organization_name text, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
    select r.id, r.name, r.note, o.id, o.name, r.created_at
    from modality_request r join organization o on o.id = r.organization_id
    where r.status = 'OPEN'
$$;

create function platform_close_modality_requests(p_ids uuid[], p_status text)
returns table (id uuid)
language sql security definer set search_path = public, pg_temp
as $$
    update modality_request r set status = p_status where r.id = any (p_ids) and r.status = 'OPEN' returning r.id
$$;

do $$
declare grantee_name text;
begin
    execute 'revoke all on function platform_modality_usage() from public';
    execute 'revoke all on function platform_modality_requests() from public';
    execute 'revoke all on function platform_close_modality_requests(uuid[], text) from public';
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'modality' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant insert on modality to %I', grantee_name);
        execute format('grant insert, delete on modality_default_level to %I', grantee_name);
        execute format('grant execute on function platform_modality_usage() to %I', grantee_name);
        execute format('grant execute on function platform_modality_requests() to %I', grantee_name);
        execute format('grant execute on function platform_close_modality_requests(uuid[], text) to %I', grantee_name);
    end loop;
end $$;
