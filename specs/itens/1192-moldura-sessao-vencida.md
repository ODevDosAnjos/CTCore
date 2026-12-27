# 1192 — Moldura: sessão vencida, contador de pedidos e busca global

Origem: issue #1192 (épico #1170). Branch: `item/1192-moldura-sessao-vencida`.
Tempos: especificar não medido · construir não medido · verificar — · entregar —

Caminhos do front são de `frontend/src/`.

## 1. Objetivo

Quando a sessão vence com a tela aberta, o login aparece **por cima da tela, em tela cheia**, com aviso. A tela continua montada atrás: endereço, filtros, aba, janela aberta e formulário ficam como estavam. A mesma pessoa entra e continua; outra pessoa começa do zero.

Fora do escopo:
- o prazo da sessão e as consultas de 60 s que a renovam (ver Riscos, "Achado");
- sessão substituída por outro aparelho (RN-ACE-23): continua indo a `/entrar` com o aviso de hoje;
- guardar rascunho no aparelho; recuperar duas etapas (#1176).

## 2. Requisitos

- R1: leitura com sessão vencida mostra o login com aviso e, depois dele, a mesma tela no mesmo endereço, já carregada.
- R2: gravação com sessão vencida mostra o mesmo login, sem perder o formulário, inclusive em janela e com as duas etapas. Nada é regravado sozinho.
- R3: só a mesma conta, no mesmo vínculo, continua. Em qualquer outro caso a tela é descartada, com o cache, e nada é enviado.
- R4: vários 401 juntos dão um login só. Só `UNAUTHENTICATED` conta.
- R5: ao voltar à aba, a sessão é conferida na hora.
- R6: um caminho só, para gestão, portal (Aluno, Responsável e Professor), painel e as telas com sessão fora das molduras.
- R7: o menu mostra os pedidos abertos com o servidor real.
- R8: na busca global, termo com letra não procura em CPF e telefone; a regra é a da lista de Alunos.

## 3. Critérios de aceite

- CA1 (falha hoje): dada a sessão vencida numa lista com filtros no endereço ou em `/conta?aba=seguranca`, quando a tela lê, então aparece "Sua Sessão Venceu" com o e-mail da pessoa; ao entrar, o endereço é idêntico e o conteúdo aparece sem "Tentar de Novo".
- CA2 (falha hoje): dado um formulário de página preenchido, quando salvar dá 401, então aparece o login; ao entrar, os campos estão preenchidos, a tela diz que nada foi salvo e **a gravação saiu uma vez só**; salvar de novo grava.
- CA3 (falha hoje): o mesmo com o formulário dentro de uma `Modal`, e com conta de duas etapas (senha, código, volta). Bilhete vencido volta à senha sem perder o formulário.
- CA4 (falha hoje): dada a conta com vários vínculos, quando ela entra de novo, então o vínculo de antes é escolhido sozinho e a página de escolha não aparece. Nenhuma leitura sai entre o login e essa escolha.
- CA5: dado o login por cima, quando a pessoa usa "Entrar com Outra Conta", então vai a `/entrar` sem `next`, o formulário e o cache somem e nada do que foi digitado é enviado.
- CA6: dado que em outra aba entrou outra conta, ou a mesma em outro vínculo, quando a pessoa volta à aba, então a tela é descartada e abre o Início da sessão atual. Se foi a mesma conta e vínculo, o login por cima fecha sozinho.
- CA7: dadas cinco leituras e uma gravação com 401 ao mesmo tempo, então há um login só; depois dele cada leitura pendente é feita uma vez. Uma resposta 401 atrasada, de pedido feito antes da entrada, não reabre o login.
- CA8: `INVALID_CREDENTIALS`, `INVALID_TWO_FACTOR_CODE` e `TWO_FACTOR_TICKET_INVALID` (login, reconfirmação, excluir conta) ficam no campo, como hoje. Páginas públicas e a primeira leitura da sessão não mostram o aviso. `SESSION_REPLACED` segue igual, mesmo com o login por cima.
- CA9 (falha hoje): dada a tela parada com a sessão vencida, quando a aba volta a ficar visível ou a janela recebe o foco, então o login aparece sem clique. Falha de rede nessa conferência não mostra nada.
- CA10 (falha hoje): "Sair" com a sessão já vencida vai a `/entrar`, sem pedir senha.
- CA11 (falha hoje): com o servidor real, o número ao lado de "Pedidos" é o total de abertos.
- CA12 (falha hoje): "turma 2", "kids 1" e "ana 0" não trazem quem só tem o algarismo no telefone ou no CPF, nem as cobranças dele. "123.456.789", "99999" e "+55 (11) 99999-0000" acham pessoa e cobrança. "12" não procura em telefone nem CPF.
- CA13: login por cima com axe sem violação nos dois temas, 360 px sem rolagem lateral, foco no campo Senha ao abrir e de volta à tela ao fechar.

## 4. Plano técnico

### Causa raiz

- `lib/api.ts:57`: só `SESSION_REPLACED` avisa alguém. `UNAUTHENTICATED` vira erro comum de cada tela.
- `features/auth/RequireSession.tsx:9-14`: qualquer estado diferente de `ready` desmonta a tela. Por isso a gravação não pode passar por `anon`.
- Cinco telas tratam 401 cada uma do seu jeito, com `refresh()`, que passa por "carregando" e **desmonta o formulário**: `account/ProfileTab.tsx:33`, `DeleteAccountDialog.tsx:56`, `PrivacyTab.tsx:31`, `ConfirmEmailPage.tsx:35`, `useAccount.ts:53-56`.
- `permissions/usePendingRequests.ts:6`: `size=1`; `api/page/PageRequest.java:11` aceita só 25, 50 e 100.
- `search/GlobalSearch.java:90-92`: extrai os dígitos de qualquer termo.

### Por que o login por cima em toda situação

A alternativa era ir a `/entrar?next=` na leitura e abrir uma janela só na gravação. Descartada: o sino e a moldura do portal **leem a cada 60 s**, e o assistente de matrícula lê entre as etapas. A leitura com 401 chegaria primeiro e jogaria fora o formulário. Adivinhar se há algo digitado falharia em algum campo. Com um caminho só, a leitura também cumpre o pedido da issue (login, aviso, volta ao mesmo endereço).

É tela cheia e opaca, e não janela: não fica janela sobre janela (RNF-59), a próxima pessoa não vê os dados da anterior, e a `AuthShell` e o `TwoFactorStep` são usados **sem mudança**.

### `lib/api.ts`

Estado do módulo: `onSessionExpired?: () => boolean`; `waiting?: Map<string, (again: boolean) => void>`, que só existe com o login por cima; `renewals = 0`.

- `setSessionExpiredHandler(fn)`, como os outros `set…Handler`.
- `expire()`: se não há `waiting` e o ouvinte devolve `true`, cria `waiting`. Devolve se há login por cima. Sem ouvinte (página pública), ou com o ouvinte devolvendo `false` (primeira leitura), devolve `false` e tudo segue como hoje.
- `endExpired(again)`: tira `waiting`, soma `renewals` se `again` e resolve os que esperavam.
- `read()`:
  1. no começo de cada volta, com `waiting`, espera **antes** de ir à rede; `false` lança `ApiError(401, "UNAUTHENTICATED")`;
  2. no `catch`, `UNAUTHENTICATED` com `renewals` mudado desde o envio, ou com `expire()` verdadeiro, repete a volta sem gastar tentativa.

  Leitura pode ser repetida; assim as telas ficam em "carregando" e completam sozinhas, inclusive as que não usam o cache.
- A espera guarda **uma leitura por caminho**: a mais nova resolve a anterior com `false`. Sem isso, a consulta de 60 s acumularia centenas de pedidos numa noite e soltaria todos na entrada. Quem perde a vez é consulta que o cache já trocou ou o sino, que ignora falha.
- `api()` em gravação: `UNAUTHENTICATED` com `renewals` igual ao do envio chama `expire()`; **sempre** lança o erro. Nunca repete.
- `reportClientError` não chama `expire()`.
- `peekSession()`: um `GET /auth/session` direto por `request()`, sem espera, sem nova tentativa e sem `setConnection` de falha. Ao acordar o computador a rede demora, e a tela de "sem internet" não pode aparecer por isso.

O item 1 é o que garante o CA4: `POST /auth/login` dispara `invalidateAll`, e sem a espera as leituras sairiam com a sessão ainda sem vínculo e voltariam 403 (o sino, por exemplo, sumiria até recarregar).

CSRF: `csrf()` lê o cookie a cada pedido, então a gravação refeita já usa o valor atual. Nada a mudar; um teste fixa isso.

### `features/auth/SessionProvider.tsx`

- `ready` ganha `expired?: true`. `state.status` continua `ready`, então nenhuma tela percebe.
- Novo no contexto: `expire()`, que marca `expired` e devolve `true` só se o estado é `ready` (com `useRef` do estado atual, porque quem chama está fora do React).
- `setState`: a chave de `linkRef` passa a ser `conta:vínculo`. Hoje é só o vínculo, e duas contas do painel (vínculo vazio) dividiriam o cache. Todo estado que não é `expired` nem `loading` chama `endExpired(mesma chave)`: cobre entrada, saída e sessão substituída num lugar só.

### `features/auth/RequireSession.tsx`

É o dono do comportamento, porque envolve as três molduras, o termo do portal, o assistente e a configuração das duas etapas, e não envolve página pública.
- Num efeito, registra `setSessionExpiredHandler(expire)` e remove ao desmontar.
- `visibilitychange` (visível) e `focus` da janela chamam `peekSession()`, com uma conferência por vez. 401 `UNAUTHENTICATED` aciona o `expire()` de `lib/api.ts`; 200 vai para `adopt`; o resto é ignorado.
- `adopt(next)`, usado pelo login por cima e pela conferência:
  1. mesma conta, vínculo de antes ainda na lista e `next.activeLinkId` vazio, só com `expired`: `PUT /auth/session/link` com o vínculo de antes e usa a resposta. 404 segue com a sessão sem vínculo; outra falha sobe para o login mostrar "Tentar de Novo";
  2. mudou a conta, ou havia vínculo e ele mudou: `navigate("/", { replace: true })` e `setSession(next)`;
  3. igual e sem `expired`: não faz nada (não redesenha a tela);
  4. igual e com `expired`: `setSession(next)`.
- `<Outlet key={account.id} />`: outra conta nunca herda componente montado.
- Com `expired`, desenha `<SessionExpired onSession={adopt} />` ao lado do `Outlet` (ou da `ChooseLinkPage`).

### `features/auth/SessionExpired.tsx` (novo, perto de 40 linhas)

`Dialog` do Radix (já usado em `Modal`, `UnitMenu` e `MobileMenu`), `fixed inset-0 z-50 overflow-auto bg-background`, sem Esc nem clique fora, título só para leitor de tela, com o login dentro. Precisa ser `Dialog`: com uma `Modal` aberta atrás, uma camada comum ficaria sem foco e sem clique. Guarda `document.activeElement` ao abrir e devolve o foco ao fechar, como a `Modal`. Não usar `Modal`: ela tem largura, borda e respiro próprios.

### `features/auth/LoginPage.tsx`

O corpo vira `LoginSteps({ resume })`, no mesmo arquivo e sem mover linhas; `LoginPage` só o chama sem `resume`. `resume = { email, onSession, onOther }` muda:
- título "Sua Sessão Venceu" e apoio "Entre de novo para continuar de onde parou.";
- e-mail fixo (`readOnly`), foco na senha;
- `setSession` vira `await resume.onSession(...)`, no envio e no `onDone` do código; falha cai no `ActionError` que já existe. No `onDone` o bilhete já foi gasto: a falha volta ao passo da senha com o erro;
- ignora `location.state`, não faz o desvio de `ready` e, no `onExpired` do código, não chama `refresh()` (desmontaria a tela);
- "Esqueci Minha Senha" e "Criar Nova Senha" abrem em outra aba (`target="_blank"`, `rel="noopener"`); ao voltar, a conferência do R5 fecha o login sozinha;
- botão `ghost` "Entrar com Outra Conta", com "O que você preencheu nesta tela será descartado.". `onOther`: `navigate("/entrar", { replace: true })` e `clear()`, na ordem do `useLogout`.

Trava, desafio invisível e duas etapas vêm junto, sem cópia.

### Demais arquivos do front

- `auth/useLogout.ts`: no `catch`, `UNAUTHENTICATED` segue o caminho do sucesso.
- As cinco telas de conta: sai o tratamento próprio de 401. Em `PrivacyTab` e `useAccount` a leitura espera sozinha; nas outras três o erro aparece como em qualquer gravação.
- `permissions/usePendingRequests.ts`: `size=25`, lendo `total`. **A branch da #1194 já faz exatamente isso** (D1 aprovada, sem exceção na fumaça). Se ela entrar antes, aqui não muda nada e o CA11 só é conferido; se não, repetir a mesma linha e o mesmo teste.
- `i18n/pt-BR.json`: `auth.expired.{title,subtitle,other,otherNote}`; `apiErrors.UNAUTHENTICATED`: "Sua sessão venceu e nada foi salvo. Entre de novo e repita a ação." e passos "Entre com seu e-mail e senha." e "Confira o que preencheu e salve de novo." (o `catalog.test.ts` exige 2 ou 3). `messages.properties:3` fica como está: vale também para quem nunca entrou.
- `mocks/handlers.ts`: rota `/platform/*` sem sessão responde 401, como o servidor; hoje várias dão 403 e o e2e do painel não provaria nada. Uma condição em `comSomenteLeitura`, perto do fim do arquivo.

### Servidor: busca

- `student/Students.java:231`: `contactDigits` passa de `private` a `public`. `GlobalSearch` já importa `Students`; não há classe nova.
- `search/GlobalSearch.java:90-92`: `String digits = Students.contactDigits(q)`; nulo vira `"-"`, como hoje. Nesse ponto `q` nunca é nulo (termo com menos de 2 letras já saiu).
- Muda junto: mínimo de 3 dígitos e retirada do 55 do país, iguais aos da lista. Usos: `studentPart`, `guardianPart`, `teacherPart` e cobranças, todos pelos mesmos dois parâmetros. `mocks/busca.ts` só busca por nome e não muda.

### Especificação (antes do código)

- **RN-ACE-19**, no fim: "Se a sessão vence com o sistema aberto, o login aparece por cima da tela, com o aviso e o e-mail da pessoa. Quem entra com a mesma conta volta à mesma tela, no mesmo vínculo, com o que tinha preenchido; o que não foi salvo só é enviado quando a pessoa salva de novo. Com outra conta ou outro vínculo, a tela é descartada. (Issue 1192.)"
- **RF-BUS-01**, depois de "e-mail ou telefone": "(CPF e telefone só quando o termo tem apenas números e pontuação, com 3 dígitos ou mais, como em RF-ALU-01)".
- `docs/design/README.md`, "Rotas e telas", item 7: "sessão vencida com a tela aberta, o login por cima, sem desmontar a tela".

### Telas que este item pode mudar

Só a nova (login por cima). A moldura não muda de aparência e **nenhuma referência existente deve mudar**: o mock já mostrava o contador. Caso novo `sessao-vencida`, com o `falha` que já existe: `{ nome: "sessao-vencida", rota: "/alunos", perfil: ana, falha: { path: "/students", status: 401, body: { code: "UNAUTHENTICATED" } } }`. As referências `entrar` e `login-*` precisam passar sem regerar.

### Testes que existem e mudam

- `PrivacyTab.test.tsx`, "401 relê a sessão": usa 401 sem código, que o servidor não manda. Passa a usar `UNAUTHENTICATED` e espera o login por cima.
- `AccountPage.test.tsx:548`, "401 na lista volta ao login": o título esperado passa a ser "Sua Sessão Venceu".
- `usePendingRequests.test.tsx`: só se a #1194 não tiver entrado.
- `SessionReplaced.test.tsx`, `LoginPage.test.tsx`, `TwoFactorLogin.test.tsx` e `GlobalSearchIT` (menor termo numérico lido: 5 dígitos) não devem mudar.

### Riscos

- **Achado, fora do escopo:** o sino e a moldura do portal consultam a cada 60 s, e toda consulta renova a sessão (`SessionService.authenticate`). Com o computador ligado e a aba aberta, "12 horas sem uso" (RN-ACE-19) não vence na gestão; vence com o computador suspenso ou a sessão encerrada por outro caminho. É de segurança e pede issue própria.
- **Duas janelas lado a lado:** a conferência depende de foco ou de aba visível. Se outra conta entra na segunda janela, clicar direto em Salvar na primeira corre com a conferência, e a gravação pode sair com a sessão nova. Já é assim hoje e o item reduz; fechar de vez exige o servidor conferir a conta esperada em cada pedido.
- **Confirmação de ação crítica:** o token guarda a sessão (`ReauthService`). Se ela vence entre confirmar e concluir, o servidor responde `REAUTH_REQUIRED` (`CriticalActionGuard`) e a pessoa confirma de novo.
- **Conta que passou a ser obrigada às duas etapas** (RN-ACE-24) enquanto estava fora: vai à configuração e perde o formulário. O servidor recusaria a gravação de qualquer modo.
- **Radix empilhado:** `Modal` aberta mais o login. A camada de cima deve segurar Esc e clique; o CA3 prova com teste e e2e.
- Isolamento e permissão não mudam: o servidor continua conferindo cada pedido.

### Cruzamentos

| Item | Onde | Cuidado |
| --- | --- | --- |
| #1194 | `usePendingRequests`, fim de `handlers.ts` | o contador já está na branch dela; conflito de uma linha em `handlers`. Trazer a branch do épico antes de construir e reconferir se sobrou exceção desta issue na fumaça |
| #1176 | `TwoFactorStep`, `handlers.ts`, `02-contas-e-acesso.md` | não toco no `TwoFactorStep`; o texto do suporte dela aparece também no login por cima |
| #1178 | `Students.java`, `pt-BR.json`, `handlers.ts`, `casos.ts` | em `Students.java`, aqui só a palavra `public` |
| #1183, #1184 | `pt-BR.json`; telas de aula e professor | nenhuma tela delas muda aqui. Tela nova não deve tratar 401 por conta própria |

## 5. Tarefas

Marcado só o que está provado. O código e os testes estão escritos, mas os testes não rodaram com o código novo (ver "Construção").

- [x] T1: especificação e design. Prova: leitura do diff.
- [ ] T2 (escritos; vermelho visto só em parte): testes antes, vistos falhar numa rodada só: `lib/api.test.ts` (CA2, CA7, CSRF, espera por caminho), `auth/SessionExpired.test.tsx` (CA1 a CA9, CA13), `LogoutButton.test.tsx` (CA10), `GlobalSearchIT` (CA12: aluno, responsável, professor e cobrança).
- [ ] T3 (código pronto; prova pendente), etapa 1 (R8). Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=GlobalSearchIT" -Djacoco.skip=true`.
- [ ] T4 (código pronto; `lint` e `typecheck` passaram; testes pendentes), etapa 2 (R1 a R7). Prova: `npm run lint`, `npm run typecheck`, `npm run test:estrutura` e `npx vitest run` dos testes de `features/auth`, `features/account`, `features/permissions`, `components/errors`, `lib` e `mocks/platform*` (sem `related`: `api.ts` puxaria a suíte inteira).
- [ ] T5 (escrito; não executado): `e2e/sessao-vencida.spec.ts`. A sessão cai com `fetch("/api/v1/auth/logout", { method: "POST" })` na página, como em `menu-permissoes.spec.ts`. Gestão: lista com filtro no endereço, e formulário em janela. Portal: aluno, da tela atual para a Agenda. Painel: cupom preenchido, com duas etapas. `varios@exemplo.com`: vínculo mantido. Um caso `@critical` por moldura. Rodar também `login`, `sessao-unica`, `duas-etapas` e `sair-da-conta`.
- [ ] T6 (caso escrito; imagem não gerada): visual, `sessao-vencida` gerado; `entrar` e `login-*` conferidos sem regerar.
- [ ] T7 (não executada): servidor real na máquina: apagar o cookie `SESSION` com a tela aberta, ler e gravar nas três molduras; conferir o contador de Pedidos contra o banco (CA11) e "turma 2" na busca.

## 6. Decisões

As marcadas com **(visível)** mudam o que a pessoa vê.

- D1 **(visível)**: na leitura e na gravação, o mesmo login por cima, em tela cheia; o endereço não passa por `/entrar`. Descartado: `/entrar?next=` na leitura (perde formulário) e janela pequena (deixa os dados à vista e empilha janelas). Como não há redirecionamento, não há como voltar para fora do sistema; `safeNext` continua valendo no login comum.
- D2 **(visível)**: o e-mail vem preenchido e fixo. Outra pessoa usa "Entrar com Outra Conta", que descarta a tela.
- D3 **(visível)**: a gravação não é repetida sozinha. O 401 do filtro indica que nada foi gravado, mas quem decide reenviar é a pessoa, depois de conferir.
- D4 **(visível)**: conta com vários vínculos volta ao mesmo vínculo, sem escolher de novo.
- D5 **(visível)**: outra conta ou outro vínculo em outra aba leva esta ao Início e descarta o que estava preenchido. É o que impede gravar em nome de outro.
- D6: a sessão é conferida a cada volta à aba ou à janela. Conta como uso, porque a pessoa voltou.
- D7 **(visível)**: na busca global, número com menos de 3 dígitos não procura em CPF e telefone, como na lista de Alunos.
- D8 **(visível)**: o número de Pedidos aparece pela primeira vez no sistema real, e soma as unidades que a pessoa alcança, não só a escolhida no topo. É o que o código já pedia.
- D9: os testes deste item não rodam agora; rodam uma vez, com os dos outros itens, no PR da branch do épico para a `dev` (pedido do dono, 27/12/2026).
- D10: no Vitest, o 401 do servidor simulado para quem não entrou nele sai com o código `NO_MOCK_LOGIN` (`setAnonymousCode` em `mocks/handlers.ts`, ligado só em `test/setup.ts`). Dezenas de testes trocam apenas `/auth/session`; o sino deles recebe 401, que antes era ignorado e agora abriria o login por cima da tela testada. No navegador nada muda. Teste que quer a sessão vencida responde `UNAUTHENTICATED` por conta própria. Achado por leitura, não por execução.

## Construção

Feito como no plano, com estes acréscimos, achados na releitura do código:

- Ao trocar de conta ou de vínculo, a tela é desmontada na hora, por uma chave no `Outlet`, e não só pela ida ao Início: o roteador navega numa transição, e o formulário antigo ainda aceitaria um Salvar no vínculo novo.
- `refresh()` não faz nada com o login por cima: a leitura da sessão esperaria pelo próprio login.
- Se a pessoa sai, ou outra aba traz a sessão, durante a volta ao vínculo, a resposta atrasada é ignorada.
- `lib/api.ts` não recebe `AbortSignal` das telas; só usa o próprio, do tempo máximo, criado depois da espera. A espera acaba com entrada, saída, sessão substituída, saída da área com sessão ou leitura mais nova do mesmo caminho com a mesma consulta.

### Provas

**Antes do código**, sobre `a3410618`: uma rodada de `vitest` nos seis arquivos de teste do front, interrompida antes do fim. Cinco arquivos terminaram, com 17 casos falhando, todos deste item: `api.test.ts` 13, `PrivacyTab` 1, `LogoutButton` 1, `usePendingRequests` 1 e `AccountPage` 1. `SessionExpired.test.tsx` não terminou e `GlobalSearchIT` não começou: nenhum dos dois foi visto falhar.

**Depois do código**: `test-compile`, `typecheck`, `lint` e `numeracao.sh` passaram; o gitleaks 8.30.1 não achou nada no que entra em cada commit. Nenhum teste rodou com o código novo.

**Junção com a branch do épico** (`987db6b0`, com #1194 e #1184): um conflito, no teste do contador, resolvido com a versão da #1194, que contém a daqui. O contador ficou igual nos dois lados e a fumaça não tem exceção desta issue. `test-compile`, `typecheck` e `lint` passaram de novo no resultado.

**Não executado; roda no PR final:**

- `lib/api.test.ts`, `auth/SessionExpired.test.tsx`, `auth/LogoutButton.test.tsx`, `account/PrivacyTab.test.tsx`, `account/AccountPage.test.tsx` e `permissions/usePendingRequests.test.tsx`;
- o resto do Vitest (a D10 mexe no preparo de todos) e os testes de estrutura;
- `GlobalSearchIT`;
- `e2e/sessao-vencida.spec.ts` e os e2e de login, sessão única, duas etapas e sair da conta;
- o teste visual;
- servidor real (T7): cookie de sessão apagado com a tela aberta nas três molduras, contador de Pedidos contra o banco e "turma 2" na busca.

### A gerar no PR final

- `sessao-vencida` (referência nova). Nenhuma referência existente deve mudar; `entrar` e `login-*` passam sem regerar.
