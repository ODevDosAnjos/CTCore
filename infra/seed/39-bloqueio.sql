-- Situacao por modalidade (issue 109): o aluno ficticio 38 fica com a modalidade bloqueada por atraso e a mensalidade vencida ha 40 dias. Idempotente.
update enrollment_modality set status = 'BLOCKED_OVERDUE' where id = md5('ctcore-seed-enrollment-modality-s38')::uuid and status = 'ACTIVE';
update charge set due_on = current_date - 40, period_start = current_date - 40, period_end = (current_date - 40 + interval '1 month')::date where id = md5('ctcore-seed-charge-m-38')::uuid and status = 'OPEN' and due_on > current_date - 40;
