-- Synthetic data-deletion request (RF-LGP-02, #118): the first seeded student account of the first organization asked to delete its data, 5 days ago (deadline in 10 days).
-- Fixed id and "on conflict do nothing" make the seed repeatable.
insert into account_deletion_request (id, organization_id, account_id, status, requested_at, due_at, ip)
select md5('ctcore-seed-deletion-request-1')::uuid, l.organization_id, l.account_id, 'OPEN', now() - interval '5 days', now() + interval '10 days', '192.0.2.10'
from account_link l
where l.organization_id = md5('ctcore-seed-org-1')::uuid and l.role = 'STUDENT' and l.status = 'ACTIVE'
order by l.id
limit 1
on conflict do nothing;
