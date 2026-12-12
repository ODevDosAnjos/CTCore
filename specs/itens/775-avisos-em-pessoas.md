# 775 — 645b · Avisos em Pessoas

Origem: issue #775 (Sprint 10.5), parte b da #645 (`specs/itens/645-movimento-e-retorno.md`, D1); RNF-44 em `docs/especificacao/00-visao-geral.md`; decisão 33 de `docs/auditoria/decisoes-canvas.md`; padrão de rotas e telas (RNF-56). Base: `Toast` da #774 (`frontend/src/components/ui/toast.tsx`). Branch: `item/775-avisos-em-pessoas`.
Tempos: especificar 14 min · construir 31 min + 12 min (2 rodadas) · verificar 58 min (regressão 38 min) (2 rodadas) · entregar 1 min

## 1. Objetivo

Em Pessoas, toda ação com efeito mostra o `Toast` (sucesso, erro ou atenção) no lugar da mensagem solta na tela, e o botão que salva mostra o indicador e fica desabilitado enquanto trabalha. Telas: alunos (ficha, matrícula e responsáveis), professores, usuários (Administradores) e Minha conta.

Fora do escopo: Operação, Financeiro, pedidos, Configurações e portal (#776 a #778); cobrança avulsa e aba Financeiro da ficha (#777); aprovação de pedidos do portal pela gestão (#776/#777); API, contrato e MSW; mudar texto de erro de campo.

## 2. Requisitos

- **R1.** Em cada ação com efeito de Pessoas que termina bem, a tela mostra `toast.success` com o texto da ação (existente ou novo em pt-BR), e a mensagem solta de sucesso (`notice`, `role="status"`, `Banner ok`) deixa de existir onde o aviso a substitui (D1).
- **R2.** Ação que falha sem janela ou formulário aberto para mostrar o erro (reenviar convite, salvar preferência, salvar perfil, ações de responsável) mostra `toast.error` (D1).
- **R3.** Erro de campo e erro de formulário dentro de janela que segue aberta continuam onde estão (D1).
- **R4.** O botão que salva, cria, confirma ou envia nas telas de Pessoas usa `Button loading` (indicador, desabilitado, `aria-busy`) enquanto a chamada está em andamento (RNF-44).
- **R5.** Estado permanente (aviso de menor de idade, visão do professor, resultado da confirmação de e-mail, passo final da matrícula) continua como `Banner` ou tela (D3).
- **R6.** Telas seguem quatro estados, 360 px, axe nos dois temas, textos em pt-BR e padrão de rotas e telas.
- **R7.** O PR lista as telas cobertas.

## 3. Critérios de aceite

- **CA1** (R1, R4). Ficha do aluno, aba Matrícula: trocar turma, trocar plano, transferir e encerrar modalidade mostram o aviso de sucesso ao concluir; durante a chamada o botão da janela mostra o indicador e fica desabilitado.
- **CA2** (R1, R2). Aba Responsáveis: vincular, reenviar convite, tornar financeiro e desligar mostram `toast.success`; com a API falhando (reenvio, financeiro, desligar) mostram `toast.error`; não sobra `role="status"` solto nem `Banner danger` do `problem`.
- **CA3** (R1, R3, R4). Editar dados pessoais do aluno: ao salvar, `toast.success`; erro de campo (422) segue no campo e a janela segue aberta; botão com `loading`.
- **CA4** (R1, R2, R4). Professores: criar, salvar, inativar, dar acesso, remover acesso e reenviar convite mostram `toast.success`; falha do reenvio mostra `toast.error`; não há mais `Banner ok` de `notice` em `TeacherPanel`; erro de campo e de formulário ficam na janela; botões com `loading`.
- **CA5** (R1, R2, R4). Administradores: convidar, alterar unidades, desativar e reenviar convite mostram `toast.success`; falha do reenvio mostra `toast.error`; não há mais `Banner ok` de `notice`; botões com `loading`.
- **CA6** (R1, R2, R3, R4). Minha conta: salvar perfil, trocar foto, trocar e-mail, trocar senha, ligar, trocar e desligar duas etapas, encerrar sessões e salvar preferência de notificação mostram `toast.success`; falha de perfil, de preferência e de encerrar sessão mostra `toast.error`; erro de campo e de formulário seguem na janela ou no formulário; botões com `loading`; baixar dados na aba Privacidade mostra o aviso de sucesso e, em falha, `toast.error`.
- **CA7** (R5). Aviso de menor de idade, visão do professor e `ConfirmEmailPage` continuam como estavam; o assistente de matrícula não mostra `Toast` ao avançar (D3).
- **CA8** (R6). Axe sem violação nos dois temas em ficha, professores, Administradores e Minha conta; sem rolagem horizontal a 360 px; padrão de rotas e telas: `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e e2e abrindo a tela dentro da moldura.
- **CA9** (R6). Casos do teste visual das telas mexidas passam no CI sem regerar referência (a mudança só aparece depois da ação); um caso novo mostra o aviso aberto em Administradores.
- **CA10** (R7). A descrição do PR traz a lista de telas cobertas (registrada na seção Entrega).

## 4. Plano técnico

Só front-end (`frontend/src`); API, OpenAPI e MSW não mudam. Todos os arquivos abaixo foram vistos no repositório. O código usa `useToast()` de `@/components/ui/toast` (`success`, `warn`, `error`); as molduras já montam o `ToastProvider` (#774), então não se monta nada aqui.

**Padrão geral (D1).** Sucesso: `toast.success(t(...))` no ponto em que hoje se chama `setNotice(...)`, `onDone()` ou `onSaved()`. Falha sem janela: `toast.error(t(...))` no `catch`. Falha dentro de janela aberta (`errors`, `form`, `formError`): fica. `disabled={busy}` do botão que grava vira `loading={busy}` (o `Button` já desabilita e põe `aria-busy`).

- **Alunos**
  - `students/RecordGuardians.tsx`: `run()` troca `setNotice`/`problem` por `toast.success(done)` e `toast.error(...)`; somem o `<p role="status">` e o `Banner` de `problem`; o `setNotice(t(`${k}linked`...))` do vínculo novo vira `toast.success`. Botões de reenviar, financeiro e desligar com `loading` por linha (estado `busyId`).
  - `students/RecordEnrollment.tsx`: `done` conhece a janela aberta (`action`) e acrescenta `toast.success` com o texto da troca (chaves novas `students.record.enrollment.toast.class|plan|transfer|end`). Os diálogos (`ChangeClassDialog`, `ChangePlanDialog`, `TransferDialog`, `EndModalityDialog`) não mudam, porque `ChangeClassDialog` também serve à aprovação de pedido (fora do escopo, D2).
  - `students/ModalityPickers.tsx` (`ModalityDialog`): os dois `Button type="submit"` passam a `loading={busy}`.
  - `students/StudentRecordPanel.tsx`: `onSaved` da `StudentEditDialog` ganha `toast.success(t("students.record.edit.saved"))` (chave nova).
  - `students/StudentEditDialog.tsx` e `students/GuardianLinkDialog.tsx`: botão `loading={busy}`.
  - `students/enrollment-wizard/StepStudent.tsx`: botão `loading={busy}` (D3: sem aviso).
- **Professores**
  - `teachers/TeacherPanel.tsx`: `notice` e o `Banner ok` saem; `resend` usa `toast.success`/`toast.error`; os `onSaved`/`onDone` das quatro janelas chamam `toast.success` (chaves já existentes: `teachers.form.saved`, `teachers.panel.deactivateDialog.done`, `teachers.panel.removeAccess.done`, `teachers.panel.grant.done`).
  - `teachers/TeachersPage.tsx`: `onSaved` do "Novo professor" ganha `toast.success(t("teachers.form.created"))` (chave nova) antes do `navigate`.
  - `teachers/TeacherFormDialog.tsx` e `GrantAccessDialog.tsx`: botão `loading={busy}`. `DeactivateTeacherDialog.tsx` e `RemoveTeacherAccessDialog.tsx` usam `ConfirmDialog` (ver "Base").
- **Usuários**
  - `users/AdministratorsPage.tsx`: `notice` e o `Banner ok` saem; `done(key)` chama `toast.success(t(key))`; `resend` usa `toast.success`/`toast.error`.
  - `users/InviteUserDialog.tsx` e `EditUnitsDialog.tsx`: botão `loading={busy}`. `DeactivateUserDialog.tsx`: ver "Base" se usar `ConfirmDialog`, senão `loading={busy}`.
- **Minha conta**
  - `account/ProfileTab.tsx` (`useProfileSave`): `notice` ok vira `toast.success`; falhas de servidor (`failed`, `forbidden`, `phoneError`, `photoRejected`, `photoTypeError`, `photoSizeError`) viram `toast.error`; `nameError` fica no campo; o `Banner` de `notice` sai; botão `loading={busy}`.
  - `account/ChangeEmailForm.tsx`: ao enviar, `toast.success` no lugar do `<p role="status">`; erros no campo e o `Banner` do formulário ficam; botão `loading={sending}`.
  - `account/ChangePasswordForm.tsx`: sucesso com `toast.success`; botão `loading={sending}`.
  - `account/TwoFactorSection.tsx`: `replaced` (`Banner ok`) vira `toast.success(account.twoFactor.replaced)`; ligar e desligar mostram `toast.success` (chaves novas `account.twoFactor.enabledToast` e `disabledToast`); botões `loading={sending}`.
  - `account/SessionsSection.tsx`: encerrar uma e todas as outras sessões mostram `toast.success`; falha de encerrar mostra `toast.error`; o `Banner danger` de carregar a lista (estado de erro) fica.
  - `account/useNotificationPrefs.ts` e `NotificationsTab.tsx`: `saveFailed` e o `Banner` saem; o hook usa `useToast` para `success` (chave nova `account.notifications.saved`) e `error` (`account.notifications.saveFailed`).
  - `account/PrivacyTab.tsx`: baixar dados mostra `toast.success`/`toast.error` no lugar do `phase` solto, se hoje for mensagem solta (conferir na construção); `forbidden` segue como estado.
- **Base.** `components/ConfirmDialog.tsx`: botão de confirmar com `loading={busy}` (hoje só `disabled`). Muda um componente base (exceção 2 do "Escopo das telas"): afeta toda tela que usa `ConfirmDialog`, só enquanto a chamada roda (nenhum caso visual captura esse instante); a construção lista as telas afetadas (`grep -rl ConfirmDialog src/features`) e registra no arquivo.
- **Textos.** `i18n/pt-BR.json`: chaves novas acima; textos de sucesso já existentes são reaproveitados. Nada de texto no código.
- **Teste visual.** `visual/casos.ts`: caso novo `administradores-aviso` (reenviar convite de Carla em `/administradores`) com o aviso aberto; os casos existentes das telas mexidas (`alunos`, `ficha-aluno*`, `professores`, `professor-*`, `administradores*`, `conta*`) rodam no CI sem `--update-snapshots`. Capturas do caso novo em `.capturas/775/` (1440 e 390 px, pt-BR); não há canvas do aviso, então sem `visual:canvas` para ele (o `Toast` está em `docs/design/README.md`).
- **Reuso.** `useToast`, `Button loading`, chaves pt-BR existentes. Dependência nova: nenhuma.
- **Segurança, isolamento e auditoria.** Não se aplica: sem rota nem dado novo; permissões continuam conferidas no servidor. Aviso nunca traz senha, token ou código (texto fixo).
- **Riscos.** (1) Testes que procuram `role="status"`, `Banner` ou o texto na tela passam a procurar o aviso (`toast-live` ou `role="alert"`) e precisam do `ToastProvider` no `render`; (2) `ConfirmDialog` com `loading` pode mudar teste que lê o botão desabilitado; (3) o aviso some em 5 s: teste usa `findByText`, não relógio; (4) `Toast` de erro com `role="alert"` pode duplicar o anúncio de um `Banner` que ficou: não deixar os dois para a mesma falha.

**Contagem (só medida, D4):** cerca de 25 arquivos de código, 14 de testes e 1 de i18n, mais o `casos.ts`.

## 5. Tarefas

### Etapa 1: Alunos (ficha, matrícula, responsáveis)

- [x] T1: `RecordGuardians`, `RecordEnrollment`, `StudentRecordPanel`, `ModalityPickers`, `StudentEditDialog`, `GuardianLinkDialog` e `StepStudent` com `Toast` e `loading`; chaves pt-BR novas; testes por tela (`StudentGuardiansTab.test.tsx`, `RecordEnrollment.test.tsx`, `StudentRecordPanel.test.tsx`, `StudentEditDialog.test.tsx`, e os `*Dialog.test.tsx` que quebrarem) — cobre CA1, CA2, CA3, CA7 — prova: `cd frontend && npx vitest run src/features/students`.

### Etapa 2: Professores e usuários

- [x] T2: `TeacherPanel`, `TeachersPage`, `TeacherFormDialog`, `GrantAccessDialog` e testes (`TeacherPanel.test.tsx`, `TeachersPage.test.tsx`, `TeacherFormDialog.test.tsx`) — cobre CA4 — prova: `npx vitest run src/features/teachers`.
- [x] T3: `AdministratorsPage`, `InviteUserDialog`, `EditUnitsDialog`, `DeactivateUserDialog` e `AdministratorsPage.test.tsx` — cobre CA5 — prova: `npx vitest run src/features/users`.
- [x] T4: `ConfirmDialog` com `loading` e lista das telas afetadas registrada na construção; teste do botão em andamento (arquivo de teste do `ConfirmDialog` conferido na construção) — cobre CA4 e CA5 (botão em andamento) — prova: `npx vitest run src/components/ConfirmDialog`.

### Etapa 3: Minha conta

- [x] T5: `ProfileTab`, `ChangeEmailForm`, `ChangePasswordForm`, `TwoFactorSection`, `SessionsSection`, `useNotificationPrefs`/`NotificationsTab`, `PrivacyTab` e testes (`ProfileTab.test.tsx`, `NotificationsTab.test.tsx`, `PrivacyTab.test.tsx`, `AccountPage.test.tsx`) — cobre CA6 — prova: `npx vitest run src/features/account`.

### Etapa 4: Fechamento

- [x] T6: caso visual `administradores-aviso`, capturas em `.capturas/775/` e referência só desse caso; os casos existentes das telas mexidas ficam para o CI — cobre CA9 — prova: `npm run test:visual:docker -- --update-snapshots -g "administradores-aviso"`.
- [x] T7: e2e: `e2e/professores.spec.ts` e `e2e/minha-conta.spec.ts` conferem o aviso dentro da moldura; axe e 360 px pelos testes existentes — cobre CA8 — prova: `npm run e2e -- e2e/professores.spec.ts e2e/minha-conta.spec.ts` e `npx vitest run shell.test.ts noInternalAnchors.test.ts routePattern.test.ts`.
- [x] T8: `lint` e `typecheck` do item, lista de telas cobertas anotada para o PR (CA10) — prova: `npm run lint && npm run typecheck`.

## 6. Decisões

- **D1** (muda o comportamento: onde a pessoa vê o resultado). Sucesso e falha sem janela viram `Toast`; erro de campo e de formulário dentro de janela aberta ficam onde estão (a janela segue aberta; regra de erro de campo da #645). Motivo: o aviso não substitui o erro de campo (risco já registrado no item-mãe) e a pessoa precisa ver o erro ao lado do que corrigir. Alternativa descartada: todo erro como `Toast`, que afasta o erro do campo.
- **D2.** Nas quatro trocas de matrícula, o aviso fica no pai (`RecordEnrollment.done`), não em cada diálogo, porque `ChangeClassDialog` também serve à aprovação de pedido (fora do escopo). Alternativa: aviso dentro de `ModalityDialog`, que mexeria em telas de outras partes.
- **D3.** Assistente de matrícula: sem `Toast` ao avançar; o próximo passo e o `StepDone` já são o resultado; só o botão ganha `loading`. `Banner` permanente (menor de idade, visão do professor, foto não salva no passo 1, `ConfirmEmailPage`) fica (R5). Alternativa: `toast.success` ao criar o aluno, que repetiria o que a tela seguinte já mostra.
- **D4.** A contagem de arquivos é só medida (regra "Item é uma issue só"); o item segue em quatro etapas, cada uma com `lint`, `typecheck` e os testes do item verdes e um commit no branch.
- **D5.** `ConfirmDialog` ganha `loading` aqui (exceção 2 do "Escopo das telas") em vez de cada tela esconder o botão; a lista de telas afetadas sai do `grep` na construção. Se a diferença visual aparecer fora de Pessoas, corrigir o código, não regerar referência.
- **D6.** Fica fora o que é mutação de outra área dentro de uma tela de Pessoas (cobrança avulsa e aba Financeiro da ficha, aprovação de pedido): pertencem às #776 e #777.
- Suposição: os 5 s do aviso (D2 da #774) valem aqui; se forem outros, muda só `TOAST_MS`.
- Suposição: o que `ChangePasswordForm` e `PrivacyTab` mostram após o sucesso é lido na construção; se já houver tela de resultado, o aviso entra só onde hoje há mensagem solta.

## Construção

- T1 — arquivos: `students/RecordGuardians.tsx` (`run()` com `toast.success`/`toast.error`, some o `role="status"` e o `Banner` do problema, `loading` por linha em reenviar e financeiro), `RecordEnrollment.tsx` (`done` mostra o aviso da troca), `StudentRecordPanel.tsx`, `ModalityPickers.tsx`, `StudentEditDialog.tsx`, `GuardianLinkDialog.tsx`, `enrollment-wizard/StepStudent.tsx` (`loading`, sem aviso, D3), `test/PermissionsFrame.tsx` (agora com `ToastProvider`, como a moldura), testes `StudentGuardiansTab`, `RecordEnrollment` (caso novo: encerrar mostra "Modalidade encerrada."), `StudentEditDialog` — prova: `npx vitest run src/features/students` → 28 arquivos, 252 testes passam.
- T2 — arquivos: `teachers/TeacherPanel.tsx` (sem `notice` nem `Banner ok`; reenviar com `toast` e `loading`), `TeachersPage.tsx` (`teachers.form.created`), `TeacherFormDialog.tsx`, `GrantAccessDialog.tsx`, testes `TeacherPanel`, `TeacherFormDialog` — prova: `npx vitest run src/features/teachers` → 64 passam.
- T3 — arquivos: `users/AdministratorsPage.tsx` (sem `notice`; `done` com `toast.success`; reenviar com `toast` e `loading` por linha), `InviteUserDialog.tsx`, `EditUnitsDialog.tsx`, `DeactivateUserDialog.tsx` (`loading`; usa `Modal`, não `ConfirmDialog`), `AdministratorsPage.test.tsx` (caso novo: falha do reenvio mostra `role="alert"`) — prova: `npx vitest run src/features/users` → 30 passam.
- T4 — arquivos: `components/ConfirmDialog.tsx` (`loading={busy}`), `ConfirmDialog.test.tsx` (`aria-busy` durante a chamada). Telas que usam `ConfirmDialog` (`grep -rl ConfirmDialog src/features`): `account/SessionsSection`, `age-ranges/AgeRangesTab`, `data-security/DataSecurityPage`, `organization/BrandCard`, `portal/PortalSettings`, `students/RecordGuardians`, `teachers/DeactivateTeacherDialog`, `teachers/RemoveTeacherAccessDialog`, `texts/TextsTab` — prova: `npx vitest run src/components src/features/age-ranges src/features/data-security src/features/organization src/features/portal/PortalSettings src/features/texts` → verde (junto com os testes de `src/test`, `visual`: 78 arquivos, 978 testes).
- T5 — arquivos: `account/ProfileTab.tsx`, `ChangeEmailForm.tsx`, `ChangePasswordForm.tsx`, `TwoFactorSection.tsx`, `SessionsSection.tsx`, `useNotificationPrefs.ts`, `NotificationsTab.tsx`, `PrivacyTab.tsx`; testes `AccountPage`, `NotificationsTab`, `PrivacyTab`, `ProfileTab` — prova: `npx vitest run src/features/account` → 114 passam (com `src/i18n`).
- T6 — arquivos: `visual/casos.ts` (caso `administradores-aviso`), 4 referências novas — prova: `npm run test:visual:docker -- --update-snapshots -g "administradores-aviso"` → 4 passam, referências geradas; imagem aberta: aviso verde "Convite reenviado." no canto inferior direito, sem outra mudança na tela.
- T7 — arquivos: `e2e/professores.spec.ts`, `minha-conta.spec.ts`, `usuarios.spec.ts`, `duas-etapas.spec.ts` (o aviso agora fica fora do `main`, no canto, dentro da moldura) — prova: `npx playwright test e2e/professores.spec.ts e2e/minha-conta.spec.ts e2e/usuarios.spec.ts e2e/duas-etapas.spec.ts e2e/alunos.spec.ts e2e/matricula.spec.ts` → 26 passam (inclui os de 360 px); `vitest run` de `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `telasCanvas` e `tokens` → verdes.
- T8 — prova: `npm run lint` e `npm run typecheck` → sem erro.

Telas cobertas (para o PR, CA10): ficha do aluno (Matrícula, Responsáveis, editar dados pessoais), assistente de matrícula (só `loading`), Professores (lista, painel e janelas), Administradores, Minha conta (Perfil, Segurança com e-mail, senha, duas etapas e sessões, Notificações e Privacidade).

Testes do item: `npx vitest run` dos arquivos acima e e2e das telas → passam. Regressão: não roda aqui (AGENTS, "Quem roda o quê").
Desvios:
- A chave do aviso de edição do aluno é `students.edit.saved` (o plano dizia `students.record.edit.saved`; o bloco `edit` está em `students`).
- `account.notifications.saved` já existia ("Preferências salvas."); reaproveitada, sem chave nova. Chave nova de senha: `account.password.changed`; de privacidade: `account.privacy.downloaded` e `downloadFailed`; de sessões: `ended` e `endedAll`.
- `PrivacyTab`: a fase `failed` com `ErrorState` foi trocada por `toast.error` (CA6); `forbidden` segue como estado.
- `ChangeEmailForm`: a janela continua aberta depois do envio (como antes); só o `<p role="status">` virou `toast.success`.
- `RecordGuardians`: o desligar usa `ConfirmDialog`, que fecha mesmo na falha (`run` não relança, comportamento anterior); o erro agora é `toast.error`.
- `PermissionsFrame` (suporte de teste) ganhou o `ToastProvider`; testes que renderizam telas soltas ganharam o provedor.
Referências visuais: `frontend/visual/referencias/administradores-aviso-{1440,390}-{claro,escuro}.png` (novas). Os casos existentes das telas mexidas ficam para o CI sem `--update-snapshots`.
Capturas: `.capturas/775/administradores-aviso-1440-sistema.png` e `administradores-aviso-390-sistema.png` (pt-BR, claro); sem canvas do aviso, sem `visual:canvas`.
Comparação com o canvas: 2 min (só as capturas do caso novo)
Não é do item: duplicata pré-existente da chave `markAllShort` em `i18n/pt-BR.json` (linha ~3923).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-11-30, estado 946b2b6952f657416a9a03829344188b4d41a2ed

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | diff: `RecordEnrollment.done` mostra `toast.success` por tipo; `ModalityDialog` com `loading={busy}`; `RecordEnrollment.test.tsx` passa em `npm test` |
| CA2 | PASSOU | diff de `RecordGuardians`: `run()` com `toast.success`/`toast.error`, sem `role="status"` nem `Banner` do problema; `StudentGuardiansTab.test.tsx` passa |
| CA3 | PASSOU | `onSaved` com `toast.success("students.edit.saved")`; botão `loading`; erro de campo intocado |
| CA4 | PASSOU | `TeacherPanel`/`TeachersPage` sem `notice`; `toast` nas quatro janelas e no reenvio; `loading` nos botões; `ConfirmDialog` com `loading` |
| CA5 | PASSOU | `AdministratorsPage` sem `notice`; `done`/`resend` com `toast`; botões com `loading` |
| CA6 | PASSOU | diff de `ProfileTab`, `ChangeEmailForm`, `ChangePasswordForm`, `TwoFactorSection`, `SessionsSection`, `useNotificationPrefs`, `PrivacyTab`; testes de `account` passam |
| CA7 | PASSOU | banners permanentes e `ConfirmEmailPage` fora do diff; `StepStudent` só ganha `loading` |
| CA8 | NÃO CONFERIDO | `shell.test.ts` e afins passam em `npm test`; e2e das telas: 24 de 26 passaram na 1ª execução, falhas intermitentes em `minha-conta.spec.ts` (ver Instáveis); axe nos dois temas só nos testes unitários existentes |
| CA9 | PASSOU (visual no CI do PR) | caso `administradores-aviso` em `visual/casos.ts`, 4 referências; capturas 1440 e 390 abertas: aviso verde "Convite reenviado." no canto, nada mais mudou; sem canvas do aviso |
| CA10 | PASSOU | lista de telas cobertas na Construção |

Comandos:
- `npm run lint && npm run typecheck && npm run build` (frontend): verdes.
- `npm test` (frontend): 283 arquivos passam, 1 falha (3210 de 3211 testes): `src/features/charges/OneOffChargeDialog.test.tsx` linha 58. Reexecutado sozinho: falha de novo (determinístico, 1 de 13).
- `npx playwright test` dos 6 specs de Pessoas: 24 passam, 2 falham em `minha-conta.spec.ts`; reexecução do arquivo 3 vezes: 5/5 passam, 4 de 5 passam (1 falha), 5/5 passam.
- Visual: no CI do PR (AGENTS.md). Backend: não tocado.

Instáveis:
- `e2e/minha-conta.spec.ts` ("as quatro abas dentro da moldura, F5 e 360 px" e "Perfil: salva nome e telefone..."): falhou em 3 execuções de 5 (`expect(locator).toBeVisible()` / `element(s) not found`, 5000 ms), passou nas outras. Não se provou se é da base ou do aviso (o texto agora é procurado no `toast-live`); a construção deve conferir se o aviso some antes de a espera acabar.

Achados:
- obrigatório, código, `frontend/src/features/students/ModalityPickers.tsx` (`ModalityDialog`: `loading={busy} disabled={!canSubmit}`) e `frontend/src/features/charges/OneOffChargeDialog.test.tsx:58` — esperado: regressão do front verde; o item muda `ModalityDialog`, que também serve a `OneOffChargeDialog`, `AdvanceChargesDialog`, `GrantBenefitDialog`, `ProofDialogs`, `PortalRequestDialog`, `RequestModalityDialog`, `DeactivateModalityDialog`, `RefuseRequestDialog` e outros (fora de Pessoas); observado: `Button loading` usa `aria-disabled`, não `disabled`, e o teste `expect(submit).toBeDisabled()` falha ("Received element is not disabled", `aria-busy="true"` `aria-disabled="true"`); evidência: `npm test` e reexecução isolada do arquivo; corrigir: ajustar o teste para `aria-busy`/`aria-disabled` (ou `toHaveAttribute`), e rodar os testes dos demais usuários de `ModalityDialog` (charges, benefits, payment-proofs, portal, modalities, portal-requests) para conferir que não há outro caso; o `Plano técnico` não listou `ModalityDialog` como compartilhado com outras telas (só o `ChangeClassDialog`), registrar a lista no arquivo.
- sugestão, código, `frontend/src/features/teachers/TeachersPage.tsx` — o `onSaved` com indentação fora do padrão do arquivo (formatação).

### Correção da rodada 1
- Achado obrigatório (`OneOffChargeDialog.test.tsx:58`, `Button loading` usa `aria-disabled`, não `disabled`) — arquivos: `frontend/src/features/charges/OneOffChargeDialog.test.tsx` (agora confere `aria-busy="true"` durante a chamada). `ModalityDialog` é compartilhado fora de Pessoas por: `benefits/GrantBenefitDialog`, `charges/AdvanceChargesDialog`, `charges/OneOffChargeDialog`, `modalities/DeactivateModalityDialog`, `modalities/RequestModalityDialog`, `payment-proofs/ProofDialogs`, `portal/PortalRequestDialog`, `portal-requests/RefuseRequestDialog` e as quatro trocas de matrícula — prova: `npx vitest run src/features/{charges,benefits,payment-proofs,portal,modalities,portal-requests,students}` → 70 arquivos, 708 testes passam.
- Sugestão atendida: indentação do `onSaved` em `teachers/TeachersPage.tsx` — prova: `npx vitest run src/features/teachers` → 64 passam; `npm run lint` e `npm run typecheck` sem erro.
- Instável `e2e/minha-conta.spec.ts`: sem mudança de código (os avisos são procurados por texto, o aviso dura 5 s e o clique que o provoca já espera a janela fechar); `npx playwright test e2e/minha-conta.spec.ts` 4 vezes seguidas → 5/5 passam em todas (20 de 20). Não reproduzido localmente; o CI do PR vale como prova.

### Rodada 2 — OK — 2026-11-30, estado 95f31bca67c82438486835d5c9d774ac82fcffc3

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA7, CA10 | PASSOU | mantido da rodada 1; o diff desde a rodada 1 só toca `OneOffChargeDialog.test.tsx` e `TeachersPage.tsx` (formatação) |
| CA8 | PASSOU | `npm test` inclui `shell`, `noInternalAnchors`, `routePattern`; e2e dos 6 specs de Pessoas: 26 passam (inclui 360 px e `minha-conta.spec.ts`); axe pelos testes unitários existentes |
| CA9 | PASSOU (visual no CI do PR) | mantido da rodada 1 |

Comandos:
- `npm run lint && npm run typecheck && npm run build`: verdes.
- `npm test`: 284 arquivos, 3211 testes passam (o achado da rodada 1, `OneOffChargeDialog.test.tsx`, corrigido).
- `npx playwright test` dos 6 specs de Pessoas: 26 passam.

Instáveis: `e2e/minha-conta.spec.ts` não falhou nesta rodada (26/26); a ocorrência da rodada 1 não se repetiu. O CI do PR vale como prova (AGENTS.md, autonomia 2).

Achados: nenhum.

## Entrega

- **O que muda:** os avisos de sucesso e de erro de Pessoas (ficha do aluno, matrícula, responsáveis, Professores, Administradores e Minha conta) saem do `main` e vão para o `toast` da #774, no canto da moldura. Banners permanentes e `ConfirmEmailPage` ficam como estavam. `ConfirmDialog` e `ModalityDialog` ganham `loading`.
- **Verificação:** rodada 2 `OK` (estado `95f31bca`). `lint`, `typecheck`, `build`, `npm test` (3211 testes) e e2e dos 6 specs de Pessoas (26) passam.
- **Decisões:** chave do aviso de edição do aluno `students.edit.saved`; `account.notifications.saved` reaproveitada; `PrivacyTab` falha vira `toast.error`. `ModalityDialog` é compartilhado com outras telas; os testes delas passam (ver rodada 1 e correção).
- **Limitações:** a comparação visual dos casos da tela (incluindo o caso novo `administradores-aviso`) e a suíte inteira ficam para o job `visual` do CI. `e2e/minha-conta.spec.ts` falhou numa execução da rodada 1 e não se repetiu; o CI do PR vale como prova.
- **Regressão:** não rodada na entrega (AGENTS, "Quem roda o quê"); a `dev` não avançou desde a verificação. A regressão completa vai para o CI do PR.

### Correção da entrega (1) — causa: ambiente
- CI do PR #807 (run 46505309022, head `5864e7b8`): `visual (2/2)` falhou em 1 caso (`ficha-aluno-historico 390 escuro`, 1156 px), que passou local nos 4 tamanhos e passou no rerun (instável, tentativa 1 de 2, sem referência regerada). O job `frontend` foi **cancelado pelo `timeout-minutes: 10`** em duas execuções (10m14s e 10m14s): a cobertura (`test:cov`) imprimiu o relatório completo e o job estourou o tempo depois dela. Nas últimas entregas o job levou 7m12s (#774) e 7m47s (#804); o item acrescenta testes e as execuções do CI variam.
- Desvio registrado: `frontend` em `.github/workflows/ci.yml` passa de `timeout-minutes: 10` para `15` (como os jobs `visual` e `e2e`), para a regressão voltar a fechar. Uma linha; sem mudança de produto. Se o tempo continuar crescendo, abrir issue técnica para medir o `test:cov`.
