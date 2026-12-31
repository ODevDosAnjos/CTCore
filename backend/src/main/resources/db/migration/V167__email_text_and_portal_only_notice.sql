-- Issue 1289 (RN-COM-11): every e-mail keeps a plain text version next to the HTML, erased together with it. A new charge that only goes to the
-- portal notices records channel PORTAL.
-- Revert (manual): alter table email_message drop column body_text; delete from charge_reminder where channel = 'PORTAL' (as the table owner) and
-- recreate charge_reminder_channel_check with ('EMAIL', 'SMS').
alter table email_message add column body_text text;

alter table charge_reminder drop constraint charge_reminder_channel_check;
alter table charge_reminder add constraint charge_reminder_channel_check check (channel in ('EMAIL', 'SMS', 'PORTAL'));
