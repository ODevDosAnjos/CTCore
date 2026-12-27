# 749 — Teste instável: AgendaPage CA15 falha na suíte completa do front-end

Origem: issue #749. Branch: `item/749-agendapage-ca15-instavel`.
Tempos: especificar 2 · construir 9 · verificar 9 (regressão 3, 1 rodada) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O caso "CA15: carregando, vazio, erro com Tentar de novo e sem permissão" de `AgendaPage.test.tsx` passa a provar o carregamento da própria Agenda, sem depender de qual "Carregando…" aparece primeiro, e a estabilidade dele é medida com execuções repetidas.

Fora do escopo: código de produção, os outros casos do arquivo, `setup.ts`, a configuração do Vitest e a suíte inteira local.

O que se sabe (lido no código e medido na especificação, com um teste temporário apagado):

- O `findByText("Carregando…")` do caso acha o carregamento da **sessão**, fora do `<main>`, com zero pedidos a `/api/v1/agenda`. O `release()` roda antes de a Agenda pedir qualquer coisa: a trava posta pela #724 não segura nada, e o caso não prova o "carregando" da tela.
- Não há corrida no resto do caso hoje: com 300 ms de atraso em sessão, unidades ou permissões, o botão "Tentar de Novo" continua no documento e há um só pedido antes do clique.
- A causa das duas falhas de 27/11 **não está identificada**: não há mensagem de erro registrada, e a tela e as consultas mudaram depois (#889, #908, #909).

## 2. Requisitos

- R1: o caso só libera a resposta depois de a Agenda ter feito o pedido e de o "Carregando…" dela estar visível dentro do `<main>`.
- R2: o caso continua provando vazio, erro com "Tentar de Novo" e a recuperação, sem asserção removida, `retry` do teste, espera por tempo nem limite maior.
- R3: a estabilidade é medida com execuções repetidas, isoladas e sob carga, e o resultado fica registrado na #749.

## 3. Critérios de aceite

- CA1 (R1): dado a `AgendaPage` sem o `LoadingState` no carregamento (mutação temporária), quando o caso roda, então falha (hoje deve passar, pois acha o da sessão); com o código de produção intacto, passa.
- CA2 (R2): dado o diff do item, quando lido, então as asserções atuais do caso continuam e não há `retry`, `setTimeout` nem tempo limite novo.
- CA3 (R3): dado o arquivo do teste, quando roda 20 vezes seguidas sem outra carga e 20 vezes com cobertura (5 rodadas de 4 processos), então o caso passa nas 40.

A estabilidade na suíte completa é provada pelo job `frontend` do CI (regra 2 de "Autonomia"); a suíte inteira não roda local.

## 4. Plano técnico

- Dados: não muda.
- API: não muda.
- Interface: não muda. Telas que este item pode mudar: nenhuma (sem referências visuais).
- Segurança: não se aplica.
- Arquivos: só `frontend/src/features/agenda/AgendaPage.test.tsx`, o caso "CA15: carregando, vazio, erro..." (1 arquivo contável). Trocar o `findByText("Carregando…")` por:
  - `await waitFor(() => expect(calls).toHaveLength(1));` (`calls` já é preenchido pelo handler de `setup`, antes da trava);
  - `expect(within(screen.getByRole("main")).getByText("Carregando…")).toBeInTheDocument();` e então `release()`.
- Reuso: `calls`, `within` e `waitFor`, já no arquivo.
- Riscos: nenhum em produção. Só `módulo: técnica`; o #701, em andamento, mexe em ITs do back-end, sem arquivo em comum.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

Comandos em `frontend/`, cada um com limite de 20 minutos.

- [x] T1: esperar o pedido da Agenda e o "Carregando…" dentro do `<main>` antes do `release()` — cobre CA1, CA2 — prova: `npx vitest run src/features/agenda/AgendaPage.test.tsx -t "CA15: carregando"`, mais uma execução com a mutação temporária em `AgendaPage.tsx` (`status === "loading" ? undefined`), desfeita em seguida e não commitada; `npm run lint` e `npm run typecheck`.
- [x] T2: medir o arquivo 20 vezes isolado — cobre CA3 — prova: `for i in $(seq 20); do npx vitest run src/features/agenda/AgendaPage.test.tsx || echo FALHOU $i; done`
- [x] T3: medir o arquivo 20 vezes sob carga — cobre CA3 — prova: 5 rodadas de 4 processos em paralelo de `npx vitest run src/features/agenda/AgendaPage.test.tsx --coverage --coverage.reportsDirectory=<pasta temporária própria>`. Com um arquivo só os limites de cobertura reprovam a saída: vale a linha `Tests`, não o código de saída.
- [x] T4: comentar na #749 o medido (execuções, condição, resultado, o que foi achado sobre o "Carregando…" e que a causa de 27/11 não foi identificada) — registro da evidência que o `Closes` encerra (CA3) — prova: comentário na issue

## 6. Decisões

- D1: corrigir o passo do "carregando", mesmo sem ligação provada com as falhas de 27/11: o caso hoje não prova o que diz. Alternativa descartada: só medir e fechar, como na #945.
- D2: sem reproduzir a falha, a issue fecha pela medição, que o "Pronto quando" aceita ("ou a falha é medida"). Se algum caso falhar em T2 ou T3, guardar a mensagem e a duração, e corrigir só o teste pela causa vista, sem retry nem limite maior.
- D3: esperar pelo pedido (`calls`) em vez de esperar o cabeçalho "Agenda": o pedido é o que a trava segura. Alternativa descartada: ajudante novo em `src/test/`, para um uso só.
- Suposição: as falhas de 27/11 foram lentidão sob carga na suíte inteira (com 11 ou 6 processos; hoje são 3 por agente). Se voltar a falhar no CI depois do merge, a ocorrência vai para uma issue `técnica` com a mensagem de erro.

## Construção

- T1 — arquivos: `frontend/src/features/agenda/AgendaPage.test.tsx` — prova: `npx vitest run src/features/agenda/AgendaPage.test.tsx -t "CA15: carregando"` → 1 passou; com a mutação `status === "loading" ? undefined` → falhou ("Unable to find an element with the text: Carregando…"); mutação desfeita (`AgendaPage.tsx` sem diff); `npm run lint` e `npm run typecheck` → saída 0.
- T2 — prova: arquivo 20 vezes seguidas, sem outro processo `node` ou `java` no início (CPU 11%) → 20 de 20 com 26/26, 6 a 9 s por execução.
- T3 — prova: 5 rodadas de 4 processos com `--coverage` → 20 de 20 com 26/26, 22 a 25 s por execução.
- T4 — comentário na #749 (issuecomment-8028175397).
Testes do item: os de T1 a T3, todos verdes. Regressão: não roda nesta fase.
Arquivos contáveis: 1.
Desvios: o CA1 supunha que o caso antigo passaria com a mutação; ele também falhou (uma execução), porque o "Carregando…" achado já tinha saído do documento na asserção (`element could not be found in the document`). O caso novo falha com a mutação e passa com o código intacto, como o CA1 pede.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado 54ed93c8d16e05b5bac94b00847f96714284d0b4

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Mutação aplicada só na transformação do Vite (config temporária fora do repositório, sem tocar no arquivo): `status === "loading" ? undefined` → o caso falhou ("Unable to find an element with the text: Carregando…"). Código intacto → arquivo 26/26 |
| CA2 | PASSOU | diff: troca só o `findByText` por `waitFor` do pedido e `getByText` dentro do `<main>`; demais asserções mantidas; sem `retry`, `setTimeout` nem limite novo |
| CA3 | PASSOU | repetido nesta rodada: 20 de 20 isolado (26/26) e 20 de 20 com `--coverage` (5 rodadas de 4 processos, 26/26) |

Comandos (em `frontend/`): `npm run lint`, `npm run typecheck`, `npm run build` → saída 0; `npm run test:estrutura` → 45 arquivos, 959 testes passaram; `npx vitest related src/features/agenda/AgendaPage.test.tsx --run` → 26/26. Back-end não tocado; item sem tela (e2e e visual não se aplicam).
Achados: nenhum.

## Entrega

- O caso "CA15: carregando, vazio, erro com Tentar de novo e sem permissão" de `AgendaPage.test.tsx` espera o pedido a `/api/v1/agenda` (`calls`) em vez do texto "Carregando…" achado fora do `<main>`, e lê os estados dentro do `<main>`. Só o arquivo de teste muda; nenhum código de produção.
- Verificação: rodada 1 `OK` (estado `54ed93c8`). Mutação de carregamento reprova o caso; código intacto passa 26/26. Estabilidade medida: 20 de 20 isolado e 20 de 20 com `--coverage` em 4 processos, 26/26 em todas.
- Decisão do agente (D2, D3, na especificação): sem reproduzir a falha de 27/11, a issue fecha pela medição, que o "Pronto quando" aceita. Sem retry nem limite maior de tempo.
- Limitação: a causa das duas falhas de 27/11 não foi identificada (não havia mensagem registrada). Se voltar a falhar no CI depois do merge, a ocorrência vai para issue `técnica` com a mensagem de erro.
- Regressão local: não rodou nesta fase; a base (`origin/dev`) não avançou desde a verificação.
- Backlog: `specs/backlog.md` não existe no projeto (a fila são as issues do GitHub); nada a marcar.
