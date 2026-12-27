-- Issue 1011 (RF-PNL-12): the panel writes the coupon table (V98 had left the runtime role read only) and lists each coupon with who used it.
-- platform_coupons() runs with the owner's rights because signup is read together with subscription_discount, subscription and organization (RLS); it returns only
-- the id and the name of each organization (RN-PNL-01). locked: a sign-up (even pending) or a discount already points to the coupon, so its terms cannot change.
-- Revert (manual): drop function platform_coupons(); revoke insert, update on coupon from the runtime role.
create function platform_coupons()
returns table (id uuid, code text, kind text, value bigint, cycles_total integer, valid_until date, max_uses integer, active boolean, created_at timestamptz,
               locked boolean, organizations jsonb)
language sql stable security definer set search_path = public, pg_temp
as $$
    select c.id, c.code, c.kind, c.value, c.cycles_total, c.valid_until, c.max_uses, c.active, c.created_at,
        exists (select 1 from signup s where s.coupon_id = c.id) or exists (select 1 from subscription_discount d where d.coupon_id = c.id),
        coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name, o.id)
            from organization o where exists (select 1 from subscription_discount d join subscription s on s.organization_id = d.organization_id
                where d.organization_id = o.id and d.coupon_id = c.id and s.activated_at is not null)), '[]'::jsonb)
    from coupon c
$$;

do $$
declare grantee_name text;
begin
    execute 'revoke all on function platform_coupons() from public';
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'coupon' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant insert, update on coupon to %I', grantee_name);
        execute format('grant execute on function platform_coupons() to %I', grantee_name);
    end loop;
end $$;
