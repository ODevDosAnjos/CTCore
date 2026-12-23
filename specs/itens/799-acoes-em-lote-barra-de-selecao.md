# 799 — Ações em lote nas listas: barra de seleção

Origem: issue #799 (decisão do dono de 28/11/2026). Branch: `item/799-acoes-em-lote-barra-de-selecao`.
Tempos: especificar 10 · construir 60 (2 rodadas; sem a sessão da etapa 1, que não foi medida) · verificar 93 (2 rodadas; regressão 86) · entregar 45 (3 rodadas)

## 1. Objetivo

A gestão marca linhas em Alunos, Pedidos e Cobranças e age sobre todas de uma vez, por uma barra que só existe com linha marcada: comunicado, graduação e troca de turma (Alunos), recusa (Pedidos) e cancelamento (Cobranças). O lembrete em lote já existe em Em atraso (#916).

Fora do escopo: inativar em lote (D1, vai com a #110); pagar e renegociar em lote (decisão 13); criar em lote (#796); ações novas em Em atraso.

## 2. Requisitos

- **R1.** Alunos, Pedidos e Cobranças têm caixa por linha (tabela e cartão do celular) e no cabeçalho (marca a página). A barra aparece só com linha marcada, com a contagem, as ações e "Limpar seleção". A seleção vale entre páginas, até 100 linhas, e zera ao trocar de unidade e depois de uma ação concluída (D7). Ação sem permissão não aparece; sem nenhuma ação, a lista não tem caixas.
- **R2.** Alunos: "Enviar comunicado" abre Novo comunicado com os marcados como destino (RN-COM-01, RN-COM-02; D4). O Professor não envia.
- **R3.** Alunos: "Graduar" abre Graduar vários alunos na turma principal comum aos marcados (RF-GRA-03, RN-GRA-13; D3).
- **R4.** Alunos: "Trocar de turma" muda a turma principal de todos para uma turma da mesma unidade e modalidade (RN-MAT-15, RN-MAT-23; D5).
- **R5.** Pedidos: "Recusar" com um motivo da lista, igual para todos (RF-MAT-04, RNF-47; D6).
- **R6.** Cobranças: "Cancelar" com um motivo da lista para todas (RN-COB-10, RN-COB-08; D8).
- **R7.** Cada ação grava tudo ou nada e informa o resultado (RNF-13); permissão e alcance conferidos no servidor, isolamento entre organizações, auditoria por registro.
- **R8.** Não há pagar nem renegociar em lote. Em atraso mantém "Enviar lembrete por e-mail" (RF-COB-06) como está.

## 3. Critérios de aceite

- **CA1** (R1). Sem linha marcada não há barra; ao marcar uma, aparece "1 selecionado" com as ações; "Limpar seleção" a remove. Marcar a caixa não abre a ficha nem o painel. Vale na tabela e no cartão a 360 px.
- **CA2** (R1). Marcar na página 1, ir à 2 e marcar mantém as duas; trocar de unidade ou concluir uma ação zera. Com mais de 100 marcadas, as ações ficam desabilitadas com o texto do limite.
- **CA3** (R1). Cobranças para quem só consulta não tem caixas. "Enviar comunicado" não aparece sem a permissão de comunicados; "Graduar", sem a de graduação. Organização em somente leitura não grava.
- **CA4** (R2). Com N marcados de uma mesma unidade, Novo comunicado mostra "N alunos selecionados", a unidade e a prévia com destinatários; enviar (ou agendar) chega só a eles (adulto) ou aos responsáveis (menor) e aparece no portal só para eles; a lista de comunicados mostra o destino "Alunos selecionados".
- **CA5** (R2, R7). Destino de alunos com um sem modalidade ativa na unidade: 400 em `studentIds[n]` com o nome, nada gravado nem enviado. Aluno de outra organização: 404. Administrador em unidade fora do alcance ou Professor: 403. Sem unidade comum entre os marcados, a ação fica desabilitada com a explicação.
- **CA6** (R3). Com turma principal comum, "Graduar" abre a tela na turma, mostrando só os marcados, sem ação pré-escolhida, com "Mostrar a turma toda"; marcado que não pode ser graduado (sem graduação anterior) é citado pelo nome. Com mais de uma turma comum, escolhe-se qual; sem nenhuma, a ação fica desabilitada com "Marque alunos da mesma turma principal".
- **CA7** (R4). A janela oferece só turmas ativas das combinações unidade + modalidade que todos os marcados têm (sem nenhuma, ação desabilitada com a explicação). Confirmar troca a turma principal de todos, mantém os outros horários (sem repetir a nova principal), e o toast diz quantos trocaram e quantos já estavam na turma.
- **CA8** (R4, R7). Um aluno fora da faixa etária, sem a modalidade ativa na unidade ou anonimizado: erro em `studentIds[n]` com o nome e o motivo, nenhuma troca gravada. Turma de unidade fora do alcance: 403; turma ou aluno de outra organização: 404. Cada troca grava `student.class_changed`.
- **CA9** (R5). Recusar N pedidos abertos grava motivo e data em todos, envia o e-mail de cada um depois de gravar e tira-os da lista, com toast da contagem. Um pedido já decidido: 409 em `requestIds[n]` e nenhum recusado. Fora do alcance ou de outra organização: 404. Sem motivo: 400.
- **CA10** (R6). Cancelar N cobranças abertas as cancela com o mesmo motivo, auditadas uma a uma; a já cancelada não muda e é contada à parte (repetir o envio não duplica efeito).
- **CA11** (R6, R7). Uma paga, renegociada, estornada ou em conferência na lista: 409 em `chargeIds[n]` e nada cancelado; na tela, "Cancelar" fica desabilitado com a contagem das que não podem. Unidade fora do alcance ou outra organização: 404. Sem acesso completo a cobranças: 403 (sem permissão nenhuma) ou 404 (só consulta, como no cancelamento individual).
- **CA12** (R8). Nenhuma barra oferece pagar, renegociar ou inativar; o teste atual do lembrete em Em atraso segue verde.

## 4. Plano técnico

**Dados.** Migração com o próximo `V<n>` livre: `announcement.target_kind` aceita `STUDENTS` (exige `unit_id`, sem turma nem modalidade) e tabela `announcement_student` (organização, comunicado, aluno; RLS forçada, sem UPDATE), no molde de `announcement_class` (V45).

**API** (`docs/openapi.yaml` e MSW no mesmo PR). Listas de 1 a 100 ids sem repetir; a primeira falha desfaz tudo e aponta `<lista>[n]` com "nome: motivo", como `registerBatch`. Travas em ordem de id.
- `POST /students/class-change` `{studentIds, classId, reason?, reasonText?}` → `{changed, unchanged}`. Reusa a regra de `Enrollments.changeClass` (`lockRow`, `validateClasses`, `replaceOthers`, auditoria).
- `POST /portal-requests/refuse` `{requestIds, reason, reasonText}` → `{refused}`. Reusa `PortalRequests.decide`; e-mails depois do commit.
- `POST /charges/cancel` `{chargeIds, reason, reasonText}` → `{canceled, alreadyCanceled}`. Reusa `ChargeActions.cancelLocked` numa transação.
- Comunicados: `targetKind: STUDENTS` + `studentIds` + `unitId` na prévia e na criação: `AnnouncementTargets.resolve`, `AnnouncementRecipients` (filtra por aluno e unidade), `AnnouncementWrite`, `AnnouncementSender`, `Announcements` e a visibilidade no portal (`PortalAnnouncements`, `PortalShell`, `PortalSchedule`).

**Interface** (`frontend/src`).
- `components/query`: `useRowSelection` (o `Map` id → linha que hoje está em `OverduePage`), `SelectionBar` com ações e "Limpar seleção", e a caixa do cartão (o `Select` de `OverdueRows`, movido). `OverduePage` passa a usar os três, sem mudar de visual.
- `StudentsPage`, `PortalRequestsPage`, `ChargesPage`: ligam `selectable`, caixa no cartão e ações. Turmas e unidades comuns saem das próprias linhas (`StudentRow.modalities`), sem rota nova.
- Janelas novas: troca de turma em lote (`ModalityDialog`), recusa em lote (mesmo texto e `ReasonSelect` de `RefuseRequestDialog`), cancelamento em lote (`Modal` + `ReasonSelect`, como `CancelChargeDialog`).
- `NewAnnouncementPage` e `GraduationBatchPage`: recebem os marcados pelo estado da navegação; sem ele (recarregar), funcionam como hoje.
- Textos em pt-BR; botões que gravam com `writes`.

**Segurança.** Permissões existentes: `STUDENT_MANAGE`, `ANNOUNCEMENTS`, `GRADUATION`, `COLLECTIONS` (completo), sempre por unidade no servidor. Ids vindos do cliente são conferidos um a um.

**Riscos.** A coluna de caixas muda as referências visuais das três listas, inclusive casos de janela sobre elas. O destino novo de comunicado toca a visibilidade do portal: um caminho esquecido esconde o aviso ou mostra a quem não deve (CA4 cobre).

**Telas que este item pode mudar:** Pessoas › Alunos (`/alunos`); Operação › Pedidos; Financeiro › Cobranças; Operação › Comunicados (lista e Novo comunicado); Graduar vários alunos; Vitrine (`/dev/vitrine`, barra com ações). Em atraso e portal (Avisos) não mudam de visual.

## 5. Tarefas

Etapa 1: barra e seleção, Cobranças e Pedidos
- [x] T1 Atualizar a especificação: RN-COM-01 e RF-COM-02 (destino alunos selecionados), RF-ALU-01 (barra), RF-MAT-04 (recusa em lote), RF-COB-01 (cancelamento em lote). Cobre R2 a R6; prova: leitura.
- [x] T2 `useRowSelection`, `SelectionBar` com ações, caixa de cartão; migrar `OverduePage`; vitrine. CA1, CA2, CA12; teste: `vitest` da barra e de `OverduePage`.
- [x] T3 `POST /charges/cancel`, contrato, MSW, tela. CA3, CA10, CA11; testes: IT novo (tudo ou nada, permissão, isolamento), contrato, `ChargesPage.test`.
- [x] T4 `POST /portal-requests/refuse`, contrato, MSW, tela. CA9; testes: IT novo (tudo ou nada, permissão, isolamento), contrato, `PortalRequestsPage.test`.

Etapa 2: Alunos
- [x] T5 `POST /students/class-change`, contrato, MSW, janela e barra de Alunos. CA3, CA7, CA8; testes: IT novo, contrato, `StudentsPage.test`.
- [x] T6 "Graduar": navegação com os marcados e recorte em `GraduationBatchPage`. CA6; teste: `vitest` das duas telas (o IT do lote da #107 já prova o servidor).
- [x] T7 Destino `STUDENTS` do comunicado: migração, servidor, portal, contrato, MSW. CA4, CA5; testes: IT novo (destinatários, visibilidade no portal, tudo ou nada, permissão, isolamento), contrato.
- [x] T8 "Enviar comunicado" e Novo comunicado com os marcados. CA4, CA5; teste: `NewAnnouncementPage.test`.

Etapa 3: conferência das telas
- [x] T9 E2e da barra dentro da moldura (`alunos`, `cobrancas`, `pedidos-aprovar`), axe nos dois temas e 360 px; casos visuais com seleção nas três listas e referências regeradas só das telas listadas. CA1; prova: `npm run e2e:full -- <spec>` e `test:visual:docker`.

## 6. Decisões

- **D1 (produto).** "Inativar" não entra neste item: inativar à mão (RN-INA-06) é da #110, que está aberta e bloqueada pela #922, e função não feita não aparece (RNF-57). A #110 acrescenta a ação nesta barra. Alternativas: bloquear a #799 inteira pela #110; tratar "inativar" como encerrar a modalidade (é outra ação, com decisão por cobrança).
- **D2 (produto).** "Reenviar lembrete" já é a barra de Em atraso; não se repete em Cobranças, porque a decisão 55 (09/12/2026, RF-COB-06: única tela com esse envio) é posterior à issue. Cancelar em lote fica só em Cobranças.
- **D3 (produto).** Graduar reusa a tela por turma (RF-GRA-03): só quando os marcados têm turma principal comum. Alternativa: lote com alunos de turmas e modalidades diferentes, que muda a rota e a regra.
- **D4 (produto).** Comunicado aos marcados é um destino novo, de uma unidade só (limite diário, remetente e permissão são por unidade): todos precisam ter modalidade ativa nela. Vale para Coordenador e Administrador. Alternativa: mandar à turma ou unidade, que alcançaria quem não foi marcado.
- **D5 (produto).** Troca em lote muda só a turma principal, dentro da mesma unidade e modalidade; outros horários ficam; quem já está na turma é ignorado; capacidade só avisa (RN-TUR-02); não aprova pedido do portal.
- **D6 (produto).** A recusa em lote vale para qualquer tipo de pedido aberto, inclusive encerramento, com o mesmo efeito da recusa individual.
- **D7.** Até 100 linhas por ação (o mesmo do lembrete); a seleção sobrevive a página e filtro (a contagem e a janela mostram o total) e zera ao trocar de unidade.
- **D8.** Cobrança já cancelada no lote não é erro (idempotência, como no cancelamento individual).
- **D9.** Item marcado `sozinho` (muda componente de lista) e com `módulo: graduações` e `módulo: comunicados`, além dos que já tinha.

## Construção

- T1: `docs/especificacao/{08,09,10,13}` (RF-ALU-01, RF-MAT-04, RF-COB-01, RN-COM-01, RF-COM-02). Prova: leitura.
- T2: `components/query/{SelectionBar,RowSelect,BatchErrors,useRowSelection,QueryPage}`, `OverduePage`, `OverdueRows`, vitrine. Prova: `npx vitest run` de `components/query`, `OverduePage.test`, `useRowSelection.test` → passou.
- T3: `ChargeActions.cancelBatch`, `ChargeController`, `BatchIds`, OpenAPI, MSW, `ChargesPage`, `ChargeCards`, `BatchCancelDialog`. Prova: `ChargeBatchCancelIT`, `OpenApiContractTest`, `ContractRoutesTest`, `ChargesPage.test` → passou.
- T4: `PortalRequests.refuseBatch`, `PortalRequestAdminController`, OpenAPI, MSW, `PortalRequestsPage`, `BatchRefuseDialog`. Prova: `PortalRequestBatchRefuseIT`, `PortalRequestsIT`, `PortalRequestsPage.test` → passou.
- Etapa 1: `lint`, `typecheck`, `test:estrutura` verdes.
- T5: `Enrollments.changeClassBatch`, `StudentController`, OpenAPI, MSW, `StudentsPage`, `StudentBatchActions` (janela de troca), `studentBatch.ts`. Prova: `StudentClassChangeBatchIT` (3/3), `StudentsPage.test` (38/38) → passou.
- T6: `StudentBatchActions` (Graduar), `GraduationBatchPage` (recorte pelo estado da navegação). Prova: `GraduationBatchPage.test` → passou.
- T7: `V117__announcement_students.sql`, `AnnouncementTargets/Recipients/Write/Sender`, `Announcements`, `PortalShell` (a visibilidade do portal inteira sai de `REACH`), OpenAPI, MSW. Prova: `AnnouncementStudentsIT` (2/2), `PortalAnnouncementsIT` (11/11), `OpenApiContractTest`, `ContractRoutesTest` → passou.
- T8: `NewAnnouncementPage` (marcados e unidade comum no lugar da cascata), `AnnouncementTargetPicker.draftTarget`, textos. Prova: `vitest` de `features/announcements` → passou.
- Etapa 2: `lint`, `typecheck`, `test:estrutura` (963) verdes.
- T9: e2e da barra em `alunos`, `cobrancas` e `pedidos-aprovar` (moldura, axe, 360 px); casos visuais `alunos-selecao`, `cobrancas-selecao`, `pedidos-selecao`. Prova: `npm run e2e:full` dos três specs (25 passaram na primeira execução e os 2 casos corrigidos passaram na repetição); referências geradas com `test:visual:docker -- --update-snapshots` em lotes (88, 32 e 76 casos, todos passaram).
- Referências regeradas, todas pela coluna de caixas nas três listas (inclusive como fundo das janelas e da moldura sobre `/alunos`): `alunos*`, `cobrancas*`, `cobranca-*`, `pedidos*`, `pedido-*`, `moldura-*`, `notificacoes`. `cobrancas-atrasados*`, `vitrine*` e os casos de comunicados e graduação não mudaram.
- Falhas de visual no caminho: saída 75 (vez não chegou, espera reduzida a 2 min) e 124 (limite reduzido a 5 min); resolvidas rodando em lotes.
- Achado fora do item: a célula Tipo da tabela de Cobranças (botão "Mensalidade" com `aria-label` que não contém o texto) reprova `label-content-name-mismatch` no axe em 1440; o e2e novo de cobranças roda a 360 px.
- Arquivos contáveis do item (etapas 2 e 3 somadas à 1): 55.
- Desvio: o portal não precisou mudar em `PortalAnnouncements` nem `PortalSchedule` (o plano citava): `PortalShell.REACH` já cobre, e o destino mostrado é o nome da unidade.

### Correção da entrega

- CI do PR #1066: faltava cobertura da linha 131 de `ChargesPage.tsx` (caixa de seleção do cartão no celular). `ChargesPage.test.tsx` ganhou o caso "issue 799 CA1: a caixa do cartão marca sem abrir o painel e mostra a barra"; o código do produto não mudou. Categoria: `produto`.
- Prova: `npx vitest run src/features/charges src/features/payments --coverage --coverage.include='src/features/charges/**'` → 180 testes passaram, linhas de `charges` em 100% (667/667). `npm run lint` e `npm run typecheck` → passaram.

## Verificação

### Rodada 1 — OK — a8699f1c43e426f809f2dbf5a075ef133a4be5f0

Diff conferido desde `40d4f9237` (ponto de saída da `dev`).

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | e2e `alunos` (claro e escuro, 360 px, sem ir à ficha), `cobrancas`, `pedidos-aprovar`; `*-selecao` no visual |
| CA2 | PASSOU | `useRowSelection.test`, `StudentsPage.test`; limite por `tooMany` nas três barras |
| CA3 | PASSOU | caixas por permissão (`canCreate`, `selectable`) e ações condicionadas em `StudentBatchActions`; botões com `writes`; testes das telas |
| CA4 | PASSOU | `AnnouncementStudentsIT`, `PortalAnnouncementsIT`, `NewAnnouncementPage.test`; agendado conferido por leitura (`AnnouncementSender` lê `announcement_student`) |
| CA5 | PASSOU | `AnnouncementStudentsIT` (400 em `studentIds[1]` com o nome, 404, 403, nada gravado) |
| CA6 | PASSOU | `GraduationBatchPage.test` ("issue 799 CA6"), leitura de `StudentBatchActions` |
| CA7 | PASSOU | `StudentClassChangeBatchIT`, `StudentsPage.test`; turmas com `status=ACTIVE` |
| CA8 | PASSOU | `StudentClassChangeBatchIT`; anonimizado só por leitura (`changeClassBatch`) |
| CA9 | PASSOU | `PortalRequestBatchRefuseIT`, `PortalRequestsPage.test`, e2e `pedidos-aprovar` |
| CA10 | PASSOU | `ChargeBatchCancelIT`, e2e `cobrancas` |
| CA11 | PASSOU | `ChargeBatchCancelIT`; em conferência é `IN_REVIEW`, que `cancel()` recusa |
| CA12 | PASSOU | barras sem pagar, renegociar ou inativar; `OverduePage.test` |

Comandos e resultados:
- `npm run lint`, `typecheck`, `build`, `test:estrutura`: passaram.
- `npx vitest run src/features/{announcements,charges,graduations,portal-requests,portal,students} src/components/query`: 89 arquivos, 950 testes, passaram. O `vitest related` com os arquivos alterados passou de 10 min e foi encerrado (limite da ferramenta); o restante é do CI.
- `mvnw test`: 225 testes, passaram. `verify` só com `ChargeBatchCancelIT`, `AnnouncementStudentsIT`, `PortalAnnouncementsIT`, `PortalRequestBatchRefuseIT`, `StudentClassChangeBatchIT`: 21 testes, passaram.
- `npm run e2e:full -- alunos.spec.ts cobrancas.spec.ts pedidos-aprovar.spec.ts`: 27 passaram.
- Visual sem `--update-snapshots`, `--workers=2`: `cobranc` 88/88; `alunos|pedido|graduac|vitrine` 135/135; `comunicad|moldura|notificac` 80/80. Uma primeira execução de `cobranc` saiu 124 porque a verificação tinha reduzido o limite da fila para 7 min; repetida com o limite padrão.
- `infra/scripts/numeracao.sh`: passou.

Achados obrigatórios: nenhum.

Sugestões:
1. Aprovar um pedido (`PortalRequestsPage`, `ApprovedFlow.onDone`) e as ações da gaveta de Cobranças recarregam a lista sem limpar a seleção: a linha que mudou continua contada e o lote volta 409 até "Limpar seleção".
2. O axe no tema escuro e a largura de 360 px com a barra estão no e2e de Alunos; o de Pedidos roda só a 1440 claro e o de Cobranças só a 360 claro.
3. Sem teste para comunicado agendado a alunos selecionados nem para aluno anonimizado na troca em lote.

### Rodada 2 — OK — 8ddbed652c12c5af894b19416a1886e51b88acc3

Depois do CI vermelho do PR #1066. Desde a rodada 1 (`git diff a8699f1c 8ddbed65`), do item só mudaram o caso novo de `ChargesPage.test.tsx` e este arquivo; o resto (`AGENTS.md`, `recuperar-senha.spec.ts`, itens 805 e 945) veio da `dev`. Código do produto igual ao da rodada 1.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | reconferido: caso novo "issue 799 CA1" (a caixa do cartão marca sem abrir o painel e mostra a barra); e2e e visual repetidos |
| CA2 a CA12 | PASSOU | mantidos da rodada 1; testes, ITs, e2e e visual repetidos sem falha |

Comandos e resultados:
- `npm run lint`, `typecheck`, `build`, `test:estrutura`: passaram.
- `npx vitest run src/features/{announcements,charges,graduations,portal-requests,portal,students} src/components/query`: 89 arquivos, 951 testes, passaram.
- Cobertura que reprovou o CI: `npx vitest run src/features/charges src/features/payments --coverage --coverage.include='src/features/charges/**'`: 180 testes, linhas 667/667 (100%).
- `mvnw test`: 225 testes, passaram. `verify` só com os 5 ITs do item: 21 testes, passaram.
- `npm run e2e:full -- alunos.spec.ts cobrancas.spec.ts pedidos-aprovar.spec.ts`: 27 passaram.
- Visual sem `--update-snapshots`, `--workers=2`: `cobranc` 88/88; `alunos|pedido|graduac|vitrine` 135/135; `comunicad|moldura|notificac` 80/80.
- `infra/scripts/numeracao.sh`: passou.

Achados obrigatórios: nenhum. Sugestões: as três da rodada 1 continuam; nenhuma nova.

## Entrega

- Alunos, Pedidos e Cobranças ganham caixas por linha e barra de seleção (até 100 linhas; some sem linha marcada). Ações: enviar comunicado, graduar e trocar de turma (Alunos), recusar (Pedidos) e cancelar (Cobranças). Cada uma grava tudo ou nada, com permissão, isolamento e auditoria no servidor.
- API nova: `POST /students/class-change`, `/portal-requests/refuse`, `/charges/cancel` e destino `STUDENTS` em comunicados (migração `V117__announcement_students.sql`).
- Verificação: rodadas 1 e 2 OK (lint, typecheck, build, estrutura, vitest das features tocadas, `mvnw test` e ITs do item, e2e dos três specs e visual das telas do item). A rodada 2 veio depois do CI vermelho por cobertura em `charges` (ganhou um teste; produto igual). A suíte inteira é do CI.
- Decisões (ver "Decisões"): "inativar" fica para a #110 (D1); o lembrete continua só em Em atraso (D2); comunicado aos marcados vale para uma unidade só (D4).
- Referências visuais regeradas, pela coluna de caixas nas três listas (inclusive ao fundo de janelas e da moldura): `alunos*`, `cobrancas*`, `cobranca-*`, `pedidos*`, `pedido-*`, `moldura-*`, `notificacoes`; casos novos `alunos-selecao`, `cobrancas-selecao`, `pedidos-selecao`.
- Limitações: aprovar um pedido ou agir pela gaveta de Cobranças não limpa a seleção (o lote volta 409 até "Limpar seleção"); sem teste para comunicado agendado a alunos selecionados nem para anonimizado na troca em lote.

### CI do PR #1066 (commit ff694a65): falhou

- `frontend` (`test:cov`): 390 arquivos de teste passaram, mas as linhas de `src/features/charges/**` ficaram em 99,85% (exige 100%); a linha sem cobertura é a 131 de `ChargesPage.tsx`. Causa do item. CI pegou o que o local não pegou: cobertura por pasta, porque o `test:cov` não roda local. Categoria: `produto`.
- `image-frontend`: `public.ecr.aws` recusou a imagem do Node com 429 (`Data limit exceeded`). Infraestrutura, não conta; roda de novo no próximo push.
- Demais jobs (backend, e2e, visual 1/2 e 2/2, image-backend, security): passaram.

### CI do PR #1066 (commit b94c577b): só `security` falhou

- OSV-Scanner: `org.springframework:spring-webmvc@6.2.19`, GHSA-cqhh-73qg-8434, severidade 9.8. Aviso novo, fora do item (o diff não toca `pom.xml`); não volta para correção (AGENTS.md, "Autonomia", regra 6). Falta a issue `técnica` `liberada` e `urgente`; depois que a `dev` ficar verde, trazer a `dev` para a branch e rodar o CI de novo.
- Demais jobs passaram: backend, frontend, e2e, visual 1/2 e 2/2, imagens (`ci-gate` falhou só por `security`).
- Regressão local depois de trazer a `dev` (só testes mudaram nela): lint, typecheck, build, estrutura (963), vitest das features (951), `mvnw test` e os 5 ITs do item (21) passaram.
- A vulnerabilidade saiu na `dev` pela #1072; a `dev` foi trazida para a branch sem conflito e a regressão local passou de novo: lint, typecheck, build, estrutura (963), vitest das features (951), `mvnw test`, os 5 ITs do item (21) e o e2e dos três specs (27).
