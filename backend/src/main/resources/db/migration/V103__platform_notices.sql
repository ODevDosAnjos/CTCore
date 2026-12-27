-- Issue 142 (RF-PNL-08, RN-PNL-09): notices of the platform (a banner in the management, plus an e-mail for the important ones) and release notes.
-- (a) platform_notice: the platform's own table (no organization, no RLS, like platform_staff). The situation (SCHEDULED, LIVE, ENDED) is computed from the dates
--     and ended_at, never stored. No delete: ending a notice sets ended_at. email_sent_at marks the one e-mail round of an important notice.
-- (b) release_note: the platform's own table too; area is one of the six groups of the management menu.
-- (c) notification_type_check now also accepts PLATFORM_NOTICE (the important notice reaches each Coordinator through the urgent notification).
-- Revert (manual): drop table release_note; drop table platform_notice; restore notification_type_check with the list in V93.
create table platform_notice (
    id            uuid primary key default gen_random_uuid(),
    title         varchar(120) not null check (char_length(title) >= 3),
    body          varchar(500) not null check (char_length(body) >= 5),
    audience      text[] not null check (audience <> '{}' and audience <@ array['COORDINATOR', 'ADMINISTRATOR', 'TEACHER']),
    important     boolean not null,
    starts_on     date not null,
    ends_on       date not null,
    ended_at      timestamptz,
    email_sent_at timestamptz,
    created_by    uuid not null,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    check (ends_on >= starts_on)
);
create index platform_notice_by_start on platform_notice (starts_on desc, created_at desc);

create table release_note (
    id           uuid primary key default gen_random_uuid(),
    published_on date not null,
    area         text not null check (area in ('home', 'operation', 'people', 'finance', 'reports', 'settings')),
    title        varchar(120) not null check (char_length(title) >= 3),
    body         varchar(1000) not null check (char_length(body) >= 5),
    created_by   uuid not null,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
);
create index release_note_by_date on release_note (published_on desc, created_at desc);

alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF', 'PAYMENT_REFUSED', 'PAYMENT_DISPUTED',
        'SUBSCRIPTION_INVOICE_DUE', 'SUBSCRIPTION_STATUS_CHANGE', 'SUBSCRIPTION_COURTESY_ENDING', 'SUBSCRIPTION_PRICE_CHANGE', 'DATA_DELETION_REQUEST',
        'PLATFORM_NOTICE'));

-- The runtime role cannot delete a notice (only ended_at changes).
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'platform_staff' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke delete on platform_notice from %I', grantee_name);
    end loop;
end $$;
