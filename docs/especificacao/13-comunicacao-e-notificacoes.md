# 13 · Comunicação e notificações

Entrega 1 · Fase 13 · Depende de: 06, 08, 10 · Código: COM, NOT

## Objetivo

Avisar alunos e equipe do que importa, pelos canais certos, sem o aluno responder. Na 1.0 não há WhatsApp (RNF-42).

## Dados

- **Comunicado:** organização, unidade (ou todas), destino (turma, modalidade, unidade, organização), tipo, título, texto (sem imagens; Decisão do dono de 10/12/2026), canais, fixado até (opcional), agendado para (opcional), autor, enviado em, destinatários, lidos.
- **Leitura:** comunicado, conta, aluno, aberto em (leitura no portal).
- **E-mail enviado:** destinatário, modelo, assunto, situação (Enviado, Entregue, Voltou, Falhou; a abertura do e-mail não é rastreada), tentativas, e o comunicado ou a cobrança de origem.
- **Modelo de texto:** chave, texto da plataforma e campos automáticos; os textos são só da plataforma e a organização não os edita (RN-COM-12).
- **Notificação da equipe:** conta, tipo, título, detalhe, link, lida, data.
- **Preferências:** conta, e-mail de avisos da academia (ligado), resumo diário da equipe (ligado), "receber tudo" (Coordenador, desligado), push (quando existir).

## Regras

### Comunicados

- **RN-COM-01.** Destinos: o **Professor não envia comunicado** (não há permissão nem aba de envio; Decisão do dono de 09/12/2026, decisão 51), e o servidor recusa o envio dele; o Administrador envia para turma, modalidade ou a unidade; só o Coordenador envia para a organização inteira (todas as unidades de uma vez), e o servidor recusa o envio do Administrador. Modalidade como destino exige a unidade. A lista de comunicados mostra ao Coordenador tudo e ao Administrador as unidades dele (sem a opção "todas as unidades"); o Professor lê no portal, na aba Avisos, o que foi destinado à equipe e às suas turmas, sem lista de envio. Cancelar um agendado: o Coordenador e o Administrador da unidade cancelam qualquer um. Há ainda o destino **alunos selecionados** (marcados na lista de Alunos): é de uma unidade só, na qual todos precisam ter modalidade ativa; vale para o Coordenador e o Administrador da unidade, chega só aos marcados (adulto) ou aos responsáveis (menor) e aparece no portal só para eles (issue 799).
- **RN-COM-02.** Recebem os alunos com a modalidade Ativa que têm a turma como principal ou como outro horário. Para menores, os responsáveis. "Encerramento solicitado" e as situações bloqueadas voltam a valer como critério na Sprint 12, quando a situação existir.
- **RN-COM-03.** Canais: portal sempre; e-mail para quem não desligou os avisos da academia; push quando existir. Não há WhatsApp na 1.0 (RNF-42).
- **RN-COM-04.** Tipos com título e texto iniciais prontos e editáveis por quem envia: Aula cancelada, Evento (antes "Aula avulsa"), Troca de professor, Alteração de horário, Recesso (antes "Dia sem aula"), Aviso geral e Outro (que começa com título e texto vazios, escritos por quem envia). (Alterado em 20/11/2026 e em 09/12/2026, decisão 53.)
- **RN-COM-05.** Título e texto com negrito, listas e links (até 2.000 caracteres), sem imagens (Decisão do dono de 10/12/2026). Pode ficar fixado no topo do portal até uma data.
- **RN-COM-06.** Comunicado pode ser agendado. Agendado pode ser editado ou cancelado até sair. Enviado não é editado nem apagado. Cancelar apaga o agendado. A edição (título, texto, tipo, destino, canais, "fixar até" e horário) é feita pela tela, aberta em "Editar" na lista, e substitui o comunicado inteiro: o horário é obrigatório, para enviar na hora cancela-se e envia-se de novo; a prévia de destinatários é recalculada e o limite do dia (RN-COM-07) só é conferido quando muda o dia ou a unidade. Edita quem pode enviar para o destino antigo e para o novo. O aviso de um dia sem aula se altera na agenda, não aqui. Em "alunos selecionados" a edição mantém os alunos e a unidade: para mudar quem recebe, cancela-se e cria-se de novo. Destino gravado que não é mais oferecido abre vazio e obriga a escolher outro. O horário agendado segue a RNF-53: nunca no passado nem depois da aula ou do dia de que o comunicado trata.
- **RN-COM-07.** Limite de 20 comunicados por dia por unidade, no dia local da unidade, contando os agendados para o dia. O comunicado para a organização inteira tem limite próprio de 20 por dia na organização, sem consumir o das unidades. Cancelar um agendado libera a vaga.
- **RN-COM-08.** O aluno não responde. A gestão vê só quantos leram, contados por aluno: no menor, conta a leitura do responsável, e vários responsáveis contam uma vez. Abrir o aviso marca como lido; "Marcar todos como lidos" registra uma dispensa por conta e aviso (tira destaque, sino e não lidos de todos os alunos da conta), mas não conta como leitura; aviso novo volta a contar.
- **RN-COM-09.** Antes de enviar, a tela mostra para quantas pessoas e por quais canais o aviso vai. "Pessoas" são destinatários distintos: o adulto e, no menor, cada responsável, contados uma vez; o e-mail é contado à parte.

### E-mails ao aluno e responsável

- **RN-COM-10.** Remetente: nome da unidade, no domínio da plataforma ("Academia Leão · Tijuca <avisos@ctcore.com.br>"). Com uma unidade só, é o nome da academia. Responder vai para o e-mail de contato da unidade.
- **RN-COM-11.** E-mails automáticos:
  - Pagamento: cobrança gerada (ao pagador, quando faltam até 10 dias para o vencimento, uma vez por cobrança, sem link de pagamento até a Sprint 11), lembretes, pagamento confirmado com recibo, pagamento recusado, comprovante recusado.
  - Matrícula e situação: boas-vindas e convite, termo pendente, bloqueio, reativação, encerramento, resposta a pedidos.
  - Aulas: cancelamento (sozinho, ao cancelar a aula, sem passar por comunicado nem por "Avisar turma"; Decisão do dono de 09/12/2026), troca de professor, mudança de horário, Recesso (na hora em que é criado e na véspera, RN-AGE-10).
  - Graduação: nova graduação (quando o aviso não foi desmarcado).
  - Conta: senha alterada, e-mail alterado, novo acesso, reajuste de plano.
- **RN-COM-12.** Saiu em 10/12/2026 (decisão 58): a organização não edita modelos de e-mail nem de comunicado, e a tela de textos não existe. Os e-mails automáticos usam os textos da plataforma, iguais para todas as organizações (os campos automáticos são só internos e não aparecem na tela, R9), e o comunicado já abre com título e texto iniciais do tipo, que quem envia ajusta na hora. O código fica para as issues antigas acharem a regra. (Decisão do dono de 10/12/2026.)
- **RN-COM-13.** O aluno só pode desligar o e-mail dos comunicados da academia, que continuam no portal. Cobrança, lembretes, recibo, aviso de bloqueio, aulas canceladas e e-mails de conta e segurança sempre chegam.
- **RN-COM-14.** E-mail com falha é tentado de novo; falha de envio não marca o endereço. E-mail que volta marca o endereço "Com problema" na organização (RN-ALU-10). O recibo não é enviado para endereço com problema e o pagamento devolve `NO_ADDRESS`; o recibo segue disponível no link e no portal.

### Notificações da equipe

- **RN-NOT-01.** Sino na gestão com contador de não lidas. O resumo diário por e-mail, que cada pessoa poderá desligar, ainda não existe: volta com o "Precisa de atenção" na Sprint 13 (#122).
- **RN-NOT-02.** E-mail na hora só para o urgente: pedido de encerramento, Mercado Pago desconectado e assinatura em atraso.
- **RN-NOT-03.** Quem recebe depende do tipo: o que é de unidade vai ao Administrador com acesso à unidade; o que é da organização, ao Coordenador. "Receber tudo" é uma preferência por vínculo, desligada por padrão, que só o Coordenador muda. O Professor recebe só o que é das suas turmas, conforme as suas permissões, e nada financeiro.
- **RN-NOT-04.** Só os tipos cujo fato já existe estão em vigor; os demais entram com o item que cria o fato. Geram notificação: pagamento recebido, pagamento recusado, comprovante para conferir, pedido do portal, pedido de aula experimental, autocadastro, aluno fez 18 anos, convite não aceito em 7 dias, turma sem professor ativo, e-mail com problema, pedido de exclusão de dados, pagamento em duplicidade, pagamento sem baixa (RN-PAG-19) e modalidade reativada pelo pagamento (RN-INA-05).
- **RN-NOT-05.** Retenção: a notificação da equipe é apagada 30 dias depois de criada, lida ou não, por uma limpeza diária; depois disso ela não aparece mais no sino nem no contador de não lidas. O painel do sino mostra no rodapé "As notificações somem depois de 30 dias". A limpeza vale só para a notificação do sino; comunicados, e-mails e a auditoria têm retenção própria. Decisão do dono em 30/10/2026 (implementação na Sprint 10.5, ver `docs/auditoria/plano-de-issues.md`).
- **RN-NOT-06.** A lista e o contador do sino contam a mesma janela de 30 dias (RN-NOT-05), em grupos Hoje, Esta semana e Anteriores, pela data local da unidade. (Decisão do dono de 28/11/2026.)
- **RN-NOT-07.** Abrir uma notificação a marca como lida (uma notificação só, sem afetar as outras), e o contador do sino atualiza na hora. A leitura vale só para a notificação do vínculo da sessão e pode se repetir sem efeito. (Decisão do dono de 28/11/2026.)
- **RN-NOT-08.** O sino segue a unidade escolhida no seletor do menu lateral (RNF-58): com uma unidade escolhida, a lista e o contador mostram só as notificações dela e as da organização (sem unidade); em "Todas as unidades" (Coordenador), mostram todas, com o nome da unidade em cada item. Trocar de unidade relê o contador. Unidade fora do alcance do vínculo é recusada pelo servidor. (Decisão do dono de 28/11/2026.)
- O portal não tem sino: o Aluno, o Responsável e o Professor veem os avisos e as notificações só na aba **Avisos**, com o contador (`14`). (Decisão do dono de 28/11/2026.)

## Requisitos

- **RF-COM-01.** Operação › Comunicados (o grupo Comunicação saiu do menu; Operação passa a ter Agenda, Turmas, Pedidos e Comunicados, nesta ordem; Decisão do dono de 10/12/2026, decisão 58), com as abas **Comunicados** e **Envios** (RF-COM-04): sem subtítulo (RNF-45; o limite diário só aparece quando faltam 5 ou menos); lista com data, destino, título, tipo, autor, situação (Agendado, Enviado), destinatários e lidos, mais recentes primeiro; Filtros com período (atalhos da RNF-51), autor, unidade, modalidade, turma e tipo; no agendado, "Editar" e "Cancelar" ficam no menu "⋯". Cada item traz também `pinnedUntil` ("Fixado até dd/mm") e, no agendado, `estimatedRecipients`. (Alterado em 20/11/2026.)
- **RF-COM-02.** Novo comunicado, numa tela só (não há tela separada para a organização inteira): destino em cascata, cada campo escolhido de uma lista (RNF-49) e mostrando só o próprio nome, sem rótulos compostos: **Unidade** (ou "Organização inteira", só para o Coordenador) › **Modalidade** (opcional; só as oferecidas pela unidade) › **Turma** (opcional, "Todas as turmas"; só as da modalidade), igual no celular. Abaixo, a frase com a contagem do servidor, como "Vai para 42 alunos de Jiu-Jitsu, turma Seg e Qua 19h, Maré Alta Botafogo" (Decisão do dono de 28/11/2026); tipo (RN-COM-04); título; texto (sem imagens); canais; fixar até; "Enviar agora" ou "Agendar" (RNF-53), com um só botão de confirmar; prévia de destinatários (total, por canal e, do total, quantos são adultos e quantos são responsáveis de menores). Abre já preenchido a partir de Turmas e Agenda, para Coordenador e Administrador. (Alterado em 20/11/2026 e em 10/12/2026.) Quando a tela é aberta pela barra de seleção de Alunos (RF-ALU-01), o destino é "N alunos selecionados" numa unidade, sem a cascata, e a lista de comunicados mostra o destino "Alunos selecionados" (issue 799).
- **RF-COM-03.** Saiu em 10/12/2026 (decisão 58): não há Configurações › Organização › Textos nem "Voltar ao texto da plataforma" (RN-COM-12). O código fica para as issues antigas acharem a regra. (Decisão do dono de 10/12/2026.)
- **RF-COM-04.** Aba **Envios**, em Operação › Comunicados: todo e-mail enviado pelo sistema, os automáticos e os comunicados, cada um com destinatário, assunto, data e hora em colunas separadas e a situação **"Enviado"** ou **"Não entregue"** (RN-COM-14); nos comunicados, também **"Lido no portal"**. A mesma lista, filtrada pelo aluno, aparece na ficha do aluno. Não se rastreia a abertura do e-mail. Entram os e-mails da organização, inclusive convite, desligamento de responsável, maioridade e transferência de coordenação; os de segurança da conta (senha, novo acesso, troca de e-mail, cadastro da organização) ficam fora. "Não entregue" é o que falhou, voltou ou não saiu por endereço com problema; o que ainda está em tentativa, o desligado e o recusado por quem desligou os avisos não aparecem. O registro fica por 12 meses (o de conta, 30 dias) e sai na anonimização do aluno. A ficha mostra os endereços atuais do aluno e, se menor, dos responsáveis. O Coordenador vê a organização; o Administrador, só os e-mails de alunos do alcance dele e dos responsáveis deles; Professor e portal não veem. Há filtros de período, situação e tipo (Comunicado ou Automático) e busca por e-mail; o endereço hoje "Com problema" aparece sinalizado na linha. Feito na Sprint 13. (Decisão do dono de 10/12/2026, decisão 58; detalhes decididos pelo agente na issue 925.)
- **RF-NOT-01.** Painel do sino: grupos Hoje, Esta semana e Anteriores (RN-NOT-06), filtros Todas e Não lidas, cada notificação com a ação que resolve (abrir marca como lida, RN-NOT-07), "Marcar todas como lidas", estado "Tudo lido", rodapé com o prazo de retenção (RN-NOT-05).

## Pronto quando

- Um comunicado de teste chega ao portal e ao e-mail; o responsável recebe pelo filho menor.
- O Professor não consegue escolher turma de outro professor nem a unidade inteira.
- Aluno com modalidade bloqueada não recebe o comunicado da turma.
