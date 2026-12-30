# 20 · Aula experimental e autocadastro

Entrega 1 · Fase 20 · Depende de: 06, 09, 13 · Código: AEX, AUT

## Objetivo

Trazer gente nova para a academia por dois caminhos separados. (Decisão do dono de 29/12/2026.)

- **Aula experimental:** o visitante acha a academia no mapa do site e marca a aula sozinho. Não cria conta.
- **Autocadastro:** quem vai treinar na academia preenche os próprios dados, por um link que só a academia gera.

Nomes usados aqui: **academia** é a unidade; **Dono** é o Coordenador; **Auxiliar** é o Administrador. Os nomes antigos continuam no código e nas telas prontas até a issue que os trocar.

## Aula experimental

### Dados

Pessoa (nome, celular, e-mail), para quem (para mim, para filho ou filha com nome e idade), modalidade, turma, aula marcada, origem (mapa, link, gestão), situação, matrícula gerada, aceite da política de privacidade.

### Situações

| Situação | Regra |
| --- | --- |
| Aguardando confirmação | O visitante escolheu a aula e ainda não abriu o link do e-mail. Segura a vaga por 1 hora |
| Marcada | O visitante confirmou pelo e-mail, ou a gestão marcou |
| Realizada | Sozinha, quando a aula termina sem cancelamento |
| Não compareceu | Marcada pela gestão ou pelo professor |
| Cancelada | Pelo visitante ou pela gestão |
| Matriculado | Virou matrícula |

A página pronta na issue #155 ainda só recebe pedidos, sem escolher a aula. Ela muda na issue #157, que também leva os pedidos antigos para as situações novas.

### Regras

- **RN-AEX-01.** Sempre gratuita.
- **RN-AEX-02.** Limite por pessoa e por academia: padrão 2, ajustável de 1 a 3, somando as modalidades e contado pelo celular ou pelo e-mail, o que se repetir. Contam as marcadas, as realizadas e as faltas. A pessoa tem **uma aula marcada por vez** em cada academia. Fora disso nada é marcado: a página responde igual, e o e-mail diz só que não deu para marcar por ali e traz o contato da academia. A gestão pode marcar mais uma. (Alterado em 29/12/2026.)
- **RN-AEX-03.** O visitante marca a aula, sem esperar a academia aceitar. Ele escolhe modalidade, turma e uma das aulas dos próximos 14 dias que ainda não começaram e têm vaga para experimental, informa os dados e confirma pelo link enviado ao e-mail. Sem confirmar em 1 hora, a vaga é solta. (Decisão do dono de 29/12/2026; antes, o pedido não marcava a aula.)
- **RN-AEX-04.** Obrigatórios: nome, celular e e-mail; para criança, também nome e idade dela, e quem marca é um adulto. Só aparecem as turmas da faixa etária de quem vai treinar. Não pede documento nem endereço. (Alterado em 29/12/2026: o e-mail passou a ser pedido, para confirmar a marcação e avisar de mudança.)
- **RN-AEX-05.** Quem faz aula experimental não é aluno: não tem conta, cobrança, plano nem portal, e não entra nas listas nem nas contagens de alunos.
- **RN-AEX-06.** "Convidar para se cadastrar" gera um link de autocadastro com os dados já preenchidos (RN-AUT-01). "Registrar como aluno" abre a nova matrícula preenchida pela gestão. Os dois guardam a aula de origem. Matrícula com o mesmo celular até 60 dias depois é ligada automaticamente.
- **RN-AEX-07.** Aula cancelada com experimental marcada exige remarcar ou cancelar a experimental (RN-AGE-06). O visitante recebe e-mail quando a gestão remarca ou cancela.
- **RN-AEX-08.** O Professor vê as experimentais das suas aulas com a permissão "ver aulas experimentais" e pode marcar "Não compareceu".
- **RN-AEX-09.** Experimental não convertida é anonimizada no prazo da academia (padrão 6 meses), como diz a RN-LGP-07, e o e-mail sai junto. A anonimizada deixa de contar no limite da RN-AEX-02. A que não foi confirmada pelo e-mail é apagada em até 24 horas.
- **RN-AEX-10.** Página com limite por IP, desafio invisível e aceite da política de privacidade. A resposta não diz se o celular, o e-mail ou a pessoa já é conhecida da academia.
- **RN-AEX-11.** Cada turma diz se aceita aula experimental (ligado por padrão) e quantas por aula (padrão 2, de 1 a 5). (Decisão do agente, 29/12/2026.)
- **RN-AEX-12.** Marcou, avisa na hora: o Dono, os Auxiliares, o professor titular da turma e o substituto daquela aula, quando houver, recebem notificação no sino e e-mail, com nome, modalidade, turma, faixa etária, professor, dia e horário. O professor só recebe com a permissão "ver aulas experimentais" e vê o contato só com "ver contatos". Remarcar e cancelar também avisam. (Decisão do dono de 29/12/2026.)
- **RN-AEX-13.** Quem fez a aula experimental e não se matriculou em 7 dias aparece no "Precisa de atenção" ("Fez aula experimental e não se matriculou"), com o contato e os atalhos Enviar link de cadastro, Registrar como aluno e "Não tem interesse", que tira da lista. Sai sozinho quando a pessoa se matricula ou quando o prazo de guarda acaba (RN-AEX-09). (Decisão do dono de 29/12/2026.)

### Requisitos

- **RF-AEX-01.** Página pública da academia, aberta pelo mapa ou pelo link `ctcore.com.br/aula/{unidade}`: modalidade, para quem é, turma e aula, dados, aceite e "Confira seu e-mail". Sem horário disponível, mostra o contato da academia. Se falhar, mantém o preenchido.
- **RF-AEX-02.** Operação › Aulas experimentais: abas Próximas, Hoje, Realizadas e Canceladas, com contagem; filtros por nome, modalidade, turma e período.
- **RF-AEX-03.** Marcação pelo visitante (RN-AEX-03), confirmação e cancelamento pelo link do e-mail, e a gestão marcando por ele: "Marcar aula experimental", com turma, aula e dados.
- **RF-AEX-04.** Painel: quando, turma, faixa etária, professor, contato e histórico; ações Remarcar, Não compareceu, Cancelar (com motivo), Convidar para se cadastrar e Registrar como aluno.
- **RF-AEX-05.** A experimental aparece na aula da agenda e no Início, do Dono, do Auxiliar e do professor.

## Autocadastro

### Regras

- **RN-AUT-01.** O link de autocadastro só existe quando o Dono ou um Auxiliar o gera. Não há link público fixo, e o mapa e as páginas públicas não oferecem matrícula. O link é para **uma pessoa** (o padrão, que pode ir com nome e e-mail preenchidos) ou para **várias**, com um máximo de 2 a 100 cadastros. Vale 7 dias, ajustável até 30, e pode ser cancelado. Vai por e-mail, pelo sistema, ou é copiado para a gestão mandar por onde quiser. Só o hash do código é guardado. (Decisão do dono de 29/12/2026; o uso por várias pessoas, o prazo e o máximo são decisão do agente.)
- **RN-AUT-02.** A primeira pergunta é a data de nascimento de quem vai treinar. **Com 18 anos ou mais**, a pessoa preenche os próprios dados obrigatórios (`08`), escolhe a modalidade e, se quiser, a turma, e cria a senha. **Com menos de 18**, a página pede o responsável: ele preenche os dados dele, cria a própria conta e acrescenta um ou mais filhos na mesma ficha. O menor não tem conta (RN-ACE-06). Quem já tem conta no ctcore entra com ela.
- **RN-AUT-03.** A ficha só chega à academia depois de a pessoa confirmar o e-mail. Fica "Aguardando aprovação" e entra no "Precisa de atenção", e a gestão recebe notificação. Antes da aprovação não há aluno, matrícula, cobrança nem acesso ao portal.
- **RN-AUT-04.** O Dono ou o Auxiliar confere os dados, escolhe turma, plano e benefício, **diz se a pessoa já treina na academia** (RN-MAT-26, com o próximo vencimento) e aprova; nascem a matrícula e, para quem é novo, a primeira cobrança, como numa matrícula feita pela gestão (`09`). A tela mostra o que vai ser cobrado antes de aprovar. O dia de vencimento de quem é novo é o da aprovação, não o do preenchimento (RN-MAT-03). O termo de matrícula é aceito no primeiro acesso ao portal, pelo adulto ou pelo responsável.
- **RN-AUT-05.** Recusar exige uma mensagem, enviada por e-mail. A ficha recusada ou não aprovada em 30 dias é apagada, e a pessoa é avisada. A que não teve o e-mail confirmado é apagada em 24 horas.
- **RN-AUT-06.** CPF já cadastrado na academia não cria outro aluno: a ficha chega à gestão como nova modalidade do aluno existente, para aprovação. Só existe uma ficha aguardando por CPF. A página responde igual nos dois casos, sem dizer que o CPF já existe.
- **RN-AUT-07.** A origem ("link de cadastro" ou "aula experimental") e quem gerou o link ficam na matrícula. A origem aparece nos relatórios.
- **RN-AUT-08.** Página com limite por IP, desafio invisível e aceite da política de privacidade. Link vencido, cancelado ou esgotado mostra a mesma mensagem, "Este link não vale mais. Peça outro à academia", sem dizer o motivo. Gerar, cancelar, aprovar e recusar vão para a auditoria. (Decisão do dono de 29/12/2026: evitar cadastros em massa e contas falsas.)

### Requisitos

- **RF-AUT-01.** Página de autocadastro, em etapas: nascimento, dados (ou responsável e filhos), modalidade e turma de interesse, senha, aceite e "Confira seu e-mail".
- **RF-AUT-02.** Operação › Pedidos, aba "Aguardando aprovação": ver a ficha, Aprovar (abre a matrícula preenchida, com "Já treina aqui" à vista) e Recusar. Recusar vale para várias fichas marcadas (RNF-63); aprovar é uma a uma, porque turma, plano e vencimento são de cada pessoa.
- **RF-AUT-03.** Pessoas › Alunos, "Convidar para se cadastrar": para uma pessoa ou várias, enviar por e-mail ou copiar o link; e a lista dos links ativos, com quantos cadastros já teve, validade, quem gerou e Cancelar.

## Pronto quando

- O visitante marca uma aula pelo mapa sem criar conta, e o Dono, os Auxiliares e o professor da turma são avisados na hora.
- Quem já usou o limite de experimentais na academia, ou tem uma marcada, não marca outra pela página, nem trocando só o celular ou só o e-mail.
- Uma marcação sem e-mail confirmado não ocupa a vaga depois de 1 hora.
- Uma experimental vira matrícula sem redigitar dados.
- Sem um link gerado pela academia, ninguém se cadastra nela.
- Um menor de idade não conclui o cadastro sem responsável.
- Um autocadastro nunca gera aluno nem cobrança sem aprovação.
