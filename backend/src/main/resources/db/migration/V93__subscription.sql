-- Issue 127 (RN-ASS-06..14, 16, 17, 20..25): platform subscription: prices, subscription, invoices, discounts, refunds and the log of Administrator seats.
-- subscription_price is the platform's own table (no organization, no RLS, like daily_task_run). admin_seat_log is written only by the trigger below.
-- Revert (manual, no data of other items lost): drop view admin_seat; drop table admin_seat_log, subscription_refund, subscription_discount, subscription_invoice,
-- subscription, subscription_price; drop function admin_seat_log_record(), admin_seat_count(uuid); restore notification_type_check with the list in V92.
create table subscription_price (
    id uuid primary key default gen_random_uuid(),
    base_cents bigint not null check (base_cents > 0),
    seat_cents bigint not null check (seat_cents >= 0),
    effective_from date not null unique,
    announced_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);
insert into subscription_price (base_cents, seat_cents, effective_from, announced_at) values (15000, 5000, date '2000-01-01', timestamptz '2000-01-01 00:00:00+00');

create table subscription (
    organization_id uuid primary key references organization(id),
    status text not null check (status in ('AWAITING_PAYMENT', 'ACTIVE', 'COURTESY', 'OVERDUE', 'READ_ONLY', 'SUSPENDED', 'CANCEL_SCHEDULED', 'CANCELED', 'CLOSED')),
    cycle_start date not null,
    cycle_end date not null check (cycle_end > cycle_start), -- exclusive
    cycle_anchor_day smallint not null check (cycle_anchor_day between 1 and 31),
    activated_at timestamptz,
    courtesy_until date,
    cancel_requested_at timestamptz,
    canceled_at timestamptz,
    card_reference text, -- never leaves the server
    renew_automatically boolean not null default false,
    status_changed_at timestamptz not null
);

create table subscription_discount (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization(id),
    kind text not null check (kind in ('PERCENT', 'FIXED')),
    value bigint not null check (value > 0 and (kind <> 'PERCENT' or value <= 100)),
    cycles_total integer check (cycles_total > 0), -- null: no end
    cycles_used integer not null default 0 check (cycles_used >= 0),
    source text not null check (source in ('PANEL', 'COUPON')),
    coupon_id uuid, -- no foreign key: the coupon table belongs to RF-PNL-12
    created_at timestamptz not null default now(),
    ended_at timestamptz,
    unique (organization_id, id)
);

create table subscription_invoice (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization(id),
    cycle_start date not null,
    cycle_end date not null,
    due_date date not null,
    base_cents bigint not null check (base_cents >= 0),
    seats integer not null check (seats >= 0),
    seat_unit_cents bigint not null check (seat_unit_cents >= 0),
    seats_cents bigint not null check (seats_cents >= 0),
    discount_id uuid,
    discount_cents bigint not null default 0 check (discount_cents >= 0),
    total_cents bigint not null check (total_cents >= 0),
    status text not null check (status in ('OPEN', 'PAID', 'REFUNDED')),
    paid_at timestamptz,
    payment_method text check (payment_method in ('PIX', 'CREDIT_CARD', 'BOLETO')),
    gateway_charge_id text,
    created_at timestamptz not null default now(),
    unique (organization_id, cycle_start),
    unique (organization_id, id),
    foreign key (organization_id, discount_id) references subscription_discount(organization_id, id)
);
create index subscription_invoice_open on subscription_invoice (organization_id, status);

create table subscription_refund (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization(id),
    invoice_id uuid not null,
    holder_document_hash text not null unique, -- SHA-256 of the digits: keeps the minimum of personal data (a CPF has little entropy)
    refunded_at timestamptz not null,
    registered_by uuid,
    foreign key (organization_id, invoice_id) references subscription_invoice(organization_id, id)
);

-- No foreign key on organization: the log is history and outlives the cleanups of the tests.
create table admin_seat_log (
    id bigint generated always as identity primary key,
    organization_id uuid not null,
    seats integer not null check (seats >= 0),
    occurred_at timestamptz not null default clock_timestamp()
);
create index admin_seat_log_by_org on admin_seat_log (organization_id, occurred_at);

alter table subscription enable row level security;
alter table subscription force row level security;
create policy organization_scope on subscription
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
alter table subscription_discount enable row level security;
alter table subscription_discount force row level security;
create policy organization_scope on subscription_discount
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
alter table subscription_invoice enable row level security;
alter table subscription_invoice force row level security;
create policy organization_scope on subscription_invoice
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
alter table subscription_refund enable row level security;
alter table subscription_refund force row level security;
create policy organization_scope on subscription_refund
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
-- Not forced: the trigger function (owner rights) writes it; the runtime role only reads its own organization.
alter table admin_seat_log enable row level security;
create policy organization_scope on admin_seat_log for select
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- RN-ASS-21: a seat is an active Administrator in one unit; the Coordinator never takes one. security_invoker: the reader's RLS applies.
create view admin_seat with (security_invoker = true) as
select l.organization_id, l.account_id, l.id as link_id, u.unit_id
from account_link_unit u join account_link l on l.id = u.link_id and l.organization_id = u.organization_id
where l.role = 'ADMINISTRATOR' and l.status = 'ACTIVE'
  and not exists (select 1 from account_link c where c.organization_id = l.organization_id and c.account_id = l.account_id
                  and c.role = 'COORDINATOR' and c.status = 'ACTIVE');

create function admin_seat_count(p_org uuid) returns integer
language sql stable security definer set search_path = public, pg_temp
as $$ select count(*)::integer from admin_seat where organization_id = p_org $$;
revoke all on function admin_seat_count(uuid) from public;

-- RN-ASS-22: at the end of the transaction (deferred), writes the new total only if it changed; a swap that deletes and inserts in one transaction leaves no false peak.
create function admin_seat_log_record() returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
    org uuid := coalesce(new.organization_id, old.organization_id);
    total integer := admin_seat_count(coalesce(new.organization_id, old.organization_id));
    last_total integer;
begin
    select seats into last_total from admin_seat_log where organization_id = org order by id desc limit 1;
    if total is distinct from coalesce(last_total, 0) then
        insert into admin_seat_log (organization_id, seats) values (org, total);
    end if;
    return null;
end $$;
revoke all on function admin_seat_log_record() from public;

create constraint trigger admin_seat_by_unit after insert or update or delete on account_link_unit
    deferrable initially deferred for each row execute function admin_seat_log_record();
create constraint trigger admin_seat_by_link after insert or update of role, status or delete on account_link
    deferrable initially deferred for each row execute function admin_seat_log_record();

insert into admin_seat_log (organization_id, seats)
select organization_id, count(*) from admin_seat group by organization_id;

alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED',
        'SUBSCRIPTION_INVOICE_DUE', 'SUBSCRIPTION_STATUS_CHANGE', 'SUBSCRIPTION_COURTESY_ENDING', 'SUBSCRIPTION_PRICE_CHANGE', 'DATA_DELETION_REQUEST'));

-- Same technique as V85: the runtime role cannot change a refund and cannot write the seat log (only the trigger does).
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'subscription_refund' and privilege_type in ('DELETE', 'UPDATE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete, update on subscription_refund from %I', grantee_name);
    end loop;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'admin_seat_log' and privilege_type in ('INSERT', 'DELETE', 'UPDATE')
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke insert, delete, update on admin_seat_log from %I', grantee_name);
    end loop;
end $$;
