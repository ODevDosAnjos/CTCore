-- Issue 799 (RN-COM-01): comunicado aos alunos selecionados, de uma unidade so; os alunos ficam em announcement_student, no molde de announcement_class (V45).
-- Revert (manual): drop table announcement_student; restore announcement_target_check and announcement_target_kind_check without STUDENTS (V45 text).
alter table announcement drop constraint announcement_target_kind_check;
alter table announcement add constraint announcement_target_kind_check check (target_kind in ('CLASS', 'CLASSES', 'MODALITY', 'UNIT', 'ORGANIZATION', 'STUDENTS'));
alter table announcement drop constraint announcement_target_check;
alter table announcement add constraint announcement_target_check check (
    (target_kind = 'CLASS' and class_id is not null and modality_id is null and unit_id is not null)
    or (target_kind in ('CLASSES', 'STUDENTS') and class_id is null and modality_id is null and unit_id is not null)
    or (target_kind = 'MODALITY' and modality_id is not null and class_id is null)
    or (target_kind = 'UNIT' and unit_id is not null and class_id is null and modality_id is null)
    or (target_kind = 'ORGANIZATION' and unit_id is null and class_id is null and modality_id is null));

create table announcement_student (
    organization_id uuid not null references organization(id),
    announcement_id uuid not null,
    student_id uuid not null,
    primary key (announcement_id, student_id),
    foreign key (organization_id, announcement_id) references announcement(organization_id, id) on delete cascade,
    foreign key (organization_id, student_id) references student(organization_id, id)
);
create index announcement_student_by_student on announcement_student (organization_id, student_id);
alter table announcement_student enable row level security;
alter table announcement_student force row level security;
create policy organization_scope on announcement_student
    using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
    with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);

do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'announcement_student' and privilege_type = 'UPDATE'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('revoke update on announcement_student from %I', grantee_name);
    end loop;
end $$;
