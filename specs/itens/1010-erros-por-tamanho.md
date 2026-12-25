# 1010 — Erros pelo tamanho do problema, código de rastreio e resolver sem sair da tela

Origem: issue #1010 (RNF-61, RNF-62, RNF-24, R15). Branch: `item/1010-erros-por-tamanho`.
Tempos: especificar 3 · construir 142 (2 correções) · verificar 70 (regressão 63, 3 rodadas) · entregar 4

## 1. Objetivo

Os erros do sistema passam a ter o tamanho do problema e a trazer a saída na própria tela, do celular ao computador. O usuário resolve sozinho e, no erro inesperado, leva ao suporte um código curto que se acha nos logs.

Fora do escopo: botão "Avisar o suporte" e o chamado (#134, aberta: não aparece, RNF-57); "Ver mais" com artigo da Ajuda (não há Ajuda ainda; entra com o item que a criar); regra de negócio nova; mudar as mensagens de validação de campo que já existem.

## 2. Requisitos

- R1: erro de campo aparece no próprio campo, sem código de rastreio (nível 1).
- R2: falha ao salvar ou enviar aparece no lugar da ação, com o que houve, se algo foi alterado e o que fazer, sem perder o que foi digitado (nível 2; D5).
- R3: parte que não carregou mostra o erro só ali, com "Tentar de novo", e o resto da tela segue funcionando (nível 3).
- R4: não encontrado, sem permissão, link expirado e bloqueado aparecem dentro da moldura (quando há moldura) e sempre com um caminho de volta (nível 4).
- R5: tela que quebra, servidor fora e falta de internet mostram uma tela cheia com "Tentar de novo" e "Ir ao Início"; com o servidor fora, também o e-mail do suporte; "Avisar o suporte" não aparece (nível 5; D2, D3).
- R6: falha passageira em leitura (rede, 502, 503, 504, tempo esgotado) é tentada de novo sozinha antes de aparecer; gravação e pagamento nunca (D4).
- R7: só o erro inesperado, nos níveis 2 e 5, mostra o código de rastreio curto, discreto, com botão de copiar, e o mesmo código é achado nos logs (D1, D6).
- R8: todo código de `ErrorCode.java` que o usuário pode ver tem, nos arquivos de tradução, a mensagem e a ação que resolve ou o "Como resolver" (D7).
- R9: "Como resolver" abre dois ou três passos curtos na própria tela: gaveta no computador e painel de baixo abaixo de 1024 px (D8).
- R10: nenhum texto de erro manda procurar na Ajuda.
- R11: no celular e no tablet os botões de erro têm ao menos 44 px de altura, os da tela cheia ficam na parte de baixo, e nada depende de passar o mouse.
- R12: as peças novas estão na vitrine, nos dois temas, funcionam a partir de 360 px e passam no axe; todo texto vem da tradução.

## 3. Critérios de aceite

- CA1 (R1): dado um formulário com campo inválido, quando o campo é validado ou o servidor devolve erro de campo, então a mensagem aparece no campo e não há código de rastreio.
- CA2 (R2, R7): dado um salvar que o servidor responde com `INTERNAL_ERROR` e `traceId`, então no lugar da ação aparecem a mensagem, "nada foi salvo", os 8 primeiros caracteres do `traceId` e "Copiar código", que põe esses 8 na área de transferência; o formulário mantém o digitado.
- CA3 (R2, R6): dado um salvar ou pagamento que falha por rede, 502, 503 ou 504 sem corpo da API, então há um único pedido, o aviso no lugar da ação diz que não se sabe se foi salvo e que é para conferir antes de tentar de novo, sem código.
- CA4 (R3): dado um bloco cuja leitura responde 500, então só o bloco mostra o erro com "Tentar de novo", sem código, e o resto da tela responde.
- CA5 (R4): dado sem permissão, registro inexistente, link expirado ou impedimento, então há botão ou link de volta (ou o fechar da gaveta) e a moldura continua, quando a tela tem moldura.
- CA6 (R5, R7): dado um componente que lança erro ao desenhar, então aparece a tela cheia com "Tentar de novo" e "Ir ao Início", sem tela em branco; com a sessão válida o erro é registrado no servidor e o código curto aparece; "Ir ao Início" leva a um Início que funciona.
- CA7 (R5): dado que as leituras respondem 502, 503 ou 504 sem corpo, falham na rede ou passam de 20 s, mesmo depois das novas tentativas, então aparece a tela cheia de servidor fora com o e-mail do suporte e sem código; "Tentar de novo" com o servidor de volta devolve a tela.
- CA8 (R5): dado `navigator.onLine` falso e uma leitura que falha, então a tela cheia diz que não há internet, sem e-mail; na carteirinha do portal continua valendo a faixa "Sem conexão", sem tela cheia.
- CA9 (R6): dado um GET que falha uma vez com 503 sem corpo e depois responde, então a tela mostra o dado sem erro; um GET que sempre falha faz 3 pedidos; 500 e erro previsto (inclusive `PAYMENT_UNAVAILABLE`) fazem 1; POST, PUT, PATCH e DELETE fazem sempre 1.
- CA10 (R7): dado o `POST /api/v1/client-errors`, quando há sessão, então 204 com `X-Trace-Id` e uma linha de log com esse `traceId`; sem sessão, 401; com campo fora do formato, 400 e nada de texto livre vai ao log.
- CA11 (R8, R10): dado o enum de `ErrorCode.java`, então todo código está no catálogo do front ou na lista de erros tratados como inesperados, com mensagem e ação ou passos em `pt-BR.json`; um código novo sem entrada reprova o teste; nenhuma mensagem de erro do front nem de `messages.properties` cita a Ajuda.
- CA12 (R8, R2): dado uma ação recusada com erro previsto (ex.: `MODALITY_NOT_ACTIVE`, `CHARGE_NOT_PAYABLE`, `TOO_MANY_REQUESTS`), então o aviso traz a mensagem e a ação ou o "Como resolver" do catálogo, sem código; a ação que leva a outra tela só aparece para quem pode abri-la.
- CA13 (R9, R11): dado "Como resolver", então abre dois ou três passos, em gaveta a partir de 1024 px e em painel de baixo abaixo disso, fecha com Esc e pelo botão e devolve o foco.
- CA14 (R12, R11): dado a vitrine nos dois temas e em 360 px, então mostra o aviso da ação, o código de rastreio, "Como resolver" e a tela do sistema, sem violação no axe e sem rolagem horizontal.

## 4. Plano técnico

- Dados: não muda.
- API: rota nova `POST /api/v1/client-errors`, qualquer conta autenticada, corpo `{ screen, error }`: `screen` é o padrão da rota do mapa (`^[A-Za-z0-9/:_-]{1,100}$`), `error` é o nome da classe do erro (`^[A-Za-z]{1,40}$`). 204; 400 fora do formato; 401 sem sessão. Só escreve `log.warn` (o `traceId` vem do MDC). Sem tabela, sem auditoria (não altera dado). Recusa por somente leitura, termo pendente ou duas etapas é aceita: a tela fica sem código. Entra em `docs/openapi.yaml` e no MSW. A criar: `backend/src/main/java/br/com/ctcore/api/error/ClientErrorController.java`, `ClientErrorIT` (em `backend/src/test/java/br/com/ctcore/api/error/`), `frontend/e2e/erros-sistema.spec.ts` e o caso visual da tela de sistema em `frontend/visual/casos.ts`.
- Interface:
  - `frontend/src/lib/api.ts`: `ApiError` ganha `traceId` (do corpo, ou do cabeçalho `X-Trace-Id`); `failure` devolve `SERVER_DOWN` para 502/503/504 sem `code`; `api` (GET) e `apiBlob` ganham tempo máximo de 20 s (`TIMEOUT`) e 2 novas tentativas (1 s e 3 s) para `NETWORK`, `TIMEOUT` e `SERVER_DOWN`; os tempos ficam num objeto exportado, zerado em `src/test/setup.ts`. O react-query segue com `retry: false` (um lugar só tenta de novo). Leitura que desiste avisa o estado de conexão (`sem internet` se `navigator.onLine` é falso, senão `servidor fora`); qualquer resposta do servidor limpa.
  - A criar, em `frontend/src/components/errors/`: `SystemScreen.tsx` (tela cheia, botões embaixo no celular; e-mail por `platformContact()`), `SystemGate.tsx` (envolve as rotas em `App.tsx`: fronteira de erro de classe, zerada ao mudar de endereço, mais o estado de conexão; com a conexão fora, as rotas ficam montadas e escondidas, para não perder o digitado, e "Tentar de novo" limpa o estado e refaz as consultas com erro), `TraceCode.tsx`, `ActionError.tsx` (recebe o erro pego no `catch`, mensagem da tela opcional e a ação da tela), `HowToFix.tsx` e `catalog.ts`.
  - Catálogo: por código, a chave `apiErrors.<CODE>.message` e uma saída: ação que a tela fornece (recarregar, reenviar, atualizar a lista, tentar de novo), link para rota do mapa (só se `canAccess`), ou `apiErrors.<CODE>.steps` (2 ou 3 passos). `MALFORMED_REQUEST`, `METHOD_NOT_ALLOWED`, `UNSUPPORTED_MEDIA_TYPE` e `INTERNAL_ERROR` são inesperados (D6). Mensagem específica que a tela já tem continua valendo; o catálogo cobre o que hoje cai no texto genérico.
  - Saídas por grupo: recarregar os dados (`EDIT_CONFLICT`, `PRECONDITION_REQUIRED`, reaproveitando `useEditConflict` e `EditConflictDialog`); atualizar (`CHARGE_NOT_PAYABLE`, `PROOF_NOT_PENDING`, `PAYABLE_NOT_OPEN`, `REQUEST_NOT_OPEN`, `ANNOUNCEMENT_ALREADY_SENT`, `PAYMENT_PENDING`); entrar de novo (`UNAUTHENTICATED`, `SESSION_REPLACED`, `TWO_FACTOR_TICKET_INVALID`); link novo (`RESET_LINK_INVALID`, `INVITE_INVALID`, `CONFIRMATION_INVALID`, `EMAIL_CHANGE_INVALID`, nas telas que já têm `LinkExpiredState`); link de rota (`MODALITY_NOT_ACTIVE`, `SUBSCRIPTION_READ_ONLY`, `SUBSCRIPTION_SUSPENDED`, `PAYMENT_ACCOUNT_NOT_CONNECTED`, `TERM_PENDING`, `TWO_FACTOR_SETUP_REQUIRED`); tentar de novo pela própria ação (`PAYMENT_UNAVAILABLE`, `CHALLENGE_FAILED`, `TOO_MANY_REQUESTS`); os demais, passos.
  - Troca nos pontos de erro de ação: os `catch` de gravação em `frontend/src/features/**` (achados com `catch (` em `*.tsx` e `use*.ts`) que hoje mostram texto genérico passam a mostrar `ActionError` no mesmo lugar (`Banner`, rodapé de janela ou toast). Onde `ErrorState` é usado para refazer uma gravação (`DeleteAccountDialog`, `ConfirmEmailPage`, `PrivacyTab`, `BackupCodesDialog`), passa a `ActionError`.
  - `components/states/states.tsx`: `ForbiddenState` sem `action` ganha "Ir ao Início" (só dentro de roteador). Telas cheias com `EmptyState` de não encontrado ganham a volta à lista (`EventPanelPage`, `LessonPanelPage`, `ClassFormPage`, `RenegotiatePage`, `PlatformOrganizationPage`, `PublicReceiptPage`); gavetas já têm o fechar.
  - `dev/Vitrine.tsx`: seção "Erros" nos dois temas. `i18n/pt-BR.json`: `apiErrors`, `systemError`, textos das peças. `mocks/handlers.ts`: rota nova.
- Segurança: rota nova exige sessão e CSRF; só aceita os dois campos no formato fixo (sem texto livre, sem endereço com código de convite ou de senha, sem dado pessoal). Ela não lê nem grava dado de organização. O código curto não dá acesso a nada.
- Documentação: `backend/README.md` (procurar o código curto com `grep <código> logs/ctcore.log`; o `traceId` começa por ele).
- Telas que este item pode mudar:
  - Todas as telas com ação de salvar ou enviar, só no aviso de erro da ação: entrar, cadastro, senha, convite, Minha conta, Alunos, Professores, Turmas, Agenda, Graduações, Pedidos, Comunicados, Financeiro (cobranças, comprovantes, planos, benefícios, contas a pagar), Configurações (organização, unidades, assinatura, dados e segurança), Administradores, Novidades, Plataforma e Portal.
  - Sem permissão (`ForbiddenState`) e não encontrado (lista acima).
  - Tela cheia de sistema (nova) e `/dev/vitrine`.
- Reuso: `ApiError` e `TraceIdFilter` do servidor (sem mudança), `StateCard`, `ErrorState`, `ForbiddenState`, `Drawer`, o painel de baixo do `FilterSheet`, `Banner`, `useBelowSm.ts` (mais uma consulta para 1024 px), `platformContact()`, `canAccess`, `installE2eHook` (`__mswOverride`) para o e2e.
- Riscos: teste que monta o `App` e simula falha de rede numa leitura passa a ver a tela cheia (ajustar o teste, o comportamento é o novo); `api.test.ts` espera `INTERNAL_ERROR` em casos sem corpo; janela aberta (portal do Radix) fica por cima da tela de conexão, mas gravação não aciona a tela; troca em muitos `catch` pode mudar texto que um teste procura. Contagem estimada: mais de 80 arquivos (só medida).

## 5. Tarefas

Etapa 1: código de rastreio, nova tentativa e nível 5.

- [x] T1: `api.ts` com `traceId`, `SERVER_DOWN`, `TIMEOUT`, nova tentativa de GET e estado de conexão — cobre CA3, CA9 — prova (em `frontend/`): `npx vitest run src/lib/api.test.ts`
- [x] T2: rota `POST /api/v1/client-errors`, OpenAPI, MSW e README — cobre CA10 — prova: `./backend/mvnw -f backend/pom.xml verify "-Dtest=OpenApiContractTest,ContractRoutesTest" -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ClientErrorIT -Djacoco.skip=true`
- [x] T3: `TraceCode`, `SystemScreen` e `SystemGate` no `App`, com o relato do erro e a exceção da carteirinha; README do design (R15) se a peça pedir — cobre CA6, CA7, CA8 — prova (em `frontend/`): `npx vitest run src/components/errors`
- [x] T4: e2e do nível 5 (tela que quebra e servidor fora, com volta), em 360 px e axe nos dois temas — cobre CA6, CA7 — prova (em `frontend/`): `npm run e2e:full -- erros-sistema`

Etapa 2: catálogo, peças e nível 4.

- [x] T5: `catalog.ts`, `apiErrors` em `pt-BR.json`, `ActionError` e o teste de inventário (lê `ErrorCode.java`, procura "Ajuda") — cobre CA2, CA11, CA12 — prova (em `frontend/`): `npx vitest run src/components/errors src/i18n`
- [x] T6: `HowToFix` (gaveta e painel de baixo) e seção "Erros" na vitrine — cobre CA13, CA14 — prova (em `frontend/`): `npx vitest run src/components/errors src/dev`
- [x] T7: volta em `ForbiddenState` e nas telas de não encontrado; testes de tela dos níveis 1, 3 e 4 — cobre CA1, CA4, CA5 — prova (em `frontend/`): `npx vitest run src/components/states src/features/agenda src/features/classes`

Etapa 3: erros de ação nas telas.

- [x] T8: `ActionError` nas ações de acesso, conta, cadastro, portal, financeiro e assinatura — cobre CA2, CA3, CA12 — prova (em `frontend/`): `npx vitest run src/features/auth src/features/account src/features/signup src/features/portal src/features/charges src/features/payments src/features/payables src/features/subscription`
- [x] T9: `ActionError` nas demais ações de `features/` (alunos, professores, turmas, agenda, graduações, comunicados, planos, benefícios, organização, unidades, usuários, plataforma e outras) — cobre CA2, CA12 — prova (em `frontend/`): `npx vitest related <arquivos alterados> --run`
- [x] T10: caso visual da tela de sistema e regeração só das referências que mudarem (vitrine, sem permissão, não encontrado) — cobre CA14 — prova (em `frontend/`): `npm run test:visual:docker -- --update-snapshots -g "vitrine|sem-acesso|sistema" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): o código curto são os 8 primeiros caracteres do `traceId`. O log guarda o inteiro, então `grep` acha pelo começo sem mudar o servidor. Alternativa: gerar um código próprio no servidor e registrá-lo nos logs.
- D2 (muda o comportamento): a quebra de tela é registrada pela rota nova, só com sessão, e o código mostrado é o desse registro; sem isso o nível 5 não teria código "igual ao dos logs". Antes do login a tela quebrada não mostra código. Alternativas: não mostrar código no nível 5 (contraria a RNF-61) ou rota pública com limite por IP (superfície aberta sem necessidade).
- D3 (muda o comportamento): a tela do nível 5 é cheia, também quando só o miolo quebrou; a saída é "Tentar de novo" ou "Ir ao Início". Uma fronteira só, em volta das rotas, cobre moldura e rota. Alternativa: fronteira dentro de cada moldura, mantendo o menu.
- D4 (muda o comportamento): só leitura (GET) é tentada de novo, 2 vezes. Nenhuma gravação é, nem a que leva chave de idempotência: a RNF-61 permite, não obriga, e o pagamento é proibido. `PAYMENT_UNAVAILABLE` é erro previsto e não é repetido.
- D5 (muda o comportamento): gravação que falha por conexão não abre a tela cheia: o aviso fica no lugar da ação, para não perder o digitado, e não afirma "nada foi salvo", porque não dá para saber. Só leitura que desiste abre a tela de sistema.
- D6 (muda o comportamento): são inesperados `INTERNAL_ERROR` e os três códigos que só aparecem por defeito do front (`MALFORMED_REQUEST`, `METHOD_NOT_ALLOWED`, `UNSUPPORTED_MEDIA_TYPE`). 502/503/504 sem corpo é servidor fora, sem código, porque não há o que procurar no log.
- D7: a mensagem e a ação ficam num catálogo único no front; texto específico que a tela já tem permanece. Alternativa: repetir a entrada de cada código em cada tela.
- D8 (muda o comportamento): "tablet" é toda largura abaixo de 1024 px; a partir daí vale a gaveta.
- Suposição: o proxy da hospedagem responde 502, 503 ou 504 (sem o corpo da API) quando o back-end está fora; se responder 500 ou página 200, o nível 5 de servidor fora não aparece e a detecção precisa de outro sinal.

## Construção

Etapas 1 (T1 a T4), 2 (T5 a T7) e 3 (T8 a T10) prontas.

- T1 — arquivos: `frontend/src/lib/api.ts`, `api.test.ts`, `src/test/setup.ts`; testes que simulavam falha de rede numa leitura para um erro de bloco passaram a usar 500 (`OrganizationSettingsPage`, `UnitSettingsPage`, `PublicReceiptPage`, `PaymentDialog`, `UnitModalitiesSection`) e o CA6 de `PortalCardPage` conta as 3 tentativas — prova: `npx vitest run src/lib/api.test.ts` → 17 passaram; os arquivos de teste com falha de rede ou 50x em organization, units, payments e portal → 405 passaram
- T2 — arquivos: `api/error/ClientErrorController.java`, `isolation/OrganizationScopeFilter.java`, `identity/ClientErrorIT.java`, `docs/openapi.yaml`, `mocks/handlers.ts`, `backend/README.md` — prova: comando da tarefa → ClientErrorIT 2, ContractRoutesTest 3 e OpenApiContractTest 4, todos passaram
- T3 — arquivos: `components/errors/TraceCode.tsx`, `SystemScreen.tsx`, `SystemGate.tsx`, `SystemGate.test.tsx`, `App.tsx`, `i18n/pt-BR.json` — prova: `npx vitest run src/components/errors` → 5 passaram
- T4 — arquivos: `frontend/e2e/erros-sistema.spec.ts` — prova: `npm run e2e:full -- erros-sistema` → 4 passaram (claro e escuro, 360 px, axe, tela dentro da volta à moldura)
- T5 — arquivos: `components/errors/catalog.ts`, `ActionError.tsx`, `ActionError.test.tsx`, `catalog.test.ts`, `i18n/pt-BR.json` (`apiErrors`, `actionError`), `lib/api.ts` (`PASSING` exportado), `features/auth/SessionProvider.tsx` (`useOptionalSession`), `TraceCode.tsx` — prova: `npx vitest run src/components/errors src/i18n` → passaram
- T6 — arquivos: `components/errors/HowToFix.tsx`, `components/query/useBelowSm.ts` (`useBelowLg`), `SystemScreen.tsx` (amostra `preview`), `dev/Vitrine.tsx`, `docs/design/README.md`, `e2e/erros-sistema.spec.ts` (vitrine em 360 px, axe nos dois temas) — prova: `npx vitest run src/components/errors src/dev` → passaram; `npm run e2e:full -- erros-sistema` → 5 passaram
- T7 — arquivos: `components/states/states.tsx` (`BackAction`; sem permissão sempre leva ao Início), `index.ts`, `ClassFormPage.tsx`, `RenegotiatePage.tsx`, `PlatformOrganizationPage.tsx`, `PublicReceiptPage.tsx` e testes — prova: `npx vitest run src/components/states src/features/agenda src/features/classes` → passaram

Testes da etapa 2: `npx vitest run src/features/portal src/features/auth src/features/account src/features/agenda src/features/classes src/dev src/components/errors src/components/states src/i18n src/test` → 883 passaram; testes de `PlatformOrganizationPage`, `PublicReceiptPage` e `RenegotiatePage` passaram; `npm run test:estrutura` → 981; `lint` e `typecheck` sem erros
Desvios da etapa 2:
- Catálogo mais simples que o plano: todo código previsto tem mensagem e 2 ou 3 passos; a ação da tela (recarregar, atualizar, reenviar) vem por prop de `ActionError`, e o catálogo só guarda o atalho de rota. Não há grupos por tipo de saída.
- `TERM_PENDING` fica só com os passos: não há rota própria para aceitar o termo.
- `LessonPanelPage` e `EventPanelPage` já tinham a volta à agenda e não mudaram.
- O axe do e2e da vitrine olha só a seção "Erros": a página inteira já tem, em outra seção, uma área rolável sem foco (fora do item).

Testes do item: `npm run lint` e `npm run typecheck` sem erros; `npm run test:estrutura` → 981 passaram; `npx vitest run src/lib/api.test.ts src/components/errors src/mocks/msw.test.ts src/i18n src/test src/components/design-readme.test.ts src/routes` → 183 passaram
Desvios:
- `ClientErrorIT` ficou no pacote `identity` (não em `api/error`), para reusar os auxiliares de sessão do `AuthBase`, que são do pacote.
- A rota nova foi liberada no `OrganizationScopeFilter`: sem isso, conta sem vínculo e equipe da plataforma recebiam 403, e o plano pede qualquer conta autenticada. Coordenador que ainda não ligou as duas etapas recebe 403 (aceito pelo plano).
- O README do design não mudou: a linha das peças entra com a vitrine (T6).

- T8 — arquivos: telas de `features/{auth,account,signup,portal,charges,payments,payables,subscription}` com catch de gravação, `components/errors/ActionError.tsx` (`plain`), `components/ui/toast.tsx` (o aviso de erro aceita elemento) e testes que esperavam o texto genérico antigo — prova: `npx vitest run src/features/{account,auth,signup,portal,subscription}` → 691 passaram; `charges`, `payments` e `payables` passaram na rodada de T9
- T9 — arquivos: telas das demais pastas de `features/` com catch de gravação, `platform/platformWrite.ts` (`WriteError.failure`) e testes — prova: `npx vitest run` por grupo de pastas → todos passaram depois de ajustar os textos esperados
- T10 — arquivos: `visual/casos.ts` (caso `sistema-servidor-fora`), `visual/telas.visual.ts` (`falha.body`) — prova: `npm run test:visual:docker -- --update-snapshots -g "vitrine|sem-acesso|sistema" --workers=2` → 17 passaram

Testes da etapa 3: `lint`, `typecheck` e `build` sem erros; `npm run test:estrutura` → 981; `npx vitest run src/components/{errors,ui,states} src/i18n src/mocks src/lib src/test` → 807; `npm run e2e:full -- erros-sistema` → 5 passaram
Referências visuais: `vitrine-{390,1440}-{claro,escuro}.png` (seção "Erros") e, novas, `sistema-servidor-fora-{390,1440}-{claro,escuro}.png`; `sem-acesso` e `vitrine-avisos` sem mudança
Desvios da etapa 3:
- Só o ramo genérico de cada catch passou a `ActionError`; a mensagem específica que a tela já tinha continua (D7). Em charges, `CHARGE_NOT_PAYABLE` usa o catálogo.
- Onde a tela trocava o formulário por `ErrorState` ao falhar o envio (acesso, cadastro, assistente e janelas), o aviso entra no formulário, com "Tentar de Novo" onde já havia.
- Ficaram como estavam: falha de envio de foto (texto próprio da tela), download de recibo e de dados (leitura) e o simulador de pagamento (só desenvolvimento).
- As chaves de tradução dos textos genéricos antigos não foram apagadas; várias são montadas por prefixo.
- Três suítes rodadas juntas passaram do limite de 10 minutos da ferramenta e foram encerradas; rodaram de novo em grupos menores.
Arquivos contáveis (código, testes e i18n): 173

### Correção da rodada 1

Causa: `produto`.

- 503 sem corpo mostrava "indisponível, nada foi cobrado" (CA3, D5): pagamento da primeira fatura, pagamento da fatura da assinatura e conta de recebimento (conectar e demais ações) decidem pelo código `PAYMENT_UNAVAILABLE`, não pelo status; sem corpo, `SERVER_DOWN` vai para o `ActionError` — arquivos: `AcceptPaymentPage.tsx`, `InvoicesTab.tsx`, `PaymentAccountsTab.tsx`, `AcceptPaymentPage.test.tsx` (teste novo), `PaymentAccountsTab.test.tsx` (o mock passa a mandar o código, como o servidor) — prova: `npx vitest run` das três telas → 32 passaram; `npm run lint` e `npm run typecheck` → sem erros

### Correção da entrega

Causa: `produto`. CI pegou o que o local não pegou: `test:cov` com 2 erros não tratados (`window is not defined` em `SessionProvider`).

- A leitura da sessão, agora com novas tentativas, podia desistir depois de o provedor desmontar e o ambiente do teste acabar; o `SessionProvider` passa a ignorar a resposta depois de desmontado (cobre os dois arquivos que falharam e qualquer outro que monte o provedor) — arquivos: `features/auth/SessionProvider.tsx` (sai também o `eslint-disable` que ficou sem uso), `SessionProvider.unmount.test.tsx` (novo; reproduzia o erro não tratado sem a correção) — prova: `npx vitest run src/features/auth src/components/errors/SystemGate.test.tsx` → 18 arquivos, 162 passaram, sem erro não tratado; `src/features/students/enrollment-wizard` passou na mesma correção; `npm run lint`, `typecheck` sem erros; `npm run test:estrutura` → 994 passaram

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-25, estado bfeb5b2a9b5a25192e41e1d28844ac83b6232abb

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Vitest das telas (384 arquivos, todos passaram): erros de campo seguem como texto no campo; no diff, erro com `fields` não vira `ActionError` |
| CA2 | PASSOU | `ActionError.test.tsx` (mensagem, "nada foi salvo", 8 caracteres, copiar); no diff, o formulário fica montado nas telas de envio |
| CA3 | NÃO PASSOU | achado 1: 503 sem corpo em pagamento e conta de recebimento não usa o aviso de "não se sabe se foi salvo" |
| CA4 | PASSOU | Vitest das telas; visual `cobrancas-erro`, `novidades-sugestoes-erro` e `alunos-cadastro-rapido-erro` sem diferença |
| CA5 | PASSOU | `states.test.tsx` e testes de tela; visual `sem-acesso` e `pagina-nao-encontrada`; no diff, "Voltar à lista" ou "Ir ao Início" nas telas de não encontrado |
| CA6 | PASSOU | `SystemGate.test.tsx` e `e2e:full -- erros-sistema` (5 passaram) |
| CA7 | PASSOU | `SystemGate.test.tsx`, e2e de servidor fora, `api.test.ts` |
| CA8 | PASSOU | `SystemGate.test.tsx` (sem internet e carteirinha) |
| CA9 | PASSOU | `api.test.ts`; `queryClient` com `retry: false` |
| CA10 | PASSOU | `ClientErrorIT` 2 de 2; `mvnw test` 245 de 245 (inclui o contrato) |
| CA11 | PASSOU | `catalog.test.ts` |
| CA12 | PASSOU | `ActionError.test.tsx`; mensagem própria de tela continua valendo (D7) |
| CA13 | PASSOU | `ActionError.test.tsx`, e2e da vitrine |
| CA14 | PASSOU | e2e da vitrine (360 px, axe nos dois temas); visual `vitrine` |

Comandos:
- `npm run lint`, `typecheck`, `build`: sem erros. `npm run test:estrutura`: 981 passaram.
- `npx vitest run` em três grupos (todas as pastas tocadas, os compartilhados e a raiz): 92 arquivos e 1077 testes; 47 e 419; 245 e 2713; todos passaram.
- `mvnw test`: 245 passaram. `mvnw verify -Dit.test=ClientErrorIT`: 2 passaram.
- `npm run e2e:full -- erros-sistema`: 5 passaram. `npm run e2e:full -- agenda.spec alunos.spec assinatura.spec barra-360px portal-pagamento sessao-unica`: 42 passaram.
- `npm run test:visual:docker -- -g "vitrine|sem-acesso|sistema|pagina-nao-encontrada|-erro" --workers=2` (sem `--update-snapshots`): 33 passaram, nenhuma diferença (`vitrine`, `vitrine-avisos`, `sem-acesso`, `sistema-servidor-fora`, `pagina-nao-encontrada`, `novidades-sugestoes-erro`, `alunos-cadastro-rapido-erro`, `cobrancas-erro` e os demais casos que o filtro pegou).

Instáveis: nenhum.

Achados:
- obrigatório, código, `frontend/src/features/signup/AcceptPaymentPage.tsx:127`, `features/subscription/InvoicesTab.tsx:46` e `features/organization/PaymentAccountsTab.tsx:40` e `:91` — esperado (CA3, D5, RNF-24): falha por 502, 503 ou 504 sem corpo da API mostra o aviso de que não se sabe se foi salvo, para conferir antes de repetir. Observado: o ramo decide por `status === 503`, e `failure()` em `lib/api.ts` devolve `ApiError(503, "SERVER_DOWN")` para o 503 sem corpo; a tela mostra então "O pagamento está indisponível agora. Nada foi cobrado." (`signup.payment.unavailable`, `subscription.pay.unavailable`) ou "provedor indisponível" (`unitSettings.connectUnavailable`). Evidência: leitura do código nas linhas citadas; 502 e 504 caem no `ActionError`, só o 503 não. Numa cobrança, afirmar que nada foi cobrado sem saber pode levar a pagar duas vezes. Corrigir: decidir pelo código (`err.code === "PAYMENT_UNAVAILABLE"`, ou o código que o servidor manda nessas rotas) em vez do status, deixando `SERVER_DOWN` ir para o `ActionError`; um teste de tela de pagamento com 503 sem corpo.
- sugestão, código, telas com texto próprio para 429 (entrar, senha, e-mail, exclusão de conta, duas etapas) — a mensagem diz para esperar, mas não traz o "Como resolver" do catálogo (aceito por D7).
- sugestão, código, `features/students/StudentEditPage.tsx` e `features/teachers/TeacherForm.tsx` (envio de foto) — o texto próprio não distingue falha sem resposta do servidor (desvio já anotado na construção).

### Rodada 2 — OK — 2026-12-25, estado 983e8ec09487d2ed07a731799eb07a0def43b354

| Critério | Status | Evidência |
|---|---|---|
| CA3 | PASSOU | os quatro ramos decidem pelo código `PAYMENT_UNAVAILABLE` (o mesmo que o servidor lança nessas rotas); 502, 503 e 504 sem corpo caem no `ActionError` ("não dá para saber se foi salvo"); teste novo em `AcceptPaymentPage.test.tsx` passou; busca não achou outro ramo de gravação decidindo por status 50x |
| CA1, CA2, CA4 a CA14 | PASSOU | mantidos da rodada 1; a correção só toca os ramos acima e a regressão abaixo passou |

Comandos:
- `npm run lint`, `typecheck`, `build`: sem erros. `npm run test:estrutura`: 45 arquivos, 981 passaram.
- `npx vitest related <arquivos do item, sem os compartilhados, mais os testes dos compartilhados> --run`: 161 arquivos, 2253 passaram.
- `mvnw test`: 245 passaram. `mvnw verify -Dit.test=ClientErrorIT`: 2 passaram.
- `npm run e2e:full -- erros-sistema agenda.spec alunos.spec assinatura.spec barra-360px portal-pagamento sessao-unica cadastro-pagamento organizacao-recebimento`: 50 passaram (o `TypeError` de `AgendaPage` no log é a quebra provocada pelo `erros-sistema`).
- `npm run test:visual:docker -- -g "vitrine|sem-acesso|sistema|pagina-nao-encontrada|-erro|cadastro-aceite|assinatura|recebimento" --workers=2` (sem `--update-snapshots`): 77 passaram, nenhuma diferença.

Instáveis: nenhum.

Achados:
- o obrigatório da rodada 1 está corrigido; nenhum obrigatório novo.
- sugestão, código, `features/subscription/InvoicesTab.tsx` e `features/organization/PaymentAccountsTab.tsx` — o caso "503 sem corpo" só tem teste em `AcceptPaymentPage`.
- as duas sugestões da rodada 1 continuam valendo.

### Rodada 3 — OK — 2026-12-25, estado c2894ae9929ed2a5e1df72e3feb6e4ce77b2231d

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA14 | PASSOU | mantidos das rodadas 1 e 2; a correção só faz o `SessionProvider` ignorar a resposta depois de desmontado, e a regressão abaixo passou já com a `dev` mesclada (ca74b266) |

Correção da entrega conferida: `SessionProvider.unmount.test.tsx` passa com a correção; sem a guarda (retirada em memória por um plugin de transformação, sem tocar no arquivo), o vitest acusa 1 erro não tratado. `SystemGate.test.tsx` e `enrollment-wizard`, origem das duas falhas do CI, passaram sem erro não tratado.

Comandos:
- `npm run lint`, `typecheck`, `build`: sem erros. `npm run test:estrutura`: 50 arquivos, 994 passaram.
- `npx vitest run <39 testes do item> src/features/auth src/components/errors src/features/students/enrollment-wizard`: 65 arquivos, 915 passaram (o `SessionProvider` é compartilhado e ficou fora do `vitest related`).
- `mvnw test`: 245 passaram. `mvnw verify -Dit.test=ClientErrorIT`: 2 passaram.
- `npm run e2e:full -- erros-sistema agenda.spec alunos.spec assinatura.spec barra-360px portal-pagamento sessao-unica cadastro-pagamento organizacao-recebimento`: 50 passaram.
- `npm run test:visual:docker -- -g "vitrine|sem-acesso|sistema|pagina-nao-encontrada|-erro|cadastro-aceite|assinatura|recebimento" --workers=2` (sem `--update-snapshots`): 77 passaram, nenhuma diferença.

Instáveis: nenhum.

Achados:
- nenhum obrigatório novo; as sugestões das rodadas anteriores continuam valendo.

## Entrega

O que muda: erro de tela passa a ser escolhido pelo tamanho do problema. Falha de sistema (servidor fora, sem internet, tempo esgotado) vira tela cheia com botão de tentar de novo, com a conexão acompanhada pelo `SystemGate`; falha de ação (gravar, enviar, pagar) vira aviso no próprio lugar, com o formulário montado e o código de rastreio (`TraceCode`) para o suporte; o catálogo (`catalog.ts`) dá a causa e o passo de resolução. Leitura (GET) tenta de novo duas vezes com tempo máximo de 20 s. O backend devolve `traceId` no corpo e no cabeçalho `X-Trace-Id` (`ClientErrorController`, rota no `docs/openapi.yaml`).

Como foi verificado: rodada 2 da verificação, OK (estado 983e8ec0). Lint, typecheck, build, testes de estrutura, vitest por grupo de pastas (161 arquivos, 2253 testes), `mvnw test` (245), `ClientErrorIT` (2), e2e `erros-sistema` e telas afetadas (50), visual sem `--update-snapshots` (77 casos sem diferença).

Decisões que quem ler precisa saber:
- Pagamento e conta de recebimento decidem pelo código `PAYMENT_UNAVAILABLE`, não pelo status HTTP: um 503 sem corpo não diz que nada foi cobrado (correção da rodada 1, CA3).
- A rota de contrato de erro foi liberada no `OrganizationScopeFilter` para qualquer conta autenticada (plano). Coordenador sem as duas etapas de conexão ainda recebe 403.
- Textos próprios de tela (429, falha de envio de foto, download de recibo) continuam como estão (D7); só o ramo genérico de cada `catch` passou para `ActionError`.
- Referências visuais novas: `sistema-servidor-fora` e as da seção "Erros" da vitrine.

Limitações: o aviso de 429 nas telas de entrada e senha não traz o "Como resolver" do catálogo. O `StudentEditPage` e o `TeacherForm` não distinguem falha sem resposta na foto. As chaves antigas de texto genérico não foram apagadas (várias são montadas por prefixo).

Falha do CI (PR #1137, run 51831827354, job `frontend`, passo `npm run test:cov`): 397 arquivos e 4633 testes passaram, mas o vitest reportou 2 erros não tratados e encerrou com falha. Causa: `ReferenceError: window is not defined` disparado por `setStateRaw` em `src/features/auth/SessionProvider.tsx:35`, durante o teardown do ambiente, vindo de `src/components/errors/SystemGate.test.tsx` (teste novo deste item) e de `src/features/students/enrollment-wizard/StepDone.test.tsx`. Efeito de atualização de estado assíncrono que sobra depois do fim do teste. Correção feita na verificação (rodada 3, estado c2894ae9): o `SessionProvider` ignora a resposta depois de desmontado (guarda no `SessionProvider.tsx`) e o teste `SessionProvider.unmount.test.tsx` prova a guarda. Sem a correção, o teste acusa o erro não tratado; com ela, passa. Antes do push, a `dev` foi mesclada (commit `Merge origin/dev into item/1010`), e o CI do PR roda sobre essa branch.

Segunda falha do CI (run 51837099865, commit c8d064dd, job `frontend`, passo `npm run test:cov`): 1 arquivo falhou, `src/test/historicoAcoes.test.ts`, com `expected ['student.origin_proof_purged'] to deeply equal []`. Não é deste item: a `dev` ficou vermelha com o `student.origin_proof_purged` da #335, e a #1142 (commit 9068cd66 na `dev`) corrige o teste. Nova mesclagem da `dev` na branch (commit a7347874), sem alteração do código do item; o CI do PR roda de novo sobre essa base.
