-- Lote de importação fictício da Maré Alta Tijuca (issue 152), sem registros ligados. Idempotente: on conflict do nothing.
insert into import_batch (id, organization_id, unit_id, type, created_by_account_id, created_at, total_rows, imported_rows, error_rows)
values (md5('ctcore-seed-import-batch-1')::uuid, md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-unit-1')::uuid, 'STUDENTS',
        md5('ctcore-seed-account-1')::uuid, timestamptz '2026-09-02 10:00:00-03', 42, 40, 2)
on conflict do nothing;
