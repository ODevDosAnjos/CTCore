-- Níveis de graduação (RF-MOD-02): copia o padrão para as modalidades ativas que têm um; a primeira organização liga a do Jiu-Jitsu.
-- O id leva a modalidade: sem ela, a mesma posição de duas modalidades colidiria e só um dos níveis entraria (#1318).
insert into graduation_level (id, organization_id, modality_id, position, name, color, secondary_color, max_degree, min_age, max_age, kids)
select md5('ctcore-seed-level-' || o.organization_id || '-' || m.name || '-' || d.position)::uuid, o.organization_id, d.modality_id, d.position, d.name,
       d.color, d.secondary_color, d.max_degree, d.min_age, d.max_age, d.kids
from organization_modality o join modality m on m.id = o.modality_id join modality_default_level d on d.modality_id = o.modality_id
where o.active and not exists (select 1 from graduation_level g where g.organization_id = o.organization_id and g.modality_id = o.modality_id)
on conflict (id) do nothing;

update organization_modality set graduation_enabled = true
where organization_id = md5('ctcore-seed-org-1')::uuid and modality_id = (select id from modality where name = 'Jiu-Jitsu');
