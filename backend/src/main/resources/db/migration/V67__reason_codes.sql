-- RNF-47: every reason becomes a code from a list; the free text only exists for OTHER (3 to 200 characters). Old rows keep code null and their text.
-- Revert (manual, loses only the codes): alter table audit_log drop column reason_code; alter table charge drop column reason_code;
--   alter table benefit drop column reason_code, drop column end_reason_code; alter table enrollment_start drop column fee_exempt_reason_code;
--   alter table no_class_day drop column reason_code; alter table payment_proof drop column refusal_reason_code; alter table portal_request drop column response_code, drop column reason_text;
--   alter table enrollment_modality drop column end_reason_text;
alter table audit_log add column reason_code text;
alter table charge add column reason_code text;
alter table benefit add column reason_code text, add column end_reason_code text;
alter table enrollment_start add column fee_exempt_reason_code text;
alter table no_class_day add column reason_code text;
alter table payment_proof add column refusal_reason_code text;
alter table portal_request add column response_code text, add column reason_text text check (reason_text is null or char_length(btrim(reason_text)) between 3 and 200);
alter table enrollment_modality add column end_reason_text text check (end_reason_text is null or char_length(btrim(end_reason_text)) between 3 and 200);

-- A row with only a code has no text: the old "required text" rules look at the code too.
alter table benefit alter column reason drop not null;
alter table benefit drop constraint benefit_reason_check;
alter table benefit add check (reason is null or char_length(btrim(reason)) between 2 and 200);
alter table no_class_day alter column reason drop not null;
do $$
declare c text;
begin
    for c in select conname from pg_constraint where conrelid = 'payment_proof'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%refusal_reason IS NOT NULL%' loop
        execute format('alter table payment_proof drop constraint %I', c);
    end loop;
end $$;
alter table payment_proof add check ((status = 'REFUSED') = (refusal_reason is not null or refusal_reason_code is not null));
