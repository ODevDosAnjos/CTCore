# 1275 — Bloqueio por atraso opcional e alerta de 2 mensalidades sem pagar

Origem: issue #1275. Branch: `item/1275-bloqueio-por-atraso-opcional`, sobre a #1274 e a #1269.
Tempos: construir sem medida (feito em duas sessões, interrompidas)

<!-- Plano aprovado fora do repositório; aqui ficam o resumo, as decisões e a prova. -->

## 1. Objetivo

O bloqueio por atraso vira uma função da academia (nasce desligado), sem bloquear ninguém de surpresa. Quem não bloqueia é avisado de quem chegou a 2 mensalidades sem pagar.

Fora do escopo: Pausar (#1276 cuida do prazo que recomeça e da pausa), renomear "Inativar" para "Bloquear" e a reativação sem espera (#1277), tela do vencimento no dia do cadastro (#1269).

## 2. Requisitos

- RN-INA-01, 02, 03 e 12; RF-ORG-01 (prazo de 15 a 90 dias); RF-ORG-11 e RN-ORG-18 (aba Funções); RF-COB-06 (Atrasos); RN-INA-04 (aviso neutro ao Professor).

## 3. Critérios de aceite

- CA1: com a função desligada ninguém é bloqueado nem avisado, e nenhuma tela mostra data de bloqueio.
- CA2: ao ligar, quem já passou do prazo é avisado no dia seguinte e só bloqueado na data que o aviso anunciou (6 dias depois de ligar).
- CA3: a janela de ligar e a de mudar o prazo dizem quem é alcançado e quando, inclusive quem não tem como ser avisado.
- CA4: ao desligar, quem está bloqueado continua; o aviso de bloqueio some do portal.
- CA5: sem bloqueio, a modalidade com 2 mensalidades vencidas entra no "Precisa de Atenção", avisa uma vez no sino e aparece em Atrasos com Enviar Lembrete, Inativar e Encerrar Modalidade.
- CA6: só o Dono liga, desliga e muda o prazo, só na própria academia; 14 e 91 são recusados; a mudança vai para a auditoria com rótulo.

## 4. Plano técnico

- **Dados:** `V165__optional_overdue_block`: `organization_settings.block_starts_on`, `charge.block_not_before`, `charge_reminder.block_on`, `enrollment_modality.unpaid_alert_at`, índice `charge_reminder_once` por data anunciada e o tipo `TWO_UNPAID_MONTHS`. Sem tabela nova (o RLS das tabelas existentes cobre), sem seed e sem backfill.
- **Data do bloqueio:** `greatest(greatest(vencimento, block_from) + prazo, block_starts_on, block_not_before) + dias em conferência`. A cobrança segurada pelo piso só bloqueia com aviso de `block_on` entre o piso e essa data.
- **Servidor:** `AcademyFunction.OVERDUE_BLOCK`; `canBlock` e as tarefas perguntam à função; `OverdueBlockFunction` (liga, desliga, pendências, recomeço, prévia e prazo) e `OverdueBlockController` (`GET .../overdue-block/preview`, `PUT .../overdue-block/days`); `UnpaidAlerts`, chamado pela tarefa de bloqueio; o prazo sai de Regras.
- **Tela:** cartão "Bloqueio por Atraso" em Funções (`OverdueBlockCard`); `useBlockOn()` (sem a resposta, vale desligado) esconde data, coluna e textos de bloqueio; alerta em Atrasos (`faixa=TWO_UNPAID`), no Início e no sino; aviso neutro ao Professor.
- **Telas que este item pode mudar:** Configurações › Academia (Funções, Regras, Recebimento e a aba Recebimento e Lembretes da unidade), Atrasos, Início do Dono e do Auxiliar, sino, ficha do aluno (Matrícula e Reativar), Renegociar, Nova cobrança avulsa, Conferência de comprovante, painel da aula do Professor, Avisos do portal.

## 5. Tarefas

- [x] Etapa 1: função, V165, `canBlock` e data mínima; ITs existentes passam a ligar a função.
- [x] Etapa 2: aviso por data, recuperação do aviso atrasado, trava do bloqueio sem aviso e recomeço.
- [x] Etapa 3: prazo, prévia e pendências em Funções; contrato.
- [x] Etapa 4: alerta de 2 mensalidades sem pagar (sino, Início e Atrasos).
- [x] Etapa 5: cartão e janelas em Funções; prazo sai de Regras no front.
- [x] Etapa 6: telas e textos sem bloqueio, alerta nas telas, aviso ao Professor e portal.
- [x] Etapa 7: testes, e2e `bloqueio-opcional.spec.ts` e casos visuais escritos.
- [x] Compilar o back-end e rodar os testes do item.
- [ ] Gerar as referências visuais (nenhuma imagem gerada).

## 6. Decisões

- **Decisão do agente (D1):** o aviso sai no dia seguinte e o bloqueio 6 dias depois de ligar. Quem liga por engano e desliga no mesmo dia não alcança ninguém.
- **Decisão do agente (D2):** mudar o prazo com a função ligada dá a mesma proteção de ligar.
- **Decisão do agente (D3):** desligar o pagamento online com a conta sem conexão e recuperar o acesso da assinatura avisam antes de bloquear; reconectar a conta segue a RN-INA-02 (bloqueia na execução seguinte, sem aviso novo).
- **Decisão do agente (D4):** o alerta conta mensalidade e parcela de renegociação dela; cobrança só de dias não conta.
- **Decisão do agente (D5):** o aviso de bloqueio já enviado fica oculto no portal com a função desligada.
- **Decisão do agente (D6):** o sino do alerta vai para o Dono e os auxiliares da unidade.
- **Decisão do agente (D7):** aluno sem e-mail nem portal é bloqueado; a janela diz quantos são.
- A guarda do aviso é `block_on` entre o piso e a data de hoje da cobrança (mais estrita que o plano): ninguém é bloqueado antes do dia que leu.
- A academia que já existe fica com o bloqueio desligado depois da migração ("nasce desligado"; não há produção).
- O SQL do alerta fica em `billing/Charges`, para `billing` não depender de `deactivation`.
- O aviso neutro vale sempre para o Professor, com a função ligada ou não (RN-INA-04).
- A contestação perdida zera `block_not_before`; recomeçar o prazo (`block_from`) é da #1276. Até lá, a cobrança reaberta que não é segurada pelo piso bloqueia na execução seguinte, como antes deste item.
- A faixa guardada no endereço que não vale para o modo da academia (`TWO_UNPAID` com bloqueio, `BLOCKING_SOON` sem) sai do endereço.

## 7. Prova

- Compilação do back-end (`test-compile`): passou.
- Unitários (`OrganizationRulesTest`, `OpenApiContractTest`, `ContractRoutesTest`): passaram.
- ITs: os 18 criados ou alterados pelo item e 14 que tocam bloqueio, lembrete ou Início (247 testes). 242 passaram. O do campo novo no Início do Dono (`CoordinatorHomeIT`) foi corrigido e passou. Os outros 4 falham por fixtures que ainda não seguem a V161 (#1269): `ProofBlockDateIT` (duas mensalidades da mesma modalidade com o mesmo período, `charge_period_once`) e `AdministratorHomeIT.dueToday` e `pendings` (mensalidade sem período, `charge_monthly_period`). Com as fixtures ajustadas só para a conferência (e desfeitas), os três arquivos passam.
- ITs da assinatura que passam pela volta do acesso (`AccessRestored`, que este item também escuta): 44 testes, 43 passaram; `SubscriptionLifecycleIT.freeRestart` espera um evento e recebe dois, porque a #1269 passou a publicar `AccessRestored`.
- Front: `tsc` e `eslint` dos arquivos do item, sem erro. Vitest dos arquivos do item e dos mocks relacionados: passou, menos `auditoriaCampos`.
- `auditoriaCampos` continua reprovando: `periodStart`, `periodEnd` e `proratedDays`, gravados na auditoria pela #1269 (`FirstCharges`) sem rótulo na tela.
- `npm run test:estrutura`: antes das correções deste item, 7 reprovações (número de issue em comentário TSX lido como cor e a chave `TWO_UNPAID` tomada por campo de auditoria); depois delas, só a do `auditoriaCampos` acima (conferido pelos arquivos que reprovavam, rodados de novo).
- `infra/scripts/numeracao.sh`: passou (V165).
- Por engano, um `vitest run` sem arquivos (a lista ficou vazia) começou a suíte inteira do front; foi encerrado em cerca de 3 minutos e o resultado não foi usado.
- Fica para o CI: suítes completas, JaCoCo, e2e (`bloqueio-opcional.spec.ts`), visual e build.
