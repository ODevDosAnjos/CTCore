# 791 — RF-COM-02 · Destino do comunicado em cascata, com resumo de quem recebe

Origem: issue #791 (Sprint 10.5, autor `ODevDosAnjos`), RF-COM-02 e RN-COM-01 (`docs/especificacao/13-comunicacao-e-notificacoes.md`), RNF-49, decisão 43 de `docs/auditoria/decisoes-canvas.md` e issue #735 (fechada por este item). Branch: `item/791-comunicado-cascata`.
Tempos: especificar 2 min · construir 26 min (2 rodadas) · verificar 26 min (regressão 22) (2 rodadas) · entregar 3 min (estimativa)

## 1. Objetivo

Trocar o destino do Novo comunicado (cartões de tipo de destino e rótulos compostos como "Modalidade · Unidade", que no celular repetia "Unidade · Unidade …") por campos em cascata, cada um escolhido de uma lista e mostrando só o próprio nome: Unidade (ou "Organização inteira", só para o Coordenador) › Modalidade (opcional) › Turma (opcional). Abaixo, uma frase com a contagem de quem recebe, vinda do servidor. Igual no computador e no celular. Serve a quem envia comunicados (Coordenador, Administrador, Professor com a permissão).

Fora do escopo: lista, tipos, agendamento e imagem (já feitos na #658); mudar o que o servidor aceita como destino (`targetKind` continua CLASS, MODALITY, UNIT e ORGANIZATION).

## 2. Requisitos

- R1 (RF-COM-02): no Novo comunicado, o destino é uma cascata de listas: Unidade (com "Organização inteira" só para o Coordenador) › Modalidade ("Todas as modalidades", só as oferecidas pela unidade escolhida) › Turma ("Todas as turmas", só as da unidade e da modalidade escolhidas). Modalidade e Turma só aparecem depois do campo anterior e com "Organização inteira" não aparecem.
- R2 (RF-COM-02, #735): cada opção mostra só o próprio nome, sem prefixo nem sufixo composto; o celular usa os mesmos campos (o seletor único `compact` deixa de existir).
- R3 (RN-COM-01): o destino enviado sai da escolha: só unidade → `UNIT`; unidade e modalidade → `MODALITY`; com turma → `CLASS`; "Organização inteira" → `ORGANIZATION`. O Professor, que só pode enviar para as próprias turmas, vê só o campo Turma, obrigatório, com as turmas dele.
- R4 (RF-COM-02): abaixo dos campos, a frase "Vai para N alunos de <modalidade>, turma <turma>, <unidade>" com N vindo do servidor (D1), citando só o que foi escolhido; "organização inteira" quando for o caso; sem destino completo, a frase não aparece.
- R5 (RF-COM-02): o servidor devolve `students` na prévia: alunos distintos que recebem (os adultos e os menores cujo responsável recebe), pela mesma consulta do envio (D1).
- R6 (RF-COM-02): as aberturas já preenchidas por outras telas (`classId`, `unitId`, `kind=ORGANIZATION`) abrem a cascata já escolhida; com uma só opção em Unidade (sem "Organização inteira"), ela já vem escolhida (D2).
- R7 (RNF-57, transversal): quatro estados, 360 px, axe nos dois temas, textos em pt-BR; fecha a #735.

## 3. Critérios de aceite

- CA1 (R1, R3): dado o Coordenador, quando escolhe só a unidade, então a prévia e o envio usam `UNIT` com essa unidade; quando escolhe também a modalidade, `MODALITY`; quando escolhe também a turma, `CLASS`; Modalidade lista só as da unidade escolhida e Turma só as da unidade e da modalidade.
- CA2 (R1, R3): dado o Coordenador, quando escolhe "Organização inteira", então Modalidade e Turma somem, a prévia e o envio usam `ORGANIZATION` e o cabeçalho conta pelo limite da organização.
- CA3 (R1, R3): dado o Administrador, então Unidade não tem "Organização inteira" e só lista as unidades dele; trocar a unidade limpa Modalidade e Turma.
- CA4 (R3): dado o Professor, então só existe o campo Turma, com as turmas dele, e o envio é `CLASS`; sem turma escolhida, Enviar fica desabilitado.
- CA5 (R2): dado uma unidade fictícia "Unidade Principal" e a modalidade "Jiu-Jitsu", quando abre as listas no computador e no celular, então as opções são "Unidade Principal" e "Jiu-Jitsu", sem " · " nem prefixo (teste, #735).
- CA6 (R4, R5): dado a prévia com `students: 42`, quando a pessoa escolhe Jiu-Jitsu, a turma "Seg e Qua 19h" e a unidade "Maré Alta Botafogo", então abaixo dos campos aparece "Vai para 42 alunos de Jiu-Jitsu, turma Seg e Qua 19h, Maré Alta Botafogo"; só unidade: "Vai para 42 alunos de Maré Alta Botafogo"; organização: "Vai para 42 alunos da organização inteira"; com 1: "1 aluno"; enquanto conta, mostra "Contando..."; com erro, a mensagem de erro já existente.
- CA7 (R5): dado uma turma com um adulto, um menor com dois responsáveis e um aluno encerrado, quando `POST /announcements/preview`, então `students` é 2 e `recipients` é 3; o mesmo aluno matriculado em duas modalidades da unidade conta uma vez; a contagem de outra organização não entra (IT).
- CA8 (R6): dado `?classId=<turma>` na URL, então Unidade, Modalidade e Turma abrem escolhidas pela turma; `?unitId=<u>` abre só a unidade; `?kind=ORGANIZATION` abre "Organização inteira" (Coordenador); o texto pronto do tipo continua com `{turma}`, `{data}` e `{horario}` preenchidos.
- CA9 (R7): dado o celular a 360 px e o computador, então a cascata tem os mesmos campos e a frase; axe sem violação nos dois temas; carregando, erro, sem permissão e vazio do Professor sem turma seguem como estão.

## 4. Plano técnico

- Dados: não muda.
- API: `POST /api/v1/announcements/preview` ganha `students` (inteiro >= 0), alunos distintos que recebem; `recipients`, `adults` e `guardians` não mudam. Regras de destino e permissão iguais às de hoje. `docs/openapi.yaml`: `AnnouncementPreview` com `students` obrigatório e descrição.
- Interface: `AnnouncementTargetPicker` vira a cascata (três `Select` de `@/components/ui/field`, RNF-49), sem `ChoiceCards` e sem ramo `compact`; recebe `targets`, o valor escolhido por campo e `onChange`; mostra a frase de quem recebe logo abaixo (recebe o estado da prévia). `NewAnnouncementPage` guarda `unit`, `modality` e `klass` em vez de `kind`/`target` e deriva `target` (`UNIT:<id>`, `MODALITY:<m>:<u>`, `CLASS:<id>`, `ORGANIZATION`) para o código que já usa `draftTarget`, a prévia e `vars`; `chooseKind` sai; `initialTarget` preenche a cascata a partir da URL (turma → unidade e modalidade da turma). Professor: `targets.units` vem vazio, então a cascata mostra só Turma. Os dois blocos (computador e celular) usam o mesmo `targetBlock`.
- Segurança: o servidor continua conferindo perfil e alcance em prévia e envio (`AnnouncementTargets.resolve`); a tela só escolhe entre o que `GET /announcements/targets` liberou. `students` é só uma contagem, sem dado pessoal; mesma transação e RLS da organização.
- Arquivos (vistos no repositório):
  - `backend/src/main/java/br/com/ctcore/communication/AnnouncementRecipients.java`: `Result` ganha `students`; a consulta devolve também `s.id` nos dois ramos do `union all` e conta alunos distintos (todo `Result` criado fora deste arquivo, se houver, ajusta junto; conferir `AnnouncementSender`).
  - `backend/src/main/java/br/com/ctcore/communication/AnnouncementWrite.java`: `Preview` ganha `students`; `preview` o preenche.
  - `backend/src/test/java/br/com/ctcore/communication/AnnouncementRecipientsIT.java` (CA7) e, se falhar ao compilar, `AnnouncementBase`/testes que montam `Preview`.
  - `docs/openapi.yaml` (`AnnouncementPreview`).
  - `frontend/src/features/announcements/AnnouncementTargetPicker.tsx` (reescrita), `NewAnnouncementPage.tsx` (estado, `initialTarget`, `targetBlock`), `types.ts` (`AnnouncementPreview.students`), `AnnouncementPreviewPanel.tsx` (só se precisar expor o estado).
  - `frontend/src/mocks/handlers.ts` (`/announcements/preview` devolve `students`; `announcementTarget` hoje fixa `recipients` por destino, acrescentar `students`) e `frontend/src/mocks/announcements.msw.test.ts` ou `announcements-send.msw.test.ts` (campo novo).
  - `frontend/src/i18n/pt-BR.json`: `announcements.new.unit` ("Unidade"), `.modality` ("Modalidade"), `.class` ("Turma"), `.allModalities`, `.allClasses`, `.organizationOption` ("Organização inteira"), `.whoGoes_one/_other` e as variantes por escolha; saem `announcements.new.modalityOption`, `targetKind.*`, `organizationHint`, `targetGroups`, `targetPlaceholder` e `organization` se ficarem sem uso (conferir `targetList` da lista, que é outra tela).
  - `frontend/src/features/announcements/NewAnnouncementPage.test.tsx` (ajustar os testes de cartões e do seletor do celular para a cascata; CA1 a CA6, CA8, CA9).
  - Visual: `frontend/visual/casos.ts` não muda de casos; regerar as referências de `comunicados-novo`, `comunicados-novo-celular` e `professor-comunicado-novo` (8 + 4 PNGs), só com `-g` desses casos. Ver "Telas que este item pode mudar".
- Reuso: `Select` e rótulo de `@/components/ui/field`, `draftTarget`, `previewAnnouncement`, `PreviewState`, `fetchTargets`, `targetName`.
- Riscos: testes e visuais atuais do destino (cartões, "Todas as unidades") quebram e são reescritos; `Result` do back-end é usado pelo envio, então o IT de envio (`AnnouncementSendJobIT`) roda junto; texto `targetName` para `{turma}` precisa continuar valendo com a turma escolhida.

### Telas que este item pode mudar

Só Novo comunicado (`/comunicados/novo`), no computador e no celular, e o Novo comunicado do Professor na moldura do portal (`professor-comunicado-novo`). Casos visuais: `comunicados-novo`, `comunicados-novo-celular`, `professor-comunicado-novo`. A lista de comunicados e a janela "Avisar turma" não mudam.

## 5. Tarefas

- [x] T1: preview devolve `students` (consulta, `Result`, `Preview`, openapi) — cobre CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AnnouncementRecipientsIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: MSW e tipos do front com `students` — cobre CA6 (dado do simulado) — prova: `npm test -- announcements.msw announcements-send.msw` em `frontend/`
- [x] T3: cascata no `AnnouncementTargetPicker` e estado em `NewAnnouncementPage` (computador e celular, Professor, URL), textos pt-BR — cobre CA1 a CA5, CA8 — prova: `npm test -- NewAnnouncementPage` em `frontend/`
- [x] T4: frase "Vai para N alunos de ..." abaixo dos campos, com carregando e erro — cobre CA6 — prova: `npm test -- NewAnnouncementPage`
- [x] T5: axe a 360 px nos dois temas, quatro estados e padrão de rotas e telas — cobre CA9 — prova: `npm test -- NewAnnouncementPage shell noInternalAnchors routePattern baseComponentClasses telasCanvas tokens` e `npm run lint && npm run typecheck`
- [x] T6: regerar só as referências visuais das três telas — não cobre critério: o visual muda por pedido do item — prova: `npm run test:visual:docker -- --update-snapshots -g "comunicados-novo|professor-comunicado-novo" --workers=2` em `frontend/`

## 6. Decisões

- D1: a frase diz "alunos", então o servidor devolve `students` (alunos distintos) em vez de usar `recipients` (pessoas, que inclui responsáveis de menores e daria "42 alunos" errado). Alternativa descartada: usar `recipients` e escrever "pessoas", que contraria o texto da issue e da especificação.
- D2: com uma só unidade possível (Administrador de uma unidade, ou Coordenador de organização sem "Organização inteira"), ela vem escolhida; o Coordenador sempre tem "Organização inteira" e por isso começa sem escolha. Motivo: evita um clique sem esconder opção. Alternativa: nunca pré-escolher.
- D3 (muda o comportamento): Novo comunicado não tem mais os cartões de tipo de destino; modalidade e turma são refinamentos opcionais da unidade, e o Professor vê só Turma. O que o servidor aceita não muda (RN-COM-01), e a decisão 43 do dono de 28/11/2026 já pede isso.
- D4: o rótulo de "Organização inteira" fica como opção da lista de Unidade, no fim ou no começo (começo, por ser o mais amplo, decisão do dono de 28/11/2026).
- Suposição: o número de alunos da prévia conta matrículas ativas na unidade/modalidade/turma pela mesma regra de `AnnouncementRecipients`; se o dono quiser contar também alunos sem recebimento (sem e-mail), muda só a frase, não a consulta.

## Construção

- T1 — arquivos: `AnnouncementRecipients.java` (`Result.students`, `s.id` nos dois ramos, alunos distintos), `AnnouncementWrite.java` (`Preview.students`), `AnnouncementRecipientsIT.java` (students 3 na turma; 3 na unidade e 4 na organização), `docs/openapi.yaml` — prova: `mvnw verify -Dit.test='AnnouncementRecipientsIT,AnnouncementSendJobIT' -Djacoco.skip=true` → 4 + 2 testes, BUILD SUCCESS; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, BUILD SUCCESS
- T2 — arquivos: `types.ts`, `mocks/handlers.ts` (`students`), `announcements.msw.test.ts`, `announcements-send.msw.test.ts` — prova: `npm test -- announcements.msw announcements-send.msw` → verde
- T3, T4 — arquivos: `AnnouncementTargetPicker.tsx` (cascata Unidade › Modalidade › Turma, `choiceTarget`, `initialChoice`, frase de quem recebe), `NewAnnouncementPage.tsx` (estado `choice`, sem `kind`/`compact`), `pt-BR.json` (chaves novas; saem `target`, `targetPlaceholder`, `targetGroups`, `organization`, `modalityOption`, `targetKind.*`, `organizationHint`), `NewAnnouncementPage.test.tsx` (testes reescritos para a cascata; novos CA4 do Professor e CA6 da frase) — prova: `npm test -- NewAnnouncementPage` → 33 passaram
- T5 — prova: `npm test -- NewAnnouncementPage shell noInternalAnchors routePattern baseComponentClasses telasCanvas tokens` → 16 arquivos, verde; `npm run lint` e `npm run typecheck` → sem erro; axe a 360 px nos dois temas dentro de `NewAnnouncementPage.test.tsx`
- T6 — prova: `npm run test:visual:docker -- --update-snapshots -g "comunicados-novo|professor-comunicado-novo" --workers=2` → 12 passaram
Testes do item: os acima, todos verdes. Regressão: não roda na construção (AGENTS.md).
Desvios: Professor é detectado por `units` vazio e sem `organization` (`classOnly`); com uma turma só em `targets.modalities` por unidade, Modalidade lista só as com turma (é o que `GET /announcements/targets` devolve). O mock devolve `students = recipients`.
Referências visuais: `frontend/visual/referencias/comunicados-novo-{1440,390}-{claro,escuro}.png`, `comunicados-novo-celular-{1440,390}-{claro,escuro}.png`, `professor-comunicado-novo-{1440,390}-{claro,escuro}.png` (12; destino virou cascata).
Não é do item: nada.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-07, estado 54672757fb907de4d80c92868e4dfeec4d2ff268

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `NewAnnouncementPage.test.tsx` (UNIT, MODALITY, CLASS e listas filtradas) |
| CA2 | PASSOU | teste "Issue 658 CA7, CA2" (ORGANIZATION, contagem da organização) |
| CA3 | PASSOU | testes de Administrador da cascata |
| CA4 | PASSOU | teste "CA4" do Professor |
| CA5 | PASSOU | opções só com o próprio nome nos testes |
| CA6 | PASSOU | teste "CA6" (frase, 1 aluno, Contando..., erro) |
| CA7 | PASSOU | `AnnouncementRecipientsIT` 4 testes verdes |
| CA8 | PASSOU (teste) / NÃO PASSOU (visual) | testes de URL verdes; mas as referências visuais de `comunicados-novo` (`?classId=`) saíram em branco (ver achado) |
| CA9 | NÃO PASSOU | referências visuais de 360/390 e 1440 de `comunicados-novo` e `comunicados-novo-celular` são página vazia |

Comandos: `npm run lint`, `typecheck`, `build` → ok; `npm test` → 302 arquivos, 3589 testes verdes; `npm run e2e -- comunicados` → 1 passou; `mvnw test` → 190 verdes; ITs `AnnouncementRecipientsIT,AnnouncementSendJobIT` → 6 verdes; visual `-g "comunicados-novo|professor-comunicado-novo"` → 12 passaram (contra as referências em branco, portanto sem valor para esses 8 casos).
Achados:
- obrigatório, código, `frontend/visual/referencias/comunicados-novo-*.png` e `comunicados-novo-celular-*.png` (8 PNGs) — esperado: o formulário Novo comunicado com a cascata e a frase; observado: imagens de uma cor só (6 KB, antes 120 KB), a página renderizou vazia (provável erro de execução); evidência: abertas as imagens 1440 claro e 390 escuro do celular, totalmente em branco; causa provável: o override de `POST /announcements/preview` em `frontend/visual/telas.visual.ts` (linha ~379) não traz `students`, e o `targets` do canvas (unidade Tijuca com modalidade só da Muay Thai; turma `jiu` sem modalidade em `targets.modalities`) pode quebrar a cascata aberta por `?classId=`; corrigir: achar o erro no console ao abrir `/comunicados/novo?classId=...c91`, ajustar o código ou o override do visual (acrescentar `students`), regerar as 8 referências e conferir uma a uma que mostram a cascata.
- sugestão, código, `AnnouncementTargetPicker.tsx` — a frase do Professor sai "Vai para N alunos da turma X", sem o "turma <turma>, <unidade>" do R4; aceitável (Professor não tem unidade), só registrar.
- sugestão, código, `NewAnnouncementPage.tsx` — sobrou linha em branco dupla onde saiu `initialTarget`.
Instáveis: nenhum.

## Construção (correção)

### Correção da rodada 1
- Referências em branco de `comunicados-novo` e `comunicados-novo-celular` (causa: `produto`/teste visual) — o override do caso em `frontend/visual/telas.visual.ts` não trazia `students` na prévia nem a modalidade Jiu-Jitsu em `targets.modalities`; acrescentados os dois — prova: `npm run test:visual:docker -- --update-snapshots -g "comunicados-novo|professor-comunicado-novo" --workers=2` → 12 passaram; abertas `comunicados-novo-1440-claro.png` e `comunicados-novo-celular-390-escuro.png`: mostram Unidade, Modalidade, Turma e a frase "Vai para N alunos de ..." (PNGs de 35 a 120 KB, não mais vazios). `npm run typecheck` e eslint do arquivo → sem erro.
- Sugestões (frase do Professor, linha em branco dupla): não aplicadas, opcionais.
Referências visuais: as mesmas 12 de antes, regeradas.

### Rodada 2 — OK — 2026-12-07, estado 8e7600f25feb8c8a35416aa45beb0b3b49a2517c

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7 | PASSOU (mantido da rodada 1) | `npm test` 302 arquivos, 3589 testes verdes; `mvnw test` 190 verdes; `AnnouncementRecipientsIT` 4 e `AnnouncementSendJobIT` 2 verdes |
| CA8 | PASSOU | testes de URL verdes; referência `comunicados-novo-1440-claro.png` mostra Unidade, Modalidade, Turma e a frase |
| CA9 | PASSOU | referência `comunicados-novo-celular-390-escuro.png` mostra a mesma cascata e a frase; axe nos testes; visual 12 casos passaram contra as referências regeradas (não mais em branco, 35 a 120 KB) |

Comandos: `npm run lint`, `typecheck`, `build` → ok; `npm test` → verde; `npm run e2e -- comunicados` → 1 passou; `test:visual:docker -g "comunicados-novo|professor-comunicado-novo" --workers=2` → 12 passaram; `mvnw test` → 190 verdes; ITs → 6 verdes.
Achados: o achado obrigatório da rodada 1 (referências em branco) foi corrigido: `telas.visual.ts` ganhou `students` e a modalidade Jiu-Jitsu. Sugestões da rodada 1 mantidas, opcionais.
Instáveis: nenhum.

## Entrega

- O que muda: a cascata Unidade › Modalidade › Turma no "Novo comunicado" (computador e celular, Administrador e Professor), com a frase de quem recebe logo abaixo (RF-COM-02); o destino vira `UNIT:<id>`, `MODALITY:<m>:<unidade>`, `CLASS:<id>` ou `ORGANIZATION`, com o resumo de quantos alunos recebem (RN-COM-01); a URL com `?classId=` preenche a cascata; a #735 (textos e acessibilidade da tela) fica coberta pelo R7.
- Verificação: rodada 2 `OK` (estado `8e7600f25feb8c8a35416aa45beb0b3b49a2517c`). `npm run lint`, `typecheck`, `build`, `npm test` (302 arquivos, 3589 testes), `npm run e2e -- comunicados`, `mvnw test` (190) e os ITs `AnnouncementRecipientsIT` e `AnnouncementSendJobIT` verdes; visual das 12 telas `comunicados-novo` e `professor-comunicado-novo` passou contra as referências regeradas.
- Decisões: o Professor vê só Turma (a lista de unidades vem vazia), então a frase dele não traz unidade; registrado como aceito, sugestão opcional não aplicada.
- Referências visuais regeradas (com motivo: a tela ganhou a cascata; as anteriores de `comunicados-novo` estavam em branco): 8 PNGs de `comunicados-novo-*` e 4 de `professor-comunicado-novo-*`.
- Limitações: nenhuma conhecida além das sugestões opcionais da verificação.
- Fecha: #791 e #735.
