# 822 — Teste instável: NewAnnouncementPage CA25 falha na suíte completa do front-end

Origem: issue #822 (técnica, marco Manutenção · Dívida técnica, autor `ODevDosAnjos`). Branch: `item/822-newannouncementpage-ca25-instavel`.
Tempos: especificar 3 min · construir 17 min · verificar 19 min (regressão 17 min; 1 rodada) · entregar 1 min

<!-- Fase 2: especificação. -->

## 1. Objetivo

Estabilizar o caso "CA25: o campo de agendamento só aparece em Agendar; enviar leva a /comunicados com a confirmação" de `NewAnnouncementPage.test.tsx`, que falhou 3 vezes na suíte completa (itens 647, 653 e 656) e passa isolado, para o CI não gastar um ciclo com falha falsa.

Fora do escopo: comportamento de tela (inclusive o tempo do aviso), os outros três casos "CA25" do arquivo, a `OrganizationAnnouncementDialog` citada na issue, `testTimeout`/`retry`/`maxWorkers` e a migração geral para relógio fixo (#693).

## 2. Requisitos

- R1: a causa da falha é medida (espera, animação ou relógio), com o mecanismo reproduzido e a primeira linha do erro registrada (D1).
- R2: a causa é corrigida no teste, mantendo o que o caso já confere (campo de agendamento, ida à lista, aviso "Comunicado enviado.", nenhum `status` sobrando e o corpo enviado), sem retry nem tempo maior (D2).
- R3: o caso passa em execuções repetidas.

## 3. Critérios de aceite

- CA1 (R1): dada cada hipótese do plano, quando é forçada localmente por uma alteração temporária, então "Construção" registra se o caso falha, a primeira linha do erro e a conclusão; a alteração temporária não fica no diff.
- CA2 (R2): dada a causa forçada da mesma forma, quando o caso corrigido roda, então passa; o diff não traz `retry`, `testTimeout`, `maxWorkers`, `timeout` nem `setTimeout` novos e não remove asserção.
- CA3 (R3): dado o arquivo corrigido, quando roda 10 vezes seguidas junto com a pasta `announcements`, então o caso passa em todas.
- CA4 (R3): dado o CI do PR, quando o job `frontend` roda a suíte inteira, então o caso passa (D3).

## 4. Plano técnico

- Dados, API, segurança: não mudam. Interface: não muda; nenhum componente é alterado.
- Telas que este item pode mudar: nenhuma.
- Arquivo (visto): `frontend/src/features/announcements/NewAnnouncementPage.test.tsx`, o caso citado no Objetivo (perto da linha 376).
- Hipótese A (relógio, a mais provável; não é fato): o aviso de sucesso some sozinho depois de `TOAST_MS` = 5000 ms de relógio real (`src/components/ui/toast.tsx`, `ToastRow`). O caso só o confere depois de `findByRole("heading", { name: /^Comunicados$/i })`, que pode esperar até 10 s; sob carga, `toast-live` já está vazio. Correção: conferir o aviso logo depois do clique (`await screen.findByText("Comunicado enviado.")` dentro de `toast-live`), antes do título da lista. Para forçar: espera temporária de 5,1 s entre o clique e a asserção.
- Hipótese B (espera): `expect(screen.queryByRole("status")).toBeNull()` corre logo depois do estado vazio, e outra peça com `role="status"` (ex.: carregando do seletor de unidade, `UnitMenu`, ou da lista, `states.tsx`/`QueryPage.tsx`) ainda está na tela. Correção: `await waitFor(...)` em volta da asserção. Para forçar: atraso temporário com `delay` nos handlers MSW das consultas da lista.
- Hipótese C (duração): o caso estoura o `testTimeout` de 20 s (2,2 s isolado; digita três campos tecla a tecla). Só vale se a medição sob carga mostrar; correção: `user.paste` nos textos, como na #724.
- Corrige-se o que a medição mostrar. Sem reprodução sob carga, A e B entram assim mesmo se o mecanismo for demonstrado ao forçar, porque só trocam a ordem e a espera (D1).
- Reuso: `findByText`/`waitFor`/`within` da Testing Library; `asyncUtilTimeout` de 10 s de `src/test/setup.ts`; padrão da #724.
- Riscos: a causa real ser outra e a falha voltar no CI (aí se registra na issue de instabilidade, AGENTS.md, Autonomia 2).

## 5. Tarefas

- [x] T1: forçar as hipóteses A e B (e medir a duração do caso sob carga, para a C) e registrar a primeira linha de cada erro — cobre CA1 — prova: `cd frontend && npx vitest run src/features/announcements/NewAnnouncementPage.test.tsx -t "o campo de agendamento"`
- [x] T2: corrigir o caso conforme a medição e repetir a forçagem sobre o teste corrigido — cobre CA2 — prova: `cd frontend && npx vitest run src/features/announcements/NewAnnouncementPage.test.tsx`
- [x] T3: rodar 10 vezes a pasta `announcements`, e `lint` e `typecheck` — cobre CA3 — prova: `cd frontend && for i in $(seq 10); do npx vitest run src/features/announcements || break; done && npm run lint && npm run typecheck`

CA4 é do CI do PR, na entrega; não é tarefa da construção.

## 6. Decisões

- D1: a causa é medida forçando cada mecanismo, e não pela suíte inteira, que não roda mais local em nenhuma fase (AGENTS.md, decisão de 22/12/2026). Alternativa descartada: rodar `npm test` repetido até falhar.
- D2: nada de retry, tempo maior nem `TOAST_MS` diferente no teste; corrige-se a ordem e a espera. Alternativa descartada: relógio falso para o aviso, que complica o `userEvent` sem ganho.
- D3: o "passa em execuções repetidas da suíte inteira" da issue é provado pelas repetições da pasta (local) mais o CI do PR; o que só o CI prova fica "NÃO CONFERIDO" na verificação, sem impedir o `OK` (AGENTS.md, Autonomia 2).
- D4: o caso é o "o campo de agendamento só aparece em Agendar", nomeado na ocorrência do item 656; as outras duas ocorrências só dizem "CA25". Os outros casos "CA25" só mudam se a medição mostrar falha neles.
- Suposição: as três falhas são do mesmo caso. Nenhuma guardou a mensagem de erro, e o teste mudou desde então (rótulos, rota, tipos), mas as asserções de aviso e de `status` continuam; se a causa for outra, o CI volta a falhar e a evidência nova orienta a correção.

## Construção

- T1 — arquivos: nenhum no diff (alterações temporárias em `NewAnnouncementPage.test.tsx`, desfeitas) — prova: `npx vitest run src/features/announcements/NewAnnouncementPage.test.tsx -t "o campo de agendamento"` com cada forçagem:
  - A (relógio), espera de 5,1 s antes do título da lista: **falhou**. Primeira linha: `Error: expect(element).toHaveTextContent()` (esperado "Comunicado enviado.", recebido vazio). Causa confirmada.
  - B (espera), `units/reachable` com atraso de 8 s e, em separado, a lista com atraso de 3 s: passou nos dois. Não reproduzida; a asserção de `status` ficou como está.
  - C (duração), com 12 processos ocupando os 12 núcleos: o caso passou em 14705 ms (limite de 20 s). Sem estouro medido; nada mudou. A mesma medição mostra que sob carga o trecho entre o clique e a lista pode passar dos 5 s do aviso.
- T2 — arquivos: `frontend/src/features/announcements/NewAnnouncementPage.test.tsx` (o aviso é conferido logo após o clique, antes do título da lista) — prova: a forçagem A repetida sobre o teste corrigido → passou; arquivo inteiro → 30 de 30. Sem `retry`, `timeout` ou `setTimeout` novos; nenhuma asserção removida.
- T3 — prova: `npx vitest run src/features/announcements` 10 vezes → 62 de 62 nas 10; `npm run lint` e `npm run typecheck` → sem erro.

Testes do item: os de cima, todos verdes.
Desvios: nenhum.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado 4e23a948d0e502c6731fbc4d59c6bf29665d9ed9

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | "Construção" registra A, B e C com resultado, primeira linha do erro e conclusão; A reproduzida na verificação (teste da base com 5,1 s falha em `toHaveTextContent()`, recebido vazio); nada temporário no diff |
| CA2 | PASSOU | a mesma forçagem de 5,1 s no teste corrigido (cópia temporária, apagada) passa; o diff não traz `retry`, `testTimeout`, `maxWorkers`, `timeout` nem `setTimeout`; a asserção do aviso só mudou de lugar e de forma (`findByText` dentro de `toast-live`) |
| CA3 | PASSOU | `npx vitest run src/features/announcements` 10 vezes seguidas: 62 de 62 nas 10 |
| CA4 | NÃO CONFERIDO (falha só no CI) | suíte inteira é só do job `frontend` do CI do PR (D3; AGENTS.md, Autonomia 2) |

Comandos: `npm run lint`, `npm run typecheck`, `npm run build` → sem erro; `npm run test:estrutura` → 959 de 959; `npx vitest related` do arquivo alterado → 30 de 30; repetições do CA3 → verdes. Sem tela alterada: e2e e visual não se aplicam.
Achados: nenhum obrigatório.

## Entrega

Muda: `frontend/src/features/announcements/NewAnnouncementPage.test.tsx`, só o caso "CA25: o campo de agendamento só aparece em Agendar". O aviso "Comunicado enviado." passa a ser conferido logo depois do clique, dentro de `toast-live`, antes do título da lista. O aviso some em 5 s (`TOAST_MS`), e sob carga a espera pelo título passava desse tempo.

Verificado: a causa foi reproduzida (hipótese A forçada com 5,1 s: falha em `toHaveTextContent()`, recebido vazio). Com a mesma forçagem, o caso corrigido passa. Pasta `announcements` 10 vezes seguidas, 62 de 62. `lint`, `typecheck`, `build`, `test:estrutura` e `vitest related` verdes.

Decisões: nada de retry, timeout, `maxWorkers` ou `TOAST_MS` diferente; nenhuma asserção removida (D2). A suíte inteira roda só no CI, e o CA4 é do CI do PR (D3).

Limitação: a falha original (itens 647, 653 e 656) não apareceu localmente na suíte completa; a prova de que o caso passa na suíte inteira é o job `frontend` do CI deste PR.
