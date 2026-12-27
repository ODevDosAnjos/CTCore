# 1181 — Pedidos do portal respeitam a faixa etária e não ficam presos ao encerrar

Origem: issue #1181 (épico #1170, achados ALU-05, ALU-06 e ALU-10). Branch: `item/1181-pedidos-portal-faixa-etaria`.
Tempos: especificar não medido · construir não medido · verificar não executado (roda no PR final) · entregar não se aplica (entra pela branch do épico)

Plano aprovado pela coordenação com D1 a D5 como recomendadas, sem migração. Back-end em `backend/src/main/java/br/com/ctcore/student/`, front em `frontend/src/`.

## 1. Objetivo

- O portal mostra desabilitados, com o motivo, a turma e o plano fora da faixa etária do aluno, e a API recusa o pedido.
- Encerrar a modalidade, pela gestão ou pela tarefa do 8º dia, fecha todos os pedidos abertos dela.

**Fora do escopo:** faixa do plano na matrícula e na troca feitas pela gestão (RF-MAT-01 não exige); nova modalidade (pede só unidade e modalidade); pedidos de modalidade bloqueada ou transferida de unidade; desabilitar turma fora da faixa na janela da gestão (`ChangeClassDialog`, onde o servidor já recusa).

## 2. Requisitos

- **R1.** `request-options` traz `available` e `unavailableReason` (`AGE`) por turma e por plano, pela idade de hoje no fuso da unidade da modalidade.
- **R2.** `POST …/requests` recusa turma e plano fora da faixa, no campo, sem gravar.
- **R3.** A janela do portal desabilita a turma fora da faixa e diz o motivo, como já faz com o plano.
- **R4.** Encerrar fecha como `CLOSED` os pedidos abertos da modalidade, com auditoria e sem e-mail próprio.

## 3. Critérios de aceite

**[falha hoje]** marca o que o código atual reprova.

- **CA1 [falha hoje].** Dado aluno de 9 anos e, na unidade e modalidade dele, turma e plano 18+, turma e plano 4 a 12 e turma e plano sem faixa, quando lê as opções, então só os 18+ vêm com `available=false` e `unavailableReason=AGE`; os outros vêm `true` e nulo.
- **CA2 [falha hoje].** Dado o mesmo aluno, quando pede a turma 18+ ou o plano 18+, então 400 `VALIDATION_ERROR` em `targetClassId` ou `targetPlanId`, sem linha em `portal_request`, auditoria nem notificação. A turma e o plano 4 a 12 dão 201.
- **CA3.** Limites: idade igual à mínima ou à máxima passa; máxima nula não tem teto.
- **CA4 [falha hoje].** Dados pedidos abertos de turma e de plano da modalidade A e um de turma da B, quando a gestão encerra A sem pedido de encerramento, então os dois de A ficam `CLOSED`, com `decided_at`, `decided_by` da gestão e um `portal_request.closed` cada; o de B segue `OPEN`; sai só o e-mail "Modalidade encerrada" e nenhum `PORTAL_REQUEST`.
- **CA5 [falha hoje].** Dados pedido de plano aberto e pedido de encerramento de 8 dias da mesma modalidade, quando a tarefa roda, então os dois ficam `CLOSED`, o de plano auditado como `SYSTEM`; sai um só e-mail, o do encerramento; rodar de novo não faz nada.
- **CA6.** Dado pedido de turma 18+ já aberto para a criança (gravado direto no banco), quando a gestão aprova, então 422 em `primaryClassId` e o pedido segue `OPEN`; recusar funciona.
- **CA7 [falha hoje].** Na janela "Pedir Troca de Turma", a turma com `available=false` aparece desabilitada e o texto termina em "Fora da Faixa Etária".
- **CA8 [falha hoje].** No MSW, as opções e o `POST` seguem CA1 e CA2, e encerrar fecha os pedidos de turma e de plano da modalidade.

## 4. Plano técnico

### 4.1 Causa raiz

- **Plano:** `PortalRequests.java:170` devolve `true, null` fixo. O comentário da `:70` diz que o plano não guarda faixa, mas `plan.age_range_id` existe desde a V71.
- **Turma:** `:163-167` não lê a faixa e `requireSame` (`:505`) só confere unidade, modalidade e situação. A faixa só é conferida na aprovação (`Enrollments.requireAge`, `:273`).
- **Encerrar:** `Enrollments.endLocked` (`:564-590`) busca e fecha só o pedido `CLOSURE`. Aprovar os outros cai em `lockRow` (`status = 'ACTIVE'`), que dá 404.

### 4.2 Servidor

**`PortalRequests.java`**

1. Método privado novo, usado nas opções e na criação:
   `Set<UUID> outOfAge(UUID org, String table, UUID unit, UUID modality, LocalDate birth)`.
   Lê de `training_class` ou `plan` as linhas da unidade e modalidade **com** faixa (`join age_range`, `join unit` para o fuso), calcula a idade como `Enrollments.requireAge` e filtra com `ClassWarnings.outOfRange`. É a mesma regra da matrícula; não há comparação nova de idade. Chamar `Enrollments` daqui criaria dependência circular, porque ele já recebe `PortalRequests`.
2. `options`: guardar o retorno de `linked(...)` (tem `birth()`), chamar `outOfAge` duas vezes por modalidade e preencher as duas listas. As consultas de turmas e planos não mudam.
3. `ClassChoice` ganha `boolean available, String unavailableReason`. Apagar o comentário `ponytail` da `:70`.
4. `create`: guardar o retorno de `terms.acceptable(...)`; nos dois ramos, depois de `requireSame`, lançar `ApiValidationException` se o alvo está em `outOfAge`. Textos: "idade do aluno fora da faixa etária da turma" (o de hoje na matrícula) e "… do plano". É 400, como o contrato já promete para `available=false`.
5. `openClosure`: passa a travar **todos** os pedidos abertos da modalidade em ordem de id (`select id, kind … order by id for update`) e devolve o `CLOSURE`. A recusa em lote trava na mesma ordem; sem isso, encerrar e recusar em lote poderiam se esperar em círculo.
6. Novo `void closeOpen(UUID org, UUID rowId, AuditActor actor, String ip)`: para cada pedido ainda `OPEN` da modalidade, `finish(org, id, "CLOSED", actor, "portal_request.closed", ip)`, sem `mail`.

**`Enrollments.endLocked`**, só a última linha: guardar o `finish` do encerramento, chamar `requests.closeOpen(...)` e devolver o guardado. Os dois únicos chamadores são `end` e `PortalRequestJob.close`, então a via automática vem junto. O retorno não muda, e com ele a escolha de e-mail.

**Corrida entre pedir e encerrar:** já coberta. `acceptable(who, id, true)` e `lockRow` travam a linha do aluno; quem chega depois vê a modalidade encerrada e recebe 400.

**O aluno é avisado?** Não há e-mail por pedido fechado. Ele recebe o e-mail do encerramento, como hoje, e vê o pedido como "Encerrado" em Pedidos. O modelo `CLOSED` não serve: diz "A modalidade do seu pedido de encerramento…".

### 4.3 Pedidos já abertos

| Pedido | O que acontece |
| --- | --- |
| Turma fora da faixa | Continua na fila. Aprovar dá 422 com o motivo no campo, como hoje. A gestão recusa, ou expira em 30 dias com aviso |
| Plano fora da faixa | Continua na fila e **ainda pode ser aprovado** (D1) |
| De modalidade já encerrada | Continua na fila; aprovar dá erro. A gestão recusa, ou expira em 30 dias. Sem migração (D2) |

### 4.4 Tela, mock e contrato

- `features/portal/usePortalRequests.ts`: `ClassOption` ganha `available` e `unavailableReason`.
- `features/portal/PortalRequestDialog.tsx`, opções de `CLASS_CHANGE`: `disabled: !c.available` e `hint` com o texto do motivo. `PickSelect` já aceita os dois; nenhum componente muda.
- `i18n/pt-BR.json`, `portalOwn.dialog.PLAN_CHANGE.unavailable`: "Não Disponível para a Sua Idade" vira "Fora da Faixa Etária" (D3), na chave `portalOwn.dialog.unavailable`, comum à turma e ao plano.
- `mocks/handlers.ts`: função pequena com `ageOf` e `covers` para turma (faixa por nome) e plano (`ageRangeId`), usada em `request-options` e no `POST` (400); em `/end` (`:7237`), tirar o filtro `r.kind === "CLOSURE"`.
- `visual/telas.visual.ts` (~`:664`): a turma do dado fixo precisa de `available: true, unavailableReason: null`. Sem isso o caso `portal-pedido-turma` quebra, porque a opção fica desabilitada.
- `docs/openapi.yaml`: `PortalRequestClassChoice` ganha `available` (obrigatório) e `unavailableReason`; no `POST`, a turma com `available=false` entra na lista de 400; em `/end`, uma frase sobre os pedidos abertos.

**A gerar no PR final:** `portal-pedido-plano` (4 imagens, pelo texto). `portal-pedido-turma` não deve mudar.
**Telas que este item pode mudar:** portal › Pedidos, janelas de troca de turma e de plano.

### 4.5 Especificação (`docs/especificacao/09-matricula.md`)

- **RN-MAT-16**, última frase. Hoje: "O plano fora da faixa etária do aluno aparece desabilitado e não pode ser pedido (a API devolve `available` e `unavailableReason`; o plano só tem faixa etária quando o cadastro de planos a guardar, RN-PLA-07)." Passa a: "A turma e o plano fora da faixa etária do aluno aparecem desabilitados, com o motivo, e não podem ser pedidos (a API devolve `available` e `unavailableReason`; vale a idade do dia do pedido). O pedido de plano que já estava aberto continua a critério da gestão; o de turma é recusado na aprovação (RN-MAT-23)."
- **RN-MAT-17**, no fim: "Encerrar a modalidade, pela gestão ou pelo sistema, fecha também os pedidos do portal abertos dela (ficam Encerrados), sem e-mail próprio."

### 4.6 Testes de hoje que quebram

- `PortalRequestsIT.optionsAndList`: a lista exata de campos da turma.
- `portal-requests.msw.test.ts` (~`:78`): igualdade com os obrigatórios de `PortalRequestClassChoice`; somar `unavailableReason`, como no plano.
- `PortalRequestsPage.test.tsx`: dados de turma sem `available` (`judo` e o `outra` do CA11) e o texto do CA7.

Não quebram: `PortalRequestBase` usa turma sem faixa e plano com mínima 0; os e2e `portal-pedidos` e `pedidos-aprovar` criam turma e plano sem faixa.

### 4.7 Cruzamentos

| Item | Arquivos em comum | Efeito |
| --- | --- | --- |
| #1189 | `PortalRequests.java`, `openapi.yaml`, `pt-BR.json` | Usa `finish`, cuja assinatura não muda. Se já trouxer um laço de fechar pedidos, reaproveitar em vez de criar `closeOpen` |
| #1187 | `openapi.yaml`, `pt-BR.json`, `handlers.ts` | Trechos distantes |
| #1188 | `openapi.yaml`, `handlers.ts` | Trechos distantes |
| #1198 | `openapi.yaml`, `pt-BR.json`, `handlers.ts` | Trechos distantes. A regra de plano de modalidade desativada é na lista de Planos, não nas opções do portal |
| #1185 | já entrou | Mexeu nas mesmas linhas de `options`, da janela e do mock; a branch já parte dele |

### 4.8 Riscos

- Faixa mal cadastrada passa a esconder plano que hoje é pedido. É a regra; a gestão ainda troca pela ficha.
- Todas as turmas fora da faixa: a janela abre com todas desabilitadas e sem envio. Aceito.
- Ordem das travas: aluno, depois os pedidos da modalidade em ordem de id. `PortalRequestJob.close` passa a usar `openClosure` e segue a mesma ordem da recusa em lote e do encerramento pela gestão.
- Seed 22: o aluno 33 nasceu em 06/10/2006 e pede a turma 1-9 (Adulto, 18 ou mais), da unidade 1, a dele. Cabe; o seed não muda.
- Isolamento e permissões: nenhuma rota nova; toda consulta filtra `organization_id`.

## 5. Tarefas

1. Testes do servidor: `PortalRequestAgeIT` (novo, com `PortalClock`; CA1 a CA3 e CA6), casos em `PortalRequestClosureIT` (CA4) e `PortalRequestJobIT` (CA5), ajuste em `PortalRequestsIT`.
2. `PortalRequests.java`, `Enrollments.java`, `openapi.yaml` e especificação. Prova: `mvnw test-compile`.
3. Testes do front (CA7, CA8) e ajustes da 4.6; tela, texto, mock e dado do visual. Prova: `npm run lint` e `npm run typecheck`.
4. `specs/itens/1181-pedidos-portal-faixa-etaria.md`, `numeracao.sh`, gitleaks, releitura do diff e commit.

Testes escritos e não executados: "roda no PR final". Classes: `PortalRequestAgeIT,PortalRequestsIT,PortalRequestClosureIT,PortalRequestJobIT,PortalRequestApplyIT,EnrollmentEndIT,OpenApiContractTest`.

**Tamanho:** pequeno. 2 classes Java, 4 arquivos do front (com o mock), 1 do visual, contrato, especificação e cerca de 6 arquivos de teste. Sem migração.

## 6. Decisões

- **D1 (visível).** Pedido de plano fora da faixa que já estava aberto: (a) a gestão ainda pode aprovar; (b) aprovar dá 422. **Recomendada: a.** A gestão pode dar esse mesmo plano pela ficha; barrar só pelo pedido seria incoerente.
- **D2 (visível).** Pedidos já presos de modalidade encerrada: (a) deixar expirar ou recusar; (b) fechar por migração (V147). **Recomendada: a.** Somem sozinhos em até 30 dias.
- **D3 (visível).** Texto do motivo: (a) manter "Não Disponível para a Sua Idade"; (b) "Fora da Faixa Etária". **Recomendada: b.** O texto nunca apareceu com dado real, e o responsável o leria sobre a idade do filho. Custa 4 imagens.
- **D4 (visível).** Turma fora da faixa: (a) desabilitada com motivo; (b) escondida. **Recomendada: a**, que é o "Pronto quando" da issue.
- **D5 (visível).** Pedidos fechados pelo encerramento, sem e-mail próprio. **Recomendada**, igual à #1189: o aluno já recebe o e-mail do encerramento.

## Construção

| Critério | Teste escrito |
| --- | --- |
| CA1, CA2 | `PortalRequestAgeIT.outOfRange` (pedido direto à API) |
| CA3 | `PortalRequestAgeIT.limits` (inclui o fuso da unidade) |
| CA4 | `PortalRequestClosureIT.endingClosesOnlyRequestsOfTheModality` |
| CA5 | `PortalRequestJobIT.eighthDayClosesOtherRequestsOfTheModality` |
| CA6, D1 | `PortalRequestAgeIT.alreadyOpen` |
| CA7 | `PortalRequestsPage.test.tsx`, "#1181 CA7" |
| CA8 | `portal-requests.msw.test.ts`, "#1181" |

Ajustados: a lista exata de campos da turma em `PortalRequestsIT`, os dados de turma e o texto do motivo em `PortalRequestsPage.test.tsx`, e os campos da turma em `portal-requests.msw.test.ts`.

**Não executado; roda no PR final:** todos os testes acima (nenhum foi visto falhar antes da correção), e2e e visual. Executado: `test-compile`, `lint`, `typecheck`, `numeracao.sh` e gitleaks.

**A gerar no PR final:** `portal-pedido-plano` (4 imagens, pelo texto do motivo). `portal-pedido-turma` não deve mudar.
