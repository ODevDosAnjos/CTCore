-- Uma liberação de suporte já vencida na primeira organização fictícia (issue 133). Idempotente: on conflict do nothing.
insert into support_grant (id, organization_id, granted_by_account_id, granted_at, expires_at)
values (md5('ctcore-seed-support-grant-1')::uuid, md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-account-1')::uuid,
        timestamptz '2026-09-10 09:00:00-03', timestamptz '2026-09-11 09:00:00-03')
on conflict do nothing;
