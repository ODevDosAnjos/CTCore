# 776 — 645c · Avisos em Operação

Origem: issue #776 (Sprint 10.5), parte c da #645 (`specs/itens/645-movimento-e-retorno.md`, D1); RNF-44 em `docs/especificacao/00-visao-geral.md`; decisão 33 de `docs/auditoria/decisoes-canvas.md`; padrão de rotas e telas (RNF-56). Base: `Toast` da #774 (`frontend/src/components/ui/toast.tsx`) e o padrão da #775 (`specs/itens/775-avisos-em-pessoas.md`). Branch: `item/776-avisos-em-operacao`.
Tempos: especificar 2 min · construir 14 min · verificar 16 min (regressão 14) (1 rodada) · entregar 1 min

## 1. Objetivo

Em Operação, toda ação com efeito mostra o `Toast` (sucesso, erro ou atenção) no lugar da mensagem solta na tela, e o botão que salva mostra o indicador e fica desabilitado enquanto trabalha. Telas: agenda (nova aula avulsa e painel da aula), turmas, dias sem aula, comunicados, modalidades, planos e benefícios.

Fora do escopo: Pessoas (#775), Financeiro e pedidos (#777), Configurações, acesso e portal (#778); aprovação de pedidos do portal e cobrança; API, contrato e MSW; mudar texto de erro de campo.

## 2. Requisitos

- **R1.** Em cada ação com efeito de Operação que termina bem, a tela mostra `toast.success` com o texto da ação (existente ou novo em pt-BR), e a mensagem solta de sucesso (`notice`, `message`, `feedback`, `Banner ok`, `role="status"` de resultado) deixa de existir onde o aviso a substitui (D1).
- **R2.** Ação que falha sem janela ou formulário aberto para mostrar o erro (ignorar feriado, ativar e inativar modalidade) mostra `toast.error` (D1).
- **R3.** Erro de campo e erro de formulário dentro de janela que segue aberta continuam onde estão (D1).
- **R4.** O botão que salva, cria, cancela, confirma ou envia nas telas de Operação usa `Button loading` (indicador, desabilitado, `aria-busy`) enquanto a chamada está em andamento (RNF-44).
- **R5.** Estado permanente (motivo da aula cancelada, aviso de limite diário, faixa de leitura, impacto do plano, bloqueios de inativação, resultados `forbidden`/`error`/`gone` de janela) continua como `Banner` ou tela (D2).
- **R6.** Quatro estados, 360 px, axe nos dois temas, textos pt-BR e padrão de rotas e telas (RNF-56) nas telas mexidas.
- **R7.** O PR lista as telas cobertas.

## 3. Critérios de aceite

- **CA1** (R1, R4). Agenda: criar aula avulsa, editar aula, corrigir professor e cancelar aula mostram `toast.success` ao concluir; botões das janelas com `loading` durante a chamada; o motivo da aula cancelada no painel segue como `Banner`; "Avisar os alunos" continua abrindo a janela de comunicado.
- **CA2** (R1, R3, R4). Turmas: criar e editar turma mostram `toast.success` (criar ainda leva ao painel da turma); inativar mostra `toast.success` e o `Banner ok` de `notice` do painel some; erro de campo, de formulário e o bloqueio por alunos principais ficam na janela; botões com `loading`.
- **CA3** (R1, R2, R4). Dias sem aula: criar, editar e desfazer mostram `toast.success`; ignorar feriado mostra `toast.success` e, com a API falhando, `toast.error`; não há mais `Banner` de `feedback` na lista; botões com `loading`.
- **CA4** (R1, R4, R5). Comunicados: enviar ou agendar (página nova, janela da organização, janela de aula) mostra `toast.success` com o texto de `announcements.sentNotice` ou `scheduledNotice`; cancelar comunicado mostra `toast.success`; a lista não mostra mais o parágrafo `role="status"` de texto; quando o envio traz o link do grupo, a lista mostra só o link (D3); aviso de limite diário, erro de campo e erro de formulário ficam; botões com `loading`.
- **CA5** (R1, R2, R4). Modalidades: ativar, inativar, salvar graduação e enviar pedido de modalidade mostram `toast.success`; falha de ativar ou inativar mostra `toast.error`; não há mais `Banner` de `message`; o bloqueio de inativação (`DeactivateModalityDialog`) fica; botões com `loading`.
- **CA6** (R1, R3, R4). Planos: criar e editar plano, inativar (janela) e reativar (gaveta) mostram `toast.success`; falha de reativar e de inativar fica no `Banner` da janela ou da gaveta (D1); botões com `loading`.
- **CA7** (R1, R3, R4). Benefícios: conceder, substituir e encerrar mostram `toast.success`; erros de campo e os resultados `forbidden`/`error`/`gone` seguem na janela; botões com `loading`.
- **CA8** (R5). Aviso de limite de comunicados, faixa de leitura, impacto do plano e bloqueios continuam como estavam (testes existentes passam sem mudar).
- **CA9** (R6). Axe sem violação nos dois temas nas telas mexidas; sem rolagem horizontal a 360 px; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e e2e abrindo a tela dentro da moldura.
- **CA10** (R6). Casos do teste visual das telas mexidas passam sem regerar referência (o aviso só aparece depois da ação); um caso novo mostra o aviso aberto em Operação (D4).
- **CA11** (R7). A descrição do PR traz a lista de telas cobertas (registrada na seção Entrega).

## 4. Plano técnico

Só front-end (`frontend/src`); API, OpenAPI e MSW não mudam. Arquivos abaixo vistos no repositório. Usa `useToast()` de `@/components/ui/toast` (`success`, `warn`, `error`); as molduras e `test/PermissionsFrame.tsx` já montam o `ToastProvider`; testes que renderizam telas soltas ganham o provedor.

**Padrão (D1, igual ao da #775).** Sucesso: `toast.success(t(...))` no ponto em que hoje há `setNotice`, `setMessage`, `setFeedback`, `onDone()` ou `onSaved()`. Falha sem janela: `toast.error(t(...))` no `catch`. Falha dentro de janela aberta (`errors`, `error`, `topError`): fica. `disabled={busy}` do botão que grava vira `loading={busy}`.

- **Agenda** (`features/agenda`)
  - `AgendaPage.tsx`: `onSaved` de `NewLessonDialog` ganha `toast.success(t("agenda.new.saved"))` (chave nova) antes de `retry()`; o fluxo de `setNotice` (janela de aviso aos alunos) fica.
  - `LessonPanelPage.tsx`: `onSaved` de `EditLessonDialog` e de `CorrectTeacherDialog` e `CancelLessonDialog` (hoje `onChanged`) chamam `toast.success` (chaves novas `agenda.edit.saved`, `agenda.correct.saved`, `agenda.cancel.saved`). O `Banner ok` do motivo fica (R5).
  - `NewLessonDialog.tsx`, `EditLessonDialog.tsx`, `CorrectTeacherDialog.tsx`, `CancelLessonDialog.tsx`: botão de enviar `loading={busy}`.
- **Turmas** (`features/classes`)
  - `ClassPanel.tsx`: `notice` e o `Banner ok` saem; `onDone` da inativação chama `toast.success(t("classes.panel.deactivateDialog.done"))`; `onSaved` de `ClassFormDialog` (edição) ganha `toast.success(t("classes.form.saved"))` (chave nova).
  - `ClassesPage.tsx`: `onSaved` da criação ganha `toast.success(t("classes.form.created"))` (chave nova) antes do `navigate`.
  - `ClassFormDialog.tsx` e `DeactivateClassDialog.tsx`: botão `loading={busy}`.
- **Dias sem aula** (`features/noClassDays`)
  - `NoClassDaysPage.tsx`: `feedback` e o `Banner` saem; `ignore()` usa `toast.success`/`toast.error` (chaves existentes `noClassDays.ignoredDone` e `ignoreFailed`); `onSaved` do `NoClassDayDialog` e `onDone` do `UndoNoClassDayDialog` ganham `toast.success` (chaves novas `noClassDays.saved` e `noClassDays.undone`).
  - `NoClassDayDialog.tsx` e `UndoNoClassDayDialog.tsx`: botão `loading={busy}`.
- **Comunicados** (`features/announcements`)
  - `NewAnnouncementPage.tsx`: depois de `createAnnouncement`, `toast.success` com `announcements.sentNotice` ou `scheduledNotice` e `navigate` com o estado só com `groupLink` (sem status); botões `loading={busy}`.
  - `AnnouncementsPage.tsx`: `onSent` da janela da organização mostra o mesmo `toast.success`; o parágrafo `role="status"` com texto sai e, só com `groupLink`, fica a linha com o link (D3); `onDone` de `CancelAnnouncementDialog` ganha `toast.success(t("announcements.cancel.done"))` (chave nova).
  - `OrganizationAnnouncementDialog.tsx`, `AnnounceLessonDialog.tsx`, `ScheduleDialog.tsx`, `CancelAnnouncementDialog.tsx`: botões `loading`. `AnnounceLessonDialog.tsx`: depois de enviar, `toast.success` com o texto de enviado ou agendado (a construção confere o ponto exato em `submit`).
  - Ficam: `AnnouncementPreviewPanel` e os `role="status"` de prévia e de envio de imagem (carregamento, não resultado de ação).
- **Modalidades** (`features/modalities`)
  - `ModalitiesTab.tsx`: `message` e o `Banner` saem; `toggle` usa `toast.success` (`modalities.activated|deactivated`) e `toast.error` (`modalities.changeError`); `onSaved` da graduação e `onSend` do pedido usam `toast.success` (`modalities.graduation.saved`, `modalities.dialog.sent`); o `Banner info` de leitura fica.
  - `GraduationDialog.tsx` e `RequestModalityDialog.tsx`: botão `loading={busy}`.
- **Planos** (`features/plans`)
  - `PlansPage.tsx`: `onSaved` do `PlanFormDialog` ganha `toast.success` (chaves novas `plans.form.created` e `plans.form.saved`, conforme exista `plan`); `onDone` do `DeactivatePlanDialog` ganha `toast.success(t("plans.deactivateDialog.done"))` (chave nova).
  - `PlanInspectDrawer.tsx`: reativar mostra `toast.success(t("plans.actions.activated"))` (chave nova); botão `loading={busy}`.
  - `PlanFormDialog.tsx` e `DeactivatePlanDialog.tsx`: botão `loading={busy}`.
- **Benefícios** (`features/benefits`)
  - `BenefitsPage.tsx`: `onDone` de conceder e de encerrar ganha `toast.success` (chaves novas `benefits.granted` e `benefits.ended`); a substituição (`ReplaceBenefitDialog`, aberta de dentro de `GrantBenefitDialog`) usa `benefits.replaced`.
  - `GrantBenefitDialog.tsx`, `ReplaceBenefitDialog.tsx` e `EndBenefitDialog.tsx`: botão `loading`. `GrantBenefitDialog` também é aberta fora da página de benefícios (`fixed`): o aviso fica no pai de cada uso; a construção lista os pais (`grep -rn GrantBenefitDialog src`) e aplica D5.
- **Textos.** `i18n/pt-BR.json`: chaves novas acima; textos de sucesso existentes são reaproveitados. Nada de texto no código.
- **Teste visual.** `visual/casos.ts`: um caso novo com o aviso aberto (D4) e as referências só dele; os casos existentes das telas mexidas (`agenda*`, `aula-*`, `dias-sem-aula*`, `comunicados*`, `turmas*`, `modalidades*`, `planos*`, `beneficios*`) rodam sem `--update-snapshots` na verificação e no CI. Capturas do caso novo em `.capturas/776/` (1440 e 390 px, pt-BR); sem canvas do aviso, sem `visual:canvas` para ele.
- **Reuso.** `useToast`, `Button loading`, `ConfirmDialog` com `loading` (#775), chaves pt-BR existentes. Dependência nova: nenhuma.
- **Segurança, isolamento e auditoria.** Não se aplica: sem rota nem dado novo; permissões continuam no servidor. Aviso é texto fixo, sem senha, token nem dado de cartão.
- **Riscos.** (1) Testes que procuram `role="status"`, `Banner` ou o texto na tela passam a procurar o aviso (`toast-live` ou `role="alert"`) e precisam do `ToastProvider`; (2) o estado do roteador de `/comunicados` muda (`sent` sem status): `NewAnnouncementPage.test.tsx` e `AnnouncementsPage.test.tsx` mudam junto; (3) o aviso some em 5 s: teste usa `findByText`, não relógio; (4) `Toast` de erro (`role="alert"`) pode duplicar o anúncio de um `Banner`: não deixar os dois para a mesma falha; (5) e2e de `agenda`, `turmas`, `comunicados` e `modalidades` que leem o texto dentro do `main` passam a ler o canto, fora do `main`.

**Contagem (só medida, D6):** cerca de 35 arquivos de código, 17 de testes e 1 de i18n, mais o `casos.ts`.

## 5. Tarefas

### Etapa 1: Agenda e turmas

- [x] T1: `AgendaPage`, `LessonPanelPage`, `NewLessonDialog`, `EditLessonDialog`, `CorrectTeacherDialog`, `CancelLessonDialog` com `Toast` e `loading`; chaves pt-BR; testes por tela (os `*.test.tsx` de cada um) — cobre CA1, CA8 — prova: `cd frontend && npx vitest run src/features/agenda`.
- [x] T2: `ClassPanel`, `ClassesPage`, `ClassFormDialog`, `DeactivateClassDialog` e seus testes — cobre CA2 — prova: `npx vitest run src/features/classes`.

### Etapa 2: Dias sem aula e comunicados

- [x] T3: `NoClassDaysPage`, `NoClassDayDialog`, `UndoNoClassDayDialog` e `NoClassDaysPage.test.tsx` (caso novo: falha de ignorar mostra `role="alert"`) — cobre CA3 — prova: `npx vitest run src/features/noClassDays`.
- [x] T4: `NewAnnouncementPage`, `AnnouncementsPage`, `OrganizationAnnouncementDialog`, `AnnounceLessonDialog`, `ScheduleDialog`, `CancelAnnouncementDialog` e seus testes — cobre CA4, CA8 — prova: `npx vitest run src/features/announcements`.

### Etapa 3: Modalidades, planos e benefícios

- [x] T5: `ModalitiesTab`, `GraduationDialog`, `RequestModalityDialog` e testes — cobre CA5, CA8 — prova: `npx vitest run src/features/modalities`.
- [x] T6: `PlansPage`, `PlanInspectDrawer`, `PlanFormDialog`, `DeactivatePlanDialog` e testes — cobre CA6, CA8 — prova: `npx vitest run src/features/plans`.
- [x] T7: `BenefitsPage`, `GrantBenefitDialog`, `ReplaceBenefitDialog`, `EndBenefitDialog` (e os pais de Operação de `GrantBenefitDialog`) e testes — cobre CA7 — prova: `npx vitest run src/features/benefits`.

### Etapa 4: Fechamento

- [x] T8: caso visual novo do aviso (D4), capturas em `.capturas/776/` e referências só dele; os casos existentes ficam para a verificação e o CI — cobre CA10 — prova: `npm run test:visual:docker -- --update-snapshots -g "<caso novo>"`.
- [x] T9: e2e (`e2e/agenda.spec.ts`, `turmas.spec.ts`, `comunicados.spec.ts`, `modalidades.spec.ts` e o que mais ler texto de resultado no `main`) conferem o aviso dentro da moldura; axe e 360 px pelos testes existentes — cobre CA9 — prova: `npm run e2e -- e2e/agenda.spec.ts e2e/turmas.spec.ts e2e/comunicados.spec.ts e2e/modalidades.spec.ts` e `npx vitest run shell.test.ts noInternalAnchors.test.ts routePattern.test.ts telasCanvas tokens`.
- [x] T10: `lint` e `typecheck` do item e lista de telas cobertas anotada para o PR — cobre CA11 — prova: `npm run lint && npm run typecheck`.

## 6. Decisões

- **D1** (muda o comportamento: onde a pessoa vê o resultado). Sucesso e falha sem janela viram `Toast`; erro de campo e de formulário dentro de janela aberta ficam onde estão. Mesmo padrão da #775. Alternativa descartada: todo erro como `Toast`, que afasta o erro do campo.
- **D2.** Ficam como `Banner` ou tela (R5): motivo da aula cancelada, limite diário de comunicados, faixa de leitura, impacto do plano, bloqueios de inativação (turma e modalidade) e resultados de janela. São estado permanente ou erro ao lado do que corrigir, não resultado de ação.
- **D3** (muda o comportamento). Comunicado enviado ou agendado: o texto vira `Toast`; o link do grupo, que o aviso não comporta (só texto), fica numa linha na lista só quando existir. O estado do roteador deixa de levar o status. Alternativa: link dentro do `Toast`, que exigiria mudar o componente base.
- **D4.** Um caso visual novo mostra o aviso aberto (sugestão: `dias-sem-aula-aviso`, ignorar um feriado sugerido; se o MSW não permitir, outro de passos baratos, como ativar modalidade em `modalidades`). A construção escolhe e registra.
- **D5.** Janela compartilhada com outra área (`GrantBenefitDialog` com `fixed`, `AnnounceLessonDialog` aberta pela agenda): o aviso entra no pai de Operação; pai de Pessoas ou Financeiro fica como está, sem mudar tela de outra parte.
- **D6.** A contagem de arquivos é só medida (regra "Item é uma issue só"); o item segue em quatro etapas, cada uma com `lint`, `typecheck` e os testes do item verdes e um commit no branch.
- Suposição: os 5 s do aviso (D2 da #774) valem aqui; se forem outros, muda só `TOAST_MS`.
- Suposição: o ponto exato do sucesso em `AnnounceLessonDialog` e o texto de algumas chaves novas são lidos na construção; se já houver tela de resultado, o aviso entra só onde hoje há mensagem solta.

## Construção

- T1 — arquivos: `agenda/AgendaPage.tsx`, `LessonPanelPage.tsx`, `NewLessonDialog.tsx`, `EditLessonDialog.tsx`, `CorrectTeacherDialog.tsx`, `CancelLessonDialog.tsx`, `LessonPanelPage.test.tsx`, i18n (`agenda.new|edit|correct|cancel.saved`) — prova: `npx vitest run src/features/agenda` → 91 passam
- T2 — arquivos: `classes/ClassPanel.tsx` (sem `notice` nem `Banner ok`), `ClassesPage.tsx`, `ClassFormDialog.tsx`, `DeactivateClassDialog.tsx`, `ClassPanel.test.tsx`, i18n (`classes.form.saved|created`) — prova: `npx vitest run src/features/classes` → 64 passam
- T3 — arquivos: `noClassDays/NoClassDaysPage.tsx` (sem `feedback`), `NoClassDayDialog.tsx`, `UndoNoClassDayDialog.tsx`, `NoClassDaysPage.test.tsx` (caso novo: falha de ignorar mostra `role="alert"`), i18n (`noClassDays.saved|undone`) — prova: `npx vitest run src/features/noClassDays` → 27 passam
- T4 — arquivos: `announcements/NewAnnouncementPage.tsx`, `AnnouncementsPage.tsx`, `OrganizationAnnouncementDialog.tsx`, `AnnounceLessonDialog.tsx`, `ScheduleDialog.tsx`, `CancelAnnouncementDialog.tsx` e testes, i18n (`announcements.cancel.done`) — prova: `npx vitest run src/features/announcements` → todos passam
- T5 — arquivos: `modalities/ModalitiesTab.tsx` (sem `message`), `GraduationDialog.tsx`, `RequestModalityDialog.tsx`, `ModalitiesTab.test.tsx` (caso novo: falha de ativar mostra `role="alert"`) — prova: `npx vitest run src/features/modalities` → 30 passam
- T6 — arquivos: `plans/PlansPage.tsx`, `PlanInspectDrawer.tsx`, `PlanFormDialog.tsx`, `DeactivatePlanDialog.tsx`, testes, i18n (`plans.form.created|saved`, `plans.deactivateDialog.done`, `plans.actions.activated`) — prova: `npx vitest run src/features/plans` → 42 passam
- T7 — arquivos: `benefits/BenefitsPage.tsx`, `GrantBenefitDialog.tsx`, `ReplaceBenefitDialog.tsx`, `EndBenefitDialog.tsx`, testes, i18n (`benefits.granted|replaced|ended`) — prova: `npx vitest run src/features/benefits` → 35 passam
- T8 — caso `modalidades-aviso` em `visual/casos.ts` (ativar Capoeira; o MSW permitiu, sem mudar `telas.visual.ts`) — prova: `npm run test:visual:docker -- --update-snapshots -g "modalidades-aviso"` → 4 passam, 4 referências novas; capturas abertas: aviso verde "Capoeira ativada." no canto
- T9 — `e2e/agenda.spec.ts` (confere o aviso fora do `main` e fecha a gaveta com `exact: true`, porque o aviso também tem botão "Fechar aviso") — prova: `npm run e2e -- e2e/agenda.spec.ts e2e/turmas.spec.ts e2e/comunicados.spec.ts e2e/modalidades.spec.ts e2e/no-class-days.spec.ts` → 11 passam (agenda 3 depois do ajuste); `npx vitest run shell noInternalAnchors routePattern telasCanvas tokens baseComponentClasses` → verdes
- T10 — prova: `npm run lint && npm run typecheck` → sem erros

Testes do item: `npx vitest run` das sete pastas mais as estruturais → 44 arquivos, 1147 testes passam.
Telas cobertas (para o PR, CA11): agenda (aula avulsa e painel da aula: editar, corrigir professor, cancelar), turmas (criar, editar, inativar), dias sem aula (criar, editar, desfazer, ignorar feriado), comunicados (nova página, janela da organização, janela da aula, cancelar), modalidades (ativar, inativar, graduação, pedido), planos (criar, editar, inativar, reativar) e benefícios (conceder, substituir, encerrar).
Referências visuais: `frontend/visual/referencias/modalidades-aviso-{1440,390}-{claro,escuro}.png` (caso novo; nenhuma existente regerada).
Capturas: `.capturas/776/modalidades-aviso-1440-sistema.png` e `modalidades-aviso-390-sistema.png` (pt-BR, claro); sem canvas do aviso.
Desvios: (1) o aviso de cancelar comunicado e o de encerrar benefício saem dentro de `CancelAnnouncementDialog` e `EndBenefitDialog`, só no caminho de sucesso, e não no `onDone` do pai, porque essas janelas também chamam `onDone` no 404/409 ("já cancelado", "já encerrado"), quando nada foi feito por quem clicou; (2) `GrantBenefitDialog.onDone` ganhou o argumento opcional `replaced`, para a página mostrar `benefits.replaced` depois de substituir (D5: os pais de Pessoas e Financeiro não mudam); (3) estado do roteador de `/comunicados` agora leva só `{ sent: { groupLink } }` (D3); (4) botões de ignorar feriado e de agendar (`NewAnnouncementPage`, desktop) não ganharam `loading`: não gravam por si, abrem a janela ou não têm estado de espera.
Não rodou aqui (regressão é da verificação e do CI): `npm test` inteiro, `build`, visual dos casos existentes, `e2e` inteiro.
Não é do item: nada.
Contagem (medida): 44 arquivos alterados (30 de código, 11 de testes, 1 de i18n, 1 e2e, mais `casos.ts`) e 4 PNG novos.

## Verificação

### Rodada 1 — OK — 2026-12-01, estado e734082a30fcd3453c4ae9d81556a10371be9930

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | diff: `toast.success` em `AgendaPage`/`LessonPanelPage`, `loading` nas 4 janelas; `LessonPanelPage.test` e e2e agenda verdes |
| CA2 | PASSOU | diff `ClassPanel`/`ClassesPage` (sem `notice`), `ClassPanel.test` verde; e2e turmas 3/3 |
| CA3 | PASSOU | diff `NoClassDaysPage` (sem `feedback`), teste novo de `role="alert"`; e2e no-class-days |
| CA4 | PASSOU | diff `NewAnnouncementPage`/`AnnouncementsPage`/`AnnounceLessonDialog`/`CancelAnnouncementDialog`; só o link do grupo fica; testes verdes |
| CA5 | PASSOU | diff `ModalitiesTab` (sem `message`), teste novo de falha; e2e modalidades |
| CA6 | PASSOU | diff `PlansPage`/`PlanInspectDrawer`; testes verificam "Plano reativado." |
| CA7 | PASSOU | diff `BenefitsPage`/`EndBenefitDialog`/`GrantBenefitDialog`; testes verdes |
| CA8 | PASSOU | `npm test` inteiro 284 arquivos, 3225 testes verdes |
| CA9 | PASSOU | testes estruturais (shell, noInternalAnchors, routePattern) dentro do `npm test`; e2e 11/11 |
| CA10 | PASSOU | visual `-g "agenda\|aula-\|dias-sem-aula\|comunicados\|turmas\|modalidades\|planos\|beneficios" --workers=2` → 116 passam sem `--update-snapshots`; caso novo `modalidades-aviso` com 4 referências |
| CA11 | PASSOU | lista de telas na seção Construção |

Comandos: `npm run lint && typecheck && build` OK; `npm test` 3225 passam; `npm run e2e -- agenda turmas comunicados modalidades no-class-days` 11 passam; visual dos casos das telas do item 116 passam.
Instáveis: nenhum.
Achados:
- sugestão, código, `AnnounceLessonDialog.tsx` — o `toast.success` vem após `onClose()`; funciona porque o provedor está acima, sem impacto.

## Entrega

- **O que muda.** Agenda, turmas, dias sem aula, comunicados, modalidades, planos e benefícios: o retorno de ação bem-sucedida vai para o `Toast` do canto (#774); a falha de ação fica em `role="alert"` ao lado do que corrigir. Saem os `Banner ok`, o `notice` e o `feedback` de sucesso dessas telas. Comunicado enviado ou agendado mostra o link do grupo numa linha só quando existir (D3). Caso visual novo `modalidades-aviso` (4 referências).
- **Verificação.** Rodada 1 `OK` no estado e734082a (lint, typecheck, build, `npm test` 3225 passam, e2e 11 passam, visual dos casos das telas do item 116 passam).
- **Decisões.** D2 e D3 da especificação; desvios (1) a (4) da seção Construção.
- **Base.** `dev` não avançou desde a verificação; nada a mesclar.
- **Limitações.** Nenhuma pendente no item.
