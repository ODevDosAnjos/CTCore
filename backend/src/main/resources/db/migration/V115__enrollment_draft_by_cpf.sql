-- RN-MAT-24 (#900, D2): o rascunho passa a ser identificado por organização e CPF (o aluno novo só nasce na conclusão). Os rascunhos de aluno com CPF
-- são convertidos; os de aluno sem CPF se perdem (estado temporário).
-- Revert (manual): drop table enrollment_draft; recriar pela V74.
alter table enrollment_draft add column id uuid not null default gen_random_uuid(), add column cpf text;

-- Só durante a cópia: o dono das tabelas também é barrado pela política com "force".
alter table enrollment_draft no force row level security;
alter table student no force row level security;
update enrollment_draft d set cpf = s.cpf from student s where s.organization_id = d.organization_id and s.id = d.student_id;
delete from enrollment_draft where cpf is null;
alter table student force row level security;
alter table enrollment_draft force row level security;

alter table enrollment_draft drop constraint enrollment_draft_pkey;
alter table enrollment_draft drop column student_id;
alter table enrollment_draft alter column cpf set not null;
alter table enrollment_draft add primary key (id), add constraint enrollment_draft_cpf_key unique (organization_id, cpf);
