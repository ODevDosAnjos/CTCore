-- Equipe da plataforma (issue 135): um Dono e um Suporte ficticios, sem vinculo com organizacao. A senha simples e a do admin@ctcore.test (README, "Dados ficticios").
-- Idempotente: on conflict do nothing. Conta n = md5('ctcore-seed-account-' || n)::uuid.
insert into account (id, email, name, password_hash, status)
select md5('ctcore-seed-account-' || s.n)::uuid, s.email, s.name, a.password_hash, 'ACTIVE'
from (values (20, 'dono@ctcore.test', 'Marina Duarte'), (21, 'suporte@ctcore.test', 'Rafael Nunes')) as s(n, email, name)
cross join (select password_hash from account where email = 'admin@ctcore.test') a
on conflict do nothing;

insert into platform_staff (account_id, role)
select md5('ctcore-seed-account-' || s.n)::uuid, s.role
from (values (20, 'OWNER'), (21, 'SUPPORT')) as s(n, role)
where exists (select 1 from account where id = md5('ctcore-seed-account-' || s.n)::uuid)
on conflict do nothing;
