# 913 — Gaveta da cobrança: item da avulsa, avisos enviados e nome do aluno que leva à ficha

Origem: issue #913 (Sprint 11.6, depois de #895), RF-COB-02, RN-COB-17, RN-COM-11. Branch: `item/913-gaveta-cobranca-item-avisos-aluno`.
Tempos: especificar 2 · construir 35 (1 correção) · verificar 105 (regressão 102, 2 rodadas) · entregar 3

<!-- Fase 2: especificação. -->

## 1. Objetivo

A gaveta da cobrança passa a dizer o que foi cobrado na avulsa, mostrar os avisos que o sistema já enviou (inclusive o de cobrança nova, hoje sem registro) e levar à ficha pelo nome do aluno. Sai "Enviar lembrete", que fica só em Atrasos.

Fora do escopo: envio de lembrete em Atrasos (não muda); gaveta do portal; reconstruir avisos de cobrança nova enviados antes deste item (D4); outros e-mails ligados à cobrança (recibo, pagamento recusado).

## 2. Requisitos

- R1: Em cobrança sem plano (avulsa), a Composição mostra o item cobrado (a descrição) com o seu valor, e não "—" (D1).
- R2: A gaveta não tem "Enviar lembrete" (RN-COB-17).
- R3: A seção "Avisos enviados" lista o aviso de cobrança nova, os lembretes e o aviso de bloqueio, cada um com o que é, o canal e a data e hora, o mais recente primeiro; o que não saiu diz o motivo (D2, D3).
- R4: O nome do aluno no alto da gaveta é um link para a ficha; a ação "Ver aluno" sai. Aberta de dentro da ficha, o nome é só texto.
- R5: No rodapé, "Registrar pagamento" fica visível e Renegociar e Cancelar cobrança ficam no "⋯" (Estornar, na paga, também no "⋯").
- R6: O aviso de cobrança nova não conta como lembrete em Atrasos ("último lembrete") nem na regra do SMS de aviso de bloqueio (D3).
- R7: Os avisos só aparecem a quem abre a cobrança: mesma organização e alcance do perfil; Professor, Aluno e Responsável não têm acesso.

## 3. Critérios de aceite

- CA1 (R1): dado uma avulsa "Kimono da equipe" de R$ 100,00, quando a gaveta abre, então a Composição tem a linha "Kimono da equipe" com "R$ 100,00" e o "Valor final" R$ 100,00, sem linha de plano nem de benefício com "—"; sem descrição, a linha usa o nome do tipo.
- CA2 (R1): dado uma mensalidade com plano, quando a gaveta abre, então plano, benefício e valor final aparecem como hoje.
- CA3 (R2, R5): dado uma cobrança em aberto, quando a gaveta abre, então o rodapé mostra "Registrar pagamento" e o "⋯" tem só "Renegociar" e "Cancelar cobrança", nesta ordem; não há "Enviar lembrete" nem "Ver aluno". O detalhe da API não traz mais `actions.sendReminder`.
- CA4 (R3): dado uma cobrança em aberto de um pagador com e-mail, quando o job de avisos roda (mesmo duas vezes), então o detalhe tem um único aviso `CHARGE_CREATED`, canal EMAIL, SENT, e a gaveta mostra "Cobrança nova · E-mail" com data e hora.
- CA5 (R3): dado um pagador sem e-mail ou com e-mail "com problema", quando o job roda, então o aviso fica SKIPPED com `NO_ADDRESS` ou `EMAIL_PROBLEM` e a gaveta mostra o motivo.
- CA6 (R3): dado um lembrete depois do aviso de cobrança nova, quando a gaveta abre, então os dois aparecem, o lembrete primeiro, cada um com data e hora; sem nenhum, "Nenhum aviso enviado".
- CA7 (R6): dado uma cobrança em atraso só com o aviso de cobrança nova, quando lista Atrasos, então "último lembrete" é vazio; dado esse aviso com o e-mail aberto e sem lembrete aberto, quando o aviso de bloqueio roda, então o SMS segue a regra de hoje (é enviado).
- CA8 (R7): dado cobrança de outra organização ou de unidade fora do alcance, quando chama `GET /charges/{id}`, então 404 e nenhum aviso; dado Professor, então 403; a RLS não deixa outra organização ler a linha `CHARGE_CREATED`.
- CA9 (R4): dado a gaveta aberta em Cobranças, quando clica no nome do aluno, então abre `/alunos/<id>` dentro da moldura; dado a gaveta aberta na ficha do aluno, então o nome não é link.
- CA10 (R1, R3, R4): dado 360 px, quando a gaveta abre, então não há rolagem lateral e o axe passa nos dois temas.

## 4. Plano técnico

- Dados: migração `V112__charge_created_notice.sql` (a criar; usar o próximo número livre da `dev`): troca o check `charge_reminder_kind_check` para aceitar `CHARGE_CREATED`. Sem coluna nova, sem preencher o passado. A unicidade `charge_reminder_once` e a RLS já valem.
- API: `GET /charges/{id}`: `reminders[].kind` ganha `CHARGE_CREATED` (`sentBy` nulo); `actions.sendReminder` sai. Sem rota nova. `POST /charges/reminders` não muda.
- Interface: `ChargePanel.tsx`: Composição sem plano vira uma linha `charge.description || t("charges.types.<tipo>")` com `composition.amountCents` e sem a linha de benefício quando `benefitCents` é 0; seção "Avisos enviados" com `formatDateTime(createdAt)` no lugar de dia/mês e `reminderKind` tratando `CHARGE_CREATED`; `subtitle` com `<Link to={/alunos/<id>}>` no nome quando `studentLink` (alvo de toque `min-h-11`, como o link de conferência do mesmo arquivo); `chargeActions` sem `remind` e sem `student` (some `goStudent`/`useNavigate`); some o `SendReminderDialog` daqui (o arquivo fica, é usado por `OverduePage`). Textos em `pt-BR.json` (`charges.panel.reminders` = "Avisos Enviados", `noReminders` = "Nenhum Aviso Enviado", `reminderKind.CHARGE_CREATED` = "Cobrança Nova"; saem `charges.panel.seeStudent` e `charges.panel.sendReminder`).
- Segurança: permissão e alcance já conferidos em `ChargeActions.detail`; o registro não guarda endereço nem texto.
- Arquivos (vistos no repositório):
  - Back-end: `billing/ChargeNoticeJob.java` (`notice`: depois de decidir o envio, inserir em `charge_reminder` na mesma transação: `CHARGE_CREATED`, `EMAIL`, `SENT` ou `SKIPPED` com `NO_ADDRESS`/`EMAIL_PROBLEM`, `email_message_id`, `created_at` do `Clock`; hoje sai cedo sem e-mail, passa a registrar antes de sair; o status `SKIPPED` da `email_message` se lê como em `ReminderSender.send`); `billing/ChargeActions.java` (record `Actions` sem `sendReminder`); `billing/OverdueCharges.java` (lateral `lr`: `and r.kind <> 'CHARGE_CREATED'`); `billing/BlockWarningSms.java` (consulta `opened`, mesmo filtro).
  - Contrato e front: `docs/openapi.yaml` (`ChargeReminder.kind`, `ChargeDetail.actions`, descrição de `/charges/{id}`); `features/charges/types.ts` (`ChargeReminder.kind`, `ChargeDetail.actions`); `features/charges/ChargePanel.tsx`; `i18n/pt-BR.json`; `mocks/handlers.ts` (`MockReminder.kind` e `sentBy` nulo, `chargeDetail`, último lembrete de `/charges/overdue` sem `CHARGE_CREATED`); `mocks/cenarios/cobrancas.ts` (um aviso `CHARGE_CREATED` na avulsa "Kimono", `overdue[2]`, id `...0c05`, anterior ao lembrete dela).
  - Testes: `ChargeNoticeIT`, `ChargePanelIT`, `ChargeActionsIsolationIT`, `OverdueChargesIT`, `BlockWarningIT`; `ChargePanel.test.tsx` (os casos CA28 de "Enviar lembrete" saem ou viram a ausência da ação), `RefundDialog.test.tsx` e `StudentFinancialTab.test.tsx` (tirar `sendReminder`), `charge-actions.msw.test.ts`, `charge-reminders.msw.test.ts`; `frontend/e2e/cobrancas.spec.ts`; `frontend/visual/casos.ts`.
  - Especificação: `docs/especificacao/10-cobrancas.md` (RF-COB-02: item da avulsa, aviso de cobrança nova, nome do aluno no lugar de "Ver aluno").
- Reuso: tabela `charge_reminder` e a lista `reminders` que o painel já lê; `Drawer.subtitle` (ReactNode); `formatDateTime`; `BillingFixtures`.
- Riscos: outro leitor de `charge_reminder` passar a contar o aviso como lembrete (os dois que existem estão filtrados; `RECENT` só olha `MANUAL`); IT que roda o job e apaga `charge` sem apagar `charge_reminder` antes (`BillingFixtures.clean` já apaga); referência visual `cobranca-painel` muda.
- Telas que este item pode mudar: gaveta da cobrança (aberta em Cobranças e na aba Financeiro da ficha do aluno). Visual: `cobranca-painel` (regerar) e `cobranca-painel-avulsa` (novo). Nenhuma outra referência deve mudar.

## 5. Tarefas

- Etapa 1 (servidor, contrato e MSW): T1 e T2. Etapa 2 (tela, prova e visual): T3 e T4.
- [x] T1: migração, registro do aviso no job, filtro nos dois leitores, `Actions` sem `sendReminder` e OpenAPI; ITs do aviso com isolamento — cobre CA4, CA5, CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='ChargeNoticeIT,ChargePanelIT,ChargeActionsIsolationIT,OverdueChargesIT,BlockWarningIT' -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: tipos, handlers MSW e cenário batendo com o contrato — cobre CA3, CA4 — prova: `cd frontend && npx vitest run src/mocks/charge-actions.msw.test.ts src/mocks/charge-reminders.msw.test.ts src/mocks/cenarios-cobrancas.msw.test.ts`
- [x] T3: gaveta (composição da avulsa, avisos, nome com link, rodapé) e textos — cobre CA1, CA2, CA3, CA6, CA9 — prova: `cd frontend && npx vitest related src/features/charges/ChargePanel.tsx --run && npm run lint && npm run typecheck`
- [x] T4: e2e (gaveta a 360 px: "⋯" sem lembrete, nome leva à ficha, axe nos dois temas), casos visuais e RF-COB-02 — cobre CA9, CA10 — prova: `cd frontend && npm run e2e -- e2e/cobrancas.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "cobranca-painel" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): na cobrança sem plano a Composição tem uma linha "item · valor" (a descrição, ou o nome do tipo quando não há) e esconde o benefício zerado. Vale também para as outras sem plano (parcela, taxa), que hoje mostram "—" do mesmo jeito. Alternativa descartada: só na avulsa, deixando "—" nas demais.
- D2 (muda o comportamento): o aviso de cobrança nova passa a ser registrado em `charge_reminder` como `CHARGE_CREATED`, inclusive quando não sai (sem e-mail ou e-mail com problema), porque RF-COB-02 manda listar os e-mails de cobrança e de lembrete e hoje o envio não fica ligado à cobrança. Alternativa descartada: deduzir de `charge.notified_at` (preenchido também quando nada saiu, e em toda cobrança anterior à V42).
- D3 (muda o comportamento): o aviso de cobrança nova não é lembrete: não aparece como "último lembrete" em Atrasos e sua abertura não dispensa o SMS de bloqueio. Alternativa descartada: contar, o que mudaria RN-COB-17 e RF-COB-06.
- D4 (muda o comportamento): cobranças avisadas antes deste item ficam sem o aviso na lista; não há como saber se o e-mail saiu. Produção ainda não existe.
- D5: `actions.sendReminder` sai do contrato, porque só a gaveta o lia. A rota de lembrete manual fica, para Atrasos.
- Suposição: "Renegociar e Cancelar no ⋯" não tira o "Estornar" da paga, que já fica no "⋯"; se o dono quiser outro rodapé na paga, é ajuste só de `chargeActions`.

## Construção

- T1 — arquivos: `V112__charge_created_notice.sql`, `ChargeNoticeJob`, `ChargeActions`, `OverdueCharges`, `BlockWarningSms`, `docs/openapi.yaml`, ITs `ChargeNotice`, `ChargePanel`, `ChargeActionsIsolation`, `OverdueCharges`, `BlockWarning` — prova: `mvnw verify -Dit.test=<os cinco>` → 28 testes, 1 falha (o mock de `errorIsolated` devolvia id nulo); corrigido e `ChargeNoticeIT` de novo → passou; `OpenApiContractTest,ContractRoutesTest` → passou
- T2 — arquivos: `types.ts`, `mocks/handlers.ts`, `mocks/cenarios/cobrancas.ts`, `charge-actions.msw.test.ts`, `charge-reminders.msw.test.ts` — prova: vitest dos três arquivos MSW → passou
- T3 — arquivos: `ChargePanel.tsx`, `pt-BR.json`, `ChargePanel.test.tsx`, `RefundDialog.test.tsx`, `StudentFinancialTab.test.tsx` — prova: `ChargePanel.test.tsx` 37/37, demais passaram; `npm run lint` e `npm run typecheck` → sem erro
- T4 — arquivos: `e2e/cobrancas.spec.ts`, `visual/casos.ts`, `visual/referencias`, `docs/especificacao/10-cobrancas.md` — prova: `npm run e2e -- e2e/cobrancas.spec.ts` → 2 passaram; `npm run e2e:full -- e2e/cobrancas.spec.ts` → 6 passaram; `test:visual:docker -- --update-snapshots -g "cobranca-painel"` → 8 passaram
Testes do item: os acima. A suíte inteira não rodou (é da verificação e do CI). `npx vitest related` com `handlers.ts` puxa quase todo o front, passou de 10 min e foi encerrado; rodados só os arquivos de teste do item.
Desvios: a V112 também troca a chave estrangeira `charge_reminder.email_message_id` para `on delete set null`. Sem isso, a limpeza de `email_message` com mais de 30 dias (`EmailRetryJob`) falha ao apagar mensagem referenciada; o defeito já existia com os lembretes, e o aviso de toda cobrança o tornaria regra. O mock de envio manual só considera `MANUAL` no `RECENT`, como o servidor.
Referências visuais: `cobranca-painel-{1440,390}-{claro,escuro}.png` (regeradas) e `cobranca-painel-avulsa-{1440,390}-{claro,escuro}.png` (novas)

### Correção da entrega

Categoria da causa: produto. CI pegou o que o local não pegou: `ChargeReminderSendIT.panel` (IT antigo, fora da lista de T1) ainda lia `actions.sendReminder`, que o item tirou do contrato.

- O teste passa a afirmar que o detalhe não traz `actions.sendReminder` — arquivos: `ChargeReminderSendIT.java` — prova: `mvnw verify -Dit.test='ChargeReminderSendIT,EmailServiceIT' -Djacoco.skip=true` → 15 testes, 0 falhas
- Instável fora do item: `EmailServiceIT.concurrentRuns` falhou no mesmo CI ("expected 1, actual 0": a linha de `email_message` sumiu durante o teste) e passou local, sem mudança; o item não toca `mail/`. Assunto da issue 698 (ITs de mail com relógio fixo), aberta.

## Verificação

### Rodada 1 — OK — 23/12/2026, estado b234752e13d7a2686b2cca53917343d7a1e8f817

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ChargePanel.test.tsx` "913 CA1" (descrição e tipo, sem "—"); referências `cobranca-painel-avulsa` conferidas |
| CA2 | PASSOU | `ChargePanel.test.tsx` (mensalidade com plano e benefício); visual `cobranca-painel` |
| CA3 | PASSOU | `ChargePanel.test.tsx` e e2e (menu = Renegociar, Cancelar cobrança); `ChargePanelIT` sem `actions.sendReminder` |
| CA4 | PASSOU | `ChargeNoticeIT` (job duas vezes, um aviso `SENT`), `ChargePanelIT`, "913 CA6" |
| CA5 | PASSOU | `ChargeNoticeIT` (`NO_ADDRESS`, `EMAIL_PROBLEM`); motivo na gaveta em `ChargePanel.test.tsx` |
| CA6 | PASSOU | `ChargePanel.test.tsx` "913 CA6" e "Nenhum Aviso Enviado" |
| CA7 | PASSOU | `OverdueChargesIT`, `BlockWarningIT.openedNoticeStillSendsSms` |
| CA8 | PASSOU | `ChargeActionsIsolationIT` (404 e RLS da linha), `ChargePanelIT` |
| CA9 | PASSOU | e2e (nome leva a `/alunos/<id>` na moldura); `StudentFinancialTab.test.tsx` (sem link na ficha) |
| CA10 | PASSOU | e2e `cobrancas.spec.ts` a 360 px (sem rolagem lateral, axe claro e escuro); visual 390 |

Segue o padrão de rotas e telas: `shell`, `noInternalAnchors` e `routePattern` dentro do `npm test` verde; e2e abre a gaveta e a ficha na moldura. Regras R1 a R15 da gaveta: sem achado.

Comandos:
- `mvnw test` → 226, 0 falhas; `mvnw verify -Dit.test=<cinco ITs do item>` → 28, 0 falhas
- `npm run lint`, `typecheck`, `build` → sem erro
- `npm test`: inteiro em um comando estourou o limite de 20 min (máquina com testes de outras worktrees; sem resultado); rodado completo em 4 partes (`npx vitest run --shard=N/4 --maxWorkers=4`) → 391 arquivos, 4529 testes, 0 falhas
- `npm run e2e -- e2e/cobrancas.spec.ts` → 2 passaram; `e2e:full` do spec → 6 passaram
- `bash infra/scripts/numeracao.sh` → sem repetição (V112)
- Visual, sem `--update-snapshots`: `-g "cobranc|ficha-aluno-financeiro"` estourou 10 min após 54 de 80 casos, todos passaram; o restante com `-g "cobranca-(cancelar|painel|registrar|estornar|renegociar)|ficha-aluno-financeiro"` → 27 passaram, 1 falhou (abaixo). Todos os 80 casos cobertos:
  - `cobrancas*` (12 casos) e `cobranca-avulsa`: passaram
  - `cobranca-cancelar`, `cobranca-painel`, `cobranca-painel-avulsa`, `cobranca-registrar`, `cobranca-estornar`, `cobranca-renegociar`, `ficha-aluno-financeiro`: passaram (`cobranca-painel` 1440 claro na repetição)

Instáveis: visual `cobranca-painel` 1440 claro — falhou 1 vez ("Failed to take two consecutive stable screenshots", sob carga; a captura é igual à referência) e passou 3 de 3 com `--repeat-each=3`.

Achados (nenhum obrigatório):
- sugestão, código, `ChargePanel.tsx`, comentário de `reminderKind` — a frase "o aviso de bloqueio e o manual dizem o que são" ficou duplicada.
- sugestão, especificação, `docs/especificacao/10-cobrancas.md` RF-COB-02 — a primeira frase ainda lista "Lembretes enviados" (texto anterior ao item) e a data de alteração não foi atualizada.

### Rodada 2 — OK — 23/12/2026, estado 2b2a5f25f07f7d1a497f4a330be69f58a0117caf

Depois da correção da entrega. Desde a rodada 1 mudaram só `ChargeReminderSendIT.java` (do item), este arquivo e o que veio da `dev` com o #908 (agenda; fora do item).

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2 | PASSOU | mantido da rodada 1; `npm test` e visual `cobranca-painel*` rodados de novo |
| CA3 | PASSOU | `ChargeReminderSendIT` 5/5 e `ChargePanelIT` (detalhe sem `actions.sendReminder`); e2e |
| CA4 a CA8 | PASSOU | mantido da rodada 1; ITs do item e `npm test` rodados de novo, verdes |
| CA9, CA10 | PASSOU | e2e `cobrancas.spec.ts` e visual rodados de novo |

Comandos:
- `mvnw test` → 226, 0 falhas; `mvnw verify -Dit.test=<os cinco do item, ChargeReminderSendIT e EmailServiceIT>` → 43, 0 falhas; `numeracao.sh` → sem repetição
- `npm run lint`, `typecheck`, `build` → sem erro; `npm test` em 6 partes (`vitest run --shard=N/6 --maxWorkers=4`) → 392 arquivos, 4517 testes, 0 falhas
- `npm run e2e -- e2e/cobrancas.spec.ts` → 2 passaram; `e2e:full` do spec → 6 passaram
- Visual no Docker, sem `--update-snapshots`: `-g "cobranca-(cancelar|painel|registrar|estornar|renegociar)|ficha-aluno-financeiro"` → 28 passaram; `-g "cobrancas|cobranca-avulsa"` → 52 passaram
- `mvnw verify` completo fica no CI; no CI anterior do PR (1042) foram 1510 ITs com só as duas falhas anotadas na correção

Instáveis: `EmailServiceIT.concurrentRuns` — falhou 1 vez no CI do PR e passou local na correção e nesta rodada; fora do item (`mail/` não mudou).
Achados obrigatórios: nenhum. Continuam as duas sugestões da rodada 1.

## Entrega

A gaveta da cobrança passa a mostrar o item da cobrança avulsa, os avisos enviados (com o motivo quando não sai) e o nome do aluno, que leva à ficha. A V112 registra o aviso de toda cobrança criada e troca `charge_reminder.email_message_id` para `on delete set null`, para a limpeza de e-mails antigos não falhar.

Verificação: rodada 1 OK (estado b234752e13d7a2686b2cca53917343d7a1e8f817). CA1 a CA10 passaram.

Regressão local: não rodada nesta fase. O AGENTS.md deixa a regressão reduzida para a verificação; a base avançou um commit (#908, sem conflito) e a prova do conjunto fica com o CI do PR.

Instável já anotado na verificação: visual `cobranca-painel` 1440 claro falhou 1 de 4 vezes e passou 3 de 3 com `--repeat-each=3`.
