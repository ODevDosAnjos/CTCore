-- Issue 1315 (RN-ORG-18): "Aula experimental pelo site" is born off, and the academies that already exist are turned off. Only the switch changes:
-- the requests already received stay in trial_request, and the anonymization of RN-LGP-07 does not read the switch. No server names this column when it
-- creates a unit, so a unit that the previous version creates while this one is published is born off too.
-- Revert (manual; who had it off before is not kept): alter table unit_settings alter column trial_link_enabled set default true and set
-- trial_link_enabled = true again, with row level security not forced around the update.
alter table unit_settings alter column trial_link_enabled set default false;

-- With "force" an owner without BYPASSRLS would see no row and the update below would silently change nothing (same as V157).
alter table unit_settings no force row level security;

update unit_settings set trial_link_enabled = false where trial_link_enabled;

alter table unit_settings force row level security;
