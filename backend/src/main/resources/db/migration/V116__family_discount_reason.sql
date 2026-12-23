-- RN-BEN-09 (#918): the reason FAMILY is now called "Desconto Familiar". Old benefits that only carry the free text "Família" get the code,
-- so they show the new name too; texts that merely mention a family stay as they are, and the audit is not rewritten (D2).

-- Só durante a conversão: o dono das tabelas também é barrado pela política com "force" (como na V115).
alter table benefit no force row level security;
update benefit set reason_code = 'FAMILY', reason = null where reason_code is null and lower(btrim(reason)) in ('família', 'familia');
alter table benefit force row level security;
