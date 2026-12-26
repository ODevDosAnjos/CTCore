# 778 — 645e · Avisos em Configurações, acesso e portal (fecha a #645)

Origem: issue #778 (Sprint 10.5), parte e da #645 (`specs/itens/645-movimento-e-retorno.md`, D1); RNF-44 em `docs/especificacao/00-visao-geral.md`; decisão 33 de `docs/auditoria/decisoes-canvas.md`; padrão de rotas e telas (RNF-56). Base: `Toast` da #774 (`frontend/src/components/ui/toast.tsx`) e o padrão da #775, #776 e #777 (`specs/itens/777-avisos-em-financeiro-e-pedidos.md`). Branch: `item/778-avisos-em-configuracoes-acesso-e-portal`.
Tempos: especificar 3 min · construir 41 min (3 rodadas) · verificar 46 min (regressão 40 min) (3 rodadas) · entregar 5 min

## 1. Objetivo

Em Configurações (organização, unidades, termos, textos, faixas etárias, dados e segurança), nas telas de acesso e nas do portal, toda ação com efeito mostra o `Toast` (sucesso ou erro) no lugar da mensagem solta na tela, e o botão que grava mostra o indicador e fica desabilitado enquanto trabalha (RNF-44). Último item da #645: o PR fecha também a #645 e reúne a lista de telas cobertas das cinco partes.

Fora do escopo: Pessoas (#775), Operação (#776), Financeiro e pedidos (#777); API, contrato e MSW; texto de erro de campo; estados permanentes (`Banner` de leitura, de aviso e de bloqueio).

Já coberto por itens anteriores e que só se confere: Minha conta (`account/*`: perfil, e-mail, senha, sessões, duas etapas, privacidade, notificações), Administradores (`users/AdministratorsPage.tsx` e seus três diálogos) e Modalidades/Graduação (#776).

## 2. Requisitos

- **R1.** Em cada ação com efeito que termina bem, a tela mostra `toast.success` com o texto da ação (D1), e a mensagem solta de sucesso (`Banner` ok, `<p role="status">`) deixa de existir onde o aviso a substitui. Ações: salvar organização, trocar ou tirar a logo, transferir a coordenação, salvar unidade, mudar o nome curto, desativar unidade, criar unidade, marcar ou desmarcar modalidade da unidade (falha, ver R2), publicar termo, salvar e restaurar texto, salvar e apagar faixa etária, ligar e desligar duas etapas obrigatórias, e no portal: enviar comprovante, salvar contato, trocar ou tirar foto, preferência de comunicados, conceder ou revogar uso de imagem, aceitar termo, confirmar modalidade, enviar pedido (D3).
- **R2.** Falha de ação sem janela aberta para mostrar o erro mostra `toast.error` (D1): logo, apagar faixa, duas etapas fora da janela, foto, preferência de comunicados, uso de imagem, confirmar modalidade, marcar modalidade da unidade sem bloqueio específico.
- **R3.** Erro de campo, erro de formulário dentro de janela que segue aberta e o aviso de conflito de edição (`EditConflictDialog`) continuam onde estão. O bloqueio `BlockedNotice` das modalidades em uso continua (é estado com dados).
- **R4.** O botão que grava, publica, envia, confirma, desativa ou transfere usa `Button loading` (indicador, desabilitado, `aria-busy`) enquanto a chamada está em andamento, nas telas de Configurações, de acesso (login, recuperar senha, convite, duas etapas, reautenticação) e do portal. As outras condições ficam em `disabled`.
- **R5.** Resultado que traz dados ou instrução continua na tela (D2): "Comprovante enviado" como estado da janela do portal sai da janela só se ela fechar sozinha; o `Banner` de "Enviamos o link" em Recuperar senha, o resumo de convite em Nova unidade e o convite que falhou (`Created`) ficam.
- **R6.** Quatro estados, 360 px, axe nos dois temas, textos pt-BR e padrão de rotas e telas (RNF-56) nas telas mexidas.
- **R7.** O PR lista as telas cobertas desta parte e, juntando as seções "Construção" das #775, #776, #777 e desta, as das cinco partes da #645.

## 3. Critérios de aceite

- **CA1** (R1, R2, R4). Organização: salvar mostra `toast.success("Dados salvos.")`, o `Banner` de resultado sai, botão com `loading`; falha ao salvar mostra erro de campo e `toast.error`; conflito 409 abre a janela de conflito sem aviso. Trocar e tirar logo mostram `toast.success`; falha mostra `toast.error`; erro de tipo ou tamanho do arquivo (antes de enviar) vira `toast.error` com o texto de hoje.
- **CA2** (R1, R4). Transferir coordenação: ao concluir, `toast.success("Coordenação transferida.")` e o `Banner` da página sai; botão com `loading`; erro da janela fica nela.
- **CA3** (R1, R2, R4). Unidade: salvar mostra `toast.success`; falha mostra `toast.error` e o erro de campo fica; nome curto salvo mostra `toast.success` ao fechar; desativar unidade mostra `toast.success("Unidade desativada...")` e o `Banner` de `UnitsPage` sai; criar unidade mostra `toast.success` ao voltar à lista (o `Banner` por `state.created` sai); marcar ou desmarcar modalidade mostra `toast.error` na falha sem bloqueio e mantém o `BlockedNotice` na recusa com turmas; botões com `loading`.
- **CA4** (R1, R2, R4). Faixas etárias: salvar e apagar mostram `toast.success`; falha de apagar mostra `toast.error`; botões do diálogo com `loading`; erro de campo fica.
- **CA5** (R1, R4). Termos: publicar mostra `toast.success`; falha continua em `Banner` acima do formulário (o formulário segue aberto, D1); botão com `loading`.
- **CA6** (R1, R4). Textos: salvar e "voltar ao texto da plataforma" mostram `toast.success`; o `<p role="status">` sai; erros de campo e `Banner` de falha ficam; botão com `loading`.
- **CA7** (R1, R2). Dados e segurança: ligar e desligar mostram `toast.success`; falha com a janela de confirmação aberta continua no `Banner` da janela; falha sem janela (desligar) mostra `toast.error`; botão da janela com `loading`.
- **CA8** (R1, R2, R4). Portal: enviar comprovante mostra `toast.success` e a janela fecha (D4); salvar contato, trocar e tirar foto, preferência de comunicados, uso de imagem (conceder, revogar), aceitar termo, confirmar modalidade e enviar pedido mostram `toast.success`; as falhas fora de janela mostram `toast.error` e os `<p role="alert">` soltos que elas usavam saem; erro de campo e erro dentro de janela aberta ficam; botões com `loading`.
- **CA9** (R4). Login, recuperar senha, convite, duas etapas (entrada e configuração) e reautenticação: botão de envio com `loading`; textos e erros iguais aos de hoje.
- **CA10** (R3, R5). Os testes existentes de erro de campo, conflito de edição, `BlockedNotice`, `Banner` de limite e de leitura passam sem mudar a expectativa.
- **CA11** (R6). Axe sem violação nos dois temas nas telas mexidas; sem rolagem horizontal a 360 px; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes; e2e das telas abrindo dentro da moldura.
- **CA12** (R6). Os casos do teste visual das telas mexidas passam sem regerar referência (o aviso só aparece depois da ação); um caso novo mostra o aviso aberto em Configurações e outro no portal (D5).
- **CA13** (R7). A descrição do PR traz a lista de telas cobertas das cinco partes (seção Construção, com as quatro partes anteriores resumidas).

## 4. Plano técnico

Só front-end (`frontend/src`); API, OpenAPI e MSW não mudam. Arquivos abaixo vistos no repositório. `useToast()` de `@/components/ui/toast` (lança fora de `ToastProvider`; `ManagementShell`, `PortalShell` e `AuthShell` já o montam, e `test/PermissionsFrame.tsx` também).

**Padrão (D1, o mesmo das três partes anteriores).** Sucesso: `toast.success` no caminho de sucesso, dentro do componente que faz a chamada (a janela ou o formulário), antes de `onDone()`/`onClose()`. Falha sem janela: `toast.error` no `catch`. `disabled={busy}` do botão que grava vira `loading={busy}` (as outras condições ficam em `disabled`; o rótulo "Salvando..." sai quando o indicador basta e a chave sem uso sai do i18n).

- **Organização** (`features/organization`)
  - `OrganizationSettingsPage.tsx`: em `OrganizationForm.submit`, `setNotice({kind:"ok"})` vira `toast.success(t("organization.saved"))`; no `catch`, `toast.error(t("organization.saveError"))` (erro de campo continua em `errors`); botão Salvar `loading={busy}`; `NoticeText`, o estado `notice` de `OrganizationForm` e o de `GeneralTab` saem; `onTransferred` de `GeneralTab` vira `toast.success(t("organization.transfer.done"))`.
  - `BrandCard.tsx`: `notice` sai; sucesso e falha de logo e erro de tipo ou tamanho viram `toast.success` e `toast.error`; o `Banner` sai. `LogoCropDialog` não muda (o erro fica na janela).
  - `TransferCoordinationDialog.tsx`: botão com `loading={sending}`; `CoordinationCard.tsx` não muda.
- **Unidades** (`features/units`)
  - `UnitSettingsPage.tsx`: `notice` sai; `toast.success(t("unitSettings.saved"))` e `toast.error(t("unitSettings.saveError"))` em `submit`; o `<p role>` do rodapé sai; Salvar `loading={busy}`.
  - `ShortNameDialog.tsx`: `toast.success` (chave nova `units.dialog.done`) antes de `close()`; botão `loading`.
  - `UnitsPage.tsx`: o `Banner` de `notice` e o de `created` saem; o `onDone` da desativação chama `toast.success(t("units.deactivate.done"))`. A chamada mora em `DeactivateUnitDialog.tsx` (D1, janela compartilhada): `toast.success` antes de `onDone()`, botão `loading={phase === "sending"}`; `UnitsPage` perde o estado `notice`.
  - `NewUnitPage.tsx`: em `finished`, antes de `navigate`, `toast.success(t("units.new.created", { name }))`; `state.created` e o `Banner` de `UnitsPage` saem; botão de concluir `loading={busy}`. O `<p role="status">` do resumo do convite e o `Created` ficam (R5).
  - `UnitModalitiesSection.tsx`: falha sem turmas bloqueando passa de `Banner` para `toast.error(t("unitModalities.changeError", { name }))`; sucesso mostra `toast.success` (chave nova `unitModalities.saved`); `BlockedNotice` fica.
- **Faixas etárias** (`features/age-ranges`): `AgeRangesTab.tsx` troca `message`/`Banner` por `toast.success` (`ageRanges.saved`, `ageRanges.deleted`) e `toast.error` (`ageRanges.deleteError`); `AgeRangeDialog.tsx`: botões Salvar e Apagar `loading`.
- **Termos** (`features/terms`): `TermsTab.tsx`: `toast.success(t("terms.published"))`; os erros continuam em `Banner` (R3); `message` passa a guardar só o erro; Publicar `loading={busy}`.
- **Textos** (`features/texts`): `TextsTab.tsx`: `toast.success` em salvar e restaurar; `<p role="status">` sai; Salvar `loading={busy}`.
- **Dados e segurança** (`features/data-security`): `DataSecurityPage.tsx`: `toast.success(t("dataSecurity.twoFactor.saved.on|off"))`; falha com a janela fechada `toast.error`, com a janela aberta segue no `Banner` da janela; os `Banner` ok saem.
- **Acesso** (`features/auth`): só `loading={sending}` em `ReauthDialog`, `TwoFactorSetupDialog` (2 botões), `ForgotPasswordPage`, `InvitePage`, `LoginPage`, `TwoFactorStep`. `account/*` e `users/*` já têm aviso e `loading` (conferência por teste).
- **Portal** (`features/portal`, `portal-requests` não muda)
  - `PixProofDialog.tsx`: depois de `sendProof`, `toast.success(t("pixProof.done"))`, `onSent?.()` e fechar (D4); o estado `sent` e o `<p role="status">` saem; Enviar `loading={busy}`.
  - `PortalContactDialog.tsx`: `toast.success` (chave nova `portalInfo.personal.saved`) antes de `onSaved()`; botão `loading`.
  - `PortalPersonalData.tsx` (`PortalPhoto`): `notice` e `<p role="alert">` saem; `toast.success` (chaves novas `portalInfo.personal.photoUpdated` e `photoRemoved`) e `toast.error` (`photoFailed`, `photoTypeError`, `photoSizeError`).
  - `PortalSettings.tsx` (`PortalPreferences`, `PortalTermsAccepted`): `failed` e os `<p role="alert">` saem; `toast.success` (chaves novas `portalInfo.preferences.saved`, `portalInfo.terms.granted`, `portalInfo.terms.revoked`) e `toast.error` (`failed`).
  - `PortalTermPage.tsx`: `toast.success` (chave nova `portalTerm.accepted`) depois de `onAccept`; a falha `portalTerm.errors.generic` continua no `<p role="alert">` do formulário (a tela segue aberta com o erro de formulário); Aceitar `loading={busy}`.
  - `ModalityConfirmations.tsx`: `toast.success` (chave nova `portalConfirm.done`) e `toast.error` (`portalConfirm.error`); o `<p role="alert">` e `failed` saem; Confirmar `loading` com estado `busy` novo.
  - `PortalRequestsPage.tsx` (portal): o `onDone` de `PortalRequestDialog` chama `toast.success` (chave nova `portalOwn.done`) antes de recarregar; ou, melhor, dentro do `onDone` do próprio `PortalRequestDialog.tsx` (D3).
  - `PortalOpenCharges.tsx` (`role="status"` do resumo da seleção), `PortalShell.tsx` (`role="status"` do modo reduzido) e `PortalCardPage.tsx` não mudam: são estado, não resultado de ação.
- **Textos.** `i18n/pt-BR.json`: chaves novas acima; chaves sem uso saem (`organization.saving`, `unitSettings.saving`, `units.dialog.saving`, `ageRanges.dialog.saving`, `portalTerm.saving`, `organization.transfer.sending` e as que o `loading` dispensar; a construção confere cada uma com `grep` antes de apagar).
- **Testes.** `useToast` lança fora do provedor: todo teste que renderiza essas telas ou janelas sem a moldura ganha `ToastProvider` (ou `PermissionsFrame`). Testes a mexer: `OrganizationSettingsPage`, `TransferCoordinationDialog`, `BrandCard` (se houver), `UnitSettingsPage`, `UnitsPage`, `NewUnitPage`, `DeactivateUnitDialog`, `ShortNameDialog`, `UnitModalitiesSection`, `AgeRangesTab`, `TermsTab`, `TextsTab`, `DataSecurityPage`, `PixProofDialog`, `PortalFinancePage`, `PortalInfoPage`, `PortalTermPage`, `ModalityConfirmations`, `PortalRequestsPage` e os de `auth/`. Teste que lê o texto em `role="status"` ou em `Banner` passa a ler `toast-live`; o aviso some em 5 s: `findByText`, sem relógio. Casos novos: falha de preferência de comunicados e de logo mostram `role="alert"` do aviso; falha de publicar termo continua em `Banner`.
- **E2E.** `e2e/organizacao.spec.ts` (linhas 30 e 136), `e2e/minha-conta.spec.ts` (89, só confere), `e2e/portal-finance.spec.ts` (55, "Comprovante enviado" deixa de ficar na janela) e os de unidades (`unidades.spec.ts`, `nova-unidade.spec.ts`, `configuracao-unidade.spec.ts`), `faixas-etarias.spec.ts`, `duas-etapas.spec.ts` e `portal-minhas-informacoes.spec.ts` que lerem texto de resultado passam a ler o aviso, fora do `main`.
- **Teste visual.** `visual/casos.ts`: dois casos novos com o aviso aberto (D5) e as referências só deles; os casos existentes das telas mexidas (`configuracoes-*`, `portal-*`, `login*`, `recuperar*`) rodam sem `--update-snapshots` na verificação e no CI.
- **Reuso.** `useToast`, `Button loading`, chaves pt-BR existentes. Dependência nova: nenhuma.
- **Segurança, isolamento e auditoria.** Não se aplica: sem rota nem dado novo; permissões continuam no servidor. O aviso é texto fixo, sem senha, token nem dado de cartão (o aviso de reautenticação e de duas etapas não repete código nem senha).
- **Riscos.** (1) Testes sem `ToastProvider` quebram; (2) o aviso some em 5 s; (3) aviso de erro (`role="alert"`) não pode duplicar o erro de campo da mesma falha; (4) em Nova unidade o aviso precisa sobreviver à navegação para a lista (o `ToastProvider` fica na moldura, como em #777 D6); (5) `PixProofDialog` fecha sozinha: o foco volta ao botão que a abriu e o aviso tem de ser anunciado (o `toast-live` já faz); (6) `PortalTermPage` e `RequirePortalTerm` bloqueiam o portal até aceitar: o aviso tem de aparecer depois do redirecionamento ao Início; (7) `login`/`recuperar` rodam fora de `ManagementShell`/`PortalShell`, só `AuthShell` tem o provedor.

**Contagem (só medida, D6):** cerca de 25 arquivos de código, 20 a 30 de testes, 1 de i18n, até 8 e2e e `casos.ts`.

## 5. Tarefas

### Etapa 1: Organização, termos, textos, faixas e segurança

- [x] T1: `OrganizationSettingsPage`, `BrandCard`, `TransferCoordinationDialog` com `Toast` e `loading`; chaves; testes com `ToastProvider` — cobre CA1, CA2, CA10 — prova: `cd frontend && npx vitest run src/features/organization`.
- [x] T2: `AgeRangesTab`, `AgeRangeDialog`, `TermsTab`, `TextsTab`, `DataSecurityPage` com `Toast` e `loading`; testes — cobre CA4, CA5, CA6, CA7, CA10 — prova: `npx vitest run src/features/age-ranges src/features/terms src/features/texts src/features/data-security`.

### Etapa 2: Unidades

- [x] T3: `UnitSettingsPage`, `ShortNameDialog`, `UnitsPage`, `DeactivateUnitDialog`, `NewUnitPage`, `UnitModalitiesSection` com `Toast` e `loading`; testes — cobre CA3, CA10 — prova: `npx vitest run src/features/units`.

### Etapa 3: Acesso e portal

- [x] T4: `loading` nos botões de `auth/*` (Login, Forgot, Invite, TwoFactorStep, Reauth, TwoFactorSetup); conferência dos avisos de `account/*` e `users/*` pelos testes existentes — cobre CA9 — prova: `npx vitest run src/features/auth src/features/account src/features/users`.
- [x] T5: Portal: `PixProofDialog`, `PortalContactDialog`, `PortalPersonalData`, `PortalSettings`, `PortalTermPage`, `ModalityConfirmations`, `PortalRequestDialog` com `Toast` e `loading`; chaves; testes — cobre CA8, CA10 — prova: `npx vitest run src/features/portal`.

### Etapa 4: Fechamento

- [x] T6: dois casos visuais novos (D5), referências só deles e capturas conforme o padrão da #777 — cobre CA12 — prova: `npm run test:visual:docker -- --update-snapshots -g "<casos novos>"`.
- [x] T7: e2e que leem texto de resultado passam a ler o aviso; padrão de rotas e telas e axe — cobre CA11 — prova: `npm run e2e -- e2e/organizacao.spec.ts e2e/portal-finance.spec.ts e2e/unidades.spec.ts e2e/nova-unidade.spec.ts` e `npx vitest run shell noInternalAnchors routePattern telasCanvas tokens baseComponentClasses`.
- [x] T8: `lint`, `typecheck`; lista de telas cobertas das cinco partes anotada para o PR (resume 775, 776, 777 e esta) — cobre CA13 — prova: `npm run lint && npm run typecheck`.

## 6. Decisões

- **D1** (muda o comportamento: onde a pessoa vê o resultado). Sucesso e falha sem janela viram `Toast`; erro de campo, erro de formulário dentro de janela aberta, `Banner` de falha de formulário que segue aberto (Termos, Textos, `PortalTermPage`) e conflito de edição ficam onde estão. Mesmo padrão das #775 a #777. Alternativa descartada: todo erro como `Toast`, que afasta o erro do campo.
- **D2.** Resultado com dados ou instrução fica na tela: o `Banner` de "Enviamos o link" (Recuperar senha), o resumo e o convite com falha de Nova unidade, os `Banner` de leitura, de limite e de aviso, e o `BlockedNotice` das modalidades.
- **D3.** O aviso mora no componente que faz a chamada (a janela ou o formulário), e não no pai, como na #777 D3: cobre todo lugar onde a janela abre. "Enviar pedido" do portal avisa no `onDone` de `PortalRequestDialog`, não em `PortalRequestsPage`.
- **D4** (muda o comportamento). Em `PixProofDialog` o estado "Comprovante enviado" dentro da janela é trocado por aviso e fechamento da janela: a janela só existe para enviar e a confirmação é um resultado simples. Alternativa: manter a janela com o texto e o botão Fechar (a #777 manteve o recibo por trazer número e download; aqui não há dado). Se o dono preferir manter, só `PixProofDialog` e seu teste voltam.
- **D5.** Dois casos visuais novos: `configuracoes-organizacao-aviso` (salvar a organização depois de editar o nome, no MSW) e `portal-informacoes-aviso` (preferência de comunicados ou foto, o que o MSW permitir). A construção escolhe e registra; sem canvas do aviso.
- **D6.** A contagem de arquivos é só medida; o item segue em quatro etapas, cada uma com `lint`, `typecheck` e os testes do item verdes e um commit no branch.
- **D7.** "Telas de acesso" lê-se como login, recuperar senha, convite, duas etapas, reautenticação, Minha conta e Administradores. As três últimas já avisam; as demais só ganham `loading`, porque não têm resultado de sucesso solto.
- **D8.** O `role="status"` de `PortalOpenCharges` (`role="status"` do resumo da seleção) não é resultado de ação e fica.
- Suposição: os 5 s do aviso (D2 da #774) valem aqui; se forem outros, muda só `TOAST_MS`.

## Construção

- T1 — arquivos: `organization/OrganizationSettingsPage.tsx` (aviso no salvar, na falha e na transferência; `NoticeText` e os estados `notice` saem; Salvar `loading`), `BrandCard.tsx` (logo e erro de tipo ou tamanho em `toast`; o `Banner` sai), `TransferCoordinationDialog.tsx` (`loading`), `BrandCard.test.tsx` (`ToastProvider` e caso novo: falha ao remover a logo mostra `role="alert"`) — prova: `npx vitest run src/features/organization` → 71 passaram.
- T2 — arquivos: `age-ranges/AgeRangesTab.tsx`, `AgeRangeDialog.tsx`, `terms/TermsTab.tsx` (sucesso em `toast`; falha continua em `Banner`), `texts/TextsTab.tsx`, `data-security/DataSecurityPage.tsx` (desligar sem janela: `toast.error`; ligar com janela: erro na janela) — prova: `npx vitest run src/features/age-ranges src/features/terms src/features/texts src/features/data-security` → 53 passaram (os testes renderizam o `App`, que já tem o provedor).
- T3 — arquivos: `units/UnitSettingsPage.tsx`, `ShortNameDialog.tsx`, `UnitsPage.tsx` (os `Banner` de `notice` e de `created` saem), `DeactivateUnitDialog.tsx`, `NewUnitPage.tsx` (aviso antes de navegar; `state.created` sai), `UnitModalitiesSection.tsx` (o `Banner` de falha vira `toast.error`; `BlockedNotice` fica); testes `UnitModalitiesSection.test.tsx` (`ToastProvider`) e `UnitSettingsPage.test.tsx` (lê "Salvo" no aviso) — prova: `npx vitest run src/features/units` → 151 passaram.
- T4 — arquivos: `auth/ReauthDialog.tsx`, `TwoFactorSetupDialog.tsx`, `ForgotPasswordPage.tsx`, `InvitePage.tsx`, `LoginPage.tsx`, `TwoFactorStep.tsx` (`loading`; rótulos "Entrando..." e afins mantidos, CA9); os testes de Login, Convite e Esqueci a senha leem `aria-busy` no lugar de `disabled` — prova: `npx vitest run src/features/auth src/features/account src/features/users` → verde (155 em `auth`; `account` e `users` sem mudança).
- T5 — arquivos: `portal/PixProofDialog.tsx` (D4: aviso, `onSent` e fecha), `PortalContactDialog.tsx`, `PortalPersonalData.tsx`, `PortalSettings.tsx`, `PortalTermPage.tsx`, `ModalityConfirmations.tsx` (estado `busy` novo), `PortalRequestDialog.tsx` (aviso no `onDone`); `App.tsx` e `components/ui/toast.tsx` (ver Desvios); testes `PixProofDialog`, `ModalityConfirmations`, `PortalHomePage`, `PortalFinancePage`, `PortalInfoPage` (caso novo: falha da preferência de comunicados mostra `role="alert"`); i18n (chaves novas `units.dialog.done`, `unitModalities.saved`, `portalInfo.contact.saved`, `portalInfo.personal.photoUpdated` e `photoRemoved`, `portalInfo.preferences.saved`, `portalInfo.terms.granted` e `revoked`, `portalTerm.accepted`, `portalConfirm.done`, `portalOwn.done`; saem `organization.saving`, `organization.transfer.sending`, `unitSettings.saving`, `ageRanges.dialog.saving`, `portalTerm.saving`, `portalInfo.contact.saving` e `units.dialog.saving`, todas sem uso conferido por `grep`) — prova: `npx vitest run src/features/portal` → 237 passaram.
- T6 — arquivos: `visual/casos.ts` (dois casos novos, ver Desvios) e 8 PNG em `visual/referencias` — prova: `npm run test:visual:docker -- --update-snapshots -g "configuracoes-faixas-aviso|portal-informacoes-aviso" --workers=2` → 8 passaram; imagens conferidas (os avisos "Faixa etária salva" e "Preferência salva." abertos).
- T7 — arquivos: `e2e/portal-finance.spec.ts` (o aviso aparece na página e a janela fecha), `test/baseComponentClasses.excecoes.ts` (sai a exceção do `Banner` de `UnitModalitiesSection`, que deixou de existir) — prova: `npm run e2e -- organizacao portal-finance unidades nova-unidade configuracao-unidade faixas-etarias duas-etapas portal-minhas-informacoes minha-conta` → 23 passaram (todas as `@critical` desses specs, dentro da moldura); `npx vitest run shell noInternalAnchors routePattern telasCanvas tokens baseComponentClasses toast` → 16 arquivos verdes.
- T8 — prova: `npm run lint && npm run typecheck` → sem erro.

Testes do item: `npx vitest run` (suíte inteira do front, por mexer em `App.tsx` e no provedor) → 284 arquivos, 3231 testes passaram; `npm run lint` e `npm run typecheck` limpos. Back-end: não se aplica (só front-end). Não rodei `build`, `test:cov`, a suíte visual inteira nem os casos visuais existentes das telas mexidas (são da verificação e do CI, AGENTS "Quem roda o quê").
Desvios:
- **Provedor do aviso no termo do portal (risco 6).** `/portal/termo` fica fora de `PortalShell` e `AuthShell`, então `useToast` lançava erro ali, e o aviso se perderia no redirecionamento ao Início. `App.tsx` ganhou a rota-layout `ToastLayout` (um `ToastProvider` acima do termo e das molduras), e `ToastProvider` passou a só repassar os filhos quando já há um provedor acima (um só `toast-live` por árvore). Sem rota nova e sem mudança no mapa de rotas.
- **Casos visuais (D5).** `configuracoes-organizacao-aviso` não serviu: com a organização do canvas do MSW, salvar devolve 409 e abre a janela de conflito. Troquei por `configuracoes-faixas-aviso` (Configurações, "Nova faixa etária" → "Faixa etária salva"); o do portal é `portal-informacoes-aviso` (preferência de comunicados desligada). Textos (somente leitura no MSW) e Unidade (o salvar da unidade do canvas dá erro) também foram tentados e descartados.
- **Rótulos de envio mantidos nas telas de acesso (CA9).** "Entrando...", "Enviando..." e afins ficam junto do `loading`, porque o CA9 pede textos iguais; só os testes que liam `disabled` passaram a ler `aria-busy` (o botão com `loading` usa `aria-disabled`).
- Sem mudança em `PortalOpenCharges`, `PortalShell`, `PortalCardPage`, `account/*` e `users/*` (já cobertos; os testes existentes passam).
Referências visuais: só novas (nenhuma existente regerada), em `frontend/visual/referencias/`: `configuracoes-faixas-aviso-{1440,390}-{claro,escuro}.png` e `portal-informacoes-aviso-{1440,390}-{claro,escuro}.png`.
Contagem de arquivos (só medida): cerca de 28 de código, 14 de teste, 1 de i18n, 1 e2e, `casos.ts` e 8 imagens.
Telas cobertas (para o PR, CA13), as cinco partes da #645: **#775 Pessoas** (ficha do aluno: Matrícula, Responsáveis, dados pessoais; assistente de matrícula só com `loading`; Professores; Administradores; Minha conta: Perfil, Segurança, Notificações e Privacidade). **#776 Operação** (agenda: aula avulsa e painel da aula; turmas; dias sem aula; comunicados; modalidades; planos; benefícios). **#777 Financeiro e pedidos** (Cobranças e painel, Em atraso, prévia de geração, cobrança avulsa, registrar pagamento, conferência de comprovantes, pedidos do portal; ficha do aluno pela janela compartilhada). **#778 Configurações, acesso e portal** (Organização: dados, logo, transferir coordenação; Unidades: lista, desativar, nova unidade, nome curto, configuração da unidade, modalidades da unidade; Faixas etárias; Termos; Textos; Dados e segurança: duas etapas; acesso: login, recuperar senha, convite, duas etapas e reautenticação só com `loading`; portal: enviar comprovante Pix, contato, foto, preferência de comunicados, uso de imagem, aceitar termo, confirmar modalidade e enviar pedido).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-01, estado 53df08cec14fda23821554ca2c86123b900c1b1e

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA11 | PASSOU | diff lido: toasts e `loading` conforme o plano; `npm test` 284 arquivos / 3231 testes verdes; e2e dos 9 specs 25 passaram (dentro da moldura); lint, typecheck e build verdes |
| CA12 | NÃO PASSOU | visual das telas do item: 232 passaram, 4 falharam (`portal-termo-filhos` 1440/390 claro/escuro); os 8 casos novos passaram |
| CA13 | PASSOU | "Telas cobertas" das cinco partes na Construção |

Comandos: `npm run lint` ok; `npm run typecheck` ok; `npm run build` ok; `npm test` 3231 passaram; `npm run e2e -- organizacao portal-finance unidades nova-unidade configuracao-unidade faixas-etarias duas-etapas portal-minhas-informacoes minha-conta` 25 passaram; `npm run test:visual:docker -- -g "configuracoes|portal|login|recuperar" --workers=2` 232 passaram, 4 falharam.
Instáveis: nenhum.
Achados:
- obrigatório, código, `frontend/visual/casos.ts` caso `portal-termo-filhos` (passos "Aceitar e continuar") com `PortalTermPage.tsx` `toast.success(t("portalTerm.accepted"))` — esperado: caso existente passa sem regerar referência (CA12); observado: o print agora mostra o aviso "Termo aceito." sobre a tela (diff de ~5775 px no 1440 claro; imagem de diferença conferida no 390 claro), então as 4 referências divergem; evidência: log do visual, `test-results/telas.visual.ts-portal-termo-filhos-*`; corrigir: o aviso só pode aparecer depois da ação sem entrar no print (fazer o caso esperar o aviso sumir ou não capturá-lo), ou, se o dono aceitar o aviso no print, regerar só essas 4 referências registrando a exceção; não regerar sem decidir.
- sugestão, código, `PortalTermPage.tsx` — `setBusy(false)` só no erro (já era assim); sem impacto aqui.

### Correção da rodada 1
- `portal-termo-filhos` (aviso "Termo aceito." entrava no print das 4 referências) — causa: `produto` (aviso novo nas telas do item; o print não pode depender de um aviso de 5 s) — arquivos: `frontend/visual/telas.visual.ts` (antes do print, o `toast-live` e o `role="alert"` do aviso ficam escondidos, exceto nos casos cujo nome contém "aviso", onde o aviso é o assunto; sem regerar nenhuma referência) — prova: `npm run test:visual:docker -- -g "portal-termo|vitrine|configuracoes-faixas-aviso|portal-informacoes-aviso|administradores-aviso|modalidades-aviso|pedidos-aviso" --workers=2` → 37 passaram (as referências commitadas de `portal-termo-filhos` conferem sem regerar); `npm run lint` e `npm run typecheck` limpos.
- Sugestão (`setBusy(false)` só no erro): opcional, sem impacto, não feita.

### Rodada 2 — OK — 2026-12-01, estado a25922b43401467eb30b30cbcf758300e0c58240

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA11, CA13 | PASSOU | mantido da rodada 1; mudança desde então só em `visual/telas.visual.ts` (esconde o aviso antes do print, exceto casos "aviso"); lint, typecheck, build, `npm test` (284 arquivos, 3231 testes) e e2e dos 9 specs (25) verdes de novo |
| CA12 | PASSOU | `test:visual:docker -- -g "configuracoes\|portal\|login\|recuperar" --workers=2` 236 passaram, sem `--update-snapshots`; `portal-termo-filhos` confere com a referência commitada |

Comandos: `npm run lint && npm run typecheck && npm run build` ok; `npm test` 3231 passaram; `npm run e2e -- organizacao portal-finance unidades nova-unidade configuracao-unidade faixas-etarias duas-etapas portal-minhas-informacoes minha-conta` 25 passaram; visual 236 passaram.
Instáveis: nenhum.
Achados: nenhum obrigatório. Sugestão (1): o seletor `[role="alert"]:has(> [data-tone])` em `telas.visual.ts` esconde só o contêiner de avisos de erro; ok.

## Entrega

Muda: o aviso de sucesso e de erro das telas de Configurações (organização, termos, textos, faixas etárias, segurança de dados), Unidades (nova, configurações, desativação, modalidades), Acesso (login, convite, recuperar senha, 2FA, reautenticação, marca, coordenação de transferência) e do portal (contato, dados pessoais, preferências, termo, confirmação de modalidade, comprovante Pix, solicitações) passa para `Toast` (#774). Botões de envio ganham `loading`. Dado ou instrução continua na tela: erro de campo, bloqueio (`BlockedNotice`), conflito de edição, link enviado, resumo de convite e convite que falhou (R3 e R5).

Verificação: rodada 3 OK (estado `2f64205b`), após a correção do CI `e2e` em `comprovantes.spec.ts` (aviso cobrindo o "Depois" a 360 px). `npm run lint`, `typecheck`, `build` e `npm test` (284 arquivos, 3231 testes) verdes; e2e dos 9 specs (26 passaram, 1 instável); visual `-g "configuracoes|portal|login|recuperar"` 236 passaram sem `--update-snapshots` (rodada 2; a rodada 3 não mudou `src` nem o visual).

Decisões: D4 (`PixProofDialog`): o "Comprovante enviado" dentro da janela vira aviso e a janela fecha. Desvios e casos visuais estão na seção Construção.

Referências visuais: só novas (8 PNG de `configuracoes-faixas-aviso` e `portal-informacoes-aviso`); nenhuma existente foi regerada.

Limitações: `build`, `test:cov` e a suíte visual inteira ficam para o CI, como manda "Quem roda o quê".

### Correção da entrega
- CI `e2e` falhou em `comprovantes.spec.ts` (gestão recusa e confirma comprovantes, claro e escuro, a 360 px) — causa: `produto` (aviso novo "Termo aceito." fica embaixo e cobre o botão "Depois" da janela de modalidade nova; o `dismissNewModality` engolia o timeout e a janela ficava aberta, escondendo o botão "Trocar organização ou área") — arquivos: `frontend/e2e/comprovantes.spec.ts` (`dismissNewModality` fecha o aviso antes de clicar) — prova: `npm run e2e -- comprovantes` → 2 passaram; `npm run lint` limpo. Local passava antes (tempo do aviso); o CI pegou o que o local não pegou: o aviso cobrindo o botão a 360 px.

### Rodada 3 — OK — 2026-12-01, estado 2f64205b72d7be999887d07b6105374f25b9b0c3

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA11, CA13 | PASSOU | mantido da rodada 2; mudança desde então só em `e2e/comprovantes.spec.ts` (`dismissNewModality` fecha o aviso antes de clicar em "Depois"); lint, typecheck, build e `npm test` (284 arquivos, 3231 testes) verdes |
| CA12 | PASSOU | mantido da rodada 2: nenhuma mudança em `src`, `visual/casos.ts` nem `telas.visual.ts` desde ela |
| Correção da entrega (CI `e2e` em `comprovantes`) | PASSOU | `npm run e2e -- comprovantes ...` com os 9 specs do item: 26 passaram, 1 falhou (instável, abaixo); `comprovantes` passou nos dois temas a 360 px |

Comandos: `npm run lint && npm run typecheck && npm run build` ok; `npm test` 3231 passaram; `npm run e2e -- comprovantes organizacao portal-finance unidades nova-unidade configuracao-unidade faixas-etarias duas-etapas portal-minhas-informacoes minha-conta` 26 passaram, 1 falhou; `npm run e2e -- portal-minhas-informacoes` 3 execuções, 6 passaram em cada.
Instáveis: `portal-minhas-informacoes.spec.ts:75` (portal reduzido abre a aba só com dados...), falhou 1 de 4 execuções (na bateria de 10 specs); passou 3 de 3 sozinho e nas rodadas 1 e 2.
Achados: nenhum obrigatório. Sugestão (1): o `.catch(() => {})` de `dismissNewModality` ainda engole falha; aceitável como está.
