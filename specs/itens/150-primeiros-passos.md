# 150 — Checklist "Primeiros passos" no Início

Origem: issue #150 (Sprint 16; RF-CAD-05, RN-CAD-05, RN-ORG-07, RF-ORG-03, RF-INI-01, RF-INI-02, RF-PNL-03). Branch: `item/150-primeiros-passos`.

Tempos: especificar não registrado · construir não registrado · verificar 58 (regressão 53, 2 rodadas) · entregar 5 (2 rodadas)

## 1. Objetivo

Quem acabou de criar a organização (ou uma unidade) vê no Início o que ainda falta configurar para cobrar o primeiro aluno, com um clique até a tela que resolve. A lista some quando tudo está feito. A equipe da plataforma vê o mesmo progresso na ficha da organização.

Fora do escopo: assistente de boas-vindas (#149); e-mails dos dias 0, 2 e 5 (RN-CAD-07, #149); importação e convites em massa (#152 a #154); diretório, aula experimental e revisão de lembretes (itens do canvas sem função ou sem dado que prove o passo, D2); dispensar ou esconder a lista à mão.

## 2. Requisitos

- R1: o Início do Coordenador e o do Administrador mostram o cartão "Primeiros passos", com "x de y", todos os passos do perfil (feitos marcados) e, em cada pendente, o atalho para a tela que resolve. Fica logo depois de "Precisa de atenção" (D4).
- R2: o passo é calculado dos dados atuais, sem estado próprio; com tudo feito, o cartão não aparece (D1).
- R3: passos do Coordenador, nesta ordem (D2):

  | id | Feito quando | Atalho |
  |---|---|---|
  | `UNIT_DATA` | toda unidade no alcance tem endereço e telefone ou e-mail | unidade pendente, `?aba=data` |
  | `LOGO` | a organização tem logo | Configurações › Organização, `?aba=geral` |
  | `MODALITIES` | há modalidade ativa na organização | Configurações › Organização, `?aba=modalidades` |
  | `PLANS` | há plano ativo nas unidades no alcance | Planos |
  | `TEACHERS` | há professor ativo nas unidades no alcance | Professores |
  | `CLASSES` | há turma ativa nas unidades no alcance | Turmas |
  | `STUDENTS` | há aluno cadastrado nas unidades no alcance | Nova matrícula |
  | `PAYMENT_ACCOUNT` | toda unidade no alcance está com a conta conectada ou marcada "não usar pagamento online" | Configurações › Organização, `?aba=recebimento` |
  | `PIX_KEY` | toda unidade no alcance tem chave Pix | unidade pendente, `?aba=payments` |
  | `ADMINISTRATORS` | toda unidade no alcance tem Administrador ativo ou convidado (RN-ORG-07) | Administradores |

- R4: o Administrador vê só o que pode fazer, nas unidades do vínculo: `UNIT_DATA`, `PLANS`, `TEACHERS`, `CLASSES`, `STUDENTS`, `PIX_KEY` (D3).
- R5: com unidade escolhida no menu, os passos de unidade olham só ela (RNF-58); `LOGO` e `MODALITIES` são sempre da organização.
- R6: só Coordenador e Administrador; alcance por `UnitScope` e RLS; só leitura, sem auditoria.
- R7: a ficha da organização no painel mostra "Primeiros passos: x de y" e a lista, sem atalhos, com a visão do Coordenador (todas as unidades ativas) (D5).
- R8: falha ao buscar os passos não derruba o Início (mensagem com "tentar de novo" no lugar do cartão); 360 px e axe nos dois temas.
- R9: fluxo crítico de ponta a ponta "Organização nova do cadastro até cobrar o primeiro aluno" na suíte do Playwright, `@critical` (D6).

## 3. Critérios de aceite

- CA1 (R2, R3): organização recém-ativada pelo cadastro (uma unidade, sem mais nada) → o Coordenador recebe os dez passos na ordem de R3, todos pendentes; os de unidade trazem o `unitId` dela.
- CA2 (R2, R3): criando o dado de cada linha de R3, o passo correspondente passa a feito; plano, professor ou turma inativos não contam; conta desconectada ou expirada não conta; "não usar pagamento online" conta; convite de Administrador pendente conta.
- CA3 (R3, R5): com duas unidades e só uma com chave Pix, `PIX_KEY` fica pendente com o `unitId` da outra; com `unitId` da unidade pronta, fica feito; o mesmo vale para `UNIT_DATA` e `ADMINISTRATORS`; unidade desativada é ignorada.
- CA4 (R4, R6): o Administrador recebe só os seis passos de R4, contando só as unidades dele; dado de outra unidade ou de outra organização não marca passo.
- CA5 (R6): Professor, Aluno e Responsável 403; sem sessão 401; `unitId` fora do alcance, desativado ou inexistente 404; nenhuma linha de auditoria.
- CA6 (R1, R2): na tela, o cartão mostra "x de y", cada pendente tem o link de R3 e o feito não tem link; com todos feitos, não há cartão; a ordem é atenção, "Primeiros passos", números.
- CA7 (R8): erro na rota dos passos mostra "tentar de novo" e o resto do Início continua; a 360 px não rola para o lado; axe sem violação em claro e escuro.
- CA8 (R7): a ficha no painel mostra a contagem e a lista iguais às do Coordenador daquela organização, sem os dados de outra; Coordenador pedindo a ficha continua 403.
- CA9 (R9): o teste vai do link do e-mail do cadastro ao aceite e pagamento, entra como Coordenador, vê os passos pendentes, segue "Cadastrar alunos", conclui a matrícula com a primeira cobrança e vê a cobrança.

## 4. Plano técnico

- Dados: não muda (sem migração).
- API (`docs/openapi.yaml` e MSW junto):
  - `GET /home/getting-started?unitId=` (nova): `{ steps: [{ id, done, unitId }] }`; `unitId` é a primeira unidade pendente nos passos de unidade, senão nulo.
  - `GET` da ficha da organização no painel: `Detail` ganha `gettingStarted: [{ id, done }]`.
- Back-end:
  - `home/GettingStarted.java` (a criar): serviço público com o cálculo por organização e lista de unidades (um `select exists` por passo; `PAYMENT_ACCOUNT` pela view `unit_payment_account`; `STUDENTS` por `student.registered_unit_id`; filtrar `organization_id` além do RLS), mais a leitura por perfil (`UnitScope`, `Role`).
  - `home/HomeController.java`: a rota.
  - `platform/PlatformOrganizations.java`, `detail`: chama o cálculo dentro de `OrganizationTransactions.provision(id, ...)`, depois de `staff.require`; não mexe na função `platform_organization_detail`.
- Interface:
  - `features/home/GettingStartedCard.tsx` (a criar): busca a rota com `useResource`, usa `Section`; atalhos por `hrefOf` (`routes.ts`, sem rota nova); modo sem atalhos para o painel (recebe os passos prontos).
  - `CoordinatorHomePage.tsx` e `AdministratorHomePage.tsx`: o cartão logo depois de `PaymentCases`.
  - `features/platform/PlatformOrganizationPage.tsx` e o tipo da ficha: bloco "Primeiros passos".
  - `i18n/pt-BR.json` (`home.gettingStarted.*`); `mocks/handlers.ts` com alguns passos pendentes.
- Segurança: rota restrita a Coordenador e Administrador, só booleanos e id de unidade; no painel, só depois da conferência da equipe da plataforma.
- Documentos: `docs/especificacao/18-cadastro-da-organizacao.md` (RF-CAD-05 com os passos) e `docs/auditoria/decisoes-canvas.md` (próximo número livre).
- Testes: `home/GettingStartedIT.java` (a criar), IT da ficha do painel (acrescentar), `mocks/getting-started.msw.test.ts` e `features/home/GettingStartedCard.test.tsx` (a criar), testes das duas telas de Início e da ficha, `e2e/primeiros-passos.spec.ts` (a criar).
- Riscos: a #149 está em andamento e o RN-CAD-07 precisa saber se o passo foi feito: se ela entrar antes na `dev` com cálculo próprio, a construção reaproveita em vez de duplicar; se o assistente passar a abrir sozinho no primeiro acesso, o e2e usa "Continuar depois" para chegar ao Início. Os testes e e2e existentes do Início podem achar textos repetidos (ex.: "Planos") com o cartão novo.

Telas que este item pode mudar: Início do Coordenador, Início do Administrador e ficha da organização no painel. Casos visuais: `inicio`, `inicio-administrador`, `assinatura-faixa-{atraso,somente-leitura,suspensa,administrador}`, `gestao-faixa-aviso`, `plataforma-organizacao`, `plataforma-organizacao-acoes`. `inicio-professor` e o portal não mudam.

## 5. Tarefas

- [x] T1: contrato, especificação, decisões do canvas, `GettingStarted`, rota e IT — cobre CA1 a CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=GettingStartedIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: `gettingStarted` na ficha do painel, com contrato e IT — cobre CA8 — prova: o `verify` acima com o IT da ficha da organização
- [x] T3: MSW, `GettingStartedCard` e as duas telas de Início — cobre CA6, CA7 — prova: `cd frontend && npx vitest run src/features/home src/mocks/getting-started.msw.test.ts && npm run lint && npm run typecheck`
- [x] T4: bloco na ficha do painel — cobre CA8 — prova: `cd frontend && npx vitest run src/features/platform/PlatformOrganizationPage.test.tsx && npm run typecheck`
- [x] T5: e2e do fluxo crítico (com 360 px e moldura) e referências dos casos visuais listados — cobre CA7, CA9 — prova: `cd frontend && npm run e2e:full -- e2e/primeiros-passos.spec.ts e2e/inicio-coordenador.spec.ts e2e/inicio-administrador.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "inicio-administrador|inicio |assinatura-faixa|gestao-faixa|plataforma-organizacao " --workers=2` (conferir os nomes dos casos)

Etapas: 1 = T1–T2; 2 = T3–T4; 3 = T5.

## 6. Decisões

- D1 (muda o comportamento): o progresso é calculado dos dados, sem guardar "feito" nem permitir dispensar. Se o dado for apagado depois, o passo volta; uma organização antiga sem logo ou chave Pix também vê a lista. Alternativa: gravar a conclusão ou um botão "dispensar".
- D2 (muda o comportamento): os passos são os das etapas do assistente (RN-CAD-05) mais o aviso "sem Administrador" (RN-ORG-07). Faixas etárias ficam fora (a organização já nasce com três); duas etapas fora (obrigatória no primeiro acesso, RN-ACE-17); "cor" fora (saiu do produto); diretório, aula experimental, lembretes e convites fora (RNF-57 ou sem dado que prove). Alternativa: a lista do canvas.
- D3 (muda o comportamento): o Administrador não vê passos que só o Coordenador resolve (logo, modalidades da organização, conectar conta, nomear Administradores), embora o canvas mostre "Conectar o Mercado Pago". Alternativa: mostrar sem atalho.
- D4 (muda o comportamento): o cartão vem logo depois de "Precisa de atenção" (o que pede ação primeiro), não no fim como no canvas.
- D5 (muda o comportamento): inclui o bloco na ficha da organização do painel, que a #137 (D3) deixou para esta issue (RF-PNL-03); a issue ganha `módulo: painel`. Alternativa: issue nova.
- D6: não depende da #149: o checklist lê os dados e o assistente é todo pulável. O e2e do fluxo crítico passa pelo cadastro, pagamento, Início e matrícula com MSW, sem o assistente. Alternativa: bloquear pela #149.
- D7: sem chave de recurso desligado por organização (a sprint não pede).

## Construção

- T1: `home/GettingStarted.java`, `HomeController`, `docs/openapi.yaml`, `docs/especificacao/18-cadastro-da-organizacao.md`, decisões do canvas (86), `GettingStartedIT`. `verify -Dit.test=GettingStartedIT` e `test -Dtest='OpenApiContractTest,ContractRoutesTest'`: passam.
- T2: `PlatformOrganizations`, `PlatformBase`, `PlatformOrganizationDetailIT` (CA8). `verify -Dit.test=GettingStartedIT,PlatformOrganizationDetail*IT`: os da ficha passam.
- T3: `features/home/GettingStartedCard.tsx` (e teste), as duas telas de Início (e testes), `mocks/gettingStarted.ts`, `handlers.ts`, `getting-started.msw.test.ts`, `pt-BR.json`. `npx vitest run src/features/home src/mocks/getting-started.msw.test.ts`, `lint`, `typecheck` e `test:estrutura` (1011): passam.
- T4: `PlatformOrganizationPage.tsx`, tipo da ficha, `mocks/platform.ts`, teste da página. `npx vitest run src/features/platform`: passa.
- Desvios: título "Primeiros Passos" com iniciais maiúsculas (régua de textos R9); a ficha mostra o título do bloco e "x de y" na linha de baixo; `MODALITIES` e os demais usam um só componente `GettingStartedList`.
- Telas que mudam como previsto; nenhuma rota nova.
- T5: `e2e/primeiros-passos.spec.ts` (fluxo crítico, moldura, 360 px, axe nos dois temas). `npm run e2e:full -- e2e/primeiros-passos.spec.ts e2e/inicio-coordenador.spec.ts e2e/inicio-administrador.spec.ts`: 13 passam. `test:visual:docker -- --update-snapshots -g "inicio-administrador|inicio [0-9]|assinatura-faixa|gestao-faixa|plataforma-organizacao" --workers=2`: 44 passam (o filtro também pegou `site-inicio`, sem mudança).
- Referências regeradas: 1440 de `inicio`, `inicio-administrador` e `assinatura-faixa-*`; 1440 e 390 de `plataforma-organizacao` e `-acoes`. As de 390 dos Inícios e todas as de `gestao-faixa-aviso` não mudaram (o cartão fica abaixo da dobra).
- Regressão completa não rodou na construção (verificação e CI).

### Correção da entrega

Rodada 1 (causa: `produto`; falha do job `frontend` no CI do PR #1160): `features/students/BirthdaysCard.test.tsx` passa a responder `GET /home/getting-started` sem passos, para o único erro na tela ser o do cartão testado. `npx vitest run src/features/students/BirthdaysCard.test.tsx`: 5 passam; `npm run lint` e `npm run typecheck`: passam. Código do produto e telas não mudam; a suíte inteira do front fica para o CI.

## Verificação

### Rodada 1 — OK — 7f69cf2b87cdfd50ce7c04b74d08a41a924c9d10

Base: `136109668c87` (sem commit novo em `origin/dev`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `GettingStartedIT.fresh`: dez passos em ordem, pendentes, com `unitId`; conferido no diff que o cadastro (`SignupActivation`) não grava endereço, telefone, logo, conta nem chave Pix |
| CA2 | PASSOU | `GettingStartedIT.progress` (inativos, desconectada, expirada, sem pagamento online, convite pendente); conta conectada em `PlatformOrganizationDetailIT.gettingStarted` |
| CA3 | PASSOU | `GettingStartedIT.units` |
| CA4 | PASSOU | `GettingStartedIT.administratorView` |
| CA5 | PASSOU | `GettingStartedIT.access` (403, 401, 404, sem auditoria) |
| CA6 | PASSOU | `GettingStartedCard.test`, testes das duas telas de Início (ordem, links, sem cartão com tudo feito) |
| CA7 | PASSOU | `AdministratorHomePage.test` (erro e nova tentativa); e2e a 360 px e axe claro e escuro |
| CA8 | PASSOU | `PlatformOrganizationDetailIT.gettingStarted`, `PlatformOrganizationPage.test`, `PlatformIsolationIT` (ficha por HTTP e perfis) |
| CA9 | PASSOU | e2e "@critical Organização nova do cadastro até cobrar o primeiro aluno" |

Comandos (todos saída 0, salvo o indicado):

- `mvnw test`: passa.
- `mvnw verify -Dit.test=GettingStartedIT,PlatformOrganization*IT`: 25 testes, 0 falhas.
- `mvnw verify -Dit.test=PlatformIsolationIT,PlatformActions*IT`: 11 testes, 0 falhas.
- `lint`, `typecheck`, `build`: passam. `test:estrutura`: 1011 passam.
- `vitest run src/features/home src/features/platform src/mocks/getting-started.msw.test.ts`: 166 passam.
- `e2e:full` de `primeiros-passos`, `inicio-coordenador`, `inicio-administrador`, `plataforma`: 14 passam.
- `test:visual:docker -g "inicio-administrador|inicio [0-9]|assinatura-faixa|gestao-faixa|plataforma-organizacao" --workers=2`, sem atualizar: 44 passam.
- `vitest related` com as páginas e os mocks, e depois os 96 testes que renderizam `<App>`: puxam quase a suíte inteira e não terminaram no tempo (interrompidos, sem resultado). Ficam para o CI, como manda o AGENTS.md para arquivo compartilhado.

Segue o padrão de rotas e telas: `test:estrutura` verde; Início na moldura em `primeiros-passos.spec.ts`, ficha em `plataforma.spec.ts`. R1 a R15: sem violação. Referências conferidas por imagem (Início do Coordenador e do Administrador, ficha 1440 e 390, janela da ficha 390): a mudança é o cartão novo. Arquivos contáveis: 22.

Achados obrigatórios: nenhum.

Sugestões:

1. `GettingStartedCard.tsx`: o esqueleto de carregamento aparece e some nas organizações com tudo feito; dá para devolver `null` enquanto carrega.
2. Falta a linha "Tempos:" abaixo de "Origem" (AGENTS.md); preencher na entrega. Verificar: ~40 min (regressão ~36 min).

Resultado: `OK`.

### Rodada 2 — OK — fce5d481d9908b54ee37e02ff7bebf0e20b07cd7

Confere a correção da entrega (job `frontend` do PR #1160). Desde a rodada 1, fora deste arquivo, muda só uma linha de `features/students/BirthdaysCard.test.tsx` (resposta de `GET /home/getting-started` sem passos); código do produto, contrato e referências são os mesmos.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | mantidos da rodada 1; os testes que os exercitam foram rodados de novo e passam |
| Falha do CI (`BirthdaysCard.test`, CA7 daquela tela) | corrigida | `vitest run` do arquivo passa junto dos testes do item; a asserção do teste não foi afrouxada |

Comandos (todos saída 0):

- `mvnw test`: 247 testes, 0 falhas.
- `mvnw verify -Dit.test=GettingStartedIT,PlatformOrganization*IT,PlatformIsolationIT,PlatformActions*IT`: 36 testes, 0 falhas.
- `lint`, `typecheck`, `build`; `test:estrutura`: 1011 passam.
- `vitest run` de `BirthdaysCard.test.tsx`, `features/home`, `features/platform` e `getting-started.msw.test.ts`: 171 passam.
- `e2e:full` de `primeiros-passos`, `inicio-coordenador`, `inicio-administrador`, `plataforma`: 14 passam.
- `test:visual:docker -g "inicio-administrador|inicio [0-9]|assinatura-faixa|gestao-faixa|plataforma-organizacao" --workers=2`, sem atualizar: 44 passam.

A suíte inteira do front e a cobertura (`test:cov`) ficam para o CI.

Achados obrigatórios: nenhum. Sugestões: nenhuma nova (a 1 da rodada 1 segue; a 2 foi atendida).

Resultado: `OK`.

## Entrega

O Início do Coordenador e o do Administrador ganham o cartão "Primeiros passos" ("x de y", passos calculados dos dados atuais, atalho em cada pendente; some com tudo feito). A ficha da organização no painel mostra o mesmo progresso, sem atalhos. Rota nova `GET /home/getting-started`; a ficha ganha `gettingStarted`; sem migração.

Verificação: rodada 1 `OK` (CA1 a CA9). `mvnw test`, os `*IT` do item, `lint`, `typecheck`, `build`, `test:estrutura`, o e2e das telas e 44 casos visuais passaram local. O `vitest related` das páginas e mocks não terminou no tempo (puxa quase a suíte inteira) e fica para o CI.

Decisões do agente (comentário na issue, etiqueta `decidido pelo agente`): progresso calculado, sem dispensar; passos do assistente mais "sem Administrador"; o Administrador vê só o que resolve; cartão logo depois de "Precisa de atenção"; bloco na ficha do painel; não depende da #149.

Referências visuais regeradas (cartão novo): 1440 de `inicio`, `inicio-administrador` e `assinatura-faixa-*`; 1440 e 390 de `plataforma-organizacao` e `plataforma-organizacao-acoes`.

Limitação: o esqueleto de carregamento do cartão aparece e some nas organizações com tudo feito.

Closes #150

CI do PR #1160 (commit 00c15d10): job `frontend` falhou (1 teste de 4722), causa do próprio item (`produto`). `src/features/students/BirthdaysCard.test.tsx`, "CA7: sem aniversariante não há nada; erro mostra Tentar de novo sem derrubar a tela" (linha 80): `Found multiple elements with the role "button" and name /^Tentar de Novo$/i`. Causa provável: o `setup` desse teste não responde `GET /home/getting-started`, e o cartão "Primeiros passos" mostra um segundo "Tentar de Novo".
CI pegou o que o local não pegou: teste de `BirthdaysCard` que renderiza o Início (o `vitest related` das páginas não terminou no tempo).

Correção (rodada 1, causa `produto`): o teste passou a responder `GET /home/getting-started` sem passos; a verificação rodada 2 deu `OK`. Código do produto e referências não mudaram.
