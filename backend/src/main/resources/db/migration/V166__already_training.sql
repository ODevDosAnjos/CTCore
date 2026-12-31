-- Issue 1270 (RN-MAT-26): "Já treina aqui". Marks the enrollment of who already trained at the academy before the system: no first charge and no enrollment
-- fee, and the student is not counted as new. The informed due date lives in the modality dates (V161) and in the audit, so it needs no column.
-- Revert (manual): alter table enrollment drop column already_training;
alter table enrollment add column already_training boolean not null default false;
