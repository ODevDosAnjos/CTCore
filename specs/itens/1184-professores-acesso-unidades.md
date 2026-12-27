# 1184 — Professores: acesso, unidades e cadastro

Origem: issue #1184 (épico #1170). Branch: `item/1184-professores-acesso-unidades`.
Tempos: especificar não registrado · construir não medido (testes na fila da máquina) · verificar não executado (roda no PR final) · entregar não se aplica (entra pela branch do épico)

Código de referência: `epico/1170-correcoes` em `f3dccbe3`; construído sobre `a3410618`. Plano aprovado pela coordenação em 26/12/2026, com D1 a D12 como propostas. Caminhos curtos (`teacher/…`) são de `backend/src/main/java/br/com/ctcore/`. Migração: V142.

## O que muda para quem usa

- **Inativar professor** acaba também com o acesso de Administrador dele na academia, e a janela diz em quais unidades antes de confirmar. O único Administrador de uma unidade não é inativado, e quem faz gestão só o Coordenador inativa.
- **Unidades:** o acesso do professor acompanha o cadastro. Unidade em que ele tem turma ativa não sai, e a tela lista as turmas.
- **Cadastro:** CPF e e-mail não se repetem entre professores ativos; a modalidade desativada na academia não some do cadastro; convite que não saiu por causa do e-mail se corrige na mesma tela.

**Para o PR (professores inativados antes desta mudança):** "Esta correção não mexe em quem já tinha sido inativado. Quem foi inativado antes pode continuar como Administrador: o Coordenador de cada academia confere a lista em Pessoas › Administradores e tira o acesso de quem já saiu."

## 1. Objetivo

Quem sai da academia perde todos os acessos de equipe. O acesso do professor acompanha as unidades do cadastro. O cadastro não perde a modalidade desativada, não se repete e não deixa ninguém preso num convite que nunca vai sair.

Fora do escopo:
- reativar professor: **não existe hoje** (nem rota, nem botão, nem regra). Ver D3;
- "turma sem professor ativo" no Início e o texto `withoutHeadHelp`: #1185;
- tirar a "Apresentação" e levar a pessoa até o primeiro erro da tela: item H2 (TEL-07, TEL-08);
- avisar professor ou aluno por e-mail; juntar dois cadastros que já existem;
- escolher de novo as unidades do acesso sem remover e dar outra vez (ver Riscos).

## 2. Requisitos

- R1: inativar encerra os vínculos de Professor e de Administrador da pessoa nesta academia, ativos ou pendentes, na mesma transação, e a vaga deixa de contar. O de Coordenador e os de portal ficam.
- R2: ninguém fica sem Administrador por causa disso (RN-ORG-07), e só o Coordenador tira a gestão de alguém (RN-ACE-27).
- R3: a janela de inativar diz o que acaba e, quando não dá, por quê.
- R4: mudar as unidades muda o vínculo de Professor na mesma transação; quem perdeu unidade tem a sessão desse vínculo encerrada. O vínculo de Administrador não muda.
- R5: tirar a unidade em que ele é titular ou auxiliar de turma ativa é recusado, com a lista.
- R6: salvar mantém a modalidade desativada na academia e a graduação dela.
- R7: CPF ou e-mail de outro professor ativo da academia: 409 no campo, antes de gravar. Repetidos antigos continuam funcionando e a migração não falha.
- R8: convite que não tem como sair deixa corrigir o e-mail, sem criar outro cadastro.
- R9: trocar o e-mail antes do aceite cancela o convite do endereço antigo.
- R10: Administrador que não alcança todas as unidades do professor não troca CPF nem e-mail.

## 3. Critérios de aceite

Acesso (`teacher/TeacherStaffAccessIT`, novo, pela API):
- CA1 (falha hoje): dado professor com gestão ligada em A e B e sessão aberta como Administrador, quando o Coordenador inativa, então os dois vínculos ficam `ENDED`, a requisição seguinte da sessão não alcança `/students` nem `/charges`, `SeatPeaks.current` cai 2 e o pico do ciclo não muda.
- CA2 (falha hoje): dado convite de Administrador pendente, quando inativa, então o link responde 410 e o vínculo fica `ENDED`. Vale também com o acesso de Professor já removido e o de Administrador ativo.
- CA3 (falha hoje): dado que ele é o único Administrador ativo de uma unidade ativa, então a prévia traz `blockedBy: LAST_ADMINISTRATOR` com a unidade, inativar dá 409 `LAST_UNIT_ADMINISTRATOR` e nada muda, nem titular já escolhido no pedido.
- CA4: dado que ele é o Coordenador, então só o vínculo de Professor acaba; Coordenador e o de Administrador que ele tenha continuam, e a prévia traz `coordinator: true`.
- CA5: dado que ele também é aluno ou responsável, então esses vínculos continuam `ACTIVE`. Vínculos em outra academia também.
- CA6 (falha hoje): dado professor que faz gestão, quando um Administrador que alcança todas as unidades tenta inativar, então prévia `blockedBy: MANAGEMENT`, sem nome de unidade, e 403 sem mudar nada. Sem gestão, ele inativa como hoje.
- CA7 (falha hoje): dado professor sem conta ligada cujo e-mail é o de um Administrador, então inativar encerra esse acesso, e a prévia mostra. Se a conta é de **outro** cadastro de professor, ela não é tocada.

Unidades (`teacher/TeacherUnitsIT`, novo):
- CA8 (falha hoje): dado acesso ativo em A, quando o cadastro passa a A e B, então a requisição seguinte dele traz B, sem novo login, e "Dar acesso" não é preciso.
- CA9 (falha hoje): dado acesso ativo em A e B, quando sai B, então o vínculo fica só com A, a sessão aberta nesse vínculo dá 401 e a sessão dele em outro vínculo (aluno, Administrador) continua.
- CA10 (falha hoje): convite pendente acompanha as unidades e o link continua válido.
- CA11: acesso dado só em A, professor de A e B: tirar A encerra o vínculo (não passa a B); acrescentar C dá A e C, nunca B.
- CA12 (falha hoje): dado titular ou auxiliar de turma ativa em B, quando tira B, então 409 `TEACHER_UNIT_IN_USE` com `turma · unidade` em cada `class`, e cadastro, vínculo e sessão ficam iguais. Turma desativada, substituição futura e Evento do tipo Aula em B não impedem e não mudam.
- CA13: criar ou editar turma com ele na unidade B enquanto B sai do cadastro: os dois fluxos terminam sem impasse e nunca sobra turma ativa com titular fora da unidade.
- CA14: gestão ligada em B e B tirada do cadastro: o vínculo de Administrador continua em B.
- CA15: o Administrador só de A salva professor de A e B: B fica no cadastro e no vínculo.

Cadastro (`teacher/TeacherDuplicateIT`, novo, e `TeacherWriteIT`):
- CA16 (falha hoje): dada modalidade desativada na academia, quando se salva só o nome, com ou sem ela no pedido, então ela e a graduação continuam e voltam a aparecer ao reativar. Modalidade desativada que ele **não** tinha segue 400.
- CA17 (falha hoje): dado outro professor ativo com o CPF, ou com o e-mail em qualquer caixa, ou cuja **conta** tem esse e-mail, então criar ou editar dá 409 `CONFLICT` com o campo, e nada é gravado. Duas criações ao mesmo tempo: uma 201, outra 409. Em outra academia: aceito.
- CA18: a mensagem traz o nome se quem chama alcança o outro professor; senão, só manda pedir ao Coordenador, sem nome nem unidade.
- CA19: dado professor **inativo** com o mesmo CPF e e-mail, então o cadastro novo é aceito e "Dar acesso" funciona (hoje 409 `ALREADY_LINKED` para sempre); os acessos antigos não voltam.
- CA20 (falha hoje): dado convite pendente, quando o e-mail muda, então o link antigo dá 410, o acesso vira `NONE` e "Dar acesso" manda ao endereço novo.
- CA21 (falha hoje): Administrador só de A, professor de A e B: trocar CPF ou e-mail dá 403 sem gravar nada; nome e celular são aceitos; `canChangeIdentity` é falso.
- CA22: migração, com dono sem `BYPASSRLS` (molde: `LessonsFollowClassMigrationIT`): com repetidos por CPF, por e-mail e em cadeia, a V142 passa, nenhuma linha some, só o primeiro de cada grupo fica sem marca, inativo não entra, e a unidade que sobrou no vínculo sai. Depois, editar o celular de um repetido funciona e resolver a repetição tira a marca.

Comuns e telas:
- CA23: `GET /deactivation`, `POST /deactivate`, `PUT /{id}`, `POST /teachers`, `POST /{id}/access`: 401 sem sessão; 403 Professor, Aluno e Responsável; 404 Administrador fora do alcance e gestão de outra academia, sem mudar vínculo nem sessão. O CPF ou e-mail de professor de outra academia nunca aparece na recusa.
- CA24 (tela, falha hoje): a janela de inativar, o formulário e a correção do e-mail mostram CA1 a CA21; 360 px e axe nos dois temas.

## 4. Plano técnico

### Causa raiz

- `teacher/TeacherDeactivation.java:109-114`: busca só `role = 'TEACHER'`, e só se `t.access()` está aberto.
- `teacher/TeacherWrite.java` (`replaceUnits`): grava `teacher_unit` e nunca `account_link_unit`. `refuseDroppedModalities` não tem par para unidade.
- `TrainingClassWrite.create` não pega a trava da organização antes de conferir o professor (só `update` pega, desde a #1182).
- `checkModalities` recusa modalidade inativa mesmo quando já é dele; `TeacherForm.tsx` (`gravadas` e `input`) só envia o que está nas opções.
- `TeacherWrite.create` grava sem conferir. E o e-mail da **conta** pode ser diferente do e-mail do cadastro: é o caso do TEL-06 (`professor@ctcore.test` é a conta de Ricardo, cujo contato é outro). Comparar só `teacher.email` não resolve.
- `TeacherAccess.grant` (`taken`): conta como dono da conta também o cadastro inativo, que guarda `account_id`. Quem volta à academia nunca mais recebe acesso.

### Etapa 1: acesso e unidades (servidor)

**`teacher/TeacherAccess.java`** (já tem `invites`, `links`, `audit`; passa a ser o lugar único)

```java
record Open(UUID link, Role role, boolean pending) {}
/** Vínculos de equipe abertos da pessoa nesta organização: Professor, Administrador e Coordenador. */
List<Open> open(AccountPrincipal who, Teachers.Basic t)
/** Encerra: pendente cancela o convite, ativo encerra. Devolve o que sessionsAfter precisa, depois do commit. */
List<LinkService.Before> end(AccountPrincipal who, List<Open> links)
/** O vínculo de Professor aberto acompanha o cadastro. */
Optional<LinkService.Before> syncUnits(AccountPrincipal who, Teachers.Basic t, Set<UUID> lost, Set<UUID> gained)
```

- `open`: a conta é `t.accountId()`; se nula, a conta cujo e-mail é `lower(btrim(t.email()))`, desde que nenhum outro `teacher` da organização a tenha. `status <> 'ENDED'`. Aluno e Responsável nunca entram na consulta.
- `end`: `TEACHER` pendente usa `invites.cancelTeacher`; `ADMINISTRATOR` pendente, `invites.cancel` (só o Coordenador passa, e é o que se quer); ativo, `links.endInScope`.
- `syncUnits`: sem vínculo de Professor aberto, não faz nada. Se `unidades do vínculo − lost + gained` fica vazio, chama `end` **antes** de apagar as unidades (`InviteService.authorize` recusa vínculo sem unidade). Senão apaga `lost`, insere `gained`, audita `link.units_changed` em `account_link` (ação e rótulo já existem, de `StaffUsers`) e, se o vínculo está ativo e perdeu alguma, `links.dropSessions(link)`. Só diferenças: nunca iguala o vínculo ao cadastro inteiro, porque o acesso pode ter sido dado em parte das unidades ou tirado de uma delas (RF-PRO-02).
- `grant`: `taken` passa a olhar só outro cadastro `ACTIVE`; antes de gravar, `update teacher set account_id = null` no inativo que tinha a conta (o índice `teacher_org_account` exige).

**`identity/LinkService.java`**: `void dropSessions(UUID link)` = `delete from account_session where active_link_id = :id`. O alcance já vale na hora, porque `SessionService.authenticate` lê as unidades a cada requisição; apagar a sessão obriga a tela aberta a sair.

**`staff/StaffUsers.java`**: extrair de `requireOtherAdministrators` o `Set<UUID> leftWithoutAdministrator(who, link, losing)`; o método atual passa a chamá-lo. A prévia usa o novo, sem exceção.

**`teacher/Teachers.java`**: `inReach(who, id)` sai de `TeacherDeactivation` para cá (mesma regra: todas as unidades, ativas ou não). `Detail` ganha `canChangeIdentity = inReach`.

**`teacher/TeacherDeactivation.java`** (ganha `TeacherAccess` e `StaffUsers`; perde `LinkService` e `InviteService` se sobrarem)
- um método privado calcula, para prévia e gravação, o que encerra e o que impede. Se há vínculo de Coordenador aberto: encerra só o de Professor. Senão: Professor e Administrador.
- `blockedBy`, nesta ordem: `INACTIVE`, `OUT_OF_REACH`, `MANAGEMENT` (quem chama é Administrador e há vínculo de Administrador a encerrar), `LAST_ADMINISTRATOR` (vínculo ativo e `leftWithoutAdministrator` não vazio). `canDeactivate` = `blockedBy` nulo.
- `Preview` ganha `blockedBy`, `managementUnits` e `unitsWithoutAdministrator` (vazios para o Administrador, que pode não alcançar essas unidades) e `coordinator`.
- em `deactivate`, depois da trava da organização e **antes** das trocas de titular: `INACTIVE` 409, `OUT_OF_REACH` e `MANAGEMENT` 403, `LAST_ADMINISTRATOR` pelo `requireOtherAdministrators`. O bloco `:109-114` vira `access.end(...)`. A auditoria ganha `managementEnded` com as unidades (o `Map.of` está com 7 pares; o limite é 10).
- depois do commit, `sessionsAfter` para cada um. Com outro vínculo de gestão em outra academia, a pessoa continua logada lá; sem nenhum, caem todas as sessões, a do portal também (RN-ACE-20 como é hoje), e ela entra de novo como aluno.

**`teacher/TeacherWrite.java`, `update`**
1. primeiro passo da transação: `select id from organization … for update`, como em `grant`. Mantém a ordem da #1182 (organização, turma, aula) e dispensa travar turma: quem grava turma pede a organização antes.
2. depois de `replaceUnits`: `lost = antes − depois`, `gained = depois − antes`. Professor ativo com turma ativa em `lost`: 409 `TEACHER_UNIT_IN_USE`, `fields` com `class` = `turma · unidade`, na forma de `refuseDroppedModalities`. O erro desfaz tudo.
3. `access.syncUnits(...)`; o método passa a devolver também o `Before`, e `sessionsAfter` roda depois do commit, como em `TeacherAccess.remove`.

**`trainingclass/TrainingClassWrite.java`, `create`**: `future.lock(who.organizationId())` antes de `checkReferences`. Uma linha; fecha a corrida do CA13, que existe também com a inativação.

Substituição e Evento do tipo Aula não mudam: a RN-PRO-06 aceita substituto de outra unidade e `LessonWrite.checkTeacher` só exige a modalidade. O substituto abre a aula pelo dia dela, sem depender das unidades do vínculo.

### Etapa 2: cadastro e migração (servidor)

**`TeacherWrite`**
- `checkModalities(who, asked, previous)`: modalidade inativa que está em `previous` entra como estava gravada, ignorando nível e grau do pedido; as inativas de `previous` que não vieram são acrescentadas. No cadastro novo, `previous` é vazio.
- `create` passa a pegar a trava da organização primeiro. Com a trava, conferir e gravar é seguro; o índice é a segunda barreira.
- `duplicates(who, id, cpf, email)`: professores `ACTIVE` da organização, menos o próprio, com o mesmo CPF, ou com `lower(btrim(email))` igual, ou cuja `account_id` é a conta desse e-mail. Recusa com `ApiStatusException(CONFLICT, fields)`, um item por campo (`cpf`, `email`). Sem código novo: o formulário já leva `fields` ao campo.
- na edição: recusa só o campo que **mudou**. Repetido antigo que não mudou passa, e `legacy_duplicate` é regravado com "ainda repete". Professor inativo não confere e grava `false`. Se não mudou e não repete mais, a marca sai.
- e-mail ou CPF mudou sem `inReach`: `AccessDeniedException`.
- e-mail mudou (sem contar caixa) e o acesso não está `ACTIVE`: `access.open`; se o de Professor está pendente, encerra-o e também o de Administrador pendente; zera `account_id` se não sobrou vínculo de equipe aberto. Administrador com vínculo de Administrador na lista: 403. Acesso ativo: como hoje, muda só o contato, e o login é da pessoa (RN-ACE-15).

Textos: "Este CPF já é de {nome}. Edite o cadastro que já existe." e "Este CPF já é de outro professor da academia. Peça ao Coordenador para incluir a sua unidade no cadastro dele." Iguais para o e-mail. O nome só sai com `teachers.find` alcançando o outro.

**`V142__teacher_unique.sql`**

```sql
-- Dono sem BYPASSRLS não vê linha com "force" (como na V137).
alter table teacher no force row level security;
alter table teacher_unit no force row level security;
alter table unit no force row level security;
alter table account_link no force row level security;
alter table account_link_unit no force row level security;

alter table teacher add column legacy_duplicate boolean not null default false;
with ranked as (
  select id, cpf, email,
         row_number() over (partition by organization_id, cpf order by (account_id is null), created_at, id) as by_cpf,
         row_number() over (partition by organization_id, lower(btrim(email)) order by (account_id is null), created_at, id) as by_email
  from teacher where status = 'ACTIVE')
update teacher t set legacy_duplicate = true from ranked r
where r.id = t.id and (r.cpf is not null and r.by_cpf > 1 or r.email is not null and r.by_email > 1);

-- Unidade que o professor já deixou e ficou no vínculo; se era a única, vale a do cadastro.
delete from account_link_unit lu using account_link l, teacher t
where l.id = lu.link_id and l.role = 'TEACHER' and l.status in ('PENDING', 'ACTIVE')
  and t.organization_id = l.organization_id and t.account_id = l.account_id and t.status = 'ACTIVE'
  and not exists (select 1 from teacher_unit tu where tu.teacher_id = t.id and tu.unit_id = lu.unit_id);
insert into account_link_unit (link_id, organization_id, unit_id)
select l.id, l.organization_id, tu.unit_id
from account_link l join teacher t on t.organization_id = l.organization_id and t.account_id = l.account_id and t.status = 'ACTIVE'
join teacher_unit tu on tu.teacher_id = t.id join unit u on u.id = tu.unit_id and u.active
where l.role = 'TEACHER' and l.status in ('PENDING', 'ACTIVE')
  and not exists (select 1 from account_link_unit x where x.link_id = l.id);

set constraints all immediate; -- o gatilho adiado da vaga (V93) impediria os "alter table" abaixo
create unique index teacher_org_cpf on teacher (organization_id, cpf) where cpf is not null and status = 'ACTIVE' and not legacy_duplicate;
create unique index teacher_org_email on teacher (organization_id, lower(btrim(email))) where email is not null and status = 'ACTIVE' and not legacy_duplicate;
-- e volta o "force" nas cinco tabelas
```

- Em cada grupo só um fica sem marca, então o índice não tem como falhar. Nenhuma pessoa é apagada, juntada ou inativada. Sem tabela, política ou permissão nova.
- A migração **não** encerra o acesso de gestão de professor inativado antes: pode ter sido mantido de propósito. Ele aparece em Pessoas › Administradores, e o PR diz isso.
- V142 antes da V141 (#1183): dentro da branch do épico não há problema; num banco local que já aplicou a 142, a 141 pede `outOfOrder` ou banco novo.

**`messages.properties`**: `error.TEACHER_UNIT_IN_USE` = "O professor não pode sair da unidade enquanto for titular ou auxiliar de turmas ativas dela. Nada foi salvo." `ErrorCode.TEACHER_UNIT_IN_USE` (409).

### Etapa 3: contrato, mock e telas

**`docs/openapi.yaml`**: 409 em `POST /teachers`; textos de `PUT /teachers/{id}`, `/access`, `/deactivation`, `/deactivate`; `TeacherDeactivationPreview` com os quatro campos; `TeacherDetail.canChangeIdentity`; `TEACHER_UNIT_IN_USE` na lista de códigos.

**`mocks/handlers.ts`**: `teacherFromInput` confere repetido entre ativos e mantém modalidade desativada; `PUT` com unidade em uso, 403 de identidade e vínculo que acompanha; `deactivation` e `deactivate` com a linha de `adminRowOf` e `orphans`, que já existem.

**`DeactivateTeacherDialog.tsx`** (mesmos `Banner` e `ConfirmDialog`)

| Situação | O que aparece |
| --- | --- |
| sempre (resumo) | "O acesso dele como professor é desligado agora. O histórico de aulas e graduações continua. Se ele também é aluno ou responsável, esse acesso continua." |
| `managementUnits` | "Ele também deixa de administrar: {{units}}. Não há devolução do valor do ciclo em andamento." |
| `coordinator` | "Ele continua Coordenador da academia." |
| `LAST_ADMINISTRATOR` | "{{units}} ficaria sem Administrador. Indique outro em Pessoas › Administradores antes de inativar." |
| `MANAGEMENT` | "Este professor também faz gestão. Só o Coordenador pode inativá-lo." |
| `OUT_OF_REACH` | "Só o Coordenador inativa este professor, porque ele também dá aula em outra unidade." |

`LAST_UNIT_ADMINISTRATOR` entra em `KNOWN`.

**`TeacherForm.tsx`**
- unidade em uso (409): mensagem no bloco Unidades com a lista, na forma que a modalidade já usa ("Ele é titular ou auxiliar destas turmas. Troque o professor nelas antes:").
- unidade desmarcada com gestão ligada: "A gestão de {{unit}} continua ligada. Para tirar, use Pessoas › Administradores."
- modalidade desativada que ele tem: "Desativada na academia, continua no cadastro: {{names}}."
- `canChangeIdentity` falso: e-mail e CPF só de leitura, com "Este professor também dá aula em outra unidade. Peça ao Coordenador para mudar o e-mail ou o CPF."
- e-mail mudado com acesso pendente: "O convite anterior deixa de valer. Depois de salvar, dê o acesso de novo."
- convite falhou com `ALREADY_LINKED` ou `FORBIDDEN`: no lugar de "Tentar de Novo", o botão "Corrigir o E-mail", que destrava o formulário. O salvar seguinte usa `updateTeacher` no cadastro que já foi criado: guardar o `id` à parte, limpar `saved` e `steps.current.latest`. Os outros erros continuam com "Tentar de Novo".

`useTeachers.ts`, `pt-BR.json` (textos acima e `errors.TEACHER_UNIT_IN_USE`), `test/teacherKit.tsx` (`canChangeIdentity`).

**Telas que este item pode mudar:** Novo professor, Editar professor, Ficha do professor (só a janela de inativar). Referência a regerar: `professor-inativar`. Casos novos: `professor-inativar-gestao`, `professor-unidade-recusa`. `professor-novo`, `professor-editar`, `professor-painel*` e `professor-modalidade-recusa` não podem mudar.

### Especificação (antes do código)

- **RN-PRO-01**, novo texto: "Um cadastro ativo por pessoa em cada organização, ligado às unidades onde dá aula. CPF ou e-mail que já é de outro professor ativo é recusado, no campo; o nome só aparece para quem alcança aquele professor. Quem foi inativado e volta ganha um cadastro novo e um convite novo; os acessos antigos não voltam."
- **RN-PRO-02**, no fim: "Depois disso o vínculo acompanha o cadastro: unidade nova entra no acesso e unidade tirada sai, na mesma gravação, e a sessão de quem perdeu unidade é encerrada. O acesso de Administrador (RN-ACE-27) não muda com as unidades do cadastro. Trocar o e-mail antes do aceite cancela o convite anterior."
- **RN-PRO-03**, no fim: "Modalidade desativada na organização continua no cadastro do professor, com a graduação, e volta a valer se for reativada."
- **RN-PRO-05**, no lugar de "O vínculo de acesso é desativado e as sessões encerradas.": "Todos os acessos de equipe dele na organização acabam, o de Professor e o de Administrador, com convite pendente ou aceito, e as sessões são encerradas. Ficam o de Coordenador, com a administração que ele se deu, e os de Aluno e Responsável. Quem também faz gestão só é inativado pelo Coordenador, e o único Administrador de uma unidade ativa só depois de haver outro (RN-ORG-07)."
- **RN-TUR-05**, no fim: "Tirar do professor a unidade em que ele é titular ou auxiliar de turma ativa é recusado (409), com a lista das turmas; substituição e Evento do tipo Aula não impedem (RN-PRO-06)."
- **RF-PRO-01**, no fim: "CPF e e-mail de professor que também atua fora do alcance do Administrador só o Coordenador muda."

### Quem mais usa o que muda

| O quê | Quem usa | Efeito |
| --- | --- | --- |
| `account_link_unit` do Professor | `SessionService`, `Agenda` (unidades do filtro), `AccountDataExport`, tela do convite | passam a mostrar as unidades certas |
| `teacher.account_id` | `Agenda`, `TeacherHome`, `LessonWrite`, `StudentSimple`, `StudentRecords`, `AnnouncementTargets`, `PortalShell` | sai do cadastro inativo quando a pessoa ganha outro: a consulta continua achando um só |
| vista `admin_seat` e gatilho da vaga | `SeatPeaks`, fatura | o gatilho em `account_link.status` já grava a queda; nada a mudar |
| `requireOtherAdministrators` | `StaffUsers`, `TeacherManagement` | mesmo comportamento |
| `teacher_unit` | `TeacherPay` (`payingUnit`) | como hoje: tirar a unidade que paga encerra a remuneração |

### Testes que existem e mudam

- `TeacherAccessIT.refusals`: insere por SQL dois ativos com o mesmo e-mail; o índice novo recusa. O segundo passa a ter outro e-mail de contato e a conta por `account_id`, ou entra com `legacy_duplicate`.
- `TeacherDeactivationIT.administratorReach` e `TeacherPanel.test.tsx` (texto de `outOfReach` e do resumo).
- `TeacherNewPage.test.tsx:212` e `TeacherEditPage.test.tsx:130` usam `STAFF_LIMIT_REACHED`: não mudam.
- `teachers.msw.test.ts`: acompanha o contrato.
- Devem seguir verdes: `TeacherManagementIT`, `TeacherManagementIsolationIT`, `TeacherAccessRemovalIT`, `TeacherPrivacyIT`, `TeacherPayIT`, `FutureLessonsIT`, `FutureLessonsConcurrencyIT`, `TrainingClassWriteIT`, `AdminSeatActiveUnitMigrationIT`, `SeedDataIT`.

### Riscos

- **Trava.** Salvar professor passa a travar a organização por alguns milissegundos, como "Dar acesso" já faz. `PayableWrite` (parar a recorrência) trava a conta a pagar e depois pede a organização; a ordem é a inversa quando o mesmo pedido muda a remuneração. O impasse já é possível hoje ao inativar, e o banco desfaz um dos dois. Não mudo aqui.
- **Acesso dado em parte das unidades.** Quem tem acesso só em A e deveria ter em B também continua precisando de "Remover Acesso" e "Dar Acesso". Vale para quem teve unidade acrescentada antes desta correção, e a migração não adivinha.
- **Repetidos antigos** seguem como dois cadastros até alguém inativar um. Não há produção; por isso não há aviso na ficha.
- **E-mail que é o contato de duas pessoas** (casal que divide o endereço): o segundo é recusado. Já não havia como dar acesso aos dois.
- **Administrador e unidade única.** A RN-PRO-05 manda o Administrador "tirar só as unidades dele", mas `unitIds` vazio dá 400 e um teste fixa isso (`TeacherWriteIT.adminReach`). Quem administra uma unidade só pede ao Coordenador; o texto da janela passa a dizer isso. Fica anotado para a coordenação.
- **Auditoria**: sem e-mail, CPF nem nome; só unidades e identificadores.

### Cruzamentos

| Item | Onde | Cuidado |
| --- | --- | --- |
| #1185 | `TeacherDeactivation`, `DeactivateTeacherDialog`, RN-PRO-05 | vem depois; não toco em `headClasses` nem em `withoutHeadHelp` |
| #1183 | `TrainingClassWrite.replaceHead`; V141 | só acrescento uma linha em `create` |
| #1178 | `LinkService`, `openapi.yaml`, `handlers.ts`, `pt-BR.json` | ela só chama `endInScope`; eu acrescento um método no fim da classe. Mesma ideia, sem código dela |
| #1176 | `02-contas-e-acesso.md`, contrato, mock | não crio regra RN-ACE; sem conflito de número |
| #1194 | contrato, mock e fumaça | `TeacherDetail` e a prévia ganham campos obrigatórios |
| #1180 | `handlers.ts` | trechos diferentes |
| item H2 | `TeacherForm.tsx` | vem depois; mudo o aviso do convite e os blocos Unidades e Modalidades |

## 5. Tarefas

Todo comando pesado passa por `pesada.sh`. ITs: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`.

- [x] T1: especificação. Prova: leitura do diff.
- [x] T2: testes de todas as etapas, vistos falhar numa rodada só: `TeacherStaffAccessIT`, `TeacherUnitsIT` (com as corridas no molde de `FutureLessonsConcurrencyIT`), `TeacherDuplicateIT`, `TeacherUniqueMigrationIT`. Sessão de verdade pelo cookie nos CA1, CA8 e CA9, não só `principal(...)`, que traz as unidades prontas e esconderia o defeito.
- [x] T3, etapa 1 (R1 a R5). Prova: `TeacherStaffAccessIT,TeacherUnitsIT,TeacherDeactivationIT,TeacherManagementIT,TeacherManagementIsolationIT,TeacherAccessRemovalIT,TrainingClassWriteIT,FutureLessonsIT,FutureLessonsConcurrencyIT`.
- [x] T4, etapa 2 (R6 a R10). Prova: `TeacherDuplicateIT,TeacherUniqueMigrationIT,TeacherWriteIT,TeacherAccessIT,TeacherIT,TeacherPrivacyIT,TeacherPayIT,SeedDataIT,MigrationIT`, junto com a T3 numa chamada só, e `bash infra/scripts/numeracao.sh`.
- [x] T5, etapa 3: contrato, com `-Dtest='OpenApiContractTest,ContractRoutesTest'`; mock, telas e textos, com `npm run lint`, `npm run typecheck`, `npm run test:estrutura` e `npx vitest related` dos arquivos de `features/teachers` alterados, mais `teachers.msw.test.ts` e `tone.test.ts` (sem `handlers.ts` nem `pt-BR.json` no `related`).
- [x] T6: `e2e/professores.spec.ts` ganha e-mail repetido corrigido e inativar quem faz gestão; casos visuais. `gitleaks` sem achado.

## 6. Decisões

As marcadas com **(visível)** mudam o que a pessoa vê.

- D1 **(visível)**: inativar encerra Professor e Administrador, inclusive a gestão dada em Pessoas › Administradores, e não só a da chave: o vínculo é o mesmo. Fica o de Coordenador (só a transferência o muda, RN-ORG-06), com a administração que ele se deu, e ficam Aluno e Responsável (RN-PRO-07: a mesma pessoa pode continuar treinando). Descartado: perguntar na janela se mantém a gestão; quem quer isso remove só o acesso de Professor.
- D2 **(visível)**: professor que faz gestão só o Coordenador inativa; o único Administrador da unidade, só depois de haver outro. Descartado: inativar e deixar a unidade sem ninguém (contraria a RN-ORG-07).
- D3 **(visível)**: não há reativação. Quem volta é cadastrado de novo, sem acesso, turma nem remuneração antigos. A alternativa é criar "Reativar", função nova que pede issue própria; se vier, também não deve devolver acesso.
- D4 **(visível)**: repetido conta só entre ativos. É o que permite a D3.
- D5 **(visível)**: unidade nova entra no acesso sozinha; unidade tirada sai e derruba a sessão. A gestão fica como está, com aviso no formulário.
- D6 **(visível)**: turma ativa impede tirar a unidade; substituição futura e Evento do tipo Aula não impedem nem mudam. Descartado: passar essas aulas a "Professor a Definir", porque a regra aceita substituto de outra unidade.
- D7 **(visível)**: CPF e e-mail de professor que atua em outra unidade só o Coordenador muda. A mesma linha da #1178 para o responsável: o e-mail decide quem recebe o acesso. Nome, celular e endereço continuam com qualquer Administrador que o alcança.
- D8 **(visível)**: na recusa por repetido, o nome só para quem alcança o outro cadastro.
- D9 **(visível)**: trocar o e-mail com convite pendente cancela o convite e não manda outro sozinho; a ficha oferece "Dar Acesso". É a escolha da #1178 para o aluno adulto.
- D10: sem conta ligada, a pessoa é achada pelo e-mail do cadastro (RN-ACE-01), e a janela mostra o que vai acabar antes de confirmar, com o nome de quem tem o acesso de gestão (ajuste da coordenação: um e-mail de contato pode ser dividido por duas pessoas).
- D11: repetido antigo ganha marca e sai do índice; a marca some quando a repetição é resolvida.
- D12: `CONFLICT` com campo para repetido, sem código novo; `TEACHER_UNIT_IN_USE` é novo porque a tela precisa da lista.

## Construção

Por decisão do dono em 27/12/2026, os testes deixaram de rodar por item: rodam todos de uma vez no PR da branch do épico para a `dev`. Os comandos das tarefas acima ficam como roteiro.

**O que rodou.** Os testes novos, contra o código anterior (`a3410618`), para ver falhar:
- back-end: 31 testes em 4 classes, 26 reprovados. Um deles, `coordinatorKeepsManagement`, reprovou por preparo errado do teste (faltavam as duas etapas do Coordenador), corrigido depois; os outros, pelo defeito ou porque a V142 não existia. `emailChangeThatEndsAccess` foi escrito depois e nunca rodou;
- front: 167 testes em 7 arquivos, 24 reprovados, todos no que este item muda.

**Com a correção, nenhum teste rodou.** Conferido só o que prova que compila: `test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh` e gitleaks.

| Critério | Teste escrito (não executado; roda no PR final) |
| --- | --- |
| CA1 a CA7 | `TeacherStaffAccessIT` |
| CA8 a CA15 | `TeacherUnitsIT`; as corridas esperam a trava em `pg_stat_activity`, sem `sleep` |
| CA16 a CA21 | `TeacherDuplicateIT` |
| CA22 | `TeacherUniqueMigrationIT`: dono sem superusuário nem `BYPASSRLS`, repetidos e Administradores na base |
| CA23 | `TeacherStaffAccessIT`, `TeacherUnitsIT`, `TeacherDuplicateIT` |
| CA24 | `TeacherPanel.test.tsx`, `TeacherEditPage.test.tsx`, `TeacherNewPage.test.tsx`, `teachers.msw.test.ts`, `e2e/professores.spec.ts` |

**A executar no PR final**, além dos acima: `TeacherDeactivationIT`, `TeacherManagementIT`, `TeacherManagementIsolationIT`, `TeacherAccessRemovalIT`, `TeacherAccessIT`, `TeacherWriteIT`, `TeacherIT`, `TeacherPrivacyIT`, `TeacherPayIT`, `TrainingClassWriteIT`, `FutureLessonsIT`, `FutureLessonsConcurrencyIT`, `SeedDataIT`, `MigrationIT`, `AdminSeatActiveUnitMigrationIT`, `OpenApiContractTest`, `ContractRoutesTest`, `classes.msw.test.ts`, `tone.test.ts`, `test:estrutura`.

### A gerar no PR final

- `professor-inativar`: referência existente; muda o texto do resumo.
- `professor-inativar-gestao` e `professor-unidade-recusa`: casos novos, ainda sem referência; o teste visual reprova até ela ser gerada.
- `professor-novo`, `professor-editar`, `professor-painel*` e `professor-modalidade-recusa` não podem mudar. Olhar a diferença antes de aceitar.

### Desvios do plano

- Sem conta ligada, a conta do e-mail só deixa de valer se for a de outro professor **ativo** (o plano dizia qualquer outro): a de um cadastro inativo é a de quem voltou.
- A sessão só cai quando sai uma unidade ativa. A já desativada não dava alcance.
- A recusa por turma na unidade é conferida antes de gravar.
- Trocar o e-mail na mesma gravação que encerra o acesso também solta a conta antiga; senão o próximo convite seria recusado. Achado na releitura.
- Em `TeacherAccessIT.refusals`, o segundo cadastro repetido entra com `legacy_duplicate`, porque o índice novo o recusaria.
- Ao salvar um cadastro que ainda tem repetido, a marca também passa para ele, mesmo que fosse o único sem marca. O índice deixa de cobrir aquele grupo, mas a conferência do servidor, com a organização travada, continua recusando novos repetidos.
