-- RF-ORG-01 / RF-ORG-04 (#627): dados públicos da organização (site e redes) e da unidade (apresentação, Instagram, horário e fotos).
-- As duas tabelas já têm RLS por organização; as colunas novas herdam a política (D6). Fotos guardam só o nome do arquivo no armazenamento.
-- Reversão: alter table organization drop column website, drop column instagram, drop column facebook, drop column youtube;
--           alter table unit drop column about, drop column instagram, drop column opening_hours, drop column cover_photo, drop column photos;
alter table organization
    add column website varchar(200) check (char_length(website) >= 1),
    add column instagram varchar(200) check (char_length(instagram) >= 1),
    add column facebook varchar(200) check (char_length(facebook) >= 1),
    add column youtube varchar(200) check (char_length(youtube) >= 1);

alter table unit
    add column about varchar(300) check (char_length(about) >= 1),
    add column instagram varchar(200) check (char_length(instagram) >= 1),
    add column opening_hours jsonb not null default '[]' check (jsonb_typeof(opening_hours) = 'array'),
    add column cover_photo varchar(200),
    add column photos text[] not null default '{}' check (cardinality(photos) <= 6);
