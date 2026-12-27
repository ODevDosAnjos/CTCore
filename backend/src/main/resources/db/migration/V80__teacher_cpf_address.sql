-- RF-PRO-03 (issue 660): CPF e endereco opcionais do professor, vistos so pela gestao (RN-PRO-04). CPF so com digitos, sem unicidade;
-- o endereco e todo nulo ou todo preenchido (so o complemento e opcional).
-- Revert (manual): alter table teacher drop constraint teacher_address_complete; alter table teacher drop column cpf, drop column postal_code,
-- drop column street, drop column number, drop column complement, drop column district, drop column city, drop column state;
alter table teacher
    add column cpf text check (cpf ~ '^[0-9]{11}$'),
    add column postal_code text,
    add column street text,
    add column number text,
    add column complement text,
    add column district text,
    add column city text,
    add column state text,
    add constraint teacher_address_complete check (
        (postal_code is null and street is null and number is null and district is null and city is null and state is null)
        or (postal_code is not null and street is not null and number is not null and district is not null and city is not null and state is not null));
