# 1175 — Cadastro da academia: quem paga entra, e o mesmo CNPJ não vira duas academias

Origem: issue #1175 (épico #1170, achados PLA-01, PLA-02 e PLA-05); fecha também a #1136. Branch: `item/1175-cadastro-quem-paga-entra`.
Tempos: especificar não registrado · construir 45 · verificar 20 (regressão 4) · entregar 3

## 1. Objetivo

- Quem confirma o e-mail e paga o cadastro entra no sistema com a senha que digitou, mesmo que já tivesse uma conta sem senha (PLA-01).
- Dois cadastros pendentes do mesmo CNPJ ou CPF não viram duas academias sem confirmação, e ninguém é cobrado antes dela (PLA-02).
- O limite de usos do cupom vale também para cadastro já aberto, sem cobrar valor maior que o da tela (PLA-05).

Fora do escopo:
- telas do cadastro (PLA-03, PLA-04 e a janela de confirmação na tela de pagamento): #1199. Ver 4.11;
- organizações já duplicadas e cupons já passados do limite: não há produção e nada pode ser desfeito sozinho;
- devolver dinheiro pelo sistema: a equipe devolve no provedor, como hoje (item 1005, D6).

Telas que este item pode mudar: nenhuma. Os textos novos do catálogo de erros aparecem na tela de pagamento do cadastro, sem mudar componente nem referência visual.

As linhas citadas abaixo são da `dev` em `e269cdf0`, antes desta correção. Caminhos curtos (`signup/…`, `identity/…`) ficam em `backend/src/main/java/br/com/ctcore/`. "Laboratório" é o ambiente local em que os defeitos foram reproduzidos antes de escrever o plano.

## 2. Requisitos

- R1 (PLA-01): conta que nunca teve senha recebe a do cadastro quando a organização nasce, só com o e-mail confirmado. Conta com senha não muda.
- R2 (PLA-01 e #1136): conta desativada ou de quem está ativo na equipe da plataforma é recusada antes de cobrar, com a mesma resposta e sem dizer o motivo.
- R3 (PLA-01): quem já caiu no buraco (Coordenador ativo, conta sem senha) consegue usar "Esqueci minha senha".
- R4 (PLA-02): o documento é conferido de novo antes de cobrar e na ativação; sem confirmação, a segunda organização não nasce.
- R5 (PLA-02): o segundo cadastro não recebe lembrete depois que o primeiro é pago; dinheiro que chegar mesmo assim vira divergência no painel até ser devolvido.
- R6 (PLA-05): limite de usos e uso anterior pelo mesmo documento são conferidos de novo no pagamento. Link ou boleto já aberto com desconto é honrado.
- R7: especificação, contrato e catálogo de erros descrevem R1 a R6.

## 3. Critérios de aceite

"Falha hoje" quer dizer que o teste precisa falhar antes da correção.

R1 a R3:
- CA1 (falha hoje): dada uma conta "convidada" sem senha, com convite de outra academia pendente, vencido ou cancelado, quando a pessoa faz o cadastro, confirma o e-mail e paga, então a conta fica `ACTIVE` e o login com a senha do cadastro responde 200. Hoje, 401.
- CA2 (falha hoje): dado um cadastro enviado sem conta existente, quando outra academia convida o mesmo e-mail antes do pagamento, então, depois de pago, a pessoa entra com a senha do cadastro.
- CA3 (falha hoje): dado o CA1 com convite pendente, então o convite da outra academia continua `PENDING`, recusa senha errada e é aceito com a senha do cadastro.
- CA4 (não regressão): dada uma conta com senha, então nem a senha nem a situação mudam, e `signup.password_hash` fica nulo.
- CA5 (guarda): dada a ativação de um cadastro com e-mail não confirmado, então nada é gravado na conta.
- CA6 (falha hoje): dada uma conta desativada ou de quem está ativo na equipe, quando a pessoa clica em "Pagar", então recebe 409 `SIGNUP_ACCOUNT_UNAVAILABLE`, com corpo idêntico nos dois casos, e não há cobrança, organização nem vínculo.
- CA7 (falha hoje): dado um banco na versão anterior, com dono sem `BYPASSRLS`, quando a migração roda, então a conta `INVITED` sem senha e com vínculo `ACTIVE` vira `ACTIVE`; com vínculo pendente ou encerrado não muda; desativada não muda. Guarda: conta `ACTIVE` sem senha que pede nova senha recebe o link de redefinição, não o convite de outra academia.

R4 e R5:
- CA8 (falha hoje): dados dois cadastros confirmados do mesmo documento, quando o primeiro é pago e o segundo clica em "Pagar", então recebe 409 `SIGNUP_DOCUMENT_EXISTS` sem cobrança criada; com `confirmDuplicate: true`, o pagamento segue.
- CA9 (falha hoje): no mesmo cenário, quando a tarefa diária roda no 1º e no 5º dia, então o segundo não recebe lembrete.
- CA10 (falha hoje): dados dois links do mesmo documento abertos e pagos, então nasce uma só organização; a cobrança do segundo fica `CANCELED`, o pagamento fica marcado como duplicado e o painel mostra a divergência com o nome da segunda academia; aviso repetido não ativa, nem depois de `confirmDuplicate`; a divergência some quando o provedor devolve.
- CA11 (falha hoje): dadas duas ativações simultâneas do mesmo documento, então uma cria a organização e a outra falha com `SIGNUP_DOCUMENT_EXISTS`.
- CA12 (falha hoje): dado um cadastro vencido com dinheiro a devolver, quando a tarefa diária roda, então ele não é apagado; depois da devolução, é.

R6 e R7:
- CA13 (falha hoje): dado um cupom de 1 uso e três cadastros abertos com ele (documentos diferentes), quando o primeiro é pago, então os outros recebem 422 `COUPON_INVALID` com `couponCode` = `EXHAUSTED` e o cupom fica com 1 uso.
- CA14 (falha hoje): dado o 422, então pagar de novo sem consultar a fatura continua 422; a consulta mostra `discount` nulo, total cheio e `couponReason`; aí o pagamento cobra o valor cheio e a assinatura nasce sem desconto.
- CA15 (não regressão): dado um link aberto ou boleto a vencer já com desconto quando o limite acaba, então ele é honrado e a assinatura nasce com o desconto.
- CA16 (não regressão): cupom desativado ou vencido depois do cadastro mantém o desconto (RF-PNL-12).
- CA17 (falha hoje): dado o mesmo documento que já usou o cupom, com o cadastro confirmado como duplicado, então o pagamento responde 422 com `ALREADY_USED`.
- CA18: dado um cadastro já avisado, quando o Dono aumenta o limite, então a consulta devolve o desconto.
- CA19: contrato, catálogo de erros e especificação batem com o sistema.

## 4. Plano técnico

### 4.1 PLA-01: conta sem senha

**Causa.** `signup/Signup.java:111-118` guarda o hash só quando não existe conta. `signup/SignupActivation.java:79-84` usa a conta existente como está. `identity/AuthService.java:182-185` manda reenviar convite para conta `INVITED`, e aqui o convite não existe ou é de outra academia. Reproduzido no laboratório: academia ativa, login 401, "Esqueci minha senha" sem e-mail, painel sem conseguir reenviar.

**Onde a posse do e-mail é garantida hoje.**
1. O código vai só para o endereço digitado (`SignupEmailConfirmation.java:58-65`), vale uma vez e por 24 h, e só o hash é guardado.
2. `confirm` (`:85-96`) é o único ponto que grava `email_confirmed_at`.
3. `SignupFirstInvoice.load` (`:104`) barra ver e pagar a fatura antes disso, e a cobrança só é inserida em `pay` (`:179`). Logo, aviso e conciliação só ativam cadastro confirmado.
4. O plano acrescenta: `run` relê a confirmação com a linha travada, e o `update` da conta exige senha nula e o mesmo e-mail.

Com isso, ninguém define a senha de conta alheia sem que o dono da caixa abra o link. **Risco que sobra**, igual ao de conta nova hoje: alguém começa um cadastro com o e-mail de outra pessoa, ela clica no link e o terceiro paga. O convite da outra academia ainda exige o código próprio, e o dono retoma a conta em "Esqueci minha senha", que encerra as sessões (`AuthService.java:220`). O texto novo do e-mail (D9) reduz esse risco.

| Conta no pagamento | O que acontece | Convite da outra academia |
| --- | --- | --- |
| Com senha | não muda | não muda |
| Sem senha, convite pendente | recebe a senha do cadastro e fica `ACTIVE` | continua pendente; é aceito com essa senha (RN-ACE-07) |
| Sem senha, convite vencido | idem | a outra academia pode reenviar |
| Sem senha, convite cancelado ou nenhum | idem | continua cancelado |
| Criada entre o cadastro e o pagamento | idem | idem |
| Ganhou senha ao aceitar o convite antes de pagar | fica com a senha do convite | já aceito |
| Desativada | 409 antes de cobrar | não muda |
| Ativa na equipe da plataforma | o mesmo 409 | não muda |

**Solução.** Guardar o hash também quando a conta não tem senha e aplicá-lo na ativação, na mesma transação. É o ponto em que e-mail confirmado e pagamento já aconteceram.
Descartadas: link "crie sua senha" na ativação (contraria o "Pronto quando"); mudar `requestReset` para conta `INVITED` (mexe na RN-ACE-14 para todos); aplicar a senha na confirmação do e-mail (mudaria a conta sem haver academia); reaproveitar `FORBIDDEN` ou `CONFLICT` (o texto não faz sentido nessa tela); recusar no formulário (revelaria a conta a quem não provou ter o e-mail).

**Saída para quem já está preso.** "Esqueci minha senha" deve funcionar. A migração passa essas contas a `ACTIVE`; o `AuthService` não muda. Só este defeito cria conta `INVITED` com vínculo `ACTIVE`. Conferido no laboratório: com a conta `ACTIVE`, o link chega, a senha é criada e o login responde 200. A RN-ACE-12 e a RN-ACE-14 falam em "convite não aceito" e "convite pendente" sem distinguir conta já ativa: precisam de texto novo (4.7).

### 4.2 PLA-02: documento repetido

**Causa.** `Signup.java:96-99` só consulta organizações, no envio. `SignupActivation.run` não confere de novo. `SignupDailyJob.java:58-59` lembra todos os pendentes. Reproduzido: dois cadastros 201, primeiro ativo, segundo recebe "Falta pouco para ativar a sua academia", paga, e ficam duas organizações com o mesmo CNPJ.

**O que já existe.** O formulário mostra a janela "Quero Cadastrar Mesmo Assim" quando o CNPJ é de organização existente (`SignupForm.tsx:81`, `DuplicateDocumentDialog`). A RN-CAD-02 exige aviso e confirmação, e isso falta só para quem já passou do formulário.

**Solução.** Conferir de novo em `pay`, antes de cobrar, e em `run`, com trava por documento. Dá para resolver só no servidor: hoje a tela mostra a mensagem do erro e manda refazer o cadastro, onde a janela existe; a #1199 põe a janela na própria tela de pagamento.

**Segundo dinheiro.** Se os dois links já estavam abertos, o segundo pagamento aprovado não cria organização: a cobrança vira `CANCELED`, o pagamento é marcado como duplicado e aparece no alerta "Divergência" do painel, que já lê o nome da academia do cadastro (`V127:160`), até o provedor devolver. Usa-se `CANCELED`, e não `REFUSED`, porque `reconcile` (`:256`) ainda consulta a cancelada com boleto pendente.

**Conciliação do segundo cadastro.** Continua igual; passa pelo mesmo `apply` e cai na recusa acima.

Descartadas: novo envio aproveitar ou anular o pendente anterior, como sugere o achado (quebra `SignupIT.rateLimit` e deixa um terceiro anular o cadastro de outra pessoa); avisar no formulário que há pendente (revela cadastro alheio); ativar a segunda mesmo assim; usar depois da confirmação o dinheiro já recusado (a equipe pode já estar devolvendo); cancelar o link do outro cadastro.

### 4.3 PLA-05: limite do cupom

**Causa.** `SignupFirstInvoice.preview` (`:108-116`) lê tipo e valor do cupom sem conferir o limite; `run` (`:103-105`) também. O item 1011 (`:87`) registrou como suposição. Reproduzido: cupom de 1 uso com três cadastros de R$ 0,00 pagos.

**Recomendação: conferir de novo no pagamento, sem reservar.** Reservar na abertura deixaria qualquer um esgotar o cupom por 7 dias com cadastros sem pagamento e contraria "O uso só conta depois do primeiro pagamento" (RN-CAD-08).

**O que a pessoa vê.**
- Tela aberta com desconto e limite esgotado: clica em "Pagar", nada é cobrado, aparece a mensagem; ao atualizar, vê o valor cheio e decide.
- Tela aberta depois do limite: já vê o valor cheio, sem explicação até a #1199 mostrar `couponReason`.
- Já na página do provedor ou com boleto a vencer: o desconto vale.

O limite só pode ser passado por links (15 min) e boletos que já estavam abertos com desconto.

Descartadas: contar cobranças pendentes como uso, como sugere o achado (o cupom some e volta); mandar `totalCents` no corpo (exige front); apagar `coupon_id` do cadastro (perde o motivo e quebra pagamento atrasado); cobrar o valor cheio sem avisar; 422 sempre (a pessoa nunca pagaria sem cupom).

### 4.4 Arquivos do back-end

**`api/error/ErrorCode.java`**: `SIGNUP_ACCOUNT_UNAVAILABLE(HttpStatus.CONFLICT),` em linha própria, depois de `SIGNUP_EMAIL_PENDING` (o `catalog.test.ts` lê uma constante por linha).

**`identity/AccountService.java`**:
```java
public boolean hasPassword(UUID accountId) // select password_hash is not null from account where id = :a

/** RN-CAD-03: conta que nunca teve senha recebe a do cadastro confirmado; qualquer outra fica intocada. Verdadeiro se mudou. */
public boolean firstPassword(UUID accountId, String email, String passwordHash) {
    return jdbc.sql("update account set password_hash = :h, password_changed_at = case when cast(:h as text) is null then null else now() end, status = 'ACTIVE' "
            + "where id = :a and lower(email) = lower(:e) and password_hash is null and status <> 'DEACTIVATED'")
            .param("h", passwordHash, java.sql.Types.VARCHAR).param("a", accountId).param("e", email.strip()).update() > 0;
}
```
Hash nulo (cadastro aberto antes da publicação) ainda deixa a conta `ACTIVE`, e "Esqueci minha senha" funciona.

**`signup/Signup.java:110-118`**: calcular `encoder.encode(r.password())` sempre (também iguala o tempo de resposta) e gravar o hash quando não há conta **ou** `!accounts.hasPassword(accountId)`; nulo só para conta com senha. Atualizar o comentário da linha 110.

**`signup/SignupActivation.java`**:
```java
/** Por que o cadastro {@code s} não pode virar organização; nulo quando pode. Desativada e equipe dão a mesma recusa (RN-PNL-10). */
static final String REFUSAL = "case when exists (select 1 from account a where (a.id = s.account_id or (s.account_id is null and lower(a.email) = lower(s.email))) "
        + "and (a.status = 'DEACTIVATED' or exists (select 1 from platform_staff p where p.account_id = a.id and p.active))) then 'SIGNUP_ACCOUNT_UNAVAILABLE' "
        + "when not s.duplicate_confirmed and (select l.organization_exists from signup_lookup(s.holder_document) l) then 'SIGNUP_DOCUMENT_EXISTS' end";

Optional<ErrorCode> refusal(UUID signupId) {
    return jdbc.sql("select " + REFUSAL + " from signup s where s.id = :id").param("id", signupId)
            .query((rs, n) -> Optional.ofNullable(rs.getString(1)).map(ErrorCode::valueOf)).optional().flatMap(o -> o);
}
```
- `Paid` ganha `boolean discounted` no fim; `Row` ganha `boolean emailConfirmed` (`email_confirmed_at is not null`).
- `run`, depois da linha 76, em dois comandos separados (a leitura precisa vir depois da trava, senão não enxerga a organização recém-criada):
```java
jdbc.sql("select pg_advisory_xact_lock(hashtext('signup.document:' || :d))").param("d", r.document()).query().singleRow();
refusal(signupId).ifPresent(code -> { throw new ApiStatusException(code); });
```
- depois da linha 84: `boolean accountActivated = r.emailConfirmed() && accounts.firstPassword(accountId, r.email(), r.hash());`, chamado sempre, inclusive para conta nova (cobre convite criado no mesmo instante).
- auditoria (`:100-101`): `organization.created` ganha `accountActivated`. Não usar chave com "password": o `AuditSanitizer` a remove.
- cupom (`:103-104`): só entra se `paid == null || paid.discounted()`, com `for no key update` na consulta. Se `paid == null`, num comando seguinte ler `coupon_use_refusal(:c, :d)` e, com motivo, lançar `COUPON_INVALID` com `couponCode`.
- Ordem das travas: cadastro, documento, conta, cupom. `PlatformCoupons.locked` trava só o cupom: sem ciclo.

**`signup/SignupFirstInvoice.java`**:
- `PayRequest` ganha `Boolean confirmDuplicate`; `View` ganha `String couponReason` no fim (nulo em `ACTIVE`); `Row` e `load` ganham `coupon_refused`; `preview(Row row, boolean discounted)`.
- `pay`, entre as linhas 151 e 153 (antes de devolver o link da mesma chave):
```java
ErrorCode refusal = activation.refusal(id).orElse(null);
if (refusal == ErrorCode.SIGNUP_DOCUMENT_EXISTS && Boolean.TRUE.equals(request.confirmDuplicate())) {
    jdbc.sql("update signup set duplicate_confirmed = true where id = :id").param("id", id).update();
} else if (refusal != null) {
    throw new ApiStatusException(refusal);
}
```
- motivo do cupom; link aberto ou boleto a vencer mantém o desconto enquanto a tela não tiver avisado:
```java
private String couponRefusal(UUID id) {
    return jdbc.sql("select case when s.coupon_refused is null and (exists (select 1 from signup_charge c where c.signup_id = s.id and c.status = 'PENDING' and c.expires_at > :now) or "
            + PENDING_BOLETO + ") then null else coupon_use_refusal(s.coupon_id, s.holder_document) end from signup s where s.id = :id")
            .param("id", id).param("now", now()).param("today", today()).query((rs, n) -> Optional.ofNullable(rs.getString(1))).single().orElse(null);
}
```
- `view`, na linha 121: calcular o motivo, gravar `coupon_refused` se mudou (único ponto que grava: guarda o que a tela **já mostrou**) e usar `preview(row, motivo == null)`.
- `pay`, na linha 156: `if (motivo != null && !motivo.equals(row.couponRefused())) throw` `COUPON_INVALID` com `couponCode` = motivo; senão `preview(row, motivo == null)`.
- `apply` (`:240-243`): ativar só se o pagamento ainda não estiver marcado `duplicate` (consulta a `provider_payment` por `provider_payment_id`); passar `discounted` = `c.amountCents() < prices.at(c.priceDay()).baseCents()`; em volta de `activate`:
```java
} catch (ApiStatusException e) {
    if (e.code != ErrorCode.SIGNUP_DOCUMENT_EXISTS && e.code != ErrorCode.SIGNUP_ACCOUNT_UNAVAILABLE) throw e;
    LOG.warn("signup payment refused signup={} cause={}", c.signupId(), e.code);
    jdbc.sql("update signup_charge set status = 'CANCELED' where id = :c and status = 'PENDING'").param("c", c.id()).update();
}
```
  A linha 245 marca o pagamento como duplicado sem mudar. `duplicate` só audita com organização: nada é gravado na auditoria da outra academia.

**`signup/SignupDailyJob.java`**: lembretes (`:58-59`) com alias `s` e `and (" + SignupActivation.REFUSAL + ") is null`; limpeza (`:74`) com `and not exists (select 1 from signup_charge c join provider_payment pp on pp.reference = c.id where c.signup_id = s.id and pp.duplicate and pp.status = 'APPROVED')`. Sem isso, apagar o cadastro deixa o alerta sem nome e o aviso de devolução é ignorado (visto no laboratório).

### 4.5 Migração `V135__signup_payment_checks.sql`

Entra inteira na etapa 1. O V134 é da #1174, que entra antes; `bash infra/scripts/numeracao.sh` só acusa número repetido, então o intervalo não reprova.
```sql
-- Revert (manual): drop function coupon_use_refusal(uuid, text); alter table signup drop column coupon_refused; revoke update (duplicate_confirmed) on signup do papel de execução.
-- RN-CAD-08: motivo que a tela já mostrou para o cupom não valer mais.
alter table signup add column coupon_refused text check (coupon_refused in ('EXHAUSTED', 'ALREADY_USED'));

-- Só limite e uso anterior: coupon_check responde INACTIVE e EXPIRED antes e devolveria o desconto (RF-PNL-12).
create function coupon_use_refusal(p_coupon uuid, p_document text) returns text
language sql stable security definer set search_path = public, pg_temp
as $$
    select case
        when c.max_uses is not null and c.max_uses <= (
                select count(distinct d.organization_id) from subscription_discount d
                join subscription s on s.organization_id = d.organization_id
                where d.coupon_id = c.id and s.activated_at is not null) then 'EXHAUSTED'
        when exists (
                select 1 from subscription_discount d
                join subscription s on s.organization_id = d.organization_id
                join organization o on o.id = d.organization_id
                where d.coupon_id = c.id and s.activated_at is not null and o.holder_document = p_document) then 'ALREADY_USED'
        end
    from coupon c where c.id = p_coupon
$$;

do $$
declare grantee_name text;
begin
    revoke all on function coupon_use_refusal(uuid, text) from public;
    for grantee_name in select distinct grantee from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'signup' and privilege_type = 'INSERT'
          and grantee <> current_user and grantee <> 'PUBLIC' loop
        execute format('grant execute on function coupon_use_refusal(uuid, text) to %I', grantee_name);
        execute format('grant update (duplicate_confirmed, coupon_refused) on signup to %I', grantee_name);
    end loop;
end $$;

-- RN-CAD-03: quem pagou o cadastro com conta sem senha ficou sem entrar; ativa, "Esqueci minha senha" volta a funcionar.
alter table account_link no force row level security;
update account a set status = 'ACTIVE'
where a.status = 'INVITED' and a.password_hash is null
  and exists (select 1 from account_link l where l.account_id = a.id and l.status = 'ACTIVE');
alter table account_link force row level security;
```
`signup`, `coupon`, `account` e `platform_staff` não têm RLS; `account_link` tem, forçada, por isso o `no force` durante a cópia (como V58, V127 e V128). A função devolve só o motivo, nunca dado de outra organização.

### 4.6 Contrato, MSW, telas e textos

**`docs/openapi.yaml`**
- Enum de `Error`: `SIGNUP_ACCOUNT_UNAVAILABLE`.
- `POST /public/signup` (descrição): conta com senha continua com ela; conta sem senha recebe a digitada aqui quando a organização nasce.
- `GET …/first-invoice`: descrição e, em `SignupFirstInvoice`, `couponReason: { type: string, nullable: true, enum: [EXHAUSTED, ALREADY_USED] }`, fora de `required`.
- `POST …/payment`: 409 ganha `SIGNUP_DOCUMENT_EXISTS` (até `confirmDuplicate: true`) e `SIGNUP_ACCOUNT_UNAVAILABLE`; novo 422 `COUPON_INVALID`; `SignupPaymentRequest` ganha `confirmDuplicate: { type: boolean }`, opcional.

**MSW e telas:** nada muda. Os campos novos são opcionais e `signup.msw.test.ts` só confere os obrigatórios.

**Textos.** `SIGNUP_DOCUMENT_EXISTS` e `COUPON_INVALID` do catálogo só aparecem na tela de pagamento: o formulário trata os dois por conta própria (`SignupForm.tsx:81,88`).

| Chave em `apiErrors` | Mensagem | Passos |
| --- | --- | --- |
| `SIGNUP_ACCOUNT_UNAVAILABLE` (nova; também `error.…` em `messages.properties`) | Não é possível abrir uma academia com este e-mail. | 1. Faça o cadastro de novo com outro e-mail. 2. Se você já pagou este cadastro, o valor será devolvido. 3. Se achar que é um engano, fale com o suporte. |
| `SIGNUP_DOCUMENT_EXISTS` | (não muda) | 1. Se a academia já está ativa, entre com o seu e-mail e senha. 2. Se for outra academia com o mesmo documento, faça o cadastro de novo e confirme. 3. Se você já pagou este cadastro, o valor será devolvido. |
| `COUPON_INVALID` | O cupom não pode mais ser usado: atingiu o limite de usos ou já foi usado com este CPF ou CNPJ. Nada foi cobrado. | 1. Atualize a página para ver o valor sem o desconto. 2. Se concordar com o valor, aceite os documentos e pague. |

`mail.signup-confirm.body` (D9): "Se não foi você quem começou este cadastro, ignore este e-mail. Para confirmar o e-mail e continuar o cadastro da sua academia em até 24 horas, use o link: {0}". O link fica no fim: `SignupEmailConfirmationIT` o acha por expressão regular.

### 4.7 Especificação

`docs/especificacao/18-cadastro-da-organizacao.md`
- **RN-CAD-02**, hoje: "CNPJ ou CPF já cadastrado gera aviso e não cria segunda organização sem confirmação. CNPJ ou CPF que já recebeu reembolso pode assinar, mas não recebe outro reembolso, e o painel é alertado." Novo: "CNPJ ou CPF já cadastrado gera aviso e não cria segunda organização sem confirmação. A conferência é feita no envio do formulário e de novo antes de cobrar: se outra organização com o mesmo documento nasceu nesse meio-tempo, o pagamento é recusado até a pessoa confirmar, e o cadastro não recebe lembrete. Se o dinheiro já estava a caminho (link aberto ou boleto gerado antes), a segunda organização não nasce e o pagamento vira divergência no painel, para devolução. CNPJ ou CPF que já recebeu reembolso pode assinar, mas não recebe outro reembolso, e o painel é alertado. (Issue 1175.)"
- **RN-CAD-03**, hoje: "Se o e-mail já tem conta, o cadastro usa a mesma conta e cria só o vínculo de Coordenador." Novo: "Se o e-mail já tem conta, o cadastro usa a mesma conta e cria só o vínculo de Coordenador; a senha de quem já tem senha não muda. Conta que nunca teve senha (convite de outra academia não aceito) passa a ativa com a senha digitada no cadastro, só depois de o e-mail ser confirmado e de a organização nascer; o convite da outra academia continua valendo e é aceito com essa senha (RN-ACE-07). Conta desativada e conta de quem está ativo na equipe da plataforma (RN-PNL-10) não abrem academia: o pagamento é recusado antes de cobrar, com a mesma resposta, sem dizer o motivo. (Issues 1175 e 1136.)"
- **RN-CAD-04**, final da segunda frase: "…com lembretes no 1º e no 5º dia; com dinheiro a devolver, é apagado depois da devolução."
- **RN-CAD-08**, acrescentar: "O limite de usos e o uso anterior pelo mesmo documento são conferidos de novo antes de pagar: se o cupom não vale mais, nada é cobrado até a tela mostrar o valor sem o desconto. Link de pagamento ou boleto já aberto mantém o valor com desconto, então o limite pode ser passado por quem já estava pagando. Desativar o cupom ou vencer a validade não tira o desconto de quem já o informou (RF-PNL-12). (Issue 1175.)"

`docs/especificacao/02-contas-e-acesso.md`
- **RN-ACE-12**, hoje: "Conta com convite não aceito ou desativada não entra; a mensagem é a mesma do erro de senha." Novo: "Conta que nunca foi ativada (só tem convite não aceito) ou desativada não entra; a mensagem é a mesma do erro de senha. Quem já tem conta ativa entra mesmo com convite de outra academia por aceitar."
- **RN-ACE-14**, última frase hoje: "Conta desativada não recebe link; conta com convite pendente recebe o convite de novo." Novo: "Conta desativada não recebe link; conta nunca ativada, com convite pendente, recebe o convite de novo; conta ativa recebe o link mesmo sem ter senha ainda (RN-PNL-11, RN-CAD-03)."

`docs/especificacao/17-painel-da-plataforma.md`
- **RN-PNL-10**, depois da frase da issue 1115: "O cadastro público também não abre academia com esse e-mail (RN-CAD-03, issue 1136)."
- **RF-PNL-12**, acrescentar: "O limite de usos é conferido de novo no pagamento (RN-CAD-08)."

### 4.8 Quem mais usa o que muda

- `SignupActivation.activate`: `SignupFirstInvoice:167` e `:241`; testes `SignupActivationIT` e `OnboardingIT` (chamam com `paid` nulo, sem cupom: sem efeito). `Paid`, `View` e `PayRequest` só são construídos em `SignupFirstInvoice` e no corpo da requisição.
- `AccountService.provisionWithHash`: só a ativação. Não muda.
- `signup_lookup`: hoje só `Signup:96`; passa a ser usada também em `REFUSAL`. `coupon_check` não muda (só `CouponCheck:37`).
- Tabela `signup`: `PlatformTerms:60`, `platform_coupons()` (V121), `platform_alerts` (V127) e `SignupEmailConfirmation` não leem as colunas novas.
- `ErrorCode`: `OpenApiContractTest` exige o enum idêntico; `catalog.test.ts` exige mensagem e passos. Os dois quebram se faltar o código novo.
- `account.status`: quem passa de `INVITED` a `ACTIVE` pela migração entra no fluxo comum de `requestReset`. Efeito lateral: em `TeacherManagement:87-88`, conta `ACTIVE` ganha o vínculo de Administrador direto, sem convite (regra atual).

### 4.9 Testes que já existem

Pela leitura, nenhum quebra: nenhum cria duas organizações com o mesmo documento sem limpar antes. Atenção a:
- `SignupIT.existingAccount`: exige `signup.password_hash` nulo para conta **com** senha. Por isso o `hasPassword`.
- `SignupCheckoutIT.reusesTheLink`: põe cupom com link cheio aberto; `couponRefusal` devolve nulo e o link é trocado como hoje.
- `SignupActivationIT.couponUse` e `PlatformCouponsIT.deactivate`: cobrem CA15 e CA16 em parte.
- `SignupBase.confirmedSignup` usa documento e e-mail fixos: acrescentar uma sobrecarga com os dois.

### 4.10 Riscos

- **Concorrência:** a trava por documento serializa duas ativações; provado com duas sessões no laboratório (a segunda espera e relê). O mesmo para o cupom de fatura zerada.
- **Equipe:** alguém promovido à equipe no mesmo instante da ativação passa. É a mesma corrida dos convites hoje; aceita.
- **Limite do cupom:** pode ser passado por links e boletos já abertos (D6).
- **Aviso de devolução perdido:** o alerta fica no painel, como hoje na fatura da assinatura.
- **Tela de volta:** quem pagou o segundo link vê "Não Concluído… Nada foi criado". Ao tentar de novo, lê que o valor será devolvido e não paga duas vezes. A #1199 pode melhorar.
- **Função `security definer`:** `coupon_use_refusal`, como `coupon_check` e `signup_lookup`, só enxerga todas as organizações se o dono das funções ignorar a RLS. Premissa que já existe no sistema.
- **Isolamento:** as conferências devolvem só um motivo, o mesmo que o formulário público já revela.
- **Mesclagem:** `openapi.yaml`, `ErrorCode.java`, `pt-BR.json` e `messages.properties` são comuns a outros itens do épico.

### 4.11 O que a #1199 recebe

- `POST /public/signup` não muda. `first-invoice` ganha `couponReason`; o corpo de `payment` ganha `confirmDuplicate`.
- `payment` pode responder 409 `SIGNUP_DOCUMENT_EXISTS` (abrir a janela que já existe e reenviar com `confirmDuplicate: true`), 409 `SIGNUP_ACCOUNT_UNAVAILABLE` e 422 `COUPON_INVALID` (consultar a fatura de novo, como em `TERMS_VERSION_CONFLICT`).
- PLA-04: depois deste item, "a senha que você cadastrou" só está errada para quem **já tinha senha**, e a API não informa isso. Um texto neutro resolve ("se você já tinha conta com este e-mail, use a senha que já tinha"); se a #1199 quiser distinguir, precisa de um campo novo aqui.

## 5. Tarefas

Em cada etapa: especificação, teste, ver falhar, corrigir. `IT=` é o valor de `-Dit.test` neste comando:
`./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`

Etapa 1 (PLA-01 e #1136):
- [x] T1: RN-CAD-03, RN-ACE-12, RN-ACE-14 e RN-PNL-10 — cobre CA19 — prova: leitura do diff.
- [x] T2: migração inteira e `signup/SignupPaymentChecksMigrationIT`, no molde de `payment/PaymentAccountMigrationIT` (esquema à parte, `target` anterior, dono sem `BYPASSRLS`). Conferir só a correção dos dados, a RLS de volta e as permissões, não o resultado de `coupon_use_refusal` — cobre CA7 — prova: `bash infra/scripts/numeracao.sh`; `IT=SignupPaymentChecksMigrationIT,SeedDataIT,HomologationSeedIT`.
- [x] T3: `ErrorCode`, `AccountService`, `Signup`, `SignupActivation` (parte da conta em `REFUSAL`, senha, auditoria), recusa em `pay` e em `apply`, textos do código novo e do e-mail — cobre CA1 a CA7 — prova: `IT=SignupIT,SignupActivationIT,SignupFirstInvoiceIT,SignupEmailConfirmationIT,AuthRoutesIT,InviteIT,OnboardingIT`.

Etapa 2 (PLA-02):
- [x] T4: RN-CAD-02 e RN-CAD-04 — cobre CA19 — prova: leitura do diff.
- [x] T5: parte do documento em `REFUSAL`, trava, `confirmDuplicate`, pagamento já marcado em `apply`, `SignupDailyJob` — cobre CA8 a CA12 — prova: `IT=SignupCheckoutIT,SignupActivationIT,SignupDailyJobIT,SignupIT,OnboardingMailJobIT`. No CA11, duas threads com largada junta chamando `activation.activate(id, null, ip)`.

Etapa 3 (PLA-05):
- [x] T6: RN-CAD-08 e RF-PNL-12 — cobre CA19 — prova: leitura do diff.
- [x] T7: `couponRefusal`, `preview`, `view`, `pay`, `Paid.discounted`, cupom em `run` — cobre CA13 a CA18 — prova: `IT=SignupFirstInvoiceIT,SignupCheckoutIT,SignupActivationIT,CouponCheckIT,PlatformCouponsIT`.
- [x] T8: contrato e catálogo completos — cobre CA19 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`; em `frontend/`: `npm run lint`, `npm run typecheck`, `npx vitest run src/components/errors/catalog.test.ts src/i18n src/features/signup src/mocks/signup.msw.test.ts`.

O código novo entra no enum do contrato e no catálogo já na T3, para cada etapa terminar verde.

## 6. Decisões

- D1 (muda o comportamento, do agente): a senha do cadastro é aplicada na ativação. Motivo: e-mail confirmado e pago. Alternativas: na confirmação do e-mail; link "crie sua senha".
- D2 (muda o comportamento, do agente): conta desativada e da equipe são recusadas no pagamento, com o mesmo código neutro, e este PR fecha também a #1136. Motivo: é a mesma condição da mesma consulta. Alternativa: deixar a #1136 para depois e tirar a parte de `platform_staff`.
- D3 (muda o comportamento, do agente): quem já está preso é resolvido pela migração, sem mexer no `AuthService`. Alternativa: `requestReset` aceitar conta convidada com vínculo ativo.
- D4 (muda o comportamento, do agente): a confirmação do CNPJ repetido vai no corpo do pagamento; a janela na tela de pagamento ficou para a #1199. Até lá a saída é refazer o cadastro. Alternativa: pôr a janela já neste item, que deixaria de ser só servidor.
- D5 (muda o comportamento, do agente): o segundo dinheiro é sempre devolvido e nunca ativa, nem depois de confirmar. Motivo: a devolução pode estar em curso. Alternativa: aproveitar o pagamento ao confirmar.
- D6 (muda o comportamento; o épico a deixou para o dono): conferir o cupom de novo no pagamento, honrando link e boleto já abertos. Alternativas: reservar na abertura; deixar como está e escrever na especificação que o limite não é rígido.
- D7 (muda o comportamento, do agente): nunca cobrar valor maior que o que a tela mostrou; por isso o 422 antes do valor cheio.
- D8 (mantém o de hoje): cupom desativado ou vencido depois do cadastro mantém o desconto. A RF-PNL-12 diz isso da desativação; a validade segue a mesma lógica.
- D9 (muda o comportamento, do agente): o e-mail de confirmação passa a dizer o que fazer se não foi você. Pode sair sem afetar o resto.
- D10 (muda o comportamento, do agente): cadastro com dinheiro a devolver não é apagado no 7º dia. Motivo: sem ele o alerta perde o nome e nunca se resolve.
- D11 (do agente): só servidor; `useSignup.ts` e MSW ficam como estão até a #1199 usar os campos novos.

## Construção

Comando dos testes de integração, numa chamada só: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`.

### Etapa 1 — conta sem senha e conta recusada

- T1 — `docs/especificacao/18-cadastro-da-organizacao.md` (RN-CAD-03), `02-contas-e-acesso.md` (RN-ACE-12, RN-ACE-14), `17-painel-da-plataforma.md` (RN-PNL-10). Prova: leitura do diff.
- T2 — `V135__signup_payment_checks.sql` e `SignupPaymentChecksMigrationIT` (dono sem superusuário e sem `BYPASSRLS`, que não vê nenhum vínculo antes da migração; RLS de volta depois; permissões do papel da API). Prova: `numeracao.sh` sem repetição; `SignupPaymentChecksMigrationIT` 2, `SeedDataIT` 30, `HomologationSeedIT` 8, sem falha.
- T3 — `ErrorCode`, `AccountService` (`hasPassword`, `firstPassword`), `Signup`, `SignupActivation` (`REFUSAL`, `refusal`, senha, auditoria), `SignupFirstInvoice` (`pay` e `apply`), `ProviderPayments.duplicate`, `messages.properties`, enum do contrato e catálogo. Prova: `SignupIT` 10, `SignupActivationIT` 16, `SignupFirstInvoiceIT` 9, `SignupCheckoutIT` 7, `SignupEmailConfirmationIT` 8, `SignupDailyJobIT` 2, `OnboardingIT` 4, `OnboardingMailJobIT` 3, `AuthRoutesIT` 19, `InviteIT` 11, sem falha; `OpenApiContractTest` 4 e `ContractRoutesTest` 3; `catalog.test.ts` e `src/i18n` 14.
- Antes da correção, os testes novos falharam pelo motivo esperado (16 de 69): conta `INVITED` depois de paga; login 401; convite da outra academia aceito com qualquer senha; hash do cadastro descartado; "Pagar" 200 para conta desativada; organização criada com a conta recusada; migração e função inexistentes.
- Proteções retiradas uma a uma, para provar que os testes negativos as pegam: sem `password_hash is null` e sem a recusa da desativada falham `accountWithPasswordIsUntouched` e `firstPasswordGuards`; sem a confirmação do e-mail, `unconfirmedEmailWritesNothing`; sem a conferência do pagamento já marcado, `paidWithAnUnavailableAccount`; sem o `no force`, `activatesWhoPaid`.

### Etapa 2 — documento repetido

- T4 — `docs/especificacao/18-cadastro-da-organizacao.md` (RN-CAD-02, RN-CAD-04). Prova: leitura do diff.
- T5 — `SignupActivation` (documento em `REFUSAL`, trava por documento), `SignupFirstInvoice` (`confirmDuplicate`, recusa por documento em `apply`), `SignupDailyJob` (lembrete e limpeza). Prova: `SignupCheckoutIT` 11, `SignupActivationIT` 18, `SignupDailyJobIT` 4, `SignupFirstInvoiceIT` 9, `SignupIT` 10, `OnboardingIT` 4, `OnboardingMailJobIT` 3, sem falha.
- Antes da correção, os 8 testes novos falharam pelo motivo esperado: duas academias com o mesmo documento (dois links pagos, boleto, duas ativações juntas), "Pagar" 200 no lugar de 409, lembrete enviado ao segundo cadastro, cadastro com dinheiro a devolver sem divergência no painel.
- Proteções retiradas uma a uma: sem a trava falha `waitsForTheSameDocument`; sem a conferência do pagamento já marcado, `secondPaymentOfTheDocument` e `paidWithAnUnavailableAccount`; sem a guarda do dinheiro a devolver, `keptWhileThereIsMoneyToReturn`; sem `activated_at is null`, `sameDocumentAtTheSameTime`.
- A prova da trava (CA11) usa duas sessões do banco: a primeira segura a trava e insere a organização, a ativação espera, e só depois do commit confere o documento. O caso das duas threads existe também, mas nos testes a aplicação tem uma conexão só, então ele não prova a trava.

### Etapa 3 — limite do cupom

- T6 — `docs/especificacao/18-cadastro-da-organizacao.md` (RN-CAD-08) e `17-painel-da-plataforma.md` (RF-PNL-12). Prova: leitura do diff.
- T7 — `SignupFirstInvoice` (`couponRefusal`, `preview`, `view` com `couponReason`, `pay`) e `SignupActivation` (`Paid.discounted`, cupom travado e conferido na fatura zerada). Prova: `SignupFirstInvoiceIT` 15, `SignupCheckoutIT` 13, `SignupActivationIT` 19, `CouponCheckIT` 4, `PlatformCouponsIT` 9, sem falha (sobre a ordem desta última, ver "Achado fora do item").
- T8 — `docs/openapi.yaml` (descrições, `couponReason`, `confirmDuplicate`, 409 e 422 de `payment`) e `pt-BR.json` (`SIGNUP_DOCUMENT_EXISTS`, `COUPON_INVALID`). Prova: `OpenApiContractTest` 4 e `ContractRoutesTest` 3; `npm run lint` e `npm run typecheck` sem erro; Vitest 83 em 13 arquivos (`catalog.test.ts`, `src/i18n`, `src/features/signup`, `signup.msw.test.ts` e, por lerem o contrato, `msw.test.ts` e `semWhatsapp.test.ts`).
- Antes da correção, 9 de 47 falharam: "Pagar" 200 no lugar de 422 (cupom de 20% e de 100%, e o mesmo documento de novo), campo `couponReason` inexistente, fatura zerada que não esperava o cupom, desconto dado a quem pagou o valor cheio. CA14, CA15, CA16 e CA18 pararam nesse campo (CA15 e CA16 são de não regressão).
- Proteções retiradas uma a uma: sem a trava do cupom ou sem a conferência na fatura zerada falha `freeInvoiceWaitsForTheCoupon`; dando o desconto a todo pagamento, `fullPriceOnlyAfterTheScreenShowsIt`, `couponOncePerDocument` e `fullPriceLinkStaysFullPrice`; sem honrar o link aberto, `openLinkKeepsTheDiscount`; cobrando o valor cheio sem avisar, `couponLimitIsCheckedAgain` e mais três; com o link de valor cheio devolvendo o desconto, `fullPriceLinkStaysFullPrice`.

### Desvios do plano

- `ProviderPayments.duplicate` é novo: `apply` pergunta se o pagamento já foi marcado antes de tentar ativar. O plano punha isso na T5; entrou na T3, porque a conta recusada precisa da mesma proteção.
- Em `apply`, o pagamento é marcado como duplicado antes de a cobrança ser cancelada; o plano fazia o contrário. Se o processo parar entre as duas, a cobrança continua em aberto e a conciliação volta a ela; na outra ordem, o dinheiro aprovado ficaria sem registro.
- `REFUSAL` só olha o documento enquanto o cadastro não foi ativado: a organização do próprio cadastro não é "outra", e quem clicasse em "Pagar" no instante da ativação leria que o documento já existe.
- `SignupBase` limpa também `login_attempt`, porque os testes novos fazem login.

### Riscos aceitos

- Recusa, `confirmDuplicate: true` e um segundo aviso do mesmo pagamento no mesmo instante: entre a recusa e a marca, o aviso ainda poderia ativar. O dinheiro não se perde: ou ativa, ou fica a devolver.

### Achado fora do item

`PlatformCouponsIT.deactivate` falha quando `SeedDataIT` roda logo antes: ele deixa no banco os três cupons de `infra/seed/35-cadastro.sql`, e a base dos testes do painel (`AuthBase.baseClean`) só limpa depois de cada teste, não antes do primeiro. Medido: falha igual na `dev` sem este item (`c4eb79c8`), na mesma ordem, e passa (9 de 9) com este item quando roda antes do `SeedDataIT`. Não foi corrigido aqui; pode aparecer no CI, porque a ordem das classes é a do sistema de arquivos. Os testes do cadastro limpam antes e depois de cada caso e passam logo depois do seed.

`TrialPage.test.tsx`, "CA2" (tela da #155), reprovou o job `frontend` deste PR. O teste achava o título antes de o endereço antigo passar ao atual; a troca carrega a página de novo, e o título achado saía da tela antes da conferência. Medido no código sem este item: 97 falhas em 100 aberturas, e nenhuma em 100 com a ordem trocada. **Corrigido aqui**, só no teste (confere o endereço e depois o título), porque reprovaria qualquer PR ao acaso. A tela não muda; o recarregamento que o visitante vê ficou registrado na #1200.

Testes do item, na versão final: 159 de integração em 15 classes, só com a falha de ordem acima; 7 rápidos de contrato; 83 do front.

## Verificação

### Rodada 1 — OK

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA5 | PASSOU | `SignupActivationIT`: `passwordlessAccountEnters` (convite pendente, vencido, cancelado e sem convite), `invitedBetweenSignupAndPayment`, `otherInviteIsAcceptedWithTheSignupPassword`, `accountWithPasswordIsUntouched` e `unconfirmedEmailWritesNothing` |
| CA6 | PASSOU | `SignupFirstInvoiceIT.unavailableAccount` (corpo idêntico nos dois casos) e `formerStaff`; `SignupCheckoutIT.paidWithAnUnavailableAccount` |
| CA7 | PASSOU | `SignupPaymentChecksMigrationIT`, com dono sem superusuário e sem `BYPASSRLS`; `AuthRoutesIT` para o link de nova senha |
| CA8 e CA10 | PASSOU | `SignupCheckoutIT`: `sameDocumentNeedsConfirmation`, `secondPaymentOfTheDocument` e `secondBoletoOfTheDocument` |
| CA9 e CA12 | PASSOU | `SignupDailyJobIT`: `noReminderForWhatIsRefused` e `keptWhileThereIsMoneyToReturn` |
| CA11 | PASSOU | `SignupActivationIT`: `sameDocumentAtTheSameTime` e `waitsForTheSameDocument` (duas sessões do banco) |
| CA13, CA14, CA16 a CA18 | PASSOU | `SignupFirstInvoiceIT`, casos "CA13" a "CA18"; a fatura zerada em `SignupActivationIT.freeInvoiceWaitsForTheCoupon` |
| CA15 | PASSOU | `SignupCheckoutIT.openLinkKeepsTheDiscount` e `fullPriceLinkStaysFullPrice` |
| CA19 | PASSOU | leitura do diff das oito regras; `OpenApiContractTest`, `ContractRoutesTest` e `catalog.test.ts` |

Comandos, com a `dev` (`98543c74`) já trazida: `./backend/mvnw -f backend/pom.xml verify "-Dit.test=<15 classes do item e vizinhas>" -Djacoco.skip=true` → 268 testes rápidos e 159 de integração, 0 falhas. Em `frontend/`: `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:estrutura` (1.020) e `npx vitest run` dos textos, do catálogo de erros, do cadastro e do contrato (83), 0 falhas. `bash infra/scripts/numeracao.sh` → sem repetição. Nenhuma tela muda, então não há visual nem e2e do item.

Leitura do diff: a senha só entra em conta que nunca teve uma, do mesmo e-mail confirmado e na transação em que a academia nasce; a recusa marca o pagamento antes de cancelar a cobrança, e o aviso repetido não ativa; a função nova do banco devolve só o motivo, nunca dado de outra organização.

Mudou na verificação: a recusa da conta dizia "Nada foi cobrado.", o que seria falso para quem pagou por um link aberto antes. A frase saiu, e um dos passos avisa que o valor já pago será devolvido.

`PlatformCouponsIT.deactivate` passou porque rodou antes do `SeedDataIT`. A dependência de ordem continua registrada na issue técnica de testes (#1193).

CI, primeira execução: `frontend` reprovou só no `TrialPage.test.tsx`, instável e fora do item (ver "Achado fora do item"). Com a correção do teste: `npx vitest run src/features/trial/TrialPage.test.tsx`, 12 execuções com quatro processos ao mesmo tempo, 0 falhas.
