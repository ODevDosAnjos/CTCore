-- RF-PNL-07 (issue 141): versions of the platform text models and the re-acceptance of the Coordinator.
-- A published version never changes: the runtime role has no UPDATE and no DELETE on either table.
-- Revert (manual): drop tables platform_document_acceptance, platform_document;
create table platform_document (
    id uuid primary key default gen_random_uuid(),
    kind text not null check (kind in ('TERMS', 'DPA', 'PRIVACY', 'ENROLLMENT', 'IMAGE_USE', 'WELCOME', 'ANNOUNCEMENT_CANCELED_CLASS',
        'ANNOUNCEMENT_TEACHER_CHANGE', 'ANNOUNCEMENT_SCHEDULE_CHANGE', 'ANNOUNCEMENT_NO_CLASS_DAY', 'ANNOUNCEMENT_GENERAL')),
    version int not null check (version > 0),
    subject text check (char_length(subject) <= 150),
    body text not null check (char_length(body) <= 50000),
    published_by_account_id uuid, -- no foreign key: the versions outlive test clean-ups of account
    published_at timestamptz not null default now(),
    -- Race guard: two simultaneous publications cannot share a number (the code answers 409).
    unique (kind, version)
);

create table platform_document_acceptance (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organization(id),
    account_id uuid not null references account(id),
    kind text not null check (kind in ('TERMS', 'DPA')),
    version int not null check (version > 0),
    accepted_at timestamptz not null,
    ip text,
    unique (organization_id, account_id, kind, version)
);

alter table platform_document_acceptance enable row level security;
alter table platform_document_acceptance force row level security;
create policy organization_scope on platform_document_acceptance
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

-- RF-LGP-01: "Baixar meus dados" reads the acceptances of the account in every organization (read only, as in V63).
create policy platform_document_acceptance_of_account on platform_document_acceptance for select
    using (account_id = nullif(current_setting('app.account_id', true), '')::uuid);

-- Same technique as V38: take UPDATE and DELETE back from every grantee other than the owner.
do $$
declare t text; grantee_name text;
begin
    foreach t in array array['platform_document', 'platform_document_acceptance'] loop
        for grantee_name in select distinct grantee from information_schema.role_table_grants
            where table_schema = 'public' and table_name = t and privilege_type in ('DELETE', 'UPDATE')
              and grantee <> current_user and grantee <> 'PUBLIC' loop
            execute format('revoke update, delete on %I from %I', t, grantee_name);
        end loop;
    end loop;
end $$;

-- Version 1: the texts the site already showed (terms, privacy) and a draft of the data processing agreement (D9).
-- The other models keep the text of the code as their version 1.
insert into platform_document (kind, version, body, published_at) values
('TERMS', 1, '## 1. O que é o ctcore

Uma plataforma de gestão para academias de artes marciais, com portal para alunos e responsáveis.

## 2. Assinatura

Cobrada todo mês: a base da organização mais uma vaga por Administrador, conforme a página de preços.

## 3. Reembolso

Reembolso integral se pedido em até 7 dias do primeiro pagamento, uma vez por CNPJ ou CPF.

## 4. Cancelamento

Vale até o fim do ciclo pago. Depois, a exportação fica disponível por 30 dias.', '2026-09-01T12:00:00-03:00'),
('DPA', 1, '## 1. Partes e papéis

A academia é a controladora dos dados pessoais dos seus alunos e responsáveis. O ctcore é o operador e trata esses dados em nome dela, seguindo as suas instruções.

## 2. Finalidade

Os dados são tratados apenas para prestar o serviço de gestão da academia: cadastro, matrícula, cobrança, frequência, graduação e comunicação.

## 3. Dados de saúde

O ctcore não guarda dados de saúde. Existe só o contato de emergência.

## 4. Acesso de suporte

A equipe do ctcore só acessa dados da academia quando necessário para o suporte, e o acesso fica registrado.

## 5. Cópia e exclusão

A academia e os titulares podem pedir cópia e exclusão dos dados. Após o cancelamento, a exportação fica disponível por 30 dias.', '2026-09-01T12:00:00-03:00'),
('PRIVACY', 1, '## Quem trata os dados

Cada academia é a controladora dos dados dos seus alunos. O ctcore trata os dados em nome dela, conforme contrato.

## O que não guardamos

Dados de saúde. Existe só o contato de emergência.

## Seus direitos

Pedir cópia e exclusão dos dados pelo portal ou por privacidade@ctcore.com.br.', '2026-09-01T12:00:00-03:00');
