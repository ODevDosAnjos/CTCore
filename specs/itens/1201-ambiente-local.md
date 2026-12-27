# 1201 — Ambiente local com o sistema inteiro e e-mails visíveis

Origem: issue #1201 (épico #1170), chave G4. Branch: `item/1201-ambiente-local`, a partir de `epico/1170-correcoes`.
Tempos: especificar não registrado · construir não registrado · verificar roda no PR final · entregar pela coordenação

Plano aprovado pela coordenação em 27/12/2026, com os ajustes já incorporados aqui. As linhas citadas são de antes da #1195.

## 1. Objetivo e fora do escopo

Quem segue o README sobe o sistema de verdade, entra com uma conta do seed e lê os e-mails no Mailpit.

Fora do escopo: e-mail real (#176); tela ou rota de "Caixa de saída"; SMS e push (continuam só em memória); mudar o padrão do `npm run dev`; `.nvmrc`; o resto do `backend/README.md` e do `frontend/README.md` (#1203).

## 2. Requisitos

- **R1** O README leva ao sistema inteiro, sem mock, e diz como reconhecer o mock (INF-10).
- **R2** No perfil `local`, todo e-mail aparece no Mailpit (INF-11).
- **R3** Fora do perfil `local`, nenhuma configuração liga essa entrega.
- **R4** A limitação do staging está escrita, sem rota nem tela que mostre o link.
- **R5** O armazenamento local não reserva gigabytes (COORD-02).
- **R6** Os comandos do README funcionam como estão escritos (DOCS-04).

## 3. Critérios de aceite

Falham hoje: CA1, CA2, CA6, CA7 e CA8. Os outros protegem o que não pode mudar.

- **CA1** Dado um clone novo, quando a pessoa segue "Sistema inteiro", então entra com `admin@ctcore.test` / `admin123`, vê os alunos do seed e a Agenda com aulas; senha errada é recusada.
- **CA2** Dado o perfil `local` com o Mailpit de pé, quando alguém pede nova senha, então a mensagem chega em `http://localhost:8025` com destinatário, assunto, acentos e link que abre a tela.
- **CA3** Dado o Mailpit parado, quando um e-mail sai, então a operação não falha e a mensagem fica `PENDING`; de pé outra vez, ela chega pela fila.
- **CA4** Dado qualquer perfil que não seja `local`, mesmo com o endereço da caixa configurado, então o envio continua só o simulado e nada sai pela rede.
- **CA5** Dado o perfil `local` com endereço que não é da própria máquina, então o servidor não sobe e cita a chave.
- **CA6** Dado um volume novo, quando o servidor cria o bucket e recebe o primeiro arquivo, então `/data` ocupa menos de 500 MB.
- **CA7** Dada a imagem do back-end, quando o `docker run` do README roda no Linux, então `/actuator/health` responde `UP`.
- **CA8** O README diz o que dá e o que não dá para concluir no staging.

## 4. Plano técnico

### 4.1 E-mails no Mailpit (R2, R3)

Causa: `IntegrationConfig.java:53-54` só tem o `SimulatedEmailSender`, que grava no `Outbox` em memória. Ninguém fala com o Mailpit.

**Solução: entregar pela API HTTP do Mailpit, não por SMTP.** `POST /api/v1/send` existe na versão 1.20.5 do compose e recebe `{From:{Email,Name}, To:[{Email}], Subject, HTML}`; o erro volta com status diferente de 200. É mais seguro que o pedido original: o produto continua sem nenhum código SMTP, então não há variável que o faça enviar por um servidor de e-mail. Também dispensa dependência nova.

Descartados: `spring-boot-starter-mail` (vai na imagem de produção, e bastaria `SPRING_MAIL_HOST` para apontar a um servidor real); SMTP escrito à mão (mais código, com codificação de acentos por nossa conta).

- **Novo** `integration/simulated/LocalMailboxEmailSender.java`: implementa `EmailSender`, recebe o `SimulatedEmailSender` e o endereço.
  - `send` faz o `POST` e, entregue, grava no `Outbox` pelo simulado (na ordem inversa, cada reenvio repetiria a mensagem), com `java.net.http.HttpClient`, `ObjectMapper` e limite de 2 s, no molde de `HttpPostalCodeLookup`.
  - Remetente fixo `ctcore <avisos@ctcore.test>`. O remetente da RN-COM-10 é da #176.
  - Falha ou status diferente de 200 lança `IllegalStateException` **sem endereço nem texto na mensagem**. O `EmailService` já transforma isso em `PENDING` e a fila reenvia. Interrupção: `Thread.currentThread().interrupt()` antes de lançar.
  - Depois de uma falha de conexão, os envios seguintes desistem na hora por 10 s: caixa travada não segura a subida nem as tarefas diárias.
  - O construtor recusa o que não for `http` em `localhost`, `127.0.0.1` ou `[::1]`, citando `ctcore.integrations.email.base-url`. `host.docker.internal` também é recusado: o `docker run` do README não precisa dele.
- `IntegrationConfig.emailSender` ganha o parâmetro `Environment`. No modo `simulated`, devolve o novo **só se** o perfil `local` estiver ativo e `base-url` não for vazio; senão, o simulado de hoje. Nenhum modo novo: `real` continua derrubando a subida.
- `application-local.yml`: `ctcore.integrations.email.base-url: ${MAILBOX_URL:http://localhost:${MAILPIT_WEB_PORT:8025}}`. O `application.yml` não muda.
- `IntegrationProperties.java`: só o comentário de `baseUrl`, que diz "só o adaptador real do CEP lê".
- `frontend/fumaca/rodar.mjs`: `MAILBOX_URL: ""` no ambiente do servidor. A fumaça usa o perfil `local` sem Mailpit; sem isso os e-mails dela falhariam ou cairiam na caixa de quem está desenvolvendo.

**São duas barreiras (R3):** o perfil `local` e o endereço da própria máquina. Se alguém ligar o perfil `local` na hospedagem por engano, não há nada em `localhost:8025`: o e-mail fica na fila e nada sai para terceiros.

**Quem usa `EmailSender`:** `EmailService` é o único chamador na produção. `ReceiptMailer` lê a situação da mensagem, então, com o Mailpit parado, o recibo aparece como não enviado, o que está certo. Os testes `*IT` não ligam o perfil `local`, e seguem com o `Outbox`.

### 4.2 Armazenamento (R5) · `infra/docker-compose.yml`

O `command` do `storage` ganha `-master.volumeSizeLimitMB=32 -volume.max=0`.

- Medição da auditoria: 7 volumes de 1 GB no primeiro envio; com 32 MB, cerca de 224 MB por bucket.
- `-volume.max=0` é necessário: o padrão é 8 volumes, e 8 × 32 MB daria um teto de 256 MB, já quase todo tomado pelo primeiro bucket. Com 0, o limite segue o disco livre. Medido: dois buckets com 500 MB usaram 14 volumes.
- **Volume que já existe:** os arquivos continuam valendo, mas o espaço já reservado não volta sozinho. O README explica como liberar: apaga só os arquivos enviados localmente (logos, fotos, comprovantes) e a pessoa decide. Nenhum script faz isso.

  ```
  docker compose -f infra/docker-compose.yml rm -sf storage
  docker volume rm ctcore_storage-data
  docker compose -f infra/docker-compose.yml up -d --wait storage
  ```

  Depois, reiniciar o back-end, que cria o bucket ao subir.
- `OrganizationBase.java:33` usa o mesmo comando no Testcontainers e não muda: o contêiner é apagado ao fim (D4).

### 4.3 README da raiz (R1, R4, R6)

**Nova seção "Sistema inteiro"**, no começo de "Ambiente local". Requisitos: Docker com Compose, Java 21 (`JAVA_HOME`), Node 24 e `bash` (no Windows, Git Bash). Tudo a partir da raiz:

```
docker compose -f infra/docker-compose.yml up -d --wait       # 1. banco, arquivos e caixa de e-mail
bash infra/scripts/prepare-runtime-db.sh                      # 2. papel do banco, antes da primeira subida do back-end
./backend/mvnw -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local   # 3. em outro terminal
bash infra/scripts/seed.sh                                    # 4. com o back-end de pé
# 5. pare o back-end (Ctrl+C) e repita o passo 3: a partida gera as aulas da Agenda
cd frontend && npm ci && VITE_USE_MSW=false npm run dev       # 6. em outro terminal
```

Texto em volta, curto:
- O passo 3 está pronto quando `http://localhost:8081/actuator/health` responde `UP`.
- Abrir `http://localhost:5173` no Chrome ou no Firefox e entrar com `admin@ctcore.test` / `admin123`. O Coordenador pede o código das duas etapas. O Safari pode recusar o cookie de sessão, que é `Secure`, em `http://localhost` (não conferido).
- **Sem `VITE_USE_MSW=false`, o front usa dados inventados e aceita qualquer senha.** Sinal: a sessão abre como "Ana", Coordenadora.
- E-mails em `http://localhost:8025`. SMS e push não aparecem em lugar nenhum.
- API em outra porta: `API_PROXY=http://localhost:<porta>`, que já existe em `vite.config.ts`.

**Correções no que já existe:**

| Onde | Mudança |
| --- | --- |
| `:82`, `npm run dev` | "dados inventados (MSW), sem back-end; sistema inteiro: seção acima" |
| `:74`, linha do `mailbox` | recebe os e-mails do back-end no perfil `local`; tirar o SMTP, que nada usa |
| "Aulas na Agenda" | diz que só turma criada pela tela mostra aulas; o seed `31-aulas.sql` faz a partida seguinte gerá-las. Trocar por "reinicie o back-end" |
| "Imagens e Publicação" | `prepare-runtime-db.sh` depois do `up` do banco (sem ele, banco novo recusa a conexão); comando do Linux escrito inteiro, com `--network host`, porque o banco só escuta em `127.0.0.1`; o de macOS e Windows mantém `host.docker.internal`; `-e SPRING_PROFILES_ACTIVE=local` veio da #1195 |
| "Ambientes", linha Local | back-end e front, com ou sem MSW |
| "Ambientes", parágrafo novo | limitação do staging, abaixo |
| Volumes | como liberar o espaço (4.2) |

**Limitação do staging, texto proposto:** "No staging nenhum e-mail sai, e o texto dele não fica guardado: a mensagem é apagada ao enviar e o banco só tem o hash do código. O que dá para fazer: entrar com as contas do seed e copiar o link do convite de um responsável ou de um aluno adulto na ficha do aluno (RN-ACE-26). O que só dá para concluir no local, até a #176: nova senha, convite da equipe, troca de e-mail e confirmação do cadastro. Não há tela nem rota que mostre esses links, porque quem os vê entra na conta de outra pessoa."

### 4.4 Outros textos

- `backend/README.md`: `:189`, o `docker run` sai e dá lugar a um link para "Imagens e Publicação" (um lugar só, DOCS-04); `:172`, o e-mail simulado também vai para o Mailpit no perfil `local`; tabela de variáveis ganha `MAILBOX_URL`; `:22`, o que o perfil `local` faz.
- `frontend/README.md:29`: aponta para "Sistema inteiro".
- `infra/README.md`: aponta para "Ambiente local".
- `AGENTS.md`, "Limitações aceitas": uma linha com a limitação do staging.
- **Especificação, RNF-40** (`00-visao-geral.md`): promete a "Caixa de saída, uma tela da equipe da plataforma que só existe no ambiente de teste". Ela nunca foi feita, nenhuma issue aberta a cobre, e ela é justamente o que não vamos criar. Texto novo (D3): "...e-mails, SMS e push vão para a 'Caixa de saída', guardada só na memória do servidor, sem tela nem rota; no ambiente local, os e-mails vão também para uma caixa de e-mail falsa".
- OpenAPI, MSW e telas: nada muda.

### 4.5 Testes (escritos agora, executados no PR final)

- **Novo** `LocalMailboxEmailSenderTest`, com `HttpServer` local como em `HttpPostalCodeLookupTest`: corpo e acentos (CA2); grava também no `Outbox`; servidor parado e status 400 lançam, sem endereço nem texto na mensagem (CA3); host externo é recusado (CA5).
- `IntegrationWiringTest`: perfil `local` com endereço usa o novo; perfil `local` com endereço vazio, sem perfil e com outro perfil usam o simulado, mesmo com `base-url` definido (CA4); `mode=off` no perfil `local` continua desligado.
- **Nenhum teste existente deve quebrar.**

### 4.6 Riscos

- **Mailpit parado:** o primeiro envio espera até 2 s dentro da operação, às vezes com transação aberta. Só no local; conexão recusada responde na hora.
- **Só `postgres` de pé:** e-mails ficam na fila e o log avisa. O README diz.
- **Volume antigo do armazenamento** com o comando novo: segue lendo e gravando (medido).

## 5. Tarefas

- [x] T1 (R2, R3): `LocalMailboxEmailSender`, `IntegrationConfig`, `application-local.yml`, `rodar.mjs` e testes.
- [x] T2 (R5): `docker-compose.yml`, com a medição.
- [x] T3 (R1, R4, R6): README da raiz, os outros textos e a RNF-40.
- [x] T4: comandos do README executados, com a tabela abaixo.

## 6. Decisões

- **D1 · Como chegar ao Mailpit.** (a) SMTP; (b) API HTTP do Mailpit. **Escolhida: b.** Nenhum código SMTP no produto.
- **D2 · Mailpit fora do ar.** (a) ignorar e dar como enviado; (b) deixar na fila. **Escolhida: b.** O e-mail não se perde e o caminho é o mesmo do envio real.
- **D3 · RNF-40 promete uma tela que não existe.** (a) corrigir o texto aqui; (b) deixar para a #1203. **Escolhida: a.** Muda uma regra escrita: marcar `decidido pelo agente`. O dono pode querer a tela no futuro.
- **D4 · Armazenamento dos testes (`OrganizationBase`).** (a) mudar junto; (b) deixar. **Escolhida: b.** O espaço volta ao fim do teste.
- **D5 · `npm run dev` continua com o mock.** (a) sim, e o README avisa; (b) inverter o padrão. **Escolhida: a.** Inverter mudaria e2e, visual e o hábito de quem só faz tela.
- **D6 · `seed.sh --url` falha (achado da prova).** (a) corrigir aqui; (b) avisar no README e tratar à parte. **Escolhida: b.** Ele esbarra em mais de um ponto (abaixo) e mexe na proteção da auditoria, o que pede decisão própria. Issue: #1243.

## Construção

Comandos de ambiente executados em 27/12/2026, no Linux, com projeto do compose, portas e volumes próprios, passados por variável. Testes automáticos escritos e **não executados; rodam no PR final**: `LocalMailboxEmailSenderTest` e `IntegrationWiringTest`.

| Critério | Prova |
| --- | --- |
| CA1 | Passos 1 a 6 em banco novo. Senha `123` recusada ("E-mail ou senha incorretos."); `admin123` entra; 60 alunos e 144 aulas no banco, vistos em Alunos e na Agenda. No modo mock, a senha `123` entra como "Ana" |
| CA2 | "Esqueci minha senha" de `aluno@ctcore.test`: a mensagem chegou na caixa, o link abriu a tela, a senha nova foi criada e entrou |
| CA3 | Caixa parada e caixa travada (`docker pause`): o pedido respondeu 200 em 0,02 s e a mensagem ficou `PENDING`; com a caixa de volta, as 3 chegaram na 2ª tentativa. Subida com a caixa travada e as 15 tarefas do dia por rodar: pronta em 8 s, 15 concluídas |
| CA4 | Imagem sem o perfil `local`, em modo homologação e com o endereço da caixa configurado: a mensagem saiu `SENT` pelo simulado, sem texto guardado, e a caixa ficou com 0 mensagens |
| CA5 | Imagem no perfil `local` com `MAILBOX_URL=http://mail.example:8025`: não subiu e citou a chave. As outras recusas (`host.docker.internal`, `https`, `smtp`, IP da rede, `localhost` como usuário da URL) estão só no teste |
| CA6 | Primeiro arquivo de 1 KB: 7169 MB com o comando antigo, 225 MB com o novo. Volume criado com o antigo e aberto com o novo: 13 de 13 arquivos iguais e 20 novos gravados. 500 MB em 2 buckets: 100 de 100 iguais, 553 MB |
| CA7 | `docker run --network host` da imagem: `UP`, e um e-mail pedido a ela chegou na caixa |
| CA8 | Texto em "Ambientes", no README |

Log do servidor nas três subidas: nenhuma linha com destinatário, assunto ou link.

### Comandos do README

"Todo comando do README foi executado como está escrito" fica **parcial**.

**Executados e funcionaram:** `up`, `down` e `down -v` do compose (também de dentro de `infra/` e com `-p`); `prepare-runtime-db.sh`; `spring-boot:run`; `seed.sh`; `npm ci`, `npm run dev` nos dois modos, `build`, `lint`, `typecheck`; `docker build` das duas imagens; `docker run` do front e do back-end no Linux; `publish-image.sh` com `registry:2`; `openssl rand`; `git log origin/main..origin/dev`; `gh issue list` e `gh pr list`.

**Executados com diferença do texto:** as portas do `docker run` e do registro foram outras, passadas por `-e` e `-p`; os três comandos que recriam o armazenamento rodaram com o nome do volume da prova; o passo 6 foi feito em duas partes (`npm ci` e depois `npm run dev`); o back-end foi parado por sinal, e não por Ctrl+C; o Node era o 26, não o 24.

**Executado e falhou:** `seed.sh --url` em banco declarado. O `truncate` esbarra no gatilho `audit_log_no_truncate`; a transação é desfeita e os dados continuam lá. Numa cópia do script com o gatilho desligado, o seed falhou depois, em `10-turmas.sql` (chave estrangeira de `training_class`). O `seed.test.sh` usa um `psql` simulado e não vê isso. Sem a declaração, ele recusa, como deve. O README avisa.

**Sem prova:**

| Comando | Motivo |
| --- | --- |
| `docker run` com `host.docker.internal` | é para macOS e Windows; a máquina é Linux |
| `npm test`, `test:cov`, `e2e:full`, `mvnw verify`, `changed-areas.test.sh` | são suítes; rodam no PR final |
| `gh pr create --base main` | publica e é do dono |
| Passos de Vercel, Render e Cloudflare, e a medição de proxies | dependem dos painéis da hospedagem |
| Safari em `http://localhost` | não há Safari na máquina |

Conferido antes do commit: `mvnw test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh`, `bash -n` nos scripts e gitleaks. Referências visuais: nenhuma.
