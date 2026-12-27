# 898 — WhatsApp sai do código (RNF-42)

Origem: issue #898 (Sprint 11.5 · Moldura e modelos, item P11; módulo: base), RNF-42 e decisão 49 de `docs/auditoria/decisoes-canvas.md` (já na especificação pelo PR #875). Branch: `item/898-whatsapp-sai-do-codigo`.

Tempos: especificar 10 · construir 76 (1 rodada de correção) · verificar 45 (regressão 40) (2 rodadas) · entregar 1

## 1. Objetivo

Tirar o WhatsApp de todo o código, para a 1.0 comunicar só pelo portal e por e-mail: os botões de conversa e o componente `components/whatsapp/`, as mensagens prontas, o link do grupo da turma, o campo de WhatsApp da unidade (front, contrato, MSW, servidor e banco) e os textos que citam o WhatsApp. O WhatsApp volta depois da 1.0 como um componente novo; a #730 fica só com "Copiar link".

Fora do escopo: o portal e o e-mail continuam como estão; "Avisar a turma" segue existindo (portal e e-mail), só perde o canal WhatsApp; texto de especificação já ajustado pela #888 (RNF-42, RN-COM-03). Os itens futuros da especificação (aula experimental, suporte, demonstração: RN-AEX-03, RN-SUP-01 etc.) não mudam aqui.

## 2. Requisitos

- R1: o componente `frontend/src/components/whatsapp/`, a variante `whatsapp` do `Button` e o interruptor `whatsapp-button` não existem mais; nenhuma tela abre `wa.me` nem `api.whatsapp`.
- R2: sem mensagens prontas de WhatsApp: Em atraso (`charges.overdue.whatsappMessage`), aniversariantes e ficha do aluno/professor/responsáveis perdem o botão de conversa.
- R3: sem link do grupo da turma: a turma não tem mais o campo (formulário, painel, API, banco); o painel da aula, o portal (Treinos e aviso da turma) e os avisos não o mostram. (D1)
- R4: sem o campo WhatsApp da unidade: cadastro e configuração da unidade, cartão de contato do portal, contato nos pedidos e no pagamento do portal mostram só telefone e e-mail; a coluna `unit.whatsapp` sai do banco. (D2)
- R5: os canais `WHATSAPP` de comunicado e de cancelamento de aula somem: o contrato aceita só `PORTAL`/`EMAIL` (comunicado) e `EMAIL` (cancelamento); `WHATSAPP` é recusado com 400; a prévia não traz mais `whatsapp`. (D3)
- R6: aniversariante sem os campos de contato do WhatsApp (`contactName`, `contactPhone`, `contactIsGuardian`). (D4)
- R7: nenhuma tela cita o WhatsApp, inclusive "Telefone/WhatsApp" da Minha conta e o contato de suporte do login (que fica com e-mail). (D5)
- R8: o botão "Avisar a turma" (início do Administrador, painel da aula e da turma) continua, sem o visual verde do WhatsApp nem o ícone de mensagem.
- R9: busca por `whatsapp`, `wa.me` e `api.whatsapp` em `frontend/src`, `backend/src/main` (fora de `db/migration`), `docs/openapi.yaml` e `infra/seed` sem resultado, e teste que reprova texto de tela citando o WhatsApp. (D6)
- R10: contrato, MSW e migração sem o campo da unidade e sem o link do grupo; `SeedDataIT` verde.
- R11: referências visuais das telas mexidas regeradas e listadas no PR.

## 3. Critérios de aceite

- CA1 (R1): dado o repositório, quando se busca `whatsapp|wa\.me|api\.whatsapp` (sem caixa) nos caminhos de R9, então nada é achado, salvo a lista curta de testes que provam a ausência (D6).
- CA2 (R1, R9): dado `frontend/src/components`, então não há pasta `whatsapp` e `button.tsx` não tem a variante; `Vitrine` e `Showcase` compilam sem ela.
- CA3 (R5): dado `POST /announcements` ou `/announcements/preview` com `channels` contendo `WHATSAPP`, então 400 com o campo `channels`; com `PORTAL,EMAIL` segue como hoje e a prévia não tem `whatsapp`.
- CA4 (R5): dado `POST /lessons/{id}/cancel` com `channels: ["WHATSAPP"]`, então 400; com `["EMAIL"]` segue como hoje.
- CA5 (R3, R10): dada a turma, então `GET/POST/PUT /classes` não têm `groupLink` (campo enviado é ignorado como qualquer campo desconhecido, sem erro novo); a aula, o aviso e o Início do Administrador não trazem `groupLink` nem `hasGroup`; a coluna `training_class.group_link` não existe.
- CA6 (R4, R10): dada a unidade, então `POST/PUT /units` e `GET /units/{id}` não têm `whatsapp`; `unit.whatsapp` não existe; o portal (`/portal/shell`, informações, pedidos, pagamento Pix) devolve só `phone` e `email` no contato.
- CA7 (R4, R10): dado o banco com a linha `whatsapp-button` em `organization_feature`, quando a migração roda, então a linha some; o seed não a recria.
- CA8 (R6): dado `GET /students/birthdays`, então cada item traz id, nome, foto, idade, faixa e unidade, sem contato.
- CA9 (R2, R3, R4, R7, R8): dadas as telas da lista de "Telas que este item pode mudar", então nenhuma tem botão, link, texto, campo ou checkbox de WhatsApp ou de grupo; os quatro estados, 360 px e o axe dos dois temas seguem passando.
- CA10 (R9): dado `pt-BR.json`, então o teste de varredura reprova texto com "whatsapp" (caso negativo prova que o teste pega).
- CA11 (R3, R4): dado o isolamento entre organizações e entre perfis nas rotas de turma, unidade, comunicado e portal, então os testes que existem seguem verdes sem os campos (nenhuma rota nova).
- CA12 (R11): os casos visuais das telas mexidas passam sem `--update-snapshots` depois de regerados.

## 4. Plano técnico

- Dados: migração `V88__remove_whatsapp.sql` (próximo número livre na `dev`: V87; conferir de novo na construção): `alter table unit drop column whatsapp; alter table training_class drop column group_link; delete from organization_feature where feature_key = 'whatsapp-button';`. Não mexer em V3 e V24 (Flyway). `announcement.channels` antigos com `WHATSAPP` ficam como estão (só leitura, o código ignora). Seed: tirar `whatsapp = d.phone` de `04-unidades.sql`, o `update ... group_link` de `10-turmas.sql` e as duas linhas `whatsapp-button` de `01-organizacoes.sql`.
- API (`docs/openapi.yaml`, mesmo PR): tira `whatsapp` de `UnitDetail`, `UnitInput`/`UnitCreate`/`UnitUpdate` (linhas ~6347, 6482-6556), `PaymentContact` (~7662), `UnitContact` (~7840), `PortalShell.unit` (~8092) e `PortalRequestUnit` (~8353); tira `groupLink` de turma, aula, `ClassOption`, aviso do portal e `hasGroup` do Início; `channels` de comunicado vira `[PORTAL, EMAIL]` e o de cancelamento `[EMAIL]`; sai `Whatsapp` da prévia (~6954-6969) e as descrições citando WhatsApp (~679, 1253, 1323); tira os três campos de contato de `StudentBirthday` (~6715-6735). Mesmas permissões e erros.
- Interface: componente, contexto e variante saem; telas ganham os quatro estados já existentes; a ficha e a lista não ganham nada novo. Textos só em `pt-BR.json`; saem as chaves de WhatsApp e de grupo (lista em "Arquivos").
- Segurança: só remove campos e canais; nada novo a vazar. `WHATSAPP` em canais continua recusado pela validação já existente (lista de valores aceitos encolhe). Auditoria: o `after` da turma e da unidade deixa de registrar os campos; nada de segredo.
- Arquivos (vistos no repositório; a construção refaz a busca `grep -rIil "whatsapp\|wa\.me\|group_link\|groupLink\|hasGroup"` para não deixar nenhum):
  - Back-end `main`: `organization/NewUnit.java`, `UnitCreation.java`, `UnitSettings.java` (record `UnitDetail`, selects, update, snapshot de auditoria linha ~336), `UnitUpdate.java`; `trainingclass/TrainingClassWrite.java` (records, `link(...)`, insert/update, snapshot), `TrainingClasses.java` (detalhe); `agenda/Agenda.java` (`groupLink` do `LessonDetail`, select de `c.group_link`) e `LessonWrite.java` (`CHANNELS` vira `Set.of("EMAIL")`, mensagem "use EMAIL"); `communication/AnnouncementWrite.java` (tira `Whatsapp`, campo da `Preview`, canal, consulta de `group_link`), `AnnouncementTargets.java` (`ClassOption`); `student/PortalShell.java`, `PortalInfo.java`, `PortalRequests.java`, `PortalAnnouncements.java` (`groupLink`), `Students.java` (`Birthday` e a consulta do contato); `payment/PaymentProofs.java` (`Contact`); `home/AdministratorHome.java` (`hasGroup`).
  - Back-end `test`: ajustar `AgendaLessonCancelIT`, `AgendaLessonIT`, `AnnouncementRecipientsIT`, `AnnouncementTargetsIT`, `UnitSettingsIT`, `PortalInfoIT`, `PortalRequestSwitchIT`, `PortalShellIT`, `PortalAnnouncementsIT`, `PaymentProofsIT`, `PortalPaymentsIT`, `PaymentConfirmationsIT`, `ReceiptEmailIT`, `AdministratorHomeIT`, `TrainingClass*IT`, `BlockWarningIT`, `ChargeNoticeIT`, `ReminderCustomTextIT`, `ReminderJobIT` e o teste de aniversariantes (grep em `student/`): tirar campos e canal; casos novos: `WHATSAPP` recusado (CA3, CA4) e migração sem a coluna (consulta a `information_schema`) no IT mais próximo (`UnitSettingsIT`).
  - Front a apagar: `frontend/src/components/whatsapp/` (4 arquivos). A alterar: `components/ui/button.tsx` e `button.test.tsx` (variante `whatsapp`), `dev/Vitrine.tsx`, `test/Showcase.tsx`; `features/auth/SupportContact.tsx` (+teste; sai `VITE_SUPPORT_WHATSAPP`, fica e-mail); `features/charges/OverdueRows.tsx` (+`OverduePage.test.tsx`: sai o lembrete por WhatsApp e `WhatsAppProvider`); `features/students/BirthdaysCard.tsx`, `RecordGuardians.tsx`, `RecordSummary.tsx`, `types.ts`; `features/teachers/TeacherPanel.tsx`; `features/units/NewUnitPage.tsx`, `UnitDataTab.tsx`, `UnitSettingsPage.tsx`, `unitDraft.ts`, `unitTabKit.tsx`, `useUnits.ts`, `useUnitSettings.ts`; `features/classes/ClassFormPage.tsx`, `ClassPanel.tsx`, `useClasses.ts` (campo e botões do grupo; o botão "Avisar" vira `primary`, sem `MessageCircle`); `features/agenda/LessonPanelPage.tsx` (bloco do grupo e `hasGroup`), `AgendaPage.tsx`, `CancelLessonDialog.tsx`, `useLesson.ts`, `useLessonActions.ts`, `lessonFixture.ts`; `features/announcements/AnnounceLessonDialog.tsx`, `NewAnnouncementPage.tsx`, `AnnouncementsPage.tsx`, `AnnouncementPreviewPanel.tsx`, `types.ts` (canal, `groupLink` do envio, prévia); `features/home/AdministratorHomePage.tsx` (botão `whatsapp` vira `primary`); `features/portal/PortalContactCard.tsx`, `PortalTrainings.tsx` (`UnitContact`), `PortalRequestDialog.tsx`, `PortalAnnouncementView.tsx`, `TeacherNoticesPage.tsx`, `usePixProof.ts`, `usePortalInfo.ts`, `usePortalRequests.ts`, `usePortalShell.ts`, `usePortalAnnouncements.ts` (`groupLink`); os testes correspondentes (lista pelo grep).
  - `frontend/src/i18n/pt-BR.json`: sai tudo com WhatsApp e grupo (cerca de 25 linhas: `whatsapp.*`, `charges.overdue.whatsappMessage`, `units.new.whatsapp`, `unitSettings.whatsapp`, `announcements.new.channelWhatsapp*`, `previewWhatsapp`, `agenda.cancel.whatsapp`, `agenda.panel.group/noGroup`, `classes.panel.group/noGroup/openGroup`, `classes.form` do link, `portal.contact.whatsapp*`…); "Telefone/WhatsApp" vira "Telefone" (e `ProfileTab.test.tsx`, `e2e/minha-conta.spec.ts` acompanham); "A equipe responde pelo WhatsApp" vira "pelo telefone ou e-mail"; `textos.test.ts` troca o exemplo "Enviar CPF por WhatsApp" por outro.
  - `frontend/src/mocks/handlers.ts` e os `*.msw.test.ts` (`announcements-send`, `portal-shell`, `classes`, `portal-announcements`): tiram os campos; `WHATSAPP` em canais devolve 400; handler de aniversariantes sem contato.
  - `frontend/visual/telas.visual.ts` (linhas ~163, 376-390, 485, 579, 628, 670, 692) e `frontend/e2e/portal-pedidos.spec.ts` (expectativa do link "WhatsApp da Unidade", `groupLink` no corpo), `pedidos-aprovar.spec.ts`, `matricula.spec.ts` (corpo de turma): tirar os campos.
  - A criar: `frontend/src/test/semWhatsapp.test.ts` (varre `frontend/src`, `backend/src/main` fora de `db/migration`, `docs/openapi.yaml` e `infra/seed` por `whatsapp|wa\.me|api\.whatsapp|group_link|groupLink`, sem caixa; lista de exceções por arquivo com motivo, que só diminui: o próprio teste, o `Vitrine`/testes que provam a ausência, se restar algum; e um segundo teste que lê `pt-BR.json` e reprova texto com "whatsapp", com caso negativo).
  - `docs/design/README.md` (linhas 70 e 110: sai a variante `whatsapp` e o exemplo `WhatsAppButton`); `docs/especificacao/08-alunos-e-responsaveis.md` e `01-organizacao-e-isolamento.md` (RF-ORG-04 cita o campo na aba Dados; ajustar o texto) se ainda citarem o campo, e `99-de-para-codigos.md` fica (é histórico do legado).
  - `docs/openapi.yaml`: itens da API acima.
  - Regerar só as referências em `frontend/visual/referencias` dos casos das telas mexidas (lista fechada na construção a partir do `-g`).
- Reuso: `PersonRow` sem `action`, `Button` `primary`/`secondary`, `textRules.flatten` e o padrão de `historicoAcoes.test.ts` para o teste de varredura.
- Riscos: (1) muitos arquivos (cerca de 100 contando testes); feito por etapas, com `grep` zerado ao fim de cada uma; (2) `SeedDataIT` quebra se o seed ainda usar a coluna; (3) `OpenApiContractTest` reprova contrato fora de sincronia; (4) mudanças em `Button`/`Showcase` mexem na vitrine nos dois temas; (5) numeração: se outro item usar V88 antes, renumerar o arquivo deste item para o próximo livre.

**Telas que este item pode mudar:** Unidades (nova unidade e configuração, aba Dados), Em atraso, ficha do aluno (Resumo e Responsáveis), ficha do professor, Início do Administrador e do Professor (aniversariantes; botão "Avisar a turma" do Administrador), painel da aula, painel e formulário da turma, cancelar aula, novo comunicado, Avisar a turma (janela), lista de comunicados, portal (Início, cartão de contato, Treinos, comunicados, pedidos, pagamento Pix), login (contato de suporte), Minha conta (rótulo do telefone), vitrine (`/dev/vitrine`). Qualquer outra tela que divirja é defeito do item.

## 5. Tarefas

Etapa 1: banco, servidor e contrato.

- [x] T1: migração `V88__remove_whatsapp.sql` e seeds (`01`, `04`, `10`) — não cobre critério: prepara CA5-CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`
- [x] T2: servidor sem `whatsapp` da unidade, sem `group_link`/`groupLink`/`hasGroup` e sem contato do aniversariante; `WHATSAPP` recusado em comunicado e cancelamento; ITs ajustados e dois casos novos — cobre CA3, CA4, CA5, CA6, CA7, CA8, CA11 — prova: `-Dit.test=UnitSettingsIT,AnnouncementRecipientsIT,AnnouncementTargetsIT,AgendaLessonCancelIT,AgendaLessonIT,PortalShellIT,PortalInfoIT,PortalRequestSwitchIT,PortalAnnouncementsIT,PaymentProofsIT,AdministratorHomeIT,TrainingClassWriteIT,TrainingClassIT,TrainingClassDetailIT` (mesmo comando da T1, uma vez) e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T3: `docs/openapi.yaml` conforme o plano — cobre CA3, CA5, CA6, CA8 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

Etapa 2: front-end.

- [x] T4: MSW, tipos e hooks sem os campos e o canal; `*.msw.test.ts` ajustados — cobre CA3, CA5, CA6, CA8 — prova: `cd frontend && npx vitest run src/mocks --run`
- [x] T5: apagar `components/whatsapp/`, variante do `Button`, `Vitrine`, `Showcase`; `Button` do "Avisar a turma" vira `primary` — cobre CA2, CA9 — prova: `cd frontend && npx vitest related src/components/ui/button.tsx src/dev/Vitrine.tsx src/test/Showcase.tsx --run`
- [x] T6: telas de pessoas e cobrança (Em atraso, ficha do aluno e do professor, aniversariantes, login, Minha conta) — cobre CA9 — prova: `npx vitest related` dos arquivos alterados em `features/charges`, `students`, `teachers`, `auth`, `account`
- [x] T7: telas de unidade, turma, aula, comunicados e portal — cobre CA9 — prova: `npx vitest related` dos arquivos alterados em `features/units`, `classes`, `agenda`, `announcements`, `home`, `portal`
- [x] T8: `pt-BR.json` sem WhatsApp e sem grupo; `textos.test.ts` — cobre CA9, CA10 — prova: `cd frontend && npx vitest run src/i18n --run`

Etapa 3: guarda, docs e visual.

- [x] T9: `semWhatsapp.test.ts` (varredura e texto de tela, com caso negativo) — cobre CA1, CA10 — prova: `cd frontend && npx vitest run src/test/semWhatsapp.test.ts`
- [x] T10: `visual/telas.visual.ts`, `e2e/portal-pedidos.spec.ts`, `pedidos-aprovar.spec.ts`, `matricula.spec.ts`, `minha-conta.spec.ts` sem os campos; `docs/design/README.md` e especificação (RF-ORG-04) ajustados — cobre CA1, CA9 — prova: `cd frontend && npm run lint && npm run typecheck`
- [x] T11: regerar as referências visuais só dos casos mexidos — cobre CA12 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "<casos>"` e depois o mesmo sem `--update-snapshots`

## 6. Decisões

- D1 (muda o comportamento): o link do grupo da turma sai por inteiro, inclusive a coluna `training_class.group_link`, pois a issue manda tirar "link do grupo da turma" e a #730 só volta com "Copiar link" do portal. Alternativa: manter o campo escondido; descartada (RNF-57: o que não funciona não aparece, e o dado seria lixo).
- D2 (muda o comportamento): o contato da unidade no portal passa a ser telefone e e-mail; a coluna `unit.whatsapp` é apagada, sem copiar para o telefone (o telefone já existe). Alternativa: guardar o dado para a volta do WhatsApp; descartada, a issue pede migração que tira a coluna.
- D3 (muda o comportamento): `WHATSAPP` deixa de ser canal; o contrato mantém o array `channels` (compatível) com menos valores, em vez de trocar por booleanos, para o diff ser pequeno. "Avisar a turma" e cancelar aula seguem por portal e e-mail.
- D4 (muda o comportamento): o aniversariante perde `contactName`, `contactPhone` e `contactIsGuardian`, que só serviam à mensagem de WhatsApp; menos dado pessoal exposto. Alternativa: manter os campos sem uso; descartada.
- D5: login: o contato de suporte fica só com e-mail (`VITE_SUPPORT_EMAIL`); "Telefone/WhatsApp" vira "Telefone"; textos "responde pelo WhatsApp" viram "pelo telefone ou e-mail".
- D6: a busca do "Pronto quando" exclui `backend/src/main/resources/db/migration/V3__*` e `V24__*` (histórico imutável do Flyway) e a própria `V88`, que precisa nomear a coluna. Fora de `frontend/src` e `backend/src/main`, ficam livres `docs/` (especificação e histórico), `frontend/e2e` (expectativas de ausência) e testes do back-end que provam a ausência. Alternativa: reescrever migração antiga; impossível sem quebrar o checksum.
- D7: o item tem muitos arquivos, mas é uma issue só (regra "Item é uma issue só"); as três etapas acima terminam cada uma com lint, typecheck e os testes do item verdes, e um commit no branch.
- Suposição: não há outro uso de `unit.whatsapp` ou `group_link` fora do que a busca achou (o `grep` sem caixa em `backend/src`, `frontend/src`, `infra`, `docs/openapi.yaml`); se a construção achar mais, entra na mesma etapa. Se a #919 (taxas, V89 provável) for feita antes, só muda o número da migração.

## Construção

- T1: `V88__remove_whatsapp.sql` (nova), seeds `01`, `04`, `10`; `verify -Dit.test=SeedDataIT,... -Djacoco.skip=true`: passou.
- T2: servidor sem `whatsapp`/`group_link`/`groupLink`/`hasGroup`/contato do aniversariante; `WHATSAPP` recusado (comunicado `PORTAL`/`EMAIL`, cancelamento `EMAIL`); ITs ajustados, novos `UnitSettingsIT.whatsappGone` e `AnnouncementRecipientsIT.refusedChannels`; `verify -Dit.test=` das 16 classes do item: 146 testes, 0 falhas.
- T3: `docs/openapi.yaml`; `OpenApiContractTest,ContractRoutesTest`: 7 testes, 0 falhas.
- T4: `mocks/handlers.ts`, tipos e hooks, cinco `*.msw.test.ts`; `npx vitest run src/mocks`: 446 testes, 0 falhas.
- T5: `components/whatsapp/` apagado, variante `whatsapp` do `Button`, `Vitrine`, `Showcase`; "Avisar Turma" em `ClassPanel` e `AdministratorHomePage` é `primary` sem ícone; passou no `vitest related`.
- T6: `OverduePage`/`OverdueRows` (sem lembrete nem "Mensagem Pronta"), `BirthdaysCard`, `RecordGuardians`, `RecordSummary`, `TeacherPanel`, `SupportContact`, `ProfileTab.test`; `vitest related` verde.
- T7: `features/units`, `classes`, `agenda`, `announcements`, `home`, `portal` (tipos, telas e testes); `vitest run` dessas pastas: 1305 testes (junto de `src/test`, `i18n`, `mocks`), 0 falhas.
- T8: `pt-BR.json` sem WhatsApp e sem grupo; `textos.test.ts`; `vitest run src/i18n`: passou.
- T9: `frontend/src/test/semWhatsapp.test.ts` (varredura de `frontend/src`, `backend/src/main` fora de `db/`, `infra/seed` e `docs/openapi.yaml`; texto de tela; caso negativo); 4 testes passaram.
- T10: `visual/telas.visual.ts`, `e2e/{portal-pedidos,pedidos-aprovar,matricula,minha-conta}.spec.ts`, `docs/design/README.md`; `npm run lint && npm run typecheck`: limpos. RF-ORG-04 já estava sem WhatsApp (nada a mudar).
- T11: `npm run test:visual:docker -- --update-snapshots --workers=2 -g "<casos das telas do item>"` (383 casos rodaram, 98 imagens mudaram) e depois sem `--update-snapshots` nos casos que mudaram: 125 passaram.

Testes do item: back-end `PortalShellIT` repetido depois do desvio 1: 8 testes, 0 falhas; front-end `lint` e `typecheck` limpos.

Desvios:
1. `PortalShell.unit` ganhou `phone` (contrato, servidor, MSW, front): o rodapé e o "Fale com a Academia" do Financeiro reduzido perderam o WhatsApp e, sem o telefone, ficariam só com e-mail; D2 já manda o contato da unidade ser telefone e e-mail.
2. Seção "Mensagem Pronta do Lembrete" de Em atraso removida por inteiro (só prévia da mensagem de WhatsApp); a linha passou a ter uma ação só (Registrar ou Renegociar), em botão direto em vez do menu "Ações de".
3. `baseComponentClasses.excecoes.ts`: saiu a exceção de `ClassFormPage` (`Input` com `pl-9`), que só existia para o campo do link do grupo.
4. `docs/design/README.md`: além das linhas 70 e 110, três citações (linhas 120 e 139).
5. Referências visuais regeradas (98 imagens, 28 casos): agenda-painel, agenda-painel-professor, aula-cancelar, cobrancas-atrasados, configuracoes-unidade, configuracoes-unidade-dados, configuracoes-unidade-modalidades-recusa, conta-perfil, ficha-aluno, ficha-aluno-acoes, ficha-aluno-menor, ficha-aluno-responsaveis, ficha-professor, inicio-administrador, portal-aviso-aberto, portal-pedido-desligado, portal-reduzido, portal-reduzido-info, professor-painel, professor-painel-gestao-ligar, turma-desativar, turma-editar, turma-nova, turma-painel, turma-painel-alunos, vitrine, vitrine-avisos. Todas mostram campo, botão ou texto de WhatsApp/grupo que saiu (ou a mudança de "Avisar Turma" para `primary`).

Referências visuais: regeradas as listadas no desvio 5; conferidas sem `--update-snapshots`: 125 de 125 passaram.

Não é do item: nada novo; o histórico `docs/design/canvas/` e as demais citações em `docs/especificacao/` ficam como estão (D6).

### Correção da entrega
Causa: `produto` (CI do PR #951 reprovou 3 jobs que a regressão local reduzida não cobre).
- e2e `turmas.spec.ts` esperava o link "Abrir Grupo" (campo que o item removeu) — arquivo: `frontend/e2e/turmas.spec.ts` (expectativa tirada) — prova: CI; local só `eslint` limpo.
- `test:cov` exigia 100% em `features/charges`: o invólucro `div[hidden]` com `stopPropagation` de `OverdueRows.tsx` perdeu o único teste que o clicava (o do lembrete) — arquivo: `OverduePage.test.tsx` (CA27 clica o invólucro) — prova: `npx vitest run OverduePage.test.tsx --coverage` → 15 passaram, `OverdueRows.tsx` 100% linhas.
- visual: 12 imagens de 4 casos mexidos pelo item e fora da lista regerada (CI: `visual (2/2)`) — regeradas `aluno-desligar-responsavel-390-claro/escuro`, `conta-celular-1440-claro/escuro`, `professor-inativar-{1440,390}-{claro,escuro}`, `professor-remover-acesso-{1440,390}-{claro,escuro}` — prova: `test:visual:docker --update-snapshots --workers=2 -g "<4 casos>"` e depois sem `--update-snapshots`: 16 de 16 passaram. Mudança só nas telas da ficha do professor, do responsável e da Minha conta (permitidas).
CI pegou o que o local não pegou: e2e do spec `turmas`, cobertura 100% de `features/charges` e 4 casos visuais fora da lista do item (a lista dos casos veio do `-g` das telas citadas, sem os fluxos de janela).

## Verificação

### Rodada 1 — OK — 2026-12-13, estado 02c3144b10c2925e0764ffaf1632dcae8e29a078

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | grep sem caixa nos caminhos de R9: só testes de ausência (`*.test.*`, D6) e `semWhatsapp.test.ts`; `numeracao.sh` ok |
| CA2 | PASSOU | pasta `components/whatsapp` apagada; `npm run typecheck`/`build` limpos (Vitrine, Showcase compilam) |
| CA3, CA4 | PASSOU | `AnnouncementRecipientsIT.refusedChannels`, `AgendaLessonCancelIT` verdes; `CHANNELS = Set.of("EMAIL")` em `LessonWrite` |
| CA5, CA6, CA8, CA11 | PASSOU | ITs de turma, unidade, portal, aniversariantes e pagamento verdes (137 testes, 0 falhas); contrato sem os campos |
| CA7 | PASSOU | `V88__remove_whatsapp.sql` apaga a linha; seed sem a linha; `SeedDataIT` verde; `UnitSettingsIT.whatsappGone` |
| CA9 | PASSOU | `npm test` (3808) e e2e dos 4 specs (11) verdes; lint/typecheck/build limpos |
| CA10 | PASSOU | `semWhatsapp.test.ts` (4 testes, com caso negativo) dentro do `npm test` |
| CA12 | PASSOU | visual das telas do item sem `--update-snapshots`: 181 de 181 |

Comandos: `lint && typecheck && build` ok; `npm test` 329 arquivos/3808 testes ok; `mvnw test` 207 ok; `mvnw verify -Dit.test=<14 ITs do item>,SeedDataIT -Djacoco.skip=true` 137 ok; `npm run e2e -- portal-pedidos pedidos-aprovar matricula minha-conta` 11 ok; `test:visual:docker -g <telas do item> --workers=2` 181 ok.
Instáveis: nenhum.
Achados:
- sugestão, código, `frontend/e2e/portal-pagamento.spec.ts` e `portal-pedidos.spec.ts` ainda citam WhatsApp, só como expectativa de ausência (permitido por D6).

### Rodada 2 — OK — 2026-12-13, estado ef6f071853f542d010d3d56bd51989eb25f5b984

| Critério | Status | Evidência |
|---|---|---|
| Achados da rodada 1 | PASSOU | só havia sugestão (mantida) |
| CA1 a CA8, CA10, CA11 | PASSOU | mantido da rodada 1 (back-end e contrato sem mudança desde então) |
| CA9 | PASSOU | `npm test` 329 arquivos/3808 testes ok; `lint` e `typecheck` limpos; `npm run e2e -- turmas` 4 ok (sem "Abrir Grupo") |
| CA12 | PASSOU | `test:visual:docker -g "aluno-desligar-responsavel\|conta-celular\|professor-inativar\|professor-remover-acesso" --workers=2` sem `--update-snapshots`: 16 de 16 |
| Correção do CI | PASSOU | `OverduePage.test.tsx --coverage`: `OverdueRows.tsx` 100% linhas e funções; o resultado do CI do PR fica para a entrega |

Comandos: os acima. Diff desde a rodada 1: `turmas.spec.ts` (-1 linha), `OverduePage.test.tsx` (+clique no invólucro), 12 imagens de referência dos 4 casos.
Instáveis: nenhum.
Achados: nenhum novo.

## Entrega

- O que muda: o WhatsApp sai do código (botões de conversa, `components/whatsapp/`, variante `whatsapp` do `Button`, mensagens prontas, link do grupo da turma, campo de WhatsApp da unidade e dos contatos de aniversariante, canal `WHATSAPP` no envio de avisos e no cancelamento de aula). Migração `V88__remove_whatsapp.sql` apaga `unit.whatsapp` e `training_class.group_link`; seeds `01`, `04` e `10` ajustados; `PortalShell.unit` ganha `phone`.
- Verificação: rodada 2 `OK` (estado `ef6f0718…`, depois da correção do CI do PR #951). Regressão local reduzida, CI do PR e visual do item conferidos; detalhes na seção "Verificação".
- Decisões: D1 a D7 em "Decisões" (inclui a varredura de textos que ignora migrações antigas V3 e V24 e a própria V88, por D6).
- Limitações: a #730 volta só com "Copiar link"; o WhatsApp volta depois da 1.0 como componente novo.
