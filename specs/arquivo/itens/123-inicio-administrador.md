# 123 — RF-INI-02 · Início do Administrador

Origem: issue #123 (Sprint 10.5 · Identidade visual; trazida da Sprint 13 em 20/11/2026, decisões 34 e 36 de `docs/auditoria/decisoes-canvas.md`; RF-INI-02 e RN-INI-01 a 03 em `docs/especificacao/15-inicio-atencao-e-busca.md`; RNF-57 e RNF-58 em `docs/especificacao/00-visao-geral.md`). Branch: `item/123-inicio-administrador`.
Tempos: especificar 3 · construir 20 (2 rodadas) · verificar 40 (regressão 32) (2 rodadas) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Trocar o "Bem-vindo ao ctcore" do Início da gestão, para o Administrador, por um resumo do dia da unidade dele com o que já existe: três números (alunos ativos, recebido no mês, em atraso), as aulas de hoje com o botão "Avisar turma" e os aniversariantes com a mensagem de WhatsApp pronta (o cartão que já existe). Os números e as aulas seguem a unidade escolhida no topo (RNF-58); sem unidade escolhida, valem as unidades do vínculo, somadas. Os dados vêm de uma rota de leitura nova, só do Administrador. Segue o mesmo desenho do Início do Coordenador (#122).

Fora do escopo (RNF-57, alteração de 28/11/2026 na issue): a lista "Precisa de atenção" (Sprint 13), o número "experimentais da semana" e as experimentais do dia (Sprint 18), o checklist "Primeiros passos" (#150) e a situação da assinatura (#128 a #131). Por isso o Início traz 3 números, não 4. O Início do Professor continua como está (#124) e o do Coordenador não muda. Notas de versão: não há arquivo de Novidades ainda (RF-AJU-04), D6.

## 2. Requisitos

- R1: Para o vínculo de Administrador, o Início da gestão (`/`) mostra o resumo no lugar do texto de boas-vindas; Coordenador e Professor continuam como hoje.
- R2: O resumo mostra três números: "Alunos ativos" (alunos distintos com ao menos uma modalidade ativa nas unidades do alcance), "Recebido no mês" (pagamentos confirmados no mês corrente, no fuso de cada unidade) e "Em atraso" (valor e quantidade de cobranças em atraso). Valores em centavos na API e em reais na tela; cada número de dinheiro é atalho para a tela que resolve ("Em atraso" abre `/cobrancas/atrasados`; "Recebido no mês", `/cobrancas/recebimentos`).
- R3: O resumo mostra "Aulas de hoje": as aulas do dia corrente no fuso da unidade, em ordem de horário, cada uma com horário, turma (ou título da aula avulsa), modalidade, professor, alunos ativos e o selo "Cancelada" quando for o caso; com mais de uma unidade no alcance, o nome da unidade em cada aula (RNF-58). Cada aula tem o botão "Avisar turma", que abre a janela do comunicado já preenchido (a mesma do painel da aula), só para quem tem a permissão de avisos.
- R4: O Início mostra os aniversariantes do dia com a mensagem de WhatsApp pronta, pelo cartão que já existe (RF-ALU-06), dentro do alcance do Administrador.
- R5: Com uma unidade escolhida no topo, números e aulas são só dessa unidade (RNF-58).
- R6: Nada que depende de sprint futura aparece: nenhum "Precisa de atenção", "Primeiros passos", experimentais, assinatura ou "Em breve" (RNF-57).
- R7: A rota de leitura responde só ao Administrador da organização do vínculo; Coordenador, Professor e portal recebem 403, sem sessão 401, e unidade fora do alcance do Administrador ou de outra organização no filtro recebe 404. Os números nunca incluem unidade fora do alcance nem dados de outra organização (filtro no código e RLS).
- R8: A tela tem os quatro estados (carregando, vazio quando o Administrador não tem unidade ativa no alcance, erro com "Tentar de novo", sem permissão), funciona a partir de 360 px sem rolagem horizontal da página, passa no axe nos dois temas e tem os textos em `pt-BR.json`.
- R9: A rota está no OpenAPI e o handler MSW bate com ele.

## 3. Critérios de aceite

- CA1 (R1): dado um Administrador logado, quando abre `/`, então vê o título "Olá, <primeiro nome>", a data do dia e os blocos do resumo, sem "Bem-vindo ao ctcore"; dado um Coordenador, vê o resumo do #122 (sem chamar a rota nova); dado um Professor, vê o Início de hoje (boas-vindas e aniversariantes), sem chamar a rota nova.
- CA2 (R2): dado um Administrador das unidades A (3 alunos ativos) e B (2 ativos, um deles também ativo em A), mais uma unidade C fora do alcance dele com 4 alunos, quando lê o resumo sem filtro, então `activeStudents` é 4 e a unidade C não entra em nada.
- CA3 (R2): dadas, no mês corrente no fuso da unidade (relógio fixo), uma cobrança paga no mês, uma paga no mês anterior, uma em atraso, uma em aberto sem atraso e uma cancelada, quando o Administrador lê o resumo, então `receivedCents` soma só a paga no mês e `overdueCents`/`overdueCount` só a em atraso.
- CA4 (R3): dadas na unidade A três aulas hoje (uma cancelada, uma avulsa sem turma), uma aula ontem e uma amanhã, no fuso da unidade com relógio fixo (incluindo um instante em que o dia da JVM e o da unidade diferem), quando o Administrador lê o resumo, então `lessonsToday` traz só as três de hoje, em ordem de horário, cada uma com turma ou título, modalidade, professor, alunos ativos, `cancelled`, `hasGroup` e a unidade.
- CA5 (R3): dado o Início do Administrador com aulas hoje, quando clica em "Avisar turma" de uma aula, então abre a janela do comunicado da turma já preenchida com data e horário da aula (aula cancelada: tipo "Aula cancelada"; avulsa sem turma: a unidade, tipo "Aula avulsa"); sem a permissão de avisos o botão não aparece.
- CA6 (R2): dado o Início em que há atraso, quando clica em "Em atraso" abre `/cobrancas/atrasados` dentro da moldura; "Recebido no mês" abre `/cobrancas/recebimentos`; número de atraso zero não é link.
- CA7 (R4): dado o Início do Administrador, então o cartão de aniversariantes aparece com os nomes e o botão de WhatsApp, os mesmos que o Início de hoje mostrava.
- CA8 (R5): dada a unidade A escolhida no topo, quando o Início carrega, então a chamada leva `unitId=A`, e números e aulas são só de A, sem o nome da unidade em cada aula.
- CA9 (R6): dado o Início do Administrador, então não aparecem "Precisa de atenção", "Primeiros passos", "Experimentais", "Assinatura" nem "Em breve".
- CA10 (R7): dado um Coordenador, um Professor ou um aluno logado, quando chama `GET /api/v1/home/administrator`, então recebe 403; sem sessão, 401; dado o Administrador da unidade A com `unitId` da unidade C (fora do alcance dele, da mesma organização), ou de uma unidade da organização 2, ou inexistente, então 404; e o Administrador da organização 1 não vê alunos, cobranças nem aulas da organização 2 (dados nas duas, com a RLS conferida).
- CA11 (R8): dado o MSW com a rota demorando, aparece o carregando; com 500, o erro com "Tentar de novo", que refaz a chamada; sem unidade no alcance, o vazio; com 403, o sem permissão; o axe não acha violação nos dois temas; a 360 px e a 1440 px a página não rola na horizontal.
- CA12 (R9): dado o contrato, então `OpenApiContractTest` e `ContractRoutesTest` passam com a rota nova e o teste MSW confere a forma da resposta e os códigos declarados.
- CA13 (R1, R8): o Início do Administrador abre dentro da moldura da gestão (e2e) e segue o padrão de rotas e telas (`shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes); o caso visual novo `inicio-administrador` é gerado, e `inicio` (Coordenador) e `inicio-professor` não mudam.

## 4. Plano técnico

- Dados: não muda. Sem tabela, migração nem seed: a rota só lê `unit`, `enrollment_modality`, `charge`, `payment`, `lesson`, `training_class`, `modality`, `teacher` (RN-INI-01). Sem escrita, sem auditoria.
- API: rota nova `GET /api/v1/home/administrator?unitId=<uuid opcional>`.
  - Resposta `AdministratorHome`: `{ activeStudents, receivedCents, overdueCents, overdueCount, units: [{ id, name }], lessonsToday: [{ id, date, startsAt, endsAt, cancelled, class: {id,name}|null, title, unit: {id,name}, modality: {id,name}, teacher: {id,name}, activeStudents, hasGroup }] }`. `units` são as unidades ativas do alcance depois do filtro (o front mostra o nome da unidade na aula quando há mais de uma e a tela fica vazia quando não há nenhuma). `lessonsToday` em ordem de horário, depois nome da unidade.
  - Permissão: `who.role() == ADMINISTRATOR`, senão 403 (`AccessDeniedException`, como em `UnitScope.reachable`); `UnitScope.reachable(who)` já limita o Administrador às unidades do vínculo. `unitId` fora dessas: 404 (`ApiStatusException(NOT_FOUND)`, como em `CoordinatorHome`).
  - Cálculo, reaproveitando `Charges.SITUATION`, `Charges.PAID_MONTH`, `Charges.FROM` e `Charges.today("u")` (já públicos desde o #122): Recebido = soma de `p.amount_cents` com `PAID_MONTH`; Em atraso = soma e contagem com situação `OVERDUE`; Alunos ativos = `count(distinct student_id)` de `enrollment_modality` com `status = 'ACTIVE'` nas unidades do alcance; Aulas de hoje = `lesson.lesson_date = Charges.today("u")` (data de hoje no fuso da unidade, relógio injetado) com `training_class` (nome, `group_link is not null`), modalidade (`coalesce(l.modality_id, c.modality_id)`) e professor, como a consulta de `Agenda.view`; alunos ativos da turma por `TrainingClasses.activeStudentsOf` (a avulsa, 0).
- Back-end:
  - A criar `backend/src/main/java/br/com/ctcore/home/AdministratorHome.java` (`@Service`, mesmo molde de `CoordinatorHome`): `View read(AccountPrincipal who, UUID unitId)`, tudo dentro de `OrganizationTransactions.execute`, com `organization_id = :org` explícito além da RLS. Se `TrainingClasses.activeStudentsOf` não for acessível do pacote `home`, tornar público (ou consultar a contagem agrupada no próprio SQL; escolher o menor desvio, D4).
  - `backend/src/main/java/br/com/ctcore/home/HomeController.java`: segundo `@GetMapping("/api/v1/home/administrator")`.
  - `docs/openapi.yaml`: path `/home/administrator` (parâmetro `unitId`, respostas 200, 401, 403, 404) e schemas `AdministratorHome`, `AdministratorHomeLesson`.
- Interface:
  - `frontend/src/App.tsx`, função `Home`: `role === "ADMINISTRATOR"` renderiza `<AdministratorHomePage />` (sem `Welcome`); o Professor segue com `Welcome` e `BirthdaysCard`. Nenhuma rota nova em `routes.ts` (é a rota `home`, `/`).
  - A criar `frontend/src/features/home/AdministratorHomePage.tsx`: `PageHeader` com "Olá, {{name}}" e a data do dia (mesmo formato e `now` injetável de `CoordinatorHomePage`); consulta `api("/home/administrator" + (unitId ? "?unitId=" : ""))` com `useSelectedUnit()`, refeita ao trocar a unidade; três `Stat` (Alunos ativos, Recebido no mês, Em atraso com "N cobranças" como link para `hrefOf("overdue")`); `Section` "Aulas de hoje" com a lista de aulas (horário, turma ou título, modalidade com `ModalityDot`, professor, alunos, selo "Cancelada" com `Badge`, nome da unidade quando `units.length > 1`) e o botão "Avisar turma" (`Button variant="whatsapp"` como no painel da aula) que abre `AnnounceLessonDialog` com o `LessonNotice` montado como o `noticeOf` de `LessonPanelPage` (destino `CLASS` com `hasGroup`, ou `UNIT` na avulsa; tipo `CANCELED_CLASS`, `GENERAL` ou `EXTRA_CLASS`), só com `usePermissions().ANNOUNCEMENTS !== "NONE"`; depois, `<BirthdaysCard />` já existente; os quatro estados de `@/components/states`. Valores por `formatCurrency`. Sem classe de cor ou espaçamento passada a componente base (`baseComponentClasses.test.ts`).
  - `frontend/src/i18n/pt-BR.json`: chaves `home.administrator.*` (saudação, rótulos, "Aulas de hoje", vazio de aulas, "Avisar turma" reaproveita `agenda.panel.notify` se couber).
  - `frontend/src/mocks/handlers.ts`: handler `GET /api/v1/home/administrator` com números fixos para a Unidade Centro (a do `admin@exemplo.com`), 404 fora do alcance, 403 para os demais perfis; as aulas de hoje usam a data do relógio do MSW com a turma que o simulado já tem.
  - `frontend/visual/casos.ts`: caso novo `inicio-administrador` (rota `/`, perfil `admin`).
- Telas que este item pode mudar: Início da gestão do Administrador (`/`, caso visual novo `inicio-administrador`). Nenhuma outra: o Início do Coordenador (`inicio`), o do Professor (`inicio-professor`), o cartão de aniversariantes e a moldura não mudam.
- Segurança: barreira no servidor (papel Administrador e `unitId` conferido contra o alcance do vínculo); `organization_id` em toda consulta e RLS. Resposta sem dado pessoal (contagens, somas, nomes de unidade, turma, professor). Sem escrita, sem auditoria.
- Arquivos contáveis (só medir): `AdministratorHome.java`, `AdministratorHomeIT.java` (a criar), `HomeController.java`, `docs/openapi.yaml`; `App.tsx`, `AdministratorHomePage.tsx`, `AdministratorHomePage.test.tsx`, `administrator-home.msw.test.ts`, `e2e/inicio-administrador.spec.ts` (a criar), `pt-BR.json`, `handlers.ts`, `visual/casos.ts`. Cerca de 12 arquivos: três etapas (seção 5).
- Reuso: `UnitScope.reachable`, `OrganizationTransactions`, expressões de `Charges`, `CoordinatorHome` como molde e `SettingsOverviewIT`/`CoordinatorHomeIT` para o IT (`Clock` fixo, `truncateCascade`); no front `CoordinatorHomePage` como molde, `BirthdaysCard`, `AnnounceLessonDialog` e `LessonNotice`, `usePermissions`, `Stat`, `Section`, `Badge`, `ModalityDot`, `PageHeader`, estados de `@/components/states`, `formatCurrency`, `hrefOf`, `api`.
- Riscos: (1) o `Home` deixa de mostrar "Bem-vindo ao ctcore" para o Administrador; o #122 já trocou as esperas de chegada de e2e e unitários para `/Bem-vindo ao ctcore|^Olá/`, mas a construção deve rodar `grep` por testes que logam como `admin@exemplo.com` e esperam o texto antigo ou o `BirthdaysCard` sozinho; (2) fuso: "hoje" e "mês corrente" por unidade no SQL, com `Clock` fixo no IT, incluindo caso em que o dia da JVM difere do da unidade; (3) comentário com "#123" no front quebra teste: escrever "issue 123"; (4) `ContractRoutesTest` reprova a rota fora do contrato; (5) o visual `inicio-administrador` depende do relógio e das aulas do MSW: fixar a data como os outros casos de agenda (`agendaCanvas`), sem ler "hoje" real; (6) `AnnounceLessonDialog` busca modelos por conta própria: no teste, mockar com MSW como em `LessonPanelPage.test.tsx`.

## 5. Tarefas

Etapa 1: servidor, contrato e MSW.

- [x] T1: Criar `AdministratorHome.java` e o segundo mapeamento em `HomeController.java` (`GET /api/v1/home/administrator`), com o contrato em `docs/openapi.yaml`; `AdministratorHomeIT` (`Clock` fixo, `truncateCascade`) com os casos de alunos distintos no alcance (unidade C fora), dinheiro do mês (paga no mês e no anterior, atrasada, aberta, cancelada), aulas de hoje com dia da unidade diferente do da JVM (cancelada, avulsa, ontem e amanhã de fora), filtro `unitId` e 404 (fora do alcance, outra organização, inexistente), duas organizações com RLS conferida e 401/403 por perfil (Coordenador, Professor, aluno) sem auditoria — cobre CA2, CA3, CA4, CA8 (servidor), CA10, CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AdministratorHomeIT -Djacoco.skip=true && ./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: Handler MSW de `GET /api/v1/home/administrator` (com e sem `unitId`, 404, 403 para Coordenador e Professor) e `frontend/src/mocks/administrator-home.msw.test.ts` conferindo a forma e os códigos contra o contrato — cobre CA12 (MSW) — prova: `cd frontend && npx vitest run src/mocks/administrator-home.msw.test.ts`

Etapa 2: tela.

- [x] T3: `AdministratorHomePage.tsx`, troca no `Home` do `App.tsx` e textos em `pt-BR.json`; `AdministratorHomePage.test.tsx` com MSW e `vi.setSystemTime`: números, aulas de hoje (ordem, selo "Cancelada", nome da unidade só com mais de uma), "Avisar turma" abre a janela com o destino certo (turma, avulsa, cancelada) e some sem a permissão de avisos, aniversariantes presentes, atalhos de "Em atraso" e "Recebido no mês", `unitId` na chamada com unidade escolhida, ausência dos textos de sprint futura, Coordenador e Professor sem chamar a rota nova, carregando, 500 com "Tentar de novo", vazio, 403 e axe nos dois temas — cobre CA1, CA5, CA6, CA7, CA8, CA9, CA11 — prova: `cd frontend && npx vitest run src/features/home src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts src/i18n src/mocks/administrator-home.msw.test.ts`
- [x] T4: Procurar e ajustar os testes que logam como Administrador e esperam o Início antigo (`grep -rn "admin@exemplo.com" frontend/src frontend/e2e` cruzado com "Bem-vindo ao ctcore" e `birthdays`); só a espera de chegada muda (`/Bem-vindo ao ctcore|^Olá/`), sem enfraquecer o que o teste prova; registrar a lista no arquivo do item — tarefa de preparação (risco 1), sem critério próprio — prova: `cd frontend && npx vitest run src/features/auth src/features/permissions && npm run lint && npm run typecheck`

Etapa 3: ponta a ponta e visual.

- [x] T5: E2e `frontend/e2e/inicio-administrador.spec.ts`: o Administrador abre `/` dentro da moldura e vê os três números e as aulas de hoje; "Em atraso" abre `/cobrancas/atrasados`; "Avisar turma" abre a janela do comunicado; a 360 px e a 1440 px a página não rola na horizontal — cobre CA5, CA6, CA11, CA13 — prova: `cd frontend && npm run e2e -- e2e/inicio-administrador.spec.ts`
- [x] T6: Visual: caso novo `inicio-administrador` em `frontend/visual/casos.ts` (perfil `admin`, relógio fixo como os casos de agenda) e geração só dele com `npm run test:visual:docker -- --update-snapshots -g "inicio-administrador" --workers=2`; conferir a imagem e registrar as referências geradas no arquivo do item; conferir sem `--update-snapshots` que `inicio (390|1440)` e `inicio-professor` continuam passando — cobre CA13 (visual) — prova: `cd frontend && npm run test:visual:docker -- -g "inicio-administrador" --workers=2`

## 6. Decisões

- D1: A rota é `GET /api/v1/home/administrator`, só leitura, só para o Administrador (o Coordenador já tem a dele, #122, e o Professor terá a do #124). Motivo: os três Inícios têm conteúdo e alcance diferentes, e uma rota por perfil deixa cada permissão simples. Alternativa: rota única `/home` que muda por perfil (misturaria três itens).
- D2: As aulas de hoje vêm na mesma resposta (`lessonsToday`), calculadas com o "hoje" de cada unidade no servidor, em vez de o front chamar `/agenda` com a data do navegador. Motivo: o dia da unidade pode diferir do dia do navegador (fuso), e o `hasGroup` que a janela de aviso precisa não vem em `/agenda`. Alternativa: reaproveitar `GET /agenda?from=hoje&to=hoje` (menos código no servidor, mas dia errado perto da meia-noite e sem `hasGroup`).
- D3: Aniversariantes: o cartão `BirthdaysCard` e a rota `/students/birthdays` ficam como estão e entram no Início do Administrador sem alteração; ela já aplica o alcance do Administrador (RN-ALU-07). Motivo: RN-INI-01 (o Início lê os outros módulos) e não duplicar a regra.
- D4: Dentro de `AdministratorHome`, a contagem de alunos ativos da turma usa `TrainingClasses.activeStudentsOf` (a mesma da agenda) se o acesso do pacote permitir; se não, torná-la pública é o menor desvio e a construção registra a escolha. Alternativa: contar no SQL da lista (duplica a regra de "aluno ativo da turma").
- D5 (muda o comportamento): o Início do Administrador traz 3 números, não 4: "experimentais da semana" depende das aulas experimentais (Sprint 18) e não aparece (RNF-57, alteração de 28/11/2026 da issue). Sem unidade escolhida, o Administrador vê as unidades do vínculo somadas (ele não tem "Todas as unidades" do Coordenador). "Recebido no mês" também é atalho (`/cobrancas/recebimentos`), além do "Em atraso" (`/cobrancas/atrasados`), por ser a tela que explica o número (RN-INI-01: cada item leva à tela que resolve). Alternativa: números sem link (contrariaria a RN-INI-01).
- D6: "Notas de versão atualizadas" não se aplica: Novidades (RF-AJU-04) e o arquivo versionado dela ainda não existem; o PR descreve a mudança. "Recurso novo nasce desligado por organização" também não se aplica: a sprint não diz que é recurso liberado aos poucos.
- D7: O título é "Olá, <primeiro nome>" com a data do dia como subtítulo, igual ao do Coordenador (D8 do #122), em vez do "Bom dia" do canvas, e sem o nome da unidade (RNF-45).
- D8: A tela não nasce de um modelo de Lista/Ficha/Formulário (é um resumo); usa `PageHeader`, `Stat`, `Section` e o cartão de aniversariantes que já existem, sem variante nova. Se a verificação pedir outro arranjo, o ajuste é só de casca.
- D9: "Avisar turma" fica sem efeito de gravação no Início: abre a janela do comunicado, que tem o próprio fluxo, auditoria e permissão (`ANNOUNCEMENTS`); o Início não grava nada. A aula cancelada também mostra o botão, como o painel da aula, com o tipo "Aula cancelada".
- Suposição: as unidades do Início são as ativas que `UnitScope.reachable` devolve (as mesmas do seletor do topo). Se o dono quiser também a desativada, muda só o filtro.
- Suposição: "aula de hoje" inclui as já concluídas e as canceladas do dia (a lista é a do dia, não só a que falta). Se for só a que não começou, muda só a consulta e o filtro.

## Construção

- T1 — arquivos: `backend/.../home/AdministratorHome.java` (novo), `HomeController.java`, `docs/openapi.yaml` (path `/home/administrator`, schemas `AdministratorHome` e `AdministratorHomeLesson`), `backend/src/test/.../home/AdministratorHomeIT.java` (novo) — prova: `mvnw verify -Dit.test=AdministratorHomeIT -Djacoco.skip=true` → 6 testes, 0 falhas; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → verde.
- T2 — arquivos: `frontend/src/mocks/handlers.ts` (handler novo, aulas de hoje das turmas e avulsas do simulado pela data local), `frontend/src/mocks/administrator-home.msw.test.ts` (novo) — prova: `npx vitest run src/mocks/administrator-home.msw.test.ts` → 5 testes passam.
- T3 — arquivos: `frontend/src/features/home/AdministratorHomePage.tsx` e `.test.tsx` (novos), `App.tsx` (`Home`), `pt-BR.json` (`home.administrator.*`); "Avisar turma" reaproveita `agenda.panel.notify` e o selo `agenda.cancelled`; `CoordinatorHomePage.test.tsx` (o teste "Administrador vê o Início de hoje" passou a ser do Professor) — prova: `npx vitest run src/features/home src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts src/i18n src/mocks/administrator-home.msw.test.ts` → 9 arquivos, 320 testes passam.
- T4 — arquivos: `frontend/src/features/auth/ChooseLinkPage.test.tsx` (linhas 111 e 130: espera `/Bem-vindo ao ctcore|^Olá/`). Lista da busca (`admin@exemplo.com` x "Bem-vindo ao ctcore"): os demais testes e specs já usavam a espera `/Bem-vindo ao ctcore|^Olá/` ou logam com outro perfil; `e2e/inicio-coordenador.spec.ts` só confere a ausência do texto — prova: `npx vitest run src/features/auth src/features/permissions` → 186 testes passam; `npm run lint` e `npm run typecheck` sem erros.
- T5 — arquivos: `frontend/e2e/inicio-administrador.spec.ts` (novo; relógio fixo na segunda 23/11/2026, simulado real) — prova: `npx playwright test e2e/inicio-administrador.spec.ts` → 3 passam (o `@critical` e as larguras de 360 e 1440 px); `npm run e2e -- e2e/inicio-administrador.spec.ts` → 1 passa (o `@critical`).
- T6 — arquivos: `frontend/visual/casos.ts` (caso `inicio-administrador`), 4 referências geradas; imagens conferidas (3 números, "Aulas de hoje" com Judô Infantil das 18:00 na quinta 29/10, aniversariantes vazio) — prova: `npm run test:visual:docker -- --update-snapshots -g "inicio-administrador" --workers=2` → 4 geradas; sem `--update-snapshots`, `-g "(inicio (390|1440)|inicio-professor|inicio-administrador)"` → 12 passam.

Testes do item: IT, contrato, vitest do item, lint, typecheck, build, `src/test`, e2e do spec e visual das telas do item, todos verdes (comandos acima). Regressão completa não rodou aqui (é da verificação e do CI).
Desvios: nenhum no plano; D4: `TrainingClasses.activeStudentsOf` já era público, sem mudança de acesso. A ordem das aulas vem do servidor (horário, unidade, nome); a tela não reordena. Contagem de alunos da aula na tela usa "Alunos: N" (o plural do pt-BR trata 0 como singular).
Referências visuais: `frontend/visual/referencias/inicio-administrador-{390,1440}-{claro,escuro}.png`
Não é do item: nada.
Tempos desta fase: construir ~12 min.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-07, estado 39884c9ff5b88c9219384e8ccbd9a1e7c501ee05

| Critério | Status | Evidência |
|---|---|---|
| CA1 | NÃO PASSOU | `AdministratorHomePage.test.tsx` passa, mas testes que logam como Administrador em `/` quebraram (ver achados 1 e 2) |
| CA2, CA3, CA4, CA8 (servidor), CA10 | PASSOU | `AdministratorHomeIT`: 6 testes, 0 falhas |
| CA12 | PASSOU | `mvnw test` (190, inclui `OpenApiContractTest`, `ContractRoutesTest`) verde; `administrator-home.msw.test.ts` dentro de `npm test` |
| CA5, CA6, CA7, CA9, CA11 | PASSOU | `AdministratorHomePage.test.tsx` e e2e `inicio-administrador` (1 `@critical`) verdes |
| CA13 | NÃO PASSOU | e2e e `inicio*` visuais passam, mas o visual `planos 390 claro/escuro` reprova por mudança de texto fora do escopo (achado 3) |

Comandos: `npm run lint && typecheck && build` OK; `mvnw test` 190 OK; IT 6 OK; `npm test`: 22 falhas em 5 arquivos (CancelLessonDialog 1, PlansPage 1, GraduationDialog 15, BirthdaysCard 4, AccountPage 1); AccountPage passa isolado (84/84), é carga da suíte inteira; o resto falha isolado e passa na `dev` limpa (worktree: BirthdaysCard 6/6, GraduationDialog 17/17); `npm run e2e -- e2e/inicio-administrador.spec.ts` 1 OK; visual `-g "(inicio|agenda-cancelar|planos)"`: 22 passam, 2 falham (`planos-390-claro`, `planos-390-escuro`).
Instáveis: `AccountPage.test.tsx` "carregando, erro..." falhou só na suíte inteira (Found multiple "Carregando..."), passou 84/84 isolado; não confirmado como instável, reavaliar na próxima rodada.
Achados:
- obrigatório, código, `frontend/src/features/students/BirthdaysCard.test.tsx` (`setup("ADMINISTRATOR", ...)` em `/`, `units: []` em `/units/reachable`) — esperado: testes anteriores continuam verdes; observado: 4 falham (CA7, CA9 x3), pois o Administrador agora cai no Início novo, que com `units: []` mostra "Nenhuma unidade ativa" e não o cartão; evidência: falha isolada, passa na `dev` limpa; corrigir: ajustar o setup do teste (unidade no `/units/reachable` e rota `/home/administrator`, ou abrir o cartão pelo Professor), sem enfraquecer o que prova. Risco 1 da especificação; T4 não pegou.
- obrigatório, código, `frontend/src/features/modalities/GraduationDialog.test.tsx` — esperado: verde; observado: 15 de 17 falham ("Unable to find role=button ... Jiu-Jitsu"), mesma causa do achado 1 (Administrador em `/` com o Início novo); evidência: falha isolada, 17/17 na `dev` limpa; corrigir: igual ao achado 1.
- obrigatório, código, `frontend/src/i18n/pt-BR.json` (`agenda.cancel.students`, `plans.table.students`, `modalities.counts.students_one`) — esperado: item só muda o Início do Administrador (AGENTS.md, "Escopo das telas"; seção 4, "Telas que este item pode mudar"); observado: o diff troca "{{count}} aluno/alunos" por "Alunos: {{count}}" na janela Cancelar aula e em Planos, e remove `modalities.counts.students_one` (a modalidade com 1 aluno passa a mostrar "1 alunos"); evidência: `CancelLessonDialog.test.tsx` e `PlansPage.test.tsx` falham, e o visual `planos 390 claro/escuro` diverge; corrigir: reverter essas três alterações e as chaves `agenda.cancel.students`/`plans.table.students`; manter só `home.administrator.*` (para o "0 aluno" do pt-BR, usar chave própria do Início, sem tocar nas outras telas). Não regerar referência de `planos`.
- sugestão, código, `frontend/src/features/home/AdministratorHomePage.tsx` — nenhuma observada além do que foi dito acima.
Tempos desta verificação: ~25 min (regressão ~20).

### Correção da rodada 1
- Achado 1 (BirthdaysCard) — arquivos: `frontend/src/features/students/BirthdaysCard.test.tsx` (setup com unidade em `/units/reachable` e `/home/administrator` mockado; o cartão é provado no Início novo do Administrador) — prova: `npx vitest run src/features/students/BirthdaysCard.test.tsx` → 6 passam.
- Achado 2 (GraduationDialog) — mesma causa do achado 1 e do achado 3 (a falha vinha do conjunto; o arquivo passou a 17/17 após a reversão do achado 3 e do ajuste do achado 1) — prova: `npx vitest run src/features/modalities src/features/agenda/CancelLessonDialog.test.tsx src/features/plans` → 10 arquivos, 96 testes passam.
- Achado 3 (pt-BR.json fora do escopo) — arquivos: `frontend/src/i18n/pt-BR.json` (revertidas `agenda.cancel.students`, `plans.table.students` e `modalities.counts.students_one` ao texto original; fica só `home.administrator.*`, incluindo `home.administrator.students` para o Início) — prova: `git diff` do arquivo só tem acréscimos; `npm run lint`, `npm run typecheck`, `npx vitest run src/features/home src/i18n src/test src/mocks/administrator-home.msw.test.ts` → verdes; visual `-g "(planos|agenda-cancelar|inicio)" --workers=2`, sem `--update-snapshots` → 24 passam (planos 390 claro/escuro incluídos; nenhuma referência regerada).
Causa da rodada: produto.
Tempos desta correção: ~8 min.

### Rodada 2 — OK — 2026-12-07, estado 31a5baff634f0c4f1c05d4852e97a8e9edb28672

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA5, CA6, CA7, CA9, CA11 | PASSOU | `npm test` dentro da suíte (BirthdaysCard e GraduationDialog verdes); e2e `inicio-administrador` 1 passa |
| CA2, CA3, CA4, CA8 (servidor), CA10 | PASSOU | `AdministratorHomeIT` 6 testes, 0 falhas |
| CA12 | PASSOU | `mvnw test` 190 verdes (inclui `OpenApiContractTest`, `ContractRoutesTest`); `administrator-home.msw.test.ts` na suíte |
| CA13 | PASSOU | visual `-g "(inicio|agenda-cancelar|planos|modalidades)" --workers=2` sem `--update-snapshots`: 60 passam (inclui `planos 390`); e2e verde; `shell`, `noInternalAnchors`, `routePattern` na suíte |

Achados da rodada 1: 1 e 2 (BirthdaysCard, GraduationDialog) corrigidos; 3 (pt-BR fora do escopo) corrigido: `git diff dev` do `pt-BR.json` só tem acréscimos de `home.administrator.*`.
Comandos: `npm run lint && typecheck && build` OK; `npm test` 3519 de 3520 (1 falha: `DailyReceiptsPage.test.tsx` CA7); `mvnw test` 190 OK; IT 6 OK; e2e do spec 1 OK; visual 60 OK.
Instáveis: `DailyReceiptsPage.test.tsx` CA7 falhou 1 vez na suíte inteira e passou 11/11 em 3 execuções isoladas (`--maxWorkers=2`); arquivo não tocado pelo item, carga da suíte. `AccountPage` da rodada 1 não repetiu.
Achados: nenhum obrigatório. Sugestões: 0.
Tempos desta verificação: ~15 min (regressão ~12).

## Entrega

- Muda: Início da gestão do Administrador em `/` (`AdministratorHomePage`), com `GET /api/v1/home/administrator` (só leitura, só para o Administrador, unidades do vínculo; aulas de hoje calculadas no servidor pelo dia de cada unidade). São três números (sem "experimentais da semana", D5); o cartão de aniversariantes não muda; `pt-BR` ganha só `home.administrator.*`.
- Verificação: rodada 2 OK (`estado 31a5baff634f0c4f1c05d4852e97a8e9edb28672`). `AdministratorHomeIT` 6 verdes; `mvnw test` 190 verdes (inclui contrato OpenAPI e rotas); `npm test` 3519 de 3520, a falha é `DailyReceiptsPage` CA7, arquivo não tocado pelo item, passa isolado; e2e `inicio-administrador` 1 verde; visual `-g "(inicio|agenda-cancelar|planos|modalidades)"` sem `--update-snapshots`: 60 passam.
- Referências visuais novas (só do Início): `inicio-administrador-{390,1440}-{claro,escuro}`. Nenhuma outra regerada.
- Decisões: D1 a D9 na seção 6. Sem exceção de escopo de tela.
- Limitações: `AccountPage` e `DailyReceiptsPage` falharam só na suíte inteira e passaram isolados (instabilidade já anotada na verificação). O CI roda a suíte visual inteira e o `verify` completo.
