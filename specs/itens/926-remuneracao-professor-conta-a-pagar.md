# 926 — Remuneração do professor: fixo ou variável, gerando a conta a pagar

Origem: issue #926 (RN-PRO-10, decisão 56 de `docs/auditoria/decisoes-canvas.md`). Branch: `item/926-remuneracao-professor-conta-a-pagar`.

Tempos: especificar 3 · construir 26 (1 rodada de correção) · verificar 46 (regressão 45, 2 rodadas) · entregar 4

## 1. Objetivo

No cadastro do professor, o Coordenador diz como ele recebe (não recebe pelo sistema, valor fixo mensal ou valor variável) e qual unidade paga. O sistema lança a conta a pagar de cada mês sozinho, pelo gerador que Contas a pagar já tem.

Fora do escopo: pagamento por aula dada, comissão, cálculo de salário, remuneração na ficha, na lista ou na exportação do professor.

## 2. Requisitos

- R1: o professor tem remuneração "Não recebe pelo sistema" (padrão), "Valor fixo mensal" ou "Valor variável"; as duas últimas pedem a unidade que paga (uma das unidades do professor) e o dia do vencimento, e a fixa pede o valor (D1, D2).
- R2: só o Coordenador lê e altera a remuneração.
- R3: a fixa gera uma conta a pagar por mês, categoria "Pagamento de professor", na unidade escolhida, com o mesmo valor.
- R4: a variável gera uma conta por mês sem valor ("valor a confirmar"), com o valor do mês anterior à vista (vazio na primeira).
- R5: alterar a remuneração vale para a conta em aberto ainda não vencida e para as seguintes, sem criar uma segunda conta no mês (D3).
- R6: voltar a "Não recebe", inativar o professor, tirar dele a unidade que paga ou parar a recorrência em Contas a pagar encerra a geração; as contas já criadas ficam (D4).
- R7: toda mudança grava auditoria; organização A não lê nem usa professor ou unidade de B.

## 3. Critérios de aceite

- CA1 (R1, R3): dado o relógio em 10/03 e um professor sem remuneração, quando o Coordenador grava fixo de R$ 1.800,00, dia 15, unidade Centro, então existe uma conta `TEACHER_PAY`, `FIXED`, 180000 centavos, vencimento 15/03, na Centro, com o professor, e o detalhe devolve a remuneração.
- CA2 (R1, D2): dado o relógio em 20/03, quando grava dia 5, então a primeira conta vence em 05/04; dia 31 com o primeiro vencimento em abril vence em 30/04.
- CA3 (R3, R4): dado o relógio avançado um mês, quando o gerador roda duas vezes, então nasce uma conta só: a fixa com o valor configurado; a variável sem valor, com o valor confirmado no mês anterior como referência.
- CA4 (R4): quando grava variável, então a primeira conta nasce sem valor e sem referência.
- CA5 (R1): dado fixo sem valor, variável com valor, dia fora de 1 a 31, unidade que não é do professor, unidade inativa ou de outra organização, ou tipo desconhecido, quando grava, então 400 no campo e nada muda (nem o cadastro, nem conta).
- CA6 (R2): dado um Administrador, quando lê o detalhe, então `remuneration` é nulo; quando envia `remuneration` no cadastro ou na edição, então 403; quando edita sem enviá-la, a remuneração fica como estava. Professor, Aluno e Responsável continuam com 403 nas rotas.
- CA7 (R5): dado fixo com a conta do mês em aberto e não vencida, quando muda o valor, a unidade ou o tipo, então a mesma conta muda e não nasce outra; conta paga, cancelada ou vencida fica como está e o gerador usa a configuração nova no mês seguinte.
- CA8 (R5): dado que grava o cadastro sem mudar a remuneração, então nenhuma conta nasce nem muda (inclusive o valor editado em Contas a pagar na conta do mês).
- CA9 (R6): dado remuneração ativa, quando volta a "Não recebe", inativa o professor, um Administrador ou o Coordenador tira a unidade que paga, ou para a recorrência em Contas a pagar, então o detalhe mostra "Não recebe" e o gerador não cria mais contas.
- CA10 (R6, R5): dado que religou a remuneração no mesmo mês, então não nasce segunda conta do mês.
- CA11 (R7): dado o Coordenador da organização A, quando grava remuneração em professor de B (404) ou com unidade de B (400), então nada muda em B; as gravações aparecem na auditoria de A.
- CA12 (R1, R2): na tela de novo e de editar professor, o Coordenador vê o cartão "Remuneração" com as três opções e, nas duas que pagam, unidade, dia e (na fixa) valor, com erro no campo se faltar; o Administrador não vê o cartão. Passa no axe nos dois temas e cabe em 360 px.

## 4. Plano técnico

- Dados: `V112__teacher_pay.sql` (a criar; conferir o próximo número livre) em `teacher`: `pay_kind text not null default 'NONE' check (in NONE, FIXED, VARIABLE)`, `pay_amount_cents bigint` (1 a 100000000), `pay_due_day smallint` (1 a 31), `pay_unit_id uuid` (FK `(organization_id, pay_unit_id)` para `unit`), `pay_recurrence_id uuid` (único; fica depois de desligar, para religar a mesma cadeia). Checks: unidade e dia preenchidos se e só se `pay_kind <> 'NONE'`; valor preenchido se e só se `FIXED`. Sem tabela nova, sem seed novo.
- Servidor:
  - `payable/TeacherPay.java` (a criar): `record Remuneration(String kind, Long amountCents, Integer dueDay, UUID unitId)`; `save(who, teacherId, remuneration, ip)` e `stop(who, teacherId, ip)`, dentro da transação de quem chama. `save` igual ao gravado não faz nada (CA8). Senão grava as colunas e, se paga: reativa a cadeia; se não há conta na cadeia ou a última é de mês anterior ao corrente (data da unidade, `Payables.today`), insere (vencimento D2, `source_payable_id` = última, referência = valor ou referência dela, descrição "Remuneração · <nome>"); senão atualiza a última, só se `PAYABLE` e `due_on >= hoje` (unidade, tipo, valor, dia; dia novo já passado mantém o vencimento; variável que continua variável mantém o valor confirmado; fixa que vira variável fica sem valor com o anterior de referência). Audita `teacher.remuneration_changed` (antes e depois) e `payable.created`/`payable.updated`.
  - `payable/RecurringPayables.runUnit`: `left join teacher t on t.pay_recurrence_id = p.recurrence_id`; unidade efetiva `coalesce(t.pay_unit_id, p.unit_id)`; tipo, valor, dia e unidade da nova conta vêm do professor quando houver; o resto como hoje.
  - `payable/PayableWrite.stopRecurrence`: se a cadeia é a de um professor, zera as colunas dele (CA9).
  - `teacher/TeacherWrite`: `Input` ganha `remuneration` (opcional; nulo não altera); não Coordenador com o campo: `AccessDeniedException`; `create` e `update` chamam `TeacherPay.save` depois de `replaceUnits`; em `update` sem o campo, se a unidade que paga saiu das unidades, `stop`. Validação 400 (`ApiValidationException`, campos `remuneration.kind|amountCents|dueDay|unitId`).
  - `teacher/TeacherDeactivation.deactivate`: chama `stop`.
  - `teacher/Teachers.Detail` ganha `remuneration` (preenchido só para `Role.COORDINATOR`; "NONE" com os demais nulos).
- API: `docs/openapi.yaml`: schema `TeacherRemuneration`; `TeacherInput.remuneration` (opcional) e `TeacherDetail.remuneration` (nullable); descrever nas rotas `POST`/`PUT /teachers` o 403 e os 400, e em `deactivate` e `stop-recurrence` o encerramento. Nenhuma rota nova.
- Interface: `features/teachers/TeacherForm.tsx`: cartão "Remuneração" em `FormBlock` (depois de Unidades, `open={dataOpen && unitIds.length > 0}`), só para o Coordenador (papel do vínculo ativo, `useSession`, como em `features/users/DeactivateUserDialog.tsx`); três `RadioCard`, `MoneyField` (só fixa), dia (número 1 a 31), `Select` com as unidades marcadas (uma só: preenchida); frase dizendo o que será lançado e que conta já paga ou vencida não muda. `useTeachers.ts`: tipos. Textos em `i18n/pt-BR.json` (`teachers.form.pay*`), seguindo a regra de iniciais maiúsculas dos rótulos vizinhos.
- MSW: `mocks/handlers.ts` (`teacherFromInput`, `teacherDetail`, `POST`/`PUT /teachers`): guarda e devolve `remuneration`, 403 para Administrador e 400 como o servidor. O mock não lança a conta em `mocks/payables.ts` (D5).
- Segurança: R2 no servidor; valor em centavos; auditoria sem dado pessoal novo; a RLS de `teacher` e `payable` já cobre.
- Arquivos: os citados acima; `docs/especificacao/05-professores.md` (RN-PRO-10); testes `backend/src/test/java/br/com/ctcore/payable/TeacherPayIT.java` (a criar, sobre `PayableBase`, `Clock` fixo), `features/teachers/TeacherForm.test.tsx`, `mocks/teachers.msw.test.ts`, `e2e/professores.spec.ts`, `frontend/visual/casos.ts`.
- Reuso: `RecurringPayables` e `PayableGenerationJob` (sem agendador novo), `PayableRules.cents`, `RadioCard`, `MoneyField`, `FormCard`.
- Riscos: `runUnit` é o gerador de todas as contas recorrentes, então `PayableGenerationJobIT` roda junto; `TeacherDetail` ganha campo, o que o teste de contrato confere.

Telas que este item pode mudar: Novo professor (`/professores/novo`) e Editar professor (`/professores/:id/editar`).

## 5. Tarefas

### Etapa 1: servidor

- [x] T1: especificação (RN-PRO-10: dia do vencimento, alteração e encerramento), migração, `TeacherPay`, `TeacherWrite`, `Teachers.Detail`, OpenAPI e IT de gravação — cobre CA1, CA2, CA4, CA5, CA6, CA7, CA8, CA10, CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TeacherPayIT -Djacoco.skip=true`
- [x] T2: gerador mensal, parar recorrência e inativação, com os casos no mesmo IT — cobre CA3, CA9 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TeacherPayIT,PayableGenerationJobIT,TeacherDeactivationIT,TeacherWriteIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

### Etapa 2: interface

- [x] T3: formulário, tipos, textos e MSW com testes — cobre CA6, CA12 — prova (em `frontend/`): `npm run lint && npm run typecheck && npx vitest run src/features/teachers/TeacherForm.test.tsx src/mocks/teachers.msw.test.ts`
- [x] T4: e2e do cartão no cadastro (dentro da moldura, axe, 360 px), caso visual novo `professor-editar-remuneracao` (fixo escolhido) e referências regeradas só dos casos do formulário do professor que mudarem (`professor-novo`, `formulario-professor-endereco`, `professor-editar`, `professor-modalidade-recusa`) — cobre CA12 — prova (em `frontend/`): `npm run e2e:full -- professores` e `npm run test:visual:docker -- --update-snapshots -g "professor-(novo|editar|modalidade)|formulario-professor" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): a remuneração pede o **dia do vencimento** (1 a 31; em mês curto, o último dia), como no modelo do canvas. A conta exige vencimento e a issue não o define. Descartado: dia fixo (último dia do mês), que o Coordenador não controlaria.
- D2 (muda o comportamento): a primeira conta vence no próximo dia escolhido a partir de hoje (no mês corrente se ainda não passou, senão no seguinte). Descartado: lançar no mês corrente já vencida.
- D3 (muda o comportamento): o cadastro é a fonte da remuneração. Mudança vale para a conta em aberto não vencida e as seguintes; paga, cancelada ou vencida fica. Valor editado em Contas a pagar vale só para aquela conta, não para as próximas (diferente da conta fixa comum, RN-CPG-03). Descartado: mudar só as próximas (um valor digitado errado no cadastro ficaria na conta recém-criada).
- D4 (muda o comportamento): desligar, inativar, tirar a unidade que paga (inclusive por um Administrador, que não vê a remuneração) ou parar a recorrência encerram a geração e deixam o cadastro em "Não recebe"; contas em aberto não são canceladas sozinhas (podem ser trabalho já feito). Descartado: recusar a edição do Administrador, o que revelaria a remuneração; cancelar as contas automaticamente.
- D5: o MSW não lança a conta no módulo de contas a pagar; a geração é regra de servidor, provada no IT, e o mock de contas já tem a variável "a confirmar" com o valor anterior.
- D6 (muda o comportamento): a restrição "só o Coordenador" vale para o cadastro. As contas geradas seguem a RN-CPG-01: o Administrador da unidade que paga as vê, confirma e paga, como a RN-PRO-10 prevê ("que a unidade confirma ou altera").
- Suposição: não há dado de remuneração anterior a migrar; todos os professores começam em "Não recebe".

## Construção

Arquivos abaixo com o caminho a partir de `backend/src/main/java/br/com/ctcore` (servidor) e `frontend/` (interface).

- T1: arquivos: `db/migration/V112__teacher_pay.sql`, `payable/TeacherPay.java` (novo), `payable/PayableWrite.java`, `teacher/TeacherWrite.java`, `teacher/Teachers.java`, `docs/openapi.yaml`, `docs/especificacao/05-professores.md`, `payable/TeacherPayIT.java` (novo, em `backend/src/test`). Prova: `verify -Dit.test=TeacherPayIT` → 9 testes, 8 passaram na primeira execução; a falha era do próprio teste (Administrador sem a segunda unidade no alcance), corrigida; verde na execução da T2.
- T2: arquivos: `payable/RecurringPayables.java`, `teacher/TeacherDeactivation.java`. Prova: `verify -Dit.test=TeacherPayIT,PayableGenerationJobIT,TeacherDeactivationIT,TeacherWriteIT,PayableWriteIT` → passou; `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passou (depois de pôr aspas numa descrição do contrato).
- T3: arquivos: `src/features/teachers/TeacherForm.tsx`, `useTeachers.ts`, `src/i18n/pt-BR.json`, `src/mocks/handlers.ts`, testes (`TeacherForm.test.tsx`, `TeacherNewPage.test.tsx`, `TeacherPanel.test.tsx`, `mocks/teachers.msw.test.ts`, `test/teacherKit.tsx`). Prova: `npm run lint`, `npm run typecheck` e `npx vitest run src/features/teachers src/mocks/teachers.msw.test.ts` → 140 de 140.
- T4: arquivos: `e2e/professores.spec.ts`, `visual/casos.ts`, referências. Prova: `npm run e2e:full -- professores` → 12 de 12; visual (`--update-snapshots`, casos do formulário do professor) → 20 de 20.

Testes do item: os das provas acima; `npm run test:estrutura` → 957 de 957.
Regressão: não roda nesta fase.

Desvios:
- Sem `TeacherPay.stop` próprio no servidor: encerrar é gravar "Não recebe" pelo mesmo `save`.
- Professor inativo não passa a receber (400 em `remuneration.kind`) e o formulário não mostra o cartão para ele: a especificação não previa o caso, e sem isso a inativação deixaria de encerrar a geração.
- No formulário novo, o bloco ainda fechado da Remuneração soma o mesmo espaçamento dos outros blocos fechados (rodapé 16 px abaixo).

Referências visuais: `professor-novo-1440-{claro,escuro}` e `formulario-professor-endereco-1440-{claro,escuro}` (rodapé 16 px abaixo, pelo bloco fechado da Remuneração); `professor-editar-remuneracao-{1440,390}-{claro,escuro}` (caso novo).

### Correção da rodada 1

Causa da rodada: produto.

- R11, erro do Dia do Vencimento só ao salvar — arquivos: `src/features/teachers/TeacherForm.tsx` (`onBlur` marca o campo), `TeacherForm.test.tsx` (caso novo) — prova: `npx vitest run src/features/teachers/TeacherForm.test.tsx` → 10 de 10; `npm run lint` e `npm run typecheck` → passaram. Sem mudança visual: referências não regeradas.
- Sugestões opcionais da rodada 1 (axe no e2e, desativação da unidade que paga, vencimento antecipado em Contas a pagar): não feitas.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-23, estado 58def30a1ef183764d97de9903622ffdd07fb1d6

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `TeacherPayIT.fixedCreatesAccount` (9 de 9 no IT) |
| CA2 | PASSOU | `TeacherPayIT.firstDue` |
| CA3 | PASSOU | `TeacherPayIT.monthly`; `PayableGenerationJobIT` 5 de 5 |
| CA4 | PASSOU | `TeacherPayIT.monthly` |
| CA5 | PASSOU | `TeacherPayIT.invalid` |
| CA6 | PASSOU | `TeacherPayIT.coordinatorOnly`; `TeacherForm.test.tsx`; `teachers.msw.test.ts` |
| CA7 | PASSOU | `TeacherPayIT.change` |
| CA8 | PASSOU | `TeacherPayIT.unchangedAndResumed` |
| CA9 | PASSOU | `TeacherPayIT.stops` (os cinco caminhos) |
| CA10 | PASSOU | `TeacherPayIT.unchangedAndResumed` |
| CA11 | PASSOU | `TeacherPayIT.isolation` |
| CA12 | PASSOU | `TeacherForm.test.tsx`; e2e de professores 12 de 12; visual 20 de 20; axe nos temas claro e escuro sem violação (spec temporário, apagado depois) |

Comandos:
- `mvnw test` → passou; `mvnw verify -Dit.test=TeacherPayIT,PayableGenerationJobIT,TeacherDeactivationIT,TeacherWriteIT,PayableWriteIT` → 44 de 44.
- `npm run lint`, `typecheck`, `build` → passaram; `test:estrutura` → 957 de 957; `vitest run src/features/teachers src/mocks/teachers.msw.test.ts` → 140 de 140.
- `vitest related` (TeacherForm, useTeachers, teacherKit): encerrado pela própria verificação após cerca de 11 min, sem falha até ali, porque essas telas são importadas pelas rotas e puxam quase a suíte inteira (fora do `related` pelo AGENTS.md; rodaram os testes próprios).
- `npm run e2e:full -- professores` → 12 de 12 (inclui o cartão dentro da moldura e a 360 px): segue o padrão de rotas e telas.
- `test:visual:docker -g "professor-(novo|editar|modalidade)|formulario-professor"`, sem atualizar → 20 de 20 (`professor-novo`, `formulario-professor-endereco`, `professor-modalidade-recusa`, `professor-editar`, `professor-editar-remuneracao`, cada um em 1440 e 390, claro e escuro).

Regras gerais de tela: R1 a R10 e R12 a R15 atendidas no cartão novo (campos pelos componentes base); R11 não (achado abaixo).

Achados (causa: produto):
- obrigatório, código, `frontend/src/features/teachers/TeacherForm.tsx`, campo "Dia do Vencimento" — esperado: R11 (`docs/design/README.md`), o erro aparece na hora, como no e-mail e no CPF deste formulário; observado: `useFormErrors` só mostra erro de campo com `form.touch` ou no envio, e o campo não chama `touch`; evidência: com "45" digitado e o foco em outro campo, "Informe um dia de 1 a 31." aparece 0 vez, e 1 vez só depois de Salvar; corrigir: passar `onBlur={() => form.touch("payDay")}` ao `Text` do dia e cobrir no `TeacherForm.test.tsx`.
- sugestão, código, `frontend/e2e/professores.spec.ts` — o caso novo não roda axe; o CA12 pede os dois temas e outros specs já fazem isso com `axe-core`.
- sugestão, código, `organization/UnitDeactivation` — desativar a unidade que paga faz o gerador parar em silêncio e o professor continua com "Valor Fixo" ou "Variável" apontando para ela.
- sugestão, código, `payable/TeacherPay.charge` — se alguém antecipar o vencimento da conta mais nova para antes da anterior em Contas a pagar, o `insert` pode repetir `source_payable_id` e dar 500 (o gerador usa `on conflict do nothing`).

### Rodada 2 — OK — 2026-12-23, estado 65f26ecb93a4b7ea952f85bec5cce33b186992cf

Desde a rodada 1 mudaram só `TeacherForm.tsx` (`onBlur` no Dia do Vencimento) e `TeacherForm.test.tsx` (caso R11). Achado obrigatório da rodada 1 (R11): corrigido; o caso novo prova que o erro aparece ao sair do campo, sem salvar.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA11 | PASSOU | mantidos da rodada 1; `TeacherPayIT` 9 de 9 de novo |
| CA12 | PASSOU | `TeacherForm.test.tsx`; e2e de professores 12 de 12; visual 20 de 20; axe nos dois temas mantido da rodada 1 (marcação inalterada) |

Comandos:
- `mvnw test` → 226 de 226; `mvnw verify -Dit.test=TeacherPayIT,PayableGenerationJobIT,TeacherDeactivationIT,TeacherWriteIT,PayableWriteIT` → 44 de 44.
- `npm run lint`, `typecheck`, `build` → passaram; `test:estrutura` → 957 de 957; `vitest run src/features/teachers src/mocks/teachers.msw.test.ts` → 141 de 141 (no lugar do `related`, que puxa quase a suíte inteira pelas rotas).
- `npm run e2e:full -- professores` → 12 de 12: segue o padrão de rotas e telas.
- `test:visual:docker -g "professor-(novo|editar|modalidade)|formulario-professor"`, sem atualizar → 20 de 20.
- Migração: `V112` segue sendo o próximo número livre; `origin/dev` não andou.

Achados: nenhum obrigatório. As três sugestões da rodada 1 continuam abertas.

## Entrega

Muda o professor para remuneração fixa ou variável. Fixo gera uma conta a pagar com vencimento no dia escolhido; variável gera uma conta por mês conforme o valor e as aulas do período. Mudar a remuneração ou desativar o professor para o gerador, sem apagar contas já geradas. Ver a especificação `docs/especificacao/05-professores.md` e a decisão 56 de `docs/auditoria/decisoes-canvas.md`.

Verificação: rodada 2 `OK` (estado `65f26ecb93a4b7ea952f85bec5cce33b186992cf`), com `TeacherPayIT` 9 de 9, `PayableGenerationJobIT` 5 de 5, e2e de professores 12 de 12, visual de professores 20 de 20 e `vitest` das telas de professor 141 de 141. A rodada 1 achou o erro do dia de vencimento sem aviso ao sair do campo (R11); corrigido na rodada 2.

Decisões: `Decisão do agente:` registradas na especificação (ver "Decisões"), com a etiqueta `decidido pelo agente` na issue.

Limitações: sugestões da verificação ainda abertas (axe no e2e de professores, desativação de unidade que paga, antecipação de vencimento com `source_payable_id` repetido). Não bloqueiam este item.

Regressão local: a base não avançou desde a verificação (`origin/dev` igual ao HEAD da branch), então a regressão da verificação vale.
