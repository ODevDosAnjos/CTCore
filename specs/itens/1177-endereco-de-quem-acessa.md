# 1177 — O endereço de quem acessa vem da hospedagem, nunca do que o visitante escreve

Origem: issue #1177 (épico #1170, achados INF-04, PLA-12 e ISO-01). Branch: `item/1177-endereco-de-quem-acessa`.
Tempos: especificar 46 · construir 10 · verificar 6 (regressão 4) · entregar 3

Tamanho: pequeno, um PR: um filtro novo, duas variáveis de ambiente, uma regra em `frontend/vercel.ts`, documentação e testes. Sem migração, contrato, mock nem tela.
Telas que este item pode mudar: nenhuma.
As linhas citadas são da `dev` em `e269cdf0`. Caminhos curtos (`identity/…`) ficam em `backend/src/main/java/br/com/ctcore/`.

**Precisa do dono, de preferência antes do merge (D4):** duas variáveis nos painéis. Sem elas nada quebra nem fica inseguro, mas o staging passa a contar todos os visitantes como um endereço só.

## 1. Objetivo

O servidor usa só o endereço informado pelos proxies de confiança, com a quantidade configurável por ambiente. Os limites por IP voltam a valer para cada visitante, e o IP gravado na auditoria, nos aceites e nas sessões é o de quem acessou.

Fora do escopo:
- o limite "ler e depois gravar" sem trava (R02-11a);
- agrupar endereços IPv6 por bloco (D6);
- IPs já gravados: a auditoria não se altera e não há produção;
- configurar a produção (#192). Este item deixa o código e o README prontos para ela.

## 2. Requisitos

- R1 (INF-04, PLA-12, ISO-01): o limite por IP conta o endereço informado pelo proxy de confiança. O que o visitante escreve não muda a conta em nenhum dos limites (lista em 4.4).
- R2: o IP gravado vem da mesma fonte e é sempre um IP, nunca um texto qualquer.
- R3: a quantidade de proxies é configurável por ambiente. Sem configuração, nenhum cabeçalho de endereço vale.
- R4: dois visitantes que entram pelo aplicativo não dividem o limite, mesmo com duas hospedagens na frente da API.
- R5: HTTPS obrigatório, HSTS, cookie `Secure` e redirecionamento ficam como hoje, e o caminho da requisição não depende de cabeçalho.
- R6: o README e a revisão da Sprint 02 dizem o que o sistema faz.

## 3. Critérios de aceite

"Falha hoje" quer dizer que o teste precisa falhar antes da correção. Os exemplos usam 3 proxies na hospedagem da API.

- CA1 (falha hoje): dadas 20 senhas erradas de quem chama a API direto, em e-mails diferentes e com outro endereço escrito no cabeçalho a cada vez, quando vem a 21ª, então a resposta é 429.
- CA2 (guarda, passa hoje): dados dois visitantes pelo aplicativo, quando um esgota as 20 falhas, então ele recebe 429 e o outro recebe 401. Impede que a correção junte todo mundo num endereço só.
- CA3 (falha hoje): dada a mesma situação do CA1, então `login_attempt.ip` guarda só o endereço de quem chamou; e, dada uma confirmação de senha errada, `audit_log.ip` também.
- CA4 (falha hoje): dadas 30 conferências de cupom na mesma hora com o cabeçalho trocado, quando vem a 31ª, então a resposta é 429.
- CA5 (falha hoje): dado o servidor sem `TRUSTED_PROXY_HOPS`, quando chega o cabeçalho, então conta o endereço da conexão. O mesmo vale quando o cabeçalho tem menos entradas que proxies ou a entrada não é um IP puro. Segredo ausente ou errado não reconhece o front. Quantidade negativa impede a subida.
- CA6: dada uma conta que ainda precisa configurar as duas etapas, ou uma organização suspensa, quando a requisição traz cabeçalhos de proxy, então a trava responde como sem eles.
- CA7 (não regressão): dado `X-Forwarded-Proto`, então HTTPS, HSTS, `XSRF-TOKEN` com `Secure` e o host do redirecionamento ficam como hoje.
- CA8 (falha hoje): dada a publicação do aplicativo, então `/api` leva o segredo pelo nome da variável, nunca pelo valor; rewrites e `noindex` não mudam; a publicação do site não ganha a regra.
- CA9: o README diz o que pôr em cada hospedagem, como medir e como conferir; `sprint-02.md` não afirma mais que o cabeçalho não é lido.

## 4. Plano técnico

### 4.1 Causa raiz

`backend/src/main/resources/application.yml:25` (`forward-headers-strategy: framework`) liga o filtro do Spring, que troca o endereço da conexão pelo **começo** do cabeçalho. As hospedagens acrescentam no **fim**. São 166 leituras de `request.getRemoteAddr()` em 49 controllers, e nenhuma classe lê o cabeçalho direto: a correção cabe num lugar só, antes dos controllers.

O navegador nunca fala direto com a API: `frontend/src/lib/api.ts:68` usa endereço relativo e `frontend/vercel.ts` repassa `/api` da Vercel para o Render. Mas a API também responde no endereço público dela. São duas cadeias:

| Caminho | `X-Forwarded-For` que chega na API | Visitante, a partir do fim |
| --- | --- | --- |
| Pelo aplicativo (Vercel, depois Render) | visitante, saída da Vercel, borda do Render, Render | 4º |
| Direto na API | o que foi escrito, quem chamou, borda do Render, Render | 3º |
| Local (Vite) e CI | não chega; a conexão é da própria máquina | conexão |
| Produção (#192) | a definir | medir |

- A Vercel troca o cabeçalho pelo IP do visitante ([request headers](https://vercel.com/docs/headers/request-headers)) e não publica os IPs de saída. Para a API saber que a chamada passou por ela, a documentação indica um segredo em cabeçalho ([rewrites](https://vercel.com/docs/routing/rewrites), "Restricting your origin to Vercel traffic").
- O Render não documenta a cadeia. O número 3 vem de medições publicadas por terceiros, por isso o README ensina a medir.
- **Um número só não atende às duas cadeias.** Com 4, quem chama direto volta a escolher o endereço. Com 3, todos os visitantes do aplicativo viram a saída da Vercel.

### 4.2 Solução

Conta-se a partir do fim: vale a entrada na posição `tamanho − confiáveis`, com `confiáveis = TRUSTED_PROXY_HOPS`, mais 1 se a requisição traz o segredo do front. Se a entrada falta ou não é um IP, vale o endereço da conexão. Cabeçalho curto, estranho ou sem segredo cai para o lado seguro: junta visitantes, nunca aceita o que foi escrito. A única configuração insegura é um número maior que o real (4.7).

`config/ClientAddressFilter.java` (novo) estende o filtro do Spring e só troca o endereço:

```java
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ClientAddressFilter extends ForwardedHeaderFilter {
    static final String FRONT_SECRET = "X-Front-Proxy-Secret";
    // FORWARDED_FOR = "X-Forwarded-For"; PREFIX = "X-Forwarded-Prefix"; LOG; int hops; byte[] frontSecret

    public ClientAddressFilter(@Value("${ctcore.security.proxy.trusted-hops:0}") int hops,
            @Value("${ctcore.security.proxy.front-secret:}") String frontSecret,
            @Value("${ctcore.security.require-https:true}") boolean requireHttps) {
        // hops < 0: IllegalArgumentException("ctcore.security.proxy.trusted-hops: use 0 ou mais")
        this.hops = hops;
        this.frontSecret = frontSecret.strip().getBytes(StandardCharsets.UTF_8);
        // hops == 0 && requireHttps: LOG.warn, todos os visitantes contam como um só. Senão, LOG.info com a
        // quantidade e se há segredo (nunca o valor).
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String address = address(request);
        super.doFilterInternal(new WithoutPrefix(request), response,
                (req, res) -> chain.doFilter(new WithAddress((HttpServletRequest) req, address), res));
    }

    private String address(HttpServletRequest request) {
        List<String> entries = Collections.list(request.getHeaders(FORWARDED_FOR)).stream()
                .flatMap(line -> Arrays.stream(line.split(",", -1))).map(String::strip).toList();
        int trusted = hops + (fromFront(request) ? 1 : 0);
        LOG.debug("{}: {} endereço(s), {} de confiança", FORWARDED_FOR, entries.size(), trusted);
        int index = entries.size() - trusted;
        return trusted > 0 && index >= 0 && isIp(entries.get(index)) ? entries.get(index) : request.getRemoteAddr();
    }

    private static boolean isIp(String entry) { // sem porta, sem nome e sem zona ("fe80::1%texto")
        return entry.indexOf('%') < 0 && AccountDataExport.mask(entry) != null;
    }

    private boolean fromFront(HttpServletRequest request) {
        String sent = request.getHeader(FRONT_SECRET);
        return frontSecret.length > 0 && sent != null
                && MessageDigest.isEqual(frontSecret, sent.getBytes(StandardCharsets.UTF_8));
    }
    // Dois HttpServletRequestWrapper privados: WithoutPrefix devolve null em getHeader(PREFIX);
    // WithAddress devolve o endereço em getRemoteAddr() e getRemoteHost().
}
```

O que não se descobre lendo:
- **Manter `forward-headers-strategy: framework`.** O Boot não registra o filtro dele quando já existe um bean desse tipo. Sem a propriedade, ele pode ligar sozinho a válvula do Tomcat em hospedagem que reconhece.
- `AccountDataExport.mask` já responde "isto é um IP?" sem consultar DNS, mas aceita qualquer texto depois do `%` num IPv6. Por isso a zona é recusada antes.
- O log em DEBUG traz só quantidades, nunca endereço (RNF-11). É ele que o README usa para medir.
- O prefixo encaminhado é ignorado porque nenhuma hospedagem nossa o usa (R5).
- `NoVendorNamesTest` reprova nome de fornecedor em `src/main` e `src/test`, inclusive em comentário. Escrever "hospedagem" e "front".

Alternativas descartadas:

| Alternativa | Motivo |
| --- | --- |
| `native` (`RemoteIpValve` do Tomcat) | Não conta proxies, anda por faixas de rede. Testado com uma cadeia simulada igual à do staging: gravou a borda para todos; sem proxy na frente, acreditou no cabeçalho. |
| Só configurar o filtro do Spring | Não tem opção de posição nem de quantidade. |
| Cabeçalho próprio de um fornecedor | Nenhum serve às duas cadeias, e o código ficaria preso a ele. |
| Recusar chamada direta à API | O item não pede, e ainda não está definido por onde o provedor de pagamento vai avisar (conexão real). O limite passa a valer nesse caminho. |
| Mudar as 166 leituras | A mesma regra espalhada em 49 arquivos. |

### 4.3 Arquivos

| Arquivo | O que muda |
| --- | --- |
| `config/ClientAddressFilter.java` | novo (4.2) |
| `backend/src/main/resources/application.yml` | bloco `proxy` em `ctcore.security`, depois de `require-https` |
| `frontend/vercel.ts` | `routes` em `aplicativo()`; o resto não muda |
| `backend/src/test/…/config/ClientAddressFilterTest.java` | novo, sem banco (CA5, CA7) |
| `backend/src/test/…/identity/ClientAddressIT.java` | novo, estende `AuthBase` (CA1 a CA4) |
| `identity/TwoFactorGateIT`, `subscription/SubscriptionGuardIT` | um caso cada (CA6) |
| `frontend/src/site/publicacao.test.ts` | CA8 (4.6) |
| `docs/especificacao/00-visao-geral.md`, `README.md`, `backend/README.md`, `specs/arquivo/revisoes/sprint-02.md` | textos em 4.5 |

```yaml
    proxy:
      # #1177: quantos proxies da hospedagem da API acrescentam endereço no fim do X-Forwarded-For. 0: o cabeçalho não vale e conta a conexão.
      trusted-hops: ${TRUSTED_PROXY_HOPS:0}
      # Segredo que o front põe em cada chamada; reconhecido, soma um proxy. Vazio: ninguém é reconhecido como front.
      front-secret: ${FRONT_PROXY_SECRET:}
```

```ts
    // #1177: a API só conta o endereço do visitante quando sabe que a chamada passou por aqui. O valor fica só no painel.
    routes: [
      {
        src: "/api/(.*)",
        continue: true,
        transforms: [
          { type: "request.headers", op: "set", target: { key: "X-Front-Proxy-Secret" }, args: "$FRONT_PROXY_SECRET", env: ["FRONT_PROXY_SECRET"] },
        ],
      },
    ],
```

- `continue: true` deixa os rewrites e o `noindex` valendo como hoje. Se a regra não pegar, `/api` continua no ar e os visitantes só dividem o endereço.
- Se o segredo não chegar no staging, usar a forma da documentação: `dest: "https://ctcore.onrender.com/api/$1"` no lugar de `continue: true`, repetindo o `X-Robots-Tag` em `headers` da própria regra.
- Branch `item/**` não publica: a regra só é provada no deploy do merge. Se a hospedagem a recusar, a versão anterior continua no ar.

Nada muda, conferido: banco (as colunas `ip` são `text`), OpenAPI (os campos `ip` seguem iguais), MSW, telas, textos e `frontend/.env.example` (a variável não é lida no build).

### 4.4 Quem mais usa

Quem lê o endereço (todos por `getRemoteAddr()`; nenhum muda de código):

| Uso | Onde | Efeito |
| --- | --- | --- |
| 20 falhas em 15 min | `identity/LoginAttempts.check`, chamado por login (`AuthService:93`), código das duas etapas (`:139`), troca de senha (`:235`), aceite de convite (`InviteService:394`) e `TwoFactorService.confirm` (`:224`: ação crítica, troca de e-mail, desligar ou trocar as duas etapas, exclusão de conta no portal) | vale por visitante |
| Pedido de nova senha | `LoginAttempts.resetLimited` (`AuthService:174`) | vale por visitante |
| Formulários públicos, por hora | `signup/SignupRateLimit.hit`: cadastro (`Signup:62`), cupom (`SignupController:55`), confirmação (`SignupEmailConfirmation:68,86`), pagamento (`SignupFirstInvoice:140`), aula experimental (`trial/TrialRequests:98`) | vale por visitante |
| Auditoria | `audit/AuditService:50-55` | grava o IP certo |
| Aceites e pedidos | `term_acceptance`, `modality_confirmation`, `portal_request`, `account_deletion_request`, `platform_document_acceptance`, `signup`, `signup_acceptance`, `signup_charge`, `signup_confirmation` | grava o IP certo |
| Sessão | `identity/SessionService` grava em `account_session` e `login_attempt`; a lista de sessões só o usa para a cidade | grava o IP certo; a tela não muda |
| Aviso de aparelho novo | `identity/NewAccessNotifier` decide pelo aparelho; o IP só serve para a cidade, que hoje sai "local não identificado" | nada muda agora; o localizador futuro recebe o IP certo |
| Atividade recente e exportações | `identity/AccountActivity:48-55`, `identity/AccountDataExport:135-144`, `student/StudentDataExport:139-144` | mostram o IP certo, mascarado como hoje |

O que mais depende da estratégia. HTTPS e host do redirecionamento foram comparados lado a lado com o servidor de hoje, com resultado igual; o resto foi lido no código e os testes que existem cobrem:

| Item | De onde vem | Depois |
| --- | --- | --- |
| HTTPS obrigatório e HSTS (`config/SecurityConfig:64-66`), `XSRF-TOKEN` `Secure` | `isSecure()`, pelo filtro do Spring | igual |
| Cookie `SESSION` | sempre `Secure` (`identity/SessionCookie`) | igual |
| Host do redirecionamento | `X-Forwarded-Host` | igual |
| URL gerada | nenhuma sai da requisição; os links de e-mail usam `APP_BASE_URL` | igual |
| CORS | só um GET público com origem livre (`documents/PublicDocumentsController:24`) | igual |

### 4.5 Textos

**`docs/especificacao/00-visao-geral.md:208`.** Nenhuma regra diz qual é "o IP".
- Hoje: "**RNF-10.** Formulários públicos com limite por IP e desafio invisível (Cloudflare Turnstile)."
- Novo: a mesma frase, mais "Em todo limite e registro do sistema, o IP é o que a hospedagem informa, nunca o que o visitante escreve na requisição (#1177)."
- RN-ACE-10, RN-LGP-01, RN-CAD-01 e RN-AEX-10 não mudam.

**`specs/arquivo/revisoes/sprint-02.md`.**
- Linha 164, item (b), novo texto: "(b) `request.getRemoteAddr()` com `server.forward-headers-strategy: framework` usava o começo do `X-Forwarded-For`, que quem acessa pode escrever; corrigido na #1177: vale só o endereço informado pelos proxies de `TRUSTED_PROXY_HOPS`;".
- Linha 257: "IP do cliente atrás de proxy (R02-11b)" vira "IP do cliente atrás de proxy (R02-11b: código na #1177; na produção, falta medir e pôr as variáveis)".

**`backend/README.md`.** Linha 22, acrescentar: "O endereço de quem acessa segue outra regra: README da raiz, 'Endereço de quem acessa'." Na tabela de variáveis:
- `TRUSTED_PROXY_HOPS`: `0`; quantos proxies da hospedagem acrescentam endereço ao `X-Forwarded-For`.
- `FRONT_PROXY_SECRET`: vazio; segredo que o front manda para a API reconhecer que a chamada passou por ele.

**`README.md`**, subseção nova antes de "### Site e aplicativo":

```md
### Endereço de quem acessa

Os limites por IP e o IP gravado em sessões, auditoria e aceites usam o endereço que a hospedagem informa, nunca o que o visitante escreve (RNF-10). Para isso a API precisa saber quantos proxies ficam na frente dela:

| Ambiente | `TRUSTED_PROXY_HOPS` (API) | `FRONT_PROXY_SECRET` (mesmo valor na API e no aplicativo) |
| --- | --- | --- |
| Local e CI | não definir | não definir |
| Staging | `3`, no Render (confirmar com a medição abaixo) | no Render e no projeto do aplicativo na Vercel (tipo Secret, em Production e Preview) |
| Produção (#192) | medir na hospedagem escolhida | valor novo, se o front repassar `/api` por outra hospedagem |

- **Gerar o segredo:** `openssl rand -hex 32`. Fica só nos painéis. O front o põe em cada chamada de `/api` (`frontend/vercel.ts`); com ele, a API conta um proxy a mais.
- **Medir:** ponha `LOGGING_LEVEL_BR_COM_CTCORE_CONFIG=DEBUG` na API e faça duas chamadas, uma direto no endereço da API e outra pelo aplicativo. O log mostra `X-Forwarded-For: N endereço(s), C de confiança`. `TRUSTED_PROXY_HOPS` é o N da chamada direta. Com tudo certo, N e C são iguais nas duas. Depois tire a variável de log.
- **Conferir:** entre pelo aplicativo e abra Minha conta › Segurança, "Atividade recente": o começo do endereço tem de ser o do seu IP.
- **Na dúvida, o número menor.** Menor que o real, ou sem o segredo, junta visitantes num endereço só, e eles dividem os limites. Maior que o real volta a aceitar o que o visitante escreve. Mudou de hospedagem ou entrou outro proxy na frente: meça de novo.
- **Trocar o segredo:** mude nos dois painéis e publique de novo os dois. Enquanto os valores diferem, quem entra pelo aplicativo conta como um endereço só.
```

### 4.6 Testes que já existem

- **Quebra um:** `frontend/src/site/publicacao.test.ts`, "CA2, CA8: sem CTCORE_PUBLICACAO…", que compara a configuração inteira. Acrescentar o bloco `routes` ao esperado, `routes?: unknown[]` ao tipo `Config` e `expect(c.routes).toBeUndefined()` ao "CA1", que cobre a publicação do site.
- **No back-end, nenhum.** Com a correção passaram, ainda na especificação, a suíte rápida inteira e 30 classes de integração (acesso, convites, cadastro, aula experimental, termos, pagamentos, exportações, assinatura). Os testes que esperam `127.0.0.1` seguem valendo, porque o padrão é a conexão.
- `HttpsTest` e `SessionCookieCsrfTest` já cobrem o CA7.

Para os testes novos:
- **Todo cabeçalho `X-Forwarded-*` em MockMvc vai junto com `X-Forwarded-Proto: https`.** Sem isso a resposta é 302 e o teste falha hoje pelo motivo errado.
- `ClientAddressIT` precisa de `@Import({AuthBase.Config.class, AuthBase.OrgProbe.class})` e `@TestPropertySource` com `ctcore.security.proxy.trusted-hops=3` e `…front-secret=front-de-teste`. `AuthBase.send(request, body, session)` aceita a requisição com cabeçalhos.
- Endereços só das faixas de documentação (`192.0.2.x`, `198.51.100.x`, `203.0.113.x`).

### 4.7 Riscos

- **Número errado no painel.** Para menos, os visitantes dividem o limite. Para mais, volta o problema de hoje. O README manda medir e, na dúvida, usar o menor.
- **Variáveis esquecidas.** O servidor sobe, avisa no log (WARN) e conta todos como um. No staging, as falhas de senha de uma pessoa podem segurar o login das outras por até 15 minutos.
- **Segredo vazado.** Quem o tiver volta a escolher o endereço. Trocar nos dois painéis (README).
- **A hospedagem muda a cadeia sem avisar.** O efeito mais provável é o seguro: um proxy a mais junta visitantes. A conferência do README mostra.
- **Entre os dois deploys do merge.** Com a API nova e o front antigo, os visitantes dividem o endereço por alguns minutos.
- **Dados antigos.** Linhas com IP falso ficam. Nos limites elas deixam de contar sozinhas em até 1 hora.
- **Concorrência, isolamento e permissões:** nada muda. O filtro não usa banco nem sessão.

## 5. Tarefas

- [x] T1: Especificação (RNF-10) e testes de integração: `ClientAddressIT` e os casos em `TwoFactorGateIT` e `SubscriptionGuardIT`. Ver falhar os que a seção 3 marca; o CA2 passa. Cobre R1, R2, R4 e R5.
   `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=ClientAddressIT,TwoFactorGateIT,SubscriptionGuardIT" -Djacoco.skip=true`
- [x] T2: `application.yml`, `ClientAddressFilter` e `ClientAddressFilterTest`. Cobre R1 a R5, CA1 a CA7.
   `./backend/mvnw -f backend/pom.xml test -Dtest='ClientAddressFilterTest,HttpsTest,SessionCookieCsrfTest,NoVendorNamesTest' -Djacoco.skip=true`
   e o comando da T1, somando `AuthRoutesIT,TwoFactorLoginIT,SignupIT,CouponCheckIT,PublicTrialIT`.
- [x] T3: `frontend/vercel.ts` e `publicacao.test.ts`. Cobre R4 e CA8. De dentro de `frontend/`:
   `npm run lint && npm run typecheck && npx vitest related vercel.ts src/site/publicacao.test.ts --run`
- [x] T4: `README.md`, `backend/README.md` e `sprint-02.md`. Cobre R6 e CA9. Prova: `grep -c "não lê .X-Forwarded-For" specs/arquivo/revisoes/sprint-02.md` responde 0.
- [x] T5: Antes de abrir o PR, comentar na #1177 a pendência do D4 (texto lá) e, na #192, que a produção precisa das duas variáveis (README, "Endereço de quem acessa"). Sem a etiqueta `depende de você`: nenhuma das duas trava o item.

## 6. Decisões

Nenhuma muda tela nem regra de negócio; a frase da RNF-10 só define o que "IP" já queria dizer. A D4 é a única com efeito visível, e só no staging.

- **D1. Sem configuração, o que fazer?** (a) ignorar o cabeçalho e avisar no log; (b) não subir; (c) supor um proxy. **Escolhida: (a).** A (b) travaria o deploy de todos os itens até alguém mexer no painel. A (c) acredita no visitante onde não há proxy.
- **D2. Como reconhecer o front?** (a) segredo em cabeçalho; (b) lista de IPs da hospedagem; (c) contar sempre um proxy a mais; (d) o navegador chamar a API direto. **Escolhida: (a)**, a forma documentada. Os IPs da (b) não são publicados, a (c) deixa quem chama direto escolher o endereço e a (d) muda cookie, CSRF e CORS.
- **D3. Chamada direta à API continua aceita?** **Sim.** O limite passa a valer nesse caminho, e fechá-lo é outra decisão: ainda não está definido por onde o provedor de pagamento vai avisar (conexão real).
- **D4. Quem configura o staging?** O dono, porque segredo e painel são dele. **Recomendado: antes do merge**; no código de hoje as variáveis não têm efeito. O agente não espera. Comentário na issue:
  > Pendência para o dono: pôr nos painéis, de preferência antes do merge: (1) `FRONT_PROXY_SECRET`, o mesmo valor no Render e no projeto do aplicativo na Vercel (tipo Secret, em Production e Preview), gerado com `openssl rand -hex 32`; (2) `TRUSTED_PROXY_HOPS=3` no Render. Enquanto faltarem, o staging funciona, mas o limite por IP vale para todos os visitantes juntos. Depois do deploy, medir e conferir como no README, em "Endereço de quem acessa".
- **D5. Aceitar dois segredos durante a troca?** **Não.** A troca é rara e o efeito são minutos de limite dividido.
- **D6. IPv6: contar o endereço inteiro ou o bloco?** **Inteiro, como hoje.** Quem tem um bloco pode variar o endereço dentro dele; a trava por e-mail continua valendo. Se virar problema, é outro item.

## Construção

- T1: RNF-10 em `docs/especificacao/00-visao-geral.md`; `ClientAddressIT` (novo) e um caso em `TwoFactorGateIT` e em `SubscriptionGuardIT`.
  - Falharam antes, pelo motivo certo: CA1 (a 21ª senha errada dava 401 no lugar de 429), CA3 (a auditoria gravava o endereço escrito no cabeçalho) e CA4 (a 31ª conferência de cupom dava 200). O CA2 já passava, como previsto. O CA6 é detalhado no épico depois da publicação.
- T2: `config/ClientAddressFilter.java` e o bloco `proxy` do `application.yml`; `ClientAddressFilterTest` com 16 casos: posição na lista, segredo certo, errado e vazio, lista curta, entrada que não é IP, com porta, vazia e IPv6 com zona, cabeçalho em várias linhas, `Forwarded` e quantidade negativa.
- T3: `routes` em `frontend/vercel.ts` e o esperado em `publicacao.test.ts`. O validador do pacote oficial da hospedagem aceita `routes` com `rewrites` e `headers` na mesma configuração.
- T4: `README.md`, `backend/README.md` e `specs/arquivo/revisoes/sprint-02.md`. `grep -c "não lê .X-Forwarded-For" specs/arquivo/revisoes/sprint-02.md` responde 0.
- T5: pendência do D4 comentada na #1177 e aviso para a produção na #192.
- Diferença para o plano: a entrada IPv6 com zona também é recusada (R2), com caso no teste.
- Arquivos contáveis: 9 (código, configuração e teste), fora documentação e este arquivo. Sem migração, contrato, mock nem tela.

## Verificação

### Rodada 1 — OK

| Critério | Status | Evidência |
|---|---|---|
| CA1 e CA3 | PASSOU | `ClientAddressIT.writtenHeader` e `auditedAddress` |
| CA2 | PASSOU | `ClientAddressIT.twoVisitors` |
| CA4 | PASSOU | `ClientAddressIT.publicForm` |
| CA5 | PASSOU | `ClientAddressFilterTest` |
| CA6 | PASSOU | `TwoFactorGateIT` e `SubscriptionGuardIT`, casos "CA6 (#1177)" |
| CA7 | PASSOU | `ClientAddressFilterTest.schemeHostAndPath`, `HttpsTest` e `SessionCookieCsrfTest` |
| CA8 | PASSOU | `publicacao.test.ts` |
| CA9 | PASSOU | leitura do README; a frase antiga saiu de `sprint-02.md` |

Comandos: `./backend/mvnw -f backend/pom.xml verify "-Dit.test=ClientAddressIT,TwoFactorGateIT,SubscriptionGuardIT,AuthRoutesIT,TwoFactorLoginIT,SignupIT,CouponCheckIT,PublicTrialIT" -Djacoco.skip=true` → 284 testes rápidos e 58 de integração, 0 falhas. Em `frontend/`: `npm run lint`, `npm run typecheck` e `npx vitest related vercel.ts src/site/publicacao.test.ts --run` → 36 testes, 0 falhas. Sem tela, então não há visual nem e2e do item.

Só o staging confirma, depois do merge: a quantidade de proxies da hospedagem da API, a regra nova de `vercel.ts` publicada e o segredo chegando à API (README, "Endereço de quem acessa").
