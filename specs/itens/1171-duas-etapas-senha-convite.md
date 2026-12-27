# 1171 — Duas etapas valem também ao trocar a senha e ao aceitar convite

Origem: issue #1171 (épico #1170). Branch: `item/1171-duas-etapas-senha-convite`.
Tempos: especificar não medido · construir cerca de 65 (com a espera da fila de testes) · verificar 10 (regressão contada na construção) · entregar 3

## 1. Objetivo

Quem tem as duas etapas ligadas digita o código também depois de criar a senha nova pelo link e depois de aceitar um convite, com o mesmo bilhete de 5 minutos e o mesmo limite de erros do login. Nenhuma rota abre sessão por fora dessa conferência, e um teste garante isso.

Fora do escopo: recuperar o acesso de quem perdeu o celular e os códigos de reserva (#1176); limite por IP (#1177); aviso de sessão vencida (#1192); os demais acertos de conta (#1200); quem é obrigado a ter as duas etapas (RN-ACE-17 e RN-ACE-24 não mudam). Sem migração.

## 2. Requisitos

- R1: senha nova pelo link, em conta com as duas etapas ligadas, não abre sessão: devolve o bilhete do segundo passo (RN-ACE-14, RN-ACE-17).
- R2: aceite de convite, em conta com as duas etapas ligadas, idem (RN-ACE-07, RN-ACE-17).
- R3: há uma porta só para abrir sessão no servidor; a criação direta recusa conta com duas etapas; um teste lista quem grava sessão e as rotas que a entregam, e reprova caminho novo.
- R4: o que a pessoa já provou vale sem o código: senha nova, fim das sessões, e-mail de aviso e link consumido; convite usado e vínculo ativo. Só a entrada espera.
- R5: o limite é o do login (RN-ACE-10). Senha nova e aceite não dão tentativas de código a mais; a senha nova zera as senhas erradas, para a pessoa conseguir entrar com ela.
- R6: as telas Nova Senha e Convite levam ao passo do código do login, dizem o que já valeu, têm os quatro estados e não perdem o passo se a página recarregar.
- R7: aviso de aparelho novo (RN-ACE-22), uma sessão de gestão por conta (RN-ACE-23), atividade recente (RN-ACE-25), último acesso (RF-ACE-07) e auditoria: uma vez por sessão aberta, só depois do código.
- R8: conta obrigada que ainda não configurou (RN-ACE-17, RN-ACE-24) e conta sem duas etapas seguem como estão.
- R9: especificação, OpenAPI e MSW dizem o mesmo.

## 3. Critérios de aceite

Servidor (`TwoFactorDoorIT`, novo, salvo indicação):

- CA1 (R1): dada uma conta com duas etapas e uma sessão aberta, quando cria a senha nova pelo link, então recebe 200 com `twoFactorRequired` e `ticket`, sem cookie, e não sobra sessão viva.
- CA2 (R1): dado o bilhete do CA1, quando envia o código certo a `POST /auth/login/two-factor`, então a sessão abre; o bilhete não serve de novo (401 `TWO_FACTOR_TICKET_INVALID`).
- CA3 (R2): dada uma conta com duas etapas e um convite pendente, quando aceita com a senha certa, então recebe 200 com bilhete, sem cookie; o vínculo está `ACTIVE`, o convite usado e `invite.accepted` e `link.created` gravados uma vez.
- CA4 (R2): dado o bilhete do CA3, quando envia o código certo, então a sessão abre com o vínculo antigo e o novo.
- CA5 (R4): dado que a pessoa não informou o código, então: a senha antiga dá 401 e a nova pede o código; o link usado dá 410; as sessões antigas dão 401; saiu um e-mail "Sua senha foi alterada" e uma linha `account.password_reset` por organização. No convite, o vínculo continua ativo e as outras sessões abertas continuam valendo.
- CA6 (R5): dado o bilhete da nova senha ou do convite, quando erra o código 5 vezes, então o bilhete morre e o e-mail trava por 15 minutos.
- CA7 (R5): dado o e-mail travado por 5 senhas erradas, quando cria a senha nova pelo link e informa o código, então entra; e o login em outro aparelho com a senha nova não responde 429.
- CA8 (R5): dados 4 códigos errados nos últimos 15 minutos, quando cria a senha nova e erra mais um código, então o e-mail trava (login 429 com `retryAt`).
- CA9 (R5): dados 4 códigos errados, quando aceita um convite com a senha certa e erra mais um código, então o e-mail trava.
- CA10 (R1): dado o bilhete da nova senha com mais de 5 minutos, então o código dá `TWO_FACTOR_TICKET_INVALID` e o login com a senha nova funciona.
- CA11 (R7): antes do código não há `SIGNED_IN`, mudança de `last_access_at` nem e-mail "Novo acesso à sua conta"; depois há exatamente um de cada. Se a pessoa entrou em outro aparelho entre o bilhete e o código, aquela sessão de gestão cai com `SESSION_REPLACED`.
- CA12 (R8): dada conta obrigada sem configuração (equipe da plataforma, Coordenador, Administrador com a exigência ligada), quando cria a senha ou aceita convite, então a sessão abre e só alcança a configuração (403 `TWO_FACTOR_SETUP_REQUIRED` no resto). `FirstOwnerBootstrapIT` e `PlatformTeamIT` já cobrem a equipe e ficam verdes sem mudar; acrescentar o Coordenador (nova senha) e o Administrador (convite).
- CA13 (R8): conta sem duas etapas entra direto nos dois caminhos; `AuthRoutesIT`, `AuthIsolationIT` e `InviteIT` ficam verdes sem mudar asserção.
- CA14 (R3): `SessionDoorTest` passa e reprova arquivo novo que abra sessão por fora; `sessions.create` para conta com duas etapas lança exceção e não grava sessão.

Telas (`TwoFactorDoor.test.tsx`, novo):

- CA15 (R6): dado `/redefinir-senha/duas-etapas` (mock), quando cria a senha, então aparece "Duas Etapas" com "Senha nova criada. Para entrar, digite o código de 6 números do seu app autenticador."; o código certo leva ao Início e o bilhete sai do histórico.
- CA16 (R6): o mesmo em `/convite/duas-etapas`, com "Convite aceito. Para entrar, …".
- CA17 (R6): código vazio, errado, 429 e erro do servidor (com "Tentar de Novo") aparecem no próprio passo; bilhete vencido leva ao formulário de login com o aviso que já existe.
- CA18 (R6): navegador que ainda se acha logado também mostra o passo; vencido o bilhete da nova senha, sobra o login, não a área antiga.
- CA19 (R6): recarregar `/entrar` no passo mantém o passo.
- CA20 (R6): axe sem violação a 360 px, nos dois temas.
- CA21 (R6): senha, código e bilhete não vão para `localStorage`, `sessionStorage` nem console.
- CA22 (R9): os `*.msw.test.ts` de nova senha e convite conferem a resposta com bilhete contra `TwoFactorRequired` do OpenAPI.
- CA23 (R9): a especificação traz as frases da seção 4.8.
- CA24 (R6): e2e dos dois caminhos e casos visuais `redefinir-senha-duas-etapas` e `convite-duas-etapas`, nos dois temas e tamanhos.

## 4. Plano técnico

### 4.1 Causa

A conferência das duas etapas mora dentro de `AuthService.login` (`AuthService.java:106-109`). Os outros caminhos até `SessionService.create` não passam por ela: `AuthService.reset` (l. 226) e `AuthController.accept` (l. 119). O `TwoFactorGateFilter` só cuida de quem é obrigado e **não configurou**.

### 4.2 Solução

Uma porta única, `AuthService.open`: sem duas etapas, abre a sessão; com duas etapas, devolve o bilhete do login. Login, nova senha e convite passam por ela e a pessoa conclui em `/auth/login/two-factor`, que não muda. É a menor mudança que mantém "entra direto" (RF-ACE-03), reaproveita tela, limites e contrato, e dispensa migração.

| | Mesmo bilhete (escolhida) | Não abrir sessão e mandar entrar |
|---|---|---|
| O que a pessoa vê | só o código, com a frase do que já valeu | aviso, depois e-mail, senha e código |
| Segurança | igual: nada abre sem o código | igual (é o padrão sugerido pela OWASP) |
| Tamanho | porta única + estado do roteador | resposta nova sem sessão, aviso novo no login, muda a RF-ACE-03 |
| Problema próprio | bilhete no histórico do navegador por até 5 min | quem travou por senha errada cria a senha e é recusado no login |

Outras descartadas: **pedir o código antes de gravar a senha** (como o GitHub faz) protege melhor de quem controla só o e-mail, mas exige guardar a senha pendente (migração) ou mandar tudo junto (erro e telas novos), e quem está sem o celular perde o freio de derrubar as sessões. Contrato e telas desta solução servem também para ela, se o dono quiser depois. **Mostrar o passo dentro de cada página**: ver D6.

### 4.3 Todos os caminhos que chegam (ou poderiam chegar) a uma sessão

Um só `insert into account_session` (`SessionService.java:95`) e um só uso de `SessionCookie.create` (`AuthController.java:73`).

| Caminho | Abre sessão? | Segundo passo |
|---|---|---|
| Login (`AuthService.login`) | sim, por `open` | exigido |
| Segundo passo (`loginSecondFactor`) | sim, `createAfterCode` | é ele |
| Nova senha pelo link (`reset`), inclusive o link de 7 dias da equipe da plataforma e a primeira senha do primeiro Dono | sim, por `open` | exigido de quem já ligou |
| Aceite de convite (`accept`) | sim, por `open` | exigido de quem já ligou |
| Confirmação da troca de e-mail (`EmailChangeService.confirm`) | não: exige sessão, responde 204 | — |
| Cadastro da academia e confirmação do e-mail dele (`SignupController`, `SignupActivation`) | não: a pessoa entra depois pelo login | — |
| Trocar a senha por dentro; "Não fui eu" abre essa janela (`AuthService.change`) | não: mantém a atual e encerra as outras | — |
| Troca de vínculo (`SessionService.selectLink`) | não: muda a sessão que existe | — |
| `CoordinationTransfer`, `LinkService`, `AdminTwoFactorPolicy`, `AccountService.deactivate`, `PlatformTeam.deactivate` | não: só encerram ou ajustam | — |
| Modo suporte (#133) | ainda sem código na branch do épico | se criar sessão, o `SessionDoorTest` reprova até passar pela porta |

### 4.4 O que vale quando a pessoa para antes do código

| Efeito | Vale? | Por quê, e o risco que fica |
|---|---|---|
| Senha nova | sim | Fechar a tela não pode deixar dúvida sobre qual senha vale. Fica: quem controla só o e-mail troca a senha, mas não entra; a pessoa refaz pelo mesmo link e, sem o e-mail, depende do suporte (#1176). |
| Link consumido | sim | Link que sobrevive ao uso trocaria a senha de novo dentro de 1 hora. |
| Outras sessões caem | sim | RN-ACE-20: trocar a senha é o freio de quem desconfia de invasão e não pode depender do celular. |
| E-mail "Sua senha foi alterada" | sim | É o que avisa o dono da conta. |
| Vínculo do convite | sim | A senha certa já é a prova pedida pela RN-ACE-07. Esperar deixaria o convite vencer com a pessoa achando que aceitou. Sem o código, o vínculo não dá acesso a nada. |
| Sessão, último acesso, aviso de aparelho, atividade | não | Só existem quando a sessão abre. |

### 4.5 Servidor (`backend/src/main/java/br/com/ctcore/identity/`)

**`AuthService.java`**. O fim de `login` (l. 106-111) vira `return open(account.id(), email, ip, device);`. Entram:

```java
    /**
     * RN-ACE-17: the one door to a session once the password or the link was right. With two-step on it opens nothing: only the
     * ticket of the second step, and no SUCCESS (it would reset the failure streak the code attempts feed).
     */
    private LoginOutcome open(UUID accountId, String email, String ip, String device) {
        if (twoFactor.enabled(accountId)) {
            return new LoginOutcome(null, newTicket(accountId), twoFactor.backupCodesRemaining(accountId));
        }
        attempts.record(email, ip, Result.SUCCESS);
        return new LoginOutcome(sessions.create(accountId, ip, device), null, 0);
    }

    /** Accepts the invite (RN-ACE-07) and enters through the same door as the login. */
    public LoginOutcome acceptInvite(String code, String password, String ip, String device) {
        var accepted = invites.accept(code, password, ip);
        return open(accepted.accountId(), accepted.email(), ip, device);
    }
```

`loginSecondFactor` (l. 168) passa a chamar `sessions.createAfterCode(...)`. `reset` passa a devolver `LoginOutcome`; transação, auditoria e e-mail ficam onde estão, e o fim (l. 225-226) vira:

```java
        String email = (String) row[2];
        mailer.passwordChanged(email);
        LoginOutcome outcome = open(accountId, email, ip, device);
        if (outcome.ticket() != null) {
            attempts.passwordReplaced(email, ip);
        }
        return outcome;
```

**`LoginAttempts.java`**, método novo (o índice `login_attempt (email, occurred_at desc)` já existe; nenhum valor novo de `result`):

```java
    /**
     * RN-ACE-10: a new password by the link ends the failure streak of the e-mail, unless there was a wrong two-step code in the
     * last window: the link never buys more code guesses than the login allows.
     */
    void passwordReplaced(String email, String ip) {
        boolean wrongCode = jdbc.sql("select exists (select 1 from login_attempt where email = :email and result = 'WRONG_CODE' and occurred_at > :since)")
                .param("email", normalize(email)).param("since", OffsetDateTime.ofInstant(clock.instant().minus(window), ZoneOffset.UTC))
                .query(Boolean.class).single();
        if (!wrongCode) {
            record(email, ip, Result.SUCCESS);
        }
    }
```

**`InviteService.java`**: `Accepted` ganha `String email` no fim; sai o `record(..., SUCCESS)` da l. 401 (quem grava é `open`, que sabe se falta o código); l. 422 passa `f.email()`. O construtor não muda, então `InviteIT` continua compilando.

**`SessionService.java`**: `create` deixa de ser `public` e recusa conta com duas etapas. O corpo atual fica em `createAfterCode`:

```java
    /** For who already proved all the account asks. Fails closed with two-step on (RN-ACE-17); only AuthService.open calls it. */
    Created create(UUID accountId, String ip, String device) {
        if (twoFactor.enabled(accountId)) {
            throw new IllegalStateException("Two-step is on: a session only opens after the code");
        }
        return createAfterCode(accountId, ip, device);
    }

    /** Starts a session (...). Outside {@link #create}, only after the right code. */
    Created createAfterCode(UUID accountId, String ip, String device) { /* corpo atual de create, l. 88-108 */ }
```

RN-ACE-22, RN-ACE-23, RN-ACE-25, RF-ACE-07 e a auditoria `account.session_replaced` já estão nesse corpo: rodam uma vez, quando a sessão nasce.

**`AuthController.java`**: o `if` do bilhete (l. 81-84) vira o auxiliar `private ResponseEntity<?> answer(AuthService.LoginOutcome outcome)`, declarado acima do primeiro `@PostMapping`. Usam `answer`: `login`; `accept`, com `auth.acceptInvite(code, r.password(), request.getRemoteAddr(), device(request))`; e `reset`, com `auth.reset(...)`. Os dois últimos passam a devolver `ResponseEntity<?>`. `loginTwoFactor` não muda; `invites` continua no controller por causa de `GET /invitations/{code}`.

**Testes novos** (`backend/src/test/java/br/com/ctcore/identity/`):

- `SessionDoorTest`, unitário (roda no `mvnw test`), lê `src/main/java` como o `AuditAreaTest`. Compara listas de nome de arquivo, uma entrada por ocorrência:
  - `(?i)insert\s+into\s+account_session\b` → só `SessionService.java`;
  - `\bcreateAfterCode\b` → `AuthService.java`, `SessionService.java`, `SessionService.java`;
  - `\bSessionCookie\s*(\.|::)\s*create\b` → só `AuthController.java`;
  - em cada arquivo, nomes de variável achados por `\bSessionService\s+(\w+)\s*[;,)=]`, e deles `nome\s*(\.|::)\s*create\b` → só `AuthService.java`, uma vez;
  - em `AuthController.java`, cortado por `@(Get|Post|Put|Patch|Delete)Mapping\(`, os trechos com `\b(answer|started)\(` → exatamente `/login`, `/login/two-factor`, `/invitations/{code}/accept` e `/password-reset/{code}`.
  - A mensagem de falha diz o que fazer: passar por `AuthService.open`, entrar na lista e ganhar um caso no `TwoFactorDoorIT`.
- `TwoFactorDoorIT extends AuthBase`, com `@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})`. Modelos: `TwoFactorLoginIT` (`step2`, `enableTwoFactor` seguido de `secrets.remove(email)`), `AuthRoutesIT` (`codeIn("redefinir-senha")`, `invites.invite(...)`), `NewAccessIT` (envio com `User-Agent`, `newAccessMails()`). Relógio: `clock.now`; `nextCode(secret)` já avança 30 s. Cobre CA1 a CA12 e a recusa do CA14.

### 4.6 Contrato, telas e mock

**`docs/openapi.yaml`**: nos 200 de `/auth/invitations/{code}/accept` (l. 178) e `/auth/password-reset/{code}` (l. 207), `oneOf` de `SessionView` e `TwoFactorRequired`, como em `/auth/login`; `description` nova dizendo o que já valeu e onde concluir. Em `/auth/login/two-factor`: "Recebe o bilhete devolvido pelo login, pela nova senha ou pelo aceite de convite e um código…". Em `TwoFactorRequired.backupCodesRemaining`: "(a senha ou o link já foi conferido)".

**Telas que este item pode mudar:** Nova Senha (`/redefinir-senha/:code`), Convite (`/convite/:code`) e Entrar (`/entrar`, só o passo do código). Hoje, depois do sucesso, as duas primeiras vão direto ao Início. Passam a fazer:

```tsx
      const res = await api<SessionView | TwoFactorRequired>(/* mesma rota */, { method: "POST", body: { password } });
      if ("twoFactorRequired" in res) {
        navigate("/entrar", { replace: true, state: { secondStep: res, after: "reset" } satisfies SecondStepState }); // "invite" no convite
        return;
      }
      setSession(res);
      navigate("/", { replace: true });
```

- `TwoFactorStep.tsx`: exporta `TwoFactorRequired` (`twoFactorRequired: true`, `ticket`, `backupCodesRemaining?`) e `SecondStepState` (`secondStep`, `after: "reset" | "invite"`). Ganha a propriedade `after?`: com ela o subtítulo é `twoFactor.login.introAfter.<after>` (fora do modo código de reserva) e `focusTitle` leva o foco ao título, como nas outras telas de estado. O `<button>` cru continua como está (lista de `buttonHover.test.ts`).
- `LoginPage.tsx`: o estado `ticket` nasce de `useLocation().state`, e o bloco do bilhete vai para **antes** do desvio de quem já tem sessão:

```tsx
  if (ticket) {
    return (
      <TwoFactorStep
        ticket={ticket.ticket}
        backupCodesRemaining={ticket.backupCodesRemaining}
        after={ticket.after}
        onDone={(session) => {
          setTicket(null);
          setSession(session);
        }}
        onExpired={() => {
          setTicket(null);
          setNotice(t("twoFactor.login.expired"));
          if (ticket.after) navigate("/entrar", { replace: true }); // tira o bilhete do histórico
          if (state.status === "ready") void refresh();
        }}
      />
    );
  }
  if (state.status === "ready") return <Navigate to={safeNext(params.get("next"))} replace />;
```

  As três partes são necessárias: sem a ordem, quem criou a senha num navegador ainda "logado" cai no Início com a sessão morta; sem o `refresh`, o mesmo acontece quando o bilhete vence; sem o `navigate`, o bilhete vencido volta ao recarregar.
- `src/i18n/pt-BR.json`, em `twoFactor.login`: `introAfter.reset` "Senha nova criada. Para entrar, digite o código de 6 números do seu app autenticador." e `introAfter.invite` "Convite aceito. Para entrar, digite o código de 6 números do seu app autenticador." `reset.intro` ("Depois de criar, você entra direto.") fica: a tela não sabe, antes de enviar, se a conta tem duas etapas, e não deve revelar.

**`src/mocks/handlers.ts`**: auxiliar `secondStep(email)` (guarda `ticketAccount` e responde o bilhete), usado pelo login, pelo link `duas-etapas` da nova senha (que também faz `loggedIn = false`) e pelo convite `duas-etapas` (conta `duas@exemplo.com`). Atualizar os comentários que listam os códigos e o `frontend/README.md` (linhas de convites e de recuperação de senha).

**Visual** (`visual/casos.ts`): `redefinir-senha-duas-etapas` e `convite-duas-etapas`, terminando com `{ preencher: ["Código", "482"] }`, como `login-duas-etapas`. São 8 imagens novas; nenhuma referência existente muda. **E2e**: um teste `@critical` em `recuperar-senha.spec.ts` e outro em `convite.spec.ts`.

### 4.7 Quem mais usa, e o que quebra

- `SessionService.create`: `AuthService` e, nos testes, `InviteIT` (mesmo pacote, contas sem duas etapas: segue compilando e verde). `InviteService.accept` e `Accepted`: só `AuthController` e `InviteIT`. `TwoFactorStep`: só `LoginPage`.
- `SUCCESS` em `login_attempt`: lido só por `LoginAttempts.check` e `releaseAt` e exportado em `AccountDataExport`; `AccountActivity` não o mostra. Efeito colateral aceito: a nova senha passa a aparecer como `SUCCESS` na exportação de dados da conta.
- Testes que quebram: nenhum esperado. Os que batem nessas rotas (`AuthRoutesIT`, `AuthIsolationIT`, `InviteIT`, `FirstOwnerBootstrapIT`, `PlatformTeamIT`) usam contas sem duas etapas.

### 4.8 Especificação (`docs/especificacao/`, muda primeiro)

Acrescentar ao fim do texto atual de cada regra em `02-contas-e-acesso.md`:

- **RN-ACE-07** ("…a pessoa aceita com a senha que já tem."): "Com as duas etapas ligadas (RN-ACE-17), a senha certa aceita o convite e o vínculo passa a valer, mas a entrada só acontece depois do código; quem não informa o código continua com o vínculo e entra depois pelo login."
- **RN-ACE-10**, depois de "20 falhas em 15 minutos.": "Criar a senha nova pelo link (RN-ACE-14) zera os erros daquele e-mail, salvo se houve código de duas etapas errado nos últimos 15 minutos: aí a contagem continua."
- **RN-ACE-14** ("…recebe o convite de novo."): "A senha nova vale assim que é criada: o link é consumido, todas as sessões da conta caem e o e-mail de aviso sai (RN-ACE-20). Com as duas etapas ligadas, a entrada só acontece depois do código (RN-ACE-17)."
- **RN-ACE-17** ("…duas vezes no mesmo passo."): "Em conta com as duas etapas ligadas, nenhum caminho abre sessão sem esse segundo passo: vale no login, depois de criar a senha nova pelo link (RN-ACE-14) e ao aceitar convite (RN-ACE-07), com o mesmo bilhete e o mesmo limite de erros."
- **RF-ACE-02**: "Quem já tem conta informa só a senha atual" + " e, com as duas etapas ligadas, o código em seguida (RN-ACE-17)."
- **RF-ACE-03**: "Depois de criar, a pessoa entra direto" + "; com as duas etapas ligadas, depois do código (RN-ACE-17)."
- **Pronto quando**: "Criar a senha nova pelo link ou aceitar convite, em conta com as duas etapas ligadas, só abre a sessão depois do código; a senha nova e o vínculo valem mesmo sem ele."
- `98-casos-de-uso.md`, UC-01, variações: "…ganha só o novo vínculo (RN-ACE-07)" + "; com as duas etapas ligadas, entra depois do código (RN-ACE-17)."

### 4.9 Riscos

- **Servidor e telas no mesmo PR.** Tela antiga com servidor novo trataria o bilhete como sessão. No staging, front e API publicam separados: alguns minutos de desencontro, resolvidos ao recarregar.
- **Concorrência**: link, convite e bilhete são consumidos por `update` condicional. O bilhete nasce depois da transação da senha; se falhar, a pessoa entra com a senha nova. Se alguém liga as duas etapas entre a conferência e a criação da sessão, `create` recusa (um erro 500, resolvido tentando de novo).
- **Dados antigos, isolamento, permissões**: sem migração; RLS de `login_ticket` e rotas públicas não mudam.
- **Bilhete no estado do histórico**: vive no máximo 5 minutos, serve uma vez e não abre nada sem o código; sai do histórico ao entrar ou ao vencer.
- **Quem perdeu o celular e os códigos** deixa de ter entrada até a #1176; convém fazê-la em seguida.

## 5. Tarefas

Etapa 1 · especificação, contrato e servidor
- [x] T1: textos da 4.8 e OpenAPI da 4.6 — cobre CA23 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: `TwoFactorDoorIT` e `SessionDoorTest`, vendo falhar no código atual — cobre CA1 a CA12 e CA14
- [x] T3: as cinco classes da 4.5 — cobre CA1 a CA14 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=SessionDoorTest` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=TwoFactorDoorIT,AuthRoutesIT,InviteIT,TwoFactorLoginIT,AuthIsolationIT,FirstOwnerBootstrapIT,PlatformTeamIT,NewAccessIT,SingleManagementSessionIT,AccountActivityIT" -Djacoco.skip=true`

Etapa 2 · telas (de dentro de `frontend/`)
- [x] T4: mock e `*.msw.test.ts` de nova senha e convite — cobre CA22
- [x] T5: `TwoFactorDoor.test.tsx`, vendo falhar, e depois `TwoFactorStep`, `LoginPage`, `ResetPasswordPage`, `InvitePage` e textos — cobre CA15 a CA21 — prova: `npm run lint && npm run typecheck && npx vitest run src/features/auth src/mocks/reset.msw.test.ts src/mocks/invite.msw.test.ts src/mocks/twofactor.msw.test.ts src/i18n visual/casos.test.ts` e `npm run test:estrutura`. Arquivos citados à mão porque o `vitest related` de `LoginPage` puxa todo teste que abre o App.

Etapa 3 · navegador
- [x] T6: e2e — cobre CA24 — prova: `npm run e2e:full -- recuperar-senha.spec.ts convite.spec.ts duas-etapas.spec.ts`
- [x] T7: casos visuais e `frontend/README.md` — cobre CA24 — prova: `npm run test:visual:docker -- --update-snapshots -g "redefinir-senha-duas-etapas|convite-duas-etapas"`

## 6. Decisões

- D1 (muda o comportamento): nova senha e convite devolvem o bilhete do login em vez de mandar a pessoa entrar. Motivo e alternativa: tabela da 4.2.
- D2 (muda o comportamento): senha nova, link consumido, sessões encerradas e e-mail valem antes do código. Alternativa: pedir o código antes de gravar, como o GitHub. Motivo: tabela da 4.4; não exige migração nem tira o freio de quem está sem o celular.
- D3 (muda o comportamento): o vínculo do convite vale antes do código. Alternativa: manter pendente até o código. Motivo: a senha é a prova da RN-ACE-07 e o vínculo não dá acesso sem o código.
- D4 (muda o comportamento): a senha nova zera os erros do e-mail, em qualquer conta, salvo código errado nos últimos 15 minutos. Alternativa: não zerar. Motivo: a própria tela de login, quando trava, sugere criar uma senha nova; sem isso a pessoa cria e é recusada no passo seguinte.
- D5 (muda o comportamento): a frase do que já valeu fica no subtítulo do passo. Alternativa: faixa acima do formulário, que contraria a R5 das regras de tela.
- D6 (técnica, pequeno efeito visível): o passo aparece em `/entrar`, com o bilhete no estado do roteador. Alternativa: dentro de cada página, com o mesmo tamanho de mudança. Motivo: a pessoa sai para o app autenticador no mesmo celular; se o navegador recarregar, a página da nova senha mostraria "Este Link Venceu", embora a senha nova já valha, e `/entrar` mantém o passo. Para quem usa, a tela do código vem logo depois da senha ou do convite, como a issue pede.
- D7 (técnica): o aceite não grava `SUCCESS` quando falta o código. Motivo: o mesmo do login.
- D8 (técnica): `create` recusa conta com duas etapas, além do teste que lê o código. Motivo: o teste pega o caminho novo, e a recusa protege se ele for contornado; custa uma consulta por chave primária a cada entrada.
- D9 (técnica, da construção): a busca da 4.3 foi refeita na branch do épico, com a #1175 e a #1177: nenhum caminho novo abre sessão. A primeira senha gravada pelo cadastro pago (`AccountService.firstPassword`) só vale para conta que nunca teve senha e não abre sessão.
- D10 (técnica, da construção): o endereço de quem acessa continua vindo de `request.getRemoteAddr()`, que desde a #1177 já é o conferido por `config/ClientAddressFilter`.

**Para o corpo do PR: o que muda para a pessoa**

- Quem tem as duas etapas ligadas digita o código depois de criar a senha nova pelo link e depois de aceitar um convite (D1, D6).
- A senha nova, o fim das outras sessões, o e-mail de aviso e o vínculo do convite valem antes do código; só a entrada espera (D2, D3).
- Criar a senha nova pelo link tira a trava por senha errada, salvo se houve código errado nos últimos 15 minutos (D4).
- O passo do código diz o que já valeu: "Senha nova criada." ou "Convite aceito." (D5).

## Construção

- T1: textos da 4.8 em `02-contas-e-acesso.md` e `98-casos-de-uso.md`; `oneOf` e descrições no OpenAPI. `OpenApiContractTest` e `ContractRoutesTest`: 7 testes, 0 falhas.
- T2: `TwoFactorDoorIT` (11 casos) e `SessionDoorTest` (2). No código anterior falharam 10 de 11 (no lugar do bilhete vinha a sessão, e a criação direta não recusava) e 1 de 2 (mais de um lugar abria sessão). Já passavam, como previsto, o CA12 (comportamento mantido) e a lista de rotas.
- T3: as cinco classes da 4.5, sem mudança em relação ao plano. Nenhum teste existente foi alterado.
- T4: mock e `reset.msw.test.ts` e `invite.msw.test.ts`, um caso novo em cada. Não foram vistos falhar: mock e contrato já estavam no lugar quando rodaram.
- T5: `TwoFactorDoor.test.tsx` com 16 casos; antes das telas, 16 falharam por não achar o passo do código.
- T6: um e2e `@critical` em `convite.spec.ts` e outro em `recuperar-senha.spec.ts`; o segundo também recarrega a página no passo do código e confere a volta ao login com o bilhete vencido.
- T7: casos `redefinir-senha-duas-etapas` e `convite-duas-etapas`; 8 referências novas, abertas e olhadas uma a uma. Nenhuma referência existente mudou.
- Arquivos contáveis: 19 (5 classes e 2 testes no servidor; 4 telas, textos, mock, 3 testes, 2 e2e e casos visuais no front), fora documentação e imagens.

Rodada final, já com a #1186 e a #1190 trazidas da branch do épico; a parte do servidor foi repetida depois de trazer também a #1196, que não mexe no front:

| Critério | Prova |
|---|---|
| CA1, CA2, CA5 | `TwoFactorDoorIT.resetWaitsForTheCode` |
| CA3, CA4, CA5 | `TwoFactorDoorIT.inviteWaitsForTheCode` |
| CA6 | `TwoFactorDoorIT.fiveWrongCodesLock` (nova senha e convite) |
| CA7 | `TwoFactorDoorIT.newPasswordEndsTheLock` |
| CA8, CA9 | `TwoFactorDoorIT.noExtraGuesses` (nova senha e convite) |
| CA10 | `TwoFactorDoorIT.expiredTicket` |
| CA11 | `TwoFactorDoorIT.effectsOnlyAfterTheCode` |
| CA12 | `TwoFactorDoorIT.requiredWithoutSetup`, `FirstOwnerBootstrapIT`, `PlatformTeamIT` |
| CA13 | `AuthRoutesIT`, `AuthIsolationIT`, `InviteIT`, sem mudança |
| CA14 | `SessionDoorTest` e `TwoFactorDoorIT.directCreationIsRefused` |
| CA15 a CA21 | `TwoFactorDoor.test.tsx`; o CA19 também no e2e |
| CA22 | `reset.msw.test.ts` e `invite.msw.test.ts` |
| CA23 | leitura da especificação |
| CA24 | e2e e casos visuais, abaixo |

- Servidor: 16 classes `*IT`, 127 testes, e 18 testes rápidos, 0 falhas. Entre elas `TwoFactorGateIT`, `SubscriptionGuardIT` e `ClientAddressIT` (as travas da #1207 e o endereço da #1177).
- Telas: `lint`, `typecheck` e `build` limpos; 505 testes de acesso, mock, textos e casos visuais; 1.020 de estrutura; 0 falhas.
- E2e: `recuperar-senha`, `convite` e `duas-etapas`, 7 testes, 0 falhas.
- Visual, sem `--update-snapshots`, casos `login*`, `redefinir-senha*` e `convite*`: 40 passaram, 0 falhas.
- Não conferido: as telas novas contra o servidor de verdade no navegador. O e2e usa o mock; o servidor foi provado por HTTP nos `*IT`, e o contrato liga os dois.

## Verificação

### Rodada 1 — OK

- Leitura do diff do servidor e das telas: login, senha nova e convite passam por `AuthService.open`; `SessionService.create` recusa conta com as duas etapas ligadas, e `createAfterCode` só é chamado depois do código certo; o bilhete não fica no histórico do navegador depois de vencer.
- Prova aceita: as rodadas da construção. A #1182 entrou no épico depois delas; não há conflito e as áreas são separadas.
- Falta conferir as telas novas no navegador contra o servidor de verdade; fica para a conferência local da branch do épico.
