-- Issue 1174 (RN-PLA-05, RN-BEN-04): a cobrança guarda o tipo e o valor do benefício com que nasceu; o reajuste usa esses, não os de hoje.
-- Revert (manual): alter table charge drop constraint charge_benefit_terms_check, drop column benefit_type, drop column benefit_value;
alter table charge add column benefit_type text, add column benefit_value bigint;

-- Só durante o preenchimento: com "force", o dono das tabelas também é barrado pela política.
alter table charge no force row level security;
alter table benefit no force row level security;

-- Cobrança que já existe: o benefício de hoje, se ele explica o desconto gravado; senão (editado depois), um desconto fixo igual ao que foi descontado.
update charge c
set benefit_type = case when t.explains then t.type else 'AMOUNT' end,
    benefit_value = case when t.explains then t.value else c.benefit_cents end
from (select x.id, b.type, b.value,
             x.benefit_cents = least(x.plan_cents, case b.type when 'PERCENT' then (x.plan_cents * b.value + 50) / 100 else b.value end) as explains
      from charge x join benefit b on b.id = x.benefit_id
      where x.type <> 'READJUSTMENT_DIFF') t
where t.id = c.id;
-- A diferença de reajuste não tem desconto próprio: copia o da cobrança de origem.
update charge d
set benefit_type = o.benefit_type, benefit_value = o.benefit_value
from charge o
where o.id = d.origin_charge_id and d.type = 'READJUSTMENT_DIFF' and d.benefit_id is not null;

-- RN-COB-04: mensalidade aberta que um reajuste antigo deixou em R$ 0,00.
update charge
set status = 'CANCELED', reason_code = 'OTHER', reason = 'Valor zerado pelo reajuste do plano', canceled_at = now()
where type = 'MONTHLY' and status = 'OPEN' and amount_cents = 0;

alter table benefit force row level security;
alter table charge force row level security;

-- "is not null" explícito: um check de resultado nulo passaria.
alter table charge add constraint charge_benefit_terms_check check (
    case when benefit_id is null then benefit_type is null and benefit_value is null
         else benefit_type is not null and benefit_value is not null
              and (benefit_type = 'PERCENT' and benefit_value between 1 and 100 or benefit_type = 'AMOUNT' and benefit_value >= 0)
    end);
