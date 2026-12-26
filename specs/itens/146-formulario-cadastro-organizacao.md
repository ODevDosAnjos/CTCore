# 146 — RF-CAD-01 · Formulário de cadastro da organização

Origem: issue #146 (marco 1.0, módulo: assinatura) e `docs/especificacao/18-cadastro-da-organizacao.md` (RF-CAD-01, RN-CAD-01, RN-CAD-02, RN-CAD-03, RN-CAD-08), `02-contas-e-acesso.md` (RN-ACE-08), `16-assinatura.md` (RN-ASS-24, RN-ASS-25). Canvas: `docs/design/canvas/Cadastro.dc.html` (só histórico). Branch: `item/146-formulario-cadastro-organizacao`.
Tempos: especificar 12 · construir 60 (1 correção) · verificar 66 (regressão 55; 2 rodadas) · entregar 2

## 1. Objetivo

Dar ao futuro Coordenador a primeira etapa do cadastro, em `/cadastro` (pública, sem login): formulário "Seus dados" com validação de CNPJ/CPF, celular e senha, campo de cupom conferido ao ser digitado, limite por IP e desafio invisível. Ao enviar, o servidor guarda um **cadastro pendente** (`signup`), que as issues #147 (confirmação de telefone e e-mail) e #148 (aceite, pagamento e criação da organização) continuam. Não existe organização nem vínculo até o pagamento (RN-CAD-04).

Como não há nada do cadastro no código (conferido: nenhuma rota pública de cadastro, nenhuma tabela de cupom em `V93`/`V96`, `subscription_discount.coupon_id` sem chave estrangeira "porque a tabela de cupom é do RF-PNL-12", e não existe issue aberta do RF-PNL-12), este item cria a tabela mínima de cupom só para leitura (D2).

Fora do escopo: SMS e link de e-mail (#147); aceite, primeira fatura, criação da organização e do vínculo de Coordenador, abertura da assinatura com o desconto, contagem do uso do cupom e apagar cadastro sem pagamento em 7 dias (#148, RN-CAD-04); CRUD de cupons do painel (RF-PNL-12, sem issue); assistente e primeiros passos (#149, #150); a página do site e o clique "Criar minha academia".

## 2. Requisitos

- R1: `/cadastro` é pública e tem os campos: nome da academia, CNPJ ou CPF do titular, nome do responsável, e-mail, celular, senha, quantidade aproximada de alunos (opcional, só informação), modalidades oferecidas, cidade, UF, como conheceu e cupom (opcional) (D3).
- R2: CNPJ/CPF, celular e senha são validados no front e no servidor: documento com dígitos verificadores (`HolderDocument`), celular brasileiro válido, senha pela RN-ACE-08 (8+ caracteres, 1 número, 1 maiúscula; vazada é recusada com a mensagem "Essa senha é muito conhecida. Escolha outra.").
- R3 (RN-CAD-01): o envio exige o desafio invisível (token verificado no servidor) e cada IP tem limite de tentativas por hora; passou do limite, 429 `TOO_MANY_REQUESTS` e mensagem na tela (D4).
- R4 (RN-CAD-02): CNPJ/CPF já cadastrado em organização devolve 409 `SIGNUP_DOCUMENT_EXISTS` e a tela pede confirmação; só com a confirmação (`confirmDuplicate`) o cadastro pendente é criado. Nunca se cria organização aqui.
- R5 (RN-CAD-02): CNPJ/CPF que já recebeu reembolso (`subscription_refund`) pode se cadastrar; o cadastro pendente fica marcado `prior_refund`, sem aviso ao usuário, para a #148 não reembolsar de novo e o alerta `REFUND_REPEAT` do painel (já existente, RN-PNL-05) cobrir a organização nova (D5).
- R6 (RN-CAD-03): e-mail que já tem conta reutiliza a conta: nenhuma conta nova é criada, a senha da conta existente não é alterada nem guardada, e a resposta é igual à de e-mail novo (não revela se a conta existe). O vínculo de Coordenador nasce na #148 (D6).
- R7 (RN-CAD-08): `POST /api/v1/public/signup/coupon-check` confere o cupom (existe, ativo, dentro da validade e do limite de usos, ainda não usado pelo titular) e devolve válido (tipo, valor, ciclos) ou o motivo (`NOT_FOUND`, `INACTIVE`, `EXPIRED`, `EXHAUSTED`, `ALREADY_USED`); a tela confere ao digitar (D7).
- R8 (RN-CAD-08): cupom inválido mostra o motivo e não impede enviar sem cupom; o servidor, ao enviar com cupom inválido, responde 422 `COUPON_INVALID` com o motivo. O uso do cupom não é contado aqui (só depois do primeiro pagamento, #148).
- R9: o cadastro pendente guarda os dados, o hash da senha (nunca a senha), o IP, o cupom conferido e vence em 7 dias; nada de senha, documento ou telefone em log.
- R10: a tela tem os estados que uma tela pública comporta (carregando, erro, limite e confirmação de duplicidade), funciona a partir de 360 px, passa no axe nos dois temas, tem os textos em `pt-BR.json`, segue o padrão de rotas e telas e o modelo de formulário (D8).

## 3. Critérios de aceite

- CA1 (R1): dado um visitante sem sessão, quando abre `/cadastro`, então vê o formulário completo, sem moldura de gestão, e o cupom é opcional.
- CA2 (R2): dado CNPJ `11.111.111/1111-11` ou CPF inválido, quando tenta enviar, então o campo mostra "CPF ou CNPJ inválido" e nada é enviado; o servidor também responde 400 com o erro do campo se o front for contornado.
- CA3 (R2): dado celular `(11) 1234-5678` (fixo) ou senha `abc`, quando tenta enviar, então os campos mostram o erro; senha `Senha1234` (vazada, no corpus) é recusada com "Essa senha é muito conhecida. Escolha outra.".
- CA4 (R3): dado o mesmo IP com tentativas acima do limite na última hora, quando envia, então recebe 429 `TOO_MANY_REQUESTS` e a tela mostra a mensagem de limite sem perder o que foi digitado; uma hora depois (relógio fixo) volta a aceitar.
- CA5 (R3): dado token de desafio ausente ou inválido, quando envia, então recebe 400 `CHALLENGE_FAILED` e nada é gravado.
- CA6 (R4): dado CNPJ já cadastrado em organização, quando envia sem `confirmDuplicate`, então 409 `SIGNUP_DOCUMENT_EXISTS`, nada gravado e a tela abre o aviso; com "Quero cadastrar mesmo assim" (`confirmDuplicate=true`) cria o cadastro pendente com `duplicate_confirmed`.
- CA7 (R5): dado CPF cujo hash está em `subscription_refund`, quando envia, então o cadastro é criado com `prior_refund = true`, a resposta e a tela são iguais às de um cadastro comum e não há segunda organização.
- CA8 (R6): dado e-mail já com conta, quando envia, então a contagem de contas não muda, a senha da conta continua a antiga, o cadastro pendente aponta `account_id` da conta e a resposta é idêntica à de e-mail novo.
- CA9 (R7): dado cupom ativo, na validade, com usos sobrando e nunca usado pelo titular, quando confere, então `valid: true` com tipo, valor e ciclos; a conferência sem diferenciar maiúsculas de minúsculas.
- CA10 (R7, R8): dado cupom inexistente, desativado, vencido, com limite de usos atingido (só contam usos de organizações com primeiro pagamento feito) ou já usado pela organização do mesmo CNPJ/CPF, quando confere, então vem `valid: false` com o motivo certo e a tela mostra o motivo em texto, sem bloquear o botão.
- CA11 (R8): dado cupom inválido no corpo do envio, quando envia, então 422 `COUPON_INVALID` com o motivo e nada gravado; com o campo vazio o cadastro é criado normalmente, sem cupom.
- CA12 (R9): dado cadastro criado, então a linha tem `password_hash` (não a senha), `expires_at` = criação + 7 dias, e a senha não aparece em nenhum log nem resposta.
- CA13 (R3, R9): dado as rotas públicas, quando chamadas sem `Content-Type`/CSRF válidos ou com corpo vazio, então são recusadas (400/403) e nenhum dado de outra pessoa é devolvido; `coupon-check` também tem limite por IP e não devolve documento nem dados do titular (isolamento: o servidor só devolve o veredito, via função `security definer`).
- CA14 (R10): dado `/cadastro` em 360 px, nos dois temas, então sem rolagem horizontal e sem violação do axe; o envio mostra "carregando", e uma falha 500 mostra o erro com "Tentar de novo".
- CA15 (R10): dado e2e `@critical` do cadastro, então o formulário preenchido e enviado com o MSW chega ao estado de "dados recebidos" dentro da página pública.

## 4. Plano técnico

- Dados: migração `V98__signup.sql` (número livre em `origin/dev`; conferir com `bash infra/scripts/numeracao.sh`). Tabelas da plataforma, sem organização e sem RLS, como `platform_staff`/`subscription_price`:
  - `coupon` (id, `code` com índice único em `lower(code)`, `kind` PERCENT|FIXED, `value` bigint, `cycles_total` int nulo, `valid_until` date nulo, `max_uses` int nulo, `active`, `created_at`); o papel de execução só lê (o RF-PNL-12 abrirá a escrita), como em `V19__modality.sql`.
  - `signup` (id, `academy_name`, `holder_document`, `responsible_name`, `email`, `phone`, `password_hash` nulo quando já há conta, `account_id` nulo, `students_range` nulo, `modality_ids uuid[]`, `city`, `uf`, `source`, `coupon_id` nulo, `duplicate_confirmed`, `prior_refund`, `ip`, `created_at`, `expires_at`); só `insert`/`select` para o papel de execução.
  - `signup_attempt` (id, `ip`, `kind` SIGNUP|COUPON, `occurred_at`) com índice em `(ip, occurred_at)`: base do limite por IP (RN-CAD-01).
  - Funções `security definer` (padrão de `V96`, com `grant execute` ao papel de execução): `signup_lookup(p_document text)` devolve `(organization_exists, prior_refund)` comparando `organization.holder_document` e `subscription_refund.holder_document_hash` (`platform_hash`); `coupon_check(p_code text, p_document text)` devolve o cupom e o motivo, contando usos por `subscription_discount.coupon_id` de assinaturas com `activated_at` preenchido e o uso do titular pelas organizações de mesmo documento. Reverter à mão: `drop function`, `drop table`.
  - Seed `infra/seed/35-cadastro.sql` (próximo número livre): três cupons fictícios (ativo, vencido, esgotado), `on conflict do nothing`.
- API (`docs/openapi.yaml` e `ContractRoutesTest`): três rotas públicas em `/api/v1/public/signup`, liberadas para POST/GET anônimo em `SecurityConfig` só nesses caminhos:
  - `GET /options`: modalidades do catálogo (id, nome) e lista de "como conheceu"; sem dado pessoal.
  - `POST /coupon-check` `{code, document}` → 200 `{valid, kind?, value?, cyclesTotal?, reason?}`; 429 pelo limite.
  - `POST /` `{academyName, document, responsibleName, email, phone, password, studentsRange?, modalityIds, city, uf, source, couponCode?, confirmDuplicate?, challengeToken}` → 201 `{signupId}`; 400 (campos e `CHALLENGE_FAILED`), 409 `SIGNUP_DOCUMENT_EXISTS`, 422 `COUPON_INVALID` e `PASSWORD_WEAK`/`PASSWORD_LEAKED`, 429.
  - Ordem no `POST /`: limite por IP (grava a tentativa), desafio, validação, documento, cupom, grava. Resposta nunca diferencia e-mail novo de existente.
- Interface: página pública `/cadastro` (`SignupPage`) dentro de `AuthShell`, com o `Stepper` (etapa 1 de 4: Seus dados, Telefone, E-mail, Aceite e pagamento; as outras etapas só aparecem quando #147 e #148 existirem, ver D9), campos pelo modelo de formulário (`Field`, máscaras de `components/fields/masks.ts`: `isValidCpfOrCnpj`, `formatCpfCnpj`, `isValidPhone`), `PasswordFields`/`PasswordRules` (RN-ACE-08), `Turnstile`, cupom com conferência debounced, diálogo de duplicidade (`ConfirmDialog`), banner de limite e de erro. Estados: carregando (botão e campos), erro, limite, duplicidade, enviado (D9). Textos em `pt-BR.json`.
- Segurança: rotas públicas e de escrita anônima: CSRF (cookie `XSRF-TOKEN` já garantido em toda resposta), desafio, limite por IP (`request.getRemoteAddr()` como o login; `ctcore.security.signup.ip-max-per-hour`, padrão 5, e `coupon-max-per-hour`, padrão 30), senha só como hash (`PasswordEncoder`), documento/e-mail/telefone/senha fora de log e de resposta, sem enumeração de e-mail, função `security definer` devolvendo só veredito. Dado pessoal em query string: nenhum (o documento vai no corpo do `coupon-check`).
- Arquivos:
  - A criar (back-end), pacote `br.com.ctcore.signup`: `SignupController`, `Signup` (regras e gravação), `SignupRateLimit`, `CouponCheck`; `V98__signup.sql`; `infra/seed/35-cadastro.sql`.
  - A alterar (back-end): `config/SecurityConfig.java` (`permitAll` das três rotas), `api/error/ErrorCode.java` (`SIGNUP_DOCUMENT_EXISTS`, `COUPON_INVALID`, se faltarem), `docs/openapi.yaml`.
  - A criar (front-end), `frontend/src/features/signup/`: `SignupPage.tsx`, `SignupForm.tsx`, `CouponField.tsx`, `DuplicateDocumentDialog.tsx`, `useSignup.ts`, testes `SignupPage.test.tsx`, `CouponField.test.tsx`; `frontend/e2e/signup.spec.ts`.
  - A alterar (front-end): `App.tsx` (rota pública `/cadastro` junto de `/entrar`), `routes.ts` só se o mapa exigir (rota sem moldura, como `/entrar`), `mocks/handlers.ts` (+ `mocks/signup.ts` a criar) com os três handlers e cupons de cenário, `pt-BR.json`, caso visual "Cadastro" em `frontend/visual` e suas referências (2 temas, 360 px e desktop).
- Reuso: `HolderDocument`, `PasswordPolicy`, `AccountService.find`, `ChallengeVerifier` (como `AuthService`), `Clock` injetado, `JdbcClient`, padrão de função `security definer` de `V96`, `Turnstile.tsx`, `AuthShell`, `PasswordFields`, `Stepper`, máscaras e validadores de `components/fields/masks.ts`, `useFormErrors`, catálogo de modalidades de `V19`.
- Riscos: (a) tabela de cupom criada aqui pode divergir do que o RF-PNL-12 quiser: o RF-PNL-12 estende, não recria; (b) a rota pública de escrita é alvo de abuso: limite, desafio e CSRF a cobrir por teste; (c) `audit_log` exige organização (`V5`), então o cadastro pendente não grava nele (D10); (d) a `HomologationSeed` e o `SeedDataIT` precisam aceitar o seed novo; (e) o visual de página pública nova precisa de caso e dados no MSW (regra do AGENTS).

## 5. Tarefas

Etapa 1 — back-end.

- [x] T1: migração `V98__signup.sql` (tabelas, índices, funções, grants) e seed `35-cadastro.sql` — não cobre critério: base de dados de CA4 a CA12; confirma o número livre — prova: `bash infra/scripts/numeracao.sh` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SignupMigrationIT -Djacoco.skip=true`
- [x] T2: `CouponCheck` e `POST /coupon-check` (cinco motivos, caixa, titular por documento, uso só após pagamento) — cobre CA9, CA10 — prova: `-Dit.test=CouponCheckIT` (mesmo comando de IT acima) e `-Dtest=CouponCheckTest`
- [x] T3: `Signup` + `SignupController` `POST /` e `GET /options`: limite por IP, desafio, validação de documento/celular/senha, duplicidade com `confirmDuplicate`, reembolso prévio, conta existente, cupom, gravação com hash e `expires_at` — cobre CA2, CA3, CA4, CA5, CA6, CA7, CA8, CA11, CA12, CA13 — prova: `-Dit.test=SignupIT` e `-Dtest=SignupRateLimitTest` (relógio fixo, `truncate ... cascade` das tabelas usadas)
- [x] T4: `SecurityConfig` (rotas públicas), `ErrorCode`, `docs/openapi.yaml` — cobre CA13 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

Etapa 2 — front-end.

- [x] T5: handlers MSW (`mocks/signup.ts`, `handlers.ts`) batendo com o OpenAPI, com os cenários: cupom válido e cada motivo, duplicidade 409, limite 429, erro 500, desafio — não cobre critério: base dos testes de tela e do visual — prova: `npx vitest run src/mocks/signup.msw.test.ts` (de `frontend/`)
- [x] T6: `SignupPage` e componentes, rota pública em `App.tsx`, textos em `pt-BR.json`, validações e estados — cobre CA1, CA2, CA3, CA9, CA10, CA14 — prova: `npx vitest run src/features/signup`
- [x] T7: diálogo de duplicidade, banner de limite, estado "dados recebidos", reenvio com `confirmDuplicate` — cobre CA4, CA6, CA15 — prova: `npx vitest run src/features/signup` e `npm run e2e -- signup`
- [x] T8: caso visual "Cadastro" (desktop e 360 px, dois temas) e referências só dessa tela; axe nos dois temas — cobre CA14 — prova: `npm run test:visual:docker -- --update-snapshots -g "Cadastro" --workers=2` e `npx vitest run src/test/a11y.test.tsx` ; depois `npx vitest related src/App.tsx --run`
- [x] T9: `lint`, `typecheck` e testes que reprovam padrão (`shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `baseComponentClasses.test.ts`, `telasCanvas*`, `tokens`) sobre os arquivos do item — cobre o "segue o padrão de rotas e telas" — prova: `npm run lint && npm run typecheck` e `npx vitest related <arquivos do item> --run`

## 6. Decisões

- D1: o item é uma issue só, feito em duas etapas (back-end, front-end), um branch e um PR.
- D2 (muda o comportamento): a tabela `coupon` nasce aqui, só de leitura para a aplicação, porque RN-CAD-08 precisa dela e o RF-PNL-12 não tem issue nem tabela. Alternativa descartada: devolver "cupom não encontrado" sempre (cupom nunca funcionaria até o painel existir). A escrita fica para o RF-PNL-12; o seed cobre os testes.
- D3: o formulário segue o texto da especificação (`18`, fluxo 1), que traz modalidades, cidade, UF e "como conheceu", e não só os campos do canvas `Cadastro.dc.html`; quando o histórico diverge, a especificação vence. A faixa de alunos é só informação. Modalidades vêm do catálogo global (`V19`); "como conheceu" é uma lista fechada pequena no servidor (Indicação, Instagram, Google, Evento, Outro).
- D4: limite padrão de 5 envios por IP por hora (e 30 conferências de cupom), configurável; a medida é a quantidade de tentativas (aceitas ou não) em `signup_attempt`, com o relógio injetado. Motivo: RN-CAD-01 não dá o número; é o mesmo desenho do `LoginAttempts`.
- D5 (muda o comportamento): CNPJ/CPF com reembolso anterior só marca `prior_refund` e não avisa o usuário; o alerta do painel sai do `REFUND_REPEAT` já existente quando a organização nascer na #148, que também decide "sem novo reembolso" (a `SubscriptionRefunds` já ignora hash repetido). Alternativa: alerta imediato do cadastro pendente; descartada porque o painel só lê organizações e dados pessoais não vão ao painel.
- D6 (muda o comportamento): conta existente não é alterada, e a senha digitada é validada mas descartada. O vínculo de Coordenador só nasce na #148, depois da confirmação do e-mail (#147), para ninguém criar vínculo na conta de outra pessoa só digitando o e-mail dela. Resposta idêntica nos dois casos, para não revelar contas.
- D7: o cupom é conferido na digitação (debounce de 500 ms) e de novo no envio, porque o estado muda entre as duas. O documento do titular vai no corpo (POST) e nunca na URL; sem documento válido a conferência ainda verifica existência, ativo, validade e limite, e só `ALREADY_USED` espera o documento.
- D8: tela pública não tem "vazio" nem "sem permissão" reais; contam como estados da tela: carregando, erro, limite de tentativas e duplicidade. Desvio do AGENTS ("quatro estados") aceito, registrado e dito na conformidade do PR.
- D9: sem as etapas 2 a 4 prontas, o `Stepper` mostra só o que existe e, após o envio, a tela mostra "Dados recebidos" sem botão, sem prometer SMS (RNF-57: o que não funciona não aparece). A #147 troca esse estado pela navegação para a confirmação, usando o `signupId`.
- D10 (desvio aceito): `audit_log` exige organização (`V5`, `check`), e o cadastro pendente ainda não tem uma; a linha de `signup` (quando, IP, bandeiras `duplicate_confirmed`, `prior_refund`, cupom) é o registro, e a #148 grava `organization.created` na auditoria com esses dados. Alternativa: aceitar ator `SITE` sem organização em `audit_log`, mudança de tabela compartilhada que não cabe neste item.
- Suposição: o IP vem de `getRemoteAddr()` como no login; atrás de proxy no staging ele pode ser o do proxy, e o limite passa a valer para todos juntos. Se for assim, tratar na configuração do proxy, não aqui.
- Suposição: telefone e CNPJ/CPF ficam em texto no `signup`, como `organization.holder_document`; se o dono quiser hash, só o telefone muda e a #147 já precisa dele em texto para enviar o SMS.

## Construção

- T1 — arquivos: `backend/src/main/resources/db/migration/V98__signup.sql`, `infra/seed/35-cadastro.sql` — prova: `bash infra/scripts/numeracao.sh` → ok; `-Dit.test=SeedDataIT` → 29 testes passam; `-Dit.test=HomologationSeedIT` → 8 passam; a migração roda em todos os ITs abaixo.
- T2 — arquivos: `signup/CouponCheck.java`, `signup/SignupController.java` (`POST /coupon-check`), `signup/SignupRateLimit.java`, `SignupBase.java`, `CouponCheckIT.java` — prova: `-Dit.test=CouponCheckIT` → 4 passam (válido sem diferenciar caixa, cinco motivos, uso sem pagamento não conta, 31ª conferência dá 429).
- T3 — arquivos: `signup/Signup.java`, `signup/SignupController.java` (`POST /`, `GET /options`), `SignupIT.java` — prova: `-Dit.test=SignupIT` → 9 passam (CA2 a CA8, CA11 a CA13; relógio fixo no 429 e na volta uma hora depois).
- T4 — arquivos: `config/SecurityConfig.java`, `api/error/ErrorCode.java`, `messages.properties`, `docs/openapi.yaml` — prova: `-Dtest='OpenApiContractTest,ContractRoutesTest'` → verde.
- T5 — arquivos: `frontend/src/mocks/signup.ts`, `handlers.ts` (`...signupRoutes`), `signup.msw.test.ts` — prova: `npx vitest run src/mocks/signup.msw.test.ts src/mocks/msw.test.ts` → passam.
- T6 — arquivos: `features/signup/{SignupPage,SignupForm,CouponField,useSignup}.tsx|ts`, `App.tsx` (`/cadastro`), `pt-BR.json` (bloco `signup`), `SignupPage.test.tsx`, `CouponField.test.tsx` — prova: `npx vitest run src/features/signup` → 18 passam.
- T7 — arquivos: `DuplicateDocumentDialog.tsx`, `e2e/cadastro.spec.ts` — prova: `npx vitest run src/features/signup` → passam; `npm run e2e -- cadastro` → 1 passa.
- T8 — arquivos: `visual/casos.ts` (casos `cadastro` e `cadastro-cupom`) e 8 referências — prova: `npm run test:visual:docker -- --update-snapshots -g "cadastro" --workers=2` → 8 gerados; axe nos dois temas a 360 px dentro de `SignupPage.test.tsx` → passa. `npx vitest related src/App.tsx ...` rodou a suíte quase inteira: 4135 de 4140 passaram; as 4 falhas do item foram corrigidas (régua de textos M1, `routePattern`, `shell.test` x2) e a 5ª (`DeleteAccountCard` "sem permissão", sem relação com o item) passou sozinha depois (instável sob carga).
- T9 — prova: `npm run lint` e `npm run typecheck` → limpos; `textos.test.ts`, `routePattern.test.ts`, `shell.test.ts`, `signup` → 368 passam.

Testes do item: back-end `SignupIT` 9, `CouponCheckIT` 4, `SeedDataIT` 29, `HomologationSeedIT` 8, contrato OpenAPI verde; front-end `signup` 18, `signup.msw` 4, e2e 1, visual 8 referências geradas. Regressão completa: não rodou (é da verificação e do CI).
Referências visuais: `frontend/visual/referencias/cadastro-{1440,390}-{claro,escuro}.png` e `cadastro-cupom-{1440,390}-{claro,escuro}.png`, só da tela do item.
Telas que o item mudou: só `/cadastro` (nova).
Arquivos contáveis (código, testes, i18n): ~22.

Desvios:
- Sem `SignupMigrationIT`, `CouponCheckTest` e `SignupRateLimitTest` unitários: a migração, o cupom e o limite (com relógio fixo) ficaram provados pelos ITs `SignupIT` e `CouponCheckIT`, que passam pelo banco real.
- Sem `Stepper`: com uma só etapa ele mostraria "Avançar/Voltar" sem uso (RNF-57); a tela mostra o subtítulo "Seus dados". A #147 entra com o `Stepper` quando houver a etapa 2.
- `shell.test.ts` ganhou `features/signup/` ao lado de `features/auth/` (o `AuthShell` vale também no cadastro público; fica fora da regra do `PageHeader`) e `routePattern.test.ts` ganhou `/cadastro` na lista de telas públicas. Mudança de regra de teste, não enfraquece a checagem das telas de gestão.
- `challengeToken` ficou opcional no contrato (sem chave do desafio o front não o envia, como o login); com o verificador real ele é exigido (CHALLENGE_FAILED).
- Textos de botão e título em Title Case (régua M1): "Dados Recebidos", "Quero Cadastrar Mesmo Assim".
- Falhas 400 do servidor por campo (`VALIDATION_ERROR`) viram a mensagem genérica "Campo obrigatório."/"CPF ou CNPJ inválido" no campo; o front já valida antes, então só aparecem com o front contornado.

Não é do item: nada.

## Verificação

### Rodada 1 — OK parcial (npm test completo do front-end não terminou em 20 min; o CI do PR é a prova, AGENTS.md "Autonomia" regra 2) — 2026-12-16, estado 7895d345a2c59bed384cce855d72fb534e349da8

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | SignupPage.test (CA1) |
| CA2 | PASSOU | SignupIT.validation (400 document/phone) e SignupPage.test |
| CA3 | PASSOU | SignupIT.validation (PASSWORD_WEAK/LEAKED) e SignupPage.test |
| CA4 | PASSOU | SignupIT.rateLimit (relógio fixo, 429 e volta após 61 min); SignupPage.test |
| CA5 | PASSOU | SignupIT.challengeFailed |
| CA6 | PASSOU | SignupIT.duplicate; SignupPage.test |
| CA7 | PASSOU | SignupIT.priorRefund |
| CA8 | PASSOU | SignupIT.existingAccount |
| CA9 | PASSOU | CouponCheckIT (4 passam); CouponField.test |
| CA10 | PASSOU | CouponCheckIT (cinco motivos, uso sem pagamento não conta); CouponField.test it.each |
| CA11 | PASSOU | SignupIT.coupon; SignupPage.test |
| CA12 | PASSOU | SignupIT.creates (hash argon2, expires_at +7 dias, sem organização) |
| CA13 | PASSOU | SignupIT.publicRoutes (403 sem CSRF, 400 corpo vazio); CouponCheckIT (31ª conferência dá 429) |
| CA14 | PASSOU | SignupPage.test (axe 360 px nos dois temas; erro 500 com Tentar de novo); visual cadastro 8 de 8 |
| CA15 | PASSOU | `npm run e2e -- cadastro`: 1 passou |

Comandos:
- `bash infra/scripts/numeracao.sh` ok; `mvnw test` 218 passam (inclui contrato OpenAPI); ITs `SignupIT` 9, `CouponCheckIT` 4, `SeedDataIT` 29, `HomologationSeedIT` 8 passam.
- `npm run lint`, `typecheck`, `build` ok.
- `npm test` (suíte inteira): não terminou em 20 min (timeout). Única falha vista antes do corte: `DeleteAccountCard.test.tsx` "sem permissão: 403" (fora do item), que passou 3 de 3 rodando o arquivo sozinho.
- Subconjunto do item e testes de padrão (`features/signup`, `mocks`, `shell.test`, `routePattern`, `noInternalAnchors`, `baseComponentClasses`, `i18n`, `textos`): 81 arquivos, 853 testes passam.
- `npm run e2e -- cadastro`: 1 passou. `npm run test:visual:docker -- -g cadastro --workers=2`: 8 de 8 passam (cadastro e cadastro-cupom, 1440 e 390, claro e escuro).

Instáveis: `DeleteAccountCard` "sem permissão: 403": 1 falha na suíte inteira sob carga, 0 de 3 isolado.
Não rodou: `npm test` completo do front-end (passou de 20 min), por ambiente; vale a regra 2 de "Autonomia" (o CI do PR é a prova).
Achados:
- sugestão, código, `SignupRateLimit.hit` — contagem e insert da tentativa não são atômicos; requisições simultâneas podem passar poucas acima do limite. Aceitável.
- sugestão, especificação — desvios já registrados na construção (sem `Stepper`, sem unitários nomeados) e D8/D10 vão na "Conformidade" do PR.

### Rodada 2 — OK parcial (regressão da rodada 1 mantida; o CI do PR #990 é a prova do que não rodou) — 2026-12-16, estado 097873e28aa81f99216a59e43dd65644a10d4fc8

Mudança desde a rodada 1 (`git diff 7895d345 097873e2`): só `.gitleaksignore` (+4 linhas) e o arquivo do item. Código, testes e referências visuais idênticos, então CA1 a CA15 mantidos da rodada 1.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA15 | PASSOU | mantidos da rodada 1 (nenhum arquivo de código mudou) |
| Correção da entrega (gitleaks) | PASSOU | 3 impressões `f01730ec...:<arquivo>:generic-api-key:<linha>` conferidas: linhas 9, 25 e 37 de `signup.msw.test.ts`, `SignupPage.test.tsx` e `SignupBase.java` contêm só a senha fictícia de teste; com motivo no `.gitleaksignore`; nenhum segredo real |

Comandos: `git diff --stat` da rodada 1 ao estado atual; `sed -n <linha>p` nos três arquivos. Gitleaks não está instalado aqui e o log do job `security` não estava disponível; o CI do PR confere.
Instáveis: nenhum novo.
Não rodou: regressão completa do front-end (ressalva da rodada 1); `image-backend` falhou por rede (Maven), sem relação com o item.
Achados:
- sugestão, código, `SignupRateLimit.hit` — mantida da rodada 1 (não atômico, aceitável).

## Entrega

- O que muda: tela pública `/cadastro` (formulário de cadastro da organização, RF-CAD-01) com validação, conferência de cupom na digitação e no envio, diálogo de duplicidade, banner de limite por IP e estado "Dados recebidos". Back-end: `POST /api/v1/signup` e `POST /api/v1/signup/coupon-check`, migração `V98__signup.sql`, limite por IP e hash de senha (`PasswordEncoder`); seed `infra/seed/35-cadastro.sql`; contrato em `docs/openapi.yaml` e MSW em `frontend/src/mocks/signup.ts`.
- Verificação: rodada 1 `OK parcial` (estado `7895d345a2c59bed384cce855d72fb534e349da8`). Entre o estado verificado e agora só o arquivo do item mudou (conferido pela árvore de Git). Critérios CA1 a CA15 passaram; comandos e saídas na seção "Verificação".
- Regressão local: `npm test` completo do front-end não terminou em 20 min (ambiente, não bloqueou). Não rodou nesta fase: a base `origin/dev` não avançou (`9bddc36c`), então a regressão da verificação vale. O CI do PR é a prova do conjunto.
- Falha isolada: `DeleteAccountCard.test.tsx` "sem permissão: 403" falhou 1 vez na suíte sob carga e passou 3 de 3 isolado. Instabilidade já anotada na construção e no PR; issue `#724` (instabilidade) está fechada, então nenhuma issue nova foi aberta, conforme "Autonomia" regra 3.
- Decisões que o revisor precisa saber: D7 (cupom conferido na digitação e no envio, documento só no corpo), D8 (tela pública sem "vazio" nem "sem permissão"; desvio do AGENTS "quatro estados", registrado), D9 (sem `Stepper` nem etapas 2 a 4; "Dados recebidos" sem prometer SMS; a #147 troca esse estado pela confirmação).
- Limitações: `SignupRateLimit.hit` não é atômico (requisições simultâneas podem passar poucas acima do limite, aceitável); sem unitários nomeados de cupom, limite e migração (provados pelos ITs `SignupIT` e `CouponCheckIT`).
- Referências visuais regeradas: `cadastro-{1440,390}-{claro,escuro}` e `cadastro-cupom-{1440,390}-{claro,escuro}`, só da tela do item.
- Não é do item: nada.

### Correção da entrega
- gitleaks do PR #990 (job `security`) reprovou 3 achados `generic-api-key` no commit f01730ec: senha fictícia de teste em `frontend/src/mocks/signup.msw.test.ts:9`, `frontend/src/features/signup/SignupPage.test.tsx:25` e `backend/src/test/java/br/com/ctcore/signup/SignupBase.java:37`. Falso positivo (valor de teste, não segredo real) — arquivos: `.gitleaksignore` (3 impressões digitais, com motivo) — prova: impressões conferidas contra o log do job; rodar o gitleaks local não foi possível (não instalado), o CI do PR confere.
- `image-backend` falhou por rede (`wget` do Maven em `repo.maven.apache.org`), sem relação com o item; não corrigido.

### Renumeração da migração (merge com a dev, 16/12/2026)
Causa da rodada de CI: `ambiente`/numeração. O item #136 entrou na `dev` com `V97__platform_organizations.sql`; a migração deste item passou de `V97__signup.sql` para `V98__signup.sql` (regra "Número repetido" do AGENTS.md). Conteúdo inalterado.
