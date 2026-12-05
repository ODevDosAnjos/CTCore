-- RN-MAT-16a (issue 639): chave por unidade para cada pedido pelo portal (troca de turma, nova modalidade e troca de plano).
-- O default liga as unidades que já existem, sem backfill. O encerramento não tem chave.
-- Revert (manual): alter table unit_settings drop column portal_class_change_enabled, drop column portal_new_modality_enabled,
-- drop column portal_plan_change_enabled;
alter table unit_settings
    add column portal_class_change_enabled boolean not null default true,
    add column portal_new_modality_enabled boolean not null default true,
    add column portal_plan_change_enabled boolean not null default true;
