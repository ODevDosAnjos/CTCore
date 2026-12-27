# 1188 — Comunicados: o Professor lê o texto, o e-mail chega formatado e o convite leva à pessoa certa

Origem: issue #1188 (épico #1170, chave E1; achados COM-02, COM-03 e COM-04). Branch: `item/1188-comunicados-texto-email`, sobre `origin/epico/1170-correcoes`.
Tempos: especificar não medido · construir não medido · verificar, testes no PR final · entregar —

**Migração:** nenhuma. **Telas que este item pode mudar:** Avisos do Professor; no sino, só o destino do convite; no portal do aluno, o texto do aviso; em Novo Comunicado, o trecho "Como Aparece no Portal".

Caminhos curtos: back-end em `backend/src/main/java/br/com/ctcore/`, front em `frontend/src/`. As seções 0 a 6 são o plano aprovado; o que mudou na construção está em "Construção".

## 0. Situação antes da construção

**COM-02 (e-mail numa linha só): resolvido pela #1183. Não refazer.**
- `communication/AnnouncementSender.java` monta título, linha em branco e texto, e chama `EmailService.enqueue`, que usa `plainHtml` (`mail/EmailService.java`): escapa e depois troca `\n` por `<br>`. Vale para o envio na hora, o agendado e o Recesso, que passam pelo mesmo `dispatch`.
- Parágrafos e linhas `- item` ficam cada um na sua linha. O link vira `texto (https://...)`; o negrito perde os `**` (`AnnouncementText.plain`, forma simples decidida na #82).
- Provas que já existem: `AnnouncementCreateIT:74` (quebras, link, `&lt;b&gt;`, sem `**`) e `EmailQueueIT:108`.
- O que sobra: o e-mail não tem negrito nem `<a>`. Fica assim (D4).

**COM-04 (convite): continua aberto.** #1172, #1176 e #1178 criaram os convites e o reenvio na ficha, mas não tocaram em `InvitePendingJob` nem em `notificationActions.ts`. O que ajudam: `student.account_id` agora é gravado ao convidar, e a ficha tem o reenvio do aluno e do responsável.

**COM-03: continua aberto**, inteiro.

## 1. Objetivo

O Professor lê o texto do comunicado enviado às turmas dele e não vê o que ainda não saiu. A notificação "Convite sem Aceite" abre a ficha onde se reenvia o convite.

Fora do escopo: comunicado da unidade, da modalidade ou da organização para o Professor (D3); marcar leitura do Professor; período e paginação da lista dele; formato rico no e-mail e no portal (D4); notificação para o Administrador que convidou (RN-NOT-03: só Coordenador).

## 2. Requisitos

- R1: o Professor lê título e texto dos comunicados que já alcança hoje, já enviados.
- R2: agendado não aparece para o Professor, nem o que ele mesmo criou no passado.
- R3: o texto sai sempre como texto, nunca como HTML.
- R4: a notificação de convite leva à ficha: administrador, professor, aluno; no responsável, a do aluno dele, na aba Responsáveis.
- R5: Coordenador e Administrador veem a lista como hoje, e a lista deles não carrega o texto.

## 3. Critérios de aceite

- CA1 (R1, **falha hoje**): dado comunicado enviado à turma em que ele é titular ou auxiliar, ou a várias turmas (`CLASSES`), quando o Professor lista, então `body` traz o texto sem `**` e com o link como `texto (endereço)`.
- CA2 (R2, **falha hoje**): dado agendado para a turma dele e agendado criado por ele, quando lista, então nenhum aparece nem entra em `total`; depois do envio, aparece.
- CA3 (R1, isolamento): Professor de outra organização, de outra turma ou sem turma não recebe o item nem o texto, com qualquer chave da unidade. Aluno e Responsável: 403; anônimo: 401. `GET /announcements/{id}` segue 403 para o Professor.
- CA4 (R5): para Coordenador e Administrador, `body` é nulo e o agendado continua na lista, editável.
- CA5 (R1, **falha hoje**): em Avisos, quando o Professor toca no comunicado, então o texto aparece abaixo, com as quebras; tocar de novo fecha. Funciona por teclado, com `aria-expanded`.
- CA6 (R3): dado texto `<img src=x onerror=...>`, então a tela mostra os caracteres e não cria o elemento.
- CA7 (R4, **falha hoje**): dado convite de 7 dias sem aceite de cada perfil, quando a tarefa roda, então `params` traz `role` e `recordId` certos: vínculo (Administrador), professor, aluno, aluno do responsável. Repetir não duplica.
- CA8 (R4, **falha hoje**): cada um abre o endereço da ficha. Sem `recordId`, a lista do perfil; sem `role` (notificação antiga) ou Coordenador, `/administradores`, como hoje.
- CA9 (R4, isolamento): dada a mesma conta com cadastro em duas organizações, então cada notificação traz o id da própria organização.

## 4. Plano técnico

### 4.1 Texto para o Professor: `communication/Announcements.java`

Causa: a lista não lê `a.body`, e `reach` do Professor não olha `sent_at`.

- `reach`, ramo `TEACHER`: começar por ` and a.sent_at is not null and (...)`. Só a lista chega aqui com Professor (`authors` exige a permissão antes).
- `Item` ganha `String body` no fim, e `withEstimate` o repassa. No `select`, `a.body` é a coluna 14. No mapeamento: `who.role() == Role.TEACHER ? AnnouncementText.plain(rs.getString(14)) : null`. `AnnouncementText` é do mesmo pacote.

Por que na lista: o alcance já é conferido ali, no servidor, e fica num lugar só. São no máximo 25 textos de 2.000 caracteres por tela. Descartados: `GET /announcements/{id}` (é a leitura para editar, com outro formato e outra permissão) e uma rota nova, que repetiria o alcance e pediria outra matriz de isolamento.

### 4.2 Tela: `features/portal/TeacherNoticesPage.tsx`

- `AnnouncementRow` vira botão de linha inteira (mínimo 44 px) com `aria-expanded` e `ChevronRight` que gira; molde: o item que abre em `PortalMenuRows.tsx`. Aberto, mostra `<p className="whitespace-pre-wrap break-words ...">{a.body}</p>` fora do botão, para o texto poder ser selecionado. Dentro do botão, só `span`.
- Sai o `StatusBadge`: tudo ali já foi enviado (D2).
- `features/announcements/types.ts`: `body?: string | null`. Opcional, para não mexer nas fixtures da gestão.
- 401 não é tratado na tela (#1192). Nenhum texto novo de tradução.

### 4.3 Convite: `notification/InvitePendingJob.java` e `notificationActions.ts`

Causa: `INVITE_PENDING` tem destino fixo e a notificação só guarda o nome.

- A consulta junta `account_link l on l.id = i.link_id and l.organization_id = i.organization_id` e traz `l.role` e o id da ficha:

```sql
case l.role
  when 'ADMINISTRATOR' then l.id
  when 'TEACHER' then (select t.id from teacher t where t.organization_id = i.organization_id and t.account_id = i.account_id
                       order by (t.status = 'ACTIVE') desc, t.id limit 1)
  when 'STUDENT' then (select s.id from student s where s.organization_id = i.organization_id and s.account_id = i.account_id
                       and s.anonymized_at is null order by s.id limit 1)
  when 'GUARDIAN' then (select s.id from guardian g join student_guardian sg on sg.organization_id = g.organization_id and sg.guardian_id = g.id
                        join student s on s.organization_id = sg.organization_id and s.id = sg.student_id
                        where g.organization_id = i.organization_id and g.account_id = i.account_id and s.anonymized_at is null
                        order by sg.created_at, s.id limit 1)
end
```

- `params`: `personName`, `role` e `recordId`, cada um só quando não é nulo (`Map.of` não aceita nulo; usar `HashMap`). `ref_type` e `ref_id` continuam os do convite, porque a deduplicação depende deles.
- `notificationTarget`: `params` opcional no `Pick` e uma função para `INVITE_PENDING`: `administratorPanel`, `teacherPanel` ou `studentRecord` com `recordId`; no responsável, com `?aba=responsaveis`. Sem id, a lista do perfil. Só o Coordenador recebe este tipo, e ele alcança todas essas telas.

Gravar na publicação, e não calcular ao abrir o sino: o sino é lido a cada 60 s. As já gravadas seguem indo a Administradores e somem em até 30 dias (RN-NOT-05); não vale migração.

### 4.4 Contrato, mock e especificação

- `docs/openapi.yaml`: `AnnouncementItem.body` (`nullable`, fora de `required`): "Texto puro, com quebras de linha; só para o Professor, nulo para a gestão". Em `GET /announcements`: "o Professor, só os enviados". `Notification.params`: citar `role` e `recordId`.
- `mocks/handlers.ts`: `announcementInReach` do Professor exige `!a.scheduled`; a lista devolve `body` só para ele; `body` no comunicado `…a01`; a notificação `…a04` ganha `role: "ADMINISTRATOR"` e o `linkId` da Carla (`…0042`, pendente), com o nome dela.
- `docs/especificacao/13-comunicacao-e-notificacoes.md`, antes do código:
  - RN-COM-01, depois de "e às suas turmas": ", com o texto e só depois de enviado,".
  - RF-NOT-01, no fim: "A de convite sem aceite abre a ficha de quem foi convidado; a do responsável, a ficha do aluno dele, em Responsáveis."

### 4.5 Quem mais usa

- `reach`: lista e `authors` (sem Professor). `Announcements.Item`: criado só na própria classe.
- `fetchAnnouncements`: Avisos do Professor e lista da gestão, que ignora `body`.
- `notificationTarget`: só `NotificationList`, usado no sino e nos Avisos do Professor, que não recebe este tipo.

### 4.6 Testes que mudam

- `AnnouncementsIT:174-176`: fixa que o agendado do Professor aparece (4 itens). Passa a 3, sem o agendado.
- `mocks/announcements.msw.test.ts:85`: "Professor substituto" (agendado) sai da lista do Professor.
- `NotificationPanel.test.tsx:98`: continua valendo, é o caso sem `params`; acrescentar os cinco destinos.
- `InvitePendingJobIT:77`: continua valendo; a fixture `invite` ganha o papel.

### 4.7 Riscos

- **Privacidade:** o texto só chega a quem já via o título. Por isso não alargar o alcance aqui.
- **Troca de titular:** quem deixa a turma deixa de ver os comunicados dela, como hoje.
- **Texto escapado:** o React escapa; não usar `dangerouslySetInnerHTML`.
- **Id nos `params`:** são ids, sem dado pessoal novo, e só o Coordenador os recebe.
- **Limite que já existe:** a lista do Professor traz 30 dias e 25 itens. Um comunicado mais antigo, mesmo fixado, não aparece.

### 4.8 Cruzamentos com itens em andamento

| Item | Arquivo | O quê |
| --- | --- | --- |
| #1185 | `notifications/notificationActions.ts` | conflito provável: ele também põe `params` no `Pick`. Ficar com um só e manter os dois destinos |
| #1185 | `mocks/handlers.ts`, `docs/openapi.yaml`, `13-comunicacao-e-notificacoes.md` | trechos diferentes (ele: RN-NOT-04 e tipo novo) |
| #1198 | `docs/openapi.yaml` | trechos diferentes (sessão e CSRF) |
| #1189 | nenhum arquivo certo | anonimizar solta a conta do cadastro; sem ficha, o destino é a lista. O nome em `params.personName` de notificação já gravada é assunto dele |
| #1187 | `mocks/handlers.ts` e `openapi.yaml`, possível | portal e cobranças; não deve tocar em Avisos do Professor |
| #1191 | nenhum visto | — |

Os planos da #1187 e da #1189 ainda não existiam na leitura.

## 5. Tarefas

**Etapa 1: o Professor lê** (R1, R2, R3, R5)
1. Especificação (RN-COM-01) e OpenAPI.
2. `Announcements.java`.
3. `AnnouncementTeacherIT`: CA1 (titular, auxiliar, `CLASSES`), CA2, CA3 e CA4. Ajustar `AnnouncementsIT`.
4. Tela, tipo e mock. `TeacherNoticesPage.test.tsx`: CA5, CA6 e axe com o texto aberto nos dois temas. Ajustar `announcements.msw.test.ts`.
5. `e2e/professor-moldura.spec.ts`: abrir um comunicado em Avisos, com `msw.override` da lista (o relógio do arquivo deixa o do cenário fora dos 30 dias).

**Etapa 2: o convite** (R4)
6. Especificação (RF-NOT-01), `params` no OpenAPI, `InvitePendingJob`, `notificationActions.ts` e mock.
7. `InvitePendingJobIT`: CA7 por perfil, CA9 e responsável sem aluno. `NotificationPanel.test.tsx`: CA8.

Prova antes do commit, pela trava: `mvnw test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh` e gitleaks. Os testes ficam "não executado; roda no PR final".

**Telas que este item pode mudar:** Avisos do Professor. No sino muda só o destino do clique (e o nome fictício no mock).
**A gerar no PR final:** `professor-avisos` (muda) e caso novo `professor-aviso-aberto`, com o passo de tocar em "Aula de sexta cancelada". Conferir se algum caso mostra o sino aberto, pelo nome trocado no mock.

## 6. Decisões

- **D1 (visível) · Como o Professor abre.** (a) o texto abre na própria linha; (b) página do aviso, como a do aluno. **Recomendo (a):** o texto é curto, já veio na lista, e a tela mantém as duas partes à vista.
- **D2 (visível) · Selo "Enviado".** **Recomendo tirar:** passa a ser igual em todas as linhas.
- **D3 · "Destinado à equipe" (RN-COM-01).** Não existe esse destino no sistema. Mostrar os da unidade, da modalidade e da organização alargaria o alcance. **Recomendo não mudar** e deixar para o dono.
- **D4 (visível) · Formato do texto.** (a) texto puro para o Professor, igual ao e-mail; (b) um componente que mostre negrito e link clicável, para Professor e aluno. **Recomendo (a).** Achado à parte: hoje o **aluno** vê os sinais crus (`**`, `[texto](endereço)`) em `PortalAnnouncementView.tsx`, porque `student/PortalAnnouncements.java` manda o texto como veio, contra a RN-COM-05. Está fora da issue. A correção mínima é aplicar `AnnouncementText.plain` ali; incluir só se a coordenação quiser.
- **D5 (visível) · Convite de responsável com vários filhos.** Abre a ficha do primeiro vinculado, em Responsáveis: o reenvio é da conta e serve a todos.

## Limitações

- **"Destinado à equipe" (RN-COM-01) não existe como destino no sistema.** O Professor lê o que foi enviado às turmas dele (uma ou várias) e o que ele enviou antes da #904. Comunicado da unidade, da modalidade ou da organização não aparece para ele. O alcance não foi alargado; criar o destino é decisão do dono.
- A lista do Professor segue com 30 dias e 25 itens: um comunicado mais antigo, mesmo fixado, não aparece.
- Notificação de convite gravada antes desta mudança não tem o papel e abre Administradores até sumir, em até 30 dias.
- No portal e no e-mail, negrito e link não têm formato: o texto sai simples, com o endereço à vista.

## Construção

Os testes estão escritos e **não foram executados**, por decisão do usuário em 27/12/2026: rodam no PR da branch do épico para a `dev`. A "prova" abaixo é o teste que cobre o critério, não um resultado. A falha de antes também não foi vista rodar; "falha hoje" vem da leitura do código.

| Critério | Prova (não executada; roda no PR final) |
|---|---|
| CA1, CA4 | `AnnouncementTeacherIT.teacherReadsTheText` |
| CA2 | `AnnouncementTeacherIT.scheduledIsHidden`; `AnnouncementsIT.teacherScope` (4 passou a 3); `announcements.msw.test.ts` |
| CA3 | `AnnouncementTeacherIT.textStaysInReach` |
| CA5, CA6 | `TeacherNoticesPage.test.tsx` (abrir, fechar, teclado, HTML como texto, axe com o texto aberto); `professor-moldura.spec.ts` |
| CA7, CA9 | `InvitePendingJobIT.carriesTheRecord` e `notifiesOnce` |
| CA8 | `NotificationPanel.test.tsx`; `InvitePendingJobIT.withoutRecord` |
| Alcance do destino | `InvitePendingJobIT.recordKeepsItsReach`: 200 a quem alcança; 404 a outra unidade e a outra organização, igual ao de id inexistente |
| Portal sem os sinais (RN-COM-05) | `PortalAnnouncementsIT.plainText`, `AnnouncementTextTest.summary`, `portal-announcements.msw.test.ts`, `announcementText.test.ts` |

**Conferido antes do commit final:** `mvnw test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh` e gitleaks, sem erro, na árvore já com a #1191 e a #1185. A #1185 mexe em `notificationActions.ts`, `handlers.ts`, `openapi.yaml` e na especificação 13; os dois lados ficaram, sem conflito.

### Desvios e decisões da construção

- **Portal do aluno, incluído a pedido da coordenação.** O texto aberto **e o resumo da lista** saíam com `**` e `[texto](endereço)`. Os dois passam por `AnnouncementText`. O resumo é cortado em 100 caracteres depois de tirar os sinais, por isso o corte saiu do SQL e foi para o Java.
- **"Como Aparece no Portal", em Novo Comunicado:** mostrava o texto cru. Era fiel ao portal e deixaria de ser, por isso usa a mesma forma simples (`announcementText.ts`, também usada pelo mock).
- **Conferidos, sem o defeito:** o cartão de avisos do Início do portal só tem título, data e autor; a Agenda só guarda o id do aviso; nenhum tipo de notificação leva texto de comunicado.
- `teacher` e `student` têm uma conta por organização (índices únicos), então as consultas do convite não precisam de ordem nem de limite. Só o Responsável precisa: vale o primeiro aluno ligado.
- A RN-COM-05 agora diz como o texto aparece no portal e no e-mail.

### A gerar no PR final

- `professor-avisos`: muda (linha com seta, sem o selo "Enviado").
- `professor-aviso-aberto`: caso novo.
- `notificacoes`: muda só o nome do convite no simulado (Carla, que existe na equipe e está pendente).
- Só conferir, não devem mudar: `portal-avisos`, `portal-aviso-aberto` e os casos de Novo Comunicado.

### Não executado; roda no PR final

Unitários, IT, Vitest, `test:estrutura`, contrato, e2e, visual e `build`.
