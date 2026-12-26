# 141 — RF-PNL-07 · Painel: modelos de termos e políticas

Origem: issue #141 (módulos: painel, site, assinatura) e `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-07), `03-auditoria-e-lgpd.md` (RN-LGP-01), `18-cadastro-da-organizacao.md` (RF-CAD-03), `09-matricula.md` (RN-MAT-14), `13-comunicacao-e-notificacoes.md` (Modelo de texto). Canvas: `PainelModelos.dc.html`, `SiteTermos.dc.html`, `SitePrivacidade.dc.html` (só histórico). Branch: `item/141-painel-modelos-termos`.

Tempos: especificar 3 · construir 92 (3 rodadas) · verificar 115 (regressão 94) (4 rodadas) · entregar 2

## 1. Objetivo

O Dono edita no painel os modelos da plataforma (Termos de uso, contrato de tratamento de dados, política de privacidade, termo de matrícula, termo de uso de imagem e textos padrão dos e-mails), cada mudança vira versão nova e o texto publicado passa a valer onde o documento é usado.

Fora do escopo: e-mails de sistema (`mail.*` em `messages.properties`); texto próprio por organização (RN-COM-12) e a tela Configurações › Termos; histórico de versões com leitura do texto antigo; aviso ou e-mail aos Coordenadores sobre versão nova; política de privacidade do autocadastro e da aula experimental (#155, #160); revisão jurídica dos textos (spec 00, pré-lançamento).

## 2. Requisitos

- R1: só o Dono lista, lê e publica os modelos; Suporte e perfis de organização são recusados no servidor.
- R2: a lista mostra, por modelo, nome, versão atual, data de publicação e a regra de novo aceite (D5).
- R3: cada publicação grava uma versão nova e imutável (número seguinte, texto, autor, data) e vai para a auditoria; texto igual ao atual ou inválido é recusado (D3).
- R4: Termos, contrato e privacidade nascem na versão 1, em vigor desde 01/09/2026; matrícula, uso de imagem e e-mails nascem na versão 1 com o texto que já está no código (D2).
- R5: organização sem termo próprio usa o modelo atual do painel no termo de matrícula e no uso de imagem (D4).
- R6: as boas-vindas e os textos iniciais dos comunicados usam a versão atual do painel (D6).
- R7: as páginas Termos de uso e Política de privacidade do site mostram a versão atual (D7).
- R8: no cadastro, cada um dos três documentos pode ser lido antes do aceite, e o aceite guarda a versão vista (D8).
- R9: versão nova dos Termos ou do contrato pede novo aceite do Coordenador no próximo acesso, com conta, versão, data e IP guardados (D5).

## 3. Critérios de aceite

- CA1 (R1): dado Suporte, Coordenador, Administrador ou sem sessão, quando chama as rotas de modelos, então 403 (401 sem sessão) e nada muda.
- CA2 (R2, R4): dado banco novo, quando o Dono abre Plataforma › Modelos, então vê os cinco documentos e os seis textos de e-mail, todos na versão 1, com data 01/09/2026 nos três primeiros e "Texto inicial" nos demais.
- CA3 (R3): dado um modelo, quando o Dono publica texto diferente, então a versão sobe 1, a anterior continua no banco e há registro `platform-document.published` sem organização.
- CA4 (R3): dado texto igual ao atual, fora dos limites, com chaves num termo, ou com campo que o e-mail não tem, quando publica, então 400 com o campo; duas publicações simultâneas: uma grava e a outra recebe 409.
- CA5 (R5): dada organização sem termo próprio e modelo de matrícula ou de imagem na versão 2, quando o portal pede o termo, então vem o texto novo, a versão da organização segue 0 e quem já aceitou não é chamado de novo; organização com termo próprio não muda.
- CA6 (R6): dado texto novo de boas-vindas ou de comunicado, quando a matrícula conclui ou o comunicado abre, então vem o texto novo com os campos preenchidos.
- CA7 (R7): dada versão 2 publicada, quando a página do site carrega, então mostra número, data e seções novas; com a API fora do ar, mostra o texto pré-renderizado sem erro na tela.
- CA8 (R8): dado o passo "Aceite e pagamento", quando a pessoa toca "Ler" num documento, então abre o texto atual; se uma versão nova saiu depois de a tela abrir, o pagamento responde 409, nada é gravado e a tela recarrega os documentos.
- CA9 (R9): dado Coordenador de organização existente e Termos ou contrato na versão 2, quando acessa, então vai para a tela de aceite e as rotas da organização respondem 403 `PLATFORM_TERMS_PENDING`; após aceitar, segue normal e o registro guarda versão, data e IP.
- CA10 (R9): dada versão 1, versão já aceita no cadastro, mudança só na política de privacidade, ou perfil que não é Coordenador, quando acessa, então nada é pedido.
- CA11 (R9): dada a organização A que aceitou, quando a organização B consulta, então continua pendente e não lê o aceite de A (RLS); aceite de versão que não é a atual responde 409.
- CA12 (R2, R7, R9): as telas novas têm carregando, vazio quando cabe, erro e sem permissão, funcionam a 360 px e passam no axe nos dois temas.

## 4. Plano técnico

- Dados: migração `V<próximo>__platform_documents.sql` (V130 hoje). `platform_document(kind, version >= 1, subject null, body, published_by_account_id null, published_at)`, único em `(kind, version)`, tabela da plataforma sem RLS; semeia a versão 1 de `TERMS` e `PRIVACY` (texto de `textos.pt-BR.json`) e `DPA` (rascunho, D9). `platform_document_acceptance(organization_id, account_id, kind in ('TERMS','DPA'), version, accepted_at, ip)`, única por `(organization_id, account_id, kind, version)`, com RLS por organização. Nas duas, o papel operacional sem `update` e `delete` (técnica da V38). `signup_acceptance` não muda.
- API (no `docs/openapi.yaml`):
  - `GET /api/v1/platform/documents` (lista), `GET …/{kind}` (assunto, corpo, versão, campos permitidos), `POST …/{kind}/versions` `{subject?, body, baseVersion}`: só o Dono; `baseVersion` diferente da atual ou corrida responde 409 `TERMS_VERSION_CONFLICT`.
  - `GET /api/v1/public/documents/{kind}` só para `TERMS`, `DPA`, `PRIVACY` (outro: 404), sem sessão, com `Access-Control-Allow-Origin: *` (`@CrossOrigin` só nesse método).
  - `GET` e `POST /api/v1/organization/platform-terms`: Coordenador; lista as pendências com o texto; o POST recebe `{accepted: {TERMS: 2, DPA: 2}}`.
  - `POST /api/v1/public/signup/{id}/payment` ganha `versions` (mesmo formato); o `first-invoice` passa a devolver a versão atual.
  - `ErrorCode.PLATFORM_TERMS_PENDING` (403).
- Formato do texto dos documentos: texto simples, blocos separados por linha em branco; bloco que começa com `## ` é título de seção (D3).
- Interface:
  - `/plataforma/modelos` (rota `platformDocuments`, item "Modelos" do menu, só Dono): tabela Documento, Versão, Publicada, Novo aceite, Editar, mais a seção "Textos padrão dos e-mails"; janela de edição com texto (e assunto nos e-mails), no padrão de `PlatformNoticeDialog`.
  - `AcceptPaymentPage`: botão "Ler" por documento, abre janela com o texto.
  - `/aceite-documentos`: tela sem moldura, uma caixa por documento pendente, "Ler", "Aceitar e Continuar" e "Sair"; guarda `RequirePlatformTerms` ao lado de `RequirePortalTerm`.
  - Site: `Documento` marca o artigo com o endereço da API (`ctx.appUrl`) e um script embutido (como `recibo.inline.js`) troca versão e seções quando a resposta chega; usa `textContent`, nunca `innerHTML`.
- Segurança: `PlatformStaff.requireOwner`; texto sempre renderizado como texto (sem HTML); o filtro de aceite pendente só vale para `COORDINATOR` com organização e libera `/api/v1/auth/`, `/api/v1/public/` e `/api/v1/organization/platform-terms`; IP do `request.getRemoteAddr()`.
- Arquivos a alterar: `terms/Terms.java` (`model`, `current`, `view`), `mail/TextModels.java` (`platform`), `signup/SignupFirstInvoice.java` (`DOCUMENT_VERSION` sai; `pay`), `config/SecurityConfig.java` (rota pública e filtro), `api/error/ErrorCode.java`, `docs/openapi.yaml`, `docs/especificacao/17-painel-da-plataforma.md` e `18-cadastro-da-organizacao.md`; no front, `routes.ts`, `App.tsx`, `features/platform/PlatformShell.tsx`, `features/signup/AcceptPaymentPage.tsx` (e a chamada `payFirstInvoice`), `site/Layout.tsx` (`Documento`), `site/textos.pt-BR.json` (versão "1"), `mocks/handlers.ts`, `i18n/pt-BR.json`, `frontend/visual/casos.ts`.
- Arquivos a criar: `documents/PlatformDocuments.java` (tipos, versão atual, publicar) e `documents/PlatformTerms.java` (pendências, aceite, filtro), controllers da plataforma, público e da organização; `features/platform/PlatformDocumentsPage.tsx`, `PlatformDocumentDialog.tsx`, `usePlatformDocuments.ts`; `components/DocumentTextDialog.tsx`; `features/auth/RequirePlatformTerms.tsx`, `PlatformTermsPage.tsx`; `site/documento.inline.js`; `mocks/platformDocuments.ts`; `infra/seed/<próximo>-documentos.sql` (aceite da versão 1 do Coordenador de exemplo); `frontend/e2e/plataforma-modelos.spec.ts`.
- Reuso: `PlatformStaff`, `AuditService` (sem organização, como `PlatformCatalog`), `TERMS_VERSION_CONFLICT`, padrões de `PlatformPrices*`, `TermFields.plain`, janela e estados da vitrine.
- Telas que este item pode mudar: Plataforma › Modelos (nova); todas as `plataforma-*` (item novo no menu); `cadastro-aceite` e `cadastro-aceite-boleto` (botões "Ler"); aceite de documentos (nova); `site-termos` e `site-privacidade` (número da versão).
- Riscos: `TextModels` passa a ler o banco (testes que o criam à mão); o filtro novo barrando rota indevida (a versão 1 nunca fica pendente, então os ITs atuais seguem); site em outro domínio depende do CORS só dessa rota; limpeza de banco nos ITs não pode apagar a versão 1 semeada (usar rollback ou apagar só `version > 1`).

## 5. Tarefas

Etapa 1: modelos no painel.

- [x] T1: atualizar RF-PNL-07 e RF-CAD-03 na especificação com R1 a R9 — não cobre critério: a regra muda primeiro na especificação — prova: `git diff --stat docs/especificacao`
- [x] T2: migração, `PlatformDocuments`, rotas do painel, auditoria e OpenAPI — cobre CA1, CA3, CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlatformDocumentsIT -Djacoco.skip=true` e `test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T3: tela Plataforma › Modelos, janela de edição, rota, menu, MSW, caso visual e e2e da tela na moldura — cobre CA2, CA12 — prova: `npx vitest run src/features/platform/PlatformDocumentsPage.test.tsx` e `npm run e2e:full -- plataforma-modelos`

Etapa 2: o texto publicado passa a valer.

- [x] T4: `Terms` e `TextModels` usam a versão atual do painel — cobre CA5, CA6 — prova: o mesmo comando de T2 com `-Dit.test=PlatformDocumentsUseIT`
- [x] T5: rota pública e script do site, com o número da versão nas páginas — cobre CA7 — prova: `npx vitest run src/site` e, no `PlatformDocumentsIT`, o caso da rota pública
- [x] T6: cadastro com "Ler", `versions` no pagamento e 409 — cobre CA8 — prova: `-Dit.test=SignupFirstInvoiceIT` (ou a classe do item 148) e `npx vitest run src/features/signup`

Etapa 3: novo aceite do Coordenador.

- [x] T7: pendências, aceite, filtro, seed e isolamento — cobre CA9, CA10, CA11 — prova: o mesmo comando de T2 com `-Dit.test=PlatformTermsIT`
- [x] T8: tela de aceite, guarda, MSW, caso visual e e2e — cobre CA9, CA12 — prova: `npx vitest run src/features/auth/PlatformTermsPage.test.tsx` e `npm run e2e:full -- plataforma-modelos`
- [x] T9: regerar as referências visuais das telas listadas e nota de versão — cobre CA12: a moldura do painel muda — prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma|cadastro-aceite|site-termos|site-privacidade|aceite-documentos" --workers=2`

## 6. Decisões

- D1: uma tabela só para as versões de todos os modelos, em vez de uma por documento.
- D2 (muda o comportamento): o texto inicial de matrícula, imagem e e-mails continua no código e vale como versão 1; Termos e privacidade saem do site, semeados. Alternativa: semear tudo, o que duplicaria os textos.
- D3 (muda o comportamento): limites: Termos, contrato e privacidade de 20 a 50.000 caracteres; matrícula e imagem de 20 a 20.000, sem chaves (como o termo da organização); e-mails com assunto de 1 a 150 e corpo até 2.000 (vazio só onde o atual é vazio), aceitando só os campos `{…}` do `TextModel`, que a janela mostra ao Dono (a R9 de tela vale para as organizações; aqui o campo é o próprio conteúdo editado).
- D4 (muda o comportamento): modelo novo de matrícula ou de imagem não pede reaceite a ninguém ("Cada organização decide"); quem quiser publica o próprio termo com reaceite. O aceite de imagem na versão 0 é identificado pela data contra o histórico imutável do modelo.
- D5 (muda o comportamento): versão nova dos Termos ou do contrato pede novo aceite só do Coordenador e bloqueia as rotas da organização para ele até aceitar (Administrador, Professor e portal seguem); privacidade não pede. Vem da tela citada na issue ("Coordenadores no próximo login"). Alternativas: só registrar a versão (o aceite não provaria o texto vigente); bloquear a organização inteira.
- D6 (muda o comportamento): "textos padrão dos e-mails" são os seis modelos de `TextModel` (boas-vindas e comunicados), que é o "Modelo de texto" da spec 13; os e-mails de sistema, com link e código, seguem no código.
- D7 (muda o comportamento): o site segue pré-renderizado com a versão 1 e busca a versão atual no navegador; com a API dormindo ou fora, mostra o texto pré-renderizado. Alternativa: reconstruir o site a cada publicação (exigiria gancho de publicação e credencial).
- D8 (muda o comportamento): o cadastro ganha "Ler" nos três documentos, porque o contrato não tem página no site e o aceite precisa citar o texto visto.
- D9 (muda o comportamento): o contrato de tratamento de dados não tem texto em lugar nenhum; a versão 1 é um rascunho curto (operadora e controladora, finalidade, sem dados de saúde, acesso de suporte da RN-LGP-10, cópia e exclusão), que o Dono substitui no painel após a revisão jurídica.
- Suposição: os textos atuais de Termos e privacidade são rascunho (item 168); o texto final entra publicando versão nova pelo painel, o que pedirá o aceite dos Coordenadores.

## Construção

- T1: docs/especificacao/17 (RF-PNL-07) e 18 (RF-CAD-03); prova: `git diff --stat docs/especificacao`, 2 arquivos.
- T2: V130, `documents/PlatformDocuments` e controller, OpenAPI; prova: `PlatformDocumentsIT` (7) passou; `OpenApiContractTest` (4) e `ContractRoutesTest` (3) passaram.
- T3: `PlatformDocumentsPage`, `PlatformDocumentDialog`, rota `/plataforma/modelos`, menu, MSW, casos visuais; prova: `PlatformDocumentsPage.test.tsx` e e2e `plataforma-modelos` passaram.
- T4: `Terms` e `TextModels` leem a versão atual; prova: `PlatformDocumentsUseIT` (1), `TermsIT` (11), `AnnouncementTemplatesIT` e o caso de e-mails do `PlatformDocumentsIT` passaram.
- T5: `PublicDocumentsController`, `site/documento.inline.js`; prova: `npx vitest run src/site` e o caso da rota pública no `PlatformDocumentsIT` passaram.
- T6: "Ler", `versions` no pagamento e 409; prova: `SignupFirstInvoiceIT` (6), `PlatformCouponsIT` (9), `SignupCheckoutIT`, `SignupActivationIT`, `SignupDailyJobIT` e `vitest src/features/signup` passaram.
- T7: `PlatformTerms`, `PlatformTermsFilter`, seed 42; prova: `PlatformTermsIT` (3) e `SeedDataIT` passaram.
- T8: `/aceite-documentos`, `RequirePlatformTerms`, MSW; prova: `PlatformTermsPage.test.tsx` e e2e `plataforma-modelos` (4 casos) passaram.
- T9: referências regeradas com `test:visual:docker -- --update-snapshots` (96 passaram; `aceite-documentos` de novo depois do ajuste da linha do "Ler"). Nota de versão: não há arquivo de notas no repositório (o Dono publica pelo painel); nada a alterar.

Testes do item: `lint`, `typecheck` e `build` passaram; `npm run test:estrutura` passou depois do ajuste dos rótulos; vitest de `features/platform`, `auth`, `signup`, `mocks` e `site` (942 testes, 1 falha do menu corrigida e rodada de novo); `e2e:full -- cadastro plataforma-` (22) passou.
Regressão: fica para a verificação.
Arquivos contáveis: 60.

Desvios:
- Um commit só no branch, em vez de um por etapa: as três etapas dividem `handlers.ts`, i18n e OpenAPI.
- `SubscriptionGuardFilter` libera `/organization/platform-terms`: sem isso, assinatura Somente leitura ou Suspensa com aceite pendente travaria o Coordenador sem saída.
- `platform_document.published_by_account_id` sem chave estrangeira (o `truncate` de `account` levaria a versão 1 semeada); `seed.sh --url` preserva a tabela pelo mesmo motivo.
- `versions` é obrigatório no pagamento do cadastro (400 sem ele).
- A guarda do aceite não segura a moldura enquanto consulta (o servidor é a barreira).
- `vercel.ts` redireciona `/aceite-documentos` no site; `OrganizationScopeFilter` libera `/public/documents/`.
- `vitest related` com `App.tsx` passou de 10 minutos e foi interrompido: trocado pelas pastas do item.

Referências visuais: `plataforma-*` (1440, item novo no menu), `cadastro-aceite`, `site-termos`, `site-privacidade`; novas `plataforma-modelos`, `plataforma-modelos-editar`, `aceite-documentos`.
Para a verificação olhar: o "Baixar meus dados" (`AccountDataExport`) ainda não lista `platform_document_acceptance`; o plano técnico não pede.

### Correção da rodada 1

- Janela de edição depois do 409 (causa: produto): o formulário é recriado quando a versão muda e fechar a janela busca o texto de novo — arquivos: `PlatformDocumentDialog.tsx`, `PlatformDocumentsPage.test.tsx` — prova: `npx vitest run src/features/platform/PlatformDocumentsPage.test.tsx` passou, com o caso novo do 409.
- "Baixar meus dados" sem os aceites da plataforma (causa: produto): os aceites da conta entram em `consents.termAcceptances` (`TERMS`, `DPA`), com política de leitura por conta na `V130` — arquivos: `AccountDataExport.java`, `V130__platform_documents.sql`, `openapi.yaml`, `handlers.ts`, `AccountDataExportIT.java` — prova: `AccountDataExportIT` (5), `PlatformTermsIT` (3) e `PlatformDocumentsIT` (7) passaram; contrato passou; `account.msw.test.ts` passou.
- R5 na janela (causa: produto): "Publicar cria a versão N" passou para depois dos campos — prova: `test:visual:docker -- --update-snapshots -g "plataforma-modelos-editar"` (4 passaram).
- Sugestão atendida: caso do 409 no pagamento do cadastro — `SignupFirstInvoiceIT` (7) passou.
- Sugestões não feitas (opcionais): coluna de novo aceite na tabela de e-mails; aceite do cadastro valer só para quem aceitou.

Testes do item: `lint`, `typecheck`, `test:estrutura` e `e2e:full -- plataforma-modelos` (3) passaram.
Referências visuais: `plataforma-modelos-editar` (1440 e 390, claro e escuro).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 25/12/2026, estado 54bb60e80e140511fc1d02732295f32df7c10ec6

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformDocumentsIT.permission`; vitest "o Suporte não vê o item" |
| CA2 | PASSOU | `PlatformDocumentsIT.list`; `PlatformDocumentsPage.test.tsx`; referência `plataforma-modelos` |
| CA3 | PASSOU | `PlatformDocumentsIT.publishes` |
| CA4 | PASSOU | `PlatformDocumentsIT.validates` e `concurrency` |
| CA5 | PASSOU | `PlatformDocumentsUseIT`; `TermsIT` (11) |
| CA6 | PASSOU | `PlatformDocumentsIT.emails`; `AnnouncementTemplatesIT`, `EnrollmentConclusionIT` (19) e `WelcomeEmail` lendo `texts.platform` |
| CA7 | PASSOU | `PlatformDocumentsIT.publicRoute`; `Documento.test.tsx` |
| CA8 | PASSOU | `AcceptPaymentPage.test.tsx`; no servidor, IT temporário (removido): versão antiga responde 409 `TERMS_VERSION_CONFLICT` e nada é gravado |
| CA9 | PASSOU | `PlatformTermsIT.reaccept`; e2e `plataforma-modelos` |
| CA10 | PASSOU | `PlatformTermsIT.reaccept` e `acceptedAtSignup` |
| CA11 | PASSOU | `PlatformTermsIT.isolation` (RLS pelo papel do servidor) |
| CA12 | PASSOU | vitest dos estados; e2e a 360 px com axe nos dois temas; visual |

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura`: passaram
- `mvnw test`: 245, 0 falhas
- ITs: `PlatformDocumentsIT`, `PlatformTermsIT`, `PlatformDocumentsUseIT`, `PlatformCouponsIT`, `SeedDataIT`, `TermsIT` e `Signup*IT`/`CouponCheckIT`: 100, 0 falhas; `EmailHistoryIT`, `AnnouncementTemplatesIT`: passaram; `EnrollmentConclusionIT`: 19 (ver Instáveis)
- `vitest run src/features/{platform,auth,signup} src/site src/mocks`: 875, 0 falhas; `src/routes.test.ts src/test src/i18n`: 144, 0 falhas. `vitest related` de `RoleShell`, `handlers` e `App` fora (compartilhados)
- `e2e:full -- plataforma cadastro site`: 24, 0 falhas
- `test:visual:docker -g "plataforma|cadastro-aceite|site-termos|site-privacidade|aceite-documentos"` sem atualizar: 96, 0 falhas (inclui `aceite-documentos`, `cadastro-aceite*`, `site-termos`, `site-privacidade`, `plataforma-*`)
- "Segue o padrão de rotas e telas": `test:estrutura` verde e e2e da tela na moldura

Instáveis: `EnrollmentConclusionIT.origin`: 1 erro `CannotGetJdbcConnection` em 4 execuções, só com o visual rodando junto (ambiente); passou nas 3 seguintes.

Achados:
- obrigatório, código, `frontend/src/features/platform/PlatformDocumentDialog.tsx` (e `usePlatformDocuments.ts`) — esperado: depois do 409, "Feche a janela e abra de novo" traz o texto atual; observado: a janela reaberta mostra o texto antigo do cache, enquanto `baseVersion` já é a nova, e publicar apaga em silêncio a versão da outra pessoa; evidência: teste temporário (publicação externa, 409, reabrir): aviso "cria a versão 3" com o texto da versão 1 no campo; corrigir: recriar o formulário quando a versão muda (`key={q.data.version}`) e recarregar a consulta no 409, com teste.
- obrigatório, código, `backend/src/main/java/br/com/ctcore/identity/AccountDataExport.java` — esperado: "Baixar meus dados" traz os consentimentos da conta (RF-LGP-01; aceites na RN-LGP-04); observado: `platform_document_acceptance` (versão, data, aceite da conta) fica de fora; evidência: `consents()` lê `term_acceptance` e não a tabela nova; corrigir: incluir os aceites da conta no arquivo, com política de leitura por conta na `V130` (como a `V63`), contrato, MSW e `AccountDataExportIT`.
- obrigatório, código, `PlatformDocumentDialog.tsx`, `versionHint` — esperado: R5 ("texto auxiliar vem depois do conteúdo, nunca entre o título e o formulário"); observado: "Publicar cria a versão N..." entre o título e o campo; evidência: referência `plataforma-modelos-editar-*`; corrigir: mover para depois dos campos e regerar só as referências `plataforma-modelos-editar`.
- sugestão, código, `SignupFirstInvoiceIT` — não há teste no servidor para o 409 de versão antiga no pagamento (só no MSW); acrescentar na correção.
- sugestão, código, `PlatformDocumentsPage.tsx` — R2 pede a regra de novo aceite "por modelo"; a tabela de e-mails não a mostra.
- sugestão, código, `PlatformTerms.accepted` — o aceite do cadastro vale para qualquer Coordenador da organização, inclusive o que recebeu a coordenação depois.

Para a entrega: a `origin/dev` avançou (#114, #1065) em `handlers.ts`, `pt-BR.json`, `routes.ts` e `casos.ts`; `V130` e seed 42 seguem livres.

### Rodada 2 — OK — 25/12/2026, estado 3b5dc6a91dffef035cc48034a320105282e21915

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformDocumentsIT`; vitest de `features/platform` |
| CA2 | PASSOU | `PlatformDocumentsIT`; `PlatformDocumentsPage.test.tsx`; visual `plataforma-modelos` |
| CA3 | PASSOU | `PlatformDocumentsIT` |
| CA4 | PASSOU | `PlatformDocumentsIT`; caso novo do 409 na janela |
| CA5 | PASSOU | `PlatformDocumentsUseIT`; `TermsIT` |
| CA6 | PASSOU | `PlatformDocumentsIT`; `AnnouncementTemplatesIT`; `EnrollmentConclusionIT` |
| CA7 | PASSOU | `PlatformDocumentsIT`; vitest `src/site` |
| CA8 | PASSOU | `SignupFirstInvoiceIT.staleDocumentVersion`; `AcceptPaymentPage.test.tsx` |
| CA9 | PASSOU | `PlatformTermsIT`; e2e `plataforma-modelos` |
| CA10 | PASSOU | `PlatformTermsIT` |
| CA11 | PASSOU | `PlatformTermsIT`; a consulta de pendência filtra `organization_id`, então a política nova de leitura por conta não leva aceite de uma organização a outra |
| CA12 | PASSOU | vitest, e2e e visual |

Achados da rodada 1: os três obrigatórios corrigidos (janela depois do 409, com teste; aceites da plataforma em "Baixar meus dados", `AccountDataExportIT`; aviso de versão depois dos campos, conferido na referência). Sugestão do 409 no pagamento atendida.

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura`: passaram
- `vitest run src/features/{platform,auth,signup} src/site src/mocks src/routes.test.ts src/test src/i18n`: 132 arquivos, 1020 testes, 0 falhas
- `mvnw test`: 245, 0 falhas
- ITs (`AccountDataExportIT`, `Platform{Documents,Terms,DocumentsUse,Coupons}IT`, `SeedDataIT`, `TermsIT`, `Signup*IT`, `CouponCheckIT`, `EmailHistoryIT`, `AnnouncementTemplatesIT`, `EnrollmentConclusionIT`): 135, 0 falhas
- `e2e:full -- plataforma cadastro site`: 24, 0 falhas
- `test:visual:docker -g "plataforma|cadastro-aceite|site-termos|site-privacidade|aceite-documentos"` sem atualizar: 96, 0 falhas

Achados:
- sugestão, código, `PlatformTerms` e a tela de auditoria da #114 (já na `dev`, ainda não na branch): `platform-document.accepted` é gravado na organização e, sem `audit.actions.platform-document_accepted`, aparece como ação desconhecida em Configurações › Auditoria (os testes da #114 não pegam ação com hífen). Acrescentar o texto ao trazer a `dev`. `image-use.*` parece estar no mesmo caso na `dev` (fora deste item; vale comentar ou abrir issue).
- sugestão, código, `PlatformDocumentDialog.tsx`: se outra pessoa publicar e a consulta for refeita com a janela aberta, o formulário é recriado e o texto digitado se perde sem aviso.
- sugestão (mantidas da rodada 1): coluna de novo aceite na tabela de e-mails; o aceite do cadastro vale para qualquer Coordenador da organização.

Para a entrega (rodada 2): a `origin/dev` avançou (#114, #1065, #1152) e há conflito em `frontend/src/i18n/pt-BR.json` (`git merge-tree`).

### Rodada 3 — OK — 25/12/2026, estado 439d32f56d73b1b04a52df3f7689b03b1ed1eff7

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformDocumentsIT` (7); vitest de `features/platform` |
| CA2 | PASSOU | `PlatformDocumentsIT`; `PlatformDocumentsPage.test.tsx`; visual `plataforma-modelos` |
| CA3 | PASSOU | `PlatformDocumentsIT` |
| CA4 | PASSOU | `PlatformDocumentsIT`; caso do 409 na janela |
| CA5 | PASSOU | `PlatformDocumentsUseIT`; `TermsIT` (11) |
| CA6 | PASSOU | `PlatformDocumentsIT`; `AnnouncementTemplatesIT`; `EnrollmentConclusionIT` (19) |
| CA7 | PASSOU | `PlatformDocumentsIT`; vitest `src/site` |
| CA8 | PASSOU | `SignupFirstInvoiceIT` (7); `AcceptPaymentPage.test.tsx` |
| CA9 | PASSOU | `PlatformTermsIT` (3); e2e `plataforma-modelos` |
| CA10 | PASSOU | `PlatformTermsIT` |
| CA11 | PASSOU | `PlatformTermsIT` |
| CA12 | PASSOU | vitest, e2e e visual |

Conferido desde a rodada 2: a mesclagem da `dev` (`f39ee0ba`) só teve conflito em `pt-BR.json`, resolvido com as chaves dos dois lados (JSON válido); `audit.actions.platform-document_accepted` é a chave que `AuditTab` procura, então o aceite não aparece como "Outra Alteração".

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura`: passaram
- `vitest run src/test src/i18n src/features/{platform,auth,signup,data-security} src/site src/mocks src/routes.test.ts`: 135 arquivos, 1041 testes, 0 falhas
- `mvnw test`: 247, 0 falhas
- ITs (os da rodada 2 e `AuditLogIT`): 142, 0 falhas
- `e2e:full -- plataforma cadastro site auditoria`: 26, 0 falhas
- `test:visual:docker -g "plataforma|cadastro-aceite|site-termos|site-privacidade|aceite-documentos"` sem atualizar: 96, 0 falhas
- `numeracao.sh`: sem repetição

Achados:
- sugestão, código, `backend/src/main/java/br/com/ctcore/audit/AuditArea.java` — `platform-document.accepted` não tem prefixo em área nenhuma e cai em Configurações pela sobra (lista e filtro concordam); `AuditAreaTest` e `auditoriaAcoes.test.ts` não leem prefixo com hífen.
- sugestão (mantidas): o texto digitado se perde se a consulta for refeita com a janela aberta após publicação de outra pessoa; coluna de novo aceite na tabela de e-mails; o aceite do cadastro vale para qualquer Coordenador da organização.
- fora do item: `image-use.*` (já na `dev`) sem texto em `audit.actions`.

### Rodada 4 — OK — 25/12/2026, estado 28ddfa1fea861b2c61e439f62b36c1e881c3470d

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformDocumentsIT`; vitest de `features/platform` |
| CA2 | PASSOU | `PlatformDocumentsIT`; `PlatformDocumentsPage.test.tsx`; visual `plataforma-modelos` |
| CA3 | PASSOU | `PlatformDocumentsIT` |
| CA4 | PASSOU | `PlatformDocumentsIT`; caso do 409 na janela |
| CA5 | PASSOU | `PlatformDocumentsUseIT`; `TermsIT` |
| CA6 | PASSOU | `PlatformDocumentsIT`; `AnnouncementTemplatesIT`; `EnrollmentConclusionIT` |
| CA7 | PASSOU | `PlatformDocumentsIT`; vitest `src/site` |
| CA8 | PASSOU | `SignupFirstInvoiceIT`; `AcceptPaymentPage.test.tsx` |
| CA9 | PASSOU | `PlatformTermsIT`; e2e `plataforma-modelos` |
| CA10 | PASSOU | `PlatformTermsIT` |
| CA11 | PASSOU | `PlatformTermsIT` |
| CA12 | PASSOU | vitest, e2e e visual |

Conferido desde a rodada 3: a única mudança de código é a entrada `apiErrors.PLATFORM_TERMS_PENDING` em `pt-BR.json` (mensagem e dois passos). `catalog.test.ts`, que reprovou no CI do PR 1155, passa; o passo "Atualize a página para abrir o aceite dos documentos" confere com `RequirePlatformTerms`. No run do CI, essa foi a única falha do `test:cov` (4705 de 4706).

Comandos:
- `npm run lint`, `typecheck`, `build`, `test:estrutura`: passaram
- `vitest run src/test src/i18n src/components/errors src/features/{platform,auth,signup,data-security} src/site src/mocks src/routes.test.ts`: 138 arquivos, 1057 testes, 0 falhas
- `mvnw test`: 247, 0 falhas
- ITs (os da rodada 3): 142, 0 falhas
- `e2e:full -- plataforma cadastro site auditoria`: 26, 0 falhas
- `test:visual:docker -g "plataforma|cadastro-aceite|site-termos|site-privacidade|aceite-documentos"` sem atualizar: 96, 0 falhas
- `numeracao.sh`: sem repetição

Achados:
- nenhum obrigatório; as sugestões da rodada 3 seguem como estão.

Para a entrega (rodada 4): o `test:cov` do CI falhou antes de conferir os mínimos de cobertura, que só o próximo run prova. O item já usou as 3 rodadas de correção (rodada 1, conflito com a base e CI): nova falha causada pelo item cai no "Limite de rodadas".

## Entrega

Modelos de termos e políticas da plataforma (RF-PNL-07): tela `/plataforma/modelos` com lista, janela de edição e publicação de nova versão; termos e políticas lidos da versão atual pelo pagamento do cadastro, pelo site público (`/public/documents/`), pelos modelos de comunicado e pela conclusão de matrícula; aceite obrigatório da versão nova pelo Coordenador (`/aceite-documentos`) com guarda no front e no servidor; "Baixar meus dados" inclui os aceites da plataforma.

Verificação: rodada 4 OK (estado 28ddfa1fea861b2c61e439f62b36c1e881c3470d). Regressão reduzida da verificação: lint, typecheck, build, `test:estrutura`, vitest (1057 testes), `mvnw test` (247), 142 ITs, e2e `plataforma cadastro site auditoria` (26) e visual dos casos do item (96), sem falhas.

Decisões que o revisor precisa saber:
- `platform_document.published_by_account_id` sem chave estrangeira (o `truncate` de `account` levaria a versão 1 semeada); `seed.sh --url` preserva a tabela pelo mesmo motivo.
- `SubscriptionGuardFilter` libera `/organization/platform-terms`, para o Coordenador com assinatura Somente leitura ou Suspensa não ficar sem saída.
- `versions` é obrigatório no pagamento do cadastro (400 sem ele).
- `vercel.ts` redireciona `/aceite-documentos` no site; `OrganizationScopeFilter` libera `/public/documents/`.

Limitações:
- Conflito com a `origin/dev` em `frontend/src/i18n/pt-BR.json` resolvido na construção (`f39ee0ba`); a base não avançou desde essa mesclagem.
- Sugestões não feitas da verificação: coluna de novo aceite na tabela de e-mails; aceite do cadastro valer só para quem aceitou.

### Correção da entrega

- Conflito com a base (causa: ambiente): `git merge origin/dev`, com as chaves dos dois lados mantidas em `pt-BR.json` (`documentText` e `platformTerms` do item, `audit` da #114); commit `Merge origin/dev into item/141`. Numeração sem repetição (`numeracao.sh` passou).
- Aceite da plataforma sem texto na auditoria da #114 (causa: produto; mostraria "Outra Alteração"): `audit.actions.platform-document_accepted` em `pt-BR.json`, no mesmo commit. O `auditoriaAcoes.test.ts` não lê ação com hífen.

Testes do item: `lint`, `typecheck` e `test:estrutura` passaram; `vitest run src/test src/i18n src/features/{platform,auth,signup,data-security} src/site src/mocks src/routes.test.ts` (135 arquivos, 1041 testes) passou; `AuditAreaTest`, contrato (7) e os ITs `PlatformDocumentsIT`, `PlatformTermsIT`, `PlatformDocumentsUseIT`, `AccountDataExportIT` e `SignupFirstInvoiceIT` (23) passaram.
Não é do item: `image-use.*` (já na `dev`) também não tem texto em `audit.actions`.

### Correção da entrega (CI do PR 1155)

CI pegou o que o local não pegou: `src/components/errors/catalog.test.ts` (job `frontend`, run 51880070012, `test:cov`): `PLATFORM_TERMS_PENDING` sem entrada em `apiErrors`.

- Código de erro novo sem mensagem e passos no catálogo (causa: produto; RNF-62) — arquivos: `frontend/src/i18n/pt-BR.json` — prova: `npx vitest run src/components/errors src/i18n src/test` (20 arquivos, 95 testes) passou; `lint`, `typecheck` e `test:estrutura` passaram.
- `image-backend` do mesmo run: 429 do `public.ecr.aws` ao baixar a imagem base (causa: ambiente; não é do item).
