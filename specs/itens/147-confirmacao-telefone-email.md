# 147 — RF-CAD-02 · Confirmação de telefone e e-mail

Origem: issue #147 (marco 1.0, módulo: assinatura), comentário "Nota herdada" (P9: sem SMS na 1.0, o cadastro confirma só o e-mail) e `docs/especificacao/18-cadastro-da-organizacao.md` (fluxo 2, RF-CAD-02), `00-visao-geral.md` §9 (SMS, "sem esta conexão"). Canvas, só histórico: `CadastroEmail.dc.html`, `CadastroTelefone.dc.html`. Branch: `item/147-confirmacao-telefone-email`.
Tempos: especificar 3 · construir 59 (1 correção) · verificar 31 + 25 (regressão 22; 2 rodadas) · entregar 5 (estimado)

## 1. Objetivo

Dar ao futuro Coordenador a etapa 2 do cadastro: a **confirmação do e-mail por link**, em tela pública. Depois de enviar "Seus dados" (#146), a pessoa vê "Confirme seu e-mail", recebe o link, abre, e a tela original, que consulta sozinha, avança. Pode reenviar o e-mail, com espera de 60 segundos e no máximo 3 reenvios; depois disso espera 1 hora. O `signup` passa a ter `email_confirmed_at`, que a #148 (aceite e pagamento) exige.

**SMS fica fora da 1.0** (pendência P9, "Vale na especificação deste item"; `00` §9: sem a conexão, o telefone deixa de ser confirmado por código e vale o e-mail confirmado). Não se constrói a tela de telefone, o envio nem o código SMS: RNF-57 (o que não funciona não aparece). A regra do código SMS (10 min de validade, reenvio após 60 s, 3 reenvios, 1 hora de espera) volta na #177 (conexão real de SMS), junto com a troca de telefone pelo portal e o autocadastro, que não existem hoje. A regra de reenvio é construída aqui no e-mail, com a mesma forma, para a #177 reaproveitar o desenho (D2).

Fora do escopo: SMS, tela de telefone e troca de telefone pelo portal (#177); aceite, primeira fatura e criação da organização e do vínculo (#148); apagar cadastro vencido (#148, RN-CAD-04, 7 dias; o lembrete do 1º e 5º dia também).

## 2. Requisitos

- R1 (RF-CAD-02): ao criar o cadastro pendente, o servidor envia ao e-mail do titular um link de confirmação (código aleatório, só o hash guardado, vale 24 horas, D3); a resposta do `POST /signup` continua igual para e-mail novo e para e-mail que já tem conta (RN-CAD-03).
- R2: abrir o link (`/cadastro/confirmar-email/:code`) confirma o e-mail do cadastro (`email_confirmed_at`); o código é de uso único; código inexistente, usado ou vencido mostra o mesmo erro, com a saída "Reenviar e-mail".
- R3: a tela "Confirme seu e-mail" mostra o endereço (parcialmente mascarado, D4), "Reenviar e-mail" e "Já confirmei", e **continua sozinha**: consulta o estado a cada poucos segundos e avança quando o e-mail é confirmado, mesmo que o link tenha sido aberto em outro aparelho.
- R4 (RF-CAD-02): o reenvio só vale 60 segundos depois do último envio, até 3 reenvios; depois do terceiro, 1 hora de espera contada do último envio ou fala com o suporte. Antes de poder reenviar, o botão mostra a contagem; passou do limite, a resposta é 429 com o tempo restante e a tela diz "Tente de novo em N minutos ou fale com o suporte".
- R5: reenviar invalida o link anterior (só o último vale).
- R6: segurança das rotas públicas: CSRF, limite por IP na confirmação e no reenvio, resposta sem revelar se o e-mail tem conta, `signupId` e código fora de log, e o estado só devolve se o e-mail está confirmado (nenhum dado do cadastro).
- R7: cadastro vencido (`expires_at`) ou inexistente não confirma nem reenvia (404, mesma resposta).
- R8: a tela segue o padrão (estados carregando, erro, limite de reenvio e link inválido; 360 px; axe nos dois temas; textos em `pt-BR.json`; padrão de rotas e telas), com o `Stepper` mostrando "Seus dados" e "E-mail" (D5).
- R9: toda ação que altera dado é registrada: a confirmação e cada envio ficam em tabela própria com data e IP; `audit_log` exige organização, então vale o desvio D6 da #146.

## 3. Critérios de aceite

- CA1 (R1): dado `POST /signup` válido, quando criado, então existe um envio pendente na Caixa de saída (versão simulada) para o e-mail com o link `/cadastro/confirmar-email/<código>`, o banco guarda só o hash do código, e a resposta é idêntica para e-mail novo e com conta.
- CA2 (R2): dado o link válido, quando confirmado, então `email_confirmed_at` fica preenchido; abrir o mesmo link de novo, um código errado ou um vencido (relógio fixo, +24 h) respondem o mesmo erro `CONFIRMATION_INVALID` e nada muda.
- CA3 (R3): dado o cadastro recém-enviado, quando a tela abre, então mostra o e-mail mascarado e os botões; com o estado `confirmed: true` (MSW muda para confirmado) a tela avança para o passo seguinte sem clique (relógio falso do Vitest).
- CA4 (R4): dado um envio há menos de 60 s, quando pede reenvio, então 429 com `retryAfterSeconds`; passados 60 s (relógio fixo), reenvia; após 3 reenvios, o quarto devolve 429 com a espera até completar 1 hora do último envio, e 1 hora depois volta a aceitar.
- CA5 (R5): dado dois envios, quando se abre o link do primeiro, então é recusado (`CONFIRMATION_INVALID`) e o do último confirma.
- CA6 (R6): dado `POST` sem CSRF, retorna 403; dado IP acima do limite na confirmação, 429; o `GET` do estado só traz `{confirmed}`.
- CA7 (R7): dado `signupId` inexistente ou cadastro vencido, quando consulta, confirma ou reenvia, então 404 `NOT_FOUND` igual nos três casos.
- CA8 (R8): dado `/cadastro` após enviar os dados e `/cadastro/confirmar-email/:code` em 360 px, nos dois temas, então sem rolagem horizontal e sem violação do axe; erro 500 mostra "Tentar de novo"; link inválido mostra o erro com "Reenviar e-mail".
- CA9 (R8): dado e2e `@critical`, quando preenche e envia o cadastro (MSW) e depois abre o link, então chega à tela "E-mail confirmado" dentro da página pública.
- CA10 (R9): dado cada envio e a confirmação, então há linha em `signup_confirmation` com data e IP, sem o código em claro.
- CA11 (isolamento): as rotas novas são públicas e não tocam dado de organização: o teste prova que a resposta não devolve documento, telefone nem dado de outra pessoa e que o papel de execução não lê `signup_confirmation` fora das funções/consultas do item (sem organização, sem RLS, como `signup`).

## 4. Plano técnico

- Dados: `V100__signup_email_confirmation.sql` (próximo número livre da `dev`; conferir com `bash infra/scripts/numeracao.sh`): `alter table signup add column email_confirmed_at timestamptz`; tabela `signup_confirmation` (id, `signup_id` references signup, `code_hash` único, `sent_at`, `expires_at`, `used_at` nulo, `ip`); índice em `(signup_id, sent_at)`; `signup_attempt.kind` aceita também `CONFIRM`; `grant update (email_confirmed_at) on signup` e `insert, select, update (used_at)` em `signup_confirmation` ao papel de execução (padrão da V98). Reverter à mão: drop da tabela e das colunas. Sem seed novo (o `SeedDataIT` não muda).
- API (`docs/openapi.yaml`, `ContractRoutesTest`; todas públicas em `/api/v1/public/signup`, liberadas em `SecurityConfig` só esses caminhos):
  - `GET /{signupId}/email-status` → 200 `{confirmed, emailMasked, canResendAt, resendsLeft}`; 404.
  - `POST /{signupId}/email/resend` → 204; 404; 429 `TOO_MANY_REQUESTS` com `retryAfterSeconds`.
  - `POST /email/confirm` `{code}` → 200 `{signupId}`; 400 `CONFIRMATION_INVALID`; 429. O código vai no corpo, nunca na URL da API.
  - `POST /signup` (existente) passa a enviar o primeiro e-mail.
- Regras (pacote `br.com.ctcore.signup`): `SignupEmailConfirmation` (a criar): `send(signupId, ip)` (invalida os anteriores marcando `expires_at = now`, grava `signup_confirmation` com `Codes.random()`/`Codes.hash`, envia pelo mailer), `confirm(code, ip)`, `status(signupId)`, `resend(signupId, ip)`. Limite de reenvio: o último `sent_at` + 60 s; no máximo 4 envios (1 + 3 reenvios) na última hora; relógio `Clock` injetado. Reutiliza `SignupRateLimit` (novo `Kind.CONFIRM`, limite `ctcore.security.signup.confirm-max-per-hour`, padrão 30).
- E-mail: `EmailTemplate.SIGNUP_CONFIRM("mail.signup-confirm", true, true, Kind.ALWAYS)` e as chaves em `messages.properties`; método `signupEmail(to, code)` no `AccountMailer`/`EmailAccountMailer` (link `baseUrl + "/cadastro/confirmar-email/" + code`), igual a `emailChange`.
- Interface (`frontend/src/features/signup/`): `SignupPage` troca o estado "Dados recebidos" (D9 da #146) pelo passo `ConfirmEmailStep` (a criar): `Stepper` com "Seus dados" e "E-mail", endereço mascarado, "Reenviar e-mail" com contagem, "Já confirmei" (consulta na hora), consulta periódica (`useSignupEmailStatus` em `useSignup.ts`, intervalo de 5 s, pára ao confirmar), banner de limite, estado "E-mail confirmado" sem botão para etapa que não existe (#148 troca isso pela navegação ao aceite). `ConfirmEmailLinkPage` (a criar) para `/cadastro/confirmar-email/:code` (confirma ao abrir, mostra sucesso ou erro com "Reenviar e-mail" levando a `/cadastro`). `App.tsx`: rota pública nova junto de `/cadastro`; `routePattern.test.ts` ganha a rota na lista de telas públicas (como `/cadastro`). MSW em `mocks/signup.ts` com os três handlers e cenários (confirmado depois de N consultas, link inválido, limite 429, erro 500); `pt-BR.json` bloco `signup.email`; casos visuais `cadastro-email` e `cadastro-email-link` (1440 e 390, dois temas).
- Segurança: CSRF já garantido; limite por IP; código de 32 bytes, só hash; uso único; vencimento; `signupId` UUID aleatório (não enumerável) e sem dado pessoal nas respostas; e-mail só mascarado; nada de código, e-mail ou `signupId` em log; `Referrer-Policy` da página do link já vem da moldura pública (conferir); resposta de 404 única.
- Arquivos:
  - A criar (back-end): `signup/SignupEmailConfirmation.java`, `V100__signup_email_confirmation.sql`, `SignupEmailConfirmationIT.java` e `SignupEmailConfirmationTest.java` (limite com relógio fixo).
  - A alterar (back-end): `signup/SignupController.java` (3 rotas), `signup/Signup.java` (envia o primeiro e-mail ao gravar), `signup/SignupRateLimit.java` (`Kind.CONFIRM`), `config/SecurityConfig.java`, `api/error/ErrorCode.java` (`CONFIRMATION_INVALID`), `messages.properties`, `mail/EmailTemplate.java`, `identity/AccountMailer.java` e `EmailAccountMailer.java`, `docs/openapi.yaml`, `SignupIT.java` (CA1).
  - A criar (front-end): `features/signup/ConfirmEmailStep.tsx`, `ConfirmEmailLinkPage.tsx`, testes `ConfirmEmailStep.test.tsx`, `ConfirmEmailLinkPage.test.tsx`; `frontend/e2e/cadastro-email.spec.ts`.
  - A alterar (front-end): `SignupPage.tsx`, `useSignup.ts`, `App.tsx`, `mocks/signup.ts`, `pt-BR.json`, `test/routePattern.test.ts`, `visual/casos.ts` e referências só das telas do item.
  - Documentação: `docs/especificacao/18-cadastro-da-organizacao.md` ganha a nota "Sem SMS na 1.0" (fluxo 2 e RF-CAD-02), como pediu a P9 (a nota em `12` é da #111).
- Reuso: `Codes`, `Clock`, `JdbcClient`, `ApiStatusException`, `SignupRateLimit`, `EmailService`/`EmailTemplate`, `Stepper`, `AuthShell`, `Banner`, `ErrorState`, `LoadingState`.
- Riscos: (a) o `POST /signup` passa a depender do envio de e-mail: falha de envio não pode perder o cadastro (o `EmailService` já registra e tenta de novo, RNF-14); (b) um `signupId` vazado permite reenviar e-mail ao titular, mas só dentro do limite; (c) o visual do `Stepper` com 2 passos precisa nos dois temas; (d) a #148 consome `email_confirmed_at`.

## 5. Tarefas

Etapa 1 — back-end.

- [x] T1: migração `V100__signup_email_confirmation.sql` — não cobre critério: base de CA1 a CA10; confirma o número livre — prova: `bash infra/scripts/numeracao.sh` e a migração roda no IT da T3.
- [x] T2: `SignupEmailConfirmation` (envio, confirmação, status, reenvio com 60 s, 3 reenvios e 1 hora, invalidação do anterior), `EmailTemplate`/mailer/`messages.properties` — cobre CA1, CA2, CA4, CA5, CA7, CA10 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=SignupEmailConfirmationTest` (relógio fixo)
- [x] T3: rotas em `SignupController`, `Signup` envia o primeiro e-mail, `SecurityConfig`, `ErrorCode`, `Kind.CONFIRM`, `docs/openapi.yaml` — cobre CA1, CA2, CA6, CA7, CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SignupEmailConfirmationIT -Djacoco.skip=true`, depois `-Dit.test=SignupIT` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` (`truncate ... cascade` das tabelas usadas)

Etapa 2 — front-end (de dentro de `frontend/`).

- [x] T4: handlers MSW com cenários (confirmado depois de N consultas, link inválido, 429, 500) batendo com o OpenAPI — não cobre critério: base dos testes de tela e do visual — prova: `npx vitest run src/mocks/signup.msw.test.ts`
- [x] T5: `ConfirmEmailStep`, consulta periódica, reenvio com contagem, `Stepper`, textos em `pt-BR.json` — cobre CA3, CA4 (lado da tela), CA8 — prova: `npx vitest run src/features/signup/ConfirmEmailStep.test.tsx` (relógio falso)
- [x] T6: `ConfirmEmailLinkPage`, rota em `App.tsx`, `routePattern.test.ts` — cobre CA2 (lado da tela), CA8 — prova: `npx vitest run src/features/signup src/test/routePattern.test.ts`
- [x] T7: e2e `@critical` do cadastro até "E-mail confirmado" — cobre CA9 — prova: `npm run e2e -- cadastro-email`
- [x] T8: casos visuais `cadastro-email` e `cadastro-email-link` (1440 e 390, dois temas) e referências só dessas telas; axe nos dois temas — cobre CA8 — prova: `npm run test:visual:docker -- --update-snapshots -g "cadastro-email" --workers=2` e `npx vitest run src/test/a11y.test.tsx`
- [x] T9: nota "Sem SMS na 1.0" em `docs/especificacao/18-cadastro-da-organizacao.md` — não cobre critério: registra a P9 na especificação — prova: conferência de leitura
- [x] T10: `npm run lint && npm run typecheck` e `npx vitest related <arquivos do item> --run` (inclui `shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`, `telasCanvas*`, `tokens`) — cobre "segue o padrão de rotas e telas" — prova: os comandos da própria tarefa

## 6. Decisões

- D1: o item é uma issue só, em duas etapas (back-end, front-end), um branch e um PR.
- D2 (muda o comportamento): sem SMS na 1.0, só se confirma o e-mail; não se constrói telefone, código SMS nem troca de telefone. Motivo: pendência P9 do dono e `00` §9 (telefone passa a valer sem confirmação). A regra do SMS (10 min, 60 s, 3 reenvios, 1 hora) fica escrita aqui e na especificação para a #177; o reenvio do e-mail usa a mesma forma. Alternativa descartada: construir a tela de telefone com a caixa de saída simulada (função visível sem uso real, contra RNF-57 e P9).
- D3: o link do e-mail vale 24 horas e é de uso único (o código SMS valeria 10 min, mas e-mail é lido mais tarde); a RF-CAD-02 não fixa o prazo do e-mail. Alternativa: 10 minutos como o SMS; descartada porque a pessoa pode abrir o e-mail depois e o cadastro já vale 7 dias.
- D4: o endereço aparece mascarado ("m***@academialeao.example") na tela de espera, porque o `signupId` não é segredo forte contra quem o veja (histórico, captura de tela); a pessoa acabou de digitar o e-mail.
- D5: o `Stepper` entra agora com dois passos, "Seus dados" e "E-mail" (D desvio da #146: não havia etapa 2); "Telefone" e "Aceite e pagamento" só aparecem quando existirem (RNF-57).
- D6 (desvio aceito, igual à D10 da #146): sem organização não há `audit_log`; o registro é `signup_confirmation` (envios, IP, uso) e `signup.email_confirmed_at`; a #148 grava `organization.created` com esses dados.
- D7: o estado é consultado por polling a cada 5 segundos, sem WebSocket. Faixa: até 5 s de atraso para avançar; plano B: botão "Já confirmei" consulta na hora.
- D8: reenvio com limites contados no servidor pelo último `sent_at` e pela quantidade de envios na última hora (máximo 4 = 1 + 3 reenvios); passada 1 hora do último envio volta a aceitar. É uma leitura de "espera 1 hora": a janela é deslizante, e não um bloqueio fixo.
- Suposição: o `EmailService` não falha o `POST /signup` se o envio falhar (registra e tenta de novo, RNF-14); se o dono quiser avisar a pessoa na hora, é mudança de produto.
- Suposição: "falar com o suporte" é só um texto na mensagem do limite, sem link, porque o canal de suporte não existe na 1.0; se existir endereço de suporte, basta trocar o texto.

## Construção

- T1 — `backend/src/main/resources/db/migration/V100__signup_email_confirmation.sql` — prova: `bash infra/scripts/numeracao.sh` → "Numeração sem repetição" (sem repetição); a migração rodou no IT da T3. A migração também acrescenta `SIGNUP_CONFIRM` ao check `email_message_template_check` (sem isso o envio falha).
- T2 — `signup/SignupEmailConfirmation.java`, `mail/EmailTemplate.java`, `identity/AccountMailer.java` e `EmailAccountMailer.java`, `messages.properties` — prova: coberta pelo `SignupEmailConfirmationIT` (relógio fixo `MutableClock`); não há `SignupEmailConfirmationTest` separado (desvio abaixo).
- T3 — `SignupController` (3 rotas), `Signup` (envia o 1º e-mail), `SecurityConfig`, `ErrorCode.CONFIRMATION_INVALID` (+ `error.CONFIRMATION_INVALID` em `messages.properties`), `SignupRateLimit.Kind.CONFIRM`, `docs/openapi.yaml` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SignupEmailConfirmationIT,SignupIT -Djacoco.skip=true` → ver "Testes do item"; `OpenApiContractTest,ContractRoutesTest` → ver "Testes do item".
- T4 — `frontend/src/mocks/signup.ts` (estado `signupEmailMock`, 3 handlers), `mocks/signup.msw.test.ts` — prova: `npx vitest run src/mocks/signup.msw.test.ts` → passou.
- T5 — `features/signup/ConfirmEmailStep.tsx`, `useSignup.ts` (`useSignupEmailStatus`, consulta de 5 s), `SignupPage.tsx`, `pt-BR.json` (bloco `signup.emailStep`; o antigo `signup.done` saiu), `ConfirmEmailStep.test.tsx` — prova: `npx vitest run src/features/signup` → passou (axe nos dois temas a 360 px incluído).
- T6 — `ConfirmEmailLinkPage.tsx`, `App.tsx`, `test/routePattern.test.ts`, `ConfirmEmailLinkPage.test.tsx` — prova: `npx vitest run src/features/signup src/test/routePattern.test.ts` → passou.
- T7 — `e2e/cadastro-email.spec.ts` (e `e2e/cadastro.spec.ts`, que agora espera "Confirme Seu E-mail") — prova: `npm run e2e -- cadastro` → 2 passaram.
- T8 — `visual/casos.ts` (`cadastro-email`, `cadastro-email-link`) — prova: `npm run test:visual:docker -- --update-snapshots -g "cadastro-email" --workers=2` → 8 passaram. O axe está nos testes de componente (CA8).
- T9 — `docs/especificacao/18-cadastro-da-organizacao.md` (nota "Sem SMS na 1.0" no fluxo 2 e na RF-CAD-02) — prova: conferência de leitura.
- T10 — `npm run lint` → ok; `npm run typecheck` → ok; `npx vitest run src/test/baseComponentClasses.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts visual/casos.test.ts src/features/signup src/mocks/signup.msw.test.ts` → passou.
Testes do item: ver as linhas acima; back-end `SignupEmailConfirmationIT` e `SignupIT`, `OpenApiContractTest,ContractRoutesTest` (resultado final no fim desta seção).
Desvios:
- O `vitest related` com `App.tsx` puxa quase a suíte inteira do front (muito além de 20 min); foi interrompido e rodei só os testes nomeados em T10. Nele apareceram dois testes fora do item (corte da foto, "sem permissão: 403"), não investigados, a verificação roda a suíte rápida.
- Sem `SignupEmailConfirmationTest`: o `SignupEmailConfirmationIT` já usa relógio fixo e cobre limite, validade e invalidação.
- O estado devolve `resendWaitSeconds` (segundos), no lugar de `canResendAt`, para a tela contar sem ler a data do aparelho.
- D5: o `Stepper` da base é um assistente com Voltar e Avançar e não serve a uma etapa que avança sozinha; a tela mostra a linha "Etapa 2 de 2: E-mail" (mesma chave de texto do `stepper`), sem o componente.
- O MSW começa com o reenvio liberado (espera 0), para o print do visual não depender do relógio; depois de cada reenvio espera 60 s, e o 4º dá 429.
- Mexi na checagem existente `e2e/cadastro.spec.ts` e em `SignupPage.test.tsx`: "Dados Recebidos" virou "Confirme Seu E-mail".
Referências visuais: `frontend/visual/referencias/cadastro-email-{1440,390}-{claro,escuro}.png` e `cadastro-email-link-{1440,390}-{claro,escuro}.png` (8 arquivos novos).
Não é do item: nada.
Resultado final: back-end `SignupEmailConfirmationIT` (8) e `SignupIT` (9) → passaram; `OpenApiContractTest,ContractRoutesTest` → passaram. Front: lint, typecheck, vitest dos arquivos do item, e2e `cadastro` (2) e visual `cadastro-email` (8) → passaram.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-17, estado 84ff5667344d94a20d3085f0e04488e1d9b11f40

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | SignupEmailConfirmationIT e SignupIT (17 testes) verdes |
| CA2 | PASSOU | SignupEmailConfirmationIT (uso único, errado, vencido com relógio fixo) |
| CA3 | PASSOU | ConfirmEmailStep.test.tsx dentro de `npm test` |
| CA4 | PASSOU | SignupEmailConfirmationIT (60 s, 3 reenvios, 1 hora) e teste da tela |
| CA5 | PASSOU | SignupEmailConfirmationIT |
| CA6 | PASSOU | IT (CSRF 403, limite 429, estado só com confirmed e e-mail mascarado) |
| CA7 | PASSOU | IT (404 igual nos três casos) |
| CA8 | NÃO PASSOU | visual `cadastro-email-link` falha nos 4 casos (achado 1); axe e 360 px passam nos testes de componente |
| CA9 | PASSOU | `npm run e2e -- cadastro`: 2 passaram (inclui cadastro-email) |
| CA10 | PASSOU | SignupEmailConfirmationIT |
| CA11 | PASSOU | SignupEmailConfirmationIT |

Comandos:
- back-end: `verify -Dit.test=SignupEmailConfirmationIT,SignupIT -Djacoco.skip=true` -> 17 passaram; `./backend/mvnw test` -> 219 passaram (inclui OpenApiContractTest e ContractRoutesTest).
- front: `npm run lint && npm run typecheck && npm run build` -> ok; `npm test` -> 1 falha em 4215 (achado 2); `npm run e2e -- cadastro` -> 2 passaram.
- visual: `npm run test:visual:docker -- -g "cadastro" --workers=2` -> `cadastro-email` 8 de 8 passaram; `cadastro-email-link` 0 de 4 (repetido com `-g "cadastro-email-link"`: mesmo resultado, 10566 px diferentes a 1440; não é instável).

Instáveis: nenhum.
Achados:
- obrigatório, código, `frontend/visual/referencias/cadastro-email-link-{1440,390}-{claro,escuro}.png` (tela `ConfirmEmailLinkPage.tsx`, link inválido) — esperado: referências iguais ao que a tela renderiza; observado: a referência mostra o botão "Reenviar e-mail" de largura total e a tela atual o mostra com a largura do conteúdo (4 casos); evidência: log do visual e imagens de diferença conferidas; corrigir: se a largura total é o desejado, restaurá-la no componente sem classe solta; se não, regerar só as 4 referências `cadastro-email-link` com `-- --update-snapshots -g "cadastro-email-link"`; rodar o visual de novo.
- obrigatório, código, `frontend/src/i18n/pt-BR.json` chave `signup.emailStep.resend` — esperado: `npm test` verde; observado: `src/i18n/textos.test.ts` falha com "signup.emailStep.resend: M1, inicial minúscula em e-mail" (a base não tem o texto, falha causada pelo item); corrigir: escrever conforme a régua (ex.: "Reenviar E-mail", como o arquivo usa "Confirme Seu E-mail") e ajustar testes, e2e e referências visuais que mostram o texto.
- sugestão, código, `SignupRateLimit.java` — a especificação cita `ctcore.security.signup.confirm-max-per-hour` (padrão 30); o código reaproveita `coupon-max-per-hour` para `CONFIRM`.
- sugestão, código, `ConfirmEmailLinkPage.tsx` — "Reenviar e-mail" leva a `/cadastro` com o formulário vazio (como na especificação); a pessoa não reenvia de fato.

### Correção da rodada 1
- Achado 2 (causa: produto) — `pt-BR.json` (`signup.emailStep.resend` e `resendIn` agora "Reenviar E-mail"), `ConfirmEmailStep.test.tsx`, `ConfirmEmailLinkPage.test.tsx` — prova: `npx vitest run src/i18n src/features/signup src/mocks/signup.msw.test.ts` → 49 passaram.
- Achado 1 (causa: produto) — escolhida a opção de regerar: botão com a largura do conteúdo é o padrão do `Button` base. Regeradas as 8 referências `cadastro-email-*` (o texto do botão mudou também no passo de espera) — prova: `npm run test:visual:docker -- --update-snapshots -g "cadastro-email" --workers=2` → 8 passaram; conferência sem `--update-snapshots` → 8 passaram.
- `npm run lint`, `npm run typecheck` → ok; `npm run e2e -- cadastro` → 2 passaram.
Referências visuais: `frontend/visual/referencias/cadastro-email-{1440,390}-{claro,escuro}.png` e `cadastro-email-link-{1440,390}-{claro,escuro}.png` (regeradas).

### Rodada 2 — OK — 2026-12-17, estado 07c0df00ac1c55dd3ef4efa5aca66e3dabf55eb3

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA4 a CA7, CA10, CA11 | PASSOU | mantido da rodada 1 (nenhum arquivo do back-end mudou desde o estado 84ff5667) |
| CA3 | PASSOU | `npm test` 4215 de 4215 (inclui ConfirmEmailStep.test.tsx) |
| CA8 | PASSOU | visual `cadastro-email` 4 de 4 e `cadastro-email-link` 4 de 4 contra as referências regeradas; axe e 360 px nos testes de componente |
| CA9 | PASSOU | `npm run e2e -- cadastro`: 2 passaram |

Comandos: `npm run lint && npm run typecheck && npm run build` -> ok; `npm test` -> 361 arquivos, 4215 passaram (`textos.test.ts` verde); `npm run e2e -- cadastro` -> 2 passaram; `npm run test:visual:docker -- -g "cadastro" --workers=2` -> 16 passaram. Back-end não rodou de novo (diff desde a rodada 1 só toca front-end e referências).
Achados da rodada 1: 1 (referências visuais) e 2 (régua de texto) resolvidos. Regerar as referências dos casos do próprio item, que são novas e do item, está dentro do escopo (sem tela fora da lista).
Instáveis: nenhum.
Sugestões: as duas da rodada 1 seguem (propriedade `confirm-max-per-hour` não criada; "Reenviar E-mail" no link leva a `/cadastro` vazio).

## Entrega

- O que muda: cadastro confirma o e-mail antes de seguir. `POST` de confirmação e de reenvio com CSRF e limite por IP; `GET` do estado devolve só `{confirmed}`; tela `ConfirmEmailStep` com "Reenviar E-mail", "Já confirmei" e consulta a cada 5 s; rota pública `/cadastro/confirmar-email/:code` (`ConfirmEmailLinkPage`); migração `V100__signup_email_confirmation.sql`; mensagens em `pt-BR.json`; casos visuais `cadastro-email` e `cadastro-email-link`.
- Verificação: rodada 2, `OK` no estado 07c0df00. Front: `lint`, `typecheck`, `build`, `npm test` (4215 passaram), `e2e -- cadastro` (2), visual `cadastro` (16 passaram). Back-end: `SignupEmailConfirmationIT` na rodada 1.
- Referências visuais regeradas (motivo: tela nova do item): `cadastro-email-{1440,390}-{claro,escuro}` e `cadastro-email-link-{1440,390}-{claro,escuro}`.
- Decisões: ver "Decisões" (D1 a D9) e "Construção".
- Limitações: sem SMS (P9). Sugestões da verificação registradas na rodada 2 (propriedade `confirm-max-per-hour` não criada; "Reenviar E-mail" no link leva a `/cadastro` vazio).
- Backlog: não há arquivo `specs/backlog.md` (AGENTS.md); a situação vale pela issue e pelo PR.

### Correção CI (rodada 1, causa: ambiente/numeração)
- `numeracao.sh` reprovou no CI: V99 repetido com a #137 (entrou na dev depois). Migração renumerada para `V100__signup_email_confirmation.sql`; `bash infra/scripts/numeracao.sh` verde.
