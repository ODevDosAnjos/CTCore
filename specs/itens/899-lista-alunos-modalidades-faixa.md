# 899 — Lista de Alunos: coluna Modalidades e Faixa e menos colunas no padrão

Origem: issue #899 (Sprint 11.6 · Telas, item P12; módulo: alunos), RF-ALU-01 (já reescrito em `docs/especificacao/08-alunos-e-responsaveis.md`), RNF-58, regras R1, R2, R3 e R8 de `docs/design/README.md`, decisão 10 do retorno de uso (D2 da #892), modelo `ModeloListaAlunos.dc.html` (histórico). Branch: `item/899-lista-alunos-modalidades-faixa`.
Tempos: especificar 9 · construir 110 (última sessão: conferência e visual) · verificar 104 (regressão 99, com outras worktrees rodando testes na mesma máquina) · entregar 6

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Deixar a lista de Alunos da gestão (Coordenador e Administrador) como o modelo aprovado: uma coluna **"Modalidades e Faixa"**, com uma linha curta por modalidade (ponto de cor, nome e faixa do aluno nela), até duas e depois "+N"; sem a linha abaixo do nome que repete Idade e Unidade; Unidade só com "Todas as unidades"; e só as colunas essenciais ligadas no padrão (hoje vêm as 8). A turma sai da lista padrão e vira coluna opcional.

Para a faixa aparecer, a lista precisa dela: hoje o servidor devolve `level: null` em toda modalidade da linha (valor fixo, "até a graduação", D13 da #105/#106), embora a graduação já exista (#105, #106, #107, #108). O item passa a devolver a faixa atual do aluno em cada modalidade.

Fora do item: o filtro por nível (`levelId`, que no servidor ainda devolve vazio, `Students.java:193`; tem outra causa e não está nas "Pronto quando"); colunas de outras listas; a ficha do aluno; a lista do Professor (`StudentSimpleList`); o cartão de modalidade do portal.

## 2. Requisitos

- R1: a lista padrão tem as colunas Aluno, **Modalidades e Faixa**, Situação, Financeiro e Idade (Idade centralizada, R8). Turma, Unidade, Faixa Etária e Cadastrado em são opcionais, em "Colunas", e saem desligadas no padrão (Unidade liga sozinha em "Todas as unidades", D3). A coluna "Graduação" e a antiga "Modalidades e Turmas" deixam de existir. (D3, D4)
- R2: a coluna "Modalidades e Faixa" mostra uma linha por modalidade ativa do aluno: ponto de cor da modalidade, nome e faixa (faixa desenhada com as cores dela, nome do nível e "N grau(s)" quando N > 0). Modalidade sem graduação mostra "Sem graduação". Aluno sem modalidade ativa mostra "—". (D1, D6)
- R3: com até 2 modalidades, todas aparecem; com 3 ou mais aparecem as 2 primeiras e uma linha "+N modalidade(s)" com N = total - 2 ("+1" com 3). (D2)
- R4: a linha abaixo do nome (idade e unidade) sai da tabela: o nome fica só com foto e selos (R2 das regras de tela). No celular (cartão), idade fica e a unidade só aparece em "Todas as unidades". (D5)
- R5 (RNF-58): a coluna Unidade só existe em "Todas as unidades" (Coordenador): com uma unidade escolhida ela não aparece na tabela nem em "Colunas".
- R6: o servidor devolve, em cada modalidade da linha (`StudentRowModality.level`), a faixa atual: nível, cores principal e secundária e grau, tirada da graduação mais recente não corrigida do aluno naquela modalidade; `level` fica nulo sem graduação ou com a graduação desligada na modalidade da organização. Mesma regra de alcance e de isolamento da lista (nenhuma rota nova). (D1)
- R7: a escolha de colunas guardada no navegador continua por conta; escolha antiga com colunas que não existem mais ("Graduação") é lida sem elas, sem erro. (D3)

## 3. Critérios de aceite

- CA1 (R2, R3): dado um aluno com 1 modalidade, a coluna mostra 1 linha com ponto, nome e faixa; com 2, duas linhas e nenhum "+N"; com 3, duas linhas e "+1 modalidade" (teste de componente com 1, 2 e 3).
- CA2 (R2): dado "Jiu-Jitsu, Azul, 2 graus", a linha mostra a faixa com as cores do nível e o texto "Azul · 2 graus"; com grau 0, só "Azul"; com `level` nulo, "Sem graduação"; sem modalidade, "—".
- CA3 (R4): dado a lista com dados, quando se olha a linha do aluno, então abaixo do nome não há texto de idade nem de unidade, só os selos; no celular o cartão mostra a idade e não mostra a unidade com uma unidade escolhida.
- CA4 (R5): dado uma unidade escolhida, quando a lista abre, então não há coluna Unidade e "Colunas" não oferece Unidade; dado "Todas as unidades", a coluna Unidade existe, vem ligada e o nome da unidade aparece em cada linha.
- CA5 (R1, R7): dado um navegador sem escolha guardada, quando a lista abre, então as colunas são Aluno, Modalidades e Faixa, Situação, Financeiro e Idade (e Unidade em "Todas as unidades"), e "Colunas" liga Turma, Faixa Etária e Cadastrado em; dado uma escolha guardada com "graduation", então a lista abre sem erro e sem essa coluna.
- CA6 (R1): dado a coluna Turma ligada, quando se olha a linha, então ela mostra a turma principal de cada modalidade, uma por linha.
- CA7 (R6): dado um aluno com duas graduações na mesma modalidade, a mais recente não corrigida aparece em `level`; a corrigida é ignorada; aluno sem graduação e modalidade com graduação desligada trazem `level: null`; o `level` traz id, nome, `color`, `secondaryColor` e `degree`.
- CA8 (R6): dado a lista por um Administrador de outra unidade ou por outra organização, a faixa de um aluno fora do alcance não aparece (a lista já não o devolve; o teste de isolamento da lista continua verde e cobre o novo campo).
- CA9 (todos): a tela mantém os quatro estados, 360 px sem rolagem lateral, axe limpo nos dois temas, texto no pt-BR, e segue o padrão de rotas e telas (e2e da lista dentro da moldura).
- CA10: as referências visuais das telas que mostram a lista de Alunos são regeradas e o teste visual das telas do item passa sem `--update-snapshots`.

## 4. Plano técnico

- Dados: não muda (nenhuma migração; `student_graduation`, `graduation_level` e `organization_modality.graduation_enabled` já existem).
- API / back-end:
  - `backend/src/main/java/br/com/ctcore/student/Students.java` (visto): o `record RowModality` (linha 69) troca o último campo `Enrollments.Named level` por um novo `record Belt(UUID id, String name, String color, String secondaryColor, int degree)`; a consulta de modalidades da linha (linhas 277-286) ganha um `left join lateral` com a graduação mais recente não corrigida, no mesmo molde de `TrainingClasses.students` (`TrainingClasses.java:246-251`: `order by achieved_on desc nulls last, created_at desc limit 1`) e com o critério de `StudentGraduations` (`join organization_modality om ... and om.graduation_enabled`), todos com `organization_id = :org`. Atualizar o comentário do record (linha 68) e `new RowModality(... null)` (linha 285). Manter o `and false` do filtro `levelId` (fora do item).
  - `docs/openapi.yaml`, `StudentRowModality.level` (linha 8834): objeto anulável com `id`, `name`, `color`, `secondaryColor` (anulável) e `degree` (inteiro); descrição "Faixa atual do aluno na modalidade; nulo sem graduação ou com a graduação desligada". Teste de contrato: `OpenApiContractTest,ContractRoutesTest`.
  - Auditoria: não se aplica (só leitura). Segurança: não muda o alcance (RLS e filtro de organização/unidade já estão na consulta); sem PII nova (faixa não é dado pessoal sensível, e já é exibida na turma e na ficha).
- Front-end:
  - `frontend/src/features/students/types.ts` (visto): `StudentRowModality.level` passa a `{ id; name; color; secondaryColor: string | null; degree: number } | null`.
  - `frontend/src/features/students/ModalitiesBelt.tsx` (a criar): célula da coluna; recebe `modalities`, mostra no máximo 2 com `ModalityDot` + `GraduationBelt` (`components/ui/graduation-belt.tsx`, visto) + texto da faixa, e "+N modalidade(s)"; "—" e "Sem graduação" como no R2. Só usa os componentes base e classes de texto que o `baseComponentClasses.test.ts` aceita.
  - `frontend/src/features/students/useStudentColumns.ts` (visto): `OPTIONAL_COLUMNS` vira `["modalities","class","status","financial","age","unit","ageRange","createdAt"]` (sai `graduation`, entra `class`); `DEFAULT_COLUMNS = ["modalities","status","financial","age"]`; o hook recebe `allUnits` e devolve `visible` = escolha guardada (filtrada pelas colunas que existem) ou o padrão (com `unit` quando `allUnits`); a escolha guardada passa a ser lida como `saved | null` no estado, para o padrão acompanhar a troca de unidade sem remontar.
  - `frontend/src/features/students/StudentsPage.tsx` (visto): `allColumns` ganha `class` e troca `modalities` por `ModalitiesBelt`; some `graduation`; o `PersonRow` perde `secondary`; o menu "Colunas" lista só as colunas que funcionam (sem `unit` fora de "Todas as unidades"); o cartão do celular (`studentCard`) mostra idade e, só em "Todas as unidades", a unidade.
  - `frontend/src/mocks/handlers.ts` (visto, `studentRowOf`, linha 2560): `level` sai de `gradTimeline` (linha 811): primeira graduação não corrigida da modalidade, ou nulo (mesma regra do servidor, inclusive graduação desligada em `graduations`); alguns dados de graduação já existem nos `gradSeeds`, então o caso visual ganha faixas sem dado novo; se faltar variedade (3 modalidades, uma sem graduação) acrescentar no cenário `frontend/src/mocks/cenarios/alunos.ts`.
  - Textos `frontend/src/i18n/pt-BR.json`, `students`: `columns.modalities` = "Modalidades e Faixa", `columns.class` = "Turma", sai `columns.graduation`; novas `belt`/`students.modalitiesMore_one|other` ("+{{count}} modalidade(s)"), `students.noGraduation` ("Sem graduação"), `students.beltText` ("{{name}} · {{count}} grau(s)"); sai `students.rowSecondary` se nada mais o usa (grep: só `StudentsPage.tsx` usa; confirmar na construção). `format.empty` já existe.
  - Vitrine/design: não muda (nenhuma peça base nova; `GraduationBelt` já está na vitrine).
- Testes: `StudentsPage.test.tsx` (visto; atualizar o que olhava a coluna antiga, a linha abaixo do nome e `level: null`), novo `ModalitiesBelt.test.tsx`, `useStudentColumns` (novo teste curto), `mocks/students.msw.test.ts` (nível na lista), `StudentListEnrollmentIT.java` (visto, linhas 85-96: hoje afirma `level` nulo), `e2e/alunos.spec.ts` (visto o nome; confere a coluna e a ausência da linha repetida). Relógio: nenhum teste novo lê a data da máquina.
- Visual (`frontend/visual/casos.ts`, visto): as referências de `alunos`, `alunos-filtros` e dos casos que mostram `/alunos` por trás (`moldura-*` com `rota: "/alunos"`, `notificacoes`) mudam porque a lista muda; regerar só as que o teste visual reprovar e cuja diferença seja a lista (exceção 1 do "Escopo das telas", conferir a imagem de diferença de cada uma); nenhuma outra tela.
- Telas que este item pode mudar: Pessoas › Alunos (lista da gestão, 1440 px e celular) e as capturas de outras telas que só a mostram ao fundo (`moldura-*` em `/alunos`, `notificacoes`). Nenhuma outra tela muda; mudança de imagem em qualquer outra é defeito do item.
- Reuso: `GraduationBelt`, `ModalityDot`, `PersonRow`, `useSelectedUnit`, o padrão da faixa de `TrainingClasses.students`.
- Riscos: (1) mudar `StudentRowModality.level` quebra quem lê `level` como `Named`: `grep "\.level" frontend/src/features/students` e `backend` na construção (hoje só o teste lê); (2) o `left join lateral` por aluno na página (até 25 linhas) é leve; (3) o item é `módulo: alunos`; não mexe em componente base.

## 5. Tarefas

- [x] T1: servidor: `Students.java` devolve a faixa atual em `RowModality.level` (record `Belt`) e `docs/openapi.yaml` descreve o objeto; `StudentListEnrollmentIT` passa a cobrir: sem graduação (nulo), duas graduações (a mais recente), correção ignorada, graduação desligada (nulo), cores e grau, e o isolamento da lista continua verde — cobre CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentListEnrollmentIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: tipos e MSW: `types.ts` e `studentRowOf` em `handlers.ts` devolvem `level` com cores e grau, no mesmo molde do servidor; cenário com 3 modalidades, uma sem graduação, se faltar — cobre CA7 (lado MSW) — prova (de dentro de `frontend/`): `npx vitest run src/mocks/students.msw.test.ts src/mocks/cenarios-alunos.msw.test.ts`
- [x] T3: colunas: `useStudentColumns` com o padrão, `class` no lugar de `graduation`, `unit` só em "Todas as unidades" e leitura segura da escolha antiga — cobre CA4, CA5 (R1, R5, R7) — prova: `npx vitest run src/features/students/useStudentColumns.test.ts`
- [x] T4: célula `ModalitiesBelt` e textos pt-BR, com teste de 1, 2 e 3 modalidades ("+1"), faixa com grau, grau 0, "Sem graduação" e "—" — cobre CA1, CA2 — prova: `npx vitest run src/features/students/ModalitiesBelt.test.tsx`
- [x] T5: `StudentsPage`: coluna nova e coluna Turma, sem linha abaixo do nome, menu "Colunas" sem Unidade fora de "Todas as unidades", cartão do celular; testes da página ajustados (Unidade só em "Todas as unidades"; sem a linha repetida; coluna padrão; Turma opcional; quatro estados) — cobre CA3, CA4, CA5, CA6, CA9 — prova: `npx vitest related src/features/students/StudentsPage.tsx --run` e `npm run lint && npm run typecheck`
- [x] T6: e2e `frontend/e2e/alunos.spec.ts`: a lista abre dentro da moldura, mostra "Modalidades e Faixa" e não repete idade e unidade abaixo do nome (a 1440 px e a 360 px sem rolagem lateral) — cobre CA9 — prova: `npm run e2e:full -- e2e/alunos.spec.ts` (o script `e2e` filtra `@critical`)
- [x] T7: visual: rodar `npm run test:visual:docker -- -g "alunos|moldura|notificacoes" --workers=2` sem `--update-snapshots`, conferir a imagem de diferença de cada caso que falhar (só a lista de Alunos pode ter mudado) e regerar só esses com `--update-snapshots -g "<caso>"`; listar os regerados no arquivo do item para o PR; rodar de novo sem `--update-snapshots` — cobre CA10 — prova: o mesmo comando, sem `--update-snapshots`, passa

## 6. Decisões

- D1: a faixa vem pelo campo que já existe, `StudentRowModality.level`, que passa de `{id, name}` sempre nulo para `{id, name, color, secondaryColor, degree}` (nulo sem graduação), em vez de campo novo ao lado. Motivo: é o lugar que o contrato já reservava ("nulo até a graduação", D13 da #105/#106) e só o teste lê hoje. Alternativas: campo `belt` novo (duplica o `level`); buscar a faixa de cada aluno numa rota à parte (uma chamada por linha).
- D2: o excesso é "+N modalidade(s)", como o modelo aprovado ("+1 modalidade"), e não só "+N" (a issue diz "+N"; o texto com a palavra contém o "+1" pedido e se entende sem ajuda). Alternativa: "+N" puro.
- D3 (muda o comportamento): colunas ligadas no padrão: Aluno, Modalidades e Faixa, Situação, Financeiro e Idade (as do modelo aprovado), mais Unidade em "Todas as unidades" (RNF-58: o nome da unidade aparece em cada item). Ficam desligadas, em "Colunas": Turma, Faixa Etária e Cadastrado em. Quem já escolheu colunas mantém a escolha (menos "Graduação", que some). Motivo: a issue pede "menos colunas opcionais ligadas no padrão" e o RF-ALU-01 já descreve este conjunto. Alternativa: manter Faixa Etária ligada.
- D4 (muda o comportamento): a antiga coluna "Modalidades e Turmas" e a "Graduação" se fundem em "Modalidades e Faixa"; a turma vira a coluna opcional "Turma" (a issue aceita "na ficha ou como coluna opcional", e o RF-ALU-01 diz coluna própria em "Colunas"). A ficha já mostra a turma, então nada se perde. Alternativa: tirar a turma da lista de vez.
- D5: o cartão do celular (abaixo de 640 px) não tem colunas; para seguir o R2 e o RNF-58 ele mostra a idade e só mostra a unidade em "Todas as unidades". Alternativa: deixar o cartão como está (repete a unidade que o seletor já mostra).
- D6: "Sem graduação" vale tanto para quem não foi graduado quanto para a modalidade com graduação desligada (o servidor devolve nulo nos dois casos, como já faz a linha do tempo da ficha). Alternativa: texto diferente para graduação desligada (exigiria mais um campo).
- D7: o filtro por nível (`levelId`) continua como está (devolve vazio); mexer nele não está na issue e muda a regra do filtro. Sugestão de item novo no resumo.
- Suposição: o ponto de cor e a faixa seguem o `ModalityDot` e o `GraduationBelt` como estão (cor do ponto estável pelo nome), sem ajustar tamanho ao modelo do canvas; o padrão do sistema é a vitrine (RNF-60). Se a faixa de 44x10 ficar apertada a 360 px na coluna, a construção a reduz pela própria coluna, sem criar peça nova.
- Suposição: `graduation_enabled` por organização e modalidade é a mesma chave que a linha do tempo da ficha usa; se a lista precisar de outra regra para modalidade desligada, o resultado é só o texto "Sem graduação".

## Construção

- T1 — arquivos: `backend/.../student/Students.java` (record `Belt`, `RowModality.level` como `Belt`, `left join lateral` com a graduação mais recente não corrigida e `graduation_enabled`), `docs/openapi.yaml` (`StudentRowModality.level`), `StudentListEnrollmentIT.java` (novo `currentBelt`: sem graduação, duas graduações, correção ignorada, graduação desligada, cores e grau; limpeza de `student_graduation` e `graduation_level`) — prova: `mvnw verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentListEnrollmentIT -Djacoco.skip=true` → 4 testes, 0 falhas; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, 0 falhas. O isolamento da lista não mudou (a consulta de modalidades já filtra por `organization_id` e só roda sobre as linhas que a lista devolve).
- T2 — arquivos: `frontend/src/features/students/types.ts`, `frontend/src/mocks/handlers.ts` (`rowBelt`: `currentGraduation` ou a faixa do cenário; nula com graduação desligada), `frontend/src/mocks/cenarios/alunos.ts` (`belts` para 5 alunos do cenário), `students.msw.test.ts`, `cenarios-alunos.msw.test.ts` — prova: `npx vitest run src/mocks/students.msw.test.ts src/mocks/cenarios-alunos.msw.test.ts` → 26 passaram.
- T3 — arquivos: `frontend/src/features/students/useStudentColumns.ts`, `useStudentColumns.test.ts` (novo) — prova: `npx vitest run src/features/students/useStudentColumns.test.ts` → 3 passaram.
- T4 — arquivos: `frontend/src/features/students/ModalitiesBelt.tsx` e `ModalitiesBelt.test.tsx` (novos), `frontend/src/i18n/pt-BR.json` (`columns.modalities`, `columns.class`, `beltText`, `noGraduation`, `modalitiesMore`; saem `columns.graduation`, `rowSecondary`, `classLevel`) — prova: `npx vitest run src/features/students/ModalitiesBelt.test.tsx` → 3 passaram.
- T5 — arquivos: `frontend/src/features/students/StudentsPage.tsx` (coluna `ModalitiesBelt`, coluna `class`, sem `secondary` no nome, menu "Colunas" sem Unidade fora de "Todas as unidades", cartão do celular com idade e unidade só em "Todas as unidades"), `StudentsPage.test.tsx` — prova: `npx vitest related src/features/students/StudentsPage.tsx --run` (97 arquivos, 1695 testes; no 1º rodar 5 testes antigos da página falhavam e foram ajustados) e depois `npx vitest run src/features/students/StudentsPage.test.tsx` → 36 passaram; `npm run lint` e `npm run typecheck` → limpos; `src/test` (64), `telasCanvas419..423` e `tokens` (328) → passaram.
- T6 — arquivos: `frontend/e2e/alunos.spec.ts` (novo teste "Alunos mostram Modalidades e Faixa sem repetir idade e unidade abaixo do nome": moldura, cabeçalho, sem "anos · " na linha, 360 px sem rolagem lateral) — prova: `npm run e2e:full -- e2e/alunos.spec.ts` → 12 passaram.
- T7 — arquivos: 28 referências em `frontend/visual/referencias` — prova: `npm run test:visual:docker -- -g "alunos|moldura|notificacoes" --workers=2` sem `--update-snapshots` → 87 casos, todos passaram, mas não numa execução só: com containers visuais de outros agentes rodando ao mesmo tempo, parte dos casos estourou o tempo (`[data-vitrine]` em 5 s ou o teste em 30 s, sem diferença de imagem) e foi rodada de novo só nesses casos (52 + 27 + 5 + 3), o último lote com os 3 restantes em 40 s.
Referências visuais: `alunos-1440-{claro,escuro}`, `alunos-filtros-1440-{claro,escuro}`, `notificacoes-1440-{claro,escuro}`, `moldura-{coordenacao,recolhido,painel-grupo,menu-avatar,celular-menu,celular-unidade,unidade-lista,sino-dois-digitos,sino-99-mais}-1440-{claro,escuro}` e `moldura-administrador-{1440,390}-{claro,escuro}`. Motivo: a lista de Alunos (no 390 do Administrador, a unidade sai do cartão, D5).
Testes do item: `npx vitest run src/features/students src/mocks/students.msw.test.ts src/mocks/cenarios-alunos.msw.test.ts src/test` → 421 de 422; o que falhou (`StepStudent.test.tsx`, CA4 do item 659, fora do diff) passou rodando sozinho (15 de 15), tratado como instável por carga. `npm run lint` e `npm run typecheck` → limpos. `StudentListEnrollmentIT` → passou.
Arquivos contáveis: 16.
Desvios: os do T7 (execução em lotes).

## Verificação

### Rodada 1 — OK — af952c60fb02105fdd7bfcc2b2a0780a28e46154

Base: `9fbba185` (origin/dev, já trazida para a branch). A árvore inclui as 28 referências visuais ainda sem commit.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ModalitiesBelt.test.tsx` (1, 2, 3 e 4 modalidades, "+1 modalidade"), na suíte verde |
| CA2 | PASSOU | mesmo teste (cores, "Azul · 2 graus", grau 0, "Sem graduação", "—"); imagem `alunos-1440-claro` conferida |
| CA3 | PASSOU | `StudentsPage.test.tsx` (CA9 e CA3 do celular), e2e "Alunos mostram Modalidades e Faixa..."; imagem `moldura-administrador-390-claro` sem unidade no cartão |
| CA4 | PASSOU | `StudentsPage.test.tsx` (RNF-58: sem coluna e sem opção "Unidade" com unidade escolhida; ligada em Todas as unidades) |
| CA5 | PASSOU | `useStudentColumns.test.ts` e `StudentsPage.test.tsx` (padrão, "Colunas" e escolha antiga com "graduation") |
| CA6 | PASSOU | `StudentsPage.test.tsx` CA27 (turma de cada modalidade na coluna Turma) |
| CA7 | PASSOU | `StudentListEnrollmentIT` 4/4, com `currentBelt` (ver sugestão S1 sobre datas iguais) |
| CA8 | PASSOU | `StudentListEnrollmentIT` 4/4 (alcance do Administrador e outra organização); a consulta da faixa filtra `organization_id` e só roda sobre os alunos devolvidos; nenhuma rota nova |
| CA9 | PASSOU | axe a 360 px nos dois temas e quatro estados em `StudentsPage.test.tsx`; `e2e:full -- e2e/alunos.spec.ts` 12/12 (moldura, 360 px); textos no pt-BR (`lint` limpo) |
| CA10 | PASSOU | `test:visual:docker -- -g "alunos\|moldura\|notificacoes" --workers=2`, sem `--update-snapshots`: 87 passaram, numa execução só |

Regras gerais de tela: R1 (turma em coluna própria; modalidade e faixa juntas por pedido da issue e do RF-ALU-01), R2, R3 (barra inalterada), R8 (Idade no centro), R9, R10 (sai a coluna "Graduação" vazia) e R15 (erro inalterado) conferidas; R4 a R7 e R11 a R14 não se aplicam. Rotas e telas: nenhuma rota mudou; `src/test` verde na suíte e o e2e abre a tela dentro da moldura.

Comandos:

- `npm run lint && npm run typecheck && npm run build` → ok.
- `npm test`: não terminou em 20 min nas duas tentativas (máquina carregada por testes de outras worktrees); os processos próprios foram encerrados. A mesma suíte foi então rodada inteira em 5 partes (`npx vitest run --shard=i/5`): 393 arquivos, 4540 testes, 4539 passaram. A parte 5 passou na segunda vez (na primeira estourou o limite de 295 s que a própria verificação pôs).
  - Falha: `PortalStates.test.tsx` "/conta?aba=meus-dados > sem permissão no 403" (fora do diff); o arquivo sozinho passou (31/31). Instável por carga.
- `./backend/mvnw -f backend/pom.xml test` → exit 0 (inclui os testes de contrato).
- `verify ... -Dit.test=StudentListEnrollmentIT` → 4 testes, 0 falhas.
- `npm run e2e -- e2e/alunos.spec.ts` (`@critical`) → 4 passaram, 1 falhou ("combina faixas etárias no endereço": o segundo clique não entrou no endereço em 5 s); `npm run e2e:full -- e2e/alunos.spec.ts` em seguida → 12/12, o mesmo caso incluído. Instável.
- Visual: `alunos-*`, `moldura-*` com `/alunos` e `notificacoes-*` → passaram (87/87). Imagens conferidas: só a lista de Alunos mudou.

Achados obrigatórios: nenhum.

Sugestões:

- S1 (código): `Students.java`, consulta da faixa: a ordem é `achieved_on desc nulls last, created_at desc`, mas a ficha e o registro (`GraduationRegistration.current`) usam `achieved_on desc nulls last, origin, created_at desc, id desc`. Só diferem com duas graduações na mesma data, uma delas a de origem gravada depois (ex.: origem corrigida no mesmo dia de uma promoção). Acrescentar `sg.origin,` e `, sg.id desc` iguala as duas; `TrainingClasses.students` já tem a mesma diferença, anterior ao item.
- S2 (código): nomes de teste desatualizados ("nível nulo" no CA27 de `StudentListEnrollmentIT`; "abre com todas as colunas" no CA8 sem armazenamento de `StudentsPage.test.tsx`).

## Entrega

Closes #899

A lista de Alunos ganha a coluna "Modalidades e Faixa" (uma linha por modalidade, até duas e depois "+N modalidade(s)"), sem idade e unidade repetidas abaixo do nome, com menos colunas ligadas no padrão; a turma vira coluna opcional e a unidade só aparece em "Todas as unidades". O servidor passa a devolver a faixa atual em `StudentRowModality.level` (contrato atualizado).

Verificação (rodada 1, OK): `lint`, `typecheck`, `build`, testes do front em 5 partes (4539 de 4540; a falha, em `PortalStates`, passou sozinha), testes do back-end, `StudentListEnrollmentIT` 4/4, `e2e:full` de Alunos 12/12 e visual das telas do item 87/87.

Decisões do agente: D1 a D7 (seção 6). Referências visuais regeradas: 28 (`alunos*`, `notificacoes` e `moldura-*` com a lista de Alunos ao fundo), só pela mudança da lista.

Limitações: o filtro por nível continua devolvendo vazio (fora do item); a faixa na lista e a da ficha podem diferir com duas graduações na mesma data (sugestão S1).
