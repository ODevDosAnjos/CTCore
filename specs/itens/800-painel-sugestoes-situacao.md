# 800 — Painel da plataforma: sugestões com troca de situação

Origem: issue #800 (Sprint 18), `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-AJU-06), `docs/especificacao/17-painel-da-plataforma.md` (RN-PNL-10, RF-PNL-08 como vizinho), item #797 (`specs/itens/797-sugestoes-da-gestao.md`, D5) e #137 (Painel). Branch: `item/800-painel-sugestoes-situacao`.
Tempos: especificar 5 · construir 106 (3 rodadas) · verificar 98 (regressão 78; 3 rodadas) · entregar 4

## 1. Objetivo

Dar à equipe da plataforma (Dono e Suporte) a tela Plataforma › Sugestões: a lista de todas as sugestões enviadas pelas gestões (#797), com organização, área, texto e data, filtro por situação e por área, e a troca de situação (Recebida, Em análise, Planejada, Feita, Não vai entrar). A pessoa que sugeriu vê a nova situação na aba Sugestões de Novidades. Substitui o script do dono (`infra/scripts/suggestion-status.sh`).

Fora do escopo: aviso à pessoa quando a situação muda; responder à sugestão; editar o texto; apagar; busca por texto; qualquer mudança na aba Sugestões da gestão (já pronta na #797).

## 2. Requisitos

- R1 (RF-PNL-13, novo): `GET /platform/suggestions` devolve, paginado e da mais nova para a mais antiga, todas as sugestões de todas as organizações com `id`, organização (`organizationId`, `organizationName`), `area`, `text`, `status`, `createdAt`, e `total`; aceita filtro `status` e `area`. Só a equipe ativa da plataforma (Dono e Suporte); os demais, 403. (D1)
- R2: `PUT /platform/suggestions/{id}/status` com `{ status }` troca a situação entre as cinco (`RECEIVED`, `IN_REVIEW`, `PLANNED`, `DONE`, `WONT_DO`); valor fora da lista dá 400 com o campo, id inexistente 404; só a equipe ativa (403 aos demais). Qualquer situação pode ir para qualquer outra. (D2)
- R3: a troca grava `updated_at` e entra na auditoria da plataforma (`suggestion.status_changed`, com a situação anterior e a nova, sem o texto da sugestão), com o ator da equipe; trocar para a mesma situação não grava nada nem audita (204).
- R4: a pessoa que sugeriu vê a nova situação em `GET /suggestions` (#797) na aba Sugestões.
- R5: o painel não mostra o nome nem o e-mail da pessoa que sugeriu, só a organização (RN-PNL-01). (D3)
- R6: a tela Plataforma › Sugestões (`/plataforma/sugestoes`) lista em tabela (cartões no celular) com filtros de situação e de área no endereço (RNF-56), a troca de situação em cada linha, e os quatro estados; só aparece no menu da equipe, e o servidor é a barreira.
- R7: a tela funciona a partir de 360 px, passa no axe nos dois temas e tem caso no teste visual.
- R8: o script `suggestion-status.sh` deixa de ser o caminho (o papel operacional ganha `update` só em `status` e `updated_at`); a especificação, o OpenAPI e o MSW mudam junto.

## 3. Critérios de aceite

- CA1 (R1): dado Dono ou Suporte, quando lista, então 200 com as sugestões de duas organizações, da mais nova para a mais antiga, cada uma com o nome da organização; sem o nome nem o e-mail de quem enviou.
- CA2 (R1): dado Coordenador, Administrador, Professor, conta sem vínculo e fora da equipe, ou membro desativado da equipe, quando lista ou troca, então 403 (401 sem sessão) e nada muda.
- CA3 (R1): dado `status=PLANNED` e/ou `area=finance`, quando lista, então só as que casam; `status` ou `area` fora da lista dá 400 com o campo; `page`/`size` seguem o limite padrão (size fora de 25, 50, 100 dá 400) e o `total` é o do filtro.
- CA4 (R2, R3, R4): dado uma sugestão `RECEIVED`, quando o Dono troca para `IN_REVIEW`, então 204, `GET /suggestions` da conta que sugeriu mostra `IN_REVIEW`, `updated_at` mudou e há `suggestion.status_changed` em `audit_log` com ator da equipe, situação anterior e nova, sem o texto; o Suporte também troca.
- CA5 (R2): dado `status` fora das cinco ou ausente, então 400 com `status` e nada muda; dado id inexistente, então 404; dado a mesma situação, então 204 sem nova linha de auditoria.
- CA6 (R8): dado o banco, quando o papel operacional faz `update` de `status` e `updated_at`, então passa; `update` de `body` ou `delete` continua negado; o `check` das cinco situações continua valendo.
- CA7 (R6): dado a equipe, quando abre `/plataforma/sugestoes`, então vê a tabela com organização, área, texto, data e a situação em seletor; trocar mostra o aviso "Situação atualizada" e a linha com a nova situação; erro da troca mostra mensagem e mantém a situação anterior.
- CA8 (R6): dado filtro de situação e de área escolhidos, então a lista filtra e o endereço leva `?situacao=...&area=...` (recarregar mantém); "Limpar" volta à lista toda.
- CA9 (R6): dado a tela, quando carrega, mostra o carregando; sem sugestões (ou filtro sem resultado), estado vazio; falha da lista, erro com "Tentar de Novo"; 403, o estado de sem permissão padrão.
- CA10 (R6): dado Dono e Suporte, quando abrem o painel, então o menu tem o item Sugestões; dado conta de gestão, `/plataforma/sugestoes` mostra "página não encontrada" (como as demais rotas do painel).
- CA11 (R7): dado a tela em 360 px e 1280 px, nos dois temas, então zero violações do axe e sem rolagem horizontal; os casos `plataforma-sugestoes` (com dados) e `plataforma-sugestoes-vazio` do teste visual conferem as referências.
- CA12 ("segue o padrão de rotas e telas"): `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes e um e2e abre a tela dentro da moldura do painel.
- CA13 (R8): `OpenApiContractTest` e `ContractRoutesTest` passam com as duas rotas novas no `docs/openapi.yaml`, e os handlers MSW batem com ele.

## 4. Plano técnico

- Especificação (primeiro): `docs/especificacao/17-painel-da-plataforma.md` ganha RF-PNL-13 (sugestões: lista, filtros, troca de situação, Dono e Suporte, auditoria) e o Pronto quando; `docs/especificacao/15-inicio-atencao-e-busca.md` RF-AJU-06 troca "depois, pelo painel (`17`)" por "pelo painel (RF-PNL-13)", sem script.
- Dados: migração `V108__suggestion_status_update.sql` (próximo número livre da `dev`; conferir com `bash infra/scripts/numeracao.sh`): `grant update (status, updated_at) on suggestion` ao papel operacional, pelo mesmo laço de `grantee` da V107 (colunas só, nunca `body`; `delete` segue negado). Reversão manual: `revoke update on suggestion from <papel>`. Sem tabela nova; sem RLS (tabela da plataforma).
- API (`docs/openapi.yaml`): `GET /api/v1/platform/suggestions?page&size&status&area` → `{ items: [{ id, organizationId, organizationName, area, text, status, createdAt }], page, size, total }`; `PUT /api/v1/platform/suggestions/{id}/status` corpo `{ status }` → 204, erros 400, 403, 404. Conta e papel vêm da sessão; a equipe é conferida por `PlatformStaff.require`.
- Back-end: criar `backend/src/main/java/br/com/ctcore/platform/PlatformSuggestions.java` (serviço: `list(who, status, area, PageRequest)` com `staff.require`, join de `suggestion` com `organization` (nome); `changeStatus(who, id, status)` com `staff.require`, `transactions.provision(null, ...)` como `PlatformReleaseNotes`, `select ... for update`, `update suggestion set status, updated_at`, `audit.record` com `staff.actor(who)` e fatos `{status}` antes e depois) e `PlatformSuggestionsController.java` (`@RequestMapping("/api/v1/platform/suggestions")`, fino). Reusar `PageRequest`/`PageResponse` (como `Suggestions.list`), `ApiValidationException`, `ApiStatusException(ErrorCode.NOT_FOUND)`. Constantes de situação e de área: reusar as de `Suggestions` (tornar visíveis no pacote ou públicas) em vez de repetir listas.
- Interface: criar `frontend/src/features/platform/{PlatformSuggestionsPage.tsx,PlatformSuggestionsPage.test.tsx,usePlatformSuggestions.ts}`: `ListPage` (como `PlatformOrganizationsPage`) com `cacheKey="platform-suggestions"`, `filterKeys={["situacao","area"]}` e as opções em `sections`/filtros no estilo de `PayablesPage` (conferir a forma na construção), colunas Organização, Área (`menu.groups.<id>`), Sugestão, Data, Situação; a Situação é um `Select` por linha que chama o `PUT` (invalida a lista, aviso pelo `ToastProvider` da moldura); cartão (`RowCard`) no celular com o mesmo seletor. Alterar: `frontend/src/routes.ts` (`{ id: "platformSuggestions", path: "/plataforma/sugestoes", area: "platform" }`), `frontend/src/App.tsx` (rota com `PlatformRoute`), `frontend/src/features/platform/PlatformShell.tsx` (item "Sugestões" no menu, ícone `Lightbulb`, para toda a equipe; `activeId` por prefixo), `frontend/src/i18n/pt-BR.json` (`platform.menu.suggestions`, `platform.suggestions.*`, reaproveitando `news.suggestions.status.*` para os rótulos de situação), `frontend/src/mocks/` (novo `platformSuggestions.ts` montado em `handlers.ts`, lendo/gravando a mesma memória de `mocks/suggestions.ts` para a nova situação aparecer na aba da gestão; 403 para quem não é da equipe), `frontend/visual/casos.ts` (casos `plataforma-sugestoes` e `plataforma-sugestoes-vazio`, dois temas, 1440 e 390). Texto de tela sempre no pt-BR; rótulo da situação com o `Badge`/`status-tone` já existente.
- Scripts: `infra/scripts/suggestion-status.sh` e seu `.test.sh` continuam (útil como contingência); o comentário do script diz que o caminho normal é o painel. Não remover.
- Testes a criar: `backend/src/test/java/br/com/ctcore/platform/PlatformSuggestionsIT.java` (CA1 a CA5, com `PlatformBase`) e ajuste de `SuggestionIT` onde ele afirma que o papel operacional não tem `update` (CA6); `frontend/e2e/plataforma-sugestoes.spec.ts` (ou um trecho em `plataforma.spec.ts`).
- Segurança: permissão de equipe no servidor em toda rota (`staff.require`); a tabela não tem RLS, então o isolamento é o próprio acesso só da equipe, provado pelos 403 (papéis de gestão, sem vínculo, equipe desativada); entrada validada na borda (lista fechada de situação e de área); o texto da sugestão é exibido como texto no front e não vai para a auditoria nem para o log; auditoria sem o texto.
- Riscos: (a) o `grant` por coluna precisa valer para o papel realmente usado nas IT e no back-end local (conferir com o papel real, CA6); (b) o MSW da gestão e o do painel compartilham a memória, senão a nova situação não aparece na aba da gestão no e2e; (c) o Suporte também troca (D1): se o dono quiser só o Dono, é trocar `require` por `requireOwner` e esconder o seletor; (d) número da migração repetido com outro item (numeracao.sh).

## 5. Tarefas

Etapa 1 · especificação, servidor e contrato

- [x] T1: atualizar `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-13 e Pronto quando) e `15-inicio-atencao-e-busca.md` (RF-AJU-06) — não cobre critério: a regra muda primeiro na especificação — prova: leitura do diff.
- [x] T2: migração `V108__suggestion_status_update.sql` — cobre CA6 — prova: `bash infra/scripts/numeracao.sh` e a IT da T3.
- [x] T3: `PlatformSuggestions` e `PlatformSuggestionsController` (lista com filtros e paginação; troca de situação com auditoria) e `PlatformSuggestionsIT` (inclui 403, 401, 400, 404, mesma situação, `GET /suggestions` da gestão vendo a nova situação, `audit_log` sem o texto), ajuste do `SuggestionIT` — cobre CA1, CA2, CA3, CA4, CA5, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PlatformSuggestionsIT,SuggestionIT,SuggestionIsolationIT' -Djacoco.skip=true`
- [x] T4: contrato em `docs/openapi.yaml` (GET e PUT, esquemas, erros) e comentário do `suggestion-status.sh` — cobre CA13 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

Etapa 2 · tela

- [x] T5: `usePlatformSuggestions.ts`, MSW `platformSuggestions.ts` em `handlers.ts` (memória compartilhada com `suggestions.ts`; 403 fora da equipe; filtros e 400) e seu teste — cobre CA3, CA13 (lado MSW) — prova: `npx vitest run src/mocks/platformSuggestions.msw.test.ts`
- [x] T6: `PlatformSuggestionsPage` (lista, filtros no endereço, troca de situação, quatro estados), rota, `App.tsx`, item de menu do `PlatformShell`, textos pt-BR e `PlatformSuggestionsPage.test.tsx` — cobre CA7, CA8, CA9, CA10 — prova: `npx vitest run src/features/platform`
- [x] T7: e2e (equipe entra, abre Sugestões na moldura, filtra, troca a situação; Suporte vê o item; 360 px e axe nos dois temas) e padrão de rotas — cobre CA10, CA11, CA12 — prova: `npm run e2e -- e2e/plataforma-sugestoes.spec.ts` e `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts`
- [x] T8: casos `plataforma-sugestoes` e `plataforma-sugestoes-vazio` no teste visual; gerar só essas referências — cobre CA11 — prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-sugestoes" --workers=2` e depois sem `--update-snapshots`; as referências das outras telas do painel não mudam (o menu ganha um item: se mudarem, investigar e registrar, exceção 2 de "Escopo das telas" só se a moldura do painel mudar de fato).

## 6. Decisões

- D1 (muda o comportamento): Dono e Suporte veem e trocam a situação (`staff.require`). Motivo: a issue diz "só a equipe da plataforma acessa"; sugestão é retorno de produto, sem dado de pessoa nem alteração dentro de uma organização, então não cai na restrição de liberação do Suporte (RN-PNL-03). Alternativa: só o Dono (como Avisos, RF-PNL-08); descartada pelo texto da issue.
- D2 (muda o comportamento): qualquer situação pode ir para qualquer outra, inclusive voltar. Motivo: o dono muda por script hoje sem ordem; travar o fluxo exigiria regra que a especificação não traz. Alternativa: só avançar; descartada.
- D3: o painel mostra a organização e não a pessoa que sugeriu (a issue pede "organização, área, texto e data"). Motivo: RN-PNL-01 (dados de pessoa só no acesso de suporte).
- D4: sem busca por texto e sem aviso à pessoa na troca (a issue não pede); filtros só de situação e área. Aviso na troca fica como sugestão de issue futura.
- D5: o `update` do papel operacional é por coluna (`status`, `updated_at`), para o back-end nunca poder alterar o texto, a conta nem a organização; `delete` continua negado.
- D6: o script `suggestion-status.sh` fica como contingência, só com o comentário atualizado ("substituído pelo painel"); remover seria perder uma saída se o painel estiver fora.
- D7: rota `/plataforma/sugestoes` e item de menu "Sugestões" visível a toda a equipe; a RF-PNL-13 é nova e sai na especificação da T1.
- Suposição: o mesmo `size` padrão da lista de organizações (25, 50, 100) vale aqui; se a `PageRequest` usada tiver outro limite, vale o dela.

## Construção

- T1 — arquivos: `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-13 e Pronto quando), `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-AJU-06 sem script) — prova: leitura do diff.
- T2 — arquivos: `backend/src/main/resources/db/migration/V108__suggestion_status_update.sql` (grant de update só em `status` e `updated_at` pelo laço de `grantee` da V107, mais a função `platform_suggestion_rows`) — prova: `bash infra/scripts/numeracao.sh` → ok; IT da T3 → CA6 passa.
- T3 — arquivos: `platform/PlatformSuggestions.java`, `platform/PlatformSuggestionsController.java`, `suggestion/Suggestions.java` (`STATUSES` e `isArea` públicos), `PlatformSuggestionsIT.java` (novo), `SuggestionIT.java` e `SuggestionBase.java` (NOW/NOON `protected`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PlatformSuggestionsIT,SuggestionIT,SuggestionIsolationIT' -Djacoco.skip=true` → SuggestionIT 7 e PlatformSuggestionsIT 6 passam (SuggestionIsolationIT rodou na 1ª execução junto; a 1ª execução tinha 4 falhas só do portão de 2FA no teste novo, corrigido; depois rodou só `PlatformSuggestionsIT` → 6 de 6).
- T4 — arquivos: `docs/openapi.yaml` (GET e PUT, `PlatformSuggestion`, `PlatformSuggestionList`), `infra/scripts/suggestion-status.sh` (comentário) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, BUILD SUCCESS.
- T5 — arquivos: `usePlatformSuggestions.ts`, `mocks/suggestions.ts` (rotas do painel na mesma memória da gestão; mais três sugestões de outras organizações, de contas diferentes), `mocks/handlers.ts`, `mocks/platformSuggestions.msw.test.ts` — prova: `npx vitest run src/mocks/platformSuggestions.msw.test.ts src/mocks/suggestions.msw.test.ts` → passam.
- T6 — arquivos: `PlatformSuggestionsPage.tsx`, `PlatformSuggestionsPage.test.tsx`, `routes.ts`, `App.tsx`, `PlatformShell.tsx` (item Sugestões para toda a equipe), `components/layout/icons.ts` (`Lightbulb`), `i18n/pt-BR.json` — prova: `npx vitest run src/features/platform` → passam (12 do teste novo).
- T7 — arquivos: `e2e/plataforma-sugestoes.spec.ts` (novo), `e2e/plataforma.spec.ts` (menu com Sugestões), `PlatformHomePage.test.tsx` (menu com Sugestões) — prova: `npm run e2e -- e2e/plataforma-sugestoes.spec.ts e2e/plataforma.spec.ts` → 4 passam (inclui 360 px e axe nos dois temas); `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts src/test/telasCanvas.test.ts src/test/tokens.test.ts src/mocks src/features/news src/features/platform` → 90 arquivos, 971 testes passam.
- T8 — arquivos: `visual/casos.ts` (dois casos) e as referências abaixo — prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-sugestoes" --workers=2` → 8 gerados; conferência sem `--update-snapshots` de `plataforma-` → 29 passaram e 7 divergiram só pelo item novo do menu (ver desvios), depois regeradas.

Testes do item: `npm run lint` e `npm run typecheck` sem erro; os comandos acima. Regressão local não rodada (é da verificação).
Desvios:
- A lista do painel lê pela função `platform_suggestion_rows` (V108), não por join direto: `organization` tem RLS e o papel operacional só enxerga a organização ativa; é o mesmo caminho de `platform_organization_rows` (V97). Não estava no plano; sem isso o nome da organização não sai.
- O teste `PlatformSuggestionsIT` estende `SuggestionBase` (MockMvc, relógio móvel, conta de gestão) e não `PlatformBase`; foi preciso ligar as duas etapas das contas de teste (o portão de 2FA responde 403 antes da permissão).
- O menu da moldura da plataforma ganhou o item Sugestões (D7): as referências de todas as telas do painel com menu visível mudaram só por esse item (exceção 2 de "Escopo das telas", moldura do painel). Imagens conferidas por `plataforma-sugestoes-1440-claro` (menu com Sugestões ativo).
- Primeiras execuções do visual em Docker falharam em `sairDaMoldura` (carga a frio do Vite) e passaram ao repetir; não é do item.
Referências visuais: novas `plataforma-sugestoes-{1440,390}-{claro,escuro}.png` e `plataforma-sugestoes-vazio-{1440,390}-{claro,escuro}.png`; regeradas pelo item novo do menu: `plataforma-avisos-1440-{claro,escuro}`, `plataforma-avisos-notas-1440-{claro,escuro}`, `plataforma-avisos-novo-1440-{claro,escuro}`, `plataforma-organizacao-1440-{claro,escuro}`, `plataforma-organizacao-acoes-1440-{claro,escuro}`, `plataforma-organizacoes-1440-claro`.
Não é do item: nenhum.

### Correção da rodada 1
- 3 referências do painel regeradas pelo item novo do menu (exceção 2 de "Escopo das telas", moldura do painel) — arquivos: `frontend/visual/referencias/plataforma-inicio-1440-{claro,escuro}.png`, `plataforma-organizacoes-1440-escuro.png` (as de 390 não mudaram: sem menu visível) — prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-inicio|plataforma-organizacoes" --workers=2` → gerou; conferência sem `--update-snapshots` de `plataforma-` → 31 passaram e 5 falharam por timeout de carga a frio do Vite em `abrir` (`plataforma-inicio 1440` x2, `plataforma-sugestoes 1440 claro`, `plataforma-avisos 1440 escuro`, `plataforma-avisos 390 claro`); repetidas, 6 de 6 passam. Causa da rodada: produto (referência esquecida). Nenhum outro caso fora do prefixo `plataforma-` usa o menu da plataforma.
- Referências visuais regeradas nesta correção: `plataforma-inicio-1440-{claro,escuro}`, `plataforma-organizacoes-1440-escuro`.

### Correção da entrega
- CI (job `frontend`, `test:cov`) reprovou `semWhatsapp.test.ts` (RNF-42): `mocks/suggestions.ts` citava WhatsApp numa sugestão de exemplo criada pelo item. Causa da rodada: produto. CI pegou o que o local não pegou: varredura RNF-42 em dado de MSW. Arquivos: `frontend/src/mocks/suggestions.ts` (texto "por link enviado por mensagem") — prova: `npx vitest run src/test/semWhatsapp.test.ts src/mocks` → 530 passam.
- Referências visuais regeradas (o texto aparece na tela): `plataforma-sugestoes-{1440,390}-{claro,escuro}` — prova: `test:visual:docker -- --update-snapshots -g "plataforma-sugestoes "` → 4 gerados; sem `--update-snapshots`, `plataforma-sugestoes` → 8 passam; `novidades-sugestoes` não mudou (16 passaram antes da regeração).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-22, estado f2b529f3ca57c34133b49685bc38b4e4c1737ae5

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA5 | PASSOU | `PlatformSuggestionsIT` 6 de 6 (403, 401, 400, 404, mesma situação, auditoria sem texto, GET da gestão vê a nova situação) |
| CA6 | PASSOU | `SuggestionIT` 7 de 7 (update de status/updated_at passa; body e delete negados), `SuggestionIsolationIT` 3 de 3 |
| CA7 a CA10 | PASSOU | `PlatformSuggestionsPage.test.tsx` (8 casos) + `src/features/platform` verdes; e2e 4 de 4 |
| CA11 | NÃO PASSOU | e2e 360 px e axe nos dois temas passam, mas o visual dos casos do item e da moldura reprova: 3 referências do painel não foram regeradas (ver achado) |
| CA12 | PASSOU | `shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`, `telasCanvas`, `tokens` verdes; e2e abre a tela na moldura |
| CA13 | PASSOU | `OpenApiContractTest,ContractRoutesTest` 7 de 7; `platformSuggestions.msw.test.ts` verde |

Comandos:
- `bash infra/scripts/numeracao.sh` ok; `npm run lint`, `npm run typecheck`, `npm run build` sem erro.
- `mvnw verify -Dit.test='PlatformSuggestionsIT,SuggestionIT,SuggestionIsolationIT'` 16 de 16, BUILD SUCCESS.
- `npm run e2e -- e2e/plataforma-sugestoes.spec.ts e2e/plataforma.spec.ts` 4 passam.
- `npx vitest run` de `features/platform`, `features/teachers/TeacherNewPage`, mocks de sugestões, shell/rotas/tokens: 14 arquivos, 448 testes passam.
- `npm test` (suíte inteira) passou do limite de 20 minutos nesta máquina (processo encerrado); só vi 1 falha, em `TeacherNewPage.test.tsx` (timeout de 20 s sob carga, arquivo que o item não toca), que passou isolada. Não rodou inteiro; o CI do PR é a prova.
- `mvnw test` (rápidos do back-end) não rodou: não é necessário para o resultado desta rodada, refazer na próxima.
- `npm run test:visual:docker -- -g "plataforma-" --workers=2`: 33 passaram, 3 falharam (abaixo).

Achados:
- obrigatório, código, `frontend/visual/referencias/plataforma-inicio-1440-claro.png`, `plataforma-inicio-1440-escuro.png`, `plataforma-organizacoes-1440-escuro.png` — esperado: referências regeradas porque o menu da moldura da plataforma ganhou o item Sugestões (exceção 2 de "Escopo das telas"), como foi feito para as outras telas do painel; observado: as 3 referências continuam sem o item e divergem (a diferença do `plataforma-inicio-1440-claro` é só o novo item "Sugestões" no menu); evidência: visual local, 3 falhas, 33 passes; corrigir: `npm run test:visual:docker -- --update-snapshots -g "plataforma-inicio" --workers=2` e `-g "plataforma-organizacoes"` (conferir a imagem de diferença, regerar só essas), registrar no item e na lista do PR; depois rodar `-g "plataforma-"` sem `--update-snapshots`. Conferir também se algum outro caso com o menu da plataforma visível (fora do prefixo `plataforma-`) mudou.
Instáveis: `TeacherNewPage.test.tsx` CPF/endereço opcionais, falhou 1 vez na suíte inteira sob carga (20 s), passou 1 de 1 isolada.
Sugestões: 0

### Rodada 2 — OK parcial — 2026-12-22, estado 7448721995d27efdbc3e6487d330c4c27c474797

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA10, CA12, CA13 | PASSOU (mantido da rodada 1) | o diff desde a rodada 1 é só as 3 referências PNG e este arquivo; nenhum código mudou |
| CA11 | PASSOU | `test:visual:docker -- -g "plataforma-"` sem `--update-snapshots`: 34 passaram, 2 falharam por timeout de carga a frio do Vite em `sairDaMoldura` (`plataforma-organizacao 1440` claro e escuro); repetidos: 2 de 2 passam. e2e 360 px e axe dos dois temas passaram na rodada 1 |

Comandos:
- `bash infra/scripts/numeracao.sh` ok (V108 livre; `origin/dev` termina em V107).
- Visual `plataforma-` e repetição dos 2 casos, como acima. Nenhum caso fora do prefixo `plataforma-` usa o menu da plataforma (grep em `visual/casos.ts`).
- Lint, typecheck, build, vitest, e2e e `mvnw verify` dos ITs: mantidos da rodada 1 (código idêntico).
- Achado obrigatório da rodada 1 (3 referências do painel): resolvido; as 3 conferem.
Achados: nenhum.
Instáveis: carga a frio do Vite no visual (timeout de 30 s), passou ao repetir; `TeacherNewPage.test.tsx` da rodada 1.
Sugestões: 0
`mvnw test` rápidos: 64 classes, 226 testes, 0 falhas. Não rodou: `npm test` inteiro (passou de 20 min na rodada 1, travou na máquina); só os testes do front ligados ao item rodaram. O CI do PR é a prova (regra 2 de Autonomia).

### Rodada 3 — OK parcial — 2026-12-22, estado 4fb58a86468211693941d1db2bb872659420c32f

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA10, CA12, CA13 | PASSOU (mantido da rodada 2) | o diff desde a rodada 2 é só o texto de uma sugestão de exemplo em `frontend/src/mocks/suggestions.ts` (sem a palavra WhatsApp, RNF-42), 4 referências PNG e este arquivo; nenhum código de regra mudou |
| CA11 | PASSOU | `test:visual:docker -- -g "plataforma-sugestoes\|novidades-sugestoes"` sem `--update-snapshots`: 20 passaram (inclui as 4 referências regeradas) |

Comandos:
- `npx vitest run src/test/semWhatsapp.test.ts src/mocks src/features/platform src/features/news --maxWorkers=2`: 607 passaram. `npm run lint` e `npm run typecheck` sem erro.
- Visual como acima. Back-end e e2e: mantidos (código idêntico).
Achados: nenhum.
Instáveis: nenhum nesta rodada.
Sugestões: 0
Não rodou: `npm test` inteiro e `test:cov` (só do CI; o teste `semWhatsapp` que falhou lá agora passa local).

## Entrega

O que muda: a tela Plataforma › Sugestões (`/plataforma/sugestoes`, só para a equipe da plataforma) lista as sugestões das gestões (organização, área, texto, data), filtra por situação e área no endereço, troca a situação de cada uma e tem os quatro estados. Back-end: `PlatformSuggestionsController` com a troca de situação (`staff.require`, auditada sem texto), migração `V108__suggestion_status_update.sql` que dá ao papel operacional `update` só nas colunas `status` e `updated_at` (`delete` segue negado). Contrato em `docs/openapi.yaml`, MSW e especificação RF-PNL-13 atualizados junto.

Como foi verificado: rodada 3 da verificação (`OK parcial`, estado `4fb58a86468211693941d1db2bb872659420c32f`), depois da correção do CI (texto de sugestão de exemplo sem WhatsApp, RNF-42; referências `plataforma-sugestoes-*` regeradas). Testes de integração (`PlatformSuggestionsIT`, `SuggestionIT`, `SuggestionIsolationIT`) verdes; `vitest` da plataforma, e2e de Plataforma e visual `plataforma-` verdes. Três referências do painel regeradas na correção (`plataforma-inicio-1440-{claro,escuro}`, `plataforma-organizacoes-1440-escuro`), por causa do item novo no menu da moldura (exceção 2 de "Escopo das telas").

Decisões que o revisor precisa conhecer: as decisões D1 a D7 da seção 6 (Dono e Suporte veem e trocam; qualquer situação vai para qualquer outra; o painel mostra organização, não pessoa; o script `suggestion-status.sh` fica como contingência).

Limitações: `npm test` inteiro não rodou localmente (passou de 20 min na verificação); os testes do front ligados ao item rodaram, e o CI do PR é a prova. `mvnw test` rápido rodou na rodada 2 (226 testes, 0 falhas). Visual que oscilou por carga a frio do Vite (`plataforma-organizacao 1440`) passou ao repetir; `TeacherNewPage.test.tsx` é instável já conhecido.
