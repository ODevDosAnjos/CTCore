-- RN-TUR-01/02 (#656): the class name is generated from modality, age range, the optional variation and the weekdays with the start
-- time ("Jiu-Jitsu · Adulto · No-Gi · Seg e Qua 19h"); capacity is required, from 1 to 30. The variation of existing classes comes from
-- the old name when it cites one (D7); capacity empty or above 30 becomes 30 (D9, classes above 30 active students listed by raise
-- notice); active classes that still collide keep only the oldest and the others are deactivated (D8, listed by raise notice).
-- Revert (manual, loses the variation; old names and deactivated classes are not restored):
--   alter table training_class drop column variation;
--   alter table training_class alter column capacity drop not null, alter column capacity drop default, drop constraint training_class_capacity_check,
--     add constraint training_class_capacity_check check (capacity between 1 and 200);
alter table training_class add column variation text
    constraint training_class_variation_check check (variation in ('GI', 'NO_GI', 'BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'COMPETITION', 'WOMEN'));

-- D7: variation cited as a whole word in the old normalized name, first match wins.
update training_class set variation = case
    when name_key ~ '\mno[- ]?gi\M' then 'NO_GI'
    when name_key ~ '\mgi\M' then 'GI'
    when name_key ~ '\miniciante\M' then 'BEGINNER'
    when name_key ~ '\mintermediario\M' then 'INTERMEDIATE'
    when name_key ~ '\mavancado\M' then 'ADVANCED'
    when name_key ~ '\mcompeticao\M' then 'COMPETITION'
    when name_key ~ '\mfeminino\M' then 'WOMEN'
end;

-- D9: same count as TrainingClasses.activeStudents.
do $$
declare
    r record;
begin
    for r in
        select c.id, (select count(distinct m.student_id) from enrollment_modality m where m.status = 'ACTIVE' and (m.primary_class_id = c.id
            or exists (select 1 from enrollment_modality_class o where o.organization_id = m.organization_id and o.modality_row_id = m.id
            and o.class_id = c.id))) as students
        from training_class c
    loop
        if r.students > 30 then
            raise notice 'V73: class % has % active students, above the new capacity of 30', r.id, r.students;
        end if;
    end loop;
end $$;
update training_class set capacity = 30 where capacity is null or capacity > 30;
alter table training_class drop constraint training_class_capacity_check;
alter table training_class add constraint training_class_capacity_check check (capacity is not null and capacity between 1 and 30);
-- Default 30 like the rule above for empty capacity; the API always sends one (RN-TUR-02).
alter table training_class alter column capacity set not null, alter column capacity set default 30;

alter table training_class drop constraint training_class_name_check;
alter table training_class add constraint training_class_name_check check (char_length(btrim(name)) between 2 and 200);
drop index training_class_unit_name;

-- Same text as TrainingClasses.className: weekdays grouped by start time ("Seg, Qua e Sex 19h"), groups in week order (", ").
with grouped as (
    select class_id, min(weekday) as first_day,
           array_agg((array['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'])[weekday] order by weekday) as days,
           extract(hour from starts_at)::int || 'h'
               || case when extract(minute from starts_at) = 0 then '' else lpad(extract(minute from starts_at)::int::text, 2, '0') end as hour
    from training_class_schedule group by class_id, starts_at
), slots as (
    select class_id, string_agg(case when cardinality(days) = 1 then days[1]
               else array_to_string(days[1:cardinality(days) - 1], ', ') || ' e ' || days[cardinality(days)] end || ' ' || hour,
               ', ' order by first_day) as text
    from grouped group by class_id
)
update training_class c set name = concat_ws(' · ', m.name, (select a.name from age_range a where a.id = c.age_range_id),
        case c.variation when 'GI' then 'Gi' when 'NO_GI' then 'No-Gi' when 'BEGINNER' then 'Iniciante' when 'INTERMEDIATE' then 'Intermediário'
            when 'ADVANCED' then 'Avançado' when 'COMPETITION' then 'Competição' when 'WOMEN' then 'Feminino' end,
        (select s.text from slots s where s.class_id = c.id))
from modality m where m.id = c.modality_id;
-- Same key as Modalities.normalize: no accents (combining marks U+0300 to U+036F after NFD), lower case.
update training_class set name_key = lower(regexp_replace(normalize(btrim(name), NFD), '[' || chr(768) || '-' || chr(879) || ']', '', 'g'));

do $$
declare
    loser uuid;
begin
    for loser in
        select id from (
            select id, row_number() over (partition by unit_id, name_key order by created_at, id) as n
            from training_class where status = 'ACTIVE') r
        where n > 1
    loop
        update training_class set status = 'INACTIVE' where id = loser;
        raise notice 'V73: class % deactivated (same generated name as an older active class in the unit)', loser;
    end loop;
end $$;

-- RN-TUR-01: the generated name is unique in the unit while the class is active.
create unique index training_class_unit_name on training_class (unit_id, name_key) where status = 'ACTIVE';
