-- Eventos da agenda ficticios (issue 909): um Seminario (aparece no portal dos alunos) e uma Reuniao (so da equipe) na unidade mare-alta-tijuca. Idempotente: on conflict do nothing.
-- O recesso do seed fica em 11-agenda.sql; o aviso da vespera dele nasce quando o recesso e criado ou editado no app.
insert into agenda_event (id, organization_id, unit_id, kind, title, event_date, starts_at, ends_at, notes)
select md5(e.key || u.id)::uuid, u.organization_id, u.id, e.kind, e.title, current_date + e.days, e.starts_at, e.ends_at, e.notes
from (values ('ctcore-seed-event-seminar', 'SEMINAR', 'Seminario de defesa pessoal', 12, time '10:00', time '12:00', 'Aberto a todos os alunos da academia.'),
             ('ctcore-seed-event-meeting', 'MEETING', 'Reuniao da equipe', 9, time '20:30', time '21:30', null)) as e(key, kind, title, days, starts_at, ends_at, notes)
join unit u on u.short_name = 'mare-alta-tijuca'
on conflict do nothing;
