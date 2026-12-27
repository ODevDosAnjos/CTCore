# 1183 — Avisos de aula: cancelamento, mudança de horário, Recesso e termo pendente chegam aos alunos

Origem: issue #1183 (épico #1170, chave C2; achados ACA-01, ACA-05, COM-01, COM-02, COM-06, COM-10, SPEC-04, SPEC-05 e SPEC-06). Branch `item/1183-avisos-de-aula`, sobre `origin/epico/1170-correcoes`.
Tempos: especificar e construir não medidos (a sessão foi retomada no meio) · verificar, testes no PR final · entregar 0

**Tamanho:** quatro etapas, um commit por etapa: 1, fila; 2, cancelamento; 3, turma; 4, termo pendente.
**Migração:** `V141__class_notices.sql`.
**Telas que este item pode mudar:** Cancelar Aula, Editar Turma e Desativar Turma.

As linhas citadas no plano são da branch do épico em `d566133b`. Caminhos curtos ficam em `backend/src/main/java/br/com/ctcore/`.

## 1. Objetivo

Quem treina (ou o responsável do menor) recebe um e-mail, sem ninguém precisar lembrar de mandar, quando:
- a aula é cancelada, por qualquer perfil;
- a turma muda de horário ou de titular;
- a turma é desativada e ainda havia aluno de outro horário nela;
- há Recesso ou feriado, mesmo que a pessoa tenha desligado os comunicados;
- o termo de matrícula continua sem aceite dias depois da matrícula.

O envio sai de uma fila gravada junto com o fato: não trava quem cancela, não se perde e não duplica o lote.

Fora do escopo:
- edição de uma aula só (data, hora, substituto) e "Avisar os Alunos" do Evento: seguem por comunicado pronto (RF-AGE-03);
- "Dar aula mesmo assim" depois do aviso enviado (o código já decide que o aviso enviado fica como está);
- Evento dos tipos Seminário, Reunião e Outro; aluno de aula experimental; aviso ao Professor;
- "Avisar Turma" no painel da aula para a gestão: continua, por decisão da #904 (CA6 dela);
- o envio real de e-mail (#176).

## 2. Requisitos

- R1: cancelar uma aula põe na fila, na mesma transação, um e-mail por endereço de quem é da turma. Vale para Coordenador, Administrador e Professor.
- R2: recebe quem tem a modalidade Ativa com a turma como principal **ou** outro horário. Adulto pelo próprio e-mail; menor por todos os responsáveis. Dois filhos na turma: um e-mail.
- R3: modalidade bloqueada ou encerrada não recebe. "Encerramento solicitado" recebe, porque a modalidade segue Ativa até encerrar. Endereço "Com problema" fica registrado como pulado, sem envio.
- R4: aula cancelada, turma mudada, turma desativada, Recesso, feriado, véspera e "Aulas de Volta" saem mesmo para quem desligou os comunicados. O comunicado escrito pela gestão continua respeitando o desligamento, inclusive o do tipo "Aula cancelada".
- R5: a janela de cancelar não oferece mais canal e diz que alunos e responsáveis recebem e-mail.
- R6: mudar horário, titular ou os dois na mesma gravação gera **um** e-mail por endereço, se "Avisar a Turma" está marcada e se há aula futura afetada.
- R7: inativar professor e escolher o novo titular avisa cada turma trocada. "Escolher Depois" não avisa; o e-mail sai quando o titular for escolhido.
- R8: desativar turma que perdeu aulas futuras avisa os alunos de outro horário, uma vez (não um e-mail por aula).
- R9: o pedido não chama o provedor de e-mail. Tarefa repetida ou queda no meio não reenvia o lote.
- R10: termo nunca aceito 3 dias depois da matrícula: um e-mail, uma vez por aluno, a quem pode aceitar. Publicar versão nova não dispara nada. Alunos já matriculados quando o sistema for atualizado não recebem.
- R11: nada atravessa academias; tudo roda no escopo da organização.

## 3. Critérios de aceite

"Falha hoje" indica o que prova o defeito.

- CA1 (R1, **falha hoje**): dado aluno adulto com a turma como principal, quando o Coordenador cancela a aula, então há uma linha `LESSON_CANCELED` para ele, com data, hora e motivo. Igual com o Professor cancelando.
- CA2 (R2, **falha hoje**): dado aluno que tem a turma como outro horário e menor com dois responsáveis, quando a aula é cancelada, então os três endereços recebem; dado responsável com dois filhos na turma, então recebe um só.
- CA3 (R3): dado aluno bloqueado, outro encerrado e outro com encerramento solicitado, então só o último recebe; dado endereço com problema, então a linha é `SKIPPED/EMAIL_PROBLEM`.
- CA4 (R4, **falha hoje**): dado aluno que desligou os comunicados, quando a aula é cancelada ou um Recesso é criado, então recebe; quando a gestão envia um comunicado, então a linha é `SKIPPED/OPT_OUT`.
- CA5 (R4): dado o mesmo aluno, quando sai a véspera do Recesso, o aviso do feriado e "Aulas de Volta", então recebe os três.
- CA6 (R1): dada aula concluída ou já cancelada, quando se pede o cancelamento, então 409 e nenhuma linha nova.
- CA7 (R1): dado Evento do tipo Aula com turma de visibilidade, então recebe a turma; sem ela, recebem os alunos ativos da unidade.
- CA8 (R5, **falha hoje**): dada a janela Cancelar Aula, então não há "Avisar por" nem caixas, o texto diz que o e-mail sai sozinho e o pedido leva só motivo (e a decisão da experimental).
- CA9 (R6, **falha hoje**): dada turma com aulas futuras, quando muda o horário com "Avisar a Turma" marcada, então cada endereço recebe um `CLASS_CHANGED` com o horário novo e a data da próxima aula.
- CA10 (R6, **falha hoje**): dado horário e titular trocados juntos, então um e-mail só, com os dois. Só o titular: um e-mail com o professor novo.
- CA11 (R6): desmarcada, ou gravação repetida sem mudança, ou turma sem aula futura, então nenhuma linha.
- CA12 (R7, **falha hoje**): dada inativação com novo titular em uma turma e "Escolher Depois" em outra, então só a primeira é avisada; quando o titular da segunda é escolhido, então ela é avisada.
- CA13 (R8, **falha hoje**): dada turma sem aluno principal e com aluno de outro horário, quando é desativada, então ele recebe um `CLASS_CLOSED`; sem aula futura retirada, nada.
- CA14 (R9): dado provedor que falha ou demora, quando se cancela, então responde 200, a aula fica cancelada e as linhas ficam `PENDING`.
- CA15 (R9): dadas duas execuções seguidas da fila, então cada endereço recebe um e-mail. Dada falha na transação do cancelamento depois de enfileirar, então não há aula cancelada nem linha.
- CA16 (R9, **falha hoje**): dado comunicado para N alunos com a segunda entrega falhando, quando a tarefa roda de novo, então o primeiro não recebe outra vez.
- CA17 (R9): dadas 120 linhas na fila, quando a tarefa roda uma vez, então todas saem.
- CA18 (R10, **falha hoje**): dado aluno matriculado há 3 dias, convidado e sem aceite, quando a tarefa diária roda, então recebe um `TERM_PENDING`; ao rodar de novo, nada. Com 2 dias, nada.
- CA19 (R10): dado menor, então só o responsável **financeiro** recebe; com dois filhos pendentes, um e-mail com os dois nomes.
- CA20 (R10): dado aluno que aceitou a versão 1, quando se publica a 2 com novo aceite, então nenhum e-mail. Dado aluno já matriculado antes da V141, então nenhum e-mail.
- CA21 (R11): dadas duas academias com o mesmo endereço de aluno, quando uma cancela, então só ela tem linha. Academia fora de serviço não gera aviso de termo.

## 4. Plano técnico

### 4.1 Causa raiz

- `agenda/LessonWrite.java:293-324`: `channels` só vai para a auditoria (com "PORTAL" somado). Não existe envio nem modelo de e-mail.
- `trainingclass/TrainingClassWrite.java:188-194`: `notify` é calculado e gravado na auditoria; ninguém o lê. A troca de titular nem o calcula. `replaceHead` (205-220) e `TrainingClassDeactivation.java:52-56` também não avisam.
- `communication/AnnouncementSender.java:54-61` manda o Recesso com `EmailTemplate.ANNOUNCEMENT`, e `mail/EmailService.java:109-114` pula quem desligou.
- O mesmo `dispatch` chama o provedor endereço a endereço **dentro** da transação: segura as travas da agenda no Recesso e, numa queda, desfaz `sent_at` depois de e-mails já entregues.
- Não há modelo nem tarefa de termo pendente.

### 4.2 Solução

**a) Fila gravada com o fato.** Método novo em `mail/EmailService`:

`enqueue(UUID org, Collection<String> to, EmailTemplate template, String subject, String plainBody, UUID announcementId, boolean always)`

- Um único `insert into email_message … select … from unnest(:to)`, no escopo da organização. O estado é decidido em conjunto: `SKIPPED/OPT_OUT` se o modelo é desligável, `always` é falso e o endereço desligou; `SKIPPED/EMAIL_PROBLEM` com a mesma regra de `skipReason`; `DISABLED` se o remetente está desligado; senão `PENDING` com `next_attempt_at = now`.
- Não tenta enviar. O corpo é montado como em `sendText` (escape e `<br>`); extrair essa linha para uso comum. Corpo nulo quando não é `PENDING`, como hoje.
- Lista vazia: não faz nada. Endereços já chegam distintos e em minúsculas.
- Quem envia é a `EmailRetryJob` (a cada 30 s), que já usa `for update skip locked` e uma transação por mensagem.

`mail/EmailRetryJob.runOnce`: repetir a busca de 50 até vir lote incompleto, no máximo 10 lotes **e** 3 minutos por execução (a trava dura 5). Assim um Recesso grande não segura o cancelamento de hoje por vários ciclos.

Limite aceito: queda entre o provedor aceitar e a gravação de `SENT` pode repetir **aquele** e-mail. Já é assim hoje e só o envio real, com chave de repetição, resolve.

Descartadas: enviar depois do commit em laço no pedido (trava a tela e perde tudo se o servidor cair, como em `PlanWrite.notifyRate`); tabela nova de avisos (a `email_message` já faz o papel); criar comunicado para cada cancelamento (RN-AGE-05 proíbe).

**b) Comunicados pela mesma fila.** `AnnouncementSender.dispatch` troca o laço por um `enqueue`, com `announcementId` (mantém "Comunicado" e "Lido no portal"). `always` é verdadeiro quando o comunicado tem `no_class_day_id` ou quando quem chama pede. Sobrecarga `dispatch(org, id, now, always)`, usada por `noClassDayRemoved` ("Aulas de Volta" não tem `no_class_day_id`). Como o corpo passa a ser montado com `<br>`, as linhas do comunicado deixam de sair coladas: resolve junto o achado COM-02 (registrar no PR).

**c) `communication/ClassNotices`** (novo, público, `@Component`). Usa `AnnouncementRecipients.find` e `EmailService.enqueue`. Exige transação aberta e não envia nada. Métodos:
- `lessonCanceled(org, unitId, classId ou null, lessonName, date, startsAt, endsAt, reason)`: destino `CLASS`, ou `UNIT` no Evento sem turma;
- `classChanged(org, classId, scheduleChanged, headChanged)`;
- `classClosed(org, classId)`.

Nome da turma nos textos: `TrainingClasses.className(…, List.of())`, sem dias nem hora, porque o nome gravado já traz o horário e confundiria na mudança. Datas `dd/MM/yyyy`.

**d) Modelos novos**, todos `Kind.ALWAYS`: `LESSON_CANCELED`, `CLASS_CHANGED`, `CLASS_CLOSED`, `TERM_PENDING`. Textos em `messages.properties`, no padrão de `mail.plan-rate-adjusted.*` (o `EmailRegistryIT` exige `.subject` e `.body`):

| Modelo | Assunto | Texto |
| --- | --- | --- |
| LESSON_CANCELED | Aula cancelada: {turma}, {data} | A aula de {turma} do dia {data}, das {início} às {fim}, foi cancelada. Motivo: {motivo}. |
| CLASS_CHANGED | Mudança na turma {turma} | Linhas conforme o caso: "Novo horário: {dias} das {início} às {fim}, a partir de {data}." e "Novo professor: {nome}." Fecho: "As próximas aulas já estão na Agenda do portal." |
| CLASS_CLOSED | A turma {turma} foi encerrada | A turma {turma} foi encerrada e as próximas aulas dela saíram da agenda. Fale com a academia para escolher outro horário. |
| TERM_PENDING | Falta aceitar o termo de matrícula | O termo de matrícula de {nomes} ainda não foi aceito. Entre no portal para ler e aceitar: {link}. Se ainda não criou a senha, use o convite que enviamos por e-mail. |

O motivo do cancelamento é `why.display()`; o texto livre de "Outro" já aparece no portal, então nada novo fica exposto.

### 4.3 Arquivos do servidor

- `agenda/LessonWrite.java`: tira `channels` de `CancelInput`, `CHANNELS` e o bloco de canais da auditoria. Depois do `update`, chama `notices.lessonCanceled`. Já está depois das travas organização → turma → aula, e só grava no banco. Campo `channels` enviado por tela antiga é ignorado (o projeto não liga a recusa de campo desconhecido; confirmar com teste).
- `trainingclass/TrainingClassWrite.java`:
  - `update`: `notify = (changed || newHead) && notifyClass != false`; chama `classChanged` **depois** de `scheduleChange.changed`, com `headChanged = newHead && toNewHead > 0`. Para o horário, "a partir de" é a próxima aula não cancelada que ainda não começou; sem ela, não avisa o horário. Se nada sobra, não envia.
  - auditoria: `notifyClass` passa a sair também na troca de titular.
  - `replaceHead`: chama `classChanged(…, false, toNewHead > 0)`.
- `trainingclass/TrainingClassDeactivation.java`: depois de `classDeactivated`, se `removed > 0`, chama `classClosed`.
- `communication/AnnouncementSender.java`, `AnnouncementWrite.java` (só a chamada de "Aulas de Volta").
- `mail/EmailService.java`, `EmailRetryJob.java`, `EmailTemplate.java`, `messages.properties`.
- `student/TermNoticeJob.java` (novo), ver 4.4.

`ClassNotices` fica em `communication`, que já é usado por `agenda`. Conferir ciclo de injeção ao subir o contexto (`communication` não pode depender de `trainingclass` por bean; `className` é estático).

### 4.4 Termo pendente

Tarefa diária no molde de `MajorityNoticeJob` (cron 09:00 UTC, trava própria, `OrganizationsInService.ids()`, uma organização com falha não impede as outras). Entra o aluno que, ao mesmo tempo:
- tem matrícula com `greatest(enrolled_at, reopened_at)` há 3 dias ou mais e ao menos uma modalidade `ACTIVE`;
- tem `term_notice_at` nulo e não foi anonimizado;
- **nunca** aceitou termo de matrícula (`term_acceptance` `ENROLLMENT/ACCEPTED`);
- tem quem aceite: adulto com `account_id`, ou responsável financeiro do menor, com vínculo `PENDING` ou `ACTIVE` e endereço sem problema;
- não tem convite aberto feito há menos de 3 dias (`account_invite.created_at`, sem `used_at`).

Sem quem aceite, **não** marca: o aviso sai depois que a gestão convidar ou corrigir o e-mail. Agrupa por endereço, enfileira e grava `term_notice_at` na mesma transação, com `for update skip locked` nos alunos. Auditoria `SYSTEM`, ação `student.term_notice`, sem endereço. Idade pelo fuso da unidade, como em `MajorityNoticeJob`.

### 4.5 Migração `V141__class_notices.sql`

1. `alter table student add column term_notice_at timestamptz;`
2. `student` e `enrollment` com `no force row level security`; `update student s set term_notice_at = now() where exists (enrollment do aluno)`; `force` de volta. É o cuidado da V140: sem isso o dono do banco pode não ver linhas e o disparo em massa aconteceria.
3. Recriar `email_message_template_check` com a lista da V131 mais os quatro modelos. Antes de publicar, conferir se alguma migração mais nova mexeu na lista.

RLS e permissões: as tabelas já têm; coluna nova herda. Reversão escrita no cabeçalho. Dado existente: nenhum e-mail é gerado pela migração.

A importação de alunos (#153, #154) deve gravar `term_notice_at` ou aceitar o aviso: comentar no PR.

### 4.6 Contrato, mock e telas

- `docs/openapi.yaml`: sai `channels` de `LessonCancelInput` (8739) e a descrição (3118) diz que o e-mail sai sozinho; no `PUT /classes/{id}` (3327) sai "O comunicado é de outro item" e `notifyClass` (8882) vale para horário **ou** titular; descrição de `POST /classes/{id}/deactivate`.
- `frontend/src/mocks/handlers.ts:5475`: tira a validação de `channels`.
- `CancelLessonDialog.tsx`: sai o fieldset "Avisar por"; no lugar, texto de ajuda. `useLessonActions.ts:21`: sai `channels`.
- `pt-BR.json` (`agenda.cancel`): saem `channels`, `portal`, `email`, `channelsHelp`; entra `notice`: "Os alunos da turma e os responsáveis recebem um e-mail avisando do cancelamento." No Evento sem turma: "Os alunos da unidade e os responsáveis recebem…".
- `ClassFormPage.tsx:196` e `327-333`: `notifyClass` e a caixa "Avisar a Turma" aparecem se mudou o horário **ou** o titular; o aviso de aulas refeitas continua só no horário. O titular fica no cartão da equipe (337), depois do de horários (303): a caixa passa para logo depois do cartão da equipe, um lugar só para os dois casos.
- `DeactivateClassDialog`: o texto `explain` ganha "Os alunos que ainda têm aula nela recebem um e-mail."
- Preferência do portal (`preferences.note`) já diz "avisos de aula sempre chegam": não muda, e confirma a leitura da RN-COM-13.

Telas que o item pode mudar: Cancelar Aula, Editar Turma, Desativar Turma. Referências a regerar: `aula-cancelar`, `turma-desativar` e `turma-editar` (a caixa muda de lugar). `turma-titular-inativo` só se a caixa aparecer nela; conferir a diferença antes.

### 4.7 Especificação (muda antes do código)

A contradição: RN-AGE-02 diz "Oferece o comunicado pronto" (texto de outubro/2026, #283); RN-COM-11 lista "troca de professor, mudança de horário" entre os e-mails **automáticos** (linha reescrita em 11/12/2026, commit `dace4921`, #888, com as decisões do dono de 09 a 11/12). Vale a mais recente. A RF-TUR-03 mantém "Avisar a turma" marcada, e as duas se combinam: automático, com opção de não avisar.

| Regra | Hoje | Passa a dizer |
| --- | --- | --- |
| RN-AGE-02 | "Oferece o comunicado pronto." | "A turma recebe um e-mail automático com o que mudou (RN-COM-11), um só quando horário e titular mudam juntos, se 'Avisar a turma' estiver marcada e houver aula futura afetada." |
| RN-AGE-05 | "o painel da aula não tem 'Avisar turma', porque o Professor não envia comunicado" | "o Professor não vê 'Avisar turma'"; acrescenta quem recebe no Evento do tipo Aula. Alinha à #904. |
| RN-AGE-09 e RN-AGE-10 | não falam do desligamento | "O e-mail chega mesmo a quem desligou os comunicados (RN-COM-13)." |
| RN-TUR-03 | desativar retira as aulas | acrescenta o e-mail único aos alunos de outro horário |
| RF-TUR-03 | "Ao mudar horários, … opção 'Avisar a turma' marcada" | a opção aparece também ao trocar o titular |
| RF-AGE-03 | "o painel da aula não tem 'Avisar turma'" | "o Professor não vê 'Avisar turma'"; Cancelar Aula não tem escolha de canal |
| RN-COM-03 | "e-mail para quem não desligou" | "salvo Recesso, feriado e aulas de volta, que sempre chegam" |
| RN-COM-11 | "termo pendente"; lista de Aulas | termo: uma vez, 3 dias após a matrícula, nunca ao publicar versão; Aulas: inclui turma desativada |
| RN-COM-13 | "aulas canceladas … sempre chegam" | "avisos de aula (cancelamento, mudança de horário ou professor, turma desativada, Recesso, feriado e aulas de volta) … sempre chegam" |

### 4.8 Quem mais usa o que muda e testes que vão mudar

- `AnnouncementSender.dispatch` serve comunicado manual, agendado, Recesso, feriado e gerador de aulas. Todos passam pela fila.
- Vão quebrar: `AnnouncementCreateIT` (lê a caixa de saída logo após o POST: rodar a `EmailRetryJob` antes), `AgendaLessonCancelIT` (canais e 400), `CancelLessonDialog.test.tsx` (CA3), `LessonPanelPage.test.tsx` (~570), `mocks/agenda.msw.test.ts` (235-255, 318). Conferir `AnnouncementSendJobIT`, `AnnouncementUpdateIT`, `RecessIT`, `TrainingClassWriteIT` (espião de `ClassScheduleChange` e auditoria) e `StudentSchemaIT` (colunas de `student`).
- `EmailServiceIT` e `EmailBouncesIT` constroem `EmailService` à mão: não mudar o construtor.
- `StudentJobsOutOfServiceIT`: incluir a tarefa do termo.
- `ClassFormPage.test.tsx:255` segue válido (não troca nada).

### 4.9 Riscos

- **Concorrência:** as linhas entram na transação que já segura as travas da #1182, com uma leitura e um insert. Duas pessoas cancelando a mesma aula: a segunda recebe 409. Nenhuma chamada externa sob trava, e o Recesso melhora em relação a hoje.
- **Falha ao enfileirar desfaz o cancelamento.** É o preço de não existir cancelamento sem aviso.
- **Volume:** a vazão depende do provedor. Em Recesso muito grande, um cancelamento feito logo depois espera a fila andar, porque ela é por horário de entrada. Não medi.
- **Até 30 s de espera** no comunicado manual, que hoje sai na hora.
- **E-mail em dobro:** a gestão ainda pode usar "Avisar Turma" depois de cancelar; a pessoa recebe o automático e o comunicado. É escolha de quem manda.
- **Isolamento e permissões:** nenhuma rota nova; destinatários e fila filtram por organização e passam pelo RLS.
- **Auditoria:** cancelamentos antigos mantêm `channels`; nenhum código o lê. O histórico de e-mails do aluno mostra os modelos novos como "Automático".

### 4.10 Cruzamentos

- **#1178:** mexe em responsável, `openapi.yaml`, `handlers.ts` e `pt-BR.json`. Os endereços são lidos na hora do aviso, então a correção dela já vale. Convite novo do adulto passa a contar os 3 dias do termo.
- **#1194:** contrato, mock e teste de fumaça. Se ela entrar antes, conferir a retirada de `channels` nos testes dela.
- **#1180:** lista de alunos e possivelmente `Students.java`; só leitura aqui. Conflito provável apenas em `pt-BR.json` e `openapi.yaml`.
- **#1171:** contas e convites; mesmos arquivos comuns (`pt-BR.json`, `openapi.yaml`, `handlers.ts`, `visual/casos.ts`), sem regra em comum.
- **#1184/#1185:** mexem em `TeacherDeactivation`; aqui só muda `replaceHead`, chamado por ela.
- Se outra issue usar a V141 antes, renumerar.

## 5. Tarefas

Suítes pesadas só por `bash <trava da máquina> <comando>`. IT: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<Classes> -Djacoco.skip=true`.

**Etapa 1 — fila**
- [x] T1: especificação (4.7) e arquivo do item em `specs/itens/`.
- [x] T2: V141, modelos e textos. Prova: `EmailRegistryIT,StudentSchemaIT,MigrationIT`; IT da V141 nos moldes de `LessonsFollowClassMigrationIT` (aluno antigo marcado, aluno sem matrícula não).
- [x] T3: `enqueue` e lotes da tarefa (CA3, CA14, CA15, CA17). Prova: `EmailServiceIT,EmailBouncesIT`.
- [x] T4: `AnnouncementSender` na fila e `always` (CA4, CA5, CA16). Prova: `AnnouncementCreateIT,AnnouncementSendJobIT,AnnouncementUpdateIT,RecessIT,HolidayDaysIT,NoClassDayUndoIT,NoClassDayWriteIT`.

**Etapa 2 — cancelamento**
- [x] T5: `ClassNotices.lessonCanceled` e `LessonWrite` (CA1, CA2, CA3, CA6, CA7, CA15, CA21). Prova: `AgendaLessonCancelIT` e `ClassNoticesIT` (novo).
- [x] T6: contrato, mock e janela (CA8). Prova: `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'`; `npx vitest related src/features/agenda/CancelLessonDialog.tsx src/features/agenda/useLessonActions.ts --run`; `src/mocks/agenda.msw.test.ts`.

**Etapa 3 — turma**
- [x] T7: `classChanged` e `classClosed` (CA9 a CA13). Prova: `ClassNoticesIT,TrainingClassWriteIT,ClassTimeChangeIT,FutureLessonsIT,FutureLessonsConcurrencyIT` e o IT de inativação de professor.
- [x] T8: tela da turma e da desativação. Prova: `npx vitest run src/features/classes`.

**Etapa 4 — termo pendente e fechamento**
- [x] T9: `TermNoticeJob` (CA18 a CA21), com `Clock` fixo. Prova: `TermNoticeJobIT` (novo), `StudentJobsOutOfServiceIT`.
- [ ] T10: `npm run lint && npm run typecheck && npm run build && npm run test:estrutura`; `mvnw test`.
- [ ] T11: visual `npm run test:visual:docker -- --update-snapshots -g "aula-cancelar|turma-desativar|turma-editar"`, depois sem `--update-snapshots`, incluindo `turma-titular-inativo`; e2e `npm run e2e:full -- agenda.spec.ts comunicados.spec.ts`.
- [ ] T12: servidor real na máquina, com a caixa de e-mail local: cancelar como Professor, mudar horário e titular juntos, criar Recesso com um aluno que desligou os comunicados.

## 6. Decisões

As marcadas com **[visível]** mudam o que a pessoa vê ou recebe.

- **D1 [visível]:** mudança de horário e de titular. Opções: comunicado pronto (RN-AGE-02) ou e-mail automático com opção de não avisar. **Escolhida: automático**, porque a RN-COM-11 é a decisão mais recente do dono.
- **D2 [visível]:** "Avisar a Turma" também na troca de titular. Opções: sempre avisar sem opção, ou mostrar a caixa. **Escolhida: a caixa**, marcada; um controle só para os dois casos.
- **D3 [visível]:** Cancelar Aula sem escolha de canal. Opções: manter a caixa ligada de verdade ou retirar. **Escolhida: retirar**, porque RN-AGE-05 manda avisar sempre.
- **D4 [visível]:** quem desligou os comunicados recebe cancelamento, mudança na turma, Recesso, feriado e aulas de volta. **Escolhida: sim**; o próprio portal promete "avisos de aula sempre chegam". Comunicado escrito pela gestão continua desligável, mesmo do tipo "Aula cancelada", senão a preferência perderia o sentido.
- **D5 [visível]:** Evento do tipo Aula sem turma cancelado avisa a unidade inteira. Opções: não avisar ou avisar quem o vê no portal. **Escolhida: avisar quem vê.**
- **D6 [visível]:** turma desativada avisa os alunos de outro horário, um e-mail só. Opções: nada, um por aula ou um só. **Escolhida: um só.** A regra não previa; sem ele as aulas somem sem explicação.
- **D7 [visível]:** termo pendente sai uma vez, 3 dias depois da matrícula. Opções: na hora (chega junto com as boas-vindas e o convite), 3 dias ou repetir. **Escolhida: 3 dias, uma vez**: o convite de 7 dias ainda vale.
- **D8 [visível]:** versão nova do termo não gera e-mail. **Escolhida: não gera**; o portal já exige o aceite na entrada (RN-MAT-14) e publicar viraria disparo em massa.
- **D9 [visível]:** quem já estava matriculado antes da atualização não recebe o aviso de termo. **Escolhida: não recebe**, pelo mesmo motivo; a gestão segue vendo o selo.
- **D10 [visível]:** comunicado manual sai em até cerca de 30 s, e não na hora. Opções: dois caminhos de envio ou um só. **Escolhida: um só**, que não duplica nem trava.
- **D11 [visível]:** inativar professor com "Escolher Depois" não avisa; avisa ao escolher o titular. **Escolhida: assim**, para não mandar "sem professor" e depois outro e-mail.
- **D12:** o motivo do cancelamento vai no e-mail. **Escolhida: sim**; o portal já o mostra.
- **D13:** aviso e fato na mesma transação, em vez de depois do commit. **Escolhida: mesma transação**, com o envio fora dela.

## Construção

Por pedido do usuário em 27/12/2026, os testes deixaram de rodar por item: todos rodam de uma vez no PR da branch do épico para a `dev`. Os testes deste item estão escritos e **não foram executados com a implementação**. "Prova" abaixo é o teste que cobre o critério, não um resultado.

- T1: especificação em `06-turmas-e-agenda.md`, `13-comunicacao-e-notificacoes.md` e `98-casos-de-uso.md` (UC-10).
- T2 a T9: escritos como no plano; os desvios estão abaixo.
- T10: só a compilação, o `lint` e o `typecheck`. `build`, `test:estrutura` e `mvnw test` não executados; rodam no PR final.
- T11: não executado. Ver "A gerar no PR final".
- T12: não conferido.

**Executado antes da mudança de regra:** a rodada vermelha, na árvore de trabalho sobre `f3dccbe3`, sem a implementação.
- Servidor: 37 testes, 22 falhas e 4 erros. `AgendaLessonCancelIT` 2 de 3, `ClassNoticesIT` 9 de 10, `StudentJobsOutOfServiceIT` 2 de 4, `AnnouncementCreateIT` 1 de 8, `EmailQueueIT` 6 de 6, `TermNoticeMigrationIT` 1 de 1, `TermNoticeJobIT` 5 de 5. O caso do CA11 (nada a avisar) já passava, como previsto.
- Telas: 95 testes, 7 falhas: `CancelLessonDialog` 3, `LessonPanelPage` 1, `ClassFormPage` 2, `DeactivateClassDialog` 1.

**Conferido antes do commit:** `mvnw test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh` e gitleaks, sem erro, na árvore já com #1180, #1184, #1194 e #1176. Só essa árvore final foi compilada com o merge; os quatro commits de etapa não foram compilados um a um.

| Critério | Prova (não executada; roda no PR final) |
|---|---|
| CA1, CA2, CA3, CA6, CA7, CA21 | `ClassNoticesIT`; CA1 e CA6 também em `AgendaLessonCancelIT` |
| CA4, CA5 | `ClassNoticesIT`, `EmailQueueIT`, `AnnouncementCreateIT` |
| CA8 | `CancelLessonDialog.test.tsx`, `LessonPanelPage.test.tsx`; tela antiga que ainda manda `channels`: `AgendaLessonCancelIT.oldScreenStillCancels` |
| CA9 a CA13 | `ClassNoticesIT`; a caixa, em `ClassFormPage.test.tsx`; o texto, em `DeactivateClassDialog.test.tsx` |
| CA14 a CA17 | `EmailQueueIT`, `ClassNoticesIT` |
| CA18 a CA20 | `TermNoticeJobIT`; migração em `TermNoticeMigrationIT` |
| CA21 (fora de serviço) | `StudentJobsOutOfServiceIT` |

### Releitura do diff, no lugar da rede de testes

- V141: a lista do `email_message_template_check` tem os 35 modelos da V131, sem perda, mais os 4 novos, e nenhum valor do `EmailTemplate` fica de fora. O nome da restrição é o mesmo. Antes dela, a última a recriá-la é a V131; depois, a V143 (#1176), que mantém os quatro modelos novos.
- V141, ordem: a V142 e a V143 entraram na branch do épico antes dela. Banco local que já as aplicou recusa a V141 fora de ordem e precisa ser recriado; nos ambientes publicados as três chegam juntas.
- V141, travas: `student`, `enrollment` e `email_message` não têm gatilho adiado, que faria o `alter table` depois do `update` falhar.
- V141, dados existentes: o dono das tabelas pode não ter `BYPASSRLS`; `student` e `enrollment` saem do `force` só durante a marca e voltam. Só quem já tem matrícula é marcado.
- Quem recebe: aulas e turma usam a consulta do comunicado (`AnnouncementRecipients`): modalidade `ACTIVE`, adulto no próprio e-mail, responsáveis do menor, um por endereço. O termo vai ao adulto ou ao responsável financeiro com vínculo de portal, sem endereço com problema.
- `SeedDataIT`: nenhuma contagem é de `email_message` nem de auditoria depois do `catchUp`; por leitura, a tarefa nova não muda nenhuma.
- Ponto sem precedente no projeto: `EmailService.enqueue` passa um vetor de textos a `unnest(:to)`. O driver aceita, mas a prova é o `EmailQueueIT`, a primeira coisa a olhar no PR final.

### Desvios e decisões da construção

- A fila para quando um lote cheio não avança nada: a mensagem que dá exceção continua vencida e seria lida de novo sem fim.
- As quebras de linha do comunicado passam a sair no e-mail (COM-02), porque ele agora usa o mesmo texto pronto da fila.
- O adulto recebe o aviso do termo em `student.email`, e só se a conta dele tem vínculo de portal.
- No Evento, o e-mail usa o nome da modalidade, não o título.
- A caixa "Avisar a Turma" saiu do cartão do horário e fica depois do cartão da equipe, porque vale para os dois.

### A gerar no PR final

Referências visuais que mudam, a regerar depois de olhar a diferença: `aula-cancelar`, `turma-desativar` e `turma-editar`. `turma-titular-inativo` só se confere: não deve mudar. Nenhum caso novo.

### Não executado; roda no PR final

- `npm run contrato:mock` (#1194), que é uma execução do Vitest. Não deve mudar nada: o item só tira um campo do corpo do pedido, e o arquivo gerado guarda parâmetros de consulta.
- Os testes da tabela acima e os que usam o que mudou: `EmailServiceIT`, `EmailRegistryIT`, `EmailBouncesIT`, `EmailHistoryIT`, `Announcement*IT`, `RecessIT`, `HolidayDaysIT`, `NoClassDay*IT`, `TrainingClassWriteIT`, `ClassTimeChangeIT`, `FutureLessons*IT`, `Teacher*IT`, `StudentSchemaIT`, `StudentAnonymizationIT`, `DailyCatchUpIT`, `SeedDataIT`, `MigrationIT`, `OpenApiContractTest`, `ContractRoutesTest`.
- `mvnw test`, `build`, `test:estrutura`, os testes de tela, o visual e o e2e (`agenda.spec.ts`, `comunicados.spec.ts`).
- O servidor de verdade com a caixa de e-mail local (T12): cancelar como Professor, mudar horário e titular juntos, criar Recesso com um aluno que desligou os comunicados.
