-- Contas a pagar ficticias (issue 792) na unidade 1 da organizacao 1: fixa, variavel a confirmar, unica paga, vencida e cancelada. Idempotente: on conflict do nothing.
insert into payable (id, organization_id, unit_id, description, category, amount_cents, due_on, due_day, kind, status, recurrence_id, recurrence_active,
                     paid_on, payment_method, paid_by_account_id, paid_at, cancel_reason, canceled_by_account_id, canceled_at, created_by_account_id)
select md5('ctcore-seed-payable-' || p.n)::uuid, md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-unit-1')::uuid, p.description, p.category, p.amount, p.due,
       extract(day from p.due)::int, p.kind, p.status,
       case when p.kind = 'ONE_TIME' then null else md5('ctcore-seed-payable-chain-' || p.n)::uuid end, p.kind <> 'ONE_TIME',
       case when p.status = 'PAID' then p.due end, case when p.status = 'PAID' then 'PIX' end,
       case when p.status = 'PAID' then md5('ctcore-seed-account-1')::uuid end, case when p.status = 'PAID' then p.due::timestamptz end,
       case when p.status = 'CANCELED' then 'ENTERED_BY_MISTAKE' end, case when p.status = 'CANCELED' then md5('ctcore-seed-account-1')::uuid end,
       case when p.status = 'CANCELED' then now() end, md5('ctcore-seed-account-1')::uuid
from (values
    (1, 'Aluguel do tatame', 'RENT', 350000, date_trunc('month', current_date)::date + 9, 'FIXED', 'PAYABLE'),
    (2, 'Conta de energia', 'ENERGY', null, date_trunc('month', current_date)::date + 14, 'VARIABLE', 'PAYABLE'),
    (3, 'Compra de tatames novos', 'MATERIAL_EQUIPMENT', 120000, current_date - 20, 'ONE_TIME', 'PAID'),
    (4, 'Conta de agua', 'WATER', 18000, current_date - 8, 'ONE_TIME', 'PAYABLE'),
    (5, 'Limpeza lancada em duplicidade', 'CLEANING_MAINTENANCE', 25000, current_date + 3, 'ONE_TIME', 'CANCELED')
) as p(n, description, category, amount, due, kind, status)
on conflict do nothing;
