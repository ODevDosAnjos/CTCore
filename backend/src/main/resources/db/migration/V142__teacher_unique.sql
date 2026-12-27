-- Issue 1184 (RN-PRO-01): one active registration per CPF and per e-mail in the organization. Registrations that already repeat are marked and stay out
-- of the indexes: nobody is deleted, merged or deactivated. The mark leaves when the registration is saved without a repetition.
-- Revert (manual): drop index teacher_org_cpf, teacher_org_email; alter table teacher drop column legacy_duplicate.
-- With "force" an owner without BYPASSRLS would see no row (same as V137).
alter table teacher no force row level security;
alter table teacher_unit no force row level security;
alter table unit no force row level security;
alter table account_link no force row level security;
alter table account_link_unit no force row level security;

alter table teacher add column legacy_duplicate boolean not null default false;
with ranked as (
    select id, cpf, email,
           row_number() over (partition by organization_id, cpf order by (account_id is null), created_at, id) as by_cpf,
           row_number() over (partition by organization_id, lower(btrim(email)) order by (account_id is null), created_at, id) as by_email
    from teacher where status = 'ACTIVE')
update teacher t set legacy_duplicate = true from ranked r
where r.id = t.id and (r.cpf is not null and r.by_cpf > 1 or r.email is not null and r.by_email > 1);

-- RN-PRO-02: units the teacher already left and that stayed in the access; if nothing is left, the units of the registration.
delete from account_link_unit lu using account_link l, teacher t
where l.id = lu.link_id and l.role = 'TEACHER' and l.status in ('PENDING', 'ACTIVE')
  and t.organization_id = l.organization_id and t.account_id = l.account_id and t.status = 'ACTIVE'
  and not exists (select 1 from teacher_unit tu where tu.teacher_id = t.id and tu.unit_id = lu.unit_id);
insert into account_link_unit (link_id, organization_id, unit_id)
select l.id, l.organization_id, tu.unit_id
from account_link l
join teacher t on t.organization_id = l.organization_id and t.account_id = l.account_id and t.status = 'ACTIVE'
join teacher_unit tu on tu.teacher_id = t.id
join unit u on u.id = tu.unit_id and u.active
where l.role = 'TEACHER' and l.status in ('PENDING', 'ACTIVE')
  and not exists (select 1 from account_link_unit x where x.link_id = l.id);

-- The deferred seat trigger (V93) has to run now: "alter table" below refuses a table with pending trigger events.
set constraints all immediate;

create unique index teacher_org_cpf on teacher (organization_id, cpf)
    where cpf is not null and status = 'ACTIVE' and not legacy_duplicate;
create unique index teacher_org_email on teacher (organization_id, lower(btrim(email)))
    where email is not null and status = 'ACTIVE' and not legacy_duplicate;

alter table account_link_unit force row level security;
alter table account_link force row level security;
alter table unit force row level security;
alter table teacher_unit force row level security;
alter table teacher force row level security;
