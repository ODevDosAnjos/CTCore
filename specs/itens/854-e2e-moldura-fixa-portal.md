# 854 — Técnica: moldura-fixa «portal: moldura fixa» instável em lote

Origem: issue #854 (corpo até 25/12/2026, sem comentários) e `specs/arquivo/itens/122-inicio-coordenador.md` (verificação, rodada 2). Branch: `item/854-e2e-moldura-fixa-portal`.
Tempos: especificar 5 · construir 9 · verificar 18 (regressão 13; 1 rodada) · entregar 3

## 1. Objetivo

Fechar a instabilidade do e2e "portal: moldura fixa, /portal/shell lido uma vez" (`frontend/e2e/moldura-fixa.spec.ts`), que falhou 1 vez em 4 execuções em lote na linha 158 (`expect(reads.n).toBe(base)`). A causa já saiu da `dev` com o #889; falta registrá-la e provar o teste em repetição e em lote.

Fora do escopo: os outros casos do spec; mudar tela, componente, MSW, timeout ou retry.

## 2. Requisitos

- R1: a causa da falha é identificada e não existe mais no código da `dev` (D1).
- R2: o teste "portal: moldura fixa" passa em repetição e em lote com outros specs, com o resultado registrado aqui e na issue.

## 3. Critérios de aceite

- CA1 (R1): dado o portal aberto após o login, quando a moldura monta e as abas Agenda e Avisos são abertas, então há exatamente 1 pedido a `/api/v1/portal/shell`.
- CA2 (R2): dados os 2 casos `portal` do spec, quando rodam com `--repeat-each 20`, então passam 40 de 40. Faixa aceitável: nenhuma falha na contagem de `reads.n`; plano B: falha de tempo por máquina carregada se repete uma vez, com as duas contagens registradas.
- CA3 (R2): dado o lote `moldura-fixa`, `portal-*` e `inicio-coordenador`, quando roda com `--repeat-each 3`, então "portal: moldura fixa" passa 3 de 3. Faixa aceitável: falha de outro teste do lote não reprova o item; é registrada e, se não for deste spec, comentada na issue do mesmo assunto.
- CA4 (R1, R2): quando o diff do item contra `origin/dev` é conferido, então muda só este arquivo, salvo se CA2 ou CA3 acharem falha deste caso (D2).

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma. Referências a regerar: nenhuma.
- Segurança: não se aplica.
- Causa: na época da falha (#122, `42f6492a`), `useLoadPortalShell` (`frontend/src/features/portal/usePortalShell.ts`) lia `/portal/shell` num `useEffect` próprio, que o `StrictMode` do servidor de desenvolvimento executa duas vezes: saíam dois pedidos na montagem. O teste guarda `base = reads.n` logo que `expect.poll` vê o primeiro; com a máquina carregada (lote), o evento do segundo chegava depois e a linha 158 via `base + 1`.
- Correção já feita: #889 (`3a9f8265`) trocou a leitura por `useApiQuery` (TanStack Query), que junta os dois efeitos num pedido só.
- Medição na especificação (25/12/2026, spec temporário já apagado, que registrava os pedidos): 30 execuções com 6 processos passaram; 40 com 10 processos e CPU 6x mais lenta passaram, com 1 pedido a `/portal/shell` nas linhas de registro lidas. A falha não foi reproduzida.
- Arquivos: só este. Se D2 valer: `frontend/e2e/moldura-fixa.spec.ts`, caso "portal: moldura fixa".
- Riscos: a falha original não traz a mensagem do Playwright; a causa se apoia na linha apontada e no código de então. Se voltar, o CI do PR ou a próxima verificação mostra a mesma linha.

## 5. Tarefas

- [x] T1: medir os casos `portal` em repetição — cobre CA1, CA2 — prova: em `frontend/`, `npm run e2e:full -- moldura-fixa -g "portal" --repeat-each 20`
- [x] T2: medir em lote — cobre CA3 — prova: em `frontend/`, `npm run e2e:full -- moldura-fixa portal- inicio-coordenador --repeat-each 3`
- [x] T3: comentar na issue #854 a causa, o item que corrigiu (#889) e os resultados de T1 e T2 — cobre CA2, CA3 (registro na issue) — prova: `gh issue view 854 --json comments`

## 6. Decisões

- D1: aceitar o #889 como a correção, sem mudar o teste. Motivo: o segundo pedido, origem da corrida, deixou de existir, e a asserção de "lido uma vez" continua valendo como está. Alternativa descartada: esperar os pedidos assentarem antes de guardar `base` ou usar `expect.poll` no fim, que só acomodariam um segundo pedido que o teste deve reprovar.
- D2: se T1 ou T2 mostrarem falha deste caso, a correção é no próprio teste, na condição que a mensagem apontar, sem aumentar timeout nem retry, e T1 e T2 rodam de novo.
- Suposição: a falha registrada em "linha 158" é a asserção `reads.n` (o arquivo tem a mesma numeração desde `42f6492a`). Se era outra, D2 cobre a repetição dela.

## Construção

- T1 — arquivos: nenhum — prova: em `frontend/`, `npm run e2e:full -- moldura-fixa -g "portal" --repeat-each 20` → 40 de 40 passaram (54,7 s).
- T2 — arquivos: nenhum — prova: em `frontend/`, `npm run e2e:full -- moldura-fixa portal- inicio-coordenador --repeat-each 3` → 225 de 225 passaram (6 processos, 7,8 min); "portal: moldura fixa" 3 de 3.
- T3 — comentário na issue: https://github.com/ODevDosAnjos/CTCore/issues/854#issuecomment-8062439987 — prova: `gh issue view 854 --json comments` → 1 comentário.

Testes do item: os de T1 e T2. `lint` e `typecheck` não rodaram: o diff não tem código.
Regressão: não roda nesta fase.
Desvios: nenhum. D2 não foi acionada.
Referências visuais: nenhuma.
Arquivos contáveis: 0.
CA4: `git status --short` → só este arquivo.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado 743f89cc94d6c29470ce3ed551a6fc93fb44a4ec

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | script temporário fora do repositório, contra o servidor de desenvolvimento: login da família, abas Agenda e Avisos, 5 execuções, 1 pedido a `/api/v1/portal/shell` em cada |
| CA2 | PASSOU | `npm run e2e:full -- moldura-fixa -g "portal" --repeat-each 20` → 40 de 40 (1,6 min) |
| CA3 | PASSOU | `npm run e2e:full -- moldura-fixa portal- inicio-coordenador --repeat-each 3` → 225 de 225; "portal: moldura fixa" 3 de 3 (8,9 min) |
| CA4 | PASSOU | `git diff --stat bc922207 743f89cc` → só este arquivo |

Comandos: `npm run lint`, `typecheck`, `build` e `test:estrutura` → saída 0; os dois `e2e:full` acima → saída 0. Back-end não tocado; `vitest related` sem arquivo alterado; visual: nenhuma tela muda.
Causa conferida: no `42f6492a`, `useLoadPortalShell` lia num `useEffect` próprio, sob `StrictMode`; o `3a9f8265` (#889), já na `dev`, passou a leitura para `useApiQuery`. Comentário na issue #854 presente, de `ODevDosAnjos`.
Achados:
- sugestão, código, `frontend/e2e/moldura-fixa.spec.ts`, caso "portal: moldura fixa" — o teste compara `reads.n` com `base` e não com 1; o "exatamente 1" do CA1 foi provado aqui pelo script, não pelo teste.

## Entrega

O que muda: nenhum código. A instabilidade de "portal: moldura fixa" (#854) já saiu com o #889 (`3a9f8265`), que trocou a leitura de `/portal/shell` por `useApiQuery`. Este item registra a causa, a medição em repetição e em lote (CA2 40 de 40; CA3 225 de 225, com o caso 3 de 3) e o comentário na issue #854. O teste fica como está (D1).

Como foi verificado: rodada 1 `OK` (estado `743f89cc`), com CA1 pelo script fora do repositório, CA2 e CA3 pelo `e2e:full` e CA4 pelo diff (só este arquivo). D2 não foi acionada.

Decisões: D1 (aceitar o #889 como correção, sem mudar o teste). Nenhuma decisão do agente nova.

Limitações: a falha original não trouxe a mensagem do Playwright; a causa se apoia na linha apontada e no código da época (`42f6492a`). Se voltar, aparece na próxima execução do lote.

Regressão: não rodou nesta entrega. A branch tem só o arquivo do item sobre `origin/dev` (`bc922207`), então a base não avançou e a regressão da verificação vale.

Backlog: o repositório não tem `specs/backlog.md` (ver `AGENTS.md`, "Backlog"), então não há linha "feito" a marcar; o fechamento da issue no merge é o registro.
