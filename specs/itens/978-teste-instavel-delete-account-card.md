# 978 — Técnica · DeleteAccountCard: teste do 403 é instável

Origem: issue #978. Branch: `item/978-teste-instavel-delete-account-card`.
Tempos: especificar 3 · construir 3 · verificar 8 (regressão 6, 1 rodada) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

`DeleteAccountCard.test.tsx` deixa de depender da ordem em que a sessão e a resposta do pedido de exclusão chegam: o caso "sem permissão: 403" passa de forma estável, e o CI dos PRs para de falhar por ele.

Fora do escopo: código de produção; outros arquivos de teste, inclusive `PortalStates.test.tsx` (D3).

Causa (lida no código e medida): `setup` monta o cartão sem esperar a sessão, o que o app nunca faz (`RequireSession` só monta a tela com a sessão pronta). A consulta sai com o vínculo vazio na chave (`useQueryScope`) e o 403 mostra "Você Não Tem Acesso"; quando a sessão chega, a chave muda, a consulta recomeça e o cartão volta a "Carregando". Se isso acontece entre o `findByText` e a asserção (linha 76), o elemento achado já saiu do documento. Prova na especificação, com a sessão atrasada 100 ms num caso temporário (apagado): 1 pedido feito quando o texto apareceu, 2 no total, e o elemento achado desligado do documento. É a mesma corrida do #967.

## 2. Requisitos

- R1: no teste, o `DeleteAccountCard` só é montado com a sessão pronta, como no app, e `setup` só retorna com o cartão montado.
- R2: a espera depende do estado da tela e da sessão, não de tempo; nenhuma asserção existente é removida ou afrouxada.

## 3. Critérios de aceite

- CA1 (R1): dado a sessão respondendo 100 ms depois e a rota respondendo 403, quando "Você Não Tem Acesso" aparece e passam mais 500 ms, então o mesmo elemento continua no documento e a rota foi pedida uma única vez (hoje: elemento desligado e 2 pedidos).
- CA2 (R2): dado o arquivo do teste, quando roda 10 vezes seguidas local, então os 14 casos passam nas 10, sem espera por tempo no código commitado.

A estabilidade na suíte completa é provada pelo job `frontend` do CI (regra 2 de "Autonomia"); a suíte inteira não roda local.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma.
- Segurança: não se aplica.
- Arquivos: só `frontend/src/features/account/DeleteAccountCard.test.tsx`, função `setup` (1 arquivo contável).
  - Criar no teste o componente `Ready`, igual ao de `StepStudent.test.tsx` (só renderiza os filhos com `useSession().state.status === "ready"`), em volta do `ToastProvider`, dentro do `SessionProvider`.
  - No fim do `setup`, `await screen.findByRole("heading", { name: "Excluir Minha Conta" })`: o título do cartão existe nos quatro estados, e o caso "carregando" lê o `status` sem esperar logo depois do `setup`. O retorno do `render` não é usado por nenhum caso.
- Reuso: `useSession` de `@/features/auth/SessionProvider`; o padrão `Ready` do #967.
- Riscos: nenhum em produção. Com o título também no diálogo, a busca por `heading` no `setup` roda antes de o diálogo abrir, então não há ambiguidade.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: montar o cartão só com a sessão pronta e esperar o título no `setup` — cobre CA1, CA2. Prova de CA1, temporária e não commitada: no `setup`, atrasar o handler de `/api/v1/auth/session` em 100 ms; no caso, contar os pedidos à rota, achar o texto, esperar 500 ms e conferir `isConnected` do elemento e a contagem. Prova de CA2, de dentro de `frontend/`: `npx vitest run src/features/account/DeleteAccountCard.test.tsx` 10 vezes, mais `npm run lint` e `npm run typecheck`.

## 6. Decisões

- D1: corrigir na montagem do teste, não só trocar a asserção do caso 403 por `waitFor`: a troca deixaria os outros casos (diálogo, erro) sujeitos a recarregar no meio. Alternativa descartada: mudar o `useApiQuery` para esperar a sessão, porque no app o `RequireSession` já garante isso.
- D2: `Ready` fica repetido no arquivo (3 linhas) em vez de virar ajudante em `src/test/`, para não mexer no teste do #967. Vale extrair num terceiro uso.
- D3 (suposição): a falha de `PortalStates.test.tsx > /conta?aba=meus-dados > sem permissão no 403`, citada no comentário de 22/12, fica fora: ela monta o `App` inteiro, com o guarda de sessão, e busca outra rota (`/portal/info`), então não é esta causa. A ocorrência segue registrada na issue; se voltar depois deste item, vira issue própria.

## Construção

- T1 — arquivos: `frontend/src/features/account/DeleteAccountCard.test.tsx` (`Ready` e espera do título no `setup`) — prova CA1: cópia temporária do teste com a sessão atrasada 100 ms (apagada depois) → antes da correção `conectado false pedidos 2` (falhou); depois, passou. Prova CA2: `npx vitest run src/features/account/DeleteAccountCard.test.tsx` 10 vezes → 14 casos passaram nas 10.
Testes do item: o comando acima → 10/10; `npm run lint` e `npm run typecheck` → verdes.
Desvios: nenhum.
Arquivos contáveis: 1.

## Verificação

### Rodada 1 — OK — 22/12/2026, estado dc2e978964bc35afd93a30a3c3f72527bd51997b

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | cópia temporária com a sessão atrasada 100 ms, contando pedidos e conferindo `isConnected` após 500 ms (apagada depois): com a correção, o caso 403 passou; a versão de `origin/dev` falhou com `[false, 2]` em vez de `[true, 1]` |
| CA2 | PASSOU | `npx vitest run src/features/account/DeleteAccountCard.test.tsx --maxWorkers=2`, 10 vezes seguidas: 14/14 nas 10; o código commitado não tem espera por tempo e nenhuma asserção foi removida ou afrouxada |

Comandos (em `frontend/`): as 10 execuções acima; `npm run lint`, `npm run typecheck`, `npm run build` e `npm run test:estrutura` (45 arquivos, 971 testes) verdes; `npx vitest related src/features/account/DeleteAccountCard.test.tsx --run` 14/14. Back-end não tocado; e2e e visual não se aplicam (nenhuma tela muda). Suíte inteira do front: job `frontend` do CI.
Instáveis: nenhum.
Achados: nenhum.

## Entrega

- O que muda: só `DeleteAccountCard.test.tsx`. O cartão passa a montar dentro de um `Ready` que espera a sessão ficar pronta (como o `RequireSession` do app), e o `setup` espera o título "Excluir Minha Conta" antes de cada caso. Nenhuma asserção é removida ou afrouxada; nenhuma espera por tempo.
- Verificação: rodada 1 OK (estado `dc2e978964bc35afd93a30a3c3f72527bd51997b`). CA1 provado com a versão atrasada da sessão (a de `origin/dev` falha, a corrigida passa); CA2 com 10 execuções seguidas, 14/14 em cada.
- Regressão local: `lint`, `typecheck`, `build`, `test:estrutura` e `vitest related` verdes (ver Verificação). Sem falha de regressão a registrar.
- Backlog: o repositório não tem arquivo de backlog (`AGENTS.md`, "Backlog"); a situação do item fica no PR e na issue, não em arquivo.
- Decisões: nenhuma.
