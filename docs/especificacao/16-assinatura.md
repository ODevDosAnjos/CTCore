# 16 · Assinatura da plataforma

Entrega 1 · Fase 16 · Depende de: 01, 02, 12 · Código: ASS

## Objetivo

Cobrar a organização todo mês por uma assinatura base, que inclui o Coordenador, mais as vagas de Administrador que ela usa. Alunos, responsáveis e professores não pagam e não têm limite. É a única receita da plataforma.

Modelo decidido pelo dono em 19/11/2026, no lugar da cobrança por número de alunos ativos.

## Preço

| Item | Assinatura mensal |
| --- | --- |
| Base: a organização, todas as suas unidades e o login do Coordenador | R$ 150 |
| Cada vaga de Administrador (RN-ASS-21) | Mais R$ 50 |

Exemplos: só o Coordenador, R$ 150; uma unidade com um Administrador, R$ 200; um Administrador que gere duas unidades, R$ 250.

Alunos, responsáveis, professores e unidades não mudam o preço; os limites da RN-ORG-05 continuam valendo. Não existem plano escolhido, upgrade, downgrade nem plano anual. Descontos seguem a RN-ASS-24.

## Situações

| Situação | Quando | O que acontece |
| --- | --- | --- |
| Aguardando pagamento | Cadastro feito, primeiro pagamento pendente | Lembretes no 1º e no 5º dia; apagada no 7º dia sem pagamento |
| Ativa | Pagamento em dia | Tudo funciona |
| Cortesia | Concedida pelo painel | Tudo funciona; adia a próxima fatura |
| Em atraso | Do vencimento até 7 dias | Aviso na gestão e por e-mail; tudo funciona |
| Somente leitura | De 8 a 30 dias | A gestão consulta e exporta, mas não cadastra nem altera; cobranças dos alunos e o portal seguem funcionando |
| Suspensa | Após 30 dias, por até 90 | Só a tela Assinatura e a exportação; portal indisponível; não nascem mensalidades nem saem avisos aos alunos (RN-ASS-27) |
| Cancelamento agendado | Coordenador cancelou | Tudo funciona até o fim do ciclo pago |
| Cancelada | Fim do ciclo após cancelar, ou 90 dias suspensa | Exportação por 30 dias; nada nasce nem é enviado aos alunos (RN-ASS-27) |
| Encerrada | 30 dias após Cancelada | Sem acesso; os dados são apagados conforme a RN-LGP-09 |

O Coordenador é avisado antes de cada mudança de situação.

## Regras

- **RN-ASS-01.** **Retirado** (19/11/2026): a assinatura não conta alunos. Substituído pela RN-ASS-20.
- **RN-ASS-02.** **Retirado** (19/11/2026): o pico do ciclo passou a ser de vagas de Administrador. Substituído pela RN-ASS-22.
- **RN-ASS-03.** **Retirado** (19/11/2026): não existem faixas. Substituído pela RN-ASS-22.
- **RN-ASS-04.** **Retirado** (19/11/2026): não existem faixas. Substituído pela RN-ASS-23.
- **RN-ASS-05.** **Retirado** (19/11/2026): substituído pela RN-ASS-25.
- **RN-ASS-06.** Pagamento pela conta da plataforma no Mercado Pago, na página de pagamento dele, avulso a cada fatura, com qualquer meio oferecido lá. Não há renovação automática nem cartão guardado. (Issue 1005, 25/12/2026.)
- **RN-ASS-07.** Avisos 7 dias e 1 dia antes do vencimento, na gestão e por e-mail, com valor, data e caminho para pagar. Não são enviados se a fatura já está paga. Os avisos de vencimento e de atraso saem também para o E-mail das Faturas, uma vez por endereço; igual ao do Coordenador, não repete. O de fatura gerada sai só para ele, no dia em que a fatura nasce em aberto. Sem o e-mail preenchido, só o Coordenador é avisado.
- **RN-ASS-08.** Pagar a fatura devolve o acesso completo na hora, sem ação da equipe. Quem estava sem acesso recomeça o ciclo (RN-ASS-26).
- **RN-ASS-09.** Só o Coordenador vê e paga faturas. Os Administradores veem uma faixa de aviso quando há atraso, somente leitura ou suspensão.
- **RN-ASS-10.** Cancelamento vale até o fim do ciclo pago, sem devolução proporcional. Confirmação digitada e senha.
- **RN-ASS-11.** Sem teste gratuito. Reembolso integral se pedido em até 7 dias do primeiro pagamento, uma vez por CNPJ ou CPF, informado só nos Termos de uso (não é argumento de venda). Conta o primeiro pagamento maior que zero, na data que o provedor informa (RN-PAG-10); fatura de R$ 0,00 não abre prazo nem é estornável. O estorno é feito pela equipe no Mercado Pago e registrado no painel.
- **RN-ASS-12.** Conta nova nasce vazia. Nenhum dado é transferido de uma organização anterior.
- **RN-ASS-13.** Cortesia adia a próxima fatura pelo número de dias concedido, com aviso 7 e 1 dia antes do fim.
- **RN-ASS-14.** Reajuste de preço com aviso de 30 dias. Mudança dos Termos pede novo aceite do Coordenador no próximo login.
- **RN-ASS-15.** **Retirado** (19/11/2026): a proteção contra burla passou a ser o pico de vagas (RN-ASS-22), a sessão única de gestão (RN-ACE-23) e o alerta do painel (RN-PNL-05).
- **RN-ASS-16.** Nenhuma situação apaga dados antes do prazo de saída.
- **RN-ASS-17.** Mudanças de situação vão para a auditoria e aparecem no painel da plataforma.
- **RN-ASS-18.** A academia piloto recebe cortesia até o lançamento e, depois, um desconto registrado no painel (RN-ASS-24; exemplo: 50% por 12 ciclos).
- **RN-ASS-19.** A primeira cobrança real só acontece depois de a empresa ter CNPJ.
- **RN-ASS-20.** A fatura é a base (R$ 150), que inclui a organização, todas as unidades e o Coordenador, mais R$ 50 por vaga de Administrador. Alunos, responsáveis e professores não pagam, em qualquer quantidade. Os valores vêm da tabela de preços do painel (RF-PNL-06).
- **RN-ASS-21.** Vaga é um Administrador ativo em uma unidade ativa: quem gere duas unidades ocupa duas vagas, com um login só. O Coordenador nunca ocupa vaga, nem quando se nomeia Administrador de uma unidade (RN-ORG-07). Convite enviado e ainda não aceito não ocupa vaga. Desativar a unidade libera as vagas dela.
- **RN-ASS-22.** A fatura de cada ciclo cobra as vagas pelo pico do ciclo anterior: o maior número de vagas ativas ao mesmo tempo em qualquer momento daquele ciclo. Toda criação, mudança de unidades e desativação de vínculo de Administrador, e toda desativação de unidade, fica gravada com data e hora, e o pico sai desse registro. Incluir uma vaga não gera cobrança na hora: ela entra na fatura seguinte.
- **RN-ASS-23.** Desativar um Administrador, tirar uma unidade dele ou desativar a unidade não gera devolução nem crédito: a vaga já entrou no pico do ciclo. Trocar a pessoa dentro do mesmo ciclo reaproveita a vaga, porque o pico conta vagas simultâneas e não pessoas. A fatura seguinte reflete o número novo, sem ação de ninguém.
- **RN-ASS-24.** Desconto é percentual ou valor fixo em reais, sobre a fatura inteira (base e vagas), por um número de ciclos ou sem prazo. Ele vem do painel (RF-PNL-04) ou de cupom informado no cadastro da organização (RF-PNL-12, `18`). Descontos não acumulam: com mais de um válido no ciclo, vale o que dá o maior abatimento naquela fatura. A fatura nunca fica negativa. Conceder, trocar e encerrar desconto vai para a auditoria.
- **RN-ASS-25.** A primeira fatura é a base, com o desconto do cupom do cadastro, se houver. Ela não tem vagas: a organização nasce só com o Coordenador.
- **RN-ASS-26.** O período sem acesso não é cobrado. Quando a academia volta de Suspensa, ou de Cancelada por falta de pagamento, depois do fim do ciclo, a cobrança recomeça: o ciclo novo começa no dia em que o acesso volta (a confirmação do pagamento ou a reativação pelo painel), esse passa a ser o dia do ciclo, e a fatura dele nasce na hora, com vencimento em 10 dias, pelo maior número de vagas desde o início do último ciclo. Enquanto está suspensa pelo painel não nasce fatura. Em atraso e Somente leitura não mudam o ciclo: o mês seguinte é cobrado normalmente. (Decisão do agente, issue 1190.)
- **RN-ASS-27.** Em Suspensa, Cancelada e Encerrada não nascem mensalidades, não saem avisos, lembretes nem comunicados aos alunos e responsáveis, ninguém é bloqueado por atraso e os pedidos do portal ficam parados. Pagamento já feito continua sendo confirmado, com recibo. As cobranças em aberto ficam como estão. Ao voltar, nasce só a mensalidade do mês corrente; as dos meses sem acesso não nascem, e a gestão lança como avulsa o que quiser cobrar. Em Somente leitura e em Cancelamento agendado tudo segue normal. (Decisão do agente, issue 1190.)

### Detalhes decididos na tela (issue 128)

- O "até quando" do desconto aparece em ciclos restantes ("por mais 2 ciclos", "sem prazo"), que é o que o servidor sabe.
- O recibo é uma janela da própria tela, montada com os dados da fatura e do titular e impressa pelo navegador; o servidor não gera PDF.
- O e-mail de cobrança (`organization.billing_email`) é guardado e mostrado; ele recebe os avisos da RN-ASS-07, além do aviso do Coordenador pela notificação.
- Os dados de cobrança são do Coordenador e não são barrados por somente leitura nem suspensão.

### Detalhes decididos na tela (issue 131)

- A faixa fica acima da barra superior, em toda tela da gestão, sem botão de fechar, e só aparece em Em atraso (tom de alerta), Somente leitura e Suspensa (tom de perigo). Nas demais situações não há faixa: em Cancelada e Encerrada o servidor já recusa a gestão inteira.
- Textos: "Assinatura em atraso. Regularize o pagamento para evitar a limitação do acesso."; "Assinatura em somente leitura. Você consulta e exporta, mas não cadastra nem altera, até a fatura ser paga."; "Assinatura suspensa. Só a tela Assinatura e a exportação funcionam até o pagamento."
- O Coordenador vê "Pagar fatura", que leva a Configurações › Assinatura › Faturas. O Administrador vê só o aviso, com "Avise o Coordenador da organização.", sem valor nem data (RN-ASS-09).
- Se a consulta da situação falha, a faixa não aparece e a tela segue. Ao pagar a fatura a faixa some sem recarregar a página.
- As notificações de assinatura abrem Configurações › Assinatura (onde se paga), não Organização.

### Detalhes decididos na construção (issue 127)

- **Ciclo (RN-ASS-20).** Mensal, ancorado no dia da abertura; mês curto ajusta ao último dia. A fatura do ciclo nasce no dia em que ele começa, com o pico do ciclo que fechou, e vence 10 dias depois de `max(início do ciclo, dia da geração)`.
- **Desconto (RN-ASS-24).** Só o maior abatimento entra na fatura. Gasta um ciclo apenas o desconto aplicado; o percentual é truncado ao centavo; a fatura nunca fica negativa. Cupom e desconto do painel usam a mesma tabela.
- **Fatura de R$ 0.** Nasce paga, sem chamar a porta de pagamento, e conta como pagamento para o uso do cupom. Não conta como primeiro pagamento para o reembolso (RN-ASS-11).
- **Cortesia (RN-ASS-13).** Soma os dias a partir do maior entre hoje, o fim do último ciclo e a cortesia vigente; a próxima fatura nasce nesse dia.
- **Reembolso (RN-ASS-11).** Registrar o reembolso integral cancela a assinatura na hora e marca a fatura como reembolsada; o documento é guardado só como hash, único por titular.
- **Situação.** Calculada por função pura a partir do vencimento (atraso, somente leitura, suspensa) e gravada pela tarefa diária e ao pagar, conceder ou cancelar. Organização sem linha de assinatura não sofre restrição.
- **Barreira da API.** Somente leitura recusa escrita da gestão (`SUBSCRIPTION_READ_ONLY`); Suspensa, Cancelada e Encerrada recusam gestão e portal (`SUBSCRIPTION_SUSPENDED`). Ficam livres a rota de assinatura, a autenticação e o aviso do provedor.
- **Fora desta entrega.** Apagar dados na Encerrada (RN-LGP-09).

## Requisitos

- **RF-ASS-01.** Configurações › Assinatura (Coordenador), em abas: **Resumo**, **Faturas** e **Pagamento**. Resumo: situação, vagas de Administrador ativas hoje (por unidade, com o nome de quem ocupa), pico de vagas do ciclo, desconto ativo (tipo, valor e até quando), valor previsto da próxima fatura (base, vagas, desconto e total), data da próxima fatura. Faturas: histórico com recibo e "Pagar" na fatura em aberto (RF-ASS-02). Pagamento: dados de cobrança (titular, CNPJ ou CPF e e-mail que recebe as faturas, só do Coordenador; saíram de Configurações › Organização) e "Cancelar assinatura" (RF-ASS-03).
- **RF-ASS-02.** Pagar fatura em aberto: o botão leva à página do Mercado Pago e a tela mostra a volta como em RF-PAG-04; boleto pendente aparece na fatura.
- **RF-ASS-03.** Cancelar assinatura, mostrando até quando funciona e o prazo de exportação.
- **RF-ASS-04.** Faixa no topo da gestão para Coordenador e Administradores conforme a situação.
- **RF-ASS-05.** Em somente leitura, todos os botões de criar e alterar ficam desabilitados com a explicação, e a API recusa escrita.

## Pronto quando

- O pico de vagas do ciclo bate com o registro de mudanças de vínculo de Administrador, e o vínculo do Coordenador nunca entra na conta.
- Trocar o Administrador de uma unidade dentro do ciclo não aumenta o pico.
- Com cupom e desconto do painel no mesmo ciclo, a fatura usa só o maior abatimento.
- Em somente leitura, nenhuma escrita passa pela API da gestão, mas o portal e os pagamentos dos alunos funcionam.
- O pagamento de uma fatura em atraso devolve o acesso sem intervenção.
