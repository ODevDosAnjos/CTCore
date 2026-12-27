-- Issue 1172 (RN-ACE-28): the portal account of an adult student is linked to the registration when the invite is issued. Links the adults who were
-- invited before this change, pending invites included (accepting never writes this column). Ambiguous cases stay unlinked: two adults of the organization
-- with the same e-mail, or an account that belongs to a guardian with another CPF.
-- Revert (manual): drop index student_org_account (the links written here are the right ones and stay).

-- Só durante a cópia: o dono das tabelas também é barrado pela política com "force" (como na V115).
alter table student no force row level security;
alter table guardian no force row level security;
alter table account_link no force row level security;

with candidate as (
    select s.id as student_id, s.organization_id, s.cpf, a.id as account_id, count(*) over (partition by s.organization_id, a.id) as adults
    from student s
    join account a on lower(btrim(a.email)) = lower(btrim(s.email))
    join account_link l on l.account_id = a.id and l.organization_id = s.organization_id and l.role = 'STUDENT' and l.status in ('PENDING', 'ACTIVE')
    where s.anonymized_at is null
      and s.birth_date <= ((now() at time zone 'America/Sao_Paulo')::date - interval '18 years')::date
)
update student s set account_id = c.account_id
from candidate c
where s.id = c.student_id and s.account_id is null and c.adults = 1
  and not exists (select 1 from student o where o.organization_id = c.organization_id and o.account_id = c.account_id)
  and not exists (select 1 from guardian g where g.organization_id = c.organization_id and g.account_id = c.account_id and g.cpf is distinct from c.cpf);

alter table account_link force row level security;
alter table guardian force row level security;
alter table student force row level security;

create unique index student_org_account on student (organization_id, account_id) where account_id is not null;
