# 1197 — LGPD: prazos que nenhuma rotina cumpre (organização encerrada e aula experimental)

Origem: issue #1197 (épico #1170, chave E3; achados SPEC-11, SPEC-08 e PLA-16). Branch: `item/1197-prazos-lgpd`, sobre `origin/epico/1170-correcoes`.
Tempos: especificar não medido · construir não medido · verificar, testes no PR final · entregar —

As seções 1 a 6 são o plano aprovado da parte 1; o que mudou na construção está em "Construção". **A parte 2 não foi feita: espera o dono.**
**Tamanho:** pequeno, um commit: 1 migração (**V148**), 1 classe nova, 1 linha em `DailyCatchUp`, 1 texto, especificação e testes. Sem rota, sem tela, sem mudança no OpenAPI nem no mock.
Caminhos curtos em `backend/src/main/java/br/com/ctcore/`. Tudo foi lido no código; nada foi executado.

**A issue não fecha com este item.** A parte 1 é construída agora. A parte 2 (organização encerrada) não ganha código, tabela nem tarefa: só a pergunta ao dono.

---

# Parte 1 — o que se constrói agora

## 1. Objetivo

O pedido de aula experimental que não virou matrícula perde os dados pessoais quando vence o prazo da organização (`organization_settings.trial_retention_months`, padrão 6 meses).

Fora do escopo: apagar qualquer dado de organização; telas, situações e agendamento da aula experimental (#156 a #159); ligar o pedido à matrícula (RN-AEX-06, #158); limite mínimo ou texto do prazo em Configurações (a dica "Depois, os dados são anonimizados" passa a ser verdade).

## 2. Requisitos

- R1: pedido não convertido é anonimizado no dia em que completa o prazo, na data da unidade.
- R2: na dúvida, não anonimiza (lista em 4.2).
- R3: a linha guarda quando foi anonimizada, e o banco impede linha anonimizada com dado pessoal.
- R4: auditoria por pedido, só com identificadores.
- R5: tarefa diária que também roda na partida do servidor; a falha de uma organização não impede as outras.
- R6: a especificação diz de quando conta o prazo, o que se apaga e que a parte da organização encerrada ainda não existe.

## 3. Critérios de aceite

- CA1 (R1, **falha hoje**): dado pedido `RECEIVED` e prazo de 6 meses, quando a tarefa roda na véspera, então nada muda; no dia, nome, celular, nome e idade da criança e mensagem ficam nulos e `anonymized_at` é a hora da rodada. Unidade, modalidade, períodos, origem, situação, aceite e data do pedido ficam.
- CA2 (R1): a virada é a da unidade: às 02:00 UTC do dia do vencimento ainda é véspera em São Paulo e nada muda. Prazo contado em meses de calendário: pedido de 31/08 com 6 meses vence em 28/02.
- CA3 (R1): prazos diferentes em duas organizações: só a vencida muda, e nenhuma linha da outra é tocada.
- CA4 (R2): vencidos em `SCHEDULED`, `CONFIRMED`, `DONE`, `NO_SHOW` e `ENROLLED` não mudam.
- CA5 (R2): vencido com matrícula feita até 60 dias depois do pedido, por aluno ou responsável com o mesmo celular, não muda; matrícula no 61º dia, anterior ao pedido ou de outra organização não protege. Anonimizado esse aluno, a rodada seguinte anonimiza o pedido.
- CA6 (R2): organização Suspensa, Cancelada ou Encerrada: nada muda. Voltando a Ativa, a rodada seguinte alcança o vencido.
- CA7 (R3): repetir a tarefa não muda `anonymized_at` nem audita de novo. `update` que recoloca o nome numa linha anonimizada é recusado pelo banco, e `insert` sem nome ou sem celular também.
- CA8 (R4): cada pedido gera um `trial_request.anonymized`, autor sistema, com id do pedido e unidade, sem nome, celular ou mensagem. Nada pessoal no log.
- CA9 (R5): se a auditoria falha numa organização, o pedido dela continua inteiro, a outra é processada, e a rodada seguinte resolve.
- CA10 (R5): a tarefa está em `DailyCatchUp`, com nome e fuso iguais aos do agendador (o `DailyCatchUpIT` já confere).

## 4. Plano técnico

**Causa.** O prazo é gravado e validado (`organization/OrganizationRules.java:23`, `OrganizationProfile.java:118`), e nenhuma consulta o lê. `trial_request` só é escrita em `trial/TrialRequests.java`, e hoje toda linha nasce e fica `RECEIVED`.

### 4.1 `V148__trial_request_anonymized.sql`

`contact_name` e `phone` são obrigatórios. Nulo é melhor que valor inventado: não casa com busca, não conta no limite por celular e não parece dado real.

```sql
-- Issue 1197 (RN-LGP-07): personal data of a request that did not become an enrollment is removed when the organization's term ends.
-- Revert (manual; the removed data does not come back): drop the constraint and the column; not null only returns if no row is anonymized.
alter table trial_request alter column contact_name drop not null;
alter table trial_request alter column phone drop not null;
alter table trial_request add column anonymized_at timestamptz;
alter table trial_request add constraint trial_request_anonymized_check check (
    case when anonymized_at is null then contact_name is not null and phone is not null
         else num_nonnulls(contact_name, phone, child_name, child_age, message) = 0 end);
```

RLS e permissões não mudam (o papel da aplicação já tem `update`). Sem correção de dados. O seed 45 continua válido.

### 4.2 `trial/TrialRetentionJob.java` (nova, pública)

Molde: `RetentionAccessJob` (prazo na data da unidade) e `EnrollmentDraftExpiryJob` (gravar e auditar na mesma transação; log com organização e classe do erro). `Clock` injetado.
`@Scheduled(cron = "0 30 4 * * *", zone = "UTC")`, `@SchedulerLock(name = "trial-retention", lockAtMostFor = "PT30M")`.
Percorre `OrganizationsInService.ids()`; em cada uma, um `update` só e um registro de auditoria por linha devolvida:

```sql
update trial_request t set contact_name = null, phone = null, child_name = null, child_age = null, message = null, anonymized_at = :now
from unit u, organization_settings os
where t.organization_id = :org and u.organization_id = t.organization_id and u.id = t.unit_id and os.organization_id = t.organization_id
  and t.anonymized_at is null and t.status in ('RECEIVED', 'NO_RESPONSE', 'CANCELED')
  and (t.created_at at time zone u.timezone)::date + make_interval(months => os.trial_retention_months) <= (cast(:now as timestamptz) at time zone u.timezone)::date
  and not exists (select 1 from enrollment e join student s on s.organization_id = e.organization_id and s.id = e.student_id
      where e.organization_id = t.organization_id and s.anonymized_at is null
        and e.enrolled_at >= t.created_at and e.enrolled_at <= t.created_at + interval '60 days'
        and (s.phone = t.phone or exists (select 1 from student_guardian sg join guardian g on g.organization_id = sg.organization_id and g.id = sg.guardian_id
             where sg.organization_id = s.organization_id and sg.student_id = s.id and g.phone = t.phone)))
returning t.id, t.unit_id
```

Condições conservadoras:
- **Lista do que pode, não do que não pode.** Situação nova ou aula marcada fica fora até alguém incluir. Hoje ninguém grava as outras situações, então nada vencido escapa.
- **Matrícula com o mesmo celular em até 60 dias** é conversão pela RN-AEX-06, mas a ligação só nasce na #158. Sem esta condição, a origem se perderia antes dela.
- **Fora de serviço, não mexe** (D3).
- Sem configuração ou unidade, a junção não acha a linha e nada acontece.

Situação mudada no mesmo instante: o PostgreSQL espera a trava da linha e confere a condição de novo.

### 4.3 Demais arquivos

- `scheduling/DailyCatchUp.java`: parâmetro no construtor e `new Task("trial-retention", UTC, trials::runOnce)`.
- `frontend/src/i18n/pt-BR.json`, ao lado de `trial_request_created`: `"trial_request_anonymized": "Pedido de Aula Experimental Anonimizado"`. O `auditoriaAcoes.test.ts` exige. A área já é Agenda (`AuditArea`, prefixo `trial_request`).
- Especificação, antes do código:
  - `03`, RN-LGP-07. Hoje: "Aula experimental não convertida é anonimizada no prazo da organização (padrão 6 meses)." Novo, a mais: "O prazo conta do dia do pedido; se a aula foi realizada ou a pessoa faltou, conta do dia da aula. Saem nome, celular, nome e idade da criança e mensagem; ficam unidade, modalidade, períodos, origem, situação e datas. Não é anonimizado o pedido com aula marcada, o que virou matrícula, nem o que tem matrícula com o mesmo celular em até 60 dias (RN-AEX-06), enquanto o aluno não for anonimizado. Uma rotina diária anonimiza, sem volta, e grava na auditoria só os identificadores; não roda enquanto a organização está Suspensa, Cancelada ou Encerrada. (Decisão do agente, issue 1197.)"
  - `20`, RN-AEX-09: acrescentar "(RN-LGP-07)".
  - `03`, RN-LGP-09, no fim: "A rotina que apaga ainda não existe: espera a decisão do dono (issue 1197). Até lá, os dados da organização encerrada continuam guardados."
  - `16`, linha Encerrada da tabela: "Dados apagados" passa a "Sem acesso; os dados são apagados conforme a RN-LGP-09".
- `specs/itens/1197-prazos-lgpd.md`, com a parte 2 marcada como não feita.

### 4.4 Quem mais usa

- `trial_request`: só `TrialRequests` (insere e conta por celular). Pedido anonimizado deixa de contar no limite da RN-AEX-02: depois do prazo, a pessoa pode pedir de novo (D4).
- Notificação `TRIAL_REQUEST` guarda nome e celular em `params` e sai em 30 dias (RN-NOT-05). Com prazo de 1 mês e fevereiro no meio, pode durar até 3 dias a mais que o pedido. Aceito, sem código.
- A notificação não é urgente e não gera e-mail; a auditoria da criação já não tem dado pessoal (D7 da #155).
- Backup: o dado continua nas cópias por até 30 dias (RNF-17). Restaurada uma cópia, a rodada seguinte anonimiza de novo.

### 4.5 Testes

Nenhum teste atual deve quebrar, pela leitura. Novo: `backend/src/test/java/br/com/ctcore/trial/TrialRetentionJobIT.java`, com relógio fixo, estendendo `OrganizationBase` como o `EnrollmentDraftExpiryJobIT` (CA1 a CA9). Para a matrícula do CA5, reaproveitar o `insert` de `student/EnrollmentFixtures.java`.

### 4.6 Riscos

- **Sem volta.** Por isso a lista fechada, a matrícula por celular e a conferência no banco. Não há produção; o pedido mais antigo possível é de dezembro de 2026.
- **Prazo reduzido em Configurações** (de 12 para 1 mês, por exemplo) anonimiza na madrugada seguinte tudo o que passou do prazo novo. É o que a regra pede, e a mudança fica na auditoria.
- **Organização sem nenhuma unidade ativa** não entra em `active_organization_ids()`, como nas outras tarefas: os pedidos dela ficam.
- **#156 a #158 precisam saber:** nome e celular podem ser nulos (mostrar "Visitante anonimizado"); quem criar a data da aula inclui `DONE` e `NO_SHOW`, contando dela, senão ficam guardados para sempre; `SCHEDULED` parado precisa de saída; `ENROLLED` deve ser anonimizado junto com o aluno.

### 4.7 Cruzamentos

| Item | Onde | O quê |
| --- | --- | --- |
| #1189 | nenhum arquivo de código em comum | `AccountErasure` e `StudentAccess.close` não servem: quem pede experimental não tem conta nem vínculo. O plano dela deixa o pedido antigo para a RN-LGP-07; o CA5 fecha esse caso |
| #1189 | `docs/especificacao/03`, `pt-BR.json` | RN-LGP-05/06 e ações novas de auditoria: linhas vizinhas |
| #1181 | `pt-BR.json` | outro trecho |
| #1195 | nenhum esperado | backup e restauração contam na parte 2 |
| #1199, #1200 | `pt-BR.json`, possível | branches ainda vazias |

## 5. Tarefas

1. Especificação (4.3). R6.
2. V148, `TrialRetentionJob`, `DailyCatchUp`, texto da auditoria. R1 a R5.
3. `TrialRetentionJobIT`. CA1 a CA9.

Antes do commit, pela trava: `mvnw test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh`, gitleaks. Os testes ficam "não executado; roda no PR final":
`./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=TrialRetentionJobIT,PublicTrialIT,DailyCatchUpIT,SeedDataIT" -Djacoco.skip=true` e `npx vitest run src/test/auditoriaAcoes.test.ts`.
Referências visuais: nenhuma. Telas que o item pode mudar: nenhuma (só um texto novo na lista da Auditoria).

## 6. Decisões

- **D1 · De quando conta.** Do pedido; com aula realizada ou falta, do dia da aula. **Recomendo.** Hoje só existe a data do pedido, então a segunda metade fica escrita na regra e entra com a #157/#158. Alternativa: contar sempre do pedido, que apagaria cedo demais quem fez a aula meses depois.
- **D2 · Mesmo celular matriculado em até 60 dias.** (a) não anonimizar enquanto o aluno existir identificado; (b) olhar só a situação. **Recomendo (a).**
- **D3 · Organização Suspensa, Cancelada ou Encerrada.** (a) não rodar; (b) rodar em todas. **Recomendo (a):** cumpre o limite de não apagar dado de organização fora de serviço, e a suspensa pode voltar. Custo: na encerrada, os visitantes ficam guardados até a resposta da parte 2.
- **D4 (visível) · Limite por pessoa.** O pedido anonimizado deixa de contar. **Recomendo aceitar:** guardar o celular, mesmo cifrado, só para contar seria guardar o dado.
- **D5 (visível) · Auditoria por pedido**, e não por quantidade. **Recomendo por pedido:** o Administrador vê os da unidade dele.

---

# Parte 2 — o que espera o dono

## 7. O que existe hoje

- A assinatura vira Encerrada 30 dias depois de Cancelada (`SubscriptionSituation.of`). Nada é apagado.
- **A exportação prometida não funciona na Cancelada nem na Suspensa.** `SubscriptionGuardFilter.exempt` libera assinatura, sessão, termos e rotas públicas; auditoria e dados do aluno ficam barrados, e o pacote completo é a #151, aberta. A RN-LGP-09, os Termos, o contrato de dados e a janela de cancelar do painel prometem 30 dias de exportação. **Apagar antes disso tiraria o dado sem a academia poder levá-lo.**
- Não achei em `InvoicePayments` bloqueio para pagar a fatura em aberto depois de Encerrada, e a situação é calculada pelas faturas: a encerrada por dívida pode voltar pagando.
- Os Termos e o contrato publicados dizem que a exportação dura 30 dias, mas não que os dados são apagados depois, nem o que fica.

## 8. O que falta decidir

| # | Pergunta | Recomendação |
| --- | --- | --- |
| 1 | O que se apaga: todas as linhas, ou só o que identifica pessoas? | Só o que identifica: alunos, responsáveis, professores, visitantes, textos livres, mensagens e todos os arquivos. Cobranças e pagamentos ficam sem identificação, como na RN-LGP-05 |
| 2 | O que se guarda, e por quanto tempo? | Assinatura (faturas, pagamentos, reembolso), dados da empresa e aceites dos Termos por 5 anos, **prazo a confirmar com advogado** (a própria seção LGPD exige). Hoje nenhuma regra diz |
| 3 | E a auditoria? A RN-AUD-04 diz que segue a exclusão | Apagar com o resto e guardar um registro da plataforma: organização, quem confirmou, quando e quantidades |
| 4 | Automático ou alguém confirma? | O Dono da plataforma confirma organização por organização, digitando o nome. Nunca sozinho |
| 5 | Como se desfaz um engano? | Depois de apagar, não se desfaz. Antes: lista das que venceram, aviso aos Coordenadores e mais 30 dias de espera, com "não apagar". O backup (30 dias, RNF-17) é só para desastre: voltar uma academia dele não está provado |
| 6 | Quem volta a pagar durante a espera? | Pagou, saiu da lista. Depois de apagada, a fatura antiga não pode mais ser paga |
| 7 | Encerrada antes de a rotina existir? | O prazo conta da entrada da rotina, com aviso |
| 8 | Logins das pessoas? | A regra da #1189: só sai o login que ninguém mais usa |

**Antes de tudo:** a exportação precisa funcionar na Cancelada (#151, com a liberação no `SubscriptionGuardFilter`). Recomendo registrar a #1197 como bloqueada pela #151.

## 9. O que fica pronto para quando ele responder

Só texto: este inventário e a RN-LGP-09 dizendo a verdade. Nenhuma tabela, chave de configuração, tarefa desligada ou classe sem uso.
Quem construir vai encontrar: auditoria que recusa `delete` (V5, V90) e comunicado enviado que recusa alteração (V45), ambos exigindo função de banco própria; aluno e responsável sem permissão de `delete` (V29); arquivos no armazenamento, que não voltam com a transação e pedem etapas retomáveis; contas compartilhadas entre academias.

## 10. Como registrar o que sobra

O PR da parte 1 usa `Refs #1197`, sem `Closes`; a issue fica aberta com `depende de você` até a resposta do dono.

## O que as #156, #157 e #158 precisam respeitar

**Todas:** `trial_request.contact_name` e `phone` podem ser nulos. Linha com `anonymized_at` preenchido não tem nome, celular, criança nem mensagem, e o banco recusa recolocar. Quem mudar a situação de um pedido trava a linha (`for update` ou o próprio `update`) e não muda pedido já anonimizado.

- **#156 (lista):**
  - mostrar um texto próprio no lugar do nome ("Visitante anonimizado"), sem celular e sem botão do WhatsApp; busca por nome e celular não acha essas linhas;
  - quando a rotina de 15 dias mudar o pedido para "Sem retorno", o prazo continua contando de `created_at`.
- **#157 (agendar):**
  - não agendar pedido anonimizado;
  - ao criar a data da aula, incluir `DONE` e `NO_SHOW` em `TrialRetentionJob`, contando dela (RN-LGP-07). Sem isso, esses pedidos ficam guardados para sempre;
  - `SCHEDULED` e `CONFIRMED` nunca são anonimizados: precisam de uma saída quando a aula passa ou é cancelada. Pedido que volta de agendado para recebido conta do pedido e pode vencer na madrugada seguinte.
- **#158 (painel, registrar como aluno):**
  - "Registrar como aluno" e a ligação por celular gravam `ENROLLED` na mesma transação da matrícula, com a linha do pedido travada. Hoje a matrícula não toca no pedido, e por isso a rotina a procura pelo celular;
  - com a ligação pronta, rever a condição do celular em `TrialRetentionJob`: ela deixa de ser necessária se todo caso virar `ENROLLED`;
  - `ENROLLED` nunca é anonimizado pela rotina: `StudentAnonymization` precisa anonimizar o pedido ligado ao aluno.

## Construção

- **T1, especificação:** RN-LGP-07, RN-LGP-09, RN-AEX-09 e a linha Encerrada da tabela da `16`.
- **T2, servidor:** `V148__trial_request_anonymized.sql`, `trial/TrialRetentionJob.java`, `scheduling/DailyCatchUp.java` e o texto `trial_request_anonymized` em `pt-BR.json`.
- **T3, testes:** `TrialRetentionJobIT` (CA1 a CA9, prazo inválido e corrida com a conversão). O CA10 é do `DailyCatchUpIT`, que já compara a lista com todo cron diário.

**Leituras de nome e celular conferidas.** `trial_request` só é lida em `TrialRequests.save`, que conta por `phone = :phone`: nulo não casa e não dá erro. A notificação copia nome e celular do envio, não da linha. Não há lista, busca nem exportação de pedidos, e nenhuma função do banco lê a tabela.

**Desvios do plano**
- Duas consultas por organização, na mesma transação, no lugar de uma. A primeira lista e trava os candidatos; o `update` confere todas as condições de novo. Com uma só, a matrícula salva enquanto a rotina esperava a linha não seria vista, porque o PostgreSQL só relê a linha travada, e não as outras tabelas.
- A matrícula é procurada em `enrollment_modality.started_at`, e não em `enrollment.enrolled_at`: assim valem também a volta de ex-aluno e a modalidade nova.
- O celular do responsável ainda pendente (cadastro rápido) também protege.
- Prazo ausente, nulo, zero ou negativo não anonimiza ninguém. O banco já recusa os três últimos; a condição está também na rotina.

**Limite aceito.** Matrícula que não toca no pedido e é confirmada depois do início do `update` não é vista. O pedido perde os dados e a matrícula não é afetada. Só pode acontecer com prazo de até 2 meses, porque a proteção vale por 60 dias; a #158 fecha isso ao travar o pedido.

**Prova.** `mvnw test-compile`, `npm run lint`, `npm run typecheck`, `numeracao.sh` e gitleaks: todos passaram.

**Não executado; roda no PR final:** `TrialRetentionJobIT`, `PublicTrialIT`, `DailyCatchUpIT`, `SeedDataIT` e `auditoriaAcoes.test.ts` (comandos na seção 5). Nenhum teste foi visto falhar antes nem passar depois.
**A gerar no PR final:** nenhuma referência visual.
