# 920 — Configurações › Organização: sem Visão geral e Textos, Regras com opções prontas e Termos sem versões

Origem: issue #920 (Sprint 11.6 · Telas, item P33; módulo: configurações); RF-ORG-01, RF-ORG-10, RN-ORG-16 (`docs/especificacao/01`), RN-MAT-12, RN-MAT-14, RN-MAT-21, RF-MAT-05 (`09`), RN-INA-01 (`12`), RN-COM-12 e RF-COM-03 (`13`); decisões 57 a 60 de `docs/auditoria/decisoes-canvas.md`; R4, R5, R8 e R9 de `docs/design/README.md`. Depende de #892, #894 e #954 (fechadas). Branch: `item/920-organizacao-regras-termos`.

Tempos: especificar 8 (estimado) · construir 55 (só a retomada; o tempo da sessão anterior não foi registrado; mais 18 na correção, 1 rodada) · verificar 97 (regressão 88; 2 rodadas) · entregar 3

## 1. Objetivo

Enxugar Configurações: sai o que a 1.0 não tem mais (Visão geral e Textos), as regras mais usadas viram opções prontas e o termo passa a ser editado sem campos nem versões na tela, com o cabeçalho da unidade automático.

Fora do escopo: a tela de aceite do portal, inclusive o número de versão que ela mostra (#906); as abas da unidade e o "Vale para todas as unidades" (#921), salvo o link para Textos, que deixaria de existir; rolar as abas até a ativa (pendência herdada da #747, do componente base `Tabs`).

## 2. Requisitos

- R1 (RF-ORG-10): Configurações › Visão geral não existe: rota, menu, lista de `/configuracoes`, tela, `GET /organization/overview`, contrato e MSW.
- R2 (RF-COM-03, RN-COM-12): não há aba Textos, redirecionamento `/configuracoes/textos` nem rotas `/organization/texts`; e-mails automáticos e textos iniciais de comunicado são os da plataforma, mesmo para quem tinha texto próprio salvo. (D1)
- R3 (RF-ORG-01, RN-INA-01): prazo de bloqueio por atraso com as opções 15, 30, 45, 60 dias e "Outro" (15 a 90).
- R4 (RF-ORG-01, RN-ORG-16): acesso de ex-aluno com 3, 6 ou 12 meses; o servidor recusa outro valor, salvo o que a organização já tinha salvo, que se mantém até ser alterado.
- R5 (R5, R4, R8): "Última alteração / Ainda sem alterações" vem depois do conteúdo em Geral, Regras e Termos; "Não achei minha modalidade" vem depois das listas; idades em Faixas etárias ficam no centro, na tabela e na janela.
- R6 (RN-MAT-21, RF-MAT-05): o termo de matrícula tem cabeçalho automático (unidade, razão social, CNPJ ou CPF e endereço), só leitura, acima do editor; o texto lido e aceito no portal é cabeçalho + corpo preenchidos.
- R7 (RN-MAT-14, R9): o Coordenador edita só o corpo; a tela não tem `{…}`, número de versão, histórico de versões nem prévia separada; o botão é "Salvar e publicar", com a escolha de reaceite. Publicar com `{` ou `}` é recusado. Texto publicado antes, com campos, não mostra chaves. (D2)
- R8 (RN-MAT-12, RN-MAT-14): cada publicação continua guardando uma versão nova, e o aceite guarda versão, data, IP e o texto preenchido.

## 3. Critérios de aceite

- CA1 (R1): abrindo `/configuracoes/visao-geral`, aparece "página não encontrada" na moldura; o menu e `/configuracoes` não listam "Visão geral"; `GET /organization/overview` responde 404.
- CA2 (R2): em Organização há só Geral, Regras, Modalidades, Faixas etárias e Termos; `?aba=textos` abre Geral; `/configuracoes/textos` não existe; `/organization/texts` responde 404.
- CA3 (R2): com uma linha em `text_model`, o lembrete, o e-mail de boas-vindas e os modelos de comunicado saem com o texto da plataforma.
- CA4 (R3): a tela oferece as quatro opções e "Outro"; "Outro" mostra o campo de dias; um valor salvo fora da lista abre em "Outro"; `PATCH /organization` aceita 15, 45 e 90 e recusa 14 e 91 no campo `rules.deactivationDays`.
- CA5 (R4): `PATCH` aceita 3, 6 e 12; recusa 24 no campo `rules.formerStudentRetentionMonths` para quem tinha 12; para quem tem 24 salvo, mantém 24 ao salvar outro campo (inclusive pela aba Geral), e a tela mostra a opção "24 meses" marcada.
- CA6 (R5): sem alteração anterior, "Ainda sem alterações" aparece abaixo do formulário; o pedido de modalidade aparece abaixo de "Disponíveis"; os campos de idade da janela são centralizados.
- CA7 (R6): o Coordenador vê o cabeçalho da unidade acima do editor (com seletor quando há mais de uma) e o aviso dos dados em branco, que saem "não informado"; o aluno da unidade lê cabeçalho + corpo, e o aceite grava o mesmo texto. O uso de imagem não tem cabeçalho.
- CA8 (R7): a tela não mostra versão nem chaves; "Salvar e publicar" fica desabilitado sem mudança ou sem a escolha de reaceite; publicar com `{unidade}` responde 400 no campo `body`; um termo antigo com campos abre no editor sem `{`.
- CA9 (R8): publicar cria a versão seguinte no banco; o aceite anterior não muda; com reaceite, o aluno volta a ficar pendente.
- CA10 (R7): o Administrador vê cabeçalho e texto em leitura; publicar responde 403; o cabeçalho só lista unidades ao alcance dele e nunca as de outra organização (testes já existentes em `TermsIT` continuam valendo).
- CA11: as telas alteradas têm os quatro estados, funcionam a 360 px e passam no axe nos dois temas.

## 4. Plano técnico

**Telas que este item pode mudar:** `/configuracoes` (lista); Organização › Geral, Regras, Modalidades, Faixas etárias (janela) e Termos; unidade › Lembretes (sai o cartão que levava a Textos); menu lateral (sai "Visão geral"), o que muda toda referência com o grupo Configurações aberto; fundo dos casos `busca-global*`.

**Banco:** sem migração. A tabela `text_model` fica, sem uso (D1). Seed `17-termos.sql` já não tem campos.

**API (`backend/`, `docs/openapi.yaml`, MSW `frontend/src/mocks/handlers.ts`):**
- Apagar `organization/SettingsOverview.java`, a rota em `OrganizationController` e os schemas `SettingsOverview*`.
- Apagar `mail/TextModelController`; em `TextModels` sai `view/save/reset/custom/items`, ficam `platform`, `fill`, `checkFields` e `announcementTemplates` (só plataforma). `ReminderSender` e `WelcomeEmail` deixam de ler texto próprio. Enxugar `TextModel` no que sobrar sem uso.
- `OrganizationRules.validate` recebe o acesso de ex-aluno atual (lido dentro da transação em `OrganizationProfile.update`) e aceita {3, 6, 12} ou o atual.
- `terms/TermFields`: `header(valores)` devolve as linhas do cabeçalho; `plain(corpo)` remove as linhas que são só rótulo + campo; `UnitValues`/`TermsUnitPreview` passa a ter `header` no lugar de `values`. `Terms`: modelo da versão 0 sem as linhas de cabeçalho; `View.current.body` sem chaves (campo solto no meio de frase vira o nome comum: "unidade", "contratante", "CNPJ do contratante", "endereço do contratante"); `publish` recusa chaves e compara com o texto que o editor mostra. `PortalTerms.filled`: cabeçalho + linha em branco + corpo sem as linhas de rótulo, com os campos soltos preenchidos como hoje. `versions` continua no contrato.

**Interface (`frontend/src/`):**
- Apagar `features/units/SettingsOverviewPage*`, `features/texts/`, as entradas em `routes.ts` e `App.tsx`, `settingsOverview` em `SettingsIndexPage`, chaves de i18n mortas (inclusive em `funcoesFora1Excecoes.ts`); ficam os rótulos de auditoria `texts.*`.
- `OrganizationSettingsPage` sem a aba; `OrganizationPane` põe `LastChange` depois do conteúdo; `ModalitiesTab` leva "Não achei" para o fim; `AgeRangeDialog` centraliza as idades; `OrganizationRulesCard` não mostra cartão em Lembretes.
- `RulesCard`: `RadioCard` (já usado no mesmo cartão) para as duas regras; "Outro" abre o `NumberField` atual e volta ao normal em "Descartar".
- `TermsTab`: sai `History`, `Preview`, os botões de campo e a linha de versão; entra o bloco do cabeçalho acima do editor, `LastChange` (`publishedAt`/`publishedBy`) no fim e os textos sem número de versão. Estados atuais mantidos.

**Riscos:** mudança de menu regera muitas referências (regra "mudou a moldura"); dado de `text_model` e versões antigas existem só em staging e seed (produção não existe).

## 5. Tarefas

Etapa 1 — saídas

- [x] T1 Remover Visão geral (front, servidor, contrato, MSW, e2e `configuracoes-visao-geral.spec.ts`, `SettingsOverviewIT`, casos visuais `configuracoes-visao-geral*` e imagens; `busca-global*` passa a abrir `/configuracoes/unidades`). CA1. Prova: `npx vitest related` (rotas, menu, `SettingsIndexPage`, `GlobalSearch`), `ContractRoutesTest`.
- [x] T2 Remover Textos (aba, rota, `features/texts`, MSW, controller, texto próprio nos envios, link no cartão da unidade), adaptando `TextModelsIT`, `TextModelsTest`, `ReminderCustomTextIT`, `AnnouncementTemplatesIT`, `EnrollmentConclusionIT`, `organizacao.spec.ts`, `UnitSettingsPage.test.tsx` e o caso de texts em `telas.visual.ts`. CA2, CA3. Prova: esses testes e ITs, `shell.test.ts`, `routePattern.test.ts`.

Etapa 2 — Regras e ordem na tela

- [x] T3 Opções das Regras no servidor, contrato, MSW e `RulesCard`. CA4, CA5. Prova: IT da organização (opções, "Outro", valor antigo), `RulesTab.test.tsx`, `RulesCard.test.tsx`.
- [x] T4 `LastChange` no fim, "Não achei" no fim e idades centralizadas. CA6. Prova: testes de `OrganizationSettingsPage`, `ModalitiesTab`, `AgeRangesTab`.

Etapa 3 — Termos

- [x] T5 Cabeçalho, corpo sem campos e recusa de chaves no servidor, contrato e MSW. CA7 a CA10. Prova: `TermsIT`, `PortalTermsIT`, `terms.msw.test.ts`.
- [x] T6 Tela de Termos. CA7, CA8, CA10. Prova: `TermsTab.test.tsx`, caso de termos em `organizacao.spec.ts`.

Etapa 4 — visual

- [x] T7 Atualizar `termosCanvas` e regerar as referências (`npm run test:visual:docker -- --update-snapshots --workers=2`), conferindo caso a caso que só mudou o que está em "Telas" e listando no PR. CA11. Prova: a própria geração e axe nos testes das telas.

## 6. Decisões

- D1 (decisão do agente, muda o comportamento): texto próprio já salvo deixa de valer; a tabela `text_model` não é apagada. Motivo: RN-COM-12 manda textos iguais para todas as organizações, e apagar dado é reservado ao dono. Alternativa: continuar usando o texto salvo, que ninguém mais veria nem poderia mudar.
- D2 (decisão do agente, muda o comportamento): termo publicado antes com campos não é reescrito (versão é imutável). No editor e no aceite, a linha que é só rótulo + campo sai (o cabeçalho já a traz); campo no meio de frase vira nome comum no editor e valor preenchido no portal. Alternativas: migrar as versões (quebra a imutabilidade) ou mostrar as chaves (contraria R9).
- D3: a prévia por unidade vira o próprio cabeçalho (com o seletor de unidade); o corpo não precisa de prévia sem campos. O histórico de versões sai da tela e continua na API.
- D4 (RF-ORG-01): valor antigo de ex-aluno (ex.: 24) aparece como opção extra enquanto for o salvo.
- D5: rolar até a aba ativa (pendência herdada da #747) fica fora: é do componente base `Tabs`, que exigiria `sozinho`; a aba do caso relatado (Textos) deixa de existir.
- D6: o número de versão que o portal mostra fica para a #906, que refaz a tela de aceite.
- D7: não é `sozinho`: o menu perde um item, sem mudar o componente da moldura (mesmo critério da #912).
- Suposição: não há produção, então os textos antigos afetados por D1 e D2 são só de staging e seed. Se houvesse dado real, D2 pediria revisão do texto pelo Coordenador antes de valer.

## 7. Construção

Retomada de outra sessão: o código de T1 a T7 estava no commit `8fe89871`, seguido da mesclagem da `dev` (`e5342495`), sem tarefa marcada. Cada tarefa foi conferida pelas provas abaixo, sobre o código mesclado.

- T1 a T6 (arquivos: os do commit `8fe89871`):
  - `npm run lint` e `npm run typecheck`: passam.
  - `npx vitest --run` nos testes criados ou alterados pelo item, mais `routePattern`, `noInternalAnchors`, `baseComponentClasses` e `telasCanvas421`: 19 arquivos, 405 testes, passam.
  - `mvnw verify -Djacoco.skip=true` com `OrganizationRulesTest`, `TextModelsTest`, `OpenApiContractTest`, `ContractRoutesTest` e os ITs `ProofBlockDateIT`, `ReminderCustomTextIT`, `ReminderJobIT`, `AnnouncementTemplatesIT`, `TextModelsIT`, `CoordinationTransferKeepUnitsIT`, `OrganizationProfileIT`, `EnrollmentConclusionIT`, `PortalTermsIT`, `TermsIT`, `SeedDataIT`: 12 unitários e 111 de integração, passam (ver a nota da `V112` abaixo).
  - `npx playwright test organizacao.spec.ts`: 7 passam.
- T7: `npm run test:visual:docker -- -g "configuracoes|busca-global|modalidades-aviso" --workers=2`, em três partes (156 casos). Dez referências estavam antigas (ainda mostravam "Visão Geral" no menu) e foram regeradas: `configuracoes-permissoes` (1440), `configuracoes-unidade-professor` (1440), `busca-global`, `busca-global-vazia` e `busca-global-inicial`, nos dois temas. Os demais casos passam. A primeira execução, inteira, passou dos 10 minutos; o container `ctcore-visual` dela foi removido. Os quatro casos `configuracoes-unidade-pagamentos-admin`/`-expirado` falharam só nela e passaram na execução em partes.

Desvios:

- `npx vitest related` sobre os arquivos alterados passou dos 10 minutos (alcança quase a suíte inteira) e foi trocado pelos testes do item.
- `AnnouncementTemplatesIT` não compilava (o commit tirou a linha `Tenant other = tenant();`); a linha voltou.

Não é do item: a `origin/dev` está com duas migrações `V112` (`V112__charge_created_notice.sql`, da #913, e `V112__teacher_pay.sql`, da #926). O Flyway não sobe e o `bash infra/scripts/numeracao.sh` reprova. Para rodar os ITs, `V112__teacher_pay.sql` foi renomeada para `V113` só na pasta de trabalho e restaurada depois. Precisa de correção na `dev` antes da entrega deste item.

### Correção da rodada 1

Causa da rodada: `teste instável`.

- A1: no caso `configuracoes-unidade-pagamentos-expirado`, a página ainda media a altura da aba Dados (3469 px) quando a captura `fullPage` começava, e a imagem já saía com a aba Cobrança (altura certa: 1987 px). O caso ganhou `aguardar` pelo cartão "Enquanto estiver desconectado", da aba Cobrança (`frontend/visual/casos.ts`, exceção 1 do "Escopo das telas"), e só `configuracoes-unidade-pagamentos-expirado-1440-escuro.png` foi regerada: 1440x1987, como a clara.
- `npm run test:visual:docker -- -g "configuracoes-unidade-pagamentos-expirado" --repeat-each=5 --workers=2`, sem atualizar: 20 passam (claro e escuro, 1440 e 390).
- `npm run lint` e `npm run typecheck`: passam. Sem mudança de produto; os demais testes do item não foram repetidos.
- Uma execução anterior do mesmo caso, com 4 workers e containers de outra sessão no Docker, estourou os 30 s do teste nos quatro casos; com 2 workers passou.

## 8. Verificação

### Rodada 1 — CORRIGIR_CODIGO — b0130d6854fcf299a78e25ad5d494bee47ffb844

Base: `origin/dev` 1b218feb (já trazida). `bash infra/scripts/numeracao.sh` passa (a `V112` repetida foi corrigida na `dev`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `TextModelsIT` (404 em `/organization/overview`), `SettingsIndexPage.test`, `buildMenu.test`, `routes.test`; rota fora do mapa e do `App` no diff |
| CA2 | PASSOU | `TextModelsIT`; `organizacao.spec.ts` (cinco abas; `?aba=textos` abre Geral); `/configuracoes/textos` fora de `routes.ts` no diff |
| CA3 | PASSOU | `ReminderCustomTextIT`, `EnrollmentConclusionIT`, `AnnouncementTemplatesIT`; nenhum envio lê `text_model` |
| CA4 | PASSOU | `OrganizationProfileIT`, `OrganizationRulesTest`, `RulesCard.test`, `RulesTab.test`, `organizacao.spec.ts` |
| CA5 | PASSOU | `OrganizationProfileIT.retentionKeepsSavedValue`, `RulesTab.test`, `RulesCard.test` |
| CA6 | PASSOU | testes de `organization`, `modalities` e `age-ranges`; diff de `OrganizationPane`, `ModalitiesTab`, `AgeRangeDialog` |
| CA7 | PASSOU | `TermsIT`, `PortalTermsIT`, `PortalTermControllerIT`, `TermsTab.test`, `organizacao.spec.ts` |
| CA8 | PASSOU | `TermsIT.braces` e `legacyFields`, `terms.msw.test`, `TermsTab.test` |
| CA9 | PASSOU | `TermsIT`, `PortalTermsIT` |
| CA10 | PASSOU | `TermsIT` (403, alcance e isolamento) |
| CA11 | PASSOU | axe nos testes das telas; e2e a 360 px. A referência errada está no achado A1 |

Comandos:

- `npm run lint && npm run typecheck && npm run build`: passam.
- `mvnw test`: 225 testes, passam.
- `mvnw verify -Djacoco.skip=true` só com os ITs: `ProofBlockDateIT`, `ReminderCustomTextIT`, `ReminderJobIT`, `AnnouncementTemplatesIT`, `TextModelsIT`, `CoordinationTransferKeepUnitsIT`, `OrganizationProfileIT`, `EnrollmentConclusionIT`, `PortalTermsIT`, `TermsIT`: 82, passam. `PortalTermControllerIT` e `SeedDataIT`: 33, passam.
- `npm test` (suíte rápida inteira): NÃO CONFERIDO. Passou de 20 minutos (rodando junto com o Maven), sem resultado; o processo (PID 9764) foi encerrado; a última saída foi só o cabeçalho do `RUN`. Em troca, `npx vitest run` em `features/{organization,terms,modalities,age-ranges,units,permissions,search,announcements}`, `features/telas*`, `mocks`, `routes`, `test` e `i18n`: 132 arquivos, 1396 testes, passam.
- `npm run e2e:full -- organizacao configuracao-unidade modalidades faixas-etarias busca-global unidades`: 26 passam.
- Visual no Docker, sem atualizar: `-g "configuracoes(?!-unidade)|busca-global|modalidades-aviso"`: 96 passam. `-g "configuracoes-unidade"`: 59 passam, 1 falha (`configuracoes-unidade-pagamentos-expirado 1440 claro`). De novo só esse nome: os 2 de 390 passam e os 2 de 1440 (claro e escuro) falham.

Achados obrigatórios (código):

- **A1** `frontend/visual/referencias/configuracoes-unidade-pagamentos-expirado-1440-escuro.png`: a referência regerada pelo item tem 1440x3469, com cerca de 1480 px vazios abaixo do último cartão. Esperado: 1440x1987, como na `dev` e como a referência clara, só sem "Visão Geral" no menu. Evidência: dimensões no `git cat-file` das duas versões e a imagem aberta. Na execução, a captura alterna entre 1440x1987 e 1440x3469 ("Failed to take two consecutive stable screenshots"), e a geração gravou o quadro errado. Corrigir: regerar só esse caso, conferir que saiu com 1440x1987 e rodar de novo, sem atualizar, o claro e o escuro. Se a altura continuar alternando, o problema é do teste (captura `fullPage` desse caso) e se corrige nele, pela exceção 1 do "Escopo das telas".

Sugestões:

- `frontend/src/i18n/pt-BR.json` foi reformatado (objetos de uma linha abertos, chaves numéricas reordenadas): aumenta o diff e o risco de conflito.
- A busca global ainda acha "Organização" por "textos" (`search.screens.organizationSettings`).
- O título do teste em `buildMenu.test.ts` ainda diz "Visão geral primeiro".

Resultado: CORRIGIR_CODIGO.

### Rodada 2 — OK — 347a579d0f72595873bb3bd4d2b13626aed290da

Base: `origin/dev` 1b218feb (ponto de partida da branch). Durante a rodada a `dev` recebeu 7b892e73 (#914): `git merge-tree` mescla sem conflito e não há migração nem seed nova, mas esse estado mesclado não foi rodado. Desde a rodada 1 mudaram só `frontend/visual/casos.ts`, a referência do A1 e este arquivo. `bash infra/scripts/numeracao.sh` passa.

A1: corrigido. `configuracoes-unidade-pagamentos-expirado-1440-escuro.png` tem 1440x1987, como a clara, imagem aberta e sem o vazio; o claro e o escuro passam sem atualizar.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA10 | PASSOU | mantidos da rodada 1 (código de produto igual); ITs, `npm test` e e2e desta rodada |
| CA11 | PASSOU | axe nos testes das telas, e2e, 156 casos visuais sem atualizar |

Comandos:

- `npm run lint && npm run typecheck && npm run build`: passam.
- `mvnw test`: 225 testes, passam.
- `mvnw verify -Djacoco.skip=true` com os 12 ITs da rodada 1: 115, passam.
- `npm test` inteira, em 4 partes (`--shard`): 390 arquivos, 4491 testes; 4489 passam, 2 falham, nenhum em arquivo do item:
  - `PortalStates.test.tsx` (403 em `/conta?aba=meus-dados`): falhou uma vez e passou ao rodar de novo (instável; anotar no PR).
  - `TeacherNewPage.test.tsx` CA5 (trilha): falha nas 3 execuções aqui e em 2 de 2 numa cópia limpa da `origin/dev` 1b218feb, sem o diff do item. Falha anterior ao item; issue aberta #879, comentada.
- `npm run e2e:full -- organizacao configuracao-unidade modalidades faixas-etarias busca-global unidades`: 26 passam.
- Visual no Docker, sem atualizar, `--workers=2`: `-g "configuracoes(?!-unidade)|busca-global|modalidades-aviso"`: 96 passam; `-g "configuracoes-unidade"`: 60 passam.

Achados obrigatórios: nenhum. As três sugestões da rodada 1 continuam valendo.

Resultado: OK.

## 9. Entrega

Closes #920

Configurações enxuga: saem Visão geral e Textos (os e-mails e comunicados passam a usar o texto da plataforma), as regras de bloqueio por atraso e de acesso de ex-aluno viram opções prontas e o termo de matrícula ganha cabeçalho automático, é editado sem campos e não mostra versões (a versão continua sendo guardada a cada publicação).

Verificação: rodada 2 `OK` (lint, typecheck, build, testes rápidos dos dois lados, 12 ITs, e2e das telas e 156 casos visuais sem atualizar). Contrato, MSW e referências visuais atualizados junto. Sem migração.

Decisões do agente (detalhe na seção 6 e na issue):

- Texto próprio já salvo em Textos deixa de valer; a tabela `text_model` não é apagada.
- Termo publicado antes com campos não é reescrito: a linha "rótulo: campo" sai no editor e no aceite, e campo no meio de frase vira nome comum no editor.
- Valor antigo de acesso de ex-aluno (ex.: 24 meses) continua como opção enquanto for o salvo.

Limitações: rolar até a aba ativa (componente base `Tabs`) e o número de versão no aceite do portal (#906) ficam fora.

Testes vistos na verificação: `PortalStates.test.tsx` (403 em `/conta?aba=meus-dados`) é instável, falhou uma vez e passou ao repetir. `TeacherNewPage.test.tsx` CA5 falha também na `dev` sem este item (#879).

Referências visuais regeradas (menu lateral sem "Visão geral" e mudanças das telas do item): `busca-global*` e `modalidades-aviso*` (1440 e 390), e `configuracoes*` (telas de Configurações, unidade incluída). Removidas: `configuracoes-textos*` e `configuracoes-visao-geral*`.
