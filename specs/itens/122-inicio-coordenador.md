# 122 — RF-INI-01 · Início do Coordenador

Origem: issue #122 (Sprint 10.5 · Identidade visual; trazida da Sprint 13 em 20/11/2026, decisões 34 e 36 de `docs/auditoria/decisoes-canvas.md`; RF-INI-01 e RN-INI-01 a 03 em `docs/especificacao/15-inicio-atencao-e-busca.md`; RNF-57 e RNF-58 em `docs/especificacao/00-visao-geral.md`). Branch: `item/122-inicio-coordenador`.
Tempos: especificar 4 · construir 24 (2 rodadas) · verificar 48 (regressão 36; 2 rodadas) · entregar 1 (2 rodadas)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Trocar o "Bem-vindo ao ctcore" do Início da gestão, para o Coordenador, por um resumo curto da organização com o que já existe: alunos ativos, dinheiro do mês (recebido, a receber, em atraso) e pendências por unidade (comprovantes em conferência e pedidos do portal), cada número com atalho para a tela que resolve. Os números seguem a unidade escolhida no topo (RNF-58); em "Todas as unidades", somados e com a parte de cada unidade. Os dados vêm de uma rota de leitura nova, só do Coordenador.

Fora do escopo (RNF-57, alteração de 28/11/2026 na issue): a lista "Precisa de atenção" (Sprint 13), a situação da assinatura (#128 a #131), o checklist "Primeiros passos" (#150), as aulas experimentais (Sprint 18), as colunas "Bloqueios em 5 dias" (Sprint 12) e "Autocadastros" (#160) das pendências, o botão "Relatório consolidado" (Relatórios ainda desligado) e o "pico do ciclo" (assinatura). O resumo diário por e-mail (RN-NOT-01, "Encaixe herdado da Sprint 09") volta com o "Precisa de atenção" (D6). O Início do Administrador e o do Professor ficam como estão (#123, #124). Notas de versão: não há arquivo de Novidades ainda (RF-AJU-04), D7.

## 2. Requisitos

- R1: Para o vínculo de Coordenador, o Início da gestão (`/`) mostra o resumo da organização no lugar do texto de boas-vindas; Administrador e Professor continuam vendo o Início de hoje.
- R2: O resumo mostra "Alunos ativos": alunos distintos com ao menos uma modalidade ativa nas unidades do alcance; em "Todas as unidades", também o número de cada unidade (D2).
- R3: O resumo mostra o dinheiro do mês corrente, no fuso de cada unidade: Recebido (pagamentos confirmados no mês), A receber (cobranças em aberto, sem atraso, vencendo até o fim do mês) e Em atraso (valor e quantidade de cobranças em atraso), com valores em centavos na API e em reais na tela; em "Todas as unidades", o Recebido também por unidade (D3).
- R4: O resumo mostra "Pendências por unidade": uma linha por unidade com Comprovantes (cobranças em conferência), Pedidos (pedidos do portal abertos) e Total; em "Todas as unidades", uma linha final com a soma. Cada número maior que zero é um atalho que escolhe a unidade da linha no topo e abre a tela que resolve (Comprovantes → `/cobrancas/conferencia`; Pedidos → `/pedidos`); "Em atraso" abre `/cobrancas/atrasados` (D4).
- R5: Com uma unidade escolhida no topo, todos os números são só dessa unidade e as divisões por unidade não aparecem (RNF-58).
- R6: Nada que depende de sprint futura aparece no Início: nenhum cartão de assinatura, "Primeiros passos", "Precisa de atenção", experimentais, "Relatório consolidado", "Bloqueios em 5 dias" ou "Autocadastros", e nenhum "Em breve" (RNF-57).
- R7: A rota de leitura responde só ao Coordenador da organização do vínculo; Administrador, Professor e portal recebem 403, sem sessão 401, e unidade de outra organização ou inexistente no filtro recebe 404. Os números nunca incluem dados de outra organização (filtro no código e RLS).
- R8: A tela tem os quatro estados (carregando, vazio quando a organização não tem unidade ativa, erro com "Tentar de novo", sem permissão), funciona a partir de 360 px sem rolagem horizontal da página, passa no axe nos dois temas e tem os textos em `pt-BR.json`.
- R9: A rota está no OpenAPI e o handler MSW bate com ele.

## 3. Critérios de aceite

- CA1 (R1): dado um Coordenador logado, quando abre `/`, então vê o título "Olá, <primeiro nome>", a data do dia e os cartões do resumo, sem "Bem-vindo ao ctcore"; dado um Administrador ou um Professor, quando abre `/`, então vê o Início de hoje (boas-vindas e aniversariantes), sem chamada à rota nova.
- CA2 (R2): dada uma organização com as unidades A (3 alunos ativos) e B (2 alunos ativos, um deles também ativo em A) e um aluno sem modalidade ativa, quando o Coordenador lê o resumo em "Todas", então `activeStudents` é 4 e as unidades trazem 3 e 2.
- CA3 (R3): dadas, no mês corrente no fuso da unidade (relógio fixo), uma cobrança paga no mês, uma paga no mês anterior, uma em aberto vencendo no mês sem atraso, uma em aberto vencendo no mês seguinte, uma em atraso e uma cancelada, quando o Coordenador lê o resumo, então `receivedCents` soma só a paga no mês, `receivableCents` só a do mês sem atraso, `overdueCents`/`overdueCount` só a em atraso, e a cancelada e a do mês seguinte não somam.
- CA4 (R4): dadas na unidade A 2 cobranças em conferência e 1 pedido do portal aberto (mais 1 pedido aprovado), quando o Coordenador lê o resumo, então a unidade A traz `pendingProofs` 2 e `openRequests` 1, e a linha "Todas as unidades" da tela soma as unidades.
- CA5 (R4): dado o Início em "Todas as unidades", quando o Coordenador clica no número de Comprovantes da unidade A, então a unidade A fica escolhida no topo e abre `/cobrancas/conferencia` dentro da moldura; o mesmo para Pedidos (`/pedidos`); e clicar em "Em atraso" abre `/cobrancas/atrasados`. Número zero não é link.
- CA6 (R5): dada a unidade A escolhida no topo, quando o Início carrega, então a chamada leva `unitId=A`, os números são só de A, e a divisão por unidade dos cartões e a linha "Todas as unidades" não aparecem.
- CA7 (R6): dado o Início do Coordenador, então não aparecem os textos "Assinatura", "Primeiros passos", "Precisa de atenção", "Relatório consolidado", "Bloqueios", "Autocadastros" nem "Em breve".
- CA8 (R7): dado um Administrador, um Professor ou um aluno logado, quando chama `GET /api/v1/home/coordinator`, então recebe 403; sem sessão, 401; dado o Coordenador da organização 1 com `unitId` de uma unidade da organização 2 (ou inexistente), então 404; e o Coordenador da organização 1 não vê nos números cobranças, alunos ou pedidos da organização 2 (dados nas duas, com a RLS conferida).
- CA9 (R8): dado o MSW com a rota demorando, então aparece o carregando; com 500, o erro com "Tentar de novo", que refaz a chamada; com a organização sem unidade ativa, o vazio; com 403, o sem permissão; e o axe não acha violação nos dois temas.
- CA10 (R8): dado o Início do Coordenador a 360 px e a 1440 px, então a página não rola na horizontal (a tabela de pendências rola dentro do cartão, se precisar).
- CA11 (R9): dado o contrato, então `OpenApiContractTest` e `ContractRoutesTest` passam com a rota nova e o teste MSW confere a forma da resposta e os códigos declarados.
- CA12 (R1, R8): o Início do Coordenador abre dentro da moldura da gestão (e2e) e segue o padrão de rotas e telas (`shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes); a referência visual `inicio` é regerada com o novo conteúdo.

## 4. Plano técnico

- Dados: não muda. Sem tabela, migração nem seed: a rota só lê `unit`, `enrollment_modality`, `charge`, `payment`, `portal_request` (RN-INI-01: o Início não tem dados próprios).
- API: rota nova `GET /api/v1/home/coordinator?unitId=<uuid opcional>` (só leitura, sem auditoria).
  - Resposta `CoordinatorHome`: `{ activeStudents, receivedCents, receivableCents, overdueCents, overdueCount, units: [{ id, name, activeStudents, receivedCents, pendingProofs, openRequests }] }`. `units` traz as unidades ativas do alcance em ordem de nome (só a do filtro quando há `unitId`); os totais de topo já vêm somados (`activeStudents` por aluno distinto).
  - Permissão: `ALL_UNITS_CONSOLIDATED` diferente de `NONE` (só Coordenador na `PermissionTable`); senão 403 (`AccessDeniedException`, como em `UnitScope.reachable`). `unitId` que não é unidade ativa da organização do vínculo: 404.
  - Regras de cálculo, reaproveitando `Charges.SITUATION`, `Charges.PAID_MONTH`, `Charges.FROM`/`today(u)` (fuso da unidade, relógio injetado pelo `now` já usado em `Charges`): Recebido = soma de `p.amount_cents` com `PAID_MONTH`; A receber = soma de `c.amount_cents` com situação `PENDING`, `DUE_TODAY` ou `IN_REVIEW` e `due_on` até o último dia do mês corrente da unidade; Em atraso = soma e contagem com situação `OVERDUE`; Comprovantes = `c.status = 'IN_REVIEW'` (o mesmo de `UnitDeactivationBlockers.pendingProofs`); Pedidos = `portal_request.status = 'OPEN'`; Alunos ativos = `count(distinct student_id)` de `enrollment_modality` com `status = 'ACTIVE'` (o mesmo de `UnitDeactivationBlockers.activeStudents`).
- Back-end:
  - A criar `backend/src/main/java/br/com/ctcore/home/CoordinatorHome.java` (`@Service`): `View read(AccountPrincipal who, UUID unitId)`; checa a permissão, lista as unidades ativas por `UnitScope.reachable(who)` e faz as somas por unidade em poucas consultas agrupadas por `unit_id` dentro de `OrganizationTransactions.execute` (filtro `organization_id = :org` explícito, além da RLS). Se `Charges.SITUATION`/`PAID_MONTH`/`FROM` não forem acessíveis do pacote novo (hoje são `static final` de pacote em `billing`), deixá-los `public` ou pôr a classe em `billing` (D5).
  - A criar `backend/src/main/java/br/com/ctcore/home/HomeController.java`: `@GetMapping("/api/v1/home/coordinator")`.
  - `docs/openapi.yaml`: path `/home/coordinator` (parâmetro `unitId`, respostas 200, 401, 403, 404) e schemas `CoordinatorHome`, `CoordinatorHomeUnit`.
- Interface:
  - `frontend/src/App.tsx`, função `Home`: para `role === "COORDINATOR"`, renderiza `<CoordinatorHomePage />` no lugar de `<Welcome />`; Administrador e Professor ficam como hoje. Nenhuma rota nova em `routes.ts` (é a rota `home`, `/`).
  - A criar `frontend/src/features/home/CoordinatorHomePage.tsx`: `PageHeader` com título `home.coordinator.greeting` ("Olá, {{name}}", primeiro nome da sessão) e subtítulo da data do dia (formatação de `PortalHomePage`, com `now` injetável para o teste); consulta `api("/home/coordinator" + (unitId ? "?unitId=" : ""))` com `useSelectedUnit()`, refeita ao trocar a unidade; cartões `Stat` (Alunos ativos, Recebido, A receber, Em atraso; a nota do `Stat` traz a divisão por unidade em "Todas" e "N cobranças" no atraso, com link para `hrefOf("overdue")`); `Section` "Pendências por unidade" com `DataTable` (Unidade, Comprovantes, Pedidos, Total; linha "Todas as unidades" só em "Todas"), cada número maior que zero um botão-link que chama `useUnitScope().select(id)` e navega com `useNavigate` para `hrefOf("paymentProofs")` ou `hrefOf("requests")`; quatro estados com `LoadingState`, `ErrorState`, `EmptyState`, `ForbiddenState` de `@/components/states`. Valores por `formatCurrency`. Sem classe de cor ou espaçamento passada a componente base (`baseComponentClasses.test.ts`).
  - `frontend/src/i18n/pt-BR.json`: chaves `home.coordinator.*` (saudação, rótulos dos cartões, "{{count}} cobranças", divisão por unidade, título e colunas das pendências, "Todas as unidades", vazio).
  - `frontend/src/mocks/handlers.ts`: handler `GET /api/v1/home/coordinator` com números fictícios fixos por unidade ativa do MSW (Unidade Centro e as demais ativas), filtrados por `unitId` (404 fora da lista); Administrador, Professor e portal 403.
  - `frontend/visual/casos.ts`: o caso `inicio` (perfil `ana`, Coordenador) já existe e passa a mostrar o resumo; regerar só ele.
- Telas que este item pode mudar: Início da gestão do Coordenador (`/`, caso visual `inicio`). Nenhuma outra: o Início do Administrador e do Professor (`inicio-professor`) e a moldura não mudam.
- Segurança: barreira no servidor (`ALL_UNITS_CONSOLIDATED` e `unitId` conferido contra a organização do vínculo); filtro por `organization_id` em toda consulta e RLS. Resposta sem dado pessoal (só contagens, somas e nomes de unidade). Sem escrita, sem auditoria.
- Arquivos contáveis (só medir): `CoordinatorHome.java`, `HomeController.java`, `CoordinatorHomeIT.java` (a criar); `Charges.java` (visibilidade, se preciso); `docs/openapi.yaml`; `App.tsx`, `CoordinatorHomePage.tsx`, `CoordinatorHomePage.test.tsx`, `coordinator-home.msw.test.ts`, `e2e/inicio-coordenador.spec.ts` (a criar), `pt-BR.json`, `handlers.ts`, `visual/casos.ts` (sem mudança esperada). Cerca de 12 arquivos: três etapas (seção 5).
- Reuso: `UnitScope.reachable`, `PermissionTable`/`Permissions`, `OrganizationTransactions`, expressões de `Charges`; `UnitBase` e o padrão de `SettingsOverviewIT` (servidor real, `truncateCascade`); no front `useSelectedUnit`/`useUnitScope`, `Stat`, `Section`, `DataTable`, `PageHeader`, estados de `@/components/states`, `formatCurrency`, `hrefOf`, `api`/`ApiError`.
- Riscos: (1) a referência `inicio` muda (é a tela do item); o caso `inicio-professor` e as molduras não podem mudar; (2) fuso: "mês corrente" e "até o fim do mês" calculados por unidade no SQL; o IT usa `Clock` fixo, nunca `LocalDate.now()`; (3) comentário com "#122" no front quebra teste: escrever "issue 122"; (4) `ContractRoutesTest` reprova a rota fora do contrato; (5) o atalho troca a unidade escolhida no topo: se o teste mostrar que a tela de destino lê a unidade antes da troca, navegar depois do `select` (mesma renderização) e conferir no e2e.

## 5. Tarefas

Etapa 1: servidor, contrato e MSW.

- [x] T1: Criar `CoordinatorHome.java` e `HomeController.java` (`GET /api/v1/home/coordinator`), com o contrato em `docs/openapi.yaml`; `CoordinatorHomeIT` (servidor real, `truncateCascade`, `Clock` fixo) com os casos de alunos distintos, dinheiro do mês (paga no mês e no anterior, aberta no mês e no seguinte, atrasada, cancelada), comprovantes e pedidos por unidade, filtro `unitId`, 404 de unidade de outra organização, duas organizações (filtro e RLS) e 401/403 por perfil — cobre CA2, CA3, CA4, CA6 (servidor), CA8, CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=CoordinatorHomeIT -Djacoco.skip=true && ./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: Handler MSW de `GET /api/v1/home/coordinator` (Coordenador com e sem `unitId`, 404, 403 para os demais) e `frontend/src/mocks/coordinator-home.msw.test.ts` conferindo a forma e os códigos contra o contrato — cobre CA11 (MSW) — prova: `cd frontend && npx vitest run src/mocks/coordinator-home.msw.test.ts`

Etapa 2: tela.

- [x] T3: `CoordinatorHomePage.tsx`, troca no `Home` do `App.tsx` e textos em `pt-BR.json`; `CoordinatorHomePage.test.tsx` com MSW e `vi.setSystemTime`: Coordenador em "Todas" (cartões, divisão por unidade, pendências com linha somada, número zero sem link), com unidade escolhida (`unitId` na chamada, sem divisão nem linha somada), clique no atalho chama `select` e navega, ausência dos textos de sprint futura, Administrador sem a rota nova, carregando, 500 com "Tentar de novo", vazio, 403, e axe nos dois temas — cobre CA1, CA4 (tela), CA5 (unidade), CA6, CA7, CA9 — prova: `cd frontend && npx vitest run src/features/home src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts src/i18n`

Etapa 3: ponta a ponta e visual.

- [x] T4: E2e `frontend/e2e/inicio-coordenador.spec.ts`: o Coordenador abre `/` dentro da moldura e vê o resumo; o clique em Comprovantes de uma unidade escolhe a unidade no topo e abre `/cobrancas/conferencia`; "Em atraso" abre `/cobrancas/atrasados`; a 360 px e a 1440 px a página não rola na horizontal — cobre CA5, CA10, CA12 — prova: `cd frontend && npm run e2e -- e2e/inicio-coordenador.spec.ts`
- [x] T5: Visual: regerar só o caso `inicio` (Coordenador) com `npm run test:visual:docker -- --update-snapshots -g "inicio$"` (conferir que o filtro não pega `inicio-professor` nem os do portal; se pegar, usar o padrão exato do nome) e registrar no arquivo do item a referência regerada — cobre CA12 (visual) — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "inicio$"`

## 6. Decisões

- D1: A rota é `GET /api/v1/home/coordinator`, só leitura, com permissão `ALL_UNITS_CONSOLIDATED` (a "visão consolidada", só do Coordenador na `PermissionTable`). Motivo: RF-INI-01 é só do Coordenador, e o Administrador terá o Início dele na #123, com números diferentes (experimentais, aulas de hoje). Alternativa: rota única `/home` por perfil (misturaria dois itens).
- D2: "Alunos ativos" é aluno com ao menos uma modalidade ativa (`enrollment_modality.status = 'ACTIVE'`), contado uma vez no total mesmo que esteja em duas unidades; por unidade, conta em cada uma. Motivo: é a mesma conta da lista de Unidades (RF-ORG-02). Alternativa: somar as unidades (contaria o mesmo aluno duas vezes).
- D3 (muda o comportamento): "A receber" soma as cobranças em aberto sem atraso (pendente, vence hoje e em conferência) que vencem até o último dia do mês corrente da unidade; "Em atraso" soma todas as em atraso, de qualquer mês, com a quantidade; "Recebido" soma o valor pago dos pagamentos confirmados no mês (o mesmo "Pagas no mês" de Cobranças). Motivo: é o que o canvas mostra ("vence até 31/10", "17 cobranças") com as situações que já existem. Alternativa: "A receber" de qualquer vencimento futuro (incluiria meses que ainda não importam).
- D4 (muda o comportamento): as pendências por unidade têm só Comprovantes e Pedidos, as duas que já existem; "Bloqueios em 5 dias" (Sprint 12, #109) e "Autocadastros" (#160) entram com os itens deles (RNF-57). O "Abrir" do canvas, que levava ao "Início da unidade, já filtrado", vira o atalho em cada número: escolhe a unidade da linha no topo e abre a tela que resolve. Motivo: "número com atalho" da RF-INI-01, e o Início da unidade com "Precisa de atenção" ainda não existe. Alternativa: "Abrir" que só troca a unidade e fica no Início (não leva a quem resolve).
- D5: O serviço fica num pacote novo `home` (o Início lê vários módulos, RN-INI-01) e reaproveita as expressões de situação de `Charges`, que passam a ser públicas se preciso, para os números baterem com Cobranças. Alternativa: copiar as expressões (dois lugares para a mesma regra).
- D6: O resumo diário por e-mail (RN-NOT-01, "Encaixe herdado da Sprint 09" no "Pronto quando") não entra: o conteúdo dele é o "Precisa de atenção", que a alteração do dono de 28/11/2026 tirou deste item, e a própria RN-NOT-01 diz que ele volta com o "Precisa de atenção". Recomendado: a entrega comenta na #119 (Sprint 13, "Precisa de atenção") levando esse encaixe, para não ficar sem dono. Alternativa: fazer o e-mail agora com conteúdo vazio (contrariaria a RNF-57).
- D7: "Notas de versão atualizadas" não se aplica: Novidades (RF-AJU-04) e o arquivo versionado dela ainda não existem; o PR descreve a mudança. Alternativa: criar o arquivo agora (seria fazer parte da RF-AJU-04 fora do item).
- D8: O título é "Olá, <primeiro nome>" e o subtítulo a data do dia, como no Início do portal, em vez de "Bom dia" do canvas (que depende da hora) e sem o nome da unidade (RNF-45). Alternativa: saudação por hora (mais um relógio na tela sem ganho de ação).
- D9: A tela não nasce de um modelo de Lista/Ficha/Formulário (é um resumo); usa `PageHeader`, `Stat`, `Section` e `DataTable` da vitrine, sem variante nova. Se a verificação pedir outro arranjo, o ajuste é só de casca.
- Suposição: a lista de unidades do resumo são as ativas que o `UnitScope.reachable` devolve (as mesmas do seletor do topo); se o dono quiser a desativada com números, muda só o filtro.
- Suposição: "Pedidos" conta todos os pedidos do portal abertos (troca de turma, nova modalidade, troca de plano e encerramento), como a tela Pedidos. Se for só um tipo, muda só a consulta.

## Construção

- T1 — arquivos: `backend/src/main/java/br/com/ctcore/home/CoordinatorHome.java`, `home/HomeController.java` (novos), `billing/Charges.java` (`SITUATION`, `PAID_MONTH` e `FROM` públicos, D5), `docs/openapi.yaml` (path `/home/coordinator`, schemas `CoordinatorHome` e `CoordinatorHomeUnit`), `backend/src/test/java/br/com/ctcore/home/CoordinatorHomeIT.java` (6 casos: alunos distintos, dinheiro do mês com fuso e relógio fixo, pendências, filtro `unitId` e 404, duas organizações com RLS conferida, 401/403 por perfil e sem auditoria) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=CoordinatorHomeIT -Djacoco.skip=true` → 6 de 6 passaram; `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 4 + 3 passaram.
- T2 — arquivos: `frontend/src/mocks/handlers.ts` (handler `GET /home/coordinator`: números fixos para Centro e Norte, unidade criada no simulado zerada, 404 fora das ativas, 403 fora do Coordenador), `frontend/src/mocks/coordinator-home.msw.test.ts` (novo) — prova: `npx vitest run src/mocks/coordinator-home.msw.test.ts` → 5 de 5 passaram.
- T3 — arquivos: `frontend/src/features/home/CoordinatorHomePage.tsx` e `CoordinatorHomePage.test.tsx` (novos, 13 casos), `frontend/src/App.tsx` (Coordenador vê o resumo; Administrador e Professor como antes), `frontend/src/i18n/pt-BR.json` (`home.coordinator.*`) — prova: `npx vitest run src/features/home src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts src/i18n src/mocks/coordinator-home.msw.test.ts` → 8 arquivos, 299 testes passaram; `npx vitest run src/features/telasCanvas src/components/tokens.test.ts` → passaram; `npm run lint` → ok; `npm run typecheck` → ok.
- T4 — arquivos: `frontend/e2e/inicio-coordenador.spec.ts` (novo: um `@critical` com moldura, atalho de Comprovantes que escolhe a Unidade Norte no topo e "23 cobranças" que abre os atrasados; dois de largura, 360 e 1440 px, sem rolagem lateral) — prova: `npm run e2e -- e2e/inicio-coordenador.spec.ts` → 1 passou (só `@critical`); `npx playwright test e2e/inicio-coordenador.spec.ts` → 3 de 3 passaram.
- T5 — referência regerada com `npm run test:visual:docker -- --update-snapshots -g "inicio (390|1440)" --workers=2` → 4 casos passaram (`inicio 1440 claro/escuro`, `inicio 390 claro/escuro`); `inicio-professor` e `portal-inicio-*` ficaram de fora. Imagem conferida: saudação, data, quatro cartões e a tabela de pendências com a linha "Todas as unidades".

Testes do item: os das provas acima, todos verdes. Os testes de e2e e unitários que esperavam "Bem-vindo ao ctcore" depois do login do Coordenador também rodaram: `npx playwright test <30 specs alterados>` → 99 passaram; `npx vitest run src/features/auth src/features/permissions/ManagementShell.test.tsx` → 173 passaram. A regressão reduzida (`mvnw test`, `npm test` inteiro, `build`) fica para a verificação, como manda o AGENTS.md.
Desvios:
- O plano não previa que o Início do Coordenador era o ponto de chegada de muitos testes: 122 conferências de "Bem-vindo ao ctcore" em 45 arquivos. Depois do login como Coordenador (ana, duas, coord), passaram a esperar "Olá, Ana" (71 linhas em 29 specs de e2e e `visual/css.visual.ts`, mais 5 de `configuracao-unidade`, `faixas-etarias`, `modalidades` e `organizacao`). Nos ajudantes de login que recebem qualquer e-mail (`configuracoes-visao-geral`, `menu-lateral`), nos unitários de login, convite, senha, duas etapas e moldura (`InvitePage`, `LoginPage`, `ResetPasswordPage`, `TwoFactorLogin`, `ManagementShell`) e na espera de `visual/telas.visual.ts:733`, passou a valer `/Bem-vindo ao ctcore|^Olá/`, o mesmo padrão que `minha-conta.spec.ts` e `telas.visual.ts:27` já usavam. Só a espera de chegada muda: nenhum teste foi enfraquecido no que ele prova.
- Filtro do visual: `-g "inicio$"` não pega nada, porque o título do caso é `inicio <largura> <tema>`; usei `-g "inicio (390|1440)"`, que pega só o caso `inicio`.
- Nomes acessíveis dos atalhos: "Comprovantes da <unidade>: <n>" e "Pedidos da <unidade>: <n>", para o leitor de tela dizer o que o número abre.
- "A receber" leva a nota fixa "vence até o fim do mês", e "Em atraso" leva "N cobranças" como link (ou "nenhuma cobrança" sem link quando é zero), conforme D3 e CA5.
- O IT segue o padrão de `SettingsOverviewIT` e `ChargesIT` (MockMvc e serviço com `Clock` fixo), sem servidor de porta aleatória; a limpeza é `truncateCascade` de `organization` e `account`.
Referências visuais: `frontend/visual/referencias/inicio-1440-claro.png`, `inicio-1440-escuro.png`, `inicio-390-claro.png`, `inicio-390-escuro.png` (tela do item, mudança pedida).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 2026-12-07, estado 1c571880b30b745eb77beba23ca64c1e606425b7

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `CoordinatorHomePage.test.tsx` e `App`; `npm test` 3454 passaram; e2e abre `/` na moldura |
| CA2, CA3, CA4, CA6 (servidor), CA8 | PASSOU | `CoordinatorHomeIT` 6 de 6 (alunos distintos, dinheiro do mês com relógio fixo, pendências, `unitId`/404, duas organizações com RLS, 401/403) |
| CA5, CA10, CA12 | PASSOU | `playwright e2e/inicio-coordenador.spec.ts` 3 de 3 (atalho escolhe unidade, atrasados, 360 e 1440 px); `shell`, `noInternalAnchors`, `routePattern` dentro do `npm test` |
| CA6 (tela), CA7, CA9 | PASSOU | testes de `CoordinatorHomePage.test.tsx` (carregando, 500, vazio, 403, axe nos dois temas, textos ausentes) |
| CA11 | PASSOU | `OpenApiContractTest`, `ContractRoutesTest` dentro de `mvnw test` (BUILD SUCCESS); `coordinator-home.msw.test.ts` verde |
| Visual `inicio` | PASSOU | `test:visual:docker -g "inicio (390|1440)" --workers=2`: 4 de 4 sem `--update-snapshots` |

Comandos: `mvnw test` OK; IT `CoordinatorHomeIT` 6/6 (1ª tentativa falhou só por Docker fora do ar, repetida com Docker ativo: passou); `npm run lint`, `typecheck`, `build` OK; `npm test` 3454 passaram; e2e do spec 3/3; visual 4/4.
Instáveis: nenhum.
Achados:
- sugestão, código, `CoordinatorHomePage.tsx` — `LINK` é string de classe local passada a `button`/`Link` nativos; ok hoje, mas vale mover para componente base se `baseComponentClasses` apertar.

### Rodada 2 — OK — 2026-12-07, estado 15b49d52b4ea30f571522f273fa9fe13131731a6

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA12 | mantido da rodada 1 | nenhum arquivo de produto mudou desde o estado 1c571880; o diff é só de 13 specs de e2e (espera `/Bem-vindo ao ctcore\|^Olá/`) e do arquivo do item |
| Achado do CI (convite, recuperar-senha) | PASSOU | `convite` e `recuperar-senha` verdes; `grep` não acha mais espera exata de "Bem-vindo ao ctcore" em `e2e` nem em `visual/*.ts` (resta só a asserção `toHaveCount(0)` do spec novo) |

Comandos: `npm run lint` OK; `npm run typecheck` OK; `npx playwright test <13 specs alterados + inicio-coordenador>` -> 38 passaram, 1 falhou (`moldura-fixa`, "portal: moldura fixa", linha 158); o mesmo teste sozinho, 3 execuções: 3 passaram.
Instáveis: `moldura-fixa.spec.ts` "a 360 px > @critical portal: moldura fixa, /portal/shell lido uma vez..." (1 falha em 4 execuções, só na execução em lote; fluxo do portal, sem relação com o Início do Coordenador; o diff dele é só a espera de chegada).
Achados: nenhum novo. (A sugestão da rodada 1 sobre `LINK` continua.)

## Entrega

- O que muda: Início do Coordenador (RF-INI-01). Endpoint `GET /api/v1/home/coordinator` (com `unitId` opcional) devolve alunos ativos, a receber no mês, em atraso e pendências por unidade, só para o perfil Coordenador; a tela `CoordinatorHomePage` substitui o "Bem-vindo" nessa rota. Administrador e Professor seguem como antes.
- Verificação: rodada 1 `OK` (estado `1c571880`). `CoordinatorHomeIT` 6 de 6; `npm test` 3454 passaram; `npm run lint`, `typecheck` e `build` ok; e2e `inicio-coordenador.spec.ts` 3 de 3; visual `inicio (390|1440)` 4 de 4 sem `--update-snapshots`.
- Decisões: as conferências de "Bem-vindo ao ctcore" dos testes que logam como Coordenador passam a aceitar `^Olá` (ver "Desvios" da Construção). Nenhuma regra de negócio mudou.
- Limitações: o CI é a prova da suíte visual inteira, `verify` completo com Testcontainers e `e2e` inteiro, conforme "Quem roda o quê".
- Base: `origin/dev` sem commits novos desde a verificação; sem regressão nova.

### Correção da entrega
- CI (job `e2e`, PR 853) reprovou `convite.spec.ts` e `recuperar-senha.spec.ts`: depois de criar a senha o Coordenador cai no Início novo ("Olá, ..."), mas os dois ainda esperavam "Bem-vindo ao ctcore". Causa: `produto` (a Construção só trocou parte das esperas). CI pegou o que o local não pegou: esperas de chegada em specs de e2e fora da lista alterada.
- Corrigido em todos os specs de `frontend/e2e` que ainda tinham a espera exata (`area-indisponivel`, `comprovantes`, `configuracao-unidade`, `convite`, `duas-etapas`, `escolha-organizacao`, `menu-permissoes`, `moldura-fixa`, `nova-unidade`, `organizacao`, `portal-pedidos`, `recuperar-senha`, `unidades`): passou a valer `/Bem-vindo ao ctcore|^Olá/`, o mesmo padrão dos demais. Nenhum teste enfraquecido no que prova. Prova: `npx playwright test <13 specs>` -> 36 passaram; `npm run lint` -> ok.
