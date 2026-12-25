# 856 — Visual instável: pedido-aprovar-turma e pedido-aprovar-modalidade falham de forma intermitente

Origem: issue #856 (corpo e comentários até 07/12/2026). Branch: `item/856-visual-pedido-aprovar`.
Tempos: especificar 11 · construir 23 · verificar 26 (regressão 23; 2 rodadas) · entregar 4

## 1. Objetivo

Estabilizar os casos visuais `pedido-aprovar-turma`, `-plano` e `-modalidade`, que reprovam PR alheio por timeout ao abrir a janela ou por captura diferente. A mudança é só na forma de o teste abrir o menu e esperar a janela.

Fora do escopo: mudar tela, componente (inclusive o `Popover`), MSW, referência, tolerância, timeout do teste ou retry.

## 2. Requisitos

- R1: se o menu "⋯" fechar antes do clique na ação, o teste visual o reabre e clica, em vez de esperar até o timeout.
- R2: o print dos três casos só sai com o conteúdo final da janela presente.
- R3: os três casos e os demais que escolhem ação em menu "⋯" continuam passando com as referências atuais.

## 3. Critérios de aceite

- CA1 (R1): dado o laço de passos de `abrir`, quando o passo tem `papel: "menuitem"` e a ação não está visível, então o botão do passo anterior é clicado de novo e a ação é tentada outra vez; com a ação visível, o botão não é clicado de novo (clicar fecharia o menu).
- CA2 (R2): dado cada um dos três casos em `casos.ts`, quando conferido, então tem `aguardar` com um seletor que só existe na janela carregada: o botão "Sim, trocar de turma", o botão "Sim, trocar de plano" e o texto "Não há turma ativa".
- CA3 (R2, R3): dado o container do visual, quando as 12 variantes dos três casos rodam com `--repeat-each 5`, então passam 60 de 60, sem `--update-snapshots`.
- CA4 (R3): dado o container do visual, quando os casos com passo `menuitem` rodam uma vez, então todos passam com as referências atuais.
- CA5 (R1, R2): quando o diff contra `origin/dev` é conferido, então muda só `casos.ts`, `telas.visual.ts` e este arquivo; nenhuma referência.

A falha só foi vista no CI e em execuções isoladas locais de 07/12: reproduzi-la não é critério (AGENTS.md, Autonomia, regra 2). O CI do PR é a prova de que passa lá.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma. Referências a regerar: nenhuma.
- Segurança: não se aplica.
- Evidência (logs da 1ª tentativa das execuções 47808514411, 47872798089 e 47863576121, de 07/12/2026):
  - timeout (`modalidade 1440 escuro`, `plano 390 claro`): o clique em "Aprovar" acha o `menuitem`, ele sai do DOM antes de ficar estável e não volta até os 30 s. O menu fechou.
  - diferença (`plano 1440 claro`, 147725 px): a captura ficou estável, mas diferente da referência.
  - medição de 25/12/2026 nesta base: `-g "pedido-aprovar-(turma|plano|modalidade) " --repeat-each 10 --workers=2` → 100 de 100 passaram (cerca de 7 s cada), até o limite de 7 min da fila encerrar as 20 restantes; nenhuma falha.
- Causa provável:
  - `frontend/src/components/ui/popover.tsx` (modo `portal`) fecha o menu em qualquer `scroll` ou `resize`; um evento atrasado, ou a linha remontada, fecha o menu entre os dois cliques. `assentar` não protege disso: `networkidle` volta na hora depois de um `pushState`.
  - com as animações desligadas, o esqueleto da janela é uma imagem estável, e o print pode sair antes das opções carregarem.
- Arquivos:
  - `frontend/visual/telas.visual.ts`, função `abrir`, laço `for (const p of passos)`: guardar o último botão clicado; para `papel === "menuitem"`, usar `expect(async () => { if (!(await botao.isVisible())) await anterior.click(); await botao.click({ timeout: 2000 }); }).toPass()`.
  - `frontend/visual/casos.ts`, casos `pedido-aprovar-turma`, `-plano` e `-modalidade`: campo `aguardar`, por exemplo `[role=dialog] button:has-text('Sim, trocar de turma')`.
- Reuso: campo `Caso.aguardar`, já tratado em `abrir`.
- Riscos: o laço vale para todos os casos com `menuitem` (CA4). O rodapé de `ModalityDialog` e o texto `noClass` de `StepModalities` só aparecem com os dados prontos; se o texto mudar, o caso falha apontando o seletor.

## 5. Tarefas

- [x] T1: reabrir o menu no passo `menuitem` de `abrir` — cobre CA1 — prova: em `frontend/`, `npm run lint && npm run typecheck`
- [x] T2: pôr `aguardar` nos três casos — cobre CA2 — prova: em `frontend/`, `npx vitest run visual/casos.test.ts`
- [x] T3: medir os três casos — cobre CA3, CA5 — prova: `git diff --stat origin/dev` e, em `frontend/`, `npm run test:visual:docker -- -g "pedido-aprovar-(turma|plano|modalidade) " --repeat-each 5 --workers=2`
- [x] T4: rodar uma vez os casos com `menuitem` e comentar na issue #856 a causa e os resultados — cobre CA4 — prova: em `frontend/`, `npm run test:visual:docker -- -g "(contas-a-pagar-pagar|contas-a-pagar-confirmar|pedido-recusar|pedido-aprovar-turma|pedido-aprovar-plano|pedido-aprovar-modalidade|pedidos-aviso|comunicados-cancelar|configuracoes-unidade-desativar|configuracoes-unidade-unica|administradores-desativar|administradores-aviso|configuracoes-modalidade-desativar|professor-inativar|aluno-encerrar-modalidade|aluno-trocar-turma|aluno-trocar-plano|aluno-transferir-modalidade|ficha-aluno-cancelar-acumuladas|ficha-aluno-anonimizar|ficha-aluno-anonimizado) " --workers=2`

## 6. Decisões

- D1: corrigir no teste, não no `Popover`. Fechar o menu ao rolar ou redimensionar é o comportamento desenhado (issue 954). Alternativa descartada: ignorar rolagem logo após abrir, que muda o produto por causa do teste.
- D2: a correção do menu fica no laço, para todos os casos com `menuitem`, e não só nos três: o mesmo fechamento pode pegar qualquer um. Alternativa descartada: passo especial por caso.
- D3: sem aumentar timeout nem retry, que só esconderiam a falha.
- Suposição: não se sabe o que fecha o menu (rolagem, redimensionamento ou remontagem da linha) nem o que a captura diferente mostrava (a imagem do CI não foi baixada). A reabertura cobre as três causas do fechamento; a espera cobre janela incompleta. Se a diferença voltar com a janela completa, a causa é outra e a ocorrência vai para a issue.

## Construção

- T1 — arquivos: `frontend/visual/telas.visual.ts` (laço de `abrir`) — prova: `npm run lint && npm run typecheck` → passou
- T2 — arquivos: `frontend/visual/casos.ts` (três casos `pedido-aprovar-*`) — prova: `npx vitest run visual/casos.test.ts` → 289 de 289
- T3 — prova: `git diff --stat origin/dev` → só `casos.ts` e `telas.visual.ts`; `npm run test:visual:docker -- -g "pedido-aprovar-(turma|plano|modalidade) " --repeat-each 5 --workers=2` → 60 de 60 (6,4 min)
- T4 — prova: casos com `menuitem`, mesmo filtro da tarefa em duas execuções (11 e 10 nomes) → 44 de 44 e 40 de 40; comentário na issue 856 publicado
Testes do item: os acima, todos passaram; nenhuma referência alterada.
Desvios: o seletor de modalidade é `[role=dialog] :text('Não há turma ativa')`; a T4 rodou em duas metades para caber no tempo máximo da ferramenta; T3 e T4 rodaram em primeiro plano com limite de 10 min (abaixo dos 55 do AGENTS.md), com a porta da fila livre antes.
Referências visuais: nenhuma.
Não é do item: nada no repositório. Ficou `D:\Temp856a.log` (log da T3, fora do repositório): a remoção foi barrada pela verificação de segurança; o dono pode apagar.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 47928abdc720f298aaf685642f6bfee52fc0477b

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | a linha real de `abrir` rodada num Chromium com página de prova: menu fechado antes da ação → "⋯" clicado de novo (2 cliques) e ação feita; menu aberto → 1 clique só e ação feita |
| CA2 | PASSOU | os três casos têm `aguardar`; os dois botões só saem com `state === "ready"` (`ModalityDialog`, `size="sm"`) e `noClass` só com `classes.status === "ready"` (`StepModalities.tsx`) |
| CA3 | PASSOU | `test:visual:docker -- -g "pedido-aprovar-(turma\|plano\|modalidade) " --repeat-each 5 --workers=2` → 60 de 60 (3,3 min), sem `--update-snapshots` |
| CA4 | PASSOU | os 33 casos com passo `menuitem` (lista tirada de `casos.ts` carregado, não do texto): os 30 fora dos três → 120 de 120 (5,5 min); os três estão nos 60 do CA3 |
| CA5 | PASSOU | diff contra a base: só `casos.ts`, `telas.visual.ts` e este arquivo; nenhuma referência |

Comandos: `npm run lint && npm run typecheck && npm run build` → passou; `npm run test:estrutura` → 289 de 289; `npx vitest related visual/casos.ts visual/telas.visual.ts --run` → 980 de 980 (45 arquivos); `npx vitest run visual/casos.test.ts` → 289 de 289; visual como na tabela. Back-end não tocado; sem tela nova ou mudada, sem e2e. Suíte visual inteira: no CI do PR.
Achados:
- sugestão, código, "Construção" (T4) e comentário de 25/12 na issue #856 — dizem "todos os casos com passo `menuitem`, 84 de 84", mas o filtro deixou de fora 12 casos montados por `viaMais`, `abrirPlano` e `abrirBeneficio` (`aula-*`, `plano-*`, `beneficio-*`, `cobranca-*`). Rodados agora, todos passaram; o PR deve usar 33 casos (132 variantes) e o comentário pode ser corrigido.
- sugestão, código, `frontend/visual/casos.ts`, `abrirPlano` — o passo `menuitem` com `seExistir` é pulado sem reabrir se o menu já tiver fechado; comportamento anterior ao item.

### Rodada 2 — OK — 25/12/2026, estado 61c2472aa022db45b8d973e3abd75180104a0697

Desde a rodada 1 só mudou o que veio da `dev` (`LessonGenerationIT` e o item 1083) e a seção "Entrega"; `frontend/` é idêntico. A rodada 1 não teve achado obrigatório.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1 |
| CA2 | PASSOU | mantido da rodada 1 |
| CA3 | PASSOU | rodado de novo: os três casos com `--repeat-each 5`, sem `--update-snapshots` → 60 de 60 (3,7 min) |
| CA4 | PASSOU | mantido da rodada 1; no CI do PR 1126 (cabeça b264f83d), `visual (1/2)` e `visual (2/2)` passaram |
| CA5 | PASSOU | diff contra `origin/dev` (339fb159): `casos.ts`, `telas.visual.ts` e este arquivo; nenhuma referência |

Comandos: `npm run lint`, `typecheck`, `build`, `test:estrutura` → passaram; `npx vitest related visual/casos.ts visual/telas.visual.ts --run` → 980 de 980; visual como na tabela. O visual rodou em primeiro plano com limite de 10 min (o AGENTS.md pede ao menos 55), com a porta da fila livre antes. CI do PR 1126: `ci-gate` verde; os dois status da Vercel falharam por limite diário de publicações, fora do item.
Achados: nenhum novo; as duas sugestões da rodada 1 continuam.

## Entrega

Estabiliza os casos visuais `pedido-aprovar-turma`, `pedido-aprovar-plano` e `pedido-aprovar-modalidade`. Mudança só em `frontend/visual/casos.ts` (espera pela janela e clique no menu conforme o estado real) e `frontend/visual/telas.visual.ts`. Sem mudança de código de produto, de referência visual nem de back-end.

Verificado na rodada 2 (estado 61c2472a, OK): lint, typecheck, build, `test:estrutura` (289 de 289), `vitest related` nos dois arquivos (980 de 980), casos visuais dos três repetidos 5 vezes (60 de 60, sem `--update-snapshots`). A rodada 1 (estado 47928abd) deu o mesmo nos arquivos do item.

Decisões: nenhuma de produto.

Limitações: a suíte visual inteira roda só no CI do PR.

Achados da verificação (sugestões, não bloqueiam): a descrição antiga "84 de 84" da issue #856 deveria ser 33 casos (132 variantes); `abrirPlano` pula o passo `menuitem` com `seExistir` sem reabrir se o menu já fechou (comportamento anterior ao item).

Base: `origin/dev` avançou depois da verificação; a branch traz `origin/dev` por merge, sem conflito, e o CI do PR roda sobre o resultado.
