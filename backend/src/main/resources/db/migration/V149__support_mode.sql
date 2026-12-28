-- Issue 133 (RN-PNL-02, RN-PNL-03, RN-LGP-10): support mode of the platform team, the Coordinator's grant and the clause of the data agreement.
-- Revert (manual): drop table support_grant; alter table account_session drop column support_organization_id, drop column support_since;
-- delete the DPA version added here (the one without publisher) and drop platform_document.requires_acceptance.
alter table account_session add column support_organization_id uuid references organization(id);
alter table account_session add column support_since timestamptz;

create table support_grant (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization(id),
    granted_by_account_id uuid not null references account(id),
    granted_at timestamptz not null,
    expires_at timestamptz not null check (expires_at > granted_at),
    ended_at timestamptz,
    ended_by_account_id uuid references account(id),
    check ((ended_at is null) = (ended_by_account_id is null))
);
create index support_grant_organization on support_grant (organization_id, granted_at desc);

alter table support_grant enable row level security;
alter table support_grant force row level security;
create policy organization_scope on support_grant
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- The history of grants is never deleted by the application.
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'support_grant' and privilege_type = 'DELETE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete on support_grant from %I', grantee_name);
    end loop;
end $$;

-- D7: the new text of the agreement does not ask the Coordinator to accept again (it is still a draft until the legal review).
alter table platform_document add column requires_acceptance boolean not null default true;

with current as (select version, body from platform_document where kind = 'DPA' order by version desc limit 1),
clause as (select 'A equipe do ctcore entra em modo suporte para consultar os dados da academia quando necessário para o atendimento. '
    || 'Alterar algo exige que o Coordenador libere o acesso, que vale por 24 horas e pode ser encerrado antes, e um motivo por alteração. '
    || 'A entrada, a saída, o que foi consultado e cada alteração ficam na auditoria da academia.' as text),
old as (select 'A equipe do ctcore só acessa dados da academia quando necessário para o suporte, e o acesso fica registrado.' as text)
insert into platform_document (kind, version, body, published_at, requires_acceptance)
select 'DPA', current.version + 1,
       case when strpos(current.body, old.text) > 0 then replace(current.body, old.text, clause.text)
            else current.body || E'\n\n## Acesso de suporte\n\n' || clause.text end,
       timestamptz '2026-12-28 00:00:00-03', false
from current, clause, old;
