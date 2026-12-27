# #1178 — Ficha do aluno: convidar o adulto e corrigir os dados do responsável

Origem: issue #1178 (achados ALU-02 e ALU-03 da auditoria, épico #1170), com o acesso do adulto que veio da #1172 e a D8 dela.
Tempos: especificar - · construir 60 (com a espera da fila) · verificar - (regressão -) · entregar -

## 1. Objetivo

A gestão consegue, pela ficha: convidar para o portal o adulto que está sem acesso; tirar o acesso de quem não deveria ter; corrigir nome, celular, CPF e e-mail do responsável. Corrigir um e-mail fecha de verdade o convite que foi para o endereço errado.

Fora do escopo:
- mudar o e-mail de login de qualquer pessoa (só ela, em Minha conta, RN-ACE-15);
- reaceite do termo quando quem aceitou era a pessoa errada (ver Riscos: pede issue própria);
- devolução real de e-mail (Sprint 22); convites da importação (#153, #154); apagar o login (#1189);
- juntar dois cadastros de responsável já existentes.

## 2. Requisitos

- R1: a ficha do adulto sem acesso convida para o e-mail atual (e-mail corrigido, menor que fez 18, cadastro rápido completado).
- R2: trocar o e-mail do adulto antes do aceite cancela o convite antigo e encerra o vínculo pendente, além de soltar a conta.
- R3: a gestão tira o acesso do adulto, pendente ou ativo; ele deixa de ver os dados na hora e pode ser convidado de novo.
- R4: a gestão corrige nome, celular, CPF e e-mail do responsável, com auditoria.
- R5: e-mail do responsável: acesso pendente ou tirado, cancela o convite antigo e convida o endereço novo; acesso ativo, a gestão não troca.
- R6: nenhuma correção junta duas pessoas nem passa a uma os filhos da outra; quem não alcança todos os alunos do responsável não muda CPF nem e-mail.
- R7: a gestão tira o acesso do responsável que não pode ser desligado (único responsável do menor), para então corrigir o e-mail.
- R8: responsável desligado de todos os alunos volta com o mesmo CPF e outro e-mail.
- R9: corrigir o e-mail tira a marca "Com problema" (RN-ALU-10).
- R10: aos 18 anos nada muda sozinho: a gestão convida o aluno e ainda consegue ver, corrigir e desligar o responsável.
- R11: toda rota nova: 401, 403, 404 fora do alcance e 404 em outra academia.

## 3. Critérios de aceite

Adulto:
- CA1 (falha hoje): dado o adulto sem acesso, nos três casos do R1, quando a gestão usa "Enviar Convite", então sai um e-mail `INVITE` para o e-mail atual, a conta fica ligada, `portalAccess` vira `PENDING` e, depois do aceite, o portal mostra só ele.
- CA2 (falha hoje): dado o adulto convidado no endereço errado, quando o e-mail é trocado na ficha, então o link antigo responde 410, o vínculo antigo fica `ENDED`, `student.account_id` fica nulo e a ficha oferece o convite. Mudar só maiúsculas não fecha nada.
- CA3 (falha hoje): dado o aceite confirmado antes da troca, inclusive em corrida, então a ligação e o acesso continuam (RN-ACE-28).
- CA4 (falha hoje): dado o adulto com acesso `ACTIVE` e sessão aberta, quando a gestão tira o acesso, então a requisição seguinte dessa sessão ao portal dá 403, `account_id` fica nulo, o login e os vínculos da pessoa em outra academia continuam e a ficha volta a oferecer o convite. Com `PENDING`, o link morre (410).
- CA5 (falha hoje): dado o acesso tirado, quando a gestão corrige o e-mail e convida, então só a pessoa nova entra. Se o e-mail é o mesmo, a pessoa aceita com a senha que já tem.
- CA6: menor, acesso pendente ou ativo, ou acesso encerrado pelo prazo de ex-aluno: convidar dá 409 `CONFLICT`. Anonimizado: 409 `STUDENT_ANONYMIZED`. Sem e-mail: 200 `NO_EMAIL`. E-mail de outra pessoa da academia: 200 `EMAIL_IN_USE`, sem convite nem conta criada. O quinto convite em 24 horas para a mesma conta nesta academia: 429.
- CA7: conta que já existe em outra academia e conta que não existe dão a mesma resposta (`SENT`).

Responsável:
- CA8 (falha hoje): dado o responsável, quando a gestão muda nome, celular e CPF, então a ficha mostra o novo e cada aluno ligado ganha `student.guardian_updated` com os campos só como "alterado". Sem mudança, nada é gravado. Vale com acesso ativo.
- CA9 (falha hoje): dado o acesso pendente, quando o e-mail muda, então o convite antigo dá 410, o vínculo antigo fica `ENDED`, sai um convite para o e-mail novo e só quem o aceita vê os filhos. A conta antiga não muda de e-mail nem perde vínculo de outra academia.
- CA10 (falha hoje): dada a troca do CA9, então a cobrança seguinte, o lembrete, o recibo, o comunicado e o aviso dos 18 anos vão para o endereço novo, `emailProblem` fica falso e o envio não é mais pulado por `EMAIL_PROBLEM`.
- CA11 (falha hoje): dado o acesso ativo, quando o pedido traz outro e-mail, então 409 e nada é gravado, nem os outros campos; o `GET` traz `canChangeEmail` falso.
- CA12: CPF ou e-mail de outro responsável, ou e-mail que é da conta de um aluno adulto com outro CPF: 409 `GUARDIAN_CONFLICT`, nada muda e o convite aberto continua válido. O mesmo ao vincular um responsável.
- CA13: dado o responsável de um aluno na unidade A e outro na B, quando o Administrador só da A edita, então nome e celular são aceitos (e valem para os dois alunos); CPF ou e-mail dão 403 sem gravar nada. O Coordenador muda tudo.
- CA14 (falha hoje): dado o único responsável de um menor, com acesso ativo, quando a gestão tira o acesso, então a sessão dele deixa de ver o menor, o vínculo com o aluno e o papel financeiro continuam, e o e-mail pode ser corrigido (CA9). "Convidar de novo" no mesmo e-mail também funciona.
- CA15 (falha hoje): dado o responsável desligado de todos os alunos, quando é vinculado com o mesmo CPF e outro e-mail, então 200, o cadastro é o mesmo e o convite vai para o e-mail novo. Se ainda tem algum aluno, continua `GUARDIAN_CONFLICT`.
- CA16 (falha hoje): dado o acesso encerrado pelo prazo (`retention_ended_at`), então a ficha mostra "Encerrado pelo prazo de ex-aluno", sem botão de convite.

Comuns:
- CA17: as cinco rotas novas e o reenvio: sem sessão 401; Professor, Aluno e Responsável 403; Administrador fora do alcance e gestão de outra academia 404; responsável que não é daquele aluno 404.
- CA18 (tela, falha hoje): o cartão Contato e a aba Responsáveis fazem CA1 a CA16; a janela de correção tem carregando, erro com "Tentar de novo", sem permissão e não encontrado; 360 px e axe nos dois temas.
- CA19 (tela, falha hoje): aluno de 18 anos ou mais com responsável ligado mostra a aba Responsáveis à gestão; sem responsável, e para o Professor, a aba continua só no menor.

## 4. Plano técnico

### Causa raiz

- `student/StudentGuardians.java:298-312`: só copia convite que já está pendente. Não há rota que chame `StudentAccess.invite` fora da matrícula e do cadastro rápido.
- `student/StudentAccess.java` (`dropPending`): limpa a coluna e deixa `account_link` `PENDING` e `account_invite` aberto.
- `student/StudentEdit.java:105-108`: o `update` não limpa `email_problem_at`; o endereço novo herda a marca, e `mail/EmailService.java:115` passa a pular os envios para ele. `ContactEmailSync` já limpa.
- `student/StudentGuardians.java:145-154`: CPF existente com outro e-mail é sempre conflito, e a linha `guardian` sobrevive ao desligamento (`:248-272`).
- O responsável não tem coluna de e-mail: o endereço é o `account.email` da conta em `guardian.account_id`. Por isso corrigir o e-mail é **apontar o cadastro para outra conta**, nunca alterar `account.email`.
- `unlink` recusa o único responsável do menor (`:255`). Logo, a frase da issue "como já faz com o responsável" não vale nesse caso: hoje não há como tirar o acesso dele.
- `student/Students.java:468` mostra como `PENDING` tudo o que não é `ACTIVE`. Encerrado aparece "Acesso Pendente" com um botão que dá 403.

### Etapa 1: o adulto (servidor)

**`student/StudentAccess.java`** (ganha `LinkService` e `Clock`; `InviteService` não muda, para não cruzar com a #1171)
- `of`: devolve `EXPIRED` quando `l.status = 'ENDED' and l.retention_ended_at is not null`. Quem lê: `invite` (só compara com `ACTIVE`), `copyStudentInviteLink` (só aceita `PENDING`), `portalAccess`.
- Novo, usado pelos dois papéis:

```java
/** Cancela os convites abertos e encerra o vínculo de portal da conta. Devolve o vínculo encerrado; vazio se não havia o que encerrar. */
Optional<UUID> close(AccountPrincipal who, UUID account, Role role, boolean onlyPending)
```
  1. `update account_invite set canceled_at = :now` dos abertos dos vínculos dessa conta, organização e papel;
  2. `select id from account_link where … and status = 'PENDING' for update` (ou `in ('PENDING','ACTIVE')`);
  3. `links.endInScope(actor, org, id)`, que já encerra, solta a sessão aberta e audita `link.ended`.
  A ordem convite e depois vínculo é a do `InviteService.accept`: não há impasse, e o passo 2 vê o aceite que acabou de ser gravado. `sessionsAfter` não é preciso, porque só trata vínculo de gestão.
- `dropPending(who, studentId)`: se `PENDING`, chama `close(…, true)` e só zera `account_id` se ele devolveu vínculo. Se veio vazio, a pessoa acabou de aceitar: não solta nada (CA3).
- `remove(who, student, ip)`: `of` precisa ser `PENDING` ou `ACTIVE`, senão 409; `close(…, false)`; zera `account_id`; audita `student.access_removed` com `accountId` e `linkId`. **Zerar a coluna é obrigatório**: o portal acha o aluno por `student.account_id` seja qual for o papel da sessão (`PortalShell.LINKED`), e quem também é responsável continuaria vendo a ficha.
- `requireInviteQuota(org, account)`: 4 ou mais linhas em `account_invite` dessa conta e organização nas últimas 24 horas dá `IdentityException(TOO_MANY_REQUESTS)`. É o "1 + 3 reenvios" da RN-ACE-13. Sem isso, tirar e convidar em sequência enviaria e-mails sem limite, porque `checkResendLimit` só conta `resend = true`. A matrícula não passa por aqui.

**`student/StudentGuardians.java`** (já tem `lock`, `send` e `StudentAccess`)
- `inviteStudent(who, id, ip)`: `requireAccess`; na transação, `lock` (404 e anonimizado); menor, `PENDING`, `ACTIVE` ou `EXPIRED` dá 409; cota da conta do e-mail, se existe; `access.invite`. Depois do commit, `invites.sendInvite` no mesmo `try/catch` de `EnrollmentConclusion.afterCommit` (`FAILED` se o envio falhar). Devolve `{ inviteStatus }`.
- `removeStudentAccess(who, id, ip)`: `lock` + `access.remove`; devolve `Students.Detail`.

**`student/StudentEdit.java`**: passa `who` a `dropPending`; no `update`, `email_problem_at = case when :emailChanged then null else email_problem_at end`, com a comparação `login()` que já existe.

**`student/StudentRecords.java`**: `portalAccess` passa a devolver também `EXPIRED`; `ENDED` e `NONE` seguem nulos ("sem acesso"). `LAST_CHANGE_ACTIONS` ganha `student.guardian_updated`.

**`student/StudentController.java`**: `POST /{id}/portal-invite` (200) e `POST /{id}/portal-access/remove` (200, `StudentDetail`).

### Etapa 2: o responsável (servidor)

Rotas em `StudentController`, métodos em `StudentGuardians`:

| Rota | O que faz |
| --- | --- |
| `GET /{id}/guardians/{guardianId}/data` | dados para a janela, com o que quem chama pode mudar |
| `PUT /{id}/guardians/{guardianId}/data` | corrige; corpo `{ name, cpf, email, phone }`, todos obrigatórios; devolve `StudentDetail` |
| `POST /{id}/guardians/{guardianId}/access/remove` | tira o acesso; devolve `StudentDetail` |
| `POST /{id}/guardians/{guardianId}/invite` (existe) | passa a aceitar também o acesso tirado pela gestão |

O `PUT …/{guardianId}` atual só passa o financeiro e fica como está. O CPF vem só do `GET …/data`, com `Cache-Control: no-store`; não entra em `StudentDetail` nem na ficha.

`GET` devolve `{ name, cpf, email, phone, access, otherStudents, canChangeIdentity, canChangeEmail, canRemoveAccess }`:
- `canChangeIdentity`: Coordenador, ou Administrador que alcança **todos** os alunos do responsável (`not exists` aluno ligado fora de `Students.inUnits(":reach")`);
- `canChangeEmail`: `canChangeIdentity`, vínculo `GUARDIAN` nem `ACTIVE` nem `EXPIRED`, e a conta não é de um aluno adulto com acesso `ACTIVE` nesta academia (é o login dele);
- `canRemoveAccess`: `canChangeIdentity`, vínculo `ACTIVE`, e a conta não é de aluno adulto desta academia. Se for, encerrar o vínculo não esconderia os filhos (`LINKED` olha a conta, não o papel); para esse caso existe Desligar;
- `otherStudents`: quantos outros alunos, sem nome nem unidade.

`updateData`, numa transação, na ordem:
1. `requireAccess`, `clean(in, false)`, `lock` do aluno, `requireLinked`, linha do responsável com `for no key update` (duas edições partindo de alunos diferentes).
2. Compara; e-mail sem espaços nem maiúsculas. Nada mudou: devolve sem gravar.
3. CPF ou e-mail mudou sem `canChangeIdentity`: `AccessDeniedException` (403). E-mail mudou sem `canChangeEmail`: 409 `CONFLICT`.
4. `requireFree(org, guardianId, cpf, contaDoEmail)`: 409 `GUARDIAN_CONFLICT` se o CPF é de outro responsável, se a conta é de outro responsável, ou se a conta (a nova, ou a atual quando só o CPF muda) é de um aluno com CPF preenchido e diferente. Vem **antes** de fechar qualquer convite.
5. E-mail mudou: cota; se estava `PENDING`, `access.close(who, contaAntiga, GUARDIAN, true)`, e vazio significa que aceitou agora: 409 e desfaz tudo; `invites.inviteGuardian` para o e-mail novo; `account_id` novo e `email_problem_at = null`.
6. `update guardian`, e um `student.guardian_updated` **por aluno ligado** (a ficha dos irmãos também mostra), com `guardianId`, campos "alterado" e, na troca de e-mail, `accountId` antes e depois. `DuplicateKeyException` vira `GUARDIAN_CONFLICT`, como em `attach`.
7. Depois do commit, `send`.

`removeGuardianAccess`: `lock`, `requireLinked`, sem `canChangeIdentity` 403, sem `canRemoveAccess` 409, `access.close(…, false)`, audita `student.guardian_access_removed` em cada aluno ligado. Não mexe em `student_guardian` nem no financeiro: cobranças e avisos por e-mail continuam.

`resendInvite`: `PENDING`, como hoje; `ENDED` sem prazo, cota + `inviteGuardian` + `send`, com a auditoria de reenvio que já existe; `EXPIRED`, 409. `copyInviteLink` fora de `PENDING` passa de 403 para 409.

`attach` (`:139-188`), dois acréscimos:
- CPF existente com outro e-mail, **sem nenhum aluno ligado** e sem dono para o e-mail: reaproveita a linha com nome, celular e conta novos, marca de problema limpa e convite novo (R8). Com aluno ligado, continua conflito: o caminho é a correção.
- a mesma recusa de `requireFree` para a conta de aluno com CPF diferente (D8 da #1172).

`student/Students.java:468`: `access` passa a `ACTIVE`, `PENDING`, `ENDED` ou `EXPIRED` (a consulta lê `retention_ended_at`). Sem linha de vínculo continua `PENDING`.

`messages.properties`: `error.GUARDIAN_CONFLICT` = "Este e-mail ou CPF já é de outra pessoa da academia. Confira os dados. Nada foi salvo."

### Etapa 3: contrato, mock e telas

**`docs/openapi.yaml`**: as cinco rotas novas; `StudentGuardianData`, `StudentGuardianDataInput`, `PortalInviteResult`; `access` com `ENDED` e `EXPIRED` (duas listas, `:10866` e `:11035`); `portalAccess` com `EXPIRED`; textos de `PUT /students/{id}`, de vincular (R8) e de reenviar.

**`mocks/handlers.ts`**: as rotas, com estado em memória ao lado de `studentPortalAccess` e `guardianCpfs`; trocar e-mail e tirar acesso mudam o `access`; `EMAIL_IN_USE`, 403 de identidade e 429 alcançáveis.

**`RecordSummary.tsx`, cartão Contato** (só gestão e aluno não anonimizado): campo "Acesso ao Portal" no adulto.

| Situação | O que aparece |
| --- | --- |
| sem acesso, com e-mail | "Sem Acesso" e botão "Enviar Convite" |
| sem acesso, sem e-mail | "Sem Acesso" e "Preencha o e-mail do aluno para convidar." |
| `PENDING` | "Acesso Pendente", "Copiar link do convite" (já existe) e "Cancelar Convite" |
| `ACTIVE` | "Com Acesso" e "Tirar Acesso" |
| `EXPIRED` | "Encerrado pelo prazo de ex-aluno. Uma nova matrícula devolve o acesso." |

Tirar e cancelar abrem o `ConfirmDialog` (`danger`, sem motivo): "{{nome}} deixa de ver os dados no portal agora. O cadastro, as cobranças e o login da pessoa continuam." Os resultados do convite reusam os textos de `enrollmentWizard.done.invite`, menos `FAILED`, que lá fala da matrícula; aqui: "O convite foi criado, mas o e-mail não saiu. Copie o link do convite."

**`RecordGuardians.tsx`**: botão "Corrigir Dados" em cada responsável; etiqueta "Sem Acesso" em `ENDED` (com "Convidar de Novo", mesma rota do reenvio) e "Encerrado pelo prazo de ex-aluno" em `EXPIRED`; reenviar e copiar só em `PENDING`, como hoje.

**`GuardianEditDialog.tsx`** (novo, irmão de `GuardianLinkDialog`, com `Modal`, `Input`, `CpfField`, `PhoneField` e `Banner` que já existem; nenhum componente base novo). Busca o `GET …/data` ao abrir.
- `otherStudents > 0`: "Este responsável tem mais {{count}} aluno(s). A mudança vale para todos."
- e-mail bloqueado por acesso ativo: campo só de leitura com "Este e-mail é o login de {{nome}}. Só a própria pessoa troca, em Minha conta."; com `canRemoveAccess`, também "Se quem aceitou não é {{nome}}, tire o acesso e depois corrija o e-mail." e o botão "Tirar Acesso", que fecha a janela e abre a confirmação;
- sem `canChangeIdentity`: CPF e e-mail só de leitura, com "Este responsável tem aluno em outra unidade. Peça ao Coordenador.";
- e-mail alterado: "O convite anterior deixa de valer e um novo vai para este endereço.";
- texto fixo: "Para trocar de pessoa, vincule a nova e desligue esta.";
- 409 `CONFLICT` recarrega os dados.

**`StudentRecordPanel.tsx`**: a aba Responsáveis existe se `minor` ou se `canEdit` e há responsável ligado (D7). O cartão do Resumo continua só no menor.

`pt-BR.json`: os textos acima; `GUARDIAN_CONFLICT` nos dois lugares ("O CPF ou o e-mail já é de outra pessoa da academia. Se ela também treina, confira primeiro o CPF na ficha de aluno dela."); e o histórico: "Dados do Responsável Corrigidos", "Acesso ao Portal Retirado", "Acesso do Responsável Retirado" (`auditoriaAcoes.test.ts` exige os três). `types.ts`: os tipos novos.

**Telas que este item pode mudar:** Ficha do aluno (Resumo, Responsáveis, Histórico). Referências a regerar, conferindo a diferença: `ficha-aluno`, `ficha-aluno-acoes`, `aluno-desligar-responsavel`. Caso novo: `aluno-corrigir-responsavel`. `ficha-professor` e `ficha-aluno-menor` não podem mudar.

### Especificação (antes do código)

- **RN-ACE-28**, troca antes do aceite. Hoje: "…a desfaz, porque o convite era do endereço anterior." Novo, no lugar: "…a desfaz, cancela o convite e encerra o vínculo pendente; a ficha passa a oferecer o convite para o endereço novo."
- **RN-ACE-29 (nova; livre na base e nos planos em andamento).** "Acesso ao portal pela ficha. A gestão convida o aluno adulto sem acesso e tira o acesso do aluno adulto ou do responsável, pendente ou ativo, com auditoria. Tirar o acesso cancela o convite, encerra o vínculo com esta academia e vale na hora, também para a sessão aberta; o cadastro, as cobranças, o login e os vínculos em outras academias continuam. A volta é por convite novo. O acesso encerrado pelo prazo do ex-aluno só volta com nova matrícula (RN-INA-09). São no máximo quatro convites por dia por pessoa na academia. Se o responsável também treina na academia com a mesma conta, tira-se o acesso desligando-o do aluno."
- **RN-RSP-08 (nova).** "A gestão corrige nome, celular, CPF e e-mail do responsável, e a correção vale para todos os alunos dele. CPF e e-mail só por quem alcança todos esses alunos. O e-mail é o login da pessoa: com acesso ativo, só ela o troca (RN-ACE-15); sem acesso ativo, a correção cancela o convite anterior e convida o endereço novo, sem alterar conta nenhuma. CPF ou e-mail que já é de outra pessoa da academia é recusado, sem dizer de quem. Responsável sem nenhum aluno pode ser vinculado de novo com o mesmo CPF e outro e-mail."
- **RN-ALU-10**, no fim: "Corrigir o e-mail tira a marca."
- **RN-RSP-07**, no fim: "O acesso do responsável continua até a gestão desligá-lo."
- **RF-ALU-03**: "mais **Responsáveis só quando o aluno é menor**" passa a "mais **Responsáveis quando o aluno é menor ou, para a gestão, enquanto houver responsável ligado** (RN-RSP-07)"; incluir as ações novas.

### Quem lê o e-mail e a conta do responsável

Todos leem na hora por `guardian.account_id`; nenhum guarda cópia. Trocar a conta atualiza todos sem mudança neles.

| Leitor | Efeito da troca |
| --- | --- |
| `billing/ChargeNoticeJob`, `ReminderSender`, `ChargeActions`; `payment/Payments`, `PaymentConfirmations` (`Charges.payerEmail`) | cobrança, lembrete e recibo vão para o novo, inclusive das cobranças já abertas (`payer_guardian_id` é o mesmo) |
| `student/PayerEmail` (`SituationNotice`, `PlanWrite`, `GraduationRegistration`) | bloqueio, reajuste e graduação, idem |
| `communication/AnnouncementRecipients`, `WelcomeEmail`, `MajorityNoticeJob` | idem |
| `mail/EmailService.skipReason`, `EmailProblems`, `EmailBounces` | a marca é limpa na troca |
| `student/EmailHistory` | "Envios" lista os endereços atuais: os envios ao endereço errado saem da ficha e ficam em Comunicados › Envios do Coordenador |
| `search/GlobalSearch`, `Students` (lista, selos, ficha), `StudentGuardians.lookup` | mostram o novo |
| `PortalShell.LINKED`, `PortalStudents`, `PortalTerms`, `SessionService`, `RetentionAccessJob`, políticas da V61 | o acesso passa à conta nova, depois do aceite |
| `StudentAnonymization` | trata a conta atual; a antiga já ficou sem vínculo |
| `notification/InvitePendingJob` | ignora convite cancelado |

`BlockWarningSms` e `OverdueCharges` usam nome e celular do cadastro: também mudam. O CPF é lido no selo "Cadastro incompleto", na busca e em `StudentAccess.someoneElse`. Recibo já emitido não muda.

### Testes que existem e mudam

- `AdultPortalAccountIT.emailChangedBeforeAccepting` (CA9 da #1172): aceita o convite antigo e espera portal vazio; agora o aceite dá 410.
- `StudentGuardiansTab.test.tsx:277` e `StudentRecordPanel.test.tsx:330` (893 CA6): usam adulto **com** responsável e esperam a aba ausente. O adulto passa a ter lista vazia, e entra um caso com responsável. `e2e/ficha.spec.ts` usa adulto sem responsável e não muda.
- `StudentGuardiansIT.reusesGuardian`: não muda, porque o CPF repetido ali ainda tem aluno.
- `StudentGuardiansIT.permissionsAndIsolation` ganha as rotas do responsável.
- `students.msw.test.ts` e `studentRecord.msw.test.ts`: acompanham o contrato.

### Riscos

- **Termo aceito pela pessoa errada.** `PortalTerms.pending` olha só se existe aceite do aluno, não de quem. Depois de tirar o acesso de um estranho que aceitou o termo, a pessoa certa não é chamada a aceitar. Anular aceite é regra nova com peso jurídico: recomendo issue própria. O registro com conta, data e IP continua.
- **Link do convite.** Administrador com um só aluno do responsável já pode copiar o link do convite pendente (RN-ACE-26). Este item não amplia isso, porque o e-mail exige alcance total, e também não o fecha.
- **Conta desativada ou da equipe da plataforma**: o convite dá o mesmo 403 da matrícula, sem motivo. A correção inteira é desfeita.
- **Nome na tela do convite**: vem de `account.name`, gravado no primeiro convite. Corrigir só o nome não muda essa tela, porque a conta pode ser usada por outra academia.
- **Mesmo CPF errado no aluno e no responsável** (pessoa que treina): corrige-se primeiro a ficha de aluno, depois o responsável. Na ordem inversa dá `GUARDIAN_CONFLICT`; o texto do erro diz isso.
- **Pedido de exclusão aberto** por quem perdeu o acesso continua aberto, com o prazo dele.
- **Dados antigos**: conta solta pela #1172 antes deste item pode ter convite aberto por até 7 dias. Não há produção; não vale migração.

### Cruzamentos

| Item | Onde | Cuidado |
| --- | --- | --- |
| #1171 | `InviteService.accept` | não toco no arquivo; o CA3 depende da ordem convite e depois vínculo no aceite: reconferir quando ela entrar |
| #1180 | `Students.java` (lista) e `handlers.ts` | mudo só `guardians()`, no fim da classe |
| #1179 (tela) | `StudentGuardians.attach`, usado pela matrícula | dois casos mudam (R8 e D6); códigos de erro iguais |
| #1182 | nenhum arquivo de produção | só `openapi.yaml` e `pt-BR.json` |
| #1194 | contrato, mock e teste de fumaça | mexe em `StudentRecord` e `StudentDetail`; quem entrar depois ajusta o contrato e inclui as rotas novas |
| #1189, #153, #154 | `StudentAccess.close` e `invite` | ficam prontos para eles |

## 5. Tarefas

Todo comando pesado passa por `pesada.sh`. ITs: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`.

- [ ] T1: especificação. Prova: leitura do diff.
- [ ] T2: testes de todas as etapas, vistos falhar numa rodada só. `student/StudentPortalAccessIT` (CA1 a CA7, CA16, CA17) e `student/GuardianDataIT` (CA8 a CA17), pela API e com aceite pela rota pública, sem gravar conta nem vínculo por SQL; senha dos testes `Abcdefg1`. Corridas do CA3 e do e-mail do responsável com duas transações, como em `PaymentLockOrderIT`.
- [ ] T3, etapa 1 (R1, R2, R3, R9). Prova: `StudentPortalAccessIT,AdultPortalAccountIT,StudentEditIT,StudentInviteLinkIT,RetentionAccessJobIT`.
- [ ] T4, etapa 2 (R4 a R8). Prova: `GuardianDataIT,StudentGuardiansIT,StudentInviteLinkIT,EnrollmentNewStudentIT,StudentRecordIT,EmailProblemsIT,ContactEmailSyncIT,MajorityNoticeJobIT`, junto com a T3 numa chamada só.
- [ ] T5, etapa 3: contrato, com `-Dtest='OpenApiContractTest,ContractRoutesTest'`; mock, telas e textos, com `npm run lint`, `npm run typecheck`, `npm run test:estrutura` e `npx vitest related` dos arquivos de `features/students` alterados, mais `auditoriaAcoes.test.ts` e os `students*.msw.test.ts` (sem `handlers.ts` nem `pt-BR.json` no `related`).
- [ ] T6: `e2e/ficha.spec.ts` ganha convidar o adulto e corrigir o responsável; casos visuais da ficha. `gitleaks` sem achado.

## 6. Decisões

As marcadas com **(visível)** mudam o que a pessoa vê.

- D1 **(visível)**: acesso ativo, a gestão não troca o e-mail do responsável. É a regra da conta do aluno e do professor. Descartado: pedir a troca em nome da pessoa.
- D2: corrigir o e-mail aponta o cadastro para outra conta. Descartado: alterar `account.email` de conta nunca ativada, porque outra academia pode tê-la convidado também.
- D3 **(visível)**: nome e celular, qualquer Administrador que alcança um dos alunos (RN-ALU-07); CPF e e-mail, só quem alcança todos. Sem isso, uma unidade passaria a outra pessoa o acesso ao aluno de outra unidade.
- D4 **(visível)**: "Tirar Acesso" também para o responsável. A issue pede só o do adulto, mas o único responsável de um menor não pode ser desligado, e um estranho que aceitou continuaria vendo a criança. É o acréscimo de escopo do plano; sem ele, o CA14 sai.
- D5 **(visível)**: trocar o e-mail do responsável convida na hora (a issue pede); trocar o do adulto só oferece o botão (a issue diz "oferece").
- D6 **(visível)**: vincular ou corrigir responsável com o e-mail da conta de um aluno adulto de **outro CPF preenchido** é recusado. Se o aluno está sem CPF, passa: é o pai do cadastro rápido, o caso que a D8 da #1172 quis preservar.
- D7 **(visível)**: a aba Responsáveis aparece no aluno de 18 anos ou mais enquanto houver responsável ligado. Ajusta a decisão do dono da issue 893 ("só no menor"), porque sem ela a RN-RSP-07 não tem onde ser cumprida. Pede `decidido pelo agente` na issue.
- D8 **(visível)**: tirar o acesso não pede motivo nem envia e-mail, como no professor. Desligar o responsável continua pedindo motivo e avisando.
- D9 **(visível)**: acesso encerrado pelo prazo aparece com esse texto e sem botão, em vez de "Acesso Pendente".
- D10: quatro convites em 24 horas por conta e academia, só nas ações da ficha.
- D11: `inviteStatus` responde 200 também quando não convida, como na matrícula; não há código de erro novo.

Ajuste da coordenação na aprovação: a confirmação de "Tirar Acesso" do responsável também diz que as cobranças e os avisos por e-mail continuam indo para o endereço cadastrado até ele ser corrigido.

## Construção

Teste primeiro. A rodada sem a correção teve 23 falhas no servidor (as 21 dos dois testes novos e 2 do `AdultPortalAccountIT`, que passou a esperar o convite cancelado e o prazo do ex-aluno) e 14 na tela e no mock. Em três testes do servidor a primeira falha era do próprio teste (a edição de quem veio do cadastro rápido pede endereço), então o CA1, o CA7 e a parte do adulto no CA17 não foram vistos falhar pelo motivo certo. O CA3 da corrida falhou porque a troca não esperava o convite: é o defeito descrito na causa raiz.

| Critério | Teste escrito |
| --- | --- |
| CA1 a CA7, CA16, CA17 (adulto) | `student/StudentPortalAccessIT` (8 casos, com aceite, sessão e corrida de verdade nas duas ordens) |
| CA8 a CA17 (responsável) | `student/GuardianDataIT` (13 casos, idem) |
| CA2 e prazo do ex-aluno no que já existia | `student/AdultPortalAccountIT` |
| CA18 | `RecordSummary.test.tsx`, `StudentGuardiansTab.test.tsx`, `e2e/ficha.spec.ts` (360 px e axe nos dois temas) |
| CA19 | `StudentGuardiansTab.test.tsx`, `StudentRecordPanel.test.tsx` |
| Contrato e mock | `OpenApiContractTest`, `ContractRoutesTest`, `studentRecord.msw.test.ts` |

Diferenças para o plano:
- Os auxiliares do `AdultPortalAccountIT` foram para `AdultPortalBase`, para os três testes usarem o mesmo caminho de matrícula, aceite e sessão. Nenhum caso que existia foi retirado.
- As rotas novas do responsável têm o teste de permissão em `GuardianDataIT`, e não em `StudentGuardiansIT`.
- O cartão Contato ganhou o componente `PortalAccess.tsx`, em vez de crescer dentro do `RecordSummary.tsx`.
- O responsável sem linha de vínculo (dado antigo) aparece "Acesso Pendente", como hoje, e o reenvio passa a convidá-lo em vez de responder 403.
- Copiar o link do convite do responsável sem acesso responde 409. Com acesso ativo, a resposta não mudou.
- Na aba Responsáveis, recusa por situação (409) recarrega a ficha, como já fazia o "Copiar link do convite".
- Cancelar o convite do adulto tem texto próprio na confirmação: quem ainda não aceitou não "deixa de ver" nada.
- Modelo do recibo no CA10: `PAYMENT_CONFIRMED`.

### O que rodou e o que não rodou

Em 27/12 o dono pediu para não rodar mais teste por item: todos rodam de uma vez no PR da branch do épico para a `dev`. Antes do pedido, com o código das três etapas ainda sem commit sobre `b6597698`, rodaram:
- 12 classes de banco: 77 testes, 75 passaram e 2 falharam por defeito do próprio teste. `StudentPortalAccessIT.comesBackByInvite` não aceitava o termo antes de abrir o portal. `GuardianDataIT.everyoneWritesToTheNewAddress` esperava outro nome de modelo no recibo, e a lista de e-mails do erro trazia o recibo no endereço novo. Os dois foram corrigidos depois.
- `OpenApiContractTest`, `ContractRoutesTest` e `StudentRecordsTest`: 8 passaram.
- `test:estrutura`: 1024 passaram. Vitest de `features/students` e dos mocks: 706 passaram e 1 falhou, por uma troca de texto minha num teste antigo, já desfeita.

Não executado; roda no PR final:
- os dois casos de banco e o de tela acima, depois da correção;
- `e2e/ficha.spec.ts`, inclusive o caso novo (360 px e axe da ficha e da janela);
- o teste visual;
- o teste de fumaça (`npm run fumaca`), que agora lê a rota nova;
- qualquer teste depois de trazer a branch do épico para esta.

Depois da mescla da branch do épico (com a #1171, a #1179, a #1180, a #1182, a #1184 e a #1194), só foram conferidos a compilação do servidor e dos testes, o lint, os tipos, a numeração e o gitleaks. No `InviteService.accept` da #1171 a ordem continua convite e depois vínculo, de que dependem o CA3 e a troca de e-mail do responsável; as duas etapas entram depois do aceite. Para a #1194, `fumaca/contrato.fumaca.ts` ganhou o `GET …/data`, com os responsáveis que o seed já tem. O `npm run contrato:mock` não foi rodado, porque ele executa o Vitest e a tabela só guarda parâmetros de consulta: nenhuma rota nova tem.

### A gerar no PR final

Referências visuais, todas da ficha do aluno. A diferença ainda não foi conferida.
- Caso novo: `aluno-corrigir-responsavel`.
- Mudam: `ficha-aluno` e `ficha-aluno-acoes` (Acesso ao Portal no cartão Contato), `aluno-desligar-responsavel` e `ficha-aluno-responsaveis` (botão "Corrigir Dados").
- Podem mudar: `ficha-aluno-anonimizar` e outras janelas abertas sobre o Resumo do adulto.
- Não podem mudar: `ficha-professor`, `ficha-aluno-menor`, `ficha-aluno-anonimizado`.

### Limite conhecido

O portal acha os alunos pela conta, e não pelo papel da sessão. Se a gestão tira o acesso de um responsável e depois a mesma pessoa, com o mesmo CPF e o mesmo e-mail, vira aluna com acesso, ela volta a ver os filhos. Para impedir, desliga-se a pessoa do aluno (RN-ACE-29).
