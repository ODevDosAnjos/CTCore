# 1249 — Técnica: teste instável no link vencido do ConfirmEmailLinkPage (#1199 CA3)

Origem: issue #1249. Branch: `item/1249-teste-instavel-link-vencido`.
Tempos: especificar 4 · construir 3 · verificar 7 (regressão 5) · entregar 1

## 1. Objetivo

Achar e corrigir a causa da falha intermitente do caso "#1199 CA3: link vencido reenvia de verdade..." em `ConfirmEmailLinkPage.test.tsx`, que já reprovou o job `frontend` do CI (PR #1250).

Fora do escopo: mudar a tela, o mock do cadastro ou o comportamento do reenvio; mexer em outros testes.

## 2. Requisitos

- R1: o caso passa de forma estável, sozinho e junto com os demais, sem relaxar o que confere (e-mail mascarado, botão com a contagem e desabilitado, um único reenvio).

## 3. Critérios de aceite

- CA1 (R1): com o arquivo rodado 20 vezes seguidas, as 20 passam (13 de 13 em cada).
- CA2 (R1): com a pasta `src/features/signup` inteira rodada 5 vezes seguidas, as 5 passam.
- CA3 (R1): o caso continua conferindo o e-mail mascarado, o botão "Reenviar E-mail em N s" desabilitado e `resends` igual a 1.

## 4. Plano técnico

Causa (reproduzida em 28/12/2026: o arquivo sozinho falhou 5 de 6 vezes, sempre com `Unable to find an accessible element with the role "button" and name /Reenviar E-mail em \d+ s/`): em `frontend/src/features/signup/ConfirmEmailStep.tsx` o e-mail mascarado vem direto de `data`, mas a contagem `wait` é copiada de `data.resendWaitSeconds` num `useEffect`. Há um render com o e-mail na tela e o botão ainda como "Reenviar E-mail". O teste espera o e-mail com `findByText` e logo depois busca o botão com `getByRole` (síncrono), que às vezes cai nesse intervalo.

- `frontend/src/features/signup/ConfirmEmailLinkPage.test.tsx`: no caso CA3 do reenvio, trocar `expect(screen.getByRole("button", { name: /Reenviar E-mail em \d+ s/ })).toBeDisabled()` por `expect(await screen.findByRole(...)).toBeDisabled()`, como o caso CA4 de `ConfirmEmailStep.test.tsx` já faz.
- Dados, API, interface, segurança: não mudam. Telas que este item pode mudar: nenhuma.
- Risco: nenhum no produto.

## 5. Tarefas

- [x] T1: esperar o botão com a contagem usando `findByRole` — cobre CA3 — prova: `cd frontend && npx vitest run src/features/signup/ConfirmEmailLinkPage.test.tsx`
- [x] T2: provar a estabilidade por repetição — cobre CA1, CA2 — prova: de dentro de `frontend/`, `for i in $(seq 20); do npx vitest run src/features/signup/ConfirmEmailLinkPage.test.tsx || break; done` e `for i in $(seq 5); do npx vitest run src/features/signup || break; done`; depois `npm run lint && npm run typecheck`

## 6. Decisões

- D1: corrigir só o teste. O render intermediário da tela dura um quadro, não é perceptível e um clique nele só receberia o 429, que a tela já trata mostrando a espera. Alternativa descartada: calcular `wait` durante o render em `ConfirmEmailStep`, que mexe em código do produto num item `módulo: técnica` sem defeito visível para o usuário.

## 7. Construção

- T1: `frontend/src/features/signup/ConfirmEmailLinkPage.test.tsx` usa `await screen.findByRole` no botão com a contagem; e-mail mascarado, `toBeDisabled` e `resends` igual a 1 seguem conferidos. Prova: `npx vitest run` do arquivo, 13 de 13.
- T2: arquivo 20 vezes seguidas, 20 de 20 (13 de 13); `src/features/signup` 5 vezes seguidas, 5 de 5 (5 arquivos, 62 testes); `npm run lint` e `npm run typecheck` sem erro.
- Regressão completa não rodada: é da verificação e do CI. Sem desvios. Telas alteradas: nenhuma.

## 8. Verificação

### Rodada 1 — OK — 7ee214c9628a6438fd5e48809f567dcc2c4b6054

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | arquivo rodado 20 vezes seguidas: 20 de 20 (13 de 13 na última, saída 0 em todas) |
| CA2 | PASSOU | `src/features/signup` 5 vezes seguidas: 5 de 5 (5 arquivos, 62 testes) |
| CA3 | PASSOU | o caso segue conferindo `m***@exemplo.test`, o botão "Reenviar E-mail em N s" com `toBeDisabled` e `resends` igual a 1 |

Comandos (de dentro de `frontend/`, saída 0 em todos): as repetições de CA1 e CA2; `npm run lint`; `npm run typecheck`; `npm run build`; `npm run test:estrutura` (54 arquivos, 1057 testes; um aviso `file watcher error: EBUSY` em `dist-site/og.png`, sem falha); `npx vitest related src/features/signup/ConfirmEmailLinkPage.test.tsx --run` (13 de 13). Sem back-end, e2e e visual: o item só muda um teste.

Achados: nenhum obrigatório, nenhuma sugestão. A causa descrita no plano confere com `ConfirmEmailStep.tsx` (o e-mail vem de `data`; `wait` só é copiado num `useEffect`). O diff de código é a única linha prevista.

## 9. Entrega

Corrige o teste instável "#1199 CA3: link vencido reenvia de verdade..." de `ConfirmEmailLinkPage.test.tsx`. Só o teste muda.

- Causa: a tela mostra o e-mail mascarado um render antes de o botão ganhar a contagem (`wait` é copiado num `useEffect`), e o teste buscava o botão com `getByRole`, síncrono. Agora espera com `findByRole`; as conferências são as mesmas.
- Verificado: arquivo 20 vezes seguidas (20 de 20), `src/features/signup` 5 vezes (5 de 5), `lint`, `typecheck`, `build`, `test:estrutura`.
- Decisão: não mexer em `ConfirmEmailStep.tsx`; o render intermediário não é perceptível.
- Sem tela, sem referência visual, sem mudança de API.

Closes #1249
