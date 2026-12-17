-- Rascunho de matrícula (RN-MAT-24, #659): o aluno 5 (sem matrícula) tem uma matrícula interrompida na etapa Modalidades, para o teste manual da retomada.
-- O conteúdo segue o formato do assistente (modalidades e isenções por unidade), vazio. "on conflict do nothing" deixa o seed repetível.
insert into enrollment_draft (organization_id, student_id, step, data, updated_at, updated_by)
select md5('ctcore-seed-org-1')::uuid, md5('ctcore-seed-student-5')::uuid, 'MODALITIES', '{"modalities": [], "units": {}}'::jsonb, now(), md5('ctcore-seed-account-1')::uuid
where exists (select 1 from student where id = md5('ctcore-seed-student-5')::uuid)
on conflict do nothing;
