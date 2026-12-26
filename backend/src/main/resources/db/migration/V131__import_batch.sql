-- RF-IMP-01, RN-IMP-10 (#152): import batches, the records each one created and the undo of a batch without movement.
-- The runtime role has no DELETE on students, enrollments, charges and graduations (RN-ALU-08), so the undo goes through one security definer function,
-- which only removes what belongs to a batch of the session organization and refuses a batch with movement.
-- Revert (manual, no data to lose outside these objects): drop function undo_import_batch(uuid); drop function import_batch_blocker(uuid);
-- drop function import_batch_records(uuid, text); drop table import_batch_item; drop table import_batch;
-- The import (#153) writes created_at at the end, after the records and their audit: an audit entry later than it means the record was edited.
create table import_batch (
    id uuid primary key,
    organization_id uuid not null references organization(id),
    unit_id uuid not null,
    type text not null check (type in ('STUDENTS', 'OLD_DEBTS', 'TEACHERS', 'CLASSES', 'PLANS', 'GRADUATIONS')),
    created_by_account_id uuid not null references account(id),
    created_at timestamptz not null,
    total_rows int not null check (total_rows >= 0),
    imported_rows int not null check (imported_rows >= 0),
    error_rows int not null check (error_rows >= 0),
    undone_at timestamptz,
    undone_by_account_id uuid references account(id),
    unique (organization_id, id),
    check ((undone_at is null) = (undone_by_account_id is null)),
    foreign key (organization_id, unit_id) references unit(organization_id, id)
);
create index import_batch_unit on import_batch (organization_id, unit_id, created_at desc);

create table import_batch_item (
    batch_id uuid not null,
    organization_id uuid not null references organization(id),
    kind text not null check (kind in ('STUDENT', 'GUARDIAN', 'ENROLLMENT_MODALITY', 'CHARGE', 'GRADUATION', 'TEACHER', 'TRAINING_CLASS', 'PLAN')),
    record_id uuid not null,
    primary key (batch_id, kind, record_id),
    foreign key (organization_id, batch_id) references import_batch(organization_id, id)
);

do $$
declare t text; grantee_name text;
begin
    foreach t in array array['import_batch', 'import_batch_item'] loop
        execute format('alter table %I enable row level security', t);
        execute format('alter table %I force row level security', t);
        execute format($p$create policy organization_scope on %I
            using (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
            with check (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)$p$, t);
        for grantee_name in select distinct grantee from information_schema.role_table_grants
            where table_schema = 'public' and table_name = t and privilege_type = 'DELETE'
              and grantee <> current_user and grantee <> 'PUBLIC' loop
            execute format('revoke delete on %I from %I', t, grantee_name);
        end loop;
    end loop;
end $$;

-- Everything of one kind that goes away with the batch: the listed records plus what only exists because of them (modalities and enrollments of the
-- imported students; automatic open charges of the imported modalities).
create function import_batch_records(p_batch uuid, p_kind text) returns uuid[]
language sql stable set search_path = public, pg_temp as $$
    with org as (select nullif(current_setting('app.organization_id', true), '')::uuid as id),
    item as (select i.kind, i.record_id from import_batch_item i, org where i.organization_id = org.id and i.batch_id = p_batch),
    modality_rows as (
        select em.id, em.enrollment_id from enrollment_modality em, org where em.organization_id = org.id
          and (em.id in (select record_id from item where kind = 'ENROLLMENT_MODALITY')
               or em.student_id in (select record_id from item where kind = 'STUDENT'))),
    found as (
        select record_id as id from item where kind = p_kind
        union select id from modality_rows where p_kind = 'ENROLLMENT_MODALITY'
        union select e.id from enrollment e, org where p_kind = 'ENROLLMENT' and e.organization_id = org.id
            and e.student_id in (select record_id from item where kind = 'STUDENT')
        union select c.id from charge c, org where p_kind = 'CHARGE' and c.organization_id = org.id and c.status = 'OPEN'
            and c.type in ('MONTHLY', 'ENROLLMENT_FEE') and c.created_by_account_id is null
            and c.enrollment_modality_id in (select id from modality_rows))
    select coalesce(array_agg(id), '{}') from found
$$;

-- RN-IMP-10 (D4): why a batch cannot be undone, or null when it can.
create function import_batch_blocker(p_batch uuid) returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare
    org uuid := nullif(current_setting('app.organization_id', true), '')::uuid;
    students uuid[] := import_batch_records(p_batch, 'STUDENT');
    guardians uuid[] := import_batch_records(p_batch, 'GUARDIAN');
    mods uuid[] := import_batch_records(p_batch, 'ENROLLMENT_MODALITY');
    enrollments uuid[] := import_batch_records(p_batch, 'ENROLLMENT');
    charges uuid[] := import_batch_records(p_batch, 'CHARGE');
    grads uuid[] := import_batch_records(p_batch, 'GRADUATION');
    teachers uuid[] := import_batch_records(p_batch, 'TEACHER');
    classes uuid[] := import_batch_records(p_batch, 'TRAINING_CLASS');
    plans uuid[] := import_batch_records(p_batch, 'PLAN');
    imported_at timestamptz;
    touched text[];
begin
    select created_at into imported_at from import_batch where organization_id = org and id = p_batch;

    if exists (select 1 from payment where organization_id = org and (charge_id = any(charges) or student_id = any(students)))
       or exists (select 1 from payment_proof where organization_id = org and (charge_id = any(charges) or student_id = any(students)))
       or exists (select 1 from payment_attempt_charge where organization_id = org and charge_id = any(charges)) then
        return 'PAYMENT';
    end if;

    if exists (select 1 from student_graduation where organization_id = org and id <> all(grads)
               and (student_id = any(students) or corrects_id = any(grads)))
       -- A lot of modalities only (RN-IMP-04): the student is not in the lot, so look at the graduations in the imported modality.
       or exists (select 1 from student_graduation g
                  join enrollment_modality em on em.organization_id = g.organization_id and em.student_id = g.student_id and em.modality_id = g.modality_id
                  where g.organization_id = org and em.id = any(mods) and g.id <> all(grads) and g.created_at > imported_at) then
        return 'GRADUATION';
    end if;

    if exists (select 1 from term_acceptance where organization_id = org and student_id = any(students))
       or exists (select 1 from modality_confirmation where organization_id = org
                  and (student_id = any(students) or enrollment_modality_id = any(mods) or plan_id = any(plans))) then
        return 'ACCEPTANCE';
    end if;

    select array_agg(x::text) into touched from (
        select unnest(students || guardians || mods || enrollments || charges || grads || teachers || classes || plans) as x
        union select id from lesson where organization_id = org and class_id = any(classes)) ids;
    if exists (select 1 from audit_log where organization_id = org and entity_id = any(touched) and actor_type in ('ACCOUNT', 'PORTAL')
               and occurred_at > imported_at and action !~ '(export|download)')
       -- Changes to a modality are audited on the student, with the row id in the data.
       or exists (select 1 from audit_log a
                  join enrollment_modality em on em.organization_id = a.organization_id and a.entity_id = em.student_id::text
                  where a.organization_id = org and em.id = any(mods) and a.entity_type = 'student' and a.actor_type in ('ACCOUNT', 'PORTAL')
                    and a.occurred_at > imported_at and em.id::text in (a.before_data->>'modalityRowId', a.after_data->>'modalityRowId'))
       or exists (select 1 from charge where organization_id = org and status <> 'OPEN'
                  and (id = any(charges) or (enrollment_modality_id = any(mods) and created_by_account_id is null))) then
        return 'EDITED';
    end if;

    if exists (select 1 from charge where organization_id = org and id <> all(charges)
               and (student_id = any(students) or enrollment_modality_id = any(mods) or plan_id = any(plans) or payer_guardian_id = any(guardians)
                    or origin_charge_id = any(charges)))
       or exists (select 1 from benefit where organization_id = org
                  and (student_id = any(students) or enrollment_modality_id = any(mods)))
       or exists (select 1 from portal_request where organization_id = org and (student_id = any(students) or enrollment_modality_id = any(mods)
                  or target_class_id = any(classes) or target_plan_id = any(plans)))
       or exists (select 1 from announcement_student where organization_id = org and student_id = any(students))
       or exists (select 1 from student_guardian where organization_id = org and guardian_id = any(guardians) and student_id <> all(students))
       or exists (select 1 from enrollment_modality where organization_id = org and id <> all(mods)
                  and (primary_class_id = any(classes) or plan_id = any(plans) or next_plan_id = any(plans)))
       or exists (select 1 from enrollment_modality_class where organization_id = org and class_id = any(classes) and modality_row_id <> all(mods))
       or exists (select 1 from training_class where organization_id = org and head_teacher_id = any(teachers) and id <> all(classes))
       or exists (select 1 from training_class_assistant where organization_id = org and teacher_id = any(teachers) and class_id <> all(classes))
       or exists (select 1 from lesson where organization_id = org and class_id <> all(classes)
                  and (teacher_id = any(teachers) or visibility_class_id = any(classes)))
       or exists (select 1 from no_class_day_class where organization_id = org and class_id = any(classes))
       or exists (select 1 from announcement where organization_id = org and class_id = any(classes))
       or exists (select 1 from announcement_class where organization_id = org and class_id = any(classes))
       or exists (select 1 from student_graduation where organization_id = org and teacher_id = any(teachers) and id <> all(grads))
       or exists (select 1 from payable where organization_id = org and teacher_id = any(teachers))
       or exists (select 1 from teacher where organization_id = org and id = any(teachers) and account_id is not null) then
        return 'IN_USE';
    end if;
    return null;
end $$;

-- Deletes in dependency order. A reference this function does not know about raises a foreign key violation and nothing is deleted.
create function undo_import_batch(p_batch uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
    org uuid := nullif(current_setting('app.organization_id', true), '')::uuid;
    students uuid[] := import_batch_records(p_batch, 'STUDENT');
    guardians uuid[] := import_batch_records(p_batch, 'GUARDIAN');
    mods uuid[] := import_batch_records(p_batch, 'ENROLLMENT_MODALITY');
    enrollments uuid[] := import_batch_records(p_batch, 'ENROLLMENT');
    charges uuid[] := import_batch_records(p_batch, 'CHARGE');
    grads uuid[] := import_batch_records(p_batch, 'GRADUATION');
    teachers uuid[] := import_batch_records(p_batch, 'TEACHER');
    classes uuid[] := import_batch_records(p_batch, 'TRAINING_CLASS');
    plans uuid[] := import_batch_records(p_batch, 'PLAN');
begin
    if not exists (select 1 from import_batch where organization_id = org and id = p_batch and undone_at is null)
       or import_batch_blocker(p_batch) is not null then
        raise exception 'import batch cannot be undone' using errcode = '23503';
    end if;
    delete from charge_reminder where organization_id = org and charge_id = any(charges);
    delete from sms_log where organization_id = org and student_id = any(students);
    delete from announcement_read where organization_id = org and student_id = any(students);
    delete from charge where organization_id = org and id = any(charges);
    delete from student_graduation where organization_id = org and id = any(grads);
    delete from enrollment_modality_class where organization_id = org and modality_row_id = any(mods);
    delete from enrollment_modality where organization_id = org and id = any(mods);
    delete from enrollment_start where organization_id = org and enrollment_id = any(enrollments);
    delete from enrollment where organization_id = org and id = any(enrollments);
    delete from student_guardian where organization_id = org and (student_id = any(students) or guardian_id = any(guardians));
    delete from guardian where organization_id = org and id = any(guardians);
    delete from student where organization_id = org and id = any(students);
    delete from lesson where organization_id = org and class_id = any(classes);
    delete from training_class_schedule where organization_id = org and class_id = any(classes);
    delete from training_class_assistant where organization_id = org and class_id = any(classes);
    delete from training_class where organization_id = org and id = any(classes);
    delete from plan_value_history where organization_id = org and plan_id = any(plans);
    delete from plan where organization_id = org and id = any(plans);
    delete from teacher_unit where organization_id = org and teacher_id = any(teachers);
    delete from teacher_modality where organization_id = org and teacher_id = any(teachers);
    delete from teacher where organization_id = org and id = any(teachers);
end $$;
revoke all on function undo_import_batch(uuid) from public;

do $$
declare grantee_name text;
begin
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'import_batch' and privilege_type = 'INSERT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function undo_import_batch(uuid) to %I', grantee_name);
    end loop;
end $$;
