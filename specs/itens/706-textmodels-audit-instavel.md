# 706 — Teste TextModelsIT.audit instável: medir e estabilizar

Origem: issue #706. Branch: `item/706-textmodels-audit-instavel`.
Tempos: especificar 3 · construir 1 · verificar 1 (regressão 0) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Fechar a #706 com o motivo registrado: o teste instável não existe mais. A #920 (commit `5a3914e8`, PR #1050) removeu os textos da organização, e com eles o método `TextModelsIT.audit`, a ação de auditoria `texts.updated` e a gravação que o teste exercitava. O item não muda código nem teste.

Fora do escopo: medir ou corrigir outros testes que ordenam `audit_log` por `occurred_at` (nenhuma falha registrada neles nesta issue).

## 2. Requisitos

- R1: a base não tem mais o teste instável da issue nem o comportamento que ele provava, e isso fica registrado para o fechamento.

## 3. Critérios de aceite

- CA1 (R1): dado o código da `dev`, quando se busca `texts.updated` em `backend/src` e o método `audit` em `TextModelsIT`, então nada é encontrado.

## 4. Plano técnico

- Dados, API, interface, segurança: não muda. Telas que este item pode mudar: nenhuma.
- Código e testes: não mudam. O `TextModelsIT` atual tem só `noRoutes` (CA2 da #920: as rotas de textos da organização respondem 404).
- O PR leva só este arquivo, com `Closes #706`, e a descrição diz: 0 execuções das 20 pedidas, porque o teste foi removido pela #920; o log da falha original não foi guardado e não há como reproduzir.
- Riscos: nenhum.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: confirmar a remoção e registrar o resultado em "Construção" — cobre CA1. Prova: `git grep -n "texts.updated" -- backend/src` e `git grep -n "void audit" -- backend/src/test/java/br/com/ctcore/mail/TextModelsIT.java` sem resultado.

## 6. Decisões

- D1: fechar sem medir nem mudar código, porque o teste foi removido junto com a funcionalidade (#920). Alternativa: recriar o teste para medir, rejeitada por não haver mais gravação nem auditoria de textos para provar.
- D2: o comentário do dono de 25/11/2026 (reavaliar depois da #701) fica sem efeito: não há teste a reavaliar, então o item não espera a #701.

## Construção

- T1: nenhum código ou teste alterado; só este arquivo. `git grep -n "texts.updated" -- backend/src` sem resultado (saída 1); `git grep -n "void audit" -- backend/src/test/java/br/com/ctcore/mail/TextModelsIT.java` sem resultado (saída 1). O arquivo `TextModelsIT.java` existe e tem `noRoutes`; a remoção é a do commit `5a3914e8` (#920, PR #1050).
- Regressão: não se aplica (diff sem código nem teste); `lint`, `typecheck` e testes não foram rodados.

## Verificação

### Rodada 1 — OK — 574c6848d076fc077b063028eacabd12068ac570

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | `git grep -n "texts.updated" -- backend/src` sem resultado (saída 1); `git grep -n "void audit" -- backend/src/test/java/br/com/ctcore/mail/TextModelsIT.java` sem resultado (saída 1). O arquivo existe e só tem `noRoutes`. |

Comandos e conferências:

- Os dois `git grep` acima.
- `git merge-base --is-ancestor 5a3914e8 origin/dev` → saída 0; o diff desse commit (#920, PR #1050) mostra a saída dos testes antigos de `TextModelsIT`.
- `git diff --name-status` contra a base: só este arquivo.
- Regressão: `lint`, `typecheck`, `build` e testes não se aplicam (nenhum código nem teste mudou; nenhum lado tocado). Nada de tela, então sem e2e nem visual. O CI do PR roda na entrega.
- Card: o pedido de medir 20 execuções perdeu o objeto, porque o teste não existe mais (D1); o comentário do dono (reavaliar e fechar se resolvido) não é contrariado.

Achados obrigatórios: nenhum. Sugestões: nenhuma.

Resultado: **OK**.

## Entrega

- O que muda: só este arquivo. A #706 é fechada com o motivo registrado: o teste instável não existe mais na `dev`.
- Por que: a #920 (commit `5a3914e8`, PR #1050) removeu os textos da organização, com o método `TextModelsIT.audit`, a ação `texts.updated` e a gravação que o teste exercitava. Não há o que medir nem o que estabilizar.
- Como foi verificado: rodada 1 da verificação, `OK`, estado `574c6848`. `git grep -n "texts.updated" -- backend/src` e `git grep -n "void audit"` no `TextModelsIT.java` sem resultado; `TextModelsIT` tem só `noRoutes`.
- Medição pedida pela #706 (20 execuções): 0 execuções, porque o teste foi removido pela #920. O log da falha original não foi guardado e não há como reproduzir.
- Decisões: D1 e D2 em "Decisões" (fechar sem medir nem mudar código; o comentário do dono sobre reavaliar após a #701 não se aplica).
- Regressão: não se aplica (diff sem código nem teste). `lint`, `typecheck` e testes não rodaram. O CI do PR roda na entrega.
- Limitações: nenhuma. O arquivo `specs/backlog.md` não existe mais (o backlog são as issues do GitHub), então não há linha de backlog para marcar.
