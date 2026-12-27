-- #913 (RF-COB-02, RN-COM-11): o aviso de cobranca nova fica registrado na cobranca, junto dos lembretes. Nao preenche o passado.
alter table charge_reminder drop constraint charge_reminder_kind_check;
alter table charge_reminder add constraint charge_reminder_kind_check check (kind in ('SCHEDULED', 'BLOCK_WARNING', 'MANUAL', 'CHARGE_CREATED'));
-- A limpeza de email_message (30 dias) nao pode ser barrada por quem so aponta para a mensagem.
alter table charge_reminder drop constraint charge_reminder_email_message_id_fkey;
alter table charge_reminder add constraint charge_reminder_email_message_id_fkey foreign key (email_message_id) references email_message(id) on delete set null;
