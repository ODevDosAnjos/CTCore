-- RN-ACE-31 (issue 1285): "Confiar neste computador por 7 dias". Só o SHA-256 do código do navegador é guardado; do aparelho, só o rótulo.
-- A confiança é da conta, como as duas etapas (V11): sem organização, com row-level security pelo escopo da conta.
-- Revert (manual): drop function purge_expired_trusted_computers(timestamptz); drop table account_trusted_computer;
create table account_trusted_computer (
    id           uuid primary key default gen_random_uuid(),
    account_id   uuid not null references account (id) on delete cascade,
    code_hash    text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
    device       text not null check (length(device) <= 120),
    created_at   timestamptz not null,
    expires_at   timestamptz not null,
    last_used_at timestamptz,
    check (expires_at > created_at)
);
create index account_trusted_computer_account on account_trusted_computer (account_id);
create index account_trusted_computer_expires on account_trusted_computer (expires_at);

alter table account_trusted_computer enable row level security;
alter table account_trusted_computer force row level security;
create policy account_scope on account_trusted_computer
    using (account_id = nullif(current_setting('app.account_id', true), '')::uuid)
    with check (account_id = nullif(current_setting('app.account_id', true), '')::uuid);

-- A limpeza diária passa por todas as contas e a política só mostra uma por vez: a função, no molde da V52, só apaga o que já venceu.
create function purge_expired_trusted_computers(p_now timestamptz) returns integer
language sql security definer set search_path = public, pg_temp
as $$ with gone as (delete from account_trusted_computer where expires_at <= p_now returning 1) select count(*)::integer from gone $$;
revoke all on function purge_expired_trusted_computers(timestamptz) from public;
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'account_trusted_computer' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function purge_expired_trusted_computers(timestamptz) to %I', grantee_name);
    end loop;
end $$;
