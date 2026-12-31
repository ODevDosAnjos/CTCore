# 04 · Modalidades, faixas etárias e graduação

Entrega 1 · Fase 4 · Depende de: 01, 02 · Código: MOD, GRA

## Objetivo

Modalidades vêm de um catálogo da plataforma. A organização ativa as que oferece. A graduação é um módulo opcional por modalidade, registrado pela gestão.

## Dados

- **Modalidade (catálogo da plataforma):** nome, ter níveis no padrão (graduação), sistema de graduação padrão.
- **Sistema de graduação padrão:** lista ordenada de níveis (faixas), cada um com cor, grau máximo, idade mínima e máxima, e se é infantil ou adulto.
- **Modalidade da organização:** organização, modalidade, ativa, graduação ligada, sistema de graduação da organização (cópia editável do padrão).
- **Modalidade oferecida:** registro interno da unidade que acompanha a ativação: ativar já oferece (RN-MOD-02).
- **Faixa etária:** organização, nome, idade mínima, idade máxima.
- **Graduação:** aluno, modalidade, nível e grau anteriores, nível e grau novos, data, professor que graduou (RN-GRA-14), registrado por (a pessoa logada), observação, origem (registro, origem, importação), comprovante (PDF ou imagem, opcional), avisar o aluno (sim/não), motivo (quando pula etapa ou corrige).

## Regras

### Modalidades

- **RN-MOD-01.** Catálogo inicial: Boxe, Capoeira, Defesa pessoal, Jiu-Jitsu, Judô, Karatê, Kickboxing, Krav Magá, Kung Fu, Luta Livre, MMA, Muay Thai, Taekwondo e Wrestling.
- **RN-MOD-02.** Só o Coordenador ativa e desativa modalidades, numa lista só: ativar já oferece a modalidade na academia. O Administrador só consulta o catálogo. Modalidade que já estava ativa e a academia não oferecia continua fora até o Coordenador ativá-la. (Alterado em 30/12/2026.)
- **RN-MOD-03.** Modalidade não ativa não aparece em turmas, planos, aula experimental, diretório nem portal. O plano de modalidade desativada some da lista de Planos e volta como estava se ela for reativada (issue 1198). O aluno vê só as modalidades em que está matriculado.
- **RN-MOD-04.** "Não achei minha modalidade" envia um pedido ao painel da plataforma. A equipe inclui a modalidade no catálogo para todos, pelo painel (RF-PNL-05).
- **RN-MOD-05.** A turma tem dois campos opcionais, sem cadastro extra: **Estilo**, de uma lista própria de cada modalidade, e **Nível ou público** (Iniciante, Intermediário, Avançado, Competição, Feminino), igual para todas. A faixa etária continua à parte. O servidor recusa estilo que não é da modalidade da turma. O estilo não muda a graduação: a academia tem um sistema de graduação por modalidade. Os dois entram no nome gerado (RN-TUR-01). (Decisão do dono de 30/12/2026, issue #1317.)

  A lista de estilos é fixa no sistema, sem tela de edição; modalidade nova no catálogo nasce sem estilos.

  | Modalidade | Estilos | O que separa um do outro | Fonte da lista |
  |---|---|---|---|
  | Jiu-Jitsu | Gi, No-Gi | com ou sem kimono | oficial: IBJJF, regras de uniforme (`ibjjf.com/uniform`) |
  | Karatê | Shotokan, Goju-ryu, Shito-ryu, Wado-ryu, Kyokushin | a escola | secundária: Wikipedia |
  | Taekwondo | WT, ITF | a federação e as regras | secundária: Wikipedia |
  | Kickboxing | K-1, Low Kick, Full Contact, Light Contact, Kick Light, Point Fighting, Formas Musicais | as regras (disciplinas da WAKO) | oficial: regras da WAKO de 04/05/2022, art. 1 |
  | Wrestling | Estilo Livre, Greco-Romana | se vale usar e atacar as pernas | oficial: regras da UWW de janeiro de 2026 |
  | Capoeira | Angola, Regional, Contemporânea | a tradição | secundária para a lista completa: o registro do IPHAN cita Angola e Regional; Contemporânea vem de artigo da revista Ágora (UFES, 2020) |
  | Boxe | Olímpico, Profissional | as regras | secundária: imprensa |
  | Kung Fu | Shaolin do Norte, Wing Chun, Louva-a-Deus, Hung Gar, Tai Chi, Sanda | a escola ou a prática | oficial em parte: IWUF (Tai Chi, Wing Chun, Hung Gar, Louva-a-Deus, Shaolin) e CBKW (Sanda, Tai Chi); o nome "Shaolin do Norte" é de fonte secundária |

  Judô, Muay Thai, MMA, Luta Livre, Krav Magá e Defesa pessoal não têm estilo.
- **RN-MOD-06.** Desativar uma modalidade exige que não haja turma ativa nem aluno com ela ativa; havendo, a desativação é recusada e a tela mostra o que impede (cada turma ativa com o número de alunos), sem "desativar assim mesmo".
- **RN-MOD-08.** Não existe modalidade principal. Nenhuma tela, texto do sistema ou do site trata uma modalidade como principal, padrão ou destaque sobre as outras. A lista do catálogo é em ordem alfabética, sem diferença de acento nem de maiúsculas. (Decisão do dono de 30/12/2026.)

### Faixas etárias

- **RN-MOD-07.** Lista da organização com idade mínima e máxima (a máxima é opcional; idades de 0 a 120, nome de 2 a 40 caracteres, único sem acento e sem diferença de maiúsculas; faixas podem se sobrepor). Vêm três faixas padrão: Infantil (4 a 12), Juvenil (13 a 17) e Adulto (18 ou mais). Só o Coordenador cria, edita e apaga; o Administrador consulta. Apagar é livre até que turmas, aula experimental e diretório passem a usar a faixa. Usada em turmas, aula experimental e diretório. Fora da faixa, a turma e a graduação só avisam (RN-MAT-23 e RN-GRA-07).

### Graduação

- **RN-GRA-01.** A graduação é opcional por modalidade. O catálogo traz um padrão por modalidade (seção "Padrões de graduação do catálogo"): Jiu-Jitsu, Judô, Karatê, Taekwondo, Muay Thai, Kickboxing, Capoeira, Luta Livre e Krav Magá têm padrão; Kung Fu, MMA, Boxe, Wrestling e Defesa pessoal começam sem níveis; o Dono edita o padrão de qualquer modalidade pelo painel (RF-PNL-05), sem alterar as cópias já feitas. O padrão é copiado para a organização ao ativar a modalidade, com a graduação desligada. Só o Coordenador liga, desliga e edita níveis, cores, grau máximo e idades; o Administrador consulta. Desligar mantém os níveis e os dados já gravados, que só deixam de aparecer nas telas; ligar exige ao menos um nível. Limites: nome do nível de 2 a 40 caracteres, até 30 níveis, grau máximo de 0 a 10. Esses limites foram aceitos pelo dono em 19/10/2026. O padrão do Jiu-Jitsu tem 20 níveis: 12 faixas infantis de duas cores, Branca, Azul, Roxa, Marrom, Preta com 6 graus, Vermelha e preta, Vermelha e branca e Vermelha. (Alterado em 30/12/2026.) A edição grava o sistema inteiro de uma vez, e em gravações simultâneas vale a última. Nível usado por graduação de aluno não pode ser excluído: a recusa diz o nível e quantos alunos o usam (#105).
- **RN-GRA-02.** O sistema informa e registra; o mestre decide. Não existe sugestão de quem está apto, barra de progresso, tempo mínimo, contagem de aulas nem sugestão de grau por tempo, mesmo com o Check-in ligado (`24`).
- **RN-GRA-03.** Só a gestão registra (Coordenador e Administrador). O Professor consulta.
- **RN-GRA-04.** A faixa é única por modalidade. Vale o registro mais recente pela data da graduação.
- **RN-GRA-05.** A data da graduação não pode ser futura nem anterior à da graduação atual: registro retroativo é histórico, não este fluxo. (Alterado em 15/12/2026.)
- **RN-GRA-06.** Pular nível ou grau (ex.: azul 2º grau direto para roxa) mostra "Isso pula etapas. Confirmar?" e exige motivo. Não bloqueia. O próximo passo, que não pede motivo, é o grau seguinte do mesmo nível ou, no grau máximo, o nível seguinte pela ordem com "Nenhum"; a primeira graduação da modalidade também não pede. Qualquer outra mudança aceita pede um motivo da lista ("Experiência anterior", "Resultado em competição", "Nível técnico acima do atual", "Graduação anterior não registrada" ou "Outro"), inclusive voltar a um nível anterior na ordem. Repetir o nível e o grau atuais, ou baixar o grau no mesmo nível, é recusado: erro se corrige por "Correção" (RN-GRA-12). (Alterado em 15/12/2026.)
- **RN-GRA-07.** Idade fora da faixa do nível mostra aviso e não bloqueia.
- **RN-GRA-08.** A graduação não muda o valor da mensalidade.
- **RN-GRA-09.** Graduação de origem: informada na matrícula, por modalidade, com data quando houver, marcada "de origem", sem aviso ao aluno. Com "Exigir comprovante da graduação de origem" ligado na modalidade (na aba Modalidades, RF-MOD-01), o comprovante é obrigatório. O histórico mostra "com comprovante" ou "sem comprovante".
- **RN-GRA-10.** Registro avisa o aluno pelo portal (selo "Nova" e aviso na aba Avisos), sem e-mail (RN-COM-11, decisão do dono de 29/12/2026). A chave da organização "Avisar o aluno ao registrar graduação" (ligada por padrão, em Organização › Regras) define se o aviso já vem marcado; a gestão pode mudar a marcação em cada registro. Desmarcado, não há selo "Nova" nem aviso, e a faixa atual aparece do mesmo jeito; o aviso vai ao aluno adulto ou aos responsáveis do menor. (Alterado em 15/12/2026.)
- **RN-GRA-11.** Modalidade bloqueada ou aluno inativo não recebe graduação. A regra vale no registro, conferida pela matrícula ativa na modalidade (o estado "bloqueada" entra junto com quem o criar); o histórico de aluno inativo ou de matrícula encerrada continua consultável (#105).
- **RN-GRA-12.** Graduação nunca é excluída. Um registro errado é corrigido por um novo registro marcado "Correção", com motivo; o errado fica no histórico como "Corrigido" (riscado) e sai de tudo o que decide a faixa atual: o portal do aluno, a lista de Operação › Graduações (e a "anterior" da seguinte), o Início e as turmas do Professor, e o ponto de partida do registro e do lote. Só a gestão com Graduação completa corrige (RN-GRA-03), em qualquer registro ainda não corrigido, inclusive a origem e uma correção, uma vez cada. A correção troca nível, grau e data (não o aluno nem a modalidade), precisa mudar ao menos um deles, vale com a matrícula ativa na modalidade (RN-GRA-11) e aceita data anterior à graduação atual (só não pode ser futura, no fuso da unidade). O motivo vem da lista "Nível ou grau errado", "Data errada", "Registro em duplicidade" ou "Outro" (RNF-47). A correção herda a origem, o comprovante, o professor e a observação do errado, não avisa o aluno (sem selo "Nova" nem e-mail) e não muda matrícula, mensalidade nem cobrança. Grava a auditoria `student.graduation_corrected`. (Alterado em 15/12/2026.)
- **RN-GRA-13.** Registro em lote grava tudo ou nada: qualquer falha em qualquer aluno desfaz o lote inteiro, e a resposta diz qual aluno e por quê. O lote só faz o próximo passo da RN-GRA-06 (mais um grau, ou o nível seguinte com "Nenhum"; recusados no grau máximo e no último nível) e por isso nunca pede motivo; pular etapa continua só no registro individual. A data segue a RN-GRA-05 para cada aluno. Cada item leva a graduação atual vista na tela e é recusado (409) se ela mudou, para o envio repetido ou de tela desatualizada não graduar duas vezes. Cada aluno ganha uma auditoria `student.graduation_registered`, com `batch: true`. (Alterado em 15/12/2026.)
- **RN-GRA-14.** "Professor que graduou" registra quem entregou a faixa (um professor da modalidade), não quem lançou no sistema, que é sempre a pessoa logada. (Decisão do dono de 20/11/2026.)

## Requisitos

- **RF-MOD-01.** Configurações › Academia › Modalidades: o Coordenador vê "Suas modalidades" em cartões com o nome, as turmas ativas e os alunos ativos da modalidade ("6 turmas · 84 alunos"), o selo "Graduação · N níveis" só quando a graduação está ligada e o aviso discreto "Sem turmas" quando não há turma ativa; o botão "Graduação" só no cartão da modalidade que tem níveis; sem níveis, a ação é "Criar graduação", no menu "⋯" do cartão, antes de "Desativar". Abaixo, "Disponíveis para ativar" com "+ Ativar" e o botão "Não achei minha modalidade"; o pedido é enviado e confirmado por aviso, sem lista de pedidos na tela. O Administrador vê só uma tabela de consulta (modalidade, graduação e situação), sem botões. (Alterado em 30/12/2026.)
- **RF-MOD-02.** Por modalidade ativa, a janela "Graduação": a chave "Graduação ligada"; desligada, a janela mostra só a chave e a frase "Ligue para cadastrar faixas, cordas ou graduações desta modalidade", sem níveis nem comprovante. Ligada e com níveis: a sequência das cores em ordem (a segunda cor aparece como ponta), o aviso "Confira os níveis e ajuste ao padrão da sua academia.", o botão "Personalizar níveis", que abre e fecha a edição, e "Exigir comprovante da graduação de origem", sempre à vista. Ligar já traz o padrão pronto: salvar não exige abrir a edição. Sem nenhum nível, a edição abre direto, com a chave ligada (nada é gravado até salvar) e sem o aviso. Na edição: os níveis agrupados pelas faixas etárias da organização (cada grupo recolhível), ou numa lista só quando o agrupamento mudaria a ordem das faixas (abrir e salvar nunca muda a ordem), cada um numa linha compacta com cor, nome, grau máximo e idades, que abre para editar ao clicar; a ordem muda arrastando, com as setas de subir e descer só no foco do teclado (acessibilidade); excluir fica no menu "⋯" da linha. Erro de validação abre a edição e a linha. "Voltar ao padrão do catálogo" só aparece em modalidade que tem padrão (RN-GRA-01). (Alterado em 30/12/2026.)
- **RF-MOD-03.** Saiu em 30/12/2026 (issue #1268): não existe a marcação de modalidades por unidade; a lista é uma só (RF-MOD-01). O código fica para as issues antigas acharem a regra.
- **RF-MOD-04.** Configurações › Organização › Faixas etárias (ver RN-MOD-07).
- **RF-GRA-01.** Operação › Graduações: lista com aluno, modalidade, turma, graduação anterior, nova, data e quem registrou; resumo do período (graduações, novos graus, trocas de faixa); filtros por modalidade, turma, nível e período. A graduação de origem não é linha da lista nem entra no resumo: aparece como a anterior da seguinte (#105).
- **RF-GRA-02.** "Registrar graduação": aluno (ou já preenchido a partir da ficha), modalidade, atual e nova lado a lado (grau por contador, RNF-48), data, professor que graduou (obrigatório, escolhido entre os professores ativos da modalidade; quem registra é a pessoa logada, RNF-46), observação, avisar o aluno. É uma janela, aberta de Graduações ou da aba Graduações da ficha. (Alterado em 15/12/2026.)
- **RF-GRA-03.** "Graduar vários alunos": tela (rota-filha de Graduações, aberta pelo botão "Graduar vários alunos") em que a gestão escolhe uma turma, filtra por "Nível atual", marca alunos e escolhe para cada um "Mais um grau", "Próximo nível" ou "Não graduar", vendo a graduação atual e a que o aluno fica; abaixo, a mesma data, o professor que graduou (obrigatório, entre os professores ativos da modalidade, como no RF-GRA-02) e "Avisar os alunos" (já marcado pela chave da organização, RN-GRA-10). O botão diz quantos registros grava ("Registrar 4 graduações"). Entram na lista só alunos com matrícula ativa na modalidade da turma, com essa turma como principal e com graduação anterior (quem não tem a primeira graduação é registrado pelo RF-GRA-02); as marcações de quem sai da vista pelo filtro são mantidas e contadas, e um lote tem no máximo 200 alunos. "Mais um grau" fica indisponível no grau máximo e "Próximo nível" no último nível, com a razão. (Alterado em 15/12/2026.)
- **RF-GRA-04.** Na ficha do aluno, aba Graduações: linha do tempo por modalidade com graduação ligada em que o aluno tem registro (matrícula ativa ou encerrada), da mais recente para a mais antiga (empate de data: a origem por último, depois a criação). Cada linha traz a faixa com o grau, a data, quem graduou, quem registrou, a observação e os selos "de origem", "com comprovante" ou "sem comprovante" (só na origem), "Correção" (com o motivo) e, no registro errado, "Corrigido" com o texto riscado. Lê a gestão e o Professor que vê a ficha do aluno; só quem tem Graduação completa vê "Corrigir", que abre a janela de correção da RN-GRA-12. (Alterado em 15/12/2026.)

## Padrões de graduação do catálogo

Um padrão por modalidade (RN-GRA-01): o oficial da entidade ou, sem ele, a melhor fonte encontrada. Fontes consultadas em 30/12/2026, sem revisão de professor (decisão do dono). **Só Jiu-Jitsu, Judô e Kickboxing têm documento oficial da entidade lido**; o Krav Magá segue o de uma federação só.

| Modalidade | Entidade e fonte | Data da fonte | Oficial? | Observação |
| --- | --- | --- | --- | --- |
| Jiu-Jitsu | IBJJF, [General System of Graduation](https://ibjjf.com/graduation-system), art. 2.1 | 11/2026 | Sim | Topo: Vermelha e preta (49), Vermelha e branca (56) e Vermelha (66) no lugar de Coral (31) e Vermelha (41). |
| Judô | CBJ, [Regulamento de Outorga de Faixas 2023](https://cbj.com.br/public/uploads/regulamentos_esportivos/arquivo_cbj_180223310123.pdf) | 31/01/2023 | Sim | O documento difere da issue: Preta a partir de 16; "Coral, vermelha e branca" é "Vermelha e branca", a partir de 44; Vermelha a partir de 66. |
| Karatê | Cores: [guia Guarda Alta](https://guardaalta.app.br/blog/faixas-do-karate-ordem-shotokan-kyokushin-cbk). Kyus: [CBK](https://www.karatedobrasil.com/_files/ugd/03d59d_28ebe89badb3475f94937e9078e9b6ed.pdf). Idade da Preta: [Federação Paulista](https://fpk.com.br/exame/2026/shotokan-2026-v2.pdf) | 2026 | Não | A idade da Preta (12) vem de federação estadual, que cita artigos da CBK não localizados. |
| Taekwondo | Tabela da issue #1318 (CBTKD e World Taekwondo não publicam a sequência) | 2026 | Não | Outras fontes usam cor cheia nos níveis do meio e Poom até 15 anos. |
| Muay Thai | [Guia Guarda Alta](https://guardaalta.app.br/blog/graduacao-muay-thai-prajied-khan-cbmtt-cbmt) (CBMT não publica a tabela) | 19/10/2026 | Não | "Preta ponta branca e vermelha" tem três cores: ficam preta e vermelha. |
| Kickboxing | WAKO, [Grading Programme for Kickboxing](https://wako.sport/_files/ugd/6445bf_cae3b433b30e4526b97928d02379485f.pdf), seguida pela CBKB | 25/03/2025 | Sim | Preta a partir de 16. |
| Capoeira | CBC, por blogs de [2010](https://mundodacapoeira10.wordpress.com/2010/09/11/sistema-oficial-de-graduacao-da-confederacao-brasileira-de-capoeira/) e [2011](https://iluayecapoeira.blogspot.com/2011/05/sequencia-oficial-de-cordas.html) (vale a de 2011) | 2011 | Não | Muitos grupos não seguem a CBC. Cordas de três cores ficam com duas: o cinza-claro sai das infantis intermediárias, e o Formado fica sem o azul, com as cores do Intermediário. |
| Luta Livre | [Wikipédia](https://pt.wikipedia.org/wiki/Luta_livre_esportiva) e [Brasília Luta Livre](https://www.brasilialutalivre.com.br/graduacao/) (o site da CBLLE não respondeu) | sem data | Não | Preta com 10 graus. |
| Krav Magá | [Federação Sul-Americana de Krav Maga](https://kravmaga.com.br/faixas/) | sem data | Sim, só dessa federação | Não há entidade única no Brasil. Preta com 5 graus e mais Vermelha e branca e Vermelha. |

No Judô e no Krav Magá, Vermelha e branca e Vermelha ficam com 0 graus: o grau sempre conta a partir de 1 e mostraria "1º grau" para quem é 6º dan.

Níveis, em ordem (idade em anos; dois nomes de cor ou "ponta" são duas cores):

- **Jiu-Jitsu (20):** Cinza e Branca (4 a 15, 4 graus) · Cinza (4 a 15, 4 graus) · Cinza e Preta (4 a 15, 4 graus) · Amarela e Branca (7 a 15, 4 graus) · Amarela (7 a 15, 4 graus) · Amarela e Preta (7 a 15, 4 graus) · Laranja e Branca (10 a 15, 4 graus) · Laranja (10 a 15, 4 graus) · Laranja e Preta (10 a 15, 4 graus) · Verde e Branca (13 a 15, 4 graus) · Verde (13 a 15, 4 graus) · Verde e Preta (13 a 15, 4 graus) · Branca (16+, 4 graus) · Azul (16+, 4 graus) · Roxa (16+, 4 graus) · Marrom (18+, 4 graus) · Preta (19+, 6 graus) · Vermelha e preta (49+) · Vermelha e branca (56+) · Vermelha (66+).
- **Judô (15):** Branca · Branca e cinza (4+) · Cinza (5+) · Cinza e azul (6+) · Azul (7+) · Azul e amarela (8+) · Amarela (9+) · Amarela e laranja (10+) · Laranja (11+) · Verde (12+) · Roxa (13+) · Marrom (14+) · Preta (16+, 5 graus) · Vermelha e branca (44+) · Vermelha (66+).
- **Karatê (8):** Branca · Amarela · Vermelha · Laranja · Verde · Roxa · Marrom · Preta (12+, 10 graus).
- **Taekwondo (12):** Branca · Branca ponta amarela · Amarela · Amarela ponta verde · Verde · Verde ponta azul · Azul · Azul ponta vermelha · Vermelha · Vermelha ponta preta · Poom (até 14, 4 graus) · Preta (15+, 9 graus).
- **Muay Thai (11):** Branca · Branca ponta vermelha · Vermelha · Vermelha ponta azul-clara · Azul-clara · Azul-clara ponta azul-escura · Azul-escura · Azul-escura ponta preta · Preta · Preta ponta branca · Preta ponta branca e vermelha.
- **Kickboxing (7):** Branca · Amarela · Laranja · Verde · Azul · Marrom · Preta (16+, 10 graus).
- **Capoeira (17):** Batizado infantil (cinza e verde, até 14) · Graduado infantil (cinza e amarela, até 14) · Adaptado infantil (cinza e azul, até 14) · Intermediário infantil (verde e amarela, até 14) · Avançado infantil (verde e azul, até 14) · Estagiário infantil (amarela e azul, até 14) · Batizado (verde, 15+) · Graduado (amarela, 15+) · Adaptado (azul, 15+) · Intermediário (verde e amarela, 15+) · Avançado (verde e azul, 15+) · Estagiário (amarela e azul, 15+) · Formado (verde e amarela, 18+) · Monitor (verde e branca, 20+) · Instrutor (amarela e branca, 25+) · Contramestre (azul e branca, 30+) · Mestre (branca, 35+).
- **Luta Livre (7):** Branca (4 graus) · Amarela (4 graus) · Laranja (4 graus) · Azul (4 graus) · Roxa (4 graus) · Marrom (4 graus) · Preta (10 graus).
- **Krav Magá (9):** Branca · Amarela · Laranja · Verde · Azul · Marrom · Preta (5 graus) · Vermelha e branca · Vermelha.

## Pronto quando

- Nenhuma tela sugere quem graduar.
- Com graduação desligada numa modalidade, nenhuma tela mostra faixa para ela.
- O Professor não encontra o botão de registrar e a API recusa.
