# 730 — RN-ACE-26 · Convite do portal por link: copiar link

Origem: issue #730 (Sprint 12, entrega 1 · produto; módulo: alunos). Branch: `item/730-convite-portal-copiar-link`.
Tempos: especificar 9 · construir 33 (1 correção) · verificar 36 (regressão 30, 2 rodadas) · entregar 3

## 1. Objetivo

Na ficha do aluno, a gestão (Coordenador e Administrador) passa a poder copiar o link de um convite novo do portal, para mandar por conta própria (WhatsApp, por exemplo) quando o e-mail cai no spam ou está errado. Vale para o aluno adulto e para cada responsável com convite pendente. É o caminho de reserva já previsto em `00-visao-geral.md` (conexão E-mail).

Fora do escopo: reenvio por e-mail do convite do aluno adulto (hoje só o responsável tem "Reenviar convite" na ficha; ver D1); qualquer envio por WhatsApp (RNF-42); copiar link de convite da gestão (Administrador, Professor) ou do Coordenador; mostrar de novo um link já gerado.

## 2. Requisitos

- R1: a especificação ganha a RN-ACE-26 (`02-contas-e-acesso.md`) e a nota correspondente em RN-RSP-06 (`08-alunos-e-responsaveis.md`), sem WhatsApp.
- R2: copiar o link gera um convite novo, cancela o anterior (inclusive o que foi enviado por e-mail), vale 7 dias e uso único, e devolve o link uma única vez, na resposta da ação (D2).
- R3: cada cópia conta no limite de 3 reenvios por dia por pessoa (RN-ACE-13), junto com os reenvios por e-mail; passou do limite, 429 e o mesmo aviso do reenvio.
- R4: só quem pode reenviar o convite pode copiar (Coordenador e Administrador com `STUDENT_MANAGE` no alcance do aluno); isolamento entre organizações; perfil sem permissão recebe 403 e aluno de outra organização, 404.
- R5: só há link para acesso pendente: acesso já ativo responde 409 e o botão não aparece; aluno menor não tem acesso próprio (409 na rota do aluno).
- R6: a auditoria grava como reenvio, com `channel: copy` (e `channel: email` nos reenvios por e-mail), sem link, código nem e-mail; o link não aparece em log, auditoria nem listagem, e a resposta vai com `Cache-Control: no-store`.
- R7: a ficha mostra o botão "Copiar link do convite" para cada responsável com acesso pendente e para o aluno adulto com acesso pendente (D1); copia para a área de transferência com o aviso "Link copiado. Ele vale 7 dias."; funciona em 1440 e 390 px, com os estados de erro e de limite.
- R8: contrato (`docs/openapi.yaml`), MSW, testes e textos em `pt-BR.json` batem com a implementação.

## 3. Critérios de aceite

- CA1 (R1): a RN-ACE-26 existe em `02` e RN-RSP-06 a cita em `08`; nenhuma das duas fala de WhatsApp.
- CA2 (R2): dado um responsável com convite pendente, quando a gestão copia o link, então a resposta traz `link` terminado no código novo e `expiresAt` 7 dias à frente; o convite anterior fica cancelado e só o novo é aceito em `/convite/<código>`; o banco guarda só o hash.
- CA3 (R2): o mesmo vale para o aluno adulto com convite pendente (rota do aluno).
- CA4 (R3): dado 3 reenvios entre e-mail e cópia no dia (em qualquer mistura), quando pede a 4ª ação (e-mail ou cópia), então 429 `TOO_MANY_REQUESTS`; a tela mostra "Muitos reenvios hoje. Tente de novo amanhã.".
- CA5 (R4): Administrador de outra unidade fora do alcance do aluno recebe 404/403 como na rota de reenvio; Professor e perfis do portal recebem 403; Coordenador de outra organização recebe 404; sem sessão, 401.
- CA6 (R5): dado acesso já ativo, quando chama a rota, então 409 e nenhum convite novo; a ficha não mostra o botão. Aluno menor na rota do aluno, 409.
- CA7 (R6): depois de copiar, a auditoria tem `student.guardian_invite_resent` (ou `student.invite_resent` para o aluno) com `channel: copy`, `guardianId` quando houver, e nenhum link, código nem e-mail na linha de auditoria; a tabela de e-mails não ganha mensagem (nada é enviado).
- CA8 (R7): dado responsável com acesso pendente, quando clica "Copiar link do convite", então a área de transferência recebe o link e aparece "Link copiado. Ele vale 7 dias."; se a cópia do navegador falha, o link aparece num campo somente leitura, com seleção, para copiar à mão.
- CA9 (R7): responsável ou aluno com acesso ativo não mostra o botão; perfil sem `canManage` não mostra.
- CA10 (R7, R8): a ficha com o botão passa no axe nos dois temas e cabe a partir de 360 px; o visual a 1440 e 390 px das telas da lista "Telas que este item pode mudar" confere.

## 4. Plano técnico

- Dados: não muda (migração nenhuma). O convite novo usa `account_invite` com `resend = true`, como o reenvio; o limite já conta por `account_id`.
- API (contrato primeiro, depois código):
  - `POST /students/{id}/guardians/{guardianId}/invite/link` e `POST /students/{id}/portal-invite/link`, sem corpo; 200 `{ link, expiresAt }`, `Cache-Control: no-store`; erros 401, 403, 404, 409 (acesso ativo, ou aluno menor na segunda), 429.
  - `StudentRecord` ganha `portalAccess` (`PENDING` | `ACTIVE`), só na ficha da gestão, só para aluno adulto com vínculo STUDENT na organização (achado pelo e-mail do aluno); some quando não há conta.
  - Reenvio por e-mail de responsável passa a gravar `channel: email` na auditoria (a rota não muda).
- Interface: `RecordGuardians` ganha o botão "Copiar link do convite" ao lado de "Reenviar Convite" (acesso pendente, `canManage`); `RecordSummary`, no cartão Contato, ganha o mesmo botão quando `portalAccess === "PENDING"` e `canManage`. Estado de carregamento no botão, toast de sucesso, erro pelo mesmo mapa `errors.*`, e campo somente leitura de reserva quando `navigator.clipboard` falha. Nenhuma rota nova de tela.
- Segurança: permissão conferida no servidor (`students.requireAccess`, `InviteRules.guardianAccess`, alcance do aluno por `lock`/`students.detail`); link só na resposta; hash no banco; sem log do link; auditoria sem link, código nem e-mail; `Cache-Control: no-store`. A conferência de que o aluno é adulto e de que o vínculo é PENDING roda no servidor.
- Arquivos:
  - A alterar: `docs/especificacao/02-contas-e-acesso.md` (RN-ACE-26, e RN-ACE-13 cita a cópia), `docs/especificacao/08-alunos-e-responsaveis.md` (RN-RSP-06 e a aba Responsáveis/Resumo), `docs/openapi.yaml` (duas rotas, `portalAccess` em `StudentRecord`, resposta `InviteLink`).
  - `backend/.../identity/AccountMailer.java` (+ `EmailAccountMailer.java`): método `inviteLink(String code)` que monta `baseUrl + "/convite/" + code`, reaproveitando o `baseUrl` já injetado (nenhum outro implementador existe; `default` não é necessário).
  - `backend/.../identity/InviteService.java`: `resendGuardian` passa a ter irmão `copyGuardianLink` e novo `copyStudentLink`, os três sobre um privado `resendPending(by, org, accountId, role, send)` (mesma checagem de PENDING/ACTIVE, `checkResendLimit` e `issue(... resend=true, "invite.resent")`; só muda enviar ou não o e-mail). `Issued` não muda; o link é montado por quem chama com `mailer.inviteLink`.
  - `backend/.../student/StudentGuardians.java`: `copyInviteLink(who, studentId, guardianId, ip)` e `copyStudentInviteLink(who, studentId, ip)` (mesmo desenho de `resendInvite`: `requireAccess`, `lock`, `requireLinked`, ACTIVE dá `ALREADY_LINKED`, convite fora da transação como no reenvio, auditoria com `channel`); `resendInvite` grava `channel: email`.
  - `backend/.../student/StudentController.java`: duas rotas novas, resposta com `Cache-Control: no-store` (record `InviteLink(link, expiresAt)`).
  - `backend/.../student/StudentRecords.java`: `RecordView.portalAccess` (consulta do vínculo STUDENT pelo e-mail do aluno, só no ramo da gestão).
  - `frontend/src/features/students/types.ts` (`portalAccess`, `InviteLink`), `RecordGuardians.tsx`, `RecordSummary.tsx`, `StudentRecordPanel.tsx` (passa `canManage` ao resumo), novo `useCopyInviteLink.ts` (chama a rota, copia, devolve o link de reserva), `frontend/src/i18n/pt-BR.json` (`students.record.guardians.copyLink`, `copied`, `copyFallback`; `students.record.summary.copyLink`), `frontend/src/mocks/handlers.ts` (duas rotas com o contador de reenvios compartilhado com o reenvio por e-mail, 409 para ativo, `portalAccess` no mock de aluno adulto com e-mail e acesso pendente), `frontend/visual/casos.ts` (caso novo).
  - Testes: `backend/src/test/java/br/com/ctcore/student/StudentInviteLinkIT.java` (a criar), `StudentGuardiansIT.java` (o reenvio passa a conferir `channel: email`), testes de front abaixo.
- Reuso: `InviteService.issue` e `checkResendLimit`, `StudentGuardians.lock/requireLinked`, `OrganizationBase` dos IT, `AccountMailer`/`baseUrl`, o padrão de cópia de `PixPayment.tsx`, `Button writes`, `useToast`, o mapa `errors.*` de `RecordGuardians`.
- Riscos: (1) a cópia consumir o limite diário e a pessoa já ter usado o e-mail: é o pedido da issue (limite conjunto). (2) o convite sai do banco e o link se perde se a resposta falhar ou a cópia falhar: o campo de reserva cobre a cópia; falha de rede pede nova ação (conta no limite). (3) `portalAccess` pelo e-mail pode não achar conta se o e-mail do aluno mudou depois do convite: o botão simplesmente não aparece. (4) o visual de `aluno-desligar-responsavel` e `ficha-aluno` muda pelo botão novo.

Telas que este item pode mudar: ficha do aluno `/alunos/:id` (aba Resumo, cartão Contato; aba Responsáveis). Casos visuais: `aluno-desligar-responsavel`, `ficha-aluno` e o caso novo `aluno-responsaveis` (nos dois temas, 1440 e 390 px). Nenhuma outra tela.

## 5. Tarefas

- [x] T1: atualizar a especificação (RN-ACE-26, RN-ACE-13, RN-RSP-06, RF-ALU-03) e `docs/openapi.yaml` (duas rotas, `InviteLink`, `portalAccess`) — cobre CA1 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` (depois das rotas, em T3)
- [x] T2: back-end do serviço: `AccountMailer.inviteLink`, `InviteService` (`resendPending`, cópia de responsável e de aluno), `StudentGuardians.copyInviteLink` e `copyStudentInviteLink`, `channel` na auditoria — cobre CA2, CA3, CA4, CA6, CA7 — prova: `./backend/mvnw -f backend/pom.xml compile`
- [x] T3: rotas no `StudentController` com `no-store` e `portalAccess` em `StudentRecords`; `StudentInviteLinkIT` (hash e convite anterior cancelado, limite conjunto com o e-mail, 409 ativo e menor, 401/403/404, isolamento entre organizações e entre perfis, auditoria sem link, código nem e-mail, nenhum e-mail enviado) — cobre CA2 a CA7 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentInviteLinkIT -Djacoco.skip=true` e, para o `channel: email`, o mesmo comando com `-Dit.test=StudentGuardiansIT`
- [x] T4: MSW (duas rotas, contador de reenvios único, `portalAccess`) e tipos do front — cobre CA8 a CA9 — prova: `npm run typecheck` em `frontend/`
- [x] T5: interface: `useCopyInviteLink`, botão e campo de reserva em `RecordGuardians` e `RecordSummary`, textos no `pt-BR.json` — cobre CA8, CA9, CA4 (aviso) — prova: `npx vitest run src/features/students/StudentGuardiansTab.test.tsx src/features/students/RecordSummary.test.tsx src/features/students/StudentRecordPanel.test.tsx` (casos novos: copia e mostra o aviso, cópia que falha mostra o campo, 429, 409 recarrega, sem botão com acesso ativo e sem `canManage`)
- [x] T6: caso visual novo `aluno-responsaveis` (aba Responsáveis do aluno com responsável pendente) e regeração das referências só de `aluno-responsaveis`, `aluno-desligar-responsavel` e `ficha-aluno`, com o diff conferido — cobre CA10 — prova: `npm run test:visual:docker -- --update-snapshots -g "aluno-responsaveis|aluno-desligar-responsavel|ficha-aluno" --workers=2`, depois o mesmo sem `--update-snapshots`
- [x] T7: `npm run lint`, `npm run typecheck`, e os testes de `telasCanvas` e de tokens (`npx vitest run src/test/baseComponentClasses.test.ts` e os de `telasCanvas`); comentários citam "issue 730", nunca "#730" — não cobre critério: conferência de regras gerais do front — prova: `npm run lint && npm run typecheck`

## 6. Decisões

- D1 (muda o comportamento): a issue diz que "Reenviar convite" já existe para o aluno adulto, mas no código só o responsável o tem (`RecordGuardians`); a ficha do aluno não traz o estado do acesso dele. Escolhido: este item acrescenta `portalAccess` à ficha e a ação "Copiar link do convite" também para o aluno adulto (o "Pronto quando" exige), sem criar o reenvio por e-mail dele. Alternativa: limitar ao responsável (descumpre o "Pronto quando") ou criar também o reenvio por e-mail do aluno (fora do pedido).
- D2: o link é `<ctcore.app.base-url>/convite/<código>`, o mesmo do e-mail; `expiresAt` volta junto para a tela e o teste. Cada cópia usa `issue(... resend=true)`, igual ao reenvio, então o limite de 3 por dia é compartilhado sem código novo. Alternativa: contador separado (contraria "os dois caminhos juntos").
- D3: uma rota por tipo de pessoa (`.../guardians/{guardianId}/invite/link` e `.../portal-invite/link`) em vez de uma rota com corpo, para seguir o desenho do reenvio existente e manter o 404/409 por pessoa. Alternativa: rota única com parâmetro, descartada por exigir mais validação.
- D4: auditoria usa a ação de reenvio já existente (`student.guardian_invite_resent`) e uma nova `student.invite_resent` para o aluno adulto, ambas com `channel` (`copy` ou `email`); a descrição legível no histórico do aluno usa o texto do reenvio, e a ação nova entra no mapa de rótulos do histórico com "Convite do Aluno Reenviado" (`pt-BR.json`, junto de `student_guardian_invite_resent`; confirmar a chave na construção). Alternativa: ação `invite_link_copied`, descartada pela issue ("grava como reenvio").
- D5: se `navigator.clipboard` falhar, a tela mostra o link num campo somente leitura (estado local, some ao sair da ficha); sem isso o convite novo (que já cancelou o anterior) ficaria inútil. Alternativa: só erro, descartada.
- Suposição: `ctcore.app.base-url` aponta para o front público em todos os ambientes (já é o que o e-mail usa); se estiver errada, o link copiado vem com o endereço errado, como já viria no e-mail.
- Etiqueta: decisões D1 e D5 mudam o comportamento além do texto da issue; o `maestro` deve pôr `decidido pelo agente` na #730 e comentar na issue.

## Construção

- T1 — arquivos: `docs/especificacao/02-contas-e-acesso.md` (RN-ACE-26; RN-ACE-13 cita a cópia), `docs/especificacao/08-alunos-e-responsaveis.md` (RN-RSP-06, RF-ALU-03), `docs/openapi.yaml` (duas rotas, `InviteLink`, `portalAccess`) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, 0 falhas
- T2 — arquivos: `AccountMailer` (`inviteLink`, com `default` porque o `InviteIT` tem um implementador anônimo), `EmailAccountMailer`, `InviteService` (`resendPending`, `copyGuardianLink`, `copyStudentLink`, `inviteLink`), `StudentGuardians` (`copyInviteLink`, `copyStudentInviteLink`, `channel` na auditoria; o `expiresAt` vem da linha do convite) — prova: `./backend/mvnw -f backend/pom.xml compile test-compile` → ok
- T3 — arquivos: `StudentController` (duas rotas, `Cache-Control: no-store`), `StudentRecords` (`portalAccess`; `assemble` ganhou o parâmetro e o `StudentRecordsTest` o acompanha), `StudentInviteLinkIT` (novo, 6 casos), `StudentGuardiansIT` (confere `channel: email`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='StudentInviteLinkIT,StudentGuardiansIT' -Djacoco.skip=true` → 13 testes, 0 falhas
- T4 — arquivos: `frontend/src/mocks/handlers.ts` (duas rotas, contador `guardianResends` compartilhado com o reenvio por e-mail, `portalAccess` PENDING para o Bruno do cenário, 409 para ativo ou menor), `frontend/src/features/students/types.ts` — prova: `npm run typecheck` → ok
- T5 — arquivos: `CopyInviteLink.tsx` (novo), `RecordGuardians.tsx`, `RecordSummary.tsx`, `StudentRecordPanel.tsx`, `pt-BR.json` (`students.record.guardians.copyLink/copied/copyFallback`, `students.record.summary.copyLink`, `student_invite_resent` no histórico), testes em `StudentGuardiansTab.test.tsx` (3 casos) e `RecordSummary.test.tsx` (2) — prova: `npx vitest run src/features/students/StudentGuardiansTab.test.tsx src/features/students/RecordSummary.test.tsx src/features/students/StudentRecordPanel.test.tsx` → 60 testes, 0 falhas
- T6 — referências regeradas (ver abaixo); conferência sem `--update-snapshots` → 16 passed
- T7 — `npm run lint && npm run typecheck` → ok; `npx vitest run src/features/students src/test` → 41 arquivos, 370 testes, 0 falhas (inclui `baseComponentClasses`)

Testes do item: os acima. Regressão não rodou (é da verificação).
Visual: antes de regerar, `npm run test:visual:docker -- -g "ficha-aluno|aluno-desligar-responsavel" --workers=2` → 32 passed, 16 failed, só os 4 casos abaixo (o resto de `ficha-aluno*` passou, sem mudança).
Referências visuais (`frontend/visual/referencias`, nos 2 temas e em 1440 e 390 px, diff conferido: só entra o botão "Copiar link do convite"): `ficha-aluno-*`, `ficha-aluno-acoes-*`, `ficha-aluno-responsaveis-*`, `aluno-desligar-responsavel-*`.
Desvios:
- Não foi criado o caso `aluno-responsaveis`: o caso `ficha-aluno-responsaveis` (aluno 727, aba Responsáveis, responsável pendente) já cobre exatamente essa tela e foi regerado.
- `ficha-aluno-acoes` também mudou (abre sobre o Resumo do Bruno, que agora tem o botão no cartão Contato), fora da lista de casos da especificação, mesma causa; a tela é a mesma ficha `/alunos/:id`.
- Em vez do hook `useCopyInviteLink`, um componente `CopyInviteLink` (botão, aviso e campo de reserva num lugar só, usado pelas duas telas).
- Aluno adulto sem conta de portal ou aluno sem acesso pendente na rota do aluno: 409 (a especificação só dizia 409 para ativo e menor).
- Axe e 360 px: não rodei o e2e da ficha (é da verificação); o botão reaproveita `Button` e `Input` base.
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 2026-12-17, estado 7ff32580c7a15f1ba89436bf5ff860d19c7869c2

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | RN-ACE-26 em `02` (linha 56), RN-RSP-06 a cita em `08`; grep de WhatsApp no diff da especificação: nada |
| CA2 | PASSOU | `StudentInviteLinkIT.copiesGuardianLink`: link com `/convite/<código>`, `expiresAt` ~7 dias, anterior recusado, só o hash no banco |
| CA3 | PASSOU | `StudentInviteLinkIT.copiesStudentLink` |
| CA4 | PASSOU | `sharesDailyLimit` (e-mail e cópia misturados, 4ª dá 429); front: StudentGuardiansTab.test mostra "Muitos reenvios hoje..." |
| CA5 | PASSOU | `permissionsAndIsolation`: Professor, Aluno e Responsável 403; sem sessão 401; Administrador sem alcance e outra organização 404 |
| CA6 | PASSOU | `rejectsActiveAndMinor`: 409 e nenhum convite novo; front e MSW sem botão com acesso ativo |
| CA7 | PASSOU | `channel: copy` e `channel: email` (StudentGuardiansIT), sem link, código nem e-mail; nenhum e-mail novo |
| CA8 | PASSOU | StudentGuardiansTab.test (copia e avisa; campo somente leitura quando a cópia falha) e RecordSummary.test |
| CA9 | PASSOU | RecordSummary.test (ativo, sem portalAccess, sem canManage) e StudentGuardiansTab.test (ACTIVE) |
| CA10 | PASSOU (parcial) | visual dos casos `ficha-aluno*` e `aluno-desligar-responsavel` sem `--update-snapshots`: 48 passed (inclui 390 px, dois temas); axe com o botão não é exercitado por teste (ver sugestão) |

Comandos:
- `mvnw test` → exit 0; `mvnw verify -Dit.test='StudentInviteLinkIT,StudentGuardiansIT,InviteIT'` → 22 testes, 0 falhas
- `npm run lint && typecheck && build` → ok; `npm test` → 368 arquivos, 4320 testes, 0 falhas
- `npm run e2e -- ficha.spec.ts alunos.spec.ts` → 5 passed
- `npm run test:visual:docker -- -g "ficha-aluno|aluno-desligar-responsavel" --workers=2` → 48 passed
Instáveis: nenhum.
Achados:
- sugestão, código, `CopyInviteLink.tsx` — nenhum teste axe renderiza o botão/campo de reserva nos dois temas; os componentes são base (Button, Input), risco baixo.
- sugestão, especificação — desvio aceito: o caso `aluno-responsaveis` não foi criado; `ficha-aluno-responsaveis` cobre a tela (e `ficha-aluno-acoes` também mudou, mesma causa).

## Entrega

O que muda: a ficha do aluno ganha a ação "Copiar link do convite" para cada responsável com acesso pendente e para o aluno adulto com acesso pendente. O link (`/convite/<código>`, 7 dias) é gerado na hora, copiado para a área de transferência e não é enviado por e-mail; a rota nova grava o convite com o canal `copy` na auditoria, e o reenvio por e-mail continua com `email`. O limite diário de reenvios é compartilhado entre cópia e e-mail (4ª ação dá 429). Se a cópia falhar, o link aparece num campo somente leitura até sair da ficha.

Verificação: rodada 2 OK no estado a5d5cd71cb5c548041549a158587e3b325f83f58 (rodada 1 OK no estado 7ff32580c7a15f1ba89436bf5ff860d19c7869c2: back-end `StudentInviteLinkIT`, `StudentGuardiansIT`, `InviteIT`, `mvnw test`; front `npm test`, lint, typecheck, build, e2e `ficha` e `alunos`; visual dos casos `ficha-aluno*` e `aluno-desligar-responsavel` sem `--update-snapshots`). A rodada 2 reexecutou os ITs de `StudentRecordTeacherIT`, `StudentInviteLinkIT`, `StudentGuardiansIT`, `StudentRecordIT` e `StudentDataExportIT`, e `mvnw test`.

Decisões: D1 (aluno adulto também ganha a ação, sem reenvio por e-mail dele), D5 (campo de reserva quando a cópia falha), e o desvio do visual listado em Construção.

Limitações: axe não roda sobre o botão e o campo de reserva nos dois temas (componentes base, risco baixo).

### Correção da entrega
- CI do PR (job `backend`): `StudentRecordTeacherIT.allowedFields` reprovou porque `RecordView.portalAccess` não estava classificado; é campo só da gestão (o Professor recebe `null`) — arquivos: `backend/src/test/java/br/com/ctcore/student/StudentRecordTeacherIT.java` (`portalAccess` em `MANAGEMENT_ONLY`) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='StudentRecordTeacherIT,StudentInviteLinkIT' -Djacoco.skip=true` → 9 testes, 0 falhas
- Causa da rodada: produto. CI pegou o que o local não pegou: `StudentRecordTeacherIT` (IT fora da lista dos alterados pelo item).

### Rodada 2 — OK — 2026-12-17, estado a5d5cd71cb5c548041549a158587e3b325f83f58

Mudança desde a rodada 1: só `StudentRecordTeacherIT` (`portalAccess` em `MANAGEMENT_ONLY`), mais o merge da `dev` (itens de outros). O front do item não mudou: CA1, CA8, CA9 e CA10 mantidos da rodada 1 (CA10 parcial, como lá).

| Critério | Status | Evidência |
|---|---|---|
| Achado do CI (`StudentRecordTeacherIT.allowedFields`) | PASSOU | `StudentRecordTeacherIT` 3 testes, 0 falhas; Professor não recebe `portalAccess` |
| CA2 a CA7 | PASSOU (reexecutado) | `StudentInviteLinkIT` 6 e `StudentGuardiansIT` 7, 0 falhas |
| CA1, CA8, CA9, CA10 | mantido da rodada 1 | sem mudança no front do item |

Comandos:
- `mvnw verify -Dit.test='StudentRecordTeacherIT,StudentInviteLinkIT,StudentGuardiansIT'` → 16 testes, 0 falhas
- `mvnw verify -Dit.test='StudentRecordIT,StudentDataExportIT'` (outros ITs que leem `RecordView`) → 13 testes, 0 falhas
- `mvnw test` → 220 testes, 0 falhas
- Front, e2e e visual não rodaram de novo: nenhum arquivo de front do item mudou; o CI do PR cobre.
Instáveis: nenhum.
Achados: nenhum obrigatório. Sugestões da rodada 1 mantidas.
