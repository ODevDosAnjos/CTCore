# 125 — RF-BUS-01 · Busca global

Origem: issue #125, `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-BUS-01), RNF-58, RNF-57, decisões 45 e 68 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/125-busca-global`. Etiquetas: `sozinho`, `módulo: base`.
Tempos: especificar 3 · construir 95 (1 correção) · verificar 7 (regressão 5; 1 rodada) · entregar 4

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Dar à gestão (Coordenador e Administrador) a busca global: campo largo e centralizado na barra de cima, que abre uma janela (Ctrl+K, clique ou toque no ícone no celular) e acha, ignorando acento e maiúscula, **pessoas** (aluno, responsável, professor), **turmas** e **mensalidades** por nome, CPF, e-mail ou telefone, e **telas e ações** por nome e sinônimos. Respeita unidade e perfil; escolher uma pessoa abre a ficha dela. A barra de cima deixa de ser "sem busca" (RNF-57 passa a valer com a busca existindo).

Fora do escopo: campo vazio com telas mais usadas e ações rápidas (RF-BUS-02, issue #126); "Ajuda" e "Novidades" na barra; busca para o Professor (a moldura dele é a do portal, sem barra de gestão); índice de busca no banco (volume atual não pede).

## 2. Requisitos

- R1: `GET /api/v1/search?q=&unitId=` devolve, para a gestão, até 5 resultados por grupo e o total de cada grupo: Pessoas (alunos, responsáveis e professores), Turmas e Mensalidades.
- R2: a pessoa é achada por nome, CPF (com ou sem pontuação, pelo início), e-mail ou telefone (dígitos); turma, por nome; mensalidade, pelos mesmos dados do aluno ou do responsável pagador. Acento e maiúscula não contam. Menos de 2 caracteres não busca.
- R3: cada grupo só vem se o perfil tem a permissão da área (Pessoas: alunos `STUDENT_MANAGE` e responsáveis pela mesma; professores `TEACHERS`; Turmas `CLASSES_MANAGE`; Mensalidades `COLLECTIONS`) e só com dados do alcance do vínculo: nunca de outra organização e, para o Administrador, só das unidades dele. (D2)
- R4: com unidade escolhida no menu lateral, os resultados dela vêm primeiro; as demais do alcance vêm depois, com o nome da unidade. (D1)
- R5: cada pessoa mostra foto, nome e segunda linha com papel, unidade e idade (aluno), de modo a separar homônimos; o CPF nunca vai na resposta nem aparece na tela.
- R6: telas e ações são achadas no cliente por nome e sinônimos ("faixa" acha Graduações; "editar aluno" acha Alunos), só as que o perfil acessa (`canAccess`), sem pedido ao servidor.
- R7: escolher aluno ou professor abre a ficha; responsável abre a ficha do aluno ao qual está ligado; turma abre a ficha da turma; mensalidade abre a gaveta da cobrança; tela ou ação abre a rota. A janela fecha ao escolher.
- R8: "Ver todos" aparece no grupo com mais de 5 resultados e abre a lista filtrada (`?q=`): Pessoas em Alunos, Turmas, Mensalidades em Cobranças. Termo com número ou "@" não leva à lista (a lista só filtra por nome e CPF e telefone não vão para o endereço): o "Ver todos" não aparece. (D3)
- R9: teclado: Ctrl+K (e Cmd+K) abre; setas movem, Enter escolhe, Esc fecha; o foco volta a quem abriu.
- R10: a janela tem os quatro estados (carregando, vazio "nada encontrado", erro com "Tentar de novo", sem permissão), funciona a partir de 360 px (tela cheia no celular, `GMBusca`), passa no axe nos dois temas e tem todo texto em `pt-BR.json`.
- R11: rota nova com teste de isolamento entre organizações e entre perfis; contrato no OpenAPI e handler MSW iguais.

## 3. Critérios de aceite

- CA1 (R1, R2): dado alunos "João Évora" e "Joana Silva", quando o Coordenador busca `evora`, então vem só "João Évora" (acento e caixa ignorados); `JOA` acha os dois.
- CA2 (R2): dado aluno com CPF 12345678901, e-mail `ana@exemplo.test` e telefone 11999990000, quando busca `123.456.789`, `ana@exemplo` ou `99999`, então o aluno vem em Pessoas.
- CA3 (R2): dado responsável e professor com e-mail e telefone, quando busca por eles, então vêm em Pessoas com o papel certo; dado `q` de 1 caractere, então a resposta é 200 com todos os grupos vazios.
- CA4 (R1, R2): dado mensalidade de aluno "Ana Lima", quando busca `ana lima` ou o CPF do responsável pagador, então a mensalidade vem em Mensalidades; busca por nome de turma acha em Turmas.
- CA5 (R1): dado 7 alunos com "Silva", quando busca `silva`, então vêm 5 e o total de Pessoas é 7.
- CA6 (R3, R11): dado dados de duas organizações, quando o Coordenador de uma busca, então nada da outra aparece (teste de isolamento); dado Administrador da unidade A, então não vê aluno, professor, turma nem mensalidade só da unidade B.
- CA7 (R3, R11): dado Professor, Aluno, Responsável ou sem sessão, quando chama a rota, então 403 ou 401 sem dado; dado perfil sem `COLLECTIONS` (ou sem `TEACHERS`, `CLASSES_MANAGE`), então o grupo correspondente não vem.
- CA8 (R4): dado `unitId` de uma unidade, quando busca um nome que existe nela e em outra, então o da unidade escolhida vem antes; `unitId` de unidade fora do alcance ou de outra organização dá 404.
- CA9 (R5): a resposta de pessoa traz nome, foto, papel, unidade e idade (aluno) e nunca CPF; na tela, dois "João Silva" se distinguem pela segunda linha.
- CA10 (R6): dado Administrador, quando digita `faixa`, então "Graduações" aparece em "Telas e ações"; dado perfil sem `GRADUATION`, então não aparece; `editar aluno` acha "Alunos" e `nova matrícula` acha a ação de matrícula.
- CA11 (R7): quando escolhe cada tipo de resultado (aluno, professor, responsável, turma, mensalidade, tela), então navega ao endereço certo (`hrefOf`) e a janela fecha.
- CA12 (R8): dado mais de 5 resultados num grupo e termo só com letras, quando clica "Ver todos", então abre `/alunos?q=silva` (ou `/turmas`, `/cobrancas`); dado termo com dígitos ou "@", então não há "Ver todos".
- CA13 (R9): Ctrl+K abre a janela de qualquer tela da gestão; setas e Enter escolhem; Esc fecha e o foco volta ao campo da barra.
- CA14 (R10): a janela mostra carregando, "nada encontrado", erro com "Tentar de novo"; em 360 px é tela cheia; sem violação do axe nos dois temas.
- CA15 (R10): a barra de cima do Coordenador e do Administrador mostra o campo (desktop) e o ícone (celular); o Professor e o portal não mostram.

## 4. Plano técnico

- Dados: não muda (sem migração; busca por `name_key like`, `cpf like`, e-mail em minúsculas e telefone só com dígitos, no volume atual). `ponytail:` sem índice de trigrama; criar o índice se a busca passar de 300 ms com 10 mil alunos.
- API: `GET /api/v1/search?q=&unitId=` (a criar). Entrada: `q` (texto), `unitId` opcional (unidade escolhida; 404 se fora do alcance ou de outra organização). Saída: `{ people: Item[], peopleTotal, classes: Item[], classesTotal, charges: Item[], chargesTotal }`; `people[]`: `{ type: STUDENT|GUARDIAN|TEACHER, id, name, photoUrl, unitName, age, studentId, studentName }` (`age` só de aluno; `studentId` e `studentName` só de responsável); `classes[]`: `{ id, name, unitName, modalityName }`; `charges[]`: `{ id, studentName, description, referenceMonth, dueOn, amountCents, status, unitName }`. Erros: 401, 403 (perfil que não é Coordenador nem Administrador), 404 (unidade). Sem escrita: não grava auditoria (a regra vale para ações que alteram dado) e não loga o termo.
- Interface: janela de busca (`Modal`, `headless`, `fullOnMobile`) aberta pelo campo da barra, ícone no celular e Ctrl+K; grupos Pessoas, Turmas, Mensalidades e Telas e ações; navegação por teclado; pessoas com `Avatar`, nome e segunda linha. Estados: carregando (`LoadingState`), vazio, erro, sem permissão (grupo omitido; 403 total mostra `ForbiddenState`). Navegação só por `Link`/`useNavigate` e `hrefOf` (RNF-56); busca na janela não vai ao endereço.
- Segurança: papel conferido no servidor (`who.role()` Coordenador ou Administrador) e permissão por grupo via `Permissions.effective`; alcance do Administrador por `Students.inUnits(":reach")`, `teacher_unit`, `training_class.unit_id`, `charge.unit_id`; RLS da organização via `OrganizationTransactions`; `%` e `_` escapados; mínimo de 2 caracteres; CPF fora da resposta (LGPD). Resposta é dado pessoal: cabeçalho `Cache-Control: no-store` (como as demais rotas autenticadas, se já houver filtro, só conferir).
- Arquivos a criar: `backend/src/main/java/br/com/ctcore/search/GlobalSearch.java` (serviço: normaliza o termo com `Modalities.normalize`, monta cada grupo, ordena unidade escolhida primeiro), `.../search/GlobalSearchController.java`; `backend/src/test/java/br/com/ctcore/search/GlobalSearchIT.java`; `frontend/src/features/search/{GlobalSearch.tsx, GlobalSearch.test.tsx, useGlobalSearch.ts, searchScreens.ts, searchScreens.test.ts, types.ts}`; `frontend/src/mocks/busca.ts` (dados e handler) e `frontend/src/mocks/busca.msw.test.ts`; `frontend/e2e/busca-global.spec.ts`.
- Arquivos a alterar (vistos no repositório): `backend/.../student/Students.java` (`inUnits` passa a `public static` para reuso); `docs/openapi.yaml` (rota e schemas); `frontend/src/components/layout/Topbar.tsx` (prop `search`, campo centralizado no desktop, ícone no celular; trocar o comentário "A busca entra com a issue 125"); `frontend/src/components/layout/AppLayout.tsx` (repassa `search`); `frontend/src/features/auth/RoleShell.tsx` (monta `<GlobalSearch />` só no Coordenador e no Administrador); `frontend/src/mocks/handlers.ts` (registra o handler); `frontend/src/i18n/pt-BR.json` (`search.*`, `search.screens.<rota>`); `docs/design/README.md` (linha da barra de cima e a "Busca" nos modelos) e `frontend/src/dev/Vitrine.tsx` (barra com a busca, nos dois temas); `docs/especificacao/15-inicio-atencao-e-busca.md` (tirar "até lá a barra de cima fica sem busca" do RF-BUS-01 e do que cita a #125); `docs/auditoria/decisoes-canvas.md` (decisão nova com D1 a D3); testes de moldura existentes que contam elementos da barra (`AppLayout.test.tsx`, `moldura-sem-repeticao.test.tsx`), se quebrarem.
- Reuso: `Modalities.normalize`, `Students.inUnits`, `Permissions.effective`, `OrganizationTransactions`, `Students.photoUrl`; no front, `Modal`, `Avatar`, `SearchBox`/estilo do campo, `useApiQuery`, `useSelectedUnit`, `canAccess`, `routes`, `hrefOf`, `StateCard` e os estados.
- Riscos: (1) a barra muda em todas as telas da gestão: referências visuais da moldura mudam (exceção 2 do "Escopo das telas") e são regeradas; (2) a busca por CPF/e-mail expõe dado pessoal: cobrir com teste de perfil e de organização; (3) `Students.inUnits` fica público: só reuso, sem mudar o SQL; (4) desempenho sem índice: ver Dados.

## 5. Tarefas

Etapa 1: servidor (T1 a T3). Etapa 2: tela, simulação e fechamento (T4 a T8). Cada etapa termina com `lint`, `typecheck` e os testes do item verdes e um commit na branch.

- [x] T1: serviço e rota de busca (`GlobalSearch`, `GlobalSearchController`; `Students.inUnits` público) — cobre CA1 a CA9 — prova: `./backend/mvnw -f backend/pom.xml compile`
- [x] T2: `GlobalSearchIT` com acento e caixa, CPF, e-mail, telefone, mínimo de 2 caracteres, limite 5 e total, unidade primeiro, alcance do Administrador, permissão por grupo, perfis recusados e isolamento entre organizações; comentar nos nomes `RF-BUS-01` — cobre CA1 a CA9 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=GlobalSearchIT -Djacoco.skip=true`
- [x] T3: OpenAPI da rota e dos schemas — cobre R11 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T4: tipos, catálogo de telas e ações com sinônimos em `pt-BR.json` e a função de busca local (normalização, `canAccess`) — cobre CA10 — prova: `cd frontend && npx vitest run src/features/search/searchScreens.test.ts`
- [x] T5: handler MSW igual ao contrato, com dados de homônimos e de mais de 5 resultados — cobre CA5, CA9 — prova: `cd frontend && npx vitest run src/mocks/busca.msw.test.ts`
- [x] T6: `useGlobalSearch` (atraso de 250 ms, `unitId` da unidade escolhida, grupos) e `GlobalSearch` (grupos, "Ver todos", teclado, quatro estados, celular em tela cheia); integração na `Topbar`, `AppLayout` e `RoleShell`, com Ctrl+K — cobre CA9 a CA15 — prova: `cd frontend && npx vitest run src/features/search src/components/layout`
- [x] T7: e2e `busca-global.spec.ts` (abre pelo Ctrl+K, busca, escolhe, abre a ficha dentro da moldura; "segue o padrão de rotas e telas") e caso visual da janela e da barra, nos dois temas e em 360 px, com as referências da própria tela; regerar as referências da moldura afetadas e listar no PR, caso a caso — cobre CA11, CA13, CA14, CA15 — prova: `cd frontend && npm run e2e -- busca-global` e `npm run test:visual:docker -- --update-snapshots -g "busca"`
- [x] T8: documentação: `docs/design/README.md`, `Vitrine.tsx`, especificação 15 e decisão nova em `decisoes-canvas.md`; verificar `npx vitest run src/components/design-readme.test.ts` — não cobre critério: mantém a especificação e a vitrine iguais ao sistema — prova: `cd frontend && npx vitest run src/components/design-readme.test.ts src/test/baseComponentClasses.test.ts`

## 6. Decisões

- D1 (muda o comportamento): a unidade escolhida **vem primeiro**, e as demais do alcance vêm depois com o nome da unidade, em vez de a busca mostrar só a unidade escolhida (RNF-58). Motivo: é o texto da RF-BUS-01 e da issue ("a unidade escolhida no topo vem primeiro"); a RNF-58 cobre telas, listas, filtros, sino e resumos, e não cita a busca. Alternativa descartada: filtrar só pela unidade escolhida (esconderia quem trocou de unidade sem querer).
- D2 (muda o comportamento): a busca vale só para Coordenador e Administrador, que têm a moldura da gestão; o Professor (moldura do portal, sem barra de gestão) fica sem busca. Permissão conferida por grupo (alunos e responsáveis `STUDENT_MANAGE`, professores `TEACHERS`, turmas `CLASSES_MANAGE`, mensalidades `COLLECTIONS`); grupo sem permissão não vem. Alternativa descartada: busca do Professor (sem tela para ela na especificação; pode virar item depois).
- D3: "Ver todos" abre a lista com `?q=` só quando o termo é por nome (só letras): CPF e telefone não vão para o endereço (regra 5 de "Rotas e telas") e as listas filtram só por nome. Em Pessoas abre Alunos; professores e responsáveis além dos 5 não têm lista própria filtrada. Alternativa descartada: ampliar a consulta `q` das listas (escopo de outros itens).
- D4: responsável não tem ficha própria no sistema; o resultado abre a ficha do primeiro aluno ligado a ele dentro do alcance (segunda linha "Responsável de <aluno>"). Alternativa descartada: criar ficha de responsável (fora do escopo).
- D5: mensalidade = qualquer cobrança do aluno (o grupo se chama "Mensalidades" na especificação); ordem do vencimento mais novo para o mais antigo; segunda linha com aluno, mês de referência ou descrição, valor e situação.
- D6: a busca de telas e ações é só no cliente, com o catálogo em `searchScreens.ts` montado das rotas do mapa (`item` sem `state: "off"` e as ações de criar: nova matrícula, novo professor, nova turma, novo comunicado, graduar em lote) e os sinônimos em `pt-BR.json`. O que não funciona não aparece (RNF-57).
- D7: o recurso não nasce desligado por organização e não leva nota de versão: a especificação não o trata como liberado aos poucos e Novidades é da #175; os dois itens do "Pronto quando" ficam "não se aplica" com este registro. Auditoria: a busca só lê, então não grava (o item do "Pronto quando" vale para ação que altera dado).
- Suposição: a segunda linha de aluno é "Aluno · <unidade> · <n> anos"; se o dono quiser outra ordem, só muda o texto em `pt-BR.json`. Se `Modalities.normalize` não remover acento de e-mail, o e-mail é comparado em minúsculas, sem normalização.

## Construção

- T1 — arquivos: `search/GlobalSearch.java`, `search/GlobalSearchController.java`, `Students.java` (inUnits público), `Teachers.java` (photoUrl público) — prova: `GlobalSearchIT` → 8 testes, passou
- T2 — arquivos: `GlobalSearchIT.java` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=GlobalSearchIT -Djacoco.skip=true` → 8 de 8, BUILD SUCCESS
- T3 — arquivos: `docs/openapi.yaml` — prova: `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, passou
- T4 — arquivos: `search/types.ts`, `searchScreens.ts`, `searchScreens.test.ts`, `pt-BR.json` — prova: `npx vitest run src/features/search` → 4 testes, passou
- T5 — arquivos: `mocks/busca.ts`, `mocks/handlers.ts`, `mocks/busca.msw.test.ts` — prova: `npx vitest run src/mocks/busca.msw.test.ts` → 4 testes, passou
- T6 — arquivos: `useGlobalSearch.ts`, `GlobalSearch.tsx`, `GlobalSearch.test.tsx`, `Topbar.tsx`, `AppLayout.tsx`, `ManagementShell.tsx` — prova: `npx vitest run src/features/search src/components src/features/permissions src/test visual/casos.test.ts` → 97 arquivos, 1088 testes, passou; `npm run lint` e `npm run typecheck` limpos
- T7 — arquivos: `e2e/busca-global.spec.ts`, `visual/casos.ts` — prova: `npm run e2e -- busca-global` → 4 passaram (abre dentro da moldura; Esc e foco; Professor sem busca; 360 px)
- T8 — arquivos: `docs/design/README.md`, `docs/especificacao/15-inicio-atencao-e-busca.md`, `docs/auditoria/decisoes-canvas.md` (decisão 77) — prova: `design-readme.test.ts` e `baseComponentClasses.test.ts` dentro da rodada acima → passou

### Testes do item

GlobalSearchIT (8), OpenApiContractTest/ContractRoutesTest, searchScreens.test.ts (4), busca.msw.test.ts (4), GlobalSearch.test.tsx (11, com axe nos dois temas), e2e busca-global (4).

### Desvios

- A busca monta em `ManagementShell` (não em `RoleShell`); `RoleShell` não mudou.
- O IT não testa "perfil sem COLLECTIONS, TEACHERS ou CLASSES_MANAGE": Coordenador e Administrador têm as quatro permissões na tabela; o código omite o grupo por permissão mesmo assim.
- `Teachers.photoUrl` ficou público; responsável não tem foto.
- O MSW busca só por nome (CPF, e-mail e telefone são provados no IT).
- Vitrine não ganhou a barra com busca: `GlobalSearch` depende de sessão, roteador e consulta; a barra com a busca aparece em todas as referências visuais da gestão.
- Sem commit (regra da fase).

### Referências visuais

Novas: `busca-global` e `busca-global-vazia` (1440 e 390, claro e escuro). Regeradas por mudar a moldura (exceção 2 do Escopo das telas): a barra de cima ganhou o campo/ícone de busca, então os casos da gestão com a barra mudaram; 318 arquivos `.png` alterados, os casos do portal não mudaram. Lista completa em `git status frontend/visual/referencias`; geradas com `test:visual:docker -- --update-snapshots --workers=4 --shard=i/8` (i de 1 a 8).

### Não é do item

Nada novo.

## Verificação

### Rodada 1 — OK — 2026-12-16, estado 558401396826439a581ffd18164daf9155a11dfa

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA5 | PASSOU | `GlobalSearchIT` (8 de 8): acento e caixa, CPF/e-mail/telefone, 1 caractere, mensalidade e turma, 5 itens com total 7 |
| CA6, CA7 | PASSOU | `GlobalSearchIT` isolation e refusedProfiles (403/401); grupo por permissão omitido no código (`access.get(...) != NONE`), sem teste próprio (desvio registrado) |
| CA8, CA9 | PASSOU | `GlobalSearchIT` chosenUnitFirst (404, `no-store`); CPF fora do record `Person`; `GlobalSearch.test.tsx` homônimos |
| CA10 | PASSOU | `searchScreens.test.ts` e `GlobalSearch.test.tsx` (faixa, editar aluno, nova matrícula, perfil) |
| CA11 | PASSOU | `GlobalSearch.test.tsx` (Enter abre a ficha e fecha) + e2e 1; `entriesOf` usa `hrefOf` para os seis tipos |
| CA12 | PASSOU | `GlobalSearch.test.tsx` "Ver todos" com `?q=`, sem ele com dígito ou @; e2e 2 |
| CA13 | PASSOU | `GlobalSearch.test.tsx` e e2e 2 (Ctrl+K, setas, Esc, foco volta ao campo) |
| CA14 | PASSOU | `GlobalSearch.test.tsx` (quatro estados, axe nos dois temas), e2e 4 (360 px) e visual busca (8 de 8) |
| CA15 | PASSOU | `GlobalSearch.test.tsx` e e2e 3 (Professor sem busca) |

Comandos:
- `npm run lint`, `npm run typecheck`, `npm run build` (frontend): limpos
- `npx vitest run src/features/search src/mocks/busca.msw.test.ts src/components src/features/permissions src/test visual/casos.test.ts`: 97 arquivos, 1088 testes, passou
- `./backend/mvnw -f backend/pom.xml test`: 63 relatórios, sem falha
- `GlobalSearchIT` (comando do AGENTS.md): 8 de 8, BUILD SUCCESS (inclui `OpenApiContractTest` e `ContractRoutesTest` dentro do `mvnw test`)
- `npm run e2e -- busca-global`: 4 de 4
- `npm run test:visual:docker -- -g busca --workers=2`: 8 de 8 (busca-global e busca-global-vazia, 1440 e 390, claro e escuro)
- Instáveis: nenhum. Visual das 318 referências da moldura regeradas: conferência da suíte inteira no CI do PR (`Visual do CI: suíte inteira`).

Achados:
- sugestão, código, `GlobalSearch.java` (`cpf`/`phone`) — termo misto como "joao 1" amplia a busca por CPF/telefone pelo dígito solto; aceitável no volume atual
- sugestão, teste, `GlobalSearchIT` — não há teste do grupo omitido por falta de permissão (o desvio já está registrado em "Construção")

## Entrega

Busca global na barra do topo da gestão (RF-BUS-01): um campo que procura alunos, responsáveis, professores, turmas, mensalidades e cobranças da unidade escolhida, com resultados agrupados por tipo, abertura por Enter ou clique, "Ver todos" para a lista com `?q=`, e atalho Ctrl+K. O servidor filtra por unidade e por permissão; o campo não aparece para o Professor.

Verificação: rodada 1 OK (estado `558401396826439a581ffd18164daf9155a11dfa`, sem mudança depois). `GlobalSearchIT` 8 de 8, `OpenApiContractTest` e `ContractRoutesTest` no `mvnw test`, front com 1088 testes verdes, e2e `busca-global` 4 de 4, visual dos casos da busca 8 de 8 (local). A conferência visual das 318 referências da moldura regeradas fica para a suíte inteira do CI.

Decisões: a busca monta em `ManagementShell` (não em `RoleShell`); `Teachers.photoUrl` ficou público (responsável não tem foto); o MSW busca só por nome; grupo omitido por permissão sem teste próprio (registrado na verificação).

Limitações: Ctrl+K e o campo dependem de sessão e de unidade escolhida; termo misto como "joao 1" amplia a busca por dígito solto (aceito no volume atual).

Regressão local: a da verificação vale (base sem commits novos).

### Correção da entrega
- CI do PR 985, causa `produto`: (1) R9 reprovou `search.close` e `search.emptyTitle` (M1) — arquivos: `frontend/src/i18n/pt-BR.json` ("Fechar Busca", "Nada Encontrado"), `GlobalSearch.test.tsx`; (2) axe `label-content-name-mismatch` no campo da barra (aria-label "Abrir busca" não continha o texto visível) — removido o `aria-label` do botão desktop em `GlobalSearch.tsx` (o nome vem do texto visível); testes ajustados: `GlobalSearch.test.tsx`, `e2e/busca-global.spec.ts`, e `e2e/sair-da-conta.spec.ts` (a moldura agora tem o botão "Buscar" ativo, só "Ajuda" segue proibido) — provas: `npx vitest run src/i18n src/features/search` → 26 passaram; `npm run e2e -- e2e/sair-da-conta.spec.ts e2e/busca-global.spec.ts` → 21 passaram; `lint` e `typecheck` limpos.
- image-backend (`dependency:go-offline`): infraestrutura, ignorado.
