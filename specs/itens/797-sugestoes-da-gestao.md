# 797 — RF-AJU-06 · Sugestões da gestão

Origem: issue #797 (Sprint 17), `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-AJU-06, RF-AJU-04), decisão 45 de `docs/auditoria/decisoes-canvas.md` (28/11/2026), item #175 (`specs/itens/175-novidades-abas.md`, D2). Branch: `item/797-sugestoes-da-gestao`.
Tempos: especificar 3 · construir 35 · verificar 48 (regressão 42) (2 rodadas) · entregar 6

## 1. Objetivo

Dar ao Coordenador e ao Administrador a aba Sugestões da página Novidades: um formulário (área do sistema e texto) para sugerir funcionalidade nova ou mudança, e a lista das próprias sugestões com a situação (Recebida, Em análise, Planejada, Feita, Não vai entrar). A sugestão é guardada na plataforma (com a organização e a conta, fora do isolamento da organização) e enviada por e-mail ao endereço da plataforma pela porta de e-mail. Limite de 10 sugestões por conta por dia. A #175 deixou a aba pronta e escondida (D2 dela); esta issue a liga.

Fora do escopo: a tela do Painel da plataforma que muda a situação (#800); notificar quem sugeriu quando a situação muda; editar ou apagar a sugestão depois de enviada; anexos; responder à pessoa.

## 2. Requisitos

- R1 (RF-AJU-06): `POST /suggestions` grava a sugestão da conta da sessão e da organização ativa, com a situação inicial Recebida; só Coordenador e Administrador (Professor, Aluno e Responsável recebem 403).
- R2: a área é uma das seis do menu da gestão (`home`, `operation`, `people`, `finance`, `reports`, `settings`) e o texto tem de 10 a 1000 caracteres depois de aparar; fora disso, 400 com o campo. (D1)
- R3: o limite é de 10 sugestões por conta por dia (dia de Brasília); a 11ª recebe 409 `SUGGESTION_LIMIT_REACHED` e nada é gravado nem enviado. (D2)
- R4: cada sugestão gravada gera um e-mail ao endereço da plataforma, pela porta de e-mail (simulada até a conexão real), com organização, nome da conta, área e texto; falha do envio não desfaz a sugestão. (D3)
- R5: `GET /suggestions` devolve, paginado e da mais nova para a mais antiga, só as sugestões da própria conta na organização ativa, com área, texto, situação e data; nunca as de outra conta nem de outra organização. (D4)
- R6: a situação é uma de `RECEIVED`, `IN_REVIEW`, `PLANNED`, `DONE`, `WONT_DO`; o banco recusa outro valor, e até o Painel (#800) o dono a muda por script. (D5)
- R7: toda sugestão gravada entra na auditoria da organização (sem o texto da sugestão).
- R8: na página Novidades, a aba Sugestões aparece só para Coordenador e Administrador e traz o formulário e a lista; Professor não a vê nem por `?aba=sugestoes`.
- R9: a aba tem os quatro estados (carregando, vazio, erro, sem permissão), funciona a partir de 360 px, passa no axe nos dois temas e tem caso no teste visual.

## 3. Critérios de aceite

- CA1 (R1, R2): dado um Coordenador, quando envia `{area: "finance", text: <10 a 1000 caracteres>}`, então 201, a linha tem a conta, a organização, a situação `RECEIVED` e a data, e o texto vem aparado.
- CA2 (R1): dado Professor, Aluno ou Responsável (e sessão sem vínculo ativo), quando chamam `POST` ou `GET /suggestions`, então 403 (401 sem sessão) e nada é gravado.
- CA3 (R2): dado texto com 9 caracteres, com 1001, só espaços, ou área fora da lista (inclusive vazia), quando envia, então 400 com o campo (`text` ou `area`) e nada é gravado.
- CA4 (R3): dado uma conta com 10 sugestões no dia, quando envia a 11ª, então 409 `SUGGESTION_LIMIT_REACHED`, nada é gravado e nenhum e-mail sai; no dia seguinte (relógio fixo avançado) volta a enviar; o limite é por conta (outra conta da mesma organização envia normalmente) e conta os dias pelo fuso de Brasília (23:30 e 00:30 locais caem em dias diferentes).
- CA5 (R4): dado a sugestão gravada, quando o e-mail simulado é lido, então há uma mensagem ao endereço da plataforma com organização, nome da conta, área e texto, o texto escapado (HTML não vira marcação); com o remetente falhando, a sugestão continua gravada e a resposta é 201.
- CA6 (R5): dado duas contas da mesma organização com sugestões, quando uma lista, então vê só as dela, da mais nova para a mais antiga; a mesma conta, com vínculo em outra organização, vê na organização B só as feitas na B; uma conta de outra organização não vê nenhuma.
- CA7 (R5): dado mais sugestões que o tamanho da página, quando lista com `page` e `size`, então vem a página, o `total` e o limite máximo de itens por página vale.
- CA8 (R6): dado o banco, quando se grava situação fora das cinco, então o `check` recusa; quando o script do dono muda a situação para `IN_REVIEW`, então `GET /suggestions` mostra a nova situação.
- CA9 (R7): dado uma sugestão gravada, quando se lê `audit_log`, então há `suggestion.created` da organização e da conta, com a área e a situação e sem o texto.
- CA10 (R8): dado Coordenador e Administrador, quando abrem Novidades, então a lista de abas tem Novidades, Em breve e Sugestões e `?aba=sugestoes` abre a terceira; dado Professor, então a lista não tem Sugestões e `?aba=sugestoes` cai na aba padrão. (função pura `newsTabs` e a página)
- CA11 (R1, R2, R3): dado o formulário, quando a pessoa envia com texto curto, então mostra o erro no campo sem chamar a API; com texto válido, então envia, limpa o formulário, avisa "Sugestão enviada" e a nova entra no topo da lista com "Recebida"; com 409 do limite, mostra a mensagem do limite e mantém o texto digitado; com outro erro, mensagem de erro e mantém o texto.
- CA12 (R5, R6): dado a lista, quando a conta tem sugestões, então cada cartão mostra área, data, texto e a situação em pt-BR com o tom do `Badge`; sem sugestões, estado vazio com orientação para enviar a primeira.
- CA13 (R9): dado a aba, quando carrega, então mostra o carregando; quando a lista falha, o estado de erro com "Tentar de novo" (o formulário continua usável); sem permissão, o estado padrão da moldura.
- CA14 (R9): dado a aba em 360 px e 1280 px, nos dois temas, quando o axe roda, então zero violações e sem rolagem horizontal; o caso `novidades-sugestoes` do teste visual confere as referências.
- CA15 (R8): dado "segue o padrão de rotas e telas", quando rodam `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` e um e2e, então passam e a aba abre dentro da moldura da gestão.
- CA16 (R1, R5): dado o contrato, quando rodam `OpenApiContractTest` e `ContractRoutesTest`, então `/suggestions` (GET e POST) estão em `docs/openapi.yaml` e os handlers MSW batem com ele.

## 4. Plano técnico

- Dados: migração `V107__suggestion.sql` (próximo número livre da `dev` na construção; hoje V106 é a última). Tabela `suggestion` (da plataforma: sem RLS, como `platform_notice`): `id uuid pk default gen_random_uuid()`, `organization_id uuid not null references organization(id)`, `account_id uuid not null references account(id)`, `area text not null check (area in ('home','operation','people','finance','reports','settings'))`, `body varchar(1000) not null check (char_length(body) between 10 and 1000)`, `status text not null default 'RECEIVED' check (status in ('RECEIVED','IN_REVIEW','PLANNED','DONE','WONT_DO'))`, `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`; índice `(account_id, created_at desc)`. O papel operacional recebe só `select, insert` (a situação muda por script com o papel administrativo; sem `update` nem `delete` para o back-end). Na mesma migração, `email_message_template_check` ganha `'SUGGESTION'` (lista da V101 mais `SUGGESTION`). Reversão manual: `drop table suggestion`; restaurar a lista da V101.
- API (`docs/openapi.yaml`): `POST /api/v1/suggestions` corpo `{ area, text }` → 201 `{ id, area, text, status, createdAt }`; erros 400 (`area` ou `text`), 403, 409 `SUGGESTION_LIMIT_REACHED`. `GET /api/v1/suggestions?page&size` → `{ items: [{ id, area, text, status, createdAt }], page, size, total }`. Só Coordenador e Administrador (403 aos demais). Conta e organização vêm sempre da sessão (`AccountPrincipal`), nunca do corpo. Novo `ErrorCode.SUGGESTION_LIMIT_REACHED(409)` com a chave `error.SUGGESTION_LIMIT_REACHED` em `messages.properties`.
- Interface: `NewsPage` passa a ligar `suggestions: true` em `newsTabs` e renderiza a aba `sugestoes` com `SuggestionsTab` (formulário `Select` da área com os grupos do menu + `Textarea` com contador de 1000 + botão "Enviar sugestão", e abaixo a lista paginada em cartões `Section` com `Badge` da situação). Quatro estados com `LoadingState`, `EmptyState`, `ErrorState`, e a moldura para o sem permissão. Textos em `news.suggestions.*` (pt-BR). Sem rota nova (a aba é `?aba=sugestoes`, já prevista pelo `useTabParam`). Sem componente base novo: a vitrine não muda.
- Segurança: permissão de papel conferida no servidor (`who.role().management()` e papel Coordenador ou Administrador, no estilo de `Notifications.requireManagement`; Professor é gestão mas não entra aqui); isolamento por filtro `account_id = sessão` e `organization_id = vínculo ativo` na leitura e na contagem do limite (a tabela não tem RLS, por decisão da regra); entrada validada na borda (lista fechada da área, tamanho do texto); o texto é escapado no e-mail (`EmailService` já escapa os argumentos) e exibido como texto no front (nunca como HTML); o texto da sugestão não vai para a auditoria nem para o log; o e-mail da plataforma sai de configuração, nunca do corpo.
- Arquivos a criar: `backend/src/main/resources/db/migration/V107__suggestion.sql`; `backend/src/main/java/br/com/ctcore/suggestion/{SuggestionController.java,Suggestions.java}` (controlador fino; regra: validação, limite, gravação, auditoria e e-mail; leitura paginada); `infra/scripts/suggestion-status.sh` (muda a situação de uma sugestão pelo `id` com o papel administrativo, com `--url` como o `seed.sh`, só aceita as cinco situações) e `infra/scripts/suggestion-status.test.sh` se o `seed.sh` tiver prova equivalente (conferir na construção); `infra/seed/37-sugestoes.sql` (algumas sugestões fictícias nas cinco situações, `on conflict do nothing`); `backend/src/test/java/br/com/ctcore/suggestion/{SuggestionIT.java,SuggestionIsolationIT.java}`; `frontend/src/features/news/{SuggestionsTab.tsx,SuggestionsTab.test.tsx,useSuggestions.ts,suggestionFormat.ts}`; `frontend/src/mocks/suggestions.msw.test.ts`; `frontend/e2e/sugestoes.spec.ts` (ou um caso novo em `novidades.spec.ts`).
- Arquivos a alterar (vistos): `backend/src/main/java/br/com/ctcore/mail/EmailTemplate.java` (`SUGGESTION("mail.suggestion", false, false, Kind.ALWAYS)`); `backend/src/main/resources/messages.properties` (`mail.suggestion.subject`, `mail.suggestion.body`, `error.SUGGESTION_LIMIT_REACHED`); `backend/src/main/resources/application.yml` (`ctcore.platform.suggestions-email: ${PLATFORM_SUGGESTIONS_EMAIL:sugestoes@ctcore.example}`); `backend/src/main/java/br/com/ctcore/api/error/ErrorCode.java`; `frontend/src/features/news/NewsPage.tsx` (liga `suggestions: true` e a aba) e `tabs.ts`/`tabs.test.ts` (o comentário da D2 e o teste passam a ligar de fato); `frontend/src/mocks/handlers.ts` (GET e POST com as regras e o limite do dia); `frontend/src/i18n` pt-BR; `frontend/visual/casos.ts` (caso `novidades-sugestoes`); `docs/openapi.yaml`; `README.md` ou `infra/` onde as variáveis de ambiente do deploy estão listadas (`PLATFORM_SUGGESTIONS_EMAIL`).
- Reuso: `Tabs`, `useTabParam`, `Section`, `Badge`, `Textarea`/`Select` de `components/ui/field`, estados padrão de `components/states`, `QueryPage`/`Page` ou o hook de lista paginada já usado nas listas (como `usePayables`), `AuditService` com `OrganizationTransactions.execute` (padrão de `PayableWrite`), `PageRequest.of`, `EmailService.send(to, template, args...)`, `Clock` injetado e o fuso `America/Sao_Paulo` de `PlatformNotices`, o modelo de IT de `PayableBase` (relógio fixo) e `AccountNewsIT`, e os nomes das áreas em `menu.groups.<id>` (já usados pela #175).
- Riscos: (a) `email_message_template_check` precisa ganhar `SUGGESTION`, senão o `insert` do e-mail quebra: coberto por CA5; (b) o e-mail sai dentro da transação da gravação: `EmailService.send` não lança por causa do remetente, mas um erro de banco desfaria a sugestão; por isso o envio vem depois do commit da gravação (D3); (c) corrida entre dois envios simultâneos furando o limite de 10: a contagem e a gravação ficam na mesma transação com trava por conta (`pg_advisory_xact_lock` da conta) para o limite valer sob concorrência; (d) número de migração e de seed repetido com outro item: conferir com `bash infra/scripts/numeracao.sh` antes do commit; (e) o papel operacional não ter `select`/`insert` por padrão na tabela nova: conferir na IT (CA1) com o papel real, e ajustar a migração com o mesmo `grant` das tabelas da plataforma, se preciso; (f) teste que lê data usa relógio fixo (nada de "hoje").

## 5. Tarefas

Etapa 1 · servidor e contrato

- [x] T1: migração `V107__suggestion.sql` (tabela, índice, grants, `SUGGESTION` no registro de e-mail), `EmailTemplate.SUGGESTION`, textos do e-mail e do erro, `ErrorCode.SUGGESTION_LIMIT_REACHED`, configuração `ctcore.platform.suggestions-email` — não cobre critério: base de dados, e-mail e erro de que T2 depende — prova: `./backend/mvnw -f backend/pom.xml compile` e `bash infra/scripts/numeracao.sh`
- [x] T2: `Suggestions` e `SuggestionController` (POST com validação, limite por conta e dia, auditoria e e-mail depois do commit; GET paginado só das próprias na organização ativa; 403 aos papéis sem acesso) — cobre CA1, CA2, CA3, CA4, CA5, CA6, CA7, CA8, CA9 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='SuggestionIT,SuggestionIsolationIT' -Djacoco.skip=true`
- [x] T3: contrato em `docs/openapi.yaml` (`GET` e `POST /suggestions`, esquemas, `409`) — cobre CA16 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T4: script `infra/scripts/suggestion-status.sh` (muda a situação pelo `id`, recusa situação fora das cinco) e seed `infra/seed/37-sugestoes.sql` (número livre confirmado na construção) — cobre CA8 (parte do script) — prova: a prova do `seed.sh` equivalente (`bash infra/scripts/numeracao.sh`) e o `SeedDataIT` se existir para o arquivo novo; o script rodado contra o banco local, ou a prova por IT se o ambiente não subir

Etapa 2 · tela

- [x] T5: `useSuggestions` (lista paginada e envio), `suggestionFormat.ts` (validação 10 a 1000 e rótulos), MSW em `handlers.ts` com as regras (limite de 10 por dia, 400, 403 para Professor) e `suggestions.msw.test.ts` — cobre CA1, CA3, CA4, CA16 (lado MSW) — prova: `npx vitest run src/mocks/suggestions.msw.test.ts src/features/news/suggestionFormat`
- [x] T6: `SuggestionsTab` (formulário, lista, quatro estados, textos pt-BR `news.suggestions.*`) e `NewsPage` ligando `suggestions: true`; `tabs.test.ts` ajustado — cobre CA10, CA11, CA12, CA13 — prova: `npx vitest run src/features/news`
- [x] T7: e2e da aba (Coordenador envia e vê a nova no topo, 11ª recusada, Professor não vê a aba, 360 px, axe nos dois temas) e padrão de rotas — cobre CA10, CA14, CA15 — prova: `npm run e2e -- e2e/novidades.spec.ts` (ou o arquivo novo) e `npx vitest run src/shell.test.ts src/noInternalAnchors.test.ts src/routePattern.test.ts`
- [x] T8: caso `novidades-sugestoes` (lista vazia e com sugestões nas cinco situações, desktop e celular, dois temas) no teste visual com os dados no MSW; gerar só essas referências — cobre CA14 — prova: `npm run test:visual:docker -- --update-snapshots -g "novidades-sugestoes" --workers=2` e depois sem `--update-snapshots`; as referências de `novidades` e `novidades-em-breve` não mudam (conferir)

## 6. Decisões

- D1: as áreas são os seis grupos do menu da gestão (`home`, `operation`, `people`, `finance`, `reports`, `settings`), a mesma lista da `release_note`, e o formulário mostra os nomes de `menu.groups.<id>`. Motivo: a issue diz "lista dos grupos do menu" e a #175 já usa esses ids. Alternativa: acrescentar "Outra"; descartada porque a regra não a pede (se faltar, a pessoa escolhe o grupo mais próximo e explica no texto).
- D2 (muda o comportamento): o limite de 10 por dia conta as sugestões da conta (em qualquer organização) no dia de Brasília, e a 11ª recebe 409 `SUGGESTION_LIMIT_REACHED` com texto em pt-BR; o front mostra o erro e mantém o texto. Motivo: o fuso de Brasília é o das demais regras diárias (`PlatformNotices`); 409 acompanha `UNIT_LIMIT_REACHED`, o limite parecido que já existe. Alternativa: 429; descartada para seguir o padrão da API. Suposição: "por dia" é o dia civil, não "últimas 24 horas"; se o dono quiser janela móvel, muda só a consulta de contagem.
- D3: o e-mail à plataforma sai logo depois de gravar, fora da transação da gravação (falha do envio nunca desfaz a sugestão, RNF-14), pela porta `EmailSender`/`EmailService` e o novo modelo `SUGGESTION`; o endereço é configuração (`ctcore.platform.suggestions-email`, variável `PLATFORM_SUGGESTIONS_EMAIL`, padrão de desenvolvimento `sugestoes@ctcore.example`), porque a especificação não traz o endereço da plataforma e ele é dado de ambiente, não de código. O endereço real é definido pelo dono na hospedagem, junto das conexões reais; até lá a porta é a simulada. Alternativa: endereço fixo no código; descartada (regra de segredo e de dado de ambiente).
- D4 (muda o comportamento): a lista mostra só as sugestões da conta na organização ativa (filtro por conta e por organização), e não todas as da conta. Motivo: a sugestão guarda a organização; quem tem vínculo em duas organizações vê em cada uma o que enviou nela. Alternativa: todas da conta; descartada (mistura contextos de organizações diferentes).
- D5: a situação muda só por script do dono (`infra/scripts/suggestion-status.sh`) até a #800; a mudança por script não passa pela auditoria da aplicação e o back-end não tem permissão de `update` na tabela. A #800 acrescenta o `update` e a auditoria quando criar a tela do Painel. Alternativa: já criar uma rota do Painel; descartada (escopo da #800).
- D6: sem aviso à pessoa quando a situação muda (a issue não pede) e sem editar nem apagar a sugestão depois de enviada; a lista é o único retorno. Alternativa: notificação de mudança de situação; fica como sugestão para depois da #800.
- D7: a aba Sugestões aparece para Coordenador e Administrador pela função `newsTabs` já existente da #175 (ligando `suggestions: true`); o Professor continua sem a aba e sem endereço próprio (`?aba=sugestoes` cai no padrão), e o servidor recusa o Professor com 403 mesmo sem o front.
- Suposição: o dono não definiu o texto do assunto e do corpo do e-mail; ficam "Nova sugestão da gestão" e uma linha por campo (organização, conta, área, texto). Se estiver errado, muda só `messages.properties`.
- Fora do item, para sugerir: aviso à pessoa na mudança de situação e a tela do Painel já estão previstos na #800; nenhuma outra issue nova.

## Construção

Início 21:00 (21/12/2026), fim 21:35.

- T1: `backend/src/main/resources/db/migration/V107__suggestion.sql` · `bash infra/scripts/numeracao.sh` e `SuggestionIT`/`SuggestionIsolationIT` (10 testes) · passou.
- T2: `backend/src/main/java/br/com/ctcore/suggestion/{Suggestions,SuggestionController}.java`, `ErrorCode`, `EmailTemplate`, `messages.properties`, `application.yml`, `backend/README.md` (variável `PLATFORM_SUGGESTIONS_EMAIL`), testes `backend/src/test/java/br/com/ctcore/suggestion/{SuggestionBase,SuggestionIT,SuggestionIsolationIT}.java` · `mvnw verify -Dit.test='SuggestionIT,SuggestionIsolationIT' -Djacoco.skip=true` · passou (inclui as 14 requisições simultâneas e a virada do dia de Brasília).
- T3: `docs/openapi.yaml` · `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` · passou.
- T4: `infra/scripts/suggestion-status.sh`, `infra/scripts/suggestion-status.test.sh`, `infra/seed/37-sugestoes.sql` · `bash infra/scripts/suggestion-status.test.sh` (6 casos) e `-Dit.test='SeedDataIT,HomologationSeedIT'` · passou.
- T5: `frontend/src/features/news/{useSuggestions,suggestionFormat}.ts`, `frontend/src/mocks/suggestions.ts` (montado em `handlers.ts`, com reinício em `resetMockSession`), `frontend/src/mocks/suggestions.msw.test.ts` · `npx vitest run src/mocks/suggestions.msw.test.ts` · passou.
- T6: `frontend/src/features/news/{SuggestionsTab.tsx,SuggestionsTab.test.tsx,NewsPage.tsx,NewsPage.test.tsx,tabs.ts}`, `components/ui/status-tone.ts` (tons de RECEIVED, PLANNED, DONE, WONT_DO), `i18n/pt-BR.json` · `npx vitest run src/features/news src/mocks/suggestions.msw.test.ts` · 28 testes passaram.
- T7: `frontend/e2e/sugestoes.spec.ts` · `npm run e2e -- e2e/sugestoes.spec.ts e2e/novidades.spec.ts` (4 passaram, claro e escuro, 360 px, axe) e `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/test/baseComponentClasses.test.ts` · passou.
- T8: `frontend/visual/casos.ts` (3 casos) · `npm run test:visual:docker -- --update-snapshots -g "novidades-sugestoes" --workers=2`, depois `-g "novidades"` sem `--update-snapshots` · 20 de 20 passaram.

### Testes do item

`npm run lint` e `npm run typecheck` (frontend) limpos; `mvnw compile` limpo. Testes de cada tarefa acima, todos verdes.

### Desvios

- Ajuda de teste `SuggestionBase` (relógio móvel e limpeza), não listada na especificação.
- Textos de tela com a convenção Title Case do projeto ("Enviar Sugestão", "Tentar de Novo"), embora a especificação escreva "Tentar de novo".
- Casos visuais: além de `novidades-sugestoes` (cinco situações, Coordenador), entraram `novidades-sugestoes-vazio` (Administrador) e `novidades-sugestoes-erro` (falha 500 da lista), para os estados da R9.
- Lista com `Card` sem título e cabeçalho próprio, porque `Section` repetida criava regiões com o mesmo nome e reprovava o axe (`landmark-unique`).
- T8 dizia que as referências de `novidades` e `novidades-em-breve` não mudam, mas elas mudam: a aba "Sugestões" passou a aparecer para o Coordenador nas duas telas (diferença só na aba, de 267 a 269 pixels, conferida na imagem de diferença). Como a tela é a do próprio item, as 8 referências foram regeradas (exceção 1 do "Escopo das telas").
- `suggestion-status.test.sh` não está ligado ao CI.

### Referências visuais

Novas (12): `novidades-sugestoes`, `novidades-sugestoes-vazio` e `novidades-sugestoes-erro`, nos tamanhos 1440 e 390, claro e escuro. Regeradas (8): `novidades` e `novidades-em-breve`, pelo motivo acima. Conferência sem `--update-snapshots` dos 20 casos `novidades*`: passou.

### Não é do item

- Aviso à pessoa na mudança de situação e a tela do Painel já estão previstas na issue 800.

## Verificação

### Rodada 1 — OK — 2026-12-21, estado 6d86e1a413a0bd8a9a1d6707c54a5cf9454f8651

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `SuggestionIT.creates` (verify -Dit.test, 39 testes verdes) |
| CA2 | PASSOU | `SuggestionIsolationIT.profiles` (Professor, Aluno, Responsável, sem vínculo: 403; sem sessão: 401; nada gravado) |
| CA3 | PASSOU | `SuggestionIT.validates` |
| CA4 | PASSOU | `SuggestionIT.limit` (409, sem e-mail, dia seguinte, por conta, 23:30/00:30 de Brasília) e `concurrent` (14 simultâneas, 10 gravadas) |
| CA5 | PASSOU | `SuggestionIT.mail` (destinatário, texto escapado, remetente falhando mantém 201) |
| CA6 | PASSOU | `SuggestionIsolationIT.isolation` |
| CA7 | PASSOU | `SuggestionIsolationIT.paging` (page, size, total; size=200 dá 400) |
| CA8 | PASSOU | `SuggestionIT.status` (check, sem update/delete no papel operacional, script reflete na lista) e `suggestion-status.test.sh` |
| CA9 | PASSOU | `SuggestionIT.audit` |
| CA10 | PASSOU | `tabs.test.ts`, `NewsPage.test.tsx` (npm test: 384 arquivos, 4462 testes) e e2e |
| CA11 | PASSOU | `SuggestionsTab.test.tsx` e `e2e/sugestoes.spec.ts` |
| CA12 | PASSOU | `SuggestionsTab.test.tsx` |
| CA13 | PASSOU | `SuggestionsTab.test.tsx` e casos visuais vazio e erro |
| CA14 | PASSOU | e2e `sugestoes.spec.ts` claro e escuro (360 px, axe); visual `-g novidades`: 20 de 20 sem `--update-snapshots` |
| CA15 | PASSOU | `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` dentro de `npm test`; e2e abre na moldura |
| CA16 | PASSOU | `mvnw test` completo (inclui `OpenApiContractTest` e `ContractRoutesTest`); `suggestions.msw.test.ts` |

Comandos:
- frontend `npm run lint`, `typecheck`, `build`: ok (82 s)
- frontend `npm test`: 384 arquivos, 4462 testes, ok (628 s)
- `npm run e2e -- e2e/sugestoes.spec.ts e2e/novidades.spec.ts`: 4 passaram
- `npm run test:visual:docker -- -g "novidades" --workers=2`: 20 passaram, sem regerar
- `mvnw test` (backend): ok (48 s)
- `mvnw verify -Dit.test='SuggestionIT,SuggestionIsolationIT,SeedDataIT' -Djacoco.skip=true`: 39 testes, ok
- `bash infra/scripts/numeracao.sh` ok; `bash infra/scripts/suggestion-status.test.sh` ok

Instáveis: nenhum
Achados:
- sugestão, código, `infra/scripts/suggestion-status.test.sh` — não está ligado ao CI (já registrado nos desvios).
- sugestão, especificação — textos em Title Case ("Enviar Sugestão") diferem da grafia da especificação; desvio aceito e registrado.

### Rodada 2 — OK — 2026-12-21, estado f340fd3fcd462daef768bc898e05d28ed1df579b

Mudança desde a rodada 1: só a mesclagem de `origin/dev` (#794) e a resolução de `docs/openapi.yaml`. O diff do `openapi.yaml` contra `origin/dev` tem 64 linhas acrescentadas e nenhuma removida; `/payables/summary` e `PayableSummary*` da `dev` ficaram junto de `/suggestions` e `Suggestion*`; sem marcador de conflito.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | `SuggestionIT`, `SuggestionIsolationIT`, `SeedDataIT`: 39 testes verdes após a mesclagem |
| CA10 a CA13 | PASSOU | `npm test`: 386 arquivos, 4487 testes ok |
| CA14 | PASSOU | e2e claro e escuro (360 px, axe); visual `-g novidades` 20 de 20 sem regerar |
| CA15 | PASSOU | `shell`, `noInternalAnchors`, `routePattern` dentro do `npm test`; e2e abre na moldura |
| CA16 | PASSOU | `mvnw test` completo (226 testes, inclui `OpenApiContractTest` e `ContractRoutesTest`) |

Comandos:
- frontend `npm run lint`, `typecheck`, `build`: ok
- frontend `npm test`: 4487 testes, ok
- `npm run e2e -- e2e/sugestoes.spec.ts e2e/novidades.spec.ts`: 4 passaram
- `npm run test:visual:docker -- -g "novidades" --workers=2`: 20 passaram
- `mvnw test`: 226 ok; `mvnw verify -Dit.test='SuggestionIT,SuggestionIsolationIT,SeedDataIT'`: 39 ok
- `bash infra/scripts/numeracao.sh` ok

Instáveis: nenhum
Achados: nenhum obrigatório; as duas sugestões da rodada 1 seguem valendo.

## Entrega

- O que muda: a aba Sugestões de Novidades, para Coordenador e Administrador (formulário com área e texto de 10 a 1000 caracteres; lista das próprias sugestões com a situação). Backend: `POST` e `GET /suggestions`, tabela `suggestion` (V107), limite de 10 por conta por dia no dia de Brasília (409 `SUGGESTION_LIMIT_REACHED`), e-mail à plataforma pela porta de e-mail depois da gravação, auditoria `suggestion.created` sem o texto. Script `infra/scripts/suggestion-status.sh` para o dono mudar a situação até a #800; seed `infra/seed/37-sugestoes.sql`.
- Verificação: rodada 2 `OK` (estado `f340fd3f`, depois da mesclagem com a `dev`); CA1 a CA16 passaram com evidência na seção Verificação.
- Decisões que o revisor precisa saber: limite pelo dia civil de Brasília e não por janela de 24 horas (D2); lista só da organização ativa (D4); situação mudada só por script até a #800 (D5); endereço da plataforma vem de `PLATFORM_SUGGESTIONS_EMAIL`, com valor de desenvolvimento, e o real é definido na hospedagem (D3).
- Limitações: o e-mail à plataforma usa a porta simulada até a conexão real; o Painel de mudança de situação é a #800; `suggestion-status.test.sh` não está ligado ao CI; textos de tela em Title Case (desvio aceito).
- Base: `origin/dev` avançou com `d624f0b1` (#794, Resumo do mês de contas a pagar) depois da verificação. Traz-se com `git merge origin/dev`; os arquivos em comum com o item são `docs/openapi.yaml`, `frontend/src/i18n/pt-BR.json` e `frontend/visual/casos.ts`.
- Conflito com a base: resolvido na correção (ver "Correção da entrega" abaixo), sem regra de negócio disputada.
- Regressão local: não rodada na entrega. O `AGENTS.md` deixa a regressão reduzida para a verificação e a prova do conjunto para o CI do PR.

### Correção da entrega

- Conflito com a base (causa: `especificação`/integração, a `dev` avançou com #794) — `git merge origin/dev` resolvido em `docs/openapi.yaml` (dois pares de inserções vizinhas: `/payables/summary` e esquemas `PayableSummary*` da `dev` mantidos junto de `/suggestions` e `Suggestion*` do item; nada removido da `dev`); `pt-BR.json` e `frontend/visual/casos.ts` mesclaram sem conflito; sem renumeração (V107 e seed 37 seguem livres) — commit `Merge origin/dev into item/797` — prova: `bash infra/scripts/numeracao.sh` ok; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` 7 testes ok; frontend `npm run lint` e `typecheck` ok; `npx vitest run src/features/news src/features/payables src/mocks/suggestions.msw.test.ts src/mocks/payables.msw.test.ts` ok.
