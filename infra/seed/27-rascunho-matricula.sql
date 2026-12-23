-- Rascunho de matrícula (RN-MAT-24, #659, #900): uma pessoa que ainda não é aluna (CPF 168.995.350-09, fictício) parou na etapa Aluno, para o teste
-- manual da retomada pelo CPF. O conteúdo segue o formato do assistente. "on conflict do nothing" deixa o seed repetível.
insert into enrollment_draft (organization_id, cpf, step, data, updated_at, updated_by)
select md5('ctcore-seed-org-1')::uuid, '16899535009', 'STUDENT',
       '{"student": {"cpf": "16899535009", "name": "Rascunho Fictício", "birthDate": "1995-04-12"}, "modalities": [], "units": {}}'::jsonb,
       now(), md5('ctcore-seed-account-1')::uuid
where exists (select 1 from organization where id = md5('ctcore-seed-org-1')::uuid)
on conflict do nothing;
