-- RN-MAT-24 (#659, D1): a matrícula em andamento fica guardada no servidor, uma por aluno: a etapa do assistente e os dados de Modalidades e do Resumo.
-- O conteúdo é opaco para o servidor (revalidado inteiro na conclusão) e é apagado de verdade ao concluir ou descartar: não é dado com história.
-- Revert (manual): drop table enrollment_draft;
create table enrollment_draft (
    organization_id uuid not null references organization(id),
    student_id uuid not null,
    step text not null check (step in ('STUDENT', 'MODALITIES', 'SUMMARY')),
    data jsonb not null,
    updated_at timestamptz not null,
    updated_by uuid not null,
    primary key (organization_id, student_id),
    foreign key (organization_id, student_id) references student(organization_id, id)
);

alter table enrollment_draft enable row level security;
alter table enrollment_draft force row level security;
create policy organization_scope on enrollment_draft
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
