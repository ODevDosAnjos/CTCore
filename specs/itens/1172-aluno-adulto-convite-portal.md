# 1172 — Aluno adulto: aceitar o convite liga a conta do portal ao cadastro

Origem: issue #1172 (épico #1170, achados ALU-01 e COM-07). Branch: `item/1172-aluno-adulto-convite-portal`.
Tempos: especificar não registrado · construir não registrado (o relógio inclui a espera da fila de testes) · verificar 5 (regressão contada na construção) · entregar 3

Tamanho: cabe num PR revisável. No back-end, 1 classe nova, 5 alteradas e 1 migração; mais especificação, contrato, 2 arquivos do front (textos e um tipo) e testes. Sem divisão em etapas.
As linhas citadas são da `dev` em `e269cdf0`, anterior à branch do épico; o que mudou desde então está em "Construção". Plano aprovado pela coordenação do épico em 26/12/2026, com D1 a D10 nas opções recomendadas. Caminhos curtos (`student/…`) ficam em `backend/src/main/java/br/com/ctcore/`; os de teste, em `backend/src/test/java/br/com/ctcore/`.

## 1. Objetivo

O aluno adulto que aceita o convite passa a ver no portal o próprio cadastro: termo, cobranças, agenda, avisos e carteirinha. Para isso o sistema grava `student.account_id`, que hoje só o seed e os testes preenchem. Pela mesma coluna, passam a funcionar para o adulto o fim do acesso do ex-aluno, a troca de e-mail confirmada e o pedido de exclusão da conta.

Fora do escopo:
- convidar o adulto pela ficha e cancelar o convite que foi para o e-mail anterior (#1178);
- encerrar o acesso e apagar o login na anonimização (#1189);
- impedir que um responsável seja ligado depois com o e-mail de um aluno adulto (D8);
- os convites da importação (#153, #154), que devem chamar o mesmo método deste item;
- trocar, nos outros testes, a coluna gravada à mão (D10; #1194);
- tirar o acesso de um aluno adulto: não existe ação para isso hoje, e nenhum item do épico a prevê (ver "Riscos").

## 2. Requisitos

- R1: ao emitir o convite do aluno adulto, o sistema liga a conta ao cadastro na mesma transação. Vale para matrícula nova, matrícula de aluno já cadastrado e cadastro rápido, com conta nova ou que já existia.
- R2: depois do aceite, o adulto vê o próprio termo e, com o termo aceito, o resto do portal com os dados dele.
- R3: em cada organização, uma conta é de um aluno adulto só. E-mail que já é da conta de outra pessoa da academia (outro aluno adulto, ou responsável com outro CPF) não gera convite: a matrícula é gravada e a gestão é avisada.
- R4: a ficha e "copiar link do convite" usam a conta ligada ao cadastro, não o e-mail.
- R5: trocar o e-mail depois do aceite mantém a ligação; trocar na ficha antes do aceite a desfaz.
- R6: o acesso do ex-aluno adulto termina no prazo e volta na matrícula nova; a troca de e-mail confirmada pela conta chega ao cadastro.
- R7: a migração liga os adultos já convidados quando não há dúvida de quem é a conta; os duvidosos ficam sem ligação.
- R8: a ligação fica na auditoria, sem e-mail nem CPF; a especificação e o contrato descrevem R1 a R5.

## 3. Critérios de aceite

"Falha hoje" quer dizer que o teste precisa falhar antes da correção.

R1 e R2:
- CA1 (falha hoje): dado um adulto com e-mail matriculado por `POST /enrollments/conclude`, quando ele aceita o convite por `POST /auth/invitations/{code}/accept`, então `GET /portal/students` responde 403 `TERM_PENDING`, `GET /portal/term` traz o termo dele e, depois do aceite do termo, `GET /portal/students` traz só ele e `GET /portal/finance` traz a cobrança da matrícula. Nenhum passo grava `account_id` por SQL. Hoje termo, alunos e cobranças vêm vazios.
- CA2 (falha hoje): dada uma pessoa com acesso de aluno em outra organização, quando é matriculada nesta com o mesmo e-mail e aceita com a senha que já tem, então a mesma conta fica ligada aos dois cadastros e a sessão de cada organização mostra só a ficha dela.
- CA3 (falha hoje): dado um responsável com acesso ativo, quando ele mesmo é matriculado com o mesmo CPF e e-mail e aceita, então os cartões do portal trazem ele ("Você") e o filho, tanto na sessão de Aluno quanto na de Responsável.
- CA4 (falha hoje): dado o cadastro rápido de um adulto com e-mail, com ou sem modalidade, então a conta fica ligada; o aceite pelo link copiado da ficha abre o portal com esse aluno.

R3:
- CA5 (falha hoje): dado um adulto convidado, quando outro adulto é matriculado com o mesmo e-mail (escrito em maiúsculas), então a resposta é 201 com `inviteStatus` `EMAIL_IN_USE`, nenhum e-mail sai, o convite do primeiro continua válido e com o nome dele, a ficha do segundo não mostra acesso e "copiar link" do segundo dá 409. Se o primeiro já aceitou, o resultado é o mesmo. No cadastro rápido com os dois no mesmo lote, a resposta é 201 e só o primeiro fica ligado.
- CA6 (falha hoje): dado um responsável com acesso ativo, quando um adulto é matriculado com o e-mail dele e outro CPF, então vem `EMAIL_IN_USE`. No cadastro rápido, que não tem CPF, o adulto é gravado sem ligação. Nos dois casos, a conta do responsável não ganha vínculo de Aluno e a sessão dele continua igual.
- CA7 (falha hoje): dado o índice novo, então o banco recusa dois cadastros da mesma organização com a mesma conta e aceita em organizações diferentes.

R4 e R5:
- CA8 (falha hoje): dado um adulto que aceitou, quando a gestão troca o e-mail na ficha, então `portalAccess` continua `ACTIVE`, "copiar link" responde `ALREADY_LINKED` e o portal continua com os dados dele. Hoje a ficha perde o acesso.
- CA9 (falha hoje): dado um adulto convidado que ainda não aceitou, quando o e-mail é trocado na ficha, então a ligação é desfeita, `student.updated` guarda a conta anterior e a ficha fica sem acesso; quem aceita o convite antigo não vê nada; a matrícula seguinte convida o e-mail novo e liga a conta nova. Mudar só maiúsculas ou editar outro campo não desfaz.

R6:
- CA10 (falha hoje): dado um adulto que aceitou, com a modalidade encerrada e sem cobrança em aberto, quando `RetentionAccessJob.runOnce()` roda antes do prazo, então o acesso continua; depois do prazo, o vínculo de Aluno fica `ENDED`. Na matrícula nova ele volta a `ACTIVE`, com `EXISTING_ACCOUNT` e sem convite novo.
- CA11 (falha hoje): dado um adulto que aceitou, quando confirma a troca de e-mail da conta, então `student.email` recebe o e-mail novo e a ligação continua.

R7:
- CA12 (falha hoje): dado um banco na versão anterior, cujo dono das tabelas não é superusuário nem tem `BYPASSRLS`, quando a migração roda, então ficam ligados: o adulto com acesso ativo, o convidado que não aceitou, o responsável que treina com o mesmo CPF e a mesma pessoa em duas organizações. Ficam sem ligação: dois adultos da organização com o mesmo e-mail, o adulto com e-mail de responsável de outro CPF, o menor, o anonimizado e o adulto cujo único vínculo de Aluno está encerrado. Ligação que já existia não muda, e as três tabelas continuam com `force row level security`.

R8:
- CA13 (falha hoje): dado o CA1, então há um `student.access_granted` com `accountId` e `linkId`, sem e-mail nem CPF, e o histórico da ficha o mostra como "Acesso ao Portal Liberado". Matricular de novo com a mesma conta não grava outro.
- CA14 (falha hoje): dado `EMAIL_IN_USE`, então a última etapa da matrícula mostra "Sem convite: este e-mail já é de outra pessoa da academia no portal. Troque o e-mail na ficha do aluno."
- CA15 (não regressão): menor continua `MINOR`; sem e-mail, `NO_EMAIL`; com acesso ativo, `EXISTING_ACCOUNT`; falha de envio, `FAILED`. A gestão de outra organização recebe 404 na ficha e no link do convite.
- CA16: RN-ACE-28, RN-MAT-08, RF-MAT-06 e o contrato dizem o que o sistema faz.

## 4. Plano técnico

### Causa raiz

- Nenhum código de produção grava `student.account_id`. Os itens 54, 61 e 67 deixaram a ligação para o aceite, e nenhum a fez. A matrícula (`student/EnrollmentConclusion.java:348-356`) e o cadastro rápido (`student/StudentQuickRegistration.java:240-242`) chamam `InviteService.inviteStudent` e descartam o `accountId` que ele devolve.
- O aceite não tem como corrigir: o convite guarda conta, vínculo e organização, mas não o aluno (`identity/InviteService.java:384-423`).
- Todas as leituras do portal usam a coluna (lista em "Quem mais usa"). Já a ficha (`student/StudentRecords.java:148-153`) e o link do convite (`student/StudentGuardians.java:299-313`) procuram a conta pelo e-mail. Por isso a ficha mostra "acesso ativo" de quem vê o portal vazio, e mostra o mesmo acesso para todos os adultos que têm aquele e-mail.

### Solução

Gravar a ligação **ao emitir o convite**, por quem sabe de qual aluno se trata, na mesma transação. É o que o sistema já faz com o responsável (`student/StudentGuardians.java:167-171`) e com o professor (`teacher/TeacherAccess.java:95-98`). O acesso continua dependendo do aceite, porque a sessão exige vínculo ativo. `InviteService` não muda, então não há conflito com a #1171.

Alternativas descartadas:
- ligar no aceite, procurando o aluno pelo e-mail: o e-mail se repete e pode mudar entre o convite e o aceite, e quem já tem vínculo ativo não passa por aceite;
- guardar `student_id` no convite: coluna nova e mais pontos de escrita, sem ganho sobre gravar direto no aluno;
- duas fichas de adulto na mesma conta: um veria as cobranças e aceitaria o termo do outro.

### Arquivos do back-end

**`student/StudentAccess.java` (novo).** Única entrada para convidar o aluno adulto. Recebe `@Lazy JdbcClient`, `InviteService` e `AuditService`. Fica fora de `EnrollmentConclusion` e de `StudentGuardians` para a #1178 e a importação poderem chamar sem dependência circular.

```java
/** RN-ACE-28: a conta do aluno adulto é ligada ao cadastro ao emitir o convite; entrar depende do aceite. Sempre dentro da transação da organização. */
@Component
class StudentAccess {
    /** status: SENT (com o código, para quem envia o e-mail), EXISTING_ACCOUNT, MINOR, NO_EMAIL ou EMAIL_IN_USE. */
    record Invite(String status, String code) {}

    /** Conta ligada ao cadastro e a situação do vínculo de Aluno dela na organização (NONE se não há vínculo). */
    record Linked(UUID accountId, String status) {}

    Optional<Linked> of(UUID org, UUID studentId) {
        return jdbc.sql("select s.account_id, coalesce(l.status, 'NONE') from student s left join account_link l on l.organization_id = s.organization_id "
                + "and l.account_id = s.account_id and l.role = 'STUDENT' where s.organization_id = :org and s.id = :id and s.account_id is not null")…
    }

    Invite invite(AccountPrincipal who, Students.Detail student, String ip) {
        if (student.minor()) return new Invite("MINOR", null);
        if (student.email() == null || student.email().isBlank()) return new Invite("NO_EMAIL", null);
        UUID org = who.organizationId();
        Linked current = of(org, student.id()).orElse(null);
        if (current != null && current.status().equals("ACTIVE")) return new Invite("EXISTING_ACCOUNT", null); // mesmo com outro e-mail na ficha
        UUID known = …"select id from account where lower(email) = lower(:e)" com student.email().strip()…;
        boolean same = current != null && current.accountId().equals(known);
        if (known != null && !same && someoneElse(org, student, known)) return new Invite("EMAIL_IN_USE", null); // nada criado, nada cancelado
        var issued = invites.inviteStudent(new Inviter(who.accountId(), who.role(), who.units()), org, student.email(), student.name());
        if (!same) {
            // update student set account_id = :a where organization_id = :org and id = :id
            // auditoria "student.access_granted" na entidade "student", unidade de cadastro, depois = {accountId, linkId}
        }
        return issued.code() == null ? new Invite("EXISTING_ACCOUNT", null) : new Invite("SENT", issued.code());
    }

    /** A conta já é de outra pessoa da organização. Responsável sem CPF igual ao do aluno conta como outra pessoa (D2). */
    private boolean someoneElse(UUID org, Students.Detail student, UUID account) {
        // select exists (select 1 from student o where o.organization_id = :org and o.account_id = :a and o.id <> :id)
        //     or exists (select 1 from guardian g where g.organization_id = :org and g.account_id = :a and g.cpf is distinct from :cpf)
        // :cpf com Types.VARCHAR, porque pode ser nulo
    }

    /** O convite ainda não aceito era do e-mail anterior: solta a conta e a devolve para a auditoria. Vínculo ativo ou encerrado não é tocado. */
    Optional<UUID> dropPending(UUID org, UUID studentId)
}
```

A conferência vem antes de `inviteStudent` porque ele cancela o convite aberto da mesma conta (`identity/InviteService.java:221-237`). É isso que hoje derruba o convite do primeiro adulto.

**`student/EnrollmentConclusion.java`**: `concludeInside` (`:336`) chama `access.invite(who, student, ip)`, preenche `mail[0]` e `mail[1]` só quando há código e usa `status` na resposta. Sai o método `invite` (`:347-356`) e o comentário de `inviteStatus` (`:84`) ganha `EMAIL_IN_USE`. `InviteService` continua na classe, para `afterCommit`.

**`student/StudentQuickRegistration.java`**: `apply` guarda o `Students.Detail` devolvido por `registration.insert`, e o ramo sem modalidade (`:240-242`) vira `else { access.invite(who, student, ip); }`. Sai a dependência de `InviteService`. Continua sem enviar e-mail.

**`student/StudentRecords.java`**: `portalAccess` (`:147-153`) devolve o `status` de `access.of(...)` quando é `PENDING` ou `ACTIVE`; menor continua nulo.

**`student/StudentGuardians.java`**: `copyStudentInviteLink` (`:299-313`) usa `access.of(...)`. Menor, sem conta ou vínculo encerrado: 409 `CONFLICT`. Ativo: `ALREADY_LINKED`. Pendente: `invites.copyStudentLink` com a conta ligada, como hoje.

**`student/StudentEdit.java`**: em `apply`, entre o `update` (`:102-110`) e a auditoria (`:111`), se o aluno deixou de ser adulto ou o e-mail mudou (comparando sem espaços nem maiúsculas), chama `access.dropPending`. Se soltou uma conta, põe `accountId` em `before` e `accountId = null` em `after` do mesmo `student.updated`. O e-mail e o CPF do adulto são obrigatórios nesta tela (`student/StudentRegistration.java:109-113`), então o e-mail dele só pode ser trocado, nunca apagado.

### Migração `V139__student_account.sql`

A V137 é da #1190 e a V138, da #1196. O papel da aplicação já pode atualizar `student`; não há permissão nem política nova.

```sql
-- Issue 1172 (RN-ACE-28): the portal account of an adult student is linked to the registration when the invite is issued. Links the adults invited before
-- this change, pending invites included (accepting never writes this column). Ambiguous cases stay unlinked: two adults of the organization with the same
-- e-mail, or an account that belongs to a guardian with another CPF.
-- Revert (manual): drop index student_org_account (the links written here are the right ones and stay).

-- Só durante a cópia: o dono das tabelas também é barrado pela política com "force" (como na V115).
alter table student no force row level security;
alter table guardian no force row level security;
alter table account_link no force row level security;

with candidate as (
    select s.id as student_id, s.organization_id, s.cpf, a.id as account_id, count(*) over (partition by s.organization_id, a.id) as adults
    from student s
    join account a on lower(btrim(a.email)) = lower(btrim(s.email))
    join account_link l on l.account_id = a.id and l.organization_id = s.organization_id and l.role = 'STUDENT' and l.status in ('PENDING', 'ACTIVE')
    where s.anonymized_at is null
      and s.birth_date <= ((now() at time zone 'America/Sao_Paulo')::date - interval '18 years')::date
)
update student s set account_id = c.account_id
from candidate c
where s.id = c.student_id and s.account_id is null and c.adults = 1
  and not exists (select 1 from student o where o.organization_id = c.organization_id and o.account_id = c.account_id)
  and not exists (select 1 from guardian g where g.organization_id = c.organization_id and g.account_id = c.account_id and g.cpf is distinct from c.cpf);

alter table account_link force row level security;
alter table guardian force row level security;
alter table student force row level security;

create unique index student_org_account on student (organization_id, account_id) where account_id is not null;
```

O índice é igual ao do professor (`teacher_org_account`): garante R3 quando dois pedidos chegam juntos e serve às leituras do portal.

Os casos ambíguos não são adivinhados. Ficam como hoje e se resolvem por pessoa: a gestão corrige o e-mail de quem está com o e-mail do outro, e a próxima matrícula (ou o convite da #1178) liga. Para listá-los:

```sql
select a.email, l.status from account_link l join account a on a.id = l.account_id
where l.role = 'STUDENT' and l.status in ('PENDING', 'ACTIVE')
  and not exists (select 1 from student s where s.organization_id = l.organization_id and s.account_id = l.account_id);
```

### Contrato, mock e telas

- `docs/openapi.yaml`:
  - `:10776`: `EMAIL_IN_USE` no `enum` de `inviteStatus`;
  - `:4833-4835` (concluir matrícula): "…conta ativa (`EXISTING_ACCOUNT`), sem e-mail (`NO_EMAIL`) e e-mail que já é da conta de outra pessoa da academia (`EMAIL_IN_USE`, RN-ACE-28) também não.", e `student.access_granted` na lista do que é gravado;
  - `:4356-4357` (cadastro rápido): "sem e-mail, ou com e-mail que já é de outra pessoa da academia no portal (RN-ACE-28), sem convite", e `student.access_granted` na lista de `:4360`;
  - `:4447-4452` (`PUT /students/{id}`): "Trocar o e-mail do adulto que ainda não aceitou o convite desfaz a ligação com a conta convidada (RN-ACE-28)";
  - `:10956` (`portalAccess`): "pela conta ligada ao cadastro (RN-ACE-28)".
- MSW: nada muda. `frontend/src/mocks/handlers.ts:2250` só devolve `MINOR`, `SENT` e `NO_EMAIL`, que continuam valendo. Não há cliente gerado a partir do contrato.
- Front, só texto e tipo:
  - `frontend/src/features/students/enrollment-wizard/types.ts:78`: `EMAIL_IN_USE` em `InviteStatus`;
  - `frontend/src/i18n/pt-BR.json`: `enrollmentWizard.done.invite.EMAIL_IN_USE` (texto do CA14) e `students.record.history.actions.student_access_granted` = "Acesso ao Portal Liberado";
  - `StepDone.tsx:38-44` já monta o texto pela situação e não muda. `status-tone.ts` também não: esta tela não usa tom para a situação do convite.
- Telas que este item pode mudar: a última etapa da Nova matrícula e o histórico da ficha, só por esses textos. Nenhuma referência visual muda.
- Auditoria: `student.access_granted` cai na área Alunos pelo prefixo (`audit/AuditArea.java`), como `student.invite_resent`. Não entra em `LAST_CHANGE_ACTIONS` nem em `INTERNAL_ACTIONS` de `StudentRecords`.

### Especificação

**RN-ACE-28**, em `docs/especificacao/02-contas-e-acesso.md`, depois da RN-ACE-27.
- Hoje: não existe. A RN-ACE-01 só diz que a conta é identificada pelo e-mail, e a RN-ACE-07, que o convite para e-mail já cadastrado cria só o vínculo.
- Novo: "O convite do portal liga a conta ao cadastro do aluno adulto na hora em que é emitido, também quando a conta já existia (RN-ACE-07); o acesso continua dependendo do aceite. É por essa ligação, e não pelo e-mail, que o portal, o termo, a ficha e o prazo do ex-aluno (RN-INA-09) acham a conta. Depois do aceite, trocar o e-mail, na conta ou na ficha, não desfaz a ligação; antes do aceite, trocar o e-mail na ficha a desfaz, porque o convite era do endereço anterior. Em cada organização, uma conta é de um aluno adulto só: se o e-mail já é da conta de outro aluno adulto, ou de um responsável com outro CPF, a matrícula é gravada sem convite e a gestão é avisada para trocar o e-mail, sem dizer de quem ele é."

**RN-MAT-08**, em `docs/especificacao/09-matricula.md:32`.
- Hoje: "O convite do portal sai sozinho ao concluir: para o aluno adulto ou para cada responsável. Na importação, o Administrador dispara os convites depois."
- Novo: o mesmo texto e, no fim, "Se o e-mail do adulto já é de outra pessoa da academia no portal, a matrícula é concluída sem convite e a tela diz por quê (RN-ACE-28)."

**RF-MAT-06**, em `docs/especificacao/09-matricula.md:68`.
- Hoje: "O adulto com e-mail recebe convite do portal por link, sem e-mail automático; sem e-mail, sem convite."
- Novo: "O adulto com e-mail recebe convite do portal por link, sem e-mail automático; sem e-mail, ou com e-mail que já é de outra pessoa da academia no portal (RN-ACE-28), sem convite."

RN-MAT-11, RN-POR-01, RN-POR-03, RN-INA-09 e RN-ACE-26 já descrevem o comportamento certo e não mudam.

### Quem mais usa `student.account_id`

São todos os leitores em Java e SQL. Nenhum precisa mudar.

| Uso | O que muda para o adulto |
| --- | --- |
| `student/PortalStudents.java:33-36` | Os cartões do portal passam a trazer ele. |
| `student/PortalTerms.java:67-71` e `:188-199` (termo e a trava de todas as rotas do portal) | Ele passa a cair no aceite do termo antes de qualquer tela. É a RN-POR-03, que hoje não vale para o adulto. |
| `student/PortalShell.java:32-34` (`LINKED`), usado na moldura do portal | Logo e unidades certas, avisos não lidos e o modo reduzido do ex-aluno. |
| `LINKED` em `student/StudentDataExport.java:83` | "Baixar Meus Dados" passa a trazer os dados dele. |
| `LINKED` em `student/PortalAccountDeletion.java:112, 128, 130` e `home/CoordinatorHome.java:169` | O pedido de exclusão da conta, que hoje dá 409 para o adulto, funciona, e o Início do Coordenador mostra o nome. |
| `student/StudentAnonymization.java:134, 157, 176` | O pedido de exclusão aberto dele é achado e encerrado. A coluna já é limpa ali. O login continua existindo até a #1189. |
| `student/ContactEmailSync.java:78-84` | A troca de e-mail confirmada chega ao cadastro. |
| `deactivation/RetentionAccessJob.java:34-38` e `:95-105` | O acesso do ex-aluno termina no prazo e volta na matrícula nova. |

No SQL só existe a coluna (`V29__student_guardian.sql:27`), sem índice, função ou política que a leia. Comunicados, e-mail de cobrança, aviso de situação, histórico e problema de e-mail, graduação e busca acham a pessoa pelo e-mail ou pelo responsável e não mudam. A sessão de Professor não lê a ficha de aluno da mesma conta.

Efeito a conhecer: na primeira execução depois da migração, a tarefa do prazo encerra de uma vez o acesso dos ex-alunos adultos já vencidos. É o comportamento certo.

### Testes que existem hoje

- **Quebram** em `student/StudentInviteLinkIT`: `copiesStudentLink` e `recordShowsPortalAccess`. O auxiliar `adultAccess` cria conta e vínculo por SQL, sem a ligação.
- **Passam pelo motivo errado** na mesma classe: `rejectsActiveAndMinor` (o 409 viria de "sem conta", não de "acesso ativo") e `permissionsAndIsolation` (a recusa vem antes de olhar a conta, e a preparação deixaria de representar um acesso pendente).
- **Conserto dos quatro**: o adulto com acesso nasce de `POST /students/quick-registration` (sem modalidade, não envia e-mail) e, para `ACTIVE`, aceita pela rota pública. Em `rejectsActiveAndMinor`, contar os convites depois da preparação. O "sem acesso" de `recordShowsPortalAccess` continua com o cadastro completo, que não convida.
- **Ganham asserção** da conta ligada, sem mudar as atuais: `EnrollmentConclusionIT.invite`, `EnrollmentNewStudentIT.concludes`, `StudentQuickRegistrationIT.invite`.
- **Gravam a coluna à mão e continuam válidos**: `PortalTermBase` (base de quase todo `Portal*IT`, `ContactEmailSyncIT` e `RetentionAccessJobIT`), `PortalStudentsIT`, `OverdueFlowIT`, `ReactivationIT`, `StudentAnonymizationIT`, `CoordinatorHomeIT` e `AccountProfileIT`. Nenhum deles, nem o seed, liga uma conta a dois alunos da mesma organização, então o índice não os afeta. Ver D10.

### Riscos

- **E-mail errado aceito por outra pessoa.** Hoje quem aceita um convite que foi para o e-mail errado vê o portal vazio. Depois deste item, vê os dados do aluno. Se a gestão corrigir o e-mail antes do aceite, a ligação cai (CA9). Se corrigir depois, a ligação fica, como a issue pede, e não há na ficha uma ação para tirar o acesso do adulto (o responsável tem "desligar"). Recomendação: incluir essa ação na #1178.
- **Concorrência.** Com dois pedidos ao mesmo tempo para o mesmo e-mail, só um cadastro fica ligado e só um convite fica aberto. Se os dois passam juntos pela conferência, o índice decide: o segundo recebe 409 sem gravar nada, e repetir grava sem convite. `EnrollmentConclusion.java:260-264` só traduz violação de índice quando acha outro aluno com o mesmo CPF, então o caso novo sai como `CONFLICT` sem mudança ali.
- **Isolamento.** Toda consulta filtra a organização, além do RLS. `EMAIL_IN_USE` só fala de pessoa da mesma organização; conta de outra organização continua sem aparecer.
- **Dados antigos.** Ainda não há produção; o staging só tem dados fictícios. Matrícula feita pela versão antiga entre a migração e a troca da versão fica sem ligação até o próximo convite.
- **Permissões.** Nenhuma rota nem permissão nova. Conta desativada continua recusando a matrícula inteira com 403 (`InviteService.java:132-134`), como hoje.
- **Falso verde na migração.** Superusuário ignora o RLS. Sem o `no force`, um dono comum não liga ninguém e não dá erro. Por isso o teste da migração precisa trocar o dono das tabelas (T3).

### O que fica pronto para os itens seguintes

- #1178: chamar `StudentAccess.invite` para convidar pela ficha, com `EMAIL_IN_USE` como motivo de recusa. `dropPending` é o único ponto que conhece a conta anterior: é ali que se cancela o convite antigo e se encerra o vínculo pendente, que este item deixa aberto e sem ficha.
- #1189: `StudentAnonymization.accounts()` passa a incluir a conta do adulto, lida antes de a coluna ser limpa. Inclui conta convidada que nunca foi aceita.
- #153 e #154: os convites da importação devem chamar `StudentAccess.invite`. O registro `student.access_granted` faz o "desfazer importação" tratar esse aluno como já alterado (`import_batch_blocker`).

## 5. Tarefas

Comando de prova dos ITs, trocando `<Classes>`: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`

- [x] T1: especificação (RN-ACE-28, RN-MAT-08, RF-MAT-06), antes do código. Cobre CA16. Prova: leitura do diff.
- [x] T2: `student/AdultPortalAccountIT` (novo), com os casos de CA1 a CA6, CA8 a CA11, CA13 e CA15, visto falhar no código de hoje. Prova: `AdultPortalAccountIT`, com a falha registrada. Regras do teste:
  - estende `OrganizationBase`; relógio fixo com `@Import(PortalClock.class)`; nenhum `account_id` nem vínculo gravado por SQL;
  - oferta e corpo da matrícula como em `EnrollmentNewStudentIT`; código do convite por `@MockitoSpyBean AccountMailer`, como em `EnrollmentConclusionIT`, ou por "copiar link";
  - aceite com `{"password": "..."}` e sessão pelo cookie `SESSION`, como em `AuthRoutesIT`. Com dois vínculos ativos, escolher o vínculo em `PUT /auth/session/link`;
  - no CA9, a edição precisa levar endereço e CPF, porque o cadastro rápido nasce sem eles e a ficha os exige;
  - no CA10, encerrar pela API cancelando a cobrança aberta e só recuar `ended_at` por SQL, como `RetentionAccessJobIT.endedOn`; no CA11, seguir `ContactEmailSyncIT`.
- [x] T3: migração e `student/StudentAccountMigrationIT` (novo), no modelo de `payment/PaymentAccountMigrationIT`: esquema à parte, migrar até a versão anterior, gravar os casos, passar as tabelas para um dono `nosuperuser nobypassrls` e migrar com ele. Cobre CA7 e CA12. Prova: `StudentAccountMigrationIT` e `bash infra/scripts/numeracao.sh`.
- [x] T4: `StudentAccess`, `EnrollmentConclusion` e `StudentQuickRegistration`, com as asserções novas dos três ITs existentes. Cobre CA1 a CA6, CA10, CA11, CA13 e CA15. Prova: `AdultPortalAccountIT,EnrollmentConclusionIT,EnrollmentNewStudentIT,StudentQuickRegistrationIT`.
- [x] T5: `StudentRecords` e `StudentGuardians`, e o conserto de `StudentInviteLinkIT`. Cobre CA5 e CA8 na ficha e no link. Prova: `AdultPortalAccountIT,StudentInviteLinkIT,StudentRecordTeacherIT`.
- [x] T6: `StudentEdit`. Cobre CA8 e CA9. Prova: `AdultPortalAccountIT,StudentEditIT`.
- [x] T7: contrato. Cobre CA16. Prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,AuditAreaTest'`.
- [x] T8: tipo e textos do front, e o caso `EMAIL_IN_USE` em `StepDone.test.tsx`. Cobre CA13 (texto) e CA14. Prova, em `frontend/`: `npm run lint && npm run typecheck && npx vitest related src/features/students/enrollment-wizard/StepDone.tsx --run && npx vitest run src/test/historicoAcoes.test.ts src/test/auditoriaAcoes.test.ts`.
- [x] T9: ITs que leem a coluna e não deviam mudar. Prova: `RetentionAccessJobIT,ContactEmailSyncIT,PortalRequestApplyIT,StudentAnonymizationIT,PortalStudentsIT,CoordinatorHomeIT,AccountProfileIT,OverdueFlowIT,ReactivationIT,InviteIT,MigrationIT,SeedDataIT,SeedLoginIT`.

## 6. Decisões

- D1 (muda o comportamento visível): e-mail que já é de outra pessoa da academia. Opções: (a) gravar a matrícula sem convite e avisar; (b) recusar a matrícula; (c) ligar os dois adultos à mesma conta. **Recomendada: (a).** Recusar impediria matricular um casal que usa o mesmo e-mail; ligar os dois mostraria a um as cobranças do outro. Consequência: o segundo só entra no portal com um e-mail próprio.
- D2: quando o e-mail é de um responsável, o CPF igual prova que é a mesma pessoa; CPF diferente ou em branco conta como outra. **Recomendada**, porque ligar sem prova pede ao responsável o aceite do termo de um estranho assim que ele abre o portal. Consequência: no cadastro rápido, que não tem CPF, o responsável que também treina fica sem convite até o CPF ser preenchido e um convite novo ser emitido.
- D3: gravar ao emitir o convite, e não no aceite. **Recomendada**; motivo em "Solução". A ficha com convite pendente já fica com a conta, mas ninguém entra por isso.
- D4 (muda o comportamento visível): trocar o e-mail na ficha. Opções: (a) mantém depois do aceite e desfaz antes; (b) mantém sempre. **Recomendada: (a).** Com (b), o dono do e-mail errado que aceitasse depois da correção veria os dados do aluno.
- D5 (muda o comportamento visível): situação nova `EMAIL_IN_USE`, com texto próprio na última etapa da matrícula. Opções: (a) incluir a situação e o texto aqui; (b) devolver `FAILED` por enquanto e deixar situação e texto para a #1178, que já muda tela. **Recomendada: (a)**: é uma frase no arquivo de tradução, sem mudar componente nem referência visual, e o texto de `FAILED` manda reenviar pela ficha, onde essa ação ainda não existe. Em (b), o rótulo de `student.access_granted` continua necessário, porque um teste do front exige texto para toda ação `student.*`. Nas duas opções, o cadastro rápido não diz por que o convite não saiu; a ficha mostra o aluno sem acesso.
- D6: ação de auditoria `student.access_granted`, no molde de `teacher.access_granted`. A ligação desfeita vai no próprio `student.updated`.
- D7: a migração liga também o convite pendente, não só quem aceitou. **Recomendada**: o aceite não grava a coluna, então quem aceitasse depois da migração continuaria com o portal vazio.
- D8: responsável ligado depois com o e-mail de um aluno adulto de outro CPF continua como hoje: ele recebe o convite e, se aceitar, entra na mesma conta. Bloquear comparando o CPF impediria um caso comum: o pai que já treina, cadastrado sem CPF pelo cadastro rápido, e depois vira responsável do filho. **Recomendada: tratar na #1178**, que já mexe nos dados do responsável.
- D9: professor, administrador ou coordenador que também treina usa a mesma conta (RN-ACE-02), sem comparar CPF, e precisa aceitar com a senha que já tem. A sessão de trabalho dele não muda.
- D10: só `StudentInviteLinkIT` passa a usar o caminho real, e o `AdultPortalAccountIT` cobre por esse caminho o prazo do ex-aluno e a troca de e-mail. Os demais continuam gravando a coluna, porque testam outra coisa; a troca geral é da #1194.

### Para o corpo do PR: o que muda para quem usa

- **E-mail que já é de outra pessoa da academia (D1, D5):** o aluno é matriculado, o convite não sai e a última etapa da matrícula diz por quê e manda trocar o e-mail na ficha. Não diz de quem é o e-mail.
- **Responsável que também treina (D2):** com o mesmo CPF, usa a mesma conta e vê a si e aos filhos. Pelo cadastro rápido, que não pede CPF, fica sem convite até o CPF ser preenchido.
- **Trocar o e-mail na ficha (D4):** antes do aceite, o convite antigo deixa de dar acesso ao aluno; depois do aceite, o acesso continua.
- **Quem já tinha aceitado (D7):** passa a ver o próprio cadastro, começando pelo aceite do termo. Os casos em que não dá para saber de quem é a conta ficam como estavam.
- **Ex-aluno adulto:** o acesso passa a terminar no prazo da academia, também para quem já passou dele.

## Construção

- **Conferido na branch do épico antes de escrever:**
  - `InviteService` está como na `dev`; a #1175 só acrescentou métodos a `AccountService`. O convite aberto continua sendo cancelado ao emitir outro, por isso a conferência de R3 vem antes.
  - Com a #1179, o Administrador matricula na unidade dele sem alcançar o aluno antes. `EMAIL_IN_USE` só diz que o e-mail é de outra pessoa da academia: a resposta não traz nome, id nem unidade dela. O CA5 prova isso com um Administrador de outra unidade.
  - RN-ACE-28 estava livre.
- **Testes antes da correção:** 54 testes de integração, 17 falhas, todas nos testes novos ou nas asserções novas: os 12 de `AdultPortalAccountIT`, a migração, `rejectsActiveAndMinor` e as asserções da conta ligada em `EnrollmentConclusionIT`, `EnrollmentNewStudentIT` e `StudentQuickRegistrationIT`. No CA1, o termo e os alunos vinham vazios (`[]`).
- **T1 e T7:** especificação e contrato. A RN-ACE-28 e o contrato dizem também que a gestão não fica sabendo de quem é o e-mail.
- **T3 a T6:** `StudentAccess` (novo), as cinco classes do plano e a V139.
- **T8:** tipo e dois textos; nenhum componente mudou.
- **Rodada de correção (teste):** o CA9 buscava a última edição pela ordem do `id` da auditoria, que é UUID. Passou a buscar a edição que registra a conta.
- **Prova final, com a #1190 e a #1196 na base:** os testes da seção 5, mais `EnrollmentOtherUnitIT`, `StudentGuardiansIT`, `StudentRecordIT`, `StudentSchemaIT`, `OrganizationScopeCatalogIT` e `EmailScopeIT`: 212 testes de integração e 47 rápidos, 0 falhas. No front, `lint`, `typecheck` e 1850 testes, 0 falhas.
- **Não conferido:** dois pedidos ao mesmo tempo para o mesmo e-mail (o índice está provado, a corrida não tem teste) e os textos novos num navegador.
- **Desvios do plano:** `copiesStudentLink` e `recordShowsPortalAccess` foram consertados junto com os testes novos e, por usarem o caminho real, já passavam antes da correção.

## Verificação

### Rodada 1 — OK

- Leitura do diff de produção: a conferência de e-mail vem antes de emitir o convite, que cancelaria o de outra pessoa; toda consulta filtra a organização; a V139 devolve o `force` da RLS nas três tabelas.
- Prova aceita: a rodada final da construção, feita sobre a branch do épico atual. `numeracao.sh` sem repetição.
