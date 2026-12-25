# 879 — Teste instável: TeacherNewPage CA5 (trilha) falha na suíte completa do front-end

Origem: issue #879 (técnica, marco Manutenção · Dívida técnica, autor `ODevDosAnjos`). Branch: `item/879-teacher-new-page-ca5`.
Tempos: especificar 4 min · construir 27 min · verificar 21 min (regressão 18 min; 1 rodada) · entregar 4 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Estabilizar os casos "CA5" de `TeacherNewPage.test.tsx`, que falham sob carga (itens 100 e 104) e já falharam com o arquivo rodado sozinho (#920, `dev` 1b218feb), para o CI dos PRs não parar por eles.

Fora do escopo: código de produção e handlers MSW de `src/mocks`; outros testes; `asyncUtilTimeout`, `testTimeout`, `retry` e `maxWorkers`.

Causa (H1), reproduzida na especificação: os dois casos CA5 que partem de `?pagina=2` usam a lista vazia do `teacherKit` (`items: []`, `total: 0`). Quando a lista responde, a `QueryPage` vê página 2 sem linhas (`outOfRange`) e tira `pagina` do endereço, o que é o comportamento certo da tela. O teste passa ou falha conforme a resposta chega antes ou depois da asserção (ou do clique). Forçando uma espera antes: `expected '/professores?status=ACTIVE' to be '/professores?pagina=2&status=ACTIVE'` (trilha), e o mesmo com `/professores/novo?...` (link).

Segunda ocorrência relatada, `Unable to find role "button" and name "Cancelar"` (H2, não reproduzida): o caso da trilha espera o botão sem antes esperar o formulário, num só prazo que inclui a consulta das opções.

## 2. Requisitos

- R1: a causa da falha é demonstrada ao forçar o mecanismo, com a primeira linha do erro registrada (D1).
- R2: os casos CA5 do link e da trilha partem de uma lista em que a página 2 existe, e passam qualquer que seja a ordem entre a resposta da lista e a asserção, mantendo tudo o que já conferem, sem retry, tempo maior nem espera fixa (D2).
- R3: o caso da trilha espera o formulário antes de procurar "Cancelar" (D3).
- R4: o arquivo passa em execuções repetidas.

## 3. Critérios de aceite

- CA1 (R1): dado o teste atual com uma espera temporária antes da asserção do endereço (trilha) e antes do clique em "Novo professor" (link), quando os casos rodam, então falham perdendo `pagina=2`; "Construção" registra a primeira linha do erro, e a espera não fica no diff.
- CA2 (R2): dada a mesma espera, quando os casos corrigidos rodam, então passam; o diff não traz `retry`, `testTimeout`, `maxWorkers`, `timeout` nem `setTimeout` novos e não remove asserção.
- CA3 (R3): dado o caso da trilha, então o campo "Nome Completo *" é aguardado antes do botão "Cancelar".
- CA4 (R4): dado o arquivo corrigido, quando a pasta `features/teachers` roda 10 vezes seguidas, então `TeacherNewPage.test.tsx` passa nas 10, e os demais testes que usam o `teacherKit` seguem verdes.

"Passa de forma estável na suíte completa" fecha no job `frontend` do CI do PR (D1).

## 4. Plano técnico

- Dados, API, segurança: não mudam. Interface: não muda. Telas que este item pode mudar: nenhuma.
- `frontend/src/test/teacherKit.tsx`, função `setup`: nova opção `listResponse?: () => Response`, no mesmo formato de `optionsResponse`, usada no handler `GET /api/v1/teachers`; sem ela a resposta continua a lista vazia. Passar pela opção, e não por `server.use` depois do `setup`, garante o handler antes da primeira busca.
- `frontend/src/features/teachers/TeacherNewPage.test.tsx`:
  - nos casos "CA5: Novo professor na lista é um link..." e "CA5: a trilha é...", passar `listResponse` com uma linha e `total` maior que uma página: `{ items: [{ ...detail(), classCount: 0 }], page: 2, size: 25, total: 26 }`, com uma constante única para os dois e um comentário de uma linha dizendo por quê (lista vazia tira `pagina` do endereço);
  - no caso da trilha, `await within(await openNew()).findByLabelText("Nome Completo *")` antes de procurar "Cancelar".
- O caso "CA5: salvar abre a ficha..." não muda: não monta a lista.
- Riscos: a falha de "Cancelar" ter outra causa além da carga; aí volta no CI e a evidência nova vai para a issue de instabilidade (`AGENTS.md`, Autonomia 2).

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: forçar H1 nos dois casos atuais e registrar o erro — cobre CA1 — prova: `cd frontend && npx vitest run src/features/teachers/TeacherNewPage.test.tsx -t CA5`
- [x] T2: corrigir `teacherKit` e os dois casos, repetir a forçagem sobre o teste corrigido e retirá-la — cobre CA2 e CA3 — prova: `cd frontend && npx vitest run src/features/teachers/TeacherNewPage.test.tsx`
- [x] T3: rodar 10 vezes a pasta `teachers`, e `lint` e `typecheck` — cobre CA4 — prova: `cd frontend && for i in $(seq 10); do npx vitest run src/features/teachers || break; done && npm run lint && npm run typecheck`

## 6. Decisões

- D1: a causa é medida forçando o mecanismo, e não contando falhas em N execuções da suíte completa como a issue pede, porque a suíte inteira não roda mais local (`AGENTS.md`, 22/12/2026). A estabilidade na suíte completa é provada pelas repetições da pasta mais o CI do PR; o que só o CI prova fica "NÃO CONFERIDO", sem impedir o `OK` (Autonomia 2).
- D2: corrige-se o dado do teste, não a tela: voltar à página 1 quando a página pedida não tem linhas é o certo. Alternativas descartadas: tirar `pagina=2` do caso (deixaria de provar que a consulta é mantida) e mudar o padrão do `teacherKit` (mexeria nos testes de edição e do formulário).
- D3: a espera pelo formulário antes de "Cancelar" entra sem reprodução (suposição: o botão não apareceu a tempo sob carga); é o padrão dos casos vizinhos. Se estiver errada, a falha reaparece no CI.

## Construção

- T1 — espera temporária (3000 ms) antes do clique em "Novo professor" (link) e antes da asserção do endereço (trilha), no teste ainda sem a correção — prova: `npx vitest run src/features/teachers/TeacherNewPage.test.tsx -t CA5` → 2 falharam, 1 passou. Primeira linha do link: `AssertionError: expected '/professores/novo?status=ACTIVE' to be '/professores/novo?pagina=2&status=ACT…'`; da trilha: `AssertionError: expected '/professores?status=ACTIVE' to be '/professores?pagina=2&status=ACTIVE'`. A espera não ficou no diff.
- T2 — arquivos: `frontend/src/test/teacherKit.tsx` (opção `listResponse`), `frontend/src/features/teachers/TeacherNewPage.test.tsx` (`secondPage` nos dois casos; espera por "Nome Completo *" antes de "Cancelar") — prova: a mesma forçagem sobre o teste corrigido → 3 passaram; sem ela, o arquivo inteiro → 20 passaram.
- T3 — prova: 10 execuções seguidas de `npx vitest run src/features/teachers` → 10 de 10 (5 arquivos, 115 testes); `npm run lint` e `npm run typecheck` → sem erro.
Testes do item: `npx vitest run src/features/teachers/TeacherNewPage.test.tsx` → 20 passaram. Os demais que usam o `teacherKit` (`TeacherEditPage`, `TeacherForm`) estão na pasta repetida em T3.
Arquivos contáveis: 2.
Desvios: na forçagem, a espera de 500 ms não bastou para o caso do link (a lista ainda não tinha respondido no primeiro caso do arquivo); usada 3000 ms. A estabilidade na suíte completa fica para o job `frontend` do CI (D1).

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 77f6f4ecc7ca2d38d2f932251ef04e5bb5a528c7

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | cópia temporária do teste da base com espera de 3000 ms (antes do clique em "Novo professor" e antes da asserção do endereço da trilha): 2 falharam, `expected '/professores/novo?status=ACTIVE' to be '/professores/novo?pagina=2&status=ACT…'` e `expected '/professores?status=ACTIVE' to be '/professores?pagina=2&status=ACTIVE'`; cópias apagadas |
| CA2 | PASSOU | a mesma espera sobre o teste corrigido: 3 passaram; o diff não traz `retry`, `testTimeout`, `maxWorkers`, `timeout` nem `setTimeout`, e não remove asserção |
| CA3 | PASSOU | diff: `findByLabelText("Nome Completo *")` antes de procurar "Cancelar" |
| CA4 | PASSOU | `npx vitest run src/features/teachers` 10 vezes seguidas: 10 de 10 (5 arquivos, 115 testes), incluindo `TeacherEditPage` e `TeacherForm`, que usam o `teacherKit`. A suíte completa fica para o job `frontend` do CI (D1) |

Comandos (em `frontend/`): `npm run lint`, `typecheck`, `build`, `test:estrutura` → exit 0; `npx vitest related src/features/teachers/TeacherNewPage.test.tsx src/test/teacherKit.tsx --run` → 3 arquivos, 48 testes passaram. Sem tela alterada: sem e2e nem visual.
Achados: nenhum.

## Entrega

Muda: os dois casos CA5 de `TeacherNewPage.test.tsx` que partem de `?pagina=2` (link e trilha) passam a receber uma página 2 com uma linha (`listResponse` no `setup` do `teacherKit`). Com a lista vazia, a tela tirava `pagina` do endereço quando a resposta chegava. A trilha também espera o campo "Nome Completo *" antes de procurar "Cancelar". Sem código de produção, sem tempo maior, sem retry.

Verificado: rodada 1 OK. A forçagem da causa falhou nos dois casos sem a correção e passou com ela; a pasta `features/teachers` passou 10 de 10 vezes; `lint`, `typecheck`, `build`, `test:estrutura` e `vitest related` verdes.

Decisões: D1 a D3 da especificação. A estabilidade na suíte completa do front-end só o CI do PR prova (D1, Autonomia 2).

Regressão local: não rodada nesta entrega; a base `dev` não avançou desde a verificação (`origin/dev` = `d29b7af5`).

Falhas na regressão local: nenhuma (não rodada).
