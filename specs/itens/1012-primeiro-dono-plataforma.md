# 1012 · RN-PNL-11 · Primeiro Dono da plataforma na produção

Origem: issue #1012 (decisão do dono de 21/12/2026, PR #1009).
Tempos: especificar 8 · construir 5 · verificar 5 (regressão 3) · entregar 2

## 1. Objetivo

A produção nasce sem equipe e não recebe seed (#192). Na subida do back-end, sem Dono ativo, a conta do e-mail informado em `PLATFORM_OWNER_EMAIL` passa a ser o Dono, para alguém conseguir entrar no Painel sem alterar o banco à mão.

Fora: convite e desativação da equipe (RF-PNL-11, #145), envio real de e-mail (#176), ligar a produção (#192), qualquer tela ou rota.

Telas que este item pode mudar: nenhuma.

## 2. Requisitos

- R1. Na subida, sem Dono ativo e com `PLATFORM_OWNER_EMAIL` preenchida, a conta daquele e-mail vira Dono, uma vez só, com auditoria (ator `PLATFORM_OWNER`). (RN-PNL-11)
- R2. Com um Dono ativo, a variável é ignorada, mesmo trocada. (RN-PNL-11)
- R3. Variável vazia: nada acontece e a subida não falha.
- R4. A senha é definida pela própria pessoa e as duas etapas são exigidas no primeiro acesso. (RN-ACE-17, RN-PNL-10; D1)
- R5. Conta já existente vira Dono sem mudar a senha; conta que não pode ser da equipe não é promovida. (RN-PNL-10; D2)
- R6. A variável está documentada, sem valor real; nenhuma senha, código ou e-mail vai para o log. (RNF-11)

## 3. Critérios de aceite

- CA1 (R1). Sem Dono e e-mail sem conta: roda duas vezes; existe uma conta `ACTIVE` sem senha, uma linha `OWNER` ativa em `platform_staff` e uma só linha de auditoria `platform_staff.owner_bootstrapped`, com `actor_type = PLATFORM_OWNER` e sem organização.
- CA2 (R2). Com Dono ativo e outro e-mail na variável: nenhuma conta, linha de equipe ou auditoria nova.
- CA3 (R1, R2). Só há Dono inativo (ou só Suporte): o e-mail informado vira Dono ativo, inclusive quando é o da própria linha inativa ou do Suporte.
- CA4 (R3). Variável vazia ou só com espaços: nada é gravado e o contexto sobe.
- CA5 (R4). Conta criada pelo item: "Esqueci minha senha" envia o link, a senha é definida, a sessão traz `platform.role = OWNER` e a rota do painel responde 403 `TWO_FACTOR_SETUP_REQUIRED` até as duas etapas serem ativadas; depois, 200.
- CA6 (R5). E-mail com conta sem vínculo (maiúsculas diferentes): vira Dono com o mesmo `password_hash` e nenhuma conta nova. Se a conta estava `INVITED` (sem vínculo pendente), passa a `ACTIVE`.
- CA7 (R5). E-mail de conta desativada, de conta com vínculo ativo ou pendente, ou valor sem `@`: nada é gravado, sai um aviso no log sem o e-mail e a subida segue.
- CA8 (R6). `infra/.env.example` traz `PLATFORM_OWNER_EMAIL=` vazio e os READMEs explicam o uso.

## 4. Plano técnico

**Dados.** Sem migração. O papel operacional só lê `platform_staff` (V96), então a gravação usa a fonte de dados do Flyway (`flyway.getConfiguration().getDataSource()`, papel de migração), sem dar privilégio novo à API.

**Back-end.** Criar `backend/src/main/java/br/com/ctcore/platform/FirstOwnerBootstrap.java`: `ApplicationRunner` com o e-mail de `ctcore.platform.owner-email` e um método `run(String email)` para o teste.
- E-mail em branco: retorna sem abrir conexão (contextos sem banco continuam subindo; usar `ObjectProvider<Flyway>` ou `@Lazy`).
- Uma transação sobre essa fonte (`DataSourceTransactionManager` + `TransactionTemplate` locais, `JdbcClient.create(ds)`): `pg_advisory_xact_lock` (duas instâncias subindo), confere Dono ativo (`role = 'OWNER' and active` e conta não desativada), acha a conta por `lower(email)`.
- Conta nova: `insert into account (email, name, status)` com `ACTIVE`, sem senha, nome = parte do e-mail antes do `@`.
- Conta existente: recusar `DEACTIVATED` ou com `account_link` `ACTIVE`/`PENDING`. `account_link` tem row-level security: definir `app.account_id` na transação (`set_config`, como `AccountTransactions`) antes de consultar, para valer também se o papel de migração não ignorar a RLS.
- `insert into platform_staff ... on conflict (account_id) do update set role = 'OWNER', active = true`.
- Auditoria pelo próprio `AuditService`, instanciado com o `JdbcClient` dessa fonte (continua sendo o único caminho de escrita, RN-AUD-02): ator `new AuditActor(PLATFORM_OWNER, null, "PLATFORM_OWNER")`, como em `subscription/Prices.java`, ação `platform_staff.owner_bootstrapped`, entidade `platform_staff`, id da conta.
- Log: só o resultado e o id da conta, nunca o e-mail.
- `application.yml`: `ctcore.platform.owner-email: ${PLATFORM_OWNER_EMAIL:}` ao lado de `suggestions-email`.

**Reutilizado sem mudar:** `AuthService.requestReset/reset` (senha), `TwoFactorService.requiredFor` (já inclui a equipe), `SessionService` (área `PLATFORM` para equipe sem vínculo), `AuditService`.

**API, front-end, OpenAPI, MSW.** Não mudam.

**Documentos.** `docs/especificacao/17-painel-da-plataforma.md` (RN-PNL-11, D1 e D2), `infra/.env.example`, `README.md` ("Ambientes"), `backend/README.md` (tabela de variáveis).

**Segurança e riscos.** Quem controla as variáveis da hospedagem e a caixa do e-mail controla o primeiro Dono; é o nível de confiança que já existe. Em produção sem e-mail real (#176), a conta é criada mas a senha só pode ser definida quando o e-mail funcionar; como o link é pedido quando a pessoa quiser, nada expira. Se o Flyway usar outra fonte no futuro, a gravação falha na subida (visível), nunca em silêncio.

## 5. Tarefas

- [x] T1. Atualizar a RN-PNL-11 na especificação com D1 e D2. Existe porque a regra muda antes do código. Prova: diff.
- [x] T2. Criar `FirstOwnerBootstrap` e a propriedade no `application.yml`. CA1, CA2, CA3, CA4, CA6, CA7. Prova: T3.
- [x] T3. Criar `backend/src/test/java/br/com/ctcore/identity/FirstOwnerBootstrapIT.java` (estende `AuthBase`; limpeza própria com `truncate account, audit_log cascade`, desligando os gatilhos da auditoria, sem `delete` tabela a tabela novo), um teste por CA1 a CA7 citando RN-PNL-11. Inclui o isolamento entre perfis do CA5/CA7 (conta de organização não vira equipe). Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=FirstOwnerBootstrapIT -Djacoco.skip=true`.
- [x] T4. Documentar a variável em `infra/.env.example` (vazia), `README.md` e `backend/README.md`, dizendo que a senha vem de "Esqueci minha senha" e depende do e-mail real em produção. CA8. Prova: diff.

## 6. Decisões

- D1 (comportamento; decidido pelo agente). **Como o primeiro Dono define a senha.** Opções: (a) link de uso único no log da subida; (b) variável com senha inicial; (c) conta sem senha e "Esqueci minha senha" (RN-ACE-11). Escolhida (c): nenhum segredo em log (RNF-11 proíbe token) nem em variável, nada expira se a pessoa demorar, e não há código novo. Alternativa (a), sugerida como exemplo na issue: serve sem e-mail real, mas grava um token no log e, perdido o prazo, cairia em (c) do mesmo jeito. Suposição: a produção só é usada com e-mail real (#176); se precisar do Painel antes, troca-se para (a).
- D2 (comportamento; decidido pelo agente). **E-mail que já tem conta.** Vira Dono sem mudar a senha. Não é promovida a conta desativada nem a que tem vínculo ativo ou pendente com organização: a RN-PNL-10 diz que a conta da equipe não tem vínculo, e com vínculo a sessão nem abriria o Painel (`SessionService`). Alternativa: promover mesmo assim, o que deixaria um Dono que não entra.
- D3. Nome da variável: `PLATFORM_OWNER_EMAIL`, no padrão de `PLATFORM_SUGGESTIONS_EMAIL`.
- D4. Gravação pelo papel de migração no Java, e não função `security definer`: a função daria ao papel da API um caminho para criar Dono.
- D5. "Dono ativo" é linha `OWNER` ativa de conta não desativada. Nome inicial da conta nova é a parte do e-mail antes do `@` (editável em Minha conta).

## Construção

- T1. `docs/especificacao/17-painel-da-plataforma.md` (RN-PNL-11 com D1 e D2). Prova: diff.
- T2. `backend/src/main/java/br/com/ctcore/platform/FirstOwnerBootstrap.java` (novo) e `ctcore.platform.owner-email` em `application.yml`. Prova: T3.
- T3. `backend/src/test/java/br/com/ctcore/identity/FirstOwnerBootstrapIT.java` (novo, CA1 a CA7). Comando: `mvnw verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=FirstOwnerBootstrapIT -Djacoco.skip=true`: 7 testes, 0 falhas.
- T4. `infra/.env.example`, `README.md` ("Ambientes") e `backend/README.md` (tabela de variáveis). CA8. Prova: diff.

Testes rápidos do back-end (`mvnw test`, inclui o teste de contrato): 243, 0 falhas. A regressão completa (`verify` com JaCoCo) fica para o CI. Front não tocado.

Desvios: nenhum. Arquivos contáveis: 3.

## Verificação

### Rodada 1 — OK — c5d246bb546c6d2f7524256cc938e73312011d60

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `createsTheFirstOwnerOnce`: duas execuções, uma conta ativa sem senha, um `OWNER`, uma auditoria `PLATFORM_OWNER` sem organização |
| CA2 | PASSOU | `activeOwnerWins` |
| CA3 | PASSOU | `inactiveOwnerAndSupportDoNotCount` |
| CA4 | PASSOU | `blankDoesNothing`; o contexto dos IT sobe com a variável vazia |
| CA5 | PASSOU | `passwordAndTwoStepOnFirstAccess`: link enviado, senha definida, 403 `TWO_FACTOR_SETUP_REQUIRED`, depois `OWNER` e 200 |
| CA6 | PASSOU | `existingAccountKeepsPassword` |
| CA7 | PASSOU | `refusedAccounts`: nada gravado, aviso sem o e-mail |
| CA8 | PASSOU | diff: `infra/.env.example` vazio, `README.md` e `backend/README.md` |

Comandos: `mvnw test` (243 testes, 0 falhas, inclui contrato); `mvnw verify -Dit.test=FirstOwnerBootstrapIT -Djacoco.skip=true` (7, 0 falhas). `verify` completo e JaCoCo ficam para o CI. Front não tocado; nenhuma tela ou rota.

Conferido no código: `audit_log` e `account_link` têm RLS forçada, e a gravação atende às políticas mesmo com papel de migração sem `BYPASSRLS` (auditoria sem organização; `app.account_id` definido antes da consulta). Os IT rodam o Flyway com o usuário do container, então isso foi conferido por leitura, não por teste.

Achados obrigatórios: nenhum.

Sugestão: na RN-PNL-11, o trecho de D1 e D2 ficou antes de "(Decisão do dono de 21/12/2026.)" e parece decisão do dono; marcar que essa parte foi decidida pelo agente.

Resultado: **OK**.

## Entrega

Cria a conta do Dono da plataforma no primeiro arranque, a partir da variável `PLATFORM_OWNER_EMAIL` (RN-PNL-11). Sem variável ou com ela vazia, nada acontece.

- Conta nova: cria a conta sem senha, com nome inicial igual à parte do e-mail antes do `@`, e a vincula como `OWNER` da plataforma; grava auditoria `PLATFORM_OWNER` sem organização. Quem entra define a senha por "Esqueci minha senha" e passa pela autenticação de dois fatores no primeiro acesso.
- E-mail que já tem conta: vira Dono sem mudar a senha (D2). Não é promovido se estiver desativado ou com vínculo ativo ou pendente com organização.
- Se já existe Dono ativo, não faz nada; roda uma vez por subida, então a segunda subida não duplica.

Verificação: `FirstOwnerBootstrapIT` (7 testes, CA1 a CA7) e `mvnw test` (243 testes, 0 falhas, inclui contrato). Regressão completa (`verify` com JaCoCo) fica para o CI do PR. Sem tela nova nem rota: front não tocado.

Decisões do agente: D1 (senha por "Esqueci minha senha", sem token em log nem variável com senha) e D2 (e-mail já existente vira Dono sem mudar a senha). Ambas registradas na RN-PNL-11 e na seção Decisões.

Limitação: a produção só é usada com e-mail real (#176). Se o Painel for preciso antes, D1 troca para link de uso único.

Conferido por leitura, não por teste: a gravação atende às políticas de RLS de `audit_log` e `account_link` com o papel de migração (os IT rodam com o usuário do container).