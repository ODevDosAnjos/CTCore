-- RN-TUR-01 (#910): a class has one start and end time for all its weekdays. Each active class with different times becomes one class per
-- time: the original keeps the time with more weekdays (tie: the first of the week) and each other time becomes a new class with the same
-- data and assistants. Lessons follow their weekday, students of the original also get the new classes (the primary one does not change)
-- and recesses of the original cover them too. Names are generated again; a name already taken in the unit gets " (2)".
-- Inactive classes are history and stay as they are.
-- Revert (manual): the split is not undone; the new classes are listed by raise notice.
do $$
declare
    original uuid;
    copy uuid;
    slot record;
    affected uuid[] := '{}';
    target record;
    base text;
    candidate text;
    key text;
    n int;
begin
    for original in
        select s.class_id from training_class_schedule s join training_class c on c.id = s.class_id and c.status = 'ACTIVE'
        group by s.class_id having count(distinct (s.starts_at, s.ends_at)) > 1
    loop
        affected := affected || original;
        for slot in
            select array_agg(weekday) as days from training_class_schedule where class_id = original
            group by starts_at, ends_at order by count(*) desc, min(weekday) offset 1
        loop
            copy := gen_random_uuid();
            affected := affected || copy;
            -- Every column is copied; the name is a placeholder until the final one is generated below.
            insert into training_class
                select (jsonb_populate_record(c, jsonb_build_object('id', copy, 'name_key', copy::text))).* from training_class c where c.id = original;
            insert into training_class_assistant (organization_id, class_id, teacher_id)
                select organization_id, copy, teacher_id from training_class_assistant where class_id = original;
            update training_class_schedule set class_id = copy where class_id = original and weekday = any (slot.days);
            update lesson set class_id = copy
                where class_id = original and extract(isodow from coalesce(original_date, lesson_date))::int = any (slot.days);
            insert into enrollment_modality_class (organization_id, modality_row_id, class_id)
                select m.organization_id, m.id, copy from enrollment_modality m
                where m.status = 'ACTIVE' and (m.primary_class_id = original or exists (select 1 from enrollment_modality_class o
                    where o.modality_row_id = m.id and o.class_id = original))
                on conflict do nothing;
            insert into no_class_day_class (organization_id, no_class_day_id, class_id)
                select organization_id, no_class_day_id, copy from no_class_day_class where class_id = original;
            raise notice 'V110: class % created from class % (different time)', copy, original;
        end loop;
    end loop;

    -- Placeholders first, so that an old name never counts as taken.
    update training_class set name_key = id::text where id = any (affected);

    for target in select id, unit_id from training_class where id = any (affected) order by unit_id, id loop
        -- Same text as TrainingClasses.className, for a single time.
        select concat_ws(' · ', m.name, (select a.name from age_range a where a.id = c.age_range_id),
                case c.variation when 'GI' then 'Gi' when 'NO_GI' then 'No-Gi' when 'BEGINNER' then 'Iniciante' when 'INTERMEDIATE' then 'Intermediário'
                    when 'ADVANCED' then 'Avançado' when 'COMPETITION' then 'Competição' when 'WOMEN' then 'Feminino' end,
                (select case when count(*) = 1 then min(d.day)
                        else array_to_string((array_agg(d.day order by d.weekday))[1:count(*) - 1], ', ') || ' e ' || (array_agg(d.day order by d.weekday desc))[1] end
                        || ' ' || extract(hour from min(d.starts_at))::int || 'h'
                        || case when extract(minute from min(d.starts_at)) = 0 then '' else lpad(extract(minute from min(d.starts_at))::int::text, 2, '0') end
                    from (select weekday, starts_at, (array['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'])[weekday] as day
                        from training_class_schedule where class_id = c.id) d))
            into base from training_class c join modality m on m.id = c.modality_id where c.id = target.id;
        n := 1;
        loop
            candidate := base || case when n = 1 then '' else ' (' || n || ')' end;
            -- Same key as Modalities.normalize.
            key := lower(regexp_replace(normalize(btrim(candidate), NFD), '[' || chr(768) || '-' || chr(879) || ']', '', 'g'));
            exit when not exists (select 1 from training_class where unit_id = target.unit_id and name_key = key and status = 'ACTIVE' and id <> target.id);
            n := n + 1;
        end loop;
        update training_class set name = candidate, name_key = key where id = target.id;
        if n > 1 then
            raise notice 'V110: class % got the suffix (%), the generated name was taken', target.id, n;
        end if;
    end loop;
end $$;
