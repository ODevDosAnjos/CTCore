-- Um chamado fictício ao suporte na primeira organização (issue 134). Idempotente: on conflict do nothing.
insert into support_ticket (id, organization_id, account_id, role, screen, message, created_at)
values (md5('ctcore-seed-support-ticket-1')::uuid, md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-account-1')::uuid,
        'COORDINATOR', '/', 'Chamado fictício de demonstração.', timestamptz '2026-09-12 10:00:00-03')
on conflict do nothing;
