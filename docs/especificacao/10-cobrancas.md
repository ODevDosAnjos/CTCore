# 10 · Cobranças

Entrega 1 · Fase 10 · Depende de: 07, 09 · Código: COB

## Objetivo

Gerar, acompanhar e receber o que os alunos devem à unidade. Os meios online e o Mercado Pago estão em `11`.

## Dados

- **Cobrança:** unidade, aluno, quem paga (aluno adulto ou responsável financeiro), tipo (Mensalidade, Taxa de matrícula, Avulsa, Parcela, Diferença de reajuste), modalidade da matrícula (quando houver), mês de referência, descrição, vencimento, composição (plano, benefício aplicado, valor final), valor em centavos, situação, cobrança de origem (para parcelas), motivo (cancelamento, renegociação).
- **Pagamento:** cobrança(s), valor, meio (Pix Mercado Pago, cartão de crédito, cartão de débito, boleto, Pix na chave da unidade, dinheiro, cartão na maquininha, transferência), origem (portal, gestão, débito automático), quem lançou, data e hora, identificador no provedor, comprovante anexado (Pix na chave).
- **Recibo:** pagamento, número sequencial por unidade, código de conferência, PDF.
- **Lembrete:** cobrança, regra (3 dias antes, no dia, 3 depois, 10 depois, 5 dias antes do bloqueio, manual), canal, data.

## Situações da cobrança

| Situação | Quando |
| --- | --- |
| Pendente | Em aberto e antes do vencimento, inclusive a que venceu ontem e ainda está na tolerância |
| Vence hoje | Em aberto, calculada pela data |
| Em atraso | Calculada: passou do vencimento (mais a tolerância da primeira cobrança) sem pagamento |
| Em conferência | Comprovante de Pix na chave enviado, aguardando o Administrador |
| Paga | Paga até o vencimento |
| Paga com atraso | Paga depois do vencimento mais a tolerância (quem paga dentro da tolerância sai "Paga") |
| Cancelada | Cancelada pela gestão, com motivo |
| Renegociada | Substituída por parcelas ou por nova cobrança |
| Estornada | Pagamento devolvido (ver `11`) |

## Regras

### Geração

- **RN-COB-01.** Uma mensalidade por modalidade ativa da matrícula, recebida pela unidade daquela modalidade, no dia de vencimento da unidade (um dia só por unidade, de 5 a 28, em Configurações › Unidades › [unidade] › Recebimento; padrão 10). (Alterado em 20/11/2026.)
- **RN-COB-02.** Geração automática mensal: no dia 1º de cada mês, às 02:00 de Brasília, nascem as mensalidades daquele mês, com vencimento no dia da unidade. Se a tarefa não rodou, ela recupera o mês corrente, nunca meses futuros. Não existe geração de meses futuros por ninguém. O que vai nascer no próximo dia 1º aparece na tela "Próximas mensalidades" (RF-COB-03), onde se aplica benefício ou se cancela a mensalidade antes de ela nascer, e numa linha, "Previsto para o dia 1º", no Início (`15`). (Alterado em 20/11/2026, em 09/12/2026 e em 13/12/2026.)
- **RN-COB-03.** Valor = plano menos o benefício válido na data da geração, nunca abaixo de zero. A composição fica guardada e não muda se o plano ou o benefício mudarem depois.
- **RN-COB-04.** Não geram mensalidade: modalidade com bolsa de 100%, modalidade bloqueada, encerrada ou com encerramento solicitado. Valor final zero (bolsa de 100% ou desconto fixo igual ou maior que o plano) também não gera mensalidade, e o aluno continua ativo.
- **RN-COB-05.** A geração é idempotente: nunca existem duas mensalidades da mesma modalidade da matrícula para o mesmo mês de referência.
- **RN-COB-06.** **Retirado** (20/11/2026): não existe pagamento adiantado nem geração de mensalidades de meses futuros (RN-COB-02). A geração continua idempotente (RN-COB-05).
- **RN-COB-07.** Não existem juros, multa nem pagamento parcial.

### Alterações

- **RN-COB-08.** Cobrança paga nunca muda.
- **RN-COB-09.** Renegociação: o Administrador (e o Coordenador, que pode tudo o que o Administrador pode) altera valor e vencimento de uma cobrança em aberto, ou divide uma ou mais cobranças em até 6 parcelas mensais. Alterar valor e vencimento também é uma renegociação: a original fica "Renegociada" e nasce uma cobrança nova do tipo Parcela, sem editar a original nem a composição dela. As originais ficam "Renegociada". O primeiro vencimento não pode ser anterior a hoje. Motivo da lista (RNF-47) e auditoria; o painel mostra quem renegociou. O parcelamento continua e a renegociação é uma tela simples, com as parcelas à vista e sem o texto "(Novo Valor e Vencimento)" no título (Decisão do dono de 10/12/2026).
- **RN-COB-10.** Cancelar cobrança em aberto (Administrador e Coordenador): qualquer valor e idade, motivo da lista (RNF-47). O painel da cobrança mostra quem cancelou, quando e o motivo, e o relatório financeiro mostra "cancelado no período" por pessoa. (Alterado em 20/11/2026.)
- **RN-COB-11.** Cobrança avulsa (kimono, exame, seminário): aluno, unidade (entre aquelas em que o aluno tem matrícula), descrição (até 80 caracteres), valor (de R$ 0,01 a R$ 100.000,00), vencimento (de hoje em diante). Paga por Pix ou cartão e, até os meios online existirem, no balcão. Não conta para a inativação por atraso.

### Recebimento

- **RN-COB-12.** Pagamento manual guarda meio (dinheiro, Pix na chave, cartão na maquininha, transferência) e quem lançou. Registram o Coordenador e o Administrador das unidades; o Professor não registra. A data pode ser passada, nunca futura. Não existe abertura e fechamento de caixa.
- **RN-COB-13.** Pix na chave da unidade: o aluno paga, anexa o comprovante no portal e a cobrança fica "Em conferência". Lembretes e prazo de inativação param. O Administrador confirma (vira pagamento) ou recusa com motivo; recusado, o prazo volta a contar de onde parou. Envia o comprovante quem paga (adulto com conta ou responsável financeiro; o não financeiro não envia), e só cobrança aberta de unidade com chave Pix aceita comprovante. A gestão confirma ou recusa com a permissão de cobranças completo (a da RN-COB-12) no alcance da unidade; o Professor não vê. Confirmar grava o meio Pix na chave, a origem portal, a data do envio e quem confirmou, com recibo opcional por e-mail (padrão marcado). O "prazo volta de onde parou" é um contador de dias pausados, somado à data de bloqueio e contado pela data local da unidade, do envio à recusa; vencimento e valor não mudam. A cobrança em conferência continua visível ao aluno, sem "Pagar".
- **RN-COB-14.** Várias cobranças podem ser pagas de uma vez, num só Pix, boleto ou cartão, desde que sejam da mesma unidade. Até a Sprint 11 (pagamento online), "pagar junto" envia um comprovante de Pix na chave para várias cobranças da mesma unidade, gravado um por cobrança e decidido um a um.
- **RN-COB-15.** Pagamento em duplicidade é registrado como tal e vai para o "Precisa de atenção" (RN-PAG-19). A academia devolve pelo painel do provedor ou usa como crédito, reduzindo a próxima cobrança da mesma modalidade (RN-COB-09).
- **RN-COB-16.** Todo pagamento gera recibo em PDF: logo, nome da unidade, CNPJ quando informado e endereço; número sequencial da unidade; nome e CPF de quem pagou (o CPF completo só no PDF aberto com sessão e acesso a cobranças da unidade; o PDF aberto pelo link público mostra o CPF mascarado, `***.456.789-**`); aluno e referência ("Jiu-Jitsu · nov/2026" ou a descrição da avulsa); valor, meio, data e hora; "Este recibo não é nota fiscal."; código de conferência válido em `ctcore.com.br/recibo/{codigo}`. O recibo baixado pelo portal sai com o CPF mascarado; o completo só na sessão da gestão. O link do recibo não expira. O e-mail de pagamento confirmado leva o link, não o PDF anexado.

### Lembretes

- **RN-COB-17.** Lembretes por e-mail: 3 dias antes, no dia, 3 e 10 dias depois do vencimento, configuráveis por unidade. Cada lembrete sai no dia exato, na hora da unidade, uma só vez; dia perdido não é recuperado e não se lembra dia anterior à criação da cobrança. Há um interruptor geral da unidade e a hora; cada lembrete (3 dias antes, no dia, 3 dias depois e 10 dias depois) tem a própria chave de ligar e desligar e o dia ajustável, e desligar um lembrete não apaga o dia configurado (alterado em 19/11/2026: antes, desligar era tirar o dia da lista). São exatamente os quatro: o do dia do vencimento só liga e desliga; o de antes aceita de 1 a 30 dias; os dois de depois aceitam de 1 a 60 dias e não podem ter o mesmo dia, mesmo desligados. Canais: só e-mail até a Sprint 22, quando a regra de canais (e push) volta a valer. Mais um aviso fixo 5 dias antes do bloqueio, só para mensalidade, parcela e diferença de reajuste, em unidade com conta de pagamento conectada; se o aluno não abriu os e-mails anteriores, esse aviso também vai por SMS (até o provedor registrar abertura, sai sempre que há telefone). O envio manual de lembrete é só por e-mail e só na tela Em atraso, para vários alunos de uma vez (RF-COB-06); não há "Enviar lembrete" na gaveta da cobrança (Decisão do dono de 10/12/2026). O servidor recusa cobrança não aberta (`NOT_OPEN`) e repetição em menos de 24 horas (`RECENT`), e o envio não depende do interruptor da unidade. Os lembretes automáticos não se repetem depois do último lembrete ligado na unidade; no padrão, o último é o de 10 dias depois do vencimento (o limite de 1 a 60 dias dos dois de depois continua valendo).
- **RN-COB-18.** Lembretes de menor vão para o responsável financeiro.
- **RN-COB-19.** Lembretes param quando a cobrança é paga, cancelada, renegociada ou fica em conferência.
- **RN-COB-20.** SMS: no máximo 3 por aluno e por mês, contando todos os tipos (o aviso de bloqueio inclusive) (ver `00` §11).
- **RN-COB-21.** O link de pagamento nos e-mails de cobrança não expira: abre a cobrança atual da pessoa e pede login se não houver sessão. Se a cobrança já foi paga, mostra o recibo.

### Situação financeira do aluno

- **RN-COB-22.** Situação financeira do aluno: "Em atraso" quando há cobrança em aberto em atraso de qualquer tipo, avulsa inclusa; senão "Em dia". A regra de bloqueio por atraso (`12`) é outra e não conta a avulsa nem a taxa de matrícula.

## Requisitos

- **RF-COB-01.** Menu **Financeiro**: Cobranças, Próximas mensalidades, Em atraso, Recebimentos, Contas a pagar (`23`) e Planos e Benefícios (`07`), nesta ordem (Decisão do dono de 09/12/2026, decisão 55, e de 13/12/2026; no lugar de "Cobranças e pagamentos" e dos botões Recebimentos do dia, Prévia da geração e Ver atrasados). Financeiro › Cobranças: título sem subtítulo (RNF-45) e, numa linha só, na altura da busca, busca, Colunas, Filtros e a ação principal "Nova cobrança" (R3); Exportar CSV só aparece quando a #151 o entregar (RNF-57). Os filtros rápidos Todas, Em atraso, Vence hoje, Em conferência e Pagas no mês entram em Filtros, com a contagem do alcance ao lado de cada opção; colunas separadas, uma informação em cada (R1): aluno com foto, tipo, modalidade, mês, vencimento, situação (cor e texto, com os dias de atraso quando em atraso), valor final (à direita, R8); "Meio" (só o meio, sem o valor) e "Criado por" ("Sistema" ou o nome, RNF-46) em "Colunas"; ordem padrão: a cobrança criada por último primeiro (RNF-51). **Totais em cartões acima da tabela** (issue 912), não no rodapé: o cartão Total traz o valor e a quantidade do filtro e uma barra dividida em Pago, Em aberto e Outras (Outras = Total − Pago − Em aberto, só quando maior que zero: cancelada, renegociada e estornada); os cartões Em aberto (pendente, vence hoje, em atraso e em conferência, com o que está em atraso na linha de apoio) e Pago são atalhos de filtro por situação, marcados quando ativos e guardados no endereço. Os botões Recebimentos, Prévia da geração e Ver atrasados saem do cabeçalho: Próximas mensalidades, Atrasos e Recebimentos ficam no menu. As colunas Tipo, Modalidade e Mês (MM/AAAA) são separadas, com traço quando não se aplicam. A paginação única fica no rodapé. (Alterado em 20/11/2026 e em 10/12/2026.) Quem tem cobranças completo marca linhas (até 100) e cancela em lote com um motivo para todas (RN-COB-10), tudo ou nada: alguma paga, renegociada, estornada ou em conferência impede o lote (RN-COB-08) e a já cancelada não muda. Não há pagar nem renegociar em lote (issue 799).
- **RF-COB-02.** Painel da cobrança, sempre com as seções na mesma ordem, qualquer que seja o tipo ou a situação: Composição (que não muda depois de gerada), Pagamentos e recibos, Lembretes enviados, Origem e histórico (quem criou, renegociou, cancelou ou estornou, com data e motivo). Aberto como gaveta (modelo Gaveta), com as seções Composição, Detalhes (vencimento, quem paga), Pagamentos e recibos, **Avisos enviados** (o aviso de cobrança nova, os lembretes e o aviso de bloqueio, cada um com o canal e data e hora juntas, o mais recente primeiro, e o motivo do que não saiu, no lugar de "Lembretes enviados"; o aviso de cobrança nova não conta como lembrete em Atrasos nem dispensa o SMS de bloqueio) e Histórico. Ações Registrar pagamento, Renegociar e Cancelar cobrança no rodapé (a principal visível, as outras no "⋯", R7), e Estornar (quando paga, no "⋯"); o nome do aluno no alto é o link para a ficha (texto simples quando a gaveta é aberta de dentro dela); na cobrança sem plano a Composição traz o item cobrado (a descrição, ou o tipo) com o valor; **"Enviar lembrete" saiu** da gaveta (RN-COB-17). Renegociar abre uma tela simples com as parcelas, sem "(Novo Valor e Vencimento)". Estornar (Sprint 11) só aparece quando o item que o entrega existir (RNF-57). (Alterado em 20/11/2026.)
- **RF-COB-03.** Tela **Próximas mensalidades** (antes "Prévia da geração"), no menu Financeiro e no modelo de Lista, em `/cobrancas/proximas-mensalidades`: o total e a quantidade do que nasce no próximo dia 1º, a diferença para o mês corrente e uma linha por dia de vencimento; segue a unidade do menu, inclusive "todas as unidades". A linha do dia lista os alunos (`?dia=N`), cada um com a ficha; "Não serão cobrados" traz o motivo (benefício integral, encerramento solicitado ou matrícula encerrada no mês corrente). Com `COLLECTIONS` completo, "Aplicar benefício" e "Cancelar mensalidade" ficam no "⋯" da linha. Coordenador e Administrador. (Decisão do dono de 13/12/2026; substitui a saída da tela de 09/12/2026.)
- **RF-COB-04.** Registrar pagamento: meio, data, valor (igual ao da cobrança), observação e enviar recibo por e-mail (mostra o e-mail do pagador; sem e-mail cadastrado o recibo não é enviado). Quem lança é a pessoa logada e aparece na lista e no painel (RNF-46), não na janela. "Baixar recibo" baixa o PDF do recibo. (Alterado em 20/11/2026.)
- **RF-COB-05.** Em conferência: lista de comprovantes com imagem, aluno e valor; Confirmar ou Recusar. O primeiro da fila aparece em destaque (imagem, chave Pix da unidade e prazo de bloqueio pausado) e os demais em "Também aguardando". Um comprovante enviado de uma vez para várias cobranças do mesmo aluno (mesmo instante de envio) aparece como um só item, com o valor somado, e a janela "Conferir comprovante" decide cada cobrança separadamente; a gravação segue um comprovante por cobrança (RN-COB-14).
- **RF-COB-06.** Financeiro › Em atraso: dias de atraso, valor, modalidade, último lembrete (de qualquer resultado, inclusive e-mail com problema), dias até o bloqueio e os totais em cartões (issue 912): total em atraso, alunos, e os atalhos Até 30 dias e Mais de 30 dias (filtro `faixa` no endereço, marcado quando ativo); seleção múltipla, com a barra de seleção só quando há linha marcada, e "Enviar lembrete por e-mail" para vários alunos de uma vez, com o resumo de quantos e-mails saíram e quantos não, além do resultado de cada cobrança (issue 916). É a única tela com esse envio (RN-COB-17). (Alterado em 10/12/2026, decisão 55.)
- **RF-COB-07.** Nova cobrança avulsa (RN-COB-11), que mostra quem a criou na lista e no painel. "Gerar próximas mensalidades" não existe (RN-COB-06 retirada). (Alterado em 20/11/2026.)
- **RF-COB-08.** Financeiro › Recebimentos (antes "Recebimentos do dia"), com filtro de período (Hoje, Ontem, 7, 15 e 30 dias ou datas escolhidas, no fuso da unidade): por meio e por pessoa que lançou. Quem tem acesso de consulta a Cobranças e pagamentos vê os recebimentos das suas unidades; pagamento sem lançador (portal, débito automático) aparece como "Portal (aluno pagou)". A tela mostra o total por meio (crédito e débito do portal somados em "Cartão pelo portal"), sem a lista de pagamentos. O período só aceita datas de hoje para trás e não antes da criação da unidade, o fim não vem antes do início e o intervalo tem no máximo 366 dias (a rota recebe `from` e `to`, que ficam no endereço junto de `meio`). Cartões (issue 912): Recebido no período, com a barra por meio, e um cartão por meio que filtra a tela inteira por aquele meio. (Alterado em 20/11/2026 e em 10/12/2026, decisão 55: das setas de dia para o filtro de período.)
- **RF-COB-09.** Configurações › Unidades › [unidade] › Regras › Lembretes (RF-ORG-04).

## Pronto quando

- Rodar a geração duas vezes no mesmo dia não cria nada repetido.
- Aluno com bolsa de 100% não recebe mensalidade e continua ativo.
- Lembretes param no minuto do pagamento.
- O recibo confere pelo código na página pública, que mostra só unidade, número, referência, valor, data e as iniciais de quem pagou.
