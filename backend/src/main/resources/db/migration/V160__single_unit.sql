-- Issue 1268: one unit per academy (RN-ORG-04). The database refuses a second unit, also between concurrent calls, and the unit takes the
-- name of the organization (D3). The public address (short_name) does not change, so links already shared keep working.
-- New TERMS and DPA versions only swap the old names (D9) and do not ask anybody to accept again (same as V149).
-- Revert (manual): drop index unit_one_per_organization; delete the TERMS and DPA versions added here. The old unit names are not kept.
-- With "force" an owner without BYPASSRLS would see no row (same as V142).
alter table organization no force row level security;
alter table unit no force row level security;

-- Stops instead of choosing or deleting a unit. The message carries only the count, never academy data.
do $$
declare repeated integer;
begin
    select count(*) into repeated from (select organization_id from unit group by organization_id having count(*) > 1) r;
    if repeated > 0 then
        raise exception 'Issue 1268: % organization(s) with more than one unit. There is now one unit per academy, and this migration neither picks nor deletes a unit: nothing was changed. Leave one unit per organization (a development database can be recreated) and run it again.', repeated;
    end if;
end $$;

create unique index unit_one_per_organization on unit (organization_id);

update unit u set name = o.name from organization o where o.id = u.organization_id and u.name <> o.name;

alter table unit force row level security;
alter table organization force row level security;

with current as (select version, body from platform_document where kind = 'TERMS' order by version desc limit 1),
old as (select 'um valor único por organização' as text),
clause as (select 'um valor único por academia' as text)
insert into platform_document (kind, version, body, published_at, requires_acceptance)
select 'TERMS', current.version + 1, replace(current.body, old.text, clause.text), timestamptz '2026-12-30 00:00:00-03', false
from current, old, clause
where strpos(current.body, old.text) > 0;

with current as (select version, body from platform_document where kind = 'DPA' order by version desc limit 1),
old as (select 'exige que o Coordenador libere' as text),
clause as (select 'exige que o Dono libere' as text)
insert into platform_document (kind, version, body, published_at, requires_acceptance)
select 'DPA', current.version + 1, replace(current.body, old.text, clause.text), timestamptz '2026-12-30 00:00:00-03', false
from current, old, clause
where strpos(current.body, old.text) > 0;
