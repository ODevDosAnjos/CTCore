-- Aceite ficticio dos Termos e do contrato (versao 1) pelo Coordenador de exemplo (issue 141). Idempotente: on conflict do nothing.
insert into platform_document_acceptance (organization_id, account_id, kind, version, accepted_at, ip)
select md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-account-1')::uuid, k.kind, 1, timestamptz '2026-09-01 12:00:00-03', '127.0.0.1'
from (values ('TERMS'), ('DPA')) as k(kind)
on conflict do nothing;
