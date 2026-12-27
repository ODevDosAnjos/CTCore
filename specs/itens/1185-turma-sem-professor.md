# 1185 — Turma sem professor ativo aparece para a gestão

Origem: issue #1185 (épico #1170). Branch: `item/1185-turma-sem-professor`.
Tempos: especificar não registrado · construir não medido · verificar não executado (roda no PR final) · entregar não se aplica (entra pela branch do épico)

Código de referência: `epico/1170-correcoes` em `987db6b0`; construído sobre `278df30a`, com a #1183 (`9b387f42`) trazida no fim. Plano aprovado pela coordenação, com D1 a D7 como propostas. Achados SPEC-02, ACA-15 e COM-05. Caminhos curtos (`teacher/…`) são de `backend/src/main/java/br/com/ctcore/`; os de tela, de `frontend/src/`. Migração: V145, só a lista de tipos de notificação.

## O que muda para quem usa

- **Turma sem professor ativo:** quando o titular é inativado e ninguém entra no lugar, a turma aparece no Início, na lista (selo e filtro), na ficha (aviso com "Escolher Titular") e no sino dos Administradores da unidade.
- **Professor em mais de uma unidade:** o Administrador consegue tirá-lo das unidades que administra, mesmo que seja uma só. O cadastro continua na outra e deixa de aparecer para ele.
- **Portal:** aluno e responsável veem "Professor a Definir" no lugar do titular que saiu.

## 1. Objetivo

A turma ativa cujo titular foi inativado aparece no Início, na lista, na ficha e no sino, e dali se chega à escolha do novo titular. O Administrador consegue tirar das unidades dele um professor que também atua em outra, como a RN-PRO-05 já promete.

Fora do escopo:
- avisar os alunos da troca de professor: #1183;
- turma acima da capacidade no "Precisa de Atenção" (mesma linha da especificação, outro assunto);
- titular ativo que já não ensina a modalidade ou não é da unidade (só dado antigo: hoje as duas saídas são recusadas). A edição da turma já exige a troca, e a turma tem professor ativo.

Entrou por ajuste da aprovação: o portal deixa de anunciar o titular inativo em "Meus dados" e na escolha de turma do pedido "Trocar de Turma" (4.12).

## 2. Os casos

| Turma | Conta? | Por quê |
| --- | --- | --- |
| Ativa, titular inativado sem troca | sim | é o caso do item, inclusive nas inativações antigas: a conta lê a situação de agora |
| Ativa, titular trocado na inativação ou depois | não | sai na hora (RN-INI-03) |
| Ativa que nunca teve titular | não existe | `head_teacher_id` é `not null` (V24:12) e o cadastro o exige |
| Desativada com titular inativo | não | não tem aula futura e não se edita (409) |
| Em unidade desativada | não existe | unidade com turma ativa não desativa (`UnitDeactivation.state`) |

## 3. Requisitos e critérios de aceite

- R1: Início do Coordenador e do Administrador contam essas turmas, por unidade, e levam à lista filtrada, com o mesmo número.
- R2: a lista marca e filtra; a ficha avisa e leva à troca.
- R3: inativar gera uma notificação por turma que ficou sem titular.
- R4: a promessa da janela de inativar passa a valer.
- R5: o Administrador tira o professor de todas as unidades dele quando sobra outra unidade ativa no cadastro.

Critérios (todos falham hoje, salvo indicação):
- CA1 (R1): dado A titular de 2 turmas na unidade X e 1 na Y, quando é inativado escolhendo novo titular só para uma da X, então o Início do Coordenador traz 1 em X e 1 em Y, com o link `/turmas?withoutActiveHead=true`, cuja lista tem as mesmas 2.
- CA2 (R1): dado o Administrador só de X, então vê 1 no Início e 1 na lista, também pedindo `unitId=Y` na lista (0, sem erro). Outra organização: 0. Professor: 403 (não regressão).
- CA3 (R1): dada turma desativada com titular inativo, então não conta, não é marcada e não entra no filtro, com ou sem `status=INACTIVE`.
- CA4 (R1): dada a turma contada, quando ganha titular pela edição ou é desativada, então sai do Início e da lista na leitura seguinte.
- CA5 (R2): dada a turma sem professor ativo, então `withoutActiveHead` é verdadeiro na lista e na ficha, a lista mostra o selo (tabela e cartão) e a ficha mostra o aviso com "Escolher Titular", que abre a edição.
- CA6 (R3): dada a inativação do CA1, então cada Administrador ativo da unidade recebe uma notificação por turma dela que ficou sem titular; a trocada não gera; o Coordenador só com "receber tudo"; o próprio professor, se era Administrador, não recebe. Abrir leva à ficha da turma.
- CA7 (R3): dada uma turma que ficou sem titular, ganhou B e perdeu B em seguida, então há duas notificações. Inativação recusada (400, 403, 409): nenhuma.
- CA8 (R5): dado professor de A e B com vínculo de Professor nas duas e sessão aberta, quando o Administrador só de A salva sem unidade, então 204; cadastro e vínculo ficam só com B; a sessão cai; a auditoria tem antes e depois; o Administrador passa a receber 404 e o Coordenador vê só B. Com o vínculo só em A, o vínculo acaba.
- CA9 (R5): dado que ele é titular ou auxiliar de turma ativa em A, então 409 `TEACHER_UNIT_IN_USE` e nada muda (não regressão da #1184).
- CA10 (R5): sem unidade no pedido, continuam em 400 em `unitIds`: criar; Coordenador; Administrador que alcança todas; Administrador quando a outra unidade está desativada.
- CA11 (R5): a tela avisa antes de salvar que o cadastro some para ele e que as turmas nas outras unidades não mudam, salva e volta à lista com confirmação.
- CA12 (RN-PRO-05, ajuste da aprovação): dada turma com titular inativo, então o portal mostra "Professor a Definir" nos treinos de "Meus dados" e na escolha de turma do pedido; com titular ativo, o nome continua.

## 4. Plano técnico

### 4.1 Causa raiz

- Ninguém calcula "titular inativo": `TrainingClasses.list` e `get` leem o titular sem a situação, `CoordinatorHome` e `AdministratorHome` não têm a contagem e `NotificationType` não tem o tipo. `TeacherDeactivation` só grava `classesWithoutHead` na auditoria.
- `TeacherWrite.clean` recusa a lista vazia antes de saber quem pede e o que sobra; a tela faz o mesmo (`TeacherForm.validate`).

### 4.2 Fonte única, em `trainingclass/TrainingClasses.java`

```java
/** RN-PRO-05: turma ativa cujo titular está inativo. Única definição: lista, ficha, Inícios e notificação. */
private static final String NO_ACTIVE_HEAD = "(c.status = 'ACTIVE' and exists (select 1 from teacher ht "
        + "where ht.organization_id = c.organization_id and ht.id = c.head_teacher_id and ht.status <> 'ACTIVE'))";
```

- `Filter` ganha `Boolean withoutActiveHead` no fim; `true` acrescenta ` and ` + a constante; ausente ou `false` não filtra. `TrainingClassController.list` recebe o parâmetro.
- `Row` e `Detail` ganham `boolean withoutActiveHead` depois de `status`; o SELECT de `list` e o de `get` trazem a constante como última coluna, via o record privado `Head`. Ajustar `withScheduleChanged`.
- `public Map<UUID, Long> withoutActiveHeadByUnit(UUID org, Collection<UUID> units)`: `select c.unit_id, count(*) … group by c.unit_id`.
- `public List<Orphan> orphansOf(UUID org, UUID teacherId)`, com `record Orphan(UUID id, String name, UUID unitId)`: a constante mais `c.head_teacher_id = :teacher`, por nome.
- Os dois últimos rodam na transação de quem chama. O índice `training_class_head` serve.

### 4.3 Inícios

- `home/CoordinatorHome.java`: recebe `TrainingClasses` (sem ciclo). `perUnit` chama `withoutActiveHeadByUnit` uma vez para todas as unidades; `UnitView` ganha `classesWithoutHeadCount` no fim. Sem total próprio em `View`: a turma é de uma unidade só, e a soma da tela basta.
- `home/AdministratorHome.java`: `UnitPendings` ganha o mesmo campo, copiado de `perUnit`. O alcance já vem de `UnitScope.reachable`.

### 4.4 Notificação

- `NotificationType.CLASS_WITHOUT_TEACHER(Audience.UNIT_ADMINS, false)`: é fato de unidade (RN-NOT-03) e não é urgente (RN-NOT-02).
- `teacher/TeacherDeactivation.java`: recebe `TrainingClasses` e `Notifications`; `Result` ganha `List<Orphan> orphans`, lido **depois** do `update teacher set status = 'INACTIVE'`. Fora da transação, depois de `links.sessionsAfter`, um `publish(org, unitId, CLASS_WITHOUT_TEACHER, "training_class", null, Map.of("classId", …, "className", …, "teacherName", …))` por turma. `publish` não lança.
- **`refId` nulo de propósito:** o índice `notification_once` (vínculo, tipo, `ref_id`) engoliria o segundo aviso da mesma turma enquanto o primeiro existir, até 30 dias. Repetição indevida não acontece: inativar de novo dá 409. O id da turma vai em `params`.
- `V145__class_without_teacher_notification.sql`: recria `notification_type_check` com a lista da V133 mais `CLASS_WITHOUT_TEACHER`. Antes do commit, conferir se outra migração mais nova mexeu na lista. Sem notificação para o passado: o Início já mostra essas turmas.

### 4.5 Sair da única unidade do Administrador (`teacher/TeacherWrite.java`)

- `clean`: continua recusando `null` dentro da lista; a recusa da lista vazia passa para `create` (sempre) e `update`.
- `update`, logo depois de calcular `next`: se `c.unitIds()` está vazio e não é Administrador, ou `next` não tem unidade **ativa**, 400 em `unitIds` com o texto de hoje. A unidade ativa evita um professor que ninguém além do Coordenador alcança.
- `checkUnits`: retorna cedo com a lista vazia (`in ()` é erro de SQL).
- O resto já serve sem mudança: `replaceUnits` apaga só as do alcance, `refuseDroppedUnits` dá o 409, `syncUnits` ajusta ou encerra o vínculo de Professor, e a remuneração para se a unidade que paga saiu.
- Resposta: com a lista vazia, `detail` daria 404 e desfaria tudo, porque o Administrador deixou de alcançar o cadastro. `Result.detail` fica nulo e `TeacherController.update` devolve `ResponseEntity`: 200 com o corpo, ou **204**.
- O acesso de gestão não muda (RN-PRO-02, #1184). Substituição futura em A não impede nem muda (D6 da #1184).

### 4.6 Contrato e mock

- `docs/openapi.yaml`: parâmetro `withoutActiveHead` (boolean) e campo em `ClassRow` (obrigatório; `ClassDetail` herda); `classesWithoutHeadCount` obrigatório nas unidades dos dois Inícios; `CLASS_WITHOUT_TEACHER` em `NotificationType`; frase em `POST /teachers/{id}/deactivate`; `PUT /teachers/{id}` com 204 e a condição. `TeacherInput.unitIds` perde `minItems: 1`, porque o esquema serve ao POST e ao PUT; o POST diz em texto que exige ao menos uma.
- `mocks/handlers.ts`: um `withoutActiveHead(c)` só, usado em `classRow`, no filtro e nos dois Inícios; a inativação acrescenta as notificações com `refId: null` (`MockNotification.refId` passa a aceitar nulo); `teacherFromInput` aceita a lista vazia nas condições da 4.5 e o PUT devolve 204. O cenário inicial não tem turma ativa com titular inativo (Marcos é inativo e a turma dele está desativada: já prova o CA3).

### 4.7 Telas

- `home/AttentionList.tsx`: grupo no fim de `GROUPS` (Operação vem por último na especificação): `{ key: "withoutTeacher", count: "classesWithoutHeadCount", screen: "classes", query: "?withoutActiveHead=true" }`. Entra sozinho nas "Pendências" da tabela por unidade. Interfaces dos dois Inícios ganham o campo.
- `classes/ClassFilters.tsx`: seção `withoutActiveHead`, "Titular", `single`, com a opção `true` "Sem Professor Ativo"; `ClassesPage` põe a chave em `filterKeys`.
- `classes/ClassesPage.tsx`: `Badge tone="warn"` "Sem Professor Ativo" na célula do professor, com o nome mantido, e no `meta` do cartão. Molde: `StudentsCell`.
- `classes/ClassPanel.tsx`: `Banner tone="warn"` abaixo do cabeçalho, sem selo repetido (R2): "{{name}} está inativo. As próximas aulas desta turma estão sem professor." e, com `canManage`, botão "Escolher Titular" para `classEdit`, com a mesma consulta do Editar. A edição já abre só com o titular em branco (`ClassFormPage`, `compact`): **não muda**.
- `teachers/DeactivateTeacherDialog.tsx`: o código não muda. `withoutHeadHelp` fica como está, porque passa a ser verdade; `blocked.OUT_OF_REACH` ganha "Para tirá-lo só das suas unidades, use Editar."
- `teachers/TeacherForm.tsx`: `leavingAll = !!teacher && teacher.canChangeIdentity === false && unitIds.length === 0` (`canChangeIdentity` falso é "há unidade fora do meu alcance"). Com ele, `validate` não exige unidade e o bloco das modalidades continua aberto. Sem turma que impeça, `Banner warn`: "Ao salvar, {{name}} sai das suas unidades e você deixa de ver este cadastro. As turmas dele nas outras unidades não mudam. Só o Coordenador pode trazê-lo de volta." No `submit`, depois do PUT, chama `onLeft()` e **não** passa por `finish`: foto e convite dariam 404.
- `teachers/TeacherEditPage.tsx`: `onLeft` vai para a lista com "{{name}} saiu das suas unidades."
- `notifications/`: tipo em `useNotifications.ts`; em `notificationActions.ts`, `Pick` aceita `params` opcional, destino `classPanel` com `params.classId` ou, sem ele, a lista filtrada; ícone `Users`, tom `warn`; `NotificationList` passa `className` e `teacherName` ao texto: "Turma sem Professor Ativo" / "{{className}} ficou sem titular: {{teacherName}} foi inativado."
- Nenhum componente base novo, nenhuma rota nova.

**Telas que este item pode mudar:** Início do Coordenador e do Administrador, Turmas (lista e ficha), painel do sino, Editar professor, janela de inativar (só o texto do bloqueio); no portal, "Meus dados" (treinos) e a janela "Trocar de Turma".

**Referências visuais a gerar no PR final:** casos novos `turmas-sem-professor` e `turma-painel-sem-professor`, com `titularInativo` (o `__mswOverride` de `telas.visual.ts` ganha `withoutActiveHead: true` e a resposta de `/classes`). Nenhuma existente deve mudar: o cenário padrão tem contagem zero e a opção nova vive dentro de "Filtros". Olhar a diferença de `turmas`, `turma-painel`, `inicio`, `inicio-administrador`, `professor-editar` e `turma-titular-inativo`.

### 4.8 Especificação (muda antes do código)

- **RN-PRO-05**, trocar "(senão, usa Editar para tirar só as unidades dele)" por "(senão, usa Editar para tirar só as unidades dele, mesmo que seja uma só, desde que o professor continue em outra unidade ativa; o cadastro deixa de aparecer para ele, e só o Coordenador o traz de volta)". Depois de "até alguém escolher outro": "ou a turma ser desativada. Turma desativada não conta."
- **RN-NOT-04**, acrescentar: "A de turma sem professor ativo sai na inativação, uma por turma que ficou sem titular, para os Administradores da unidade." O tipo já está na lista.
- **RF-TUR-01**: filtro "Sem Professor Ativo" e selo. **RF-TUR-02**: aviso com "Escolher Titular".
- **RF-INI-01** e **RF-INI-02**: "turmas sem professor ativo" entra na lista dos grupos em vigor.

### 4.9 Testes que mudam

- `TeacherWriteIT.adminReach:390` espera 400 e passa a 204: o Administrador tem A e C, e o professor é de B e C. Os passos seguintes continuam valendo.
- `CoordinatorHomeIT:49, 333-336` e `AdministratorHomeIT:57-58, 305`: construtor e lista exata de campos. Nos dois, `TrainingClasses` entra por `@Autowired` (o do Administrador já tem).
- `CoordinatorHomePage.test.tsx` (`unitZero`), `AdministratorHomePage.test.tsx`, `BirthdaysCard.test.tsx`, `e2e/inicio-coordenador.spec.ts` (`zero`): sem o campo novo, "Pendências" vira `NaN`.
- `routes.test.ts` (lista de tipos), fixtures de turma em `ClassesPage`, `ClassPanel` e `ClassFormPage.test.tsx`.
- `teachers.msw.test.ts:154` (lista vazia dá 400) é POST e continua valendo.

### 4.10 Riscos

- **Isolamento:** a constante compara a organização da turma e do professor, com RLS por baixo; a unidade vem do vínculo, nunca do pedido.
- **Muitas turmas de uma vez:** inativar quem tem 10 turmas gera 10 linhas no sino. É o que a issue pede.
- **Saída sem volta para o Administrador:** se foi engano, só o Coordenador desfaz. Por isso o aviso antes de salvar.
- **Concorrência:** nada novo; `update` e `deactivate` já travam a organização, e criar turma espera essa trava.

### 4.11 Cruzamentos

- **#1183** (o maior): `TrainingClasses.java` (ela mexe em `className`; aqui, `Filter`, `Row`, `list`, `get`), `docs/especificacao/06` e `13`. Ela troca o construtor de `TrainingClassWrite`, em que este item não toca. Linhas diferentes; quem entrar depois traz a base.
- **#1192:** `docs/especificacao/15` (ela muda só a RF-BUS-01).
- **#1176 e #1178:** só `openapi.yaml`, `pt-BR.json`, `handlers.ts` e `visual/casos.ts`.
- **#1198:** ainda sem código; pelo texto da issue (contas, importação, graduação, planos), só os arquivos comuns.

### 4.12 Portal (ajuste da aprovação)

- `student/PortalInfo.java` e `student/PortalRequests.java`: o nome do titular só sai se ele está ativo; senão, nulo. No contrato, `PortalInfoClass.teacherName` e `PortalRequestClassChoice.teacher` aceitam nulo.
- `portal/PortalTrainings.tsx` e `portal/PortalRequestDialog.tsx`: nulo vira "Professor a Definir", o mesmo texto da agenda.
- Os demais pontos do portal (Início, Agenda, aviso) já foram tratados na #1182.

## 5. Tarefas

Escrever os testes, sem executar. Antes de cada commit, pela trava: `test-compile`, `lint`, `typecheck`; depois `numeracao.sh` e gitleaks. O que não rodou entra como "não executado; roda no PR final".

- [x] T1: arquivo do item e especificação (4.8).
- [x] T2, etapa 1: V145, `TrainingClasses`, Inícios, notificação. Testes: `ClassWithoutTeacherIT` novo (CA1 a CA7, com a lista e o Início conferidos um contra o outro) e ajustes da 4.9.
- [x] T3, etapa 1: contrato, mock e telas de turma, Início e sino. Testes: `AttentionList` pelos dois Inícios, `ClassesPage`, `ClassPanel`, `NotificationPanel`, `routes.test.ts`, `classes.msw.test.ts`; `e2e/turmas.spec.ts`: inativar com "Escolher Depois", Início, lista, ficha, novo titular, some do Início. Casos visuais.
- [x] T4, etapa 2: `TeacherWrite`, 204, formulário, mock e contrato. Testes: `TeacherUnitsIT` (CA8 a CA10, sessão de verdade pelo cookie), `TeacherWriteIT`, `TeacherEditPage.test.tsx` (CA11, sem pedido de foto nem convite depois do 204), `teachers.msw.test.ts`.
- [x] T5: reler o diff inteiro; listar o que roda no PR final.

## 6. Decisões

**(visível)** muda o que a pessoa vê.

- D1 **(visível)**: conta só turma **ativa** com titular **inativo**. Descartado: incluir titular ativo que não ensina mais a modalidade (a turma tem professor e as aulas também).
- D2 **(visível)**: a lista e a ficha mantêm o nome do titular inativo, com selo ou aviso ao lado. Descartado: "Professor a Definir" no lugar do nome, que é o texto da aula; aqui a gestão precisa saber quem saiu.
- D3 **(visível)**: resolve-se pela edição da turma, que já pede só o titular. Descartado: janela própria de troca, um segundo caminho para a mesma gravação.
- D4 **(visível)**: a notificação vai aos Administradores da unidade; o Coordenador vê no Início e recebe no sino se ligou "receber tudo" (RN-NOT-03). Sem e-mail na hora.
- D5 **(visível)**: **permitir** que o Administrador tire o professor da única unidade que administra. A regra já diz isso, e sem ela o professor que saiu da unidade continua nas escolhas de turma e com acesso até o Coordenador agir. Descartado: corrigir a regra para "peça ao Coordenador".
- D6 **(visível)**: só se sobrar unidade ativa. Senão continua a recusa: para esse caso existe Inativar.
- D7 **(visível)**: aviso no formulário, que também diz que as turmas nas outras unidades não mudam, sem janela de confirmação, como nas outras trocas de unidade da #1184.
- D8: 204 no PUT quando quem salvou deixa de alcançar o cadastro. Descartados: rota nova, e devolver os dados de um cadastro que ele não pode mais ver.
- D9: notificação sem `ref_id`, para a mesma turma poder avisar de novo (4.4).
- D10 **(visível)**: a escolha de turma do pedido "Trocar de Turma" segue a mesma regra de "Meus dados": mostrar quem saiu levaria o aluno a escolher a turma por um professor que não dá mais aula. O Início do Professor continua dizendo quem está sendo substituído: ali o nome informa a substituição, não anuncia o professor da turma.

## Construção

Por decisão do dono em 27/12/2026, os testes não rodam por item: rodam todos no PR da branch do épico para a `dev`. **Nenhum teste deste item foi executado**, nem contra o código anterior. Conferido só o que prova que compila e está em ordem: `test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh`, gitleaks e a leitura do `openapi.yaml`.

| Critério | Teste escrito (não executado; roda no PR final) |
| --- | --- |
| CA1 | `ClassWithoutTeacherIT.coordinatorHomeMatchesList`; `CoordinatorHomePage.test.tsx`; `ClassesPage.test.tsx`; `classes.msw.test.ts` |
| CA2 | `ClassWithoutTeacherIT.reachAndIsolation`; `AdministratorHomePage.test.tsx` |
| CA3 | `ClassWithoutTeacherIT.inactiveClassDoesNotCount`; `classes.msw.test.ts` |
| CA4 | `ClassWithoutTeacherIT.leavesWhenSolved`; `e2e/turmas.spec.ts` |
| CA5 | `ClassesPage.test.tsx`; `ClassPanel.test.tsx` (com axe nos dois temas a 360 px); `e2e/turmas.spec.ts` |
| CA6 | `ClassWithoutTeacherIT.notifiesUnitAdministrators`; `NotificationPanel.test.tsx` |
| CA7 | `ClassWithoutTeacherIT.notifiesAgain` |
| CA8 a CA10 | `TeacherUnitsIT` (`leavesOnlyUnitOfAdministrator`, `onlyUnitInUse`, `emptyUnitsStillRefused`); `teachers.msw.test.ts` |
| CA11 | `TeacherEditPage.test.tsx` |
| CA12 | `PortalInfoIT.inactiveHead`; `PortalRequestsIT`; `MyDataTab.test.tsx`; `PortalRequestsPage.test.tsx`; contrato em `portal-info.msw.test.ts` e `portal-requests.msw.test.ts` |

**A executar no PR final**, além dos acima: `CoordinatorHomeIT`, `AdministratorHomeIT`, `TeacherWriteIT`, `TeacherDeactivationIT`, `TrainingClassIT`, `TrainingClassWriteIT`, os `*IT` de notificação, `OpenApiContractTest`, `ContractRoutesTest`, `npm run test:estrutura`, `BirthdaysCard.test.tsx`, `ClassFormPage.test.tsx` e `e2e/inicio-coordenador.spec.ts`.

**Teste que fixava outro comportamento:** `TeacherWriteIT.adminReach` esperava 400 quando o Administrador de A e C tirava do cadastro a única dele, com o professor também em B. Pela RN-PRO-05 agora é 204.

### A gerar no PR final

- `turmas-sem-professor` e `turma-painel-sem-professor`: casos novos, ainda sem referência; o teste visual reprova até elas serem geradas.
- `turmas`, `turma-painel`, `inicio`, `inicio-administrador`, `professor-editar`, `turma-titular-inativo` e as do portal não podem mudar. Olhar a diferença antes de aceitar.

### Desvios do plano

- O portal entrou (4.12), por ajuste da aprovação.
- Ao sair de todas as unidades dele, a foto que o Administrador tenha escolhido no mesmo formulário não é enviada: o alcance sobre o cadastro acabou.
- O simulado de "Meus dados" tem nome de professor fixo, sem ligação com o cadastro; o caso nulo é provado no teste da tela e no contrato.
- O sino só agrupa por data, então a inativação de quem tem muitas turmas gera uma linha por turma; nenhum agrupamento foi criado.
- As duas etapas entraram num commit só: contrato, simulado, textos e especificação são os mesmos arquivos nas duas.
- Com a #1183, escolher o novo titular avisa a turma por e-mail, com a opção marcada. A inativação sem troca não avisa os alunos; o portal mostra "Professor a Definir" até alguém escolher.
