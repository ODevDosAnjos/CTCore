# 01 · Organização, unidades e isolamento

Entrega 1 · Fase 1 · Depende de: Fase 0 · Código: ORG

> **Uma unidade por academia (decisão do dono de 29/12/2026).** No lançamento, cada academia tem uma unidade só, com um Dono (hoje "Coordenador") e os Auxiliares dela (hoje "Administrador"). Quem tem duas academias usa um login para cada uma, sem ligação entre elas. As regras deste repositório que falam de várias unidades ("Todas as unidades", seletor, transferência, treinar em outra unidade, várias contas de recebimento, vaga por unidade) descrevem o código atual e saem com a issue da retirada. **Até lá, nenhum item novo cria ou amplia função entre unidades.** Como funcionava: `docs/historico/varias-unidades.md`.

## Objetivo

Criar a base multi-cliente: organizações isoladas entre si, cada uma com uma ou mais unidades, e as configurações que valem para a organização ou para cada unidade.

## Quem usa

Coordenador (tudo), Administrador (vê as configurações da organização e altera as das suas unidades), Equipe da plataforma (pelo painel).

## Dados

- **Organização:** nome, logo, site e redes sociais (Instagram, Facebook, YouTube; opcionais), nome (ou razão social) e CNPJ ou CPF do titular (os dois opcionais e independentes; o nome tem até 160 caracteres, RN-MAT-21) e e-mail que recebe as faturas da assinatura (recebe os avisos da RN-ASS-07), Coordenador, situação da assinatura, data de entrada, configurações da organização.
- **Unidade:** organização, nome, endereço completo com coordenadas, telefone, e-mail de contato, CNPJ opcional (sai nos recibos), razão social opcional (até 160 caracteres, RN-MAT-21), fuso horário (vem do estado do endereço, sem campo na tela; padrão America/Sao_Paulo quando o estado não define outro), fotos (uma de capa e até 6 da estrutura, JPG, PNG ou WebP, cortadas em 4:3), horário de funcionamento (por dia da semana, com mais de um período por dia), apresentação (até 300 caracteres), Instagram (opcional; vazio, vale o da organização), situação (Ativa, Desativada), configurações da unidade.

### Configurações da organização (só o Coordenador altera)

| Configuração | Padrão |
| --- | --- |
| Faixas etárias (nome, idade mínima e máxima) | Infantil 4–12, Juvenil 13–17, Adulto 18+ |
| Modalidades ativas e graduação de cada uma | Ver `04` |
| Termo de matrícula e termo de uso de imagem | Modelo da plataforma |
| Prazo de inativação por atraso | 30 dias; opções prontas 15, 30, 45 e 60 dias, mais "Outro" (de 15 a 90) (Decisão do dono de 10/12/2026) |
| Prazo de acesso do ex-aluno ao histórico | 12 meses; opções prontas 3, 6 e 12 meses (Decisão do dono de 10/12/2026) |
| Guarda de aula experimental não convertida | 6 meses |
| Treinar em outra unidade | Depende do plano |
| Avisar o aluno ao registrar graduação (RN-GRA-10) | Ligado |

### Configurações da unidade (Administrador da unidade ou Coordenador)

| Configuração | Padrão |
| --- | --- |
| Dia de vencimento (um só por unidade, RN-COB-01) | 10 (de 5 a 28) |
| Taxa de matrícula | Desligada (a unidade pode ligar e definir o valor) |
| Meios de pagamento online (RN-PAG-04a) | Todos ligados |
| Chave Pix | Não cadastrada |
| Aceitar Pix na chave quando o pagamento online estiver fora (RN-PAG-17a) | Ligado |
| Conta que recebe (RN-PAG-01a) | A conta padrão da organização (sem conta, não conectada) |
| Lembretes de cobrança | 3 dias antes, no dia, 3 e 10 dias depois, cada um com a sua chave, todos ligados |
| Permissões do Professor | As três primeiras ligadas (editar e cancelar aulas, ver contatos, aulas experimentais); "ver ficha do aluno" desligada. Não há permissão de enviar comunicado (RF-ACE-09; Decisão do dono de 09/12/2026) |
| Aparecer no diretório | Desligado |
| Link de aula experimental | Desligado (função "Aula experimental pelo site", RN-ORG-18) |
| Link de autocadastro | Ligado |
| Pedidos pelo portal: troca de turma, nova modalidade, troca de plano (RN-MAT-16a) | Ligados |
| Limite de aulas experimentais por pessoa (RN-AEX-02) | 2 (de 1 a 3) |

## Regras

- **RN-ORG-01.** Organizações nunca se enxergam. Toda tabela de negócio tem `organization_id`, e as operacionais também `unit_id`.
- **RN-ORG-02.** O isolamento é aplicado na camada de dados do back-end e confirmado pelo PostgreSQL (row-level security). Uma consulta sem organização definida não retorna nada. Duas exceções: os e-mails de conta e da plataforma, que não têm organização, e as sugestões da gestão, guardadas na plataforma (RF-AJU-06). O reenvio e a limpeza de e-mails acham as mensagens de todas as organizações por funções próprias do banco, que não devolvem endereço nem texto.
- **RN-ORG-03.** Arquivos ficam em pastas por organização. A URL de um arquivo é temporária e assinada.
- **RN-ORG-04.** Toda organização nasce com uma unidade. Com uma unidade só, a interface não mostra seletor de unidade e fala "academia".
- **RN-ORG-05.** Máximo de 10 unidades (409 `UNIT_LIMIT_REACHED`) e 200 usuários da gestão por organização; convites pendentes contam entre os usuários. Acima disso, só pelo suporte.
- **RN-ORG-06.** O Coordenador é um só por organização. Ele pode transferir a coordenação a outra conta com confirmação digitada, senha e e-mail de confirmação ao novo Coordenador. A troca é imediata, sem aceite do novo Coordenador, que é um Administrador ativo da organização. O antigo Coordenador sai sem acesso de gestão, a menos que quem transfere marque as unidades em que ele continua como Administrador; isso não muda o preço da assinatura (RN-ASS-20). Nenhuma unidade vem marcada por padrão. (Alterado em 19/11/2026: antes, o antigo virava Administrador de todas as unidades.)
- **RN-ORG-07.** Nenhuma ação de usuário deixa uma unidade ativa com zero Administradores. Para desativar o último, o Coordenador nomeia outro, podendo ser ele mesmo. A unidade recém-criada pode nascer sem Administrador, quando o convite opcional do assistente (RF-ORG-03) é omitido ou falha; ela aparece com o aviso "sem Administrador" nos Primeiros passos.
- **RN-ORG-08.** "Todas as unidades" existe só para o Coordenador e só para consulta: Início, financeiro e relatórios somados e comparados. Para cadastrar ou alterar, ele entra numa unidade.
- **RN-ORG-09.** Administrador de duas ou mais unidades escolhe a unidade no seletor do alto do menu lateral (RF-ORG-05). Ele não tem visão somada.
- **RN-ORG-10.** Planos, turmas, cobranças e a escolha da conta que recebe são da unidade. Faixas etárias, graduação, termos, prazos e as contas de recebimento são da organização. O dia de vencimento é de cada aluno (RN-MAT-03).
- **RN-ORG-11.** Desativar uma unidade exige que não haja alunos com modalidade ativa nem turmas ativas nela (transferidos ou encerrados antes), nem cobranças em conferência. A única unidade ativa da organização não pode ser desativada. O histórico fica para consulta. Confirmação digitada: DESATIVAR, e a senha (RN-ACE-21).
- **RN-ORG-12.** Transferência: uma modalidade da matrícula pode ir para outra unidade da mesma organização, mantendo histórico e graduação. Cobranças já geradas ficam na unidade de origem. A nova unidade escolhe turma, plano e vencimento.
- **RN-ORG-13.** "Treinar em outra unidade": com "Depende do plano", cada plano diz se vale também em outras unidades. Com "Sim" ou "Não", vale para todos os planos.
- **RN-ORG-14.** O endereço da unidade é guardado com latitude e longitude (geocodificação no cadastro, ajustável no mapa), para o diretório.
- **RN-ORG-15.** Saiu da 1.0 em 10/12/2026 (decisão 64): a unidade não tem nome curto, nem campo, nem endereço público derivado dele. O endereço público de cada unidade volta com o diretório, se ele existir (`22`), com regra própria. O código fica para as issues antigas acharem a regra. (Decisão do dono de 10/12/2026.)
- **RN-ORG-16.** Quando um padrão da plataforma muda, organizações existentes mantêm os valores que já salvaram.
- **RN-ORG-17.** As faixas etárias são administrativas: servem para organizar turmas, diretório e aula experimental, e a organização cria, renomeia ou apaga as suas. Categorias de competição (IBJJF, CBJ, World Boxing e outras) não entram no cadastro do aluno, porque variam por modalidade e regulamento. A idade do aluno é sempre calculada pelo nascimento.
- **RN-ORG-18.** **Funções que a academia liga e desliga.** Nem toda academia usa tudo. Só o Dono muda; desligar **esconde** a função (menu, botões, avisos, tarefas automáticas e rotas), **nunca apaga** o que já foi registrado, e ligar de novo mostra tudo como estava. A janela de desligar diz o que some e o que fica pendente. O servidor também recusa o que está desligado. Ligar e desligar vai para a auditoria.

  | Função | De início | Regra |
  | --- | --- | --- |
  | Check-in (presença) | Desligada | `24` |
  | Pausa de aluno | Desligada | RN-INA-13 |
  | Bloqueio por atraso, com o prazo | Desligada | RN-INA-01 |
  | Contas a pagar | Ligada | `23` |
  | Aula experimental pelo site | Desligada | `20` |
  | Autocadastro por link | Ligada | `20` |
  | Fechamos em feriados nacionais | Ligada | RN-AGE-09 |

  Alunos, turmas, agenda, planos, cobranças, comunicados e avisos estão sempre ligados. Função que depende de pendência aberta (conta a pagar em aberto, experimental marcada, cadastro aguardando aprovação) mostra a lista antes de desligar. (Decisão do dono de 29/12/2026; o que nasce ligado é decisão do agente.) A tabela de recursos por organização do painel (RN-PNL-07) continua acima desta: recurso que a plataforma ainda não liberou não aparece em Funções.

## Requisitos

- **RF-ORG-01.** Configurações › Organização, em abas: **Geral**, **Regras**, **Modalidades** (RF-MOD-01 e RF-MOD-02, com "Exigir comprovante da graduação de origem" por modalidade), **Faixas etárias** (RF-MOD-04), **Termos** (RF-MAT-05) e **Recebimento** (RF-PAG-01, só o Coordenador); não há aba Textos (RF-COM-03 saiu, decisão 58). A aba Geral tem só dados da organização: nome, logo (JPG, PNG ou WebP, cortado em quadrado, 512 px), site e redes sociais; e o cartão do Coordenador atual com "Transferir coordenação". A aba **Regras** reúne as regras da organização agrupadas por assunto, com chaves e valores juntos: o prazo do bloqueio por atraso fica junto da chave dele, na aba Funções (RF-ORG-11; opções prontas 15, 30, 45 e 60 dias e "Outro", de 15 a 90; padrão 30); **Alunos** (acesso de ex-aluno ao histórico, com as opções prontas 3, 6 e 12 meses, padrão 12, no lugar do campo de 1 a 60; quem já salvou outro valor o mantém até alterar, RN-ORG-16; "Treinar em outra unidade", sim, não ou depende do plano, RN-ORG-13; e a chave "Avisar o aluno ao registrar graduação", RN-GRA-10); **Aulas experimentais** (guarda de experimentais sem matrícula, 1 a 60 meses, padrão 6). "Permissões" fica reservado a quem pode fazer o quê (Permissões do Professor, por unidade), e a exigência de duas etapas continua em Dados e segurança. Só o Coordenador altera; o Administrador vê em leitura. Não existe cor da organização: a marca da academia é o nome e o logo (RNF-22). Titular, CNPJ ou CPF e e-mail das faturas são editados só em Configurações › Assinatura › Pagamento (RF-ASS-01, issue 128); a aba Geral não os mostra e o `PATCH /organization` não os recebe. (Alterado em 19/11/2026 e, na aba Regras, em 28/11/2026; opções prontas nos prazos e sem a aba Textos em 10/12/2026.)
- **RF-ORG-02.** Configurações › Unidades: lista com nome, cidade, alunos ativos, Administradores e situação, no modelo de Lista (RNF-51): a linha inteira é clicável e abre a configuração da unidade, o menu "⋯" da linha tem "Desativar" (em vermelho) e a ação principal é "Nova unidade", que abre uma tela com a trilha "Configurações › Unidades › Nova unidade" (RNF-59). O Coordenador vê todas. O Administrador vê só as suas: com uma unidade, o item abre direto a configuração dela; o Coordenador com uma unidade escolhida no topo também (RNF-58). (Decisão do dono de 28/11/2026.) Não há nome curto na lista nem na configuração (RN-ORG-15; Decisão do dono de 10/12/2026).
- **RF-ORG-03.** Nova unidade: assistente curto com nome, endereço, contato, modalidades oferecidas e convite opcional do Administrador. Latitude e longitude ocupam o lugar do mapa até ele existir. O resto vai para os "Primeiros passos" da unidade.
- **RF-ORG-04.** Configuração de uma unidade, aberta pela lista de Unidades (não há mais item de menu próprio), em quatro abas: **Dados** (nome, CNPJ, razão social, endereço, e-mail, fotos, horário de funcionamento, apresentação e Instagram; sem campo de fuso horário, que vem do estado do endereço, e sem o bloco "Vale para todas as unidades"); **Modalidades** (modalidades oferecidas pela unidade, com o link "Gerenciar modalidades da organização"); **Recebimento** (antes "Cobrança"; taxa de matrícula (até R$ 1.000.000,00), "Conta que recebe" (RN-PAG-01a), uma chave por meio de pagamento online (RN-PAG-04a), "Aceitar Pix na chave quando o pagamento online estiver fora" (RN-PAG-17a) e chave Pix; não há taxa por meio de pagamento (RN-PAG-05); as contas são conectadas na Organização (RF-PAG-01), e unidade com a conta desconectada ou o acesso expirado ganha uma faixa vermelha em toda tela da gestão até resolver); **Regras** (o mesmo nome da aba da Organização, RF-ORG-01), com **Lembretes** (uma chave por lembrete, RN-COB-17), **Pedidos pelo portal** (as chaves da troca de turma, nova modalidade e troca de plano, RN-MAT-16a) e **Permissões do Professor** (com o atalho para a tabela de permissões dos perfis, RF-ACE-09). **Divulgação sai** da configuração da unidade: o que ela reunia (aparecer no diretório, links de aula experimental e de autocadastro com QR code e PDF, limite de aulas experimentais por pessoa) não tem aba aqui, e onde cada um passa a morar é definido na issue de tela, sem regra nova nesta especificação (a regra do assunto continua em `20` e `22`). Não há bloco "Vale para todas as unidades": as regras da organização ficam só em Organização › Regras (RF-ORG-01). A chave do Professor de aulas experimentais só aparece na tela quando a função dela existir; até lá o valor guardado não muda. (Alterado em 19/11/2026 e, sem taxas por meio de pagamento e sem WhatsApp, em 10/12/2026; abas Dados, Modalidades, Recebimento e Regras, sem fuso, sem "Vale para todas as unidades" e sem Divulgação, decisão do dono de 10/12/2026.)
- **RF-ORG-05.** Seletor de unidade no **alto do menu lateral**, com o nome e a foto da unidade escolhida, clicável só com duas ou mais unidades ao alcance do usuário (com uma só, mostra nome e foto sem abrir). O Coordenador vê também "Todas as unidades", que é o seu padrão. Não há seletor na barra de cima. O contexto de unidade (RNF-58) não muda, só o lugar. (Alterado em 09/12/2026, decisão do dono, decisão 50.)
- **RF-ORG-06.** Transferir coordenação (RN-ORG-06): escolher o novo Coordenador entre os Administradores ativos e, numa lista de unidades sem nenhuma marcada, as unidades em que o antigo continua como Administrador. Sem nenhuma marcada, a confirmação diz que o antigo Coordenador perde o acesso à gestão.
- **RF-ORG-07.** Desativar unidade (RN-ORG-11), mostrando o que impede.
- **RF-ORG-08.** Toda alteração de configuração mostra "Última alteração em [data] por [pessoa]" e vai para a auditoria com o valor antes e depois. A edição de organização e de unidade exige `If-Match` (428 sem ele).
- **RF-ORG-09.** O grupo Configurações do menu tem quatro itens, todos com abas: **Organização** (RF-ORG-01), **Unidades** (RF-ORG-02 e RF-ORG-04), **Assinatura** (RF-ASS-01, só o Coordenador) e **Dados e segurança** (abas Auditoria, RF-AUD-01; Importar e exportar, RF-IMP-01; Acesso do suporte, RN-PNL-03; e Duas etapas, RN-ACE-24). Aba ou item de sprint futura não aparece (RNF-57); entra quando o item que cria a função for feito. (Alterado em 28/11/2026: antes aparecia desabilitado com "Em breve".) Administradores ficam em Pessoas › Administradores (RF-ACE-06). (Decisão do dono de 19/11/2026; sem o item de visão geral desde 10/12/2026, RF-ORG-10.)
- **RF-ORG-10.** Saiu em 10/12/2026 (decisão 57): a tela de resumo das configurações de todas as unidades não existe mais na 1.0; cada configuração se vê e se altera na própria aba. O código fica para as issues antigas acharem a regra. (Decisão do dono de 10/12/2026.)
- **RF-ORG-11.** Configurações › Organização, aba **Funções** (RN-ORG-18): um cartão por função com nome, uma frase do que faz, a chave e, quando houver, o ajuste dela ao lado (o prazo do bloqueio, por exemplo). O Administrador vê em leitura. (Decisão do dono de 29/12/2026.)

## Pronto quando

- Testes provam, para cada rota, que a organização A não lê nem altera nada da B, inclusive por identificador adivinhado.
- O banco recusa uma consulta sem organização definida.
- Com uma unidade, nenhum seletor aparece; com duas, aparece.
- O Coordenador não altera nada em "Todas as unidades".
- Não é possível ficar com uma unidade ativa sem Administrador.
