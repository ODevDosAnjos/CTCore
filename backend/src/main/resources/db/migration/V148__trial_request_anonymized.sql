-- Issue 1197 (RN-LGP-07): a request that did not become an enrollment loses its personal data at the end of the organization's term (TrialRetentionJob).
-- No existing row changes here: the columns accept null, the mark starts null and the constraint asks of these rows what they already have.
-- Revert (manual; the removed data does not come back): drop the constraint and the column; not null only returns if no row is anonymized.
alter table trial_request alter column contact_name drop not null;
alter table trial_request alter column phone drop not null;
alter table trial_request add column anonymized_at timestamptz;
alter table trial_request add constraint trial_request_anonymized_check check (
    case when anonymized_at is null then contact_name is not null and phone is not null
         else num_nonnulls(contact_name, phone, child_name, child_age, message) = 0 end);
