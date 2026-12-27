-- Declara que ESTE banco é de homologação ou de teste: os dados dele podem ser apagados pelo seed (#1195).
-- Rode uma vez, com o usuário da migração. NUNCA no banco de produção. Sem a declaração, o seed que apaga (CTCORE_SEED e seed.sh --url) recusa.
-- Fica fora do `public`, que o seed apaga. Nem a API nem as migrações criam isto. Para desfazer: drop table ctcore_meta.environment;
create schema if not exists ctcore_meta;
create table if not exists ctcore_meta.environment (name text primary key);
insert into ctcore_meta.environment (name) values ('homologacao') on conflict do nothing;
