# 639 — RN-MAT-16a · Chaves dos pedidos pelo portal por unidade

Origem: issue #639 (Sprint 10.5); `docs/especificacao/09-matricula.md` (RN-MAT-16, RN-MAT-16a, RN-MAT-18), `01-organizacao-e-isolamento.md` (RF-ORG-04, tabela de padrões), `docs/auditoria/decisoes-canvas.md` (decisão 31). Branch: `item/639-chaves-pedidos-portal`.
Tempos: especificar 3 min · construir 29 min (3 rodadas) · verificar 44 min (regressão 39 min; 3 rodadas) · entregar 3 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Quem configura a unidade (Coordenador e Administrador) liga e desliga, na aba Divulgação, cada um dos três pedidos pelo portal: troca de turma, nova modalidade e troca de plano. Com o pedido desligado, o aluno não consegue fazê-lo pelo portal e vê "Fale com a academia" com o contato da unidade. O encerramento continua sempre disponível e os pedidos já abertos seguem o caminho normal.

Fora do escopo: desligar o pedido de encerramento; mudar a lista de Pedidos da gestão, a expiração ou o encerramento automático; chaves por organização; Configurações › Visão geral (#640); as chaves de pagamento (RN-PAG-04a e RN-PAG-17a, #97 e #98).

## 2. Requisitos

- R1 (RN-MAT-16a, RF-ORG-04): cada unidade tem três chaves próprias, troca de turma, nova modalidade e troca de plano, ligadas por padrão, inclusive nas unidades que já existem.
- R2 (RN-MAT-16a): com a chave desligada, a API recusa a criação pelo portal daquele tipo na unidade do pedido (a da modalidade, na troca de turma e de plano; a de destino, na nova modalidade), sem gravar.
- R3 (RN-MAT-16a, D2): com a chave desligada, o portal não deixa enviar aquele pedido para a unidade e mostra "Fale com a academia" com o contato dela (telefone, WhatsApp e e-mail que a unidade tiver).
- R4 (RN-MAT-16a): pedidos abertos antes de desligar continuam na lista do portal e na da gestão e podem ser aprovados, recusados ou expirar como antes.
- R5 (RN-MAT-16a, RN-MAT-18): o pedido de encerramento não tem chave e continua disponível com as três chaves desligadas.
- R6 ("Pronto quando" e `AGENTS.md`): `PUT /units/{id}` grava na auditoria, com antes e depois, cada chave que mudar; permissões, isolamento, versão (`If-Match`) e validação no servidor continuam; contrato e MSW acompanham.
- R7 (decisão 31, RNF-56): a aba Divulgação mostra as três chaves, com textos em pt-BR, os estados que a tela já tem, a partir de 360 px, axe nos dois temas, dentro da moldura.
- R8 ("Pronto quando"): a aba Divulgação e o portal com o pedido desligado têm casos no teste visual, com só as referências deles geradas ou atualizadas.

## 3. Critérios de aceite

- CA1 (R1): dado uma unidade nova ou já existente antes da migração, quando se lê `GET /units/{id}`, então `settings.portalRequests` traz `classChange`, `newModality` e `planChange` verdadeiros.
- CA2 (R2): dado a chave de um tipo desligada na unidade (um teste por tipo: troca de turma, troca de plano e nova modalidade), quando o aluno faz `POST /portal/students/{id}/requests` desse tipo para essa unidade com dados válidos, então responde 409 `PORTAL_REQUEST_DISABLED`, nada entra em `portal_request` nem na auditoria; o mesmo tipo para outra unidade com a chave ligada continua criando (201).
- CA3 (R3): dado a chave desligada, quando se lê `GET /portal/students/{id}/request-options`, então `units` traz, para cada unidade das modalidades ativas e das ofertas, nome, contato e as três chaves com o valor gravado.
- CA4 (R3): dado o aluno com uma modalidade numa unidade com a troca de turma desligada, quando ele toca "Pedir: Trocar de turma", então a janela mostra o aviso "Fale com a academia" com o contato da unidade (e o botão de WhatsApp se houver), sem campo de turma e sem botão de enviar; com duas modalidades em unidades diferentes, só a escolha da modalidade desligada mostra o aviso. Vale igual para a troca de plano e, na nova modalidade, para a unidade escolhida.
- CA5 (R4): dado um pedido de troca de turma aberto e a chave desligada depois, quando se lê a lista do portal e a da gestão e quando a gestão aprova ou recusa, então o pedido aparece nas duas listas e a resposta funciona (200), como com a chave ligada.
- CA6 (R5): dado as três chaves desligadas, quando o aluno pede o encerramento pela API e pela janela, então o pedido é criado (201) e a janela tem o botão de enviar.
- CA7 (R6): dado um `PUT /units/{id}` que desliga a nova modalidade, quando grava, então `unit.update` na auditoria traz antes e depois só de `portalRequests.newModality`; `portalRequests` ausente ou com uma chave ausente ou não booleana responde 400 com o campo (`settings.portalRequests...`) e nada é gravado, no servidor e no MSW; os testes de perfil e de isolamento entre organizações da rota continuam passando.
- CA8 (R7): dado a aba Divulgação aberta, quando se desliga uma chave, salva e reabre, então a chave aparece como salva e o corpo do `PUT` leva as três; erro 400 do servidor em `settings.portalRequests...` abre a aba Divulgação; a 360 px, nos dois temas, o axe não acha violação, cada chave tem nome acessível único e a página não rola na horizontal; a tela abre dentro da moldura.
- CA9 (R8): dado o teste visual, então o caso `configuracoes-unidade-links` tem as referências atualizadas e o caso novo `portal-pedido-desligado` tem referências em 1440 e 390, claro e escuro; nenhuma referência de outra tela muda.

## 4. Plano técnico

Duas partes de construção, uma entrega: A (T1 a T3: regra, contrato e servidor) e B (T4 a T7: front). Estimativa: cerca de 26 arquivos contáveis.

- Dados: `backend/src/main/resources/db/migration/V77__portal_request_switches.sql` (a criar; conferir o próximo número livre, a última é a V76). Em `unit_settings`: `portal_class_change_enabled`, `portal_new_modality_enabled`, `portal_plan_change_enabled`, `boolean not null default true` (o `default` liga as unidades que já existem, sem backfill). Comentário com a reversão (`drop column`). Seed não muda.
- API:
  - `GET` e `PUT /units/{id}`: `settings.portalRequests` = `{ classChange, newModality, planChange }` (booleanos, obrigatórios no `PUT`; 400 `settings.portalRequests` ou `settings.portalRequests.<chave>`). Quem pode chamar não muda.
  - `GET /portal/students/{id}/request-options`: `PortalRequestOptions` ganha `units` (lista de `PortalRequestUnit`: `unitId`, `unit`, `phone`, `whatsapp`, `email`, `classChange`, `newModality`, `planChange`), uma linha por unidade das modalidades ativas e das ofertas, ordenada por nome (D3). `modalities` e `offers` não mudam (as desligadas continuam listadas, D2).
  - `POST /portal/students/{id}/requests`: chave desligada responde 409 `PORTAL_REQUEST_DISABLED` (D1). Encerramento não é conferido.
  - `docs/openapi.yaml`: `UnitSettingsView` e `UnitUpdateSettings` (5903 e 5957), `PortalRequestOptions` (7654) e o esquema novo `PortalRequestUnit`, a descrição do `POST` (≈3926) e o código novo na lista de códigos de erro (≈4518).
- Servidor (`backend/src/main/java/br/com/ctcore/`):
  - `api/error/ErrorCode.java`: `PORTAL_REQUEST_DISABLED(HttpStatus.CONFLICT)` (e a mensagem, se o enum tiver arquivo de mensagens, como os vizinhos).
  - `organization/UnitUpdate.java`: record `PortalRequestSwitches(Boolean classChange, Boolean newModality, Boolean planChange)` com `validated()` (cada chave por `required`); campo novo em `Settings` e em `Settings.validated()`.
  - `organization/UnitSettings.java`: record `Settings` (campo `portalRequests`), `SELECT` (colunas novas no fim, lidas pelo nome, sem deslocar os índices de `detail()`, como fez a #638), `update()` (três `param`) e `flat()` (`portalRequests.classChange`, `.newModality`, `.planChange`).
  - `student/PortalRequests.java`: em `create()`, logo que `unitId` é conhecido (depois do `offered` na nova modalidade e da linha da modalidade nos outros dois), ler a coluna do tipo em `unit_settings` e lançar `ApiStatusException(ErrorCode.PORTAL_REQUEST_DISABLED)` se falsa; `CLOSURE` não lê. Em `options()`, montar `units` (record `UnitOption`) a partir dos `unitId` de `modalities` e `offers`, com `unit` e `unit_settings`. `approve`, `refuse`, `list` e `PortalRequestJob` não mudam (R4).
- Interface (`frontend/src/`):
  - `features/units/useUnitSettings.ts` (`UnitSettingsData`), `unitDraft.ts` (`Draft`, `toDraft`, `toBody`) com `portalRequests`.
  - `features/units/UnitLinksTab.tsx`: um `Card` "Pedidos pelo portal" depois dos links, com três `SwitchRow` (de `SwitchRow.tsx`) e uma linha dizendo que o encerramento não se desliga.
  - `features/units/UnitSettingsPage.tsx`: `tabOfServerField` manda `settings.portalRequests` para `links`; a lista do conflito de edição ganha as três linhas.
  - `features/portal/usePortalRequests.ts`: `ModalityOption.unitId` (já vem da API) e `RequestOptions.units` (`PortalRequestUnit`).
  - `features/portal/PortalRequestDialog.tsx`: como o `blocked` de hoje, um estado `off` quando a unidade da modalidade escolhida (troca de turma ou de plano) ou a unidade escolhida (nova modalidade) tem a chave do tipo desligada: aviso "Fale com a academia" com o contato, a escolha de modalidade ou unidade continua, sem os outros campos e sem `submit` (`noSubmit`), cancelar vira "Fechar". `PortalRequestCards` não muda (D2).
  - `features/portal/PortalTrainings.tsx`: extrair do `PortalUnitContacts` a parte de uma unidade (`dl` e `WhatsAppButton`) para usar no aviso, sem mudar o desenho de Minhas informações.
  - `i18n/pt-BR.json`: `unitSettings.links.portalRequests` (título, texto, três rótulos com ajuda, nota do encerramento, rótulos do conflito) e `portalOwn.request.off` (título e texto com `{{unit}}`), `portalOwn.errors.PORTAL_REQUEST_DISABLED`. Comentário no front cita "issue 639", sem `#`.
  - `mocks/handlers.ts`: `defaultUnitSettings` (três verdadeiros), validação do `PUT` (≈3171), `request-options` (`units` com a configuração de cada unidade do MSW) e o `POST` (409 por tipo).
- Segurança: permissões e RLS não mudam (colunas em tabela já protegida; a rota do portal já confere vínculo e termo). O contato devolvido é o da unidade, nunca o do professor (RN-POR-06), o mesmo que Minhas informações já mostra.
- Testes a criar ou alterar: back-end `organization/UnitBase.payload()` (`portalRequests`), `UnitUpdateValidationTest` (ausências), `UnitSettingsIT` (CA1, CA7), `student/PortalRequestSwitchIT` (a criar, sobre `PortalRequestBase`: CA2 por tipo, CA3, CA5, CA6); front `UnitLinksTab.test.tsx`, `UnitSettingsPage.test.tsx`, `mocks/unit-settings.msw.test.ts`, `mocks/portal-requests.msw.test.ts`, `PortalRequestsPage.test.tsx`; e2e `configuracao-unidade.spec.ts` e `portal-pedidos.spec.ts`; visual `visual/casos.ts` (variante `pedidosCanvas: "desligado"` e o caso novo) e `visual/telas.visual.ts` (o override de `request-options` do `pedidosCanvas` passa a mandar `units`, com a Tijuca ligada nas variantes de hoje).
- Reuso: `SwitchRow`, `Card`, `Banner`, `ModalityDialog` (`noSubmit`), o padrão `blocked` da janela, `PortalUnitContacts` e `WhatsAppButton`, auditoria `unit.update`, `PortalRequestBase`.
- Riscos: o override de `request-options` em `telas.visual.ts` sem `units` quebraria a janela nos casos `portal-pedido-*` (aparece no visual do CI; por isso entra na T7); índice de coluna em `UnitSettings.detail()` (aparece no `UnitSettingsIT`); referências dos casos `portal-pedido-*` de hoje não podem mudar (com as chaves ligadas a janela fica igual).

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

Parte A

- [x] T1: `docs/openapi.yaml` (configuração da unidade, `PortalRequestOptions`, `PortalRequestUnit`, `POST` e código de erro) — não cobre critério: o contrato muda antes do código — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: V77, `ErrorCode`, `UnitUpdate`, `UnitSettings` e os testes da unidade — cobre CA1, CA7 (servidor) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=UnitUpdateValidationTest -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=UnitSettingsIT -Djacoco.skip=true`
- [x] T3: `PortalRequests` (`create` e `options`) e `PortalRequestSwitchIT` — cobre CA2, CA3, CA5, CA6 (API) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PortalRequestSwitchIT,PortalRequestsIT,PortalRequestControllerIT' -Djacoco.skip=true`

Parte B

- [x] T4: MSW (configuração da unidade, `request-options` e `POST`), tipos e rascunho da unidade, `UnitSettingsPage`, `UnitLinksTab` e textos pt-BR, com testes — cobre CA7 (MSW), CA8 — prova: em `frontend/`, `npm test -- unit-settings.msw portal-requests.msw UnitSettingsPage UnitLinksTab telasCanvas tokens`
- [x] T5: janela do portal com o estado desligado e o contato (`PortalRequestDialog`, `PortalTrainings`, `usePortalRequests`) e textos — cobre CA4, CA6 (janela) — prova: em `frontend/`, `npm test -- PortalRequestsPage PortalInfoPage telasCanvas tokens`
- [x] T6: e2e: na configuração da unidade, desligar uma chave, salvar e reabrir dentro da moldura; no portal (MSW), com a troca de turma desligada pela API de teste, abrir a janela, ver o contato e nenhum botão de enviar, e o encerramento ainda enviando — cobre CA4, CA6, CA8 — prova: em `frontend/`, `npm run e2e -- configuracao-unidade portal-pedidos`
- [x] T7: visual: `units` no override do `pedidosCanvas`, variante `desligado` (troca de turma desligada na Tijuca) e caso `portal-pedido-desligado` (passo "Pedir: Trocar de turma"); referências só de `configuracoes-unidade-links` e `portal-pedido-desligado` — cobre CA9 — prova: em `frontend/`, `npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade-links|portal-pedido-desligado"`

## 6. Decisões

- D1: a recusa da API é 409 com o código novo `PORTAL_REQUEST_DISABLED`, conferida no `create` depois das validações que descobrem a unidade. Motivo: não é dado inválido (400) nem falta de permissão (403); é o estado da unidade, como `REQUEST_ALREADY_OPEN`, e o código próprio deixa o portal mostrar a mensagem certa. Alternativa: 400 no campo `kind`, descartada por confundir com tipo inválido.
- D2 (muda o comportamento): as chaves valem por unidade, e o aluno pode ter modalidades em unidades com chaves diferentes. Por isso os cartões do portal não mudam; a janela continua listando todas as modalidades (e todas as unidades das ofertas) e, quando a escolhida tem o pedido desligado, mostra "Fale com a academia" com o contato daquela unidade e não deixa enviar, como já faz com o encerramento aberto (RN-MAT-16). Com uma só modalidade, a janela já abre nesse aviso. Motivo: esconder o cartão só seria certo com todas as unidades desligadas, e esconder a modalidade da lista deixaria o aluno sem saber por quê. Alternativa: trocar "Pedir" por "Fale com a academia" no cartão quando todas as unidades estão desligadas, descartada por duplicar o caminho sem ganho.
- D3: o contato vem em `request-options.units`, junto das chaves, em vez de uma chamada a Minhas informações. Motivo: a janela já carrega essa rota; as ofertas podem ser de unidades em que o aluno não treina, e Minhas informações não as traz. Alternativa: chaves dentro de cada modalidade e oferta, descartada por repetir o contato.
- D4: colunas próprias em `unit_settings` com `default true` e objeto `portalRequests` na API, no padrão de `directory_enabled` e da #638. Motivo: o banco já liga as unidades existentes sem backfill.
- Suposição: o pedido de encerramento continua sem passar por nenhuma chave também na gestão (não há chave de encerramento). Se o dono quiser desligar o encerramento um dia, é regra nova, fora deste item.
- A issue não cita tela do canvas: a aba e a janela seguem a vitrine e o padrão da tela vizinha (decisão do dono de 28/11/2026); não há divergência de canvas a listar no PR.

## Construção

- T1 — arquivos: `docs/openapi.yaml` (`UnitSettingsView` e `UnitUpdateSettings` com `portalRequests`, esquema novo `PortalRequestSwitches`, `PortalRequestOptions.units` e `PortalRequestUnit`, descrições do `request-options` e do `POST`, `PORTAL_REQUEST_DISABLED` na lista de códigos) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,UnitUpdateValidationTest'` → 4 + 3 + 13 testes, 0 falhas
- T2 — arquivos: `V77__portal_request_switches.sql` (três colunas `boolean not null default true`, reversão no comentário), `ErrorCode.java` e `messages.properties` (`PORTAL_REQUEST_DISABLED`), `UnitUpdate.java` (`PortalRequestSwitches`), `UnitSettings.java` (`PortalRequests` no `Settings`, colunas lidas pelo nome no fim do `SELECT`, `update()` e `flat()`), testes `UnitBase.payload()`, `UnitUpdateValidationTest` (teste `portalRequests` e o 14º argumento nos `Settings`), `UnitSettingsIT` (campo na leitura, quatro casos novos no `invalid()`, teste `portalRequestSwitches`: unidade nova ligada, desligar a nova modalidade relê e audita só `portalRequests.newModality`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=UnitSettingsIT -Djacoco.skip=true` → 18 testes, 0 falhas (os testes de perfil e isolamento da rota estão no mesmo IT e passaram)
- T3 — arquivos: `PortalRequests.java` (`requireEnabled` no `create`, logo depois do `offered` na nova modalidade e da linha da modalidade nos outros; `UnitOption` e `Options.units` no `options`), `PortalRequestSwitchIT.java` (novo: CA2 por tipo, CA3, CA6 e CA5) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PortalRequestSwitchIT,PortalRequestsIT,PortalRequestControllerIT' -Djacoco.skip=true` → 2 + 6 + 5 testes, 0 falhas (o `PortalRequestSwitchIT` falhou na 1ª rodada por erro do próprio teste: contagem de auditoria sem filtro de organização e decisão com principal sem conta real; corrigido no teste)
- T4 — arquivos: `mocks/handlers.ts` (`portalRequests` no padrão, `portalSwitchError` no `PUT`, `units` no `request-options`, 409 por tipo no `POST`), `useUnitSettings.ts` (`PORTAL_REQUEST_KEYS`), `unitDraft.ts`, `UnitSettingsPage.tsx` (aba do erro e três linhas no conflito), `UnitLinksTab.tsx` (cartão "Pedidos pelo portal" com três `SwitchRow` e a nota do encerramento, depois da nota dos links), `i18n/pt-BR.json`, testes `UnitLinksTab.test.tsx`, `UnitSettingsPage.test.tsx`, `unitTabKit.tsx`, `unit-settings.msw.test.ts`, `portal-requests.msw.test.ts` — prova: em `frontend/`, `npm test -- unit-settings.msw portal-requests.msw UnitSettingsPage UnitLinksTab telasCanvas tokens` → 10 arquivos, 396 testes passaram
- T5 — arquivos: `PortalRequestDialog.tsx` (estado desligado: escolha da modalidade ou da unidade continua, aviso "Fale com a academia" e o contato, sem enviar), `PortalTrainings.tsx` (`UnitContact` extraído de `PortalUnitContacts`, mesmo desenho), `usePortalRequests.ts` (`unitId` e `PortalRequestUnit`), `PortalRequestsPage.tsx` (repassa `units`), `ModalityPickers.tsx` (mensagem pelo código do erro quando o prefixo tem a chave), `i18n/pt-BR.json`, `PortalRequestsPage.test.tsx` (três testes novos) — prova: em `frontend/`, `npm test -- PortalRequestsPage PortalInfoPage telasCanvas tokens` → 9 arquivos, 363 testes passaram
- T6 — arquivos: `e2e/configuracao-unidade.spec.ts` (desligar a troca de turma, salvar e reabrir dentro da moldura; 360 px sem rolagem), `e2e/portal-pedidos.spec.ts` (a 360 px, troca de turma desligada pela API de teste: aviso, WhatsApp, sem enviar, axe; encerramento envia) — prova: em `frontend/`, `npm run e2e -- configuracao-unidade portal-pedidos` → 9 passaram (na 2ª de 3 rodadas, o caso anterior ao item "aluno pede, gestão recusa e aprova (light)" falhou uma vez com dois botões "Ações do pedido de" na tela logo depois da recusa; passou nas outras duas rodadas sem mudança de código, registrado como instável)
- T7 — arquivos: `visual/telas.visual.ts` (`units` no override do `pedidosCanvas`; Tijuca ligada nas variantes de antes, troca de turma desligada no `desligado`), `visual/casos.ts` (variante `desligado` e caso `portal-pedido-desligado`) — prova: em `frontend/`, `npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade-links|portal-pedido-desligado"` → 8 passaram; depois de mover o cartão para baixo da nota dos links, `-g "configuracoes-unidade-links"` de novo → 4 passaram; imagens conferidas a olho

Testes do item: back-end como em T1 a T3; em `frontend/`, `npm run lint` → 0; `npm run typecheck` → 0; `npm test -- unit-settings.msw portal-requests.msw UnitSettingsPage UnitLinksTab PortalRequestsPage PortalInfoPage telasCanvas tokens baseComponentClasses i18n` → 16 arquivos, 467 testes passaram; `npm run e2e -- portal-pedidos configuracao-unidade` → 9 passaram. A regressão reduzida e a conferência visual sem `--update-snapshots` são da verificação e não rodaram aqui.
Desvios:
- O "cancelar vira Fechar" do plano virou "Entendi", o mesmo rótulo do aviso de encerramento aberto: a janela já tem o "Fechar" do X, e dois botões com o mesmo nome quebram a regra de nome acessível único (os testes acharam os dois).
- Chave não booleana: o record `PortalRequestSwitches` usa `Object` (como o `dueDay`) para que `1` ou `"sim"` dê 400 no campo, em vez de o Jackson converter ou devolver `MALFORMED_REQUEST` sem campo (CA7).
- Sem linha em `unit_settings`, o `create` e o `options` usam o padrão da coluna (ligado), com `coalesce`; em produção toda unidade tem a linha, mas muitos fixtures de teste criam unidade sem ela.
- `ModalityPickers.tsx` (janela compartilhada) passou a procurar a mensagem pelo código do erro antes do status, só quando a chave existe (`i18n.exists`): nenhum outro prefixo de erro tem chave com nome de código, então as outras janelas não mudam. Necessário para `portalOwn.errors.PORTAL_REQUEST_DISABLED`.
- O cartão "Pedidos pelo portal" ficou depois da nota "Desligado, o link mostra…", para a nota continuar junto dos links que ela explica.
- Arquivos contáveis (código, testes, i18n e contrato, sem imagens): 32.
Referências visuais: `frontend/visual/referencias/configuracoes-unidade-links-{1440,390}-{claro,escuro}.png` (regeradas) e `frontend/visual/referencias/portal-pedido-desligado-{1440,390}-{claro,escuro}.png` (novas). Nenhuma outra referência foi tocada; com as chaves ligadas, a janela dos casos `portal-pedido-*` de antes não muda (o CI confere). Docker: nenhuma imagem nova nem container deixado pela prova (lista de imagens igual antes e depois).
Não é do item: nada.

### Correção da rodada 1
- achado obrigatório (`npm test`, CA28 do assistente de matrícula com 400 no `PUT` da unidade) — arquivos: `frontend/src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx` (`portalRequests` com as três chaves ligadas no `settings` do corpo; nenhum outro arquivo de `src`, `e2e` ou `visual` tem `selfRegistrationLinkEnabled` sem `portalRequests`) — prova: em `frontend/`, `npx vitest run src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx --maxWorkers=2` → 32 de 32 passaram; `npm run lint` → 0; `npm run typecheck` → 0
- sugestões da rodada 1 (filtro de organização no `requireEnabled`, axe da janela nos dois temas no e2e): opcionais, não aplicadas

### Correção da entrega
- CI do PR #847 (run 47466391155), `e2e/portal-pedidos.spec.ts:169`, strict mode com dois botões "Ações do pedido de" (categoria: `produto`; o erro é do teste do próprio item, não instabilidade de infraestrutura). O menu de ações só existe em pedido `OPEN` (`PortalRequestsPage.tsx`, linha 35); logo depois da recusa a lista ainda não releu e o encerramento recusado mantém o botão por um instante. O teste agora espera `toHaveCount(1)` no localizador antes de abrir o menu e aprovar; sem mudança de produto — arquivos: `frontend/e2e/portal-pedidos.spec.ts` — prova: em `frontend/`, `npm run e2e -- portal-pedidos --repeat-each=2` três vezes → 6 de 6 passaram em cada (18 execuções, light e dark, sem falha); `npm run lint` → 0; `npm run typecheck` → 0

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 04/12/2026, estado bf60daaabf3d8f2a7231a871c22f5372ecf299ff

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `UnitSettingsIT` (leitura com `portalRequests` todo `true`; `portalRequestSwitches`: unidade nova ligada); V77 com `default true` liga as existentes |
| CA2 | PASSOU | `PortalRequestSwitchIT.switchesPerUnit`: 409 `PORTAL_REQUEST_DISABLED` nos três tipos, `portal_request` e `portal_request.created` zerados; na outra unidade 201 nos três |
| CA3 | PASSOU | `PortalRequestSwitchIT.switchesPerUnit`: `units` com nome, telefone, WhatsApp, e-mail e chaves gravadas, duas linhas; `portal-requests.msw.test.ts` (campos do `PortalRequestUnit`) |
| CA4 | PASSOU | `PortalRequestsPage.test.tsx` (dois testes RN-MAT-16a CA4: troca de turma por modalidade, troca de plano, nova modalidade por unidade, com e sem WhatsApp); e2e `portal-pedidos` (360 px, aviso, WhatsApp, sem enviar, axe) |
| CA5 | PASSOU | `PortalRequestSwitchIT.openRequestsKeepGoing`: listas do portal e da gestão com 2, aprovar e recusar 200 |
| CA6 | PASSOU | `PortalRequestSwitchIT` (encerramento 201 com as três desligadas); `PortalRequestsPage.test.tsx` CA6; e2e `portal-pedidos` (encerramento envia) |
| CA7 | PASSOU | `UnitSettingsIT` (`invalid()` com os quatro campos novos; auditoria só de `portalRequests.newModality`; perfis e isolamento da rota no mesmo IT, 18 testes verdes); `UnitUpdateValidationTest`; `unit-settings.msw.test.ts` |
| CA8 | PASSOU | `UnitSettingsPage.test.tsx` (salvar e reabrir, corpo com as três; 400 em `settings.portalRequests` e `.newModality` abrem Divulgação; axe da aba Divulgação nos dois temas a 360 px); `UnitLinksTab.test.tsx` (nomes únicos por `getByRole("switch", { name })`, axe nos dois temas); e2e `configuracao-unidade` (moldura, 360 px sem rolagem) |
| CA9 | PASSOU | `test:visual:docker -- -g "configuracoes-unidade-links\|portal-pedido" --workers=2`, sem `--update-snapshots` → 32 passaram (por caso abaixo); só as oito referências do item no diff |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → BUILD SUCCESS (190 testes, inclui `OpenApiContractTest` e `ContractRoutesTest`)
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='UnitSettingsIT,PortalRequestSwitchIT,PortalRequestsIT,PortalRequestControllerIT' -Djacoco.skip=true` → 31 testes (18 + 2 + 6 + 5), 0 falhas
- em `frontend/`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- em `frontend/`: `npm test` → **1 falhou**, 3386 passaram (290 arquivos): `EnrollmentWizardPage.test.tsx` › "CA28: a etapa 5 lista as cobranças…" (`expected 400 to be 200`, linha 343)
- `npx vitest run src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx --maxWorkers=2`, 3 vezes → falhou nas 3 (1 de 32), não é instável
- em `frontend/`: `npm run e2e -- configuracao-unidade portal-pedidos` → 9 passaram
- Visual do item (sem `--update-snapshots`): `portal-pedidos`, `portal-pedido-turma`, `portal-pedido-plano`, `portal-pedido-modalidade`, `portal-pedido-encerrar`, `portal-pedido-bloqueado`, `portal-pedido-desligado` e `configuracoes-unidade-links`, cada um em 1440 e 390, claro e escuro → passou (32 de 32). Docker: lista de imagens igual antes e depois, nenhum container deixado.

Achados:
- obrigatório, código, `frontend/src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx`, teste "CA28: a etapa 5…" (corpo do `PUT /api/v1/units/…021`, linhas 316 a 342) — esperado: `npm test` verde (regressão reduzida); observado: o MSW agora exige `settings.portalRequests` (validação nova em `mocks/handlers.ts`, `portalSwitchError`) e o corpo desse teste não o manda, então o `PUT` responde 400 e o teste falha; evidência: falha em `npm test` e nas 3 execuções isoladas do arquivo; é o único arquivo de `src`, `e2e` e `visual` com `selfRegistrationLinkEnabled` sem `portalRequests`; corrigir: acrescentar `portalRequests: { classChange: true, newModality: true, planChange: true }` ao `settings` desse corpo (a regra do item está certa; o teste antigo ficou sem o campo obrigatório).
- sugestão, código, `backend/src/main/java/br/com/ctcore/student/PortalRequests.java`, `requireEnabled` — a consulta a `unit_settings` filtra só por `unit_id`, sem `organization_id = :org` no código (o RLS cobre e o `unitId` já vem de consulta filtrada pela organização, e há precedente em `MonthlyGeneration`); acrescentar o filtro deixaria as duas camadas explícitas, como pede o `AGENTS.md`.
- sugestão, código, `frontend/e2e/portal-pedidos.spec.ts` — o axe da janela com o pedido desligado roda só no tema padrão; os dois temas da janela estão cobertos pelo visual, e o CA4 não pede axe.

Instáveis: nenhum nesta rodada.

### Rodada 2 — OK — 04/12/2026, estado fae95ea518ca3813fb7fc7685d110eae4b265ed0

Mudou desde a rodada 1 (`git diff bf60daaa… fae95ea5…`): só `EnrollmentWizardPage.test.tsx` (uma linha, `portalRequests` com as três chaves ligadas no corpo do `PUT`) e este arquivo. Nenhum código de produção, contrato, MSW, e2e ou visual mudou.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1; `UnitSettingsIT` de novo verde (18 testes) |
| CA2 | PASSOU | mantido da rodada 1; `PortalRequestSwitchIT` de novo verde (2 testes) |
| CA3 | PASSOU | mantido da rodada 1; `PortalRequestSwitchIT` e `portal-requests.msw.test.ts` verdes |
| CA4 | PASSOU | mantido da rodada 1; `PortalRequestsPage.test.tsx` verde no `npm test`; e2e "troca de turma desligada mostra o contato…" passou nas 4 execuções |
| CA5 | PASSOU | mantido da rodada 1; `PortalRequestSwitchIT.openRequestsKeepGoing` verde |
| CA6 | PASSOU | mantido da rodada 1; IT, teste de unidade e e2e verdes |
| CA7 | PASSOU | mantido da rodada 1; `UnitSettingsIT`, `UnitUpdateValidationTest` (no `mvnw test`) e `unit-settings.msw.test.ts` verdes |
| CA8 | PASSOU | mantido da rodada 1; `UnitSettingsPage.test.tsx` e `UnitLinksTab.test.tsx` verdes; e2e `configuracao-unidade` (6 casos) passou |
| CA9 | PASSOU | `test:visual:docker -- -g "configuracoes-unidade-links\|portal-pedido" --workers=2`, sem `--update-snapshots` → 32 passaram (por caso abaixo) |

Achado obrigatório da rodada 1: corrigido. `EnrollmentWizardPage.test.tsx` "CA28" passa dentro do `npm test` completo.

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → BUILD SUCCESS, 190 testes, 0 falhas
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='UnitSettingsIT,PortalRequestSwitchIT,PortalRequestsIT,PortalRequestControllerIT' -Djacoco.skip=true` → 31 testes (18 + 2 + 6 + 5), 0 falhas
- em `frontend/`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- em `frontend/`: `npm test` → 290 arquivos, 3387 testes passaram, 0 falhas
- em `frontend/`: `npm run e2e -- configuracao-unidade portal-pedidos` → 8 passaram, 1 falhou ("aluno pede, gestão recusa e aprova (light)", anterior ao item); `npm run e2e -- portal-pedidos` mais 3 vezes, uma de cada vez → passou, passou, falhou no mesmo caso (ver Instáveis)
- Visual do item (sem `--update-snapshots`): `configuracoes-unidade-links`, `portal-pedidos`, `portal-pedido-turma`, `portal-pedido-plano`, `portal-pedido-modalidade`, `portal-pedido-encerrar`, `portal-pedido-bloqueado` e `portal-pedido-desligado`, cada um em 1440 e 390, claro e escuro → passou (32 de 32). Docker: lista de imagens igual antes e depois, nenhum container deixado.
- Prova na base: worktree temporário da `dev` limpa (`dcbfa6ed`, `node_modules` por junção), `npm run e2e -- portal-pedidos` 4 vezes → 4 passaram; worktree removido.

Achados:
- sugestão, código, `frontend/e2e/portal-pedidos.spec.ts`, linha 169 (`getByRole("button", { name: /^Ações do pedido de/ }).click()` logo depois de `expect(refuse).toHaveCount(0)`) — o clique não espera a lista tirar o encerramento recusado; quando a nova leitura atrasa, há dois botões e o modo estrito reprova. Esperar `toHaveCount(1)` antes do clique tira a corrida. O trecho é anterior ao item e não foi alterado por ele.
- sugestões da rodada 1 (filtro de organização no `requireEnabled`; axe da janela desligada nos dois temas no e2e): continuam opcionais.

Instáveis:
- `e2e/portal-pedidos.spec.ts` › "pedidos do portal a 360 px › @critical aluno pede, gestão recusa e aprova (light)": no branch falhou em 2 de 4 execuções nesta rodada (e em 1 de 3 na construção), sempre na linha 169 com "strict mode violation … resolved to 2 elements" (a linha do encerramento recusado ainda na lista). Na `dev` limpa passou em 4 de 4, então não está provado que a base falha sozinha; o item não mexe na lista nem na recusa da gestão (nem no MSW delas), mas acrescenta um terceiro teste ao mesmo arquivo, que roda em paralelo e aumenta a carga. Nenhum critério depende só dele (CA5 é provado pelo IT). Para o `maestro`: issue `técnica` de instabilidade com esta evidência, e o resultado do CI do PR registrado na entrega.

### Rodada 3 — OK — 04/12/2026, estado 904abd6d395ed0b457ffb1d2f4b612096ecb06c3

Mudou desde a rodada 2 (`git diff fae95ea5… 904abd6d…`): `frontend/e2e/portal-pedidos.spec.ts` (o clique de aprovar espera `toHaveCount(1)` nos botões "Ações do pedido de" antes de clicar), `specs/backlog.md` (639 marcado "feito", do commit da entrega) e este arquivo. Nenhum código de produção, contrato, MSW, teste de unidade ou visual mudou. A correção é só do teste e está certa: `RowActions` em `features/portal-requests/PortalRequestsPage.tsx` não mostra o menu fora de `OPEN`, então, depois da recusa relida, sobra um botão só (o da troca de turma), e a espera tira a corrida que o CI pegou (run 47466391155, variante dark).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1; `UnitSettingsIT` de novo verde (18) |
| CA2 | PASSOU | mantido da rodada 1; `PortalRequestSwitchIT` de novo verde (2) |
| CA3 | PASSOU | mantido da rodada 1; `PortalRequestSwitchIT` e `portal-requests.msw.test.ts` verdes |
| CA4 | PASSOU | mantido da rodada 1; `PortalRequestsPage.test.tsx` verde no `npm test`; e2e "troca de turma desligada…" verde nas 5 execuções do arquivo |
| CA5 | PASSOU | mantido da rodada 1; `PortalRequestSwitchIT.openRequestsKeepGoing` verde; e2e "aluno pede, gestão recusa e aprova" (light e dark) verde em 10 de 10 execuções |
| CA6 | PASSOU | mantido da rodada 1; IT, teste de unidade e e2e verdes |
| CA7 | PASSOU | mantido da rodada 1; `UnitSettingsIT`, `UnitUpdateValidationTest` (no `mvnw test`) e `unit-settings.msw.test.ts` verdes |
| CA8 | PASSOU | mantido da rodada 1; `UnitSettingsPage.test.tsx`, `UnitLinksTab.test.tsx` e e2e `configuracao-unidade` verdes |
| CA9 | PASSOU | `test:visual:docker -- -g "configuracoes-unidade-links\|portal-pedido" --workers=2`, sem `--update-snapshots` → 32 passaram |

Achado da entrega (CI, e2e `portal-pedidos.spec.ts:169`): corrigido no teste; não se repetiu local.

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → BUILD SUCCESS, 190 testes, 0 falhas
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='UnitSettingsIT,PortalRequestSwitchIT,PortalRequestsIT,PortalRequestControllerIT' -Djacoco.skip=true` → 31 testes (18 + 2 + 6 + 5), 0 falhas
- em `frontend/`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- em `frontend/`: `npm test` → 290 arquivos, 3387 testes passaram, 0 falhas
- em `frontend/`: `npm run e2e -- configuracao-unidade portal-pedidos` → 9 passaram; `npm run e2e -- portal-pedidos --repeat-each=2` duas vezes, uma de cada vez → 6 passaram em cada
- Visual do item (sem `--update-snapshots`): `configuracoes-unidade-links`, `portal-pedidos`, `portal-pedido-turma`, `portal-pedido-plano`, `portal-pedido-modalidade`, `portal-pedido-encerrar`, `portal-pedido-bloqueado` e `portal-pedido-desligado`, cada um em 1440 e 390, claro e escuro → passou (32 de 32). Docker: lista de imagens igual antes e depois, nenhum container do projeto deixado.

Achados:
- sugestões das rodadas 1 e 2 (filtro de organização no `requireEnabled`; axe da janela desligada nos dois temas no e2e): continuam opcionais. A da rodada 2 (espera antes do clique) foi aplicada.

Instáveis: nenhum nesta rodada. O registro da rodada 2 na #846 fica superado pela causa achada no CI (corrida do próprio teste); cabe à entrega comentar isso na #846.

## Entrega

O que muda: cada unidade tem três chaves do portal (troca de turma, troca de plano, nova modalidade), ligadas por padrão e gravadas em `unit_settings` pela V77. Com a chave desligada, a API recusa o pedido do tipo com 409 `PORTAL_REQUEST_DISABLED`, antes de gravar pedido ou auditoria, e a janela do portal mostra o aviso "Fale com a academia" com o contato da unidade, sem o botão de enviar. A aba Divulgação das configurações da unidade ganha as três chaves, com a mesma regra de salvar e reabrir. O encerramento de pedidos abertos segue com as chaves desligadas.

Verificação: rodada 2 `OK` (estado `fae95ea5`). Back-end: `mvnw test` verde (190) e `UnitSettingsIT`, `PortalRequestSwitchIT`, `PortalRequestsIT`, `PortalRequestControllerIT` verdes (31). Front-end: `lint`, `typecheck`, `build` e `npm test` verdes (3387). E2e do item verde, exceto a instabilidade abaixo. Visual sem `--update-snapshots`: 32 de 32 casos.

Referências visuais regeradas (com mudança visual pedida): `configuracoes-unidade-links-{1440,390}-{claro,escuro}` (aba Divulgação com as chaves) e `portal-pedido-desligado-{1440,390}-{claro,escuro}` (casos novos). Nenhuma outra referência foi tocada.

Decisões: D1 (409 `PORTAL_REQUEST_DISABLED`, no `create` depois das validações que descobrem a unidade, e não 400 nem 403).

Limitações e registros:
- Falha do próprio teste, não instabilidade de infraestrutura: `e2e/portal-pedidos.spec.ts` › "pedidos do portal a 360 px › @critical aluno pede, gestão recusa e aprova" (light e dark) tinha um localizador ambíguo depois da recusa ("Ações do pedido de" resolvia para 2 botões; strict mode). Falhou em 2 de 4 execuções no branch e no CI (run 47466391155, `e2e`, `portal-pedidos.spec.ts:169`, variante dark), e passou em 4 de 4 na `dev` limpa. Corrigido neste commit com `toHaveCount(1)` antes do clique (sem mudança de produto). Comentado na #846, que este PR fecha (`Closes #846`).
- Sugestões não aplicadas (opcionais): filtro de `organization_id` explícito em `PortalRequests.requireEnabled`; axe da janela desligada nos dois temas no e2e (o visual já cobre os dois temas).

CI do PR #847 (run 47466391155, do commit anterior a esta correção): `ci-gate` e `e2e` vermelhos. `e2e` → `locator.click: strict mode violation: getByRole('button', { name: /^Ações do pedido de/ }) resolved to 2 elements` (o pedido recusado continua na lista e o mesmo aluno tem duas linhas). Os demais jobs passaram, inclusive `visual` (2 de 2).
CI pegou o que o local não pegou: a causa é o próprio teste do item, não infraestrutura. A correção está no commit desta entrega; a verificação do CI desta correção sai no novo run do PR.
