-- #1182: lessons that have not started follow the class (head, status, schedule). A lesson may have no teacher (RN-PRO-05).
-- Revert (manual): give a teacher to the lessons without one, then alter table lesson alter column teacher_id set not null. Removed lessons do not come back.
alter table lesson alter column teacher_id drop not null;

-- The owner may not have BYPASSRLS: without this it would see no rows.
alter table lesson no force row level security;
alter table training_class no force row level security;
alter table training_class_schedule no force row level security;
alter table teacher no force row level security;
alter table unit no force row level security;

-- 1. Inactive class: nothing ahead.
delete from lesson l using training_class c, unit u
where c.organization_id = l.organization_id and c.id = l.class_id and c.status = 'INACTIVE'
  and u.organization_id = l.organization_id and u.id = l.unit_id and (l.lesson_date + l.starts_at) > (now() at time zone u.timezone);

-- 2. A generated lesson nobody touched leaves when its day already has one cancelled, edited or given to a substitute by hand,
--    or when the class no longer has that day and time.
delete from lesson l using unit u
where u.organization_id = l.organization_id and u.id = l.unit_id and (l.lesson_date + l.starts_at) > (now() at time zone u.timezone)
  and l.class_id is not null and not l.manually_edited and not l.substitute and (not l.cancelled or l.no_class_day_id is not null)
  and (exists (select 1 from lesson k where k.class_id = l.class_id and k.id <> l.id and coalesce(k.original_date, k.lesson_date) = l.lesson_date
                 and (k.manually_edited or k.substitute or k.cancelled and k.no_class_day_id is null))
    or not exists (select 1 from training_class_schedule s where s.organization_id = l.organization_id and s.class_id = l.class_id
                 and s.weekday = extract(isodow from l.lesson_date) and s.starts_at = l.starts_at and s.ends_at = l.ends_at));

-- 3. The class head gives every lesson without a substitute; without an active head the lesson waits for one.
update lesson l set teacher_id = case when t.status = 'ACTIVE' then t.id end, substitute = false
from training_class c join teacher t on t.organization_id = c.organization_id and t.id = c.head_teacher_id, unit u
where c.organization_id = l.organization_id and c.id = l.class_id
  and u.organization_id = l.organization_id and u.id = l.unit_id and (l.lesson_date + l.starts_at) > (now() at time zone u.timezone)
  and (not l.substitute and l.teacher_id is distinct from case when t.status = 'ACTIVE' then t.id end
       or l.substitute and l.teacher_id = t.id and t.status = 'ACTIVE');

-- 4. Substitute or event teacher who left: still a substitution, waiting for a teacher.
update lesson l set teacher_id = null
from teacher t, unit u
where t.organization_id = l.organization_id and t.id = l.teacher_id and t.status = 'INACTIVE'
  and u.organization_id = l.organization_id and u.id = l.unit_id and (l.lesson_date + l.starts_at) > (now() at time zone u.timezone);

alter table unit force row level security;
alter table teacher force row level security;
alter table training_class_schedule force row level security;
alter table training_class force row level security;
alter table lesson force row level security;

-- The next start creates the days that are missing and redoes the pending holiday notices (DailyCatchUp).
delete from daily_task_run where task_name = 'lesson-generation';
