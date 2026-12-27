-- Sugestoes da gestao ficticias (issue 797) da conta 1 na organizacao 1, nas cinco situacoes. Idempotente: on conflict do nothing.
insert into suggestion (id, organization_id, account_id, area, body, status, created_at, updated_at)
select md5('ctcore-seed-suggestion-' || s.n)::uuid, md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-account-1')::uuid, s.area, s.body, s.status,
       now() - s.n * interval '2 days', now() - s.n * interval '2 days'
from (values
    (1, 'finance', 'Relatorio de inadimplencia por unidade, com filtro por faixa de atraso.', 'RECEIVED'),
    (2, 'people', 'Importar alunos de uma planilha ao trocar de sistema.', 'IN_REVIEW'),
    (3, 'operation', 'Chamada pelo celular com leitura de codigo no tatame.', 'PLANNED'),
    (4, 'reports', 'Exportar a frequencia do mes em planilha.', 'DONE'),
    (5, 'settings', 'Tema com as cores da academia no portal do aluno.', 'WONT_DO')
) as s(n, area, body, status)
on conflict do nothing;
