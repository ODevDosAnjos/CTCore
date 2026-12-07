# 05 · Professores

Entrega 1 · Fase 5 · Depende de: 01, 02, 04 · Código: PRO

## Objetivo

Cadastro de quem dá aula, separado da conta de acesso, ligado às unidades e modalidades em que ensina.

## Dados

- **Professor:** organização, nome, CPF (opcional), endereço (opcional), foto (JPG, PNG ou WebP, cortada em quadrado, 512 px), e-mail, telefone, unidades, modalidades que ensina, graduação por modalidade (nível e grau, informados no cadastro), apresentação (até 300 caracteres), aparecer no diretório (consentimento), situação (Ativo, Inativo), conta (opcional).

CPF e endereço do professor são opcionais e só a gestão vê: nunca saem no portal, no diretório, nos horários públicos nem em resposta pública da API. (Alterado em 20/11/2026: antes não eram coletados.)

## Regras

- **RN-PRO-01.** Um cadastro por organização, ligado às unidades onde dá aula.
- **RN-PRO-02.** O cadastro de professor é separado da conta. "Dar acesso ao sistema" envia o convite e cria o vínculo de Professor nas unidades marcadas na janela (por padrão, todas as unidades do professor que quem convida alcança). O Coordenador convida e reenvia em qualquer caso; o Administrador, só para unidades dele.
- **RN-PRO-03.** A graduação do professor é uma por modalidade que ele ensina, informada no cadastro, e não passa pelo registro de graduação de alunos. Nível e grau só são pedidos quando a modalidade tem graduação ligada; com ela desligada ficam nulos e o dado já gravado é mantido, sem aparecer. Modalidades são opcionais e ao menos uma unidade é obrigatória. Com a graduação ligada, nível e grau são obrigatórios em cada modalidade que o professor ensina, como na matrícula (grau por contador, RNF-48). Desmarcar e marcar de novo uma modalidade antes de salvar mantém a graduação que estava. (Alterado em 20/11/2026.)
- **RN-PRO-04.** A apresentação, o nome, a foto e a graduação aparecem no diretório e nos horários públicos das turmas só se o próprio professor consentir (marcado na conta dele, em Minha conta › Perfil de professor, RF-PRO-05, ou pela gestão com a declaração "o professor autorizou"). Nunca aparecem telefone nem e-mail. Marcar o consentimento pela gestão exige a declaração "o professor autorizou". O contato (e-mail e telefone), o CPF e o endereço (opcionais, com a validação do cadastro do aluno) aparecem só no painel e nas respostas do cadastro e da edição, para a gestão autenticada; nunca na lista, no portal, na agenda, nas turmas, na exportação de dados nem em tela pública, e na auditoria entram só como "informado" ou "alterado". Esta regra trata do diretório e dos horários públicos (anônimos); não contradiz a RN-POR-06a, pela qual o portal, autenticado e restrito ao aluno matriculado, mostra só o nome do professor.
- **RN-PRO-05.** Professor inativado some das escolhas de turma e de substituição. As turmas em que era titular entram no "Precisa de atenção" como "turma sem professor ativo" até alguém escolher outro. O histórico de aulas continua com o nome dele. O vínculo de acesso é desativado e as sessões encerradas. O Coordenador inativa qualquer professor; o Administrador só inativa se todas as unidades do professor forem dele (senão, usa Editar para tirar só as unidades dele). Inativar pede um motivo (3 a 200 caracteres, guardado só na auditoria) e deixa escolher, por turma de titular, um novo titular (ativo, da unidade, que ensine a modalidade); a escolha é opcional e "Escolher depois" mantém a turma sem titular. O professor sai das turmas em que era auxiliar. Tudo na mesma transação. Professor inativo também não é aceito como titular, auxiliar nem substituto de turma ou aula; a turma com titular inativo exige troca ao editar.
- **RN-PRO-06.** Professor substituto pode ser de outra unidade da organização, desde que ensine a modalidade. Ele vê a turma e os alunos dela só durante a substituição (do dia da aula até o fim desse dia). O servidor confere ao gravar a substituição que o substituto ensina a modalidade e, no painel da aula, só o deixa abrir a aula no dia dela (fora disso, 404).
- **RN-PRO-07.** O professor que também é aluno usa a mesma conta, com os dois vínculos.
- **RN-PRO-08.** O desconto para professor que também é aluno é um benefício comum (RN-BEN-08), sem ligação com o vínculo de professor. (Alterado em 20/11/2026.)
- **RN-PRO-09.** O professor só dá aula nas modalidades que ensina (as cadastradas nele): como titular ou auxiliar de turma, como substituto e como professor de aula avulsa ou de correção de aula. Tirar de um professor uma modalidade em que ele é titular ou auxiliar de turma ativa é recusado (409), listando as turmas; turma desativada não impede, e o professor continua com o que já deu no histórico de aulas.

## Requisitos

- **RF-PRO-01.** Pessoas › Professores: lista com foto, nome, modalidades, unidades, turmas e situação; filtros por nome, modalidade, unidade e situação. Sem filtro de situação, a API traz Ativos e Inativos; a tela abre em Ativos. A lista traz as contagens de professores ativos e de ativos com acesso (alcance de quem chama e unidade escolhida, sem os demais filtros) e a cor do nível de cada graduação. O Administrador vê o professor que tem ao menos uma unidade dele e vê todas as unidades desse professor; gerencia só as suas unidades e não perde as de outros ao salvar.
- **RF-PRO-02.** Painel do professor: graduações, contato, turmas (titular e auxiliar), próximas aulas, situação do acesso, último acesso, horários de cada turma (com modalidade e unidade) e as próximas aulas em que substitui o titular; ações Editar, Dar acesso ou Reenviar convite, Remover acesso, Inativar, WhatsApp. "Remover acesso" encerra o vínculo de Professor e as sessões dele sem inativar o cadastro, que continua nas turmas e na agenda; o Coordenador remove em todas as unidades, o Administrador só nas suas (o acesso nas demais unidades continua). Pede confirmação e vai para a auditoria. Com a saída da tela Configurações › Usuários (RF-ACE-06, 19/11/2026), o acesso dos Professores é gerido só aqui.
- **RF-PRO-03.** Cadastro em janela e edição numa página no padrão da ficha do aluno, com seções Dados (nome, e-mail, celular, CPF e endereço opcionais, foto, apresentação com contador), Modalidades e graduação, Unidades e Acesso. Na tela, nome, e-mail e celular são obrigatórios (a API aceita e-mail e telefone nulos) e "Salvar e enviar convite" grava o professor e dá o acesso no mesmo passo; se o convite falhar, o cadastro fica salvo. (Alterado em 20/11/2026.)
- **RF-PRO-04.** Inativar mostra as turmas de titular (com os candidatos a novo titular) e as de auxiliar, e pede o motivo.
- **RF-PRO-05.** Minha conta › Perfil de professor, para quem tem vínculo de Professor, uma seção por organização: foto, apresentação (até 300 caracteres, com contador), graduações por modalidade (só leitura; quem altera é a gestão, RN-PRO-03) e a chave "Aparecer no diretório e nos horários públicos" (RN-PRO-04). O professor altera o próprio cadastro daquela organização; o nome, o e-mail e o telefone do cadastro continuam com a gestão. Tudo vai para a auditoria. (Decisão do dono de 19/11/2026.)

## Pronto quando

- Um professor inativo não aparece em nenhuma escolha e as turmas dele aparecem no "Precisa de atenção".
- O substituto de outra unidade perde acesso aos alunos da turma no dia seguinte à aula.
- Telefone e e-mail do professor nunca saem em resposta pública da API.
