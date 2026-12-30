# 02 · Contas, acesso e permissões

Entrega 1 · Fase 2 · Depende de: 01 · Código: ACE

## Objetivo

Uma conta por pessoa, um login único para gestão e portal, convites, segurança da conta e a tabela de permissões de todos os perfis.

## Dados

- **Conta:** e-mail (único na plataforma, sem diferença entre maiúsculas e minúsculas), hash da senha (Argon2), nome, telefone, situação (Convite enviado, Ativa, Desativada), duas etapas (ligada ou não, segredo criptografado, códigos de reserva com hash), último acesso.
- **Vínculo:** conta, organização, papel (Coordenador, Administrador, Professor, Aluno, Responsável), unidades (para Administrador e Professor), situação, data de início e fim.
- **Sessão:** conta, aparelho (navegador e sistema), IP, início, último uso, validade.
- **Convite:** conta, vínculo, código (hash), validade, usado em, cancelado em.
- **Tentativa de acesso:** e-mail, IP, data, resultado.

## Regras

### Conta e vínculos

- **RN-ACE-01.** Uma conta por pessoa, identificada pelo e-mail, válida em toda a plataforma.
- **RN-ACE-02.** A mesma conta pode ter vários vínculos, na mesma organização ou em outras. Exemplo: professor em uma unidade e aluno em outra organização. Não existe segunda conta para segundo papel.
- **RN-ACE-03.** Quem tem um vínculo só vai direto para a sua área depois do login. Quem tem mais de um escolhe organização e área num modal logo após o login, e pode reabri-lo pelo menu sem novo login.
- **RN-ACE-04.** Não existe cadastro aberto para gestão nem portal. Toda conta nasce de um convite, do autocadastro aprovado (`20`) ou do cadastro da organização (`18`).
- **RN-ACE-05.** Convites em cascata: o Coordenador convida Administradores; o Administrador convida Professores da própria unidade; o convite do portal sai ao concluir a matrícula, para o aluno adulto, e na hora do vínculo, para o responsável (`09` e RN-RSP-06).
- **RN-ACE-06.** Aluno menor de idade não tem conta. O acesso é do responsável. Aos 18 anos, o sistema avisa o Administrador e o responsável, e a academia decide se convida o aluno.
- **RN-ACE-07.** Se o e-mail convidado já tem conta, o convite cria só o novo vínculo, e a pessoa aceita com a senha que já tem. Com as duas etapas ligadas (RN-ACE-17), a senha certa aceita o convite e o vínculo passa a valer, mas a entrada só acontece depois do código; quem não informa o código continua com o vínculo e entra depois pelo login. Se outra conta está aberta no navegador, a tela do convite avisa, antes do botão, que ao aceitar ele passa para a conta convidada. (Issue 1200.)
- **RN-ACE-27.** Em Pessoas › Professores, cada professor tem, por unidade, a chave "Também faz gestão nesta unidade". Só o Coordenador vê e muda; o Administrador vê o estado em leitura. Antes de ligar, a janela de confirmação diz o que o professor passa a poder fazer e, se for o caso, que ele terá de ativar a verificação em duas etapas (RN-ACE-24). Não muda o preço da assinatura (RN-ASS-20). Ligar cria o vínculo de Administrador daquela unidade para a mesma conta (convite, se a conta ainda não aceitou); desligar desativa esse vínculo e mantém o de Professor. O vínculo aparece também em Pessoas › Administradores (RF-ACE-06), e a pessoa troca entre Professor e Administrador pelo menu do avatar (RF-ACE-10). Ligar e desligar vão para a auditoria. (Decisão do dono de 28/11/2026.)
- **RN-ACE-28.** O convite do portal liga a conta ao cadastro do aluno adulto na hora em que é emitido, também quando a conta já existia (RN-ACE-07); o acesso continua dependendo do aceite. É por essa ligação, e não pelo e-mail, que o portal, o termo, a ficha e o prazo do ex-aluno (RN-INA-09) acham a conta. Depois do aceite, trocar o e-mail, na conta ou na ficha, não desfaz a ligação; antes do aceite, trocar o e-mail na ficha a desfaz, cancela o convite e encerra o vínculo pendente; a ficha passa a oferecer o convite para o endereço novo. Em cada organização, uma conta é de um aluno adulto só: se o e-mail já é da conta de outro aluno adulto, ou de um responsável com outro CPF, a matrícula é gravada sem convite e a gestão é avisada para trocar o e-mail, sem dizer de quem ele é. (Issue 1172.)
- **RN-ACE-29.** Acesso ao portal pela ficha. A gestão convida o aluno adulto sem acesso e tira o acesso do aluno adulto ou do responsável, pendente ou ativo, com auditoria. Tirar o acesso cancela o convite, encerra o vínculo com esta academia e vale na hora, também para a sessão aberta; o cadastro, as cobranças, o login e os vínculos em outras academias continuam, e as cobranças e os avisos por e-mail seguem indo para o endereço cadastrado até ele ser corrigido. A volta é por convite novo. O acesso encerrado pelo prazo do ex-aluno só volta com nova matrícula (RN-INA-09). São no máximo quatro convites por dia por pessoa na academia. Se o responsável também treina na academia com a mesma conta, tira-se o acesso desligando-o do aluno. (Issue 1178.)
- **RN-ACE-32.** O Administrador (Auxiliar) só **estorna**, **cancela cobrança** e **vê o faturamento** (Resumo do mês, relatórios financeiros e os totais recebidos do mês no Início) se o Coordenador (Dono) liberar. São três chaves, por Administrador, em Pessoas › Administradores, desligadas de início para convite novo; quem já tinha acesso antes desta regra continua com ele até o Dono mudar. Sem a chave, o botão não aparece e o servidor recusa. Registrar pagamento, ver cobranças e conferir comprovante continuam livres. Ligar e desligar vai para a auditoria. (Decisão do dono de 29/12/2026; as chaves por pessoa e o acesso mantido são decisão do agente.)

### Senha e login

- **RN-ACE-08.** Senha com 8 ou mais caracteres, pelo menos 1 número e 1 letra maiúscula, sem símbolo obrigatório. Senhas presentes em vazamentos conhecidos são recusadas ("Essa senha é muito conhecida. Escolha outra.").
- **RN-ACE-09.** A senha é guardada com hash Argon2. Ninguém, nem a plataforma, lê a senha. A academia não define nem redefine a senha de ninguém. O suporte pode fazer a senha deixar de valer (RN-ACE-18), nunca escolher nem ver a nova.
- **RN-ACE-10.** 5 senhas erradas seguidas travam aquele e-mail por 15 minutos. Há também limite por IP: 20 falhas em 15 minutos. Criar a senha nova pelo link (RN-ACE-14) zera os erros daquele e-mail, salvo se houve código de duas etapas errado nos últimos 15 minutos: aí a contagem continua. O 429 do login informa o horário em que a trava acaba (`retryAt`), igual para e-mail existente ou não. O mesmo vale para o pedido de link de nova senha (RN-ACE-11), sem o horário. O login e os formulários públicos usam desafio invisível (Turnstile), que só aparece se o acesso parecer de robô.
- **RN-ACE-11.** Login e recuperação de senha mostram sempre a mesma mensagem, sem revelar se o e-mail existe: "E-mail ou senha incorretos." e "Se esse e-mail tiver uma conta, você vai receber um link em instantes."
- **RN-ACE-12.** Conta que nunca foi ativada (só tem convite não aceito) ou desativada não entra; a mensagem é a mesma do erro de senha. Quem já tem conta ativa entra mesmo com convite de outra academia por aceitar.
- **RN-ACE-13.** Convite vale 7 dias e é de uso único. Reenviar cancela o anterior. Máximo de 3 reenvios por dia por pessoa, contando juntos os reenvios por e-mail e as cópias de link (RN-ACE-26).
- **RN-ACE-14.** Link de nova senha vale 1 hora, é de uso único, e um novo pedido cancela o anterior. Conta desativada não recebe link; conta nunca ativada, com convite pendente, recebe o convite de novo; conta ativa recebe o link mesmo sem ter senha ainda (RN-PNL-11, RN-CAD-03). A senha nova vale assim que é criada: o link é consumido, todas as sessões da conta caem e o e-mail de aviso sai (RN-ACE-20). Com as duas etapas ligadas, a entrada só acontece depois do código (RN-ACE-17).
- **RN-ACE-15.** Troca de e-mail só vale depois de confirmada pelo link enviado ao endereço novo (válido 24 horas). O endereço antigo recebe um aviso.
- **RN-ACE-16.** Quem abre um link interno sem sessão faz login e cai na tela pedida. Quem já tem sessão e abre o login vai para a sua área.

### Duas etapas

- **RN-ACE-17.** Verificação em duas etapas por app autenticador (TOTP). Obrigatória para Coordenador e equipe da plataforma, que configuram no primeiro acesso. Opcional para Administrador (salvo a RN-ACE-24), Professor, Aluno e Responsável. O login com duas etapas tem dois passos: a senha gera um bilhete de 5 minutos, que 5 erros de código invalidam; os erros contam na trava da RN-ACE-10. Um código TOTP não vale duas vezes no mesmo passo. Em conta com as duas etapas ligadas, nenhum caminho abre sessão sem esse segundo passo: vale no login, depois de criar a senha nova pelo link (RN-ACE-14) e ao aceitar convite (RN-ACE-07), com o mesmo bilhete e o mesmo limite de erros. A única dispensa é a do computador confiável (RN-ACE-31).
- **RN-ACE-18.** Ao ativar, a pessoa recebe 10 códigos de reserva de uso único. Sem o celular e sem códigos, abre chamado ou, enquanto não entra, escreve para o suporte da plataforma (RN-SUP-03); o suporte confirma a identidade (documento e dados da organização) e o Dono da plataforma desliga as duas etapas (RF-PNL-14). Desligar apaga o segredo e os códigos de reserva, encerra as sessões e faz a senha atual deixar de valer: a pessoa recebe um e-mail, cria a senha nova pelo link (RN-ACE-14) e, se for obrigada (RN-ACE-17, RN-ACE-24), configura de novo antes de entrar. O código por e-mail da RN-ACE-30 é uma forma de entrar no lugar da senha, para aluno e responsável; nunca substitui as duas etapas.
- **RN-ACE-24.** O Coordenador pode exigir duas etapas de todos os Administradores da organização, em Configurações › Dados e segurança › Duas etapas (desligado por padrão). Ligada, o Administrador sem duas etapas configura no próximo login, antes de entrar, como o Coordenador no primeiro acesso, e não pode desligá-la em Minha conta enquanto a exigência valer. Desligar a exigência não desliga as duas etapas de quem já usa. Ligar e desligar vai para a auditoria. (Decisão do dono de 19/11/2026.)

### Sessão

- **RN-ACE-19.** Sessão sem uso expira em 30 dias para contas que só têm vínculos de Aluno, Responsável ou Professor e em 12 horas para quem tem algum vínculo de gestão (Coordenador ou Administrador) ou do painel da plataforma. **A sessão de 30 dias continua valendo depois de fechar o navegador ou reiniciar o celular**; a de 12 horas termina ao fechar o navegador. (Decisão do dono de 29/12/2026; o Professor saiu da regra da gestão para poder usar o check-in no celular.) O prazo vem dos vínculos da conta, não da área aberta. Não existe "Manter conectado". Se a sessão vence com o sistema aberto, o login aparece por cima da tela, com o aviso e o e-mail da pessoa. Quem entra com a mesma conta volta à mesma tela, no mesmo vínculo, com o que tinha preenchido; o que não foi salvo só é enviado quando a pessoa salva de novo. Com outra conta ou outro vínculo, a tela é descartada. (Issue 1192.) Consulta que a tela faz sozinha (contador do sino, moldura do portal, espera do pagamento) não conta como uso; abrir tela, buscar, gravar e voltar à aba contam. (Issue 1198.)
- **RN-ACE-20.** Trocar a senha, desativar a conta ou remover o último vínculo de gestão encerra na hora todas as sessões em outros aparelhos. A pessoa recebe e-mail avisando da troca de senha.
- **RN-ACE-21.** Ações críticas pedem a senha de novo (e o código de duas etapas, se ligado), o que gera um token de uso único, válido por 5 minutos e preso à sessão e à ação: transferir coordenação, cancelar assinatura, exportação completa, desconectar o Mercado Pago, anonimizar aluno, desativar unidade, desligar as duas etapas de outra conta pelo painel (RF-PNL-14). Gerar códigos de reserva novos (RN-ACE-18) não é ação crítica: pede só a sessão.
- **RN-ACE-22.** Login em aparelho novo gera e-mail "Novo acesso à sua conta", com aparelho, cidade aproximada e hora. O primeiro acesso da conta não gera o e-mail; enquanto não houver localizador por IP, a cidade sai como "local não identificado". Cada aparelho gera o e-mail uma vez só: ele fica guardado na conta e os acessos seguintes dele não geram novo aviso, mesmo quando a sessão foi encerrada por outro aparelho (RN-ACE-23).
- **RN-ACE-23.** Uma sessão de gestão ativa por conta, Coordenador incluído. A área do Professor não é gestão e não entra nesta regra (Decisão do dono de 29/12/2026). O login na gestão em outro aparelho ou navegador encerra na hora a sessão de gestão anterior da mesma conta; quem estava nela vê "Sua sessão foi encerrada porque esta conta entrou em outro aparelho." e volta ao login. Sessões só do portal (Aluno, Responsável) não entram nessa regra e não são encerradas por ela. O encerramento vai para a auditoria. Regra decidida pelo dono em 19/11/2026 e mantida em 29/12/2026: é a proteção contra dividir um login, também entre o computador e o celular. A gestão funciona inteira no celular, sem nenhuma trava além desta.
- **RN-ACE-25.** Atividade recente: Minha conta › Segurança mostra os acessos dos últimos 30 dias à conta (até 20 linhas, do mais novo ao mais antigo), com data e hora, aparelho, local aproximado e resultado: "Entrou", "Senha errada", "Código de duas etapas errado", "Conta travada" e "Sessão encerrada por outro aparelho" (RN-ACE-23). Vem das tentativas de acesso e das sessões já gravadas; o IP não aparece inteiro. Uma linha que a pessoa não reconhece tem o atalho "Não fui eu", que leva a trocar a senha. (Decisão do dono de 19/11/2026.)
- **RN-ACE-26.** Copiar o link do convite do portal. Na ficha do aluno, o Coordenador e o Administrador (com a permissão de gerir alunos no alcance do aluno) podem copiar o link de um convite novo, para mandar por conta própria quando o e-mail cai no spam ou está errado. Vale para cada responsável e para o aluno adulto com acesso ainda pendente; com acesso já ativo não há link. Copiar gera um convite novo, cancela o anterior (inclusive o enviado por e-mail), vale 7 dias e é de uso único. O link aparece uma única vez, na resposta da ação: não é guardado (só o hash), não vai para log, auditoria nem listagem, e nada é enviado por e-mail. Cada cópia conta no limite de 3 reenvios por dia por pessoa (RN-ACE-13); a auditoria grava como reenvio, com o canal (cópia ou e-mail). (Issue 730.)
- **RN-ACE-30.** **Entrar com código por e-mail.** Na tela de login, quem é só aluno ou responsável pode pedir "Entrar com um código" em vez da senha: chega um código de 6 números, que vale 10 minutos, serve uma vez, é cancelado quando se pede outro e depois de 5 erros (que contam na trava da RN-ACE-10). A resposta da tela é a mesma para qualquer e-mail (RN-ACE-11). Conta com vínculo de gestão, de Professor ou da plataforma não recebe código, e recebe um e-mail dizendo para entrar com a senha. Com as duas etapas ligadas, o código do autenticador continua sendo pedido depois. Guardado só como hash. (Decisão do dono de 29/12/2026.) (Prazos e limites: decisão do agente.)
- **RN-ACE-31.** **"Confiar neste computador por 7 dias".** Caixa desmarcada na tela do código das duas etapas. Marcada, os próximos logins daquela conta naquele navegador pedem só e-mail e senha por 7 dias. **A senha é sempre pedida**, as ações críticas continuam pedindo senha e código (RN-ACE-21), e a sessão única de gestão não muda (RN-ACE-23). A equipe da plataforma não tem essa opção. A confiança acaba ao trocar a senha, trocar ou desligar as duas etapas, encerrar as sessões ou tocar em "Deixar de confiar", em Minha conta › Segurança, que lista os computadores confiáveis. O texto ao lado diz "Não marque em computador de uso comum". O navegador guarda um código aleatório próprio, e o servidor só o hash; ligar e usar vai para a auditoria. (Decisão do dono de 29/12/2026: 7 dias, e não 30, porque o computador da recepção costuma ser dividido.)

## Requisitos

- **RF-ACE-01.** Login: e-mail, senha com "Mostrar"/"Ocultar", "Entrar", "Esqueci minha senha". Antes do login aparece o suporte da plataforma; depois, o contato da unidade. O suporte vem da configuração do ambiente. A tela do código das duas etapas explica que ele está no **aplicativo autenticador** (não vem por e-mail) e muda a cada 30 segundos, que a pessoa tem 5 minutos para terminar o login, e diz o que fazer quando a pessoa não tem o celular nem os códigos de reserva (RN-ACE-18).
- **RF-ACE-02.** Criar senha pelo convite: nome e e-mail já preenchidos, validade do convite, exigências da senha marcadas enquanto digita, "Criar senha e entrar" só habilitado com a senha válida e igual nos dois campos. Quem já tem conta informa só a senha atual e, com as duas etapas ligadas, o código em seguida (RN-ACE-17). Convite vencido, usado ou cancelado explica e orienta pedir outro.
- **RF-ACE-03.** Recuperação de senha (RN-ACE-11, RN-ACE-14) e tela de nova senha com as mesmas exigências. A resposta ao pedido é a mesma para qualquer e-mail. A validade do link só aparece ao enviar a nova senha. Depois de criar, a pessoa entra direto; com as duas etapas ligadas, depois do código (RN-ACE-17).
- **RF-ACE-04.** Minha conta (gestão e portal), em abas com conteúdo, não um cartão por aba (alterado em 19/11/2026):
  - **Perfil:** foto (JPG, PNG ou WebP, cortada em quadrado, 512 px; aparece no avatar do topo no lugar das iniciais), nome e telefone da conta, que valem em todas as organizações da conta. Abaixo, **Meus vínculos**: cada organização com o papel, as unidades (Administrador e Professor), os alunos ligados (Responsável) e a data de início, e o atalho para trocar de organização ou área (RF-ACE-05). Os vínculos só são mostrados: a pessoa não encerra o próprio vínculo por aqui. No portal, o Perfil mostra só Meus vínculos; os dados pessoais do aluno ficam na aba **Meus dados** de Minha conta, que junta o que era "Minhas informações" (RF-POR-07; Decisão do dono de 10/12/2026).
  - **Segurança:** e-mail e senha, com "Trocar e-mail" e "Trocar senha" e a data da última troca de senha (a troca de e-mail exige senha e código; senha atual errada conta na trava da RN-ACE-10); duas etapas: situação, "Ativar", "Trocar de aparelho" (configura um app novo, com senha e código atual, e invalida o anterior), quantos códigos de reserva restam ("7 de 10"), "Ver códigos de reserva novos" (gerados ao abrir, só com a sessão: sem senha nem código) e "Desligar" só quando o perfil permite (RN-ACE-17 e RN-ACE-24); sessões ativas com "Encerrar" e "Encerrar todas as outras" (a sessão atual não se encerra pela lista); e **Atividade recente** (RN-ACE-25).
  - **Notificações:** o sino da gestão e os e-mails que a pessoa pode ligar e desligar, mais a linha "Sempre enviamos: avisos de segurança da conta e da assinatura", que não se desliga.
  - **Privacidade:** "Baixar meus dados" para qualquer conta (RF-LGP-01) e, no portal, "Excluir minha conta" (RF-LGP-02).
  - Quem tem vínculo de Professor tem também a aba **Perfil de professor** (RF-PRO-05).
  - A equipe da plataforma, sem vínculo com academia, tem só a aba **Segurança**. (Issue 1200.)
- **RF-ACE-05.** Modal de escolha de organização e área (RN-ACE-03). A área vem do papel do vínculo: gestão para Coordenador e Administrador; portal para Aluno, Responsável e Professor, que usa a moldura do portal com abas próprias (Início, Agenda e Avisos) e não tem painel de gestão. O Professor não envia comunicado: não há aba de envio nem permissão de enviar comunicado, e o painel da aula não tem "Avisar turma"; a aula cancelada continua avisando sozinha por e-mail (RN-AGE-11). Endereço da gestão aberto pelo Professor leva ao Início dele. (Alterado em 28/11/2026 e, sem a aba de envio de comunicado e sem a permissão, em 09/12/2026, decisão do dono, decisão 51.) Depois do login com mais de um vínculo o modal é obrigatório; reaberto pelo menu, pode ser fechado.
- **RF-ACE-06.** Pessoas › Administradores (só o Coordenador): lista dos Administradores com nome, unidades, último acesso, situação e o que está liberado (RN-ACE-32); convidar, reenviar convite, alterar unidades e o que está liberado, e desativar. Nada disso muda o preço da assinatura (RN-ASS-20). "Desativar" encerra o vínculo, não a conta. Substitui a antiga tela Configurações › Usuários (alteração de 19/11/2026): o acesso dos Professores passa a ser gerido só em Pessoas › Professores (RF-PRO-02), e o atalho para a tabela de permissões fica na aba Permissões do Professor da unidade (RF-ORG-04).
- **RF-ACE-07.** Atualizar o último acesso da conta a cada login. O último acesso do vínculo é atualizado ao entrar por ele, ao trocar para ele e durante o uso da sessão, no máximo a cada 15 minutos. (Issue 1191.)
- **RF-ACE-10.** Menu do avatar, o mesmo na gestão e no portal (no celular, o mesmo conteúdo dentro do menu): Minha conta, Trocar academia ou área (RF-ACE-05), Tema, Ajuda e Novidades (só quando existirem, RNF-57) e Sair. Nenhuma função aparece em dois lugares da mesma moldura: o rodapé do menu lateral fica só com o botão de recolher, e o portal não tem sino no topo (RN-NOT-06 a RN-NOT-08, `13`) nem rodapé. (Decisão do dono de 28/11/2026.)
- **RF-ACE-08.** Tela "Esta área não está disponível para o seu perfil", com atalhos para o Início, quando alguém abre um endereço fora do seu alcance. A tela aparece no mesmo endereço, sem redirecionar, e não diz qual área ou recurso foi negado.
- **RF-ACE-09.** Tabela de permissões (consulta, sem edição de perfis), aberta pela seção Permissões do Professor da aba Regras da unidade: as linhas agrupadas por área (Alunos, Financeiro, Operação, Comunicação, Pessoas, Configurações), e no lugar dos símbolos, selos com texto: "Tudo", "Só consulta", "Nas suas unidades", "Nas turmas dele" e "Não acessa". As linhas do Professor que dependem de uma chave mostram o estado da chave na unidade aberta ("Ligada nesta unidade" ou "Desligada nesta unidade"), com o link para a aba Permissões do Professor. (Decisão do dono de 19/11/2026.)

## Permissões

`●` pode · `○` só consulta · `—` não acessa · `U` só nas suas unidades · `T` só nas suas turmas · `*` depende da permissão da unidade

| Área / ação | Coordenador | Administrador | Professor |
| --- | --- | --- | --- |
| Início da unidade | ● | U | T |
| "Todas as unidades" (consolidado) | ○ | — | — |
| Alunos: lista simples (nome e ativo ou bloqueado na modalidade) | ● | U | T (sempre, sem chave) |
| Alunos: abrir a ficha | ● | U | T* (ver ficha do aluno; sem valores, plano, benefício, CPF, endereço nem situação financeira) |
| Alunos: contatos e emergência | ● | U | T* (ver contatos) |
| Alunos: cadastrar, editar, matricular, encerrar | ● | U | — |
| Benefícios | ● | U | — |
| Planos e resumo de benefícios (unidade fora do alcance: vazio, não erro) | ● | U | — |
| Cobranças e pagamentos | ● | U | — |
| Estorno | ● | U (se liberado) | — |
| Cancelar cobrança | ● | U (se liberado) | — |
| Renegociação | ● | U | — |
| Faturamento (Resumo do mês, relatórios financeiros e recebido no mês) | ● | U (se liberado) | — |
| Turmas: ver lista e painel, criar, editar e desativar | ● | U | — |
| Agenda: ver | ● | U | T |
| Agenda: editar e cancelar aula | ● | U | T* |
| Eventos da agenda (criar, editar e cancelar, inclusive Recesso; no tipo Aula, o Professor segue a RN-AGE-07) | ● (Recesso em várias unidades de uma vez) | U | — |
| Graduação: registrar | ● | U | — (consulta T) |
| Comunicados (enviar) | ● (todas as unidades) | U | — |
| Aulas experimentais | ● | U | T* (ver) |
| Professores | ● | U | — |
| Administradores (Pessoas › Administradores) | ● | — | — |
| Configurações da unidade | ● | U | — |
| Configurações da organização | ● | ○ | — |
| Unidades | ● | — | — |
| Assinatura e faturas | ● | faixa de aviso | — |
| Auditoria | ● | U | — |
| Relatórios | ● (consolidado) | U | o próprio resumo |
| Exportar listas | ● | U | — |
| Exportação completa | ● | — | — |
| Importar | ● | U | — |
| Liberar acesso de suporte | ● | — | — |
| Exigir duas etapas dos Administradores | ● | — | — |

`(se liberado)`: o Administrador só faz se o Coordenador liberar no vínculo dele (RN-ACE-32). Sem a liberação o botão não aparece e o servidor recusa. (Issue 1287.)

**Linhas que entram com a issue de cada mudança** (decisão do dono de 29/12/2026; a tabela acima é conferida com o código por teste, então só muda junto com ele): **Estorno e cancelar cobrança**, com o Administrador só se liberado, e **Renegociação** em linha própria; **Faturamento** (Resumo do mês, relatórios financeiros e recebido no mês), com o Administrador só se liberado (RN-ACE-32); **Check-in**, com o Professor nas turmas dele (`24`); **Funções**, que só o Coordenador muda e o Administrador consulta (RN-ORG-18).

Contas de recebimento e a conta de cada unidade (RN-PAG-01 e 01a, em Configurações › Organização › Recebimento): só o Coordenador; o Administrador vê apenas a situação da conta, em texto, nas unidades dele.

Professor na moldura do portal: o vínculo de Professor entra pela moldura do portal (`14`), com as abas Início, Agenda (as aulas dele, com a lista simples de alunos; a ficha abre conforme a permissão "ver ficha do aluno"), Avisos (comunicados para a equipe e notificações das turmas dele, numa única porta, sem sino). As permissões no servidor não mudam, e o Professor continua sem alcançar as rotas da gestão. (Decisão do dono de 28/11/2026; sem a aba Enviar comunicado desde 09/12/2026.)

Permissões do Professor por unidade, ligadas ou desligadas pelo Administrador da unidade: **editar e cancelar aulas**, **ver contatos** e **ver aulas experimentais** (as três ligadas por padrão) e **ver ficha do aluno** (desligada por padrão). A permissão de enviar comunicado saiu em 09/12/2026 (decisão 51). Ligada, o Professor abre a ficha dos alunos das suas turmas; desligada, não abre a ficha, mas continua vendo os alunos da turma ou da aula como lista simples, e isso não depende de chave. Contatos e emergência continuam sendo a chave própria "ver contatos", também na ficha.

O Professor nunca vê valores em reais, plano, benefício, CPF, endereço nem situação financeira, nem na ficha. Na lista simples vê o nome e se o aluno está ativo ou bloqueado na modalidade (nas telas do Início, também foto e faixa, RF-INI-03). A lista simples aparece dentro da turma e da aula. Ele não tem lista nem painel de turma (ver `06`): vê os alunos pela agenda, pela aula e pelo Início.

## Pronto quando

- Um usuário de Professor não encontra nenhum valor em reais em nenhuma tela, busca ou resposta da API.
- Com "ver ficha do aluno" desligada na unidade, o Professor não abre a ficha (a API recusa) e continua vendo a lista simples dos alunos das suas turmas.
- Tentar abrir uma rota fora do perfil pelo endereço ou pela API é recusado no servidor.
- Coordenador sem duas etapas não passa do primeiro acesso sem configurar.
- Trocar a senha derruba as outras sessões no mesmo minuto (teste ponta a ponta).
- Entrar na gestão num segundo aparelho encerra a sessão de gestão do primeiro, e uma sessão do portal da mesma conta continua aberta.
- A mensagem de erro do login é idêntica para e-mail inexistente e senha errada.
- Criar a senha nova pelo link ou aceitar convite, em conta com as duas etapas ligadas, só abre a sessão depois do código; a senha nova e o vínculo valem mesmo sem ele.
