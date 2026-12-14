# Revisão da Sprint 10.5 · Identidade visual

### Rodada 1 — AJUSTAR — 2026-12-08, estado 82e31ab2eb2341e013c0770c9ddb3ec50ed7153f

#### Resumo e veredito
A sprint entregou 174 issues (mais 4 fechadas como não planejadas): identidade visual, componentes base, moldura, modelos de tela e várias mudanças de regra decididas pelo dono, com a especificação atualizada junto. CI verde no último PR, proteções no lugar, sem segredo no diff, imagens e seed corretos.
No clone limpo o `verify` do back-end ficou **vermelho** (1 de 1106 testes de integração, dependência de ordem entre dois ITs, reproduzida). Isso impede o PR para `main`.
Antes do PR: A1 (o teste) e A2 (comando de imagem errado na documentação). O dono precisa decidir sobre a homologação pública com senhas do repositório (D1).

#### Estado revisado
| | |
|---|---|
| `dev` | 82e31ab2eb2341e013c0770c9ddb3ec50ed7153f (igual a `origin/dev`, pasta limpa) |
| `main` | 4e2b7ecb96467e506a7d06c3021c90cf792d8989 (merge `dev`→`main` sem conflito: `git merge-tree`) |
| Ferramentas | Java 21.0.12.1 (JAVA_HOME; o padrão da máquina é 25), Node 24.21.0, Docker 29.8.1 |
| Diff | `git diff origin/main...dev`: 2623 arquivos, 137.387 inserções, 24.947 remoções; 204 commits; 29 migrações, todas novas |
| PRs da sprint | 196 PRs mergeados em `dev` desde o último merge em `main`, mais 8 commits diretos |

#### Trilha de processo
Conferida por script sobre as 178 issues, os 196 PRs e `specs/itens/`. A tabela traz só as exceções; os demais itens têm arquivo, Construção, rodada `OK`, Entrega, PR com `Closes #N` e `ci-gate` verde, e estão "feito" no backlog. Nenhum PR sem verificações e nenhum com check vermelho no merge. Nenhum item passou de 3 rodadas `CORRIGIR` registradas nos títulos.

| Item | PR | Observação |
|---|---|---|
| #625, #626, #630, #636, #645, #646, #721, #755 | os das partes | itens divididos antes da regra de 28/11; fecham pela última parte; "dividido" no backlog. Aceito |
| #710 | #712 | sem rodada de Verificação; a Entrega registra a autorização do dono (25/11/2026) |
| #664 | #865 | **mergeado com `backend`, `frontend`, `e2e`, `visual` e imagens `SKIPPED`** (1045 arquivos, defeito do `changed-areas.sh`). Corrigido pela #866; o PR #867 rodou tudo verde sobre o estado que inclui a #664. Único PR da sprint nessa situação |
| #457 | — | 8 tarefas ficaram desmarcadas apesar da rodada `OK` |
| #528, #530, #683, #724 | — | tarefas de fase de entrega (CI) desmarcadas |
| — | #779, #806, #808, #809, #812 | comentário de merge sem a seção "Conformidade" |
| — | commits 7d5fb9e6, c72abdf9, 798f21d1, 89c2388c, 69d9691c, 8b8f52e4, 7fe8b4af, 40687009 | direto em `dev`, sem PR: backlog, `AGENTS.md` e a importação inicial do canvas |
| #735, #567 (marcos "Atualizações", não liberados) | #862, #827 | fechadas junto de um item da sprint. As demais fechadas fora do marco são técnicas que travavam o CI ou issues sem marco |

#### "Pronto quando"
**Do marco** (o marco não tem lista; julgadas as frases da descrição e o "Sprint 10.5 concluída quando" do backlog)

| Bullet | Status | Evidência |
|---|---|---|
| Tokens, fontes, tema escuro, componentes base e moldura | PASSOU | `test:cov` 3625 testes (inclui tokens, `shell.test`, `routePattern`, `baseComponentClasses`) |
| Telas das Sprints 00 a 10 no padrão | PASSOU (só prova automática) | `visual (1/2)` e `(2/2)` verdes no run 48005859761; olho humano nas Ações do dono |
| "Só aparência: nenhuma regra muda" | NÃO PASSOU | superado por decisões do dono: 23 arquivos de `docs/especificacao/`, `openapi.yaml` com 2246 linhas mudadas, 29 migrações (R10.5-5) |
| Todas as issues do marco feitas | PASSOU | 0 abertas, 174 `COMPLETED`, 4 `NOT_PLANNED` (#535, #662, #743, #744) |
| #714 recalibrou o `visual:canvas` e removeu a regra temporária | PASSOU | #714 fechada; depois a RNF-60 aposentou a comparação com o canvas |
| `ci-gate` verde na `dev` | PASSOU | PR #867. O clone limpo local não está verde (R10.5-1) |

**De todo item (plano de sprints)**

| Regra | Status | Evidência |
|---|---|---|
| Regras citadas com teste | NÃO PASSOU | 151 códigos citados, 32 sem nenhum teste que os nomeie (R10.5-4) |
| Cobertura 80% e 100% nos críticos | PASSOU | back-end 98,33% (11207/11397), `billing`, `payment` e `isolation` 100% (`jacoco:check` rodado à parte, exit 0); front 97,59% |
| Isolamento em rota nova | PASSOU por amostra | `verify` roda os ITs; conferidos no código Início, perfil, exportação de dados e imagem de comunicado (permissão no servidor); políticas RLS novas são só de leitura e presas à conta ou ao convite; `enrollment_draft` e `no_class_day_ignored_holiday` com RLS forçado. Não conferi rota a rota que cada uma tem o seu IT |
| OpenAPI, implementação e MSW | PASSOU | testes de contrato no `verify` (190 rápidos verdes) e no `test:cov` |
| Auditoria em toda escrita | PASSOU por amostra | classes alteradas com SQL de escrita sem auditoria: só `LoginAttempts` e `HomologationSeed`, ambas de sistema |
| Quatro estados, 360 px, axe nos dois temas | PASSOU | `test:cov` e `e2e:full` (202 de 203, ver R10.5-2) |
| Textos na tradução | PASSOU | `npm run lint` (regra de texto literal) exit 0 |
| Padrão de rotas e telas | PASSOU | testes dentro do `test:cov` |
| Recurso novo desligado por organização | não se aplica | o marco não pede liberação aos poucos |
| Notas de versão | não se aplica | não há arquivo de notas (RF-AJU-04 é futura) nem academia usando |

#### Clone limpo
Projeto compose `revisao105r`, portas 15432/18333/11025/18025 (as padrão estavam ocupadas, ver Ações do dono).

| Passo | Comando | Resultado real |
|---|---|---|
| ambiente | `docker compose up -d --wait` | 3 serviços saudáveis, 22 s |
| banco | `prepare-runtime-db.sh` | ok |
| back-end | `mvnw verify` | **BUILD FAILURE**: 190 rápidos verdes; 1106 ITs, **1 erro** (`UnitSettingsIT.portalRequestSwitches`); 20 min 37 s |
| aplicação | jar com perfil `local` | readiness `UP` |
| seed (2x) | `seed.sh` | exit 0 nas duas; contagens iguais (só `shedlock`, do agendador) |
| front-end | `npm ci`, `lint`, `typecheck`, `test:cov`, `build`, `audit` | todos exit 0; 304 arquivos, 3625 testes, linhas 97,59% |
| e2e | `npm run e2e:full` | 202 de 203; 1 estouro de 60 s (`minha-conta`, gestão); isolado, 9 de 9 em 2 execuções |
| imagens | build, health, usuário, nginx | ok: usuário 10001, readiness `UP`, `/` 200, `/api` 404, actuator fora da porta da API |
| recomeço | `down -v` e subir | ok; ambiente e imagens de revisão removidos |
| segredos | gitleaks 8.30.1 em `origin/main..origin/dev` | 204 commits, nenhum achado |

Comparação com a linha de base (Sprint 10): melhorou em testes (162+860 → 190+1106; front 1405 → 3625; e2e 81 → 203) e cobertura do front (96,68% → 97,59%). Piorou em: `verify` vermelho, cobertura do back-end (98,45% → 98,33%), tempo do `verify` (14,5 → 20,6 min) e do `test:cov` (~5 → ~14 min), nesta máquina.
Passos da documentação que não bastaram: `docker build -t ctcore-backend backend` (`AGENTS.md` e `backend/README.md`) falha; o README da raiz está certo (R10.5-3).

#### CI e proteções
| Item | Estado real | Evidência |
|---|---|---|
| `ci-gate` exigido em `dev` | sim; push forçado e exclusão bloqueados; `enforce_admins=false` e sem exigência de PR | `gh api .../branches/dev/protection` |
| regra de `main` | ruleset `protege-main` ativo: PR só com "Merge", `ci-gate`, sem push forçado, sem bypass | `gh api .../rulesets/25019105` |
| runs em `dev` | `Publish` verde nos 8 últimos (48008011355 em 82e31ab2); `CI` do PR #867 verde (48005859761), com 1 teste e2e `flaky` | `gh run list`, log do run |
| estabilidade | dos 100 últimos runs do `CI` (desde 27/11): 31 falharam e 23 tiveram repetição | `gh run list --workflow CI` |
| `e2e:full` | nunca rodou no CI nesta sprint (só no PR para `main`); 203 testes, cabe no limite de 15 min (154 levaram 5,7 min) | `playwright --list` |
| `permissions:` e ações | `contents: read`; ações fixadas por versão | `ci.yml`, `publish.yml` |
| exceções de vulnerabilidade | `GHSA-j9f9-w8pj-32f8` e `GHSA-pc63-qcmh-9cmg`, com motivo, até **2027-01-15** | `osv-scanner.toml` |
| segredos e variáveis | nenhum cadastrado; publicação pulada (limitação aceita) | `gh secret list`, `gh variable list` vazios |
| visibilidade | `public` (esperado até antes da Sprint 22) | `gh api repos/...` |

#### Achados
- **R10.5-1 · BLOQUEIA · teste / back-end** — local: `backend/src/test/java/br/com/ctcore/organization/UnitSettingsIT.java:212` e `UnitCreateRouteIT.java:14`
  - esperado: `verify` verde; cada IT independente da ordem (`AGENTS.md`, "Testes e banco").
  - observado: `DuplicateKeyException` em `unit_short_name_key` (`nova`).
  - evidência: no `verify` completo, 1 erro; `UnitSettingsIT` sozinho 18/18; `-Dit.test='UnitSettingsIT,UnitCreateRouteIT'` falha (a `UnitCreateRouteIT` roda antes e deixa a unidade "Nova").
  - efeito: regressão vermelha em máquina local; no CI (Linux) passa só pela ordem das classes.
  - proposta: A1.
- **R10.5-2 · AJUSTAR · teste / front** — local: `frontend/e2e/minha-conta.spec.ts:54`
  - observado: estouro de 60 s na suíte completa; 2 de 2 verdes isolado; sem issue aberta. Junta-se a cerca de 20 issues de teste instável em "Manutenção".
  - efeito: pode avermelhar o `e2e:full` do PR para `main` (há `retries: 1` no CI).
  - proposta: A3.
- **R10.5-3 · AJUSTAR · operação / documentação** — local: `AGENTS.md:112`, `backend/README.md:183`
  - observado: desde a #671 o contexto da imagem é a raiz; o comando escrito falha com `"/infra/seed": not found` (reproduzido no clone).
  - proposta: A2.
- **R10.5-4 · AJUSTAR · teste** — local: testes dos itens #123, #654, #633, #656 e dos padrões RNF
  - observado: sem nome de código em nenhum teste: `RN-INI-01/02/03` (o "Pronto quando" da #123 pede), `RN-BEN-08`, `RN-GRA-01`, `RN-MOD-05`, `RN-ASS-23`, `RNF-22/45/47/49/53`. Os demais dos 32 são citação de contexto ou de sprint futura. `RN-ASS-23` tem o comportamento desta sprint (avisos de não devolução) testado em `TeacherPanel.test.tsx` e `AdministratorsPage.test.tsx`; a cobrança é da Sprint 14, por isso não bloqueia.
  - proposta: A4.
- **R10.5-5 · AJUSTAR · especificação** — local: `docs/plano-de-sprints.md` (tabela de sprints) e descrição do marco 10.5
  - observado: a 10.5 ainda diz "Só aparência: nenhuma regra muda" e 10 itens; da Sprint 15 em diante os nomes não batem com os marcos (ex.: o plano diz "15 · Painel da plataforma", o marco 15 é "Contas a pagar").
  - proposta: A5.
- **R10.5-6 · AJUSTAR · especificação / operação** — local: `AGENTS.md` "Limitações aceitas", `specs/projeto.md:43`
  - observado: dizem que não há ambiente publicado até a Sprint 22, mas há `frontend/vercel.json` apontando `/api` para `https://ctcore.onrender.com`, projeto na Vercel com prévia em cada PR e homologação no Render (README, plano de sprints, #671). A decisão D3 da #654 se apoiou em "não há ambiente publicado".
  - não conferido: se o back-end está no ar agora (sem resposta em 90 s).
  - proposta: A6, depois de D1.
- **R10.5-7 · DONO · segurança** — ver D1.
- **R10.5-8 · SUGESTÃO · processo** — #865 passou com os testes pulados (resolvido pela #866); commits diretos em `dev` possíveis porque a proteção não vale para admin, e o agente usa a conta do dono.
- **R10.5-9 · SUGESTÃO · processo** — tarefas desmarcadas (#457 e outras) e comentários sem "Conformidade".
- **R10.5-10 · SUGESTÃO · CI** — `changed-areas.sh` não usa `--no-renames`: mover arquivo para fora de `backend/` ou `frontend/` não liga a área de origem (achado da verificação da #866).
- **R10.5-11 · SUGESTÃO · dados** — testes e MSW usam `@exemplo.com` e `@x.com`; o `AGENTS.md` pede `.example`/`.test`. São fictícios, mas os domínios existem.
- **R10.5-12 · SUGESTÃO · operação** — `HomologationSeed` apaga o banco se `CTCORE_SEED=homologacao` estiver ligado e faltar a marca de produção; o seed vai dentro da imagem do back-end.
- **R10.5-13 · SUGESTÃO · processo** — a #587 (remover exceção do `picomatch`) está aberta, mas `osv-scanner.toml` já não tem a exceção.

#### Desvios e decisões herdados dos itens
307 linhas de decisão marcadas "muda o comportamento/requisito/critério" nos 174 arquivos. Li por filtro de palavras, não uma a uma. A especificação mudou junto na sprint.

| Item | Desvio ou decisão | Classe | Destino |
|---|---|---|---|
| #798 D1 | chave "Avisar o aluno ao registrar graduação" (RN-GRA-10) fora da aba Regras | técnico (RNF-57) | já está no texto da #106 (Sprint 12) |
| #627 D3 | máximo de 4 períodos de funcionamento por dia; a especificação não dá teto | técnico | registrar |
| #471 D2 | pedidos já decididos deixam de ser consultáveis na gestão | sugestão | dívida, se o dono quiser o histórico |
| #658 D1 | "Editar" comunicado agendado fica para a #375 | técnico | registrado |
| #501 D1 | portal reduzido sem Início | muda requisito | já na especificação (RN-POR-08) |
| #710 | sem rodada de verificação | decisão do dono | registrado |
| #866 sugestão | `--no-renames` | sugestão | R10.5-10 |

#### Ajustes propostos
**A1 · Isolar o `portalRequestSwitches`** (R10.5-1) — antes do PR
- Tipo: corrigir (item técnico, marco "Manutenção", prioritário pela regra 6 de "Autonomia").
- O que: em `UnitSettingsIT`, usar `short_name` único (ou limpar `unit` no início, em `UnitBase`, com `truncate ... cascade`).
- Como provar: `mvnw verify -Dit.test='UnitSettingsIT,UnitCreateRouteIT' ...` verde e `verify` completo verde.
- Tamanho: pequeno.
- Texto de issue: título "Teste dependente de ordem: UnitSettingsIT.portalRequestSwitches falha depois do UnitCreateRouteIT"; entregar o isolamento; regras: `AGENTS.md` "Testes e banco"; pronto quando os dois comandos acima passam.

**A2 · Corrigir o comando da imagem** (R10.5-3) — antes do PR
- Trocar por `docker build -f backend/Dockerfile -t ctcore-backend .` em `AGENTS.md:112` e `backend/README.md:183`. Prova: o comando constrói. Pequeno. Pode ir no mesmo PR da A1.

**A3 · Issue do e2e `minha-conta`** (R10.5-2) — depois
- Procurar issue aberta de instabilidade e comentar ou abrir `técnica`: "e2e minha-conta (gestão) estoura 60 s na suíte completa (1 em 1 com 6 workers; 0 em 2 isolado)". Dividir o teste (abas e 360 px) resolve. Pequeno.

**A4 · Nomear os códigos nos testes** (R10.5-4) — depois
- Item `técnica`: acrescentar o código ao nome do teste que já cobre cada regra e escrever o que faltar (começar por `RN-INI-01/02/03`). Prova: `grep` dos códigos em `backend/src/test`, `frontend/src`, `frontend/e2e`. Médio.

**A5 · Alinhar plano e marco** (R10.5-5) — depois, antes de começar a Sprint 11
- Atualizar a tabela de `docs/plano-de-sprints.md` pelos marcos e a descrição do marco 10.5. Pequeno.

**A6 · Registrar a homologação** (R10.5-6) — depois de D1
- Reescrever a limitação em `AGENTS.md` e `specs/projeto.md`: o que existe, o que roda nela, que dados pode ter. Pequeno.

Ordem sugerida: D1, A1, A2, A5, A6, A3, A4.

#### Decisões do dono
**D1 · A homologação pode ficar acessível pela internet com as contas do seed?** — recomendada: manter suspensa ou com acesso restrito quando não estiver testando, até a Sprint 22. Motivo: o repositório é público e o README publica e-mails e senhas das contas; na homologação o Coordenador ainda não tem duas etapas, então o primeiro que entrar cadastra a dele; qualquer pessoa poderia ver, alterar e subir arquivos, inclusive dado real. Alternativa: deixar no ar com senhas diferentes das do repositório (pede mudança no seed). Se ela já está suspensa, basta confirmar e registrar (A6).

**Resposta do dono (08/12/2026):** pode ficar no ar com os dados de seed. Back-end no Render e front-end na Vercel são o ambiente de testes dele até existir produção. A6 registra isso.

#### Ações do dono
1. ~~Decidir a D1~~ (respondida acima).
2. Olhar no navegador (a prova automática não julga texto nem acabamento). Em `frontend/`, `npm run dev`, abrir http://localhost:5173 com `ana@exemplo.com`, nos temas claro e escuro, em 1440 e 360 px: Início (Coordenador, Administrador, Professor), Alunos e ficha, Nova matrícula, Cobranças, Comunicados, Organização (abas), Minha conta e o portal com `aluno@exemplo.com`. Ver também `/dev/vitrine`. Olhar os textos revisados pela #664.
3. ~~Remover as sobras da revisão interrompida~~: feito em 08/12/2026 com a permissão do dono (projeto `revisao105`, seus 2 volumes e o clone); volumes `ctcore_*` intactos.
4. Depois de A1 e A2 e de uma nova rodada `APROVAR`: abrir o PR de `dev` para `main` com o método "Merge" (nunca squash) e, revisado, dizer "sim" para liberar a próxima sprint.

#### Limitações e o que não foi conferido
- Suíte visual inteira: não rodada local; vale o CI do PR #867.
- `npm run visual:canvas` não existe mais (RNF-60: o canvas é histórico).
- Revisão técnica do diff: com 2623 arquivos, foi dirigida (rotas novas, políticas RLS, segurança, Dockerfile, workflows, dependências, SQL de escrita, testes desligados: nenhum), não linha a linha.
- Decisões dos itens: filtradas por palavra, não lidas todas.
- Homologação no ar: não confirmada.
- Hospedagem, backup e publicação: limitação aceita até a #192.

#### Riscos para a próxima sprint
- Instabilidade: cerca de 20 issues de teste instável abertas, 31% de runs falhos recentes e suítes cada vez mais longas (#771, #407).
- Sprint 11 retoma a #96 de antes da 10.5: esperar conflitos grandes. O backlog cita o branch `item/96-porta-de-pagamento-simulador`, que não existe mais; o trabalho está na tag `arquivo/item-96` (commit 1310294a, também no remoto). Ajustar a linha do backlog.
- As exceções do OSV vencem em 15/01/2027, na janela de entrada da piloto: o CI vai reprovar se não houver correção ou renovação.
- Antes de produção (#192): marcar `ctcore.env=production` (R10.5-12) e tornar o repositório privado (trava da Sprint 22).
- 13 comentários `ponytail:` no código; o de `PortalRequests` (faixa etária do plano) tem gatilho em regra futura.

### Rodada 2 — APROVAR — 2026-12-08, estado 462970f20db3ce6539586b1cd1751c5c81e6f1a5

#### Resumo e veredito
A #868 resolveu o bloqueio (R10.5-1) e o comando errado da imagem (R10.5-3). No clone limpo, `verify`, front-end, `e2e:full`, imagens e seed passaram. Pode abrir o PR de `dev` para `main`.
Com um cuidado: o `e2e:full` com o paralelismo padrão desta máquina (6 workers) falhou duas vezes, por carga; com 2 workers, como no CI, passou 203 de 203 (R10.5-2).
Ficam para depois do PR: R10.5-2, 4, 5 e 6. Dois pontos continuam "NÃO PASSOU" na letra (o marco diz "só aparência" e 12 códigos não têm teste que os nomeie); nenhum impede o PR.

#### Estado revisado
| | |
|---|---|
| `dev` | 462970f2 (igual a `origin/dev`; só este relatório fora do Git) |
| `main` | 4e2b7ecb (`git merge-tree --write-tree origin/main dev`: sem conflito) |
| Ferramentas | Java 21.0.12.1 (JAVA_HOME ajustado; o padrão da máquina é 25), Node 24.21.0, Docker 29.8.1 |
| Diff | `origin/main...dev`: 2624 arquivos, 137.478 inserções, 24.949 remoções, 205 commits. Desde a rodada 1: 5 arquivos, 1 commit |
| PRs desde a rodada 1 | #869 (#868) |

#### Achados anteriores
| Achado | Situação | Evidência |
|---|---|---|
| R10.5-1 (BLOQUEIA, ordem dos ITs) | **resolvido** | `UnitBase` trunca `organization` e `account` antes de cada teste; `verify` completo: 190 rápidos e 1106 ITs, 0 falhas |
| R10.5-2 (AJUSTAR, e2e instável) | mantido, ampliado; depois do PR | ver abaixo; nenhuma issue aberta para ele |
| R10.5-3 (AJUSTAR, comando da imagem) | **resolvido** | `AGENTS.md` e `backend/README.md` corrigidos; o comando construiu a imagem no clone |
| R10.5-4 (AJUSTAR, códigos sem teste nomeado) | mantido; depois | `git grep -w` nos testes: 0 arquivos para os 12 códigos. Há ITs do Início (`backend/src/test/java/br/com/ctcore/home/`), não conferidos regra a regra |
| R10.5-5 (AJUSTAR, plano e marco) | mantido; depois, antes da Sprint 11 | `docs/plano-de-sprints.md:42` e o marco ainda dizem "Só aparência" |
| R10.5-6 (AJUSTAR, homologação não registrada) | mantido; depois | `AGENTS.md:126` ainda diz que não há ambiente publicado; a D1 já foi respondida |
| R10.5-7 (DONO) | respondido em 08/12/2026 | resposta registrada na rodada 1 |
| R10.5-8 a 13 (SUGESTÃO) | mantidos | R10.5-9 ganha um caso: na #869 a seção "Conformidade" está na descrição do PR, não no comentário de merge |

**R10.5-2 · AJUSTAR · teste / front** — local: `frontend/playwright.config.ts` (sem `workers`)
- observado, mesmo código nas três execuções de `npm run e2e:full`:
  - 6 workers, 1ª: 200 de 203 (`alunos.spec.ts:105`, URL voltou a `/alunos` sem `?pagina=2`; `sair-da-conta.spec.ts:41` claro e `unidades.spec.ts:16`, estouro de 60 s); esses três, com `--repeat-each=3`, 12 de 12;
  - 6 workers, 2ª: 186 de 203, 17 falhas, quase todas estouro de 60 s;
  - `--workers=2`: **203 de 203** (9,3 min).
- esperado: o comando documentado passa numa máquina comum.
- efeito: o `e2e:full` local não serve de prova. No PR para `main` o risco é baixo: o CI usa menos workers e `retries: 1`, mas o `e2e:full` nunca rodou no CI nesta sprint.
- não conferido: se a falha de URL do `alunos.spec.ts:105` é só do teste ou uma corrida na seta de voltar sob carga.
- proposta: A3 (revista).

**R10.5-14 · SUGESTÃO · processo** — sobram os branches `origin/spec/chaves-e-visao-geral` (PR #641 fechado sem merge) e `docs/processo-loop` local (PR #803 mergeado). Não são `item/*`.

#### Trilha de processo (só o que mudou)
| Item | PR | Verificação | Entrega | Observação |
|---|---|---|---|---|
| #868 | #869, squash, `ci-gate` verde (run 48094124427; front pulado, sem mudança nele) | Rodada 1 OK | sim | "feito" no backlog; marco 10.5 com 179 fechadas e 0 abertas; nenhum PR aberto |

Os demais itens: mantidos da rodada 1.

#### "Pronto quando"
Mantidos da rodada 1, com estas reconferências:

| Ponto | Status | Evidência |
|---|---|---|
| Cobertura 80% e 100% nos críticos | PASSOU | back-end 98,33% (11207/11397); `billing` 823/823, `payment` 447/447, `isolation` 64/64; front 97,59% |
| Quatro estados, 360 px, axe nos dois temas | PASSOU | `test:cov` 3625; `e2e:full` 203/203 com 2 workers |
| `ci-gate` verde na `dev` | PASSOU | PR #869; `Publish` 48096730588 verde |
| Regras citadas com teste | NÃO PASSOU (R10.5-4, depois do PR) | acima |
| "Só aparência: nenhuma regra muda" | NÃO PASSOU (superado por decisões do dono; texto a corrigir, R10.5-5) | rodada 1 |

#### Clone limpo
Clone novo de `origin/dev`, projeto compose `revisao105r2`, portas padrão.

| Passo | Comando | Resultado real |
|---|---|---|
| ambiente | `docker compose up -d --wait` | 3 serviços saudáveis, 33 s |
| banco | `prepare-runtime-db.sh` | ok |
| back-end | `mvnw verify` | **BUILD SUCCESS**: 190 + 1106, 0 falhas, JaCoCo ok; 15 min 25 s |
| aplicação e seed (2x) | jar perfil `local`; `seed.sh` | readiness `UP`; 2 organizações, 60 alunos, 49 cobranças; contagens iguais (só `shedlock`, do agendador) |
| front-end | `npm ci`, `lint`, `typecheck`, `test:cov`, `build`, `audit` | todos exit 0; 304 arquivos, 3625 testes, linhas 97,59% |
| e2e | `npm run e2e:full` | ver R10.5-2 |
| imagens | build, health, usuário, nginx | ok: usuário 10001, readiness `UP`, `/` 200, `/api` 404, actuator 404 na porta da API |
| recomeço | `down -v` e subir | ok |
| limpeza | | clone, containers, volumes `revisao105r2_*` e imagens `revisao105r2-*` removidos; volumes `ctcore_*` e imagens `ctcore-*` intactos |

Comparação com a rodada 1: melhorou (`verify` verde, 20,6 → 15,4 min). Piorou: nada no código; o e2e local falhou mais vezes. Passos da documentação que não bastaram: nenhum.

#### CI e proteções
| Item | Estado real | Evidência |
|---|---|---|
| `dev` | `ci-gate` exigido; push forçado e exclusão bloqueados; `enforce_admins=false` | `gh api .../branches/dev/protection` |
| `main` | ruleset `protege-main` ativo: só "Merge", `ci-gate`, sem push forçado, sem bypass | `gh api .../rulesets/25019105` |
| estabilidade | 31 falhas e 23 repetições nos 100 últimos runs do `CI` | `gh run list` |
| exceções de vulnerabilidade | as mesmas duas, até 2027-01-15 | `osv-scanner.toml` |
| segredos e variáveis | nenhum; publicação pulada (limitação aceita) | `gh secret list`, `gh variable list` |
| visibilidade | `public` | `gh api` |
| gitleaks do commit novo | verde | job `security` do PR #869 |

#### Revisão do diff novo
Só teste e documentação: sem rota, migração, dependência ou código de produção. Nenhum achado de correção, segurança ou excesso. Desvios e decisões da #868 (D1 a D3): técnicos, registrados no item.

#### Ajustes propostos
Todos para depois do PR. A1 e A2 feitos (#868).
- **A3 (revista) · Limitar o paralelismo do e2e** (R10.5-2): item `técnica` em "Manutenção": `workers: 2` em `frontend/playwright.config.ts`. Pronto quando `npm run e2e:full` passa duas vezes seguidas nesta máquina; se o `alunos.spec.ts:105` voltar a falhar, investigar a seta de voltar. Pequeno.
- A4, A5, A6: como na rodada 1.

Ordem sugerida: A5, A6, A3, A4.

#### Decisões do dono
Nenhuma nova.

#### Ações do dono
1. Olhar no navegador, como na ação 2 da rodada 1 (pendente de confirmação).
2. A homologação (`https://ctcore.onrender.com`) não respondeu em 90 s; se for usá-la, conferir no painel do Render.
3. Abrir o PR de `dev` para `main` com o método "Merge" (nunca squash); o CI dele roda tudo, com `e2e:full`. Revisado, dizer "sim" para liberar a próxima sprint.

#### Limitações e o que não foi conferido
- Suíte visual inteira: não rodada local; o front não mudou desde o run 48005859761.
- Revisão do diff inteiro da sprint e das decisões dos itens: mantida da rodada 1 (dirigida, não linha a linha).
- Hospedagem, backup e publicação: limitação aceita até a #192.

#### Riscos para a próxima sprint
Os da rodada 1, sem mudança (instabilidade de testes; retomada da #96 pela tag `arquivo/item-96`, com a linha do backlog ainda citando o branch apagado; exceções do OSV até 15/01/2027; `ctcore.env=production` e repositório privado antes de produção).
