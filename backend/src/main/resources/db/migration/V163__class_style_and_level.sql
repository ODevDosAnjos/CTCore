-- #1317 (RN-MOD-05): the single "variation" of a class becomes two optional fields: style (a list per modality, in modality_style) and
-- level or audience (the same five values for all). Gi and No-Gi of a Jiu-Jitsu class become its style; on another modality they are
-- cleared and the generated name is redone (RN-TUR-01); the other values become the level. A modality added later has no style.
-- Revert (manual, cleared values and old names are not restored; a class with both fields keeps only one): add column variation again
-- with the V73 check, copy style and level back, drop training_class.style and training_class.level, drop table modality_style.
create table modality_style (
    modality_id uuid not null references modality(id),
    code text not null check (code ~ '^[A-Z0-9_]+$'),
    name text not null check (btrim(name) <> ''),
    position int not null check (position >= 1),
    primary key (modality_id, code),
    unique (modality_id, name),
    unique (modality_id, position)
);

-- Global and read-only for the application, like the modality catalog (V19): the default privileges give CRUD on new tables.
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'modality_style' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke insert, update, delete on modality_style from %I', grantee_name);
    end loop;
end $$;

-- The catalog only grows and names never change (V19, V125), so the name is safe to find the modality inside the migration.
insert into modality_style (modality_id, code, name, position)
select m.id, v.code, v.name, v.position
from (values
    ('Jiu-Jitsu', 'GI', 'Gi', 1),
    ('Jiu-Jitsu', 'NO_GI', 'No-Gi', 2),
    ('Karatê', 'SHOTOKAN', 'Shotokan', 1),
    ('Karatê', 'GOJU_RYU', 'Goju-ryu', 2),
    ('Karatê', 'SHITO_RYU', 'Shito-ryu', 3),
    ('Karatê', 'WADO_RYU', 'Wado-ryu', 4),
    ('Karatê', 'KYOKUSHIN', 'Kyokushin', 5),
    ('Taekwondo', 'WT', 'WT', 1),
    ('Taekwondo', 'ITF', 'ITF', 2),
    ('Kickboxing', 'K1', 'K-1', 1),
    ('Kickboxing', 'LOW_KICK', 'Low Kick', 2),
    ('Kickboxing', 'FULL_CONTACT', 'Full Contact', 3),
    ('Kickboxing', 'LIGHT_CONTACT', 'Light Contact', 4),
    ('Kickboxing', 'KICK_LIGHT', 'Kick Light', 5),
    ('Kickboxing', 'POINT_FIGHTING', 'Point Fighting', 6),
    ('Kickboxing', 'MUSICAL_FORMS', 'Formas Musicais', 7),
    ('Wrestling', 'FREESTYLE', 'Estilo Livre', 1),
    ('Wrestling', 'GRECO_ROMAN', 'Greco-Romana', 2),
    ('Capoeira', 'ANGOLA', 'Angola', 1),
    ('Capoeira', 'REGIONAL', 'Regional', 2),
    ('Capoeira', 'CONTEMPORARY', 'Contemporânea', 3),
    ('Boxe', 'OLYMPIC', 'Olímpico', 1),
    ('Boxe', 'PROFESSIONAL', 'Profissional', 2),
    ('Kung Fu', 'SHAOLIN_NORTH', 'Shaolin do Norte', 1),
    ('Kung Fu', 'WING_CHUN', 'Wing Chun', 2),
    ('Kung Fu', 'PRAYING_MANTIS', 'Louva-a-Deus', 3),
    ('Kung Fu', 'HUNG_GAR', 'Hung Gar', 4),
    ('Kung Fu', 'TAI_CHI', 'Tai Chi', 5),
    ('Kung Fu', 'SANDA', 'Sanda', 6)
) as v(modality, code, name, position)
join modality m on m.name = v.modality;

do $$
begin
    if (select count(*) from modality_style) <> 29 then
        raise exception 'V163: a modality of the style list is missing from the catalog';
    end if;
end $$;

-- The owner may not have BYPASSRLS: without this it would see no rows (same as V140).
alter table training_class no force row level security;
alter table training_class_schedule no force row level security;
alter table age_range no force row level security;

alter table training_class
    add column style text,
    add column level text constraint training_class_level_check check (level in ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'COMPETITION', 'WOMEN')),
    -- With style null nothing is checked; a style of another modality is refused.
    add constraint training_class_style_fk foreign key (modality_id, style) references modality_style (modality_id, code);

update training_class c set style = c.variation from modality m
where m.id = c.modality_id and m.name = 'Jiu-Jitsu' and c.variation in ('GI', 'NO_GI');
update training_class set level = variation where variation not in ('GI', 'NO_GI');

-- Only a class that lost Gi or No-Gi changes its name; on the others the text is the same. An active class whose new name is taken in
-- the unit gets a suffix, as in V110: no class is deactivated and no student is moved.
do $$
declare
    target record;
    base text;
    candidate text;
    key text;
    n int;
begin
    for target in
        select id, unit_id, status from training_class where variation in ('GI', 'NO_GI') and style is null order by unit_id, created_at, id
    loop
        -- Same text as TrainingClasses.className: weekdays grouped by start time, as in V73.
        with grouped as (
            select min(weekday) as first_day,
                   array_agg((array['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'])[weekday] order by weekday) as days,
                   extract(hour from starts_at)::int || 'h'
                       || case when extract(minute from starts_at) = 0 then '' else lpad(extract(minute from starts_at)::int::text, 2, '0') end as hour
            from training_class_schedule where class_id = target.id group by starts_at
        ), slots as (
            select string_agg(case when cardinality(days) = 1 then days[1]
                       else array_to_string(days[1:cardinality(days) - 1], ', ') || ' e ' || days[cardinality(days)] end || ' ' || hour,
                       ', ' order by first_day) as text
            from grouped
        )
        select concat_ws(' · ', m.name, a.name, s.text) into base
        from training_class c join modality m on m.id = c.modality_id
        left join age_range a on a.id = c.age_range_id
        cross join slots s
        where c.id = target.id;

        n := 1;
        loop
            candidate := base || case when n = 1 then '' else ' (' || n || ')' end;
            -- Same key as Modalities.normalize.
            key := lower(regexp_replace(normalize(btrim(candidate), NFD), '[' || chr(768) || '-' || chr(879) || ']', '', 'g'));
            exit when target.status <> 'ACTIVE' or not exists (select 1 from training_class
                where unit_id = target.unit_id and name_key = key and status = 'ACTIVE' and id <> target.id);
            n := n + 1;
        end loop;
        update training_class set name = candidate, name_key = key where id = target.id;
        if n > 1 then
            raise notice 'V163: class % got the suffix (%), the generated name was taken', target.id, n;
        end if;
    end loop;
end $$;

alter table training_class drop column variation;

alter table age_range force row level security;
alter table training_class_schedule force row level security;
alter table training_class force row level security;
