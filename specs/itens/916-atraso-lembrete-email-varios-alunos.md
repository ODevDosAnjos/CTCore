# 916 — Em atraso: lembrete por e-mail para vários alunos, sem mensagem pronta

Origem: issue #916 (P29 do plano de 10/12/2026). Branch: `item/916-atraso-lembrete-email-varios-alunos`.
Tempos: especificar 2 · construir 10 · verificar 13 (regressão 12; 1 rodada) · entregar 4

## 1. Objetivo

Em Atrasos, a gestão envia o lembrete por e-mail para vários alunos pela barra de seleção e sabe quantos e-mails saíram e quantos não. A maior parte já existe (rota em lote, barra de seleção, resultado por cobrança; a "Mensagem pronta" e o WhatsApp saíram na #898). Falta o nome da ação, o resumo com as contagens e as referências visuais desse fluxo.

Fora do escopo: rota, contrato, banco e regra de quem recebe; lembretes automáticos e a aba Lembretes da unidade (D2); gaveta da cobrança (#913); barra de seleção de outras listas (#799).

## 2. Requisitos

- R1: Atrasos não tem "Mensagem pronta", faixa nem ação de WhatsApp.
- R2: com linha marcada, a barra de seleção oferece "Enviar Lembrete por E-mail" para as cobranças marcadas, de um ou vários alunos (RF-COB-06, RN-COB-17; D1).
- R3: depois do envio, a janela informa quantos e-mails saíram e quantos não, e mantém o resultado de cada cobrança, com "E-mail com Problema" para o endereço marcado (RN-COM-14).
- R4: o envio em lote exige Cobranças completo na unidade, não alcança outra organização nem unidade fora do alcance, e grava auditoria sem endereço, telefone ou texto do e-mail.
- R5: os lembretes automáticos não se repetem depois do último ligado na unidade; no padrão, o último é o de 10 dias depois do vencimento (RN-COB-17; D2).

## 3. Critérios de aceite

- CA1 (R1): dado a tela Atrasos com cobranças, quando abre, então não há região "Mensagem Pronta do Lembrete", botão "Editar texto" nem ação de WhatsApp.
- CA2 (R2): dado duas linhas marcadas, quando aciona "Enviar Lembrete por E-mail", então a janela de mesmo título pede confirmação e, confirmada, um único `POST /charges/reminders` leva os dois ids; sem linha marcada, o botão não existe; com mais de 100, fica desabilitado com o aviso.
- CA3 (R3): dado um envio de 5 cobranças com resultados `SENT`, `NO_ADDRESS`, `EMAIL_PROBLEM`, `RECENT` e `NOT_OPEN`, quando responde, então a janela mostra "1 e-mail enviado" e "4 não enviados", e a lista com o resultado de cada uma; com todos enviados, "2 e-mails enviados" e "0 não enviados"; com nenhum, "0 e-mails enviados".
- CA4 (R3): dado o envio que falha (404 ou 500), quando responde, então a janela mostra o erro, segue aberta e não mostra contagem.
- CA5 (R4): dado Professor, Aluno, Responsável ou anônimo, quando envia, então 403 (anônimo 401) e nada sai; dado cobrança de outra organização ou de unidade fora do alcance no lote, então 404 para o pedido inteiro, sem e-mail, histórico nem auditoria.
- CA6 (R4): dado um envio aceito, quando termina, então há uma auditoria `charge.reminder_sent` por cobrança tentada, sem endereço, telefone ou texto.
- CA7 (R2, R3): a 1440 e a 390 px, nos dois temas, a barra com a ação e a janela com o resumo não têm rolagem lateral nem violação no axe, dentro da moldura.
- CA8 (R5): dado `docs/especificacao`, quando se lê RN-COB-17, então o texto diz que nada se repete depois do último lembrete ligado e que 10 dias depois é o padrão, sem contradizer o limite de 1 a 60 dias.

## 4. Plano técnico

- Dados: não muda.
- API: não muda. `POST /api/v1/charges/reminders` (`OverdueCharges.send`) já devolve `results[{chargeId, result}]`; a contagem é feita na tela (`SENT` = saiu, o resto = não saiu). Contrato e MSW ficam como estão.
- Interface: `SendReminderDialog`, ramo `results`: uma linha com `role="status"` acima da lista, com as duas contagens (chaves `charges.reminder.sentCount` e `notSentCount`, plurais `_zero`, `_one`, `_other`; o `_zero` é preciso porque em pt-BR o 0 cai em `_one`). Textos `charges.overdue.send` e `charges.reminder.title` passam a "Enviar Lembrete por E-mail". `OverduePage` não muda além do texto da chave. Estados da lista já existem.
- Segurança: não muda (permissão, `for update`, RLS e auditoria já no servidor). Sem dado pessoal novo na tela.
- Arquivos a alterar, de `frontend/`: `src/features/charges/SendReminderDialog.tsx`; `src/i18n/pt-BR.json`; `src/features/charges/SendReminderDialog.test.tsx` e `OverduePage.test.tsx` (nome do botão e da janela, contagens); `src/features/charges/ChargePanel.test.tsx` (a ausência passa a casar `/^Enviar Lembrete/`); `e2e/filtros-lista.spec.ts` (teste "Em atraso: a barra de seleção só aparece com linha marcada"); `visual/casos.ts` (dois casos a criar) e `visual/referencias`. Na especificação: `docs/especificacao/10-cobrancas.md` (RN-COB-17 e RF-COB-06) e `docs/especificacao/99-de-para-codigos.md` (linha `G:RF-MEN-11`, que ainda cita WhatsApp e mensagem pronta).
- Reuso: `ChargeReminderSendIT` e `ChargeReminderIsolationIT` já provam permissão, isolamento e auditoria do lote.
- Riscos: teste que procura "Enviar Lembrete" pelo nome exato quebra (os listados acima); `cobrancas-atrasados` e `cobrancas-atrasados-faixa` não devem mudar, porque sem seleção o texto não aparece.
- Telas que este item pode mudar: Atrasos (barra de seleção e janela de envio). Nenhuma outra.

## 5. Tarefas

- [x] T1: resumo com as duas contagens na janela, novo nome da ação e da janela, e os testes da tela ajustados (incluindo todos enviados, nenhum enviado e erro sem contagem) — cobre CA1, CA2, CA3, CA4 — prova: `cd frontend && npx vitest run src/features/charges/SendReminderDialog.test.tsx src/features/charges/OverduePage.test.tsx src/features/charges/ChargePanel.test.tsx`
- [x] T2: estender o e2e da barra de seleção: marcar, enviar, ver o resumo, dentro da moldura, a 390 px e com axe nos dois temas — cobre CA2, CA7 — prova: `cd frontend && npm run e2e:full -- e2e/filtros-lista.spec.ts`
- [x] T3: criar os casos visuais `cobrancas-atrasados-selecao` (uma linha marcada; o passo precisa servir à caixa da tabela e à do cartão, sem pegar "Selecionar Todas as Linhas") e `cobrancas-atrasados-envio` (janela com o resultado) e gerar só as referências deles — cobre CA7 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "cobrancas-atrasados-(selecao|envio)" --workers=2`
- [x] T4: especificação: RN-COB-17 (D2), RF-COB-06 (contagens) e a linha `G:RF-MEN-11` — cobre CA8 — prova: conferência do diff (`git diff docs/especificacao`)
- [x] T5: confirmar que os IT do lote passam sem mudança no servidor — cobre CA5, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=ChargeReminderSendIT,ChargeReminderIsolationIT" -Djacoco.skip=true`

## 6. Decisões

- D1 (muda o comportamento): o botão e a janela passam de "Enviar Lembrete" a "Enviar Lembrete por E-mail", o nome que a issue e o RF-COB-06 usam; diz o canal agora que o WhatsApp saiu. Alternativa: manter o texto curto.
- D2: "Os lembretes automáticos param 10 dias depois do vencimento" é lido como o padrão (o último dos quatro), sem novo teto: a mesma RN-COB-17 deixa a unidade ajustar os dois de depois de 1 a 60 dias. Só o texto da especificação é esclarecido. Alternativa descartada: limitar a 10 dias, o que mudaria a validação, o contrato, a aba Lembretes e dados já salvos, fora do "O que entregar". Registrada na issue como decisão do agente.
- D3: a contagem é feita na tela a partir de `results`; `RECENT` e `NOT_OPEN` contam como não enviados. Alternativa: campos de total na resposta (redundante).
- Suposição: a "Mensagem pronta" e o WhatsApp já saíram por inteiro (#898, conferido no código e em `OverduePage.test.tsx`); se sobrar algo, sai na T1.

## Construção

- T1 — arquivos: `SendReminderDialog.tsx`, `pt-BR.json`, `SendReminderDialog.test.tsx`, `OverduePage.test.tsx`, `ChargePanel.test.tsx` — prova: `npx vitest run` dos três arquivos → 60 passaram
- T2 — arquivos: `e2e/filtros-lista.spec.ts` — prova: `npm run e2e:full -- e2e/filtros-lista.spec.ts` → 4 passaram (barra e resumo a 1440 e 390 px, axe nos dois temas, sem rolagem lateral, dentro da moldura)
- T3 — arquivos: `visual/casos.ts` e 8 referências — prova: `npm run test:visual:docker -- --update-snapshots -g "cobrancas-atrasados-(selecao|envio)" --workers=2` → 8 passaram
- T4 — arquivos: `docs/especificacao/10-cobrancas.md` (RN-COB-17, RF-COB-06), `99-de-para-codigos.md` (`G:RF-MEN-11`) — prova: diff conferido
- T5 — prova: `mvnw verify` só com `ChargeReminderSendIT,ChargeReminderIsolationIT` → 7 testes, 0 falhas; servidor sem mudança
Testes do item: os acima; `npm run lint && npm run typecheck && npm run test:estrutura` → 957 testes passaram; `npx vitest run visual/casos.test.ts src/features/charges src/test` → 505 passaram
Desvios: o e2e antigo pulava a seleção (`if count > 0`) porque o MSW do e2e não tem cobrança em atraso; agora matricula o aluno fictício e fixa o relógio (`page.clock.setFixedTime`) para a cobrança vencer. A regra de `_zero` e os dois casos visuais seguem o plano.
Referências visuais: novas `cobrancas-atrasados-selecao-{1440,390}-{claro,escuro}.png` e `cobrancas-atrasados-envio-{1440,390}-{claro,escuro}.png`
Arquivos contáveis: 7 (código, testes e i18n)

## Verificação

### Rodada 1 — OK — 2026-12-23, estado 8acfe915d20df88b888e64a7911d851eff6eb7c5

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `OverduePage.test.tsx` "CA2: ... não traz mensagem pronta nem Editar texto" e "CA27 (#898)" (sem WhatsApp), no `vitest related`; referências `cobrancas-atrasados` sem faixa nem ação |
| CA2 | PASSOU | `OverduePage.test.tsx` "CA26" (um POST com `c1`, `c2`; sem seleção não há botão) e o caso de mais de 100 desabilitado; e2e `filtros-lista.spec.ts:101` |
| CA3 | PASSOU | `SendReminderDialog.test.tsx` "916 CA3" (1/4 e 2/0, lista completa) e 0 enviados / 2 não enviados |
| CA4 | PASSOU | teste do 404 (alerta, janela aberta, sem contagem); o 500 cai no mesmo `catch` de `submit`, sem ramo próprio |
| CA5 | PASSOU | `ChargeReminderIsolationIT` 2/2 (403, 401, 404 de unidade e organização, auditoria zero) |
| CA6 | PASSOU | `ChargeReminderSendIT` 5/5 (auditoria por enviada, sem e-mail, telefone ou texto) |
| CA7 | PASSOU | e2e (1440 e 390, axe nos dois temas, sem rolagem lateral, moldura) e visual `selecao` e `envio`; imagens conferidas |
| CA8 | PASSOU | diff de `docs/especificacao/10-cobrancas.md` (RN-COB-17) |

Comandos:
- `npm run lint`, `typecheck`, `build`: saída 0
- `npm run test:estrutura`: 957 passaram
- `npx vitest related <tsx e testes alterados, visual/casos.ts e casos.test.ts> --run`: 102 arquivos, 1991 passaram (`pt-BR.json` fora, por ser compartilhado)
- `mvnw verify` só com `ChargeReminderSendIT,ChargeReminderIsolationIT`: 7 passaram
- `npm run e2e:full -- e2e/filtros-lista.spec.ts`: 4 passaram
- Visual `-g "cobrancas-atrasados"`, sem atualizar: 16 passaram (`cobrancas-atrasados`, `-faixa`, `-selecao`, `-envio`; 1440 e 390, claro e escuro)
- `mvnw test`: não se aplica (back-end não mudou)

Segue o padrão de rotas e telas (testes de estrutura verdes; e2e da tela dentro da moldura). Regras R1 a R15: sem achado.

Achados:
- nenhum obrigatório

## Entrega

O que muda: em Atrasos, a barra de seleção oferece "Enviar Lembrete por E-mail" (antes "Enviar Lembrete"), e a janela mostra "N e-mails enviados" e "N não enviados", com o resultado de cada cobrança. Servidor, contrato, banco e permissão não mudam. A RN-COB-17 ganha o texto que diz que os automáticos param 10 dias depois do vencimento como padrão, e o RF-COB-06 ganha as contagens. Casos visuais novos: `cobrancas-atrasados-selecao` e `cobrancas-atrasados-envio`, com 8 referências.

Verificação: rodada 1 OK (estado `8acfe915`). Rodado: `lint`, `typecheck`, `build`, `test:estrutura` (957), `vitest related` nos arquivos alterados (102 arquivos, 1991 passaram), `mvnw verify` com `ChargeReminderSendIT,ChargeReminderIsolationIT` (7), `e2e:full -- e2e/filtros-lista.spec.ts` (4), visual `cobrancas-atrasados` sem atualizar (16).

Decisões do agente (detalhes na seção 6): D1 nome do canal na ação e na janela; D2 leitura de RN-COB-17 como padrão, sem novo teto; D3 contagem feita na tela a partir de `results`, com `RECENT` e `NOT_OPEN` como não enviados.

Base: `origin/dev` trouxe um commit (#918) depois da reserva; a branch recebe com `git merge origin/dev`. Regressão local não roda nesta fase: a verificação já a rodou sobre esta árvore e o CI do PR é a prova do conjunto com a base.

Backlog: o repositório não tem `specs/backlog.md` (AGENTS.md, "Backlog"), então não há linha para marcar como `feito`.

Limitações: a regressão completa (`mvnw verify` com JaCoCo, `test:cov`, `npm test`, `e2e` inteiro e a suíte visual) fica para o CI do PR.
