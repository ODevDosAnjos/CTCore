# 11 · Pagamentos e Mercado Pago

Entrega 1 com o simulador de pagamento; Mercado Pago real na Entrega 2 · Fase 11 · Depende de: 10 · Código: PAG

## Objetivo

Receber online, direto na conta do Mercado Pago de cada unidade, com baixa automática e conferência contra o provedor.

## Dados

- **Conexão de pagamento:** unidade, provedor (Mercado Pago), identificador da conta, tokens (criptografados), conectado em, conectado por, situação (Conectada, Desconectada, Token expirado). Na unidade (`unit_settings`): a situação é derivada (referência da conta preenchida é Conectada; sem ela, o motivo da perda, Desconectada ou Token expirado; sem os dois, nunca conectada), com a data da última mudança e quem conectou; a referência da conta nunca sai do servidor (nem em resposta, auditoria ou log). Também por unidade: um interruptor por meio online (RN-PAG-04a) e o interruptor da chave Pix de contingência (RN-PAG-17a). (Issue 97.)
- **Tentativa de pagamento:** cobrança(s), meio, valor, identificador no provedor, situação (Criada, Aprovada, Recusada, Expirada, Estornada, Contestada), resposta do provedor.
- **Débito automático:** aluno ou responsável, unidade, cartão (código do provedor e 4 últimos dígitos), ativo, falhas seguidas.
- **Aviso do provedor (webhook):** identificador, conteúdo, recebido em, processado em, resultado.

## Regras

### Conexão

- **RN-PAG-01.** Cada unidade conecta a própria conta pelo botão "Conectar", por autorização no Mercado Pago (OAuth). Ninguém copia chave. Não existe split: a unidade recebe 100%.
- **RN-PAG-02.** O token fica criptografado e nunca volta à tela. A tela mostra "Conectado em [data] por [pessoa]" e os botões "Reconectar" e "Desconectar" (que pede senha).
- **RN-PAG-03.** O código de pagamento fica atrás de uma interface de provedor. Trocar ou somar provedor não muda as regras de `10`.

### Meios de pagamento

- **RN-PAG-04.** Meios online: Pix, cartão de crédito, cartão de débito e boleto. O boleto só é gerado quando o aluno pede.
- **RN-PAG-04a.** Cada unidade liga e desliga cada meio online (Pix, cartão de crédito, cartão de débito, boleto e débito automático), todos ligados por padrão; com a conta conectada, ao menos um fica ligado. O portal só oferece os meios ligados. Desligar um meio não afeta pagamentos já feitos, e débitos automáticos já ativos continuam até serem cancelados. (Decisão do dono de 19/11/2026.)
- **RN-PAG-05.** Não há taxa repassada ao aluno: o valor pago é o da cobrança, em qualquer meio, e a taxa do meio de pagamento fica com a academia, que a considera no preço. O portal mostra um total só, e o recibo não tem linha de taxa. (Decisão do dono de 09/12/2026; antes a unidade informava a taxa de cada meio e o portal mostrava o total de cada um. A tabela de taxas da #97 e o campo de taxa do pagamento saem na Sprint 11.5.)
- **RN-PAG-06.** Pix do Mercado Pago vale 30 minutos; um clique gera outro. A confirmação aparece na tela sem recarregar.
- **RN-PAG-07.** Boleto vence junto com a cobrança; se ela já venceu, 3 dias úteis à frente. O prazo de inativação não muda por causa do boleto. O portal avisa que a confirmação leva até 3 dias úteis.
- **RN-PAG-08.** Dados de cartão vão direto do navegador ao Mercado Pago, pelo formulário seguro dele. O sistema guarda só o código do cartão e os 4 últimos dígitos.
- **RN-PAG-09.** Débito automático no cartão é opcional para o aluno ou responsável. Cobra no vencimento. Se falhar, avisa, tenta de novo em 3 e em 6 dias e, persistindo, desliga o débito automático e avisa.

### Confirmação e conferência

- **RN-PAG-10.** A baixa só acontece com a confirmação do provedor (webhook ou consulta), nunca pelo retorno do navegador.
- **RN-PAG-11.** O mesmo aviso ou a mesma confirmação recebidos duas vezes não geram dois pagamentos. Cobrança paga não pode ser paga de novo; se o provedor confirmar um segundo pagamento, vira "Pagamento em duplicidade" (RN-COB-15; caso, aviso e fechamento na RN-PAG-19).
- **RN-PAG-12.** Conciliação: a cada hora o sistema consulta no Mercado Pago as cobranças pendentes dos últimos 7 dias; de madrugada confere todos os pagamentos do dia anterior. Divergências viram alerta no painel da plataforma.
- **RN-PAG-13.** Cada pagamento e cada tentativa recusada vão para a auditoria e geram notificação na gestão.

### Estorno e contestação

- **RN-PAG-14.** Estorno pelo sistema, total ou parcial, no Mercado Pago. Motivo obrigatório e auditoria. A cobrança fica "Estornada" (no total) e o recibo é cancelado. No parcial, a cobrança continua "Paga", o recibo original é cancelado e sai um novo com o valor líquido, o mesmo número com sufixo (ex.: 0153-A) e a observação do estorno.
- **RN-PAG-15.** Pagamento em Pix na chave, dinheiro, maquininha ou transferência é devolvido por fora; o Administrador marca "Estornado" com motivo.
- **RN-PAG-16.** Contestação no cartão chega pelo webhook e vira alerta. Se o banco der razão ao aluno, a cobrança volta a "Em aberto" (Pendente ou Em atraso conforme a data).

### Mercado Pago indisponível ou desconectado

- **RN-PAG-17.** Com a unidade desconectada, token expirado ou o provedor fora do ar: as cobranças continuam sendo geradas; o portal esconde cartão e boleto e mostra só a chave Pix da unidade, se houver, com "Envie o comprovante"; débitos automáticos são adiados; Coordenador e Administrador recebem alerta urgente por e-mail e uma faixa vermelha com "Reconectar" até resolver.
- **RN-PAG-17a.** A chave "Aceitar Pix na chave quando o pagamento online estiver fora" (ligada por padrão, por unidade) decide a parte da chave Pix na RN-PAG-17: desligada, o portal não mostra a chave e diz "O pagamento online está indisponível. Fale com a academia" com o contato da unidade; o resto da RN-PAG-17 continua valendo (ninguém é inativado). (Decisão do dono de 19/11/2026.)
- **RN-PAG-18.** Enquanto a unidade estiver desconectada, ninguém é inativado por atraso nela.
- **RN-PAG-19.** Dinheiro que o provedor confirmou e não virou baixa abre um caso para a gestão da unidade, um por tentativa e cobrança. É "Pagamento em duplicidade" o segundo pagamento aprovado de cobrança já paga. É "Pagamento sem baixa" o pagamento aprovado quando o valor da cobrança mudou, a cobrança não está aberta (nem paga), o valor do provedor difere do da tentativa, a tentativa estava recusada ou expirada, ou a gravação da baixa falhou. Cada caso novo notifica a gestão da unidade (Administradores dela e Coordenadores), uma vez por pagamento, e aparece em "Precisa de atenção" no Início até fechar. Fecha quando a gestão com cobranças completo marca o que fez (devolvido, usado como crédito ou, no sem baixa, baixa dada na cobrança certa), quando o provedor devolve o dinheiro, ou quando a nova tentativa da baixa que falhou dá certo; fechado, não reabre. Cobrança com caso sem baixa aberto não conta como em atraso e não recebe lembrete nem aviso de bloqueio. Aviso de pagamento que o sistema não conhece não gera caso. (Decisão do agente, issue 922.)

## Requisitos

- **RF-PAG-01.** Configurações › Unidades › [unidade] › Recebimento: conexão, uma chave por meio online (RN-PAG-04a), chave Pix e a chave "Aceitar Pix na chave quando o pagamento online estiver fora" (RN-PAG-17a).
- **RF-PAG-02.** Janela de pagamento no portal: cobrança(s) escolhida(s), total a pagar (um só, igual em todos os meios, RN-PAG-05), escolha do meio, quem processa ("Pagamento processado pelo Mercado Pago").
- **RF-PAG-03.** Pix: QR Code, copia e cola, contador de validade, "Gerar novo".
- **RF-PAG-04.** Cartão: formulário seguro do Mercado Pago, resposta na hora. Recusado: "Nada foi cobrado. A mensalidade continua em aberto." com "Tentar outro cartão", "Pagar com Pix" e "Pagar depois".
- **RF-PAG-05.** Boleto: gerar, copiar linha digitável, baixar PDF, enviar por e-mail.
- **RF-PAG-06.** Confirmado: valor, meio, data e hora, referência, recibo para baixar; recibo por e-mail para quem pagou.
- **RF-PAG-07.** Débito automático no portal: ativar com cartão, ver cartão (4 últimos dígitos), trocar, desativar.
- **RF-PAG-08.** Estornar (total ou parcial) no painel da cobrança.

## Pronto quando

- Em sandbox, um Pix pago dá baixa sem ninguém tocar na gestão, e um webhook repetido não cria segundo pagamento.
- Um webhook perdido é recuperado pela conciliação da hora seguinte.
- Com a unidade desconectada, o portal mostra só a chave Pix e ninguém é inativado nela.
- Nenhum número de cartão passa pelo servidor (conferido nos logs e nas requisições).
