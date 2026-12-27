# 11 · Pagamentos e Mercado Pago

Entrega 1 com o simulador de pagamento; Mercado Pago real na Entrega 2 · Fase 11 · Depende de: 10 · Código: PAG

## Objetivo

Receber online, direto na conta do Mercado Pago de cada unidade, com baixa automática e conferência contra o provedor.

## Dados

- **Conta de recebimento:** organização, apelido, provedor (Mercado Pago), identificador da conta, tokens (criptografados), situação (Conectada, Desconectada, Token expirado), data da última mudança, quem conectou e se é a padrão. A referência da conta nunca sai do servidor (nem em resposta, auditoria ou log). Cada unidade diz qual conta usa: a padrão, outra ou nenhuma (`unit_settings`). Também por unidade: um interruptor por meio online (RN-PAG-04a; o saldo do Mercado Pago não tem interruptor) e o interruptor da chave Pix de contingência (RN-PAG-17a). (Issues 97 e 1006.)
- **Tentativa de pagamento:** o link da página de pagamento do provedor (Checkout Pro): cobrança(s), valor, meios oferecidos, validade, situação e a conta de recebimento em que foi criada. Cada pagamento que o provedor recebe nesse link é um registro próprio, com o meio escolhido na página, a situação, o valor devolvido e, no boleto, o vencimento e o endereço. (Issue 1005, 25/12/2026.)
- **Aviso do provedor (webhook):** identificador, conteúdo, recebido em, processado em, resultado.

## Regras

### Conexão

- **RN-PAG-01.** A conta de recebimento é da organização: o Coordenador conecta uma ou mais, por autorização no Mercado Pago (OAuth), e dá um apelido a cada uma (obrigatório, até 60 caracteres, sem repetir). Ninguém copia chave. Não existe split: a conta recebe 100%. A primeira conta conectada vira a padrão e vale para toda unidade que não escolheu outra, inclusive as criadas depois. Conta não é excluída nem renomeada. (Issue 1006.)
- **RN-PAG-01a.** Cada unidade usa a conta padrão, outra conta conectada ou nenhuma ("Não usar pagamento online"); só o Coordenador escolhe. Sem pagamento online, o portal não oferece "Pagar", a chave Pix da unidade aparece sempre que preenchida (não depende da chave da RN-PAG-17a), o atraso bloqueia como numa unidade conectada e não há faixa nem alerta. Organização sem conta deixa a unidade não conectada (RN-PAG-17). Cada tentativa de pagamento guarda a conta em que foi criada: trocar a conta da unidade vale para os próximos pagamentos, e os anteriores são conferidos na conta de origem; o link ainda vivo da conta antiga é cancelado no próximo "Pagar". (Issue 1006.)
- **RN-PAG-02.** O token fica criptografado e nunca volta à tela. A tela mostra "Conectado em [data] por [pessoa]" e os botões "Reconectar", "Desconectar" (que pede senha e antes mostra as unidades afetadas e quantos pagamentos estão pendentes) e "Usar como padrão", tudo só para o Coordenador; o Administrador só vê a situação da conta das unidades dele. Desconectar a conta padrão não elege outra. (Issue 1006.)
- **RN-PAG-03.** O código de pagamento fica atrás de uma interface de provedor. Trocar ou somar provedor não muda as regras de `10`.

### Meios de pagamento

- **RN-PAG-04.** Meios online: Pix, cartão de crédito, cartão de débito, boleto e saldo da conta Mercado Pago. O aluno escolhe o meio na página de pagamento do Mercado Pago, para onde o ctcore o leva; o ctcore não pede dado de cartão, não mostra QR Code de Pix e não gera boleto. (Issue 1005, 25/12/2026.)
- **RN-PAG-04a.** Cada unidade liga e desliga cada meio online (Pix, cartão de crédito, cartão de débito e boleto), todos ligados por padrão; ao menos um fica ligado. Meio desligado não aparece na página do Mercado Pago. O saldo da conta Mercado Pago aparece sempre, sem interruptor. Desligar um meio não afeta pagamentos já feitos nem links já criados. (Decisão do dono de 19/11/2026; sem débito automático e com saldo desde a issue 1005.)
- **RN-PAG-05.** Não há taxa repassada ao aluno: o valor pago é o da cobrança, em qualquer meio, e a taxa do meio de pagamento fica com a academia, que a considera no preço. O portal mostra um total só, e o recibo não tem linha de taxa. (Decisão do dono de 09/12/2026; antes a unidade informava a taxa de cada meio e o portal mostrava o total de cada um. A tabela de taxas da #97 e o campo de taxa do pagamento saem na Sprint 11.5.)
- **RN-PAG-06.** O link da página de pagamento vale 15 minutos; depois disso, um novo clique em "Pagar" gera outro. Ao voltar da página, a tela acompanha a confirmação sem recarregar; o endereço de volta nunca muda a situação de nada. (Issue 1005, 25/12/2026.)
- **RN-PAG-07.** O boleto é gerado na página do Mercado Pago e vence 3 dias úteis depois. Vale para a mensalidade, a fatura da assinatura e a primeira fatura do cadastro. Gerar não é pagar: a dívida continua em aberto, sem recibo, desbloqueio nem acesso, com o aviso “Boleto gerado, aguardando confirmação”, o vencimento e o link para abrir o boleto; só a confirmação do provedor dá a baixa (RN-PAG-10), e o atraso, o bloqueio e o prazo de inativação não mudam. Quem tem boleto aberto e clica em “Pagar” é avisado para não pagar duas vezes e pode pagar por outro meio. Boleto vencido sem pagamento volta ao normal, sem alerta. Cadastro com boleto a vencer não é apagado. Se uma cobrança do boleto muda de valor ou deixa de estar em aberto, o portal não oferece mais o boleto e avisa que ele não vale; no reajuste, o e-mail também avisa. Pago mesmo assim, segue a RN-PAG-19. (Issue 1005, 25/12/2026; issue 1187.)
- **RN-PAG-08.** Nenhum dado de cartão passa pelo ctcore nem é guardado nele: nem número, validade ou código de segurança, nem referência de cartão salvo. (Issue 1005, 25/12/2026.)
- **RN-PAG-09.** **Retirado** (issue 1005, 25/12/2026): não há débito automático no ctcore.

### Confirmação e conferência

- **RN-PAG-10.** A baixa só acontece com a confirmação do provedor (webhook ou consulta), nunca pelo retorno do navegador. A data do pagamento é a que o provedor informa, não a hora em que o ctcore a processou: ela decide “Paga” ou “Paga com atraso”, sai no recibo e define o dia em Recebimentos, nos Inícios e no resumo do mês, no fuso da unidade. Sem data do provedor, ou com data no futuro, vale a hora da baixa; data anterior à criação do link vale a da criação. Quem pagou no recibo (RN-COB-16) e a volta da modalidade bloqueada (RN-INA-05) seguem o momento da baixa. (Issue 1173.)
- **RN-PAG-11.** O mesmo aviso ou a mesma confirmação recebidos duas vezes não geram dois pagamentos. Cobrança paga não pode ser paga de novo; se o provedor confirmar um segundo pagamento, vira "Pagamento em duplicidade" (RN-COB-15; caso, aviso e fechamento na RN-PAG-19).
- **RN-PAG-12.** Conciliação: a cada hora o sistema consulta no Mercado Pago as cobranças pendentes dos últimos 7 dias; de madrugada confere todos os pagamentos do dia anterior. Divergências viram alerta no painel da plataforma.
- **RN-PAG-13.** Cada pagamento e cada tentativa recusada vão para a auditoria e geram notificação na gestão.

### Estorno e contestação

- **RN-PAG-14.** O ctcore não estorna pagamento online. O estorno é feito pela unidade no Mercado Pago e o ctcore o reflete: no total, a cobrança fica "Estornada" e o recibo é cancelado; no parcial, a cobrança continua "Paga", o recibo original é cancelado e sai um novo com o valor líquido, o mesmo número com sufixo (ex.: 0153-A). O parcial sai primeiro do dinheiro do mesmo pagamento que não virou baixa (casos da RN-PAG-19): o caso de valor igual ao devolvido; senão, os que a gestão já marcou como devolvidos e depois os abertos, em ordem de vencimento. O caso que zera fecha. Só o que passar disso é abatido das cobranças quitadas por ele, em ordem de vencimento. Caso usado como crédito ou com baixa dada à mão já tem destino e não entra. Vai para a auditoria e não gera alerta de divergência. No histórico da cobrança, a linha diz que o estorno foi feito no provedor, sem pessoa nem motivo. (Issue 1005, 25/12/2026; issues 1173 e 1187.)
- **RN-PAG-15.** Pagamento em Pix na chave, dinheiro, maquininha ou transferência é devolvido por fora; o Administrador marca "Estornado" com motivo.
- **RN-PAG-16.** Contestação no cartão chega pelo webhook e vira alerta. Se o banco der razão ao aluno, a cobrança volta a "Em aberto" (Pendente ou Em atraso conforme a data).

### Mercado Pago indisponível ou desconectado

- **RN-PAG-17.** Com a conta da unidade desconectada, com o token expirado, sem conta nenhuma ou com o provedor fora do ar: as cobranças continuam sendo geradas; o portal esconde o pagamento online e mostra só a chave Pix da unidade, se houver, com "Envie o comprovante". Quando uma conta cai, todas as unidades que a usam entram nessa situação; o Coordenador e os Administradores de cada uma recebem alerta urgente por e-mail e uma faixa vermelha até resolver, com "Reconectar" para o Coordenador e "Fale com o Coordenador" para o Administrador. (Issue 1006.)
- **RN-PAG-17a.** A chave "Aceitar Pix na chave quando o pagamento online estiver fora" (ligada por padrão, por unidade) decide a parte da chave Pix na RN-PAG-17: desligada, o portal não mostra a chave e diz "O pagamento online está indisponível. Fale com a academia" com o contato da unidade; o resto da RN-PAG-17 continua valendo (ninguém é inativado). (Decisão do dono de 19/11/2026.)
- **RN-PAG-18.** Enquanto a conta da unidade não estiver conectada, ninguém é inativado por atraso nela. Unidade sem pagamento online (RN-PAG-01a) bloqueia normalmente. (Issue 1006.)
- **RN-PAG-19.** Dinheiro que o provedor confirmou e não virou baixa abre um caso para a gestão da unidade, um por pagamento do provedor e cobrança. É "Pagamento em duplicidade" o segundo pagamento aprovado de cobrança já paga. É "Pagamento sem baixa" o pagamento aprovado quando o valor da cobrança mudou, a cobrança não está aberta (nem paga), o valor do provedor difere do da tentativa, a tentativa estava recusada ou expirada, ou a gravação da baixa falhou. Cada caso novo notifica a gestão da unidade (Administradores dela e Coordenadores), uma vez por pagamento, e aparece em "Precisa de atenção" no Início até fechar. Fecha quando a gestão com cobranças completo marca o que fez (devolvido, usado como crédito ou, no sem baixa, baixa dada na cobrança certa), quando o provedor devolve o dinheiro (devolvido em parte, o caso segue aberto com o que falta), ou quando a nova tentativa da baixa que falhou dá certo; fechado, não reabre. Cobrança com caso sem baixa aberto não conta como em atraso e não recebe lembrete nem aviso de bloqueio; enquanto ela estiver em aberto, a lista do Financeiro do portal e a janela “Pagar” avisam que já há um pagamento em conferência com a academia, sem impedir de pagar. Aviso de pagamento que o sistema não conhece não gera caso. (Decisão do agente, issue 922; issues 1173 e 1187.)

## Requisitos

- **RF-PAG-01.** Configurações › Organização › Recebimento (só o Coordenador): as contas, com apelido, situação, data, quem conectou e as unidades que usam cada uma; Conectar conta, Reconectar, Desconectar e Usar como padrão. Configurações › Unidades › [unidade] › Recebimento: "Conta que recebe" (o Coordenador escolhe; o Administrador lê), uma chave por meio online (RN-PAG-04a), chave Pix e a chave "Aceitar Pix na chave quando o pagamento online estiver fora" (RN-PAG-17a); sem pagamento online, as chaves dos meios e a da RN-PAG-17a não aparecem. (Issue 1006.)
- **RF-PAG-02.** Janela de pagamento no portal: cobrança(s) escolhida(s), total a pagar (um só, igual em todos os meios, RN-PAG-05), quem processa ("Pagamento processado pelo Mercado Pago") e o botão "Pagar", que leva à página do Mercado Pago. Com boleto pendente, avisa antes de gerar outro pagamento. (Issue 1005, 25/12/2026.)
- **RF-PAG-03.** **Retirado** (issue 1005): o Pix é pago na página do Mercado Pago.
- **RF-PAG-04.** Volta da página de pagamento, na própria tela: "Confirmando", "Confirmado" (RF-PAG-06), "Recebido, sem baixa" (o dinheiro entrou e não deu baixa, no todo ou em parte: a academia confere, RN-PAG-19), "Devolvido" (devolução total ou contestação perdida), "Ainda não confirmado" (depois de 60 segundos ou com boleto pendente) ou "Não concluído", com "Tentar de novo". Só diz "Confirmado" se houve baixa e nada do pagamento está em conferência. (Issue 1005, 25/12/2026; issue 1187.)
- **RF-PAG-05.** **Retirado** (issue 1005): o boleto é gerado e baixado na página do Mercado Pago (RN-PAG-07).
- **RF-PAG-06.** Confirmado: valor, meio, data e hora, referência, recibo para baixar; recibo por e-mail para quem pagou.
- **RF-PAG-07.** **Retirado** (issue 1005): não há débito automático.
- **RF-PAG-08.** Estornar (total ou parcial), no painel da cobrança, o pagamento feito por fora do provedor (RN-PAG-15). Pagamento online não tem o botão (RN-PAG-14). (Issue 1005, 25/12/2026.)

## Pronto quando

- Em sandbox, um Pix pago dá baixa sem ninguém tocar na gestão, e um webhook repetido não cria segundo pagamento.
- Um webhook perdido é recuperado pela conciliação da hora seguinte.
- Com a unidade desconectada, o portal mostra só a chave Pix e ninguém é inativado nela.
- Nenhuma tela, rota ou tabela do ctcore recebe dado de cartão.
