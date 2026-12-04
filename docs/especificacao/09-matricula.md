# 09 · Matrícula

Entrega 1 · Fase 9 · Depende de: 06, 07, 08 · Código: MAT

## Objetivo

Transformar uma pessoa em aluno: modalidades, turma, plano, vencimento, termo e primeira cobrança, num fluxo só, feito pela gestão.

## Dados

- **Matrícula:** organização, aluno, data de início, situação calculada do aluno (ver `12`), origem (gestão, importação, autocadastro, aula experimental), aula experimental de origem.
- **Modalidade da matrícula:** matrícula, modalidade, unidade, turma principal, outros horários, plano, benefício, situação (Ativa, Encerramento solicitado, Bloqueada por atraso, Bloqueada pela gestão, Encerrada), início, fim, motivo de saída.
- **Vencimento por unidade:** matrícula, unidade, dia de vencimento (vale para todas as modalidades do aluno naquela unidade).
- **Termo de matrícula:** versão, texto (da organização, a partir do modelo da plataforma), aceite por aluno.
- **Pedido do portal:** aluno, tipo (troca de turma, nova modalidade, troca de plano), detalhe, situação (Aberto, Aprovado, Recusado, Expirado), prazo.

## Regras

### Matrícula

- **RN-MAT-01.** Uma matrícula por aluno na organização, feita pela gestão. Ela pode cobrir várias modalidades e unidades, até 10 modalidades ativas. O aluno tem no máximo uma matrícula ativa por modalidade na organização, em uma unidade só; a transferência leva a modalidade para outra unidade. Treinar a mesma modalidade em mais de uma unidade é assunto do plano, não de matrícula duplicada.
- **RN-MAT-02.** Cada modalidade da matrícula tem unidade, turma principal, outros horários (opcional), plano e, se houver, um benefício.
- **RN-MAT-03.** O dia de vencimento é o da unidade (RN-COB-01) e vale para todas as modalidades do aluno naquela unidade; a matrícula não o escolhe, e a segunda cobrança segue a RN-MAT-22. (Alterado em 20/11/2026.)
- **RN-MAT-04.** Ao concluir a matrícula o aluno já fica Ativo.
- **RN-MAT-05.** Primeira cobrança: o primeiro mês é sempre cheio e vence no dia da matrícula, com até 5 dias de tolerância antes de contar como atraso. A taxa de matrícula é opcional e nasce desligada. Se a unidade ligar, ela vai junto, cobrada uma vez por aluno naquela unidade; o Administrador pode isentar, com motivo. A taxa não bloqueia o aluno por atraso. Vale também ao adicionar uma modalidade a aluno já ativo (mensalidade cheia do mês; a taxa só se ainda não foi cobrada ou isentada).
- **RN-MAT-06.** O Administrador registra o pagamento no balcão na própria tela de conclusão, ou deixa o aluno pagar pelo portal.
- **RN-MAT-07.** **Retirado** (20/11/2026): substituído pela RN-MAT-22.
- **RN-MAT-22.** Segunda cobrança: é a mensalidade do primeiro mês cujo vencimento (dia da unidade, RN-COB-01) fica a pelo menos 15 dias da matrícula; ela nasce no dia 1º daquele mês (RN-COB-02). A matrícula não escolhe dia de vencimento. (Decisão do dono de 20/11/2026.)
- **RN-MAT-23.** A turma principal e os outros horários respeitam a faixa etária da turma: com faixa definida, um aluno cuja idade na data da matrícula fica fora dela não entra na turma (o servidor recusa; a tela não deixa seguir). Vale também na troca de turma. (Decisão do dono de 20/11/2026.)
- **RN-MAT-24.** A matrícula não concluída é retomada exatamente na etapa e com os dados em que parou. (Decisão do dono de 20/11/2026.)
- **RN-MAT-08.** O convite do portal sai sozinho ao concluir: para o aluno adulto ou para cada responsável. Na importação, o Administrador dispara os convites depois.
- **RN-MAT-09.** A graduação de origem é informada aqui, por modalidade (ver `04`).
- **RN-MAT-10.** Matrícula aberta por "Registrar como aluno" de uma aula experimental guarda de qual experimental veio. Matrícula com o mesmo telefone até 60 dias depois de uma experimental é ligada automaticamente.

### Termo de matrícula

- **RN-MAT-11.** O termo é aceito no portal, pelo aluno adulto ou pelo responsável financeiro do menor, uma vez por aluno. Até o aceite, a gestão vê o selo "Termo pendente" e o portal exige o aceite antes de qualquer outra tela. O termo só está pendente para aluno que tem matrícula.
- **RN-MAT-12.** O aceite guarda conta, versão, data, hora e IP. O uso de imagem é uma caixa separada e opcional, que pode ser revogada no portal, e nunca bloqueia o acesso ao portal.
- **RN-MAT-13.** Cada modalidade nova pede no portal uma confirmação curta com plano e valor. "Modalidade nova" é a modalidade ativa criada depois do primeiro aceite do aluno e ainda sem confirmação; cobre nova modalidade e reabertura, e não cobre troca de unidade, de turma nem de plano. A confirmação mostra o valor atual do plano, grava o plano e o valor mostrados, não bloqueia o portal nem tem prazo, e quem confirma é quem aceita o termo.
- **RN-MAT-14.** Nova versão do termo: o Coordenador escolhe se vale só para novos alunos ou se todos aceitam de novo no próximo acesso. O reaceite vale quando a última versão aceita pelo aluno é menor que a maior versão publicada com reaceite. Nova versão do uso de imagem com reaceite zera a concessão anterior, porque o consentimento é por texto. As boas-vindas saem na conclusão da matrícula: ao adulto com convite enviado e a cada responsável do menor que tenha e-mail; endereço com problema é pulado.
- **RN-MAT-21.** O termo de matrícula é um só para a organização (não há termo por unidade) e tem campos automáticos da unidade da matrícula: nome da unidade, razão social e CNPJ da unidade (ou, sem CNPJ próprio, os do titular da organização) e endereço. O texto aceito guarda os valores preenchidos naquele momento. Assim, cada sede com CNPJ próprio aparece como contratante sem precisar de um termo separado. (Decisão do dono de 19/11/2026.) Os campos são `{unidade}`, `{razao_social}`, `{cnpj}` e `{endereco}` (endereço, cidade e CEP), e a publicação recusa outro campo ou chave sem fecho. A unidade da matrícula é a da modalidade ativa mais antiga ou, sem modalidade ativa, a de cadastro do aluno, e mudar de unidade não pede novo aceite. Dado em branco sai como "não informado", sem travar a publicação nem o portal. Com titular pessoa física, `{cnpj}` sai com o CPF dele. Se o texto preenchido mudar antes do aceite, o aceite é recusado e o texto é lido de novo.

### Mudanças e saída

- **RN-MAT-15.** Troca de turma vale na hora. Troca de plano vale a partir da próxima cobrança gerada.
- **RN-MAT-16.** Pedidos pelo portal (troca de turma, nova modalidade, troca de plano) nunca são aprovados sozinhos. Ficam no "Precisa de atenção" e expiram em 30 dias sem resposta, com aviso ao aluno. Só pede quem aceita o termo (adulto com conta ou responsável financeiro do menor); o responsável não financeiro só lê. Nova modalidade pede só unidade e modalidade. A gestão trata os pedidos com a permissão de gerir alunos, no alcance de unidade; o Professor não os vê. Há um pedido aberto por modalidade e tipo e, com encerramento aberto, a modalidade não aceita troca de turma nem de plano. Aprovar marca o pedido como Aprovado na hora e abre o fluxo correspondente na gestão já preenchido, sem alterar a matrícula; se a gestão desistir do fluxo, o pedido continua Aprovado. Os prazos contam pela data local da unidade da modalidade (30 dias para expirar, 8 para encerrar). No portal, a janela do pedido mostra a turma com dias, horário e professor titular (sem contato) e o plano com valor; com encerramento aberto na modalidade, "Pedir" troca de turma ou de plano abre só o aviso "Pedido indisponível" (nada é enviado). O plano fora da faixa etária do aluno aparece desabilitado e não pode ser pedido (a API devolve `available` e `unavailableReason`; o plano só tem faixa etária quando o cadastro de planos a guardar, RN-PLA-07).
- **RN-MAT-16a.** Cada unidade liga e desliga, separadamente, os pedidos pelo portal de troca de turma, nova modalidade e troca de plano (todos ligados por padrão), na aba Divulgação. Desligado, o portal não oferece aquele pedido e mostra "Fale com a academia" com o contato da unidade; pedidos já abertos continuam até a resposta ou a expiração. O pedido de encerramento (RN-MAT-18) não se desliga. (Decisão do dono de 19/11/2026.)
- **RN-MAT-17.** Encerrar uma modalidade pela gestão exige motivo da lista (mudança de cidade, financeiro, horário, lesão, insatisfação, outro) com observação opcional. Para de gerar cobrança. As já geradas continuam devidas, e o Administrador decide manter ou cancelar cada uma, com motivo. Encerrar a modalidade encerra o benefício ativo dela. A janela lista as cobranças em aberto e o Administrador (ou o Coordenador) decide, por cobrança, mantê-la ou cancelá-la com motivo; a que não for listada fica mantida.
- **RN-MAT-18.** "Solicitar encerramento" pelo portal, com motivo: a modalidade fica "Encerramento solicitado" e a gestão tem 7 dias para conversar e encerrar. O pedido de encerramento não tem "Aprovar": a gestão encerra pelo fluxo normal (o pedido vira Encerrado) ou recusa com mensagem ao aluno (a modalidade volta a Ativa). Sem ação, o sistema encerra quando a data local é pelo menos 8 dias depois do pedido, com a data do pedido como fim. Ao encerrar, pela gestão ou pelo sistema, as cobranças em aberto com vencimento depois da data do pedido são canceladas; as anteriores seguem a RN-MAT-17 (na via automática, continuam devidas).
- **RN-MAT-19.** Retorno de ex-aluno: reabre a mesma matrícula, achada por CPF ou e-mail, com histórico e graduação. Primeiro mês cheio; se a unidade cobra taxa de matrícula, ela é cobrada de novo, com isenção possível. Débito antigo aparece para o Administrador decidir. Se os dados foram anonimizados, é cadastro novo.
- **RN-MAT-20.** Transferência de modalidade entre unidades segue RN-ORG-12.

## Requisitos

- **RF-MAT-01.** "Nova matrícula" em etapas: 1) Aluno: o CPF é conferido sozinho quando completa os 11 dígitos, com um indicador no fim do campo, sem botão "Buscar"; se já existe, confirma nome e foto; foto ajustada só por ampliação (e arrastando a imagem), sem controles de posição; e responsáveis. 2) Modalidades: unidade, turma principal (RN-MAT-23), "Outros horários" (opcional, só aparece depois da turma escolhida e só se houver outras turmas da mesma modalidade na unidade que caibam na idade do aluno; nunca obrigatório), plano, benefício (RNF-47 e RNF-48, sem "decidido por") e graduação de origem (grau por contador, RNF-48; comprovante com área de anexo própria, com arrastar, prévia e trocar, e erro só ao avançar, RNF-50). 3) Resumo com a primeira cobrança, a taxa de matrícula com isenção quando a unidade cobra (motivo da lista) e a data da segunda cobrança (RN-MAT-22), sem valores por meio de pagamento, e "Concluir matrícula". 4) Conclusão com "Registrar pagamento agora" ou "Aluno paga pelo portal". Não existe etapa de vencimento. (Alterado em 20/11/2026.)
- **RF-MAT-02.** A etapa de modalidades avisa faixa etária fora da turma e turma acima da capacidade, sem impedir.
- **RF-MAT-03.** Encerrar modalidade (RN-MAT-17), mostrando as cobranças em aberto para decidir.
- **RF-MAT-04.** Pedidos do portal: lista e ações Aprovar e Recusar (com motivo da lista e mensagem ao aluno). A lista abre só nos pedidos abertos e traz o prazo de cada um (30 dias; no encerramento, a modalidade é encerrada sozinha no 8º dia), as contagens por tipo e a turma e o plano atuais. Aprovar não pede confirmação: marca o pedido e abre o fluxo já preenchido numa janela sobre a lista; ao terminar ou desistir, a pessoa continua em Pedidos (RNF-52), e desistir não desfaz a aprovação. (Alterado em 20/11/2026.)
- **RF-MAT-05.** Configurações › Organização › Termos: editor do termo de matrícula e do uso de imagem, versões e escolha de reaceite. No termo de matrícula, o editor insere os campos automáticos (RN-MAT-21) e mostra a prévia por unidade.

- **RF-MAT-06.** Cadastro rápido de alunos em grade, para popular uma academia à mão na implantação. Em Pessoas › Alunos, "Cadastro rápido" abre uma tabela editável, uma linha por aluno.
  - Colunas: nome, nascimento, telefone, e-mail, responsável (nome e telefone, só quando menor), modalidade, turma e plano (listas filtradas pela escolha anterior, RNF-49; plano opcional).
  - Enter na última célula cria a linha seguinte; colar um bloco copiado de planilha preenche várias linhas e colunas.
  - Cada linha é conferida na hora (o erro só aparece depois de sair do campo, RNF-50); possível duplicidade (mesmo nome e nascimento) é avisada.
  - "Salvar N alunos" só libera sem erro e grava tudo ou nada (RNF-13). Limite de 200 linhas por vez.
  - Cada aluno nasce com a matrícula na unidade escolhida no topo (uma unidade precisa estar escolhida, RNF-58), com o selo "Cadastro incompleto" (faltam CPF, endereço e aceite do termo) e com o convite do portal por link, sem e-mail automático.
  - As ações sobre vários alunos já cadastrados são da barra de seleção das listas, não desta grade. (Decisão do dono de 28/11/2026.)

## Pronto quando

- Concluir uma matrícula cria a cobrança do primeiro mês cheio e a taxa, se houver, numa transação só.
- O portal não mostra nenhuma tela antes do aceite do termo.
- Um pedido de troca de turma, de plano ou de nova modalidade nunca altera a matrícula sem ação da gestão; o de encerramento segue a RN-MAT-18.
- O cadastro rápido grava tudo ou nada, recusa mais de 200 linhas e deixa cada aluno com o selo "Cadastro incompleto".
