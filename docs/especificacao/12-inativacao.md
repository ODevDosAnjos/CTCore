# 12 · Inativação e reativação

Entrega 1 · Fase 12 · Depende de: 09, 10, 11 · Código: INA

## Objetivo

Tirar da operação quem não paga, sem trabalho manual, e devolver na hora quando paga. Não existe "Pausado".

## Situações

### Modalidade da matrícula

| Situação | Como entra | Como sai |
| --- | --- | --- |
| Ativa | Matrícula, reativação | — |
| Encerramento solicitado | Pedido no portal | Gestão encerra em até 7 dias, ou o sistema encerra no 8º dia com a data do pedido |
| Bloqueada por atraso | Mensalidade vencida além do prazo | Volta a Ativa ao quitar |
| Bloqueada pela gestão | Administrador inativa à mão, com motivo | Reativação manual (após carência) ou pagamento |
| Encerrada | Encerramento pela gestão ou automático | Retorno (reabre a matrícula) |

### Aluno (calculada, nunca digitada)

| Situação | Regra |
| --- | --- |
| Ativo | Ao menos uma modalidade Ativa ou com Encerramento solicitado |
| Inativo | Nenhuma ativa e ao menos uma bloqueada |
| Ex-aluno | Todas encerradas |

## Regras

- **RN-INA-01.** Uma modalidade com cobrança vencida há mais que o prazo da organização (opções prontas 15, 30, 45 e 60 dias e "Outro", de 15 a 90, padrão 30; RF-ORG-01, decisão do dono de 10/12/2026) é bloqueada automaticamente. Só a modalidade em atraso é bloqueada. Contam mensalidades, parcelas de renegociação, dívidas importadas e diferenças de reajuste daquela modalidade. O bloqueio acontece no dia mostrado em "Bloqueia em" (vencimento, mais o prazo, mais os dias em conferência), 5 dias depois do aviso fixo. (Issue 111.)
- **RN-INA-02.** Não contam para o prazo: cobranças avulsas, taxa de matrícula e as parcelas de renegociação delas, cobranças em conferência (o prazo pausa e volta de onde parou se o comprovante for recusado) e unidades com a conta de recebimento não conectada (ninguém é bloqueado nelas enquanto durar; unidade sem pagamento online bloqueia normalmente, RN-PAG-01a). Reconectada a conta, quem já passou do prazo é bloqueado na execução seguinte, sem carência nem novo aviso. (Issue 111.)
- **RN-INA-03.** Aviso fixo 5 dias antes do bloqueio, por e-mail e, se os e-mails anteriores não foram abertos, por SMS. O "Precisa de atenção" lista os bloqueios dos próximos 5 dias (a lista entra com o redesenho dos Inícios, issues #923 e #924). Só recebe o aviso, e só entra na lista, a modalidade ativa: a já bloqueada e a encerrada não têm mais o que bloquear. (Issue 1198.)
- **RN-INA-04.** Modalidade bloqueada sai das turmas daquela modalidade, não recebe graduação, comunicado nem cobrança nova. O vínculo de turma é guardado (é o que permite reativar): na lista simples da turma e da aula o aluno aparece como "Bloqueado", e no Início do Professor não aparece. A modalidade bloqueada continua sendo matrícula em aberto: não se matricula a mesma de novo, só se encerra, e ela impede anonimizar o aluno e desativar unidade, modalidade ou turma principal. Outra modalidade pode ser adicionada a um Inativo.
- **RN-INA-05.** Reativação automática: quando o aluno quita tudo, isto é, com o pagamento confirmado e nenhuma outra cobrança vencida (avulsas e as parcelas de renegociação só delas não contam; issue 1198), as modalidades bloqueadas por atraso voltam a Ativa sozinhas e o Administrador é avisado. A próxima cobrança volta ao ciclo normal de vencimento. Só a confirmação de um pagamento reativa (cancelar cobranças não reativa sozinho). "Quitar tudo" olha todas as cobranças do aluno, de qualquer modalidade e unidade: taxa de matrícula vencida, ou parcela dela, e cobrança vencida em conferência seguram o bloqueio. Se o vencimento do mês corrente já passou na reativação, a mensalidade do mês não é criada e o ciclo volta no mês seguinte. O aviso ao Administrador é uma notificação no sino, sem e-mail. (Issue 111.) A modalidade bloqueada pela gestão também volta quando a cobrança paga estava vencida (não avulsa nem parcela dela) e não resta nada vencido; pagar cobrança a vencer, avulsa ou parcela de avulsa não a reativa. (Issue 110.)
- **RN-INA-06.** O Administrador pode: inativar à mão, com motivo; reativar mesmo com débito, caso em que o prazo recomeça do zero a partir da reativação; cancelar cobranças acumuladas, com motivo. Quem faz é quem pode matricular e encerrar na unidade (Coordenador e Administrador). O prazo que recomeça é o das cobranças que a modalidade já tem: conta da reativação, ou do vencimento, se for depois. A reativação devolve o vínculo de turma guardado sem conferir vaga nem faixa etária. "Cobranças acumuladas" são as vencidas em aberto do aluno, de qualquer tipo, no alcance de quem pede. Na lista de alunos, a inativação em lote pega todas as modalidades ativas dos marcados nas unidades de quem pede. (Issue 110.)
- **RN-INA-07.** Carência: modalidade bloqueada pela gestão só pode ser reativada à mão 2 dias depois. Pagando as cobranças vencidas, reativa na hora. A carência conta em dias de calendário da unidade: bloqueada no dia D, a reativação à mão vale a partir de D+2. (Issue 110.)
- **RN-INA-08.** Portal do aluno Inativo: cobranças em aberto com "Pagar", histórico financeiro, recibos, dados da conta e contato da unidade. A carteirinha continua visível, com o selo "Inativo". Agenda, avisos e graduação ficam ocultos. "Inativo" no portal é calculado do que existe: aluno matriculado sem modalidade ativa (RN-POR-08).
- **RN-INA-09.** Ex-aluno sem débito vê o histórico financeiro e os recibos pelo prazo da organização (padrão 12 meses). Depois o acesso do vínculo é desligado, sem apagar dados. O prazo conta do último encerramento; dívida paga depois dele desliga o acesso na execução seguinte, e só uma nova matrícula religa. Ex-aluno com débito vê como o Inativo.
- **RN-INA-10.** Todas as mudanças de situação vão para a auditoria e geram e-mail ao aluno ou ao responsável financeiro do menor (bloqueio, reativação, encerramento). No encerramento vindo de pedido do portal, a resposta do pedido é o aviso.
- **RN-INA-11.** **Retirado** (19/11/2026): a assinatura não conta alunos (ver `16`).

## Requisitos

- **RF-INA-01.** Na ficha, cada modalidade mostra a situação e, se em atraso, "Bloqueia em [data]".
- **RF-INA-02.** Ações Inativar, Reativar e Cancelar cobranças acumuladas, com resumo do efeito e motivo.
- **RF-INA-03.** Tarefa diária de bloqueio, com trava, no fuso de cada unidade, às 6h. A tarefa roda de hora em hora e só age a partir das 6h locais, para recuperar o que perdeu com o sistema parado. (Issue 111.)

## Pronto quando

- Teste de ponta a ponta: cobrança atrasa, recebe os avisos, bloqueia no dia certo, o aluno paga pelo portal e volta a Ativo sozinho.
- Unidade desconectada não bloqueia ninguém.
- Aluno com a modalidade bloqueada não aparece entre os alunos da turma no Início do Professor nem recebe comunicado.
