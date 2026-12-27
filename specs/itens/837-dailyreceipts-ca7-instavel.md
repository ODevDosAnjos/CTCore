# 837 — Teste instável: DailyReceiptsPage CA7 falha na suíte completa do front-end

Origem: issue #837 (técnica, marco Manutenção · Dívida técnica, autor `ODevDosAnjos`). Branch: `item/837-dailyreceipts-ca7-instavel`.
Tempos: especificar 2 min · construir 19 min · verificar 22 min (regressão 7 min) · entregar 3 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Estabilizar o caso "CA7: com todas as unidades pede a unidade…" de `DailyReceiptsPage.test.tsx`, que falhou sob carga (itens 656, 658 e 123) e passa isolado, para o CI dos PRs não parar por ele. A issue tem também uma ocorrência do caso "#912 CA9" no mesmo arquivo (verificação da #919), que entra na medição (D3).

Fora do escopo: código de produção e MSW; a ocorrência do `AccountPage.test.tsx` comentada na issue (já é a #851); `testTimeout`, `retry`, `maxWorkers` e a migração geral para relógio fixo (#693).

Hipótese lida no código, a confirmar na T1 (H1): enquanto `/units/reachable` carrega, `useUnitScope` devolve `selected = null` e `allUnits = false`, e `DailyReceiptsPage` já mostra "Escolha uma Unidade", sem o seletor. O caso espera esse texto e busca o `combobox` "Unidade" com `getByRole`, sem esperar. Com a resposta das unidades atrasada, o texto aparece antes do seletor e o caso falha. O arquivo passa 13 de 13 isolado (24/12/2026).

## 2. Requisitos

- R1: a causa da falha do CA7 é demonstrada ao forçar o mecanismo, com a primeira linha do erro registrada (D1).
- R2: o caso espera o seletor de unidade, com a unidade a escolher, antes de usá-lo, mantendo o que já confere (texto de escolha, nenhum pedido antes da escolha, `unitId=u2` depois), sem retry, tempo maior nem espera fixa (D2).
- R3: o "#912 CA9" é medido; só é alterado se a medição demonstrar a causa (D3).
- R4: o arquivo passa em execuções repetidas.

## 3. Critérios de aceite

- CA1 (R1): dado o teste atual e a resposta de `/units/reachable` atrasada (alteração temporária), quando o CA7 roda, então "Construção" registra se falhou, a primeira linha do erro e a conclusão; a alteração temporária não fica no diff.
- CA2 (R2): dado o mesmo atraso, quando o CA7 corrigido roda, então passa; o diff não traz `retry`, `testTimeout`, `maxWorkers`, `timeout` nem `setTimeout` novos e não remove asserção.
- CA3 (R3): dado o arquivo atual, quando os casos "#912 CA9" rodam com o mesmo atraso e sob carga, então "Construção" registra resultado e duração, e o que foi alterado (ou "nada").
- CA4 (R4): dado o arquivo corrigido, quando a pasta `features/charges` roda 10 vezes seguidas, então `DailyReceiptsPage.test.tsx` passa nas 10.

O "10 de 10 na suíte completa" da issue fecha no job `frontend` do CI do PR (D4).

## 4. Plano técnico

- Dados, API, segurança: não mudam. Interface: não muda; nenhum componente é alterado. Telas que este item pode mudar: nenhuma.
- Arquivo (visto): `frontend/src/features/charges/DailyReceiptsPage.test.tsx`, caso "CA7: com todas as unidades pede a unidade…" (e os "#912 CA9" só se a medição pedir). A função `setup` já monta o handler de `/api/v1/units/reachable`.
- Correção de H1: no lugar de `screen.getByRole("combobox", { name: "Unidade" })`, esperar a opção "Norte" (`await screen.findByRole("option", { name: "Norte" })`) ou o próprio seletor com `findByRole`, e só então `selectOptions`. A espera do texto e o `expect(calls).toHaveLength(0)` continuam.
- Forçar H1: `delay` do MSW (500 ms bastam para abrir a janela) no handler de `units/reachable`, temporário.
- "#912 CA9": não há mensagem de erro. Suspeitas a medir: o mesmo atraso das unidades e a duração sob carga contra o `testTimeout` de 20 s; registrar a duração e decidir pela medição.
- Reuso: `findByRole` da Testing Library, `asyncUtilTimeout` de 10 s de `src/test/setup.ts`; padrão da #822 (`specs/itens/822-newannouncementpage-ca25-instavel.md`).
- Riscos: a causa real no CI ser outra; aí a falha volta e a evidência nova vai para a issue de instabilidade (`AGENTS.md`, Autonomia 2).

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: forçar H1 no teste atual e medir os "#912 CA9" (com o atraso e sob carga), registrando erros e durações — cobre CA1, CA3 — prova: `cd frontend && npx vitest run src/features/charges/DailyReceiptsPage.test.tsx`
- [x] T2: corrigir o CA7 (e o "#912 CA9", só com causa demonstrada), repetir a forçagem sobre o teste corrigido e retirá-la — cobre CA2 — prova: `cd frontend && npx vitest run src/features/charges/DailyReceiptsPage.test.tsx`
- [x] T3: rodar 10 vezes a pasta `charges`, e `lint` e `typecheck` — cobre CA4 — prova: `cd frontend && for i in $(seq 10); do npx vitest run src/features/charges || break; done && npm run lint && npm run typecheck`

## 6. Decisões

- D1: a causa é medida forçando o mecanismo, e não pela suíte inteira, que não roda mais local (`AGENTS.md`, 22/12/2026). Alternativa descartada: `npm test` repetido até falhar.
- D2: corrige-se a espera no teste; nada de retry ou tempo maior. A tela mostrar "Escolha uma Unidade" enquanto as unidades carregam é defeito de tela, fora deste item técnico (módulo técnica, sem tela); alternativa descartada: mudar `DailyReceiptsPage.tsx` aqui.
- D3: o "#912 CA9" entra porque o dono o registrou nesta issue e é o mesmo arquivo; sem causa demonstrada, fica como está e a ocorrência fica registrada aqui. Alternativa descartada: issue nova.
- D4: o "passa 10 de 10 na suíte completa" é provado pelas repetições da pasta (local) mais o CI do PR; o que só o CI prova fica "NÃO CONFERIDO", sem impedir o `OK` (`AGENTS.md`, Autonomia 2).
- Suposição: as três ocorrências do CA7 são da janela H1. Nenhuma guardou a mensagem de erro; se a T1 não reproduzir, a causa é outra e a construção mede a duração do caso sob carga antes de mudar qualquer coisa.

## Construção

A sessão encontrou o atraso temporário da T1 já aplicado no teste (construção interrompida, sem nada marcado); ele foi usado na medição e retirado no fim.

- T1 — arquivos: `frontend/src/features/charges/DailyReceiptsPage.test.tsx` (só o atraso temporário, `delay(500)` em `units/reachable`) — prova: `npx vitest run src/features/charges/DailyReceiptsPage.test.tsx --reporter=verbose` → 1 falhou, 12 passaram. Falhou o CA7, primeira linha: `TestingLibraryElementError: Unable to find an accessible element with the role "combobox" and name "Unidade"`. Conclusão: H1 confirmada. "#912 CA9" com o atraso: os 4 passaram (718 a 872 ms). Sob carga (atraso, pasta `features/charges` inteira, 164 de 164): os 4 passaram, 684 a 974 ms, longe do limite de 20 s. "#912 CA9": nada alterado (D3, sem causa demonstrada).
- T2 — arquivos: o mesmo; o CA7 passou a esperar o seletor com `findByRole` — prova: com o atraso, mesmo comando → 13 de 13 (CA7 em 692 ms); na pasta inteira com o atraso → 164 de 164. Atraso retirado; o diff tem só essa linha.
- T3 — prova: 10 execuções seguidas de `npx vitest run src/features/charges` → 10 de 10, 164 de 164 em cada, `DailyReceiptsPage.test.tsx` 13 de 13; `npm run lint` e `npm run typecheck` → sem erro.

Testes do item: os da T3 → passam. Regressão e suíte completa não rodam nesta fase (CI).
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-24, estado 509879594c57e5ad39e2c99ac41c8463b30e41d9

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Cópia temporária do teste da base com `delay` de 500 ms em `units/reachable`: 1 falhou, 12 passaram; falhou o CA7 com `TestingLibraryElementError: Unable to find an accessible element with the role "combobox" and name "Unidade"`. A forçagem não está no diff. |
| CA2 | PASSOU | Mesmo atraso em cópia do teste corrigido: 13 de 13 (CA7 em 915 ms). O diff é uma linha (`getByRole` para `await findByRole`), sem retry, tempo novo nem asserção removida. |
| CA3 | PASSOU | "Construção" registra resultado, duração e "nada alterado". Com o atraso, os 4 "#912 CA9" passaram aqui (816 a 1958 ms). |
| CA4 | PASSOU | `npx vitest run src/features/charges` 10 vezes seguidas: 164 de 164 em cada, `DailyReceiptsPage.test.tsx` 13 de 13 nas 10. |

Comandos (em `frontend/`): `npm run lint`, `npm run typecheck`, `npm run build` → sem erro; `npm run test:estrutura` → 45 arquivos, 960 de 960; `npx vitest related src/features/charges/DailyReceiptsPage.test.tsx --run` → 13 de 13. As cópias temporárias da forçagem foram apagadas. E2e e visual não se aplicam (nenhuma tela muda). A suíte completa (10 de 10 da issue) é do CI do PR (D4).
Achados: nenhum.

## Entrega

Muda só o teste `DailyReceiptsPage.test.tsx` (CA7): `user.selectOptions(screen.getByRole(...))` virou `user.selectOptions(await screen.findByRole(...))`. Sem retry, sem tempo novo, sem asserção removida. Causa: o seletor "Unidade" só aparece depois que a consulta `units/reachable` responde; com carga na suíte, o `getByRole` rodava antes. Verificado na rodada 1 (estado `509879594c57e5ad39e2c99ac41c8463b30e41d9`): CA1 a CA4 passaram; 10 execuções seguidas de `src/features/charges` com 164 de 164 em cada.

Limitação: a prova de "10 de 10 na suíte completa do front-end" é do CI do PR (D4), não local.

Regressão local: não rodada nesta fase; a base (`origin/dev`) não avançou desde a branch, então vale a da verificação.
