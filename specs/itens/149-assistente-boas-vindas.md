# 149 — RF-CAD-04 · Assistente de boas-vindas

Origem: issue #149 (RF-CAD-04, RN-CAD-05, 06, 07); `docs/especificacao/18-cadastro-da-organizacao.md`. Branch: `item/149-assistente-boas-vindas`.

Tempos: especificar 3 · construir 62 (1 rodada) · verificar 65 (regressão 55; 2 rodadas) · entregar 3

## 1. Objetivo

A organização recém-nascida do cadastro (#148) leva o Coordenador a um assistente de sete etapas para configurar o essencial, com "Pular" e "Continuar depois", e o lembra por e-mail do que falta.

Fora do escopo: checklist "Primeiros passos" no Início (#150, em andamento com outro agente; o Início do Coordenador não muda aqui); importação de alunos (#153); conexão real do Mercado Pago (entrega 2; usa a simulada que já existe); cor por organização (D2).

## 2. Requisitos

- R1: a organização criada pelo cadastro ganha um assistente com sete etapas, na ordem de RN-CAD-05; organização que já existia não ganha (D1).
- R2: o Coordenador com assistente em aberto que chega a `/` vai para `/assistente`, na etapa em que parou (D3).
- R3: o assistente mostra o progresso e cada etapa tem "Pular"; a etapa atual e as puladas ficam gravadas no servidor.
- R4: "Continuar depois" leva ao Início e o assistente não volta a abrir sozinho naquela sessão; no próximo login volta (D3).
- R5: a etapa 7 tem "Concluir e ir para o Início", avisa as etapas puladas e, concluído, o assistente não abre mais.
- R6: cada etapa grava pelos mesmos recursos das Configurações e telas de gestão (RN-CAD-06) (D4).
- R7: só o Coordenador da própria organização lê e altera o andamento; toda alteração grava auditoria.
- R8: o Coordenador recebe os e-mails do dia 0, 2 e 5 (RN-CAD-07), cada um no máximo uma vez e só se o passo dele não foi feito (D5).

## 3. Critérios de aceite

- CA1 (R1): dado um cadastro pago (ou de fatura zero), quando a organização é ativada duas vezes (consulta e tarefa), então existe um só registro de assistente, na etapa 1, em aberto; organização sem registro responde `available=false`.
- CA2 (R2): dado assistente em aberto na etapa 4, quando o Coordenador abre `/`, então vai para `/assistente` na etapa 4; Administrador, Professor e Coordenador de organização sem assistente veem o Início de sempre; falha na consulta mostra o Início.
- CA3 (R3): dado a etapa N (1 a 6), quando clica "Pular", então vai para N+1 e N fica em `skipped`; quando avança sem pular, N sai de `skipped`; recarregar volta à mesma etapa.
- CA4 (R3, R7): etapa fora de 1 a 7 ou ação desconhecida responde 400 e nada muda.
- CA5 (R4): quando clica "Continuar depois", então vai ao Início e não é redirecionado de novo nessa sessão; em sessão nova é redirecionado, na mesma etapa.
- CA6 (R5): dado etapas 5 e 6 puladas, na etapa 7 aparece o aviso com os nomes delas; "Concluir" leva ao Início, e em sessão nova não há redirecionamento. Concluir de novo não muda a data.
- CA7 (R6): na etapa 1, salvar muda nome da organização e endereço, CEP, cidade e telefone da primeira unidade (visíveis em Configurações); nome vazio ou CEP inválido mostram o erro no campo e não avançam.
- CA8 (R6): as etapas 2, 3, 4 e 7 permitem criar modalidade, faixa etária, plano, conectar o Mercado Pago (simulado) e gravar a chave Pix sem sair do assistente; as etapas 5 e 6 têm botões para as telas de novo professor, nova turma, nova matrícula e cadastro rápido, e voltar a `/` retorna ao assistente na mesma etapa. Não há opção de importação (RNF-57).
- CA9 (R7): Administrador, Professor e Aluno recebem 403 nas rotas; Coordenador de A não vê nem altera o andamento de B (inclusive por RLS); avançar, pular, adiar e concluir aparecem na auditoria com rótulo em português.
- CA10 (R8): com relógio fixo, o e-mail do dia 0 sai na primeira execução após a ativação; o do dia 2, 48 h depois, só se faltar turma ou plano; o do dia 5, 120 h depois, só se não houver conta do Mercado Pago conectada; rodar de novo não repete; falha de envio numa organização não impede as outras; só Coordenadores ativos recebem.
- CA11 (R3, R5): a tela tem carregando, erro e sem permissão, funciona a 360 px e passa no axe nos dois temas.

## 4. Plano técnico

- Dados: `backend/src/main/resources/db/migration/V131__onboarding.sql` (a criar; conferir o próximo número na hora): `onboarding(organization_id uuid pk references organization, current_step int not null default 1 check 1..7, skipped int[] not null default '{}', deferred_session_id uuid, concluded_at, welcome_sent_at, day2_sent_at, day5_sent_at timestamptz, created_at timestamptz not null)`, RLS por organização como nas outras tabelas e grants do papel operacional. Sem retroativo. Recuperação: nova migração que remove a tabela (só dado de progresso). `infra/seed/43-assistente.sql` (a criar): a organização de demonstração com assistente concluído, para o login local não ser redirecionado.
- API (pacote `signup`): `GET /api/v1/organization/onboarding` → `{available, open, currentStep, skipped[], concluded}`; `PUT` com `{step, action: SAVE | SKIP | DEFER | CONCLUDE}`. `SAVE`: `step` é a etapa de destino, tira a anterior de `skipped`; `SKIP`: `step` é a etapa pulada, grava em `skipped` e avança; `DEFER`: grava a sessão; `CONCLUDE`: grava `concluded_at` uma vez. `open = available && !concluded && deferred_session_id != sessão atual`. Só `COORDINATOR` (403); organização sempre do principal, sem id na URL; sem registro, `PUT` responde 404. Ações de auditoria `onboarding.step_saved`, `onboarding.step_skipped`, `onboarding.deferred`, `onboarding.concluded`. Entra em `docs/openapi.yaml`.
- E-mails: `signup/OnboardingMailJob` (a criar), `@Scheduled(fixedDelayString = "PT15M")` com `@SchedulerLock`, no molde de `billing/ReminderJob` (`active_organization_ids()` e `OrganizationTransactions.provision`), idade contada de `created_at` pelo `Clock`; reserva a coluna `*_sent_at` antes de enviar. Passo já feito: dia 0 sempre sai; dia 2, existe `plan` e `training_class` na organização; dia 5, existe `payment_account` com `reference`. Passo feito marca a coluna sem enviar. Se o dia 5 já venceu, o dia 2 não sai atrasado junto. Modelos `ONBOARDING_WELCOME`, `ONBOARDING_CLASSES`, `ONBOARDING_PAYMENT` em `mail/EmailTemplate.java` (link como primeiro argumento, `ctcore.app.base-url`) e textos em `messages.properties`.
- Interface: rota `/assistente` em `frontend/src/App.tsx`, fora do `RoleShell` (como `/aceite-documentos`), dentro de `ToastLayout`; só Coordenador (os demais: "área indisponível"). Cabeçalho com a marca ctcore e "Continuar depois", título com o nome da organização, `components/ui/window-steps.tsx` com os 7 nomes (canvas `Assistente.dc.html` e `AssistentePagamento.dc.html`), rodapé "Voltar", "Pular" e "Salvar e continuar" (na 7, "Concluir e ir para o Início"). `Home()` de `App.tsx` redireciona quando `open` e o perfil é Coordenador. Etapas:
  1. `features/organization/BrandCard` (nome e logo, via `useOrganization`) e endereço, CEP, cidade e telefone ("WhatsApp da unidade") da primeira unidade (`useUnitDetail`/`toBody`, com `If-Match`);
  2. `features/modalities/ModalitiesTab` (inclui a graduação por modalidade);
  3. `features/age-ranges/AgeRangesTab`, com a nota de que a graduação é ajustada em cada modalidade, na etapa 2;
  4. lista dos planos (`usePlans`) e `features/plans/PlanFormDialog`;
  5. botões para `teacherNew` e `classNew` (`hrefOf`);
  6. botões para `enrollment` e `studentQuick`;
  7. `features/organization/PaymentAccountsTab` e o campo chave Pix da primeira unidade, mais o aviso das puladas.
- Segurança: barreira no servidor (perfil e organização do principal); nenhum dado pessoal novo; e-mail sem dado de aluno. A conexão do Mercado Pago é a simulada.
- Arquivos: a criar `signup/Onboarding.java`, `signup/OnboardingController.java`, `signup/OnboardingMailJob.java`, `features/onboarding/*`, `src/mocks/onboarding.ts`, `e2e/assistente.spec.ts`; a alterar `signup/SignupActivation.java` (`run`: insere o registro), `mail/EmailTemplate.java`, `messages.properties`, `docs/openapi.yaml`, `frontend/src/App.tsx`, `src/mocks/handlers.ts`, `pt-BR.json` (inclui os rótulos de auditoria), `frontend/visual/casos.ts`, `docs/especificacao/18-cadastro-da-organizacao.md` (D2).
- Reuso: componentes das Configurações (acima), `window-steps`, padrão de tarefa agendada, `EmailService`.
- Riscos: componente das Configurações embutido fora da moldura pode depender de um provedor dela (ex.: `UnitScopeProvider`): envolver a página no provedor, sem mudar o componente. Redirecionamento em `/` pode pegar testes do Início: o mock padrão do MSW responde `available=false`; o cenário do assistente é ligado só nos testes dele. Se algum componente precisar mudar, acrescentar a etiqueta do módulo da issue e conferir se está livre (115 usa `módulo: configurações`, 150 usa `módulo: início`).

Telas que este item pode mudar: Assistente de configuração (nova, sete etapas). O Início só ganha o redirecionamento; nenhuma outra tela muda.

## 5. Tarefas

Etapa 1: servidor

- [x] T1: migração, seed, `Onboarding`, controller, registro na ativação, OpenAPI e ajuste da RN-CAD-05 — cobre CA1, CA3, CA4, CA5, CA6, CA9 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test="OnboardingIT,SignupActivationIT" -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest="OpenApiContractTest,ContractRoutesTest"`
- [x] T2: e-mails dos dias 0, 2 e 5 — cobre CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=OnboardingMailJobIT -Djacoco.skip=true`

Etapa 2: tela

- [x] T3: MSW, rota, moldura do assistente (progresso, pular, continuar depois, concluir, redirecionamento) e rótulos de auditoria — cobre CA2, CA3, CA5, CA6, CA11 — prova: `npx vitest run src/features/onboarding src/test/historicoAcoes.test.ts` e `npm run test:estrutura` (em `frontend/`)
- [x] T4: conteúdo das sete etapas — cobre CA7, CA8 — prova: `npx vitest run src/features/onboarding`
- [x] T5: e2e da tela (360 px e axe nos dois temas) e caso visual novo (etapas 1 e 7) com a referência gerada — cobre CA11 — prova: `npm run e2e:full -- assistente.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "assistente" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): só organização criada pelo cadastro depois deste item ganha assistente e e-mails. Alternativa: criar para todas as existentes, o que redirecionaria quem já está configurado.
- D2 (muda o comportamento): a etapa 1 não pede "cor". A RN-CAD-05 cita cor, mas a RNF-22 (19/11/2026) diz que não existe cor por organização nem por unidade; a especificação é corrigida. Alternativa: criar cor de marca, contra a RNF-22 e a RNF-60.
- D3 (muda o comportamento): o assistente abre ao chegar em `/` enquanto não for concluído; "Continuar depois" vale só para a sessão atual. Assim há caminho de volta sem mexer no Início (da #150) nem no menu. Alternativa: adiar para sempre e pôr um atalho no Início, que ficaria sem entrada até a #150 e disputaria o módulo com ela.
- D4: as etapas reusam os componentes das Configurações; professores, turmas e alunos (formulários de tela inteira) abrem pelas telas próprias, com retorno pelo Início. Alternativa: refazer esses formulários dentro do assistente.
- D5 (muda o comportamento): "passo feito": dia 0 sempre sai; dia 2 não sai se já há ao menos um plano e uma turma; dia 5 não sai se há conta do Mercado Pago conectada. Concluir o assistente não cancela os e-mails, porque as etapas podem ter sido puladas. Vão a todos os Coordenadores ativos, e não podem ser desligados (não são comunicado).
- Suposição: a #150 liga "Primeiros passos" a `/assistente` enquanto não concluído, se quiser; este item não depende disso.
- Suposição: #152 e #153 acrescentam a opção de importar na etapa 6 quando a importação existir.

## Construção

- T1 — arquivos: V131__onboarding.sql, 43-assistente.sql, signup/Onboarding.java, signup/OnboardingController.java, signup/SignupActivation.java, openapi.yaml, 18-cadastro-da-organizacao.md, OnboardingIT — prova: verify -Dit.test (OnboardingIT 4/4, SignupActivationIT 4/4) e OpenApiContractTest, ContractRoutesTest → passaram; SeedDataIT (com o seed novo) → passou
- T2 — arquivos: signup/OnboardingMailJob.java, mail/EmailTemplate.java, messages.properties, V131 (lista de modelos de email_message), OnboardingMailJobIT — prova: verify -Dit.test=OnboardingMailJobIT → 3/3
- T3 — arquivos: App.tsx, features/onboarding/*, mocks/onboarding.ts, mocks/handlers.ts, pt-BR.json, vercel.ts, publicacao.test.ts — prova: vitest features/onboarding, historicoAcoes, CoordinatorHomePage → 45/45; test:estrutura → 1017/1017
- T4 — arquivos: features/onboarding (OrganizationStep, FirstUnit, PlansStep, ShortcutsStep, PaymentStep) — prova: vitest features/onboarding → passou
- T5 — arquivos: e2e/assistente.spec.ts, visual/casos.ts, visual/telas.visual.ts — prova: npm run e2e:full -- assistente.spec.ts → 2/2; test:visual:docker -- --update-snapshots -g assistente → 8/8
Testes do item: os de cima; lint e typecheck → passaram
Arquivos contáveis: cerca de 28
Desvios:
- Rótulo "Telefone da Unidade" no lugar de "WhatsApp da unidade" (plano técnico, etapa 1): a RNF-42 proíbe citar WhatsApp e o teste semWhatsapp reprova.
- V131 também amplia a restrição email_message_template_check com os três modelos novos.
- Onboarding usa OrganizationTransactions (não @Transactional), que é o que aplica o escopo da RLS.
- SAVE só tira a etapa anterior de puladas quando avança; voltar mantém.
- O endereço /assistente entra em vercel.ts (redirecionamento do site para o app) e na lista de constantes de publicacao.test.ts.
- Mock: a conta novo@exemplo.com é a única com assistente; as demais respondem available=false. O teste visual aceita o título "Configurar" depois do login.
Referências visuais: novas, assistente-{1440,390}-{claro,escuro}.png e assistente-pagamento-{1440,390}-{claro,escuro}.png

### Correção da rodada 1
- achado 1 (área da auditoria) — arquivos: audit/AuditArea.java — prova: `mvnw test -Dtest=AuditAreaTest` → passou
- achado 2 (teste anterior do Início) — arquivos: features/permissions/ManagementShell.test.tsx (espera o título com findByRole; confere o mesmo) — prova: vitest ManagementShell e features/onboarding → 32/32
- achado 3 (R14, chave Pix ao voltar) — arquivos: OnboardingPage.tsx, PaymentStep.tsx (valor digitado fica na tela do assistente), OnboardingPage.test.tsx (CA6) — prova: a mesma, 32/32
- achado 4 (R5, texto depois do conteúdo) — arquivos: OnboardingPage.tsx, PlansStep.tsx, ShortcutsStep.tsx — prova: a mesma; `npm run lint`, `npm run typecheck`, `npm run test:estrutura` (1017/1017) → passaram
- Referências visuais: nenhuma regerada (as etapas capturadas, 1 e 7, não mudaram de desenho).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 26/12/2026, estado 5de4429e8369e9567dceb5a0304460d4e650cbbf

Causa da rodada: produto.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | OnboardingIT 4/4 (ativar duas vezes, um registro; organização sem registro) |
| CA2 | PASSOU | OnboardingPage.test (CA2); a espera nova no Início quebra um teste anterior (achado 2) |
| CA3 | PASSOU | OnboardingIT e OnboardingPage.test |
| CA4 | PASSOU | OnboardingIT (400 e nada muda) |
| CA5 | PASSOU | OnboardingIT e OnboardingPage.test |
| CA6 | PASSOU | OnboardingIT e OnboardingPage.test |
| CA7 | PASSOU | navegador com MSW: endereço, CEP, cidade e telefone lidos de `/units/{id}` após salvar; nome vazio mostra "Informe o nome da organização." e não avança; CEP inválido no OnboardingPage.test |
| CA8 | PASSOU | navegador com MSW, sem sair de `/assistente`: modalidade ativada (0 para 1), faixa criada, plano criado, conta conectada (0 para 1), chave Pix gravada; atalho Novo Professor e "Início" voltam à etapa 5; sem importação (teste) |
| CA9 | PASSOU | OnboardingIT (403, isolamento, RLS, auditoria); historicoAcoes 3/3 (rótulos). A área da auditoria falta (achado 1) |
| CA10 | PASSOU | OnboardingMailJobIT 3/3 |
| CA11 | PASSOU | e2e assistente.spec.ts 2/2 (360 px, axe claro e escuro); OnboardingPage.test (erro); visual 8/8 |

Comandos:
- `npm run lint`, `npm run typecheck`, `npm run build` → passaram
- `npm run test:estrutura` → 1017/1017
- `npx vitest related <arquivos de features/onboarding, publicacao.test.ts, vercel.ts> --run` → 110 de 111 arquivos, 1840 de 1841 testes; 1 falha (achado 2). `useOnboarding.ts` é importado pelo `App.tsx` e puxou os testes que montam o App (867 s); `App.tsx`, `handlers.ts` e `pt-BR.json` não foram passados
- `npx vitest run src/features/permissions/ManagementShell.test.tsx --maxWorkers=2`, 3 vezes → falhou nas 3
- `npx vitest run src/test/historicoAcoes.test.ts` → 3/3
- `mvnw test` → 246 de 247; 1 falha (achado 1)
- `mvnw verify -Dit.test=OnboardingIT,OnboardingMailJobIT,SignupActivationIT,SeedDataIT` → 41/41
- `bash infra/scripts/numeracao.sh` → sem repetição
- `npm run e2e:full -- assistente.spec.ts` → 2/2 (a primeira tentativa não subiu o servidor porque o Vite da própria verificação estava aberto na mesma pasta)
- `npm run test:visual:docker -- -g "assistente" --workers=2` → assistente 1440 claro, 1440 escuro, 390 claro, 390 escuro, assistente-pagamento 1440 claro, 1440 escuro, 390 claro, 390 escuro: passaram
- Rotas e telas: segue o padrão (tela sem moldura; test:estrutura verde e e2e abre o Início na moldura)

Achados:
1. obrigatório, código, `backend/src/main/java/br/com/ctcore/audit/AuditArea.java` — esperado: toda ação gravada pelo servidor tem área; observado: o prefixo `onboarding` não está em nenhuma; evidência: `AuditAreaTest.everyActionPrefixHasAnArea` falha no `mvnw test`; corrigir: acrescentar `"onboarding"` aos prefixos de `SETTINGS`.
2. obrigatório, código, `frontend/src/App.tsx` (`CoordinatorHome`) e `frontend/src/features/permissions/ManagementShell.test.tsx:58` — esperado: teste anterior verde; observado: "R7: Coordenador vê o menu com o Início e o conteúdo da tela" falha, porque o conteúdo do Início agora só aparece depois da consulta do andamento; evidência: 3 de 3 execuções do arquivo; corrigir: ajustar a espera do título no teste (`findByRole`) sem enfraquecer o que ele confere, ou mudar `CoordinatorHome` para o Início não passar por carregamento.
3. obrigatório, código, `frontend/src/features/onboarding/OnboardingPage.tsx` e `PaymentStep.tsx` — esperado (R14): voltar guarda o que foi preenchido; observado: chave Pix digitada na etapa 7 some ao clicar "Voltar" e retornar; evidência: navegador com MSW, preencher `pix@exemplo.test`, "Voltar", "Salvar e Continuar", campo volta `""`; corrigir: gravar ou manter o valor digitado ao voltar, com teste.
4. obrigatório, código, `OnboardingPage.tsx` (nota da etapa 3), `PlansStep.tsx` e `ShortcutsStep.tsx` — esperado (R5): texto auxiliar e de estado vem depois do conteúdo, nunca entre o título e o formulário; observado: `onboarding.ageRanges.note`, `onboarding.plans.help`/`empty`, `onboarding.teachers.help` e `onboarding.students.help` ficam entre o título da etapa e o conteúdo; evidência: o código das três telas; corrigir: mover os textos para depois do conteúdo e regerar só as referências `assistente*` se mudarem.
- sugestão, código, `window-steps` — etapa pulada aparece com o mesmo "feito" das concluídas.
- sugestão, código, `OnboardingPage.tsx` — nas etapas 1 e 7, o botão principal avança sem gravar enquanto o formulário ainda carrega ou deu erro.
- sugestão, código, `PaymentStep.tsx` — título "Chave Pix" e rótulo "Chave Pix da Unidade" repetem a informação.
- sugestão, código, `App.tsx` — `/assistente` aberto direto não passa por `RequirePlatformTerms`.
- sugestão, código, testes — nenhum teste automático cria item nas etapas 2, 3, 4 e 7 nem confere endereço, CEP, cidade e telefone gravados na etapa 1.

### Rodada 2 — OK — 26/12/2026, estado 458607421a10c523e5079008f2b4c829fc2cd490

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | OnboardingIT 4/4 |
| CA2 | PASSOU | OnboardingPage.test e ManagementShell.test no vitest related (112/112 arquivos) |
| CA3 | PASSOU | OnboardingIT e OnboardingPage.test |
| CA4 | PASSOU | OnboardingIT |
| CA5 | PASSOU | OnboardingIT e OnboardingPage.test |
| CA6 | PASSOU | OnboardingIT e OnboardingPage.test (agora também a chave Pix ao voltar) |
| CA7 | PASSOU | mantido da rodada 1 (etapa 1 não mudou); OnboardingPage.test |
| CA8 | PASSOU | mantido da rodada 1 (nas etapas 3 a 6 só o texto mudou de lugar; na 7, a chave Pix passou a ser guardada); OnboardingPage.test |
| CA9 | PASSOU | OnboardingIT; AuditAreaTest no `mvnw test`; historicoAcoes |
| CA10 | PASSOU | OnboardingMailJobIT 3/3 |
| CA11 | PASSOU | e2e assistente.spec.ts 2/2; visual 8/8 |

Achados da rodada 1: os quatro obrigatórios foram corrigidos (área `onboarding` em `SETTINGS`; ManagementShell.test verde; chave Pix guardada ao voltar, com teste; textos auxiliares depois do conteúdo).

Comandos:
- `mvnw test` → 247/247
- `mvnw verify -Dit.test=OnboardingIT,OnboardingMailJobIT,SignupActivationIT,SeedDataIT` → 41/41
- `bash infra/scripts/numeracao.sh` → sem repetição
- `npm run lint`, `npm run typecheck`, `npm run build` → passaram
- `npm run test:estrutura` → 1017/1017
- `npx vitest related src/features/onboarding/* ManagementShell.test.tsx publicacao.test.ts vercel.ts historicoAcoes.test.ts --run` → 112/112 arquivos, 1844/1844 testes (871 s)
- `npm run e2e:full -- assistente.spec.ts` → 2/2
- `npm run test:visual:docker -- -g "assistente" --workers=2` → assistente 1440 claro, 1440 escuro, 390 claro, 390 escuro, assistente-pagamento 1440 claro, 1440 escuro, 390 claro, 390 escuro: passaram
- Rotas e telas: segue o padrão de rotas e telas (test:estrutura e e2e verdes)

Achados: nenhum obrigatório. As cinco sugestões da rodada 1 seguem válidas.

## Entrega

- O que muda: assistente de boas-vindas em sete etapas para o Coordenador da organização recém-criada (#148): endereço da unidade, nome, modalidades, faixas e planos, conta Pix e atalhos (Novo Professor, Nova Modalidade). Tem "Pular", "Continuar depois" e progresso gravado no servidor; a etapa 7 avisa as etapas puladas e, concluída, o assistente não abre mais.
- E-mails do dia 0, 2 e 5 (RN-CAD-07) pelo job `OnboardingMailJob`, um por marco e só se o passo não foi feito.
- Verificação: rodada 2 `OK` (`estado 458607421a10c523e5079008f2b4c829fc2cd490`); `mvnw test` 247/247, `OnboardingIT`, `OnboardingMailJobIT`, `SignupActivationIT`, `SeedDataIT` 41/41, `test:estrutura` 1017/1017, `vitest related` 112/112 arquivos, e2e `assistente.spec.ts` 2/2, visual `assistente` 8/8 sem regerar referência.
- Decisões que o revisor precisa saber (em "Decisões"): D1 (organização já existente não ganha assistente), D2 (sem cor por organização, RNF-22), D3 (assistente volta em `/` até concluir), D4 (etapas reusam os componentes das Configurações), D5 (regra de "passo feito" dos e-mails). A etiqueta `decidido pelo agente` está na issue #149.
- Base: `dev` em `136109668c870d9324c69964c2d73b3d93765c38`, sem commits novos desde a verificação; a regressão local não foi rodada de novo.
- Limitações: os itens sugeridos da rodada 1 que não são obrigatórios (etapa pulada com o mesmo "feito" das concluídas; botão principal avança sem gravar enquanto o formulário carrega; título "Chave Pix" repetido; `/assistente` direto não passa por `RequirePlatformTerms`; testes das etapas 2, 3, 4 e 7 faltam) ficam como estão. A área da auditoria e o teste anterior do Início foram corrigidos na rodada 2.
- Importação de alunos (#153), checklist no Início (#150) e conexão real do Mercado Pago (entrega 2) continuam fora do escopo.
