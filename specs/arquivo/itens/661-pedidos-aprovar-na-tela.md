# 661 — RF-MAT-04 · Pedidos: aprovar sem sair da tela

Origem: issue #661 (Sprint 10.5, autor `ODevDosAnjos`), `docs/especificacao/09-matricula.md` (RF-MAT-04, RN-MAT-16), `00-visao-geral.md` (RNF-47, RNF-52) e decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/661-pedidos-aprovar-na-tela`.
Tempos: especificar 3 min · construir 33 min (2 rodadas) · verificar 34 min (regressão 24; 2 rodadas) · entregar 1 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Hoje, Aprovar na lista de Pedidos marca o pedido, mostra a janela "Pedido aprovado" e o botão "Abrir o fluxo" leva a outra tela (a ficha do aluno com `?pedido=` ou a Nova matrícula). Passa a valer RF-MAT-04/RNF-52: Aprovar não pede confirmação, marca o pedido e abre **na hora, numa janela sobre a lista**, o fluxo já preenchido (troca de turma, troca de plano ou nova modalidade). Ao concluir ou desistir, a pessoa continua em Pedidos; concluir mostra o aviso do resultado e desistir não desfaz a aprovação. Para quem usa: a gestão decide vários pedidos seguidos sem perder a lista nem os filtros.

Fora do escopo: Recusar (já usa motivo de lista, RNF-47, entregue na #648; só ganha conferência no e2e); o pedido de encerramento (continua "Ver ficha": a regra pede Aprovar só nos três tipos de troca); regras e rotas do servidor (não mudam); o portal do aluno.

## 2. Requisitos

- R1 (RF-MAT-04): Aprovar não pede confirmação: chama `POST /portal-requests/{id}/approve` e abre, sem sair de `/pedidos`, a janela do fluxo do tipo do pedido, já preenchida.
- R2 (RN-MAT-16, RNF-52): troca de turma abre a janela de troca de turma com a turma pedida escolhida; troca de plano abre a de troca de plano com o plano pedido; nova modalidade abre o assistente de matrícula do aluno com unidade e modalidade pedidas, a partir da etapa Modalidades. Todas numa janela sobre a lista (D1, D2).
- R3 (RNF-52): ao concluir o fluxo, a janela fecha, a pessoa continua em Pedidos com a lista atualizada e o aviso do resultado (o mesmo texto que a ficha já mostra para cada troca; para a nova modalidade, o aviso da matrícula concluída).
- R4 (RF-MAT-04): ao desistir (fechar a janela), a pessoa continua em Pedidos; o pedido continua Aprovado e a matrícula não muda.
- R5 (RNF-52): erro ao aprovar (403, 404, 409) mostra o aviso de erro e não abre a janela; a lista recarrega.
- R6: se a linha da modalidade do pedido já não existe ativa ou editável (ex.: encerrada depois do pedido), a janela mostra o erro com "Tentar de novo" e o pedido fica Aprovado; nada quebra (D3).
- R7 (RNF-47): Recusar continua pedindo motivo de lista com "Outro" (3 a 200 caracteres); nenhum caminho de Pedidos usa texto livre de motivo.
- R8: some a janela "Pedido aprovado / Abrir o fluxo / Ficar na lista" e o preenchimento por `?pedido=` na ficha do aluno, que ninguém mais usa (D4).
- R9 (RNF-56): a lista segue como rota `/pedidos`, filtros e página no endereço; a janela não muda o endereço (D5).

## 3. Critérios de aceite

- CA1 (R1, R2): dado um pedido aberto de troca de turma, quando clico em Aprovar, então a chamada `approve` sai sem corpo, aparece "Pedido aprovado." e abre a janela "Trocar de turma" com a turma pedida escolhida, e o título "Pedidos" continua na tela.
- CA2 (R2): idem para troca de plano: abre "Trocar de plano" com o plano pedido escolhido.
- CA3 (R2): idem para nova modalidade: abre a janela do assistente já no aluno, na etapa Modalidades, com unidade e modalidade pedidas escolhidas; o botão "Voltar" da primeira etapa fica desligado.
- CA4 (R3): dado a janela de troca aberta, quando confirmo, então a janela fecha, o aviso da troca aparece, a lista recarrega (o pedido sai dos abertos) e o endereço continua `/pedidos` com os mesmos filtros.
- CA5 (R3): dado o assistente na janela, quando concluo a matrícula, então a etapa final mostra o resultado e "Voltar" ou "Concluir" fecha a janela e leva de volta à lista, sem navegar.
- CA6 (R4): dado a janela aberta, quando desisto, então a janela fecha, a lista continua e o pedido aparece em Aprovados (filtro por situação), sem mudança na matrícula.
- CA7 (R5): dado `approve` com 409, então o aviso "Este pedido já foi decidido. Atualize a lista." aparece, nenhuma janela de fluxo abre e a lista recarrega; com 403 e 404, os avisos próprios.
- CA8 (R6): dado um pedido cuja modalidade já foi encerrada, quando aprovo, então a janela mostra o estado de erro (sem travar) e a lista continua.
- CA9 (R7): Recusar abre a janela com a lista de motivos e "Outro" (texto de 3 a 200); sem motivo válido o botão fica desligado.
- CA10 (R8): a ficha do aluno aberta com `?pedido=<id>` não abre mais janela nenhuma; não existe mais o texto "Abrir o fluxo".
- CA11 (R1 a R4, a 360 px e nos dois temas): as janelas das três trocas passam no axe, sem rolagem horizontal, com os quatro estados do que carregam; o `shell.test.ts`, o `noInternalAnchors.test.ts` e o `routePattern.test.ts` seguem verdes (padrão de rotas e telas).
- CA12 (Pronto quando): e2e aprova cada um dos três tipos sem sair de Pedidos e confere o aviso e a lista depois.

## 4. Plano técnico

- Dados: não muda. API: não muda (`approve`, `GET /portal-requests/{id}`, `GET /students/{id}/enrollment` e as rotas das trocas e da matrícula já existem no contrato e no MSW). Segurança: o servidor segue como barreira (STUDENT_MANAGE, alcance de unidades); o front só encaminha para as mesmas rotas.
- Interface:
  - `PortalRequestsPage.tsx`: `approve` passa a guardar o pedido aprovado e renderizar `<ApprovedFlow request onClose onDone />`; sai o `ConfirmDialog` e a função `flowOf`.
  - `ApprovedFlow` (a criar, em `features/portal-requests/ApprovedFlow.tsx`): por `kind`, lê a matrícula do aluno com `useEnrollment` (ou o contrato da lista), acha a linha `modalityRowId` ativa e editável e renderiza `ChangeClassDialog` (com `initial` e `request`) ou `ChangePlanDialog` (com `initial`); para `NEW_MODALITY` renderiza o assistente embutido (D2). Sem linha: `ErrorState` na janela com "Tentar de novo". Move para cá a lógica de `fromRequest` de `RecordEnrollment.tsx`.
  - Assistente embutido: `EnrollmentWizardPage.tsx` (`Wizard`) ganha as props opcionais `preset` (`{ studentId, unitId, modalityId }`) e `embedded` com `onExit`. Com elas lê o preset das props e não do endereço, esconde o `PageHeader`, e troca os `navigate("/alunos")` e `navigate("/alunos/:id")` por `onExit(result?)`. Sem as props, o comportamento da rota `/alunos/nova-matricula` não muda. A janela usa o diálogo base com largura grande e tela cheia no celular (`fullOnMobile`).
  - `RecordEnrollment.tsx`: remove `usePortalRequest`, `fromRequest`, `dismissed` e o `?pedido=`; `usePortalRequest` sai de `usePortalRequests.ts` se ficar sem uso (conferir por busca antes).
  - Textos: remove `portalRequests.approvedDialog.*` de `pt-BR.json`; reaproveita os textos das trocas e do assistente; só entra texto novo se a janela de erro pedir (usar `common.*` antes).
- Arquivos (vistos no repositório): `frontend/src/features/portal-requests/PortalRequestsPage.tsx` e `.test.tsx`, `usePortalRequests.ts`, `features/students/RecordEnrollment.tsx`, `ChangeClassDialog.tsx`, `ChangePlanDialog.tsx`, `enrollment-wizard/EnrollmentWizardPage.tsx` e `.test.tsx`, `i18n/pt-BR.json`, `components/query/useListTo.ts` (`PANEL_PARAMS` inclui "pedido"; tirar só se nada mais usar), `visual/casos.ts`, `e2e/portal-pedidos.spec.ts` (apoio para montar cenário). A criar: `ApprovedFlow.tsx` (+ teste) e `e2e/pedidos-aprovar.spec.ts`. Handlers MSW de pedidos e do assistente já existem; ajustar só se faltar dado para o pedido de nova modalidade.
- Reuso: `ChangeClassDialog`, `ChangePlanDialog`, `ModalityDialog`, `RefuseRequestDialog` (inalterado), o assistente `Wizard`, `useEnrollment`, `Toast`.
- Riscos: (1) o assistente foi pensado como página: estado do rascunho (`useEnrollmentDraft`) e `useSearchParams` precisam funcionar embutidos, e a gravação do rascunho não pode rodar quando o aluno já tem modalidade ativa (já é a regra do `resumable`); sentido percebido pelo teste do assistente e pelo e2e. (2) Visual: as referências dos casos `pedidos` mudam só nas janelas de aprovação. (3) Dois níveis de janela (o assistente tem janelas próprias, ex.: comprovante) devem manter o foco; o axe do e2e pega.

## 5. Tarefas

- [x] T1: Preparar o assistente para ser embutido: props `preset`, `embedded` e `onExit` em `Wizard`, sem mudar a rota atual — cobre CA3, CA5 — prova: `cd frontend && npx vitest run src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx`
- [x] T2: Criar `ApprovedFlow` (troca de turma, troca de plano, nova modalidade, erro sem linha) e mover para ele o preenchimento que a ficha fazia — cobre CA1, CA2, CA3, CA8 — prova: `cd frontend && npx vitest run src/features/portal-requests/ApprovedFlow.test.tsx`
- [x] T3: Ligar na lista: Aprovar abre `ApprovedFlow` direto; concluir recarrega a lista com o aviso; desistir só fecha; sai o `ConfirmDialog`, `flowOf` e `approvedDialog` do pt-BR — cobre CA1, CA4, CA6, CA7 — prova: `cd frontend && npx vitest run src/features/portal-requests/PortalRequestsPage.test.tsx`
- [x] T4: Tirar o `?pedido=` da ficha (`RecordEnrollment`, `usePortalRequest`, `PANEL_PARAMS` se sem uso) e ajustar os testes da ficha — cobre CA10 — prova: `cd frontend && npx vitest run src/features/students/RecordEnrollment.test.tsx src/features/students/StudentRecordPanel.test.tsx src/components/query`
- [x] T5: Conferir Recusar com motivo de lista (teste existente ou novo na lista) — cobre CA9 — prova: `cd frontend && npx vitest run src/features/portal-requests`
- [x] T6: E2e `pedidos-aprovar.spec.ts`: aprovar cada tipo sem sair de Pedidos, desistir mantendo a aprovação, axe nos dois temas e 360 px, sem rolagem horizontal; confirmar `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` — cobre CA11, CA12 — prova: `cd frontend && npm run e2e -- e2e/pedidos-aprovar.spec.ts` e `npx vitest run src/test`
- [x] T7: Visual: atualizar os casos de Pedidos (`pedidosCanvas` em `visual/casos.ts`) para as janelas abertas pelo Aprovar (turma, plano, modalidade), nos dois temas, e regerar só essas referências — cobre CA11 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "pedidos" --workers=2`
- [x] T8: `npm run lint`, `typecheck` e os testes do item verdes — não cobre critério: fecha a construção — prova: `cd frontend && npm run lint && npm run typecheck`

Etapa única (menos de dez arquivos de código além de testes, visuais e pt-BR).

Telas que este item pode mudar: Pedidos (`/pedidos`, lista e janelas de aprovação), Nova matrícula (`/alunos/nova-matricula`, só a estrutura interna do assistente; sem mudança visual) e a aba Matrícula da ficha do aluno (some o preenchimento por `?pedido=`). Nenhuma outra.

## 6. Decisões

- D1 (muda o comportamento): Aprovar abre o fluxo direto, sem a janela de confirmação intermediária, como o RF-MAT-04 de 20/11/2026 manda ("Aprovar não pede confirmação"). Alternativa descartada: manter "Pedido aprovado / Abrir o fluxo" (era a leitura anterior).
- D2 (muda o comportamento): nova modalidade abre o próprio assistente de matrícula dentro da janela (já no aluno e na etapa Modalidades), em vez de criar uma janela nova só para esse tipo: a regra de matrícula (faixa etária, comprovante, taxa, primeira cobrança) vive no assistente e duplicá-la quebraria RN-MAT-22 e 23. Alternativa descartada: janela simples só com unidade e modalidade (perderia as regras); levar para a página (é o que se quer evitar).
- D3: pedido cuja modalidade mudou depois do pedido não é revalidado no front; a janela mostra o erro e o servidor segue como barreira. Alternativa: bloquear Aprovar antes (exigiria nova consulta por linha, sem ganho).
- D4: o `?pedido=` da ficha sai (RNF-57: o que ninguém usa não fica). Quem tinha o link antigo abre a ficha normalmente, sem janela.
- D5: a janela não grava nada no endereço: o fluxo é uma continuação imediata do clique, sem link para compartilhar; a lista (filtros, página) é a que está no endereço.
- Suposição: o pedido de encerramento não é "aprovado" (só "Ver ficha"), como hoje; se o dono quiser o encerramento também em janela sobre a lista, é item novo, pois muda RN-MAT-18.
- Suposição: `ModalityDialog` e o diálogo base já suportam empilhar uma segunda janela (comprovante dentro do assistente); se não, a construção registra e abre o assistente sem o comprovante em janela própria.

## Construção

- T1 — arquivos: `enrollment-wizard/EnrollmentWizardPage.tsx` (prop `embedded` = aluno, unidade, modalidade e `onExit`; sem `PageHeader`, sem cartão de borda, `onExit(result)` no lugar dos dois `navigate`), `enrollment-wizard/FooterBar.tsx` (`inline`: sem barra fixa no celular dentro da janela), `EnrollmentWizardPage.test.tsx` (teste novo "#661 CA3 e CA5") — prova: `npx vitest run src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx` → 33 passam
- T2 — arquivos: `portal-requests/ApprovedFlow.tsx` e `ApprovedFlow.test.tsx` (turma, plano, nova modalidade, erro sem linha, matrícula que não carrega, sem permissão) — prova: `npx vitest run src/features/portal-requests/ApprovedFlow.test.tsx` → 6 passam (o assistente é trocado por um duplo; o real é provado na T1)
- T3 — arquivos: `PortalRequestsPage.tsx` (sai `ConfirmDialog` e `flowOf`; Aprovar guarda o pedido e renderiza `ApprovedFlow`), `PortalRequestsPage.test.tsx` (CA1, CA2, CA4, CA6, CA8 e CA5/CA7 novos), `usePortalRequests.ts` (sai `usePortalRequest`, sem uso), `i18n/pt-BR.json` (sai `approvedDialog`, entra `portalRequests.enrolled`) — prova: `npx vitest run src/features/portal-requests` → 25 passam
- T4 — arquivos: `RecordEnrollment.tsx`, `StudentRecordPanel.tsx`, `components/query/useListTo.ts` (`pedido` sai de `PANEL_PARAMS`), `RecordEnrollment.test.tsx` (três testes do `?pedido=` viram um, CA10) — prova: `npx vitest run src/features/students/RecordEnrollment.test.tsx src/features/students/StudentRecordPanel.test.tsx src/components/query` → passam (junto com os demais, 169 em 17 arquivos)
- T5 — CA9 já coberto pelo teste existente "CA19: Recusar abre a janela, exige o motivo da lista (Outro, 3 caracteres)" em `PortalRequestsPage.test.tsx`; sem arquivo novo — prova: `npx vitest run src/features/portal-requests` → passa
- T6 — arquivos: `e2e/pedidos-aprovar.spec.ts` (novo: aprova turma, plano e nova modalidade sem sair de `/pedidos`, aviso, desistir, axe e sem rolagem horizontal a 360 px, claro e escuro), `e2e/portal-pedidos.spec.ts` (o fim do fluxo deixou de passar por "Abrir o fluxo") — prova: `npm run e2e -- e2e/pedidos-aprovar.spec.ts` → 2 passam; `npm run e2e -- e2e/portal-pedidos.spec.ts` → 3 passam; `npx vitest run src/test` → passa (`shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`)
- T7 — arquivos: `visual/casos.ts` (três casos `pedido-aprovar-turma|plano|modalidade`, campo `pedidosAprovar`), `visual/telas.visual.ts` (prepara o segundo plano, a oferta de Capoeira e os dois pedidos do aluno adulto) — prova: `npm run test:visual:docker -- --update-snapshots -g "pedido-aprovar" --workers=2` → 12 referências geradas, imagens conferidas
- T8 — `npm run lint` e `npm run typecheck` → sem erros

Testes do item: `npx vitest run src/test src/components/query src/features/portal-requests src/features/students/RecordEnrollment.test.tsx src/features/students/StudentRecordPanel.test.tsx src/features/students/ChangeClassDialog.test.tsx src/features/students/ChangePlanDialog.test.tsx` → 169 passam (17 arquivos); `EnrollmentWizardPage.test.tsx` → 33 passam; e2e dos dois specs acima passam. Regressão não roda na construção (AGENTS.md, "Quem roda o quê").
Desvios:
- Janela de carregamento da matrícula (turma e plano) é uma `Modal` própria que dá lugar à janela da troca quando a matrícula chega (a `ModalityDialog` exige a linha). Um troca de janela curto, sem efeito nos critérios.
- No fim do assistente embutido o botão se chama "Pronto, voltar aos alunos" (texto do `StepDone`, que não mudou); ele só fecha a janela. Se o dono quiser texto próprio na janela, é ajuste de texto à parte.
- `a seta "Voltar" da janela (fullOnMobile)` coexiste com o "Voltar" desligado do assistente; o e2e distingue pelo texto.
- Visual: o caso `pedido-aprovar-modalidade` usa Capoeira como modalidade nova (Jiu-Jitsu, Judô e Boxe o aluno fictício já tem no MSW).
- A ficha do aluno perdeu também a abertura automática da aba Matrícula com `?pedido=` (`StudentRecordPanel`), consequência de D4.
Referências visuais: `frontend/visual/referencias/pedido-aprovar-{turma,plano,modalidade}-{1440,390}-{claro,escuro}.png` (12 novas; nenhuma referência existente foi regerada). Visual do CI: a anotar na entrega.
Não é do item: nada.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-07, estado f548d86c080921fba18c1f86e816776b9094aae7

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PortalRequestsPage.test.tsx` (CA1 #661) e e2e `pedidos-aprovar.spec.ts` verdes |
| CA2 | PASSOU | teste da lista (CA2) e e2e |
| CA3 | PASSOU | `EnrollmentWizardPage.test.tsx` (#661 CA3 e CA5) e e2e (etapa 2 de 4, unidade e modalidade, Voltar desligado) |
| CA4 | PASSOU | teste da lista (CA4) e e2e (aviso "Turma trocada.", `/pedidos`) |
| CA5 | PASSOU | teste do assistente (`onExit` com resultado) e `ApprovedFlow.test.tsx`; sem navegar |
| CA6 | PASSOU | testes CA6 da lista e do `ApprovedFlow`; e2e desiste do plano |
| CA7 | PASSOU | teste "CA5/CA7": 409 com aviso, sem dialog, lista recarrega |
| CA8 | PASSOU | testes CA8 (lista e `ApprovedFlow`) |
| CA9 | PASSOU | teste existente "CA19" de Recusar, na suíte verde |
| CA10 | PASSOU | `RecordEnrollment.test.tsx` CA10; busca sem `Abrir o fluxo`, `approvedDialog`, `flowOf` ou `usePortalRequest` no front |
| CA11 | NÃO PASSOU | axe, 360 px e `src/test` (shell, noInternalAnchors, routePattern) verdes; porém o visual de `pedido-trocar-turma` reprova (achado 1) |
| CA12 | PASSOU | e2e aprova os três tipos, confere aviso e lista (light e dark) |

Comandos (de `frontend/`): `npm run lint` 0; `npm run typecheck` 0; `npm run build` 0; `npm test` 297 arquivos, 3498 testes passam; `npm run e2e -- e2e/pedidos-aprovar.spec.ts e2e/portal-pedidos.spec.ts` 5 passam; `npm run test:visual:docker -- -g "pedido" --workers=2` 56 passam, 4 falham (todos `pedido-trocar-turma`). Os 12 casos novos `pedido-aprovar-*` e `pedidos`, `pedido-recusar`, `pedidos-aviso` passam. Back-end não tocado, não rodou.
Instáveis: nenhum.
Achados:
- obrigatório, código, `frontend/visual/casos.ts` linha do caso `pedido-trocar-turma` (rota `/alunos/...701?pedido=...f0c1`, `aguardar: '[role="dialog"]'`) e `frontend/visual/referencias/pedido-trocar-turma-*.png` — esperado: com o `?pedido=` removido da ficha (R8, D4), nenhum caso visual depende dele; observado: a ficha não abre mais a janela de troca, o caso espera `[role="dialog"]` e dá timeout nos 4 (1440/390 x claro/escuro); evidência: `test:visual:docker -- -g "pedido"` → 4 failed, `Expected: visible ... element(s) not found`; o job `visual` do CI reprovaria; corrigir: remover o caso e as 4 referências órfãs (a janela de troca preenchida já é coberta por `pedido-aprovar-turma`; a troca de turma da ficha por outro caso, se houver), ou apontar o caso para o que ainda existe; a regra "referência que diverge sem mudança visual pedida" não se aplica, é caso que deixou de existir.
- sugestão, código, `PortalRequestsPage.tsx` — linha em branco sobrando depois de `{approved && <ApprovedFlow .../>}`; `useNavigate`/`Link` seguem usados (lint verde).
- sugestão, especificação — o botão final do assistente embutido se chama "Pronto, voltar aos alunos" (já registrado em Desvios); texto fora de contexto dentro de Pedidos.
Tempo: verificar 17 min (regressão 12)

### Correção da rodada 1
- achado obrigatório (caso `pedido-trocar-turma` órfão) — arquivos: `frontend/visual/casos.ts` (caso removido), 4 referências `frontend/visual/referencias/pedido-trocar-turma-*.png` apagadas (a janela preenchida é coberta por `pedido-aprovar-turma`) — prova: `npx vitest run visual/casos.test.ts src/test` → 225 passam; `npm run test:visual:docker -- -g "pedido" --workers=2` → 55 passam e 1 falhou (`pedido-aprovar-turma 390 escuro`, timeout ao abrir); repetido `-g "pedido-aprovar-turma"` → 4 passam (instável, causa: teste instável)
- sugestão (linha em branco em `PortalRequestsPage.tsx`) — removida; `npm run lint` e `npm run typecheck` sem erros
Referências visuais: nenhuma regerada; 4 removidas (`pedido-trocar-turma-{1440,390}-{claro,escuro}.png`).

### Rodada 2 — OK — 2026-12-07, estado 338f31a133926d95826ce850ee5126acbbe9bae7

Achado obrigatório da rodada 1 (caso `pedido-trocar-turma` órfão): corrigido. Caso e 4 referências removidos; nenhuma outra referência ao caso no código (só em specs, docs e `test-results`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA10, CA12 | PASSOU | mantido da rodada 1 (a mudança só tocou `casos.ts`, referências removidas e uma linha em branco; e2e rodado de novo, verde) |
| CA11 | PASSOU | axe, 360 px e `src/test` verdes; visual `-g "pedido"`: 54 passam e 2 falham na 1ª execução (`pedido-aprovar-turma 390 claro`, `pedido-aprovar-modalidade 1440 escuro`); repetido `-g "pedido-aprovar-(turma\|modalidade)"` duas vezes: 8 passam, depois 7 passam e 1 falha (`pedido-aprovar-modalidade 1440 escuro`, diferença de captura); instável, não regressão determinística |

Comandos (de `frontend/`): `npm run lint` 0; `npm run typecheck` 0; `npm run build` 0; `npm test` 297 arquivos, 3496 passam e 1 falha (`AccountPage.test.tsx`, fora do item); `npm run e2e -- e2e/pedidos-aprovar.spec.ts e2e/portal-pedidos.spec.ts` 5 passam; visual acima. Back-end não tocado, não rodou.
Instáveis:
- `AccountPage.test.tsx` "carregando, erro com Tentar de novo e sessão expirada": falhou 1 vez na suíte, passou 3 de 3 rodando o arquivo (`--maxWorkers=2`). Fora do item.
- Casos visuais novos `pedido-aprovar-turma|modalidade`: em cada execução do filtro "pedido" (rodada 1 corrigida e esta) houve 1 a 2 falhas diferentes (timeout ao abrir a janela ou diferença de captura), e todas passam ao repetir. O maestro deve registrar na issue de instabilidade aberta (a #724); o CI do PR vale como prova.
Achados: nenhum obrigatório.
- sugestão, especificação: texto final "Pronto, voltar aos alunos" no assistente embutido (mantida da rodada 1).
Tempo: verificar 17 min (regressão 12)

## Entrega

- Aprovar na lista de Pedidos marca o pedido e abre o fluxo na hora, numa janela sobre a lista (troca de turma, troca de plano ou nova modalidade), já preenchido. Concluir mostra o aviso do resultado e a pessoa fica em Pedidos; desistir não desfaz a aprovação. O assistente de matrícula roda embutido; "Abrir o fluxo" sai da busca e o `?pedido=` da ficha sai.
- Caso visual `pedido-trocar-turma` e suas 4 referências removidos (dependiam do `?pedido=` da ficha); a janela preenchida é coberta por `pedido-aprovar-turma`.
- Verificação: rodada 2 OK (estado 338f31a1). lint, typecheck e build verdes; e2e dos dois specs verdes; `npm test` com 3496 passando e 1 falha fora do item (`AccountPage.test.tsx`, passou 3 de 3 isolado).
- Instáveis: `AccountPage.test.tsx` (#851) e casos visuais `pedido-aprovar-turma|modalidade` (#856), registrados nas issues abertas.
- Limitação: o botão final do assistente embutido ("Pronto, voltar aos alunos") é texto do `StepDone`; ajuste de texto à parte, se o dono quiser.
