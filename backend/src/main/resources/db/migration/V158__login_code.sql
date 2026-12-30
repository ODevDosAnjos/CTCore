-- Issue 1286. RN-ACE-19: a sessão de 30 dias continua depois de fechar o navegador; o Professor sai das 12 horas e da sessão única (RN-ACE-23).
-- RN-ACE-30: entrar com um código por e-mail, só para Aluno e Responsável. Do código fica só o hash (Argon2); o texto do e-mail nunca é gravado.
-- Revert (manual): drop function purge_expired_login_codes(timestamptz); drop table account_login_code;
--   alter table account_session drop column cookie_until; e, depois de apagar as linhas com os valores novos, voltar
--   login_attempt_result_check (V76) e email_message_template_check (V150).
create table account_login_code (
    id              uuid primary key default gen_random_uuid(),
    account_id      uuid not null references account (id) on delete cascade,
    code_hash       text not null,
    created_at      timestamptz not null,
    expires_at      timestamptz not null,
    failed_attempts int not null default 0 check (failed_attempts between 0 and 5),
    used_at         timestamptz,
    canceled_at     timestamptz,
    check (expires_at > created_at)
);
create index account_login_code_account on account_login_code (account_id);
create index account_login_code_expires on account_login_code (expires_at);
-- Um código aberto por conta: pedir outro cancela o anterior, e o banco garante.
create unique index account_login_code_open on account_login_code (account_id) where used_at is null and canceled_at is null;

alter table account_login_code enable row level security;
alter table account_login_code force row level security;
create policy account_scope on account_login_code
    using (account_id = nullif(current_setting('app.account_id', true), '')::uuid)
    with check (account_id = nullif(current_setting('app.account_id', true), '')::uuid);

-- A limpeza diária passa por todas as contas e a política só mostra uma por vez: a função, no molde da V155, só apaga o que já venceu.
create function purge_expired_login_codes(p_now timestamptz) returns integer
language sql security definer set search_path = public, pg_temp
as $$ with gone as (delete from account_login_code where expires_at <= p_now returning 1) select count(*)::integer from gone $$;
revoke all on function purge_expired_login_codes(timestamptz) from public;
do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'account_login_code' and privilege_type = 'SELECT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function purge_expired_login_codes(timestamptz) to %I', grantee_name);
    end loop;
end $$;

-- Até quando vale o cookie entregue ao navegador; vazio: ele some ao fechar o navegador.
alter table account_session add column cookie_until timestamptz;

alter table login_attempt drop constraint login_attempt_result_check;
alter table login_attempt add constraint login_attempt_result_check
    check (result in ('SUCCESS', 'WRONG_PASSWORD', 'LOCKED', 'IP_LIMITED', 'CHALLENGE_FAILED', 'RESET_REQUEST', 'WRONG_CODE',
        'SIGNED_IN', 'SESSION_REPLACED', 'CODE_REQUEST', 'WRONG_EMAIL_CODE'));

alter table email_message drop constraint email_message_template_check;
alter table email_message add constraint email_message_template_check
    check (template in ('INVITE', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'NEW_ACCESS', 'COORDINATION_TRANSFERRED',
                        'EMAIL_CHANGE', 'EMAIL_CHANGED', 'GUARDIAN_UNLINKED', 'STUDENT_MAJORITY', 'PAYMENT_CONFIRMED',
                        'CHARGE_CREATED', 'PLAN_RATE_ADJUSTED', 'READJUSTMENT_DIFF', 'ANNOUNCEMENT',
                        'REMINDER_BEFORE', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'BLOCK_WARNING', 'NOTIFICATION_URGENT', 'WELCOME', 'PORTAL_REQUEST',
                        'PROOF_REFUSED', 'PAYMENT_REFUSED', 'GRADUATION', 'SIGNUP_CONFIRM', 'SIGNUP_REMINDER', 'SUGGESTION',
                        'MODALITY_BLOCKED', 'MODALITY_REACTIVATED', 'MODALITY_ENDED', 'PLATFORM_INVITE', 'PLATFORM_ADDED',
                        'ONBOARDING_WELCOME', 'ONBOARDING_CLASSES', 'ONBOARDING_PAYMENT',
                        'LESSON_CANCELED', 'CLASS_CHANGED', 'CLASS_CLOSED', 'TERM_PENDING', 'TWO_FACTOR_RESET', 'SUPPORT_TICKET',
                        'LOGIN_CODE', 'LOGIN_CODE_PASSWORD'));

-- As sessões abertas na área do Professor deixam de ser de gestão. Com "force", o dono sem BYPASSRLS não veria vínculo nenhum e nada mudaria.
alter table account_link no force row level security;
update account_session set area = 'PORTAL'
where area = 'MANAGEMENT' and active_link_id in (select id from account_link where role = 'TEACHER');
alter table account_link force row level security;
