# 1198 — Correções pequenas no servidor: contas a pagar, graduação, planos e importação

Origem: issue #1198 (épico #1170). Branch: `item/1198-correcoes-servidor`. Sem migração.
Tempos: especificar não medido · construir não medido · verificar — · entregar —

Caminhos curtos (`identity/…`) são de `backend/src/main/java/br/com/ctcore/`. Linhas citadas são as da base em que o plano foi feito (`987db6b0`).

## 1. Objetivo

Uma gravação nunca é recusada porque outra leitura andou ao mesmo tempo. A sessão de gestão parada vence em 12 horas mesmo com a aba aberta. E sete acertos pequenos passam a seguir a regra escrita.

Fora do escopo: o login por cima da tela (#1192); o leitor da importação (#153); "Em atraso" mostrar "Bloqueada" ou "Bloqueia em N dias" para modalidade encerrada (ver Riscos); prazo máximo de sessão em uso (a regra não prevê).

## 2. Requisitos e critérios

| | Requisito | Critérios (os marcados com ✗ falham hoje) |
| --- | --- | --- |
| R1 | Leitura não troca o token | CA1 ✗: dada uma sessão, quando faz 3 leituras com o mesmo `XSRF-TOKEN`, então nenhuma resposta traz `Set-Cookie: XSRF-TOKEN`, e a gravação com o token do começo dá 2xx |
| R2 | A proteção continua | CA2: gravação com sessão sem `X-XSRF-TOKEN`, com valor errado, ou sem o cookie: 403 e nada muda. CA3 ✗: o login (e os outros 3 caminhos que abrem sessão) responde com token novo, diferente do enviado; o antigo com o cookie novo dá 403. CA4 ✗: sair responde com token novo e não vazio, e entrar de novo com ele funciona. CA5: trocar de vínculo e trocar a senha mantêm o token. O bilhete das duas etapas ainda não troca nada |
| R3 | Consulta automática não é uso | CA6 ✗: sessão de gestão com `GET /notifications/unread-count` a cada hora: na 11ª dá 200, depois de 12h dá 401. CA7: com um uso de verdade na 11ª hora, vale mais 12h a partir dele. CA8 ✗: `last_used_at` e `expires_at` não mudam nas 4 rotas da lista e mudam em `/notifications`, `/portal/payments/options` e `/auth/session`. CA9: portal, o mesmo com 30 dias e `/portal/shell` |
| R4 | Editar conta recorrente mantém o dia | CA10 ✗: 31/01 → 28/02; editar só a observação de fevereiro; março nasce em 31/03. CA11: mudar o vencimento para outro dia muda as seguintes |
| R5 | Modelo só com o que o sistema aceita | CA12 ✗: alunos sem "Dia de vencimento"; turmas e planos sem "Nome"; turmas com "Variação" e planos com "Faixa etária" |
| R6 | Nível de 2 a 40 letras | CA13 ✗: "X" dá 400 em `levels[1].name`, na organização e no catálogo; "XY" passa. A tela mostra o erro antes de enviar |
| R7 | Plano de modalidade desativada sai da lista | CA14 ✗: desativada, `GET /plans` e o total não trazem o plano; em outra organização nada muda; reativada, volta igual |
| R8 | CSV só com CR | CA15 ✗: `Nome;CPF\rA;1\rB;2\r` conta 2 linhas; `\r\n` conta igual a hoje; quebra entre aspas não conta |
| R9 | Aviso de bloqueio só para quem pode ser bloqueado | CA16 ✗: modalidade encerrada, bloqueada por atraso ou pela gestão: sem e-mail e sem SMS `BLOCK_WARNING`, e fora de "bloqueios nos próximos 5 dias"; os lembretes comuns continuam |
| R10 | Parcela de avulsa não segura a volta | CA17 ✗: com parcela de avulsa vencida, pagar a mensalidade reativa, também depois de renegociar a parcela. CA18: parcela de taxa de matrícula, sozinha ou junto com avulsa, segura. CA19 ✗: pagar só uma parcela de avulsa vencida não reativa a bloqueada pela gestão |

## 3. Etapa 1 — token e sessão

### 3.1 Causa do token (confirmada na fonte)

Lido no `spring-security-config` e no `spring-security-web` 6.5.11:

1. `sessionCreationPolicy(STATELESS)` (`config/SecurityConfig.java:43`) entra em `propertiesThatRequireImplicitAuthentication`, e por isso o `SessionManagementConfigurer` instala o `SessionManagementFilter` (que não existiria por padrão no 6).
2. Em STATELESS, `init` dá a esse filtro um `NullSecurityContextRepository`: `containsContext` é sempre falso.
3. O filtro vem depois do `SessionAuthenticationFilter`. Com a pessoa autenticada e sem contexto guardado, chama `sessionAuthenticationStrategy.onAuthentication` ("authenticated during the current request") **em toda requisição**.
4. O `CsrfConfigurer.configure` põe nessa estratégia a `CsrfAuthenticationStrategy`: se a requisição trouxe o cookie, apaga o token e pede outro; o `SpaCsrfTokenRequestHandler` o carrega na hora e o cookie novo sai na resposta.

A corrida: `lib/api.ts` lê o cookie A e monta o cabeçalho; a resposta de uma leitura troca o cookie para B; o navegador envia cabeçalho A com cookie B; o `CsrfFilter` compara os dois e dá 403. Não atinge quem não tem sessão, nem webhook e simulador.

### 3.2 Correção

`config/SecurityConfig.java`:
- `@Bean CsrfTokenRepository csrfTokenRepository()` com o `CookieCsrfTokenRepository.withHttpOnlyFalse()` de hoje, recebido no `filterChain`;
- no `.csrf(...)`: `.sessionAuthenticationStrategy((authentication, request, response) -> {})`, com o comentário do porquê. É a API pública do `CsrfConfigurer` para isso.

`identity/AuthController.java`: a troca passa para onde a sessão nasce e morre. Recebe o `CsrfTokenRepository` e ganha `renewCsrf(request, response)`: `csrf.saveToken(csrf.generateToken(request), request, response)`. Chamam: `started(...)` (o único lugar que entrega o cookie de sessão, garantido pelo `SessionDoorTest`; cobre login, duas etapas, convite e senha nova) e `logout`. As rotas passam a receber `HttpServletResponse`.

| Momento | Token |
| --- | --- |
| Primeira visita | nasce na primeira resposta, como hoje |
| Leitura e gravação | o mesmo |
| Login, código, convite, senha nova | **novo**: um token plantado antes do login não serve depois |
| Troca de vínculo, troca de senha | o mesmo: mesma conta, mesma sessão. Trocar aqui traria a corrida de volta |
| Sair | **novo**, não apagado: a tela de entrada não faz leitura depois do logout, e sem cookie o login seguinte daria 403 |
| Sessão vencida ou encerrada por outro aparelho | o mesmo até o próximo login, que troca |

Por que não enfraquece: a defesa é a comparação entre cookie e cabeçalho no `CsrfFilter`, que não muda. O token nunca foi guardado no servidor nem preso à sessão. O que sai é só a renovação a cada pedido.

Descartadas: `requireExplicitAuthenticationStrategy(true)` lança `IllegalStateException` junto com `sessionCreationPolicy`; tirar o STATELESS traz `HttpSession` e `JSESSIONID`; repetir o 403 no navegador esconde o defeito e pode repetir gravação.

Outras cadeias de filtro: só existe esta em `src/main`. Webhook e simulador ficam nela, fora do CSRF, como hoje. A segunda cadeia é a de teste (`SessionCookieCsrfTest.OpenLogin`), com CSRF desligado.

### 3.3 Sessão sem uso (RN-ACE-19)

Causa: `SessionService.authenticate` renova em qualquer pedido, e o sino, a moldura do portal e a volta do pagamento perguntam sozinhos.

Solução: **o servidor decide pela rota**, sem cabeçalho nem parâmetro. Em `SessionService`, a lista fechada das rotas que as telas consultam por relógio; `GET` numa delas autentica igual e não grava `last_used_at` nem `expires_at`:

| Rota | Quem consulta |
| --- | --- |
| `/api/v1/notifications/unread-count` | sino, 60 s |
| `/api/v1/portal/shell` | moldura do portal, 60 s |
| `/api/v1/subscription/payments/{id}` | volta do pagamento da assinatura, 5 s |
| `/api/v1/portal/payments/{id}`, menos `/options` | volta do pagamento no portal, 5 s |

As duas últimas não estavam no achado, mas com boleto a vencer consultam sem fim. Comparar com o caminho já decodificado (`UrlPathHelper.getPathWithinApplication`), não com `getRequestURI`, para `%75nread-count` não escapar da lista.

- **Não dá para burlar pelo cliente:** não há marca para omitir, e página antiga em cache também obedece. Quem tem o cookie ainda pode chamar outra rota de propósito; isso é uso, e só um prazo máximo de sessão impediria.
- **Quem está usando não perde:** abrir tela, buscar, filtrar, gravar e recarregar passam por outras rotas. A gravação continua no máximo uma vez por minuto.
- Efeito bom: o "último uso" em Minha conta › Segurança passa a ser o uso de verdade.
- Descartado: cabeçalho "automático" enviado pela tela. Bastaria omiti-lo, e toda consulta nova esquecida renovaria.

Trava para o futuro: `frontend/src/test/consultaAutomatica.test.ts` lista os arquivos com `setInterval` ou `refetchInterval` (hoje `useNotifications.ts`, `usePortalShell.ts`, `usePaymentReturn.ts`, `useSignup.ts`; o último é público, sem sessão) e reprova arquivo novo, dizendo para pôr a rota na lista do servidor.

**Com a #1192:** nenhum arquivo de código em comum (não toco em `lib/api.ts`, `RequireSession` nem `SessionProvider`).
- A conferência dela na volta à aba usa `GET /auth/session`, que **conta como uso**: só acontece quando a pessoa volta. Passadas 12h, dá 401 e o login por cima aparece.
- Com a pessoa longe, a própria consulta do sino recebe o 401 e abre o login por cima em até 1 minuto, com a tela preservada atrás.
- O login por cima troca o token; a `PUT /auth/session/link` que vem em seguida lê o cookie de novo.
- Conflito certo e só de texto: a linha da RN-ACE-19. Ficam as duas frases.
- A #1192 entrou antes, então a sessão que agora vence de verdade não perde o formulário.

### 3.4 Fumaça

- `fluxos.fumaca.ts:85-98`: sai a `excecao("#1198")`; o teste fica com a conferência direta (3 leituras, `expect(await token()).toBe(antes)`). O import de `excecao` continua, pela #1191.
- `vigia.ts`: saem `tokenTrocado`, o comentário e o `type Response`; `if (recusa) achados.push(...)`.

### 3.5 Testes

- Novo `identity/CsrfTokenIT` (de `AuthBase`): CA1 a CA5, **sem** o `csrf()` do spring-security-test, que troca o repositório e esconde o defeito. Montar o pedido com os cookies à mão.
- `SessionCookieCsrfTest`: leitura autenticada com cookie não devolve outro.
- Novo `identity/SessionUseIT`: CA6 a CA9, com o relógio de `AuthBase`.
- **Quebram:** `AuthRoutesIT:53` e `:84` leem o primeiro `Set-Cookie`, que passa a ser o do token: procurar o de `SESSION` em `getHeaders`. `TwoFactorDoorIT:105` deve olhar todos, senão deixa de provar.

## 4. Etapa 2 — contas a pagar, graduação, planos, importação

**R4** · `payable/PayableWrite.java:131`: grava sempre o dia da data enviada. Trocar por `due_day = case when due_on = :due then due_day else :day end` (o `due_on` da direita é o valor antigo). A remuneração do professor não muda: o dia dela vem do cadastro. Testes: `PayableGenerationJobIT` (CA10) e `PayableWriteIT` (CA11; a linha 164 continua valendo).

**R5** · `imports/ImportType.java:7-13`: sai "Dia de vencimento" (é da unidade, RN-COB-01) e "Nome" de turmas e planos (gerados, RN-TUR-01 e RN-PLA-07). Entram "Variação" em turmas e "Faixa etária" em planos, que fazem parte do nome gerado: sem elas, duas turmas ou dois planos diferentes ficariam iguais (D5). `Spreadsheets.java:25`: 23 vira 22 colunas. Testes: colunas exatas por tipo em `SpreadsheetsTest`. A #153 usa a mesma lista: a coordenação avisa lá.

**R6** · `graduation/Graduation.java:154` (`checkLevels`, usada também por `PlatformCatalog:103`): mínimo 2 e "de 2 a 40 caracteres". Junto: `GraduationDialog.tsx:138`, `PlatformGraduationDialog.tsx:44`, `pt-BR.json:3003`, `mocks/handlers.ts:4134`, `mocks/platformCatalog.ts:67`; no OpenAPI, a linha 1943 e o `minLength` de `CatalogLevel` (o de `GraduationLevel`, que também é resposta, fica em 1 por causa de nível antigo). O `check` do banco (V20) fica: nível antigo de 1 letra continua aparecendo e é corrigido na próxima gravação. Testes: `GraduationIT` (os casos com `level("A")`, linhas 197-203, passam a usar um nome de 2 letras, para não acusar também o nome), `PlatformCatalogIT`, `GraduationDialog.test.tsx:264` (quebra, muda o texto).

**R7** · `plan/Plans.java`: `list` e `counts` ganham `not exists (select 1 from organization_modality om where om.organization_id = p.organization_id and om.modality_id = p.modality_id and not om.active)`; em `counts`, `from plan p`. É "não desativada", e não "ativa", porque desativar sempre deixa a linha com `active = false`, e os testes criam plano sem essa linha. `GET /plans/{id}` não muda. Matrícula e portal não são afetados: não se desativa modalidade com aluno. Mock: um conjunto das desativadas na sessão (o `activeModalities` começa vazio e esvaziaria a lista). OpenAPI: uma frase em `/plans` e em `/plans/summary`. Teste: `PlanListIT`, com outra organização.

**R8** · `imports/Spreadsheets.java:106`: `(c == '\n' || c == '\r') && !quoted`. No `\r\n`, o `\n` encontra a linha vazia e não conta de novo. Teste: `SpreadsheetsTest`.

## 5. Etapa 3 — o que conta para o bloqueio

**R9** · `ReminderJob.candidates` (consulta do aviso) e `Charges.blockingSoon()` não olham a modalidade; o `OverdueBlockJob` olha. Nova `Charges.MODALITY_ACTIVE`: `exists (select 1 from enrollment_modality bm where bm.organization_id = c.organization_id and bm.id = c.enrollment_modality_id and bm.status = 'ACTIVE')`, usada nos dois. `blockingSoon()` alimenta o número do Início e o filtro `BLOCKING_SOON`, que continuam iguais entre si. **Não** pôr em `blocking()` nem em `daysToBlock`: a tela Em atraso usa o 0 para "Bloqueada" e "Renegociar". Encerramento pedido continua `ACTIVE` e recebe o aviso. Testes: `BlockWarningIT`, `OverdueChargesIT`.

**R10** · `Reactivation.PENDING` e `WAS_OVERDUE` só reconhecem `ONE_OFF`. O achado sugeria `BLOCKING_TYPE`, mas ela também deixaria de fora a taxa de matrícula, que a RN-INA-05 manda segurar. Nova `Charges.oneOff()`: a cobrança é `ONE_OFF`, ou é `INSTALLMENT` sem modalidade cujas cobranças de origem são todas avulsas; as duas consultas trocam `c.type <> 'ONE_OFF'` por `not` dela.

As origens de uma parcela são as `RENEGOTIATED` com o mesmo `renegotiation_id` da cobrança de `origin_charge_id`. Não usar o `renegotiation_id` da própria parcela: renegociá-la de novo o sobrescreve (`ChargeActions:138`). Por isso a consulta sobe em `with recursive`, a partir de `origin_charge_id`, enquanto a origem for `INSTALLMENT`; é avulsa se nenhuma origem tiver outro tipo. Avulsa e taxa podem estar na mesma renegociação (as duas sem modalidade): aí segura. O índice `charge_by_renegotiation` (V40) atende.
Testes: `ReactivationIT` (CA17 a CA19), criando as parcelas pela rota de renegociar.

## 6. Especificação (muda primeiro)

- **RN-ACE-19**, no fim: "Consulta que a tela faz sozinha (contador do sino, moldura do portal, espera do pagamento) não conta como uso; abrir tela, buscar, gravar e voltar à aba contam. (Issue 1198.)"
- **RN-CPG-03**, no fim: "O dia do vencimento é o da primeira conta, ajustado ao último dia nos meses curtos; editar a conta sem mudar o vencimento não muda o dia das seguintes."
- **RN-MOD-03**: "O plano de modalidade desativada some da lista de Planos e volta como estava se ela for reativada."
- **RN-INA-03**: "Só recebe o aviso, e só entra na lista, a modalidade ativa."
- **RN-INA-05**: "(avulsas não contam)" vira "(avulsas e as parcelas de renegociação só delas não contam)"; "taxa de matrícula vencida" vira "taxa de matrícula vencida, ou parcela dela,".
- **19, tabela "Tipos"**: as colunas de R5, com a nota: "Turma e plano são indicados pelo nome que o sistema gera; o dia de vencimento é o da unidade."
- RN-GRA-01 já diz de 2 a 40. OpenAPI, `csrfHeader`: "o token muda ao entrar e ao sair".

## 7. Tarefas

1. Especificação e contrato.
2. Etapa 1: testes, correção, fumaça. Commit.
3. Etapa 2. Commit.
4. Etapa 3. Commit.

Antes de cada commit: `mvnw test-compile`, `npm run lint`, `npm run typecheck` (pela trava), `numeracao.sh`, gitleaks. **Testes: escritos, não executados; rodam no PR final**, com a fumaça, que é a prova de verdade do R1. Referências visuais a gerar: nenhuma prevista.

## 8. Decisões (👁 = muda o que a pessoa vê)

- **D1.** Token novo só ao entrar e ao sair. Trocar também no vínculo não protege mais nada e traz a corrida de volta.
- **D2 👁.** Consulta automática reconhecida pela rota, no servidor. Com a aba aberta e ninguém usando, a gestão sai em 12 horas; o portal, em 30 dias.
- **D3 👁.** Esperar o pagamento também não é uso. Quem deixa a tela do boleto aberta de um dia para o outro entra de novo.
- **D4.** Voltar à aba é uso.
- **D5 👁.** Modelos: "Variação" e "Faixa etária" entram no lugar de "Nome".
- **D6 👁.** Plano de modalidade desativada some da lista, em vez de aparecer marcado: é o texto da RN-MOD-03.
- **D7 👁.** Modalidade já bloqueada ou encerrada sai também de "bloqueios nos próximos 5 dias": é a mesma causa do aviso.
- **D8 👁.** Parcela de taxa de matrícula continua segurando a volta; só a de avulsa deixa de segurar.
- **D9.** Sem corrigir contas recorrentes que já perderam o dia 31: a produção ainda não existe. No staging, basta editar o vencimento.
- 👁 também: nome de faixa com 1 letra é recusado; conta de dia 31 volta ao dia 31.

## 9. Cruzamentos e riscos

| Item | Onde | O que fazer |
| --- | --- | --- |
| #1192 | linha da RN-ACE-19; `pt-BR.json` e `handlers.ts` em outros trechos | já entrou; as duas frases ficaram |
| #1176 (V143) | `SessionService` (ela muda `create`, eu `authenticate`); arquivo 02 em outras regras; OpenAPI | trechos separados |
| #1178 | `handlers.ts`, `pt-BR.json`, OpenAPI | trechos separados |
| #1183 (V141) | ainda sem commit: `pt-BR.json`, OpenAPI, `handlers.ts` prováveis | conferir ao juntar |
| #1185 | ela muda o "Precisa de atenção"; eu só a condição em `Charges` | sem arquivo em comum previsto |

- **Primeira visita com leituras em paralelo e sem cookie:** cada resposta cria um token e vale o último, como hoje. Só até a primeira resposta; não corrigido.
- **Duas abas:** entrar ou sair numa delas troca o cookie de todas; a outra o lê na hora de gravar. Uma gravação em voo nesse instante pode dar 403, sem gravar nada.
- **Rota nova consultada por relógio** e fora da lista volta a segurar a sessão: por isso o teste de trava.
- **Achado que fica registrado, sem corrigir:** Em atraso mostra "Bloqueia em N dias" ou "Bloqueada" para modalidade encerrada.
- Isolamento, permissão e auditoria: nada muda; as consultas novas filtram pela organização e nenhum valor em centavos é recalculado.

## 10. Limitações

- **Em atraso com modalidade encerrada:** a coluna de bloqueio continua mostrando "Bloqueada" ou "Bloqueia em N dias", porque a tela usa o 0 de `daysToBlock` para "Bloqueada" e para oferecer "Renegociar". Só registrado, como aprovado.
- Quem tem o cookie da sessão pode mantê-la viva chamando de propósito outra rota. Isso é uso; só um prazo máximo de sessão, que a regra não prevê, impediria.

## Construção

Feito como no plano, sobre a branch do épico já com #1176, #1178 e #1192; a #1183 e a #1191 entraram depois, sem conflito. Conferências pedidas na aprovação:

- **Portas que abrem sessão:** `account_session` só recebe linha em `SessionService.createAfterCode`; só o `AuthService` a chama, e o cookie só sai de `AuthController.started`. A volta de quem perdeu o celular (#1176) apaga as duas etapas e manda a pessoa pedir senha nova: ela entra por `/password-reset/{code}`, que passa por `started`. Nenhuma porta ficou de fora.
- **Login por cima (#1192):** `lib/api.ts` lê o cookie em cada gravação (`csrf()`), então a escolha do vínculo e o Salvar depois do login já levam o token novo. `peekSession` é leitura e não leva token.
- **Último acesso do vínculo (#1191):** é gravado dentro da renovação da sessão; a consulta automática, que não renova, também não conta como acesso. `SessionUseIT` confere.
- **Fumaça:** com a #1191 e esta, não sobra exceção; a função `excecao`, de `vigia.ts`, fica sem uso, para o próximo defeito conhecido.

| Tarefa | Prova escrita |
| --- | --- |
| Token (CA1 a CA5) | `CsrfTokenIT`, `SessionCookieCsrfTest.readsKeepToken`; `AuthRoutesIT` e `TwoFactorDoorIT` passam a olhar todos os `Set-Cookie`; fumaça com a conferência direta |
| Sessão (CA6 a CA9) | `SessionUseIT`; `consultaAutomatica.test.ts` reprova consulta nova por relógio |
| Contas a pagar (CA10, CA11) | `PayableGenerationJobIT.editKeepsTheDay` |
| Importação (CA12, CA15) | `SpreadsheetsTest.columns` e `carriageReturnOnly` |
| Nível (CA13) | `GraduationIT.validation`, `PlatformCatalogIT.levelsValidation`, `GraduationDialog.test.tsx` |
| Planos (CA14) | `PlanListIT.modalityTurnedOff`, `plans.msw.test.ts` |
| Aviso de bloqueio (CA16) | `BlockWarningIT.onlyActiveModality`, `OverdueChargesIT.blockingSoon` |
| Reativação (CA17 a CA19) | `ReactivationIT.installmentOfOneOff` e `managementAndInstallment` |

Acréscimo ao plano: na renegociação, a cobrança de origem entra na conta mesmo sem `renegotiation_id`, e parcela sem origem gravada segura a volta (na dúvida, vale a regra geral).

### Provas

Antes de cada commit passaram `mvnw test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh` e o gitleaks 8.30.1.

**Nenhum teste foi executado, nem antes nem depois do código; rodam no PR final:** as classes da tabela, `AuthRoutesIT`, `TwoFactorDoorIT`, `SessionDoorTest`, `PlanSummaryIT`, `PayableWriteIT`, `CoordinatorHomeIT`, `OpenApiContractTest`, os testes do front e a fumaça, que é a prova do token no servidor de verdade. As consultas SQL novas também só foram lidas; a recursiva, em `Charges.ONE_OFF`, é a que mais pede atenção.

### A gerar no PR final

Nenhuma referência visual prevista.
