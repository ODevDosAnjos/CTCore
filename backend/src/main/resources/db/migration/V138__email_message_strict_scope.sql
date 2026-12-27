-- Issue 1196 (RN-ORG-02): email_message only shows an organization's row inside its context; V122 showed everything when the context was empty.
-- Rows without organization (account and platform e-mails) stay visible. Whatever goes through every organization (retry, cleanup, queue gauge,
-- bounce and opening, that only bring the id) uses the functions below, which return id, organization and counts, never an address or a text.
-- Revert (manual): drop function email_message_organization(uuid), email_messages_due(timestamptz, integer), email_queue_pending(),
-- purge_email_messages(timestamptz, timestamptz); drop policy owner_functions on email_message; restore organization_scope with the text in V122.
drop policy organization_scope on email_message;
create policy organization_scope on email_message
    using (organization_id is null or organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id is null or organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
-- The functions (and platform_health, V96) run as the owner, and FORCE also binds an owner without BYPASSRLS: without this they would answer zero.
create policy owner_functions on email_message to current_user using (true) with check (true);

create function email_message_organization(p_id uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp
as $$
    select organization_id from email_message where id = p_id
$$;

create function email_messages_due(p_now timestamptz, p_limit integer) returns table (id uuid, organization_id uuid)
language sql stable security definer set search_path = public, pg_temp
as $$
    select m.id, m.organization_id from email_message m
    where m.status = 'PENDING' and m.next_attempt_at <= p_now
    order by m.next_attempt_at limit p_limit
$$;

create function email_queue_pending() returns bigint
language sql stable security definer set search_path = public, pg_temp
as $$
    select count(*) from email_message where status = 'PENDING'
$$;

create function purge_email_messages(p_account timestamptz, p_organization timestamptz) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp
as $$
declare removed integer;
begin
    delete from email_message
    where status <> 'PENDING' and created_at < case when organization_id is null then p_account else p_organization end;
    get diagnostics removed = row_count;
    return removed;
end $$;

do $$
declare grantee_name text; signature text;
begin
    foreach signature in array array['email_message_organization(uuid)', 'email_messages_due(timestamptz, integer)', 'email_queue_pending()',
            'purge_email_messages(timestamptz, timestamptz)'] loop
        execute format('revoke all on function %s from public', signature);
        for grantee_name in select distinct grantee from information_schema.role_table_grants
            where table_schema = 'public' and table_name = 'email_message' and privilege_type = 'SELECT'
              and grantee <> current_user and grantee <> 'PUBLIC' loop
            execute format('grant execute on function %s to %I', signature, grantee_name);
        end loop;
    end loop;
end $$;
