-- Issue 800 (RF-PNL-13): the Platform Panel lists the suggestions of all organizations and changes their status.
-- The runtime role may update only status and updated_at (never body, account or organization); delete stays denied (V107).
-- The organization name is read across organizations only through a function (as V97), because organization has RLS.
-- Revert (manual): revoke update on suggestion from <runtime role>; drop function platform_suggestion_rows(text, text, integer, integer).
create function platform_suggestion_rows(p_status text, p_area text, p_limit integer, p_offset integer)
returns table (id uuid, organization_id uuid, organization_name text, area text, body text, status text, created_at timestamptz, total bigint)
language sql stable security definer set search_path = public, pg_temp
as $$
    select s.id, s.organization_id, o.name, s.area, s.body, s.status, s.created_at, count(*) over ()
    from suggestion s join organization o on o.id = s.organization_id
    where (p_status is null or s.status = p_status) and (p_area is null or s.area = p_area)
    order by s.created_at desc, s.id desc
    limit p_limit offset p_offset
$$;

do $$
declare grantee_name text;
begin
    revoke all on function platform_suggestion_rows(text, text, integer, integer) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'platform_staff' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function platform_suggestion_rows(text, text, integer, integer) to %I', grantee_name);
        execute format('grant update (status, updated_at) on suggestion to %I', grantee_name);
    end loop;
end $$;
