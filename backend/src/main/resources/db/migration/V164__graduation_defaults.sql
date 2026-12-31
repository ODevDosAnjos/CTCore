-- Issue 1318 (RN-GRA-01): um padrão de graduação por modalidade no catálogo, e o topo do Jiu-Jitsu segundo o documento da IBJJF de novembro de 2026.
-- Só muda o padrão do catálogo: as cópias das academias (graduation_level) e as graduações dos alunos não mudam.
-- O padrão entra só na modalidade que ainda não tem nenhum nível, para não apagar o que foi criado pelo painel (RF-PNL-05).
-- Revert (manual): delete from modality_default_level where modality_id in (select id from modality where name in ('Judô', 'Karatê', 'Taekwondo',
-- 'Muay Thai', 'Kickboxing', 'Capoeira', 'Luta Livre', 'Krav Magá')) (perde as edições feitas depois pelo painel); no Jiu-Jitsu, apagar
-- "Vermelha e branca" e devolver os dois vizinhos a "Coral" (#FF4040 e #000000, 31 anos) e "Vermelha" (41 anos), ajustando a posição.
insert into modality_default_level (modality_id, position, name, color, secondary_color, max_degree, min_age, max_age, kids)
select m.id, v.position, v.name, v.color, v.secondary_color, v.max_degree, v.min_age, v.max_age, v.kids
from (values
    ('Judô', 0, 'Branca', '#FFFFFF', null, 0, null, null, false),
    ('Judô', 1, 'Branca e cinza', '#FFFFFF', '#808080', 0, 4, null, false),
    ('Judô', 2, 'Cinza', '#808080', null, 0, 5, null, false),
    ('Judô', 3, 'Cinza e azul', '#808080', '#0000CD', 0, 6, null, false),
    ('Judô', 4, 'Azul', '#0000CD', null, 0, 7, null, false),
    ('Judô', 5, 'Azul e amarela', '#0000CD', '#FFD700', 0, 8, null, false),
    ('Judô', 6, 'Amarela', '#FFD700', null, 0, 9, null, false),
    ('Judô', 7, 'Amarela e laranja', '#FFD700', '#FF8C00', 0, 10, null, false),
    ('Judô', 8, 'Laranja', '#FF8C00', null, 0, 11, null, false),
    ('Judô', 9, 'Verde', '#228B22', null, 0, 12, null, false),
    ('Judô', 10, 'Roxa', '#800080', null, 0, 13, null, false),
    ('Judô', 11, 'Marrom', '#8B4513', null, 0, 14, null, false),
    ('Judô', 12, 'Preta', '#000000', null, 5, 16, null, false),
    ('Judô', 13, 'Vermelha e branca', '#DC143C', '#FFFFFF', 0, 44, null, false),
    ('Judô', 14, 'Vermelha', '#DC143C', null, 0, 66, null, false),
    ('Karatê', 0, 'Branca', '#FFFFFF', null, 0, null, null, false),
    ('Karatê', 1, 'Amarela', '#FFD700', null, 0, null, null, false),
    ('Karatê', 2, 'Vermelha', '#DC143C', null, 0, null, null, false),
    ('Karatê', 3, 'Laranja', '#FF8C00', null, 0, null, null, false),
    ('Karatê', 4, 'Verde', '#228B22', null, 0, null, null, false),
    ('Karatê', 5, 'Roxa', '#800080', null, 0, null, null, false),
    ('Karatê', 6, 'Marrom', '#8B4513', null, 0, null, null, false),
    ('Karatê', 7, 'Preta', '#000000', null, 10, 12, null, false),
    ('Taekwondo', 0, 'Branca', '#FFFFFF', null, 0, null, null, false),
    ('Taekwondo', 1, 'Branca ponta amarela', '#FFFFFF', '#FFD700', 0, null, null, false),
    ('Taekwondo', 2, 'Amarela', '#FFD700', null, 0, null, null, false),
    ('Taekwondo', 3, 'Amarela ponta verde', '#FFD700', '#228B22', 0, null, null, false),
    ('Taekwondo', 4, 'Verde', '#228B22', null, 0, null, null, false),
    ('Taekwondo', 5, 'Verde ponta azul', '#228B22', '#0000CD', 0, null, null, false),
    ('Taekwondo', 6, 'Azul', '#0000CD', null, 0, null, null, false),
    ('Taekwondo', 7, 'Azul ponta vermelha', '#0000CD', '#DC143C', 0, null, null, false),
    ('Taekwondo', 8, 'Vermelha', '#DC143C', null, 0, null, null, false),
    ('Taekwondo', 9, 'Vermelha ponta preta', '#DC143C', '#000000', 0, null, null, false),
    ('Taekwondo', 10, 'Poom', '#DC143C', '#000000', 4, null, 14, true),
    ('Taekwondo', 11, 'Preta', '#000000', null, 9, 15, null, false),
    ('Muay Thai', 0, 'Branca', '#FFFFFF', null, 0, null, null, false),
    ('Muay Thai', 1, 'Branca ponta vermelha', '#FFFFFF', '#DC143C', 0, null, null, false),
    ('Muay Thai', 2, 'Vermelha', '#DC143C', null, 0, null, null, false),
    ('Muay Thai', 3, 'Vermelha ponta azul-clara', '#DC143C', '#87CEEB', 0, null, null, false),
    ('Muay Thai', 4, 'Azul-clara', '#87CEEB', null, 0, null, null, false),
    ('Muay Thai', 5, 'Azul-clara ponta azul-escura', '#87CEEB', '#00008B', 0, null, null, false),
    ('Muay Thai', 6, 'Azul-escura', '#00008B', null, 0, null, null, false),
    ('Muay Thai', 7, 'Azul-escura ponta preta', '#00008B', '#000000', 0, null, null, false),
    ('Muay Thai', 8, 'Preta', '#000000', null, 0, null, null, false),
    ('Muay Thai', 9, 'Preta ponta branca', '#000000', '#FFFFFF', 0, null, null, false),
    ('Muay Thai', 10, 'Preta ponta branca e vermelha', '#000000', '#DC143C', 0, null, null, false),
    ('Kickboxing', 0, 'Branca', '#FFFFFF', null, 0, null, null, false),
    ('Kickboxing', 1, 'Amarela', '#FFD700', null, 0, null, null, false),
    ('Kickboxing', 2, 'Laranja', '#FF8C00', null, 0, null, null, false),
    ('Kickboxing', 3, 'Verde', '#228B22', null, 0, null, null, false),
    ('Kickboxing', 4, 'Azul', '#0000CD', null, 0, null, null, false),
    ('Kickboxing', 5, 'Marrom', '#8B4513', null, 0, null, null, false),
    ('Kickboxing', 6, 'Preta', '#000000', null, 10, 16, null, false),
    ('Capoeira', 0, 'Batizado infantil', '#808080', '#228B22', 0, null, 14, true),
    ('Capoeira', 1, 'Graduado infantil', '#808080', '#FFD700', 0, null, 14, true),
    ('Capoeira', 2, 'Adaptado infantil', '#808080', '#0000CD', 0, null, 14, true),
    ('Capoeira', 3, 'Intermediário infantil', '#228B22', '#FFD700', 0, null, 14, true),
    ('Capoeira', 4, 'Avançado infantil', '#228B22', '#0000CD', 0, null, 14, true),
    ('Capoeira', 5, 'Estagiário infantil', '#FFD700', '#0000CD', 0, null, 14, true),
    ('Capoeira', 6, 'Batizado', '#228B22', null, 0, 15, null, false),
    ('Capoeira', 7, 'Graduado', '#FFD700', null, 0, 15, null, false),
    ('Capoeira', 8, 'Adaptado', '#0000CD', null, 0, 15, null, false),
    ('Capoeira', 9, 'Intermediário', '#228B22', '#FFD700', 0, 15, null, false),
    ('Capoeira', 10, 'Avançado', '#228B22', '#0000CD', 0, 15, null, false),
    ('Capoeira', 11, 'Estagiário', '#FFD700', '#0000CD', 0, 15, null, false),
    ('Capoeira', 12, 'Formado', '#228B22', '#FFD700', 0, 18, null, false),
    ('Capoeira', 13, 'Monitor', '#228B22', '#FFFFFF', 0, 20, null, false),
    ('Capoeira', 14, 'Instrutor', '#FFD700', '#FFFFFF', 0, 25, null, false),
    ('Capoeira', 15, 'Contramestre', '#0000CD', '#FFFFFF', 0, 30, null, false),
    ('Capoeira', 16, 'Mestre', '#FFFFFF', null, 0, 35, null, false),
    ('Luta Livre', 0, 'Branca', '#FFFFFF', null, 4, null, null, false),
    ('Luta Livre', 1, 'Amarela', '#FFD700', null, 4, null, null, false),
    ('Luta Livre', 2, 'Laranja', '#FF8C00', null, 4, null, null, false),
    ('Luta Livre', 3, 'Azul', '#0000CD', null, 4, null, null, false),
    ('Luta Livre', 4, 'Roxa', '#800080', null, 4, null, null, false),
    ('Luta Livre', 5, 'Marrom', '#8B4513', null, 4, null, null, false),
    ('Luta Livre', 6, 'Preta', '#000000', null, 10, null, null, false),
    ('Krav Magá', 0, 'Branca', '#FFFFFF', null, 0, null, null, false),
    ('Krav Magá', 1, 'Amarela', '#FFD700', null, 0, null, null, false),
    ('Krav Magá', 2, 'Laranja', '#FF8C00', null, 0, null, null, false),
    ('Krav Magá', 3, 'Verde', '#228B22', null, 0, null, null, false),
    ('Krav Magá', 4, 'Azul', '#0000CD', null, 0, null, null, false),
    ('Krav Magá', 5, 'Marrom', '#8B4513', null, 0, null, null, false),
    ('Krav Magá', 6, 'Preta', '#000000', null, 5, null, null, false),
    ('Krav Magá', 7, 'Vermelha e branca', '#DC143C', '#FFFFFF', 0, null, null, false),
    ('Krav Magá', 8, 'Vermelha', '#DC143C', null, 0, null, null, false)
) as v(modality, position, name, color, secondary_color, max_degree, min_age, max_age, kids)
join modality m on m.name = v.modality
where not exists (select 1 from modality_default_level d where d.modality_id = m.id);

-- Jiu-Jitsu: o topo só muda se "Coral" e "Vermelha" ainda forem vizinhas e idênticas às da V20, se os nomes novos estiverem livres e se couber
-- mais um nível (limite de 30). Padrão editado pelo painel fica como está. A chave (modality_id, position) não deixa abrir a vaga num passo só.
do $$
declare
    bjj uuid;
    coral int;
begin
    select id into bjj from modality where name = 'Jiu-Jitsu';
    select c.position into coral
    from modality_default_level c
    join modality_default_level r on r.modality_id = c.modality_id and r.position = c.position + 1
    where c.modality_id = bjj
      and row(c.name, c.color, c.secondary_color, c.max_degree, c.min_age, c.max_age, c.kids)
          is not distinct from row('Coral', '#FF4040', '#000000', 0, 31, null::int, false)
      and row(r.name, r.color, r.secondary_color, r.max_degree, r.min_age, r.max_age, r.kids)
          is not distinct from row('Vermelha', '#DC143C', null::text, 0, 41, null::int, false);
    if coral is null
        or (select count(*) from modality_default_level where modality_id = bjj) >= 30
        or exists (select 1 from modality_default_level where modality_id = bjj and lower(name) in ('vermelha e preta', 'vermelha e branca')) then
        return;
    end if;

    update modality_default_level set position = position + 100 where modality_id = bjj and position > coral;
    update modality_default_level set name = 'Vermelha e preta', color = '#DC143C', secondary_color = '#000000', min_age = 49
    where modality_id = bjj and position = coral;
    insert into modality_default_level (modality_id, position, name, color, secondary_color, max_degree, min_age, max_age, kids)
    values (bjj, coral + 1, 'Vermelha e branca', '#DC143C', '#FFFFFF', 0, 56, null, false);
    update modality_default_level set position = position - 99 where modality_id = bjj and position >= 100;
    update modality_default_level set min_age = 66 where modality_id = bjj and position = coral + 2;
end $$;
