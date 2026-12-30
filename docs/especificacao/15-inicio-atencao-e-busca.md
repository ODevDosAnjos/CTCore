# 15 · Inícios, Precisa de atenção, busca e ajuda

Entrega 1 · Fase 15 · Depende de: 01 a 14 · Código: INI, BUS, AJU

## Objetivo

Cada perfil começa o dia vendo o que pede ação, e chega a qualquer coisa digitando poucas letras.

## Regras

- **RN-INI-01.** O Início não tem dados próprios. Ele lê os outros módulos, e cada item leva à tela que resolve.
- **RN-INI-02.** Só entra no Início o que pode virar ação. Gráficos ficam em Relatórios.
- **RN-INI-03.** Item resolvido sai da lista na hora.

### Precisa de atenção (Administrador, por unidade; Coordenador, por unidade e somado)

| Grupo | Itens |
| --- | --- |
| Dinheiro | Cobranças em atraso; vencimentos de hoje; comprovantes em conferência; bloqueios nos próximos 5 dias (academia que bloqueia por atraso) ou alunos com 2 mensalidades sem pagar (academia que não bloqueia, RN-INA-12); pagamentos em duplicidade; pagamentos recebidos sem baixa na cobrança (os dois últimos entram na Sprint 11.6, #922, antes dos itens de atraso e bloqueio da Sprint 12; Decisão do dono de 11/12/2026) |
| Pedidos | Pedidos de encerramento (com prazo de 7 dias); pedidos do portal; pedidos de exclusão de dados (prazo de 15 dias) |
| Cadastro | Termos pendentes; cadastros incompletos; convites não aceitos; alunos que fizeram 18 anos; e-mails com problema; autocadastros aguardando aprovação |
| Operação | Aulas experimentais de hoje; **quem fez aula experimental há 7 dias ou mais e não se matriculou** (RN-AEX-13); **pessoas sem cadastro marcadas no check-in** (RN-CHK-04); pedidos novos pelo link; turmas sem professor ativo; Mercado Pago desconectado |

Ainda não feito: convites não aceitos, alunos que fizeram 18 anos e Mercado Pago desconectado não entram no bloco. Convite não aceito e conta desconectada avisam pelo sino. Os itens de aula experimental e autocadastro entram com as telas deles.

## Requisitos

- **RF-INI-01.** **Início do Coordenador** (tela na #923, modelo `ModeloInicioCoordenador`): resumo curto, sem poluição visual: dinheiro do mês (recebido, com a comparação com o mês anterior até o mesmo dia; em atraso, com a parte do previsto), alunos ativos (com entradas e saídas do mês), a linha **"Vence nos próximos 30 dias"** (valor e quantidade de mensalidades, já nascidas ou por nascer, que leva à tela Próximas mensalidades, RF-COB-03; Decisão do dono de 29/12/2026, no lugar de "Previsto para o dia 1º"), "Por unidade" (alunos ativos, recebido no mês, em atraso e pendências, com atalho), contas a pagar da semana (`23`) e "Precisa de atenção" (cada item com a unidade e a ação direta), além da situação da assinatura. Checklist "Primeiros passos" até tudo feito. (Alterado em 10/12/2026; o que a issue de tela não diz não é regra aqui.) Na issue 923 (decisão do agente, 24/12/2026): "Precisa de atenção" vem no topo; "até o mesmo dia" é do dia 1º do mês anterior até a mesma data menos um mês; o percentual do atraso é sobre o previsto do mês corrente; entradas e saídas comparam quem estava ativo no início do mês com quem está agora; entram no "Precisa de atenção" só os grupos com lista filtrada (atraso, vencem hoje, comprovantes, bloqueios nos próximos 5 dias, pedidos do portal, termos pendentes, cadastros incompletos, e-mails com problema, casos de pagamento e turmas sem professor ativo); contas a pagar da semana fica para quando houver o cartão (ver decisão 82 do canvas).
- **RF-INI-02.** **Início do Administrador** (tela na #924, modelo `ModeloInicioAdministrador`): visão pequena e nada poluída, com **aulas de hoje** (as aulas do dia com professor e situação, e "Abrir Agenda"; sem "Avisar turma", RN-AGE-05), **recebido hoje** (valor e quantidade de pagamentos), **vencem hoje** (valor e quantidade de mensalidades), **"Precisa de atenção"** (cada item com ação direta) e os **aniversariantes do dia numa linha**. Sem os números "alunos ativos", "recebido no mês", "em atraso" e "experimentais da semana". Checklist "Primeiros passos" da unidade, se houver. (Alterado em 10/12/2026, decisão 67.) Na issue 924 (decisão do agente, 24/12/2026): "Precisa de atenção" vem no topo, sem repetir "vencimentos de hoje", que é o cartão "Vencem hoje" (só mensalidades em aberto); traz só os grupos com lista filtrada (atraso, comprovantes, bloqueios nos próximos 5 dias, pedidos do portal, termos pendentes, cadastros incompletos, e-mails com problema, casos de pagamento e turmas sem professor ativo), sem os pedidos de exclusão de dados, que são do Coordenador; o quadro e o cartão "Aulas hoje" somem sem aula no dia; a linha de aniversário traz todas as unidades do Administrador, mesmo com uma escolhida (ver decisão 83 do canvas).
- **RF-INI-03.** **Início do Professor**: primeiro a próxima aula dele (a primeira não cancelada e ainda não terminada, de hoje ou futura), com a lista simples de alunos da turma (nome, foto, faixa, aviso se bloqueado; abrir a ficha depende de "ver ficha do aluno"; aula que o Professor não pode abrir, como a substituição fora do dia, vem sem a lista, só com a quantidade de alunos, RN-PRO-06), depois as demais aulas dos próximos 7 dias (Decisão da issue 955); selo quando ele é substituto, experimentais do dia (com a permissão), aniversariantes do dia numa linha, só quando houver, e os itens do "Precisa de atenção" que são dele.
- **RF-BUS-01.** Busca global no topo da gestão, (entregue na issue 125; Decisão do dono de 10/12/2026, decisão 68) (Ctrl+K ou toque no ícone): acha aluno, responsável, professor, turma e cobrança por nome, CPF, e-mail ou telefone (CPF e telefone só quando o termo tem apenas números e pontuação, com 3 dígitos ou mais, como em RF-ALU-01), ignorando acento e maiúscula; e também telas e ações por nome e palavras relacionadas ("faixa" acha Graduações). Respeita unidade e perfil. Escolher uma pessoa abre a ficha dela. Apresentação (Decisão do dono de 28/11/2026): o campo fica na barra de cima, mais largo e centralizado, (Coordenador e Administrador; no celular, só o ícone, e a janela abre em tela cheia); os resultados vêm agrupados por tipo (Pessoas, Turmas, Mensalidades, Telas e ações), até 5 por grupo, com "Ver todos", que abre a lista filtrada; cada pessoa aparece com foto, nome e uma segunda linha que separa homônimos (unidade, idade e papel), e o CPF nunca aparece inteiro; telas e ações são achadas por nome e sinônimos ("editar aluno"; "faixa" acha Graduações), respeitando perfil e permissões; a navegação é por teclado (setas, Enter e Esc) e a unidade escolhida no menu lateral vem primeiro (RNF-58).
- **RF-BUS-02.** (Entregue na issue 126.) Com o campo vazio (ou com 1 letra), mostra as telas mais usadas e as ações rápidas, na mesma janela e com a mesma apresentação da RF-BUS-01 (grupos e teclado). Só aparece junto com a busca. (Decisão do dono de 28/11/2026.) Telas mais usadas: lista fixa por perfil (Cobranças, Alunos, Agenda, Graduações), sem ranking por uso; ações rápidas: Nova matrícula, Novo comunicado, Nova turma e Novo professor, as que têm tela (RNF-57). Só o que o perfil acessa.
- **RF-AJU-01.** Central de ajuda: artigos curtos com prints, escritos pela equipe, por tela. Cada perfil vê só os artigos das áreas que acessa.
- **RF-AJU-02.** Ícone "?" nas telas mais complexas, abrindo o artigo certo.
- **RF-AJU-03.** Tour guiado no primeiro acesso de cada perfil, que pode ser pulado e revisto pela Ajuda.
- **RF-AJU-04.** "Novidades", aberta pelo menu do avatar na gestão (RF-ACE-10), com três abas (Decisão do dono de 28/11/2026, no lugar da página única de notas de versão):
  - **Novidades:** notas de versão, das mais recentes para as mais antigas, com data e área do sistema; um ponto no avatar quando há novidade ainda não vista pela pessoa, que some depois de abrir Novidades.
  - **Em breve:** o que está previsto, sem data (só "Previsto"); quando sai, o item passa para Novidades. É o único lugar do sistema onde "Em breve" aparece (RNF-57).
  - **Sugestões:** RF-AJU-06 (só Coordenador e Administrador).
  O conteúdo de Novidades e de Em breve é publicado pela equipe no Painel da plataforma.
- **RF-AJU-05.** A equipe da organização (Coordenador, Administrador e Professor) abre "Falar com o suporte" (chamado, ver `17`) pelo menu da conta, em qualquer tela. O botão "Ajuda", quando a Central existir, abre também o mesmo chamado. (Issue 134.)
- **RF-AJU-06.** Sugestões da gestão, na aba Sugestões de Novidades (RF-AJU-04). Só Coordenador e Administrador; Professor, Aluno e Responsável não veem. Formulário com a área do sistema (lista dos grupos do menu) e o texto (10 a 1000 caracteres). A sugestão é guardada na plataforma, com a organização e a conta (fora do isolamento da organização, como as tabelas da plataforma), e enviada por e-mail ao endereço da plataforma pela porta de e-mail. A pessoa vê as próprias sugestões com a situação: Recebida, Em análise, Planejada, Feita ou Não vai entrar. A situação é mudada pela equipe da plataforma no painel (RF-PNL-13, `17`), sem script. Limite de 10 sugestões por conta por dia. (Decisão do dono de 28/11/2026.)

## Pronto quando

- Cada item do "Precisa de atenção" leva à tela certa, e os números batem com os módulos.
- O Professor não encontra telas financeiras na busca.
- A busca acha "João" digitando "joao".
