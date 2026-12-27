# 1176 — Duas etapas: quem perdeu o celular e os códigos consegue voltar a entrar

Origem: issue #1176 (épico #1170). Branch: `item/1176-duas-etapas-recuperar-acesso`.
Tempos: especificar não medido · construir cerca de 45 até a mudança da regra de testes (com a espera da fila), mais o fechamento · verificar não feito (roda no PR final) · entregar não feito

## 1. Objetivo

O Dono da plataforma, depois de confirmar a identidade da pessoa, desliga as duas etapas da conta dela. A pessoa recebe um e-mail, cria uma senha nova pelo link do próprio e-mail e, se o perfil exige, configura as duas etapas antes de entrar.

Fora do escopo: chamados (#144); modo suporte (#133); tela de auditoria da plataforma (não existe hoje); recuperar conta de quem também perdeu o e-mail; permissões por membro da equipe.

## 2. Requisitos

- R1: a equipe da plataforma acha uma conta pelo e-mail exato e desliga as duas etapas dela, com motivo e tipo do documento conferido.
- R2: só o Dono. Suporte, qualquer perfil de academia e equipe desativada recebem 403 no servidor.
- R3: quem faz confirma a própria senha e o próprio código na hora (RN-ACE-21).
- R4: ninguém desliga a própria; conta desativada, sem duas etapas ou inexistente é recusada sem mudar nada.
- R5: tudo cai junto: segredo (ativo e pendente), códigos de reserva, bilhetes de login, sessões, links de senha abertos e a senha atual.
- R6: a pessoa recebe o e-mail; a volta passa pela senha nova pelo link e, quando é obrigada, pela configuração.
- R7: auditoria na plataforma (com motivo e tipo do documento) e em cada academia com vínculo ativo (só o fato).
- R8: nunca guardar número, imagem ou outro dado do documento.
- R9: a tela do código diz o que fazer a quem não tem o celular nem os códigos.
- R10: especificação, OpenAPI e mock dizem o mesmo.

## 3. Critérios de aceite

Servidor (`PlatformAccountRecoveryIT`, novo, estende `PlatformActionsBase`). Todos falham hoje: a rota não existe.

- CA1 (R1, R5): dado um Coordenador com duas etapas, códigos, um aparelho novo pendente, duas sessões, um bilhete e um link de senha abertos, quando o Dono confirma e desliga, então 204; não resta linha em `account_two_factor`, `account_backup_code` nem `account_session`; o bilhete responde `TWO_FACTOR_TICKET_INVALID`, o link de senha 410 e as sessões 401.
- CA2 (R6): dado o CA1, então a senha antiga dá 401 `INVALID_CREDENTIALS`; "Esqueci minha senha" envia o link; a senha nova abre a sessão e toda rota fora da configuração dá 403 `TWO_FACTOR_SETUP_REQUIRED`; depois de `setup` e `enable`, a gestão abre. O segredo e os códigos antigos não servem.
- CA3 (R6): dado um Professor sem exigência, então ele entra com a senha nova, sem código, e pode ligar de novo.
- CA4 (R6): sai um e-mail `TWO_FACTOR_RESET` para o endereço da conta, com o link para "Esqueci minha senha", sem código secreto, motivo, documento nem nome de quem fez. Falha no envio não desfaz a operação.
- CA5 (R2): Suporte, Coordenador, Administrador, Professor, Aluno, Responsável e Dono desativado: 403 nas duas rotas, com token válido no caso do Suporte. Sem sessão 401; sem CSRF 403; Dono sem duas etapas `TWO_FACTOR_SETUP_REQUIRED`. Nada muda.
- CA6 (R3): sem `X-Reauth-Token`, com token de outra ação, de outra sessão, vencido ou já usado: 403 `REAUTH_REQUIRED` e nada muda. Senha ou código errado em `/auth/reauth` conta na trava (5 erros, 429).
- CA7 (R4): própria conta, conta `DEACTIVATED`, `INVITED` ou sem duas etapas ligadas (inclusive com configuração só pendente): 409 e **o token não é gasto**; id inexistente: 404. O Dono desliga a de outro Dono e a de um Suporte.
- CA8 (R1, R8): motivo fora da lista, "Outro" sem texto, documento fora da lista: 400 no campo. Texto com 9 ou mais dígitos em sequência, com ou sem separador: 400 em `reasonText`.
- CA9 (R7, R8): fica uma linha `account.two_factor_reset` sem organização (ator `PLATFORM_OWNER`, motivo, `documentKind`) e uma em cada academia com vínculo `ACTIVE`, sem motivo, documento nem IP. Nenhuma em academia com vínculo `ENDED` ou sem vínculo. A busca que acha a conta grava `account.looked_up`, só na plataforma e sem o e-mail.
- CA10 (R1): a busca devolve nome, e-mail, situação, duas etapas, papel na equipe e os vínculos ativos ou pendentes (academia e perfil), e nada mais: sem telefone, CPF nem dado de aluno. Sem diferença de maiúsculas; inexistente 404; e-mail mal formado 400.
- CA11 (R5): dado um convite pendente de outra academia para a conta, depois do desligamento, então aceitar com senha escolhida na hora dá 401: o convite continua pedindo a senha da conta.
- CA12 (R5): dado um login com a senha antiga em que o desligamento acontece durante a conferência da senha, então ele não abre sessão. (`@MockitoSpyBean PasswordEncoder` que dispara o desligamento dentro de `matches`.)
- CA13 (R5): dois pedidos simultâneos para a mesma conta: um 204 e um 409; uma linha na auditoria da plataforma e um e-mail.

Telas:

- CA14 (R9, falha hoje): o passo do código, nas duas formas (app e reserva) e nas três entradas (login, senha nova, convite), mostra a orientação com o e-mail do suporte em link `mailto`.
- CA15 (R1): o Dono vê "Recuperar Acesso de uma Conta" em Organizações; o Suporte não vê.
- CA16 (R1, R3): buscar, conferir, escolher motivo e documento, confirmar senha e código: a janela fecha com o aviso de sucesso. Buscando, não encontrada, conta que não pode, sem permissão, erro com "Tentar de Novo", 409 e token recusado têm cada um o seu texto.
- CA17: 360 px e axe nos dois temas; senha, código e token não vão para o armazenamento do navegador nem para o console.
- CA18 (R10): o mock responde como o contrato.

## 4. Plano técnico

### 4.1 Causa

`identity/TwoFactorService.disable` é o único caminho que apaga as duas etapas: exige sessão, senha e código, e recusa quem é obrigado. Nenhuma rota do painel toca nelas. Convidar de novo alguém da equipe (`platform/PlatformTeam.invite`) também não limpa: a conta reativada continua pedindo o código antigo.

### 4.2 Quem pode: o Dono, sem criar permissão

A equipe só tem papel (`OWNER` e `SUPPORT`, `platform_staff.role`); não há permissão por membro. `PlatformStaff.requireOwner` já é a barreira das ações fortes do painel. Usar essa.

| Opção | Efeito | Custo |
|---|---|---|
| **Só o Dono (escolhida)** | o Suporte atende e confere; o Dono desliga | nenhum |
| Dono e Suporte, como na transferência de coordenação | contraria "Suporte sem a permissão não consegue" | nenhum |
| Permissão nova por membro | o Dono libera alguns do Suporte | coluna, chave na tela Equipe, rota, auditoria e testes |

A troca futura é numa linha do servidor, mais a condição do botão.

### 4.3 A senha atual também deixa de valer

Desligar troca a senha por um valor aleatório que ninguém conhece (`encoder.encode(Codes.random())`), nunca por nulo: assim a conta continua sendo tratada como "já tem senha" em todos os fluxos, e a única volta é o link enviado ao e-mail da conta (RN-ACE-14). `password_changed_at` fica como está.

O e-mail de aviso não leva link de senha, só o endereço de "Esqueci minha senha": sem código no e-mail, sem prazo para vencer e sem reenvio.

Um login só abre sessão se a senha conferida ainda é a atual: `AuthService.open` confere, e `SessionService` confere de novo com a linha da conta travada, na mesma transação que grava a sessão. `login` passa o hash conferido; `reset` e `acceptInvite` passam nulo.

### 4.4 Servidor

**Migração `V143__two_factor_reset.sql`**, sem tabela, coluna, RLS nem correção de dados:
- `reauth_token`: recriar o `check` de `action` com `RESET_TWO_FACTOR` (hoje `reauth_token_action_check`, nome automático da V11; confirmar no banco);
- `email_message_template_check`: a lista inteira: a da V131, os quatro modelos da V141 (#1183: `LESSON_CANCELED`, `CLASS_CHANGED`, `CLASS_CLOSED`, `TERM_PENDING`) e `TWO_FACTOR_RESET`.

**`identity/CriticalAction.java`**: `RESET_TWO_FACTOR` e o comentário ("six" deixa de valer).

**`identity/TwoFactorService.java`**: extrair os dois `delete` de `disable` para `public void erase(UUID accountId)`, usado por `disable` e pela rota nova. O segredo pendente está na mesma linha e sai junto.

**`identity/AuthService.java`**: só o 4.3.

**`reason/Reasons.java`**: contexto `RESET_TWO_FACTOR("DEVICE_LOST", "DEVICE_REPLACED")` e os rótulos "Perdeu o celular ou foi roubado" e "Trocou de celular ou apagou o aplicativo". "Outro" já existe.

**`platform/PlatformAccountRecovery.java`** (novo) e **`PlatformAccountRecoveryController.java`** (`/api/v1/platform/accounts`):

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /lookup` | `{ email }` (no corpo, para o e-mail não ir ao endereço nem ao log) | 200 `{ accountId, name, email, status, twoFactor, staffRole, links: [{ organization, role, status }] }` |
| `POST /{id}/two-factor/reset` | `{ reason, reasonText, documentKind }` e `X-Reauth-Token` | 204 |

`lookup`: `requireOwner`; formato do e-mail (a regra de `PlatformTeam.EMAIL`); conta por `lower(email)`; vínculos `ACTIVE` e `PENDING` dentro de `accountTx.forAccount(id)`: `account_link` e o nome da academia já são legíveis nesse escopo (políticas da V6 e `organization_of_account_any_link`, V63), sem função nova. Achou: `audit.record` de `account.looked_up` em `transactions.provision(null, …)`.

`reset`, nesta ordem:
1. `staff.requireOwner(who)`.
2. Validação: `Reasons.validate`; texto com `\d(?:[ ./-]?\d){8,}` dá 400 em `reasonText`; `documentKind` em `RG`, `CNH`, `PASSPORT`.
3. Leitura do alvo: inexistente 404; o próprio, situação diferente de `ACTIVE` ou `!twoFactor.enabled` 409.
4. `guard.consume(who, RESET_TWO_FACTOR, token)`: depois das recusas, para não gastar o token, e **fora** da transação do alvo. `AccountTransactions` recusa trocar de conta no meio de uma transação.
5. Uma transação, `accountTx.forAccount(id, () -> transactions.provision(null, () -> …))`:
   - cancelar os links abertos de `password_reset` (primeiro, a mesma ordem de `AuthService.reset`);
   - `update account set password_hash = :h where id = :id and status = 'ACTIVE'`: trava a linha e serializa pedidos simultâneos; zero linhas, 409;
   - `twoFactor.enabled(id)` de novo: falso, 409 e desfaz tudo;
   - `twoFactor.erase(id)`; `update login_ticket set used_at = :now … and used_at is null`; `sessions.endAll(id, null)` (os tokens de confirmação caem em cascata);
   - auditoria da plataforma: `AuditEntry.coded(staff.actor(who), "account.two_factor_reset", "account", id, null, null, Map.of("documentKind", …), motivo, ip)`.
6. Depois do commit: `email.send(endereço, TWO_FACTOR_RESET, baseUrl + "/esqueci-senha")`, que não lança por falha do provedor; e então `accountAudit.record(id, ator, null, "account.two_factor_reset")`, que já grava uma linha por academia com vínculo ativo. Não dá para fazer na mesma transação: `OrganizationTransactions` recusa trocar de organização nela. É o mesmo padrão de `AccountService.deactivate`.

O hash aleatório é calculado antes de abrir a transação. Não chamar `sessions.create`: o `SessionDoorTest` reprova.

**`mail/EmailTemplate.java`**: `TWO_FACTOR_RESET("mail.two-factor-reset", false, true, Kind.ALWAYS)`.
**`messages.properties`**:
- assunto: "As duas etapas da sua conta foram desligadas"
- texto: "O suporte do CTCore desligou a verificação em duas etapas da sua conta, a pedido de quem se identificou como você. Por segurança, a sua senha deixou de valer e os aparelhos conectados saíram. Para voltar a entrar, crie uma senha nova: {0}. Se não foi você quem pediu, crie a senha nova agora e escreva para o suporte."
- `mail.two-factor-reset.button=Criar Senha Nova`

Não há e-mail de suporte na configuração do servidor (só `VITE_SUPPORT_EMAIL`, no front). A tela "Esqueci minha senha" já mostra o endereço: por isso o texto diz "o suporte" sem endereço, e não se cria variável.

### 4.5 Limite de tentativas

Já resolvido pelo que existe: erro de senha ou código do Dono conta na trava do e-mail dele e do IP (RN-ACE-10); cada desligamento exige um token novo; um código não vale duas vezes. Sem limite novo. Do lado da pessoa valem os limites de "Esqueci minha senha".

### 4.6 Isolamento

As rotas ficam em `/api/v1/platform/`, sem organização no contexto (`OrganizationScopeFilter`), e `requireOwner` é a primeira linha. Conta da equipe não tem vínculo com academia (RN-PNL-10), então nenhuma sessão de academia passa. Nenhuma política muda: a escrita só alcança a conta do escopo aberto.

### 4.7 Contrato e mock

- `docs/openapi.yaml`: as duas rotas ao lado de `/platform/staff`; `PlatformAccountLookup`, `TwoFactorResetInput`; `RESET_TWO_FACTOR` em `ReauthRequest.action`.
- `mocks/platformAccounts.ts` (novo, no molde de `platformTeam.ts`): `duas@exemplo.com` pode; `ana@exemplo.com` sem duas etapas; uma conta desativada; a própria `plataforma@exemplo.com`; outra, 404. Em `handlers.ts`, só o bloco de registro logo depois do de `/platform/staff`; o token aceito é o `token-de-confirmacao` que `/auth/reauth` já devolve.

### 4.8 Telas

**`auth/TwoFactorStep.tsx`**: um parágrafo no fim do formulário, nas duas formas: "Sem o celular e sem os códigos de reserva? Escreva para {{email}}, de preferência pelo e-mail desta conta. O suporte confirma a sua identidade antes de desligar as duas etapas." O endereço é o de `platformContact()`, com `mailto`. Não prometer prazo nem pedir documento ali.

**`platform/PlatformOrganizationsPage.tsx`**: botão no `PageHeader`, só para o Dono. Sem item de menu e sem rota nova: o menu mudaria a moldura e as referências de todas as telas do painel, e é em Organizações que se atende uma academia.

**`platform/PlatformAccountRecoveryDialog.tsx`** (novo; `Modal`, `Field`, `Input`, `Select`, `ReasonSelect`, `SummaryBox`, `Banner`, `ReauthDialog`; nenhum componente base novo):
1. **Buscar**: "E-mail da Conta" e "Buscar". Não encontrada: "Nenhuma conta usa este e-mail." no campo.
2. **Conferir**: nome, e-mail e vínculos ("Coordenador · Team Rocha"). Se não pode, o motivo e "Buscar Outra": "Esta conta não usa as duas etapas.", "Esta conta está desativada.", "Esta é a sua conta. Peça a outro Dono da plataforma." (o painel não tem Minha conta, `UserMenu noAccount`, então não prometer "Trocar de aparelho") Se pode: motivo; "Documento Conferido" (RG, CNH, Passaporte) com a dica "Confira o nome no documento e os dados da academia. Não anote o número nem guarde a imagem."; e o aviso "As duas etapas e a senha deixam de valer, e a pessoa sai de todos os aparelhos. Ela recebe um e-mail para criar a senha nova."
3. **Confirmar**: `ReauthDialog` com `RESET_TWO_FACTOR`, no lugar da janela, nunca por cima (como `PaymentAccountsTab`). Cancelar volta ao passo 2 com o que foi preenchido.
4. **Fim**: "Duas etapas desligadas. {{nome}} recebeu um e-mail para criar a senha nova."

409 refaz a busca; `REAUTH_REQUIRED` volta ao passo 2 com "A confirmação venceu. Confirme de novo."; 403 mostra `ForbiddenState`; o resto, `ActionError` com "Tentar de Novo".

A conta da própria equipe segue o mesmo caminho. A tela Equipe não muda.

`ReauthDialog.tsx` (tipo), `features/reasons/reasons.ts` (o mock lê dele) e `pt-BR.json`: ação, motivos, textos e os rótulos de auditoria `account_two_factor_reset` ("Duas Etapas Desligadas pelo Suporte") e `account_looked_up` ("Conta Consultada pelo Suporte").

**Telas que este item pode mudar:** Organizações da plataforma e o passo do código. Referências a regerar: `plataforma-organizacoes`, `login-duas-etapas`, `login-codigo-reserva`, `redefinir-senha-duas-etapas`, `convite-duas-etapas`. Caso novo: `plataforma-recuperar-acesso` (passo 2 preenchido).

### 4.9 Especificação (antes do código)

- **RN-ACE-18.** Hoje: "Sem o celular e sem códigos, abre chamado; o suporte confirma a identidade (documento e dados da organização) antes de desativar." Novo: "Sem o celular e sem códigos, abre chamado ou, enquanto não entra, escreve para o suporte da plataforma (RN-SUP-03); o suporte confirma a identidade (documento e dados da organização) e o Dono da plataforma desliga as duas etapas (RF-PNL-14). Desligar apaga o segredo e os códigos de reserva, encerra as sessões e faz a senha atual deixar de valer: a pessoa recebe um e-mail, cria a senha nova pelo link (RN-ACE-14) e, se for obrigada (RN-ACE-17, RN-ACE-24), configura de novo antes de entrar."
- **RN-ACE-09**, no fim: "O suporte pode fazer a senha deixar de valer (RN-ACE-18), nunca escolher ou ver a nova."
- **RN-ACE-21**: incluir "desligar as duas etapas de outra conta pelo painel" na lista.
- **RF-ACE-01**: a tela do código diz o que fazer sem o celular e sem os códigos.
- **RN-PNL-01**, no fim: "Exceção: a busca da RF-PNL-14 mostra o nome da conta e, por vínculo, a academia e o perfil, só para o e-mail exato informado."
- **RF-PNL-14 (nova; livre).** "Recuperar acesso de uma conta (só o Dono): busca pelo e-mail exato e desliga as duas etapas, com motivo da lista (RNF-47), tipo do documento conferido e nova confirmação de senha e código (RN-ACE-21). O número e a imagem do documento não são guardados. Não vale para a própria conta, conta desativada nem conta sem duas etapas; vale para outro membro da equipe. A busca e o desligamento vão para a auditoria da plataforma; cada academia com vínculo ativo vê só que aconteceu."
- Tabela de papéis (`17`): Dono, "recuperar acesso de conta". **RNF-47**: incluir "desligar as duas etapas de uma conta".

### 4.10 Quem mais usa o que muda

| O que muda | Quem usa | Efeito |
|---|---|---|
| `disable` → `erase` | `TwoFactorController` | nenhum |
| `AuthService.open` | login, senha nova, convite | uma leitura a mais no login sem duas etapas |
| hash aleatório | `TwoFactorService.confirm`, `AuthService.change`, `InviteService.accept`, `firstPassword`, `PlatformTeam.invite`, `Signup` | todos seguem o ramo "conta com senha"; só o link de senha nova destrava |
| sem linha em `account_two_factor` | `setupRequired`, `platform_staff_rows`, sessão, Minha conta | aparece como pendente ou desligada, e a configuração do zero funciona (`setup` insere) |
| `CriticalAction` | `ReauthService` | aceita a ação nova de qualquer sessão, mas o token só serve na rota do Dono |

### 4.11 Testes que existem

Nenhum fixa o comportamento errado. Acompanham a mudança: `EmailRegistryIT` (percorre os modelos contra o `check` do banco; reprova sem a migração), `ReasonSelect.test.tsx` e as listas de rótulos de auditoria. `SessionDoorTest`, `TwoFactorDoorIT`, `TwoFactorGateIT`, `ReauthIT` e `PlatformActionsIsolationIT` ficam verdes sem mudar asserção. `PlatformOrganizationsPage.test.tsx` e `TwoFactorLogin.test.tsx` ganham casos.

### 4.12 Riscos

- O sistema exige motivo, tipo do documento e registro, mas a conferência da identidade é de quem atende.
- O único Dono da plataforma sem celular e sem códigos continua sem este caminho: vale manter dois Donos.
- Quem perdeu também o e-mail não é atendido: a troca de e-mail exige entrar (RN-ACE-15).
- Auditoria da plataforma ainda sem tela, como a da Equipe.

### 4.13 Cruzamentos

| Item | Onde | Cuidado |
|---|---|---|
| #1183 (avisos de aula) | migração; `EmailTemplate`; `messages.properties` | **o principal**: se criar modelo de e-mail, as duas migrações recriam a mesma lista, e a última apaga o modelo da outra. Quem entrar depois copia a lista completa |
| #1178 | `02-contas-e-acesso.md` (ela cria a RN-ACE-29), `openapi.yaml`, `handlers.ts`, `pt-BR.json`, `messages.properties`, `casos.ts` | trechos diferentes. O CA11 usa o convite, que ela não muda |
| #1194 | `handlers.ts`, `openapi.yaml`, `contratoConsultas.json`, `AGENTS.md` | o mock passa a conferir as consultas: minhas rotas não têm parâmetro de consulta; se ela entrar antes, rodar `contratoConsultas.test.ts` |
| #1180 | `openapi.yaml`, `handlers.ts` | trechos diferentes |
| #1179 (tela) | só `pt-BR.json`, se mexer | nada |

## 5. Tarefas

1. Especificação (4.9) e arquivo do item em `specs/itens/`.
2. **Etapa 1, servidor** (CA1 a CA13): testes primeiro; migração, `CriticalAction`, `erase`, `open`, `Reasons`, modelo de e-mail, serviço e controlador; contrato no mesmo commit (o `ContractRoutesTest` exige).
   Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=SessionDoorTest,OpenApiContractTest,ContractRoutesTest,AuditAreaTest -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=PlatformAccountRecoveryIT,TwoFactorDoorIT,TwoFactorGateIT,TwoFactorLoginIT,ReauthIT,PlatformTeamIT,EmailRegistryIT" -Djacoco.skip=true`
3. **Etapa 2, mock e telas** (CA14 a CA18): `PlatformAccountRecoveryDialog.test.tsx`, `platformAccounts.msw.test.ts`, casos em `TwoFactorLogin.test.tsx` e `PlatformOrganizationsPage.test.tsx`; e2e em `plataforma.spec.ts` e `duas-etapas.spec.ts`; caso visual novo.
   Prova: `npm run lint`, `npm run typecheck`, `npm run test:estrutura`, `npx vitest related <arquivos do item> --run` (sem `handlers.ts`, `pt-BR.json` nem `reasons.ts`), `npm run e2e:full -- plataforma.spec.ts duas-etapas.spec.ts`, e o visual só dos casos da 4.8.

Suítes pesadas sempre por `pesada.sh`.

## 6. Decisões

Marcadas com **(visível)** as que mudam o que a pessoa vê.

- **D1 (visível).** Só o Dono desliga; o Suporte confere e encaminha. Sem permissão nova (4.2). Consequência: sem Dono disponível, a pessoa espera.
- **D2 (visível).** A senha atual também deixa de valer; a volta passa pelo e-mail da conta (4.3). A issue pedia só "configura de novo no próximo login". Motivo: a volta passa a exigir também o e-mail da conta.
- **D3.** Hash aleatório em vez de conta sem senha (4.3).
- **D4 (visível).** O e-mail leva a "Esqueci minha senha", sem link com código.
- **D5 (visível).** Busca pelo e-mail exato, para qualquer conta, e não botão na ficha da academia: a ficha só lista Coordenador e Administradores, e Professor, Aluno e Responsável também podem ligar as duas etapas. Exige a exceção na RN-PNL-01.
- **D6 (visível).** Botão em Organizações, sem item de menu (4.8).
- **D7.** Motivo da lista mais "Outro" (RNF-47), não texto livre como em Suspender: deixa menos espaço para dado pessoal. O texto recusa sequência longa de dígitos.
- **D8.** Guarda só o tipo do documento: RG, CNH ou Passaporte. Sem número, imagem, validade ou "conferido por".
- **D9 (visível).** A academia vê na auditoria "Duas Etapas Desligadas pelo Suporte", sem motivo nem documento (RN-PNL-02). Sem e-mail ao Coordenador.
- **D10.** O Dono pode desligar a de outro membro da equipe, inclusive de outro Dono; nunca a própria.
- **D11.** A busca que acha uma conta é auditada na plataforma, porque mostra dado pessoal.
- **D12 (visível).** A tela do código manda escrever para o e-mail do suporte, o único canal antes do login que existe hoje (RN-SUP-01, RN-SUP-03). Quando a #144 entrar, nada muda ali.
- **D13 (construção).** A conferência da senha atual foi também para dentro da transação que grava a sessão (`SessionService.createAfterCode`), com a linha da conta travada. O plano previa só a leitura em `open`, que deixava um intervalo entre a leitura e a gravação.

## Construção

Regra em vigor desde 27/12/2026 (pedido do dono): os testes são escritos no item e rodam juntos no PR da branch do épico para a `dev`. As execuções abaixo são de antes dela.

Executado, sempre sobre a árvore de trabalho a partir do commit `f3dccbe3`:

- Testes novos no código anterior: `PlatformAccountRecoveryIT`, 13 casos, 12 falharam (a ação de confirmação e a rota não existiam); passou só o que confere os valores aceitos pelo banco. No front, 35 casos em 4 arquivos, 16 falharam (botão, orientação na tela do código e rótulos de auditoria ausentes); os casos do mock passaram porque mock e contrato já estavam no lugar.
- Com o servidor pronto, uma rodada parou nos testes rápidos: `SessionDoorTest` 2, `ReasonsTest` 24, `ContractRoutesTest` 3 e `AuditAreaTest` 2, sem falha; `OpenApiContractTest` 1 falha em 4 (descrição sem aspas no YAML), corrigida e **não executada de novo**. `SessionService` e `AuthService` mudaram depois dessa rodada (D13), então `SessionDoorTest` também precisa rodar de novo.
- `test-compile`, `lint`, `typecheck`, `numeracao.sh` e gitleaks: sem erro, antes dos commits e de novo com a branch do épico trazida (#1172, #1180, #1184 e #1194). `contratoConsultas.json` (#1194) não muda: só cobre leitura com parâmetro de consulta, e as duas rotas novas são POST sem consulta. O teste que o confere fica para o PR final.
- A lista da V143 foi comparada por script com a da V141 da #1183, ainda não mesclada: são os mesmos modelos mais `TWO_FACTOR_RESET`.

Não executado; roda no PR final:

| Critério | Prova escrita |
|---|---|
| CA1, CA2 | `PlatformAccountRecoveryIT.coordinatorComesBack` |
| CA3 | `PlatformAccountRecoveryIT.optionalAccount` |
| CA4 | `PlatformAccountRecoveryIT.notice` |
| CA5 | `PlatformAccountRecoveryIT.onlyTheOwner` |
| CA6 | `PlatformAccountRecoveryIT.needsReauth` |
| CA7 | `PlatformAccountRecoveryIT.targets` |
| CA8 | `PlatformAccountRecoveryIT.validation` |
| CA9 | `PlatformAccountRecoveryIT.audit` |
| CA10 | `PlatformAccountRecoveryIT.lookupShowsTheMinimum` |
| CA11 | `PlatformAccountRecoveryIT.openInviteStillAsksForThePassword` |
| CA12 | `PlatformAccountRecoveryIT.loginInFlight` |
| CA13 | `PlatformAccountRecoveryIT.twoAtOnce` |
| V143 aceita todo modelo de e-mail e toda ação crítica | `PlatformAccountRecoveryIT.databaseAcceptsEveryValue`, `EmailRegistryIT` |
| CA14 | `TwoFactorLogin.test.tsx`, `duas-etapas.spec.ts` |
| CA15, CA16, CA17 | `PlatformAccountRecoveryDialog.test.tsx`, `plataforma.spec.ts` |
| CA18 | `platformAccounts.msw.test.ts`, `OpenApiContractTest`, `ContractRoutesTest` |

A V143 ainda não rodou em banco nenhum. Também ficam para o PR final as classes vizinhas (`TwoFactorDoorIT`, `TwoFactorGateIT`, `TwoFactorLoginIT`, `ReauthIT`, `PlatformTeamIT`, `InviteIT`) e `test:estrutura`.

Sem teste: a parte do CA4 que diz que a falha no envio do e-mail não desfaz o desligamento. O envio acontece depois da gravação, e o `EmailService` guarda a mensagem para nova tentativa.

### A gerar no PR final

Referências visuais que mudam: `plataforma-organizacoes`, `login-duas-etapas`, `login-codigo-reserva`, `redefinir-senha-duas-etapas`, `convite-duas-etapas`. Caso novo: `plataforma-recuperar-acesso`. As demais telas do painel não podem mudar.
