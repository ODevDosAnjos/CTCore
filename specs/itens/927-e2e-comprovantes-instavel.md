# 927 — Teste instável: e2e comprovantes.spec.ts:76 falha 1 vez em 2 execuções

Origem: issue #927. Branch: `item/927-e2e-comprovantes-instavel`.
Tempos: especificar 8 (2 rodadas) · construir 50 · verificar 35 (regressão 30) · entregar 14

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O e2e `@critical` "gestão recusa e confirma comprovantes" (claro e escuro, 360 px) deixa de falhar por tempo, para o CI dos PRs não parar por ele. A causa fica registrada neste arquivo.

Fora do escopo: código de produção; outros specs (o `recuperar-senha` é a #805); mudar a tela de conferência ou a janela "Nova Modalidade".

Histórico: a #386 e a #388 já trataram este teste (espera fixa de 3 s no `chooseLink`, removida).

Causa provável (lida no código, a confirmar na T1): `dismissNewModality` espera a janela "Nova Modalidade" por só 3 s e engole a falha. A janela abre sozinha quando `/portal/modality-confirmations` responde (`ModalityConfirmations.tsx`). Se, sob carga, a resposta passa dos 3 s, o teste segue e a janela abre depois; aberta, ela esconde o resto da página da árvore de acessibilidade, o `chooseLink` seguinte não acha o avatar nem o botão "Menu" e o teste estoura os 60 s.

## 2. Requisitos

- R1: a causa da falha é demonstrada antes da correção e registrada neste arquivo.
- R2: o teste espera o estado da tela, não um tempo: nas duas visitas ao portal, a janela "Nova Modalidade", que o cenário sempre produz, é esperada e fechada.
- R3: nenhuma asserção é removida ou afrouxada; sem `retry`, timeout maior ou espera fixa nova.
- R4: 20 execuções seguidas sem falha, com o comando e a condição registrados.

## 3. Critérios de aceite

- CA1 (R1, R2): dada a resposta de `/portal/modality-confirmations` atrasada em 3,5 s e em 4 s (prova temporária; D4), quando o spec roda com cada atraso, então falha antes da correção e passa depois.
- CA2 (R2, R3): dado o spec corrigido, quando a janela "Nova Modalidade" não aparece numa visita ao portal em que há pendência, então o teste falha nesse passo (o fechamento não engole a falha); as demais asserções continuam iguais.
- CA3 (R4): dado o spec corrigido, quando roda 20 execuções (10 por tema) com `--workers=1` e outras 20 com `--workers=4`, sempre com `--retries=0`, então 0 falhas, com os números registrados.

A prova na suíte completa é o job de e2e do CI do PR (D2).

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Arquivos: só `frontend/e2e/comprovantes.spec.ts` (função `dismissNewModality`).
  - O clique em "Depois" passa a ser sem `timeout` e sem `.catch`: espera a janela abrir. O aviso (toast) não é fechado: clicar no X dele é clique fora e fecha a janela junto; o "Depois" é acionado pelo teclado (D5).
  - `chooseLink` fica como está, salvo se a medição mostrar falha nele.
- Prova temporária do atraso (não commitada): `page.addInitScript` no próprio spec, embrulhando o `fetch` para atrasar em 3,5 s e em 4 s a URL `/portal/modality-confirmations`. Não editar `src/mocks/handlers.ts`.
- Riscos: se a T1 não reproduzir a falha com o atraso, a causa é outra: medir com trace (`npx playwright show-trace`) e corrigir o passo que estourar, ainda só no spec. Se exigir mudar `src/mocks/handlers.ts` ou componente, conferir antes a #799 (`sozinho`, em andamento, que mexe em `handlers.ts`) e, se colidir, soltar a reserva.
- Arquivos em comum com a #805 (em andamento, `módulo: técnica`): nenhum previsto; `playwright.config.ts` não muda aqui.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: reproduzir com o atraso temporário de 3,5 s e de 4 s e registrar o passo que estoura — cobre CA1. Prova, de dentro de `frontend/`: `npm run e2e:full -- e2e/comprovantes.spec.ts --retries=0` (falha esperada).
- [x] T2: corrigir `dismissNewModality`, rodar de novo com o atraso (passa) e retirar o atraso — cobre CA1, CA2. Prova: o mesmo comando.
- [x] T3: medir a estabilidade e registrar comando, condição e falhas/execuções — cobre CA3. Prova: `npm run e2e:full -- e2e/comprovantes.spec.ts --repeat-each=10 --workers=1 --retries=0` e o mesmo com `--workers=4`; `npm run lint` e `npm run typecheck`.

## 6. Decisões

- D1: corrigir esperando a janela, não aumentando o prazo de 3 s nem com `page.addLocatorHandler`. O cenário sempre cria a pendência, então a janela é estado esperado; aumentar o prazo só moveria o limite.
- D2 (decisão do agente sobre critério de aceite): a medição "na suíte completa", pedida pela issue, é trocada por 20 execuções do spec em paralelo (`--workers=4`) mais o e2e do CI do PR, porque o `AGENTS.md` deixa o `e2e` inteiro só para o CI. Alternativa descartada: rodar a suíte inteira local.
- D3 (suposição): a falha da revisão da Sprint 11 é a descrita no objetivo. O log original não está no repositório (`specs/revisoes/sprint-11.md` não existe nele). Se as medições passarem e o CI voltar a falhar, a ocorrência volta à issue.
- D4 (ajuste pedido em "Construção"): CA1 e T1 usam atrasos de 3,5 s e 4 s no lugar de 5 s. Com 5 s o spec original passa, porque a janela só abre depois que o teste já saiu do portal; a falha aparece quando ela abre no meio do `chooseLink`. T1 fica marcada: as medições com os dois atrasos, antes e depois da correção, já estão em "Construção".
- D5 (mesma origem): o plano dizia que o fechamento do aviso continuava opcional; como ele fecha também a janela (segunda causa, em "Construção"), sai.

## 7. Construção

- Arquivo alterado: `frontend/e2e/comprovantes.spec.ts` (só `dismissNewModality`). 1 arquivo contável.
- T1 (por marcar; causa demonstrada, mas não com os 5 s pedidos): atraso temporário em `/portal/modality-confirmations`, spec original. Com 5 s os 2 temas **passam** (e com 4,5 s e 6 s o claro passa). Com 3,5 s estoura na 1a visita (`chooseLink`, botão "Academia Alfa Gestão · Administrador"); com 4 s, na 2a visita (`chooseLink`, botão "Menu"). Confirma a causa da seção 1: a janela abre depois dos 3 s engolidos, no meio do `chooseLink`. Comando: `ATRASO=<ms> npm run e2e:full -- e2e/comprovantes.spec.ts --retries=0`.
- Segunda causa, achada na T3: só esperar a janela (tirar `timeout` e `catch`) falhou em pelo menos 8 das 11 primeiras execuções (`--workers=1`, medição interrompida). O X do aviso é clique fora do `Modal` e fecha a janela junto, e o "Depois" nunca mais aparece. Provado à parte: esperar a janela e clicar no X do aviso deixa 0 janelas. O `catch` antigo escondia isso.
- T2: `dismissNewModality` aciona "Depois" pelo teclado (`press("Enter")`), sem prazo próprio e sem `catch`. Com o código final e o atraso de 3,5 s, 4 s e 5 s: 2/2 passam em cada. Atraso retirado.
- CA2: com a janela atrasada em 100 s, o teste falha no passo do "Depois" (conferido com a versão `click()`; o `press` espera o botão do mesmo jeito).
- T3: `npm run e2e:full -- e2e/comprovantes.spec.ts --repeat-each=10 --retries=0` com `--workers=1`: 20/20 (3,1 min); com `--workers=4`: 20/20 (1,3 min). Máquina compartilhada com outros agentes. `npm run lint` e `npm run typecheck`: verdes.
- Desvio do plano técnico: o fechamento do aviso não "continua opcional"; foi removido, porque fecha a janela (segunda causa). Nenhuma asserção mudou.
- Regressão: só o spec do item, `lint` e `typecheck`; o e2e inteiro é do CI (D2).
- Observação fora do escopo, sem correção: `e2e/pedidos-aprovar.spec.ts` e `e2e/portal-pedidos.spec.ts` usam o mesmo clique em "Depois" com 3 s e `catch`.

**Pedido de ajuste (CA1 e T1):** o atraso de 5 s não faz o spec original falhar: a janela só abre depois que o teste já saiu do portal. A falha reproduz entre 3,5 s e 4 s. Sugestão: CA1 e T1 passam a dizer "atrasada em 3,5 s e em 4 s" (já medidos, antes e depois da correção).

## 8. Verificação

### Rodada 1 — OK — d62396f2a631176e045f02c53b495ea61115c753

| Critério | Status | Evidência |
|---|---|---|
| CA1 (R1, R2) | PASSOU | Cópias temporárias do spec (original e corrigido) com o `fetch` atrasado, já apagadas. Original: 3,5 s com `--repeat-each=4 --workers=4` falhou 7 de 8 (`chooseLink`, botão "Academia Alfa Gestão"); 4 s falhou 2 de 2 (botão "Menu"). Corrigido: 3,5 s 8/8 na mesma condição do original; 3,5 s e 4 s 2/2. Com 3,5 s e menos carga o original passa (8 de 8): nesse atraso a falha depende da carga. |
| CA2 (R2, R3) | PASSOU | Corrigido com atraso de 100 s: 2 de 2 falham no `press` do "Depois". O diff só muda `dismissNewModality` e o comentário; nenhuma asserção, retry, timeout ou espera nova. |
| CA3 (R4) | PASSOU | `npm run e2e:full -- e2e/comprovantes.spec.ts --repeat-each=10 --retries=0`: `--workers=4` 20/20 (2,7 min); `--workers=1` 20/20 (5,8 min). |

Comandos, em `frontend/`: `npm run lint`, `npm run typecheck`, `npm run build` (saída 0); `npm run test:estrutura` 957/957; e2e acima. `vitest related` não se aplica (só spec do Playwright). Back-end e telas não mudaram: sem `mvnw` e sem visual. A suíte e2e inteira é do CI (D2). A lista de conferência da skill (`references/checklist.md`) não existe na instalação; o diff foi lido direto.

Achados obrigatórios: nenhum.

Sugestões:
- S1: o teste contorna um comportamento do produto: a 360 px o aviso cobre o "Depois" da janela "Nova Modalidade", e fechar o aviso fecha a janela junto. Registrar em issue aberta do assunto ou abrir uma `técnica`, sem `liberada`.
- S2: `e2e/pedidos-aprovar.spec.ts` e `e2e/portal-pedidos.spec.ts` têm o mesmo clique em "Depois" com 3 s e `catch` (já anotado em "Construção").

Resultado: OK.

## 9. Entrega

- O e2e `@critical` "gestão recusa e confirma comprovantes" passa a esperar a janela "Nova Modalidade" e a fechá-la pelo teclado, sem prazo próprio e sem engolir a falha. Só muda `frontend/e2e/comprovantes.spec.ts`.
- Causas: (1) a janela podia abrir depois dos 3 s engolidos, no meio do passo seguinte; (2) clicar no X do aviso é clique fora e fecha a janela junto.
- Verificação (rodada 1, OK): atraso temporário de 3,5 s e 4 s falha antes e passa depois; 20/20 com `--workers=1` e 20/20 com `--workers=4`; `lint`, `typecheck`, `build` e `test:estrutura` verdes. O e2e inteiro é do CI.
- Limitação: `pedidos-aprovar.spec.ts` e `portal-pedidos.spec.ts` têm o mesmo clique com 3 s e `catch`, fora deste item.

Closes #927
