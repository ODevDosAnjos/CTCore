# 1194 — Técnica: teste de fumaça com o front e o servidor de verdade, e mock tão rígido quanto o servidor

Origem: issue #1194 (épico #1170). Branch: `item/1194-fumaca-front-servidor-mock-rigido`.
Tempos: especificar não registrado · construir não medido · verificar 0 · entregar 0

Aprovado pela coordenação em 26/12/2026. As decisões estão na seção 6, com o que mudou na aprovação; o que a construção fez diferente do plano está em "Desvios".

**Tamanho:** grande para um PR só, mas revisável em 4 etapas, um commit cada: (1) contrato e seed; (2) mock; (3) fumaça local; (4) CI e documentação. Sem migração. Só muda o contador de "Pedidos" no menu (D1); nenhuma referência visual muda.

## 1. Objetivo

Ligar a tela ao servidor num teste que roda a cada PR e na máquina, com um comando. Fazer o mock recusar a consulta que o servidor recusa. Conferir respostas reais contra `docs/openapi.yaml`.

Fora do escopo:
- corrigir os defeitos das outras sub-issues (a fumaça os registra como exceção);
- validar no mock o corpo das escritas e a forma das respostas dele (CTR-07, "Formas": id de aula composto, datas sem hora, `shortName` a mais). Não está no "Pronto quando"; fica registrado aqui;
- validar pedidos que um teste intercepta com `server.use` (D4);
- a suíte completa contra o servidor antes da `main` (#188);
- arquivos (S3): a fumaça sobe sem armazenamento.

## 2. Requisitos

- R1: `npm run fumaca`, em `frontend/`, sobe um PostgreSQL, um servidor e o front sem mock, roda num navegador e desmonta tudo, sem tocar no banco, nas portas nem nos volumes do desenvolvimento.
- R2: a fumaça entra pela tela com cada perfil do seed, abre as telas que o perfil alcança e falha com resposta 4xx ou 5xx inesperada, exceção de JavaScript ou tela de erro.
- R3: defeito conhecido é exceção com número de issue, e a fumaça reprova quando a exceção deixa de ser necessária.
- R4: o mock recusa página, tamanho, ordem, valor de lista, data e identificador inválidos, num ponto só, com regras geradas do contrato.
- R5: respostas reais (status e corpo) são comparadas com o contrato, e as diferenças do CTR-04 são corrigidas.
- R6: o seed só tem comunicado que o sistema produz (CTR-06), e os fluxos que dependem de coluna gravada pelo sistema são provados sem gravá-la à mão.
- R7: o CI roda a fumaça em todo PR que muda back-end ou front-end, e o `ci-gate` a exige.

## 3. Critérios de aceite

- CA1 (R1) [falha hoje: não existe]: dado o Docker ligado e nada de pé, quando rodo `npm run fumaca`, então ele termina com 0 e não sobra contêiner, volume, rede nem processo dele; também depois de falha e de Ctrl+C.
- CA2 (R1): dado o ambiente de desenvolvimento no ar (5432, 8080, 8081, 5173, 8333), quando rodo a fumaça, então os dois convivem e o banco de desenvolvimento não muda.
- CA3 (R2) [falha hoje]: dado Coordenador ou Administrador na tela inicial, quando o menu carrega, então nenhuma chamada responde 4xx. Hoje `GET /portal-requests?page=1&size=1` responde 400.
- CA4 (R2): dados os 8 perfis do seed, quando cada um abre as telas dele, então nenhuma resposta de `/api/v1` é 4xx/5xx fora das exceções, não há `pageerror` e o título da tela aparece.
- CA5 (R2): dado o Administrador, quando grava um aluno pelo cadastro rápido, então ele aparece na lista (prova CSRF, cookie e escrita).
- CA6 (R3): dada uma exceção cujo defeito foi corrigido, quando a fumaça roda, então ela falha com "A exceção da #N não é mais necessária: apague-a".
- CA7 (R4) [falha hoje]: dadas as 32 consultas em que a auditoria viu o mock aceitar o que o servidor recusa, quando chamam o mock logado, então cada uma responde o status do servidor (400 ou 422) com `fields[0].field` igual ao parâmetro.
- CA8 (R4): dada consulta inválida sem sessão ou sem permissão, então o mock continua respondendo 401 ou 403, não 400.
- CA9 (R4): dado o contrato alterado sem gerar a tabela de novo, quando os testes rodam, então um deles falha dizendo o comando a rodar.
- CA10 (R5) [falha hoje]: dado o servidor com o seed, quando todo GET do contrato é chamado com os perfis, então status e corpo batem com o contrato; GET não chamado precisa estar numa lista com motivo.
- CA11 (R6) [falha hoje]: dado o seed aplicado duas vezes, então todo comunicado de destino `CLASSES` está ligado a um dia sem aula da mesma unidade, com `notice_status = 'Agendado'`.
- CA12 (R6): dado um adulto criado pelo cadastro rápido com e-mail, quando aceita o convite pelo link da ficha e entra, então o portal traz o cadastro dele. A #1172 já entrou: a conferência é direta.
- CA13 (R7): dado um job `smoke` que falha, então o `ci-gate` falha.

## 4. Plano técnico

### 4.1 Causas

- INF-03: `frontend/playwright.config.ts` e `playwright.visual.config.ts` sobem só o Vite com MSW, e nenhum job do `ci.yml` sobe o servidor.
- CTR-07: cada rota do mock confere os parâmetros à mão, e várias não conferem. Em `mocks/handlers.ts`: `emailHistory` (420), `auditList` (475), `/portal-requests` (7859), `/payment-proofs` (7976); e `mocks/imports.ts:47`. Nenhuma confere se o identificador é UUID, salvo `studentId` em `/benefits`.
- CTR-04: `ContractRoutesTest` só compara método e caminho.
- CTR-06: `infra/seed/19-comunicados.sql:14-18` grava `CLASSES` sem `no_class_day_id`. O sistema só cria esse destino em `AnnouncementWrite.noClassDayNotice` e `noClassDayEve`, sempre ligado ao dia.

### 4.2 Etapa 1: contrato e seed

`docs/openapi.yaml`:

| Onde | Mudança |
| --- | --- |
| `StudentDetail` | `anonymizedAt` (date-time, nullable) |
| `StudentRecord` | tirar `photoUrl` e `ageRange` de `required`: `StudentRecords.java:42` usa `NON_NULL` e os omite quando nulos |
| `StudentDataExport`, `registration` | `pendingGuardianName`, `pendingGuardianPhone` (string, nullable) |
| `AccountDataExport`, `access.attempts[].result` | acrescentar `SIGNED_IN` e `SESSION_REPLACED` (conferir contra `LoginAttempts.Result`) |
| `NotificationType` | acrescentar `PLATFORM_NOTICE` |
| `sort` das 7 listas que o aceitam | `pattern` com os campos de cada uma. `/students`, `/teachers`, `/classes`: `^(name\|(name\|createdAt),(asc\|desc))$`. `/announcements`: `createdAt, date, title, type`. `/charges`: `createdAt, dueOn, amount, student`. `/charges/overdue`: `daysLate, amount, student`. `/platform/organizations`: `name, joinedAt, lastAccessAt, invoiceCents, seatsNow` |
| `/portal/announcements`, `page` e `size` | tirar `minimum`/`maximum` e dizer que valor fora da faixa é ajustado (`PortalAnnouncements.java:95` limita, não recusa) |
| `/audit`, `/audit/export`, `/emails`, `/students/{id}/emails`, `/imports/templates/{type}`, `/portal/charges/pix-instructions`, `/portal/payments/options` | `x-invalid-query-status: 422` na operação (ver 4.3) |
| 18 GETs com parâmetro tipado e sem 400: `/home/*` (3), `/graduations/options`, `/plans/summary`, `/search`, `/portal/home`, `card`, `info`, `shell`, os dois `/portal/...` de `ids`, `/audit` (2), `/emails` (2), `/payment-proofs`, `/imports/templates/{type}` | declarar 400 |
| `POST /payment-proofs/{id}/confirm`, `/portal/charges/proof`, `/imports/files` | declarar 400 |
| `POST /auth/password` | declarar 429 |
| `info.description`, "Convenções" | "Identificador malformado no caminho responde 400 VALIDATION_ERROR em qualquer rota" (são 33 GETs; ver D6) |

Não declarar o 409 por byte NUL (`/auth/password-reset`, `/public/signup/coupon-check`, `/platform/release-notes`) nem o 403 das rotas públicas: são defeitos da #1196, não contrato. O `targetKind: CLASSES` também não entra no enum: o seed é que está errado.

`frontend/src`: acompanhar os tipos só onde o `typecheck` pedir (`photoUrl` opcional na ficha).

`infra/seed/19-comunicados.sql`, depois dos inserts do comunicado 4, no mesmo padrão idempotente do `12-alunos.sql:136`:
- `insert into no_class_day_class` das turmas 1 e 2 no dia `md5('ctcore-seed-noclass-h' || md5('ctcore-seed-unit-1')::uuid)::uuid` (criado no `11-agenda.sql`), `on conflict do nothing`;
- `update announcement set no_class_day_id = …` onde o id é o do comunicado 4 e a coluna é nula;
- `update no_class_day set notice_mode = 'SCHEDULED', notice_at = <scheduled_for do comunicado>, notice_status = 'Agendado'` desse dia, como `AnnouncementWrite.linkDay` (317).

Efeito: o feriado da Tijuca passa a valer só para as duas turmas. Conferir que nenhum outro teste de seed conta aulas daquele dia (a busca por `noclass-h` só achou o próprio seed).

`backend/src/test/.../db/SeedDataIT.java`, `announcementsSeed` (408): acrescentar a conferência do CA11. As contagens atuais continuam.

### 4.3 Etapa 2: mock

**Tabela gerada.** `frontend/scripts/contrato-consultas.mjs` lê `../docs/openapi.yaml` com o `yaml` que já é dependência e grava `frontend/src/mocks/contratoConsultas.json`: por GET, `{ status, params: { nome: { tipo, formato, enum, min, max, pattern, lista, maxItems } } }`. Comando `npm run contrato:mock`. Precisa ser arquivo gerado porque o contrato não chega ao navegador em todo lugar: o teste visual monta só `frontend/` no contêiner (`scripts/visual-docker.sh`) e a imagem do front também só copia essa pasta.

**Validação.** `frontend/src/mocks/consultaInvalida.ts`: `consultaInvalida(rota, URLSearchParams)` devolve `{ status, field, message } | null`.
- Parâmetro ausente ou vazio passa (o servidor o trata como sem filtro; `listsMulti.msw.test.ts` já fixa isso). Parâmetro fora do contrato também passa, porque o Spring o ignora (`charge-reminders`/`billing` usam `days=60`). `required` não é conferido: continua com cada rota.
- Lista sem `explode` separa por vírgula e confere cada item e o `maxItems`; com `explode`, usa `getAll`.
- Status: UUID, inteiro e booleano malformados são sempre 400, porque quem recusa é a conversão do Spring. O resto (enum, data, faixa, ordem, `maxItems`) usa `x-invalid-query-status`, ou 400 sem ele.
- UUID: `/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i`, a mesma forma que o mock já usa em `/benefits`.
- Exceção única, comentada: `lessonId` de `/students/simple`, porque o id de aula do mock é composto (`<turma>-<data>-<hora>`, `handlers.ts:1438` e `1549`) e aparece em rotas de `visual/casos.ts`.

**Ponto único.** No fim de `handlers.ts`, no `export const handlers`, envolver o resolver de dentro: `comEstadoForcado(comSomenteLeitura(comConsultaDoContrato(r)))`. Só para GET:

```ts
const ruim = consultaInvalida(r.path, new URL(info.request.url).searchParams);
if (!ruim) return r.resolver(info);
try { const res = await r.resolver(info); if (res instanceof Response && res.status >= 400) return res; } catch { /* o valor inválido quebrou o simulado */ }
return error(ruim.status, ruim.status === 422 ? "UNPROCESSABLE" : "VALIDATION_ERROR", "Dados inválidos.", [ruim]);
```

Chamar o resolver primeiro mantém 401, 403, 404 e as mensagens que cada rota já dá (CA8), sem copiar permissão. As validações à mão de cada rota ficam: apagá-las mexeria em dezenas de trechos de um arquivo que outros itens alteram ao mesmo tempo.

**Contador do menu.** `features/permissions/usePendingRequests.ts:6`: `size=1` passa a `size=25` (D1). `usePendingRequests.test.tsx` fixa `size=1` e muda junto; o caso novo usa o mock base, para falhar se o tamanho voltar a ser inválido.

### 4.4 O que o mock rígido quebra (estimativa por leitura; nada foi rodado)

Dois fatos limitam o estrago: a auditoria mandou ao servidor real as consultas de todas as telas, e só `size=1` e os dois tipos de Benefícios foram recusados; e os testes de tela trocam a rota com `server.use`, que não passa pela validação.

| Grupo | Situação |
| --- | --- |
| Tudo que mostra o contador de Pedidos pelo mock base (moldura, e2e do menu, imagens do visual) | **quebraria com certeza** sem a troca para `size=25`; com ela, nada muda |
| `students.msw.test.ts:261-262`, painel da aula e ficha pela aula (`LessonPanelPage`, `visual/casos.ts:190, 405, 406`) | **quebrariam com certeza** sem a exceção do `lessonId` |
| Testes que trocam só parte das rotas e usam ids como `"u1"`, `"c1"`, `"a"`: a rota não trocada passa de lista vazia a 400 | **prováveis**, a conferir: `CancelLessonDialog`, `AnnounceLessonDialog`, `RecordEnrollment`, `RecordSummary`, `ApprovedFlow`, `StudentFinancialTab`, `GrantBenefitDialog`, `RegisterGraduationDialog` |
| Testes que montam o `App` inteiro (103 arquivos) e trocam as unidades por `"u1"`: Início, sino, busca e `/portal/shell` recebem `unitId=u1` | **possíveis**; a maioria só ficaria com um bloco em erro fora do que o teste olha. Atenção a `ManagementShell`, `PortalShell`, `NotificationPanel`, `UnitScope`, `AdministratorHomePage`, `CoordinatorHomePage` |
| `src/mocks/*.msw.test.ts` | lidos por busca: os que passam valor inválido já esperam 400 |

Correção de cada um: trocar o id curto por UUID fictício no teste, nunca afrouxar a validação. Como `handlers.ts` puxa quase a suíte toda, **esta etapa precisa de uma rodada completa do Vitest** (D5).

### 4.5 Etapa 3: fumaça

O que foi construído difere em alguns pontos deste plano; ver "Desvios", na seção 7.

Tudo em `frontend/fumaca/`, para o `changed-areas.sh` disparar sozinho e não cruzar com a #1193.

- **`rodar.mjs`** (Node, sem dependência). Comando em `package.json`: `"fumaca": "node ../infra/scripts/fila.mjs fumaca -- node fumaca/rodar.mjs"`, na mesma fila do visual e do e2e. Passos:
  1. `mvnw -B -q -f ../backend/pom.xml package -DskipTests`, ou usa `FUMACA_JAR`;
  2. com `COMPOSE_PROJECT_NAME=ctcore-fumaca` e `POSTGRES_PORT=55432`, `docker compose -f infra/docker-compose.yml down -v` (sobra de rodada anterior) e `up -d --wait postgres`. A variável vence o `name: ctcore` do arquivo, então contêiner e volume são outros;
  3. `infra/scripts/prepare-runtime-db.sh`, sem mudança: ele usa `docker compose` e herda o projeto;
  4. `java -Xmx512m -XX:TieredStopAtLevel=1 -jar` com `SPRING_PROFILES_ACTIVE=local`, `SERVER_PORT=58080`, `MANAGEMENT_PORT=58081`, `CTCORE_SEED=homologacao`, `CTCORE_SEED_DIR=<repo>/infra/seed`, `APP_BASE_URL=http://localhost:5188`, `STORAGE_PORT=1` (para não criar bucket no armazenamento de desenvolvimento) e `LOG_DIR` em `frontend/test-results/fumaca`. O servidor migra, aplica o seed e gera as aulas numa partida só, o mesmo caminho do staging. `StorageConfig` só avisa quando não há armazenamento;
  5. esperar `:58081/actuator/health/readiness`, com limite e parando se o processo morrer. O Spring só aceita tráfego depois do `DailyCatchUp`, então as aulas já existem;
  6. aplicar `25-duas-etapas-local.sql` com `psql` no contêiner (o seed de homologação pula os `*-local.sql`);
  7. `playwright test -c playwright.fumaca.config.ts`;
  8. sempre, inclusive em sinal: encerrar o Java pelo PID e `down -v` do projeto `ctcore-fumaca`. `FUMACA_MANTER=1` deixa tudo de pé para investigar.
- **`playwright.fumaca.config.ts`**: `testDir: ./fumaca`, `testMatch: *.fumaca.ts`, `workers: 1`, `retries: 0`, pt-BR, `America/Sao_Paulo`, `channel: process.env.FUMACA_CANAL`. `webServer`: `vite build` e `vite preview --port 5188 --strictPort`. É o pacote de produção, em que o MSW não existe. Navegador: o do Playwright, com o mesmo pré-requisito do e2e (`npm ci` e, na primeira vez, `npx playwright install chromium`).
- **`vite.config.ts`**: `"/api": process.env.API_PROXY ?? "http://localhost:8080"`. O `preview` herda o `server.proxy`.
- **`contas.ts`**: contas e senhas fictícias do README e o TOTP do segredo público, com `node:crypto`.
- **`vigia.ts`**: `vigiar(page, perfil)` guarda respostas de `/api/v1` com status ≥ 400 e `pageerror`, e confere cada corpo JSON com `contrato.ts`. O 401 de `GET /auth/session` antes do login é esperado, por regra fixa.
- **`contrato.ts`** e **`contrato.test.ts`**: `conferir(metodo, caminho, status, corpo)` contra o `openapi.yaml`: `$ref`, `allOf`, `oneOf`, `nullable`, `required`, `enum`, formatos, campo a mais. A auditoria validou assim 137 GETs em cerca de 100 linhas; a mesma lógica, sem dependência nova. O teste roda no Vitest, sem servidor.
- **`telas.fumaca.ts`**, um teste por perfil: `coordenador`, `admin`, `professor`, `aluno`, `responsavel`, `multiplo` (escolha de vínculo), `dono`, `suporte`. As telas saem de `src/routes.ts`: sem parâmetro, sem `redirect`, `hasScreen` e `canAccess` com as permissões que o servidor devolveu, então tela nova entra sozinha. Plataforma: `dono` abre todas; `suporte`, só as do menu dele (`PlatformShell.tsx:28`), porque as outras respondem 403 por regra. Além delas, uma ficha de aluno com as abas, turma, professor, cobrança, plano e aula, com o primeiro id que a API listar. Em cada tela: rede quieta, `h1` visível e nenhum texto de falha de carregamento.
- **`fluxos.fumaca.ts`**: CA5, CA12 e as provas de 4.6.
- **`contrato.fumaca.ts`** (CA10): cada GET do contrato, com os perfis, por `fetch` dentro da página. Ids vêm das listas, por uma tabela `rota → lista de origem`. GET sem chamada fica em `semChamada`, com motivo (os 9 da auditoria: PDF, tentativa de pagamento, CEP, convite). Rota nova sem uma das duas coisas reprova.
- `tsconfig.node.json`: incluir `fumaca` e a config nova.

Nada compara data do seed com "hoje".

### 4.6 Exceções conhecidas

`frontend/fumaca/excecoes.ts`, um mecanismo só: `excecao(issue, motivo, prova)`. Ela roda a prova certa. Falhou: anota `#N` no relatório e segue. Passou: reprova com o texto do CA6. Cada exceção cobre uma asserção, não o teste inteiro; por isso não se usa `test.fail()`, que aceitaria qualquer outra falha do mesmo teste. Resposta HTTP inesperada durante uma tela só é tolerada se casar com `perfil + método + caminho + status` de uma exceção, e exceção sem ocorrência no perfil dela também reprova.

O que falharia na data do plano (a lista que ficou está na seção 7):

| Issue | Prova na fumaça | Hoje |
| --- | --- | --- |
| #1192 | `GET /portal-requests?page=1&size=1` | 400 em toda tela da gestão, Coordenador e Administrador. **Sem exceção se D1 for aceita** |
| #1180 | filtro "Nível" com nível que tem aluno | 200 com zero linhas |
| #1180 | busca de aluno por CPF e por telefone | 200 com zero linhas |
| #1180 | Benefícios com Bolsa e Desconto | 400 e tela de erro |
| #1172 | CA12, portal do adulto que aceitou o convite | portal vazio. A conta `aluno@` do seed não mostra o defeito, porque o seed liga a conta |
| #1191 | "Último acesso" da academia no painel, depois dos logins | "—" |
| #1196 | recibo público e cadastro abertos com a sessão do Dono | 403 |

Abrir telas não acusaria os demais defeitos abertos: eles precisam de tempo passado, corrida, e-mail ou janela específica, e a prova deles é o IT de cada item. A #1200 (gestão que abre `/portal/agenda`) entra só se quem constrói vir o erro nas telas visitadas.

Antes de fechar a lista, trazer `origin/epico/1170-correcoes` de novo: a #1196 está em construção e pode já ter saído. **Consequência para o épico:** quem corrigir uma dessas issues apaga a exceção no mesmo PR, senão a fumaça reprova. É o efeito desejado; avisar os agentes.

### 4.7 Colunas gravadas à mão

- `announcement.no_class_day_id`: corrigida aqui (CA11).
- `student.account_id`: só passa a ser gravada pelo sistema na #1172. O plano dela (D10) troca um teste e deixa os outros para cá. Trocar antes faria falhar `PortalTermBase` (base de quase todo `Portal*IT`), `PortalStudentsIT`, `OverdueFlowIT`, `ReactivationIT`, `StudentAnonymizationIT`, `CoordinatorHomeIT`, `PaymentDateIT` e `AccountProfileIT`.
- `account_link.last_access_at`: só na #1191. Os testes de risco (`PlatformOrganizationsRiskIT` e outros) precisam de datas antigas e continuam gravando; falta um teste com login de verdade, que já está no "Pronto quando" da #1191.

Proposta (D3): a prova pelo caminho real fica na fumaça desde já, como exceção, e os ITs que testam outra coisa continuam como estão. O quarto item do "Pronto quando" só é marcado quando #1172 e #1191 entrarem.

### 4.8 Etapa 4: CI e documentação

`.github/workflows/ci.yml`: job `smoke`, `needs: changes`, se `backend == 'true' || frontend == 'true'`, `ubuntu-latest`, sem `container` (precisa do Docker da máquina). Passos: checkout, `setup-java` com cache do Maven, `setup-node` com cache, `npm ci`, `npm run fumaca` com `FUMACA_CANAL=chrome` (o Chrome que a máquina do GitHub já traz; evita baixar navegador) e envio de `playwright-report` e do log do servidor. Entra em `needs` do `ci-gate`. `timeout-minutes: 20` para começar; ajustar pela primeira medição.

**Cruza com a #1193** neste arquivo: aqui só entram um bloco novo e uma palavra na lista do `ci-gate`. Se ela criar repetição para downloads, usar a mesma no passo do Maven. `changed-areas.sh` não muda aqui; pedir à #1193 que `infra/docker-compose.yml` e `infra/scripts/prepare-runtime-db.sh` disparem o `backend`.

Documentação: `frontend/README.md` (seção "Teste de fumaça": comando, variáveis, exceções), `AGENTS.md` (Comandos; fumaça na lista do que é do CI e da fila; `npm run contrato:mock` ao mudar parâmetro de consulta) e `docs/especificacao/00-visao-geral.md`:
- RNF-32, de "Contrato da API contra o OpenAPI." para "Contrato da API contra o OpenAPI: rotas, status e corpo das respostas do servidor, e os parâmetros que o mock aceita."
- RNF-36, acrescentar: "A cada PR, um teste de fumaça abre as telas principais com o servidor de verdade."

### 4.9 Quem mais usa o que muda

- `contratoConsultas.json` e `handlers`: Vitest, `npm run dev`, e2e e visual. O build de produção não leva o mock (`main.tsx`, só em `DEV`).
- `docs/openapi.yaml`: `ContractRoutesTest`, `OpenApiContractTest`, `msw.test.ts` e testes que leem o contrato. Só entram campos, valores e status; sai obrigatoriedade.
- `19-comunicados.sql`: `SeedDataIT`, `HomologationSeedIT` e o staging, que recria o banco quando o seed muda. `GET /announcements/{id}` do comunicado 4 passa a responder 409 (não editável), como na vida real.

### 4.10 Riscos

- **Cruzamentos.** A #1179 (servidor) já entrou na branch do épico (`2b5e8e9e`), depois da base desta branch: trazê-la antes de começar. Mudou `handlers.ts` e `openapi.yaml` em outros trechos. Qualquer item que mude parâmetro de consulta depois deste roda `npm run contrato:mock`, e o CA9 acusa se esquecer. #1190 e #1186: `openapi.yaml`. #1196: rotas públicas e 400 novos. #1195 vai inverter a trava do seed: `rodar.mjs` terá de se declarar homologação.
- **Instabilidade.** Um worker, sem repetição automática, espera por estado e não por tempo. O seed é novo a cada rodada.
- **Carga.** Um Java de até 512 MB, um PostgreSQL e um navegador, atrás da fila. A duração não foi medida; anotar a primeira no arquivo do item.
- **Segurança.** O seed apaga o banco: `rodar.mjs` só aponta para `localhost:55432` do projeto próprio e não aceita URL de fora. As credenciais são as públicas de desenvolvimento.

## 5. Tarefas

A situação de cada uma está na seção 7.

Toda suíte pela fila da coordenação (`pesada.sh`). Escrever primeiro os testes das etapas 1 e 2 e vê-los falhar numa rodada.

- T1 (R5, R6): CA11 em `SeedDataIT`, falhando; depois `19-comunicados.sql` e `openapi.yaml`. Prova: `./backend/mvnw -f backend/pom.xml verify "-Dtest=OpenApiContractTest,ContractRoutesTest" -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=SeedDataIT,HomologationSeedIT" -Djacoco.skip=true` e `bash infra/scripts/numeracao.sh`. Commit.
- T2 (R4): `mocks/consultaInvalida.test.ts` com as 32 consultas, CA8 e CA9, falhando; gerador, tabela, validação e ligação no `handlers`; `usePendingRequests`. Prova: `lint`, `typecheck`, `npx vitest run src/mocks src/features/permissions`.
- T3 (R4): uma rodada completa de `npm test` (D5), corrigir os testes com id curto e repetir só os que falharam. Commit.
- T4 (R5): `fumaca/contrato.ts` com teste. Prova: `npx vitest run fumaca`.
- T5 (R1, R2, R3): `rodar.mjs`, configuração, contas, vigia, exceções e telas. Prova: `npm run fumaca` verde; depois as provas negativas, registradas: tirar uma exceção necessária e pôr uma desnecessária, e as duas reprovam; Ctrl+C no meio e `docker ps -a`, `docker volume ls` sem `ctcore-fumaca`.
- T6 (R5, R6): `contrato.fumaca.ts` e `fluxos.fumaca.ts`. Prova: `npm run fumaca`. Commit.
- T7 (R7): job `smoke`, `ci-gate`, documentação e especificação. Prova: leitura do YAML e o CI do PR. Commit.

O visual das telas não é rodado para gerar nada. No CI, a suíte visual tem de passar sem nenhuma referência alterada; se uma mudar, o defeito é da validação.

## 6. Decisões

- **D1 (aprovada) · Contador do menu.** (a) trocar `size=1` por `size=25` aqui; (b) deixar para a #1192, com exceção na fumaça e um furo igual no mock. **Recomendada: (a).** É o defeito que motivou a issue, e o furo no mock seria no ponto exato em que ele falhou. Muda comportamento visível no sistema real: o número passa a aparecer ao lado de "Pedidos", como a tela sempre previu. No mock e nas imagens, nada muda. A #1192 fica com o resto.
- **D2 · Exceções.** (a) por asserção, com issue, reprovando quando sobra; (b) `test.fail()`; (c) esperar tudo ser corrigido. **Recomendada: (a).**
- **D3 (aprovada) · Colunas à mão.** (a) corrigir o seed aqui, provar pelo caminho real na fumaça e deixar os ITs; (b) segurar o item até #1172 e #1191; (c) trocar tudo depois, em outra passada. **Recomendada: (a)**, com o quarto item do "Pronto quando" marcado só quando as duas entrarem.
- **D4 · Validar também o que o teste intercepta com `server.use`.** (a) não; (b) sim. **Recomendada: (a).** Quebraria dezenas de testes com ids curtos, e a fumaça já cobre a consulta real de cada tela.
- **D5 (recusada: a suíte inteira é do CI) · Suíte inteira do front uma vez, local.** O AGENTS.md a deixa para o CI, mas esta mudança atinge todos os testes, e no épico o CI completo só roda no fim. **Recomendada: uma rodada, pela fila.** Sem ela, a lista de 4.4 continua estimativa.
- **D6 · 400 de identificador malformado no caminho.** (a) uma convenção escrita no contrato, que o validador conhece; (b) declarar em 33 GETs e nas escritas. **Recomendada: (a).**
- **D7 · Seed pela partida do servidor** (`CTCORE_SEED=homologacao`) em vez de `seed.sh` e nova partida. **Recomendada:** uma partida só, com as aulas geradas, e o mesmo caminho do staging.

## 7. Construção

Em 27/12/2026 o dono decidiu que os testes não rodam mais por item, e sim de uma vez no PR da branch do épico para a `dev`. Os resultados abaixo são anteriores e dizem em que código rodaram; o resto está em "Não executado".

### Tarefas

- [x] T1: seed e contrato (`a08374fa`).
- [x] T2: mock, tabela e contador do menu (`1cfd4b72`). Depois, com a #1196, a data fora de 1900 a 2199 também é recusada.
- [x] T3: no lugar da suíte inteira (D5 recusada), rodaram `src/mocks`, `src/features/permissions` e os 14 arquivos da tabela de 4.4. Nenhum teste com id curto quebrou.
- [x] T4: `fumaca/contrato.ts` e o teste.
- [x] T5 e T6: `npm run fumaca` escrito e rodado. **A última rodada completa teve 12 testes verdes e 1 vermelho**; o vermelho foi tratado depois e não rodou de novo.
- [x] T7: job `smoke`, `ci-gate`, documentação. O job nunca rodou.

### Provas executadas

| O quê | Código | Resultado |
| --- | --- | --- |
| `SeedDataIT` com o seed antigo (vermelho) | antes de `a08374fa` | 30 testes, 1 falha: comunicado `CLASSES` sem dia |
| `ContractRoutesTest`, `OpenApiContractTest`, `SeedDataIT`, `HomologationSeedIT` | mesclagem `327c9cb1` | 3, 4, 30 e 9 testes, 0 falhas |
| 32 consultas do CA7, `consultaInvalida` e CA9 com a tabela vazia (vermelho) | antes de `1cfd4b72` | falharam: o mock respondia 200 |
| `src/mocks`, `src/features/permissions`, `fumaca`, `StepDone` | `327c9cb1` com a etapa 4 | 85 arquivos, 636 testes, 0 falhas |
| `test:estrutura` | idem | 52 arquivos, 1020 testes, 0 falhas |
| `fila.test.mjs` | etapa 3 | 7 testes, 0 falhas |
| `changed-areas.test.sh` | etapa 4 | todos `ok` |
| Fumaça completa, de ponta a ponta | `327c9cb1` com a etapa 4 | 12 de 13; 3 min 29 s |

A fumaça completa levou 3 min 29 s: servidor 3 s (já compilado; a primeira compilação não foi medida), front 1 s, banco 6 s, servidor com seed e aulas 11 s, testes 3,1 min. Fez 2336 chamadas de leitura, com 200 em 137 de 146 rotas (as 9 restantes estão em `SEM_200`, com motivo) e nenhuma diferença do contrato. Abriu 214 telas e abas: Coordenador 78, Administrador 72, Professor 8, Aluno 11, Responsável 11, múltiplo 11, Dono 15, Suporte 8. Essa rodada terminou em falha e não deixou contêiner, rede, volume nem processo.

O teste vermelho foi o CA5: o defeito 3, abaixo. O fluxo passou a sair da linha antes de salvar.

### Exceções que ficaram

| Issue | O que a fumaça vê hoje |
| --- | --- |
| #1191 | o último acesso da academia não é gravado no login |
| sem issue (defeito 1) | cada leitura troca o `XSRF-TOKEN` |
| sem issue (defeito 2), duas | Minha conta do Dono e do Suporte: Notificações e Privacidade |

As da #1196, #1172 e #1180 foram apagadas, porque elas já entraram na branch do épico, e viraram conferência direta. Quem corrigir a #1191 apaga a dela.

### Defeitos novos, não corrigidos

1. **O token CSRF muda a cada resposta.** Todo GET autenticado devolve um `XSRF-TOKEN` novo, e a escrita feita junto com leituras recebe 403 ao acaso (visto em `POST /announcements/preview`, com cookie e cabeçalho diferentes no mesmo pedido). Causa provável, por leitura: `SecurityConfig` com `STATELESS`, em que cada pedido conta como autenticação nova e troca o token.
2. **Minha conta da equipe da plataforma.** `AccountPage.tsx` trata a conta sem vínculo como portal e mostra Notificações e Privacidade, que o servidor recusa (403 em `/auth/email-preferences`, `/portal/students` e `/portal/account-deletion`).
3. **Cadastro rápido: conferência e gravação juntas.** Clicar em Salvar com o cursor na linha manda, no mesmo instante, a conferência (`dryRun: true`) e a gravação. A gravação deu 201 e a conferência, 409 `CONFLICT`, embora o contrato diga que ela responde 200. O aluno é gravado uma vez só. Apareceu em uma rodada, ao acaso; por isso não virou exceção medida, e o fluxo evita o caso.

Também visto: `CoordinatorHomePage.test.tsx`, "CA9: carregando enquanto a rota demora", é instável sem este item (3 falhas em 6 rodadas sem o diff, 1 em 6 com ele).

### Desvios

- A tabela do mock é gerada e conferida por um teste do Vitest (`contratoConsultas.test.ts`; `npm run contrato:mock` o roda com `-u`), e não por um script à parte: um código só para gerar e conferir. Na última mesclagem, a linha de `/benefits` (`type` virou lista, #1180) foi editada à mão, porque o gerador é uma execução do Vitest.
- Portas 56432 e 58180 a 58182, e não 55432 e 58080. `fumaca/arquivos.mjs` faz o papel de um armazenamento S3 vazio: sem ele, `/payment-proofs` respondia 500 por falta do ambiente.
- O build do front é feito por `rodar.mjs`; o Playwright só sobe o `preview`. Tudo sai em `frontend/.fumaca/`.
- `fila.mjs` espera até 60 s no Ctrl+C, só para a fumaça, para dar tempo de desmontar.
- `rodar.mjs` só desmonta depois de conferir as portas: com elas ocupadas, o banco de pé é de outra rodada.
- A exceção guarda o valor de hoje e o certo; um terceiro valor também reprova.
- Dono e Suporte ativam as duas etapas pela API antes de abrir as telas, porque o seed os deixa sem.
- `changed-areas.sh` mudou aqui: `infra/docker-compose.yml` e `infra/scripts/prepare-runtime-db.sh` passam a disparar o back-end.
- Nenhuma tela de evento da Agenda é aberta: o seed não cria evento.
- Baixado fora do repositório, na versão do lockfile: navegadores do Playwright em `~/.cache/ms-playwright` (chromium-1248, chromium_headless_shell-1248, ffmpeg-1013).

### Não executado; roda no PR final

- `npm run fumaca` no código final: o fluxo do CA5 e do CA12 depois do ajuste (inclusive o aluno ver o próprio cadastro no portal) e as conferências diretas da #1180.
- As provas negativas do CA6 (tirar uma exceção necessária e pôr uma desnecessária), o Ctrl+C no meio (CA1) e a convivência com o ambiente de desenvolvimento no ar (CA2).
- O job `smoke` e o `ci-gate` (CA13), no GitHub.
- Vitest, `test:estrutura` e classes do Maven depois da segunda mesclagem do épico (#1179 tela, #1172, #1180), inclusive o CA9 com a linha de `/benefits` editada à mão.
- A suíte inteira do front, o e2e e o visual. Estes testes usam ids curtos e não rodaram com o mock rígido: agenda: AgendaPage, EventPanelPage, LessonPanelPage, NewEventDialog, NewLessonDialog; announcements: EditAnnouncementPage, NewAnnouncementPage; benefits: BenefitsPage; charges: ChargePreviewPage, ChargesPage, DailyReceiptsPage, OneOffChargeDialog, OverduePage, StudentSearch; classes: ClassFormPage, ClassPanel, ClassesPage; data-security: ImportTab; graduations: GraduationBatchPage, GraduationsPage; organization: TransferCoordinationDialog; payables: PayableDialog, PayablesPage, PayablesSummaryPage; payment-proofs: PaymentProofsPage; plans: PlanFormDialog, PlansPage; portal-requests: PortalRequestsPage; portal: PaymentDialog, PortalHomePage; students: AnonymizeStudentDialog, BirthdaysCard, ChangePlanDialog, RecordGraduations, StudentSimpleList, StudentsPage, enrollment-wizard/ClassWarnings, enrollment-wizard/StepModalities, quick/QuickRegistrationPage; teachers: TeacherEditPage, TeacherNewPage, TeacherPanel, TeachersPage; units: DeactivateUnitDialog, UnitSettingsPage, UnitsPage.

### A gerar no PR final

Nenhuma referência visual nova. Se alguma mudar, o defeito é da validação do mock.

O quarto item do "Pronto quando" (colunas gravadas à mão) segue aberto até a #1191 entrar.
