# 12 · Inativação e reativação

Entrega 1 · Fase 12 · Depende de: 09, 10, 11 · Código: INA

## Objetivo

Tirar da operação quem não paga, sem trabalho manual, e devolver na hora quando paga. **Bloquear** é para quem deve; **pausar** é para quem vai ficar um tempo fora (lesão, viagem) e pretende voltar. O bloqueio automático e a pausa são funções que cada academia liga ou não (RN-ORG-18). (Decisão do dono de 29/12/2026.)

## Situações

### Modalidade da matrícula

| Situação | Como entra | Como sai |
| --- | --- | --- |
| Ativa | Matrícula, reativação | — |
| Encerramento solicitado | Pedido no portal | Gestão encerra em até 7 dias, ou o sistema encerra no 8º dia com a data do pedido |
| Bloqueada por atraso | Mensalidade vencida além do prazo, se a academia ligou o bloqueio | Volta a Ativa ao pagar as mensalidades daquela modalidade |
| Bloqueada pela gestão | A gestão usa "Bloquear", com motivo | Reativação manual, quando a gestão quiser, ou pagamento |
| Pausada | A gestão usa "Pausar", com motivo e data de volta (RN-INA-13) | Sozinha na data de volta, ou antes, pela gestão |
| Encerrada | Encerramento pela gestão ou automático | Retorno (reabre a matrícula) |

### Aluno (calculada, nunca digitada)

| Situação | Regra |
| --- | --- |
| Ativo | Ao menos uma modalidade Ativa ou com Encerramento solicitado |
| Inativo | Nenhuma ativa e ao menos uma bloqueada |
| Pausado | Nenhuma ativa nem bloqueada e ao menos uma pausada |
| Ex-aluno | Todas encerradas |

## Regras

- **RN-INA-01.** **O bloqueio por atraso é opcional e nasce desligado**; o Dono liga em Funções (RN-ORG-18) e escolhe o prazo. Desligado, ninguém é bloqueado sozinho e vale o alerta da RN-INA-12. (Decisão do dono de 29/12/2026.) Ligado: uma modalidade com cobrança vencida há mais que o prazo da organização (opções prontas 15, 30, 45 e 60 dias e "Outro", de 15 a 90, padrão 30; RF-ORG-01, decisão do dono de 10/12/2026) é bloqueada automaticamente. Só a modalidade em atraso é bloqueada. Contam mensalidades, parcelas de renegociação e dívidas importadas daquela modalidade. O bloqueio acontece no dia mostrado em "Bloqueia em" (vencimento, mais o prazo, mais os dias em conferência), 5 dias depois do aviso fixo. (Issue 111.) Ao ligar, quem já passou do prazo recebe o aviso primeiro e só é bloqueado 5 dias depois; ao desligar, quem está bloqueado continua até pagar ou a gestão reativar. (Decisão do agente, 29/12/2026.) **Ninguém é bloqueado de surpresa:** ao ligar, ao mudar o prazo com a função ligada, ao desligar o pagamento online com a conta sem conexão e ao voltar da suspensão da assinatura, nenhuma cobrança vencida é bloqueada antes de 6 dias depois; a que essa data mínima segura só bloqueia depois de avisada, e nunca antes do dia que o aviso anunciou. (#1275) (Decisão do agente, 30/12/2026.)
- **RN-INA-02.** Não contam para o prazo: cobranças avulsas, taxa de matrícula e as parcelas de renegociação delas, cobranças em conferência (o prazo pausa e volta de onde parou se o comprovante for recusado) e o tempo em que a conta de recebimento está sem conexão (ninguém é bloqueado enquanto durar; com o pagamento online desligado, bloqueia normalmente, RN-PAG-01a). Reconectada a conta, quem já passou do prazo é bloqueado na execução seguinte, sem carência nem novo aviso. (Issue 111.)
- **RN-INA-03.** Aviso fixo 5 dias antes do bloqueio, por e-mail e no portal, só quando a academia bloqueia por atraso. O "Precisa de atenção" lista os bloqueios dos próximos 5 dias (a lista entra com o redesenho dos Inícios, issues #923 e #924). Só recebe o aviso, e só entra na lista, a modalidade ativa: a já bloqueada e a encerrada não têm mais o que bloquear. (Issue 1198.) Cada data nova de bloqueio tem o próprio aviso. Quando o dia do aviso já passou numa cobrança segurada pela data mínima da RN-INA-01, ele sai na execução seguinte e o bloqueio dela passa para 5 dias depois. Com o bloqueio desligado, o aviso já enviado some do portal. (#1275) (Decisão do agente, 30/12/2026.)
- **RN-INA-04.** Modalidade bloqueada sai das turmas daquela modalidade, não recebe graduação, comunicado nem cobrança nova. O Professor vê só um aviso neutro, "Peça para falar com a recepção", sem dizer que é dívida. O vínculo de turma é guardado (é o que permite reativar): na lista simples da turma e da aula o aluno aparece com esse aviso, e no Início do Professor não aparece. A modalidade bloqueada continua sendo matrícula em aberto: não se matricula a mesma de novo, só se encerra, e ela impede anonimizar o aluno e desativar modalidade ou turma principal. Outra modalidade pode ser adicionada a um Inativo.
- **RN-INA-05.** Reativação automática: **cada modalidade volta quando as mensalidades vencidas dela (e as parcelas delas) são pagas**, e a gestão é avisada no sino. Dívida de outra modalidade, taxa de matrícula e avulsa não seguram o bloqueio. Exemplo: quem deve Jiu-Jitsu e Muay Thai e paga só o Jiu-Jitsu volta a treinar Jiu-Jitsu. Vale para a bloqueada por atraso e para a bloqueada pela gestão. Só a confirmação de um pagamento reativa: cancelar cobrança não reativa sozinho, e cobrança em conferência ainda não conta como paga. **Cobrança da volta:** o dia de vencimento continua o mesmo, e a volta cobra só os dias entre ela e o próximo vencimento (RN-PLA-10), com vencimento no dia da volta; os dias já cobertos por mensalidade paga não são cobrados de novo, e o tempo bloqueado não é cobrado. Se a academia não quiser cobrar esses dias, cancela a cobrança (RN-COB-10). (Decisão do dono de 29/12/2026; antes, era preciso quitar tudo e o resto do mês não era cobrado.) Na modalidade bloqueada pela gestão, só traz de volta o pagamento de uma cobrança que estava vencida ou de uma parcela: pagar adiantado não desfaz o bloqueio. O dia da volta é o da confirmação do pagamento, na data da academia, e a cobrança dos dias tem 5 dias de tolerância antes de contar como atraso, como a primeira da matrícula. Ao bloquear, por atraso ou pela gestão, a mensalidade em aberto da modalidade que ainda não começou é cancelada pelo sistema (a academia não cobra o mês em que o aluno não treina); a paga, a em conferência e a já começada não mudam. Mensalidade cancelada ou devolvida não cobre dia nenhum na conta da volta. Sem cobrança nova quando já há encerramento pedido (se for recusado, os dias entram na próxima) ou a academia está sem acesso pela assinatura. A tela mostra a conta antes de a pessoa confirmar o pagamento ou a reativação. (#1276) (Decisão do agente, 31/12/2026.)
- **RN-INA-06.** A gestão pode, por aluno ou para vários marcados (RNF-63): **Bloquear**, com motivo (some a ação "Inativar"); **Reativar** mesmo com débito, a qualquer hora, caso em que o prazo recomeça do zero; **Pausar** (RN-INA-13), se a função está ligada; e cancelar cobranças acumuladas, com motivo. Bloquear para as cobranças novas e avisa o aluno; a janela lembra que, para quem vai ficar fora e voltar, o certo é Pausar. Os motivos de Bloquear são pedido do aluno, financeiro e outro; viagem e lesão são motivos de pausa (decisão do agente, 31/12/2026). O prazo que recomeça é o das cobranças que a modalidade já tem: conta da reativação, ou do vencimento, se for depois. A reativação devolve o vínculo de turma guardado e cobra os dias da volta (RN-INA-05). "Cobranças acumuladas" são as vencidas em aberto do aluno, de qualquer tipo. (Decisão do dono de 29/12/2026.)
- **RN-INA-07.** **Retirado** (29/12/2026): a gestão desfaz um bloqueio manual quando quiser, sem esperar 2 dias.
- **RN-INA-08.** Portal do aluno Inativo: cobranças em aberto com "Pagar", histórico financeiro, recibos, dados da conta e contato da academia. A carteirinha continua visível, com o selo "Inativo". Agenda, avisos e graduação ficam ocultos. O aluno pausado vê o mesmo portal, com o selo "Pausado" e a data de volta. "Inativo" no portal é calculado do que existe: aluno matriculado sem modalidade ativa (RN-POR-08).
- **RN-INA-09.** Ex-aluno sem débito vê o histórico financeiro e os recibos pelo prazo da organização (padrão 12 meses). Depois o acesso do vínculo é desligado, sem apagar dados. O prazo conta do último encerramento; dívida paga depois dele desliga o acesso na execução seguinte, e só uma nova matrícula religa. Ex-aluno com débito vê como o Inativo.
- **RN-INA-10.** Todas as mudanças de situação vão para a auditoria e geram e-mail ao aluno ou ao responsável financeiro do menor (bloqueio, reativação, encerramento). No encerramento vindo de pedido do portal, a resposta do pedido é o aviso.
- **RN-INA-11.** **Retirado** (19/11/2026): a assinatura não conta alunos (ver `16`).
- **RN-INA-12.** Academia que não bloqueia por atraso: quando uma modalidade chega a **2 mensalidades vencidas sem pagar**, o aluno entra no "Precisa de atenção" ("2 mensalidades sem pagar") e a gestão recebe uma notificação. O alerta oferece Enviar lembrete, Pausar (se a função está ligada), Bloquear ou Encerrar, e some quando sobra menos de 2. As mensalidades continuam nascendo até alguém decidir. No plano de vários meses, conta uma vencida há mais de 30 dias. (Decisão do dono de 29/12/2026.) (Plano de vários meses: decisão do agente.)
- **RN-INA-13.** **Pausa.** Função desligada de início (RN-ORG-18), porque nem toda academia aceita. Só a gestão lança, nunca o aluno pelo portal, com motivo da lista (lesão, viagem, gestação, trabalho ou estudo, outro) e **data de volta** (de amanhã até 6 meses). Ao lançar, ela escolhe entre **não cobrar** e **cobrar um valor menor** por mensalidade durante a pausa. Cobrança já paga não muda; a que está em aberto e vence dentro da pausa, a gestão mantém ou cancela. O aluno guarda a turma, não aparece como ativo nela e volta sozinho na data; a gestão pode antecipar ou adiar. Na volta, cobra só os dias até o próximo vencimento, como na RN-INA-05. No plano de vários meses já pago, pausa sem cobrança empurra o fim do período pelos mesmos dias. A pausa não apaga dívida anterior e não bloqueia. Início, mudança e volta vão para a auditoria e para os Avisos do portal; o aluno recebe e-mail ao pausar e na véspera da volta. (Decisão do dono de 29/12/2026.) (Lista de motivos, 6 meses e plano de vários meses: decisão do agente.)

## Requisitos

- **RF-INA-01.** Na ficha, cada modalidade mostra a situação e, se em atraso e com o bloqueio ligado, "Bloqueia em [data]"; se pausada, "Volta em [data]".
- **RF-INA-02.** Ações Bloquear, Pausar (só com a função ligada), Reativar e Cancelar cobranças acumuladas, com resumo do efeito, valores e motivo; na ficha e na barra de seleção da lista de alunos (RNF-63).
- **RF-INA-03.** Tarefa diária de bloqueio, com trava, no fuso de cada academia, às 6h. A tarefa roda de hora em hora e só age a partir das 6h locais, para recuperar o que perdeu com o sistema parado. (Issue 111.)

## Pronto quando

- Teste de ponta a ponta: cobrança atrasa, recebe os avisos, bloqueia no dia certo, o aluno paga pelo portal e volta a Ativo sozinho.
- Academia com a conta desconectada não bloqueia ninguém, e academia com o bloqueio desligado também não.
- Pagar uma modalidade devolve só ela, no mesmo minuto, sem cobrar duas vezes o mesmo período.
- Aluno com a modalidade bloqueada não aparece entre os alunos da turma no Início do Professor nem recebe comunicado.
