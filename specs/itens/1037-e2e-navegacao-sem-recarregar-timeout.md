# 1037 — Teste instável: e2e navegacao-sem-recarregar (gestão no desktop) estoura 60 s

Origem: issue #1037. Branch: `item/1037-e2e-navegacao-sem-recarregar-timeout`.
Tempos: especificar 16 · construir 3 · verificar 6 (regressão 4) · entregar 5

## 1. Objetivo

Acabar com o estouro de 60 s do e2e `@critical` "gestão no desktop: menu, voltar e avançar sem recarregar", corrigindo a causa no teste.

Fora do escopo: mudar o menu lateral, o roteador, o MSW ou a configuração do Playwright; outros testes instáveis (#927, #724).

## 2. Requisitos

- R1: o teste só passa ao próximo clique depois que a tela nova está desenhada com o menu atualizado, e não apenas depois de o endereço mudar.
- R2: o teste continua provando a navegação sem recarregar (RNF-43), sem tempo limite maior, nova tentativa extra ou espera fixa.

## 3. Critérios de aceite

- CA1 (R1): em `percorre`, depois de clicar num link e conferir o endereço, o spec espera esse link ficar com `aria-current="page"` antes de seguir.
- CA2 (R2): o spec inteiro (três casos) passa em 10 repetições seguidas (`--repeat-each=10`), com as demais asserções inalteradas.
- CA3 (R1): a causa está registrada num comentário da issue ("Pronto quando").

## 4. Plano técnico

- **Causa (reproduzida em 23/12/2026):** no React Router 7 o endereço muda na hora do clique, mas a tela e o menu só mudam quando a transição do React termina. `toHaveURL` passa nesse intervalo, o teste abre o grupo seguinte do menu (sanfona), e então a transição termina: `Sidebar` vê o `activeId` novo e reabre o grupo anterior, fechando o que o teste acabou de abrir. Os links coletados saem do DOM ("element was detached from the DOM") e o clique espera até os 60 s. Sonda temporária com o agendador do React atrasado em 40 ms por mensagem, 5 de 5 execuções: logo depois de o endereço virar `/alunos`, o link ainda sem `aria-current`; o grupo "Financeiro" abre no clique (`aria-expanded="true"`) e está fechado depois que a transição termina.
- **Mudança:** em `frontend/e2e/navegacao-sem-recarregar.spec.ts`, em `visita`, guardar o link numa constante, clicar e, depois do `toHaveURL`, `await expect(link).toHaveAttribute("aria-current", "page")`, com comentário curto (escrever "issue 1037", sem `#`). Os três casos usam `percorre`; a espera vale para os três.
- Dados, API, interface, segurança, textos: não mudam. O comportamento do menu (abre o grupo da página atual quando ela muda) é o esperado.
- **Telas que este item pode mudar:** nenhuma. Sem referências visuais.
- **Paralelo:** só `módulo: técnica`; o único arquivo é o spec acima.
- **Risco:** link de menu que não marque a própria página faria o teste falhar; nos três casos todos marcam (cópia corrigida do spec, `--repeat-each=5`, 15 de 15 passaram durante a especificação).

## 5. Tarefas

- [x] T1: esperar o `aria-current` no spec — cobre CA1, CA2 — prova: `cd frontend && npm run lint && npm run typecheck && npm run e2e:full -- e2e/navegacao-sem-recarregar.spec.ts --repeat-each=10`
- [x] T2: comentar na issue a causa encontrada — cobre CA3 — prova: comentário na #1037

## 6. Decisões

- D1: corrigir só o teste. Uma pessoa não abre outro grupo no intervalo de milissegundos entre o clique num link e o desenho da tela; mudar a transição do roteador ou a sanfona mudaria o produto por causa de um teste.
- D2: esperar o `aria-current` do link clicado, não o título da tela: é o mesmo estado (`activeId`) que reabre o grupo, e serve aos três menus sem lista de títulos.

## 7. Construção

- T1: `frontend/e2e/navegacao-sem-recarregar.spec.ts` alterado. `npm run lint` ok, `npm run typecheck` ok, `npm run e2e:full -- e2e/navegacao-sem-recarregar.spec.ts --repeat-each=10`: 30 de 30 passaram (1,5 min).
- T2: causa comentada na issue (https://github.com/ODevDosAnjos/CTCore/issues/1037#issuecomment-8008484394).
- Regressão: não é da construção (AGENTS.md, "Quem roda o quê"). Sem desvios no código. Arquivos contáveis: 1.

## 8. Verificação

### Rodada 1 — OK — 15f2e50b6e0187d870df7f6c0d3367d67ed25762

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Diff: em `visita`, depois do `toHaveURL`, `toHaveAttribute("aria-current", "page")` no link clicado. |
| CA2 | PASSOU | `--repeat-each=10` no spec: 30 de 30; o diff não muda as outras asserções, tempo limite, tentativas nem espera. |
| CA3 | PASSOU | Comentário da conta do dono na #1037 com a causa (issuecomment-8008484394). |

Comandos (em `frontend/`):

- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:estrutura`: saída 0.
- `npx vitest related e2e/navegacao-sem-recarregar.spec.ts --run --passWithNoTests`: nenhum teste afetado.
- `npm run e2e:full -- e2e/navegacao-sem-recarregar.spec.ts --repeat-each=10`: 30 passaram (1,5 min).
- Back-end e visual: não se aplicam (nenhum arquivo do back-end nem de tela alterado).

A causa descrita confere com `Sidebar.tsx` (o grupo aberto é redefinido quando `activeId` muda); a sonda da especificação não foi repetida. A base avançou só com a #927, que não toca este spec. Sem achados obrigatórios nem sugestões.

## 9. Entrega

Corrige o e2e `@critical` "gestão no desktop" que estourava 60 s; a espera nova vale também para os outros dois casos do spec. Só o teste muda.

- **Causa:** o endereço muda no clique, mas a tela e o menu só mudam quando a transição do React Router termina. O teste abria o grupo seguinte do menu nesse intervalo, e o menu o fechava de novo.
- **Mudança:** em `visita`, depois do `toHaveURL`, o spec espera o link clicado ficar com `aria-current="page"`. Sem tempo limite maior, nova tentativa nem espera fixa.
- **Verificado:** `lint`, `typecheck`, `build`, `test:estrutura` e o spec com `--repeat-each=10` (30 de 30). Depois de trazer a `dev` (#927): os mesmos comandos verdes e o spec com 3 de 3. Back-end e visual não se aplicam.
- **Decisões:** corrigir o teste, não o menu nem o roteador (D1, D2). Nenhuma referência visual regerada; 1 arquivo contável.
