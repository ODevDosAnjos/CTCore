-- Cupons ficticios do cadastro (issue 146): um valido, um vencido e um esgotado (max_uses 0). Idempotente: on conflict do nothing.
insert into coupon (code, kind, value, cycles_total, valid_until, max_uses, active) values
    ('BEMVINDO10', 'PERCENT', 10, 3, null, null, true),
    ('VENCIDO', 'PERCENT', 20, 1, date '2020-01-01', null, true),
    ('ESGOTADO', 'FIXED', 5000, 2, null, 0, true)
on conflict do nothing;
