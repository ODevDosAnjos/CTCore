# 635 — RF-ORG-04 · Bloco "Vale para todas as unidades" nas abas da unidade

Origem: issue #635 (Sprint 10.5 · Identidade visual; decisão 28 de `docs/auditoria/decisoes-canvas.md`, 19/11/2026). Branch: `item/635-vale-para-todas`.
Tempos: especificar 3 · construir 7 · verificar 12 (regressão 10; 1 rodada) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Em Configurações › Unidades › (unidade), cada uma das cinco abas (Dados, Cobrança, Lembretes, Divulgação, Permissões do Professor) termina com o cartão "Vale para todas as unidades", que mostra só para leitura as regras da organização que afetam aquela aba, lidas de `GET /organization` (sem cópia na unidade). O Coordenador vê "Alterar em Organização"; o Administrador não. Assim quem configura a unidade sabe o que não é dela e onde se muda.

Fora do escopo: a aba Regras da organização (issue #798; até lá as regras ficam na aba Geral); mudar regras, contrato, servidor ou MSW; editar regra da organização dentro da unidade.

## 2. Requisitos

- R1: Toda aba da configuração da unidade termina com o cartão "Vale para todas as unidades", só para leitura, com o conteúdo da aba:
  - Dados: as modalidades e a graduação são da organização;
  - Cobrança: "Prazo para bloquear por atraso" com o valor `rules.deactivationDays` em dias;
  - Lembretes: os textos dos lembretes são da organização (Organização › Textos);
  - Divulgação: "Guardar aulas experimentais sem matrícula" com `rules.trialRetentionMonths` em meses e "Treinar em outra unidade" com `rules.crossUnitTraining` (Sim, Não ou Depende do plano);
  - Permissões do Professor: a tabela de permissões dos perfis é fixa, com o link "Ver tabela de permissões" (D3).
- R2: Os valores do cartão vêm de `GET /organization` a cada abertura da tela, sem cópia na unidade; mudou a regra na organização, a unidade mostra o novo valor ao abrir de novo.
- R3: O Coordenador vê o link "Alterar em Organização", que leva à aba da Organização onde a regra está (D2); o Administrador não vê esse link.
- R4: O cartão tem os estados próprios: carregando, erro com "Tentar de novo" e, se a leitura for negada, não aparece; em nenhum caso trava o formulário da unidade (D4).
- R5: Textos nos arquivos pt-BR; o cartão funciona a 360 px e passa no axe nos dois temas.

## 3. Critérios de aceite

- CA1 (R1, R2): dado o Coordenador com `deactivationDays = 30` na organização, quando abre a aba Cobrança da unidade, então o cartão "Vale para todas as unidades" no fim da aba mostra "Prazo para bloquear por atraso" e "30 dias".
- CA2 (R1, R2): dado `trialRetentionMonths = 6` e `crossUnitTraining = "plan"`, quando abre a aba Divulgação, então o cartão mostra "6 meses" e "Depende do plano".
- CA3 (R1): quando abre as abas Dados, Lembretes e Permissões do Professor, então cada uma termina com o cartão e o texto da regra da aba; em Permissões do Professor há o link "Ver tabela de permissões" para `/configuracoes/unidades/:id/permissoes`, visto também pelo Administrador.
- CA4 (R2): dado o MSW respondendo `deactivationDays = 45` (regra mudada na organização), quando a tela da unidade é aberta, então Cobrança mostra "45 dias"; nada da unidade (`PATCH /units/...`) é enviado para isso.
- CA5 (R3): dado o Coordenador, quando abre Cobrança, Divulgação, Lembretes e Dados, então cada cartão tem "Alterar em Organização" apontando para `/configuracoes/organizacao?aba=geral` (Cobrança e Divulgação), `?aba=textos` (Lembretes) e `?aba=modalidades` (Dados).
- CA6 (R3): dado o Administrador, quando abre qualquer aba da unidade, então o cartão aparece com os mesmos valores e sem "Alterar em Organização".
- CA7 (R4): dado `GET /organization` falhando (500), quando abre a aba, então o cartão mostra o erro com "Tentar de novo", o formulário da unidade continua editável e salvável, e "Tentar de novo" com a API de volta mostra os valores.
- CA8 (R4): dado `GET /organization` respondendo 403, quando abre a aba, então o cartão não aparece e o resto da aba funciona.
- CA9 (R5): o cartão passa no axe nos temas claro e escuro, e a 360 px não há rolagem horizontal (e2e da tela).
- CA10 (R1, R3): segue o padrão de rotas e telas: `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e o e2e da tela abrindo dentro da moldura.

## 4. Plano técnico

- Dados: não muda.
- API: não muda. `GET /api/v1/organization` já devolve `rules` (`OrganizationView.rules` no `docs/openapi.yaml`) para Coordenador e Administrador (`PermissionTable`: `ORGANIZATION_SETTINGS` com `ALL_READ` para o Administrador); o MSW (`organizationAccess(false)` em `src/mocks/handlers.ts`) já faz o mesmo.
- Interface:
  - Componente a criar `frontend/src/features/units/OrganizationRulesCard.tsx`: `OrganizationRulesCard({ tab, unitId, state, coordinator })`, montado com `Section` de `@/components/Card` (título h2 "Vale para todas as unidades"), uma lista `dl` de linhas (rótulo e valor) ou um parágrafo, e o `Link` "Alterar em Organização" só com `coordinator`. Rótulos reutilizam `organization.rules.deactivationDays`, `organization.rules.trialRetentionMonths`, `organization.rules.crossUnitTraining` e `organization.rules.crossUnit.*`; valores como "30 dias" e "6 meses" em chaves novas com plural do i18next (`unitSettings.orgRules.days`, `unitSettings.orgRules.months`), porque `organization.rules.days` e `months` são só a palavra do sufixo. Carregando: `Skeleton` de `@/components/ui/skeleton`; erro: texto e botão "Tentar de novo" (`Button` secundário); 403: `null`.
  - Destino do link num só lugar, dentro do componente: Cobrança e Divulgação → `` `${hrefOf("organizationSettings")}?aba=geral` `` (D2), Lembretes → `?aba=textos`, Dados → `?aba=modalidades`. Permissões do Professor → `hrefOf("permissionsTable", { id: unitId })`, para os dois perfis.
  - `frontend/src/features/units/UnitSettingsPage.tsx`, função `Form`: chamar `useOrganization()` (de `@/features/organization/useOrganization`) uma vez, ler o perfil ativo como em `UnitsPage.tsx` (`session.links.find((l) => l.id === session.activeLinkId)?.role === "COORDINATOR"`, via `useSession`) e, na lista `tabs`, acrescentar `<OrganizationRulesCard tab=... />` depois do `content` de cada aba (`<>{conteúdo}<OrganizationRulesCard … /></>`, num `div` com `flex flex-col gap-4`), sem mexer no estado do formulário.
  - `frontend/src/features/units/UnitTeacherTab.tsx`: tirar o `Link` "Ver tabela de permissões" (passa para o cartão, D3). Sem `unitId` sobrando se não for mais usado.
  - `frontend/src/features/units/UnitRemindersTab.tsx`: tirar o `Link` "Editar textos" do `Banner` (o cartão leva à aba Textos, só para o Coordenador, D5); o texto `remindersStop` fica.
  - `frontend/src/i18n/pt-BR.json`: chaves novas em `unitSettings.orgRules` (`title`, `change`, `retry`, `error`, `modalities`, `reminderTexts`, `permissionsFixed`, `days`, `months`); apagar `unitSettings.editTexts` se ficar sem uso.
- Segurança: a barreira é o servidor (`OrganizationProfile.read` exige `ORGANIZATION_SETTINGS`; o Professor nem abre a tela, rota `UNIT_SETTINGS`). Esconder o link do Administrador é só para não mostrar o que ele não pode fazer; a escrita continua negada pelo `PATCH /organization` (403).
- Arquivos: a alterar `UnitSettingsPage.tsx`, `UnitTeacherTab.tsx`, `UnitRemindersTab.tsx`, `UnitTeacherTab.test.tsx` e `UnitRemindersTab.test.tsx` (se conferem o link tirado), `UnitSettingsPage.test.tsx`, `src/i18n/pt-BR.json`, `e2e/configuracao-unidade.spec.ts`, `visual/casos.ts`; a criar `OrganizationRulesCard.tsx` e `OrganizationRulesCard.test.tsx`. São 9 a 11 arquivos contáveis.
- Reuso: `useOrganization` (consulta e estados), `Section`, `Skeleton`, `Button`, `hrefOf`, `useSession`, rótulos de `organization.rules.*`; o harness `server`/`http` do MSW já usado em `UnitSettingsPage.test.tsx`.
- Riscos: (1) o cartão no fim das abas muda as referências visuais das abas da unidade (`configuracoes-unidade*`): regerar só esses casos, que são a tela do item; (2) a 1440 px os casos sem `fullPage` podem não mostrar o cartão; o caso novo do Administrador usa `fullPage`; (3) o teste `baseComponentClasses.test.ts` reprova classe de cor ou espaçamento passada a `Section`/`Button`: usar só props e as classes de layout já aceitas (`flex`, `gap`) fora dos componentes base; (4) comentário com "#635" quebra teste no front: escrever "issue 635".

## 5. Tarefas

- [x] T1: Criar `OrganizationRulesCard.tsx` com as cinco variantes, os estados (carregando, erro com "Tentar de novo", 403 sem cartão) e o link só para o Coordenador; chaves pt-BR em `unitSettings.orgRules`; teste unitário com axe nos dois temas — cobre CA1, CA2, CA3, CA5, CA6, CA7, CA8, CA9 (axe) — prova: `cd frontend && npx vitest run src/features/units/OrganizationRulesCard.test.tsx`
- [x] T2: Ligar o cartão em `UnitSettingsPage.tsx` (uma consulta a `/organization`, perfil ativo) e tirar os links que passam para o cartão de `UnitTeacherTab.tsx` e `UnitRemindersTab.tsx`, ajustando os testes dessas abas; em `UnitSettingsPage.test.tsx`, casos pela página com o MSW: Coordenador vê valores e o link, Administrador não vê o link, regra mudada no MSW aparece (sem `PATCH /units`), `/organization` 500 não trava o salvar — cobre CA1, CA4, CA5, CA6, CA7 — prova: `cd frontend && npx vitest run src/features/units/UnitSettingsPage.test.tsx src/features/units/UnitTeacherTab.test.tsx src/features/units/UnitRemindersTab.test.tsx`
- [x] T3: E2e em `e2e/configuracao-unidade.spec.ts`: a tela abre dentro da moldura, a aba Cobrança e a Divulgação mostram o cartão com os valores do MSW e "Alterar em Organização" leva à Organização; a 360 px sem rolagem horizontal; testes de rotas verdes — cobre CA9, CA10 — prova: `cd frontend && npm run e2e -- e2e/configuracao-unidade.spec.ts && npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts`
- [x] T4: Visual: em `visual/casos.ts`, caso novo `configuracoes-unidade-pagamentos-admin` (perfil `admin`, unidade do Administrador no MSW, `ADMIN_UNIT` `…000021`, aba Cobrança, `fullPage`) e regerar só os casos `configuracoes-unidade*` da tela do item que mudarem com o cartão — cobre CA6 (visual) — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade" --workers=2`, listando no arquivo do item cada referência regerada

## 6. Decisões

- D1: O cartão lê a organização na tela da unidade com o `useOrganization` existente, uma vez por abertura, e não acrescenta as regras ao `GET /units/{id}`. Motivo: o pronto pede valores "sem cópia" e a rota da organização já serve os dois perfis; nada muda no servidor, contrato nem MSW. Alternativa descartada: embutir `organizationRules` na resposta da unidade (mudaria contrato e servidor sem necessidade).
- D2: "Alterar em Organização" de Cobrança e Divulgação leva a `?aba=geral`, onde hoje fica o cartão "Regras da organização"; o destino fica num só lugar do componente para a issue 798 (aba Regras) trocar para `?aba=regras`. Alternativa: esperar a 798 (inverteria a ordem do marco).
- D3 (muda o comportamento): na aba Permissões do Professor o cartão não tem "Alterar em Organização" (a tabela de perfis é fixa, não há o que alterar) e leva o link "Ver tabela de permissões", que sai do fim da aba e passa para dentro do cartão, visível para os dois perfis. Alternativa: manter os dois links (repetido).
- D4: Falha ao ler a organização não trava a tela da unidade: só o cartão mostra o erro; 403 esconde o cartão (não deveria ocorrer com Coordenador ou Administrador). Motivo: o cartão é informativo e o formulário da unidade não depende dele.
- D5 (muda o comportamento): o botão "Editar textos" sai do aviso da aba Lembretes; o caminho para Organização › Textos passa a ser o "Alterar em Organização" do cartão, só para o Coordenador. O Administrador, que não altera textos (escrita só do Coordenador), deixa de ver esse botão. Alternativa: manter o botão para todos (repetiria o link e contrariaria "Alterar em Organização para o Coordenador").
- D6: O cartão é composição de feature (`Section` + lista), não peça nova da vitrine; não entra em `Vitrine.tsx`. Se a verificação entender que é variante nova, o ajuste é acrescentá-lo à vitrine nos dois temas.
- D7: Dados mostra só a frase "As modalidades e a graduação são da organização" com o link do Coordenador para `?aba=modalidades`; o link "Gerenciar modalidades da organização" da seção de modalidades continua, porque o RF-ORG-04 o pede na aba Dados.
- Suposição: "prazo para bloquear por atraso" é a regra `deactivationDays` (rótulo atual "Prazo para bloquear por atraso" em `organization.rules.deactivationDays`, 15 a 90 dias). Se for outra regra, muda só a chave lida no cartão de Cobrança.

## Construção

- T1 — arquivos: `frontend/src/features/units/OrganizationRulesCard.tsx` (novo), `OrganizationRulesCard.test.tsx` (novo), `src/i18n/pt-BR.json` (`unitSettings.orgRules.*`, com plural `days_one/_other` e `months_one/_other`; `unitSettings.editTexts` apagada, sem uso) — prova: `npx vitest run src/features/units/OrganizationRulesCard.test.tsx` → 20 passaram (CA1, CA2, CA3, CA5, CA6, CA7, CA8, carregando e axe nos dois temas a 360 px)
- T2 — arquivos: `UnitSettingsPage.tsx` (`useOrganization` uma vez no `Form`, perfil ativo pelo `useSession`, cartão no fim de cada aba), `UnitTeacherTab.tsx` (link "Ver tabela de permissões" e `unitId` saem), `UnitRemindersTab.tsx` ("Editar textos" sai do aviso), `UnitTeacherTab.test.tsx` (caso CA11 do link sai, coberto pelo cartão), `UnitRemindersTab.test.tsx` (CA14 confere que o atalho saiu), `UnitSettingsPage.test.tsx` (handler de `/organization` no `setup` e 5 casos: CA1/CA5, CA6, CA4 sem escrita em `/units`, CA7 com 500 e PUT gravando, CA8 com 403) — prova: `npx vitest run src/features/units/UnitSettingsPage.test.tsx src/features/units/UnitTeacherTab.test.tsx src/features/units/UnitRemindersTab.test.tsx` → 87 passaram
- T3 — arquivos: `frontend/e2e/configuracao-unidade.spec.ts` (teste novo: moldura, Cobrança "30 dias", Divulgação "6 meses" e "Depende do plano", cartão nas cinco abas a 360 px sem rolagem horizontal, "Alterar em Organização" abre Organização) — prova: `npm run e2e -- e2e/configuracao-unidade.spec.ts` → 5 passaram (inclui o de tabela de permissões, que agora clica o link dentro do cartão); `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts src/i18n` → 278 passaram
- T4 — arquivos: `frontend/visual/casos.ts` (caso `configuracoes-unidade-pagamentos-admin`, Administrador, unidade Centro `…000021`, aba Cobrança, `fullPage`) — prova: `npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade" --workers=2` → 56 passaram; imagem do Administrador conferida (cartão com "30 dias", sem "Alterar em Organização")

Testes do item: os quatro comandos acima, verdes; também `npm run lint` → ok, `npm run typecheck` → ok, `npx vitest run telasCanvas tokens` → 299 passaram.
Regressão: não roda nesta fase (AGENTS.md, "Quem roda o quê").
Desvios:
- Carregando e "Tentar de novo" reutilizam `states.loadingCard` e `states.retry` em vez de chaves novas `unitSettings.orgRules.retry`; os valores ganharam a forma plural do i18next (`days_one/_other`, `months_one/_other`) para "1 dia" e "1 mês".
- Em Dados, Lembretes e Permissões do Professor (texto fixo) a falha de `GET /organization` não mostra erro: o texto não depende da leitura; o erro com "Tentar de novo" aparece só em Cobrança e Divulgação, que mostram valores lidos. O 403 esconde o cartão em todas as abas (CA8).
- A tabela de abas passou a usar `as const` para o `tab` do cartão ser tipado, sem mudar as abas.
Referências visuais (todas da tela do item, configuracoes-unidade*; a 1440 px os casos sem `fullPage` de Cobrança e Lembretes não mudaram porque o cartão fica abaixo da dobra):
- novas: `configuracoes-unidade-pagamentos-admin-{1440,390}-{claro,escuro}.png`
- regeradas (cartão no fim da aba): `configuracoes-unidade-dados-*`, `configuracoes-unidade-lembretes-desligado-*`, `configuracoes-unidade-links-*`, `configuracoes-unidade-professor-*` (os quatro arquivos de cada, 1440/390 × claro/escuro)
Arquivos contáveis: 11 (código, testes, i18n, e2e e casos visuais).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 04/12/2026, estado 992ab7da62869dd85e9842b9192fca4aaa215b13

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `UnitSettingsPage.test.tsx` "CA1, CA5" (Cobrança: "Prazo para bloquear por atraso" e "30 dias" pela página com MSW); `OrganizationRulesCard.test.tsx` CA1; e2e novo confere "30 dias" no cartão |
| CA2 | PASSOU | `OrganizationRulesCard.test.tsx` CA2 ("6 meses", "Depende do plano"; Sim/Não e singular); e2e confere "6 meses" e "Depende do plano" na Divulgação |
| CA3 | PASSOU | `OrganizationRulesCard.test.tsx` CA3 (textos de Dados, Lembretes e Permissões; link `/configuracoes/unidades/u1/permissoes` para os dois perfis); `UnitSettingsPage.test.tsx` CA6 (Administrador vê o link); e2e "tabela de permissões" clica o link dentro do cartão |
| CA4 | PASSOU | `UnitSettingsPage.test.tsx` CA4: MSW com `deactivationDays = 45` mostra "45 dias" e nenhuma escrita em `/units` (escuta `request:start`) |
| CA5 | PASSOU | `OrganizationRulesCard.test.tsx` CA5 (4 abas, `?aba=geral/geral/textos/modalidades`) e `UnitSettingsPage.test.tsx` "CA1, CA5" pela página |
| CA6 | PASSOU | `OrganizationRulesCard.test.tsx` CA6 (5 abas sem o link, mesmos valores); `UnitSettingsPage.test.tsx` CA6 com ADMINISTRATOR; caso visual `configuracoes-unidade-pagamentos-admin` |
| CA7 | PASSOU | `UnitSettingsPage.test.tsx` CA7: 500 mostra a mensagem, o PUT da unidade grava "Unidade Nova", "Tentar de novo" traz "30 dias" |
| CA8 | PASSOU | `UnitSettingsPage.test.tsx` CA8 (403 sem cartão, "Salvar alterações" presente); `OrganizationRulesCard.test.tsx` CA8 |
| CA9 | PASSOU | axe nos dois temas a 360 px em `OrganizationRulesCard.test.tsx`; e2e percorre as cinco abas a 360 px com `scrollWidth <= 360` |
| CA10 | PASSOU | `npm test` (inclui `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `baseComponentClasses.test.ts`) verde; e2e abre a tela dentro da moldura (navegação visível) |

Comandos (frontend; backend não tocado):
- `npm run lint` → ok; `npm run typecheck` → ok; `npm run build` → ok
- `npm test` → 290 arquivos, 3378 testes passaram (inclui os testes do item)
- `npm run e2e -- e2e/configuracao-unidade.spec.ts` → 5 passaram
- `npm run test:visual:docker -- -g "configuracoes-unidade" --workers=2` (sem `--update-snapshots`) → 56 passaram, todos os casos `configuracoes-unidade*` (inclusive o novo `configuracoes-unidade-pagamentos-admin` e os regerados `-dados`, `-lembretes-desligado`, `-links`, `-professor`) batem com as referências da pasta de trabalho; nenhum arquivo versionado mudou
- Logs: pasta temporária da sessão (fora do repositório)

Visual do item: Visual local: configuracoes-unidade* (56 capturas, 1440/390 × claro/escuro) → passou. Referências regeradas só da tela do item (lista em "Construção"); suíte inteira fica para o CI.
Especificação × card: os cinco conteúdos mínimos, o "sem cópia", o link só do Coordenador e o teste de tela com casos visuais viraram R1 a R5 e CA1 a CA10; nada contraria a issue nem o RF-ORG-04 nem a decisão 28.
Instáveis: nenhum.
Achados:
- sugestão, código, `frontend/src/features/units/OrganizationRulesCard.tsx` (`RulesState = { status: string; … }`) — o `status` aceita qualquer texto; tipar como `"loading" | "ready" | "error" | "forbidden"` (ou derivar de `ReturnType<typeof useOrganization>`) faria o compilador pegar um estado novo esquecido.
- sugestão, código, `OrganizationRulesCard.tsx`, abas Dados/Lembretes/Permissões — com `GET /organization` em erro o cartão mostra o texto fixo sem aviso (desvio registrado em "Construção"); aceitável porque o texto não depende da leitura.

## Entrega

- O que muda: cartão "Regras da organização" (`OrganizationRulesCard.tsx`) nas abas da unidade, com os valores de `GET /organization` sem cópia na unidade: Cobrança (prazo para bloquear por atraso), Divulgação (guardar aulas experimentais e treinar em outra unidade), Dados, Lembretes e Permissões do Professor (textos fixos). "Alterar em Organização" aparece só para o Coordenador; o link "Ver tabela de permissões" passa para dentro do cartão e fica visível aos dois perfis. "Editar textos" sai do aviso da aba Lembretes.
- Como foi verificado: testes unitários do cartão (axe nos dois temas a 360 px) e da página com MSW (CA1 a CA8); e2e de `configuracao-unidade.spec.ts` (5 passam, inclui a rolagem a 360 px); `shell`, `noInternalAnchors`, `routePattern` e `baseComponentClasses` verdes; visual local das 56 capturas `configuracoes-unidade*` batendo com as referências, com o caso novo `configuracoes-unidade-pagamentos-admin` e as referências regeradas do cartão no fim da aba.
- Decisões: o cartão lê a organização com o `useOrganization` existente, sem acrescentar as regras à resposta da unidade (D1); "Alterar em Organização" leva a `?aba=geral` até a issue 798 criar a aba Regras (D2); Permissões do Professor não tem "Alterar em Organização" (D3); falha de leitura não trava a tela da unidade (D4).
- Limitações: o cartão de Dados, Lembretes e Permissões mostra o texto fixo mesmo com `GET /organization` em erro (desvio registrado em "Construção"); sugestão de tipar `status` do cartão como união de literais segue aberta na verificação.
- Regressão: a base `dev` não avançou desde a verificação; a regressão ficou para o CI do PR.
