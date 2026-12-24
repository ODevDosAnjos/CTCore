-- Issue 925 (RF-COM-04): historico ficticio de e-mails da primeira organizacao (um enviado, um nao entregue e um comunicado), datas relativas. Idempotente.
insert into email_message (id, organization_id, to_email, template, subject, status, created_at, sent_at, last_error, announcement_id)
select md5('ctcore-seed-email-' || e.k)::uuid, md5('ctcore-seed-org-1')::uuid, s.email, e.template, e.subject, e.status, now() - e.ago,
       case when e.status = 'SENT' then now() - e.ago end, e.error, e.announcement
from (select email from student where organization_id = md5('ctcore-seed-org-1')::uuid and email is not null order by email limit 1) s
cross join (values
    (1, 'CHARGE_CREATED', 'Nova cobrança', 'SENT', interval '3 days', null::text, null::uuid),
    (2, 'REMINDER_DUE', 'Sua cobrança vence hoje', 'FAILED', interval '2 days', 'NOT_SENT', null::uuid),
    (3, 'ANNOUNCEMENT', 'Comunicado da academia', 'SENT', interval '5 days', null::text, md5('ctcore-seed-announcement-5')::uuid)
) as e(k, template, subject, status, ago, error, announcement)
on conflict do nothing;
