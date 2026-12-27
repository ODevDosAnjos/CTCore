# 1195 — Preparo da produção: destino da API, trava do seed, papel do banco e variáveis obrigatórias

Origem: issue #1195 (épico #1170), chave G3. Branch: `item/1195-preparo-producao`, a partir de `epico/1170-correcoes`.
Tempos: especificar não registrado · construir não registrado · verificar roda no PR final · entregar pela coordenação

Plano aprovado pela coordenação em 27/12/2026, com ajustes já incorporados aqui (seção 8).

**Tamanho:** médio, um PR em 4 etapas (um commit cada), cerca de 18 arquivos. Sem migração, contrato, mock nem tela. 

## 1. Objetivo e fora do escopo

Fechar os quatro caminhos pelos quais um erro de configuração faria a produção falar com o staging, perder os dados, perder proteções do banco ou subir com valor de desenvolvimento. O staging continua subindo sem nenhuma variável nova.

Fora do escopo: hospedagem, `main`, publicação e criação do papel na produção (#192); ambiente local, Mailpit, armazenamento e "Sistema inteiro" no README (#1201); `suggestion-status.sh`, que tem a mesma trava por "prod", mas só muda a situação de uma sugestão.

## 2. Requisitos

- **R1** O destino do `/api` vem de `CTCORE_API_URL`; sem ela, a publicação falha (INF-02).
- **R2** O seed que apaga só roda em banco que se declara de homologação; sem declaração, recusa (INF-05).
- **R3** Rodar `prepare-runtime-db.sh` de novo não muda permissão nenhuma (INF-07).
- **R4** A recriação da homologação deixa as permissões que as migrações definem (achado deste plano, 4.4).
- **R5** Fora do perfil `local`, o servidor não sobe com endereço local, credencial padrão ou papel que ignora a RLS, e diz qual variável corrigir (INF-08).

## 3. Critérios de aceite

Todos falham hoje, menos CA2, CA8 e CA13, que protegem o que já funciona.

- **CA1** Dado o aplicativo sem `CTCORE_API_URL` na `main`, em produção de branch que não seja a `dev` ou em branch desconhecida, quando `vercel.ts` é avaliado, então falha citando o nome. Com ela, o destino é o valor dado.
- **CA2** Dado o aplicativo sem a variável, na `dev` ou na prévia de outra branch conhecida que não seja a `main`, então o destino é o staging, como hoje.
- **CA3** Dado um banco sem declaração e sem histórico do seed, quando roda `seed.sh --url` ou a API com `CTCORE_SEED=homologacao`, então recusa e nada é apagado. Vale também para banco vazio.
- **CA4** Dado um banco declarado `homologacao`, então o seed roda. Declaração com outro valor, ou com mais de uma linha, recusa.
- **CA5** Dado o banco atual do staging (sem declaração, com linha em `ctcore_seed_state`), quando a API sobe, então ele é reconhecido e o seed segue. Nem a API nem as migrações criam a declaração.
- **CA6** Dado um banco **declarado** cuja recriação falhou no meio, quando a API sobe de novo com o arquivo corrigido, então o seed roda (a declaração sobrevive ao `clean`).
- **CA7** Dado `ctcore.env=production` ou `CTCORE_ENV=production`, então recusa mesmo com a declaração.
- **CA8** A fumaça e o CI continuam rodando (4.3).
- **CA9** Dado um banco preparado e migrado, quando o preparo roda de novo, então são iguais, antes e depois: permissões de tabela, de coluna e de função, permissões padrão e atributos do papel.
- **CA10** Dado um banco já migrado sem o papel, quando o preparo roda, então recusa e explica que o papel precisa existir antes da primeira migração.
- **CA11** Dada a segunda recriação da homologação, então `ctcore_app` tem as mesmas permissões que teria num banco só migrado, inclusive as de coluna.
- **CA12** Dado o servidor fora do `local` e sem `CTCORE_SEED`, com qualquer problema da tabela 4.5, então não sobe, não migra, e a mensagem lista **todas** as variáveis com problema, sem nenhum valor.
- **CA13** Dado o mesmo servidor com `CTCORE_SEED=homologacao`, então sobe e registra a lista como erro no log.
- **CA14** Dado papel com superusuário ou `BYPASSRLS`, ou o mesmo usuário na API e na migração, então conta como problema.

## 4. Plano técnico

### 4.1 Destino da API (R1) · `frontend/vercel.ts`

Causa: `vercel.ts:41` tem a URL fixa e `publicacao.test.ts:68` a confirma.

- `aplicativo()` usa `${destinoDaApi(process.env)}/api/:path*`. A função é pura: recebe o ambiente e devolve o endereço ou lança erro com o nome da variável.
- Sem a variável, vai para o staging só quando `VERCEL_GIT_COMMIT_REF` é `dev`, ou é outra branch conhecida, diferente de `main`, com `VERCEL_ENV=preview`. O resto falha.
- O valor precisa ser `https://<endereço>`, sem caminho; a barra final é tolerada.
- A URL do staging já é pública no repositório.
- As duas variáveis de sistema existem no build e em execução, com "Enable access to System Environment Variables" ligado no projeto ([documentação da Vercel](https://vercel.com/docs/environment-variables/system-environment-variables)). `VERCEL_ENV` é `production`, `preview` ou `development`. A primeira publicação de um projeto novo é sempre `production`, em qualquer branch ([ambientes](https://vercel.com/docs/deployments/environments)): cai na recusa, como deve.
- `publicacao.test.ts`: `configuracao()` passa a limpar também `CTCORE_API_URL`, `VERCEL_ENV` e `VERCEL_GIT_COMMIT_REF`; "CA2, CA8" e o último `it.each` recebem a variável; entram CA1 e CA2.

### 4.2 Trava do seed (R2)

Causa: `seed.sh:22-29` procura "prod" e `HomologationSeed.java:52` procura `production`. As duas recusam só o que reconhecem como produção, e nada grava essa marca.

**Declaração dentro do banco**, fora do `public`, porque o `clean` do Flyway apaga o `public`. Arquivo novo `infra/scripts/declarar-homologacao.sql`:

```sql
create schema if not exists ctcore_meta;
create table if not exists ctcore_meta.environment (name text primary key);
insert into ctcore_meta.environment (name) values ('homologacao') on conflict do nothing;
```

O papel da API não recebe acesso ao esquema. Descartados:
- `ctcore.env=homologacao` no banco: desde o PostgreSQL 15, gravar parâmetro próprio com `alter database` costuma exigir superusuário, que banco gerenciado não dá. As recusas por `production` ficam como segunda barreira;
- variável de ambiente: é o que se copia por engano junto com `CTCORE_SEED`.

**Regra, igual no script e na API.** Recusa se houver marca `production`. Aceita se `ctcore_meta.environment` tiver exatamente a linha `homologacao`. Sem essa tabela, aceita se `ctcore_seed_state` tiver linha. O resto recusa.

Por que `ctcore_seed_state` vale como prova: só o `HomologationSeed` cria essa tabela, e toda subida que termina com `CTCORE_SEED` deixa a linha (`HomologationSeed.java:59-70`). Se o staging está no ar com essa variável, já tem a prova e não precisa de ação.

- `HomologationSeed.run()`: a conferência passa para **depois** da trava consultiva, senão outra instância no meio do `clean` pareceria não declarada. Reconhecido só pelo histórico, avisa no log para declarar o banco. A API nunca cria a declaração. A recusa lança exceção, como hoje, e a mensagem cita o arquivo SQL.
- `seed.sh --url`: mesma regra, com `to_regclass` antes de cada leitura, para tabela ausente não virar erro. Conferir antes de montar o `truncate`. A recusa por "prod" continua.
- `seed.sh` sem `--url`: não muda. Usa o contêiner do compose, não trunca e só acrescenta.

### 4.3 Como cada ambiente de teste se declara

| Quem usa o seed | Como declara |
| --- | --- |
| Fumaça (`frontend/fumaca/rodar.mjs`), local e no job `smoke` | Na etapa "banco", depois de `prepare-runtime-db.sh`, aplica `declarar-homologacao.sql` com `docker compose exec` no projeto `ctcore-fumaca`, como já faz com `25-duas-etapas-local.sql`. O banco nasce vazio e sem isso seria recusado |
| `HomologationSeedIT` | `newDb()` aplica o mesmo arquivo; os casos de recusa usam banco sem ele |
| `SeedDataIT`, `SeedLoginIT` | Nada: aplicam os arquivos direto no Testcontainers, sem passar pela trava |
| `seed.test.sh` (job `security`) | `psql` simulado, com respostas para declarado, só com histórico e sem nada |
| e2e e visual | Nada: rodam com MSW, sem servidor nem seed |
| Staging | Quem cuida da hospedagem roda o SQL antes do merge ("Antes do merge na dev"); sem isso, é reconhecido pelo histórico |

### 4.4 Papel do banco (R3 e R4)

**Causa de R3.** `prepare-runtime-db.sh:31` concede as quatro operações em todas as tabelas; as linhas seguintes retiram só parte de quatro delas. As migrações revogam de quem **já tem** permissão no momento em que rodam (`role_table_grants`), então nada refaz a revogação depois.

**Solução.** O SQL sai do script para `infra/scripts/prepare-runtime-db.sql` (o teste e a #192 usam o mesmo arquivo; o `.sh` só o envia ao contêiner):
- saem o `grant ... on all tables` e os quatro `revoke`;
- ficam a criação e os atributos do papel, `connect`, `usage` e as permissões padrão, que dão CRUD às tabelas novas e são o mesmo mecanismo da recriação da homologação;
- havendo tabela no `public` e nenhuma permissão de tabela para o papel, recusa (CA10). Conceder tudo ali é justamente o defeito.

Descartado: repetir no script a lista das revogações. Ela envelhece a cada migração, e foi assim que `modality` quebrou.

**Revogações das migrações, até a V148** (retrato de hoje, só para consulta; o código não depende desta lista; tabelas; o papel fica com o que não está listado):

| Situação final do papel | Tabelas (migração) |
| --- | --- |
| Só leitura | `admin_seat_log` (V93), `platform_feature` (V102) |
| Lê e insere | `modality` (V19, V125), `plan_value_history` (V31), `terms_version` (V38), `receipt` (V39), `charge_reminder` e `sms_log` (V43), `announcement_read` (V44), `term_acceptance` e `modality_confirmation` (V48), `announcement_dismissal` (V51), `payment_refund` (V85), `audit_log` (V90), `subscription_refund` (V93), `funnel_event` (V96), `signup_attempt` (V98), `platform_document` e `platform_document_acceptance` (V130) |
| Lê e insere; altera só algumas colunas | `payment` (V39, V85: `status`), `suggestion` (V107, V108: `status`, `updated_at`) |
| Lê, insere e apaga | `modality_default_level` (V20, V125), `announcement_class` (V45), `signup_acceptance` (V101), `announcement_student` (V117) |
| Lê, insere e apaga; altera só algumas colunas | `signup` (V98, V100, V101, V135), `signup_confirmation` (V100, V101), `signup_charge` (V101, V127) |
| Tudo, menos apagar | `student` e `student_guardian` (V29), `enrollment` e `enrollment_modality` (V33), `benefit` (V34), `student_graduation` e `enrollment_start` (V36), `charge` e `receipt_counter` (V39), `notification` e `notification_preference` (V47), `portal_request` (V49), `payment_proof` (V50), `payment_attempt`, `payment_attempt_charge`, `payment_notice`, `payment_duplicate` e `payment_alert` (V81), `account_deletion_request` (V92), `platform_staff` (V96, V126), `coupon` (V98, V121), `platform_notice` (V103), `payable` (V105), `provider_payment` e `invoice_attempt` (V127), `payment_account` (V128), `import_batch` e `import_batch_item` (V132) |

`announcement` perdeu a alteração na V44 e a recuperou na V45. V136 a V148 não mudam permissão de tabela. As revogações de função (`from public`, da V52 à V138) não são tocadas pelo script. O `HomologationSeed` também retira tudo de `ctcore_seed_state`, e o script de hoje devolvia.

O teste compara o banco inteiro, não esta lista; assim cobre as próximas migrações.

**Causa de R4, achada no plano.** `HomologationSeed.restoreGrants` (`:151-157`) roda depois do `clean` e da migração: retira tudo de todas as tabelas e devolve só o que existia **antes**, no nível de tabela. No PostgreSQL, revogar na tabela revoga também nas colunas. Depois de uma recriação, somem:
- as permissões de coluna em `signup`, `signup_charge`, `signup_confirmation`, `payment` e `suggestion`: confirmar o e-mail, ativar o cadastro e estornar passam a falhar por permissão;
- todo acesso às tabelas criadas pelas migrações daquela mesma subida.

O épico muda `infra/seed/18` e `19`, então o merge na `dev` vai recriar o banco do staging e acionar isso (se já não estiver assim hoje).

**Solução.** Apagar `grants()` e `restoreGrants()`. Antes do `clean`, com `runtimeUser` preenchido, refazer as permissões padrão do papel: retirar todas e conceder só CRUD. As migrações fazem o resto, como num banco novo. O `revoke all on ctcore_seed_state` fica. CA6 do `HomologationSeedIT` ("sem DELETE em student") continua valendo, agora pela V29.

### 4.5 Conferência na partida (R5) · `config/EnvironmentGuard.java` (novo)

Causa: `application.yml` traz padrões de desenvolvimento para tudo, e só a chave das duas etapas derruba a subida.

`ApplicationContextInitializer` registrado em `CtcoreApplication`, para rodar **antes** de qualquer migração. `main` passa a montar o `SpringApplication` num método `application()`, que o teste também chama. Os `@SpringBootTest` não passam por `main`, então a suíte não muda.

| Problema | Variável citada |
| --- | --- |
| `ctcore.app.base-url` vazio, sem `https` ou local | `APP_BASE_URL` |
| host do banco local | `DB_HOST` |
| senha da API vazia ou igual a `ctcore_app_dev` | `DB_RUNTIME_PASSWORD` |
| senha da migração vazia ou igual a `ctcore_dev` | `DB_MIGRATION_PASSWORD` |
| usuário da API igual ao da migração | `DB_RUNTIME_USER` |
| endereço dos arquivos vazio ou local | `STORAGE_ENDPOINT` |
| `dev` ou `dev-secret`, ou vazio | `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` |
| chave vazia | `TWO_FACTOR_ENCRYPTION_KEY` |
| papel da API com `rolsuper` ou `rolbypassrls` | `DB_RUNTIME_USER` |

- "Local" é `localhost`, `127.*`, `0.0.0.0`, `::1` e `host.docker.internal`. Endereço que não dá para interpretar conta como problema.
- O papel é lido com uma conexão curta, com as credenciais da API: `select rolsuper or rolbypassrls from pg_roles where rolname = current_user`. Só conecta se não houver problema de banco na lista. Falha de conexão entra como problema, citando `DB_HOST` e `DB_RUNTIME_*`, sem o texto do erro.
- **Perfil `local`:** não confere nada.
- **`CTCORE_SEED=homologacao`:** registra a lista como erro no log e segue. Sem isso o staging poderia cair no merge, porque daqui não dá para saber se ele tem armazenamento ou papel próprio. Não abre brecha na produção: com essa variável copiada para lá, o seed recusa o banco não declarado e a API não sobe.
- **Treino do CDS** (`backend/Dockerfile`): sobe por `main`, sem banco nem variáveis, e quebraria a imagem. A conferência é pulada quando `SpringProperties.getProperty("spring.context.exit")` é `onRefresh`; nesse modo o processo termina antes de atender. O Dockerfile não muda.
- A mensagem nunca traz valor, só nomes.

Não entram, por terem padrão seguro ou sem risco: `TRUSTED_PROXY_HOPS`, `FRONT_PROXY_SECRET`, `PLATFORM_OWNER_EMAIL`, `POSTAL_CODE_MODE`. `PLATFORM_SUGGESTIONS_EMAIL` tem padrão fictício e fica na lista da #192, sem derrubar a subida.

### 4.6 Arquivos

| Arquivo | Mudança |
| --- | --- |
| `frontend/vercel.ts`, `frontend/src/site/publicacao.test.ts` | 4.1 |
| `infra/scripts/declarar-homologacao.sql` (novo), `seed.sh`, `seed.test.sh` | 4.2 |
| `backend/.../seed/HomologationSeed.java`, `HomologationSeedIT` | 4.2 e 4.4 |
| `frontend/fumaca/rodar.mjs` | aplica a declaração |
| `infra/scripts/prepare-runtime-db.sql` (novo), `prepare-runtime-db.sh` | 4.4 |
| `backend/.../db/RuntimeRoleIT.java` (novo) | CA9 e CA10 |
| `backend/.../config/EnvironmentGuard.java` (novo), `CtcoreApplication.java` | 4.5 |
| `EnvironmentGuardTest`, `EnvironmentGuardIT`, `db/Privileges.java` (novos) | CA12 a CA14; a comparação de permissões dos dois ITs |
| `infra/scripts/changed-areas.sh` e `.test.sh` | os dois `.sql` novos contam como back-end |
| `README.md`, `backend/README.md`, `infra/README.md`, `AGENTS.md` | seção 4.7 |

`RuntimeRoleIT`: banco novo no contêiner do `PostgresIT`, com papel **próprio** (`prepare_it_app`). Papel vale para o servidor inteiro, e rodar o preparo com `ctcore_app` trocaria a senha usada pelos outros testes. O `.sql` é copiado para o contêiner e rodado com o `psql` de lá, porque usa `\gexec`.

### 4.7 Documentação

- `README.md`: preparo do banco (rodar de novo é seguro; precisa vir antes da primeira migração; quem já o rodou duas vezes recria o volume local para recuperar as permissões); homologação (declaração no lugar da regra do "prod"); `docker run` da imagem ganha `-e SPRING_PROFILES_ACTIVE=local`, sem o qual passaria a ser recusado; "Ambientes" ganha a tabela das variáveis obrigatórias; "Site e aplicativo" ganha `CTCORE_API_URL`.
- `backend/README.md`: parágrafo do preparo e tabela de variáveis (quais são obrigatórias fora do `local`).
- `infra/README.md` e `AGENTS.md` (linha do seed e linha do banco): uma frase cada.
- Especificação, OpenAPI e MSW: nada muda.

**Fica para a #1201:** a seção "Sistema inteiro", MSW, Mailpit, armazenamento e executar os comandos dos READMEs. Os dois `docker run` do back-end já ganharam `-e SPRING_PROFILES_ACTIVE=local`, que traz a chave das duas etapas (DOCS-04). Falta dizer, ao lado deles, que o papel do banco precisa ter sido preparado antes. O compose não mudou.

### 4.8 Testes que mudam

- `publicacao.test.ts`: "CA2, CA8" e o último `it.each`, que dependem da URL fixa.
- `HomologationSeedIT`: todos os casos, pelo `newDb()` declarado.
- `seed.test.sh`: "senha com prod" e "recriação" passavam com banco sem declaração.

### 4.9 Riscos

- **Staging recriado no merge**, pelo seed do épico. Já aconteceria sem este item; com R4, volta com as permissões certas.
- **Staging sem declaração.** Se uma recriação falhar no meio, o histórico some junto e a API recusa dali em diante, até alguém rodar o SQL. Declarar antes do merge elimina o caso.
- **Cópia do staging usada como produção** leva a declaração junto. A #192 deve criar a produção com banco novo.
- **Perfil `local` ligado na produção** pula a conferência. Já era grave hoje (desliga o HTTPS obrigatório); fica escrito no README.
- **Volumes locais já alterados** pelo script antigo não se consertam sozinhos; ver 4.7.

## 5. Antes do merge na dev

Para quem cuida da hospedagem, nesta ordem. Nenhum valor vai para o repositório, para a issue ou para o PR.

1. **Declarar o banco do staging.** No editor SQL do Supabase, no projeto do **staging**, com o usuário da migração (o de `DB_MIGRATION_USER`), rodar o conteúdo de `infra/scripts/declarar-homologacao.sql`.
   - Sem isso: a API ainda reconhece o staging pelo histórico do seed. Se uma recriação falhar no meio, o histórico some e a API deixa de subir até o SQL ser rodado.
   - Conferir: `select name from ctcore_meta.environment;` devolve uma linha, `homologacao`.
2. **`CTCORE_SEED`** já existe no Render, no serviço da API. Conferir que continua `homologacao`.
   - Sem ela: o seed não roda e a conferência das variáveis passa a impedir a subida.
3. **`CTCORE_API_URL`** (nova). Na Vercel, projeto do **aplicativo**, em Production e Preview: o endereço `https` da API do staging, sem caminho.
   - Sem ela: a `dev` e as prévias continuam indo para a API do staging, desde que "Enable access to System Environment Variables" esteja ligado em Environment Variables. Desligado, a publicação do aplicativo falha e a versão anterior fica no ar.
   - Conferir: depois da publicação, entrar em `app.stg` com uma conta do seed.
4. **Fazer o merge.** O banco do staging é apagado e recriado, porque o épico muda arquivos do seed.
5. **Conferir a API no log do Render.** Deve aparecer `Seed de homologação aplicado`. Se aparecer `Variáveis ausentes ou com valor que só serve ao desenvolvimento`, a API subiu assim mesmo; corrigir no Render as variáveis citadas: `APP_BASE_URL`, `DB_HOST`, `DB_RUNTIME_USER`, `DB_RUNTIME_PASSWORD`, `DB_MIGRATION_PASSWORD`, `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`. Se citar `BYPASSRLS`, a API usa um papel que ignora o isolamento entre organizações: criar um papel próprio com `infra/scripts/prepare-runtime-db.sql`, o que exige banco novo.
6. **Conferir as permissões**, que a recriação antiga perdia: no staging, fazer um cadastro de academia até confirmar o e-mail ou estornar um pagamento de teste.

**Para a #192 (produção).** Usar banco **novo**, nunca cópia do staging: a cópia leva a declaração, e o seed poderia apagá-la. Criar o papel da API com `infra/scripts/prepare-runtime-db.sql` antes da primeira subida. Definir todas as variáveis da tabela 4.5 e `CTCORE_API_URL`. Nunca `CTCORE_SEED` nem o perfil `local`.

## 6. Tarefas

- [x] T1 (R1): `vercel.ts` e `publicacao.test.ts`. CA1, CA2.
- [x] T2 (R2, R4): `declarar-homologacao.sql`, `HomologationSeed`, `HomologationSeedIT`, `seed.sh`, `seed.test.sh`, `rodar.mjs`. CA3 a CA8, CA11.
- [x] T3 (R3): `prepare-runtime-db.sql` e `.sh`, `RuntimeRoleIT`, `changed-areas`. CA9, CA10.
- [x] T4 (R5): `EnvironmentGuard`, `CtcoreApplication` e testes. CA12 a CA14.
- [x] T5: documentação e `specs/itens/1195-preparo-producao.md`.

Antes de cada commit, pela trava: `mvnw test-compile`, `npm run lint`, `npm run typecheck`; sem trava: `numeracao.sh` e gitleaks. Os testes são escritos e rodam no PR final: `publicacao.test.ts`, `EnvironmentGuardTest`, `HomologationSeedIT`, `RuntimeRoleIT`, `EnvironmentGuardIT`, `seed.test.sh`, `changed-areas.test.sh`, a fumaça e a imagem do back-end (treino do CDS). Referências visuais: nenhuma.

## 7. Decisões

- **D1 · Destino da API sem a variável.** (a) falhar sempre; (b) falhar, menos na `dev`; (c) falhar, menos na `dev` e na prévia de branch conhecida que não seja a `main`. **Escolhida: c**, na aprovação: o staging e a prévia do épico não param por falta de variável.
- **D2 · Onde o banco se declara.** (a) `ctcore.env`; (b) variável de ambiente; (c) tabela fora do `public`. **Recomendada: c.**
- **D3 · Banco vazio e sem declaração.** (a) semear, pois não há o que perder; (b) recusar. **Recomendada: b.** Na produção nova, semear criaria contas com senha pública.
- **D4 · Reconhecer o staging pelo histórico do seed.** (a) sim; (b) exigir a declaração à mão. **Recomendada: a.** Com b, esquecer o passo derrubaria o staging.
- **D5 · Conferência na partida do staging.** (a) derruba; (b) só registra o erro. **Recomendada: b.** É um desvio do "Pronto quando", que diz "fora do perfil local": vale para a produção, não para o staging.
- **D6 · Corrigir aqui as permissões perdidas na recriação (R4).** (a) sim; (b) issue nova. **Recomendada: a.** Mesmo arquivo, mesma classe de defeito, e o merge do épico o aciona.

## 8. Construção

Ajustes da aprovação: a regra de D1 ampliada às prévias; a API não cria a declaração (o plano a gravava ao reconhecer o histórico); a comparação de permissões cobre tabela, coluna, função e sequência do banco inteiro; o log só traz nomes.

| Critério | Teste escrito (não executado; roda no PR final) |
| --- | --- |
| CA1, CA2 | `publicacao.test.ts`, um caso por combinação de ambiente e branch |
| CA3 | `HomologationSeedIT.refusesUndeclared` (banco com uma organização), `refusesEmptyUndeclared`; `seed.test.sh` |
| CA4 | `HomologationSeedIT.refusesOtherDeclarations`; `seed.test.sh` |
| CA5 | `HomologationSeedIT.acceptsHistory`; `seed.test.sh` |
| CA6 | `HomologationSeedIT.retriesAfterFailure` |
| CA7 | `HomologationSeedIT.refusesProduction`; `seed.test.sh` |
| CA8 | `npm run fumaca`; job `smoke` |
| CA9, CA10 | `RuntimeRoleIT`, com uma tabela que imita migração futura |
| CA11 | `HomologationSeedIT.samePrivilegesAsMigrated`: tabela criada na mesma subida, permissão a mais, permissão padrão a mais e ausente |
| CA12 a CA14 | `EnvironmentGuardTest`, com o `application.yml` de verdade; `EnvironmentGuardIT` |

**A executar no PR final**, além dos acima: `changed-areas.test.sh`, `suggestion-status.test.sh` e `image-build.sh backend` (o treino do CDS passa pela conferência nova). Antes de cada commit rodaram `test-compile`, `lint`, `typecheck`, `numeracao.sh`, gitleaks e `bash -n`.

**A gerar no PR final:** nenhuma referência visual.

### Desvios do plano

- `destinoDaApi` não é exportada: `vercel.ts` só deve exportar `config`. Os testes a exercitam pela configuração inteira.
- O preparo refaz as permissões padrão (retira e concede), em vez de só conceder, para terminar igual à recriação da homologação.
- Os testes não foram vistos falhar no código antigo, porque nada roda por item.
