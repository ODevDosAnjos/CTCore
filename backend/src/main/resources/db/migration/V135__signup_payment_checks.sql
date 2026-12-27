-- Issue 1175 (RN-CAD-02, RN-CAD-03, RN-CAD-08): what the payment of a sign-up checks again, and the accounts that paid and could not enter.
-- Revert (manual): drop function coupon_use_refusal(uuid, text); alter table signup drop column coupon_refused;
-- revoke update (duplicate_confirmed) on signup from the runtime role. The accounts stay active.

-- RN-CAD-08: why the coupon is no longer valid, once the screen has shown it; null while the screen still shows the discount.
alter table signup add column coupon_refused text check (coupon_refused in ('EXHAUSTED', 'ALREADY_USED'));

-- Only the limit and the earlier use: coupon_check answers INACTIVE and EXPIRED first, and those keep the discount (RF-PNL-12).
-- It returns the reason only, never data of another organization.
create function coupon_use_refusal(p_coupon uuid, p_document text)
returns text
language sql stable security definer set search_path = public, pg_temp
as $$
    select case
        when c.max_uses is not null and c.max_uses <= (
                select count(distinct d.organization_id) from subscription_discount d
                join subscription s on s.organization_id = d.organization_id
                where d.coupon_id = c.id and s.activated_at is not null) then 'EXHAUSTED'
        when exists (
                select 1 from subscription_discount d
                join subscription s on s.organization_id = d.organization_id
                join organization o on o.id = d.organization_id
                where d.coupon_id = c.id and s.activated_at is not null and o.holder_document = p_document) then 'ALREADY_USED'
        end
    from coupon c where c.id = p_coupon
$$;

do $$
declare grantee_name text;
begin
    revoke all on function coupon_use_refusal(uuid, text) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'signup' and privilege_type = 'INSERT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function coupon_use_refusal(uuid, text) to %I', grantee_name);
        execute format('grant update (duplicate_confirmed, coupon_refused) on signup to %I', grantee_name);
    end loop;
end $$;

-- RN-CAD-03: only this defect leaves an invited account, without a password, with an active link. Active, it gets the "forgot my password" link.
-- With "force" the owner would see no link at all, so it is lifted during the update.
alter table account_link no force row level security;
update account a set status = 'ACTIVE'
where a.status = 'INVITED' and a.password_hash is null
  and exists (select 1 from account_link l where l.account_id = a.id and l.status = 'ACTIVE');
alter table account_link force row level security;
