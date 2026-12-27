-- Issue 1190 (RN-ASS-21, 22): a seat only counts in an active unit, and deactivating the unit writes the new total to admin_seat_log.
-- No new table, policy or grant: "create or replace view" keeps the grants, and the trigger function is the one from V93.
-- Revert (manual): drop trigger admin_seat_by_unit_active on unit; restore the view admin_seat from V93.
create or replace view admin_seat with (security_invoker = true) as
select l.organization_id, l.account_id, l.id as link_id, u.unit_id
from account_link_unit u join account_link l on l.id = u.link_id and l.organization_id = u.organization_id
join unit x on x.id = u.unit_id and x.organization_id = u.organization_id
where l.role = 'ADMINISTRATOR' and l.status = 'ACTIVE' and x.active
  and not exists (select 1 from account_link c where c.organization_id = l.organization_id and c.account_id = l.account_id
                  and c.role = 'COORDINATOR' and c.status = 'ACTIVE');

create constraint trigger admin_seat_by_unit_active after update of active on unit
    deferrable initially deferred for each row when (old.active is distinct from new.active) execute function admin_seat_log_record();

-- Units deactivated before this migration. The peak of the current cycle does not change (RN-ASS-23). With "force" an owner without BYPASSRLS would see no row.
alter table unit no force row level security;
alter table account_link no force row level security;
alter table account_link_unit no force row level security;
insert into admin_seat_log (organization_id, seats)
select g.organization_id, admin_seat_count(g.organization_id)
from (select distinct on (organization_id) organization_id, seats from admin_seat_log order by organization_id, id desc) g
where exists (select 1 from unit x where x.organization_id = g.organization_id and not x.active)
  and g.seats <> admin_seat_count(g.organization_id);
alter table account_link_unit force row level security;
alter table account_link force row level security;
alter table unit force row level security;
