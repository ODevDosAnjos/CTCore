-- Assistente de boas-vindas ja concluido na organizacao de exemplo (issue 149), para o login local nao ser redirecionado. Idempotente: on conflict do nothing.
insert into onboarding (organization_id, current_step, concluded_at, welcome_sent_at, day2_sent_at, day5_sent_at, created_at)
select md5('ctcore-seed-org-1')::uuid, 7, t, t, t, t, t from (values (timestamptz '2026-09-01 12:00:00-03')) as s(t)
on conflict do nothing;
