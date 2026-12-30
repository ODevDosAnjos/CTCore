-- Organizações de exemplo (Rio de Janeiro e Niterói), cada uma com a sua unidade (RN-ORG-04, issue 1268), que leva o mesmo nome; preserva todo
-- valor já gravado. A unidade 1 é da organização 1 (a principal) e a 2 da organização 2.
insert into organization (id, name)
select md5('ctcore-seed-org-' || n)::uuid,
    case when n = 1 then 'Academia Maré Alta' else 'Academia Ponte Azul' end
from generate_series(1, 2) as n
on conflict do nothing;

insert into unit (id, organization_id, name, short_name, created_at)
select md5('ctcore-seed-unit-' || u.n)::uuid, md5('ctcore-seed-org-' || u.n)::uuid, o.name, u.short_name, now() - interval '2 years'
from (values (1, 'mare-alta-tijuca'), (2, 'ponte-azul-icarai')) as u(n, short_name)
join organization o on o.id = md5('ctcore-seed-org-' || u.n)::uuid
on conflict do nothing;

insert into organization_settings (organization_id)
select md5('ctcore-seed-org-' || n)::uuid from generate_series(1, 2) as n
on conflict do nothing;

insert into unit_settings (organization_id, unit_id)
select md5('ctcore-seed-org-' || n)::uuid, md5('ctcore-seed-unit-' || n)::uuid from generate_series(1, 2) as n
on conflict do nothing;

insert into organization_limits (organization_id)
select md5('ctcore-seed-org-' || n)::uuid from generate_series(1, 2) as n
on conflict do nothing;
