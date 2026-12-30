# 817 — Converter em variantes os usos de classe de cor e espaçamento em componente base

Origem: issue #817 (da #785, RNF-60). Branch: `item/817-variantes-componente-base`, a partir da `origin/dev`. Sem migração, sem back-end.
Tempos: especificar não medido · construir 28 · verificar não medido · entregar pela coordenação

## 1. Objetivo

Esvaziar `EXCECOES` em `frontend/src/test/baseComponentClasses.excecoes.ts`: cada uma das 26 entradas vira variante ou propriedade do componente base, ou layout no pai, sem mudar o visual de nenhuma tela.

Fora do escopo: mudar visual; os usos que o teste não enxerga (limite D5 dele), como `ClassPanel.tsx` (`ml-auto`) e `PortalTrainings.tsx` (`mt-3`), que ficam só registrados.

## 2. Requisitos

- R1: nenhuma classe de cor ou espaçamento passada a componente base fora da pasta dele, sem contornar o teste com `cn()`, variável ou seletor no pai.
- R2: nenhuma tela muda de visual.
- R3: peça ou variante nova aparece na vitrine, nos dois temas, e no guia de design.

## 3. Critérios de aceite

- CA1 (R1): `EXCECOES` vazia e `src/test/baseComponentClasses.test.ts` verde.
- CA2 (R2): os casos visuais das telas tocadas passam sem `--update-snapshots`; só `vitrine` e `vitrine-avisos` podem ter referência regerada.
- CA3 (R2): as quatro trocas sem prova visual têm teste de unidade que passa por elas.
- CA4 (R3): `Vitrine.test.tsx` verde (axe nos dois temas) e variantes com teste próprio.

## 4. Plano técnico

- **Só no pai** (wrapper `flex` em peça inline, `div` em peça de bloco, ou `div` de dentro no `Card`): `Pagination` (classes redundantes apagadas), `SessionsSection`, `AgeRangeDialog`, `RecessDialog` (um contêiner recuado em volta da lista, só quando há turma), `NotificationPanel`, `CoordinationCard`, `TransferCoordinationDialog`, `ModalityConfirmations` (dois), `PortalCardPage` (faixa sem conexão), `PortalChargeCard`, `PortalReceiptsCard`, `StudentEditPage` (`Field` + `Select` no lugar do `label` manual), `StudentSimpleList` (dois), `TeacherPanel`, `UnitModalitiesSection` (dois).
- **Componentes base:** `Button` `ghostMuted`; `Input` `muted` e `action`; `Textarea` `embedded`; `Card`/`Section` `padding`; `SegmentedChoice` `variant="soft"`; `FileField` soma a `className` ao alinhamento padrão.
- **Usos das variantes:** `BodyEditor`, `TermsTab`, `InvitePage`, `PasswordFields`, `ModalitiesTab`, `PixProofDialog`, `PortalAgendaPage`, `PortalRequestsPage` e o "Voltar" de `PortalCardPage` (fora da lista, mesma troca: o teste não via o `cn()`).

## 5. Telas que este item pode mudar

Casos do teste visual em que aparece algum trecho tocado. Nenhum deve mudar, salvo `vitrine` e `vitrine-avisos` (peças novas na vitrine):

`alunos`, `cobrancas`, `comunicados-novo`, `comunicados-novo-celular`, `comunicados-editar`, `convite`, `convite-conta-existente`, `convite-duas-etapas`, `entrar`, `login-travado`, `cadastro`, `redefinir-senha`, `configuracoes-modalidades`, `configuracoes-modalidades-administrador`, `modalidades-aviso`, `notificacoes`, `configuracoes-organizacao`, `configuracoes-transferir-coordenacao`, `portal-confirmar-modalidade`, `portal-pix-chave`, `portal-financeiro`, `portal-agenda`, `portal-celular-abas`, `portal-aluno`, `portal-reduzido`, `portal-pedidos`, `portal-carteirinha`, `portal-carteirinha-filhos`, `aluno-editar`, `agenda-painel`, `agenda-painel-professor`, `configuracoes-termos`, `configuracoes-unidade-modalidades`, `configuracoes-unidade-modalidades-recusa`, `configuracoes-faixa-editar` (novo), `recesso-algumas-turmas` (novo), `conta-aluno-sessoes` (novo), `vitrine`, `vitrine-avisos`.

## 6. Tarefas

- [x] T1: três casos visuais para trechos sem cobertura, com referências geradas **antes** da conversão — cobre CA2
- [x] T2: entradas resolvidas no pai — cobre CA1
- [x] T3: variantes e propriedades, testes próprios, vitrine e guia — cobre CA4
- [x] T4: usos das variantes; lista vazia — cobre CA1
- [x] T5: referências da vitrine e conferência visual — cobre CA2

## 7. Decisões

- D1: três casos visuais novos (`configuracoes-faixa-editar`, `recesso-algumas-turmas`, `conta-aluno-sessoes`), alcançados só por passos e rota. Os trechos que pedem dado ou estado especial ficam com teste de unidade.
- D2: `muted` explícito em vez de `read-only:bg-muted` automático, que mudaria outros campos só de leitura.
- D3: `action` no `Input` em vez de mover `PasswordInput` para `components/ui` (a pasta é ignorada pelo teste).
- D4: no `SegmentedChoice` `soft` não entra `text-[13px]`: `text-sm` já tem 13 px, e a classe tiraria a altura de linha.
- D5: a caixa de `UnitModalitiesSection`, agora dentro de um `span`, não encolhe mais com nome muito longo (antes podia encolher um pouco no flex). Nenhum caso atual mostra diferença.

## 8. Construção

- CA3: as quatro trocas sem prova visual já tinham teste que passa por elas, sem teste novo: aviso da transferência (`TransferCoordinationDialog.test.tsx`, CA14), erro da confirmação de modalidade (`ModalityConfirmations.test.tsx`, "Tentar de Novo"), carteirinha sem conexão (`PortalCardPage.test.tsx`, CA6) e substituição no painel do professor (`TeacherPanel.test.tsx`, CA4).

## 9. Prova

Comandos de dentro de `frontend/`, com o resultado:

| Comando | Resultado |
| --- | --- |
| `npm run lint` · `npm run typecheck` | sem erro |
| `npx vitest run` de `baseComponentClasses`, `button`, `field`, `segmented-choice`, `file-field`, `Card`, `Vitrine`, `buttonHover`, `design-readme` e `tokens` | 10 arquivos, 127 testes, passou |
| `npx vitest related <22 telas alteradas> --run` (sem os componentes base nem `Pagination`) | 128 arquivos, 2072 testes, passou |
| `npm run test:estrutura` | 54 arquivos, 1060 testes, passou |
| `npm run build` | passou |

Numa execução intermediária do `vitest related` (depois da T2) um caso falhou por tempo, `CoordinatorHomePage.test.tsx` "CA9: carregando enquanto a rota demora" (1 de 2002); sozinho o arquivo passou (38 de 38) e na execução final também.

Visual no Docker, pela fila, cada caso em 1440 e 390 px, claro e escuro:

- **Antes da conversão** (`--update-snapshots`): `configuracoes-faixa-editar`, `recesso-algumas-turmas` e `conta-aluno-sessoes`, 12 imagens novas.
- **Depois**, com `--update-snapshots` só na vitrine: `vitrine` (4 imagens mudaram, peças novas) e `vitrine-avisos` (mudaram as 2 de 1440, pelo botão `ghostMuted` no topo; as de 390 não mudaram).
- **Conferência sem `--update-snapshots`**, depois de tudo, 156 de 156 imagens sem diferença (76 + 80):

| Caso | Resultado |
| --- | --- |
| `alunos` | passou |
| `cobrancas` | passou |
| `comunicados-novo` | passou |
| `comunicados-novo-celular` | passou |
| `comunicados-editar` | passou |
| `convite` | passou |
| `convite-conta-existente` | passou |
| `convite-duas-etapas` | passou |
| `entrar` | passou |
| `login-travado` | passou |
| `cadastro` | passou |
| `redefinir-senha` | passou |
| `configuracoes-modalidades` | passou |
| `configuracoes-modalidades-administrador` | passou |
| `modalidades-aviso` | passou |
| `notificacoes` | passou |
| `configuracoes-organizacao` | passou |
| `configuracoes-transferir-coordenacao` | passou |
| `configuracoes-termos` | passou |
| `portal-confirmar-modalidade` | passou |
| `portal-pix-chave` | passou |
| `portal-financeiro` | passou |
| `portal-agenda` | passou |
| `portal-celular-abas` | passou |
| `portal-aluno` | passou |
| `portal-reduzido` | passou |
| `portal-pedidos` | passou |
| `portal-carteirinha` | passou |
| `portal-carteirinha-filhos` | passou |
| `aluno-editar` | passou |
| `agenda-painel` | passou |
| `agenda-painel-professor` | passou |
| `configuracoes-unidade-modalidades` | passou |
| `configuracoes-unidade-modalidades-recusa` | passou |
| `configuracoes-faixa-editar` | passou |
| `recesso-algumas-turmas` | passou |
| `conta-aluno-sessoes` | passou |
| `vitrine` | passou |
| `vitrine-avisos` | passou |

Não rodados (ficam para o CI): a suíte visual inteira, `e2e`, `npm test`/`test:cov` e o back-end (não muda). A imagem do Playwright baixada para o visual foi removida ao fim.
