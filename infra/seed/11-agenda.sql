-- Recesses (RF-AGE-05, #644, #657), relative to the seed date: a municipal holiday (unit) and a year-end recess (coordination) in every seeded unit.
-- National holidays are not seeded: the daily job and class creation add them (RN-AGE-09); a municipal holiday is a recess.
-- The seed creates classes but no lessons: lessons come from the run the server does on start (DailyCatchUp, see 31-aulas.sql), the daily job (03:00 UTC), or when a class is created or its schedule changes in the app (see README, "Aulas").
insert into no_class_day (id, organization_id, unit_id, starts_on, ends_on, reason, origin, reason_code)
select md5(d.key || u.id)::uuid, u.organization_id, u.id, current_date + d.from_days, current_date + d.to_days, d.reason, d.origin, d.reason_code
from (values ('ctcore-seed-noclass-h', 10, 10, 'Feriado estadual ou municipal', 'UNIT', 'LOCAL_HOLIDAY'),
             ('ctcore-seed-noclass-r', 30, 37, 'Recesso de fim de ano', 'COORDINATOR', null)) as d(key, from_days, to_days, reason, origin, reason_code)
join unit u on u.short_name in ('mare-alta-tijuca', 'ponte-azul-icarai', 'mare-alta-botafogo', 'mare-alta-barra')
on conflict do nothing;
