# 01 · Academia, unidade e isolamento

Entrega 1 · Fase 1 · Depende de: Fase 0 · Código: ORG

> **Uma unidade por academia (decisão do dono de 29/12/2026; retirada na issue #1268).** Cada academia tem uma unidade só, com um Dono (o perfil Coordenador) e os Auxiliares dela (o perfil Administrador). Quem tem duas academias usa um login para cada uma, sem ligação entre elas. Nas telas, organização e unidade são "academia"; este arquivo chama de **organização** o cliente e de **unidade** o registro que existe por dentro, um por organização. Como funcionavam as várias unidades: `docs/historico/varias-unidades.md`.

## Objetivo

Criar a base multi-cliente: academias isoladas entre si, cada uma com uma organização e uma unidade, e as configurações da academia.

## Quem usa

Coordenador (tudo), Administrador (consulta o que é só do Coordenador e altera o da operação), Equipe da plataforma (pelo painel).

## Dados

- **Organização:** nome da academia (RN-ORG-19), logo, site e redes sociais (Instagram, Facebook, YouTube; opcionais), nome (ou razão social) e CNPJ ou CPF do titular (os dois opcionais e independentes; o nome tem até 160 caracteres, RN-MAT-21) e e-mail que recebe as faturas da assinatura (recebe os avisos da RN-ASS-07), Coordenador, situação da assinatura, data de entrada, configurações da organização.
- **Unidade:** organização, nome (sempre igual ao da organização, RN-ORG-19), endereço completo com coordenadas, telefone, e-mail de contato, CNPJ opcional (sai nos recibos), razão social opcional (até 160 caracteres, RN-MAT-21), fuso horário (vem do estado do endereço, sem campo na tela; padrão America/Sao_Paulo quando o estado não define outro), fotos (uma de capa e até 6 da estrutura, JPG, PNG ou WebP, cortadas em 4:3), horário de funcionamento (por dia da semana, com mais de um período por dia), apresentação (até 300 caracteres), Instagram (opcional; um só na tela, com o da organização), configurações da unidade.

### Configurações da academia que só o Coordenador altera

| Configuração | Padrão |
| --- | --- |
| Faixas etárias (nome, idade mínima e máxima) | Infantil 4–12, Juvenil 13–17, Adulto 18+ |
| Modalidades ativas e graduação de cada uma | Ver `04` |
| Termo de matrícula e termo de uso de imagem | Modelo da plataforma |
| Prazo de inativação por atraso | 30 dias; opções prontas 15, 30, 45 e 60 dias, mais "Outro" (de 15 a 90) (Decisão do dono de 10/12/2026) |
| Prazo de acesso do ex-aluno ao histórico | 12 meses; opções prontas 3, 6 e 12 meses (Decisão do dono de 10/12/2026) |
| Guarda de aula experimental não convertida | 6 meses |
| Avisar o aluno ao registrar graduação (RN-GRA-10) | Ligado |

### Configurações da academia que o Administrador também altera

| Configuração | Padrão |
| --- | --- |
| Dia de vencimento (RN-COB-01) | 10 (de 5 a 28) |
| Taxa de matrícula | Desligada (a academia pode ligar e definir o valor) |
| Meios de pagamento online (RN-PAG-04a) | Todos ligados |
| Chave Pix | Não cadastrada |
| Aceitar Pix na chave quando o pagamento online estiver fora (RN-PAG-17a) | Ligado |
| Usar pagamento online (RN-PAG-01a; só o Coordenador) | Ligado |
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
- **RN-ORG-04.** **Cada academia tem uma unidade só**, criada junto com a organização no cadastro (RN-CAD-05). Não há como criar, listar ou desativar unidade, e o banco recusa a segunda. A unidade não aparece para ninguém: as telas falam "academia". (Decisão do dono de 29/12/2026.)
- **RN-ORG-05.** Máximo de 200 usuários da gestão por organização; convites pendentes contam entre os usuários. Acima disso, só pelo suporte.
- **RN-ORG-06.** O Coordenador é um só por organização. Ele pode passar a academia a outra conta ("Transferir para outro Dono") com confirmação digitada, senha e e-mail de confirmação ao novo Coordenador. A troca é imediata, sem aceite do novo Coordenador, que é um Administrador ativo da academia. O antigo Coordenador sai sem acesso de gestão, a menos que quem transfere marque "continuar como Auxiliar", caixa única que vem desmarcada; isso não muda o preço da assinatura (RN-ASS-20). (Alterado em 19/11/2026 e em 30/12/2026.)
- **RN-ORG-07.** Saiu em 30/12/2026 (issue #1268): não se exige mais um Administrador; o Coordenador alcança tudo e a academia pode funcionar só com ele. O código fica para as issues antigas acharem a regra.
- **RN-ORG-08.** Saiu em 30/12/2026 (issue #1268): não existe "Todas as unidades". O código fica para as issues antigas acharem a regra.
- **RN-ORG-09.** Saiu em 30/12/2026 (issue #1268): não há seletor de unidade. O código fica para as issues antigas acharem a regra.
- **RN-ORG-10.** Planos, turmas, cobranças, faixas etárias, graduação, termos, prazos e a conta de recebimento são da academia. O dia de vencimento é de cada aluno (RN-MAT-03).
- **RN-ORG-11.** Saiu em 30/12/2026 (issue #1268): não se desativa unidade. O código fica para as issues antigas acharem a regra.
- **RN-ORG-12.** Saiu em 30/12/2026 (issue #1268): não há transferência entre unidades. O código fica para as issues antigas acharem a regra.
- **RN-ORG-13.** Saiu em 30/12/2026 (issue #1268): não existe "Treinar em outra unidade". O código fica para as issues antigas acharem a regra.
- **RN-ORG-14.** O endereço da academia é guardado com latitude e longitude (geocodificação no cadastro, ajustável no mapa), para o diretório.
- **RN-ORG-15.** Saiu da 1.0 em 10/12/2026 (decisão 64): a unidade não tem nome curto, nem campo, nem endereço público derivado dele. O endereço público de cada unidade volta com o diretório, se ele existir (`22`), com regra própria. O código fica para as issues antigas acharem a regra. (Decisão do dono de 10/12/2026.)
- **RN-ORG-16.** Quando um padrão da plataforma muda, organizações existentes mantêm os valores que já salvaram.
- **RN-ORG-17.** As faixas etárias são administrativas: servem para organizar turmas, diretório e aula experimental, e a organização cria, renomeia ou apaga as suas. Categorias de competição (IBJJF, CBJ, World Boxing e outras) não entram no cadastro do aluno, porque variam por modalidade e regulamento. A idade do aluno é sempre calculada pelo nascimento.
- **RN-ORG-19.** **Um nome só.** A academia tem um nome, "Nome da academia", que só o Coordenador edita e que vale nas telas, no portal, nos recibos, no termo e nos e-mails. O servidor grava o mesmo nome na organização e na unidade. (Decisão de 30/12/2026, issue #1268.)
- **RN-ORG-20.** **Alcance do vínculo.** O vínculo de Administrador e o de Professor valem na unidade da academia, que o servidor grava sozinho, sem escolha na tela. Vínculo sem unidade gravada não enxerga nada: a falta de unidade nunca vira acesso a tudo. (Issue #1268.)
- **RN-ORG-18.** **Funções que a academia liga e desliga.** Nem toda academia usa tudo. Só o Dono muda; desligar **esconde** a função (menu, botões, avisos, tarefas automáticas e rotas), **nunca apaga** o que já foi registrado, e ligar de novo mostra tudo como estava. A janela de desligar diz o que some e o que fica pendente. O servidor também recusa o que está desligado. Ligar e desligar vai para a auditoria. Exceção: a volta na data de quem já está pausado continua rodando com a Pausa desligada, para ninguém ficar parado sem saída (RN-INA-13; decisão do agente, 31/12/2026).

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

- **RF-ORG-01.** Configurações › Academia (`/configuracoes/academia?aba=`), em abas: **Dados** (nome da academia, logo, site e redes, CNPJ, razão social, endereço, e-mail, telefone, fotos, horário de funcionamento, apresentação e um Instagram só, sem campo de fuso horário; e o cartão do Coordenador atual com "Transferir para outro Dono", RF-ORG-06), **Modalidades** (RF-MOD-01 e RF-MOD-02, com "Exigir comprovante da graduação de origem" por modalidade), **Faixas etárias** (RF-MOD-04), **Recebimento** (RF-PAG-01: a conta do Mercado Pago, os meios de pagamento, a chave Pix e a taxa de matrícula, até R$ 1.000.000,00; não há taxa por meio de pagamento, RN-PAG-05), **Regras** (abaixo) e **Termos** (RF-MAT-05) e **Funções** (RF-ORG-11). A aba **Regras** reúne as regras agrupadas por assunto, com chaves e valores juntos: o prazo do bloqueio por atraso fica junto da chave dele, na aba Funções (opções prontas 15, 30, 45 e 60 dias e "Outro", de 15 a 90; padrão 30); **Alunos** (acesso de ex-aluno ao histórico, com as opções prontas 3, 6 e 12 meses, padrão 12; quem já salvou outro valor o mantém até alterar, RN-ORG-16; e a chave "Avisar o aluno ao registrar graduação", RN-GRA-10); **Aulas experimentais** (guarda de experimentais sem matrícula, 1 a 60 meses, padrão 6); **Lembretes** (uma chave por lembrete, RN-COB-17); **Pedidos pelo portal** (as chaves da troca de turma, nova modalidade e troca de plano, RN-MAT-16a); e **Permissões do Professor** (com o atalho para a tabela de permissões dos perfis, RF-ACE-09). A chave do Professor de aulas experimentais só aparece na tela quando a função dela existir; até lá o valor guardado não muda. **Quem edita:** o nome, o logo, o site e as redes, o cartão do Dono, as modalidades, as faixas etárias, os termos, a conta de recebimento e os prazos, só o Coordenador, com o Administrador em consulta; o restante, o Coordenador e o Administrador. Cada cartão salva o seu. Não existe cor da academia: a marca é o nome e o logo (RNF-22). Titular, CNPJ ou CPF e e-mail das faturas são editados só em Configurações › Assinatura › Pagamento (RF-ASS-01, issue 128). Os endereços antigos de Organização e de Unidade levam à aba correspondente. (Alterado em 30/12/2026: Organização e Unidade viraram uma área só.)
- **RF-ORG-02.** Saiu em 30/12/2026 (issue #1268): não existe lista de unidades. O código fica para as issues antigas acharem a regra.
- **RF-ORG-03.** Saiu em 30/12/2026 (issue #1268): não se cria unidade; o cadastro da academia cria a única (RN-ORG-04). O código fica para as issues antigas acharem a regra.
- **RF-ORG-04.** Saiu em 30/12/2026 (issue #1268): a configuração da unidade virou as abas da Academia (RF-ORG-01). O código fica para as issues antigas acharem a regra.
- **RF-ORG-05.** No **alto do menu lateral** (no celular, no topo do menu) aparecem o nome e a imagem da academia, sem abrir nada. Não há seletor de unidade. (Alterado em 30/12/2026.)
- **RF-ORG-06.** Transferir para outro Dono (RN-ORG-06): escolher o novo Coordenador entre os Administradores ativos e, se for o caso, marcar "continuar como Auxiliar" (desmarcada). Sem marcar, a confirmação diz que quem transfere perde o acesso à gestão.
- **RF-ORG-07.** Saiu em 30/12/2026 (issue #1268): não se desativa unidade. O código fica para as issues antigas acharem a regra.
- **RF-ORG-08.** Toda alteração de configuração mostra "Última alteração em [data] por [pessoa]" e vai para a auditoria com o valor antes e depois. A edição de organização e de unidade exige `If-Match` (428 sem ele).
- **RF-ORG-09.** O grupo Configurações do menu tem três itens: **Academia** (RF-ORG-01), **Assinatura** (RF-ASS-01, só o Coordenador) e **Dados e segurança** (abas Auditoria, RF-AUD-01; Importar e exportar, RF-IMP-01; Acesso do suporte, RN-PNL-03; e Duas etapas, RN-ACE-24). Aba ou item de sprint futura não aparece (RNF-57); entra quando o item que cria a função for feito. Administradores ficam em Pessoas › Administradores (RF-ACE-06). (Alterado em 30/12/2026.)
- **RF-ORG-10.** Saiu em 10/12/2026 (decisão 57): a tela de resumo das configurações de todas as unidades não existe mais na 1.0; cada configuração se vê e se altera na própria aba. O código fica para as issues antigas acharem a regra. (Decisão do dono de 10/12/2026.)
- **RF-ORG-11.** Configurações › Academia, aba **Funções** (RN-ORG-18): um cartão por função com nome, uma frase do que faz, a chave e, quando houver, o ajuste dela ao lado (o prazo do bloqueio, por exemplo). O Administrador vê em leitura. (Decisão do dono de 29/12/2026.)

## Pronto quando

- Testes provam, para cada rota, que a organização A não lê nem altera nada da B, inclusive por identificador adivinhado.
- O banco recusa uma consulta sem organização definida.
- Não há como criar a segunda unidade, nem pela API nem direto no banco.
- Nenhuma tela mostra seletor, coluna, filtro ou escolha de unidade.
- Um vínculo de Administrador sem unidade gravada não enxerga nada.
