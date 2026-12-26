# 1112 — Comunicados: tela para editar um comunicado agendado

Origem: issue #1112 (depois da #375), RN-COM-06 e RF-COM-01 em `docs/especificacao/13-comunicacao-e-notificacoes.md`. Branch: `item/1112-editar-comunicado-agendado`.
Tempos: especificar 3 min · construir 32 min (1 correção) · verificar 41 min (regressão 38 min, 2 rodadas) · entregar 5 min

## 1. Objetivo

Coordenador e Administrador abrem um comunicado agendado com os dados atuais, alteram e salvam pela tela, sem cancelar e recriar. A gravação usa o `PUT /api/v1/announcements/{id}` da #375; a leitura de um comunicado passa a existir.

Fora do escopo: mudar o `PUT`; enviar na hora pela edição (D2 da #375); editar o aviso de dia sem aula; gravar `aboutDate`/`aboutTime` (D4); aviso de "sair sem salvar"; ficha de leitura do comunicado.

## 2. Requisitos

- R1: `GET /api/v1/announcements/{id}` devolve o comunicado agendado com destino, tipo, título, texto, canais, "fixar até", horário e alunos selecionados (D5).
- R2: A leitura segue o alcance e os erros da edição: Coordenador tudo; Administrador as unidades dele; demais 403; outra organização 404; enviado e dia sem aula 409 (RN-COM-01, RN-COM-06).
- R3: A lista oferece "Editar" no menu "⋯", antes de "Cancelar", só no agendado que não é de dia sem aula (RF-COM-01, RN-COM-06).
- R4: A tela de edição abre em `/operacao/comunicados/:id/editar`, dentro da moldura, com trilha, preenchida com os dados atuais (RNF-59).
- R5: "Salvar" substitui o comunicado pelo `PUT`, com horário obrigatório e sem "Enviar agora", confirma e volta à lista (RN-COM-06).
- R6: Destino que não está mais disponível não é trocado em silêncio por outro mais amplo: abre sem destino, com aviso (D2).
- R7: Em "alunos selecionados", a unidade e os alunos são mantidos e não se alteram na tela (D1).
- R8: A tela mostra a prévia de destinatários do destino e dos canais escolhidos (RN-COM-09).
- R9: A tela tem carregando, erro, sem permissão e "não dá para editar", funciona a partir de 360 px, passa no axe nos dois temas e tem os textos em pt-BR.

## 3. Critérios de aceite

- CA1 (R1): dado um agendado de turma, de alunos selecionados ou da organização, quando o Coordenador faz `GET`, então 200 com os valores gravados (`studentIds` só em `STUDENTS`).
- CA2 (R2): dado Professor, Aluno, Responsável, anônimo, Administrador de outra unidade (ou comunicado da organização) e Coordenador de outra organização, quando fazem `GET`, então 403, 403, 403, 401, 403 e 404; enviado: 409 `ANNOUNCEMENT_ALREADY_SENT`; dia sem aula: 409 `CONFLICT`; `id` inexistente: 404.
- CA3 (R3): dado a lista com um agendado comum, um agendado de dia sem aula e um enviado, quando se abre o "⋯", então o primeiro tem "Editar" e "Cancelar", o segundo só "Cancelar" e o enviado não tem menu; `GET /announcements` traz `editable` verdadeiro só no primeiro.
- CA4 (R4): dado um agendado com e-mail e "fixar até", quando se escolhe "Editar", então o endereço é `/operacao/comunicados/{id}/editar`, a moldura continua e unidade, modalidade, turma, tipo, título, texto, canais, "fixar até" e data e hora mostram os valores gravados, a 1440 e a 360 px.
- CA5 (R5): dado a tela aberta, quando se muda o título e se salva, então sai um `PUT` com a representação inteira (destino, tipo, título, texto, canais, `pinnedUntil`, `sendAt`; sem `noClassDayId`), o `sendAt` não tocado é o instante gravado, aparece "Comunicado alterado." e a lista mostra o título novo.
- CA6 (R5): dado a tela aberta, quando se salva com data e hora vazia ou no passado, então o erro fica no campo e não sai `PUT`; e 409 `ANNOUNCEMENT_ALREADY_SENT`, 409 `ANNOUNCEMENT_DAILY_LIMIT`, 403 e 400 de campo aparecem na própria tela, sem perder o que foi digitado.
- CA7 (R6): dado um agendado de turma desativada (ou fora dos destinos oferecidos), quando a tela abre, então o destino vem vazio, há o aviso e "Salvar" fica desabilitado até escolher outro.
- CA8 (R7): dado um agendado de alunos selecionados, quando a tela abre e se salva, então mostra "N alunos selecionados" e a unidade, sem cascata, e o `PUT` leva os mesmos `studentIds` e `unitId`.
- CA9 (R8): dado a tela aberta, quando se muda o destino ou o e-mail, então a contagem vem de `POST /announcements/preview` com a escolha nova.
- CA10 (R9): dado `GET` lento, com falha, 403, 404 e 409, então a tela mostra carregando, erro com "Tentar de novo", sem permissão e, em 404 e 409, a explicação com "Voltar"; sem violação do axe nos dois temas e sem rolagem lateral a 360 px.

## 4. Plano técnico

Etapa 1 (T1): API. Etapa 2 (T2, T3): simulado e lista. Etapa 3 (T4, T5): tela e provas de tela.

- Dados: não muda (sem migração).
- API:
  - Nova `GET /api/v1/announcements/{id}` → 200 `AnnouncementEditable` `{ targetKind, unitId, classId, modalityId, studentIds, type, title, body, channels, pinnedUntil, sendAt }`. Ordem como no `PUT`: permissão (403), linha (404), `targets.requireReach` (403), enviado (409), dia sem aula (409). Só lê, sem auditoria.
  - `GET /announcements`: `AnnouncementItem` ganha `editable` (boolean, obrigatório): agendado, sem `no_class_day_id` e quem lista não é Professor.
- Interface:
  - `routes.ts`: `sub("editAnnouncement", "/operacao/comunicados/:id/editar", "announcements", "ANNOUNCEMENTS", { trail: "announcements.edit.title" })`; `App.tsx` liga a rota.
  - `AnnouncementsPage.RowActions`: "Editar" (navega com `hrefOf`) quando `row.editable`; atualizar o comentário que citava a #375.
  - `NewAnnouncementPage`: `Content` lê o `id` e, na edição, carrega também o comunicado; `Form` recebe `current?` e parte dele (destino, tipo, título, texto, e-mail, "fixar até", horário). `applied` começa vazio, para trocar o tipo sempre pedir confirmação. Sem `current`, nada muda no Novo comunicado. `export function EditAnnouncementPage` no mesmo arquivo.
  - Diferenças na edição, nas duas larguras: título "Editar Comunicado"; sem "Quando" nem `ScheduleDialog`; campo "Data e hora do envio" e "Fixar até" no formulário (também no celular); um botão "Salvar" (no celular, no rodapé); sem a contagem do limite no subtítulo; erro de limite usa `announcements.new.errorLimit`.
  - Destino: nova `savedChoice(targets, current)` em `AnnouncementTargetPicker.tsx` devolve a escolha da cascata ou nulo (turma, modalidade, unidade ou organização fora de `targets`) → escolha vazia e aviso.
  - Alunos selecionados: reaproveita o bloco de `students`, com `current.studentIds` e a unidade fixa.
  - Horário: `nowInput(d = new Date())` em `ScheduleDialog.tsx` converte o instante gravado para o campo; campo não tocado envia a string original.
- Segurança: alcance sempre do principal; `organization_id` em toda consulta e RLS; o botão escondido não é barreira (o servidor confere em `GET` e `PUT`).
- Arquivos:
  - `backend/src/main/java/br/com/ctcore/communication/`: `AnnouncementController` (método `find`), `AnnouncementWrite` (record `Editable`, método `find`), `Announcements` (`Item.editable` e a consulta de `list`).
  - `backend/src/test/java/br/com/ctcore/communication/`: `AnnouncementUpdateIT` (casos do `GET`), `AnnouncementsIT` (`editable`).
  - `docs/openapi.yaml`: `get` em `/announcements/{id}`, `AnnouncementEditable`, `editable` em `AnnouncementItem`.
  - `docs/especificacao/13-comunicacao-e-notificacoes.md`: RN-COM-06 (a tela existe; D1, D2).
  - `frontend/src/features/announcements/`: `AnnouncementsPage.tsx`, `NewAnnouncementPage.tsx`, `AnnouncementTargetPicker.tsx`, `ScheduleDialog.tsx`, `types.ts`, `useAnnouncements.ts` (`fetchAnnouncement`, `updateAnnouncement`), `AnnouncementsPage.test.tsx` (o caso "Issue 658 CA3" passa a esperar "Editar"); a criar `EditAnnouncementPage.test.tsx`.
  - `frontend/src/routes.ts`, `frontend/src/App.tsx`, `frontend/src/i18n/pt-BR.json` (`announcements.edit.*`).
  - `frontend/src/mocks/handlers.ts`: `MockAnnouncement` guarda `body`, `channels`, `studentIds`, `noClassDayId` (opcionais; `POST` e `PUT` gravam); `editable` na lista; `get /announcements/{id}` registrado depois de `templates`, `authors`, `targets` e `daily-limit`, para não capturá-los. `announcements.msw.test.ts`.
  - `frontend/e2e/comunicados.spec.ts`; `frontend/visual/casos.ts` (caso `comunicados-editar`) e as referências dele.
- Reuso: `Draft`, `PUT` e prévia da #375; `targets.requireReach`; o formulário do Novo comunicado; `ErrorState`, `ForbiddenState`, `EmptyState`, `RowMenu`, `announcementCheck`.
- Riscos: a mudança no formulário quebrar o Novo comunicado (percebido em `NewAnnouncementPage.test.tsx` e nas referências `comunicados-novo*`, que não mudam); o `editable` obrigatório nos dados de teste e no visual (percebido no `typecheck` e no menu).

Telas que este item pode mudar: Editar comunicado (nova) e a lista de Comunicados (só o menu "⋯" do agendado). Segue o padrão de rotas e telas.

## 5. Tarefas

- [x] T1: `GET /announcements/{id}`, `editable` na lista, contrato e RN-COM-06, com os casos nos ITs — cobre CA1, CA2, CA3 (servidor) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='AnnouncementUpdateIT,AnnouncementsIT' -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: handlers MSW (`get /announcements/{id}`, `editable`, campos guardados) e teste — cobre CA1, CA2 no simulado — prova: em `frontend/`, `npx vitest run src/mocks/announcements.msw.test.ts src/mocks/announcements-send.msw.test.ts`
- [x] T3: rota, tipos, chamadas e "Editar" no menu da lista — cobre CA3 — prova: em `frontend/`, `npx vitest run src/features/announcements/AnnouncementsPage.test.tsx` e `npm run test:estrutura`
- [x] T4: tela de edição, textos e testes (preenchimento, salvar, erros, destino indisponível, alunos, estados, axe nos dois temas) — cobre CA4 a CA10 — prova: em `frontend/`, `npx vitest run src/features/announcements/EditAnnouncementPage.test.tsx src/features/announcements/NewAnnouncementPage.test.tsx`
- [x] T5: e2e (lista › Editar › salvar, dentro da moldura e a 360 px) e caso visual `comunicados-editar` com a referência — cobre CA4, CA5, CA10 — prova: em `frontend/`, `npm run e2e:full -- comunicados.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "comunicados-editar" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): em "alunos selecionados" a edição mantém os alunos e a unidade; para mudar quem recebe, cancela-se e cria-se de novo. Motivo: a tela não tem seletor de alunos (a escolha vem da lista de Alunos, issue 799). Alternativas: seletor de alunos na tela; permitir trocar para a cascata, perdendo a seleção.
- D2 (muda o comportamento): destino gravado que não é mais oferecido (turma desativada, unidade inativa, modalidade não oferecida) abre vazio e obriga a escolher. Motivo: cair para a unidade inteira mandaria o aviso a quem não devia. Alternativa: não deixar editar.
- D3: "Editar" abre o mesmo formulário do Novo comunicado, como tela irmã com trilha (RNF-59), com "Salvar" e o horário à vista nas duas larguras. Alternativas: janela sobre a lista; tela própria duplicada.
- D4: a janela do fato (RNF-53) não é conferida na edição, porque `aboutDate`/`aboutTime` não são gravados (limitação registrada na #375); só "no futuro". Alternativa: gravar os dois campos, com migração, em issue própria.
- D5: ler um comunicado é uma rota nova só do agendado editável, em vez de inflar a lista com texto, canais e alunos; a lista ganha apenas `editable`. Alternativa: devolver tudo na lista.

## Construção

- T1 — arquivos: `AnnouncementController`, `AnnouncementWrite` (`Editable`, `find`, `requireEditable` partilhado com o `update`), `Announcements` (`editable`), `AnnouncementUpdateIT`, `AnnouncementsIT`, `docs/openapi.yaml`, especificação 13 (RN-COM-06) — prova: `verify -Dit.test='AnnouncementUpdateIT,AnnouncementsIT'` → 24 testes, 0 falhas; `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7, 0 falhas
- T2 — arquivos: `mocks/handlers.ts`, `mocks/announcements.msw.test.ts` — prova: `npx vitest run` dos dois testes MSW → passou
- T3 — arquivos: `routes.ts`, `App.tsx`, `types.ts`, `useAnnouncements.ts`, `AnnouncementsPage.tsx` e teste, `pt-BR.json` — prova: `AnnouncementsPage.test.tsx` → passou; `npm run test:estrutura` → 1000 de 1001 (a falha é anterior ao item, abaixo)
- T4 — arquivos: `NewAnnouncementPage.tsx` (`EditAnnouncementPage`), `AnnouncementTargetPicker.tsx` (`savedChoice`), `ScheduleDialog.tsx` (`nowInput`), `EditAnnouncementPage.test.tsx` — prova: `npx vitest run src/features/announcements` e os dois MSW → 112 testes, 0 falhas
- T5 — arquivos: `e2e/comunicados.spec.ts`, `visual/casos.ts`, referências — prova: `npm run e2e:full -- comunicados.spec.ts` → 4 passaram; `test:visual:docker -- --update-snapshots -g "comunicados-editar" --workers=2` → 4 passaram
Testes do item: os acima; `npm run lint` e `npm run typecheck` → sem erros
Referências visuais: novas `comunicados-editar-{1440,390}-{claro,escuro}.png`; nenhuma existente regerada
Desvios: nenhum
Arquivos contáveis: 22
Falha anterior (não é do item): `src/test/auditoriaAcoes.test.ts` › "ação do servidor sem texto reprova" — `subscription.price_canceled` (`subscription/Prices.java`, commit 606369ea, issue 140) sem texto em `pt-BR.json`; já está na `dev`, não corrigida aqui

### Correção da rodada 1

- CA6, limite diário na edição (causa: produto): com unidade na barra saía o texto do Novo comunicado ("... hoje ..."); o `limitBanner` agora só vale sem `current` — arquivos: `NewAnnouncementPage.tsx`, `EditAnnouncementPage.test.tsx` — prova: o caso novo falhou antes da correção; `npx vitest run src/features/announcements` → 86 testes, 0 falhas; `npm run lint` e `npm run typecheck` → sem erros
- Sugestão opcional (aluno selecionado com unidade inativada): não feita; o servidor recusa

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-25, estado 16750b477197fb4b188abd7eef6cdd0d10e4089c

Base: 9f3afa46 (igual a `origin/dev`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AnnouncementUpdateIT` (10/10), caso "1112 CA1, CA3": CLASS, STUDENTS e ORGANIZATION; MSW 1112 |
| CA2 | PASSOU | `AnnouncementUpdateIT`: `readAccess` (403, 401, 404, 409 enviado) e `noClassDay` (409 CONFLICT) |
| CA3 | PASSOU | `AnnouncementsPage.test.tsx`, `AnnouncementUpdateIT`, `AnnouncementsIT` (14/14); e2e abre "⋯" › Editar |
| CA4 | PASSOU | `EditAnnouncementPage.test.tsx` CA4 (desktop e celular); e2e `comunicados.spec.ts` (moldura, 360 px); visual `comunicados-editar` 4/4, imagens 1440 claro e 390 escuro abertas |
| CA5 | PASSOU | `EditAnnouncementPage.test.tsx` CA5 (PUT inteiro, `sendAt` original, aviso, volta à lista); e2e |
| CA6 | NÃO PASSOU | os erros ficam na tela e o digitado fica, mas o do limite diário sai com texto errado quando há unidade escolhida na barra (achado obrigatório) |
| CA7 | PASSOU | `EditAnnouncementPage.test.tsx` CA7 |
| CA8 | PASSOU | `EditAnnouncementPage.test.tsx` CA8 |
| CA9 | PASSOU | `EditAnnouncementPage.test.tsx` CA9 |
| CA10 | PASSOU | `EditAnnouncementPage.test.tsx` CA10 (carregando, erro, 403, 404, 409, axe nos dois temas); e2e sem rolagem lateral a 360 px |

Comandos:
- `npm run lint`, `npm run typecheck`, `npm run build` → sem erros
- `npm run test:estrutura` → 1000 de 1001; a falha é da base (abaixo)
- `mvnw test` → 247, 0 falhas
- `mvnw verify -Dit.test=AnnouncementUpdateIT` → 10, 0 falhas; `-Dit.test=AnnouncementsIT` → 14, 0 falhas
- `npx vitest run src/features/announcements` e os dois MSW de comunicados → 112, 0 falhas
- `npx vitest related` com os arquivos da funcionalidade: encerrado por esta fase depois de ~10 min, sem resultado; a tela é importada por `App.tsx` e o comando puxa quase a suíte inteira (arquivo compartilhado fica fora, AGENTS.md); valem os testes da funcionalidade acima
- `npm run e2e:full -- comunicados.spec.ts` → 4 passaram
- `npm run test:visual:docker -- -g "comunicados" --workers=2` (sem atualizar) → 32 de 32 (comunicados, novo, novo-celular, cancelar, editar, limite, celular, envios; 1440 e 390, claro e escuro)

Falha da base (não é do item): `src/test/auditoriaAcoes.test.ts` › "ação do servidor sem texto reprova" — `subscription.price_canceled` está em `subscription/Prices.java` na base 9f3afa46 e não tem texto no `pt-BR.json` da base; o item não toca nenhum dos dois pontos. A busca de issues abertas por esse termo não achou nada: abrir `técnica`, `liberada`, `urgente` (Autonomia, regra 6); o merge do item espera a `dev` ficar verde.

Achados:
- obrigatório, código, `frontend/src/features/announcements/NewAnnouncementPage.tsx`, `submit`, ramo `ANNOUNCEMENT_DAILY_LIMIT` — esperado (plano, seção 4): na edição o erro usa `announcements.new.errorLimit` ("... Escolha outro dia."); observado: com unidade escolhida na barra (sempre o caso de quem só tem uma unidade) usa `announcements.limitBanner`: "Limite de 20 comunicados hoje. Cancele um agendado de hoje ou envie amanhã.", falso na edição (o dia cheio é o escolhido no campo, não hoje) e manda fazer a coisa errada (R15); evidência: cópia descartável do teste da tela com `units/reachable` devolvendo uma unidade e PUT 409, texto recebido igual ao citado (cópia apagada em seguida); o CA6 do item passa porque o simulado devolve a lista de unidades vazia; corrigir: usar o `limitBanner` só sem `current` (`!current && unitName ? ... : t("announcements.new.errorLimit")`) e cobrir no `EditAnnouncementPage.test.tsx` com uma unidade na barra.
- sugestão, código, mesmo arquivo, bloco de alunos selecionados — com a unidade inativada, o nome fica vazio e "Salvar" continua habilitado (o servidor recusa).

### Rodada 2 — OK — 2026-12-25, estado 42c5b9f82f735431107a49b6025bf085c7d9da38

Base: 9f3afa46 (igual a `origin/dev`). Desde a rodada 1 mudaram só `NewAnnouncementPage.tsx` (mensagem do limite) e `EditAnnouncementPage.test.tsx`.

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2 | PASSOU | `AnnouncementUpdateIT` 10/10 e MSW, rodados de novo |
| CA3 | PASSOU | `AnnouncementsPage.test.tsx`, `AnnouncementsIT` 14/14, e2e |
| CA4, CA5 | PASSOU | `EditAnnouncementPage.test.tsx`, e2e 4/4, visual `comunicados-editar` 4/4 |
| CA6 | PASSOU | achado da rodada 1 corrigido: o `limitBanner` só vale sem `current`; o caso novo (uma unidade na barra, 409 `ANNOUNCEMENT_DAILY_LIMIT`) passa e exige "Escolha outro dia" |
| CA7, CA8, CA9, CA10 | PASSOU | `EditAnnouncementPage.test.tsx`, rodado de novo |

Comandos:
- `npm run lint`, `npm run typecheck`, `npm run build` → sem erros
- `npm run test:estrutura` → 1000 de 1001; só a falha da base registrada na rodada 1 (`subscription.price_canceled`)
- `npx vitest run` em `src/features/announcements`, MSW de comunicados, listas, portal e preferências, `routes*.test` e `buildMenu.test` → 233, 0 falhas (no lugar do `vitest related`, que pelos arquivos compartilhados puxa quase a suíte inteira)
- `mvnw test` → 247, 0 falhas
- `mvnw verify -Dit.test=AnnouncementUpdateIT,AnnouncementsIT` → 24, 0 falhas
- `npm run e2e:full -- comunicados.spec.ts` → 4 passaram
- `npm run test:visual:docker -- -g "comunicados" --workers=2` (sem atualizar) → 32 de 32

Achados: nenhum obrigatório. Fica a sugestão da rodada 1 (aluno selecionado com unidade inativada). A falha da base continua: sem issue aberta achada por esse termo; o merge espera a `dev` ficar verde (Autonomia, regra 6).

## Entrega

O que muda: `GET /api/v1/announcements/{id}` lê o comunicado agendado editável (RN-COM-06; R1 e R2); a lista ganha `editable` e a ação "Editar" no menu "⋯" do agendado comum; a tela `/operacao/comunicados/:id/editar`, dentro da moldura, reaproveita o formulário do Novo comunicado e grava pelo `PUT` da #375, sem "Enviar agora".

Como foi verificado: rodada 2 da verificação, `OK`, estado `42c5b9f82f735431107a49b6025bf085c7d9da38`. CA1 a CA10 passaram: ITs `AnnouncementUpdateIT` (10) e `AnnouncementsIT` (14), MSW, `EditAnnouncementPage.test.tsx`, e2e `comunicados.spec.ts` (4) e visual `comunicados` (32 de 32, sem atualizar). Detalhes na seção Verificação.

Decisões que quem lê precisa saber: D1 a D5 acima. Em especial, D1 (alunos selecionados não se trocam na edição) e D2 (destino indisponível abre vazio, com aviso).

Limitações: D4 (janela do fato não conferida na edição, porque `aboutDate`/`aboutTime` não são gravados). A sugestão da verificação (aluno selecionado com unidade inativada, o nome fica vazio e "Salvar" segue habilitado; o servidor recusa) não foi feita.

Base: a `dev` avançou para `5316f519` (#1152, correção do teste de auditoria) depois da verificação. A branch recebe a `dev` por merge simples; a regressão local não roda de novo na entrega (regra "Quem roda o quê"), e vale o CI do PR.
