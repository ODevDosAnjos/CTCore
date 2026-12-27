-- #898 (RNF-42): o WhatsApp sai do código na 1.0; o contato da unidade fica telefone e e-mail, e a turma perde o link do grupo.
alter table unit drop column whatsapp;
alter table training_class drop column group_link;
delete from organization_feature where feature_key = 'whatsapp-button';
