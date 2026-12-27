-- RN-PLA-07 (#653): the plan name is generated from modality, weekly frequency and the optional age range; the unit keeps at most
-- one active plan per (modality, frequency, age range). Frequency accepts 1. Existing names are recomputed; active plans that would
-- collide first get the organization age range whose name appears as a word in the old name (only when exactly one does); those that
-- still collide keep only the oldest active and the others are deactivated (D3, listed by raise notice).
-- Revert (manual, loses the age range of each plan; deactivated plans stay deactivated):
--   drop index plan_unit_offer; alter table plan drop column age_range_id;
--   alter table plan drop constraint plan_weekly_frequency_check, add constraint plan_weekly_frequency_check check (weekly_frequency in (2, 3));
--   create unique index plan_unit_modality_name on plan (unit_id, modality_id, name_key) where status = 'ACTIVE';
alter table plan add column age_range_id uuid references age_range(id);
alter table plan drop constraint plan_weekly_frequency_check;
alter table plan add constraint plan_weekly_frequency_check check (weekly_frequency in (1, 2, 3));
alter table plan drop constraint plan_name_check;
alter table plan add constraint plan_name_check check (char_length(btrim(name)) between 2 and 200);
drop index plan_unit_modality_name;

-- Words of the old normalized name, padded, so ' infantil ' matches a whole word.
with words as (
    select p.id, p.organization_id, p.unit_id, p.modality_id, coalesce(p.weekly_frequency, 0) as freq,
           ' ' || regexp_replace(p.name_key, '[^a-z0-9]+', ' ', 'g') || ' ' as words
    from plan p where p.status = 'ACTIVE'
), matched as (
    select w.id, min(a.id::text)::uuid as age_range_id
    from words w
    join age_range a on a.organization_id = w.organization_id
        and w.words like '% ' || btrim(regexp_replace(a.name_key, '[^a-z0-9]+', ' ', 'g')) || ' %'
    where exists (select 1 from words o where o.id <> w.id and o.unit_id = w.unit_id and o.modality_id = w.modality_id and o.freq = w.freq)
    group by w.id
    having count(*) = 1
)
update plan p set age_range_id = m.age_range_id from matched m where p.id = m.id;

update plan p set name = m.name || ' · ' || coalesce(p.weekly_frequency || 'x por semana', 'Livre')
    || coalesce(' · ' || (select a.name from age_range a where a.id = p.age_range_id), '')
from modality m where m.id = p.modality_id;
-- Same key as Modalities.normalize: no accents (combining marks U+0300 to U+036F after NFD), lower case.
update plan set name_key = lower(regexp_replace(normalize(btrim(name), NFD), '[' || chr(768) || '-' || chr(879) || ']', '', 'g'));

do $$
declare
    loser uuid;
begin
    for loser in
        select id from (
            select id, row_number() over (partition by unit_id, modality_id, coalesce(weekly_frequency, 0),
                coalesce(age_range_id, '00000000-0000-0000-0000-000000000000'::uuid) order by created_at, id) as n
            from plan where status = 'ACTIVE') r
        where n > 1
    loop
        update plan set status = 'INACTIVE' where id = loser;
        raise notice 'V71: plan % deactivated (same modality, frequency and age range as an older active plan)', loser;
    end loop;
end $$;

-- RN-PLA-07: one active plan per modality, frequency and age range in the unit.
create unique index plan_unit_offer on plan (unit_id, modality_id, coalesce(weekly_frequency, 0),
    coalesce(age_range_id, '00000000-0000-0000-0000-000000000000'::uuid)) where status = 'ACTIVE';
