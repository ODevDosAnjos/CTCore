-- Issue 155 (RF-AEX-01, RN-AEX-01..05, 10): the trial class requests of a unit. A request is not a student, person, account or charge.
-- Revert (manual, the requests are lost): drop function public_trial_unit(text); drop table trial_request; restore signup_attempt_kind_check (V101)
-- and notification_type_check (V129).
create table trial_request (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization(id),
    unit_id uuid not null,
    contact_name text not null check (btrim(contact_name) <> ''),
    phone text not null check (phone ~ '^[0-9]{11}$'),
    child_name text,
    child_age int check (child_age between 1 and 17),
    modality_id uuid references modality(id), -- null: "Ainda não sei"
    periods text[] not null default '{}' check (periods <@ array['MORNING', 'AFTERNOON', 'EVENING']),
    message text,
    source text not null check (source in ('LINK', 'DIRECTORY', 'MANAGEMENT')),
    status text not null default 'RECEIVED'
        check (status in ('RECEIVED', 'SCHEDULED', 'CONFIRMED', 'DONE', 'NO_SHOW', 'CANCELED', 'ENROLLED', 'NO_RESPONSE')),
    over_limit boolean not null default false,
    privacy_version int not null,
    privacy_accepted_at timestamptz not null,
    created_at timestamptz not null,
    check ((child_name is null) = (child_age is null)),
    foreign key (organization_id, unit_id) references unit(organization_id, id)
);
create index trial_request_by_phone on trial_request (organization_id, unit_id, phone);

alter table trial_request enable row level security;
alter table trial_request force row level security;
create policy organization_scope on trial_request
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- The public address /aula/{short name} arrives without an organization: this returns only which unit owns the name, current or old (RN-ORG-15).
create function public_trial_unit(p_short text)
returns table (organization_id uuid, unit_id uuid, short_name text)
language sql stable security definer set search_path = public, pg_temp
as $$
    select u.organization_id, u.id, u.short_name from unit u
    where u.short_name = p_short
       or u.id in (select h.unit_id from unit_short_name_history h where h.short_name = p_short)
    order by (u.short_name = p_short) desc
    limit 1
$$;

do $$
declare grantee_name text;
begin
    revoke all on function public_trial_unit(text) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'unit' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function public_trial_unit(text) to %I', grantee_name);
    end loop;
end $$;

alter table signup_attempt drop constraint signup_attempt_kind_check;
alter table signup_attempt add constraint signup_attempt_kind_check check (kind in ('SIGNUP', 'COUPON', 'CONFIRM', 'PAY', 'TRIAL'));

alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED',
        'SUBSCRIPTION_INVOICE_DUE', 'SUBSCRIPTION_STATUS_CHANGE', 'SUBSCRIPTION_COURTESY_ENDING', 'SUBSCRIPTION_PRICE_CHANGE', 'DATA_DELETION_REQUEST',
        'PLATFORM_NOTICE', 'PAYMENT_DUPLICATE', 'PAYMENT_UNMATCHED', 'MODALITY_REACTIVATED', 'SUBSCRIPTION_PRICE_CANCELED', 'TRIAL_REQUEST'));
