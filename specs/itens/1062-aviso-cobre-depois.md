# 1062 — A 360 px o aviso cobre o "Depois" da janela Nova Modalidade

Origem: issue #1062. Branch: `item/1062-aviso-cobre-depois`.
Tempos: especificar 4 · construir 11 · verificar 7 (regressão 5; 1 rodada) · entregar 3

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Quem fecha um aviso do canto continua com a janela aberta: hoje o toque no aviso conta como clique fora e fecha a janela junto, o que a 360 px tira da pessoa o "Depois" que o aviso cobria. Os dois e2e que engoliam essa falha passam a exigir a janela.

Fora do escopo: mudar posição, tempo ou visual do aviso; mudar a janela "Nova Modalidade" ou o `Modal`; outros specs.

## 2. Requisitos

- R1: tocar ou clicar num aviso (no corpo ou no botão de fechar) não fecha a janela aberta; o botão de fechar fecha só o aviso. (D1)
- R2: clicar fora da janela e fora do aviso continua fechando a janela que pode ser dispensada.
- R3: `pedidos-aprovar.spec.ts` e `portal-pedidos.spec.ts` acionam o "Depois" sem prazo próprio e sem `catch`.

## 3. Critérios de aceite

- CA1 (R1): dada uma janela (`Modal`) aberta e um aviso na tela, quando a pessoa clica em "Fechar Aviso", então o aviso some, a janela continua aberta e o `onOpenChange` dela não é chamado.
- CA2 (R1): dada a mesma situação, quando a pessoa clica no texto do aviso, então aviso e janela continuam.
- CA3 (R2): dada a janela aberta, quando a pessoa clica no fundo escurecido, então a janela fecha.
- CA4 (R3): dados os dois specs, quando rodam, então passam, e nenhum dos três cliques em "Depois" tem `timeout` ou `.catch`; as demais asserções não mudam.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: só comportamento, sem mudança visual e sem referência visual a regerar. `ToastRow` (`frontend/src/components/ui/toast.tsx`) ganha, no `div` da linha, `onPointerDown={(e) => e.stopPropagation()}`, com um comentário de uma linha ("issue 1062"). O `DismissableLayer` do Radix ouve o `pointerdown` no `document`; parado na linha do aviso, ele não chega lá.
- Segurança: não se aplica.
- Telas que este item pode mudar (componente base): todas as que mostram aviso, ou seja, as das molduras de gestão e de portal e as de autenticação (`AuthShell`), mais a vitrine. Nenhuma muda de aparência.
- Arquivos a alterar:
  - `frontend/src/components/ui/toast.tsx` (`ToastRow`).
  - `frontend/src/components/ui/toast.test.tsx` (casos novos, com `Modal` de `@/components/Modal`).
  - `frontend/e2e/pedidos-aprovar.spec.ts` (função `scenario`/fluxo do portal, um clique em "Depois").
  - `frontend/e2e/portal-pedidos.spec.ts` (dois cliques em "Depois").
  - `frontend/e2e/comprovantes.spec.ts` (só o comentário de `dismissNewModality`, que deixa de ser verdade na parte do X).
- Reuso: o mesmo `press("Enter")` de `dismissNewModality` em `comprovantes.spec.ts`.
- Riscos: menu ou popover aberto também deixa de fechar ao toque num aviso (D2). `toast.tsx` é compartilhado: fica fora do `vitest related` (AGENTS.md); roda o teste próprio e os e2e acima, o resto é do CI. Nos três pontos o cenário cria a matrícula antes do aceite e o simulado a lista como pendente, então a janela sempre abre; se não abrir, o e2e falha no passo do "Depois", que é o que se quer ver.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: escrever os casos de CA1 a CA3 em `toast.test.tsx` (CA1 e CA2 falham antes da correção) e parar o `pointerdown` em `ToastRow` — cobre CA1, CA2, CA3 — prova, de dentro de `frontend/`: `npx vitest run src/components/ui/toast.test.tsx`
- [x] T2: nos dois specs, trocar `.click({ timeout: 3000 }).catch(() => {})` por `.press("Enter")`; corrigir o comentário em `comprovantes.spec.ts` — cobre CA4 — prova, de dentro de `frontend/`: `npm run e2e:full -- pedidos-aprovar portal-pedidos`, `npm run lint` e `npm run typecheck`

## 6. Decisões

- D1 (muda o comportamento): das duas saídas da issue, fica "fechar o aviso não fecha a janela" (já registrada em comentário na issue): é uma linha, sem mudança visual, e vale para toda janela. Alternativa descartada: afastar o aviso dos botões, que muda o visual e depende da altura de cada janela. O aviso ainda cobre o "Depois" até sumir (5 s) ou ser fechado; o "Pronto quando" aceita essa saída.
- D2: parar o `pointerdown` no aviso em vez de tratar `onPointerDownOutside` no `Modal` ou envolver o aviso em `DismissableLayer.Branch` do Radix (pacote que hoje é só dependência indireta). Vale também para gaveta, menu e popover abertos: aviso é retorno, não "fora".
- D3: os specs usam `press("Enter")`, como o `comprovantes.spec.ts`, para não depender do tempo do aviso na tela. O toque no aviso é provado no teste do componente.

## Construção

- T1 — arquivos: `frontend/src/components/ui/toast.tsx`, `frontend/src/components/ui/toast.test.tsx` — prova: `npx vitest run src/components/ui/toast.test.tsx` → antes da correção, CA1 e CA2 falharam (2 de 8); depois, 8 passaram
- T2 — arquivos: `frontend/e2e/pedidos-aprovar.spec.ts`, `frontend/e2e/portal-pedidos.spec.ts`, `frontend/e2e/comprovantes.spec.ts` (só o comentário) — prova: `npm run e2e:full -- pedidos-aprovar portal-pedidos` → 7 passaram; `npm run lint` e `npm run typecheck` → sem erros
Testes do item: `toast.test.tsx` → 8 de 8; e2e dos dois specs → 7 de 7. Regressão não roda nesta fase (é da verificação).
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-26, estado f46860031ab2317e917de47598d3fc3b9442a827

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `toast.test.tsx` "issue 1062 CA1" (clica em "Fechar Aviso": aviso some, diálogo fica, `onOpenChange` não é chamado) passou |
| CA2 | PASSOU | "issue 1062 CA2" (clica no texto do aviso: aviso fica e `onOpenChange` não é chamado) passou |
| CA3 | PASSOU | "issue 1062 CA3" (clica no fundo: `onOpenChange(false)`) passou |
| CA4 | PASSOU | diff: os três cliques em "Depois" viraram `press("Enter")`, sem `timeout` nem `catch`, sem outra asserção alterada; e2e dos specs verde |

Comandos (em `frontend/`):
- `npm run lint`, `npm run typecheck`, `npm run build` → exit 0
- `npm run test:estrutura` → 1010 passaram
- `npx vitest run src/components/ui/toast.test.tsx src/components/Modal` → 2 arquivos, 19 passaram (`toast.tsx` é compartilhado, fica fora do `vitest related`)
- `npm run e2e:full -- pedidos-aprovar portal-pedidos comprovantes` → 9 passaram
- visual: não rodado local porque não há mudança de aparência nem de marcação; a suíte roda no CI do PR
- reforço de "Tempo e falhas de CI": não aplicado; depois da falha visual da #1006 passaram mais de 5 itens sem nova falha de e2e ou visual

Achados:
- nenhum obrigatório
- sugestão, especificação, D2 — "popover" vale só para os do Radix: `components/layout/usePopover.ts` e `GroupFlyout.tsx` ouvem `mousedown` no `document` e continuam fechando ao toque num aviso. Fora do card, que trata da janela.

## Entrega

O que muda: tocar ou clicar num aviso (corpo ou "Fechar Aviso") não fecha mais a janela aberta por baixo; o botão fecha só o aviso. Clique no fundo continua fechando a janela. Implementado com `onPointerDown` parando a propagação na linha do aviso (`ToastRow`). Os três cliques em "Depois" de `pedidos-aprovar` e `portal-pedidos` viraram `press("Enter")`, sem `timeout` nem `catch`.

Verificação: rodada 1 OK (estado f46860031ab2317e917de47598d3fc3b9442a827). `toast.test.tsx` 8 de 8 (CA1 a CA3); e2e `pedidos-aprovar`, `portal-pedidos` e `comprovantes` 9 passaram; lint, typecheck, build e `test:estrutura` verdes.

Decisões: D1 a D3 em "Decisões" (fechar aviso não fecha janela; parar o `pointerdown` na linha; `press("Enter")` nos specs).

Limitações: menu, gaveta e popover abertos também deixam de fechar ao toque num aviso (D2; sugestão da verificação, sem item próprio). Visual não rodado local (sem mudança de aparência); a suíte visual roda no CI.

Não há arquivo de backlog no repositório (`AGENTS.md`, "Backlog"): a situação do item é a issue #1062 fechada pelo merge.
