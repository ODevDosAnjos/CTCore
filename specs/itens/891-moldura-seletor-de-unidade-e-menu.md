# 891 — Moldura: seletor de unidade no menu lateral e menu novo

Origem: issue #891 (Sprint 11.5 · Moldura e modelos, item P4; módulo: base; `sozinho`), decisões 50, 55 e 58 de `docs/auditoria/decisoes-canvas.md`, RF-ORG-05, RNF-58 e RN-NOT-08 de `docs/especificacao/`, modelos `ModeloMenu.dc.html` e `ModeloBarra.dc.html` (histórico). Branch: `item/891-moldura-seletor-de-unidade-e-menu`.

Tempos: especificar 8 · construir 62 · verificar 17 (regressão 13) · entregar 3 (1 rodada)

## 1. Objetivo

Mover o seletor de unidade da barra de cima para o alto do menu lateral (nome e foto da unidade; abre só com mais de uma), reorganizar o menu da gestão (Operação com Pedidos e Comunicados; Financeiro com Cobranças, Em atraso e Recebimentos; grupo Comunicação sai) e limpar a barra de cima (só sino e conta, com o número do sino inteiro). Para o Coordenador e o Administrador, que usam a moldura da gestão.

Fora do escopo: busca (#125) e Ajuda (#126); "Contas a pagar" (#795); sair do sistema "Feriados e Recessos" (#909), a Prévia da geração (#915) e Configurações › Visão geral e Textos (#920), que continuam como estão; a regra de o Professor não enviar comunicado (decisão 51, outra issue); moldura do portal e do Professor (não têm seletor).

## 2. Requisitos

- R1 (RF-ORG-05): o seletor de unidade fica no alto do menu lateral, com nome e foto da unidade escolhida; com uma só unidade ao alcance mostra nome e foto e não abre; com duas ou mais abre a lista e troca o contexto; o Coordenador vê também "Todas as unidades" (só consulta).
- R2 (RNF-58, RN-NOT-08): o contexto de unidade não muda: trocar a unidade recarrega os dados da tela, o sino e os resumos como hoje.
- R3: no menu recolhido o seletor fica no mesmo lugar (só a foto, com a lista ao lado); no celular fica no alto do menu em tela cheia; a barra de cima, em qualquer largura, não tem seletor.
- R4: `/units/reachable` devolve também `coverUrl` (URL assinada temporária da foto de capa da unidade, ou nulo), usada como foto do seletor; sem capa o seletor mostra o ícone de prédio. "Todas as unidades" usa o ícone.
- R5 (D1, D2): menu da gestão: Início; Pessoas (Alunos, Professores, Administradores); Operação (Agenda, Turmas, Pedidos, Comunicados e, até a #909, Feriados e Recessos); Financeiro (Cobranças, Em atraso, Recebimentos, Planos, Benefícios); Configurações como está até a #920. O grupo Comunicação sai.
- R6 (D1): Pedidos e Comunicados passam para `/operacao/pedidos`, `/operacao/comunicados` e `/operacao/comunicados/novo`; os endereços antigos (`/pedidos`, `/comunicados`, `/comunicados/novo`) redirecionam, mantendo a consulta (`?...`).
- R7 (D2): "Em atraso" (`/cobrancas/atrasados`) e "Recebimentos" (`/cobrancas/recebimentos`, antes "Recebimentos do dia") viram itens do menu com o endereço de hoje; o item "Cobranças e Pagamentos" passa a "Cobranças"; cada um marca só o próprio item.
- R8: barra de cima sem seletor e, até a Sprint 13, sem busca; só sino e conta (e, no celular, voltar, marca e título). Sem botão Ajuda (RNF-57).
- R9 (defeito 8): o contador do sino aparece inteiro (inclusive com dois dígitos e "99+"), sem ser cortado na borda de cima.
- R10: o contador de Pedidos continua no item Pedidos; o menu respeita as permissões do servidor como hoje (R7 das regras de tela).
- R11: moldura segue RNF-56 (mapa de rotas único, testes `shell`, `noInternalAnchors` e `routePattern` verdes) e as telas mexidas passam no axe nos dois temas a partir de 360 px.

## 3. Critérios de aceite

- CA1 (R1, R3): dado um vínculo com uma unidade, quando o menu lateral abre, então o alto dele mostra nome e foto da unidade e o seletor não é botão (sem lista).
- CA2 (R1, R2): dado o Coordenador com duas ou mais unidades, quando escolhe outra no seletor do menu, então a lista fecha, o foco volta ao seletor, a escolha é guardada e a tela refaz a consulta com a nova unidade (e o sino idem); com "Todas as unidades" as telas mostram todas e a lista diz "Só consulta".
- CA3 (R1): dado o Administrador de uma unidade só, quando abre o menu, então não existe "Todas as unidades"; unidade fora do alcance continua respondendo 403 no servidor.
- CA4 (R3): dado o menu recolhido, quando a tela carrega, então o seletor aparece só como foto no mesmo lugar, com nome acessível "Unidade ativa: <nome>", e a lista abre ao lado; dado o celular (360 px), então o seletor fica no alto do menu em tela cheia e a barra de cima não tem seletor.
- CA5 (R3, R8): dado qualquer largura, quando a barra de cima aparece, então não há seletor, nem busca, nem Ajuda; só sino e menu da conta (no celular, voltar, marca e título).
- CA6 (R4): dado `GET /units/reachable`, quando a unidade tem capa, então vem `coverUrl` assinada; sem capa ou com o arquivo ausente no armazenamento, `coverUrl` é nulo e a resposta segue 200; o isolamento por organização e por perfil continua (Professor ou portal, 403; sem sessão, 401).
- CA7 (R5, R7): dado o Coordenador, quando abre o menu, então os grupos e itens são exatamente os de R5 na ordem dada, sem o grupo Comunicação, e "Em atraso" e "Recebimentos" abrem `/cobrancas/atrasados` e `/cobrancas/recebimentos`, cada um marcado sozinho (Cobranças não fica marcado nelas; a ficha `/cobrancas/:id` marca Cobranças).
- CA8 (R10): dado um perfil sem a permissão de um item (ex.: Administrador sem Benefícios), quando o menu monta, então o item não aparece e um grupo sem itens some.
- CA9 (R6): dado um endereço antigo `/pedidos?kind=CLASS_CHANGE`, `/comunicados?novo=organizacao` ou `/comunicados/novo?classId=k1`, quando abre, então vai para o novo endereço com a mesma consulta e o item certo marcado; os destinos das notificações e dos botões "Avisar turma", "Voltar aos Comunicados" e do Início usam o endereço novo.
- CA10 (R9): dado o sino com 12 não lidas e com mais de 99, quando a barra aparece, então o número aparece inteiro ("12", "99+") dentro da área visível, no caso visual e no teste de unidade.
- CA11 (R11): dado o mapa de rotas, quando os testes de rota rodam, então passam; e o e2e abre uma tela da gestão dentro da moldura, troca de unidade pelo menu e confere o menu novo.
- CA12 (R3, R11): dado o seletor com erro de carregamento, quando a consulta falha, então aparece a mensagem com "Tentar novamente" no mesmo lugar; com carregando, só o aviso para leitor de tela; sem permissão (403), o seletor não aparece (os quatro estados).

## 4. Plano técnico

- Dados: não muda (a capa já existe em `unit.cover_photo`).
- API: `GET /units/reachable` (Coordenador, Administrador; Professor e portal 403) ganha `coverUrl: string|null` em cada unidade. Resposta nunca traz o nome do arquivo. `docs/openapi.yaml` (`ReachableUnits.units.items`: campo novo `coverUrl`, nullable, em `required`).
- Interface: seletor no topo do `Sidebar` (versões "side", "rail" e "mobile"), barra de cima sem seletor, menu e rotas novos, redirecionamentos com consulta, sino sem corte. Textos em pt-BR.
- Segurança: URL assinada temporária como as demais fotos (RN-ORG-03); permissão do servidor intacta; nada de PII nova. Sem mudança em auditoria (leitura).
- Arquivos (todos vistos no repositório; "a criar" quando dito):
  - Back-end: `backend/src/main/java/br/com/ctcore/organization/UnitScope.java` (`Reachable` ganha `coverUrl`; a consulta lê `cover_photo` e assina com `FileStorage.readUrl`, arquivo ausente vira nulo com log, como `UnitSettings.signed`); `backend/src/test/java/br/com/ctcore/organization/UnitReachableIT.java` (capa assinada, sem capa, arquivo ausente, isolamento).
  - Contrato e MSW: `docs/openapi.yaml` (`ReachableUnits`); `frontend/src/mocks/handlers.ts` (handler `/units/reachable` devolve `coverUrl`; unidade do cenário padrão com capa e outra sem); `frontend/src/mocks/reachable.msw.test.ts` (já compara chaves com o contrato).
  - Rotas e menu: `frontend/src/routes.ts` (`menuGroups` sem `communication`; `requests` e `announcements` passam ao grupo `operation`; paths `/operacao/...`; `requestsOld`, `announcementsOld` e `newAnnouncementOld` com `redirect`; `overdue` e `dailyReceipts` viram `m(...)` do grupo `finance`; `teacherNotices` e demais intactas); `frontend/src/features/permissions/menuCatalog.ts` (derivado; sem mudança esperada); `buildMenu.ts` e `buildTabs.ts` (sem mudança esperada; conferir); `frontend/src/App.tsx` (`managementRoutes`: `redirect` preserva `location.search`); `frontend/src/routes.test.ts` e `frontend/src/components/layout/shell.test.ts` (testes do mapa, do menu e dos redirecionamentos).
  - Endereços que citam as rotas antigas (trocar pelo mapa, `hrefOf`, quando possível): `features/announcements/AnnounceLessonDialog.tsx`, `AnnouncementsPage.tsx`, `NewAnnouncementPage.tsx`; `features/classes/ClassPanel.tsx`; `features/noClassDays/NoClassDaysPage.tsx`; `features/notifications/NotificationPanel.tsx` (`notificationTarget`); `features/home/*` (links de Pedidos); e os testes e e2e que citam `/pedidos` e `/comunicados` da gestão (a busca `grep` dos dois endereços entre aspas em `src`, `e2e` e `visual`; os de `/portal/...` não mudam).
  - Moldura: `frontend/src/components/layout/UnitMenu.tsx` (variantes "side", "rail" e "mobile" no lugar de "desktop" e "compact"; foto ou ícone; lista no tema do menu); `Sidebar.tsx` (seletor no bloco do alto, expandido, recolhido e menu do celular; `unitSlot` para as três); `AppLayout.tsx` (passa o seletor ao menu; tira de `Topbar`); `Topbar.tsx` (sem `unit`; comentário da barra atualizado); `MobileMenu.tsx`, `MobileTabs.tsx` (repassam); `frontend/src/features/units/UnitSwitcher.tsx` e `UnitScopeProvider.tsx` (`ReachableUnit` ganha `coverUrl`); `features/permissions/ManagementShell.tsx` (variantes novas); `frontend/src/features/notifications/BellButton.tsx` (posição do contador dentro da área visível) e, se a causa do corte for o recipiente, `Popover`/`Button`; testes `UnitMenu.test.tsx`, `Sidebar.test.tsx`, `AppLayout.test.tsx`, `GroupFlyout.test.tsx`, `MobileTabs.test.tsx`, `UnitScope.test.tsx`, `BellButton` (a criar se não houver) e os que usam o seletor da barra (`AgendaPage.test.tsx`, `OverduePage.test.tsx`, `AdministratorHomePage.test.tsx`, `CoordinatorHomePage.test.tsx`, `NoClassDaysPage.test.tsx`, `PaymentProofsPage.test.tsx`, `PortalRequestsPage.test.tsx`, `StudentsPage.test.tsx`, `TeachersPage.test.tsx`, `UnitsPage.test.tsx`: ajustar só o que quebrar).
  - Texto: `frontend/src/i18n/pt-BR.json` (`menu.groups.communication` sai; `menu.items.collections` "Cobranças"; novos `menu.items.overdue` "Em atraso" e `menu.items.dailyReceipts` "Recebimentos"; `unitScope.*` do seletor do menu; título da tela de Recebimentos conforme a tela atual).
  - Vitrine e design: `frontend/src/dev/Vitrine.tsx` (seletor de unidade no menu, expandido, recolhido, uma e várias unidades, nos dois temas; sino com contador de dois dígitos); `docs/design/README.md` (linhas do seletor e do menu).
  - Visual e e2e: `frontend/visual/casos.ts` e `telas.visual.ts` (casos `moldura-*` ajustados: `moldura-celular-unidade` passa a abrir a unidade dentro do menu; novo caso `moldura-sino-dois-digitos` e `moldura-unidade-lista`, com a contagem de não lidas ajustável no MSW); `frontend/e2e/unidade-do-topo.spec.ts`, `sino-unidade.spec.ts`, `barra-360px.spec.ts`, `inicio-coordenador.spec.ts`, `menu-lateral.spec.ts`, `moldura-fixa.spec.ts`, `professor-moldura.spec.ts`, `listas-modelo.spec.ts`, `pedidos-aprovar.spec.ts` (o seletor passa a ser do menu; endereços novos); referências de `frontend/visual/referencias` regeradas (ver T9).
- Reuso: `usePopover`, `RadioCard` e o `Dialog` da folha de baixo do `UnitMenu`; `GroupFlyout` (recolhido); `FileStorage.readUrl`; `routes.ts` como fonte única do menu; `useQueryParams`.
- Riscos: (1) mudança de endereço de Pedidos e Comunicados toca muitos testes (percebido por falhas em `npm test`/e2e: usar o mapa, não texto solto); (2) `moldura-*` e as telas que mostram a barra mudam de imagem: por ser mudança de moldura, é a exceção 2 do "Escopo das telas", com a lista caso a caso no PR; (3) o seletor no menu escuro precisa de contraste nos dois temas (axe); (4) item `sozinho` e módulo base: nenhum outro item anda junto.
- Tela(s) que este item pode mudar: todas as telas da moldura da gestão (menu e barra de cima), em especial Início do Coordenador e do Administrador, Alunos, Pedidos, Comunicados, Cobranças (Em atraso e Recebimentos), Agenda, Turmas, Planos, Benefícios, Configurações e a vitrine. As referências visuais regeradas são só as que mostram o menu ou a barra de cima, listadas caso a caso no PR; a página inteira de tela sem menu na imagem não muda.

## 5. Tarefas

Item grande, feito em etapas no mesmo branch (um commit por etapa); cada etapa fecha com `lint`, `typecheck` e os testes do item verdes. A construção não roda a suíte inteira.

Etapa 1: dado e contrato

- [x] T1: `coverUrl` em `/units/reachable` (`UnitScope`, `UnitReachableIT`, `openapi.yaml`, handler MSW e `ReachableUnit` no front) — cobre CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=UnitReachableIT -Djacoco.skip=true`, `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e, em `frontend/`, `npx vitest run src/mocks/reachable.msw.test.ts`

Etapa 2: rotas e menu

- [x] T2: mapa de rotas: grupo Comunicação sai; Pedidos e Comunicados em Operação com endereços `/operacao/...`; redirecionamentos dos antigos com consulta (`App.tsx`); Em atraso e Recebimentos como itens do Financeiro; textos pt-BR do menu; trocar as citações dos endereços antigos no código e nos testes — cobre CA7, CA8, CA9 — prova: `npx vitest run src/routes.test.ts src/components/layout/shell.test.ts src/features/permissions src/features/notifications src/features/announcements src/features/classes/ClassPanel.test.tsx src/features/noClassDays` (de dentro de `frontend/`)
- [x] T3: teste novo dos redirecionamentos de Pedidos e Comunicados (com consulta, item marcado, `replace`) e do menu completo por perfil (Coordenador, Administrador sem uma permissão) — cobre CA7, CA8, CA9 — prova: `npx vitest run src/routes.redirects.test.ts` (arquivo a criar; ou o nome que o teste novo receber)

Etapa 3: seletor no menu e barra de cima

- [x] T4: `UnitMenu` com variantes "side", "rail" e "mobile" (foto ou ícone, uma unidade só rótulo, várias abrem a lista, Todas só consulta, carregando, erro com tentar de novo, sem permissão) — cobre CA1, CA2, CA3, CA12 — prova: `npx vitest run src/components/layout/UnitMenu.test.tsx src/features/units`
- [x] T5: `Sidebar`/`AppLayout`/`MobileMenu`/`ManagementShell`: seletor no alto do menu expandido, recolhido e do celular; `Topbar` sem seletor — cobre CA4, CA5 — prova: `npx vitest run src/components/layout src/features/permissions/ManagementShell.test.tsx`
- [x] T6: ajustar os testes de tela que achavam o seletor na barra (lista em "Arquivos"), só o que quebrar — cobre CA2 — prova: `npx vitest related src/components/layout/UnitMenu.tsx src/features/units/UnitSwitcher.tsx --run` (só os arquivos dessa lista; se passar de 20 min, parar e registrar)

Etapa 4: sino, vitrine, e2e e visual

- [x] T7: contador do sino inteiro (causa do corte medida no navegador; correção no `BellButton` ou no recipiente) e teste com 12 e 120 não lidas — cobre CA10 — prova: `npx vitest run src/features/notifications`
- [x] T8: vitrine (seletor do menu nos dois temas e estados; sino com dois dígitos) e `docs/design/README.md` — cobre CA1, CA4, CA10 — prova: `npx vitest run src/components/design-readme.test.ts src/components/tokens.test.ts src/dev`
- [x] T9: e2e (menu novo, troca de unidade pelo menu, redirecionamentos, tela dentro da moldura, 360 px) e casos visuais (`moldura-*` ajustados, `moldura-sino-dois-digitos`, `moldura-unidade-lista`); regerar, no container, só as referências que mostram menu ou barra de cima (`npm run test:visual:docker -- --update-snapshots -g "<caso>"`, caso a caso, com a imagem de diferença conferida) e listar no arquivo do item — cobre CA4, CA5, CA10, CA11 — prova: `npm run e2e -- e2e/unidade-do-topo.spec.ts e2e/menu-lateral.spec.ts e2e/moldura-fixa.spec.ts e2e/barra-360px.spec.ts e2e/sino-unidade.spec.ts` e `npx vitest run visual/casos.test.ts`
- [x] T10: conferir os testes de padrão de rotas e telas e a qualidade da etapa — cobre CA11 — prova: `npm run lint`, `npm run typecheck` e `npx vitest run shell noInternalAnchors routePattern baseComponentClasses telasCanvas tokens` (de dentro de `frontend/`)

## 6. Decisões

- D1 (muda o comportamento): Pedidos e Comunicados ganham os endereços `/operacao/pedidos` e `/operacao/comunicados`, com os antigos redirecionando. A issue pede redirecionamento e não diz o endereço novo; escolhido o prefixo do grupo do menu (Operação), porque o mapa de rotas é a fonte do menu. Alternativa: manter `/pedidos` e `/comunicados` (sem redirecionamento, descumpre o "Pronto quando"). Redirecionamento preserva a consulta (`?kind=`, `?novo=`, `?classId=`), porque links de notificações e e-mails antigos a trazem.
- D2 (muda o comportamento): "Em atraso" e "Recebimentos" mantêm os endereços de hoje (`/cobrancas/atrasados`, `/cobrancas/recebimentos`) e só viram itens do menu; o título interno de "Recebimentos do dia" passa a "Recebimentos" onde ele aparece (menu e título da tela). Alternativa: endereços novos `/financeiro/...` (mais churn, sem pedido). "Cobranças e Pagamentos" vira "Cobranças" porque os pagamentos têm item próprio agora.
- D3: o seletor é o mesmo componente em três apresentações (lista no menu expandido, foto só no recolhido, folha de baixo no celular). A folha do celular continua a de hoje, só mudando de lugar (para o alto do menu em tela cheia). Alternativa: lista suspensa também no celular (menos toque).
- D4: a foto vem da capa da unidade (`coverPhoto`), em `coverUrl` no `/units/reachable`, que já é a consulta do seletor; outra rota só para a foto não se justifica. Sem capa, ícone de prédio.
- D5: "Prévia da geração" não é item do menu hoje (é rota-filha de Cobranças) e fica como está até a #915; "Feriados e Recessos" fica em Operação até a #909; Configurações › Visão geral continua até a #920.
- D6: o botão de seletor deixa de existir na barra do celular; o título fica sozinho sob a marca. Alternativa: manter um texto com a unidade sob o título (viraria segundo seletor, contra a regra "nenhuma função em dois lugares", decisão 40).
- Suposição: a causa do número do sino cortado (defeito 8) é a posição `-top-0.5` do contador contra o limite da barra; se a medida no navegador mostrar outra causa (recipiente com corte), a correção vai nele, com o mesmo critério CA10.

## Construção

- T1 — arquivos: `UnitScope.java` (`Reachable.coverUrl`; `reachable` segue sem assinar e `reachableWithCovers`, usado só pelo `UnitController`, assina a capa com `FileStorage.readUrl`; arquivo ausente vira nulo com log), `UnitController.java`, `UnitReachableIT.java` (caso novo: capa assinada, sem capa, arquivo ausente, outra organização), `docs/openapi.yaml`, `mocks/handlers.ts`, `UnitScopeProvider.tsx`, `UnitChecks.tsx` — prova: `UnitReachableIT` → 3 testes passam; `OpenApiContractTest,ContractRoutesTest` → 7 passam; `reachable.msw.test.ts` → 2 passam
- T2 — arquivos: `routes.ts` (sem grupo Comunicação; Pedidos e Comunicados em Operação com `/operacao/...`; `requestsOld`, `announcementsOld`, `newAnnouncementOld` com `redirect`; Em Atraso e Recebimentos como itens de Financeiro), `App.tsx` (`Moved`: redireciona mantendo a consulta), `icons.ts`, `pt-BR.json`, `docs/design/textos-maiusculas.md` e as citações dos endereços antigos em código, testes, e2e e visual — prova: vitest de `routes`, `shell`, `permissions`, `notifications`, `announcements`, `classes`, `noClassDays`, `auth`, `portal`, `portal-requests`, `charges`, `home`, `components/layout` → passam depois dos ajustes dos testes
- T3 — arquivos: `src/routes.redirects.test.tsx` (novo) — prova: `npx vitest run src/routes.redirects.test.tsx` → 8 passam
- T4 — arquivos: `UnitMenu.tsx` (variantes side, rail, mobile; foto ou ícone), `UnitMenu.test.tsx` — prova: `npx vitest run src/components/layout/UnitMenu.test.tsx src/features/units` → passam
- T5 — arquivos: `Sidebar.tsx`, `AppLayout.tsx`, `Topbar.tsx`, `AppLayout.test.tsx` (`MobileMenu`, `MobileTabs` e `ManagementShell` repassam sem mudança) — prova: `npx vitest run src/components/layout src/features/permissions` → passam
- T6 — prova: `npx vitest related src/components/layout/UnitMenu.tsx src/features/units/UnitSwitcher.tsx src/features/units/UnitScopeProvider.tsx src/routes.ts src/App.tsx --run` → 90 arquivos, só `TermsTab.test.tsx` falhou (a busca do endereço antigo `/configuracoes/termos?aba=...` deve ser descartada, D4 do #747); `Moved` passou a deixar o parâmetro do destino valer sobre o do endereço antigo; `src/features/terms` → passa. Nenhum outro teste de tela precisou de ajuste
- T7 — arquivos: `BellButton.tsx` (contador dentro da caixa do botão: `right-0 top-0 h-5 min-w-5`), `BellButton.test.tsx` (novo) — prova: `npx vitest run src/features/notifications` → 19 passam (12 e 120 não lidas: "12" e "99+")
- T8 — arquivos: `Vitrine.tsx` (seletor no menu: várias unidades, uma só e recolhido, nos dois temas), `docs/design/README.md` — prova: `npx vitest run src/components/design-readme.test.ts src/components/tokens.test.ts src/dev` → 68 passam
- T9 — arquivos: `e2e/unidade-do-topo.spec.ts`, `menu-lateral.spec.ts` (teste novo do menu novo e do redirecionamento de `/pedidos?kind=CLASS_CHANGE`), `moldura-fixa.spec.ts`, `barra-360px.spec.ts`, `cobrancas.spec.ts`, endereços em `listas-modelo`, `pedidos-aprovar`, `portal-pedidos`, `professor-moldura`; `visual/casos.ts` e `telas.visual.ts` (casos `moldura-unidade-lista`, `moldura-sino-dois-digitos`, `moldura-sino-99-mais`; `moldura-celular-unidade` abre o menu antes; campo `naoLidas`) — prova: `npm run e2e -- <5 specs>` → 15 passam (14 + o novo, que falhou na 1ª por rótulo em minúscula e passou depois); `e2e/pedidos-aprovar, listas-modelo, professor-moldura, cobrancas, inicio-coordenador, portal-pedidos` → 10 passam; `comunicados, turmas` → 5 passam; `npx vitest run visual/casos.test.ts` → 208 passam
- T10 — prova: `npm run lint` → sem erros; `npm run typecheck` (`tsc -b`) → sem erros depois de ajustar `UnitChecks`; `npm run build` → ok; `npx vitest run shell noInternalAnchors routePattern baseComponentClasses telasCanvas tokens` → 15 arquivos, 675 testes passam

Testes do item: os acima. Regressão (suíte inteira) não rodou aqui: é da verificação e do CI (AGENTS.md).
Desvios:
- Comunicados e Pedidos usam o texto literal dos endereços novos nos `Link`/`navigate` (a troca para `hrefOf` ficou fora: só mudou o prefixo).
- Rótulos do menu em "Title Case" como o resto do arquivo de textos: "Em Atraso" e "Recebimentos" (a especificação escreve "Em atraso"). `charges.daily.open` e `charges.daily.title` também passaram a "Recebimentos".
- `UnitScope.reachable` continua sem assinar (usado pelos Inícios e por Termos); só a rota `/units/reachable` chama `reachableWithCovers`, para não assinar capa de graça nas outras consultas.
- Causa do corte do número do sino (suposição da especificação): não foi medida no navegador. O contador agora fica inteiro dentro da caixa do botão, sem posição negativa; a conferência é o teste de unidade e as referências `moldura-sino-dois-digitos` e `moldura-sino-99-mais` (imagens conferidas: número inteiro; o "99+" encosta no sino).
- Sem commits por etapa (a skill proíbe commit na construção); tudo está na pasta de trabalho.
- Grupo de rótulos: nenhum item novo de i18n além de `menu.items.overdue` e `dailyReceipts`; `menu.groups.communication` saiu.
- O MSW devolve `coverUrl` com capa só para a unidade padrão (Centro) e nulo para as demais.
Referências visuais (regeradas no container, por `--update-snapshots` da suíte inteira em 4 partes; só mudam casos que mostram o menu ou a barra; exceção 2 do "Escopo das telas", moldura): 522 imagens de 147 casos (cada caso em 1440 e 390, claro e escuro): administradores, administradores-alterar-unidades, administradores-aviso, administradores-convidar, administradores-desativar, agenda, agenda-aula-avulsa, agenda-painel, aluno-desligar-responsavel, aluno-editar, aluno-encerrar-modalidade, aluno-transferir-modalidade, aluno-trocar-plano, aluno-trocar-turma, alunos, alunos-filtros, aula-avisar-turma, aula-cancelar, aula-corrigir, aula-editar, aula-editar-seguintes, beneficio-conceder, beneficio-editar, beneficio-encerrar, beneficio-ja-tem, beneficios, cobranca-avulsa, cobranca-cancelar, cobranca-estornar, cobranca-painel, cobranca-registrar, cobranca-renegociar, cobrancas, cobrancas-atrasados, cobrancas-conferencia, cobrancas-conferencia-janela, cobrancas-erro, cobrancas-previa, cobrancas-previa-alunos, cobrancas-recebimentos, comunicados, comunicados-cancelar, comunicados-celular, comunicados-limite, comunicados-novo, comunicados-novo-celular, configuracoes, configuracoes-dados-seguranca, configuracoes-faixa-nova, configuracoes-faixas-aviso, configuracoes-faixas-etarias, configuracoes-modalidade-desativar, configuracoes-modalidades, configuracoes-modalidades-administrador, configuracoes-modalidades-graduacao, configuracoes-modalidades-graduacao-desligada, configuracoes-modalidades-graduacao-nivel, configuracoes-modalidades-pedido, configuracoes-organizacao, configuracoes-organizacao-regras, configuracoes-permissoes, configuracoes-termos, configuracoes-textos, configuracoes-transferir-coordenacao, configuracoes-unidade, configuracoes-unidade-dados, configuracoes-unidade-desativar, configuracoes-unidade-lembretes, configuracoes-unidade-lembretes-desligado, configuracoes-unidade-links, configuracoes-unidade-modalidades-recusa, configuracoes-unidade-nova, configuracoes-unidade-pagamentos, configuracoes-unidade-pagamentos-admin, configuracoes-unidade-pagamentos-desconectado, configuracoes-unidade-pagamentos-expirado, configuracoes-unidade-professor, configuracoes-unidade-unica, configuracoes-unidades, configuracoes-visao-geral, configuracoes-visao-geral-admin, conta, conta-atividade, conta-celular, conta-codigos-reserva, conta-duas-etapas, conta-notificacoes, conta-perfil, conta-privacidade, conta-seguranca-ligada, conta-trocar-aparelho, feriados-e-recessos, ficha-aluno, ficha-aluno-financeiro, ficha-aluno-graduacoes, ficha-aluno-historico, ficha-aluno-matricula, ficha-aluno-responsaveis, inicio, inicio-administrador, matricula-aluno, matricula-concluida, matricula-modalidades, matricula-resumo, modalidades-aviso, moldura-administrador, moldura-celular-menu, moldura-celular-unidade, moldura-coordenacao, moldura-menu-avatar, moldura-painel-grupo, moldura-recolhido, moldura-sino-99-mais, moldura-sino-dois-digitos, moldura-unidade-lista, notificacoes, pagina-nao-encontrada, pedido-aprovar-modalidade, pedido-aprovar-plano, pedido-aprovar-turma, pedido-recusar, pedidos, pedidos-aviso, plano-desativado, plano-desativar, plano-editar, plano-novo, planos, professor-editar, professor-inativar, professor-modalidade-recusa, professor-novo, professor-painel, professor-painel-gestao-ligar, professor-painel-turmas, professor-remover-acesso, professores, recesso-novo, sem-acesso, turma-desativar, turma-editar, turma-nova, turma-painel, turma-painel-alunos, turma-titular-inativo, turmas, vitrine. Novas: moldura-unidade-lista, moldura-sino-dois-digitos, moldura-sino-99-mais. Conferidas à mão: moldura-unidade-lista 1440 claro, moldura-sino-99-mais 1440 escuro, moldura-celular-unidade 390 claro; as demais só pela contagem (nenhum caso de portal, entrar ou professor-moldura do portal mudou). Visual do CI: a conferir na entrega.
Não é do item: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-12, estado b77ce97cecbc058c608e6a3bba08eb867db74dc2

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `UnitMenu.test.tsx`, `Sidebar.test.tsx`, `AppLayout.test.tsx` (npm test, 319 arquivos verdes); e2e `menu-lateral` "menu novo: grupos, unidade no alto do menu" |
| CA2 | PASSOU | e2e `unidade-do-topo` (troca no menu, lista de Alunos refaz) e `sino-unidade` verdes; `UnitMenu.test.tsx` |
| CA3 | PASSOU | testes do `UnitMenu` (sem "Todas" para uma unidade); 403 no servidor mantido (`UnitReachableIT` 3 verdes) |
| CA4 | PASSOU | `UnitMenu.test.tsx` (variante rail, "Unidade ativa: <nome>"); e2e `moldura-fixa` a 360 px; visual `moldura-recolhido`, `moldura-celular-unidade` |
| CA5 | PASSOU | `AppLayout.test.tsx`, e2e `barra-360px`, `moldura-fixa`; Topbar sem `unit` (diff) |
| CA6 | PASSOU | `UnitReachableIT` 3 verdes (capa assinada, sem capa, arquivo ausente, outra organização); `OpenApiContractTest,ContractRoutesTest` 7 verdes |
| CA7 | PASSOU | `buildMenu.test.ts`, `routes.test.ts`, `shell.test.ts`; e2e `menu-lateral` menu novo; e2e `cobrancas` |
| CA8 | PASSOU | `buildMenu.test.ts` (item sem permissão e grupo vazio somem) |
| CA9 | PASSOU | `routes.redirects.test.tsx`; e2e `/pedidos?kind=CLASS_CHANGE`; testes de announcements, notifications, ClassPanel, NoClassDays verdes |
| CA10 | PASSOU | `BellButton.test.tsx` (12 e 120 → "12", "99+"); visual `moldura-sino-dois-digitos` e `moldura-sino-99-mais` passaram |
| CA11 | PASSOU | `shell`, `noInternalAnchors`, `routePattern` dentro do `npm test`; e2e na moldura; axe nos dois temas em `pedidos-aprovar` e `Vitrine.test.tsx` |
| CA12 | PASSOU | `UnitMenu.test.tsx` (erro com Tentar novamente, carregando, 403 sem seletor) |

Comandos:
- `npm run lint` e `npm run typecheck` e `npm run build` (frontend): sem erros.
- `npm test` (frontend): 319 arquivos, 3745 testes passaram.
- `./backend/mvnw ... test`: 201 passaram; `-Dit.test=UnitReachableIT`: 3 passaram; `OpenApiContractTest,ContractRoutesTest`: 7 passaram.
- `npm run e2e -- <11 specs da moldura, menu, cobranças, pedidos, listas, professor, portal-pedidos, início>`: 25 passaram.
- `npm run test:visual:docker -- -g "moldura|inicio|pedidos|comunicados|cobrancas-atrasados|cobrancas-recebimentos" --workers=2` (sem `--update-snapshots`): 108 passaram.
- Visual da suíte inteira e `mvnw verify` completo: no CI do PR.
Instáveis: nenhum.
Achados:
- sugestão, código, `frontend/src/i18n/pt-BR.json` — rótulo "Em Atraso" (Title Case) enquanto a especificação escreve "Em atraso"; desvio já registrado na Construção, coerente com o arquivo de textos.
- sugestão, especificação, "Construção" — a causa do corte do sino não foi medida no navegador (a especificação previa medir); o teste e os casos visuais cobrem o resultado.

## Entrega

O que muda: o seletor de unidade sai do topo e vira o primeiro bloco do menu lateral (lista no menu expandido, foto da capa no recolhido, folha de baixo no celular). O menu novo tem cinco grupos (Início, Alunos, Operação, Financeiro, Configurações); Pedidos e Comunicados vão para Operação com redirecionamento dos endereços antigos (consulta preservada); Em atraso e Recebimentos viram itens de Financeiro; o grupo Comunicação some. O contador do sino fica dentro da caixa do botão (12 e 120 viram "12" e "99+"). A barra do celular perde o seletor; o título fica sozinho.

Servidor: `reachableWithCovers` assina a capa só na rota `/units/reachable` (arquivo ausente vira nulo, com log). Contrato em `docs/openapi.yaml`, MSW alinhado.

Verificação: rodada 1 OK (estado b77ce97c). Suíte de frontend 319 arquivos verdes; backend 201 testes verdes, `UnitReachableIT` 3, contrato 7; e2e de 25 specs verde; visual dos casos da moldura sem `--update-snapshots` passou (108). Suíte visual inteira e `mvnw verify` completo ficam para o CI do PR.

Referências visuais regeradas (cada uma com o motivo: a moldura mudou, exceção 2 do "Escopo das telas"): 522 imagens de 147 casos, só os que mostram o menu ou a barra; 3 casos novos (`moldura-unidade-lista`, `moldura-sino-dois-digitos`, `moldura-sino-99-mais`). Conferidas à mão: `moldura-unidade-lista` 1440 claro, `moldura-sino-99-mais` 1440 escuro, `moldura-celular-unidade` 390 claro.

Decisões registradas em "Decisões" (D1 a D6) e a suposição sobre a causa do corte do sino, ainda não medida no navegador.

Desvios: rótulos "Em Atraso" e "Recebimentos" em Title Case, como o resto do arquivo de textos (a especificação escreve "Em atraso"); `UnitScope.reachable` segue sem assinar.

Limitações: a causa do corte do sino não foi medida no navegador; a teste visual da suíte inteira e o e2e completo dependem do CI.
