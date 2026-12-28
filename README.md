# ctcore

Plataforma de gestão para academias de artes marciais.

## Estrutura

Monorepo (decisão do dono em 13/10/2026, no lugar do compose com submódulos da especificação 1.2):

```
backend/    Java 21 + Spring Boot 3 + Maven
frontend/   TypeScript + React + Vite
infra/      docker-compose, scripts e publicação
docs/       especificação, OpenAPI, design, auditoria e operação
```


## Ambiente local

O front roda de dois modos. Confira em qual você está:

| | Sistema inteiro | Só as telas (mock) |
| --- | --- | --- |
| Comando do front | `VITE_USE_MSW=false npm run dev` | `npm run dev` |
| Dados | os do seed, no seu banco | inventados; nada é gravado |
| Entrar com a senha `123` | é recusado | entra, como "Ana", Coordenadora |

### Sistema inteiro

Precisa de Docker com Compose, Java 21 (`JAVA_HOME`), Node 24 e `bash` (no Windows, use o Git Bash). Da raiz do repositório:

1. Banco, arquivos e caixa de e-mail: `docker compose -f infra/docker-compose.yml up -d --wait`
2. Papel do banco, **antes** da primeira subida do back-end: `bash infra/scripts/prepare-runtime-db.sh`
3. Back-end, em outro terminal: `./backend/mvnw -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local`. Está pronto quando `curl localhost:8081/actuator/health` responde `UP`.
4. Dados fictícios, com o back-end de pé: `bash infra/scripts/seed.sh`
5. Pare o back-end (Ctrl+C) e repita o passo 3: é nessa subida que as aulas da Agenda são criadas.
6. Front, em outro terminal: `cd frontend && npm ci && VITE_USE_MSW=false npm run dev`

Abra `http://localhost:5173` no Chrome ou no Firefox (o Safari pode recusar o cookie de sessão sem HTTPS; não conferido) e entre com `admin@ctcore.test` / `admin123`. As outras contas estão em "Dados fictícios"; a do Coordenador pede o código das duas etapas.

- **E-mails:** todos chegam em `http://localhost:8025`, inclusive o link de convite e o de nova senha; ao reiniciar, a caixa esvazia. Com a caixa parada, eles esperam na fila e são reenviados por cerca de 2h30. SMS e push não aparecem em lugar nenhum.
- **Outra porta para a API:** suba o back-end com `SERVER_PORT=<porta>` e o front com `API_PROXY=http://localhost:<porta>`.

### Serviços do compose

Sem criar `.env`, de dentro de `infra/`:

```
cd infra
docker compose up -d --wait     # sobe e espera ficarem saudáveis
docker compose down             # para, mantendo os dados
docker compose down -v          # para e apaga os dados (volumes)
```

**Atenção aos dados locais.** O compose fixa o nome de projeto `ctcore` (`name: ctcore` em `infra/docker-compose.yml`), então os volumes são `ctcore_postgres-data` e `ctcore_storage-data`, e **qualquer clone do repositório usa os mesmos volumes**. `docker compose down -v` apaga esses dados. Para clonar o repositório, revisar ou fazer uma prova sem tocar nos seus dados, dê outro nome ao projeto (`docker compose -p <outro-nome> ...` ou `COMPOSE_PROJECT_NAME=<outro-nome>`; os volumes passam a ser `<outro-nome>_*`) e só então use `down -v`. Nunca rode `down -v` sem esse nome em outro clone.

Da raiz: `docker compose -f infra/docker-compose.yml up -d --wait`. Para mudar portas ou credenciais, copie `infra/.env.example` para `infra/.env`.

Antes de iniciar o back-end, execute `bash infra/scripts/prepare-runtime-db.sh` (**antes da primeira migração**; preserva volumes existentes e, rodado de novo, só atualiza a senha: não muda permissão nenhuma). Banco já migrado sem o papel é recusado. Quem rodou a versão antiga do script num banco já migrado perdeu proteções e a permissão de criar modalidade: para recuperar, recrie o volume (atenção acima). A aplicação usa `DB_RUNTIME_USER=ctcore_app` / `DB_RUNTIME_PASSWORD=ctcore_app_dev`; Flyway usa `DB_MIGRATION_USER` / `DB_MIGRATION_PASSWORD`, com fallback para `POSTGRES_USER` / `POSTGRES_PASSWORD`. Valores padrão são somente de desenvolvimento. Ao personalizar, exporte as variáveis para o script e para o Java (que não carrega `infra/.env`); para a imagem, use as mesmas variáveis com `docker run -e`. Nunca use a credencial administrativa no runtime. Detalhes: `backend/README.md`.

### Dados fictícios

Com o ambiente de pé e o back-end rodado ao menos uma vez (ele aplica as migrações): `bash infra/scripts/seed.sh`. Aplica `infra/seed/*.sql` em ordem do nome no PostgreSQL local, sem duplicar nem sobrescrever (pode rodar de novo). Item que cria tabela acrescenta `infra/seed/NN-nome.sql` com `on conflict do nothing`. Para zerar tudo, de dentro de `infra/`: `docker compose down -v`.

O seed cria 2 organizações (a principal com 3 unidades), 6 professores, cerca de 60 alunos com responsáveis e irmãos, planos, cobranças em todas as situações, pedidos do portal, comunicados e notificações. Tudo é fictício (e-mails só em `.test`/`.example`, CPFs de teste).

**Contas de teste.** As senhas simples valem só no seed e só em banco local ou de homologação, gravadas em hash; a política de senha da RN-ACE-08 continua valendo para quem cria senha pelo sistema.

| E-mail | Senha | Perfil |
| --- | --- | --- |
| `coordenador@ctcore.test` | `coordenador123` | Coordenador da academia principal (duas etapas, abaixo) |
| `admin@ctcore.test` | `admin123` | Administrador de uma unidade |
| `admin2@ctcore.test` | `admin123` | Administrador de duas unidades |
| `professor@ctcore.test` | `professor123` | Professor com duas turmas |
| `aluno@ctcore.test` | `aluno123` | Aluno adulto ativo |
| `responsavel@ctcore.test` | `responsavel123` | Responsável de dois filhos menores |
| `multiplo@ctcore.test` | `multiplo123` | Professor na organização principal e aluno na segunda (escolha de organização no login) |
| `dono@ctcore.test` | `admin123` | Dono da plataforma: entra no Painel da plataforma (abaixo) com tudo liberado |
| `suporte@ctcore.test` | `admin123` | Suporte da plataforma: entra no Painel só com o que o Suporte pode (`docs/especificacao/17-painel-da-plataforma.md`, "Papéis") |

**Painel da plataforma.** Área da equipe da ctcore, separada da gestão e do portal (`docs/especificacao/17-painel-da-plataforma.md`). Entra pela mesma tela de login: a conta da equipe não tem vínculo com organização e vai direto para `/plataforma` (no staging, `app.stg.ctcore.com.br/plataforma`). As duas etapas são obrigatórias e o seed não as configura para a equipe, então o primeiro acesso pede para cadastrar um app autenticador. Só entra quem está ativo na equipe da plataforma (`infra/seed/34-plataforma.sql`). Na produção, o primeiro Dono segue a RN-PNL-11.

**Duas etapas do Coordenador (só local).** `infra/seed/25-duas-etapas-local.sql` ativa as duas etapas de `coordenador@ctcore.test` com o segredo de teste `MN2GG33SMUWXGZLFMQWTEZTBFV2GK43U` (base32; cadastre num app autenticador ou gere o código por TOTP padrão: SHA-1, 6 dígitos, 30 s). O segredo é cifrado com a chave local de desenvolvimento, por isso o arquivo `*-local.sql` nunca vai para a homologação.

**Homologação (automática).** Com `CTCORE_SEED=homologacao` no serviço do back-end, a API, ao subir e depois das migrações, calcula o hash dos arquivos `infra/seed/*.sql` (sem `*-local.sql`; na imagem ficam em `/app/seed`, ou onde `CTCORE_SEED_DIR` apontar) e compara com o gravado no banco. Igual: não faz nada. Diferente ou primeira vez: **apaga tudo, recria as tabelas pelas migrações e aplica o seed**. Aviso: tudo o que foi feito à mão na homologação se perde sempre que o seed muda. Sem a variável nada disso acontece. **A API só apaga banco que se declara de homologação** (`infra/scripts/declarar-homologacao.sql`, rodado uma vez no banco, com o usuário da migração; nem a API nem as migrações criam a declaração). Sem a declaração, só aceita banco que o próprio seed já recriou (`ctcore_seed_state` com linha). Qualquer outro, inclusive vazio, é recusado: a API não apaga nem grava nada e não sobe. `ctcore.env=production` no banco ou `CTCORE_ENV=production` recusam mesmo com a declaração. A imagem do back-end é construída com a raiz do repositório como contexto (`docker build -f backend/Dockerfile .`); no Render, o contexto do serviço é a raiz e o Dockerfile é `backend/Dockerfile`.

**Homologação (caminho manual).** Alternativa sem a variável: com o `psql` instalado, a URL de conexão do banco de homologação (da hospedagem; nunca no repositório) e o back-end já implantado uma vez (migrações):

1. `bash infra/scripts/seed.sh --url "postgres://USUARIO:SENHA@HOST:5432/BANCO"` (apaga os dados de todas as tabelas e aplica o seed numa transação; o esquema fica).

2. O script segue a mesma regra da API: sem a declaração (ou o histórico do seed), não aplica nada. Recusa também URL com `prod` no host ou no nome do banco e banco marcado com `ctcore.env=production`. Os arquivos `*-local.sql` são pulados.
3. Entre com as contas da tabela. O Coordenador configura as duas etapas no primeiro acesso (RN-ACE-17).
4. Rodar de novo é seguro: recria sempre do zero.

**Hoje este caminho falha** (issue 1243): a auditoria recusa ser esvaziada, a transação é desfeita e nada muda no banco. Use a homologação automática.

**Aulas na Agenda (RN-AGE-01).** O seed cria turmas, mas nenhuma aula: as aulas nascem pela tarefa diária do back-end, que roda às 03:00 UTC e mantém 8 semanas à frente, e também na hora quando uma turma é criada ou tem os horários alterados pela tela (só as aulas dessa turma). O back-end faz a rodada do dia ao subir, e o seed a libera de novo: para ver a Agenda com aulas logo depois do seed, reinicie o back-end. A Agenda mostra as 8 semanas a partir de hoje. Dia sem aula do seed (daqui a 10 dias) cancela as aulas do dia quando elas são geradas.

| Serviço | Para que serve | Endereço (só em 127.0.0.1) |
| --- | --- | --- |
| `postgres` | PostgreSQL 16 | `localhost:5432` · banco, usuário `ctcore`, senha `ctcore_dev` |
| `storage` | Arquivos compatíveis com S3 (SeaweedFS) | `http://localhost:8333` · saúde em `/status` · credenciais fictícias de desenvolvimento em `infra/storage/s3.json` |
| `mailbox` | Caixa de e-mail falsa (Mailpit) | `http://localhost:8025` · recebe os e-mails do back-end no perfil `local` |

**O armazenamento ocupa 7 GB?** Ele foi criado antes de a reserva diminuir (hoje, cerca de 225 MB). Continua funcionando; o espaço só volta recriando o volume. **Isso apaga os arquivos enviados na sua máquina** (logos, fotos, comprovantes), e o banco continua citando os que sumiram. Se quiser, da raiz; depois reinicie o back-end:

```
docker compose -f infra/docker-compose.yml rm -sf storage
docker volume rm ctcore_storage-data
docker compose -f infra/docker-compose.yml up -d --wait storage
```

## Front-end

Precisa do Node 24. De dentro de `frontend/`:

```
npm ci               # instala as dependências
npm run dev          # sobe em http://localhost:5173, só com as telas: dados inventados, sem back-end (sistema inteiro: "Ambiente local")
npm run build        # constrói
npm run lint         # lint, com a regra de texto literal
npm run typecheck    # tipos
npm test             # testes (Vitest); com cobertura: npm test -- --coverage
```

Detalhes em `frontend/README.md`.

## CI (GitHub Actions)

O workflow `CI` (`.github/workflows/ci.yml`) roda em todo PR para a `dev` e em cada push na `dev`, com todas as etapas. O PR de `dev` para `main` não tem execução própria: vale o `ci-gate` do último push na `dev`, que é o mesmo commit. O status a exigir é `ci-gate`: falha se qualquer etapa falhar ou for cancelada; etapa pulada por pasta conta como verde.

| Etapa | Roda quando | O que exige |
| --- | --- | --- |
| `backend` | `backend/` ou `infra/seed/` muda, ou um arquivo lido por teste do back-end ou pela imagem dele: `docs/especificacao/03-auditoria-e-lgpd.md`, `docs/operacao/incidente-de-seguranca.md`, `infra/storage/s3.json`, `.dockerignore` | `mvnw verify`: build, testes `*Test` e `*IT`, contrato OpenAPI, cobertura de linhas 80% (100% nos pacotes `billing`, `payment`, `subscription`, `deactivation`, `isolation`, `payable`) |
| `frontend` | `frontend/` muda, ou um arquivo lido por teste do front: `backend/src/main/`, `backend/src/test/resources/permission-table.csv`, `infra/seed/`, `docs/especificacao/02-contas-e-acesso.md`, `docs/design/README.md` | lint, tipos, build, Vitest com axe nos dois temas, cobertura de linhas 80% (100% em `src/features/{billing,charges,payments,subscription,deactivation}`) |
| `e2e` | `frontend/` muda | Playwright na imagem oficial `mcr.microsoft.com/playwright:v1.64.1-noble` (sem `playwright install`): a suíte completa (`e2e:full`), também nos PRs para a `dev`. Ao atualizar `@playwright/test`, a tag da imagem muda junto no `ci.yml`; um passo reprova se as versões divergirem |
| `visual` | `frontend/` muda | teste visual (`npm run test:visual`) na mesma imagem do Playwright, em pt-BR, dividido em 2 partes; cada tela é comparada com a referência commitada em `frontend/visual/referencias` |
| `smoke` | a etapa `backend` ou a `frontend` roda | teste de fumaça (`npm run fumaca`): o front sem mock, com servidor e banco de verdade |
| `image-backend` e `image-frontend` | a etapa da pasta roda | constroem as imagens (sem enviar), para o Dockerfile não quebrar sem ninguém ver; `infra/scripts/image-build.sh` tenta até 3 vezes, a 2ª em outro espelho |
| `security` | sempre | gitleaks (segredos no histórico do PR; falso positivo só por impressão digital em `.gitleaksignore`, com o motivo) e OSV-Scanner (dependências Maven e npm com severidade alta, crítica ou sem nota; filtro em `infra/scripts/osv-high.sh`, provado por `osv-high.test.sh` no próprio job). Confere também a numeração de migrações e seeds e roda as provas das regras do gitleaks, da fila dos testes pesados, da seleção por pasta, da trava do seed, da espera do CI, da situação da sugestão e da repetição da imagem. Exceção em `osv-scanner.toml` exige data, motivo e número de issue; 45 dias antes de vencer, `osv-vencimento.yml` (toda segunda) abre uma issue de aviso |

Cada job tem limite de tempo (`timeout-minutes`, logo após `runs-on`): `changes` e `ci-gate` 5 min; `security` 10 min; `frontend` 25 min; `e2e` 25 min; `smoke`, `image-backend` e `image-frontend` 20 min; `backend` 40 min (o passo do `verify` tem 35); `visual` 40 min por parte; em `publish.yml`, `changes` 10 min e `image` 20 min. Se um job passar a estourar, ajuste o `timeout-minutes` dele em `.github/workflows/ci.yml` ou `.github/workflows/publish.yml`.

`docs/openapi.yaml`, `.github/`, `infra/scripts/changed-areas*` e `infra/scripts/image-build*` contam como mudança do back-end e do front-end; no push da `dev` rodam todas. A seleção é de `infra/scripts/changed-areas.sh` (prova local: `bash infra/scripts/changed-areas.test.sh`).

Local, o equivalente: `./backend/mvnw -f backend/pom.xml verify` e, em `frontend/`, `npm run lint && npm run typecheck && npm run build && npm run test:cov && npm run e2e:full`.

## Imagens e Publicação

Cada pasta tem o seu `Dockerfile` (multi-stage): `backend/` gera a imagem do back-end (JRE 21, usuário sem privilégio, API em `8080`, gestão e health em `8081`, configuração só por variável de ambiente) e `frontend/` gera a do front-end (nginx em `8080`, só o `dist`; `/` e rotas do app devolvem `index.html`, `/api` não é servido).

```
docker build -f backend/Dockerfile -t ctcore-backend .
docker build -t ctcore-frontend frontend
docker compose -f infra/docker-compose.yml up -d --wait
bash infra/scripts/prepare-runtime-db.sh    # papel do banco: antes da primeira subida do back-end
# back-end no Linux (curl localhost:8081/actuator/health)
docker run --rm --network host -e SPRING_PROFILES_ACTIVE=local ctcore-backend
# back-end no macOS e no Windows
docker run --rm -e SPRING_PROFILES_ACTIVE=local -e DB_HOST=host.docker.internal -p 8080:8080 -p 8081:8081 ctcore-backend
docker run --rm -p 8082:8080 ctcore-frontend                                                # http://localhost:8082
```

O perfil `local` traz os valores de desenvolvimento. Fora dele, a imagem não sobe sem as variáveis de "Variáveis obrigatórias", abaixo. `TWO_FACTOR_ENCRYPTION_KEY` (32 bytes em base64): gere uma com `openssl rand -base64 32`. Perder a chave invalida os segredos das duas etapas já guardados. No Linux é preciso `--network host`, porque o banco só escuta em `127.0.0.1`. No macOS e no Windows, a imagem sobe sem os arquivos e com os e-mails na fila: para usar tudo, prefira "Sistema inteiro". Outras variáveis: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`, `MANAGEMENT_PORT`.

O `CI` constrói as imagens nos jobs `image-backend` e `image-frontend`, cada um quando a etapa da sua pasta roda; os dois entram no `ci-gate`.

### Publicação

O workflow `Publish` (`.github/workflows/publish.yml`) roda só no disparo manual até a #192, que devolve o gatilho de push para `dev` e `main` junto com o registro. Constrói a imagem de cada pasta alterada (no disparo manual, as duas) e, havendo chaves, envia com as etiquetas `<branch>` e o SHA do commit (sem `latest`). **Sem as chaves o envio é pulado, o run termina verde e o resumo diz "publicação pulada: faltam chaves".** Hoje não há registro: o fluxo está pronto e fica assim até a #192.

| Nome | Tipo | Conteúdo |
| --- | --- | --- |
| `PUBLISH_REGISTRY` | variável | endereço do registro com o caminho, ex.: `registro.exemplo.com/ctcore`; as imagens saem como `<valor>/ctcore-backend` e `<valor>/ctcore-frontend` |
| `PUBLISH_REGISTRY_USER` | segredo | usuário do registro |
| `PUBLISH_REGISTRY_TOKEN` | segredo | token ou senha do registro |

Para ligar: cadastre os três em Settings, Secrets and variables, Actions; se o registro pedir, acrescente `packages: write` em `permissions` do `publish.yml`. Para testar: Actions, Publish, Run workflow, num branch descartável; o resumo do run lista as etiquetas enviadas. Sem registro de verdade, o mesmo script roda contra um registro local: `docker run -d -p 5000:5000 registry:2`, depois `PUBLISH_REGISTRY=localhost:5000/teste PUBLISH_REGISTRY_USER=x PUBLISH_REGISTRY_TOKEN=x bash infra/scripts/publish-image.sh frontend dev` e `curl localhost:5000/v2/_catalog`.

Fora deste passo, e da #192: escolher o registro, publicar em ambientes, aprovação humana de `main` e backup (RNF-17, #193).

## Ambientes

| Ambiente | Onde roda | O que recebe |
| --- | --- | --- |
| Local | docker-compose (`infra/`), o back-end e o front, com ou sem MSW ("Ambiente local") | o que está na sua máquina |
| Staging | front na Vercel, em dois projetos ("Site e aplicativo", abaixo): aplicativo em `app.stg.ctcore.com.br` (repassa `/api` para a API) e site em `stg.ctcore.com.br`; até a troca, `stg.ctcore.com.br` é o aplicativo; API no Render, plano gratuito, que dorme depois de 15 min sem uso e demora alguns minutos para voltar; banco no Supabase | cada merge na `dev`, sozinho; os dados vêm do seed de homologação (`CTCORE_SEED`, em "Dados fictícios") |
| Produção | ainda não existe (#192); domínio `ctcore.com.br` | a `main`, quando o dono publica |

Endereços e chaves da hospedagem ficam só nos painéis da Vercel, do Render e do Supabase, nunca no repositório.

**E-mails no staging: o que não dá para testar.** Nenhum e-mail sai, e o texto não fica guardado: é apagado ao enviar, e o banco só tem o hash do código.

- **Dá:** entrar com as contas do seed; copiar o link do convite de um responsável ou de um aluno adulto, na ficha do aluno (RN-ACE-26).
- **Só no local, até a #176:** nova senha, convite da equipe, troca de e-mail e confirmação do cadastro.

Não há tela nem rota que mostre esses links, de propósito: quem vê o link entra na conta de outra pessoa.

**Primeiro Dono da plataforma (RN-PNL-11).** A produção nasce sem equipe e sem seed: informe o e-mail da pessoa em `PLATFORM_OWNER_EMAIL` na hospedagem da API. Na subida, sem Dono ativo, a conta desse e-mail vira Dono; ela define a senha em "Esqueci minha senha" (em produção, depende do e-mail real, #176) e configura as duas etapas no primeiro acesso. Com um Dono ativo, a variável é ignorada.

### Variáveis obrigatórias

Fora do perfil `local`, a API confere a configuração antes de migrar. Com problema, ela não sobe e lista os nomes de tudo o que falta (nunca os valores). No staging (`CTCORE_SEED=homologacao`), só registra a lista como erro no log e sobe.

| Variável (API) | O que é recusado |
| --- | --- |
| `APP_BASE_URL` | vazia, sem `https` ou desta máquina (`localhost` e parecidos) |
| `DB_HOST` | desta máquina |
| `DB_RUNTIME_USER` | o mesmo da migração, ou papel com superusuário ou `BYPASSRLS` (ignora o isolamento entre organizações) |
| `DB_RUNTIME_PASSWORD`, `DB_MIGRATION_PASSWORD` | vazias ou as de desenvolvimento |
| `STORAGE_ENDPOINT` | vazia ou desta máquina |
| `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` | vazias ou as de desenvolvimento |
| `TWO_FACTOR_ENCRYPTION_KEY` | vazia (esta derruba também o staging) |

Na produção (#192): banco **novo**, nunca cópia do staging, que levaria a declaração de homologação junto. O papel da API é criado com `infra/scripts/prepare-runtime-db.sql` antes da primeira subida. Nunca `CTCORE_SEED` nem o perfil `local`. Defina também `PLATFORM_SUGGESTIONS_EMAIL` e `PLATFORM_SUPPORT_EMAIL`, que não são conferidas e têm padrão fictício.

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

### Site e aplicativo

O site e o aplicativo saem do mesmo repositório (Root Directory `frontend`) em dois projetos da Vercel; `frontend/vercel.ts` escolhe a configuração. As branches `item/`, `infra/` e `claude/` não publicam (`git.deploymentEnabled`, no mesmo arquivo): as prévias dos PRs gastavam o limite diário do plano gratuito e a `dev` deixava de publicar.

| Projeto | Variáveis | Staging | Produção (#192) |
| --- | --- | --- | --- |
| Aplicativo (`dist`; sempre `noindex`) | `CTCORE_API_URL`: endereço `https` da API, sem caminho (na produção, o build falha sem ela; a `dev` e as prévias usam a API do staging); `FRONT_PROXY_SECRET` ("Endereço de quem acessa", acima) | `app.stg.ctcore.com.br` | `app.ctcore.com.br` |
| Site (`dist-site`) | `CTCORE_PUBLICACAO=site`, `VITE_SITE_URL`, `VITE_APP_URL` (sem as duas URLs o build falha); `CTCORE_SITE_INDEXAVEL` | `stg.ctcore.com.br`; `VITE_SITE_URL=https://stg.ctcore.com.br`, `VITE_APP_URL=https://app.stg.ctcore.com.br`; sem `CTCORE_SITE_INDEXAVEL` | `ctcore.com.br`; `VITE_SITE_URL=https://ctcore.com.br`, `VITE_APP_URL=https://app.ctcore.com.br`; `CTCORE_SITE_INDEXAVEL=true`, só no projeto do site |

No endereço do site, `/cadastro`, `/recibo/<código>`, `/api` e os demais caminhos do aplicativo redirecionam (307) para `VITE_APP_URL`; o resto é a 404 do site.

Troca no staging, nesta ordem (o aplicativo funciona em `app.stg` antes de `stg` virar o site):

1. **Cloudflare:** criar `app.stg` como CNAME para o destino que a Vercel mostrar, em "DNS only", e adicionar o domínio ao projeto atual do aplicativo. Com o Turnstile ligado, incluir `app.stg.ctcore.com.br` nos domínios do widget.
2. **Render:** `APP_BASE_URL=https://app.stg.ctcore.com.br` (links de e-mail e convites). Conferir em `app.stg`: login, uma gravação (CSRF) e o link de um e-mail. Quem estava logado em `stg` entra de novo.
3. **Vercel:** projeto novo para o site, mesmo repositório, Root Directory `frontend`, branch de produção `dev`, com as variáveis da tabela em Production e Preview.
4. **Conferir no `*.vercel.app` do projeto do site, antes de mover o domínio:** o Início abre sem login, `/cadastro?x=1` vai para `app.stg` com o `?x=1`, `/nao-existe` mostra a 404 e a resposta tem `X-Robots-Tag: noindex`.
5. Só então passar `stg.ctcore.com.br` do projeto do aplicativo para o do site.

Voltar atrás: devolver `stg.ctcore.com.br` ao projeto do aplicativo. Não precisa de commit (o navegador não guarda redirect 307); `app.stg` e `APP_BASE_URL` podem ficar.

## Branches

- `dev` — branch de desenvolvimento e branch padrão. Cada issue sai de `dev` num branch `item/<número>-slug` e volta para `dev` por um único PR (squash), com o CI verde.
- `main` — produção. Só recebe a `dev` por PR com o método "Merge" (nunca squash), quando o dono publica (rotina abaixo). Ninguém faz commit direto em `main`.

## Revisão e publicação semanal

Uma vez por semana o dono revisa o que o loop entregou e publica na `main`. Enquanto a produção não existe, a `main` marca a última versão revisada. Comandos para rodar na raiz do repositório:

1. **O que entrou desde a última publicação:** `git fetch origin && git log --oneline origin/main..origin/dev`.
2. **Decisões do agente:** `gh issue list --state all --label "decidido pelo agente"`. Concordou: tira a etiqueta, para a lista mostrar só o que falta revisar. Discordou: abre uma issue de correção e tira a etiqueta (AGENTS.md, "O agente decide e segue").
3. **O que espera por você:** `gh issue list --label "depende de você"` (pendências e itens encalhados) e `gh pr list --base dev` (PRs parados).
4. **Teste no staging:** abrir `app.stg.ctcore.com.br` (antes da troca, `stg.ctcore.com.br`) e passar pelos fluxos críticos (`docs/plano-de-sprints.md`, "Fluxos críticos de ponta a ponta"). Defeito achado vira issue.
5. **Desempenho:** se a publicação mexe em consultas (SQL do back-end, migrações ou índices), rodar a medição antes (abaixo, "Medição de desempenho").
6. **Publicar:** `gh pr create --base main --head dev --title "Publicação AAAA-MM-DD" --body "Revisão semanal"`. Vale o `ci-gate` do último push na `dev` (o PR para a `main` não roda de novo); com ele verde, merge pelo método "Create a merge commit".
7. **Próxima leva:** pôr `liberada` nas issues que o loop deve fazer na semana.

### Medição de desempenho

Confere o RNF-01 (telas e listas em até 2 s) com a base de referência do RNF-38: 200 organizações, uma delas com 10 unidades, 2.000 alunos e 5 anos de cobranças. **Rodar antes de ir para `main` quando a publicação mexer em consultas.** A base fica num banco separado (`ctcore_perf`), no mesmo PostgreSQL do compose; o banco de desenvolvimento não muda.

1. Criar o banco, uma vez: `docker compose -f infra/docker-compose.yml up -d --wait`, `docker compose -f infra/docker-compose.yml exec -T postgres psql -U ctcore -c "create database ctcore_perf"` e `POSTGRES_DB=ctcore_perf bash infra/scripts/prepare-runtime-db.sh`.
2. Subir o back-end apontado para ele, sem os agendadores, e deixar rodando: `POSTGRES_DB=ctcore_perf CTCORE_SCHEDULER_ENABLED=false ./backend/mvnw -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local`.
3. Medir: `node infra/scripts/desempenho.mjs`. Aplica o gerador (`infra/scripts/referencia.sql`, só dados fictícios; `--sem-gerar` pula) e imprime status e tempo de cada rota de leitura (mediana de 3). Sai com erro se alguma passar de 2 s ou não responder 200. `API_URL` e `LIMITE_MS` ajustam.

## Planejamento

O trabalho está nas issues deste repositório. Não há sprints: o loop pega as issues com `liberada` pela fila descrita no `AGENTS.md` ("Backlog"). Os marcos servem só para acompanhar: `1.0`, `Atualizações · Funcionalidades`, `Atualizações · Polimento` e `Manutenção · Dívida técnica`.

- Especificação (regra de cada código): `docs/especificacao/`
- Qualidade e definição de pronto: `docs/plano-de-sprints.md` (a tabela de sprints de lá é histórico)
- Regras para os agentes: `AGENTS.md`
