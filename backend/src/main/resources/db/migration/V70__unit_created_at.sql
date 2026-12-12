-- RF-COB-08 (#652): the unit keeps its creation instant, the lower bound of the daily receipts calendar.
-- Units created before this migration get the organization entry date (D5).
-- Revert (manual, loses the creation dates): alter table unit drop column created_at;
alter table unit add column created_at timestamptz;
update unit u set created_at = o.joined_at from organization o where o.id = u.organization_id;
alter table unit alter column created_at set not null, alter column created_at set default now();
