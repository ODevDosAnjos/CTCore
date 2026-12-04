-- Synthetic plans (RF-PLA-01, #644): nine in the main organization (units 1, 3 and 4; one inactive) and four in the second.
-- RN-PLA-07 (#653): the name is generated from modality, frequency and age range; one active plan per combination in the unit.
insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, weekly_frequency, valid_other_units, status)
select md5('ctcore-seed-plan-' || p.o || '-' || p.k)::uuid, md5('ctcore-seed-org-' || p.o)::uuid, md5('ctcore-seed-unit-' || p.unit)::uuid,
       m.id, a.id, p.name, p.name_key, p.value_cents, p.freq, p.other, p.status
from (values (1, 1, 1, 'Jiu-Jitsu · 2x por semana', 'jiu-jitsu · 2x por semana', 'Jiu-Jitsu', null, 15000, 2, false, 'ACTIVE'),
             (1, 2, 1, 'Jiu-Jitsu · Livre', 'jiu-jitsu · livre', 'Jiu-Jitsu', null, 20000, null, true, 'ACTIVE'),
             (1, 3, 1, 'Judô · 3x por semana', 'judo · 3x por semana', 'Judô', null, 18000, 3, false, 'ACTIVE'),
             (1, 4, 1, 'Judô · 2x por semana', 'judo · 2x por semana', 'Judô', null, 12000, 2, false, 'INACTIVE'),
             (1, 5, 1, 'Muay Thai · 2x por semana', 'muay thai · 2x por semana', 'Muay Thai', null, 14000, 2, false, 'ACTIVE'),
             (1, 6, 1, 'Jiu-Jitsu · 2x por semana · Infantil', 'jiu-jitsu · 2x por semana · infantil', 'Jiu-Jitsu', 'Infantil', 12000, 2, false, 'ACTIVE'),
             (1, 7, 3, 'Jiu-Jitsu · 2x por semana', 'jiu-jitsu · 2x por semana', 'Jiu-Jitsu', null, 15000, 2, false, 'ACTIVE'),
             (1, 8, 3, 'Muay Thai · Livre', 'muay thai · livre', 'Muay Thai', null, 17000, null, true, 'ACTIVE'),
             (1, 9, 4, 'Judô · 3x por semana', 'judo · 3x por semana', 'Judô', null, 17000, 3, false, 'ACTIVE'),
             (2, 1, 2, 'Jiu-Jitsu · 2x por semana', 'jiu-jitsu · 2x por semana', 'Jiu-Jitsu', null, 15000, 2, false, 'ACTIVE'),
             (2, 2, 2, 'Jiu-Jitsu · Livre', 'jiu-jitsu · livre', 'Jiu-Jitsu', null, 20000, null, true, 'ACTIVE'),
             (2, 3, 2, 'Judô · 3x por semana', 'judo · 3x por semana', 'Judô', null, 18000, 3, false, 'ACTIVE'),
             (2, 4, 2, 'Judô · 2x por semana', 'judo · 2x por semana', 'Judô', null, 12000, 2, false, 'INACTIVE'))
       as p(o, k, unit, name, name_key, modality, age, value_cents, freq, other, status)
join modality m on m.name = p.modality
left join age_range a on a.organization_id = md5('ctcore-seed-org-' || p.o)::uuid and a.name = p.age
on conflict do nothing;
