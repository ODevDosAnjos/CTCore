-- RN-INA-06 e 07 (issue 110): quando a modalidade foi bloqueada (carência de 2 dias) e a partir de quando o prazo de bloqueio da cobrança recomeça.
alter table enrollment_modality add column blocked_at timestamptz;
alter table charge add column block_from date;
