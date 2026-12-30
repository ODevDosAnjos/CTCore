# 1275 — Bloqueio por atraso opcional e alerta de 2 mensalidades sem pagar

Origem: issue #1275. Branch: `item/1275-bloqueio-por-atraso-opcional`, sobre a #1274 e o servidor da #1269.
Tempos: construir sem medida (máquina ocupada: Java não compilado, nenhum teste rodado, nenhuma imagem gerada)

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
- [ ] Compilar o back-end e rodar os testes (fica para o CI).
- [ ] Gerar as referências visuais.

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
- A contestação perdida zera `block_not_before`; recomeçar o prazo (`block_from`) é da #1276.

## 7. Prova

- Rodado: `tsc` (app e node) e `eslint` dos arquivos alterados, pela trava. `contratoConsultas.json` regerado por script equivalente ao teste.
- Não rodou local, fica para o CI: compilação Java, testes Java (`OverdueBlockSwitchIT`, `OverdueBlockFunctionRouteIT`, caso novo em `PortalAnnouncementsIT` e os existentes ajustados), Vitest, e2e, visual e build.
- Sem teste próprio no servidor: tolerância e plano de vários meses no alerta, a contestação perdida, a reativação pela gestão limpando a data segurada, e o recomeço disparado pela rota da conta de recebimento e pela volta da assinatura (o método `restart` é testado).
- Os ITs com mensalidade dependem de as fixtures gravarem o período da V161, o que é da #1269.
