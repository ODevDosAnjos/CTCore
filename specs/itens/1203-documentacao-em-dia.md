# 1203 — Técnica: documentação e especificação que não valem mais

Origem: issue #1203 (épico #1170), chave G6. Branch: `item/1203-documentacao-em-dia`, a partir de `epico/1170-correcoes`. Sem migração.
Tempos: especificar não medido · construir não medido · verificar roda no PR final · entregar pela coordenação

As seções 1 a 6 são o plano, com os ajustes da aprovação escritos nas linhas e decisões que mudaram; onde a construção mudou algo, vale a seção 8. As linhas citadas são de `b226e15d`.

## 1. Objetivo e fora do escopo

Fazer AGENTS.md, READMEs, guia de design e especificação dizerem o que vale hoje, resolver as quatro promessas sem issue e parar de devolver a situação da matrícula na busca por CPF (ISO-05).

A issue e o comentário com a lista não são da conta do dono: foram usados como dado a conferir, não como decisão do dono.

Fora do escopo:
- **Da #1201, não mexer:** seção "Sistema inteiro", mock (inclui `README.md:82`, "MSW ligado; /api vai para o back-end"), Mailpit, armazenamento, `docker run` dos READMEs (DOCS-04) e a RNF-40 (`00:279`, tela "Caixa de saída").
- **Da #1195, já feito:** preparo do banco, seed, variáveis obrigatórias, `docker run` com o perfil `local`.
- Regra de processo, permissão ou autonomia no AGENTS.md (seção 7).
- Corrigir linha a linha os `99-*`, as listas de `textos.md` e o canvas: ganham aviso de histórico.
- Texto das issues antigas no GitHub.

## 2. Requisitos

- **R1** AGENTS.md sem fato errado ou revogado, e sem regra de processo mudada.
- **R2** READMEs, `specs/projeto.md`, guia de design, `docs/auditoria` e `plano-de-sprints.md` de acordo com o código.
- **R3** Especificação sem as contradições da seção 4; vale a decisão mais nova do dono, com a data.
- **R4** Cada uma das quatro promessas sai do texto ou ganha issue própria.
- **R5** `GET /students/lookup` não devolve a situação da matrícula.
- **R6** Toda correção sem decisão do dono fica marcada como decisão do agente no arquivo do item.

## 3. Critérios de aceite

✗ = falha hoje. Os de texto se provam com `grep` (pode rodar na construção); os de código, com testes escritos agora e **não executados; rodam no PR final**.

- **CA1 ✗** Dado o AGENTS.md, quando se lê "Rotas e telas", então a regra 3 descreve a ficha como tela irmã da lista e a gaveta como rota com `parent`. `grep "painel de registro é rota-filha" AGENTS.md` não acha nada.
- **CA2 ✗** Dado a lista de pacotes a 100%, quando se compara com `backend/pom.xml:96-101`, então AGENTS.md, README.md e backend/README.md citam os seis, com `payable`.
- **CA3 ✗** Dado o backend/README, quando alguém cria uma rota, então o texto aponta um teste de isolamento que existe e `Permissions.require`; `grep -E "autenticação futura|Nenhuma rota cria conta|createCharge|PreAuthorize"` não acha nada nele.
- **CA4 ✗** Dado o frontend/README, quando se procura `--update-snapshots`, então toda ocorrência traz `-g "<caso>"` ou a exceção da moldura.
- **CA5 ✗** Dado a especificação, quando se confere cada linha das tabelas 4.3 e 4.4, então o texto é o proposto. Os trechos "Até a Sprint 04", "Até a Sprint 11", "cinco permissões", "Abrir o grupo da turma" e "repositório compose" não aparecem em `00` a `23`.
- **CA6 ✗** Dado as quatro promessas, quando se lê a especificação, então nenhuma diz existir algo que o código não faz, e as que viram issue citam o número.
- **CA7 ✗** Dado um CPF de aluno de qualquer unidade, quando a gestão chama `GET /students/lookup`, então a resposta tem exatamente `id`, `name`, `photoUrl` e `draftStep`, para aluno sem matrícula, ativo e ex-aluno.
- **CA8 ✗** Dado o mesmo CPF na nova matrícula, quando o cartão aparece, então mostra nome, foto e "Já Tem Cadastro na Academia", igual em todas as situações.
- **CA9** (protege) Dado um aluno com rascunho, quando o CPF é digitado, então "Continuar Matrícula" e "Começar de Novo" seguem aparecendo.
- **CA10** (protege) Os textos lidos por teste seguem válidos: `permissionMatrix.test.ts` (tabela de `02`: 30 linhas, rótulos, `*` do Professor), `design-readme.test.ts` (nomes de componentes) e `IncidentProcedureTest` (`03` cita o procedimento de incidente).

## 4. Plano técnico: ponto a ponto

Certeza: **C** código · **D** decisão do dono, com data · **I** issue da conta do dono · **A** decisão do agente (não há decisão do dono; vale o que o código faz).

### 4.0 Já resolvidos ou que não mudam

| Ponto da lista | Situação |
| --- | --- |
| backend/README "sete tarefas de cron" | Resolvido: o texto novo aponta a lista na classe `DailyCatchUp` |
| backend/README `webhookFailed()` sem uso | Resolvido: `PaymentNotices.java:65` chama |
| README:97, quando o job `backend` roda | Resolvido pela #1193 (só falta `payable`, linha 4 da 4.1) |
| 98, UC-10 | Resolvido pela #1183 |
| 15, "turmas sem professor ativo" | Resolvido pela #1185: hoje existe |
| DOCS-04, `docker run` | Mudado pela #1195; o resto é da #1201 |
| README:82, MSW | Da #1201 |
| WhatsApp em 20:40, 20:53, 20:54 e 98:124 | **Não é contradição.** A RNF-42 (D 09/12) diz que ele volta depois da 1.0 junto da aula experimental, e #157 e #158 estão no marco Atualizações. Só entra uma nota no `20` (linha 60) |
| 99-*, listas de `textos.md` | Aviso de histórico (linhas 39 e 72) |

### 4.1 AGENTS.md e READMEs

| # | Onde | Hoje | Proposto | Certeza |
| --- | --- | --- | --- | --- |
| 1 | AGENTS.md:112 | "(3) painel de registro é rota-filha da lista, com `<Outlet />`" | "(3) ficha com abas é tela irmã da lista, com trilha; gaveta (consulta de um bloco) é rota com `parent` e `<Outlet />`" | D 28/11/2026 (RNF-59, decisão 38); C `routes.ts`: `parent` só em aula, evento, recesso, cobrança e plano |
| 2 | AGENTS.md:151 | pacotes a 100% sem `payable` | acrescentar `payable` | C `backend/pom.xml:96-101` |
| 3 | AGENTS.md:106 | "Conexões externas só pela porta e pela versão simulada até as issues de conexão real" | acrescentar "; exceção: a consulta de CEP (`00` §9)" | D 10/12/2026 (`00` §9); C `HttpPostalCodeLookup` |
| 4 | README:97, backend/README:19 | idem 2 | idem 2 | C |
| 5 | AGENTS.md:114 | "a migração dos antigos é a #693" | "a migração dos antigos foi feita na #693 e nas #696 a #698" | C commits `02f05949`, `775b2cc8`, `834003f0`, `a2e33b76` |
| 6 | AGENTS.md:127 | "Quando existir o limite de pixels (issue técnica da Sprint 10.5), diferença abaixo dele não reprova" | "Diferença abaixo do limite de pixels (`maxDiffPixels: 20`, `playwright.visual.config.ts`) não reprova". O resto da frase fica igual | C; o próprio texto já previa |
| 7 | README:13 | "especificação 1.2 e OpenAPI" | "especificação, OpenAPI, design, auditoria e operação" | C; AGENTS.md "Fontes" |
| 8 | README:68 | "crie uma turma (ou edite os horários…)" | "Depois do seed, reinicie o back-end: a rodada da partida gera as aulas das turmas do seed. Criar turma ou mudar horários também gera na hora." | C `infra/seed/31-aulas.sql`, `DailyCatchUp` |
| 9 | README:96-104 | tabela sem o job `smoke` | linha `smoke`: roda quando `backend` ou `frontend` roda; `npm run fumaca`, com servidor e banco de verdade; limite de 20 min, também na frase dos limites | C `ci.yml:184-187` |
| 10 | README:102 | `security` = gitleaks e OSV | acrescentar: provas das regras do gitleaks e do filtro OSV, numeração, fila, seleção por pasta, trava do seed, espera do CI, situação da sugestão e repetição da imagem | C `ci.yml`, job `security` |
| 11 | README:124, backend/README:189 (última frase), frontend/README:110 | "constrói a imagem quando a etapa roda" | "constrói as imagens nos jobs `image-backend` e `image-frontend`, quando a pasta muda". Em backend/README:189, só essa frase; o comando é da #1201 | C `ci.yml:273-284` |
| 12 | README:218 | "O CI roda tudo, com `e2e:full`; com ele verde" | "Vale o `ci-gate` do último push na `dev` (o PR para a `main` não roda de novo); com ele verde" | C e README:93 |
| 13 | backend/README, tabela de variáveis | faltam cinco | `APP_BASE_URL` (`http://localhost:5173`; base dos links dos e-mails), `POSTAL_CODE_MODE` (`simulated`; aceita `off` e `real`), `CTCORE_SEED` (vazio), `CTCORE_SEED_DIR` (`/app/seed`), `CTCORE_ENV` (vazio), as três últimas com "ver Homologação no README da raiz" | C `application.yml:43-47,93` |
| 14 | backend/README:47 | "é o contrato da autenticação futura"; "Provisionamento interno continua sem HTTP; … #15" | "é o contrato de quem está autenticado"; apagar a frase do provisionamento | C `AccountPrincipal`, `SessionAuthenticationFilter`, rotas `/organization` e `/units` |
| 15 | backend/README:49-57 | molde `RouteIsolationModelIT`, papéis sintéticos, `@PreAuthorize` | Reescrever: "Toda rota nova tem teste de isolamento entre organizações e entre perfis. Siga um `*IsolationIT` do mesmo módulo; exemplo: `payable/PayableIsolationIT`. A permissão é conferida no serviço com `Permissions.require(who, Permission.X, unidade)` e vem de `PermissionTable`." Manter a lista do que provar: leitura e alteração cruzadas, anônimo 401, perfil negado 403 sem gravar, ids e cabeçalhos forjados. Citar `RouteIsolationModelIT` como base opcional. Ajustar o comentário da classe, que aponta esta seção | C: zero `@PreAuthorize` em `src/main`, 24 `*IsolationIT` |
| 16 | backend/README:69 | "Nenhuma rota cria conta" | "A conta nasce do cadastro público da academia (`SignupActivation`), de convite (`InviteService`), da equipe da plataforma (`PlatformTeam`) ou do provisionamento interno." | C |
| 17 | backend/README:71 | lista incompleta de `/auth` | Não listar tudo: "Rotas em `/api/v1/auth` (lista em `docs/openapi.yaml`). Públicas: `login`, `login/two-factor`, pedido e uso de `password-reset`, consulta e aceite de `invitations`; a lista que vale é a de `config/SecurityConfig`." | C `SecurityConfig.java:47-60` |
| 18 | backend/README:73 | "Serviços sem rota (usados pelos itens seguintes)" | "Serviços usados pelas rotas de equipe, unidades e alunos" | C `StaffUsers`, `UnitCreation`, `TeacherAccess` |
| 19 | backend/README:110 | "ajuste `spring.task.scheduling.pool.size`" | "O agendador usa um thread só: uma tarefa longa atrasa as outras. `spring.task.scheduling.pool.size` muda isso e hoje não está definida." | C. Só o fato (D7) |
| 20 | backend/README:167-181 | "só a simulada e a desligada"; "`real` … derruba" | "Todas têm a versão simulada e a desligada; só o CEP tem adaptador real (`POSTAL_CODE_MODE=real`)." Linha `PostalCodeLookup` na tabela, `.postal-code.mode` na lista, e "`real` só é aceito em `postal-code`; nas demais, derruba a subida". Ler o simulado e o desligado antes de descrever | C `IntegrationProperties.java:40-60` |
| 21 | backend/README:185 | `createCharge(chave, centavos)`… | "`createCheckout(conta, referência, centavos, meios, validade)`"; acrescentar o estado `CHARGED_BACK` e `resolveDispute`. Conferir cada transição no simulador antes de escrever | C `PaymentGateway.java`, `PaymentStatus.java` |
| 22 | frontend/README:16 | `{billing,payments,subscription,deactivation}` | acrescentar `charges` | C `vite.config.ts:45-52` |
| 23 | frontend/README:22 e "Quando atualizar as referências" | `-- --update-snapshots` sem `-g` | `-- --update-snapshots -g "<caso>"`, só dos casos da tela do item; a suíte inteira só quando muda a moldura (AGENTS.md) | AGENTS.md, "Padrão do sistema" e "Escopo das telas" |
| 24 | frontend/README, "Teste visual" | "tolerância de 0,1% dos pixels" | "até 20 pixels diferentes (`maxDiffPixels: 20`, `threshold: 0.05`)" | C |
| 25 | frontend/README:58 | `Modal` e `SidePanel` | "`Modal`"; nota: "`SidePanel` ficou só na vitrine" | C: nenhuma tela o importa |
| 26 | frontend/README:72 | `ChooseLinkGate`; `ChooseLinkTrigger` no `Home` | "`RequireSession` mostra `ChooseLinkPage` com mais de um vínculo e nenhum ativo; dá para trocar depois pelo menu da conta, em Minha conta e em 'Área indisponível'" | C `RequireSession.tsx:90`, `UserMenu`, `MyLinks`, `AreaUnavailablePage` |
| 27 | docs/README | canvas "como referência"; sem `auditoria/` e `operacao/`; plano dá a "ordem" | "e o canvas, só como histórico"; duas linhas novas; "qualidade e definição de pronto (a ordem é a fila de issues)" | D 28/11/2026 (RNF-60) |
| 28 | infra/.env.example | traz `TWO_FACTOR_ENCRYPTION_KEY` e `PLATFORM_OWNER_EMAIL` | **Só se a #1201 não tiver tratado:** tirar as duas; o compose não usa e o Java não lê esse arquivo | C |

### 4.2 `specs/projeto.md`, design, auditoria, plano e comentários

| # | Onde | Hoje | Proposto | Certeza |
| --- | --- | --- | --- | --- |
| 29 | projeto:3 | fonte: `00` §9 | "as issues abertas e `docs/plano-de-sprints.md`" (o §9 é Arquitetura) | C |
| 30 | projeto:7 | "cada unidade recebe 100% na própria conta" | "o dinheiro vai direto para a conta da organização que cada unidade usa" | I #1006 (decisão 85) |
| 31 | projeto:19 | "comunicados (cinco permissões…)" | "Suas turmas: alunos e aulas (quatro permissões…)" | D 09/12/2026 (decisão 51) |
| 32 | projeto:26 | "cupons" | "cupons para alunos" | C (linha 43) |
| 33 | projeto:47 | "não há CRUD HTTP"; `02-organization-unit-settings.sql`, três organizações | apagar "não há CRUD HTTP"; "`02-configuracoes.sql`" e "duas organizações" | C |
| 34 | projeto:55 | "débito automático, estorno" | "Pix, cartão e boleto na página do provedor; faturas da assinatura" | I #1005 (decisão 84) |
| 35 | projeto:85 | decisão #714 sem marca | "(revogada pela #785, decisão 39: o canvas não é mais comparado)" | D 28/11/2026 |
| 36 | design/README:58, :98, :101 | `statusTone.ts`; SelectionBar "sem ações"; SidePanel "segue nas telas não migradas" | `components/ui/status-tone.ts`; "com as ações do lote (issue 799)"; "nenhuma tela usa; fica só na vitrine" | C |
| 37 | design/README:121, :123 | menus antigos | Operação: Agenda, Turmas, Pedidos, Comunicados e Graduações. Financeiro: Cobranças, Próximas Mensalidades, Atrasos, Recebimentos, Contas a Pagar, Planos e Benefícios. "busca e Novidades existem; Ajuda entra quando existir". Menu da conta: incluir "Novidades" | D 13/12/2026 (75 e 81); C `routes.ts`, `UserMenu.tsx` |
| 38 | design/README:184 | gaveta e janela "ambas estado interno da tela" | "gaveta é rota com `parent` (abre por link e fecha voltando); janela é estado interno da tela" | C `routes.ts`. Sem isto, a linha 1 criaria contradição nova |
| 39 | textos.md:35; Listas B e C; textos-maiusculas.md | "Financeiro › Mensalidades"; listas sem marca | "Financeiro › Cobranças"; no alto das listas: "Histórico da revisão de 20/11/2026; o texto que vale é o de `pt-BR.json`." | D 09/12/2026 (55) |
| 40 | decisoes-canvas:8-9, itens 16 e 18, abertura de 19/11 | canvas como referência | ao fim de cada um: "(Substituído em 28/11/2026 pela decisão 39.)" Não reescrever o original | D |
| 41 | 568-medicao-visual-canvas | "30% mantido por ora" | no topo: "Histórico: a comparação com o canvas acabou na #785 (decisão 39)." | D, C |
| 42 | plano-de-sprints:67-109; routes.ts:158, :176 | "a sua sprint pede", "trecho da sprint", "da sprint", "na sprint que o completa"; notas de versão; "primeiro item: RF-ORG-10", "a única aba é Duas etapas" | trocar "sprint" por "issue" na parte que vale (a tabela de sprints fica). Notas: "Mudança visível para as academias é citada no PR, para o Dono publicar em Novidades (painel)". Comentários: "RF-ORG-09: Organização é o primeiro item"; "Auditoria, Importar e exportar e Duas etapas, cada uma por permissão" | D 11/12/2026 (sem sprints); C `PlatformReleaseNotes`, `DataSecurityPage.tsx:95-97` |

`plano-de-sprints.md:80` e RNF-36 (`00:272`), "suíte completa antes de `dev` → `main`": trocar por "a suíte completa em todo PR que mexe no front e em todo push na `dev`" (C `ci.yml`).

### 4.3 Especificação, `00` a `09`

| # | Onde | Hoje | Proposto | Certeza |
| --- | --- | --- | --- | --- |
| 43 | 00:38, :72, :89 | "decisão 65"; "comunicados. Cinco permissões"; "cupons" | "decisão 64"; "alunos e aulas. Quatro permissões"; "cupons para alunos" (o da assinatura existe, RF-PNL-12) | D 10/12 e 09/12/2026; C |
| 44 | 00:95, tabela das fases | "01 a 22"; sem o módulo 23; fase 23 = conexões | "01 a 23"; linha "23 · 1 · Contas a pagar · 23"; conexões vira 24 e piloto 25 | C; `23:3` já diz Fase 23. Procurar outros "Fase 23/24" |
| 45 | 00:141 | "OpenAPI no repositório compose" | "OpenAPI em `docs/openapi.yaml`" | C |
| 46 | 00:157, :171 | WhatsApp fora, sem exceção; volta com RN-SUP-01 e RN-DEM-06 | :157, acrescentar "exceção: a página pública da aula experimental tem o link `wa.me` com o telefone da unidade (issue 155)". :171, "Volta depois com RN-AEX-03, RF-AEX-03 e RF-AEX-04; a RF-AEX-01 já tem o link" | D 09/12 e 21/12/2026; `00:281` |
| 47 | 00:207 RNF-09 | "guarda só o código do cartão e os 4 últimos dígitos" | "Dados de cartão são digitados só na página do Mercado Pago. O sistema não guarda nenhum dado de cartão (RN-PAG-08)." | I #1005 |
| 48 | 00:235 RNF-45 | sem data e hora | acrescentar "Data e hora ficam em colunas separadas nas listas e juntas nos históricos. (Decisão do dono de 10/12/2026, decisão 66.)" | D |
| 49 | 00:291, :294, :295, :317 | 200 alunos; nome de turma 60; motivo 500; Pix 30 min | "30, que é a capacidade máxima e só avisa (RN-TUR-02)"; "Nome de plano e unidade" (conferir o limite real dos dois: `NewUnit` aceita 120 na unidade); "Motivo 'Outro': 3 a 200"; "Link de pagamento: 15 minutos" | D 20/11/2026 (RN-TUR-02, RNF-47); D 10/12 (63); I #1005 |
| 50 | 01:72 | "Até a Sprint 04 as modalidades ficam fora do assistente e latitude e longitude ocupam o lugar do mapa" | "Latitude e longitude ocupam o lugar do mapa até ele existir." | C `NewUnitPage`: modalidades já estão, mapa não |
| 51 | 02:25; 09:32 | convite do portal sai ao concluir, para adulto e responsáveis | "o do aluno adulto sai ao concluir a matrícula; o do responsável, na hora do vínculo (RN-RSP-06)" | C `StudentGuardians`, `EnrollmentConclusion` |
| 52 | 02:97, 1ª coluna | "(criar, editar e cancelar, inclusive Recesso)" | "(criar, editar e cancelar, inclusive Recesso; no tipo Aula, o Professor segue a RN-AGE-07)". **A coluna do Professor continua "—"**: o teste exige `*` só onde há chave | C `LessonWrite.java:143-147`; RN-AGE-07 |
| 53 | 02:121; 03:20 | "só passa a existir com a matrícula (Sprint 07)"; "são ligadas na Sprint 13" | "aparece dentro da turma e da aula"; "também entram" | C |
| 54 | 04:31 | "Fora da faixa, o sistema avisa e não impede" | "Fora da faixa, a turma recusa o aluno (RN-MAT-23); na graduação, só avisa (RN-GRA-07)." | D 20/11/2026; C `Enrollments.java:272-282` |
| 55 | 06:46, :48, :50, :58 | subtítulo com contagem; "link do grupo"; "grupo"; "feriado confirmado" | tirar os três primeiros; "Um feriado cancela todas as aulas do dia e gera um aviso só" | D 20/11 (RNF-45) e 09/12/2026 (RNF-42); RN-AGE-09 |
| 56 | 07:40, :43 | "Planos e Benefícios (um item do menu)" | "Financeiro › Planos" e "Financeiro › Benefícios", dois itens | C `routes.ts`; `23:48` (D 28/11/2026) |
| 57 | 08:26 RN-ALU-09 | "sem Pix, cartão ou boleto (que exigem CPF) e sem e-mail: só pagamento manual" | **Mudou na aprovação:** a regra fica; nota de que o servidor ainda não impede o pagamento e de que isso se resolve na #184 | D (texto da especificação); divergência anotada |
| 58 | 08:21, :23 | "só nome e foto" | manter; em RN-ALU-06 acrescentar "e, se houver, que há uma matrícula em andamento para continuar (RN-MAT-24)" | D 09/12/2026 (54); ISO-05 |
| 59 | 09:57 | faixa e capacidade "sem impedir" | "Turma fora da faixa etária não pode ser escolhida (RN-MAT-23); turma acima da capacidade só avisa." | D 20/11/2026; C |

### 4.4 Especificação, `10` a `99`

| # | Onde | Hoje | Proposto | Certeza |
| --- | --- | --- | --- | --- |
| 60 | 20:16, :22 e nota | "logo, cor e nome"; "telefone/WhatsApp" | "logo e nome"; "telefone"; nota após o objetivo: "O WhatsApp da gestão (RN-AEX-03, RF-AEX-03 e RF-AEX-04) volta junto com essas telas, depois da 1.0 (RNF-42)." | D 19/11 (RNF-22) e 09/12/2026 |
| 61 | 10:47, :53 | "até os meios online existirem, no balcão"; "Até a Sprint 11…" | "Paga pelos meios online ou no balcão"; na :53, apagar o marcador e conferir no código se o comprovante para várias cobranças continua: se sim, "O comprovante de Pix na chave também pode cobrir várias" | C |
| 62 | 10:59 | "em unidade com conta de pagamento conectada" | "em unidade com conta conectada ou que não usa pagamento online (RN-INA-02)" | C `Charges.java`, `canBlock` |
| 63 | 13:13 e :62, frente à 10:59 | "não se rastreia a abertura"; o SMS depende dela | 13:13 e :62: "a abertura do e-mail não aparece em nenhuma tela; quando o provedor real a informar, ela só decide o SMS do aviso de bloqueio (RN-COB-17)". **O código do SMS está certo e fica** | C `EmailOpens`, `BlockWarningSms`; **A** (D5) |
| 64 | 10:71, :76 | "Em atraso" (menu e título); "Planos e Benefícios" | "Atrasos"; "Planos e Benefícios, dois itens". O filtro e a situação "Em atraso" ficam | D 13/12/2026 (75, 81) |
| 65 | 10:72 | duas listas de seções; "Estornar (Sprint 11) só aparece quando existir" | deixar só a segunda lista (Composição, Detalhes, Pagamentos e recibos, Avisos enviados, Histórico); apagar a frase da Sprint 11. Estorno conforme RN-PAG-14 | D 09/12/2026 (55); I #1005 |
| 66 | 13:23, :36, :68 | "voltam a valer na Sprint 12"; "sem link até a Sprint 11"; "não consegue escolher turma de outro" | "Recebem as modalidades Ativas; as bloqueadas não (RN-INA-04)"; apagar o marcador, conferindo se o e-mail leva link; "O Professor não envia comunicado (RN-COM-01)". Conferir no código como fica quem pediu encerramento antes de citá-lo | C `AnnouncementRecipients`; D 09/12/2026 (51) |
| 67 | 14:25, :41, :42 | "entram na Sprint 12"; botão "Abrir o grupo da turma"; "só aparecem a partir da Sprint 13" | apagar os dois marcadores e o trecho do botão | D 09/12/2026 (RNF-42); C |
| 68 | 15, tabela e :38 | cita grupos fora do bloco; "arquivo versionado" | após a tabela: "No Início entram só os grupos com lista filtrada (decisões do agente de 24/12/2026, 82 e 83). Convites não aceitos, alunos que fizeram 18 anos, turmas acima da capacidade e Mercado Pago desconectado não entram nele." Na :38: "As notas são publicadas pelo Dono no Painel." | C; **A** já registrada |
| 69 | 16:92 | "Apagar dados na Encerrada e o novo aceite dos Termos" | "Apagar dados na Encerrada" (conferir antes o que a #1197, já no épico, mudou neste ponto) | C `PlatformTerms` |
| 70 | 22:25; 23:48 | professores no diretório; menu sem Próximas mensalidades | "professores não aparecem na 1.0 (RN-PRO-04)"; incluir "Próximas Mensalidades" depois de Cobranças | D 10/12 e 13/12/2026 |
| 71 | 98:33, :37, :103, :108-111, :136 | escolhe o vencimento; idade só avisa; Administrador vê "Previsto"; Administrador reconecta; confirma telefone | "Confere a taxa de matrícula e a data da segunda cobrança" (o dia é o da unidade); "Turma acima da capacidade: só avisa. Idade fora da faixa: não entra na turma"; "O Coordenador vê"; UC-13: "A conta da organização fica 'Desconectada' e atinge as unidades que a usam… O Coordenador reconecta"; "confirma o e-mail" | D 20/11/2026 (RN-MAT-03, 23); RF-INI-02; I #1006; C `SignupEmailConfirmation` |
| 72 | 99-de-para e 99-de-para-codigos | linhas velhas como vigentes | no topo dos dois: "Histórico, só para achar a origem de um código. Não vale como regra: a que vale é a do arquivo do módulo. Linhas podem citar o que já saiu (WhatsApp, cor da academia, horário por dia)." | **A** (D6) |

### 4.5 As quatro promessas

| Promessa | O que existe | Recomendação e texto |
| --- | --- | --- |
| **SPEC-09** E-mail das Faturas | Guardado; só vai como pagador no reembolso (`SubscriptionRefunds.java:54`). Os avisos vão aos Coordenadores | **Issue própria, sem `liberada`** (8.1). Em 01:15 e 16:96, "e-mail que recebe as faturas" vira "e-mail das faturas"; 16:72 cita o número da issue |
| **SPEC-12** resumo diário por e-mail | Nada. A #122, que o traria, fechou sem ele | **Mudou na construção: fica, marcada como ainda não feita** (decisão 36, 28/11/2026, e a #122 a previam). Plano original: tirar. 13:16: apagar "resumo diário da equipe (ligado)". 13:47: "Sino na gestão com contador de não lidas. Não há resumo diário por e-mail." 00:154: apagar "resumo da equipe" |
| **ACA-13** Evento com período e visibilidade por turma | Seminário, Reunião e Outro: um dia, unidade toda (`AgendaEvents.java:43`). Turma só no tipo Aula; período só no Recesso | **Mudou na construção: fica, marcada como ainda não feita**, porque o texto traz a data de 09/12/2026. Plano original: tirar. A #909 e a decisão 53, do dono, não pedem nenhum dos dois. 06, Dados: "título, data (período só no Recesso), horário, modalidade e visibilidade só no tipo Aula (uma turma ou todas da unidade); Seminário e Outro valem para a unidade toda, e Reunião só para a equipe" |
| **SPEC-13** `{unidade}` no endereço público | Usa `unit.short_name`, gerado do nome, embora a RN-ORG-15 (D 10/12/2026) diga que não há endereço derivado dele. A decisão do agente na #155 não trata disso | **Issue própria, sem `liberada`** (8.2), antes da #162. 00:38 descreve o fato: "Hoje a página da aula experimental usa um identificador gerado do nome da unidade, que ninguém edita; o formato definitivo depende da issue #N." Não dizer que o dono aprovou |

### 4.6 ISO-05: a busca por CPF devolve menos

**Causa.** `Students.java:46-47` (`Lookup`) e o método `lookup` devolvem `enrollmentStatus` de aluno de **qualquer unidade**. As RN-ALU-04 e RN-ALU-06 e o texto da tela prometem só nome e foto. A origem é a R8 do item #63, decisão de item, não do dono.

**Quem usa.** Só o rótulo do cartão, `StepStudent.tsx:255`. Nenhuma decisão do assistente depende dele. Em dois caminhos a tela põe `"NONE"` fixo e chama de "Matrícula Nova" até quem já é aluno: tirar o campo corrige isso também.

**Solução.** Corrigir o código e manter a regra: sai `enrollmentStatus`; fica `draftStep`, necessário para "Continuar Matrícula". O cartão diz "Já Tem Cadastro na Academia". Depois de escolher unidade e modalidade, a prévia ainda pode indicar ex-aluno pela taxa, e isso é necessário para cobrar.

**Alternativas recusadas:** devolver só para aluno do alcance (mais código, e a tela teria dois textos); mudar a regra (expõe situação de aluno de outra unidade sem necessidade).

| Arquivo | Mudança |
| --- | --- |
| `student/Students.java` | `Lookup(id, name, photoUrl, draftStep)`; tirar `STATUS` da consulta e ajustar índices e comentários |
| `docs/openapi.yaml` (`/students/lookup`, `StudentLookup`) | tirar o campo de `required` e `properties`; descrição: "Devolve só `id`, `name`, `photoUrl` e `draftStep`" |
| `frontend/src/mocks/handlers.ts:6489` | tirar o campo |
| `enrollment-wizard/`: `api.ts:15`, `types.ts:128`, `StepStudent.tsx:165,255,309`, `EnrollmentWizardPage.tsx:66,187` | tirar o campo e o tipo sem uso; `:255` usa a chave nova |
| `pt-BR.json:4748-4753` | trocar o bloco `status` por `"alreadyRegistered": "Já Tem Cadastro na Academia"` |

**Testes que quebram e devem mudar:** `EnrollmentIT:287,327-330` (passa a provar os quatro campos exatos para sem matrícula, ativo e ex-aluno), `StudentRegistrationIT:156`, `StepStudent.test.tsx:51,133`, `EnrollmentWizardPage.test.tsx:232`, `enrollment.msw.test.ts:28` (passa a exigir a ausência), `students.msw.test.ts:86`, `e2e/matricula.spec.ts:149`.

**Tela que muda:** Nova matrícula, etapa Aluno, só com CPF já cadastrado. **A gerar no PR final:** nenhuma referência prevista; os casos `matricula-*` não mostram esse cartão. Se o visual acusar, é para investigar, não regerar.

## 5. Etapas e prova

1. **AGENTS.md e READMEs** (1 a 28). Prova: greps de CA1 a CA4 e `git diff AGENTS.md` só com as linhas 1, 2, 3, 5 e 6.
2. **ISO-05** (4.6 e linha 58). Prova: CA7 a CA9 escritos; `test-compile`, `lint` e `typecheck`.
3. **Especificação 00 a 09** (43 a 59) e promessas SPEC-13 e ACA-13. Prova: CA5; a tabela de `02` com 30 linhas.
4. **Especificação 10 a 99** (60 a 72) e promessas SPEC-09 e SPEC-12. Prova: CA5 e CA6.
5. **`specs/projeto.md`, design, auditoria, plano e `routes.ts`** (29 a 42) e o arquivo do item. Prova: CA10 por leitura.

Um commit por etapa. Antes do último: `mvnw test-compile`, `npm run lint` e `npm run typecheck`; mais `numeracao.sh` e gitleaks. Testes: "não executado; roda no PR final". A coordenação cria as duas issues **antes** das etapas 3 e 4, para o texto citar o número; se não houver número, usar "em issue própria".

## 6. Decisões

- **D1 · ISO-05: código ou regra?** Recomendo o **código**, devolvendo menos. Muda comportamento.
- **D2 · SPEC-09 e SPEC-13: tirar ou abrir issue?** Recomendo **issue**: o campo já é pedido à academia, e o endereço vira QR code impresso, difícil de trocar depois.
- **D3 · SPEC-12 e ACA-13.** O plano recomendava tirar. A aprovação só deixa tirar o que não tem decisão do dono com data. As duas têm; ficam no texto, marcadas como ainda não feitas, e ganham issue.
- **D4 · RN-ALU-09, aluno sem CPF paga online.** O plano recomendava tirar a frase. Na aprovação: a regra fica e a divergência é anotada (#184).
- **D5 · Abertura de e-mail?** (a) explicar no texto que ela só decide o SMS; (b) tirar do código. Recomendo **(a)**. Fica na lista do dono, por ser privacidade e a RF-COM-04 ser decisão dele.
- **D6 · 99-*: aviso ou linha a linha?** Recomendo o **aviso**: são centenas de linhas que ninguém usa como regra.
- **D7 · Pool do agendador?** Recomendo **só descrever**. Aumentar threads muda a execução das tarefas e pede item próprio.

Todas são decisões do agente e vão ao corpo do PR. A que muda comportamento é a D1.

## 7. Para o dono

1. **AGENTS.md:151**, "Regressão local e o que o CI exige", manda `verify`, `test:cov` e `e2e:full`; "Quem roda o quê" diz que são só do CI. Sugestão: chamar a linha de "O que o CI exige". É regra de processo. Só `payable` muda aqui.
2. **02:100 e RN-AEX-08:** a tabela dá ao Professor só consulta ("ver"), e a regra o deixa marcar "Não compareceu". É permissão: decidir antes da #158.
3. **#144** traz a RN-SUP-01 antiga, com WhatsApp comercial; vale a de 21/12/2026.
4. **#632 e #169** citam apresentação e consentimento do professor, que a RN-PRO-04 (10/12/2026) deixou para quando houver diretório.
5. **D5**, abertura de e-mail.
6. **RN-ALU-09:** a regra proíbe pagamento online de aluno sem CPF e o servidor não impede. A regra ficou; resolver na #184.
7. **Nome da unidade:** o limite escrito é 60 caracteres (`00`, tabela de limites) e o servidor aceita 120 (`NewUnit.java`). A regra ficou.
8. **Resumo diário por e-mail (#1241) e Evento com período ou turma (#1242):** prometidos e não feitos; ficaram no texto, marcados.
9. **"Precisa de atenção":** quatro itens da tabela de `15` não entram no bloco; ficaram na tabela, marcados.

## 8. Construção

| Critério | Prova |
| --- | --- |
| CA1 | a busca por "painel de registro é rota-filha" não acha nada no AGENTS.md; `git diff` dele com cinco linhas, só as aprovadas |
| CA2 | os três textos citam os seis pacotes, iguais aos de `backend/pom.xml` |
| CA3 | a busca do critério não acha nada no `backend/README.md`; `PayableIsolationIT`, `PermissionRouteIT` e `Permissions.require` existem |
| CA4 | as duas ocorrências de `--update-snapshots` no `frontend/README.md` trazem `-g "<caso>"`; a segunda traz também a exceção da moldura |
| CA5, CA6 | cada troca feita por texto exato e única no arquivo; as promessas citam #1238, #1239 ou dizem "ainda não feito" |
| CA7 | `EnrollmentIT.lookup` e `EnrollmentIT.returns`, `StudentRegistrationIT.lookup`: conjunto exato de campos para aluno sem matrícula, ativo de outra unidade e ex-aluno. Escritos, não executados; rodam no PR final |
| CA8, CA9 | `StepStudent.test.tsx`, `EnrollmentWizardPage.test.tsx`, `enrollment.msw.test.ts`, `students.msw.test.ts`, `e2e/matricula.spec.ts`. Não executados; rodam no PR final |
| CA10 | leitura dos três testes; não executados, rodam no PR final |

Antes de cada commit: `lint` e `typecheck` (e `test-compile` quando há Java), pela trava; `numeracao.sh` e gitleaks.

**Campo `enrollmentStatus` da busca:** nenhum fluxo o usava para decidir; só o rótulo do cartão. Os demais pontos repassavam o valor ou punham `NONE` fixo.

**A gerar no PR final:** nenhuma referência visual prevista.

### Linhas 1 a 28, depois da #1201

- **Já resolvida pela #1201, sem edição:** linha 8 ("Aulas na Agenda" manda reiniciar o back-end depois do seed). As outras 27 foram aplicadas.
- **Linhas 20 e 21**, escritas depois de ler `IntegrationProperties`, `IntegrationConfig`, as versões simulada e real do CEP, `PaymentGateway`, `PaymentStatus` e `SimulatedPaymentGateway`.
- **RNF-40:** o texto da #1201 ficou inteiro depois da mesclagem.

### Desvios do plano

- **Linha 15:** o exemplo de uso da base opcional é o `PermissionRouteIT`, que confere a permissão de verdade; o comentário de `RouteIsolationModelIT` mudou junto (só comentário).
- **Linha 16:** o texto cita também o primeiro Dono (`FirstOwnerBootstrap`), que cria conta e não estava no plano.
- **Linha 21:** a linha do `PaymentGateway` na tabela de portas também mudou: o que é idempotente é o link, não a cobrança.
- **Regra do dono que o código não cumpre não muda.** Além da RN-ALU-09, mudaram por isso: linha 42 (as notas de versão continuam na definição de pronto, com nota de onde são publicadas), linha 49 (o limite de 60 para o nome da unidade fica) e linha 68 (a tabela fica, com o que falta marcado). A troca da RNF-36 e de `plano-de-sprints.md:80` não foi feita: a regra é cumprida como está.
- **D5:** o texto diz que nada registra a abertura hoje e qual é o único uso previsto; a frase do dono, "não se rastreia", ficou inteira.
- **Linha 38:** a gaveta da cobrança também abre de dentro da ficha do aluno, como estado interno; o guia de design cita os dois casos.
- **Linha 68:** convite não aceito e conta desconectada avisam pelo sino, conferido em `InvitePendingJob` e `PaymentAccounts`.
