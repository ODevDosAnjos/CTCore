-- RN-COB-01 (#651): one due day per unit, 5 to 28, default 10. The modality and the next-charge pointer keep no day of their own:
-- the due date is always the reference month plus the unit day (D1). Each unit gets the most used day of its active modalities
-- (tie: the smaller; outside 5 to 28: the nearest limit, D7; no active modality: 10). Charges already generated do not change (RN-COB-08).
-- Revert (manual, loses the per-modality days): alter table unit_settings add column due_days integer[] not null default '{1,5,10,15}';
--   alter table enrollment_modality add column due_day int, add column next_charge_due_on date;
--   update enrollment_modality em set due_day = s.due_day from unit_settings s where s.unit_id = em.unit_id;
--   alter table enrollment_modality alter column due_day set not null; alter table unit_settings drop column due_day;
alter table unit_settings add column due_day int not null default 10 check (due_day between 5 and 28);

update unit_settings s
set due_day = greatest(5, least(28, (
    select em.due_day from enrollment_modality em
    where em.unit_id = s.unit_id and em.organization_id = s.organization_id and em.status = 'ACTIVE'
    group by em.due_day order by count(*) desc, em.due_day asc limit 1)))
where exists (select 1 from enrollment_modality em where em.unit_id = s.unit_id and em.organization_id = s.organization_id and em.status = 'ACTIVE');

alter table unit_settings drop column due_days;
alter table enrollment_modality drop column due_day, drop column next_charge_due_on;
