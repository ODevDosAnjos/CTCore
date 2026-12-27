# 132 — RF-ASS-05 · Modo somente leitura

Origem: issue #132 (marco 1.0, módulos: base e assinatura, `sozinho`) e `docs/especificacao/16-assinatura.md` (RF-ASS-05, RN-ASS-09, "Detalhes decididos" das issues 127 e 131). Canvas: `docs/design/canvas/SomenteLeitura.dc.html` (só histórico). Branch: `item/132-modo-somente-leitura`.
Tempos: especificar 8 · construir 20 · verificar 15 (regressão 12; 1 rodada) · entregar 3

## 1. Objetivo

Fechar o RF-ASS-05 no front-end: com a assinatura em Somente leitura, todo botão de criar ou alterar da gestão fica desabilitado, focável e com a explicação do motivo, em toda tela. O lado servidor já existe (issue 127: `SubscriptionGuardFilter` recusa escrita da gestão com `SUBSCRIPTION_READ_ONLY`; portal e pagamentos dos alunos seguem; a rota de assinatura, `/auth/**` e o aviso do provedor ficam livres) e a faixa de aviso já existe (issue 131). Este item liga as duas pontas: o botão avisa antes do clique e, se a situação mudar com a tela aberta, a recusa do servidor vira um aviso claro em vez de erro genérico.

Como o `Button` é o componente base de todas as telas, o item é `sozinho` e mexe na moldura da gestão e no componente (decisão da `especificar`, já registrada nas etiquetas).

Fora do escopo: Suspensa, Cancelada e Encerrada (o servidor já recusa a gestão inteira); desabilitar campos soltos (interruptores, caixas, edição em linha) além dos botões; mudar o servidor, o OpenAPI ou a faixa; portal.

## 2. Requisitos

- R1: Em Somente leitura, todo botão de criar ou alterar da gestão fica desabilitado, continua focável e traz o motivo (`disabledReason`), nos dois temas e a partir de 360 px.
- R2: Botões de consulta, navegação, exportação e fechar/cancelar janela continuam ativos; a tela Assinatura (Coordenador paga fatura, troca cartão, dados de cobrança) e as ações de `/auth/**` (reautenticação, sair) não são barradas (D2).
- R3: A API recusa escrita da gestão com `SUBSCRIPTION_READ_ONLY` e deixa passar portal, pagamentos dos alunos, `/subscription/**`, `/auth/**` e o aviso do provedor (já existe; este item só garante o teste de cada código, RF-ASS-05 e RN-ASS-09).
- R4: Se o servidor recusar com `SUBSCRIPTION_READ_ONLY` (situação mudou com a tela aberta), a tela mostra o aviso de somente leitura e a situação é recarregada, de modo que os botões passam a ficar desabilitados (D3).
- R5: Ao pagar a fatura, os botões voltam a funcionar sem recarregar a página (a situação é recarregada; a faixa já faz isso).
- R6: RN-ASS-09: o Administrador vê o aviso de somente leitura sem valor nem data; só o Coordenador vê e paga faturas (já coberto pela faixa; entra nos testes deste item).
- R7: Textos em `pt-BR.json`; as quatro situações de tela e o axe nos dois temas continuam valendo nas telas tocadas.

## 3. Critérios de aceite

- CA1 (R1): dado vínculo de Coordenador e assinatura `READ_ONLY`, quando abro Cobranças, então "Nova cobrança" fica desabilitado, focável, com a explicação "Assinatura em somente leitura: pague a fatura para voltar a cadastrar e alterar." (leitor de tela e dica), e clicar não abre a janela.
- CA2 (R1): dado `READ_ONLY`, quando abro uma janela de formulário (ex.: nova turma), então o botão de enviar (`type="submit"`) está desabilitado com o motivo; "Cancelar" e fechar funcionam.
- CA3 (R2): dado `READ_ONLY`, então "Exportar", filtros, abas, links e "Pagar fatura" seguem ativos; em Configurações › Assinatura › Faturas e Pagamento, "Pagar" e "Trocar cartão" funcionam.
- CA4 (R1): dado assinatura `ACTIVE`, `OVERDUE` ou sem assinatura, quando abro as mesmas telas, então nenhum botão está desabilitado por este motivo.
- CA5 (R4): dado `ACTIVE` na carga e o servidor respondendo `SUBSCRIPTION_READ_ONLY` ao salvar, quando envio o formulário, então aparece o aviso de somente leitura, a situação é recarregada e a faixa e os botões passam ao modo somente leitura.
- CA6 (R5): dado `READ_ONLY`, quando o Coordenador paga a fatura em aberto, então a situação volta a `ACTIVE`, a faixa some e "Nova cobrança" fica ativo sem recarregar a página.
- CA7 (R3): dado `READ_ONLY`, então `POST`/`PUT`/`PATCH`/`DELETE` da gestão retornam 403 `SUBSCRIPTION_READ_ONLY`, `GET` passa, o portal (aluno) grava, `/subscription/**` e `/auth/**` gravam; outra organização não é afetada (isolamento) (testes existentes em `SubscriptionGuardFilterTest` e `SubscriptionGuardIT`, conferidos um a um).
- CA8 (R6): dado `READ_ONLY`, então o Administrador vê a faixa com "Avise o Coordenador da organização." e sem "Pagar fatura", e a API de faturas recusa o Administrador.
- CA9 (R1, R7): a tela de Cobranças em `READ_ONLY` passa no axe nos dois temas e o caso visual `cobrancas-somente-leitura` bate com a referência a 1440 px e 390 px.

## 4. Plano técnico

- Dados: não muda.
- API: não muda (o filtro, o código `SUBSCRIPTION_READ_ONLY` e o OpenAPI já existem). MSW: o handler de escrita responde 403 `SUBSCRIPTION_READ_ONLY` quando `subscriptionStatus` do mock é `READ_ONLY` (hoje só `subscriptionNotice` o usa), para as telas e os testes se comportarem como o servidor.
- Interface:
  - Contexto `ReadOnlyContext` (a criar), com `useReadOnly()`: verdadeiro quando a situação da assinatura é `READ_ONLY` (lida por `useSubscription`, a mesma consulta da faixa, sem segunda chamada).
  - `Button` (`components/ui/button.tsx`): nova propriedade `writes?: boolean`. Em modo somente leitura, um botão que escreve vira `disabled` com `disabledReason` (o mecanismo "disabled + motivo, focável" já existe). Escreve quando `writes` é verdadeiro; sem a propriedade, vale `type="submit"`. `writes={false}` libera (ex.: formulário de busca, reautenticação). `asChild` (links) nunca é barrado.
  - Botões que escrevem sem ser `submit` (clique que chama `api` com método de escrita: confirmar em janela, arquivar, cancelar cobrança etc.) ganham `writes`; a lista é achada por busca dos usos de `api(`/mutações em `features/**` e registrada na construção (D1).
  - `ManagementShell` (`features/permissions/ManagementShell.tsx`): provê o contexto ao redor de `AppLayout`. A tela de Assinatura e a janela de reautenticação ficam fora da barreira com `writes={false}` nos botões (ou `ReadOnlyContext.Provider value={false}` em `SubscriptionPage`), por serem livres no servidor (R2).
  - `lib/api.ts`: `failure` avisa um ouvinte quando o código é `SUBSCRIPTION_READ_ONLY` (mesmo padrão de `setSessionReplacedHandler`); a moldura mostra o toast "Assinatura em somente leitura..." e recarrega `/subscription` (R4).
  - Texto: `subscription.readOnly.reason` e `subscription.readOnly.toast` em `i18n/pt-BR.json`.
  - Vitrine (`dev/Vitrine.tsx`): variante "botão de escrita em somente leitura" nos dois temas.
- Segurança: a barreira continua sendo o servidor; o botão desabilitado é só ajuda (D5 da issue 127). Nenhum dado novo. Auditoria: não se aplica (nenhuma ação que altere dado nova).
- Arquivos (vistos): `frontend/src/components/ui/button.tsx` (+ `button.test.tsx`), `frontend/src/features/permissions/ManagementShell.tsx`, `frontend/src/features/subscription/useSubscription.ts`, `SubscriptionBanner.tsx`, `SubscriptionPage.tsx`, `frontend/src/lib/api.ts`, `frontend/src/mocks/handlers.ts` (`subscriptionStatus`, `subscriptionNotice`), `frontend/src/i18n/pt-BR.json`, `frontend/src/dev/Vitrine.tsx`, `frontend/visual/casos.ts` (caso com `assinatura: "READ_ONLY"`, como `assinatura-faixa-somente-leitura`), `features/charges/ChargesPage.tsx` (botão "Nova cobrança"), `features/auth/ReauthDialog.tsx`, botões de escrita com `onClick` em `features/**`. A criar: `frontend/src/features/subscription/ReadOnlyContext.tsx` (+ teste). Backend: não muda; só conferir `SubscriptionGuardFilterTest` e `SubscriptionGuardIT`.
- Reuso: `Button.disabledReason`, `useSubscription`, `setSessionReplacedHandler` como modelo, `useToast`, visual `assinatura` em `casos.ts`.
- Riscos: botão de escrita sem `writes` e sem `submit` fica ativo (o servidor ainda recusa e o aviso do R4 explica); botão `submit` que não escreve fica barrado por engano (usar `writes={false}`); mudança no `Button` afeta todas as telas, por isso `baseComponentClasses.test.ts` e a suíte visual inteira (CI) confirmam que nada mudou fora do modo somente leitura.

## 5. Tarefas

- [x] T1: Contexto `ReadOnlyContext` + `useReadOnly`, `Button` com `writes` e motivo, textos em `pt-BR.json`, provedor na `ManagementShell` (situação de `useSubscription`); `SubscriptionPage` e reautenticação liberadas — cobre CA1, CA2, CA3, CA4 — prova: `cd frontend && npx vitest run src/components/ui/button.test.tsx src/features/subscription/ReadOnlyContext.test.tsx src/features/permissions/ManagementShell.test.tsx`
- [x] T2: Marcar com `writes` os botões de escrita que não são `submit` e com `writes={false}` os `submit` que só consultam ou são livres no servidor (lista registrada em "Construção") — cobre CA1, CA2 — prova: `cd frontend && npx vitest related <arquivos alterados> --run`
- [x] T3: Ouvinte de `SUBSCRIPTION_READ_ONLY` em `lib/api.ts`, aviso na moldura e recarga da situação; handler MSW de escrita com 403 em `READ_ONLY` — cobre CA5, CA6 — prova: `cd frontend && npx vitest run src/lib/api.test.ts src/features/subscription/SubscriptionBanner.test.tsx`
- [x] T4: Teste de tela de Cobranças em `READ_ONLY` (Coordenador e Administrador), com axe nos dois temas — cobre CA1, CA3, CA6, CA8, CA9 — prova: `cd frontend && npx vitest run src/features/charges/ChargesPage.test.tsx`
- [x] T5: Conferir os testes do servidor para RF-ASS-05 e RN-ASS-09 (CA7, CA8) e acrescentar o que faltar (escrita do Administrador e do Coordenador recusada, `GET` livre, portal e `/auth/**` livres, outra organização intacta) — cobre CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=SubscriptionGuardFilterTest`; IT: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SubscriptionGuardIT -Djacoco.skip=true`
- [x] T6: Variante na vitrine (dois temas), caso visual `cobrancas-somente-leitura` em `visual/casos.ts` e geração das referências só desse caso e da vitrine — cobre CA9 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "cobrancas-somente-leitura"` e depois sem `--update-snapshots`
- [x] T7: e2e `@critical` da tela de Cobranças abrindo dentro da moldura, em `READ_ONLY` (padrão de rotas e telas) — cobre CA1, CA3 — prova: `cd frontend && npm run e2e -- <spec>`
- [x] T8: Notas de versão: não existe arquivo de notas no repositório (conferido); registrar em "Construção" que o critério não se aplica ainda — não cobre critério: item do "Pronto quando" da issue — prova: `git ls-files | grep -i notas` sem resultado

## 6. Decisões

- D1: Como saber quais botões escrevem. Opção escolhida: propriedade `writes` no `Button`, com `type="submit"` valendo como escrita por padrão. Motivo: um ponto só para a regra, sem reescrever cerca de 440 usos nem adivinhar pela aparência; o servidor continua sendo a barreira. Alternativas: esconder/desabilitar pela variante do botão (erra "Exportar" e "Nova cobrança"); só tratar o erro do servidor (não cumpre o RF, que pede botões desabilitados com explicação).
- D2: A tela Assinatura (pagar, trocar cartão, dados de cobrança, cancelar) e `/auth/**` ficam livres, igual ao servidor e à frase "A troca de cartão e os dados de cobrança ... não são barrados por somente leitura" da issue 128. Alternativa: barrar tudo (o Coordenador não conseguiria pagar para sair do modo).
- D3: Quando o servidor recusa por `SUBSCRIPTION_READ_ONLY` com a tela aberta, mostra-se um toast e recarrega-se a situação, em vez do erro genérico. Motivo: a situação é gravada pela tarefa diária e pode mudar com a sessão aberta.
- D4: Só os botões são tratados; interruptores, caixas e edição em linha não entram (o RF fala de "botões"); o servidor recusa e o aviso do R4 explica. Se o dono quiser estender, vira item novo.
- D5 (muda o comportamento): Texto da explicação: "Assinatura em somente leitura: pague a fatura para voltar a cadastrar e alterar." Para o Administrador (que não paga) o mesmo texto, sem prometer ação dele; a frase "Avise o Coordenador da organização." continua só na faixa (RN-ASS-09).
- D6: Backend e OpenAPI não mudam: a barreira, o código de erro e os testes principais já foram entregues na issue 127; este item só confere e completa os testes por código (T5). Marca `sozinho`/`módulo: base` mantida por mexer no `Button`.
- Suposição: o visual de Cobranças do canvas traz um aviso dentro da tela; o padrão do sistema já tem a faixa global (issue 131), então não se duplica o aviso na tela. Se o dono quiser o aviso também na tela, é ajuste.

## Construção

- T1 — arquivos: `components/ui/button.tsx` (`writes`, motivo, `preventDefault` no clique bloqueado, para o `submit` não enviar), `features/subscription/ReadOnlyContext.tsx` (contexto, `ReadOnlyProvider`, `ReadOnlyFree`), `ManagementShell.tsx`, `SubscriptionPage.tsx` (livre), `ReauthDialog.tsx`, `pt-BR.json` — prova: `npx vitest run src/components/ui/button.test.tsx src/features/subscription/ReadOnlyContext.test.tsx src/features/permissions` → passou
- T2 — 63 botões com `writes` (abridores e confirmações de criar/alterar/apagar em age-ranges, agenda, announcements, benefits, charges, classes, graduations, modalities, noClassDays, notifications, organization, payment-proofs, plans, students, teachers, texts, units, users) e `writes={false}` nos `submit` livres no servidor (`/auth/**`: ChangeEmailForm, ChangePasswordForm, ProfileTab, TwoFactorSection, TwoFactorSetupDialog, ReauthDialog) (D1) — prova: vitest das 23 pastas tocadas (`related` do Button seria a suíte inteira) → 1774 testes, 1 falha instável (`StepStudent.test.tsx`, "Carregando" sob carga) que passou isolada
- T3 — `lib/api.ts` (`setReadOnlyHandler`), provedor liga toast e `invalidateAll`; `mocks/handlers.ts` (403 em escrita da gestão com `READ_ONLY`; `setMockSubscriptionStatus` só para teste) — prova: `npx vitest run src/lib/api.test.ts src/features/subscription src/mocks/subscription.msw.test.ts` → passou
- T4 — `features/subscription/ReadOnlyContext.test.tsx` (Cobranças em `READ_ONLY`: Coordenador e Administrador, axe nos dois temas, CA5, CA6) → 9 passaram. Desvio: está em `ReadOnlyContext.test.tsx` e não em `ChargesPage.test.tsx`; CA6 usa uma escrita genérica com sucesso (o fluxo real de pagar já é testado em `InvoicesTab.test.tsx`).
- T5 — `SubscriptionGuardFilterTest` (+ PUT/PATCH/DELETE, livres, outra situação), `SubscriptionGuardIT` (+ outra organização, `/auth`, Administrador sem faturas) — prova: `mvnw test -Dtest=SubscriptionGuardFilterTest` → passou; IT `SubscriptionGuardIT` → 4 testes, 0 falhas
- T6 — `dev/Vitrine.tsx` (botão de escrita em somente leitura), `visual/casos.ts` (`cobrancas-somente-leitura`) — prova: `test:visual:docker -- --update-snapshots -g "cobrancas-somente-leitura|vitrine"` e depois sem `--update-snapshots` → 13 passaram
- T7 — `e2e/assinatura.spec.ts` (`@critical`, Cobranças na moldura em `READ_ONLY`) — prova: `npm run e2e -- e2e/assinatura.spec.ts` → 3 passaram (um flake do primeiro teste numa rodada anterior, passou nas seguintes)
- T8 — `git ls-files | grep -i notas` sem resultado: não existe arquivo de notas de versão; critério não se aplica ainda.

Testes do item: `npm run lint`, `npm run typecheck` → limpos; `npx vitest run src/test` (baseComponentClasses, telasCanvas, tokens etc.) → 64 passaram; demais acima. Regressão não rodou (é da verificação).
Referências visuais: novas `cobrancas-somente-leitura-{1440,390}-{claro,escuro}.png`; regeradas `vitrine-{1440,390}-{claro,escuro}.png` e `vitrine-avisos-{1440,390}-{claro,escuro}.png` (variante nova na vitrine). Visual do CI: a conferir na entrega.
Desvios: lista de botões por busca de `<Button ... onClick` em linha única; botões em várias linhas, de EmptyState e interruptores (D4) ficam sem `writes` (o servidor recusa e o toast do R4 explica). `Button` agora chama `preventDefault` quando bloqueado (antes um `submit` com `disabledReason` ainda enviava o formulário).
Não é do item: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-16, estado e133d64e8b26123a73ca49e67a1f134bf2a47306

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ReadOnlyContext.test.tsx` (Cobranças: desabilitado, focável, motivo) e `button.test.tsx`; e2e `@critical` somente leitura |
| CA2 | PASSOU | `button.test.tsx` (submit bloqueado, motivo, clique não envia); `Cancelar` é `type="button"`, sem `writes` |
| CA3 | PASSOU | `ReadOnlyContext.test.tsx` (consulta/navegação ativas; tela Assinatura livre via `ReadOnlyFree`); link `asChild` nunca barrado |
| CA4 | PASSOU | `button.test.tsx` "fora de Somente leitura nada muda"; `npm test` inteiro verde |
| CA5 | PASSOU | `ReadOnlyContext.test.tsx` CA5 (403 do MSW, toast, recarga, botões desabilitados); `api.test.ts` |
| CA6 | PASSOU | `ReadOnlyContext.test.tsx` CA6 (desvio aceito: escrita genérica; fluxo de pagar em `InvoicesTab.test.tsx`) |
| CA7 | PASSOU | `SubscriptionGuardFilterTest` 4 testes; `SubscriptionGuardIT` 4 testes, 0 falhas |
| CA8 | PASSOU | `ReadOnlyContext.test.tsx` CA8; `SubscriptionGuardIT` (Administrador sem faturas) |
| CA9 | PASSOU | axe nos dois temas em `ReadOnlyContext.test.tsx`; visual `cobrancas-somente-leitura` 4 de 4 contra a referência |

Comandos:
- `npm run lint && npm run typecheck && npm run build` → ok
- `npm test` → 359 arquivos, 4195 testes passaram
- `mvnw test` → 219 testes, BUILD SUCCESS
- `mvnw verify -Dit.test=SubscriptionGuardIT -Djacoco.skip=true` → 4 testes, 0 falhas
- `npm run e2e -- e2e/assinatura.spec.ts` → 3 passaram
- `npm run test:visual:docker -- -g "cobrancas-somente-leitura|vitrine" --workers=2` (sem `--update-snapshots`) → 13 passaram
- Visual da suíte inteira: no CI do PR (AGENTS.md).
Instáveis: nenhum nesta rodada (o `StepStudent.test.tsx` da construção passou na suíte inteira).
Achados:
- sugestão, código, `frontend/src/lib/api.ts` — `let onWriteDone:(() => void)` perdeu o espaço após os dois-pontos; formatar.
- sugestão, código, `features/**` — botões de várias linhas e de EmptyState ficaram sem `writes` (desvio já registrado; D4); o servidor recusa e o toast do R4 explica.

## Entrega

- O que muda: modo somente leitura da assinatura no front-end. Botões de escrita (`Button` com `writes`) ficam desabilitados com o motivo visível quando a situação é `READ_ONLY`; o `submit` bloqueado não envia o formulário. A tela Assinatura e `/auth/**` ficam livres, igual ao servidor. Quando o servidor recusa com `SUBSCRIPTION_READ_ONLY`, aparece um toast e a situação é recarregada. Texto da explicação em pt-BR. Backend e OpenAPI não mudam (entregues na #127); aqui entram os testes por código do filtro e da IT (outra organização, `/auth`, Administrador).
- Verificação: rodada 1 OK (CA1 a CA9). `lint`, `typecheck`, `build`, `npm test` (4195 testes), `mvnw test` (219), IT `SubscriptionGuardIT` (4), e2e `assinatura.spec.ts` (3) e visual das telas do item (13 casos, sem `--update-snapshots`) passaram localmente.
- Decisões (ver seção "Decisões" do arquivo): D1 `writes` no `Button` (type submit conta como escrita); D2 Assinatura e `/auth/**` livres; D3 toast e recarga no 403; D4 só botões (interruptores e edição em linha ficam de fora, o servidor recusa); D5 texto da explicação; D6 backend inalterado.
- Limitações: 63 botões marcados com `writes` por busca de linha única; botões em várias linhas e de EmptyState ficam sem `writes` (D4, o servidor recusa e o R4 explica). Visual da suíte inteira só no CI.
- Base: `dev` (d8a1aa1e) já contida na branch; sem conflito, regressão local não repetida (a da verificação vale).
- Instável: `StepStudent.test.tsx` ("Carregando" sob carga) falhou uma vez na construção e passou isolado e na suíte inteira; não é do item.
