-- RF-POR-06, RN-COM-11 (#1288): avisos automaticos da aba Avisos do portal, gravados na transacao do fato. portal_notice guarda o texto como foi escrito (sem o
-- nome do aluno); portal_notice_recipient diz quem ve e de qual aluno, com a leitura e a dispensa. Sem chave estrangeira em ref_id, como em notification.
-- O cascade do aluno cobre o desfazer da importacao (V132). Sem dado antigo a converter.
-- Revert (manual): drop table portal_notice_recipient; drop table portal_notice;
create table portal_notice (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    unit_id uuid,
    modality_id uuid references modality(id),
    type text not null check (type in ('CHARGE_CREATED', 'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'PAYMENT_CONFIRMED',
        'PAYMENT_REFUSED', 'PROOF_REFUSED', 'PLAN_PRICE_CHANGED', 'LESSON_CANCELED', 'CLASS_CHANGED', 'CLASS_CLOSED', 'REQUEST_APPROVED', 'REQUEST_REFUSED',
        'REQUEST_EXPIRED', 'REQUEST_CLOSED', 'GRADUATION', 'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'STUDENT_MAJORITY')),
    category text not null check (category in ('FINANCIAL', 'CLASS', 'REQUEST', 'GRADUATION', 'SITUATION')),
    title text not null,
    body text not null,
    ref_type text check (ref_type in ('charge', 'payment_attempt')),
    ref_id uuid,
    ref_date date,
    created_at timestamptz not null,
    unique (organization_id, id),
    foreign key (organization_id, unit_id) references unit(organization_id, id)
);
create index portal_notice_created on portal_notice (organization_id, created_at);

create table portal_notice_recipient (
    organization_id uuid not null references organization(id),
    notice_id uuid not null,
    account_id uuid not null references account(id),
    student_id uuid not null,
    read_at timestamptz,
    dismissed_at timestamptz,
    primary key (notice_id, account_id, student_id),
    foreign key (organization_id, notice_id) references portal_notice(organization_id, id) on delete cascade,
    foreign key (organization_id, student_id) references student(organization_id, id) on delete cascade
);
create index portal_notice_recipient_account on portal_notice_recipient (organization_id, account_id, student_id);
create index portal_notice_recipient_student on portal_notice_recipient (organization_id, student_id);
create index portal_notice_recipient_unread on portal_notice_recipient (organization_id, account_id) where read_at is null and dismissed_at is null;

alter table portal_notice enable row level security;
alter table portal_notice force row level security;
create policy organization_scope on portal_notice
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
alter table portal_notice_recipient enable row level security;
alter table portal_notice_recipient force row level security;
create policy organization_scope on portal_notice_recipient
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- O texto nao muda; no destinatario so a leitura e a dispensa mudam. O DELETE fica (anonimizacao e limpeza de 12 meses).
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name in ('portal_notice', 'portal_notice_recipient') and privilege_type = 'UPDATE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke update on portal_notice, portal_notice_recipient from %I', grantee_name);
        execute format('grant update (read_at, dismissed_at) on portal_notice_recipient to %I', grantee_name);
    end loop;
end $$;
