-- RF-ASS-01 (#128): e-mail das faturas, editado em Assinatura > Pagamento. Titular e documento ja existem (holder_name, holder_document).
-- Revert (manual): alter table organization drop column billing_email;
alter table organization add column billing_email text check (billing_email is null or char_length(billing_email) <= 254);
