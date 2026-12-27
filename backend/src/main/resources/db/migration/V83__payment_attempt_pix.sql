-- RF-PAG-03 (issue 99, RN-PAG-06): the Pix copy-and-paste code from the provider and the end of its 30-minute validity, kept on the attempt so a retry
-- with the same key returns the same code and the portal countdown does not change on reopen. Not valid: attempts created before this migration have no code.
-- Revert (manual): alter table payment_attempt drop constraint payment_attempt_pix_check, drop column pix_code, drop column expires_at.
alter table payment_attempt
    add column pix_code text,
    add column expires_at timestamptz;
alter table payment_attempt
    add constraint payment_attempt_pix_check check ((method = 'PIX') = (pix_code is not null and expires_at is not null)) not valid;
