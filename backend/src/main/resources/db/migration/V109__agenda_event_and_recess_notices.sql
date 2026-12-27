-- Issue 909 (RF-AGE-04, RF-AGE-05, RN-AGE-10, RN-AGE-14): the Recess (no_class_day of origin COORDINATOR or UNIT) has two notices, one on creation (phase MAIN) and one
-- the day before (phase EVE); the holiday keeps its single notice (MAIN). agenda_event holds Seminar, Meeting and Other (the Lesson event stays in lesson).
-- Revert (manual): drop table agenda_event; delete from announcement where no_class_day_phase = 'EVE'; drop index announcement_one_per_day_phase;
-- alter table announcement drop column no_class_day_phase; create unique index announcement_one_per_day on announcement (no_class_day_id) where no_class_day_id is not null;
alter table announcement add column no_class_day_phase text not null default 'MAIN' check (no_class_day_phase in ('MAIN', 'EVE'));
drop index announcement_one_per_day;
create unique index announcement_one_per_day_phase on announcement (no_class_day_id, no_class_day_phase) where no_class_day_id is not null;

-- Future recesses without an eve notice get one, when it still fits (24 hours before the start of the first day, in the unit time zone).
with eve as (
    select gen_random_uuid() as announcement_id, d.id as day_id, d.organization_id, d.unit_id, d.created_by, d.reason, d.starts_on, d.ends_on,
           (d.starts_on::timestamp at time zone u.timezone) - interval '24 hours' as send_at,
           exists (select 1 from no_class_day_class x where x.no_class_day_id = d.id) as some_classes
    from no_class_day d
    join unit u on u.organization_id = d.organization_id and u.id = d.unit_id
    where d.origin <> 'HOLIDAY' and d.created_by is not null
      and (d.starts_on::timestamp at time zone u.timezone) - interval '24 hours' > now()
      and not exists (select 1 from announcement a where a.no_class_day_id = d.id and a.no_class_day_phase = 'EVE')
), inserted as (
    insert into announcement (id, organization_id, unit_id, target_kind, type, title, body, channels, scheduled_for, author_account_id, no_class_day_id, no_class_day_phase)
    select announcement_id, organization_id, unit_id, case when some_classes then 'CLASSES' else 'UNIT' end, 'NO_CLASS_DAY', 'Recesso amanhã',
           'Não haverá aula em ' || case when starts_on = ends_on then to_char(starts_on, 'DD/MM/YYYY')
                                          else to_char(starts_on, 'DD/MM/YYYY') || ' a ' || to_char(ends_on, 'DD/MM/YYYY') end || '. Motivo: ' || reason || '.',
           '{PORTAL,EMAIL}', send_at, created_by, day_id, 'EVE'
    from eve
    returning id
)
insert into announcement_class (organization_id, announcement_id, class_id)
select e.organization_id, e.announcement_id, x.class_id
from eve e join no_class_day_class x on x.no_class_day_id = e.day_id and x.organization_id = e.organization_id
where e.some_classes and e.announcement_id in (select id from inserted);

create table agenda_event (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    unit_id uuid not null,
    kind text not null check (kind in ('SEMINAR', 'MEETING', 'OTHER')),
    title text not null check (char_length(title) between 1 and 80),
    event_date date not null,
    starts_at time not null,
    ends_at time not null,
    notes text check (char_length(notes) <= 500),
    created_by uuid references account(id),
    created_at timestamptz not null default now(),
    check (ends_at > starts_at),
    unique (organization_id, id),
    foreign key (organization_id, unit_id) references unit(organization_id, id)
);
create index agenda_event_unit_date on agenda_event (organization_id, unit_id, event_date);

alter table agenda_event enable row level security;
alter table agenda_event force row level security;
create policy organization_scope on agenda_event
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
