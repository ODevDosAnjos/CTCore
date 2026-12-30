# 08 · Alunos e responsáveis

Entrega 1 · Fase 8 · Depende de: 01, 02, 06, 07 · Código: ALU, RSP

## Objetivo

Cadastro de alunos e responsáveis, com a ficha que reúne tudo o que a gestão precisa saber de cada aluno.

## Dados

- **Pessoa (aluno):** organização, nome completo, nascimento, CPF, e-mail, telefone celular, endereço completo (CEP, logradouro, número, complemento, bairro, cidade, UF), foto, sexo/gênero (masculino, feminino, outro, prefiro não dizer), como conheceu (Instagram, indicação, diretório, passou na frente, outro), contato de emergência (nome, parentesco, telefone), conta (adulto), selos calculados.
- **Responsável:** conta (nome, CPF, e-mail, telefone celular), alunos vinculados, financeiro (sim/não por aluno).

## Regras

### Cadastro

- **RN-ALU-01.** Obrigatórios: nome, nascimento, e CPF, e-mail e telefone celular de quem paga. Aluno adulto informa os seus; para aluno menor, os do responsável são obrigatórios e o CPF, e-mail e telefone da criança são opcionais. O **endereço é opcional** e não gera selo nem pendência (Decisão do dono de 29/12/2026).
- **RN-ALU-02.** Opcionais: foto (JPG, PNG ou WebP, cortada em quadrado e reduzida para 512 px no envio), sexo/gênero, como conheceu, contato de emergência. A matrícula não pede foto nem "Como conheceu" (RN-MAT-24); a foto entra depois, pela ficha ou pelo portal (RN-ALU-11). (Decisão do dono de 10/12/2026.)
- **RN-ALU-03.** CPF e telefone são validados no formato brasileiro (dígitos verificadores do CPF; celular com DDD).
- **RN-ALU-04.** CPF repetido na organização impede o cadastro e mostra o existente. Sem CPF, mesmo nome e nascimento mostram "Parece ser [nome], já cadastrado" e deixam seguir se for outra pessoa. Nos dois casos o cadastrante vê só o nome e a foto do aluno existente. O aviso de nome e nascimento só vale quando o pedido não tem CPF.
- **RN-ALU-05.** O cadastro do aluno é da academia. Uma pessoa tem uma ficha só.
- **RN-ALU-06.** Na matrícula, o CPF encontra o cadastro existente na academia e mostra só nome e foto para confirmar e, se houver, que há matrícula em andamento para continuar (RN-MAT-24); a nova modalidade entra na mesma matrícula. (#1179)
- **RN-ALU-07.** Coordenador e Administrador alcançam todos os alunos da academia, ativos e ex-alunos, com o vínculo gravado na unidade (RN-ORG-20).
- **RN-ALU-08.** Aluno, matrícula, cobranças e graduações nunca são excluídos; só anonimizados (`03`).
- **RN-ALU-09.** Aluno sem CPF ou e-mail de quem paga (vindo da importação) recebe o selo "Cadastro incompleto" e entra no "Precisa de atenção". As mensalidades continuam sendo geradas, mas sem Pix, cartão ou boleto do Mercado Pago (que exigem CPF) e sem e-mail: só pagamento manual no balcão até o cadastro ser completado. Ao completar, tudo volta ao normal. (Ainda não feito: hoje o servidor não impede o pagamento online de aluno sem CPF; isso se resolve na conexão real com o provedor de pagamento, issue 184.) Quem paga é o aluno adulto ou, no menor, o responsável financeiro; o menor sem responsável financeiro também fica "Cadastro incompleto".
- **RN-ALU-10.** E-mail que volta (bounce) é marcado "Com problema", os envios param e a gestão recebe um item para corrigir. Corrigir o e-mail tira a marca.
- **RN-ALU-11.** No portal, o aluno ou responsável altera sozinho telefone, endereço, foto e contato de emergência, com auditoria de origem "portal". E-mail muda só após confirmação no endereço novo. Nome, CPF e nascimento só a gestão altera.

### Responsáveis

- **RN-RSP-01.** Aluno menor de 18 anos precisa de pelo menos um responsável. O menor nunca fica sem responsável.
- **RN-RSP-02.** Um aluno pode ter até dois responsáveis com acesso. Um é o financeiro: só ele recebe cobranças e lembretes. Os dois veem tudo, recebem avisos e podem pagar; o recibo vai para quem pagou.
- **RN-RSP-03.** Uma conta de responsável pode ter vários alunos vinculados.
- **RN-RSP-04.** Responsável que também treina aparece como "Você" entre os cartões dos filhos, na mesma conta.
- **RN-RSP-05.** O vínculo entre responsável e aluno é criado e desfeito só pela gestão, com motivo na auditoria. Quem perdeu o acesso recebe um e-mail neutro. Ao desligar o responsável financeiro havendo outro, o que fica passa a ser o financeiro; trocar o financeiro é ligar outro como financeiro. Aluno menor não fica sem responsável: nascimento que torne o aluno menor exige responsável já vinculado, e virar adulto mantém os responsáveis até a gestão decidir (RN-RSP-07).
- **RN-RSP-06.** Cada responsável recebe o próprio convite e aceita com a própria conta. O convite sai na hora em que o responsável é vinculado, sem esperar o fim da matrícula. Se o e-mail não chega, a gestão pode copiar o link de um convite novo para mandar por conta própria, na ficha do aluno (RN-ACE-26).
- **RN-RSP-07.** Aos 18 anos, o sistema avisa o Administrador e o responsável. A academia decide se convida o aluno para ter conta própria e se o responsável continua como financeiro. O acesso do responsável continua até a gestão desligá-lo.
- **RN-RSP-08.** A gestão corrige nome, celular, CPF e e-mail do responsável, e a correção vale para todos os alunos dele. CPF e e-mail só por quem alcança todos esses alunos. O e-mail é o login da pessoa: com acesso ativo, só ela o troca (RN-ACE-15); sem acesso ativo, a correção cancela o convite anterior e convida o endereço novo, sem alterar conta nenhuma. CPF ou e-mail que já é de outra pessoa da academia é recusado, sem dizer de quem. Responsável sem nenhum aluno pode ser vinculado de novo com o mesmo CPF e outro e-mail. (Issue 1178.)

## Requisitos

- **RF-ALU-01.** Pessoas › Alunos: colunas padrão nome com foto e selos, **Modalidades e Faixa** (cada modalidade com a faixa do aluno nela, numa coluna só, no lugar das colunas "modalidades com turma" e "graduação"), Situação, Financeiro e Idade (centralizada, R8); Turma é coluna própria, escolhida em "Colunas", sem repetir o dado abaixo do nome (R1, R2); filtros rápidos Ativos, Em atraso, Bloqueados (ao menos uma modalidade bloqueada, mesmo ativo por outra), Ex-alunos (com contagem, dentro de "Filtros", R3); busca por nome, CPF, e-mail ou telefone do aluno, com ou sem pontuação, só entre os alunos que o perfil alcança; filtros por modalidade, turma, nível (a faixa atual na modalidade), faixa etária, situação financeira e selos; colunas configuráveis por usuário; paginação. Entregue por etapas: a lista nasce com nome, idade, faixa etária, responsável e selos, e ganha modalidades com turma, graduação, filtros por modalidade, turma e nível e os filtros rápidos Ativos e Ex-alunos com a matrícula (Sprint 07), e situação financeira e os filtros rápidos Em atraso e Bloqueados com cobrança e inativação (Sprint 08 em diante). As colunas configuráveis ficam guardadas por usuário no navegador, sem seguir o usuário entre aparelhos. O Professor não tem esta lista: a "lista simples" dele (nome e ativo ou bloqueado, `02`) existe só com a matrícula e a turma, na turma ou na aula. Cada linha tem uma caixa (tabela e cartão do celular) e o cabeçalho marca a página; a barra de seleção só existe com linha marcada, com a contagem, "Limpar seleção" e as ações que o perfil pode: "Enviar comunicado" (RN-COM-01), "Graduar" na turma principal comum aos marcados (RF-GRA-03) e "Trocar de turma", que muda a turma principal de todos para uma turma da mesma modalidade e mantém os outros horários (RN-MAT-15, RN-MAT-23). A seleção vale entre páginas, até 100 linhas, e zera depois de uma ação; cada ação grava tudo ou nada (RNF-13). Também em grupo: Bloquear, Pausar e Reativar (RN-INA-06), conceder benefício (RF-BEN-02), nova cobrança avulsa (RN-COB-11) e convidar para o portal (RNF-63).
- **RF-ALU-02.** Selos: "Termo pendente", "Cadastro incompleto", "Bolsista", "E-mail com problema", "Novo" (até 30 dias da matrícula), "Aniversário hoje". Os selos chegam conforme existe o dado: Cadastro incompleto, E-mail com problema e Aniversário hoje primeiro; Novo (matrícula), Bolsista (benefício) e Termo pendente (aceite do termo) com as suas sprints. O aniversário de 29/02 é comemorado em 28/02 nos anos não bissextos, e "hoje" é a data no fuso da unidade. O filtro aceita um selo por vez.
- **RF-ALU-03.** Ficha do aluno como tela própria em `/alunos/:id`, irmã da lista e com trilha ("Pessoas › Alunos › Nome do aluno"); clicar em "Alunos" na trilha volta à lista com página e filtros preservados (RNF-56, RNF-59). Não é painel sobre a lista. (Alterado em 28/11/2026: antes era painel lateral.) O Professor só abre a ficha dos alunos das suas turmas e só com a permissão "ver ficha do aluno" (desligada por padrão, `02`); para ele a ficha omite valores em reais, plano, benefício, CPF, endereço, situação financeira e o botão Cobrar, e contatos e emergência seguem a permissão "ver contatos". Cabeçalho: foto, nome, idade, selos, situação e botão Cobrar. Em cada responsável com acesso pendente (e, no cartão Contato do Resumo, no aluno adulto com acesso pendente) a gestão tem "Copiar link do convite" (RN-ACE-26). No cartão Contato, a gestão convida o aluno adulto sem acesso e tira o acesso dele; em cada responsável, corrige os dados e tira o acesso (RN-ACE-29, RN-RSP-08). Abas: Resumo, Matrícula, Financeiro, Graduações e Histórico, mais **Responsáveis quando o aluno é menor ou, para a gestão, enquanto houver responsável ligado** (RN-RSP-01, RN-RSP-07); o Resumo e o Financeiro são montados em cartões (modelo Ficha, `docs/design/README.md`). (Decisão do dono de 09 e 10/12/2026.) Para o Professor a ficha omite também a data de nascimento (mostra só a idade), os selos e o papel financeiro e o acesso dos responsáveis, e o Histórico, que mostra ação, ator, perfil, data e motivo sem os valores antes e depois, é só da gestão. A ficha é entregue por etapas: Resumo, Responsáveis e Histórico primeiro; Matrícula e modalidades, Financeiro e Graduações, com a situação, o botão Cobrar, o próximo vencimento e as pendências, chegam com a matrícula, a cobrança e a graduação do aluno. Os benefícios ativos (tipo e valor, modalidade, motivo, validade e quem concedeu) aparecem no cartão Financeiro do Resumo e na aba Financeiro, só a quem tem a permissão de Benefícios; encerrado ou vencido não aparece.
  - **Resumo:** em cartões: modalidades (turma, plano, faixa e situação), contato, dados pessoais, emergência, financeiro (próximo vencimento, valor e **benefícios ativos**, que ficam aqui e não em outro cartão) e pendências; responsáveis só no aluno menor.
  - **Matrícula e modalidades:** cada modalidade com turma principal, outros horários, plano, benefício, mensalidade resultante, vencimento, situação; ações Trocar turma, Trocar plano, Conceder benefício, Encerrar.
  - **Financeiro:** cobranças com situação, recibos, ações de cobrança (ver `10`).
  - **Graduações:** linha do tempo (ver `04`).
  - **Responsáveis (só para aluno menor):** lista, quem é o financeiro, convites, vincular e desvincular.
  - **Histórico:** auditoria do aluno, em texto legível, sem código cru nem evento interno (Decisão do dono de 10/12/2026); data e hora ficam juntas ("09/12/2026 · 18h02").
- **RF-ALU-04.** Editar dados pessoais em tela (formulário longo, com Salvar e Cancelar fixos embaixo, RNF-59), com a regra de duplicados. (Alterado em 28/11/2026: antes era janela.)
- **RF-ALU-05.** "Baixar dados do aluno" e "Anonimizar aluno" (ver `03`).
- **RF-ALU-06.** Aniversariantes do dia no Início do Administrador e do Professor. Não há e-mail de aniversário. O Coordenador não tem este cartão. "Hoje" é a data no fuso da unidade. O Professor só vê aniversariantes dos alunos das suas turmas, o que só existe com a matrícula.

## Pronto quando

- Um menor não é gravado sem responsável.
- Dois cadastros com o mesmo CPF não existem na mesma organização.
