-- RN-BEN-06, RN-BEN-08, RN-NOT-04 (#654): there is no "high benefit" nor "teacher discount". Benefits marked with a teacher become the
-- ordinary benefit with reason "Professor da academia" (D3; the old reason text is dropped, the audit keeps the history), the column goes
-- away (with its foreign key and index) and HIGH_BENEFIT notifications are deleted and no longer accepted.
-- Revert (manual, loses which benefits were teacher discounts and the deleted notifications):
--   alter table benefit add column teacher_id uuid;
--   alter table benefit add constraint benefit_teacher_fk foreign key (organization_id, teacher_id) references teacher(organization_id, id);
--   create index benefit_teacher_active on benefit (teacher_id) where status = 'ACTIVE';
--   recreate notification_type_check with 'HIGH_BENEFIT' (as in V50).
update benefit set reason_code = 'ACADEMY_TEACHER', reason = null where teacher_id is not null;
alter table benefit drop column teacher_id;

delete from notification where type = 'HIGH_BENEFIT';
alter table notification drop constraint notification_type_check;
alter table notification add constraint notification_type_check
    check (type in ('PAYMENT_RECEIVED', 'STUDENT_MAJORITY', 'EMAIL_PROBLEM', 'INVITE_PENDING',
        'CLOSURE_REQUEST', 'MP_DISCONNECTED', 'SUBSCRIPTION_OVERDUE', 'PORTAL_REQUEST', 'PAYMENT_PROOF'));
