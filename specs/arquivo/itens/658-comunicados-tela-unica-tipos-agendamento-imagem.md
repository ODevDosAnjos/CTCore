# 658 — RF-COM-01/02 · Comunicados: tela única, destino por escopo, tipos novos, agendamento e imagem

Origem: issue #658 (Sprint 10.5, autor `ODevDosAnjos`, com as alterações de 28/11/2026), RF-COM-01, RF-COM-02, RN-COM-01, RN-COM-04, RN-COM-06, RN-COM-07 e RN-COM-12 (`docs/especificacao/13-comunicacao-e-notificacoes.md`), RNF-51, RNF-53 e RNF-57 (`00-visao-geral.md`) e decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/658-comunicados-tela-unica-tipos-agendamento-imagem`.
Tempos: especificar 12 min · construir 24 min (2 rodadas) · verificar 17 min (regressão 14 min; 2 rodadas) · entregar 4 min (estimado; a hora de início não foi anotada)

## 1. Objetivo

Ajustar Comunicação › Comunicados e Novo comunicado ao que o dono pediu no teste da 10.5: a lista com os filtros completos e as ações no "⋯", uma tela só para criar comunicado (a "Organização inteira" vira uma opção do destino, sem a janela separada), os tipos "Aula avulsa" e "Outro", o agendamento com limites (RNF-53) e a imagem que se ajusta sozinha. Serve a quem envia comunicados (Coordenador, Administrador, Professor com a permissão).

Fora do escopo: o destino em cascata Unidade › Modalidade › Turma, sem rótulos compostos e com a frase de quem recebe (vai para a #791, decisão do dono de 28/11/2026); a ordem dos destinos do mais amplo ao mais restrito (idem); "Editar" do agendado (a edição vem na #375, Sprint 13; D1); a aula avulsa na Agenda (#655); Configurações › Textos (D3); a imagem no formulário do celular (D6).

## 2. Requisitos

- R1 (RF-COM-01, RNF-45): a lista e o Novo comunicado não mostram a contagem do dia no cabeçalho, exceto quando faltam 5 ou menos do limite do destino; quando o destino é a organização inteira, a contagem é a do limite próprio dela (RN-COM-07).
- R2 (RF-COM-01, RNF-51): na lista, as ações do agendado ficam no menu "⋯" (hoje só "Cancelar", D1); o enviado não tem menu.
- R3 (RF-COM-01, RNF-51): Filtros da lista com período (atalhos Hoje, Ontem, 7, 15, 30 dias e datas), autor, unidade, modalidade, turma e tipo, com vários valores em cada um; mais recentes primeiro.
- R4 (RF-COM-01): a API aceita os filtros `authorId` e `modalityId` (D4) e lista os autores que a pessoa pode filtrar, no mesmo alcance da lista (D5).
- R5 (RF-COM-02, RN-COM-01): não existe mais a janela separada da organização inteira; "Organização inteira" é uma opção do destino na própria tela Novo comunicado, só para o Coordenador; o Administrador não vê a opção e a API recusa o envio dele para a organização (403).
- R6 (RN-COM-04): existem os tipos "Aula avulsa" (`EXTRA_CLASS`, com título e texto iniciais prontos e editáveis) e "Outro" (`OTHER`, com título e texto vazios); os outros tipos continuam com título e texto iniciais prontos e editáveis; título e texto continuam obrigatórios ao enviar.
- R7 (RNF-53, RN-COM-06): a API recusa (400 no campo `sendAt`) o agendamento no passado e o agendamento depois do fato de que o comunicado trata: o início da aula (`aboutDate` e `aboutTime`, D2) ou o início do dia sem aula ligado (`noClassDayId`).
- R8 (RNF-53): na tela, o campo de data e hora do agendamento só aceita instantes entre agora e o fato de que o comunicado trata, com mensagem no campo; "Agendar" pode ser desfeito, voltando a "Enviar agora", e há um só botão para confirmar (página, janela de agendar do celular e janela "Avisar turma" da aula).
- R9 (RF-COM-02): a imagem pode ser arrastada, colada (Ctrl+V com imagem na área de transferência) ou escolhida; mostra a prévia com "Trocar" e "Remover".
- R10 (RF-COM-02): antes de enviar, a imagem é reduzida para no máximo 1600 px no lado maior e no máximo 5 MB, mantendo a proporção (D7); formato fora de JPG, PNG e WebP mostra um erro que diz os formatos aceitos, sem enviar nada.

## 3. Critérios de aceite

- CA1 (R1): dado o limite da unidade com 3 de 20 usados, quando a lista ou o Novo comunicado abre, então o cabeçalho não mostra contagem; com 16 de 20, mostra "16 de 20 enviados hoje" na lista.
- CA2 (R1): dado o Coordenador com a organização em 17 de 20 e o destino "Organização inteira" escolhido, quando a tela mostra o cabeçalho, então a contagem é a da organização (17 de 20), não a da unidade.
- CA3 (R2): dado um agendado e um enviado na lista, quando a pessoa abre o "⋯" do agendado, então vê só "Cancelar"; o enviado não tem "⋯"; não aparece "Editar" em nenhum.
- CA4 (R3): dado a lista, quando a pessoa abre Filtros, então vê Período (com os atalhos do modelo), Autor, Unidade, Modalidade, Turma e Tipo (com "Aula avulsa" e "Outro"); escolher dois autores e uma modalidade põe `authorId` e `modalityId` no endereço e na consulta à API.
- CA5 (R4): dado comunicados de dois autores, para modalidade e para turmas de modalidades diferentes, quando o Coordenador lista com `authorId=<A>`, então vêm só os de A; com `modalityId=<M>`, vêm os com destino na modalidade M e os de turma da modalidade M; `authorId` ou `modalityId` inválido (não UUID ou mais de 50 valores) é 400.
- CA6 (R4): dado comunicados da organização A e B, quando `GET /announcements/authors` é chamado, então o Coordenador de A vê só autores de A; o Administrador vê só autores de comunicados das unidades dele; o Professor vê só os do que ele pode ver; sem a permissão de comunicados, 403; sem sessão, 401.
- CA7 (R5): dado o Coordenador, quando abre Novo comunicado, então "Organização inteira" aparece entre os destinos da própria tela (cartões no computador, lista no celular); escolhida, a prévia e o envio usam `targetKind: ORGANIZATION`, sem abrir outra janela nem mudar de endereço.
- CA8 (R5): dado o Administrador, quando abre Novo comunicado, então "Organização inteira" não aparece; `POST /announcements` com `targetKind: ORGANIZATION` pelo Administrador é 403 (teste de API).
- CA9 (R5): dado o endereço antigo `/comunicados?novo=organizacao`, quando aberto, então mostra só a lista; o componente `OrganizationAnnouncementDialog` não existe mais no código.
- CA10 (R6): dado o Novo comunicado, quando a pessoa escolhe "Aula avulsa", então título e texto vêm preenchidos (com turma, data e horário quando a tela abriu com eles) e editáveis; ao escolher "Outro", título e texto ficam vazios; enviar "Outro" com título ou texto vazio mostra o erro no campo e a API devolve 400.
- CA11 (R6): dado a API, quando `GET /announcements/templates` é chamado, então traz `EXTRA_CLASS` com título e texto da plataforma e `OTHER` com título e texto vazios; `POST /announcements` aceita `type` `EXTRA_CLASS` e `OTHER` (201) e a lista os devolve com esses tipos.
- CA12 (R7): dado `sendAt` no passado, quando `POST /announcements`, então 400 no campo `sendAt` e nada é gravado.
- CA13 (R7): dado `aboutDate` e `aboutTime` de uma aula e `sendAt` um minuto depois do início dela (no fuso da unidade do destino), quando `POST /announcements`, então 400 no campo `sendAt`; com `sendAt` antes do início, 201 `SCHEDULED`; `aboutDate` sem `aboutTime` limita ao início do dia (00:00 na unidade); `aboutDate` ou `aboutTime` mal formados são 400 no próprio campo.
- CA14 (R7): dado um dia sem aula ligado (`noClassDayId`), quando o `sendAt` cai no primeiro dia do período ou depois, então 400 no campo `sendAt`.
- CA15 (R8): dado o Novo comunicado aberto a partir de uma aula (`date` e `time` no endereço), quando a pessoa escolhe "Agendar", então o campo de data e hora tem mínimo agora e máximo o início da aula; um valor fora disso mostra "Escolha uma data e hora entre agora e o início da aula." no campo e não envia; escolher "Enviar agora" de novo some com o campo e o botão volta a "Enviar".
- CA16 (R8): dado a janela "Avisar turma" da aula, quando a pessoa clica "Agendar", então o rodapé mostra "Voltar" e um só botão de confirmar o agendamento ("Enviar agora" some); "Voltar" desfaz e o rodapé volta ao inicial; o envio leva `aboutDate` e `aboutTime` da aula.
- CA17 (R8): dado o celular, quando a pessoa toca "Agendar", então a janela de agendar tem "Voltar" e um só "Agendar", com os mesmos limites de CA15.
- CA18 (R9): dado o Novo comunicado no computador, quando a pessoa solta uma imagem na área, cola uma imagem na tela ou escolhe pelo botão, então a imagem é enviada e aparece a prévia com "Trocar" e "Remover"; colar texto num campo não é interceptado.
- CA19 (R10): dado uma imagem PNG de 4000 x 3000 px, quando escolhida, então o arquivo enviado a `POST /announcements/image` tem no máximo 1600 x 1200 px e no máximo 5 MB (teste com o decodificador simulado); uma imagem de 800 x 600 px e 200 kB vai como está.
- CA20 (R10): dado um arquivo GIF ou PDF, quando escolhido, arrastado ou colado, então aparece "Envie uma imagem JPG, PNG ou WebP." e nada é enviado à API.

## 4. Plano técnico

- Dados: migração a criar `backend/src/main/resources/db/migration/V78__announcement_types.sql` (confirmar o próximo número livre na hora): troca a restrição de `announcement.type` (V44) para aceitar também `EXTRA_CLASS` e `OTHER`. `text_model` (V46) não muda (D3). Nada de seed novo.
- API:
  - `GET /api/v1/announcements`: novos filtros `authorId` (lista de UUID, OU entre eles, até 50) → `a.author_account_id in (:author)`; `modalityId` (lista de UUID, até 50) → `a.modality_id in (:mod) or a.class_id in (select id from training_class where organization_id = :org and modality_id in (:mod)) or exists (announcement_class ac join training_class k ... k.modality_id in (:mod))` (D4). `type` aceita os sete tipos.
  - `GET /api/v1/announcements/authors` (rota nova): `{ items: [{ id, name }] }`, autores distintos dos comunicados que a pessoa vê, com o mesmo `where` de alcance de `list` (Coordenador tudo; Administrador as unidades dele; Professor o seu e o das suas turmas), ordenados por nome; nome = `coalesce(nullif(btrim(name), ''), email)` como na lista. Só lê; não audita. 403 sem a permissão; 401 sem sessão.
  - `GET /api/v1/announcements/templates`: além dos cinco modelos editáveis, `EXTRA_CLASS` (texto da plataforma em `messages.properties`, chaves `announcement.template.EXTRA_CLASS.title` e `.body`, com `{turma}`, `{data}` e `{horario}`) e `OTHER` (`""`, `""`).
  - `POST /api/v1/announcements` (e o `Draft`): campos opcionais `aboutDate` (`AAAA-MM-DD`) e `aboutTime` (`HH:MM`). Com `sendAt`: recusa (400 `sendAt`) quando `sendAt` > início do fato. Início do fato: `aboutDate` + `aboutTime` (ou 00:00 sem hora) no fuso da unidade do destino (`zoneOf`); com `noClassDayId`, 00:00 de `no_class_day.start_date` no fuso da unidade (D2). `aboutTime` sem `aboutDate` é 400 em `aboutTime`. A regra "no passado" já existe (`!sendAt.isAfter(now)`). `aboutDate`/`aboutTime` não são gravados (D2).
  - `docs/openapi.yaml`: `AnnouncementType` com sete valores; parâmetros `authorId` e `modalityId`; rota `/announcements/authors` com o esquema `AnnouncementAuthors` (a criar); `AnnouncementDraft` com `aboutDate` e `aboutTime`; descrição do `POST` com a janela; `AnnouncementTemplates` cita os sete tipos.
- Interface:
  - Lista (`AnnouncementsPage`): tira o `OrganizationAnnouncementDialog` e o `?novo=organizacao`; o `RowActions` já está no "⋯" com só "Cancelar" (conferir com teste, CA3); `filterKeys` passa a `["from", "to", "authorId", "unitId", "modalityId", "classId", "type"]`; `fetchAnnouncements` repassa as novas chaves. Os atalhos de período vêm do `period` do `ListPage` (modelo #650).
  - Filtros (`AnnouncementFilters.useAnnouncementSections`): seções Autor (de `GET /announcements/authors`), Unidade e Modalidade (de `useStudentFilterOptions`: `units` e `modalities`), Turma e Tipo (sete tipos).
  - Novo comunicado (`NewAnnouncementPage`): `chooseKind("ORGANIZATION")` passa a escolher o destino `ORGANIZATION` na própria tela (`setKind`, `setTarget("ORGANIZATION")`); o `AnnouncementTargetPicker` mostra o cartão e a opção do celular como hoje, mas sem navegar. Cabeçalho: contagem do destino (`daily.organization` quando o destino é a organização). Agendar: `min`/`max` no `DateField` `datetime-local` a partir de `todayIso`/relógio e de `date`/`time` do endereço (ou do dia sem aula); validação local antes de enviar com a mensagem nova `announcements.new.fields.sendAtWindow`; envia `aboutDate`/`aboutTime` quando o endereço os traz. Imagem: troca `FileField` por `FileDrop` (prévia, "Trocar", "Remover", arrastar), `onPaste` no `<form>` que só age quando `clipboardData.files` tem imagem, e passa o arquivo por `shrinkImage` antes de `uploadAnnouncementImage`.
  - `ScheduleDialog`: recebe `min`/`max` e a mensagem da janela; mantém "Voltar" + um "Agendar".
  - `AnnounceLessonDialog`: no modo agendar, rodapé "Voltar" + "Confirmar agendamento" (some "Enviar agora"); `min`/`max` pela aula; envia `aboutDate`/`aboutTime` (`notice.date`, `notice.time`). Rodapé inicial igual ao de hoje.
  - `TypeChips` e `ANNOUNCEMENT_TYPES`: sete tipos, na ordem `CANCELED_CLASS, EXTRA_CLASS, TEACHER_CHANGE, SCHEDULE_CHANGE, NO_CLASS_DAY, GENERAL, OTHER` (RN-COM-04).
  - Textos novos em `frontend/src/i18n/pt-BR.json`: `announcements.types.EXTRA_CLASS` ("Aula avulsa"), `announcements.types.OTHER` ("Outro"), `announcements.filters.author`, `.unit`, `.modality`, `announcements.new.fields.sendAtWindow` (e a variante sem aula: "Escolha uma data e hora futuras."), `announcements.new.imageFormat` ("Envie uma imagem JPG, PNG ou WebP."), `announcements.new.imageDrop` se o `FileDrop` pedir rótulo; saem as chaves `announcements.new.org.*` que ficarem sem uso.
  - Quatro estados: os da lista e da tela já existem (`ListPage`, `Content`); nada novo.
- Segurança: permissão conferida no servidor em `GET /announcements/authors` (`requireAnnouncements`) e alcance pelo papel, com RLS da organização (transação da organização); a resposta tem só id e nome do autor (já mostrado na lista), nunca e-mail quando há nome. A recusa do Administrador para `ORGANIZATION` continua em `AnnouncementTargets.resolve`. A imagem continua validada no servidor pelos bytes e até 5 MB (`LogoImage.parse`); a redução do navegador é conveniência, não barreira (D7).
- Arquivos (vistos no repositório):
  - `backend/src/main/java/br/com/ctcore/communication/Announcements.java`: `TYPES` com sete; `Filter` com `authorId` e `modalityId`; `list` com os dois filtros; método `authors(who)` reaproveitando o `where` de alcance (extrair o trecho de alcance para um método privado usado por `list` e `authors`).
  - `backend/src/main/java/br/com/ctcore/communication/AnnouncementController.java`: parâmetros novos em `list`; `@GetMapping("/api/v1/announcements/authors")`.
  - `backend/src/main/java/br/com/ctcore/communication/AnnouncementWrite.java`: `Draft` com `aboutDate` e `aboutTime`; em `create`, a janela do `sendAt` (dentro da transação, depois de `targets.resolve`, para usar a unidade do destino e o `no_class_day`).
  - `backend/src/main/java/br/com/ctcore/mail/TextModels.java`: `announcementTemplates` acrescenta `EXTRA_CLASS` e `OTHER`.
  - `backend/src/main/resources/messages.properties`: `announcement.template.EXTRA_CLASS.title=Aula avulsa` e `.body=Teremos uma aula avulsa de {turma} no dia {data}, às {horario}.`
  - Testes: `backend/src/test/java/br/com/ctcore/communication/AnnouncementCreateIT.java` (tipos novos, janela do `sendAt`, Administrador e `ORGANIZATION`), `AnnouncementsIT.java` (filtros `authorId` e `modalityId`, tipos novos), `AnnouncementsRouteIT.java` (`/announcements/authors`: perfis e organizações), `AnnouncementTemplatesIT.java` (`EXTRA_CLASS` e `OTHER`).
  - `docs/openapi.yaml` (seções citadas acima).
  - `frontend/src/features/announcements/types.ts`, `useAnnouncements.ts` (`fetchAnnouncements` com as chaves novas; `fetchAuthors` a criar), `AnnouncementFilters.tsx`, `AnnouncementsPage.tsx`, `NewAnnouncementPage.tsx`, `AnnouncementTargetPicker.tsx`, `ScheduleDialog.tsx`, `AnnounceLessonDialog.tsx`, `TypeChips.tsx` (sem mudança de código se ler `ANNOUNCEMENT_TYPES`).
  - Removidos: `frontend/src/features/announcements/OrganizationAnnouncementDialog.tsx` e `OrganizationAnnouncementDialog.test.tsx`; o caso visual `comunicados-organizacao` em `frontend/visual/casos.ts` e as quatro referências `frontend/visual/referencias/comunicados-organizacao-*.png`; o ramo `organizacao` de `comunicadosCanvas` em `visual/telas.visual.ts` se ficar sem uso.
  - `frontend/src/mocks/handlers.ts`: lista com `authorId` e `modalityId`; rota `/announcements/authors`; templates com `EXTRA_CLASS` e `OTHER`; criação com a janela do `sendAt` (400 `sendAt`) e os tipos novos.
  - `frontend/src/i18n/pt-BR.json`.
  - A criar: `frontend/src/lib/shrinkImage.ts` (`shrinkImage(file: File): Promise<File>`: recusa tipo fora de `image/jpeg`, `image/png`, `image/webp` com erro próprio; decodifica com `createImageBitmap`; se o lado maior passa de 1600 px, desenha num `canvas` na escala `1600 / maior`; codifica no mesmo tipo (`toBlob`); se ainda passa de 5 MB, recodifica em JPEG com qualidade 0,85, 0,7, 0,55 até caber, senão erro) e `frontend/src/lib/shrinkImage.test.ts`.
  - Testes de tela: `NewAnnouncementPage.test.tsx`, `AnnouncementsPage.test.tsx`, `AnnounceLessonDialog.test.tsx`; `frontend/src/mocks/announcements.msw.test.ts` e `announcements-send.msw.test.ts` (filtros, autores, janela).
- Reuso: `ListPage` com `period` e `sections` (modelo de Lista, #650), `RowMenu`, `FileDrop` (`components/ui/file-drop.tsx`, já na vitrine), `DateField`, `RadioCard`, `useStudentFilterOptions`, `MultiFilter.of`/`within` no back-end, `zoneOf`, `templateFor`, `requireAnnouncements`.
- Telas que este item pode mudar (referências que podem ser regeradas): `comunicados-novo` (chips com os tipos novos, área de imagem), `comunicados-novo-celular` (lista de tipos, se mudar), `comunicados`, `comunicados-celular`, `comunicados-limite`, `comunicados-cancelar` (só se a lista mudar visualmente; não é esperado). Removida: `comunicados-organizacao`. `aula-avisar-turma` não deve mudar (o rodapé inicial fica igual); se mudar, é defeito. `configuracoes-textos` não muda (D3).
- Riscos: (1) a restrição de tipo em V44 tem nome gerado pelo PostgreSQL (`announcement_type_check`): conferir o nome no `AnnouncementSchemaIT` ou no banco antes de escrever o `drop constraint`; (2) `createImageBitmap` e `canvas` não existem no jsdom: o teste simula os dois (como o `LogoCropDialog.test.tsx`); (3) o `onPaste` no formulário não pode impedir colar texto no título ou no texto (só `preventDefault` quando há arquivo de imagem); (4) comentário com número de issue precedido de `#` quebra teste no front (memória do projeto): escrever "issue 375"; (5) `min`/`max` do `datetime-local` usam a hora local do navegador e o servidor usa o fuso da unidade: a validação final é a do servidor (CA13); (6) testes antigos que abrem `?novo=organizacao` ou esperam cinco tipos quebram e são atualizados nas tarefas.

## 5. Tarefas

Item em quatro etapas no mesmo branch e no mesmo PR; cada etapa termina com `lint`, `typecheck` e os testes dela verdes, e um commit. Comandos do back-end na raiz; do front, de dentro de `frontend/`. Relógio: testes novos do front usam `vi.setSystemTime`; os de API usam instantes fixos (2000 para o passado, 2099 para o futuro), sem ler a data de hoje.

**Etapa 1 — API, contrato e MSW**

- [x] T1: migração V78 dos tipos; `TYPES`, `TextModels.announcementTemplates` e `messages.properties` com `EXTRA_CLASS` e `OTHER`; testes em `AnnouncementTemplatesIT` e `AnnouncementCreateIT` (criar e listar os dois tipos; `OTHER` com título vazio é 400) — cobre CA10 (parte da API), CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='AnnouncementTemplatesIT,AnnouncementCreateIT' -Djacoco.skip=true`.
- [x] T2: janela do `sendAt` em `AnnouncementWrite.create` (`aboutDate`, `aboutTime`, `noClassDayId`) e Administrador com `ORGANIZATION` (o teste já existe em `permissions`; conferir que continua) — cobre CA8 (API), CA12, CA13, CA14 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AnnouncementCreateIT -Djacoco.skip=true`.
- [x] T3: filtros `authorId` e `modalityId` em `Announcements.list` e rota `GET /announcements/authors`, com testes de filtro em `AnnouncementsIT` e de perfis, organizações, 401 e 403 em `AnnouncementsRouteIT` — cobre CA5, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='AnnouncementsIT,AnnouncementsRouteIT' -Djacoco.skip=true`.
- [x] T4: `docs/openapi.yaml` (tipos, filtros, rota de autores, `aboutDate`/`aboutTime`, janela) e `frontend/src/mocks/handlers.ts` no mesmo contrato, com casos em `announcements.msw.test.ts` e `announcements-send.msw.test.ts` — cobre CA5, CA6, CA11, CA13 no MSW — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `npx vitest run src/mocks/announcements.msw.test.ts src/mocks/announcements-send.msw.test.ts`.

**Etapa 2 — Lista**

- [x] T5: `types.ts` (sete tipos), `useAnnouncements.ts` (`fetchAuthors`, chaves novas), `AnnouncementFilters.tsx` (Autor, Unidade, Modalidade, Turma, Tipo), `AnnouncementsPage.tsx` (sem a janela da organização, `filterKeys` novos), textos pt-BR; testes em `AnnouncementsPage.test.tsx` (cabeçalho com 3 e com 16 de 20, "⋯" só com "Cancelar" no agendado e nada no enviado, seções e endereço dos filtros, `?novo=organizacao` mostra só a lista) — cobre CA1 (lista), CA3, CA4, CA9 (parte da lista) — prova: `npx vitest run src/features/announcements/AnnouncementsPage.test.tsx`.

**Etapa 3 — Novo comunicado: destino da organização, tipos e agendamento**

- [x] T6: `NewAnnouncementPage.tsx` e `AnnouncementTargetPicker.tsx` com "Organização inteira" na própria tela e a contagem do destino; apagar `OrganizationAnnouncementDialog.tsx` e o teste dele; tipos novos com os textos iniciais; janela do agendamento (`min`/`max`, mensagem, `aboutDate`/`aboutTime`, voltar a "Enviar agora") na página, no `ScheduleDialog` e no `AnnounceLessonDialog` (rodapé de agendar com "Voltar" e um só confirmar); testes em `NewAnnouncementPage.test.tsx` e `AnnounceLessonDialog.test.tsx` com `vi.setSystemTime` — cobre CA1 (tela), CA2, CA7, CA8 (tela), CA9, CA10, CA15, CA16, CA17 — prova: `npx vitest run src/features/announcements/NewAnnouncementPage.test.tsx src/features/announcements/AnnounceLessonDialog.test.tsx`.

**Etapa 4 — Imagem e referências visuais**

- [x] T7: `frontend/src/lib/shrinkImage.ts` e o teste dele (4000 x 3000 vira no máximo 1600 x 1200 e 5 MB; 800 x 600 de 200 kB vai como está; GIF recusado; recodificação quando passa de 5 MB); na página, `FileDrop` com arrastar, colar e escolher, prévia com "Trocar" e "Remover", erro de formato; testes em `NewAnnouncementPage.test.tsx` (soltar, colar imagem, colar texto não interceptado, GIF não chama a API, arquivo enviado é o reduzido) — cobre CA18, CA19, CA20 — prova: `npx vitest run src/lib/shrinkImage.test.ts src/features/announcements/NewAnnouncementPage.test.tsx`.
- [x] T8: tirar o caso `comunicados-organizacao` de `visual/casos.ts` (e o ramo sem uso em `visual/telas.visual.ts`) com as quatro referências dele, e regerar só as referências das telas listadas em "Telas que este item pode mudar" que mudaram — não cobre critério novo: é o passo 4 do fluxo da issue e a regra "Escopo das telas" do AGENTS.md — prova: `npm run test:visual:docker -- --update-snapshots -g "comunicados" --workers=2` e `git status visual/referencias` mostrando só `comunicados-*`.

## 6. Decisões

- D1 (muda o comportamento): "Editar" não aparece no "⋯" do agendado. A edição do agendado só existe na #375 (Sprint 13, RN-COM-06) e a RNF-57 manda não mostrar o que não funciona; o "⋯" leva só "Cancelar" e ganha "Editar" quando a #375 for feita. Alternativa descartada: "Editar" desabilitado (contraria a RNF-57).
- D2 (muda o comportamento): o "fato de que o comunicado trata" chega à API em `aboutDate` e `aboutTime` opcionais (a tela os tem quando abre a partir da aula: `date` e `time` do endereço ou `notice.date`/`notice.time`), ou vem do `noClassDayId`. O limite é o **início** do fato: o início da aula; sem hora ou no dia sem aula, 00:00 do (primeiro) dia, no fuso da unidade do destino. Motivo: aviso que chega depois de a aula começar ou durante o dia sem aula já não serve; a RNF-53 diz "nunca depois do fato". Os dois campos não são gravados (a edição do agendado, que poderia precisar deles, é da #375). Sem `aboutDate` nem `noClassDayId` (comunicado avulso), só vale "no futuro". Alternativas descartadas: o servidor achar a aula pela grade da turma (a aula pode ser avulsa ou remarcada, e a tela já sabe a data); o fim do dia como limite (leitura literal, mas o aviso perderia o propósito).
- D3: "Aula avulsa" tem título e texto iniciais fixos da plataforma e "Outro" começa vazio, os dois fora de Configurações › Textos. A RN-COM-12 define um catálogo fixo de nove modelos editáveis ("os cinco tipos de comunicado"); pôr "Aula avulsa" ali seria mudar essa regra e a tela de Textos, que a issue não cita. Alternativa: o décimo modelo editável (exige mudar a RN-COM-12 antes; pode virar pedido ao dono).
- D4: o filtro por modalidade pega o comunicado com destino na modalidade e o de turma (ou turmas, no dia sem aula) dessa modalidade. Motivo: quem filtra por Jiu-Jitsu espera ver os avisos das turmas de Jiu-Jitsu. Alternativa: só destino `MODALITY` (deixaria de fora a maioria dos avisos).
- D5: as opções do filtro Autor vêm de uma rota nova, `GET /announcements/authors`, no alcance da lista. A lista de usuários não serve ao Professor (sem acesso) e mostraria quem nunca enviou. Alternativa: autores só da página atual (a lista de opções mudaria a cada página).
- D6: o formulário do celular continua sem imagem e sem "Fixar até", como hoje (canvas do celular); a imagem inteligente vale no computador. Motivo: a issue não pede mudar o celular e isso mexeria na referência `comunicados-novo-celular` além do pedido. Alternativa: levar a imagem ao celular (fica para a #791 ou outro item, se o dono quiser).
- D7: "recorte e redução automáticos" = redução proporcional até 1600 px no lado maior e recodificação até 5 MB, sem cortar parte da imagem. A especificação não define proporção de corte e o portal mostra a imagem inteira (`object-contain`). O servidor continua aceitando até 5 MB pelos bytes, sem exigir 1600 px (a redução é do navegador). Alternativa: cortar numa proporção fixa (inventaria regra).
- D8: o caso visual `comunicados-organizacao` sai com as quatro referências, porque a janela deixou de existir (Pronto quando da issue); não se cria caso novo para a opção na tela, coberta pelo teste de tela (CA7). Alternativa: caso novo `comunicados-novo-organizacao` (mais uma referência sem mudança visual relevante).
- Suposição: o nome da restrição de tipo em V44 é o padrão do PostgreSQL (`announcement_type_check`); se não for, a migração usa o nome real (risco 1).
- Suposição: o Professor só vê, no filtro Autor, autores dos comunicados que ele já pode ver; se o dono quiser o filtro Autor só para Coordenador e Administrador, a seção some para o Professor sem mudar a API.

## Construção

- T1 (Etapa 1): `V78__announcement_types.sql`, `Announcements.java` (`TYPES`), `TextModels.java`, `messages.properties`, `AnnouncementTemplatesIT`, `AnnouncementCreateIT` (`newTypes`) — `mvnw verify -Dit.test='AnnouncementTemplatesIT,AnnouncementCreateIT'` → 1 + 8 testes verdes. O `filters` de `AnnouncementsIT` usava `type=OTHER` como inválido; passou a `INVALID`.
- T2: `AnnouncementWrite.java` (`aboutDate`, `aboutTime`, `checkWindow` no fuso da unidade), `AnnouncementCreateIT` (`scheduleWindow`; `permissions` segue verde) — `mvnw verify -Dit.test=AnnouncementCreateIT` → 8 verdes.
- T3: `Announcements.java` (filtros `authorId` e `modalityId`, `authors`), `AnnouncementController.java` (`GET /announcements/authors`), `AnnouncementsIT` (`authorAndModality`), `AnnouncementsRouteIT` (`authors`: perfis, organizações, 401, 403) — `mvnw verify -Dit.test='AnnouncementsIT,AnnouncementsRouteIT'` → 13 + 4 verdes.
- T4: `docs/openapi.yaml`, `mocks/handlers.ts`, `announcements.msw.test.ts`, `announcements-send.msw.test.ts`; `texts.msw.test.ts` passou a esperar os sete tipos — `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` verde; `npx vitest run` dos três arquivos MSW → verdes.
- T5 (Etapa 2): `types.ts`, `useAnnouncements.ts`, `AnnouncementFilters.tsx`, `AnnouncementsPage.tsx`, `pt-BR.json`, `AnnouncementsPage.test.tsx` — `npx vitest run src/features/announcements/AnnouncementsPage.test.tsx` → 17 verdes.
- T6 (Etapa 3): `NewAnnouncementPage.tsx`, `AnnouncementTargetPicker.tsx`, `ScheduleDialog.tsx`, `AnnounceLessonDialog.tsx`, `announcementTemplates.ts`, `pt-BR.json`; `OrganizationAnnouncementDialog.tsx` e o teste dele apagados; testes em `NewAnnouncementPage.test.tsx` e `AnnounceLessonDialog.test.tsx` com `vi.setSystemTime` — `npx vitest run` dos dois arquivos → verdes.
- T7 (Etapa 4): `lib/shrinkImage.ts` e `lib/shrinkImage.test.ts` (5 casos), `NewAnnouncementPage.tsx` com `FileDrop` e `onPaste` no formulário do computador (D6), `NewAnnouncementPage.test.tsx` (escolher com o arquivo reduzido a 1600 x 1200, soltar, colar imagem, colar texto não interceptado, GIF e PDF sem chamada à API); chaves `imageAlt`, `imageRemove`, `imageUploading` e `imageChoose` sem uso saíram do `pt-BR.json` — `npx vitest run src/lib/shrinkImage.test.ts src/features/announcements/NewAnnouncementPage.test.tsx` → 5 + 31 verdes.
- T8: caso `comunicados-organizacao` fora de `visual/casos.ts`, ramo `organizacao` fora de `visual/telas.visual.ts`, as quatro referências dele apagadas; `comunicados-cancelar` passou a abrir o "⋯" e escolher "Cancelar" — `npm run test:visual:docker -- --update-snapshots -g "comunicados" --workers=2` → 24 passaram; `git status visual/referencias` só com `comunicados-*`. Nenhum container ficou; a imagem `mcr.microsoft.com/playwright:v1.64.1-noble` já existia antes e ficou.
- Fechamento: `npm run lint` e `npm run typecheck` verdes; testes do item no front (pasta `announcements`, `shrinkImage`, os três MSW, `src/test`, `shell`, `tokens`, `telasCanvas*`, `LessonPanelPage`, `NewLessonDialog`, `features/texts`, `file-drop`) → 25 arquivos, 750 testes verdes. O lint pegou `setState` síncrono no efeito da prévia em `NewAnnouncementPage.tsx`, linha que o item tocou; a prévia passou a ser derivada da combinação destino + canais, sem mudar o comportamento.
- Arquivos contáveis (código, testes, i18n, contrato; sem PNG): 34.

Desvios e decisões da construção:

- O plano supunha "Cancelar" já no "⋯"; a linha mostrava "Cancelar" solto. Para o CA3, o `RowMenu` da lista passou a `always` (comentário "issue 658, D1"). Isso muda as referências da lista.
- O filtro Unidade só aparece em "Todas as unidades" (RNF-58). A busca da lista não injeta a unidade do escopo, então a lista se comporta como antes.
- A contagem da organização no cabeçalho do novo comunicado só aparece com uma unidade escolhida, porque `daily-limit` exige unidade.
- No dia sem aula, a mensagem do agendamento reaproveita "início da aula" (`fields.sendAtWindow`).
- No portal, os rótulos dos tipos novos caem em "Aviso" pelo `defaultValue` que já existe. Não mudou.
- Não houve commit por etapa: a skill `construir` proíbe commit, e isso diverge do "um commit por etapa" do AGENTS.md. O commit único fica com a `entregar`.

Referências visuais:

- Regeradas por mudança pedida:
  - `comunicados` (1440 e 390, claro e escuro): "⋯" no lugar de "Cancelar".
  - `comunicados-cancelar` (1440, claro e escuro): a janela abre pelo "⋯".
  - `comunicados-limite` (quatro): "⋯".
  - `comunicados-celular` (quatro): "⋯" no cartão.
  - `comunicados-novo` (1440, claro e escuro): "Organização inteira", "Aula avulsa" e "Outro", área de soltar imagem.
  - `comunicados-novo-celular` (1440, claro e escuro): no computador, os mesmos tipos e a área da imagem.
- Apagadas: as quatro `comunicados-organizacao-*` (D8).
- `aula-avisar-turma` não mudou.

### Correção da entrega

- Rodada de correção 1, causa `produto` (CI do PR #849): `AnnouncementSchemaIT.checks` usava `OTHER` como tipo inválido, e a `V78` deste item tornou `OTHER` válido. O valor de prova passou a `INVALID`, sem mudar o check. Arquivo: `backend/src/test/java/br/com/ctcore/communication/AnnouncementSchemaIT.java` (linha 55). Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AnnouncementSchemaIT -Djacoco.skip=true` → 4 testes verdes, BUILD SUCCESS. Nenhum outro teste usa `announcement_type_check` nem `OTHER` como tipo inválido (busca em `backend/src/test` e `infra/seed`).
- `DailyReceiptsPage.test.tsx` (front, falhou só no CI, sem relação com o item): não mexido.

## Verificação

### Rodada 1 — OK — 05/12/2026, estado 055e5ae8d0b7d0f604ab60ae5b85f38e0a7f1b17

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AnnouncementsPage.test.tsx` "Issue 658 CA1, CA9" (16 de 20 mostra "16 de 20 enviados hoje"); `NewAnnouncementPage.test.tsx` "CA7, CA2" (com 3 de 20 não há contagem); visual `comunicados` e `comunicados-limite` passaram |
| CA2 | PASSOU | `NewAnnouncementPage.test.tsx` "Issue 658 CA7, CA2": organização em 17 de 20 → "17 de 20 comunicados hoje" com o destino "Organização inteira" |
| CA3 | PASSOU | `AnnouncementsPage.test.tsx` "Issue 658 CA3": "⋯" do agendado só com "Cancelar"; enviado sem menu; sem "Editar"; visual `comunicados-cancelar` (abre pelo "⋯") passou |
| CA4 | PASSOU | `AnnouncementsPage.test.tsx` "Issue 658 CA4": atalhos Hoje, Ontem, 7, 15, 30 dias e datas; grupos Autor, Unidade, Modalidade, Turma, Tipo (sete tipos); `authorId=p1,p2` e `modalityId=m1` no endereço e na consulta |
| CA5 | PASSOU | `AnnouncementsIT.authorAndModality` (OU de autores, modalidade pelo destino, pela turma e pelas turmas do dia sem aula; inválido e 51 valores → 400) |
| CA6 | PASSOU | `AnnouncementsRouteIT.authors` (Coordenador só a própria organização; Administrador só as unidades dele e vazio sem unidade; Professor só o que vê; 403 sem permissão, aluno e responsável; 401 anônimo) |
| CA7 | PASSOU | `NewAnnouncementPage.test.tsx` "CA7, CA2" (cartão, sem janela, prévia e envio `ORGANIZATION`) e "CA7: no celular" (opção da lista) |
| CA8 | PASSOU | `NewAnnouncementPage.test.tsx` "CA8" (Administrador sem a opção); API: `AnnouncementCreateIT.permissions` (Administrador com `ORGANIZATION` → 403) verde; recusa segue em `AnnouncementTargets.resolve` |
| CA9 | PASSOU | `AnnouncementsPage.test.tsx` "CA1, CA9" (`?novo=organizacao` sem janela); `grep OrganizationAnnouncementDialog` em `frontend/src`, `visual`, `e2e` sem resultado |
| CA10 | PASSOU | `NewAnnouncementPage.test.tsx` "Issue 658 CA10"; `AnnouncementCreateIT.newTypes` (`OTHER` com título ou texto vazio → 400 no campo) |
| CA11 | PASSOU | `AnnouncementTemplatesIT` (sete modelos, `EXTRA_CLASS` da plataforma, `OTHER` vazio); `AnnouncementCreateIT.newTypes` (201 e lista com os tipos); `AnnouncementsIT.authorAndModality` (`type=EXTRA_CLASS,OTHER`) |
| CA12 | PASSOU | `AnnouncementCreateIT.scheduleWindow`: `sendAt` em 2000 → 400 `sendAt`, nada gravado |
| CA13 | PASSOU | `AnnouncementCreateIT.scheduleWindow`: 19:01 → 400; 18:59 → 201 `SCHEDULED`; sem hora, 00:30 → 400 e 23:30 da véspera → 201; `aboutDate`/`aboutTime` mal formados e `aboutTime` sem data → 400 no próprio campo |
| CA14 | PASSOU | `AnnouncementCreateIT.scheduleWindow`: dia sem aula, `sendAt` às 08:00 do primeiro dia → 400; véspera → 201 |
| CA15 | PASSOU | `NewAnnouncementPage.test.tsx` "CA15" com `vi.setSystemTime` (min e max, mensagem da janela, nada enviado, "Enviar agora" some com o campo, envio com `aboutDate`/`aboutTime`) |
| CA16 | PASSOU | `AnnounceLessonDialog.test.tsx` "CA16" (rodapé "Voltar" + "Confirmar agendamento", "Voltar" desfaz, erro fora da janela, envio com `aboutDate`/`aboutTime`); visual `aula-avisar-turma` passou sem regerar |
| CA17 | PASSOU | `NewAnnouncementPage.test.tsx` "CA17" (janela com "Voltar" e um só "Agendar", max da aula, erro fora da janela) |
| CA18 | PASSOU | `NewAnnouncementPage.test.tsx` "CA18, CA19" e "CA18: soltar e colar" (escolher, soltar e colar enviam; prévia com "Trocar" e "Remover"; colar texto não tem `preventDefault`) |
| CA19 | PASSOU | `shrinkImage.test.ts` (4000 x 3000 → 1600 x 1200; 800 x 600 de 200 kB volta o mesmo arquivo; recodificação JPEG; recusa por tamanho); `NewAnnouncementPage.test.tsx` (arquivo enviado é o de 1600 x 1200) |
| CA20 | PASSOU | `NewAnnouncementPage.test.tsx` "CA20" (GIF escolhido, PDF solto e colado → "Envie uma imagem JPG, PNG ou WebP.", nenhum upload); `shrinkImage.test.ts` (sem decodificar) |

Comandos:
- `./backend/mvnw -f backend/pom.xml -q test` → saída 0 (190 testes, 0 falhas).
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='AnnouncementTemplatesIT,AnnouncementCreateIT,AnnouncementsIT,AnnouncementsRouteIT' -Djacoco.skip=true` → 26 testes, BUILD SUCCESS (inclui `OpenApiContractTest` e `ContractRoutesTest` no `test`).
- `frontend/`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 292 arquivos, 3417 testes verdes (inclui `shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`).
- `npm run e2e -- e2e/comunicados.spec.ts e2e/agenda.spec.ts` → 4 passaram (Comunicados abre na moldura; "Avisar turma" envia).
- Visual, sem `--update-snapshots`: `npm run test:visual:docker -- -g "comunicados|aula-avisar-turma" --workers=2` → 28 passaram: `comunicados`, `comunicados-novo`, `comunicados-cancelar`, `comunicados-limite`, `comunicados-celular`, `comunicados-novo-celular` e `aula-avisar-turma`, cada um em 1440 e 390, claro e escuro → passou. Nenhum container ficou; nenhuma imagem nova.
- Segue o padrão de rotas e telas: testes de rotas verdes e e2e da lista dentro da moldura.

Achados:
- sugestão, código, `frontend/src/features/announcements/ScheduleDialog.tsx` (`nowInput`, `sendAtProblem`) — leem `new Date()`/`Date.now()` direto, sem relógio injetado; o AGENTS.md pede relógio por função ou provedor no front. Já era assim antes do item e os testes fixam a hora com `vi.setSystemTime`; pode ir para a migração da issue 693.
- sugestão, código, `NewAnnouncementPage.tsx` (`counter`) — a contagem da organização só aparece com uma unidade escolhida na barra (a rota `daily-limit` exige unidade), como registrado na Construção; em "Todas as unidades" o Coordenador não vê a contagem da organização nem perto do limite. Não contraria o CA2 (cenário com unidade).
- sugestão, processo — não houve um commit por etapa (AGENTS.md, "Item é uma issue só"), desvio já registrado na Construção; a `entregar` deve listá-lo em "Desvios do AGENTS.md" na seção Conformidade.

### Rodada 2 — OK — 05/12/2026, estado 612421d3a81fe52b9293dd2a154a7dbec19e35fb

Diff desde a rodada 1 (`055e5ae8…`): só `AnnouncementSchemaIT.java` (linha 55, valor de prova `OTHER` → `INVALID`, mesmo check `announcement_type_check`), o arquivo do item e `specs/backlog.md` (658 marcado "feito", trabalho da entrega, não afeta critério). Nenhuma mudança no front-end, no contrato nem no código de produção.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA20 | PASSOU (mantido da rodada 1) | o diff não toca código de produção nem testes que os exercitam; ITs do item rodados de novo, verdes |
| CA11 (dependência do check de tipo) | PASSOU | `AnnouncementSchemaIT.checks` (tipo `INVALID` ainda recusado por `announcement_type_check`) e `AnnouncementTemplatesIT`/`AnnouncementCreateIT.newTypes` verdes |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 190 testes, 0 falhas, BUILD SUCCESS.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='AnnouncementSchemaIT,AnnouncementTemplatesIT,AnnouncementCreateIT,AnnouncementsIT,AnnouncementsRouteIT' -Djacoco.skip=true` → 30 testes (4 + 1 + 8 + 13 + 4), BUILD SUCCESS.
- Front-end: sem mudança desde a rodada 1 (lint, typecheck, build, `npm test`, e2e e visual mantidos da rodada 1).
- Busca de outros testes que usem `OTHER` como tipo de comunicado inválido em `backend/src/test` e `infra/seed`: só outros domínios (`AgendaLessonCancelIT`, `NoClassDay*`, `Benefit*`), onde `OTHER` é motivo, não tipo de comunicado.

Achados obrigatórios da rodada anterior: nenhum. A falha do CI (`AnnouncementSchemaIT.checks:55`) está corrigida.
Instáveis: `DailyReceiptsPage.test.tsx` (falhou só no CI do PR #849, passa isolado; fora do item), já registrado na Entrega.
Achados: nenhum novo.

## Entrega

O que muda: Comunicados vira uma tela única, com a lista e o novo comunicado na mesma rota. Os destinos são por escopo, e a organização inteira só aparece para o Coordenador. Entram os sete tipos (`EXTRA_CLASS` e `OTHER` novos, com a migração `V78`). O agendamento ganha janela no fuso da unidade, com data e hora da aula e dia sem aula. A imagem é reduzida no navegador antes do envio (`shrinkImage`, 1600 x 1200). A lista ganha filtros de autor e de modalidade, com a rota `GET /announcements/authors`. O diálogo `OrganizationAnnouncementDialog` sai, e as referências `comunicados-organizacao-*` são apagadas (D8).

Verificação: rodada 2 `OK`, estado `612421d3a81fe52b9293dd2a154a7dbec19e35fb` (a rodada 1, `055e5ae8…`, cobriu o item antes da correção do CI). Testes do back-end e do front, lint, typecheck, build, e2e de `comunicados` e `agenda`, e a conferência visual dos casos `comunicados*` e `aula-avisar-turma` (28 passaram) na rodada 1. Nesta entrega a regressão local não rodou de novo: a base não avançou (`dev` já contida na branch) e o CI do PR roda a prova do conjunto.

Decisões: o `RowMenu` da lista passou a `always`, porque o CA3 pede "Cancelar" no "⋯". A contagem da organização só aparece com uma unidade escolhida, porque a rota `daily-limit` exige unidade. No dia sem aula, a mensagem do agendamento reaproveita "início da aula".

Limitações: em "Todas as unidades", o Coordenador não vê a contagem da organização. `ScheduleDialog.tsx` lê `new Date()` sem relógio injetado (já era assim; os testes fixam a hora com `vi.setSystemTime`); a migração fica com a #693.

CI do PR #849 (run 47484938115, `--ci 1`), falhas:
- CI pegou o que o local não pegou: a regressão local não rodou o `AnnouncementSchemaIT` (teste de #81, fora dos arquivos do item). Causada pelo item (back-end): `br.com.ctcore.communication.AnnouncementSchemaIT.checks:55`, "Expecting code to raise a throwable", na linha `insert(t, t.unitId(), "UNIT", "OTHER", ...)` com `hasMessageContaining("announcement_type_check")`. O teste usa `OTHER` como tipo inválido; a `V78__announcement_types.sql` deste item acrescenta `OTHER` (e `EXTRA_CLASS`) ao check, então o insert passa. Correção feita (rodada 2 de correção, `AnnouncementSchemaIT.java`): o valor de prova passou de `OTHER` para `INVALID`, sem mudar o check. Veja "Correção da entrega" em Construção.
- Frontend, provável instabilidade (sem relação com o item): `src/features/charges/DailyReceiptsPage.test.tsx:155` (CA7, "Escolha uma unidade", `findByText` não encontrou o texto) na suíte completa do `npm run test:cov` (292 arquivos, 321 s). Rodado isolado localmente, o arquivo passa (11 de 11). Registrar na issue de instabilidade se voltar a falhar.
