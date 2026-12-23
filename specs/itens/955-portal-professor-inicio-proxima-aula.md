# 955 — Portal do professor: Início com a próxima aula, a semana e sem cartões vazios

Origem: issue #955 (módulo: portal), RF-INI-03 (`docs/especificacao/15-inicio-atencao-e-busca.md`), RN-PRO-04 e RN-PRO-06, regras R1 a R15 de `docs/design/README.md`. Branch: `item/955-portal-professor-inicio-proxima-aula`.

Tempos: especificar 2 · construir 39

## 1. Objetivo

O Início do Professor passa a mostrar primeiro a próxima aula dele (com os alunos e "Abrir a Aula"), depois as demais aulas dos próximos 7 dias e, só quando houver, os aniversariantes do dia, sem cartão vazio nem texto técnico.

Fora do escopo: Início do aluno, do responsável, do Coordenador e do Administrador (#923, #924); painel da aula; experimentais do dia (#159) e "Precisa de atenção" do Professor; aviso de bloqueado; menu do professor (já resolvido pela #904).

## 2. Requisitos

- R1: O Início mantém o cabeçalho "Olá, <nome>" com a data embaixo, e a ordem é: "Sua Próxima Aula", "Sua Semana", aniversariantes.
- R2: "Sua Próxima Aula" é a primeira aula não cancelada e ainda não terminada dele, de hoje ou futura, no fuso da unidade, com dia, hora, turma sem dias e horário no nome, unidade, quantos alunos e a lista deles com a faixa. Sem aula futura, o cartão não aparece. (D1, D2)
- R3: "Abrir a Aula" é a ação principal do cartão; aparece só quando o servidor permite abrir (RN-PRO-06).
- R4: A lista de alunos mostra até 5 e "Ver os N" mostra o resto.
- R5: "Sua Semana" lista as demais aulas de hoje até daqui a 6 dias (dia, hora, turma), cada uma abrindo a aula. (D3, D4)
- R6: Sem aula nos próximos 7 dias, "Sua Semana" vira a linha "Nenhuma aula nos próximos 7 dias". (D3)
- R7: Os aniversariantes do dia aparecem numa linha, só quando houver alguém.
- R8: Sem a permissão de ver a ficha, o nome do aluno não é link e não há texto sobre isso.
- R9: Aluno sem graduação registrada mostra "Sem graduação" no lugar da faixa. (D5)
- R10: A rota entrega só as aulas do próprio Professor, na própria organização; os demais perfis recebem 403 (RN-PRO-04).
- R11: A tela tem os quatro estados, funciona a partir de 360 px e passa no axe nos dois temas.

## 3. Critérios de aceite

- CA1 (R1, R2): com aula hoje ainda não terminada (relógio fixo), o cartão mostra "Hoje", a hora, a turma sem o trecho de dias e horário, a unidade, "N alunos" e os nomes com faixa.
- CA2 (R2): com a próxima só amanhã, o cartão mostra "Amanhã"; com a aula de hoje já terminada ou cancelada, ela não é a destacada.
- CA3 (R2, R6): com a próxima só daqui a 7 dias ou mais, o cartão mostra o dia da semana com a data, e "Sua Semana" é a linha "Nenhuma aula nos próximos 7 dias".
- CA4 (R2, R6): sem aula futura (ou Professor sem cadastro ligado à conta), não há cartão de próxima aula, só a linha; não aparece "Nenhuma aula hoje".
- CA5 (R3, R8): substituto em aula que não é de hoje não vê "Abrir a Aula", a linha da semana não é link e os nomes dos alunos não são link; o selo "Substituição" e "Você substitui X" continuam.
- CA6 (R4): com 7 alunos aparecem 5 e "Ver os 7" mostra os 7.
- CA7 (R5): a semana mostra as aulas em ordem de data e hora, sem repetir a destacada, com "Cancelada" na cancelada; cada linha com permissão leva a `/agenda/aulas/:id`; com mais de uma unidade, a linha diz a unidade.
- CA8 (R5): quando a única aula da semana é a destacada, "Sua Semana" não aparece.
- CA9 (R7): com aniversariantes, uma linha com os nomes e idades; sem eles (ou carregando, ou 403), nada; falha da chamada mostra o erro com "Tentar de Novo".
- CA10 (R8): com `STUDENT_RECORD`, o nome é link para a ficha (só onde há "Abrir a Aula"); sem a chave, é texto e a tela não contém "A ficha do aluno não abre sem a permissão.".
- CA11 (R9): aluno com `belt` nulo mostra "Sem graduação"; o painel da aula não muda.
- CA12 (R10): IT: aula de outro Professor e de outra organização fica fora de `next` e de `week`; Coordenador, Administrador, Aluno e Responsável 403; sem sessão 401.
- CA13 (R11): carregando, erro com "Tentar de Novo" e sem permissão no corpo da tela; sem rolagem lateral a 360 px; axe sem violação nos dois temas; a tela abre na moldura do portal.

## 4. Plano técnico

**Dados.** Não muda (sem migração). As aulas já são geradas 56 dias à frente (`agenda/LessonGenerator.DAYS`), o que basta para a próxima aula.

**Servidor** (`backend/src/main/java/br/com/ctcore/home/TeacherHome.java`):

- `View(Lesson next, List<WeekLesson> week, int unitCount)`. `Lesson` perde o campo `day`. `WeekLesson(id, date, startsAt, endsAt, cancelled, class, title, unit, modality, substitute, canOpen)`.
- `read`: a consulta troca o intervalo "hoje e amanhã" por `lesson_date >=` hoje da unidade (`Charges.today("u")`) e devolve dois indicadores: `upcoming` (`l.lesson_date + l.ends_at > cast(:now as timestamptz) at time zone u.timezone`) e `inWeek` (`lesson_date <= hoje + 6`). Mesma ordem de hoje. `next` = primeira linha `upcoming` e não cancelada; `week` = linhas `inWeek` sem a `next`.
- `students(...)` só para a turma da `next` (sai o laço por turma). `unitCount` = unidades distintas entre `next` e `week`.
- Critério de "minhas aulas", `canOpen`, `replaces` e a recusa de perfil não mudam. `HomeController` não muda.

**API.** `docs/openapi.yaml`: descrição e 200 de `/home/teacher`; `TeacherHome` = `next` (nullable), `week`, `unitCount`; `TeacherHomeLesson` sem `day`; novo `TeacherHomeWeekLesson`. MSW `frontend/src/mocks/handlers.ts` (`/home/teacher`) na mesma forma, com a mesma regra de `next` e `week`, e ao menos um aluno sem faixa entre os 5 primeiros da próxima aula; `frontend/src/mocks/teacher-home.msw.test.ts` acompanha.

**Interface.**

- `frontend/src/features/home/TeacherHomePage.tsx`: tipos novos; `LessonItem` vira o cartão "Sua Próxima Aula" (`Section`, `heading="h2"`, `Button` principal) e a lista "Sua Semana" (outra `Section`; cada linha é `Link` para `hrefOf("lesson")` quando `canOpen`, com alvo de 44 px). Dia: "Hoje", "Amanhã" ou "Sex, 13/11", por `relativeDay` (`@/lib/format`). Nome: `cardName` de `features/agenda/WeekBoard.tsx`; aula sem turma usa `title` e não tem alunos. A modalidade (`ModalityDot`) só aparece quando o nome não a traz (R2 das telas). Estados de carregando, erro e sem permissão como hoje; saem `EmptyState` e o parágrafo `students.simple.noRecord`. `recordHref` só com `canRecord && canOpen`.
- `frontend/src/features/students/StudentSimpleList.tsx` (`StudentSimpleRow`): propriedade `showNoBelt`, ligada só no Início, que mostra "Sem graduação" onde iria a faixa.
- `frontend/src/features/students/BirthdaysCard.tsx`: novo export `BirthdaysLine` (usa `useBirthdays`), que não renderiza nada carregando, vazio ou 403 e usa `ErrorState` com "Tentar de Novo" no erro. `BirthdaysCard` não muda (é do Administrador).
- `frontend/src/i18n/pt-BR.json`: chaves de `home.teacher` (próxima aula, semana, linha vazia, sem graduação, aniversariantes em linha); saem `today`/`tomorrow` como títulos se sem uso, `noLessonsToday`, `noLessonsTomorrow`, `empty`, `emptyText`.

**Especificação.** `docs/especificacao/15-inicio-atencao-e-busca.md`, RF-INI-03: próxima aula e próximos 7 dias no lugar de "hoje e amanhã"; aniversariantes numa linha. `docs/auditoria/decisoes-canvas.md`: decisão nova (próximo número livre) com o resumo de D1 a D5.

**Segurança.** Mesma rota e mesmo recorte; o CA12 prova o isolamento.

**Telas que este item pode mudar:** Início do Professor (`/`). Caso visual: `inicio-professor` (390 e 1440, claro e escuro). O painel da aula e os Inícios de gestão e portal não mudam.

**Riscos.** O MSW calcula a próxima aula pelo relógio do navegador: teste e e2e fixam o relógio. `StudentSimpleRow` é usada no painel da aula: sem `showNoBelt` nada muda lá.

## 5. Tarefas

Etapa 1: servidor, contrato e simulado.

- [x] T1: `TeacherHome.java` e `docs/openapi.yaml` com `next` e `week`; `TeacherHomeIT` atualizado, com hoje, amanhã, só na semana seguinte, aula terminada/cancelada e isolamento, com o `Clock` fixo (CA2, CA3, CA4, CA5, CA12). Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TeacherHomeIT -Djacoco.skip=true`
- [x] T2: MSW `/home/teacher` e `teacher-home.msw.test.ts` na forma nova (CA12). Prova, em `frontend/`: `npx vitest run src/mocks/teacher-home.msw.test.ts`

Etapa 2: tela.

- [x] T3: `TeacherHomePage.tsx`, `showNoBelt`, `BirthdaysLine` e i18n; `TeacherHomePage.test.tsx` reescrito com relógio fixo (CA1 a CA11, CA13). Prova, em `frontend/`: `npx vitest run src/features/home/TeacherHomePage.test.tsx src/features/students/StudentSimpleList.test.tsx`
- [x] T4: `frontend/e2e/inicio-professor.spec.ts`: moldura, próxima aula, semana, abrir a aula, 360 e 1440 sem rolagem lateral (CA1, CA7, CA13). Prova, em `frontend/`: `npm run e2e:full -- inicio-professor`
- [x] T5: RF-INI-03 e `decisoes-canvas.md` (exigência do fluxo da issue). Conferência: `git diff docs/`
- [x] T6: referências do caso `inicio-professor`, 390 e 1440, dois temas (CA13). Prova, em `frontend/`: `npm run test:visual:docker -- --update-snapshots -g "inicio-professor" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): a aula de hoje já terminada ou cancelada não é a "próxima". Motivo: o cartão é o que pede ação. Alternativa: a primeira de hoje mesmo encerrada.
- D2 (muda o comportamento): a próxima aula é buscada sem limite de 7 dias (vale o que a agenda já gerou, 56 dias). Motivo: a issue pede o caso "só na semana seguinte".
- D3 (muda o comportamento): "Sua Semana" não repete a destacada (R2 das telas, como na #907); se ela é a única da semana, a seção não aparece; a linha curta só quando não há aula nenhuma nos 7 dias (cancelada conta como aula). Alternativa: repetir a destacada na lista.
- D4 (muda o comportamento): aula que o servidor não deixa abrir (substituto fora do dia) aparece na semana sem ligação, e os alunos dela sem link para a ficha. Motivo: RN-PRO-06 e RNF-57.
- D5: "Sem graduação" entra só no Início; o painel da aula fica como está, por não estar nas telas da issue. Alternativa: mudar a linha nas duas telas.

Suposição: experimentais do dia, "Precisa de atenção" e aviso de bloqueado do RF-INI-03 continuam como estão (não existem na tela hoje e a issue não os pede).

## Construção

- T1: `backend/.../home/TeacherHome.java`, `TeacherHomeIT.java`, `docs/openapi.yaml`. Prova: `mvnw clean verify -Dtest=NaoExiste -Dit.test=TeacherHomeIT -Djacoco.skip=true` → passou, com a migração `V112__teacher_pay.sql` renomeada para `V113` só durante a execução e restaurada depois (ver "Não é do item").
- T2: `frontend/src/mocks/handlers.ts`, `teacher-home.msw.test.ts`. Prova: `npx vitest run src/mocks/teacher-home.msw.test.ts` → 4 de 4.
- T3: `TeacherHomePage.tsx` e teste, `StudentSimpleList.tsx`, `BirthdaysCard.tsx` e teste, `i18n/pt-BR.json`. Prova: `npx vitest run` dos testes da tela, do simulado, da lista simples e dos aniversariantes → 37 de 37.
- T4: `frontend/e2e/inicio-professor.spec.ts`. Prova: `npm run e2e:full -- inicio-professor` → 3 de 3.
- T5: `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-INI-03) e `docs/auditoria/decisoes-canvas.md` (decisão 80). Conferido por `git diff docs/`.
- T6: `npm run test:visual:docker -- --update-snapshots -g "inicio-professor" --workers=2` → 4 de 4; o print 390 claro foi conferido.

Testes do item: os de cima; `npm run lint` e `npm run typecheck` limpos; `npm run test:estrutura` → 957 de 957; `npx vitest related` da tela, da lista simples e dos aniversariantes → 1722 de 1722.

Referências visuais: `frontend/visual/referencias/inicio-professor-{390,1440}-{claro,escuro}.png`.

Desvios:
- `TeacherHomeWeekLesson` leva também `replaces`, para a linha da semana manter "Você substitui X" (CA5).
- `BirthdaysCard.test.tsx` (CA8) atualizado: o Professor vê a linha, não mais o cartão.
- O roster fixo do simulado ganhou um quinto aluno fictício, que sai "Sem graduação".

Não é do item: a `origin/dev` tem duas migrações `V112` (`V112__charge_created_notice.sql`, do #913, e `V112__teacher_pay.sql`, do #926). O Flyway não sobe: todo teste de integração falha na base, e o job de numeração deve reprovar. Precisa de issue `técnica`, `liberada` e `urgente` (regra 6 de "Autonomia"); não foi corrigido neste item. Depois da correção, trazer a `dev` para este branch antes do PR.
