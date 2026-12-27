-- Papel da API (sem superusuário, sem BYPASSRLS, sem ser dono de nada). Rode com o usuário da migração, ANTES da primeira migração:
--   psql -d <banco> -v ON_ERROR_STOP=1 -v runtime_user=<papel> -v runtime_password=<senha> -f prepare-runtime-db.sql
-- Rodar de novo não muda permissão nenhuma, só a senha. Aqui não se concede nada em tabela que já existe (#1195): as permissões padrão valem para as
-- tabelas novas, e cada migração retira do papel o que ele não pode fazer. Conceder de novo desfaria isso, e uma lista aqui envelheceria.
-- ponytail: o papel recebe CRUD também em flyway_schema_history (default privileges não excluem uma tabela). Separar quando a #192 provisionar o banco de produção.
select set_config('ctcore.runtime_role', :'runtime_user', false);
do $$
begin
    if exists (select 1 from pg_tables where schemaname = 'public')
       and not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and grantee = current_setting('ctcore.runtime_role')) then
        raise exception 'O banco já foi migrado sem o papel %: as migrações não definiram as permissões dele. Crie o papel antes da primeira migração, num banco novo.',
            current_setting('ctcore.runtime_role');
    end if;
end $$;
select format('create role %I login nosuperuser nocreatedb nocreaterole noinherit nobypassrls', :'runtime_user')
where not exists (select 1 from pg_roles where rolname = :'runtime_user') \gexec
do $$
declare runtime_oid oid := (select oid from pg_roles where rolname = current_setting('ctcore.runtime_role'));
begin
    if exists (select 1 from pg_roles where oid = runtime_oid and (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole))
       or exists (select 1 from pg_auth_members where member = runtime_oid)
       or exists (select 1 from pg_class where relowner = runtime_oid and relnamespace = 'public'::regnamespace)
       or exists (select 1 from pg_namespace where nspowner = runtime_oid)
       or exists (select 1 from pg_database where datdba = runtime_oid) then
        raise exception 'Runtime role must not own database objects or belong to another role';
    end if;
end $$;
select format('alter role %I login nosuperuser nocreatedb nocreaterole noinherit nobypassrls password %L',
              :'runtime_user', :'runtime_password') \gexec
select format('grant connect on database %I to %I', current_database(), :'runtime_user') \gexec
grant usage on schema public to :"runtime_user";
-- Mesmas permissões padrão do HomologationSeed, que as repõe quando recria o banco.
alter default privileges in schema public revoke all on tables from :"runtime_user";
alter default privileges in schema public grant select, insert, update, delete on tables to :"runtime_user";
