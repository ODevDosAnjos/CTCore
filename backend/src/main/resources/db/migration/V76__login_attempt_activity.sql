-- RN-ACE-25 (issue 631): atividade recente da conta. A tentativa guarda o aparelho, e o login certo e a sessão encerrada por
-- outro aparelho (RN-ACE-23) também viram registro. Sem preenchimento retroativo.
-- Desfazer: nova migração que apaga as linhas SIGNED_IN e SESSION_REPLACED, volta o check da V11 e remove a coluna device.
alter table login_attempt add column device text;
alter table login_attempt drop constraint login_attempt_result_check;
alter table login_attempt add constraint login_attempt_result_check
    check (result in ('SUCCESS', 'WRONG_PASSWORD', 'LOCKED', 'IP_LIMITED', 'CHALLENGE_FAILED', 'RESET_REQUEST', 'WRONG_CODE',
        'SIGNED_IN', 'SESSION_REPLACED'));
