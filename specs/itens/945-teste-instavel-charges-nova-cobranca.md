# 945 — Teste instável: ChargesPage.test.tsx "COLLECTIONS vê Nova cobrança"

Origem: issue #945. Branch: `item/945-teste-instavel-charges-nova-cobranca`.
Tempos: especificar 4 · construir 22 · verificar 35 (regressão 34) · entregar 2

## 1. Objetivo

Confirmar, com medida, que o teste "COLLECTIONS completo vê Nova cobrança; só consulta não vê" deixou de ser instável depois da correção feita no item 892 (squash 828b7657), e encerrar a issue.

Fora do escopo: a tela, a permissão, o cache das consultas e outros testes instáveis.

## 2. Requisitos

- R1: o arquivo `ChargesPage.test.tsx` passa em 20 execuções isoladas e em 20 sob carga, com cobertura.
- R2: o teste continua provando o RF-COB-07: com `COLLECTIONS` completo o botão aparece; só com consulta, não.

## 3. Critérios de aceite

- CA1 (R1): 20 execuções seguidas do arquivo, sem outra carga, sem falha.
- CA2 (R1): 20 execuções com cobertura, 4 ao mesmo tempo (5 rodadas), sem falha de teste.
- CA3 (R2): as duas asserções do caso (botão presente e botão ausente) continuam no teste, sem nova tentativa (`retry`) nem tempo limite maior.

## 4. Plano técnico

- **Causa (já corrigida):** o segundo `setup` do caso começa com as permissões da primeira montagem no cache (`FULL`), e o teste lia o botão antes de a resposta `READ` chegar. Hoje o caso usa `waitFor` até o botão sair (comentário do dono na #945; visto no arquivo).
- **Recorrência:** nenhum `ChargesPage.test.tsx >` nos logs de falha do CI na `dev` desde 16/12/2026 (os 60 runs mais recentes, consultados em 23/12/2026).
- **Mudança de código:** nenhuma. Se o caso falhar em CA1 ou CA2, corrigir só o teste (D1).
- Dados, API, interface, segurança, textos: não mudam.
- **Telas que este item pode mudar:** nenhuma. Sem referências visuais.
- **Paralelo:** só `módulo: técnica`; o PR leva apenas este arquivo (salvo D1).
- **Risco:** 40 execuções locais não provam que a falha sumiu em qualquer carga; a ausência no CI desde a correção é a outra evidência.

## 5. Tarefas

Comandos em `frontend/`, cada um com limite de 20 minutos.

- [x] T1: 20 execuções isoladas — cobre CA1, CA3 — prova: `for i in $(seq 20); do npx vitest run src/features/charges/ChargesPage.test.tsx || echo FALHOU $i; done`
- [x] T2: 20 execuções sob carga — cobre CA2 — prova: 5 rodadas de 4 processos em paralelo de `npx vitest run src/features/charges/ChargesPage.test.tsx --coverage --coverage.reportsDirectory=<pasta temporária própria>`. Os limites de cobertura reprovam a saída com um arquivo só: vale a linha `Tests` (todos passaram), não o código de saída.
- [x] T3: comentar na #945 o resultado medido (quantas execuções, em que condição) — registro da evidência que o `Closes` encerra — prova: comentário na issue

## 6. Decisões

- D1: não mudar o código se T1 e T2 passarem: a causa foi achada e corrigida no item 892, e o dono escreveu na issue que ela pode fechar se não voltar a falhar. Se falhar, a correção é no próprio teste.
- D2: fechar pelo PR do item (só este arquivo), e não fechando a issue à mão: segue "um item, um PR" e deixa a medida registrada.
- D3: "sob carga" é cobertura com 4 processos ao mesmo tempo, não `npm run test:cov`: a suíte inteira do front não roda local (AGENTS.md, "Quem roda o quê"); o `test:cov` do CI do PR roda a suíte.

## 7. Construção

Medido no commit e501f742 (igual a `origin/dev`).

- T1: `npx vitest run src/features/charges/ChargesPage.test.tsx`, 20 de 20 execuções isoladas, 28/28 testes em cada uma, saída 0. CA3 conferido no arquivo: as duas asserções continuam, sem `retry` nem tempo limite maior.
- T2: o mesmo com `--coverage`, 20 de 20 execuções (5 rodadas de 4 em paralelo), 28/28 testes em cada uma.
- T3: https://github.com/ODevDosAnjos/CTCore/issues/945#issuecomment-8006919739
- Regressão: nenhum arquivo de código ou teste alterado; `lint` e `typecheck` não rodaram (nada a conferir).
- Desvios: nenhum.

## 8. Verificação

### Rodada 1 — OK — b686b13e2e71546e8a32705f26c1103ec040d52b

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | 20 execuções seguidas do arquivo nesta verificação, 28/28 testes em cada uma |
| CA2 | PASSOU | 20 execuções com `--coverage`, 5 rodadas de 4 em paralelo, 28/28 em cada uma |
| CA3 | PASSOU | caso lido no arquivo (linhas 454-464): botão presente e botão ausente (com `waitFor`), sem `retry` nem tempo limite próprio; o arquivo não mudou no item |

Comandos (em `frontend/`, commit e501f742 = `origin/dev`): `npm run lint`, `npm run typecheck`, `npm run build` OK; `npm run test:estrutura` 45 arquivos, 957 testes, todos passaram. Sem back-end, e2e nem visual: o item não altera código nem tela (diff: só este arquivo). `vitest related`: sem arquivo alterado.

Recorrência: logs dos 36 runs com falha entre os 60 mais recentes do `ci.yml` na `dev` (16/12 a 23/12) sem falha em `ChargesPage.test.tsx` (a única linha com o nome é saída de `stderr` de outro caso, em 16/12).

Achados obrigatórios: nenhum. Sugestões: nenhuma.

## 9. Entrega

- O que muda: só este arquivo. A instabilidade do caso "COLLECTIONS completo vê Nova cobrança" já tinha sido corrigida no item 892 (828b7657); aqui ficou a medida que permite encerrar a issue.
- Verificação (rodada 1, OK): 20 execuções isoladas e 20 com cobertura (4 em paralelo), 28/28 testes em todas, na construção e de novo na verificação; `lint`, `typecheck`, `build` e `test:estrutura` OK.
- Decisões: sem mudança de código (D1); "sob carga" é cobertura com 4 processos, não a suíte inteira (D3).
- Limitação: execuções locais não provam que a falha sumiu em qualquer carga; a outra evidência é não haver falha do arquivo nos logs do CI da `dev` de 16/12 a 23/12.
- Referências visuais regeradas: nenhuma. Back-end, e2e e visual não se aplicam.
