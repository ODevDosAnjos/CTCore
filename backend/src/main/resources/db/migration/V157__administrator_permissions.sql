-- Issue 1287 (RN-ACE-32): the Owner chooses, per Administrator link, whether it refunds, cancels charges and sees revenue. Links of Administrators
-- that are active today keep what they already had; every other link starts without the three, and so does a link inserted by the previous server.
-- Revert (manual): alter table account_link drop column can_refund, drop column can_cancel_charge, drop column can_see_revenue;
-- With "force" an owner without BYPASSRLS would see no row and the update below would silently change nothing (same as V142).
alter table account_link no force row level security;

alter table account_link
    add column can_refund boolean not null default false,
    add column can_cancel_charge boolean not null default false,
    add column can_see_revenue boolean not null default false;

update account_link set can_refund = true, can_cancel_charge = true, can_see_revenue = true
where role = 'ADMINISTRATOR' and status = 'ACTIVE';

alter table account_link force row level security;
