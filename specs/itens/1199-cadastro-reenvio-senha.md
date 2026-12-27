# 1199 — Cadastro da academia: reenvio do e-mail, senha da tela final, ordem do assistente e cupom

Origem: issue #1199 (épico #1170, achados PLA-03, PLA-04, PLA-14 e PLA-17, e o que a #1175 deixou para as telas). Branch: `item/1199-cadastro-reenvio-senha`.
Tempos: especificar não registrado · construir não registrado · verificar roda no PR final · entregar pela coordenação

## 0. O que já estava resolvido

| Ponto | Hoje |
|---|---|
| CNPJ/CPF repetido e cupom, no servidor | Prontos (#1175): `payment` aceita `confirmDuplicate` e responde 409/422; `first-invoice` traz `couponReason`. Falta só a tela: `useSignup.ts` não conhece nenhum dos dois e a pessoa lê "faça o cadastro de novo" |
| PLA-04 | Pela metade: conta **sem** senha passou a receber a do cadastro. A frase só está errada para quem **já tinha** senha |
| Limite do reenvio | Pronto: 60 s, 3 reenvios, depois 1 h, e 30 pedidos por hora por IP. Não muda |
| PLA-03, PLA-14, PLA-17 | Continuam iguais |

## 1. Objetivo e fora do escopo

O link do e-mail nunca deixa a pessoa diante de um formulário vazio; a tela final diz a senha certa sem revelar se havia conta; o assistente pede turmas antes de planos; o site não nega o cupom; a tela de pagamento resolve CNPJ repetido e cupom que caiu.

Fora do escopo: regra da frequência do plano (RN-PLA-02), plano e níveis (#1198); ordem dos "Primeiros passos" (D5); texto do site sobre autocadastro e QR code.

**Telas que este item pode mudar:** link de confirmação, espera do e-mail, aceite e pagamento, tela final, assistente (ordem) e preços do site.

## 2. Requisitos

- R1 (PLA-03): link de cadastro já confirmado leva adiante, seja ele o usado, o trocado ou o vencido.
- R2 (PLA-03): link vencido ou trocado, com o cadastro ainda aberto e sem confirmação, reenvia de verdade.
- R3 (PLA-03): recarregar a tela de espera não volta ao formulário vazio.
- R4 (PLA-04): a tela final diz qual senha usar nos dois casos.
- R5 (PLA-17): turmas antes de planos.
- R6 (PLA-14): o site não diz "sem cupons".
- R7: CNPJ/CPF que virou academia abre a janela na tela de pagamento.
- R8: cupom que não vale mais diz o motivo e mostra o total novo.

## 3. Critérios de aceite

✗ = falha no código de hoje.

- CA1 ✗ (R1): dado um link já usado, quando é aberto de novo, então 200 com o mesmo `signupId` e a tela "E-mail Confirmado" com "Continuar o Cadastro". Vale também depois de 24 h, depois de a academia nascer e para o link antigo, trocado por um reenvio, quando o novo já confirmou.
- CA2 ✗ (R2): dado um link vencido (24 h) ou trocado, com o cadastro aberto e não confirmado, quando é aberto, então 400 `CONFIRMATION_INVALID` com `signupId` em `fields`, e o e-mail continua **não** confirmado.
- CA3 ✗ (R2): dada essa tela, quando se clica em "Reenviar E-mail", então sai um e-mail novo e aparece a espera, com o endereço mascarado e a contagem. Se o servidor pedir para esperar (429 com `retryAfterSeconds`), abre a mesma tela com o tempo que falta, sem novo envio.
- CA4 ✗ (R2): dado código inventado, ou cadastro com mais de 7 dias, então 400 **sem** `fields`, e a tela oferece "Recomeçar o Cadastro", nunca "Reenviar".
- CA5 ✗ (R3): dado o formulário enviado, então o endereço é `/cadastro/email/<id>`; recarregar mantém a espera. Com o cadastro vencido, essa tela leva a "Cadastro Vencido".
- CA6 (guarda): dois pedidos simultâneos do mesmo link respondem 200 com o mesmo id.
- CA7 ✗ (R4): dada a academia ativa, então a tela diz a senha a usar para quem já tinha conta e para quem não tinha, com o mesmo texto para todos, e `first-invoice` não ganha campo sobre a conta.
- CA8 ✗ (R5): dado o assistente, então a etapa 4 é "Professores e Turmas" e a 5 é "Planos"; as puladas aparecem com o nome certo.
- CA9 ✗ (R6): a página de preços não contém "cupons".
- CA10 ✗ (R7): dado 409 `SIGNUP_DOCUMENT_EXISTS` ao pagar, então abre a janela; "Quero Cadastrar Mesmo Assim" reenvia com `confirmDuplicate: true` e segue para o provedor; "Voltar e Revisar" fecha sem novo pedido.
- CA11 ✗ (R8): dado `couponReason` na fatura, então a tela mostra o motivo e que o total está sem o desconto.
- CA12 ✗ (R8): dado 422 `COUPON_INVALID` ao pagar, então a fatura é consultada de novo, o motivo e o total novo aparecem, nada é cobrado e o próximo clique paga o valor novo.

## 4. Plano técnico

### 4.1 Link de confirmação: servidor (R1, R2)

**Causa.** `signup/SignupEmailConfirmation.java:83-97`: usado, trocado, vencido e desconhecido dão a mesma recusa, sem dizer de que cadastro é o link.

**Solução.** O código foi enviado só ao dono do e-mail, então quem o tem pode saber o `signupId`. Nenhuma rota nova. Em `confirm`:

1. Juntar os dois `update` num comando só:
```sql
with used as (update signup_confirmation set used_at = :now
              where code_hash = :hash and used_at is null and expires_at > :now returning signup_id)
update signup s set email_confirmed_at = coalesce(s.email_confirmed_at, :now)
from used where s.id = used.signup_id and s.expires_at > :now returning s.id
```
Hoje são dois comandos sem transação: o segundo toque quase simultâneo poderia ver o código usado e o cadastro ainda não confirmado (CA6).

2. Sem linha, consultar pelo hash, em outro comando: `select s.id, s.email_confirmed_at is not null, s.expires_at > :now from signup_confirmation c join signup s on s.id = c.signup_id where c.code_hash = :hash`.
   - confirmado → devolve o id, sem olhar prazo: a tela seguinte já trata ativo, vencido e boleto a vencer;
   - não confirmado e aberto → `CONFIRMATION_INVALID` com `new ApiError.Field("signupId", id)`, como já se faz com `retryAfterSeconds`;
   - resto → `CONFIRMATION_INVALID` sem campos.

`limit.hit` continua primeiro; código nulo ou em branco continua recusado antes do banco. Ajustar o javadoc.

**Descartadas.** Reenviar pelo próprio código, numa rota nova: mais superfície pública com o mesmo limite. Confirmar com link vencido: muda a regra das 24 h.

### 4.2 Link e espera: telas (R1 a R3)

**Causa.** `ConfirmEmailLinkPage.tsx:51` navega para `/cadastro`. `SignupPage.tsx:13` guarda o `signupId` só em memória, por isso não há para onde voltar. `AcceptPaymentPage.tsx:49` ("Voltar ao Cadastro", e-mail pendente) tem o mesmo defeito.

**Solução.** A espera ganha endereço, `/cadastro/email/:signupId`, usado nos três casos.
- `App.tsx`: a rota nova, ao lado das outras do cadastro. `src/test/routePattern.test.ts:12`: incluir em `FIXAS`. `vercel.ts` já cobre `cadastro/*`.
- `ConfirmEmailStep.tsx`: lê `signupId` de `useParams`, no lugar da propriedade. O efeito que vai para o aceite também dispara com `status === "gone"`: `/cadastro/aceite/:id` já mostra "Cadastro Vencido".
- `useSignup.ts`, `useSignupEmailStatus`: 404 vira `gone`. Hoje vira erro com "Tentar de Novo" sem fim. A consulta periódica para em `gone`.
- `SignupPage.tsx`: sai o estado `done`; `onDone` faz `navigate(`/cadastro/email/${signupId}`, { replace: true })`. Em `SignupForm.tsx` o tipo de `onDone` fica como está.
- `AcceptPaymentPage.tsx:49`: navega para `/cadastro/email/${signupId}`.
- `ConfirmEmailLinkPage.tsx`: no `catch`, guardar o `signupId` de `e.fields`, se vier.
  - Com id: "Reenviar E-mail" chama `resendSignupEmail(id)` e navega para a espera. 429 **com** `retryAfterSeconds` também navega: a espera mostra o tempo. Qualquer outra falha fica na tela, em `ActionError`. Botão com `loading`.
  - Sem id: texto próprio e botão `signup.payment.restart` para `/cadastro`.

### 4.3 Tela final (R4)

**Causa.** `pt-BR.json:283`, `signup.payment.activeText`.

**Solução.** Só texto (D1), na 4.7. Um campo "conta já existia" em `first-invoice` revelaria a existência da conta a quem tem o `signupId`, que pode ser quem preencheu o formulário com o e-mail de outra pessoa.

### 4.4 Assistente (R5)

**Causa.** `OnboardingPage.tsx:21` e a lista `content` (`:72-84`) põem planos antes de turmas; `PlanWrite.java:225` limita a frequência aos dias com turma.

**Solução.** Trocar as posições 4 e 5 em `STEPS` **e** em `content`. O servidor só conhece números (`Onboarding.java`) e não muda. Comentário de `ShortcutsStep.tsx:6`: "Etapas 4 e 6". `messages.properties:114` (boas-vindas): "modalidades, turmas, planos, alunos".

**Descartada.** Liberar a frequência sem turma: muda a RN-PLA-02, o servidor, a janela de plano e cruza com a #1198.

**Dados antigos.** Quem estiver no meio do assistente na 5 passa a ver Planos de novo e chega a Professores e Turmas só por "Voltar". Não há produção; não vale uma migração.

### 4.5 Site (R6)

`frontend/src/site/textos.pt-BR.json:85`: "Sem plano anual. A assinatura é cobrada todo mês."

### 4.6 Pagamento (R7, R8)

**Causa.** `AcceptPaymentPage.tsx:120-146` só trata `TERMS_VERSION_CONFLICT` e `PAYMENT_UNAVAILABLE`; `useSignup.ts:102-128` não tem `couponReason` nem `confirmDuplicate`.

**Solução.**
- `useSignup.ts`: `FirstInvoice.couponReason: "EXHAUSTED" | "ALREADY_USED" | null`; `PaymentBody.confirmDuplicate?: boolean`.
- `PayStep`: separar o `preventDefault` do pagamento, como em `SignupForm`: `pay(confirmDuplicate = false)`. No `catch`:
  - `SIGNUP_DOCUMENT_EXISTS` → abre `DuplicateDocumentDialog`, sem faixa de erro; `onConfirm={() => pay(true)}`. A chave nova por tentativa já é o que o código faz;
  - `COUPON_INVALID` → `setError(couponChanged)` e `await onRefresh()`, como em `TERMS_VERSION_CONFLICT`, mas **sem** desmarcar os aceites: os documentos não mudaram.
- Com `data.couponReason`, `Banner tone="warn"` acima dos valores, com o motivo (`signup.couponReasons.*`, já existe) e a frase do total.
- `DuplicateDocumentDialog.tsx`: propriedade opcional `text`. Na tela de pagamento o texto **precisa** falar da devolução a quem já pagou: hoje isso está em "Como resolver" do erro e sumiria com a janela, e a pessoa com dois cadastros pagaria duas vezes.

`SIGNUP_ACCOUNT_UNAVAILABLE` continua no `ActionError`, que já diz o que fazer.

### 4.7 Textos (`pt-BR.json`)

| Chave | Texto |
|---|---|
| `signup.emailStep.invalidText` (muda) | Este link venceu ou foi trocado por um mais novo. Peça outro: ele vai para o mesmo e-mail. |
| `signup.emailStep.unknownText` (nova) | Este link não vale mais, e não há cadastro em aberto para ele. Faça o cadastro de novo. |
| `signup.payment.activeText` (muda) | Pagamento confirmado. Entre com o e-mail do cadastro. Se você já tinha uma senha no CTCore, use a mesma de antes; se não tinha, use a que criou no cadastro. Se não lembrar, use “Esqueci Minha Senha” na tela de entrada. |
| `signup.payment.couponLost` (nova) | {{reason}} O total abaixo está sem o desconto. |
| `signup.payment.couponChanged` (nova) | O cupom não vale mais e o total mudou. Nada foi cobrado: confira o valor antes de pagar. |
| `signup.payment.duplicateText` (nova) | Já existe uma academia com este CPF ou CNPJ. Se ela é sua e já está ativa, entre com o seu e-mail e senha. Se esta é outra academia, pode cadastrar mesmo assim. Se você já pagou este cadastro, esse pagamento não será aproveitado, e a devolução não é automática: ela é feita pela nossa equipe. Fale com o suporte antes de pagar de novo. |
| `apiErrors.SIGNUP_DOCUMENT_EXISTS` e `SIGNUP_ACCOUNT_UNAVAILABLE`, passo da devolução (muda) | Se você já pagou este cadastro, fale com o suporte: a devolução é feita pela nossa equipe. |

### 4.8 Contrato e mock

- `docs/openapi.yaml`: `/public/signup/email/confirm`: descrição nova (cadastro já confirmado responde 200 com o mesmo id) e o 400 com `fields.signupId` quando dá para reenviar. `SignupFirstInvoice.required` ganha `couponReason`, que o servidor sempre manda. Consultas não mudam: não precisa de `contrato:mock`.
- `mocks/signup.ts`: código `vencido` → 200 se já confirmado, senão 400 com `signupId`; `firstInvoiceMock` ganha `duplicate`, `couponReason` (o que a consulta mostra, com desconto nulo e total cheio) e `couponPending` (o "Pagar" responde 422 e o passa para `couponReason`); `payment` responde 409 com `duplicate` até vir `confirmDuplicate`. `resetFirstInvoiceMock` zera os três.

### 4.9 Especificação (`18-cadastro-da-organizacao.md`), antes do código

- RF-CAD-02: "por link que vale 24 horas e é de uso único" vira "por link que vale 24 horas e confirma uma vez só. Aberto de novo depois da confirmação, leva à etapa seguinte. Vencido ou trocado por um mais novo, com o cadastro ainda aberto, oferece o reenvio para o mesmo e-mail".
- RN-CAD-03, no fim: "A tela final explica as duas possibilidades de senha com o mesmo texto para todos, sem dizer se a conta já existia. (Issue 1199.)"
- RN-CAD-05: "4) professores e turmas; 5) planos (depois das turmas, porque a frequência oferecida depende delas, RN-PLA-02)".
- RF-CAD-03, no fim: "Se o CPF ou CNPJ virou academia nesse meio-tempo, a tela pede a confirmação da RN-CAD-02; se o cupom não vale mais, diz o motivo e mostra o total sem o desconto antes de cobrar (RN-CAD-08)."

### 4.10 Quem mais usa

`confirm`, `ConfirmEmailStep`, `useSignupEmailStatus` e `DuplicateDocumentDialog` só têm usos no cadastro. `signup_confirmation` também é apagada pelo `SignupDailyJob` junto com o cadastro: depois disso o link cai no caso sem id (CA4). `CONFIRMATION_INVALID` só é lançado em `confirm`.

### 4.11 Testes

**Vão quebrar, porque fixam o comportamento antigo:**
- `SignupEmailConfirmationIT.confirmsOnce`: a segunda abertura passa a 200 com o mesmo id; "errado" continua 400.
- `ConfirmEmailLinkPage.test` CA8 ("leva ao cadastro"): `qualquer` passa a mostrar "Recomeçar o Cadastro".
- `ConfirmEmailStep.test`: abrir por rota com `:signupId`, sem propriedade.
- `AcceptPaymentPage.test` CA10 (e-mail pendente): destino novo.
- `OnboardingPage.test` CA6/CA8 e `e2e/assistente.spec.ts:33`: ordem; o aviso vira `/Professores e Turmas, Planos, Alunos/`.
- `routePattern.test.ts`: `FIXAS`.
- `resendRules` e `notFound` não quebram: nada estava confirmado neles.

**Novos:**
- `SignupEmailConfirmationIT`: CA1 (usado; usado depois de 24 h; trocado com o novo confirmado; academia já ativa), CA2 (vencido e trocado, com `fields` e `email_confirmed_at` nulo), CA4 (inventado e 8 dias, sem `fields`), CA6. **O pool dos testes tem uma conexão só**: para CA6 seguir `PaymentLockOrderIT`, com o pool maior devolvido no `finally`.
- `ConfirmEmailLinkPage.test`: CA1, CA3 (envio; 429 com tempo; 500 fica na tela), CA4; axe nos dois estados.
- `ConfirmEmailStep.test`: 404 leva ao aceite. `SignupPage.test`: endereço da espera.
- `AcceptPaymentPage.test`: CA7, CA10, CA11, CA12; axe com a janela e com o aviso do cupom.
- `signup.msw.test.ts`: `vencido`, 409 até confirmar, 422 seguido da fatura sem desconto.
- `site.test.ts`: CA9. `e2e/cadastro-email.spec.ts`: recarregar a espera e reenviar por `/cadastro/confirmar-email/vencido`.

**A gerar no PR final:** `cadastro-email-link` (em `visual/casos.ts` a rota passa de `invalido` para `vencido`, o caso comum), `assistente`, `assistente-pagamento` e `site-precos`, 4 imagens cada. `cadastro-email` e `cadastro-aceite*` não devem mudar.

### 4.12 Riscos

- **Exposição:** o `signupId` sai só para quem tem um código real, enviado ao dono do e-mail. Com ele se vê o e-mail mascarado e a fatura, o mesmo que o link de lembrete já permite. Um link repassado a outra pessoa passa a abrir a fatura enquanto o cadastro existir.
- **Enumeração:** código inventado e cadastro vencido respondem igual. Nenhuma resposta fala de conta.
- **`signupId` no endereço da espera:** já é assim no aceite.
- **Isolamento, permissão, auditoria:** nada muda; as tabelas do cadastro não têm organização.

### 4.13 Cruzamentos

| Item | Arquivo | O que fazer |
|---|---|---|
| #1187 | `mocks/signup.ts` (linhas de `firstInvoiceMock` e do boleto), `AcceptPaymentPage.test.tsx` (CA11 do boleto) | **O único conflito provável.** Manter o `outdated` dele e somar os três campos. `AcceptPaymentPage.tsx` e `useSignup.ts` ele não mudou até agora |
| #1187, #1188, #1189, #1198 | `docs/openapi.yaml` | trechos diferentes |
| #1187, #1189, #1198 | `pt-BR.json` | trechos diferentes |
| #1187, #1188, #1189 | `visual/casos.ts` | linhas diferentes |
| #1189 | `routePattern.test.ts` | linhas diferentes (ele muda `tipos`; aqui, `FIXAS`) |
| #1187 | `messages.properties` | linha diferente |
| #1198 | planos | nenhum: este item não toca em `PlanWrite` nem em `PlanFormDialog` |
| #1181 | nenhum arquivo citado no plano dele | conferir ao juntar |

## 5. Tarefas

Nada de teste por item: escrever, não executar. Antes de cada commit, pela trava: `mvnw test-compile`, `npm run lint`, `npm run typecheck`; mais `numeracao.sh` e gitleaks.

- [x] **Etapa 1 — link, espera e tela final (CA1 a CA7).** Especificação (RF-CAD-02, RN-CAD-03), `SignupEmailConfirmation`, OpenAPI, mock, `App`, `useSignup`, `ConfirmEmailStep`, `SignupPage`, `ConfirmEmailLinkPage`, textos e testes.
- [x] **Etapa 2 — pagamento, assistente e site (CA8 a CA12).** Especificação (RN-CAD-05, RF-CAD-03), `AcceptPaymentPage`, `DuplicateDocumentDialog`, `OnboardingPage`, `messages.properties`, site, mock, testes, `casos.ts`.
- [x] Arquivo do item em `specs/itens/1199-cadastro-reenvio-senha.md`; reler o diff inteiro.

Prova, só no PR final: `-Dit.test=SignupEmailConfirmationIT,SignupFirstInvoiceIT,SignupActivationIT,OnboardingIT,OnboardingMailJobIT`; no front, os testes de `features/signup`, `features/onboarding`, `mocks/signup.msw.test.ts`, `site.test.ts`, `test:estrutura`; e2e `cadastro*.spec.ts`, `assistente.spec.ts`, `primeiros-passos.spec.ts`, `site.spec.ts`.

## 6. Decisões

Todas mudam o que se vê.

- **D1 · Senha na tela final.** (a) texto único que cobre os dois casos; (b) o servidor diz se a conta existia. **Recomendo (a)**: não revela nada e não muda a API. Custo: a frase é mais longa.
- **D2 · Link já usado.** (a) mostra "E-mail Confirmado" com o botão, igual à primeira vez; (b) pula direto para o pagamento. **Recomendo (a)**: uma tela só para os dois casos.
- **D3 · Endereço próprio para a espera do e-mail.** A issue não pede, mas é o destino do reenvio e corrige a recarga e o "Voltar ao Cadastro". **Recomendo incluir.** Alternativa: abrir a espera dentro da tela do link, deixando os outros dois casos como estão.
- **D4 · Assistente.** (a) turmas antes de planos; (b) frequência livre enquanto não há turma. **Recomendo (a)**: não mexe na regra do plano. Quem pular as turmas continua só com "Livre".
- **D5 · "Primeiros passos" (RF-CAD-05).** A lista do Início também põe planos antes de turmas. **Recomendo deixar**: ela não obriga ordem e a issue não a cita. Trocar mexeria no Início e no painel da plataforma.
- **D6 · Janela do CNPJ no pagamento com texto próprio**, que avisa da devolução. **Recomendo**: evita pagar duas vezes.

## Construção

Por decisão do dono em 27/12/2026, os testes não rodam por item: rodam todos no PR da branch do épico para a `dev`. **Nenhum teste deste item foi executado**, nem contra o código anterior. Antes do commit passaram `mvnw test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh` e gitleaks.

| Critério | Teste escrito (não executado; roda no PR final) |
| --- | --- |
| CA1 | `SignupEmailConfirmationIT.confirmsOnce`, `anyLinkOfAConfirmedSignup`; `ConfirmEmailLinkPage.test.tsx` |
| CA2 | `SignupEmailConfirmationIT.resendFromExpiredLink`, `anyLinkOfAConfirmedSignup`; `signup.msw.test.ts` |
| CA3 | `SignupEmailConfirmationIT.resendFromExpiredLink` (60 s, três reenvios, 1 hora); `ConfirmEmailLinkPage.test.tsx`; `e2e/cadastro-email.spec.ts` |
| CA4 | `SignupEmailConfirmationIT.nothingToResend`; `ConfirmEmailLinkPage.test.tsx` |
| CA5 | `SignupEmailConfirmationIT.notFound` (id desconhecido sem e-mail); `ConfirmEmailStep.test.tsx`; `SignupPage.test.tsx`; `e2e/cadastro-email.spec.ts` (recarregar) |
| CA6 | `SignupEmailConfirmationIT.simultaneous` |
| CA7 | `SignupFirstInvoiceIT.activeAnswerDoesNotTellTheAccount`; `AcceptPaymentPage.test.tsx` |
| CA8 | `OnboardingPage.test.tsx`; `e2e/assistente.spec.ts` |
| CA9 | `site.test.ts` (CA7 do site) |
| CA10 a CA12 | `AcceptPaymentPage.test.tsx`; `signup.msw.test.ts`. O servidor já era provado por `SignupFirstInvoiceIT` (#1175) |

**A executar no PR final**, além dos acima: `SignupIT`, `SignupActivationIT`, `SignupCheckoutIT`, `SignupDailyJobIT`, `OnboardingIT`, `OnboardingMailJobIT`, `OpenApiContractTest`, `ContractRoutesTest`, `npm run test:estrutura`, `e2e/cadastro.spec.ts`, `cadastro-pagamento.spec.ts`, `primeiros-passos.spec.ts` e `site.spec.ts`.

### A gerar no PR final

- `cadastro-email-link` (texto novo; a rota do caso passou de `invalido` para `vencido`), `assistente` e `assistente-pagamento` (ordem das etapas) e `site-precos` (nota), 4 imagens cada.
- `cadastro`, `cadastro-email` e `cadastro-aceite*` não podem mudar. Olhar a diferença antes de aceitar.

### Endereço da espera com id desconhecido

O servidor já respondia 404 igual para id desconhecido e cadastro vencido, sem e-mail; continua assim. A tela não mostra endereço nem reenvio e segue para "Cadastro Vencido", o mesmo texto nos dois casos. O e-mail mascarado só aparece para o id de um cadastro aberto, como antes.

### Desvios do plano

- **Devolução (ajuste da aprovação):** nada no sistema devolve o dinheiro sozinho. O pagamento recusado vira divergência no painel e a equipe devolve no provedor. A janela diz isso. Os dois erros do catálogo que prometiam "o valor será devolvido" foram ajustados junto: o de conta indisponível ainda aparece nesta mesma tela.
- As duas etapas entraram num commit só: contrato, mock, textos e especificação são os mesmos arquivos nas duas.
- As proteções não foram retiradas uma a uma para ver o teste falhar, porque nada roda por item.
