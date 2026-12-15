# 04 · Modalidades, faixas etárias e graduação

Entrega 1 · Fase 4 · Depende de: 01, 02 · Código: MOD, GRA

## Objetivo

Modalidades vêm de um catálogo da plataforma. A organização ativa as que oferece. A graduação é um módulo opcional por modalidade, registrado pela gestão.

## Dados

- **Modalidade (catálogo da plataforma):** nome, tem graduação (sim/não), sistema de graduação padrão.
- **Sistema de graduação padrão:** lista ordenada de níveis (faixas), cada um com cor, grau máximo, idade mínima e máxima, e se é infantil ou adulto.
- **Modalidade da organização:** organização, modalidade, ativa, graduação ligada, sistema de graduação da organização (cópia editável do padrão).
- **Modalidade da unidade:** unidade, modalidade da organização, oferecida.
- **Faixa etária:** organização, nome, idade mínima, idade máxima.
- **Graduação:** aluno, modalidade, nível e grau anteriores, nível e grau novos, data, professor que graduou (RN-GRA-14), registrado por (a pessoa logada), observação, origem (registro, origem, importação), comprovante (PDF ou imagem, opcional), avisar o aluno (sim/não), motivo (quando pula etapa ou corrige).

## Regras

### Modalidades

- **RN-MOD-01.** Catálogo inicial: Jiu-Jitsu, Judô, Muay Thai, Boxe, Karatê, Wrestling, MMA, Taekwondo, Capoeira, Kickboxing, Luta Livre, Kung Fu, Krav Magá e Defesa pessoal.
- **RN-MOD-02.** Só o Coordenador ativa e desativa modalidades para a organização. Cada unidade marca quais oferece: o Coordenador em qualquer unidade e o Administrador nas suas. Desativar na organização guarda as marcações das unidades, que voltam se a modalidade for reativada. O Administrador só consulta o catálogo da organização.
- **RN-MOD-03.** Modalidade não ativa não aparece em turmas, planos, aula experimental, diretório nem portal. O aluno vê só as modalidades em que está matriculado.
- **RN-MOD-04.** "Não achei minha modalidade" envia um pedido ao painel da plataforma. A equipe inclui a modalidade no catálogo para todos.
- **RN-MOD-05.** Variações ficam no campo "variação" da turma (Gi, No-Gi, Iniciante, Intermediário, Avançado, Competição, Feminino) e na faixa etária, e entram no nome gerado (RN-TUR-01). Não existe cadastro extra. (Alterado em 20/11/2026.)
- **RN-MOD-06.** Desativar uma modalidade exige que não haja turma ativa nem aluno com ela ativa na organização; havendo, a desativação é recusada e a tela mostra o que impede, sem "desativar assim mesmo". Desmarcar a modalidade numa unidade exige o mesmo recorte: não pode haver turma ativa dessa modalidade naquela unidade; havendo, a recusa lista as turmas que impedem e o número de alunos de cada uma. A recusa da desativação na organização lista as turmas ativas por unidade, "turma (unidade)". Aluno só impede a desativação na organização.

### Faixas etárias

- **RN-MOD-07.** Lista da organização com idade mínima e máxima (a máxima é opcional; idades de 0 a 120, nome de 2 a 40 caracteres, único sem acento e sem diferença de maiúsculas; faixas podem se sobrepor). Vêm três faixas padrão: Infantil (4 a 12), Juvenil (13 a 17) e Adulto (18 ou mais). Só o Coordenador cria, edita e apaga; o Administrador consulta. Apagar é livre até que turmas, aula experimental e diretório passem a usar a faixa. Usada em turmas, aula experimental e diretório. Fora da faixa, o sistema avisa e não impede.

### Graduação

- **RN-GRA-01.** A graduação é opcional por modalidade. O catálogo traz o padrão (Jiu-Jitsu: IBJJF completo, com faixas infantis intermediárias e grau máximo por faixa); só o Jiu-Jitsu tem padrão, e as demais modalidades começam sem níveis. O padrão é copiado para a organização ao ativar a modalidade. Só o Coordenador liga, desliga e edita níveis, cores, grau máximo e idades; o Administrador consulta. Desligar mantém os níveis e os dados já gravados, que só deixam de aparecer nas telas; ligar exige ao menos um nível. Limites: nome do nível de 2 a 40 caracteres, até 30 níveis, grau máximo de 0 a 10. O conteúdo exato do padrão (19 níveis: 12 faixas infantis de duas cores, Branca, Azul, Roxa, Marrom, Preta com 6 graus, Coral e Vermelha) e esses limites foram aceitos pelo dono em 19/10/2026. A edição grava o sistema inteiro de uma vez, e em gravações simultâneas vale a última. Nível usado por graduação de aluno não pode ser excluído: a recusa diz o nível e quantos alunos o usam (#105).
- **RN-GRA-02.** O sistema informa e registra; o mestre decide. Não existe sugestão de quem está apto, barra de progresso, tempo mínimo, contagem de aulas nem sugestão de grau por tempo.
- **RN-GRA-03.** Só a gestão registra: Coordenador em qualquer unidade e Administrador nas modalidades do aluno que são das suas unidades. O Professor consulta.
- **RN-GRA-04.** A faixa é única por modalidade, mesmo com o aluno em várias unidades. Vale o registro mais recente pela data da graduação.
- **RN-GRA-05.** A data da graduação não pode ser futura nem anterior à da graduação atual: registro retroativo é histórico, não este fluxo. (Alterado em 15/12/2026.)
- **RN-GRA-06.** Pular nível ou grau (ex.: azul 2º grau direto para roxa) mostra "Isso pula etapas. Confirmar?" e exige motivo. Não bloqueia. O próximo passo, que não pede motivo, é o grau seguinte do mesmo nível ou, no grau máximo, o nível seguinte pela ordem com "Nenhum"; a primeira graduação da modalidade também não pede. Qualquer outra mudança aceita pede um motivo da lista ("Experiência anterior", "Resultado em competição", "Nível técnico acima do atual", "Graduação anterior não registrada" ou "Outro"), inclusive voltar a um nível anterior na ordem. Repetir o nível e o grau atuais, ou baixar o grau no mesmo nível, é recusado: erro se corrige por "Correção" (RN-GRA-12). (Alterado em 15/12/2026.)
- **RN-GRA-07.** Idade fora da faixa do nível mostra aviso e não bloqueia.
- **RN-GRA-08.** A graduação não muda o valor da mensalidade.
- **RN-GRA-09.** Graduação de origem: informada na matrícula, por modalidade, com data quando houver, marcada "de origem", sem aviso ao aluno. Com "Exigir comprovante da graduação de origem" ligado na modalidade (na aba Modalidades, RF-MOD-01), o comprovante é obrigatório. O histórico mostra "com comprovante" ou "sem comprovante".
- **RN-GRA-10.** Registro avisa o aluno pelo portal (selo "Nova") e por e-mail. A chave da organização "Avisar o aluno ao registrar graduação" (ligada por padrão, em Organização › Regras) define se o aviso já vem marcado; a gestão pode mudar a marcação em cada registro. Desmarcado, não há selo "Nova" nem e-mail, e a faixa atual aparece do mesmo jeito; o e-mail vai ao aluno adulto ou ao responsável financeiro do menor. (Alterado em 15/12/2026.)
- **RN-GRA-11.** Modalidade bloqueada ou aluno inativo não recebe graduação. A regra vale no registro, conferida pela matrícula ativa na modalidade (o estado "bloqueada" entra junto com quem o criar); o histórico de aluno inativo ou de matrícula encerrada continua consultável (#105).
- **RN-GRA-12.** Graduação nunca é excluída. Um registro errado é corrigido por um novo registro marcado "Correção", com motivo; o errado fica no histórico como "Corrigido" (riscado) e sai do portal do aluno.
- **RN-GRA-13.** Registro em lote grava tudo ou nada: qualquer falha em qualquer aluno desfaz o lote inteiro, e a resposta diz qual aluno e por quê. O lote só faz o próximo passo da RN-GRA-06 (mais um grau, ou o nível seguinte com "Nenhum"; recusados no grau máximo e no último nível) e por isso nunca pede motivo; pular etapa continua só no registro individual. A data segue a RN-GRA-05 para cada aluno. Cada item leva a graduação atual vista na tela e é recusado (409) se ela mudou, para o envio repetido ou de tela desatualizada não graduar duas vezes. Cada aluno ganha uma auditoria `student.graduation_registered`, com `batch: true`. (Alterado em 15/12/2026.)
- **RN-GRA-14.** "Professor que graduou" registra quem entregou a faixa (um professor da modalidade), não quem lançou no sistema, que é sempre a pessoa logada. (Decisão do dono de 20/11/2026.)

## Requisitos

- **RF-MOD-01.** Configurações › Organização › Modalidades: o Coordenador vê "Suas modalidades" em cartões com o nome, as unidades que oferecem, as turmas ativas e os alunos ativos da modalidade ("2 unidades · 6 turmas · 84 alunos"), o selo "Graduação · N níveis" só quando a graduação está ligada e o aviso discreto "Sem turmas" quando não há turma ativa; um só botão, "Graduação", e "Desativar" no menu "⋯" do cartão. Abaixo, "Disponíveis para ativar" com "+ Ativar", o botão "Não achei minha modalidade" e a nota sobre variações no nome da turma; o pedido é enviado e confirmado por aviso, sem lista de pedidos na tela. O Administrador vê só uma tabela de consulta (modalidade, graduação, unidades do alcance dele que oferecem, situação), sem botões. (Alterado em 19/11/2026.)
- **RF-MOD-02.** Por modalidade ativa, a janela "Graduação": a chave "Graduação ligada"; desligada, a janela mostra só a chave e a frase "Ligue para cadastrar faixas, cordas ou graduações desta modalidade", sem níveis nem comprovante. Ligada: no alto, a sequência das cores dos níveis em ordem, para ver a progressão de relance; os níveis agrupados pelas faixas etárias da organização (cada grupo recolhível), cada um numa linha compacta com cor, nome, grau máximo e idades, que abre para editar ao clicar; a ordem muda arrastando, com as setas de subir e descer só no foco do teclado (acessibilidade); excluir fica no menu "⋯" da linha; e "Exigir comprovante da graduação de origem". "Voltar ao padrão do catálogo" só aparece em modalidade que tem padrão (RN-GRA-01). (Alterado em 19/11/2026.)
- **RF-MOD-03.** Configurações › Unidades › [unidade] › Modalidades oferecidas é o primeiro bloco da aba Dados: uma grade (3 a 4 colunas no computador) com uma caixa de marcar por modalidade ativa na organização, cada uma com as turmas e os planos dela nesta unidade ("5 turmas · 4 planos"), sem repetir o estado da graduação, e o link "Gerenciar modalidades da organização". Desmarcar uma modalidade com turma ativa na unidade é recusado, e a tela mostra cada turma que impede com o número de alunos ativos (RN-MOD-06). (Alterado em 19/11/2026.)
- **RF-MOD-04.** Configurações › Organização › Faixas etárias (ver RN-MOD-07).
- **RF-GRA-01.** Operação › Graduações: lista com aluno, modalidade, turma, graduação anterior, nova, data e quem registrou; resumo do período (graduações, novos graus, trocas de faixa); filtros por modalidade, turma, nível e período. A graduação de origem não é linha da lista nem entra no resumo: aparece como a anterior da seguinte (#105).
- **RF-GRA-02.** "Registrar graduação": aluno (ou já preenchido a partir da ficha), modalidade, atual e nova lado a lado (grau por contador, RNF-48), data, professor que graduou (obrigatório, escolhido entre os professores ativos da modalidade, de qualquer unidade; quem registra é a pessoa logada, RNF-46), observação, avisar o aluno. É uma janela, aberta de Graduações ou da aba Graduações da ficha. (Alterado em 15/12/2026.)
- **RF-GRA-03.** "Graduar vários alunos": tela (rota-filha de Graduações, aberta pelo botão "Graduar vários alunos") em que a gestão escolhe uma turma, filtra por "Nível atual", marca alunos e escolhe para cada um "Mais um grau", "Próximo nível" ou "Não graduar", vendo a graduação atual e a que o aluno fica; abaixo, a mesma data, o professor que graduou (obrigatório, entre os professores ativos da modalidade, como no RF-GRA-02) e "Avisar os alunos" (já marcado pela chave da organização, RN-GRA-10). O botão diz quantos registros grava ("Registrar 4 graduações"). Entram na lista só alunos com matrícula ativa na modalidade da turma, com essa turma como principal e com graduação anterior (quem não tem a primeira graduação é registrado pelo RF-GRA-02); as marcações de quem sai da vista pelo filtro são mantidas e contadas, e um lote tem no máximo 200 alunos. "Mais um grau" fica indisponível no grau máximo e "Próximo nível" no último nível, com a razão. (Alterado em 15/12/2026.)
- **RF-GRA-04.** Na ficha do aluno, aba Graduações: linha do tempo por modalidade, da mais recente para a mais antiga, com selos "de origem", "com comprovante", "Correção".

## Pronto quando

- Nenhuma tela sugere quem graduar.
- Com graduação desligada numa modalidade, nenhuma tela mostra faixa para ela.
- O Professor não encontra o botão de registrar e a API recusa.
- Aluno em duas unidades com a mesma modalidade tem uma faixa só.
