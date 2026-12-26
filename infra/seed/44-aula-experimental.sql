-- Pedido ficticio de aula experimental na unidade de exemplo (issue 155). Idempotente: on conflict do nothing.
insert into trial_request (id, organization_id, unit_id, contact_name, phone, child_name, child_age, periods, message, source, privacy_version, privacy_accepted_at, created_at)
select md5('ctcore-seed-trial-1')::uuid, md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-unit-1')::uuid, 'Visitante Sintético', '21900000155',
       'Criança Sintética', 9, array['EVENING'], 'Queremos conhecer a academia.', 'LINK', 1, t, t
from (values (timestamptz '2026-12-01 12:00:00-03')) as s(t)
on conflict do nothing;
