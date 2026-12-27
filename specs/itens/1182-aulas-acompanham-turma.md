# 1182 — Agenda: as aulas futuras acompanham a turma

Origem: issue #1182 (épico #1170, chave C1; achados SPEC-01, ACA-02, ACA-03, ACA-04 e ACA-08). Branch `item/1182-aulas-acompanham-turma`, sobre `origin/epico/1170-correcoes`.
Tempos: especificar não medido · construir 33, com a espera da fila de testes · verificar 14 (regressão 14) · entregar 3

> **Muda o visível:** aula que ainda não começou e ficou sem professor mostra "Professor a Definir" na Agenda, no painel da aula, no Início do Administrador, no painel da turma e no portal (Início e Agenda). Ver "O que muda para quem usa", no fim de "Decisões".

**Tamanho:** duas etapas, um commit por etapa: 1, servidor (titular, desativação, horário, modalidade e travas); 2, aula sem professor, dados antigos, contrato, telas e especificação.
**Migração:** `V140__lessons_follow_class.sql` (V137 é da #1190, V138 da #1196 e V139 da #1172).
**Telas que este item pode mudar:** Agenda, painel da aula (com Editar, Cancelar e Corrigir), Início do Administrador, painel da turma, Início e Agenda do portal.

As linhas citadas no plano são da `dev` em `e269cdf0`. Caminhos curtos ficam em `backend/src/main/java/br/com/ctcore/`; os de tela, em `frontend/src/`.

## 1. Objetivo

Quando a turma muda (titular, situação, horário) ou o professor dela sai, as aulas que ainda não começaram mudam junto, na mesma transação, sem dia com duas aulas, sem aula de turma desativada e sem aula de professor inativo. O servidor passa a recusar a troca da modalidade de turma com alunos.

"Ainda não começou" quer dizer `lesson_date + starts_at` maior que o relógio **no fuso da unidade da aula**.

Fora do escopo:
- Avisar os alunos (troca de professor, mudança de horário, cancelamento): é a #1183. Este item só deixa os pontos onde ela entra (seção 4.9).
- Encerrar acessos e notificar "turma sem professor ativo" ao inativar professor: #1184 e #1185, que mexem no mesmo `TeacherDeactivation.java`.
- O nome do titular inativo que aparece **na turma** (lista, painel, "Meus treinos" do portal): é da turma, não da aula.
- A frase "Oferece o comunicado pronto." da RN-AGE-02, que é assunto da #1183.
- O aviso da véspera de Recesso já agendado que cita uma turma desativada depois.

## 2. Requisitos

- R1 (SPEC-01, ACA-02): trocar o titular, na edição da turma ou na inativação do professor, passa ao novo as aulas que ainda não começaram e não têm substituto. As passadas, a em andamento e as com substituto ficam.
- R2 (ACA-02): nenhuma aula que ainda não começou fica com professor inativo, e o gerador não cria aula com professor inativo. Turma sem titular ativo continua com 8 semanas de aulas, sem professor.
- R3 (ACA-03): desativar a turma retira, na mesma transação, as aulas que ainda não começaram.
- R4 (ACA-04): depois de mudar o horário, nenhum dia fica com duas aulas da turma: o dia cancelado à mão continua cancelado e o dia com substituto ou alterado continua com uma aula só.
- R5 (ACA-08): o servidor recusa trocar a modalidade de turma com alunos.
- R6: gerador, edição da turma, inativação de professor, edição de aula e de Recesso ao mesmo tempo não gravam aula com dado velho nem travam um ao outro.
- R7: os dados que já existem são corrigidos.

## 3. Critérios de aceite

Relógio fixo da `AgendaBase` (quarta, 16/06/2027, 12:00 em São Paulo), salvo indicação.

**Titular e professor**
- CA1 (R1, falha hoje): dada uma turma com 8 semanas de aulas do titular A, uma passada, uma em andamento, uma só com horário alterado, uma cancelada à mão e uma com substituto S, quando o PUT da turma troca o titular para B, então as que não começaram e não têm substituto (inclusive a de horário alterado e a cancelada) ficam com B, com a mesma data, horário e cancelamento; a de S fica com S; a passada e a em andamento ficam com A.
- CA2 (R1, falha hoje): dado o professor A inativado com novo titular B para a turma, então as aulas que não começaram ficam com B e o painel de B mostra as próximas aulas.
- CA3 (R1, falha hoje): dada uma aula em que B era o substituto, quando B vira o titular, então a aula continua com B e deixa de ser substituição.
- CA4 (R2, falha hoje): dado o professor A inativado com "Escolher depois", então as aulas que não começaram ficam sem professor e **aparecem** com `teacher` nulo na agenda, no painel da aula, no Início do Administrador e na próxima aula do painel da turma, e com `teacherName` nulo no portal (Início e Agenda); as passadas continuam com o nome de A.
- CA5 (R2, falha hoje): dada uma turma ativa cujo titular está inativo, quando o gerador roda, então os dias que faltam são criados sem professor; quando a turma ganha o titular B, então todas as que não começaram ficam com B.
- CA6 (R2, falha hoje): dado X substituto numa aula de outra turma e professor de um Evento do tipo Aula, quando X é inativado, então as duas ficam sem professor, a primeira continua como substituição e o titular da outra turma não muda. Editar a aula sem informar professor continua dando 400 em `teacherId`; com um professor ativo que ensina a modalidade, 200.

**Turma desativada**
- CA7 (R3, falha hoje): dada uma turma com aulas passadas, uma em andamento e futuras (agendada, alterada, com substituto, cancelada à mão, cancelada por feriado), quando é desativada, então só as passadas e a em andamento ficam, a turma sai do aviso pendente do feriado (e o aviso some se era a única), e a auditoria `class.deactivated` traz quantas saíram.

**Horário**
- CA8 (R4, falha hoje): dada uma turma seg/qua/sex com uma aula cancelada à mão, uma com substituto, uma com horário alterado, uma levada para outra data e uma de feriado com "Dar aula mesmo assim", quando o horário muda, então cada uma fica como estava, nenhum dia de origem ganha outra aula e os demais dias têm uma aula no horário novo.
- CA9 (R4, falha hoje): dado um Recesso futuro da turma, quando o horário muda, então o dia tem uma aula só, no horário novo e Cancelada pelo Recesso; ao desfazer o Recesso, ela volta a Agendada no horário novo. Vale o mesmo para o feriado, sem o desfazer.
- CA10 (R4, falha hoje): dada a aula de hoje já iniciada (11:30), quando o horário muda para 19:00, então ela fica e hoje não ganha outra; dada a de hoje às 19:00, mudar para 18:00 a refaz; mudar para 10:00 (já passou) deixa hoje sem aula, em vez de criar uma já concluída.
- CA11 (R4, não regressão): trocar, acrescentar e retirar dia da semana criam e apagam só os dias certos, sem duplicar.
- CA12 (R4, não regressão): depois de cada mudança acima, o gerador diário cria 0 aulas.

**Modalidade**
- CA13 (R5, falha hoje): dada uma turma com um aluno (turma principal; outro caso, só outro horário; outro, bloqueado), quando o PUT troca a modalidade, então 409 `CONFLICT` com `fields[0].field = modalityId` e nada muda; com a matrícula encerrada ou sem aluno, 200.

**Concorrência**
- CA14a (R6, falha hoje): com a edição da turma aberta (titular e horário novos, sem commit), o gerador espera e, depois do commit, cria com o titular e o horário novos.
- CA14b (R6, falha hoje): duas edições seguidas da mesma turma: a segunda compara com o que a primeira gravou (`scheduleChanged` certo e aulas no horário final).
- CA14c (R6, falha hoje): editar a turma enquanto um professor é inativado não dá impasse.
- CA14d (R6, protege esta mudança): editar uma aula ou um Recesso enquanto o professor dela é inativado não dá impasse.

**Dados antigos, isolamento, telas, contrato**
- CA15 (R7): num esquema com os dados sujos de hoje, a migração, rodando como dono **sem** superusuário e sem `BYPASSRLS`, deixa 0 dias duplicados, 0 aulas futuras de turma desativada, 0 com professor inativo e 0 sem substituto com professor diferente do titular; as passadas e a em andamento ficam idênticas; o `force row level security` volta nas 5 tabelas.
- CA16 (não regressão): nada disso alcança aula de outra organização; Administrador fora do alcance continua recebendo 404, sem mudar aula.
- CA17 (R2, falha hoje): com a aula sem professor, Agenda, painel da aula, Início do Administrador, painel da turma, Início e Agenda do portal mostram "Professor a Definir"; "Editar aula" e "Corrigir professor" abrem com o professor em branco e só salvam depois da escolha; "Cancelar aula" funciona.
- CA18: contrato e especificação com os textos da seção 4.7 e 4.8; o mock recusa a modalidade e devolve professor nulo como o servidor.

## 4. Plano técnico

### 4.1 Modelo da aula (`lesson`)

| Fato | Como está gravado |
| --- | --- |
| Alterada à mão | `manually_edited = true`; `LessonWrite.update` (236-241) preenche `original_date` e `original_starts_at` na primeira vez. "Dar aula mesmo assim" (336) marca `manually_edited` **sem** preencher `original_*` |
| Com substituto | `substitute = true` (sempre junto com `manually_edited`). Aula de turma sem `substitute` é sempre do titular |
| Cancelada à mão | `cancelled = true`, `no_class_day_id` nulo (`LessonWrite.cancel`, 302). Não marca `manually_edited` e não há "reabrir" |
| Cancelada por Recesso | `cancelled = true`, `no_class_day_id` do Recesso, código `OTHER` (`NoClassDayWrite.cancel`, 71; desfazer é `release`, 78) |
| Cancelada por feriado | igual, com o dia de origem `HOLIDAY` e código `HOLIDAY` (`HolidayDays.ensure`, 74, ou já no gerador) |
| Evento do tipo Aula | `class_id` nulo |
| Dia de origem | `coalesce(original_date, lesson_date)`, a mesma expressão da V110 |

A turma tem um horário só para todos os dias (RN-TUR-01; `training_class_schedule` tem chave `(class_id, weekday)`), então "dois horários no mesmo dia" não existe: **no máximo uma aula por turma e dia**. Nenhuma tabela tem chave estrangeira para `lesson` (conferido no banco) e a remuneração do professor não depende de aula: apagar é seguro.

O que acontece com cada aula (o que já começou fica igual em todas as mudanças):

| Aula que não começou | Trocar titular | Inativar sem escolher outro | Desativar turma | Mudar horário |
| --- | --- | --- | --- | --- |
| Intocada | novo titular | sem professor | apagada | refeita no horário novo |
| Só dia ou horário alterado | novo titular; dia e hora ficam | sem professor | apagada | fica; o dia de origem não ganha outra |
| "Dar aula mesmo assim" | novo titular | sem professor | apagada | fica; sem outra no dia |
| Com substituto | fica; se o substituto virou titular, deixa de ser substituição | fica; se quem sai é o substituto, sem professor e ainda substituição | apagada | fica; uma só no dia |
| Cancelada à mão | novo titular, continua cancelada | sem professor, continua cancelada | apagada | fica cancelada; sem outra no dia |
| Cancelada por Recesso ou feriado | novo titular, continua cancelada | sem professor, continua cancelada | apagada; a turma sai do aviso pendente do feriado | refeita já Cancelada no horário novo |
| Alterada e depois coberta por Recesso | como a alterada | como a alterada | apagada | fica, cancelada pelo Recesso |
| Evento do tipo Aula | não muda | sem professor, se era dele | não muda | não muda |
| Passada, ou de hoje já iniciada | não muda | não muda | não muda | fica, e o dia não ganha outra |

### 4.2 Causa raiz

- **SPEC-01/ACA-02**: `TrainingClassWrite.update` (169) e `replaceHead` (203) gravam só `head_teacher_id`; ninguém atualiza `lesson.teacher_id`, copiado na geração. `TeacherDeactivation.deactivate` (105, 117) também não. `LessonGenerator` (28) grava `c.head_teacher_id` sem olhar `teacher.status`.
- **ACA-03**: `TrainingClassDeactivation.deactivate` (47) só muda `status`; o gerador para de criar, mas as 8 semanas prontas ficam.
- **ACA-04**: `LessonGenerator` (41) só reconhece o dia ocupado por `original_date` **e** `original_starts_at` iguais ao horário da turma. Com horário novo a comparação falha; a cancelada à mão e a de "Dar aula mesmo assim" nem têm `original_*`. `ClassScheduleChange` (45) também deixa a cancelada por Recesso ou feriado no horário velho, e o gerador cria outra no novo.
- **ACA-08**: `TrainingClassWrite.update` (169) grava `modality_id` sem olhar os alunos; só a tela trava o campo.
- **Leitura velha**: `update` (160) e `deactivate` (36) leem a turma **antes** do `for update`; duas edições seguidas comparam com o horário e o titular velhos.

Reproduzido com o código de hoje, em banco próprio: 16 aulas futuras com professor inativo; 16 de turma desativada; dia com a cancelada das 03:00 e outra agendada às 03:15; PUT 200 levando uma turma com 15 alunos de Jiu-Jitsu para Muay Thai. Numa turma seg/qua/sex com todos os casos da tabela, a mudança de horário deixa **10 dias com duas aulas** hoje e **0** com o SQL proposto.

### 4.3 Solução: `agenda/FutureLessons.java` (novo)

Um componente só para "o que acontece com as aulas que ainda não começaram". Dependências: `@Lazy JdbcClient`, `HolidayDays`, `Clock` (sem ciclo: o gerador passa a depender dele, e ele não depende do gerador). Todos os métodos rodam na transação de quem chama e filtram por `organization_id`.

```java
/** Ainda não começou, no relógio da unidade da aula. */
private static final String AHEAD = "u.organization_id = l.organization_id and u.id = l.unit_id "
        + "and (l.lesson_date + l.starts_at) > (cast(:now as timestamptz) at time zone u.timezone)";
```

com `:now` = `OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)`, como em `TrainingClasses.nextClass`.

- `int headChanged(UUID org, UUID classId, UUID headId)`:
  ```sql
  update lesson l set teacher_id = :head, substitute = false from unit u
  where l.organization_id = :org and l.class_id = :class and <AHEAD>
    and (l.teacher_id is null or l.substitute = (l.teacher_id = :head))
  ```
  A condição pega a aula sem professor, a sem substituto que não é do novo titular e a substituição de quem virou titular; a com outro substituto fica. **Só é chamado quando o titular muda**, para uma edição qualquer da turma não preencher a substituição que ficou sem professor (D7).
- `int teacherLeft(UUID org, UUID teacherId)`: `update lesson l set teacher_id = null from unit u where l.organization_id = :org and l.teacher_id = :teacher and <AHEAD>`. Não mexe em `substitute`.
- `int classDeactivated(UUID org, UUID unitId, UUID classId)`: `delete from lesson l using unit u where l.organization_id = :org and l.class_id = :class and <AHEAD>` e, em seguida, `holidays.refreshPending(org, unitId, hoje, hoje + LessonGenerator.DAYS - 1, agora)`, com hoje no fuso da unidade.
- Travas, na ordem única organização → turma → aula (seção 4.5):
  - `void lock(UUID org)`: `select id from organization where id = :org for key share`;
  - `void lockClasses(UUID org, UUID unitId, UUID classId)`: `lock(org)` e `select id from training_class where organization_id = :org and unit_id = :unit and status = 'ACTIVE' and (cast(:class as uuid) is null or id = :class) order by id for key share`;
  - `void lockLesson(UUID org, UUID lessonId)`: `lock(org)` e `select c.id from training_class c join lesson l on l.organization_id = c.organization_id and l.class_id = c.id where l.organization_id = :org and l.id = :id for key share of c` (vazio no Evento do tipo Aula).

### 4.4 Arquivos do back-end

- `agenda/LessonGenerator.java`
  - INSERT: `join teacher t on t.organization_id = c.organization_id and t.id = c.head_teacher_id`; professor gravado `case when t.status = 'ACTIVE' then t.id end`; no `where`, acrescentar `and (d.day + s.starts_at) > cast(:now as timestamp)` (relógio local da unidade) e trocar a linha 41 por `and not exists (select 1 from lesson e where e.organization_id = c.organization_id and e.class_id = c.id and coalesce(e.original_date, e.lesson_date) = d.day)`. O `on conflict do nothing` fica.
  - `insert` (84): começa por `future.lockClasses(org, unit.id(), classId)`, antes de `holidays.ensure`; passa `now` local.
  - Compara pelo **dia de origem**, não por qualquer aula no dia: senão uma reposição levada à mão para quarta tiraria a aula normal da quarta.
  - Custo medido com 200 turmas e 3 anos de aulas (97 mil linhas): 88 ms, contra 149 ms de hoje.
- `trainingclass/ClassScheduleChange.java` (45-46): apagar `not manually_edited and not substitute and (not cancelled or no_class_day_id is not null)` e ainda não iniciadas. A assinatura de `changed` fica (é espionada em `TrainingClassWriteIT`). Ajustar o comentário da classe.
- `trainingclass/TrainingClassWrite.java`
  - `update`: `future.lock(org)` → `select … for update` com `.optional()` → **só então** `classes.get(who, id)` (continua dando o 404 e o alcance, agora com leitura fresca). Depois do 409 de desativada e antes de `checkReferences`: se a modalidade muda e `classes.hasStudents(id)`, `throw new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("modalityId", "a turma tem alunos; a modalidade não muda")))`. Depois de `replaceChildren` e **antes** de `scheduleChange.changed`: se o titular mudou, `future.headChanged(...)`, com a contagem em `next.put("lessonsToNewHead", n)`.
  - `replaceHead`: depois do UPDATE, `future.headChanged(org, classId, newHeadId)` e a contagem na auditoria.
- `trainingclass/TrainingClasses.java`: novo `boolean hasStudents(UUID classId)`, com `status <> 'ENDED'` e a turma como principal ou em `enrollment_modality_class`. Não usar `activeStudents`, que só conta `ACTIVE`: a situação também pode ser `BLOCKED_OVERDUE` e `BLOCKED_MANAGEMENT`, e bloqueado continua na turma. `nextClass` (235, 241): `left join teacher` e professor nulo.
- `trainingclass/TrainingClassDeactivation.java`: mesma ordem (trava, depois lê); depois da linha 47, `future.classDeactivated(...)`; `removedLessons` no `after` da auditoria; corrigir o comentário "nada é apagado".
- `teacher/TeacherDeactivation.java`: depois da linha 117 (`status = 'INACTIVE'`), `future.teacherLeft(org, id)`; `"lessonsWithoutTeacher", n` no `Map.of` da auditoria (hoje 6 pares, o limite é 10). Pega titular sem troca, substituições e Eventos.
- `agenda/LessonWrite.java`: `update` (191), `cancel` (298) e `teachAnyway` (329) começam por `future.lockLesson(org, id)`, antes de `agenda.load`; `snapshot` (250, 259-267) aceita professor nulo (hoje dá `NullPointerException`). `clean` (106) continua exigindo `teacherId`.
- `agenda/NoClassDayWrite.java`: `update` (144) e `delete` (171), logo depois de `editable`, `future.lockClasses(org, s.unitId(), null)`. `create` não precisa: o INSERT do Recesso já pega a organização primeiro.
- Leitores do professor da aula, hoje com `join teacher` (a aula **sumiria** com professor nulo): `agenda/Agenda.java` 145/160 e 245/258 (usar o `ref(rs, id, name)` da linha 200), `home/AdministratorHome.java` 90/103, `student/PortalSchedule.java` 98, `student/PortalHome.java` 135. Passam a `left join`, com `Ref` ou nome nulo.

### 4.5 Concorrência

A auditoria e a aula têm chave estrangeira para `organization`, então toda gravação pede `KEY SHARE` da organização no fim; inativar professor trava a organização inteira (`for update`) no começo.

| Quem | Ordem hoje | Ordem nova |
| --- | --- | --- |
| Inativar professor | organização → turma | organização → turma → aulas |
| Editar ou desativar turma | turma → organização | organização → turma → aulas |
| Gerador | nada antes do INSERT | organização → turmas ativas da unidade → INSERT |
| Editar, cancelar aula, "Dar aula mesmo assim" | aula → organização | organização → turma da aula → aula |
| Editar, desfazer Recesso | aulas → organização | organização → turmas ativas da unidade → aulas |

Medido no banco: hoje o gerador espera a edição e grava 7 aulas com titular e horário velhos; com a trava, grava os novos. Editar turma × inativar professor dá "deadlock detected" **já hoje**. Editar aula × inativar professor passaria a dar impasse por causa deste item (a inativação passa a gravar aulas); com `for key share` antes, some. As travas funcionam com o papel da aplicação e RLS (outra organização: 0 linhas). `for key share` não bloqueia quem também só pede `key share`; só espera a inativação de professor e a edição da turma.

A edição da turma mantém `for update`: é o que faz a matrícula simultânea esperar, e disso dependem o CA13 e a recusa da desativação com aluno.

### 4.6 Migração `V<próximo livre>__lessons_follow_class.sql`

V140; conferir com `bash infra/scripts/numeracao.sh`. A rotina diária sozinha não arruma nada, porque nunca altera aula existente (D9). Rodada em dados sujos criados pela própria API, como superusuário e como dono comum sem `BYPASSRLS`, com o mesmo resultado: dias duplicados 38 → 0, futuras de turma desativada 44 → 0, com professor inativo 36 → 0, sem substituto com outro professor 138 → 0, passadas idênticas.

```sql
-- #1182: lessons that have not started follow the class (head, status, schedule). A lesson may have no teacher (RN-PRO-05).
-- Revert (manual): give a teacher to the lessons without one, then alter table lesson alter column teacher_id set not null. Removed lessons do not come back.
alter table lesson alter column teacher_id drop not null;

-- The owner may not have BYPASSRLS: without this it would see no rows.
alter table lesson no force row level security;
alter table training_class no force row level security;
alter table training_class_schedule no force row level security;
alter table teacher no force row level security;
alter table unit no force row level security;

-- 1. Inactive class: nothing ahead.
delete from lesson l using training_class c, unit u
where c.organization_id = l.organization_id and c.id = l.class_id and c.status = 'INACTIVE'
  and u.organization_id = l.organization_id and u.id = l.unit_id and (l.lesson_date + l.starts_at) > (now() at time zone u.timezone);

-- 2. A generated lesson nobody touched leaves when its day already has one cancelled, edited or given to a substitute by hand,
--    or when the class no longer has that day and time.
delete from lesson l using unit u
where u.organization_id = l.organization_id and u.id = l.unit_id and (l.lesson_date + l.starts_at) > (now() at time zone u.timezone)
  and l.class_id is not null and not l.manually_edited and not l.substitute and (not l.cancelled or l.no_class_day_id is not null)
  and (exists (select 1 from lesson k where k.class_id = l.class_id and k.id <> l.id and coalesce(k.original_date, k.lesson_date) = l.lesson_date
                 and (k.manually_edited or k.substitute or k.cancelled and k.no_class_day_id is null))
    or not exists (select 1 from training_class_schedule s where s.organization_id = l.organization_id and s.class_id = l.class_id
                 and s.weekday = extract(isodow from l.lesson_date) and s.starts_at = l.starts_at and s.ends_at = l.ends_at));

-- 3. The class head gives every lesson without a substitute; without an active head the lesson waits for one.
update lesson l set teacher_id = case when t.status = 'ACTIVE' then t.id end, substitute = false
from training_class c join teacher t on t.organization_id = c.organization_id and t.id = c.head_teacher_id, unit u
where c.organization_id = l.organization_id and c.id = l.class_id
  and u.organization_id = l.organization_id and u.id = l.unit_id and (l.lesson_date + l.starts_at) > (now() at time zone u.timezone)
  and (not l.substitute and l.teacher_id is distinct from case when t.status = 'ACTIVE' then t.id end
       or l.substitute and l.teacher_id = t.id and t.status = 'ACTIVE');

-- 4. Substitute or event teacher who left: still a substitution, waiting for a teacher.
update lesson l set teacher_id = null
from teacher t, unit u
where t.organization_id = l.organization_id and t.id = l.teacher_id and t.status = 'INACTIVE'
  and u.organization_id = l.organization_id and u.id = l.unit_id and (l.lesson_date + l.starts_at) > (now() at time zone u.timezone);

alter table unit force row level security;
alter table teacher force row level security;
alter table training_class_schedule force row level security;
alter table training_class force row level security;
alter table lesson force row level security;

-- The next start creates the days that are missing and redoes the pending holiday notices (DailyCatchUp).
delete from daily_task_run where task_name = 'lesson-generation';
```

Sem tabela nova: políticas e permissões não mudam. O precedente de tirar e devolver o `force` é o da V127 e da V128.

### 4.7 Contrato, mock e telas

`docs/openapi.yaml`:
- `PUT /classes/{id}` (3325): trocar "as aulas futuras e o comunicado são de outros itens" por "as aulas que ainda não começaram acompanham na mesma transação: mudou o horário, são refeitas, menos as canceladas à mão, as alteradas e as com substituto (RN-AGE-02); mudou o titular, passam a ele, menos as com substituto. O comunicado é de outro item. Trocar `modalityId` de turma com aluno dá 409 em `modalityId` (RN-TUR-01)". Completar a descrição do 409.
- `POST /classes/{id}/deactivate` (3360): "Muda `status` para `INACTIVE` e apaga, na mesma transação, as aulas da turma que ainda não começaram (RN-TUR-03); as demais ficam e a turma continua na lista e no painel."
- `POST /teachers/{id}/deactivate` (3690): acrescentar que as aulas que não começaram passam ao novo titular ou ficam com `teacher` nulo.
- Anuláveis, ainda obrigatórios: `teacher` em `AdministratorHomeLesson`, `AgendaLesson`, `LessonDetail` e `ClassDetail.nextClass`, no padrão `{ allOf: [{ $ref: '#/components/schemas/ClassRef' }], nullable: true, description: Nulo enquanto ninguém foi escolhido (RN-PRO-05). }`; `teacherName` em `PortalHomeLesson` e em `PortalSchedule.lessons`. `LessonEditInput.teacherId` continua obrigatório.

Telas (texto novo em `i18n/pt-BR.json`: `agenda.teacherPending` = "Professor a Definir"; `agenda.edit.teacherRequired` = "Escolha o professor da aula."):
- `features/agenda/useAgenda.ts` 22: `teacher: Choice | null`. `AgendaPage.tsx` 34, `CancelLessonDialog.tsx` 35: nome ou o texto. `LessonPanelPage.tsx` 144-148: sem professor, só o texto, sem avatar.
- `EditLessonDialog.tsx` 48, 55, 63, 86 e `CorrectTeacherDialog.tsx` 29, 34: começar com `lesson.teacher?.id ?? ""`; não pôr o professor nulo na lista; opção vazia no `Select` **só** quando a aula não tem professor; `validate` exige a escolha.
- `features/home/AdministratorHomePage.tsx` 36, 142; `features/classes/useClasses.ts` 51 e `nextClassText` em `ClassPanel.tsx`.
- Portal: `usePortalHome.ts` 40 e `usePortalSchedule.ts` 24 com `string | null`; `PortalNextLessons.tsx` 73; `PortalAgendaPage.tsx` 25 (só escreve "Professor substituto: …" quando há nome) e 34.
- `ClassFormPage.tsx` não muda: o 409 com `modalityId` já cai no campo (30, 205). Os textos de "Desativar Turma" e de mudança de horário ficam; passam a ser verdade.

Mock (`mocks/handlers.ts`): `mockLesson` (1434), `adhocLesson` (1385) e `nextClassOf` (1322) devolvem professor nulo quando ele está `INACTIVE` e a aula é futura (a passada mantém o nome); `applyEdit` (1420) e `teachesLesson` (1464) aceitam nulo; portal e Início do Administrador repassam o nulo; PUT de turma com `blocking` ou `scenario` com alunos e outra modalidade → 409 em `modalityId`. A turma 601 do teste `classes.msw.test.ts` (214) não tem aluno no cenário padrão e continua 200. Nenhuma turma ativa do cenário tem titular inativo: **nenhuma referência visual deve mudar**.

### 4.8 Especificação

- RN-TUR-01. Atual: "A modalidade da turma tem de estar oferecida pela unidade (RF-MOD-03), e a unidade não muda depois que a turma é criada." Novo: "A modalidade da turma tem de estar oferecida pela unidade (RF-MOD-03) e não muda enquanto a turma tiver aluno (matrícula ativa ou bloqueada, na turma principal ou em outro horário): o servidor recusa no campo. A unidade não muda depois que a turma é criada."
- RN-TUR-03. Acrescentar ao fim: "Desativar retira, na mesma transação, todas as aulas da turma que ainda não começaram, inclusive as canceladas, as alteradas à mão e as com substituto; as passadas e a que está em andamento ficam."
- RN-AGE-01. Acrescentar: "Cada turma tem no máximo uma aula por dia dos horários dela: o dia cuja aula foi cancelada, alterada, levada para outra data ou passada a um substituto não ganha outra, e a aula de hoje cujo horário já passou não é criada. Turma sem professor ativo (RN-PRO-05) continua com as 8 semanas de aulas, sem professor: a agenda e o portal mostram "Professor a Definir"."
- RN-AGE-02. Atual: "Mudar o horário da turma apaga e refaz só as aulas futuras Agendadas, não canceladas e não alteradas à mão; aula de hoje já iniciada não é tocada." Novo: "Mudar o horário da turma apaga e refaz só as aulas que ainda não começaram e que ninguém cancelou, alterou à mão nem passou a um substituto; a cancelada por Recesso ou feriado é refeita já Cancelada no horário novo. As demais ficam como estão, sem outra aula no mesmo dia, e a aula de hoje já iniciada não é tocada. Trocar o titular da turma passa a ele as aulas que ainda não começaram e não têm substituto; data, horário e cancelamento ficam." A última frase da regra fica como está.
- RN-PRO-05. Acrescentar depois de "mantém a turma sem titular.": "As aulas que ainda não começaram acompanham: as da turma com novo titular passam a ele; as da turma sem titular, as substituições e os Eventos do tipo Aula do professor inativado ficam sem professor ("Professor a Definir") até alguém escolher. As passadas continuam com o nome dele."
- "Dados", Aula (06): "professor da aula (vazio enquanto ninguém foi escolhido, RN-PRO-05)". RF-AGE-02 e RF-POR-04 (14): citar "Professor a Definir".
- "Pronto quando": no 06, "Nenhuma turma fica com duas aulas no mesmo dia depois de mudar o horário." e "Trocar o titular ou desativar a turma vale na hora para as aulas que ainda não começaram."; no 05, "Nenhuma aula que ainda não começou fica com professor inativo."

### 4.9 Onde a #1183 encaixa

Os avisos entram na mesma transação, com a contagem já devolvida: troca de professor em `FutureLessons.headChanged` e `teacherLeft`; turma desativada em `classDeactivated`; mudança de horário em `ClassScheduleChange.changed`. Este item não envia nada.

### 4.10 Quem mais usa o que muda

- `lesson.teacher_id` nulo, além dos leitores da 4.4: `student/StudentSimple.java` (48-70), `home/TeacherHome.java`, `teacher/Teachers.java` (261, 286), `agenda/NoClassDays.java` (162), os filtros `l.teacher_id in (…)` e `= :me` e a função de desfazer importação da V132 (141) **aguentam**: comparam, não juntam. O pacote `communication` não lê `lesson`.
- `LessonGenerator`: tarefa diária, partida do servidor (`DailyCatchUp`), criar turma e mudar horário. Todos ganham a trava e a regra de uma por dia.
- `replaceHead`: só `TeacherDeactivation`. `ClassScheduleChange.changed`: só `TrainingClassWrite.update`.
- Não há reativação de turma nem de professor.

### 4.11 Testes que existem

- **Quebra, porque fixa o defeito**: `agenda/HolidayDaysIT.teachAnywayFlow`, última linha (215), que espera a segunda aula das 18:00 no Natal. Passa a exigir que a aula `la` seja a única do dia.
- Lidos e devem seguir verdes: `LessonGenerationIT` (`deleted: 6`, `created: 8`), o resto de `HolidayDaysIT`, `AgendaLessonEditIT`, `NoClassDayReadIT`, `NoClassDayUndoIT`, `RecessIT`, `TrainingClassWriteIT`, `TrainingClassDetailIT`, `TeacherDeactivationIT`, `SeedDataIT`, `AgendaIT`, `AgendaLessonIT`.
- Nenhum teste constrói à mão os serviços que ganham dependência (`AdministratorHomeIT` constrói `AdministratorHome`, cujo construtor não muda).

### 4.12 Riscos

- Quem usou "esta e as seguintes" tem todas as 8 semanas marcadas como alteradas: mudar o horário da turma só aparece depois delas. É a regra; antes o dia ficava duplicado.
- Aula levada à mão para um dia que **depois** vira dia da turma: esse dia fica com as duas (a reposição e a normal). Aceito (D5).
- Front novo com API antiga funciona; API nova com front antigo quebra a tela só se já houver aula sem professor. Os dois saem no mesmo PR.
- Conflito de arquivo com #1183, #1184 e #1185.
- Isolamento: toda consulta nova filtra `organization_id`; a trava não revela turma de outra organização (RLS) e o 404 continua vindo de `classes.get`.

## 5. Tarefas

Prova do back-end: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`. O teste de cada critério é escrito primeiro.

**Etapa 1: servidor (titular, desativação, horário, modalidade, travas)**
- [x] T1: `FutureLessons` com `lock`, `lockClasses`, `lockLesson`, `headChanged` e `classDeactivated`; `TrainingClassWrite` (ordem da leitura, titular), `replaceHead`, `TrainingClassDeactivation` — cobre CA1, CA2, CA3, CA7, CA16 — prova: `FutureLessonsIT` (novo, estende `AgendaBase`), `TrainingClassDetailIT`, `TeacherDeactivationIT`
- [x] T2: gerador (uma por dia de origem, hora já passada) e `ClassScheduleChange`; ajustar `HolidayDaysIT.teachAnywayFlow` — cobre CA8 a CA12 — prova: `ClassTimeChangeIT` (novo), `LessonGenerationIT`, `HolidayDaysIT`, `NoClassDayReadIT`, `NoClassDayUndoIT`, `RecessIT`
- [x] T3: `hasStudents` e o 409 da modalidade — cobre CA13 — prova: `TrainingClassWriteIT` (aluno com `EnrollmentFixtures.enroll`)
- [x] T4: travas no gerador, em `LessonWrite` e em `NoClassDayWrite` — cobre CA14a a CA14d — prova: `FutureLessonsConcurrencyIT` (novo; molde `billing/ReminderRaceIT`, esperando `wait_event_type = 'Lock'`), `AgendaLessonEditIT`, `AgendaLessonCancelIT`, `NoClassDayWriteIT`

**Etapa 2: aula sem professor, dados e telas**
- [x] T5: migração — cobre CA15 — prova: `LessonsFollowClassMigrationIT` (novo; molde `payment/CheckoutMigrationIT`) e `bash infra/scripts/numeracao.sh`
- [x] T6: `teacherLeft`, professor nulo no gerador, leitores e `snapshot` — cobre CA4, CA5, CA6 — prova: `FutureLessonsIT`, `LessonGenerationIT`, `AgendaIT`, `AgendaLessonIT`, `AdministratorHomeIT`, `PortalHomeIT`, `PortalScheduleIT`, `TrainingClassDetailIT`, `SeedDataIT`
- [x] T7: contrato — cobre CA18 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T8: mock, tipos, telas e textos — cobre CA17, CA18 — prova, em `frontend/`: `npm run lint`, `npm run typecheck`, `npx vitest related <arquivos das telas> --run` e os testes `agenda.msw`, `classes.msw`, `portal-home.msw`, `portal-schedule.msw`, `administrator-home.msw`
- [x] T9: especificação (4.8) — cobre CA18 — prova: leitura do diff

Na verificação: `npm run e2e:full -- agenda.spec.ts turmas.spec.ts professores.spec.ts portal-agenda.spec.ts portal-inicio.spec.ts inicio-administrador.spec.ts` e o visual dessas telas sem `--update-snapshots`.
Telas que este item pode mudar: Agenda, painel da aula (com Editar, Cancelar e Corrigir), Início do Administrador, painel da turma, Início e Agenda do portal.

## 6. Decisões

- **D1 (muda o comportamento e tela; aprovada, opção A)**: o que mostram as aulas da turma que ficou sem titular ("Escolher depois").
  - **A, escolhida**: a aula fica sem professor (`teacher_id` nulo) e as telas mostram "Professor a Definir". Motivo: é a única que cumpre junto a RN-PRO-05 (turma sem titular; inativo não é aceito em aula), a RN-AGE-01 (sempre 8 semanas) e "o gerador não cria aula com professor inativo". Custo: `drop not null`, 6 consultas, contrato e as telas.
  - **B, plano de recuo só de servidor (não usado)**: sem `drop not null`; o gerador pula a turma sem titular ativo (`and t.status = 'ACTIVE'`); ao ganhar titular, `headChanged` seguido de `generator.generateClass` completa os dias; `teacherLeft` só devolve ao titular ativo as substituições de quem saiu. As aulas prontas seguem com o nome de quem saiu e a turma fica sem aulas novas até a escolha. Atende o "Pronto quando" da issue, mas não a RN-AGE-01. Saem T7 (parte do nulo), T8 (menos a modalidade no mock), CA4, CA17 e os passos 3 e 4 da migração mudam.
  - Descartadas: esconder o nome na leitura quando o professor está inativo (cada tela teria de lembrar); exigir novo titular (contraria "Escolher depois"); apagar as aulas (o aluno acharia que não há aula).
- **D2 (muda o comportamento; aprovada)**: a aula só com dia ou horário alterado também passa ao novo titular. O "Pronto quando" diz "as alteradas à mão ficam": fica o que foi alterado (dia e hora). Motivo: ela era do titular por ser do titular, não por escolha; deixá-la com quem saiu recria o defeito. Alternativa: manter o professor antigo, descartada.
- **D3 (muda o comportamento)**: desativar a turma **apaga** as aulas futuras. Motivo: ninguém referencia `lesson`; a RN-TUR-03 manda sair da agenda; cancelar encheria agenda e portal por 8 semanas e dispararia, na #1183, um e-mail por aula. O histórico fica.
- **D4 (muda o comportamento)**: a cancelada por Recesso ou feriado em que ninguém mexeu é refeita no horário novo, para voltar certa ao desfazer o Recesso.
- **D5**: uma aula por dia comparada pelo dia de origem, não por qualquer aula do dia.
- **D6 (muda o comportamento)**: a aula de hoje cujo horário já passou não é criada, nem ao criar a turma. Motivo: nasceria "Concluída" sem ter existido.
- **D7 (muda o comportamento)**: a substituição de quem saiu fica sem professor e continua substituição até alguém escolher, ou até a turma trocar de titular. Motivo: o titular estava ausente nesse dia; devolver a ele seria palpite.
- **D8 (muda a API)**: 409 `CONFLICT` com o campo `modalityId`, sem código novo. Aluno é quem tem matrícula não encerrada, na turma principal ou em outro horário; bloqueado conta.
- **D9**: dados antigos por migração. Motivo: a rotina diária nunca altera aula existente.
- **D10**: avisos ficam na #1183.
- **D11 (texto)**: "Professor a Definir", com as maiúsculas dos rótulos atuais ("Professor da Aula", "Escolher Depois").
- **D12**: contagens nas auditorias que já existem, sem ação nova.

### O que muda para quem usa

- **Trocar o titular da turma:** as aulas que ainda não começaram passam a ele na hora, inclusive as que só mudaram de dia ou horário. As que têm substituto ficam.
- **Desativar a turma:** as aulas que ainda não começaram somem da agenda e do portal. As passadas ficam.
- **Inativar o professor sem escolher outro:** as aulas dele que ainda não começaram, as substituições e os Eventos do tipo Aula mostram "Professor a Definir" até alguém escolher. "Editar Aula" e "Corrigir Professor" exigem a escolha.
- **Mudar o horário da turma:** nenhum dia fica com duas aulas. A cancelada por Recesso ou feriado é refeita no horário novo, já cancelada; a cancelada à mão, a alterada e a com substituto ficam como estão.
- **Criar turma ou mudar o horário hoje:** a aula de hoje cujo horário já passou não é criada.
- **Trocar a modalidade de turma com aluno:** o servidor recusa e o formulário mostra o erro no campo.
- **Aulas que já estavam erradas** são acertadas pela migração, sem mexer nas passadas nem na que está em andamento.

## Construção

Os testes foram escritos antes e rodados contra o código sem a correção, numa rodada só de cada lado:

- **Back-end, antes:** 65 testes, 24 falhas (`FutureLessonsIT` 7 de 8, `ClassTimeChangeIT` 5 de 6, `FutureLessonsConcurrencyIT` 7 de 7, `HolidayDaysIT.teachAnywayFlow`, `TrainingClassWriteIT.modalityLockedByStudents`, `PortalHomeIT`, `PortalScheduleIT` e `LessonsFollowClassMigrationIT`). A da migração falhou por erro do próprio teste (nome de coluna de `daily_task_run`), corrigido depois: ela não foi vista falhar pelo defeito.
- **Front-end, antes:** 13 falhas nos casos marcados com `#1182`.

Depois da correção:

- [x] T1 (CA1, CA2, CA3, CA7, CA16): `FutureLessonsIT` 8, `TrainingClassDetailIT` 8, `TeacherDeactivationIT` 8.
- [x] T2 (CA8 a CA12): `ClassTimeChangeIT` 6, `LessonGenerationIT` 5, `HolidayDaysIT` 9, `NoClassDayReadIT` 4, `NoClassDayUndoIT` 3, `RecessIT` 4. A última linha de `teachAnywayFlow` fixava o defeito (duas aulas no Natal) e passou a exigir uma.
- [x] T3 (CA13): `TrainingClassWriteIT` 16.
- [x] T4 (CA14a a CA14d): `FutureLessonsConcurrencyIT` 7, `AgendaLessonEditIT` 8, `AgendaLessonCancelIT` 2, `NoClassDayWriteIT` 7. A ordem é garantida esperando a trava aparecer em `pg_stat_activity`, sem `sleep`.
- [x] T5 (CA15): `LessonsFollowClassMigrationIT` 1, com dono sem superusuário e sem `BYPASSRLS`; `numeracao.sh` sem repetição.
- [x] T6 (CA4, CA5, CA6): `FutureLessonsIT`, `AgendaIT` 5, `AgendaLessonIT` 6, `AdministratorHomeIT` 8, `PortalHomeIT` 8, `PortalScheduleIT` 10, `SeedDataIT` 30.
- [x] T7 (CA18): `OpenApiContractTest` 4, `ContractRoutesTest` 3.
- [x] T8 (CA17, CA18): testes das telas e do MSW, 635 em 53 arquivos.
- [x] T9 (CA18): RN-TUR-01, RN-TUR-03, RN-AGE-01, RN-AGE-02, RF-AGE-02, RN-PRO-05 e RF-POR-04.

Regressão do item, antes de trazer a branch do épico: 203 testes de integração e 14 unitários, 0 falhas. Rodada final, com a branch do épico (#1172, V139) trazida: 104 de integração e 14 unitários; `lint`, `typecheck` e `build`; `test:estrutura` 1020; Vitest 117; e2e de `agenda`, `turmas`, `professores`, `portal-agenda`, `portal-inicio` e `inicio-administrador` 39; visual das telas do item e vizinhas 168. Tudo passou e **nenhuma referência visual mudou**.

Rotas e telas: segue o padrão de rotas e telas (nenhuma rota nova; `test:estrutura` verde). Axe nos dois temas no painel da aula sem professor; o cartão da Agenda em 1280 e 360 px.

### Desvios do plano

- `LessonWrite.create` também pede a trava da organização: sem ela, um Evento do tipo Aula criado durante a inativação ficava com o professor inativo. Agora responde 422.
- `NoClassDayWrite.create` também trava as turmas da unidade: sem isso, o Recesso criado durante a mudança de horário não cancelava as aulas novas.
- `Choice`, em `useAgenda.ts`, passou a ser exportado, para `useLesson.ts` não herdar o professor nulo nos outros campos.
- O item tem um terceiro commit, só com este arquivo, porque a rodada final é depois de trazer a branch do épico.

### Não coberto

- O e2e não tem caso de "Professor a Definir"; a prova das telas é do Vitest e a do servidor, dos ITs.
- A suíte inteira do back-end, do front, do e2e e do visual fica para o CI.


## Verificação

### Rodada 1 — OK

- Leitura do diff do servidor e da V140: só aulas que ainda não começaram, no fuso da unidade, são tocadas; a ordem das travas (organização, turma, aula) é a mesma em todos os caminhos; nenhuma tabela referencia `lesson`; a chave de `training_class_schedule` já garante um horário por dia, então "uma aula por dia" não perde nenhuma; o `force` da RLS volta nas cinco tabelas.
- Prova aceita: a rodada feita depois de trazer a branch do épico, com e2e e visual das telas do item.
