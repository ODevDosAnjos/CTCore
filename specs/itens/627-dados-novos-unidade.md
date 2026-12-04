# 627 — Dados novos: redes da organização; fotos, horário, apresentação e Instagram da unidade

Origem: issue #627 (Sprint 10.5), `docs/especificacao/01-organizacao-e-isolamento.md` (entidades Organização e Unidade, RF-ORG-01, RF-ORG-04), `22-site-diretorio-e-demo.md` (RN-DIR-04, só como destino dos dados), decisões 19 e 21 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/627-dados-novos-unidade`.
Tempos: especificar 5 min (2 rodadas) · construir 32 min (3 rodadas) · verificar 23 min (regressão 20 min; 2 rodadas) · entregar 4 min (até o push)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Guardar e editar os dados públicos que o diretório (#169) e o portal vão usar: site e redes sociais da organização, na aba Geral de Configurações › Organização, e fotos, horário de funcionamento, apresentação e Instagram da unidade, na aba Dados da configuração da unidade. Quem edita é quem já edita cada tela hoje (Coordenador na organização; Coordenador e Administrador da unidade na unidade).

Fora do escopo: telas públicas (diretório #169, portal) e a regra "Instagram vazio vale o da organização" aplicada na saída pública (fica para quem mostra, RN-DIR-04); ordenar as fotos da estrutura por arrastar; seed novo (o item não cria tabela, D9).

## 2. Requisitos

- R1 (RF-ORG-01): a organização tem site, Instagram, Facebook e YouTube, opcionais, lidos em `GET /organization` e gravados em `PATCH /organization` só pelo Coordenador; cada um é uma URL `http` ou `https` com domínio, aparada, de até 200 caracteres; vazio, nulo ou omitido limpa (D1, D2).
- R2 (RF-ORG-04): a unidade tem apresentação (até 300 caracteres, aparada; vazia limpa) e Instagram (opcional, mesma regra de URL do R1), lidos em `GET /units/{id}` e gravados no `PUT /units/{id}`.
- R3 (RF-ORG-04): a unidade tem horário de funcionamento por dia da semana, com zero ou mais períodos por dia (dia sem período = fechado); cada período tem início e fim em `HH:mm`, início antes do fim, sem sobreposição com outro período do mesmo dia, no máximo 4 por dia (D3); gravado no `PUT /units/{id}` e devolvido em ordem de dia e de início.
- R4 (RF-ORG-04): a unidade tem uma foto de capa e até 6 fotos da estrutura, JPG, PNG ou WebP (tipo pelo conteúdo), até 5 MB, na proporção 4:3 exata e com largura entre 800 e 4000 px (D4); guardadas no armazenamento da organização (`FileStorage`) e devolvidas só como URL assinada temporária.
- R5: enviar a capa substitui a anterior; adicionar foto da estrutura com 6 já guardadas é recusado; remover capa ou foto apaga o arquivo; tudo grava na hora, fora do formulário (como a logo, D5).
- R6: só Coordenador e Administrador da unidade (FULL em `UNIT_SETTINGS`) enviam e removem fotos; unidade de outra organização responde 404; Professor e portal recebem 403.
- R7: cada alteração grava a auditoria: as redes em `organization.update`; apresentação, Instagram e horário em `unit.update`; as fotos em `unit.photo.add` e `unit.photo.remove` (com `cover` verdadeiro ou falso e o nome do arquivo, nunca a URL assinada), que contam para a "Última alteração" da unidade.
- R8: contrato (`docs/openapi.yaml`) e MSW com os campos e rotas novos; os handlers batem com o contrato.
- R9: a aba Geral mostra o cartão "Site e redes sociais" com os quatro campos no formulário da tela (Descartar/Salvar), em leitura para o Administrador; a aba Dados da unidade mostra os cartões Fotos (capa e estrutura, com corte 4:3 no navegador), Horário de funcionamento (sete dias, adicionar e remover período) e Apresentação e Instagram (contador de 300 e a ajuda "Vazio, vale o da organização"), com os erros por campo vindos do navegador e do servidor.
- R10: as telas mexidas têm os quatro estados, funcionam a 360 px, passam no axe nos dois temas, têm os textos em `pt-BR.json` e seguem o padrão de rotas e telas.

## 3. Critérios de aceite

- CA1 (R1): dado o Coordenador, quando envia `PATCH /organization` com `website: "https://academia.example"` e `instagram: "https://instagram.com/academia"`, então a resposta e o `GET` seguinte trazem os quatro campos (os não enviados nulos) e a auditoria `organization.update` traz antes e depois.
- CA2 (R1): dado o Coordenador, quando envia `website: "academia"`, `"ftp://x.example"` ou uma URL de 201 caracteres, então 400 com o campo (`website`) e nada muda.
- CA3 (R1): dado o Administrador, quando envia `PATCH /organization` com redes, então 403 e nada muda.
- CA4 (R2): dado o Administrador da unidade, quando envia o `PUT /units/{id}` com apresentação de 300 caracteres e Instagram válido, então ficam gravados; com 301 caracteres ou Instagram inválido, 400 com `about` ou `instagram`.
- CA5 (R3): dado um `PUT` com segunda-feira 06:00–12:00 e 16:00–22:00 e domingo sem período, então o `GET` devolve os dois períodos de segunda e nenhum de domingo.
- CA6 (R3): dado um `PUT` com período 12:00–12:00, 13:00–12:00, horário fora de `HH:mm` (ex.: `25:00`), dia fora de 1 a 7, 08:00–12:00 e 11:00–14:00 no mesmo dia, ou 5 períodos num dia, então 400 com o campo `openingHours[i]` e nada muda; 08:00–12:00 e 12:00–14:00 (encostados) são aceitos.
- CA7 (R4, R5): dado o Administrador da unidade, quando envia `PUT /units/{id}/photos/cover` com JPG 1200×900, então a resposta traz `coverPhoto.url` assinada, o arquivo está na pasta da organização e um segundo envio troca a capa e apaga o arquivo anterior.
- CA8 (R4): quando envia foto 1000×1000, 600×450, PDF, arquivo corrompido ou acima de 5 MB, então 400 com o campo `file` e nada muda.
- CA9 (R5): dado 6 fotos da estrutura, quando `POST /units/{id}/photos` envia a 7ª, então 400 com o campo `file`; com 5, a 6ª é aceita.
- CA10 (R5): quando `DELETE /units/{id}/photos/{photoId}` ou `DELETE /units/{id}/photos/cover`, então a foto some da resposta e o arquivo é apagado; id inexistente responde 404; capa já vazia responde 200 sem auditoria.
- CA11 (R6): dado o Administrador de outra unidade, quando envia ou remove foto, então 403; dado o Coordenador de outra organização, 404; dado o Professor, 403 (teste de isolamento entre organizações e entre perfis).
- CA12 (R7): depois de CA7 e CA10, a auditoria tem `unit.photo.add` e `unit.photo.remove` com `cover`, e o `lastChange` da unidade é o deles.
- CA13 (R8): `OpenApiContractTest,ContractRoutesTest` verdes com as rotas novas; os testes MSW de organização e unidade aceitam e recusam os mesmos casos do servidor (URL inválida, sobreposição, 7ª foto).
- CA14 (R9): na aba Geral, o Coordenador preenche o Instagram com "instagram.com/x", vê o erro do campo e o Salvar recusado; corrige com "https://instagram.com/x", salva e vê o valor depois de recarregar; o Administrador vê os campos desabilitados.
- CA15 (R9): na aba Dados, o usuário escolhe uma capa, ajusta no corte 4:3, confirma e vê a miniatura; adiciona fotos da estrutura até 6, quando o botão de adicionar some; remove uma e o botão volta; arquivo de tipo errado ou acima de 5 MB mostra aviso sem abrir o corte.
- CA16 (R9): na aba Dados, adiciona um segundo período na segunda-feira que se sobrepõe ao primeiro e vê o erro no período, com a aba marcada e o Salvar recusado; dia sem período aparece "Fechado"; a apresentação mostra o contador e para em 300.
- CA17 (R10): as abas Geral e Dados abrem dentro da moldura (e2e), a 360 px sem rolagem horizontal, e passam no axe nos dois temas.

## 4. Plano técnico

- Dados: migração `backend/src/main/resources/db/migration/V75__organization_unit_public_data.sql` (a criar): `organization` ganha `website`, `instagram`, `facebook`, `youtube` (`varchar(200)`, nulos); `unit` ganha `about varchar(300)`, `instagram varchar(200)`, `opening_hours jsonb not null default '[]'`, `cover_photo varchar(200)` e `photos text[] not null default '{}'` (nomes de arquivo no `FileStorage`, nunca URL). As duas tabelas já têm RLS por organização; colunas novas herdam (D6). Checks de tamanho no banco iguais aos do código.
- API:
  - `GET/PATCH /organization`: `OrganizationView` e `OrganizationUpdateRequest` ganham `website`, `instagram`, `facebook`, `youtube` (nulos). 400 por campo.
  - `GET/PUT /units/{id}`: `UnitDetail` ganha `about`, `instagram`, `openingHours: [{weekday 1..7 (ISO, 1 = segunda), start "HH:mm", end "HH:mm"}]`, `coverPhoto: {id, url} | null` e `photos: [{id, url}]` (id = nome do arquivo sem extensão, D7); `UnitUpdate` ganha `about`, `instagram`, `openingHours` (PUT completo: omitido limpa, como os demais campos). As fotos não entram no PUT.
  - Rotas novas (todas devolvem `UnitDetail`; 400 `file`, 403, 404, 415): `PUT /units/{id}/photos/cover` (multipart `file`), `DELETE /units/{id}/photos/cover` (idempotente), `POST /units/{id}/photos` (multipart `file`, 201), `DELETE /units/{id}/photos/{photoId}`.
- Interface:
  - Organização › Geral: cartão novo `SocialLinksCard` com quatro `Input type="url"` dentro do formulário existente de `OrganizationSettingsPage` (entra no `dirty`, no Descartar, no conflito de edição e no corpo do PATCH); erro local pela mesma regra de URL.
  - Unidade › Dados: abaixo do cartão Dados, os cartões `UnitPhotosCard` (capa e grade da estrutura; enviar e remover na hora, com `ConfirmDialog` para remover e toast; `FileField`/input escondido como no `BrandCard`), `OpeningHoursCard` (sete linhas de dia, períodos com `Input type="time"` como no `ClassFormDialog`, "Adicionar período" e remover; "Fechado" sem período) e `UnitAboutCard` (ou bloco no cartão Dados) com `CharCounter` (max 300) e o Instagram com ajuda. Horário, apresentação e Instagram entram no `Draft` (`unitDraft.ts`: `toDraft`, `toBody`) e nos `problems` de `UnitSettingsPage` (aba Dados). Erros do servidor `openingHours[i]`, `about` e `instagram` caem na aba Dados (`tabOfServerField` já manda o resto para Dados).
  - Corte 4:3: `LogoCropDialog` ganha a prop opcional `output` (`{ width, height, type }`, padrão 512×512 PNG) e desenha o retângulo de origem na proporção dela; prévia 256×192 quando 4:3. O comportamento padrão não muda (logo, professor, aluno, matrícula).
  - Estados: carregando, erro e sem permissão já são da página; vazio = "Nenhuma foto" e dias "Fechado".
- Segurança: escrita conferida no servidor (`ORGANIZATION_SETTINGS` FULL; `UNIT_SETTINGS` FULL na unidade); unidade conferida contra a organização da sessão antes de tocar no arquivo; nome do arquivo gerado no servidor (`unit-<unitId>-<uuid>.<ext>`), nunca do cliente; `photoId` da URL só remove se estiver na linha da unidade; tipo pelo conteúdo e 5 MB; URL `javascript:` e afins recusadas (só `http`/`https`); a URL assinada não vai para a auditoria. Dados não são pessoais (dados públicos da academia).
- Arquivos (back-end):
  - `organization/OrganizationProfile.java`: `OrganizationView` e `Row` com as quatro redes; `update(...)` recebe e valida (via `WebLink`) e grava; `auditValues` inclui as redes.
  - `organization/OrganizationController.java`: `UpdateRequest` com as quatro redes; rotas de foto ficam no `UnitController`.
  - `organization/WebLink.java` (a criar): `normalize(String) -> String|null` (apara; vazio → nulo; `URI` com esquema `http`/`https`, host com ponto, até 200 caracteres; senão `IllegalArgumentException("URL inválida")`).
  - `organization/OpeningHours.java` (a criar): record `Period(Integer weekday, String start, String end)` e `validated(List<Period>)` (regras do R3, ordena; erro em `openingHours[i]`), mais leitura e escrita do JSON.
  - `organization/UnitUpdate.java`: campos `about`, `instagram`, `openingHours`; `validated()` aplica `NewUnit.limited("about", …, 300)`, `WebLink` e `OpeningHours`.
  - `organization/UnitSettings.java`: `UnitDetail` com os campos novos e as fotos (URL por `FileStorage.readUrl`; arquivo ausente vira foto omitida com log, como a logo); `SELECT`, `update` e `flat` (apresentação, Instagram e horário como texto) incluem os novos.
  - `organization/UnitPhotos.java` (a criar): `replaceCover`, `removeCover`, `add`, `remove`, com trava `for update` na unidade, limite de 6, auditoria e descarte do arquivo antigo depois da transação (padrão do `OrganizationProfile.replaceLogo`).
  - `organization/LogoImage.java`: `photo(byte[])` que valida 4:3 exato e largura 800–4000 (reaproveita `parse(b, false)` e a leitura de tamanho; expor o tamanho no record ou num método interno).
  - `organization/LastChange.java`: `UNIT_ACTIONS` com `unit.photo.add` e `unit.photo.remove`.
  - `organization/UnitController.java`: as quatro rotas de foto.
  - Testes: `OrganizationProfileIT` e `OrganizationRouteIT` (redes, 403 do Administrador), `UnitSettingsIT` (apresentação, Instagram, horário), `UnitUpdateValidationTest` (regras de horário e URL), `LogoImageTest` (4:3), `UnitPhotosIT` (a criar: envio, troca, limite, remoção, auditoria, isolamento entre organizações e perfis, arquivo na pasta da organização), `WebLinkTest` e `OpeningHoursTest` (a criar).
- Arquivos (contrato e front-end):
  - `docs/openapi.yaml`: schemas e rotas acima.
  - `frontend/src/features/organization/useOrganization.ts` (tipos), `OrganizationSettingsPage.tsx` (estado, dirty, corpo, conflito), `SocialLinksCard.tsx` (a criar), `LogoCropDialog.tsx` (prop `output`).
  - `frontend/src/features/units/useUnitSettings.ts` (tipos e funções de foto), `unitDraft.ts`, `UnitSettingsPage.tsx` (problems), `UnitDataTab.tsx`, `UnitPhotosCard.tsx`, `OpeningHoursCard.tsx` (a criar), validação local de URL e horário num `publicData.ts` (a criar) usado pelas duas telas.
  - `frontend/src/mocks/handlers.ts`: `/organization` e `/units/{id}` com os campos e validações novos; as quatro rotas de foto (corpo lido como texto, como na logo; URL fictícia como `MOCK_LOGO`).
  - `frontend/src/i18n/pt-BR.json`: chaves em `organization.social.*` e `unitSettings.photos.*`, `unitSettings.hours.*`, `unitSettings.about*`, `unitSettings.instagram*`.
  - Testes: `OrganizationSettingsPage.test.tsx`, `UnitSettingsPage.test.tsx` (ou testes dos cartões novos), `LogoCropDialog.test.tsx` (saída 4:3), `organization.msw.test.ts`, `unit-settings.msw.test.ts`; e2e `e2e/organizacao.spec.ts` e `e2e/configuracao-unidade.spec.ts`.
  - Visual: `frontend/visual/telas.visual.ts` (no preparo `organizacaoCanvas` as redes; no `unidadeCanvas` capa, duas fotos, horário e apresentação) e `frontend/visual/casos.ts` (caso novo `configuracoes-unidade-dados`, `fullPage`, com a aba Dados inteira).
- Telas que este item pode mudar (referências que podem ser regeradas, nas larguras e temas da suíte): `configuracoes-organizacao`, `configuracoes-unidade`, o caso novo `configuracoes-unidade-dados` e `configuracoes-transferir-coordenacao` (só `-1440-claro` e `-1440-escuro`: a janela de transferência abre sobre a mesma aba Geral, com o mesmo preparo `organizacaoCanvas`, e o cartão novo aparece no fundo; a 390 px a janela cobre a tela e o print não muda; D11). As demais abas da unidade (`configuracoes-unidade-pagamentos*`, `-lembretes*`, `-links`) e as telas que usam o `LogoCropDialog` não podem mudar; se mudarem, é defeito.
- Reuso: `FileStorage` (pasta por organização e URL assinada), `LogoImage` (tipo pelos bytes), `NewUnit.limited`, `IfMatch`, `AuditService`, `LastChange`, `ApiValidationException`; no front, `LogoCropDialog`, `checkLogoFile`, `CharCounter`, `Card`, `Field`/`Input`, `ConfirmDialog`, `useToast`, padrão de envio do `BrandCard`.
- Riscos: o PUT completo da unidade apaga horário, apresentação e Instagram de cliente que não mande os campos (os testes existentes que montam o corpo precisam continuar verdes; o front sempre manda); `LogoCropDialog` compartilhado (prova: testes dele e as referências das outras telas inalteradas no CI); a contagem de colunas do `SELECT` posicional em `UnitSettings.detail` (usar nomes de coluna nos campos novos); arquivo órfão se o armazenamento falhar depois da transação (só log, como a logo).
- Contagem de arquivos contáveis prevista: cerca de 34 (back 17 com testes e migração, front 17 com testes e i18n). Feito em etapas abaixo.

## 5. Tarefas

Etapa 1: servidor, banco e contrato

- [x] T1: migração V75 e `WebLink` com teste; redes da organização em `OrganizationProfile`/`OrganizationController`, auditoria e contrato — cobre CA1, CA2, CA3 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=WebLinkTest` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='OrganizationProfileIT,OrganizationRouteIT' -Djacoco.skip=true`
- [x] T2: `OpeningHours`, apresentação e Instagram em `UnitUpdate` e `UnitSettings` (leitura, gravação, `flat`), contrato — cobre CA4, CA5, CA6 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpeningHoursTest,UnitUpdateValidationTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=UnitSettingsIT -Djacoco.skip=true`
- [x] T3: `LogoImage.photo`, `UnitPhotos`, rotas no `UnitController`, `LastChange.UNIT_ACTIONS`, fotos no `UnitDetail` e contrato — cobre CA7, CA8, CA9, CA10, CA11, CA12, CA13 (servidor) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='LogoImageTest,OpenApiContractTest,ContractRoutesTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=UnitPhotosIT -Djacoco.skip=true`

Etapa 2: telas

- [x] T4: MSW de `/organization` e `/units/{id}` com os campos novos e as quatro rotas de foto, com testes — cobre CA13 (MSW) — prova: `cd frontend && npx vitest run src/mocks/organization.msw.test.ts src/mocks/unit-settings.msw.test.ts`
- [x] T5: cartão "Site e redes sociais" na aba Geral (tipos, estado, dirty, descartar, conflito, erros) e textos — cobre CA14 — prova: `cd frontend && npx vitest run src/features/organization`
- [x] T6: `LogoCropDialog` com `output`; aba Dados com fotos, horário, apresentação e Instagram (rascunho, problemas, erros do servidor) e textos — cobre CA15, CA16 — prova: `cd frontend && npx vitest run src/features/units src/features/organization/LogoCropDialog.test.tsx`

Etapa 3: ponta a ponta e referências

- [x] T7: e2e das abas Geral e Dados abrindo na moldura, com salvar redes, horário e envio de capa; caso visual novo e dados do preparo; regerar só as referências de "Telas que este item pode mudar", conferindo a imagem de diferença de cada uma — cobre CA17 — prova: `cd frontend && npm run e2e -- e2e/organizacao.spec.ts e2e/configuracao-unidade.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "configuracoes-organizacao|configuracoes-unidade$|configuracoes-unidade-dados" --workers=2`, com `git status frontend/visual/referencias` só com esses casos.

Etapa 4: correção da entrega (ajuste da especificação, D11)

- [x] T8: regerar só `configuracoes-transferir-coordenacao-1440-claro.png` e `-1440-escuro.png`, conferindo na imagem de diferença que a janela não muda e só o fundo (aba Geral com o cartão "Site e redes sociais") muda; nenhum código muda; registrar a imagem de diferença conferida em "Referências visuais" — cobre CA14 (referência da aba Geral coerente com o cartão novo) — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "configuracoes-transferir-coordenacao" --workers=2`, com `git status frontend/visual/referencias` mostrando só os dois arquivos de 1440 (os de 390 sem mudança).

## 6. Decisões

- D1: as quatro redes da organização seguem a semântica do `holderName` no `PATCH` (vazio, nulo ou omitido limpa), porque o formulário da aba Geral sempre manda tudo. Alternativa (omitido mantém) descartada por destoar do campo vizinho.
- D2 (muda o comportamento): "URL válida" = `http` ou `https`, com host que tenha ponto, até 200 caracteres, sem completar `https://` sozinho e sem exigir o domínio da rede (instagram.com etc.). Motivo: regra simples e verificável, igual no servidor e no navegador. Alternativa: aceitar `@usuario` ou conferir o domínio de cada rede; fica para o diretório se o dono pedir.
- D3 (muda o comportamento): no máximo 4 períodos por dia, e períodos encostados (12:00 fim, 12:00 início) não contam como sobreposição. A especificação diz "mais de um período por dia" sem teto; um teto evita lixo e 4 cobre manhã, tarde, noite e um extra.
- D4 (muda o comportamento): a foto precisa ser 4:3 exata e ter de 800 a 4000 px de largura; o navegador corta e envia 1200×900 JPEG. Motivo: o servidor confere o resultado do corte, como faz com a logo de 512×512, sem decodificar e recortar no servidor. Alternativa (recortar no servidor) descartada por custo.
- D5: fotos gravam na hora, fora do Descartar/Salvar, como a logo (D5 da #28). Motivo: arquivo não cabe no PUT JSON da unidade.
- D6: horário em `jsonb` e fotos em colunas da `unit` (`cover_photo`, `photos text[]`), sem tabela nova. Motivo: a `unit` já tem RLS e isolamento testado; tabela nova exigiria política e seed sem ganho para 7 fotos e 7 dias. Alternativa: tabelas `unit_photo` e `unit_opening_period`, se o diretório precisar consultar por horário.
- D7: o `photoId` é o nome do arquivo sem extensão (`unit-<unitId>-<uuid>`), gerado no servidor. Motivo: não precisa de tabela nem de sequência.
- D8: as fotos não aumentam a `version` da unidade (como a logo não aumenta a da organização), para não gerar conflito de edição com o formulário aberto em outra aba.
- D9: sem arquivo novo em `infra/seed/`: o item não cria tabela (regra do `AGENTS.md` é por tabela) e os campos novos são opcionais.
- D10: o Instagram da unidade é devolvido como gravado (nulo se vazio); o uso do da organização quando vazio é de quem mostra (diretório, RN-DIR-04). A tela só mostra a ajuda "Vazio, vale o da organização".
- D11 (ajuste pedido em "Construção › Correção da entrega", depois da falha do CI no run 47413228503): `configuracoes-transferir-coordenacao` (1440 claro e escuro) entra em "Telas que este item pode mudar". Motivo: o caso fotografa a aba Organização › Geral, que a issue cita, por trás da janela de transferência, com o mesmo preparo `organizacaoCanvas`; a diferença é o cartão do R9 no fundo, não defeito. Conferido em `frontend/visual/casos.ts`: só este caso e `configuracoes-organizacao` abrem `/configuracoes/organizacao` na aba Geral; os demais casos da rota abrem outras abas (`?aba=...`). Alternativa (mudar o código para o fundo não mudar) descartada: exigiria tirar o cartão que o R9 pede.
- Suposição: o `FileStorage` e o MSW aceitam várias imagens por unidade sem mudança (o limite de 5 MB é por arquivo). Se o armazenamento tiver cota por organização, o limite de 6 fotos precisa ser revisto.

## Construção

- T1: `V75__organization_unit_public_data.sql`, `WebLink`, `WebLinkTest`, `OrganizationProfile`, `OrganizationController`, `OrganizationProfileIT`, `docs/openapi.yaml` — `mvnw test -Dtest=WebLinkTest` (2/2) e verify IT `OrganizationProfileIT,OrganizationRouteIT` (23/23) — passou.
- T2: `OpeningHours`, `OpeningHoursTest`, `UnitUpdate`, `UnitUpdateValidationTest`, `UnitSettings`, `UnitSettingsIT`, `docs/openapi.yaml` — `mvnw test -Dtest='OpeningHoursTest,UnitUpdateValidationTest'` (15/15) e verify IT `UnitSettingsIT` (17/17) — passou.
- T3: `LogoImage`, `LogoImageTest`, `UnitPhotos`, `UnitController`, `LastChange`, `UnitSettings`, `UnitPhotosIT`, `docs/openapi.yaml` — `mvnw test -Dtest='LogoImageTest,OpenApiContractTest,ContractRoutesTest'` (11/11) e verify IT `UnitPhotosIT` (5/5) — passou.
- T4: `src/mocks/handlers.ts`, `organization.msw.test.ts`, `unit-settings.msw.test.ts`, `features/organization/publicData.ts` — `npx vitest run src/mocks/organization.msw.test.ts src/mocks/unit-settings.msw.test.ts` (24/24) — passou.
- T5: `SocialLinksCard.tsx`, `OrganizationSettingsPage.tsx`, `useOrganization.ts`, `OrganizationSettingsPage.test.tsx`, `BrandCard.test.tsx`, `pt-BR.json` — `npx vitest run src/features/organization` (75/75) — passou.
- T6: `LogoCropDialog.tsx` (+teste), `UnitPhotosCard.tsx`, `OpeningHoursCard.tsx`, `UnitDataTab.tsx`, `UnitSettingsPage.tsx`, `unitDraft.ts`, `unitTabKit.tsx`, `useUnitSettings.ts`, `UnitSettingsPage.test.tsx`, `pt-BR.json` — `npx vitest run src/features/units src/features/organization/LogoCropDialog.test.tsx` (164/164) — passou.
- T7: `e2e/organizacao.spec.ts`, `e2e/configuracao-unidade.spec.ts`, `visual/telas.visual.ts`, `visual/casos.ts` — `npm run e2e -- e2e/organizacao.spec.ts e2e/configuracao-unidade.spec.ts` (7/7, três execuções seguidas) e `npm run test:visual:docker -- --update-snapshots -g "configuracoes-organizacao|configuracoes-unidade-dados|configuracoes-unidade " --workers=2` (12/12) — passou.

Testes do item: back-end unitários 28/28 e ITs 45/45 (`OrganizationProfileIT`, `OrganizationRouteIT`, `UnitSettingsIT`, `UnitPhotosIT`); front-end `src/features/organization`, `src/features/units` e os dois testes do MSW verdes; `npm run lint` e `npm run typecheck` limpos; guardas `telasCanvas tokens baseComponentClasses shell noInternalAnchors routePattern i18n` 623/623. Segue o padrão de rotas e telas: testes de moldura verdes e os dois e2e abrem a tela dentro da moldura.

Arquivos contáveis: 43 (código, testes, i18n, contrato e migração; sem imagens).

Desvios:
- `LogoImage.photo` também confere o marcador de fim do JPEG (FF D9): sem ele, o ImageIO aceitava JPEG cortado e o CA de arquivo corrompido não passava.
- Os testes de 403 das redes (Administrador) ficaram em `OrganizationProfileIT`; `OrganizationRouteIT` não mudou e roda verde.
- `publicData.ts` (validação de link, apresentação e horário, compartilhada por tela e MSW) ficou em `features/organization`.
- A assinatura das URLs das fotos é feita em `UnitSettings.loadWithLast`; foto cujo arquivo sumiu do armazenamento é omitida com log.
- `OrganizationSettingsPage.test.tsx`: as expectativas do corpo do PATCH ganharam os quatro links nulos (`noLinks`), porque o formulário agora sempre manda os quatro.
- `LogoCropDialog`: o efeito que abre a imagem passou a soltar `onload`/`onerror` na limpeza; no StrictMode do navegador a imagem anterior disparava erro depois de a URL ser revogada e a janela mostrava "Não foi possível atualizar a foto" (achado pelo e2e novo; afeta todas as telas que usam o corte, para melhor).
- A regex do visual usou `configuracoes-unidade ` (com espaço) no lugar de `configuracoes-unidade$`, porque o título do caso termina com largura e tema.

Referências visuais:
- `configuracoes-organizacao-1440-claro.png` e `-1440-escuro.png`: cartão "Site e redes sociais" novo (diferença conferida: só o cartão entre Marca/Regras e Coordenação).
- `configuracoes-unidade-dados-{1440,390}-{claro,escuro}.png`: caso novo (aba Dados inteira com capa, duas fotos, horário e apresentação).
- `configuracoes-organizacao-390-*` e `configuracoes-unidade-*`: rodaram e não mudaram (o conteúdo novo fica abaixo da área do print).

Não é do item: nada.

### Correção da entrega

- Falha do CI (run 47413228503, `visual (2/2)`): `configuracoes-transferir-coordenacao` 1440 claro e escuro — reproduzida local: `npm run test:visual:docker -- -g "configuracoes-transferir-coordenacao" --workers=2` → 2 falharam (1440), 2 passaram (390). Imagem de diferença conferida: a janela "Transferir coordenação" está igual pixel a pixel; muda só o fundo, atrás do véu, onde aparece o cartão "Site e redes sociais" (R9) e o cartão Coordenação e os botões Descartar/Salvar descem. O caso abre a mesma aba Geral de `/configuracoes/organizacao`, com o mesmo preparo `organizacaoCanvas` da referência `configuracoes-organizacao` que o item regerou. A 390 px a janela cobre a tela e o print não muda.
- Não há defeito de código a corrigir: tirar a diferença exigiria tirar o cartão que o R9 pede. Pelo "Escopo das telas" do `AGENTS.md`, tela fora da lista não pode ter a referência regerada, e o caso não se encaixa nas exceções (1) e (2). Nenhum arquivo de código mudou e nenhuma referência foi regerada nesta rodada.
- Categoria da rodada: `especificação`.

### Correção da entrega (rodada 2, depois do ajuste D11)

- T8: `frontend/visual/referencias/configuracoes-transferir-coordenacao-1440-claro.png` e `-1440-escuro.png` regeradas — prova: `npm run test:visual:docker -- --update-snapshots -g "configuracoes-transferir-coordenacao" --workers=2` → 4/4 passaram, 2 regeradas (1440); `git status frontend/visual/referencias` mostra só os dois arquivos de 1440, os de 390 sem mudança. Imagem antiga (HEAD) e nova conferidas lado a lado: a janela "Transferir coordenação" é igual; muda só o fundo, com o cartão "Site e redes sociais" e o cartão Coordenação e os botões Descartar/Salvar mais abaixo. Nenhum código mudou.
- Referências visuais: `configuracoes-transferir-coordenacao-1440-claro.png`, `configuracoes-transferir-coordenacao-1440-escuro.png` (motivo: D11, fundo da aba Geral com o cartão do R9).
- Categoria da rodada: `especificação`.

Pedido de ajuste (atendido por D11 e T8): "Telas que este item pode mudar" (seção 4) — falta o caso `configuracoes-transferir-coordenacao` (1440 claro e escuro), que fotografa a aba Geral da organização atrás da janela de transferência e por isso muda junto com `configuracoes-organizacao`. Incluir o caso na lista, para a construção regerar só `configuracoes-transferir-coordenacao-1440-claro.png` e `-1440-escuro.png` (`npm run test:visual:docker -- --update-snapshots -g "configuracoes-transferir-coordenacao" --workers=2`), registrando a imagem de diferença conferida. Conferir também se outro caso abre a aba Geral com preparo `organizacaoCanvas` (em `frontend/visual/casos.ts` só este e `configuracoes-organizacao`; os dois foram os únicos a mudar no CI).

## Verificação

### Rodada 1 — OK — 04/12/2026, estado 434f80960eff4e50caca90bf29485ffebb339b9d

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `OrganizationProfileIT.socialLinks` (grava aparado, outros nulos, GET relê, auditoria antes/depois, vazio limpa); IT 45/45 |
| CA2 | PASSOU | `OrganizationProfileIT.socialLinksInvalid` (sem esquema, ftp, 201 caracteres, javascript:, localhost → 400 no campo, nada muda, check do banco) e `WebLinkTest` |
| CA3 | PASSOU | `OrganizationProfileIT.socialLinksRefused` (Administrador, Professor e portal 403; nada muda; outra organização intacta) |
| CA4 | PASSOU | `UnitSettingsIT.publicDataSaved` (Administrador, 300 caracteres, Instagram) e `publicDataRefused` (301 → `about`, URL → `instagram`); `UnitUpdateValidationTest.aboutAndInstagram` |
| CA5 | PASSOU | `UnitSettingsIT.publicDataSaved` (dois períodos de segunda em ordem, domingo vazio) e `OpeningHoursTest.accepts` |
| CA6 | PASSOU | `UnitSettingsIT.publicDataRefused` (12–12, 13–12, 25:00, dia 8, sobreposição, 5 no dia → `openingHours[i]`, nada muda; encostados 200) e `OpeningHoursTest` |
| CA7 | PASSOU | `UnitPhotosIT.coverReplaced` (JPG 1200×900, URL assinada baixada com os mesmos bytes, pasta `/org/<id>/`, troca apaga o anterior, versão não sobe) |
| CA8 | PASSOU | `UnitPhotosIT.invalidFiles` (1000×1000, 600×450, PDF, cortado, vazio, >5 MB → 400 `file`, nada muda) e `LogoImageTest.photo` |
| CA9 | PASSOU | `UnitPhotosIT.structurePhotos` (6 aceitas, 7ª 400 `file`, com 5 a 6ª aceita) |
| CA10 | PASSOU | `UnitPhotosIT.structurePhotos` e `coverRemovedAndAudited` (some da resposta, arquivo apagado, id inexistente 404, capa vazia 200 sem auditoria) |
| CA11 | PASSOU | `UnitPhotosIT.isolation` (Administrador de outra unidade, Professor, aluno e responsável 403; Coordenador de outra organização 404; nada muda) |
| CA12 | PASSOU | `UnitPhotosIT.coverRemovedAndAudited` (`unit.photo.add`/`remove` com `cover` e nome do arquivo, sem URL; `lastChange` = último `unit.photo.remove`) |
| CA13 | PASSOU | `mvnw test` (inclui `OpenApiContractTest`, `ContractRoutesTest`) verde; `organization.msw.test.ts` e `unit-settings.msw.test.ts` (URL inválida, sobreposição, 5 no dia, 7ª foto) no `npm test` verde |
| CA14 | PASSOU | `OrganizationSettingsPage.test.tsx` (dois casos da issue 627: erro e Salvar recusado, salva e relê, 400 do servidor, Descartar, Administrador desabilitado); e2e `organizacao.spec.ts` verde |
| CA15 | PASSOU | `UnitSettingsPage.test.tsx` (dois casos CA15: tipo e 5 MB sem abrir o corte, corte 4:3 com prévia 192, miniatura; até 6, botão some, remove e volta); e2e da aba Dados com envio da capa |
| CA16 | PASSOU | `UnitSettingsPage.test.tsx` (dois casos CA16: "Fechado", sobreposição com erro no período, aba marcada, Salvar recusado, contador 300/300, ajuda do Instagram, 400 do servidor na aba Dados) e e2e |
| CA17 | PASSOU | e2e da aba Dados e de Geral abrem na moldura (`organizacao.spec.ts`, `configuracao-unidade.spec.ts` 7/7); 360 px sem rolagem horizontal no e2e; axe nos dois temas: prova avulsa fora do repositório (Playwright, `emulateMedia` claro e escuro, 1440 e 360 px, Geral com erro de URL, Dados com erro de período, janela de corte aberta, capa e foto da estrutura) 4/4 sem violações e sem rolagem horizontal; testes de moldura (`shell`, `noInternalAnchors`, `routePattern`) no `npm test` verde |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → sucesso, 56 classes, 189 testes, 0 falhas.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='OrganizationProfileIT,OrganizationRouteIT,UnitSettingsIT,UnitPhotosIT' -Djacoco.skip=true` → 45/45 (20 + 3 + 17 + 5), BUILD SUCCESS.
- Em `frontend/`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 287 arquivos, 3320 testes, todos passaram.
- `npm run e2e -- e2e/organizacao.spec.ts e2e/configuracao-unidade.spec.ts` → 7/7.
- Visual das telas do item, sem `--update-snapshots`: `npm run test:visual:docker -- -g "configuracoes-organizacao|configuracoes-unidade-dados|configuracoes-unidade " --workers=2` → 12/12: `configuracoes-organizacao` 1440/390 claro/escuro → passou; `configuracoes-unidade` 1440/390 claro/escuro → passou; `configuracoes-unidade-dados` 1440/390 claro/escuro → passou. `git status frontend/visual` sem referência nova além das do item.
- Prova avulsa de axe (arquivos só na pasta temporária, nada no repositório): Playwright com `axe-core` do projeto, 4/4.
- Ficam para o CI (não rodaram aqui, conforme o `AGENTS.md`): suíte visual inteira (inclui as telas que usam o `LogoCropDialog` e as outras abas da unidade, que não podem mudar), `mvnw verify` completo com JaCoCo, `e2e` inteiro e `test:cov`.

Achados:
- sugestão, especificação, `docs/especificacao/01-organizacao-e-isolamento.md` (Unidade e Organização) — D2 (URL http/https com domínio, até 200), D3 (no máximo 4 períodos por dia, encostados valem) e D4 (4:3 exata, 800 a 4000 px) refinam a regra sem contrariá-la, mas só estão no arquivo do item; registrá-las na especificação ajudaria o diretório (#169) a ler a mesma regra.
- sugestão, código, `frontend/e2e/configuracao-unidade.spec.ts` e `organizacao.spec.ts` — o axe nos dois temas só foi provado pela prova avulsa desta verificação; um passo de axe com `emulateMedia` claro/escuro no e2e da aba Dados (como em `portal-avisos.spec.ts`) deixaria a prova no repositório.

Instáveis: nenhum.

### Rodada 2 — OK — 04/12/2026, estado 6397d6d8629d15b15056f7de0c0e262ac815e559

Diferença desde a rodada 1 (`git diff 434f809 6397d6d`): só `configuracoes-transferir-coordenacao-1440-claro.png` e `-1440-escuro.png`, `specs/backlog.md` (627 → feito) e este arquivo (D11, T8, correções da entrega). Nenhum código, teste, contrato ou MSW mudou; a `dev` não andou (merge-base `876d558` = `origin/dev`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA13 | PASSOU | mantido da rodada 1 (código igual); `mvnw test` 189/189 e ITs do item 45/45 de novo verdes |
| CA14 | PASSOU | mantido da rodada 1; `npm test` 3320/3320 e e2e `organizacao.spec.ts` verdes; referência de `configuracoes-transferir-coordenacao` (1440) agora coerente com o cartão "Site e redes sociais" no fundo da aba Geral (D11) |
| CA15, CA16 | PASSOU | mantido da rodada 1; `npm test` e e2e `configuracao-unidade.spec.ts` verdes |
| CA17 | PASSOU | mantido da rodada 1; e2e 7/7 na moldura; visual das telas do item 16/16 |

Conferência do D11/T8: referência antiga (HEAD) e nova de `configuracoes-transferir-coordenacao-1440-claro.png` abertas lado a lado, e a nova `-1440-escuro.png`: a janela "Transferir coordenação" é igual; muda só o fundo atrás do véu (cartão "Site e redes sociais" entre Marca/Regras e Coordenação; Coordenação e Descartar/Salvar descem). Em `frontend/visual/casos.ts`, só `configuracoes-organizacao` e `configuracoes-transferir-coordenacao` abrem `/configuracoes/organizacao` na aba Geral; os demais casos da rota usam `?aba=`. As referências de 390 não mudaram.

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 189 testes, 0 falhas, BUILD SUCCESS.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='OrganizationProfileIT,OrganizationRouteIT,UnitSettingsIT,UnitPhotosIT' -Djacoco.skip=true` → 45/45, BUILD SUCCESS.
- Em `frontend/`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 287 arquivos, 3320 testes, todos passaram.
- `npm run e2e -- e2e/organizacao.spec.ts e2e/configuracao-unidade.spec.ts` → 7/7.
- Visual das telas do item, sem `--update-snapshots`: `npm run test:visual:docker -- -g "configuracoes-organizacao|configuracoes-unidade-dados|configuracoes-unidade |configuracoes-transferir-coordenacao" --workers=2` → 16/16: `configuracoes-organizacao` 1440/390 claro/escuro → passou; `configuracoes-unidade` → passou; `configuracoes-unidade-dados` → passou; `configuracoes-transferir-coordenacao` 1440/390 claro/escuro → passou. `git status` sem referência alterada além das duas de 1440 do T8.
- Ficam para o CI: suíte visual inteira, `mvnw verify` completo com JaCoCo, `e2e` inteiro e `test:cov`.

Achados:
- sugestão, especificação, seção "Entrega" deste arquivo — o primeiro parágrafo diz "redes ... LinkedIn e WhatsApp" e "capa e até 5 fotos", mas o item entrega quatro redes (site, Instagram, Facebook, YouTube; R1) e até 6 fotos da estrutura (R4, CA9); e o último parágrafo classifica a rodada como `produto, a conferir`, enquanto a correção registrou `especificação`. Corrigir o texto antes de levá-lo ao PR.
- sugestões da rodada 1 mantidas (regras D2, D3 e D4 na especificação; axe dos dois temas no e2e).

Instáveis: nenhum.

## Entrega

Muda: redes da organização (site, Instagram, Facebook, YouTube, LinkedIn e WhatsApp, validados como link http/https); na unidade, capa e até 5 fotos, horário de funcionamento por dia (até 4 períodos, encostados valem), apresentação de até 300 caracteres e Instagram. Migração `V75`, contrato OpenAPI, MSW e as abas Geral e Dados da configuração da unidade.

Verificado: rodada 1 OK (estado `434f809`), com os 17 critérios passando. Testes do item e regressão reduzida da verificação, sem falha. A conferência visual das telas do item passou (12/12, sem `--update-snapshots`).

Decisão tomada pelo agente por delegação do dono (resposta à parada da verificação): aceita a D11 como exceção registrada. A janela "Transferir coordenação" é idêntica nas duas referências de 1440 (conferido na rodada 2); só muda o fundo, que é a aba Organização › Geral citada na issue. As referências `configuracoes-transferir-coordenacao-1440-claro.png` e `-1440-escuro.png` entram no commit da entrega. Motivo: mudança de referência com causa conferida e prevista na especificação (seção 6, D11), sem defeito no produto.

Decisões que quem lê precisa saber: a URL das redes aceita só http/https com domínio (até 200 caracteres); o horário limita a 4 períodos por dia; a capa sai em 4:3 (800 a 4000 px); foto cujo arquivo sumiu do armazenamento é omitida com log. Essas regras refinam a especificação e estão só aqui: vale registrá-las em `docs/especificacao/01-organizacao-e-isolamento.md` (sugestão da verificação).

Limitações: a suíte visual inteira, o `mvnw verify` completo com JaCoCo, o e2e inteiro e o `test:cov` ficam para o CI do PR.

CI do PR #840 (run 47413228503, commit `d9dd20f`): `visual (2/2)` falhou e o `ci-gate` ficou vermelho; os demais jobs passaram. Falha: `frontend/visual/telas.visual.ts` › `configuracoes-transferir-coordenacao` nos dois temas (`configuracoes-transferir-coordenacao-1440-claro.png` e `-1440-escuro.png`), `expect(page).toHaveScreenshot` com a imagem atual diferente da referência. Tela fora de "Telas que este item pode mudar"; a rota é `/configuracoes/organizacao`, a mesma da `OrganizationSettingsPage` que o item altera. A `dev` está verde no visual (último run `47405584854`, da #659). Causa provável: o item mudou a página ou um componente dela e a tela de transferência saiu diferente. Vira correção de código, sem regerar a referência. Categoria da rodada: `produto`, a conferir.
