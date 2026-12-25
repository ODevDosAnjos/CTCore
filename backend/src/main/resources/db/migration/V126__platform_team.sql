-- Issue 145 (RF-PNL-11, RN-PNL-11): the panel invites and deactivates the platform staff (V96 had left the runtime role read only).
-- platform_staff_rows() runs with the owner's rights because account_two_factor has row-level security; it lists only active members.
-- Revert (manual): drop function platform_staff_rows(); revoke insert, update on platform_staff from the runtime role; restore
-- email_message_template_check with the list in V120.
create function platform_staff_rows()
returns table (account_id uuid, name text, email text, role text, two_factor boolean, last_access_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
    select a.id, a.name::text, a.email::text, s.role,
        exists (select 1 from account_two_factor t where t.account_id = a.id and t.enabled_at is not null), a.last_access_at
    from platform_staff s join account a on a.id = s.account_id
    where s.active
$$;

do $$
declare grantee_name text;
begin
    execute 'revoke all on function platform_staff_rows() from public';
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'platform_staff' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant insert, update on platform_staff to %I', grantee_name);
        execute format('grant execute on function platform_staff_rows() to %I', grantee_name);
    end loop;
end $$;

alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION',
                        'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'PLATFORM_INVITE', 'PLATFORM_ADDED'));
