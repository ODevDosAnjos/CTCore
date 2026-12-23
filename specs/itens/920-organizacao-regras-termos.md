# 920 — Configurações › Organização: sem Visão geral e Textos, Regras com opções prontas e Termos sem versões

Origem: issue #920 (Sprint 11.6 · Telas, item P33; módulo: configurações); RF-ORG-01, RF-ORG-10, RN-ORG-16 (`docs/especificacao/01`), RN-MAT-12, RN-MAT-14, RN-MAT-21, RF-MAT-05 (`09`), RN-INA-01 (`12`), RN-COM-12 e RF-COM-03 (`13`); decisões 57 a 60 de `docs/auditoria/decisoes-canvas.md`; R4, R5, R8 e R9 de `docs/design/README.md`. Depende de #892, #894 e #954 (fechadas). Branch: `item/920-organizacao-regras-termos`.

Tempos: especificar 8 (estimado) · construir 55 (só a retomada; o tempo da sessão anterior não foi registrado)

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
