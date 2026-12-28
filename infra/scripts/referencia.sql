-- Base de referência do desempenho (issue 112, RNF-01, RNF-38): 200 organizações; a primeira com 10 unidades, 2.000 alunos e 5 anos de cobranças.
-- Só dados fictícios, só para um banco separado (ctcore_perf), com o usuário da migração e o esquema já migrado. NÃO é arquivo de infra/seed.
-- Idempotente (ids por md5, on conflict do nothing). Escala: set perf.orgs / perf.units / perf.students / perf.months antes de rodar (o ReferenceDataIT usa poucos).
-- Organização n = md5('ctcore-perf-org-' || n). Contas em .test: os hashes e o segredo das duas etapas são os de teste de infra/seed/03-contas.sql e 25-duas-etapas-local.sql.

create temp view perf as select
    coalesce(nullif(current_setting('perf.orgs', true), ''), '200')::int as orgs,
    coalesce(nullif(current_setting('perf.units', true), ''), '10')::int as units,
    coalesce(nullif(current_setting('perf.students', true), ''), '2000')::int as students,
    coalesce(nullif(current_setting('perf.months', true), ''), '60')::int as months,
    md5('ctcore-perf-org-1')::uuid as org;

-- ---- organizações ----
insert into organization (id, name, billing_email)
select md5('ctcore-perf-org-' || n)::uuid, 'Academia Referência ' || n, 'faturas-' || n || '@referencia.example'
from perf, generate_series(1, perf.orgs) n on conflict do nothing;

insert into organization_settings (organization_id)
select md5('ctcore-perf-org-' || n)::uuid from perf, generate_series(1, perf.orgs) n on conflict do nothing;

insert into organization_limits (organization_id)
select md5('ctcore-perf-org-' || n)::uuid from perf, generate_series(1, perf.orgs) n on conflict do nothing;

-- Unidade k da organização n. Só a primeira organização tem perf.units unidades; as demais têm uma.
create temp view perf_unit as
select n, k, md5('ctcore-perf-org-' || n)::uuid as org, md5('ctcore-perf-unit-' || n || '-' || k)::uuid as id
from perf, generate_series(1, perf.orgs) n, generate_series(1, perf.units) k where n = 1 or k = 1;

insert into unit (id, organization_id, name, short_name, city, address, created_at)
select id, org, 'Referência ' || n || ' · Unidade ' || k, 'ref-' || n || '-' || k, 'Rio de Janeiro', 'Rua Sintética, ' || k, now() - interval '6 years'
from perf_unit on conflict do nothing;

-- Sem pagamento online: chave Pix sempre à mostra e bloqueio por atraso valendo.
insert into unit_settings (organization_id, unit_id, pix_key, payment_online_disabled, teacher_permissions)
select org, id, 'pix-' || n || '-' || k || '@referencia.example', true, array[true, true, true, true, true] from perf_unit on conflict do nothing;

insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, activated_at, status_changed_at)
select md5('ctcore-perf-org-' || n)::uuid, 'ACTIVE', date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month')::date, 1, now(), now()
from perf, generate_series(1, perf.orgs) n on conflict do nothing;

insert into subscription_invoice (id, organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, discount_cents, total_cents, status, paid_at, payment_method)
select md5('ctcore-perf-invoice-' || n)::uuid, md5('ctcore-perf-org-' || n)::uuid, date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month')::date,
       current_date, 15000, 0, 5000, 0, 0, 15000, 'PAID', now(), 'PIX'
from perf, generate_series(1, perf.orgs) n on conflict do nothing;

insert into organization_modality (organization_id, modality_id, active)
select perf.org, m.id, true from perf join modality m on m.name in ('Jiu-Jitsu', 'Judô', 'Muay Thai') on conflict do nothing;

insert into unit_modality (organization_id, unit_id, modality_id, offered)
select u.org, u.id, m.id, true from perf_unit u join modality m on m.name in ('Jiu-Jitsu', 'Judô', 'Muay Thai') where u.n = 1 on conflict do nothing;

-- ---- contas: 1 Coordenador, 2 Administrador (metade das unidades), 3 Professor, 4 aluno de portal (aluno 1), 5 Dono da plataforma ----
insert into account (id, email, name, password_hash, status)
select md5('ctcore-perf-account-' || n)::uuid, email, name, hash, 'ACTIVE'
from (values
    (1, 'perf.coordenador@ctcore.test', 'Coordenação Referência', '$argon2id$v=19$m=16384,t=2,p=1$R01awtXDO1K0iD+JNeZQzw$izLQNYeLUpNBoIdr1b4InNNL6X+E4ynTXw97BIk8Yug'),
    (2, 'perf.admin@ctcore.test', 'Administração Referência', '$argon2id$v=19$m=16384,t=2,p=1$LkI1B26R7o87vfgNEQFKKw$HxCM61LXMPDcRtReQQfw6nIjjD5nUf7vmcXdQN1yn5g'),
    (3, 'perf.professor@ctcore.test', 'Professor Referência', '$argon2id$v=19$m=16384,t=2,p=1$BDXaKn87Sv6pAnU6IcFJ1w$j+eL8MIIH+IylBPIH+h/Nq9TOUN69G1AO4lo4jLpsAc'),
    (4, 'perf.aluno@ctcore.test', 'Aluno Referência', '$argon2id$v=19$m=16384,t=2,p=1$lm87s+r8WMFhC0x0AL2myw$4Q9pM93uM6Cyl06LP5zE2EjdRykwMdHVs6qJTeYQTEQ'),
    (5, 'perf.dono@ctcore.test', 'Dono Referência', '$argon2id$v=19$m=16384,t=2,p=1$LkI1B26R7o87vfgNEQFKKw$HxCM61LXMPDcRtReQQfw6nIjjD5nUf7vmcXdQN1yn5g')
) a(n, email, name, hash) on conflict do nothing;

insert into account_two_factor (account_id, secret_encrypted, enabled_at)
select md5('ctcore-perf-account-' || n)::uuid, 'tuOhPdVkbkSAFgW1ytCe6oXHrhLrMm2QZt6PmQ5xBIT2pNbt2R18OzRL5s+1cpyu', now()
from (values (1), (5)) a(n) on conflict do nothing;

insert into account_link (id, account_id, organization_id, role, status, starts_on)
select md5('ctcore-perf-link-' || n)::uuid, md5('ctcore-perf-account-' || n)::uuid, perf.org, role, 'ACTIVE', current_date - 1800
from perf, (values (1, 'COORDINATOR'), (2, 'ADMINISTRATOR'), (3, 'TEACHER'), (4, 'STUDENT')) l(n, role) on conflict do nothing;

insert into platform_staff (account_id, role) select md5('ctcore-perf-account-5')::uuid, 'OWNER' on conflict do nothing;

insert into account_link_unit (link_id, organization_id, unit_id)
select md5('ctcore-perf-link-2')::uuid, u.org, u.id from perf, perf_unit u where u.n = 1 and u.k <= greatest(1, perf.units / 2)
union all select md5('ctcore-perf-link-3')::uuid, u.org, u.id from perf_unit u where u.n = 1 and u.k = 1
on conflict do nothing;

-- ---- professores, turmas e planos: 3 por unidade, um por modalidade (k = unidade, m = modalidade 1 a 3) ----
create temp view perf_offer as
select u.k, m.m, u.org, u.id as unit_id, md.id as modality_id, md.name as modality,
       md5('ctcore-perf-teacher-' || u.k || '-' || m.m)::uuid as teacher_id,
       md5('ctcore-perf-class-' || u.k || '-' || m.m)::uuid as class_id,
       md5('ctcore-perf-plan-' || u.k || '-' || m.m)::uuid as plan_id
from perf_unit u cross join (values (1, 'Jiu-Jitsu'), (2, 'Judô'), (3, 'Muay Thai')) m(m, name) join modality md on md.name = m.name
where u.n = 1;

insert into teacher (id, organization_id, name, name_key, email, status, account_id)
select teacher_id, org, 'Professor ' || k || ' ' || modality, lower('professor ' || k || ' ' || modality), 'prof-' || k || '-' || m || '@referencia.example', 'ACTIVE',
       case when k = 1 and m = 1 then md5('ctcore-perf-account-3')::uuid end
from perf_offer on conflict do nothing;

insert into teacher_unit (organization_id, teacher_id, unit_id) select org, teacher_id, unit_id from perf_offer on conflict do nothing;
insert into teacher_modality (organization_id, teacher_id, modality_id) select org, teacher_id, modality_id from perf_offer on conflict do nothing;

insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, capacity, head_teacher_id, status)
select class_id, org, unit_id, modality || ' · Turma ' || k, lower(modality || ' · turma ' || k), modality_id, 30, teacher_id, 'ACTIVE'
from perf_offer on conflict do nothing;

insert into training_class_schedule (organization_id, class_id, weekday, starts_at, ends_at)
select org, class_id, d, make_time(17 + m, 0, 0), make_time(18 + m, 0, 0) from perf_offer, (values (1), (3)) w(d) on conflict do nothing;

-- Aulas de 8 semanas atrás a 8 à frente (segundas e quartas).
insert into lesson (id, organization_id, unit_id, class_id, lesson_date, starts_at, ends_at, teacher_id)
select md5('ctcore-perf-lesson-' || o.class_id || '-' || d::date)::uuid, o.org, o.unit_id, o.class_id, d::date, make_time(17 + o.m, 0, 0), make_time(18 + o.m, 0, 0), o.teacher_id
from perf_offer o, generate_series(current_date - 56, current_date + 56, interval '1 day') d
where extract(isodow from d) in (1, 3) on conflict do nothing;

insert into plan (id, organization_id, unit_id, modality_id, name, name_key, value_cents, status)
select plan_id, org, unit_id, modality_id, modality || ' · Livre', lower(modality || ' · livre'), 15000 + m * 1000, 'ACTIVE' from perf_offer on conflict do nothing;

-- ---- alunos (todos adultos) ----
insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, email, phone, created_at, account_id)
select md5('ctcore-perf-student-' || n)::uuid, perf.org, md5('ctcore-perf-unit-1-' || (1 + (n - 1) % perf.units))::uuid,
       'Aluno Sintético ' || lpad(n::text, 4, '0'), 'aluno sintetico ' || lpad(n::text, 4, '0'), date '1990-01-01' + n % 3000,
       'aluno-' || n || '@referencia.example', '+55 21 90000-' || lpad((n % 10000)::text, 4, '0'), now() - interval '5 years',
       case when n = 1 then md5('ctcore-perf-account-4')::uuid end
from perf, generate_series(1, perf.students) n on conflict do nothing;

insert into enrollment (id, organization_id, student_id, enrolled_at)
select md5('ctcore-perf-enrollment-' || n)::uuid, perf.org, md5('ctcore-perf-student-' || n)::uuid, now() - interval '5 years'
from perf, generate_series(1, perf.students) n on conflict do nothing;

insert into term_acceptance (id, organization_id, student_id, kind, event, version, account_id, accepted_at, ip)
select md5('ctcore-perf-term-' || n || k.kind)::uuid, perf.org, md5('ctcore-perf-student-' || n)::uuid, k.kind, 'ACCEPTED', 1,
       md5('ctcore-perf-account-1')::uuid, now() - interval '5 years', '192.0.2.10'
from perf, generate_series(1, perf.students) n, (values ('ENROLLMENT'), ('IMAGE_USE')) k(kind) on conflict do nothing;

-- Matrícula por modalidade: todos têm uma; o aluno 1 e um a cada quatro têm duas.
create temp view perf_em as
select s.n, md5('ctcore-perf-em-' || s.n || '-' || e.e)::uuid as id, o.org, o.unit_id, o.modality_id, o.class_id, o.plan_id, 15000 + o.m * 1000 as cents
from (select n from perf, generate_series(1, perf.students) n) s
join (values (1), (2)) e(e) on e.e = 1 or s.n % 4 = 1
cross join perf
join perf_offer o on o.k = 1 + (s.n - 1) % perf.units and o.m = 1 + (s.n + e.e) % 3;

insert into enrollment_modality (id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, plan_id, status, started_at)
select id, org, md5('ctcore-perf-enrollment-' || n)::uuid, md5('ctcore-perf-student-' || n)::uuid, unit_id, modality_id, class_id, plan_id, 'ACTIVE', now() - interval '5 years'
from perf_em on conflict do nothing;

-- ---- cobranças: uma por mês e matrícula. Em aberto: a mais antiga do aluno 1, os 3 últimos meses de um a cada 20 e o mês corrente de um a cada 3. ----
insert into charge (id, organization_id, unit_id, student_id, type, enrollment_modality_id, plan_id, reference_month, due_on, tolerance_days, plan_cents, benefit_cents,
                    amount_cents, status, origin, created_at, notified_at)
select md5('ctcore-perf-charge-' || e.id || '-' || i)::uuid, e.org, e.unit_id, md5('ctcore-perf-student-' || e.n)::uuid, 'MONTHLY', e.id, e.plan_id, r.month, r.month + 4, 5,
       e.cents, 0, e.cents,
       case when (e.n = 1 and i = perf.months - 1) or (e.n % 20 = 0 and i < 3) or (i = 0 and e.n % 3 = 0) then 'OPEN' else 'PAID' end,
       'GENERATION', r.month, now()
from perf, perf_em e, generate_series(0, perf.months - 1) i,
     lateral (select (date_trunc('month', current_date) - make_interval(months => i))::date as month) r
on conflict do nothing;

insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at, registered_by_account_id)
select md5('ctcore-perf-payment-' || c.id)::uuid, c.organization_id, c.id, c.student_id, c.unit_id, c.amount_cents,
       (array['CASH', 'PIX_KEY', 'CARD_MACHINE', 'TRANSFER', 'PIX_MP', 'CREDIT_CARD'])[1 + abs(hashtext(c.id::text)) % 6], 'MANAGEMENT',
       least(c.due_on + time '15:00', now() - interval '1 hour'), md5('ctcore-perf-account-' || (1 + abs(hashtext(c.id::text)) % 2))::uuid
from charge c join perf on c.organization_id = perf.org where c.status = 'PAID' on conflict do nothing;

insert into receipt (id, organization_id, payment_id, unit_id, number, code)
select md5('ctcore-perf-receipt-' || p.id)::uuid, p.organization_id, p.id, p.unit_id, row_number() over (partition by p.unit_id order by p.paid_at, p.id),
       upper(substr(md5(p.id::text), 1, 16))
from payment p join perf on p.organization_id = perf.org on conflict do nothing;

insert into receipt_counter (unit_id, organization_id, last_number)
select r.unit_id, r.organization_id, max(r.number) from receipt r join perf on r.organization_id = perf.org group by r.unit_id, r.organization_id on conflict do nothing;

-- Comprovantes pendentes: as cobranças abertas do mês corrente dos alunos múltiplos de 6.
insert into payment_proof (id, organization_id, charge_id, student_id, unit_id, file_key, content_type, sent_by_account_id, sent_at)
select md5('ctcore-perf-proof-' || c.id)::uuid, c.organization_id, c.id, c.student_id, c.unit_id, 'perf-proof-' || c.id || '.png', 'image/png',
       md5('ctcore-perf-account-4')::uuid, now() - make_interval(mins => (abs(hashtext(c.id::text)) % 10000))
from charge c join perf on c.organization_id = perf.org
join student s on s.id = c.student_id
where c.status in ('OPEN', 'IN_REVIEW') and c.reference_month = date_trunc('month', current_date)::date and right(s.name, 4)::int % 6 = 0 on conflict do nothing;

update charge c set status = 'IN_REVIEW' from perf, payment_proof p
where p.charge_id = c.id and p.status = 'PENDING' and c.organization_id = perf.org and c.status = 'OPEN';

-- ---- o resto das listas: notificações (30 dias), auditoria, comunicados, contas a pagar, pedidos e e-mails ----
insert into notification (id, organization_id, link_id, unit_id, type, ref_type, ref_id, params, created_at)
select md5('ctcore-perf-notification-' || l.n || '-' || i)::uuid, perf.org, md5('ctcore-perf-link-' || l.n)::uuid, md5('ctcore-perf-unit-1-1')::uuid, 'PAYMENT_RECEIVED',
       'payment', md5('ctcore-perf-ref-' || i)::uuid, jsonb_build_object('studentName', 'Aluno Sintético', 'amountCents', 15000), now() - make_interval(mins => i * 20)
from perf, (values (1), (2), (3)) l(n), generate_series(1, perf.students) i on conflict do nothing;

insert into audit_log (id, organization_id, unit_id, actor_type, actor_id, actor_profile, action, entity_type, entity_id, occurred_at)
select md5('ctcore-perf-audit-' || n || '-' || i)::uuid, perf.org, md5('ctcore-perf-unit-1-' || (1 + (n - 1) % perf.units))::uuid, 'ACCOUNT', md5('ctcore-perf-account-1')::uuid,
       'COORDINATOR', (array['student.updated', 'payment.registered', 'charge.canceled'])[1 + i % 3], 'student', md5('ctcore-perf-student-' || n)::uuid::text,
       now() - make_interval(days => i * 3, mins => n % 600)
from perf, generate_series(1, perf.students) n, generate_series(1, case when n = 1 then 500 else 30 end) i on conflict do nothing;

insert into announcement (id, organization_id, unit_id, target_kind, type, title, body, sent_at, recipient_count, author_account_id, created_at)
select md5('ctcore-perf-announcement-' || i)::uuid, perf.org, md5('ctcore-perf-unit-1-' || (1 + i % perf.units))::uuid, 'UNIT', 'GENERAL', 'Comunicado ' || i,
       'Texto sintético.', now() - make_interval(days => i), 200, md5('ctcore-perf-account-1')::uuid, now() - make_interval(days => i)
from perf, generate_series(1, perf.students / 4) i on conflict do nothing;

insert into payable (id, organization_id, unit_id, description, category, amount_cents, due_on, due_day, kind, status)
select md5('ctcore-perf-payable-' || u.k || '-' || i || '-' || c.c)::uuid, u.org, u.id, 'Despesa sintética ' || c.c, c.category, 100000,
       (date_trunc('month', current_date) - make_interval(months => i - 1))::date + 9, 10, 'ONE_TIME', 'PAYABLE'
from perf, perf_unit u, generate_series(0, perf.months - 1) i, (values (1, 'RENT'), (2, 'ENERGY'), (3, 'WATER'), (4, 'MATERIAL_EQUIPMENT'), (5, 'CLEANING_MAINTENANCE')) c(c, category)
where u.n = 1 on conflict do nothing;

insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, reason, status, requested_by_account_id, ip, created_at)
select md5('ctcore-perf-request-' || e.n)::uuid, e.org, md5('ctcore-perf-student-' || e.n)::uuid, e.unit_id, 'CLOSURE', e.id, 'SCHEDULE', 'OPEN',
       md5('ctcore-perf-account-4')::uuid, '192.0.2.10', now() - make_interval(hours => e.n)
from perf_em e, perf where e.n % 10 = 3 and e.n % 4 <> 1 on conflict do nothing;

insert into email_message (id, organization_id, to_email, template, subject, status, created_at, sent_at)
select md5('ctcore-perf-email-' || i)::uuid, perf.org, 'aluno-' || i || '@referencia.example', 'CHARGE_CREATED', 'Assunto sintético', 'SENT',
       now() - make_interval(mins => i), now() - make_interval(mins => i)
from perf, generate_series(1, perf.students * 10) i on conflict do nothing;

drop view perf_em;
drop view perf_offer;
drop view perf_unit;
drop view perf;
analyze;
