-- Issue 925 (RF-COM-04): historico dos e-mails da organizacao. announcement_id liga a linha ao comunicado (sem FK: a limpeza nao pode ser barrada) e
-- email_message passa a ter row-level security. Sem contexto de organizacao tudo e visivel (reenvio, limpeza e devolucao leem todas as organizacoes).
-- Revert (manual): drop policy organization_scope on email_message; alter table email_message disable row level security;
-- drop index email_message_history; alter table email_message drop column announcement_id;
alter table email_message add column announcement_id uuid;
create index email_message_history on email_message (organization_id, created_at desc);

alter table email_message enable row level security;
alter table email_message force row level security;
create policy organization_scope on email_message
    using (organization_id is null or nullif(current_setting('app.organization_id', true), '') is null
           or organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id is null or nullif(current_setting('app.organization_id', true), '') is null
           or organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
