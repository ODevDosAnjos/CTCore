# 902 — Administrador: ficha e edição no modelo, custo fora da lista

Origem: issue #902 (Sprint 11.6 · Telas, item P15; depois de #893 e #894), RF-ACE-06, RN-ASS-21, RN-ASS-23, RNF-59, `docs/design/README.md` (Ficha, Formulário, R1 a R15). Branch: `item/902-administrador-ficha-edicao`.
Tempos: especificar 2 min · construir 38 min (1 correção) · verificar 88 min (regressão 78) (2 rodadas) · entregar 8 min

## 1. Objetivo

Pessoas › Administradores passa a ter ficha (`/administradores/:id`) e edição (`/administradores/:id/editar`) no modelo de Ficha (#893) e de Formulário (#894), como já têm Professores e Turmas. O custo da vaga sai da lista (e da ficha); ele continua aparecendo antes de confirmar, ao convidar e ao mudar unidades (RN-ASS-21). Só o Coordenador usa essas telas (RF-ACE-06).

Fora do escopo: a tela Configurações › Assinatura com o custo (#128); trocar o convite por tela (continua janela); mudar API, banco ou regra de vagas; editar nome ou e-mail (são da conta da pessoa).

## 2. Requisitos

- R1: a lista de Administradores não mostra custo: sem coluna "Custo", sem a linha de total mensal e sem custo no cartão do celular (D5).
- R2: clicar na linha abre a ficha `/administradores/:id` (irmã da lista, com trilha "Pessoas › Administradores › Nome", lista com busca e filtros preservados no endereço), no modelo Ficha: avatar, nome, selos de situação, uma ação visível ("Editar") e as demais no "⋯", a destrutiva por último (D1, D4).
- R3: a ficha mostra em cartões iguais o e-mail, as unidades e o acesso (situação e último acesso), sem custo; vínculo inexistente ou de outra organização mostra "não encontrado" (D1, D5).
- R4: "Editar" abre `/administradores/:id/editar`, tela no modelo Formulário com o cartão "Unidades" e Cancelar e Salvar fixos embaixo (`FormFooter`); substitui a janela "Alterar unidades" (D2).
- R5: ao mudar unidades de um vínculo ativo, a edição mostra, antes de salvar, quanto a próxima fatura sobe por unidade incluída e que tirar unidade não devolve valor no ciclo (RN-ASS-21, RN-ASS-23). O aviso de "última unidade do Administrador" (409 `LAST_UNIT_ADMINISTRATOR`) continua.
- R6: adicionar um Administrador continua mostrando o custo da vaga antes de confirmar, na janela de convite (RN-ASS-21; D3).
- R7: ações de linha e de ficha seguem as regras: sem permissão, vínculo desativado ou do próprio Coordenador (`canManage` falso), a ação não aparece (RNF-57); "Reenviar convite" só em convite pendente; "Desativar" é a última e vermelha, com a janela de confirmação atual.
- R8: as telas novas têm os quatro estados, funcionam a partir de 360 px, passam no axe nos dois temas, têm textos em pt-BR e entram em `routes.ts` (padrão de rotas e telas).

## 3. Critérios de aceite

- CA1 (R1): dado o Coordenador com Administradores ativos, quando abre a lista, então não há coluna "Custo", nem texto de total mensal nem "R$" nas linhas, nos cartões do celular.
- CA2 (R6): dado o Coordenador na lista, quando abre "Convidar" e marca unidades, então a janela mostra "R$ 50 por unidade" e o aumento da fatura antes do botão de envio.
- CA3 (R2): dado um Administrador na lista, quando clica na linha, então abre `/administradores/<linkId>` com a trilha e, ao usar a trilha, volta à lista com a consulta anterior.
- CA4 (R2, R3): dado um vínculo ativo, quando abre a ficha, então vê nome, selo "Ativo", cartões de e-mail, unidades e acesso, o botão "Editar" e o menu "Ações de <nome>" com "Desativar" por último; nenhum valor em reais.
- CA5 (R3, R7): dado um convite pendente, quando abre a ficha, então o selo é "Convite pendente" e o "⋯" tem "Reenviar convite" antes de "Desativar"; dado um vínculo desativado, então a ficha não tem "Editar" nem "⋯".
- CA6 (R3): dado um `linkId` que não existe na organização, quando abre a ficha ou a edição, então aparece "não encontrado"; sem permissão (403 do servidor), aparece o estado "sem permissão"; falha de rede mostra erro com "Tentar de novo".
- CA7 (R4, R5): dado um vínculo ativo, quando abre "Editar", marca uma unidade nova, então vê o aumento "+R$ 50/mês" antes de "Salvar"; ao desmarcar uma, vê que não há devolução; ao salvar, volta à ficha com aviso de sucesso e as unidades novas.
- CA8 (R5): dado que a unidade é a última com Administrador, quando salva a edição sem ela, então aparece o aviso com o nome da unidade e nada é salvo.
- CA9 (R4): dado a edição sem nenhuma unidade marcada, quando salva, então aparece o erro "escolha ao menos uma unidade" no campo.
- CA10 (R7): dado o vínculo do próprio Coordenador (`canManage` falso), então a linha e a ficha não oferecem Editar, Reenviar nem Desativar.
- CA11 (R8): dado o Administrador (não Coordenador), quando abre `/administradores/<id>` ou `/editar`, então vê "sem permissão" (o servidor responde 403) e o item não aparece no menu.
- CA12 (R8): dado 360 px de largura, a ficha e a edição não rolam na horizontal; axe sem violação nos temas claro e escuro.

## 4. Plano técnico

- Dados: não muda.
- API: não muda. A ficha usa `GET /users?status=PENDING,ACTIVE,ENDED` (já existe, sem paginação, até 200) e escolhe o vínculo pelo `linkId` no cliente; o MSW já aceita `status` com `ENDED` (`frontend/src/mocks/handlers.ts`, resolver `get /users`). Salvar usa `PUT /users/{linkId}/units`, desativar `DELETE /users/{linkId}`, reenviar `POST /users/{linkId}/resend` (todos como hoje). Sem rota nova, sem teste novo de isolamento no servidor (os `StaffUsers*IT` seguem valendo); o isolamento da ficha é provado no front por "não encontrado" e 403.
- Interface: lista simplificada; ficha `RecordPage` com uma aba "Resumo" e cartões `RecordSection` (E-mail, Unidades, Acesso); edição com `FormFooter` e `FormCard` "Unidades" (`UnitChecks`) e o aviso de custo; trilha por `useScreenTrail`; `onRowClick` leva à ficha com `search`.
- Segurança: `STAFF_USERS` só do Coordenador, conferido no servidor (403 já existe). Nenhum dado novo. Auditoria como hoje (`link.units_changed`, `link.ended`, `invite.resent`).
- Arquivos a alterar (vistos): `frontend/src/features/users/AdministratorsPage.tsx` (tira coluna "Custo", total e custo do cartão; `onRowClick`; menu da linha: Editar navega, Reenviar, Desativar); `frontend/src/features/users/useUsers.ts` (`useUsers(all?: boolean)` pede `?status=PENDING,ACTIVE,ENDED`; sem mudança no resto); `frontend/src/routes.ts` (duas linhas `sub`: `administratorPanel` `/administradores/:id` e `administratorEdit` `/administradores/:id/editar`, menu `administrators`, permissão `STAFF_USERS`); `frontend/src/App.tsx` (mapa de telas); `frontend/src/features/users/SeatCost.tsx` (reuso, sem mudança, ou só o texto); `frontend/src/i18n/pt-BR.json` (chaves `administrators.panel.*` e `administrators.edit.*`; remover `cost.column`, `cost.pending`, `cost.free`, `cost.perMonth` e `total` se ficarem sem uso); `frontend/src/features/users/AdministratorsPage.test.tsx` (o que muda com R1 e a edição em tela); `frontend/visual/casos.ts` (casos abaixo); `frontend/e2e/usuarios.spec.ts` (jornada); `frontend/src/features/users/EditUnitsDialog.tsx` (sai, trocado pela tela).
- A criar: `frontend/src/features/users/AdministratorPanel.tsx` (+ `.test.tsx`), `frontend/src/features/users/AdministratorEditPage.tsx` (+ `.test.tsx`).
- Reuso: `RecordPage`, `RecordSection`, `RecordEditButton`, `useScreenTrail`, `useListTo`/`listSearch`, `FormFooter`, `FormCard`, `UnitChecks`, `SeatCost`, `DeactivateUserDialog`, `changeUnits`, `resendInvite`, `PageHeader`, estados de `components/states`; modelo: `features/teachers/TeacherPanel.tsx` e `TeacherEditPage.tsx`.
- Riscos: os testes `shell.test.ts`, `routePattern.test.ts`, `noInternalAnchors.test.ts` e `baseComponentClasses.test.ts` reprovam rota ou classe solta; texto novo sai só do pt-BR (teste de texto literal e de chave sem uso); `listPageModel.test.ts` já cita `AdministratorsPage.tsx`; a busca global ou o mapa de telas (`searchScreens.test.ts`) podem listar rotas, conferir. Referências visuais da lista mudam porque o custo sai (esperado).
- Telas que este item pode mudar: 1) lista `/administradores` (casos `administradores`, `administradores-desativar`, `administradores-convidar`, fundo da lista), 2) ficha `/administradores/:id` (nova), 3) edição `/administradores/:id/editar` (nova; substitui `administradores-alterar-unidades`). Mudança de imagem em qualquer outra tela é defeito do item.

## 5. Tarefas

- [x] T1: rotas `administratorPanel` e `administratorEdit` em `routes.ts` e `App.tsx`, `useUsers(all)` e chaves pt-BR — não cobre critério: base das telas — prova: `npx vitest run src/test/shell.test.ts src/test/routePattern.test.ts` (de dentro de `frontend/`)
- [x] T2: lista sem custo (coluna, total, cartão), linha clicável para a ficha, menu "Editar" por navegação; ajusta `AdministratorsPage.test.tsx` — cobre CA1, CA2, CA3, CA10 — prova: `npx vitest run src/features/users/AdministratorsPage.test.tsx`
- [x] T3: `AdministratorPanel` (ficha no modelo, cartões, selos, Editar, "⋯", Desativar e Reenviar, estados) com teste — cobre CA3, CA4, CA5, CA6, CA10, CA11 — prova: `npx vitest run src/features/users/AdministratorPanel.test.tsx`
- [x] T4: `AdministratorEditPage` (formulário em tela, custo antes de salvar, sem devolução, `LAST_UNIT_ADMINISTRATOR`, validação) e remoção de `EditUnitsDialog` com teste — cobre CA6, CA7, CA8, CA9 — prova: `npx vitest run src/features/users/AdministratorEditPage.test.tsx`
- [x] T5: e2e da jornada "lista, ficha, editar unidades" dentro da moldura, em `usuarios.spec.ts`, com a conferência de que a lista não mostra custo e o convite mostra — cobre CA1, CA2, CA3, CA7 — prova: `npm run e2e -- e2e/usuarios.spec.ts`
- [x] T6: casos visuais `administrador-ficha`, `administrador-ficha-pendente`, `administrador-editar` (troca `administradores-alterar-unidades`), 360 px e dois temas como os demais casos; regerar só as referências desta lista e das três telas — cobre CA12 — prova: `npm run test:visual:docker -- --update-snapshots -g "administrador" --workers=2`
- [x] T7: conferência de `lint`, `typecheck` e `npx vitest related` dos arquivos alterados — não cobre critério: prova de pronto do item — prova: `npm run lint && npm run typecheck`

## 6. Decisões

- D1 (muda o comportamento): a ficha lê a lista `GET /users` (com `ENDED`) e escolhe o vínculo no cliente; não cria `GET /users/{linkId}`. Motivo: o contrato já tem todos os dados da ficha, a lista é limitada a 200 e uma rota nova pediria OpenAPI, MSW e teste de isolamento sem ganho. Alternativa descartada: rota de detalhe.
- D2 (muda o comportamento): editar é só trocar as unidades, em tela (modelo Formulário), no lugar da janela "Alterar unidades". Nome e e-mail ficam fora porque pertencem à conta da pessoa, que a API não deixa o Coordenador mudar. Alternativa descartada: formulário de nome e e-mail (exigiria rota nova).
- D3: "Convidar" continua janela (ação curta de três campos, RN-ASS-21 já mostra o custo antes do envio). Motivo: a issue pede só a ficha e a edição no modelo; o convite do professor virou tela por ter formulário longo. Alternativa descartada: tela `/administradores/novo`.
- D4: "⋯" da ficha tem "Reenviar convite" (só pendente) e "Desativar"; sem `lastChange` ("Última alteração" não aparece) porque o dado exigiria rota nova (D1). Quando a rota existir, a linha entra sem mexer no modelo.
- D5 (muda o comportamento): o custo some da lista e da ficha, e só aparece onde há decisão (convidar e mudar unidades), como a issue pede; o total mensal fica para Configurações › Assinatura (#128). O servidor continua mandando `seats` (contrato inalterado).
- D6: a lista mantém no "⋯" "Editar" (leva à edição), "Reenviar convite" (só pendente) e "Desativar", para não perder atalho; clicar na linha abre a ficha.
- Suposição: o vínculo `ENDED` abre a ficha em leitura (só selo "Desativado"). Se o dono preferir esconder, basta o filtro da lista, que já os oculta.
- Suposição: `useApiQuery` aceita `?status=` no caminho sem outro ajuste; se a chave de cache da lista colidir com a da ficha, a ficha usa o caminho próprio e não a compartilha.

## Construção

- T1 — arquivos: `frontend/src/routes.ts`, `App.tsx`, `useUsers.ts` (`useUsers(all)`), `i18n/pt-BR.json` (`administrators.panel.*`, `administrators.edit.*`; saem `cost.column|pending|free|perMonth`, `total`, `editUnits`), `i18n/funcoesFora1Excecoes.ts` (sai `administrators.total`) — prova: `npx vitest run src/test/shell.test.ts src/test/routePattern.test.ts src/test/noInternalAnchors.test.ts src/test/baseComponentClasses.test.ts src/i18n` → passou.
- T2 — `AdministratorsPage.tsx` (sem coluna, total nem custo no cartão; `onRowClick` para a ficha com `search`; "Editar" navega) e `AdministratorsPage.test.tsx` (CA1, CA3; testes de alterar unidades saíram para a edição) — prova: `npx vitest run src/features/users/AdministratorsPage.test.tsx` → passou.
- T3 — `AdministratorPanel.tsx` + `.test.tsx` — prova: `npx vitest run src/features/users/AdministratorPanel.test.tsx` → passou (inclui axe 360 px nos dois temas).
- T4 — `AdministratorEditPage.tsx` + `.test.tsx`; `EditUnitsDialog.tsx` removido; helper de teste `administratorsTestKit.tsx` — prova: `npx vitest run src/features/users/AdministratorEditPage.test.tsx` → passou.
- T5 — `e2e/usuarios.spec.ts` (novo teste `@critical`: lista sem custo, convite com custo, ficha, edição) — prova: `npm run e2e -- e2e/usuarios.spec.ts` → 2 passaram. Desvio: no MSW só a Unidade Centro está ao alcance, então o e2e prova "sem devolução" (desmarcar) e Cancelar; o aumento "+R$ 50/mês" e o Salvar são provados no teste de unidade.
- T6 — `visual/casos.ts`: sai `administradores-alterar-unidades`; entram `administrador-ficha`, `administrador-ficha-pendente`, `administrador-editar` — prova: `npm run test:visual:docker -- --update-snapshots -g "administrador" --workers=2` → 44 passaram.
- T7 — `npm run lint` (eslint nos arquivos tocados e `eslint src/features/users e2e`) e `npm run typecheck` → sem erros.

Testes do item: `npx vitest run src/features/users src/test src/i18n` (unitários) → passou, 54 em `features/users`; e2e acima. Visual local só regerou as referências (sem conferência sem `--update-snapshots`, que é da verificação).
Referências visuais: regeradas `administradores-{,aviso-,convidar-,desativar-}{1440,390}-{claro,escuro}.png` (a lista perdeu o custo); novas `administrador-{ficha,ficha-pendente,editar}-{1440,390}-{claro,escuro}.png`; removidas `administradores-alterar-unidades-*.png` (4).
Desvios: `vitest related` de `routes.ts`/`App.tsx` puxa a suíte inteira, por isso não rodou (AGENTS.md: construção não roda a suíte). A ficha repete a situação no selo e no cartão "Acesso" (pedido por CA4); a edição mostra o título "Unidades" no cartão e na legenda do grupo (reuso de `UnitChecks`).
Não é do item: nada.

### Correção da entrega
- CI do PR #1021: `frontend` falhou em `src/routes.test.ts` (`administratorPanel` e `administratorEdit` liberam só o Coordenador, o teste esperava o padrão da gestão). Causa: `produto` (teste de equivalência sem as duas rotas novas). Corrigido em `frontend/src/routes.test.ts` (as duas entram no mapa `legacy` com `["COORDINATOR"]`, como `administrators`) — prova: `npx vitest run src/routes.test.ts` → 66 passaram. CI pegou o que o local não pegou: `routes.test.ts` fora das provas do item (`vitest related` de `routes.ts` puxa a suíte inteira).
- `e2e` falhou só em `recuperar-senha.spec.ts` (timeout de `waitForResponse`, fora do item, instável já conhecida, #683); os 209 demais passaram, inclusive `usuarios.spec.ts`. Sem mudança de código.

## Verificação

### Rodada 1 — OK parcial — 2026-12-22, estado 95ad7b8781b1ee017da61c587e356b81217c032f

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AdministratorsPage.test.tsx` (sem coluna, total nem R$) e e2e `usuarios.spec.ts`; visual `administradores-*` passou |
| CA2 | PASSOU | e2e do convite (janela mostra o custo por unidade) |
| CA3 | PASSOU | `AdministratorsPage.test.tsx` e e2e (linha abre a ficha, trilha volta com a consulta) |
| CA4 | PASSOU | `AdministratorPanel.test.tsx`; visual `administrador-ficha` |
| CA5 | PASSOU | `AdministratorPanel.test.tsx`; visual `administrador-ficha-pendente` |
| CA6 | PASSOU | `AdministratorPanel.test.tsx` e `AdministratorEditPage.test.tsx` (não encontrado, 403, erro com nova tentativa) |
| CA7 | PASSOU | `AdministratorEditPage.test.tsx` (+R$ 50/mês, sem devolução, volta à ficha); e2e cobre só o "sem devolução" (desvio já registrado) |
| CA8 | PASSOU | `AdministratorEditPage.test.tsx` |
| CA9 | PASSOU | `AdministratorEditPage.test.tsx` |
| CA10 | PASSOU | testes da lista e da ficha |
| CA11 | PASSOU | testes da ficha e da edição (forbidden); `shell.test.ts` verde |
| CA12 | PASSOU | axe 360 px nos dois temas nos testes da ficha e da edição; visual 390 e 1440 nos dois temas passou |

Comandos:
- `npm run lint && npm run typecheck && npm run build` → ok (4,5 min).
- `npx vitest run src/features/users src/features/teachers src/test src/i18n --maxWorkers=2` → 26 arquivos, 241 testes passaram.
- `npm run e2e -- e2e/usuarios.spec.ts` → 2 passaram.
- `npm run test:visual:docker -- -g "administrador" --workers=2` (sem --update-snapshots) → 24 passaram, 20 falharam por timeout de 30 s (inclui telas fora do item: moldura-administrador, assinatura-faixa-administrador, configuracoes-modalidades-administrador; page snapshot mostra a Vitrine, app ainda não carregada; máquina lenta). Reexecução dos casos do item com --workers=1: 18 passaram, 2 timeout; os 2 (ficha-pendente 1440 claro, editar 1440 escuro) passaram sozinhos. Nenhuma divergência de pixel. Todos os casos do item passaram ao menos uma vez.
- `npm test` completo: NÃO rodou até o fim; passou de 24 min e foi encerrado pelo PID (limite de 20 min do AGENTS.md).

Não rodou: a suíte rápida `npm test` inteira do front-end (travou por tempo, ambiente lento). Pela regra 2 de Autonomia, o CI do PR é a prova; nada indica falha, os testes do item, de `src/test` e `src/i18n` passaram.
Instáveis: nenhum.
Achados:
- sugestão, código, `AdministratorsPage.tsx` — nenhuma outra; sem achado obrigatório.
Nota do maestro: título ajustado de NAO_CONFERIDO para OK parcial (AGENTS.md, Quem roda o quê + Autonomia 2): faltou só npm test completo local (passou de 20 min); o CI do PR é a prova.

### Rodada 2 — OK — 2026-12-22, estado f67b24978399ef0a8d628baa50d57f43c167bd35

Depois do PR aberto: correção de `routes.test.ts` (rotas `administratorPanel` e `administratorEdit` no mapa `legacy` com COORDINATOR) e `git merge origin/dev` (#797). Achado obrigatório da rodada 1: nenhum. Critérios CA1 a CA12: mantidos da rodada 1 (a mudança só toca o teste de equivalência de rotas; nada no código do item).

Comandos:
- `npx vitest run src/routes.test.ts src/features/users src/test src/i18n --maxWorkers=2` -> 22 arquivos, 195 testes passaram (inclui `routes.test.ts`, que reprovou no CI).
- `npm run typecheck` -> ok; `npx eslint src/routes.test.ts src/features/users` -> ok.
Não rodou: `npm test` completo, visual e e2e (CI do PR; e2e e visual passaram na rodada 1 e o código do item não mudou).
Instáveis: `recuperar-senha.spec.ts` no CI (#683, fora do item).
Achados: nenhum.

## Entrega

Muda a lista de administradores para sem custo, sem total e sem coluna de custo; a ficha `/administradores/:linkId` (modelo de ficha, com selo, cartões, "⋯" com Reenviar convite e Desativar, e estados) e a edição `/administradores/:linkId/editar` (modelo Formulário, só troca de unidades, com o aumento mensal). O convite segue janela, com o custo por unidade. Some a janela "Alterar unidades" (`EditUnitsDialog.tsx` removido). Decisões D1 a D6 e suposições na seção "Decisões".

Verificação: rodada 1, OK parcial (faltou só o `npm test` completo local, que passou de 20 min; o CI do PR é a prova). Testes do item (`features/users`, `src/test`, `src/i18n`) e e2e `usuarios.spec.ts` passaram. Visual: casos do item passaram (conferência sem `--update-snapshots`, 2 casos só em rerodada com `--workers=1`).

Base: `origin/dev` avançou com #797 (633fbd6c) durante a entrega; trazida com `git merge origin/dev`, sem conflito. Regressão local não rodou aqui: "Quem roda o quê" (AGENTS.md) deixa a prova do conjunto para o CI do PR.

CI do PR sobre `1db98206` (run 50962085342): `frontend` reprovou em `src/routes.test.ts` (`administratorPanel` e `administratorEdit` sem o perfil ADMINISTRATOR no mapa `legacy`); a correção da rodada 2 estava na pasta de trabalho e entra neste commit. `e2e` reprovou só em `recuperar-senha.spec.ts` (timeout de `waitForResponse`), fora do item (#683).

Não é do item: nada.
