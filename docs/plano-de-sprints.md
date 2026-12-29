# Plano de sprints

> **Desde 11/12/2026 o trabalho não é mais dividido em sprints** (decisão do dono). A ordem é a fila de issues com a etiqueta `liberada`, com as dependências no "bloqueada por" do GitHub, e os marcos servem só para acompanhar (`1.0`, Atualizações e Dívida técnica); as regras estão no `AGENTS.md`, seções "Backlog", "Quando o loop para" e "Trabalho em paralelo". A tabela de sprints abaixo e "Como o plano está no GitHub" ficam como histórico. Continuam valendo as travas de ordem (registradas como "bloqueada por" quando ainda importam), a qualidade e a definição de pronto.

Parte geral do documento "ctcore · Documento da aplicação e plano de sprints · v1.2" (o PDF completo está em `docs/historico/ctcore-especificacao-1.2.pdf`). A regra de cada código está em `docs/especificacao/`; o que fazer em cada item está na issue dele no GitHub.

## Como o plano está no GitHub

- Cada sprint é um marco (milestone) `Sprint NN · Nome`. A ordem de trabalho é: marco, depois número da issue.
- Cada RF da especificação é uma issue (`RF-XXX-NN · título`). As partes de uma sprint que não são RF (fundação, serviços do servidor, conexões reais, piloto) são issues de base técnica.
- Os 520 códigos (RN, RF, RNF) estão todos nas issues, cada um em uma só, com o texto completo.
- Etiquetas: área (`back-end`, `front-end`, `infra`, `operação`), entrega e `depende de você` (precisa de conta, contratação ou ação do dono; fica nas Sprints 22 a 25).

## Ordem: oito travas

| Antes | Depois | Por quê |
| --- | --- | --- |
| Isolamento e auditoria (01) | Tudo | Mudar o isolamento depois exige mexer em todas as tabelas e rotas; toda escrita grava auditoria desde o primeiro dia |
| Contas e permissões (02, 03) | Toda tela | Cada rota nasce com verificação de perfil e teste de isolamento |
| Modalidades, turmas, planos e alunos (04 a 06) | Matrícula (07) | A matrícula liga aluno, modalidade, turma e plano |
| Matrícula (07) | Cobranças (08) | A mensalidade nasce da modalidade da matrícula; a primeira cobrança fecha o fluxo de matrícula |
| Comunicação e portal (09, 10) | Pagamentos online (11) | O pagamento online acontece no portal, e os recibos e avisos saem pelo serviço de e-mail |
| Pagamentos (11) | Inativação (12) | Bloquear só é justo quando o aluno já consegue pagar sozinho e a baixa é automática |
| Produto completo (00 a 21) | Conexões reais (22, 23) | Cada conexão real só troca o simulado por trás de uma porta que já existe e já tem teste |
| Conexões reais (22, 23) | Piloto (24) | A piloto entra com todas as funcionalidades e conexões funcionando de verdade |

Nenhuma sprint usa algo que uma sprint posterior constrói. Quando uma tela precisa de um módulo que vem depois, a sprint deixa o ponto de encaixe (descrito no marco) e a sprint seguinte o liga.

## Sprints

| Marco | Objetivo | Issues |
| --- | --- | --- |
| Sprint 00 · Fundação | Deixar o projeto pronto para receber funcionalidades: repositórios, esteira de testes, ambientes, contrato da API, base visual e dados fictícios. | 12 |
| Sprint 01 · Organização, unidades, isolamento e auditoria | Criar a base multi-cliente: organizações isoladas entre si no código e no banco, unidades, onde ficam as configurações, e o serviço de auditoria que todo módulo vai usar. | 5 |
| Sprint 02 · Contas, login, convites e sessões | Uma conta por pessoa, um login único para gestão e portal, convites, recuperação de senha e sessões seguras. | 8 |
| Sprint 03 · Duas etapas, usuários, permissões e configurações | Fechar a segurança da conta, montar a tabela de permissões dos três perfis da gestão e as telas de configuração da organização e das unidades. | 12 |
| Sprint 04 · Modalidades, faixas etárias, graduação e professores | Ter o catálogo de modalidades ativado pela organização, o sistema de graduação configurável, as faixas etárias e o cadastro de professores. | 8 |
| Sprint 05 · Turmas e agenda | Organizar as turmas da unidade e as aulas que nascem delas, com edição, cancelamento, aula avulsa, substituição e dias sem aula. | 8 |
| Sprint 06 · Planos, alunos e responsáveis | Cadastrar quanto custa cada modalidade em cada unidade e as pessoas: alunos e responsáveis, com a ficha completa. | 9 |
| Sprint 07 · Matrícula e benefícios | Transformar uma pessoa em aluno: modalidades, turma, plano, benefício, vencimento, graduação de origem e termo, mais as mudanças e a saída. | 8 |
| Sprint 08 · Cobranças | Gerar, acompanhar e receber no balcão tudo o que os alunos devem, com recibo, e fechar o fluxo de matrícula com a primeira cobrança. | 7 |
| Sprint 09 · Comunicação, lembretes e notificações | Avisar alunos e equipe do que importa: comunicados, e-mails automáticos, lembretes de cobrança e notificações da gestão. | 7 |
| Sprint 10 · Portal do aluno | Dar ao aluno e ao responsável, no celular, o termo, as cobranças, as aulas, os avisos, a faixa e a carteirinha, e os pedidos à academia. | 11 |
| Sprint 10.5 · Identidade visual | Deixar o sistema com o visual do canvas de Design: tokens, fontes e tema escuro, componentes base, moldura da gestão e do portal, teste visual e as telas das Sprints 00 a 10 refeitas no padrão. Só aparência: nenhuma regra muda. | 10 |
| Sprint 11 · Pagamentos online | Receber online pelo portal, com baixa automática, conciliação, estorno e o comportamento certo quando o provedor cai, tudo contra o simulador de pagamento. O Mercado Pago real entra na Sprint 23. | 9 |
| Sprint 11.5 · Moldura e modelos | Deixar o padrão visível em todas as telas: seletor de unidade no menu, menu novo, modelos de Lista, Ficha, Formulário, Gaveta e Janela, movimento, cache no navegador, staging confiável, nada técnico ou do futuro na tela e o WhatsApp fora do código. Para no fim para o dono revisar os modelos no staging. | 11 |
| Sprint 11.6 · Telas | Passar as telas de Pessoas, portal, Operação, Financeiro e Configurações para os modelos, com as simplificações do retorno de uso, tirar as taxas por meio de pagamento e avisar a gestão de pagamento em duplicidade ou sem baixa. | 24 |
| Sprint 12 · Inativação, reativação e graduações | Tirar da operação quem não paga e devolver na hora quando paga, e registrar as graduações com aviso ao aluno. | 7 |
| Sprint 13 · Inícios, busca, auditoria e LGPD | Fazer cada perfil começar o dia pelo que pede ação, com busca global e as telas de auditoria e LGPD. | 15 |
| Sprint 14 · Assinatura da plataforma | Cobrar cada organização todo mês pela base mais as vagas de Administrador (pico do ciclo), com descontos, as situações de atraso e o somente leitura. | 6 |
| Sprint 15 · Painel da plataforma e suporte | Dar à equipe da plataforma a área para acompanhar e administrar as organizações e atender o suporte. | 13 |
| Sprint 16 · Cadastro da organização e boas-vindas | Permitir que uma organização se cadastre, pague, configure e comece a usar sem ajuda da equipe. | 5 |
| Sprint 17 · Importação e exportação | Trazer uma academia que já existe em planilha em uma tarde e deixar a organização levar os próprios dados quando quiser. | 4 |
| Sprint 18 · Aula experimental e autocadastro | Trazer gente nova para a unidade por links públicos e QR code, sempre com a unidade decidindo. | 8 |
| Sprint 19 · Relatórios | Mostrar o andamento da unidade e da organização ao longo do tempo, com números que batem com a operação. | 5 |
| Sprint 20 · Site, diretório e demonstração | Vender a plataforma, deixar o dono de academia experimentar sem cadastro e ajudar alunos a encontrar academias parceiras. | 3 |
| Sprint 21 · App instalável e central de ajuda | Fechar o produto: portal como app no celular, uso sem internet, central de ajuda, tour e Novidades. | 5 |
| Sprint 22 · Conexões reais: e-mail, SMS, push, desafio invisível, mapa e métricas | Trocar as versões simuladas pelas reais em tudo, menos o pagamento, sem mudar nenhuma regra: só adaptadores novos atrás das portas da Sprint 00. | 9 |
| Sprint 23 · Conexão real com o Mercado Pago | Ligar o pagamento online de verdade: cada unidade conecta a própria conta, e a plataforma recebe as faturas da assinatura pela conta dela. | 4 |
| Sprint 24 · Entrada da academia piloto | Colocar a academia piloto para operar e cobrar de verdade, com todas as funcionalidades e conexões ligadas, e acompanhar o primeiro ciclo de cobrança. | 3 |
| Sprint 25 · Lançamento | Abrir o cadastro ao público depois de a piloto rodar um ciclo completo, com tudo o que fica fora do código resolvido. | 2 |

Entregas: 1 · Produto (Sprints 00 a 21, conexões simuladas) · 2 · Conexões (22 e 23) · 3 · Piloto e lançamento (24 e 25).

## Qualidade e definição de pronto

Teste é parte do item, não uma etapa depois dele: um item só entra em `dev` com os testes que a sua issue pede, e só vai para `main` com a suíte ponta a ponta inteira verde.

### Testes obrigatórios

| Código | Teste | Ferramenta |
| --- | --- | --- |
| RNF-29 | Unitário para toda regra de negócio | JUnit |
| RNF-30 | Integração com PostgreSQL real, incluindo migrações e row-level security | Testcontainers |
| RNF-31 | Isolamento: para cada rota, a organização A não lê nem altera a B, e cada perfil só alcança o que deve | JUnit + Testcontainers |
| RNF-32 | Contrato da API contra o OpenAPI | Validador de contrato |
| RNF-33 | Componentes e telas: carregando, vazio, erro e permissões por perfil | Vitest, Testing Library, MSW |
| RNF-34 | Acessibilidade automática em todas as telas, nos dois temas | axe |
| RNF-35 | Dependências com falha conhecida e segredos no código, a cada PR | Varredura no CI |
| RNF-36 | Fluxos críticos a cada PR; suíte completa antes de `dev` → `main` | Playwright |
| RNF-37 | Cobertura mínima de 80%; 100% das regras de cobrança, pagamentos, assinatura, inativação e isolamento | Relatório de cobertura no CI |
| RNF-38 | Desempenho contra RNF-01 antes de cada ida para `main` que mexa em consultas | Script da organização de referência |

### Fluxo de cada item

1. Reler a issue e as regras citadas.
2. Modelar os dados e escrever a migração Flyway.
3. Escrever as regras no servidor, com os testes unitários e de integração.
4. Publicar a rota no OpenAPI, com verificação de perfil e teste de isolamento.
5. Atualizar os handlers MSW.
6. Construir as telas com os quatro estados.
7. Testes de tela, acessibilidade e, se for fluxo crítico, ponta a ponta.
8. Conferir o "Pronto quando" da issue e abrir o PR.

### Pronto quando (vale para todo item)

- Todas as regras citadas têm teste, e a cobertura do PR não caiu abaixo do mínimo.
- Toda rota nova tem teste de isolamento entre organizações e entre perfis.
- O OpenAPI e os handlers MSW batem com a implementação.
- Toda ação que altera dado grava na auditoria.
- As telas têm os quatro estados, funcionam a partir de 360 px e passam no axe nos dois temas.
- Textos nos arquivos de tradução, nunca escritos no código.
- Item que cria ou muda tela ou rota segue o padrão de rotas e telas (`docs/design/README.md`, RNF-56): os testes `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e um e2e da tela abrindo dentro da moldura, registrado no arquivo do item.
- Recurso novo nasce desligado por organização, quando a issue diz que é um recurso liberado aos poucos.
- Notas de versão atualizadas quando a mudança é visível para as academias (não há arquivo no repositório: a equipe da plataforma as publica no Painel).

### Fluxos críticos de ponta a ponta

Cada fluxo entra na suíte na issue que o completa e roda em todo PR dali em diante.

| Fluxo | Sprint |
| --- | --- |
| Convite e criação de senha | 02 |
| Troca de senha encerrando as outras sessões | 03 |
| Login com duas etapas | 03 |
| Matrícula com primeira cobrança | 08 |
| Cancelamento de aula com aviso à turma | 09 |
| Pagamento por Pix com baixa automática (simulador; sandbox do Mercado Pago na Sprint 23) | 11 |
| Responsável pagando dois filhos | 11 |
| Atraso até o bloqueio e reativação pelo pagamento | 12 |
| Graduação com aviso ao aluno | 12 |
| Organização nova do cadastro até cobrar o primeiro aluno | 16 |
| Filtros abre para baixo, alinhado à direita, com rolagem própria numa lista com muitas opções | 11.5 · #892 |
| Em atraso: a barra de seleção só aparece com linha marcada | 11.5 · #892 |
| Histórico da ficha sem código cru nem evento interno | 11.5 · #897 |
| Matrícula: começar, sair na etapa Modalidades, retomar pelo CPF e concluir; o aluno só existe depois de concluir | 11.5 · #900 |
| Matrícula: duplo clique em "Continuar matrícula" e em "Começar de novo" não duplica nada | 11.5 · #900 |
| Data de nascimento no futuro reprova na hora | 11.5 · #894 |
| Pedido de troca de turma: confirmar e ver aplicado | 11.5 · #903 |
| Agenda mostra a grade numa semana sem aula | 11.5 · #908 |
| Recesso criado cancela as aulas do período e avisa | 11.5 · #909 |
| Benefício: o resumo não some ao trocar o tipo | 11.6 · #918 |
| Plano: os avisos ficam estáveis ao editar o valor | 11.6 · #917 |

## Decisões do dono depois da versão 1.2

- 13/10/2026 · Monorepo (`backend/`, `frontend/`, `infra/`, `docs/`) no lugar do compose com submódulos.
- 13/10/2026 · Tudo o que depende do dono fica no fim do plano: hospedagem, publicação automática, backup e alertas foram da Sprint 00 para a Sprint 22 (#192, #193). As issues #5 e #11 ficaram só com a parte que o agente faz sozinho.
- 13/10/2026 · `dev` é o branch de trabalho e padrão; `main` só recebe `dev` por PR com o método "Merge", no fim de cada sprint, depois da revisão do dono.
- 23/10/2026 · O repositório fica público durante o desenvolvimento, para o CI rodar sem limite de minutos, e volta a ser privado antes da Sprint 22, antes de qualquer chave real ou dado de cliente. Regras e trava no `AGENTS.md`, seção "Repositório público: segredos e dados reais".
- 29/10/2026 · Sprint 10.5 · Identidade visual, entre a 10 e a 11 (#414 a #423): o sistema passa a seguir o canvas de Design. A referência entrou em `docs/design/` (tokens, componentes, regras e as telas do canvas, com nomes e domínios fictícios); daí em diante toda tela segue o canvas citado na issue (regra no `AGENTS.md`).
- 19/11/2026 · Assinatura cobrada por vaga de Administrador, no lugar dos alunos ativos: base de R$ 150 com o Coordenador, mais R$ 50 por unidade que cada Administrador gere, pelo pico do ciclo anterior; descontos pelo painel e cupom no cadastro, sem acumular; uma sessão de gestão por conta; Pessoas › Administradores no lugar de Configurações › Usuários. Especificação em `16`, `02`, `01`, `05`, `17` e `18`. Ajustes no que já foi entregue na Sprint 10.5 (#608 a #611); o resto nas issues que ainda não foram feitas (#122, #128, #129, #136, #137, #138, #140, #146, #148).
- 19/11/2026 · Configurações em quatro itens com abas (Organização, Unidades, Assinatura, Dados e segurança), sem cor da organização (marca só com nome e logo), fotos, horário, apresentação e Instagram por unidade, limite de experimentais por unidade, exigência de duas etapas para Administradores e menu lateral com ícones só nos grupos e painel flutuante no recolhido. Issues #624 a #628; decisões 19 a 23 em `docs/auditoria/decisoes-canvas.md`.
- 19/11/2026 · Minha conta em abas com conteúdo (Perfil com foto, nome, telefone e Meus vínculos só para ver; Segurança com duas etapas, sessões e atividade recente; Notificações; Privacidade com "Baixar meus dados" para qualquer conta), Perfil de professor com o consentimento do diretório e barra de rolagem discreta em todo o sistema. Issues #630 a #632 e #624; decisões 24 e 25.
- 19/11/2026 · Modalidades e graduação mais claras (contagens nos cartões, janela sem níveis quando desligada, editor agrupado por faixa etária, grade na unidade), tabela de permissões com selos em texto, bloco "Vale para todas as unidades" nas abas da unidade e termo único com os dados da unidade da matrícula (sem termo por unidade). Issues #633 a #636; decisões 26 a 29.
- 19/11/2026 · Chaves de ligar e desligar: uma por lembrete, pedidos pelo portal por unidade (o encerramento nunca), uma por meio de pagamento online, Pix na chave com o pagamento online fora e o padrão do aviso de graduação; e Configurações › Visão geral com quadros por unidade e por pessoa. Issues #638 a #640; acréscimos nas #97, #98 e #106; decisões 30 a 32.
- 20/11/2026 · Anotações de teste do dono viram padrões gerais de tela (RNF-43 a RNF-54: navegação sem recarregar, movimento e avisos, cabeçalhos limpos, quem fez, motivos em lista, campos com máscara e limites, campos dependentes, validação, listas, ficar na tela, agendamentos e nomes gerados) e ajustes de Financeiro (vencimento único por unidade e geração no dia 1º, sem pagamento adiantado; planos com nome gerado; benefícios sem "benefício alto" e sem "desconto de professor"), Operação (agenda de domingo a sábado; turmas com nome gerado e capacidade de 1 a 30; feriados automáticos em "Feriados e recessos"), Pessoas (matrícula sem etapa de vencimento e com faixa etária da turma obrigatória; professor com CPF e endereço opcionais) e Comunicação (tela única e tipos novos), além do seed realista com contas fáceis em `.test`. Issues #643 a #662 na 10.5 e Início (#122 a #124) trazido da Sprint 13; decisões 33 e 34.
- 20/11/2026 · Guia de textos (`docs/design/textos.md`, RNF-55): inicial maiúscula em tudo o que não é frase, botões curtos quando o contexto já diz o que é, frases curtas, "Nada foi salvo." e vocabulário único. Revisão de todos os textos na #664; decisão 35.
- 20/11/2026 · Seed na homologação: ao tentar rodar a #644 no stg, o seed novo esbarrou no RLS (sem superusuário no Render), no `psql` do Windows e nos ids do seed antigo. O dono decidiu que a API recria o stg do zero quando o seed muda (variável de ambiente só na homologação), com academias no Rio e e-mails `nome.sobrenome@ctcore.test`. Item #671, antes da #500; substitui a #662.
- 20/11/2026 · Estrutura de rotas e telas: no teste do dono, trocar de item no menu apagava a tela inteira, inclusive o menu, mesmo depois da #643. Causa: cada tela monta a própria moldura, e painéis, abas e filtros guardam o estado de jeitos diferentes, parte por fora do roteador. O dono pediu a correção e um padrão que valha para as telas atuais e as próximas. Issues #675 (moldura na rota-pai, mapa único de rotas, página não encontrada), #676 (painéis como rota-filha, filtros e abas no endereço) e #677 (padrão escrito e testes no CI), logo depois da #501 e antes da #608.
- 09 a 11/12/2026 · Retorno de uso do dono no staging (126 pontos, 10 defeitos): o padrão passa a aparecer na tela, o que confunde sai e o que é do futuro some. Dois marcos entre a Sprint 11 e a 12, com parada de revisão no meio: **Sprint 11.5 · Moldura e modelos** (#888 a #898) e **Sprint 11.6 · Telas** (#899 a #922). A #888 registra as decisões na especificação, as regras de tela R1 a R14 (checadas na verificação de todo item de tela) e as jornadas que nascem dos defeitos. Os modelos aprovados estão em `docs/design/canvas/Modelo*.dc.html`. Fora da 11.5 e da 11.6: Inícios do Coordenador e do Administrador e Envios na Sprint 13 (#923 a #925) e remuneração do professor na Sprint 15 (#926). Revisão da Sprint 11 (`specs/revisoes/sprint-11.md`): WhatsApp sai do código na 11.5 e taxas na 11.6 (D1); o critério da RN-COM-10 da #885 vai para a #176 (D2); o aviso de pagamento em duplicidade e sem baixa entra na 11.6, antes do bloqueio da Sprint 12 (D3, #922). Issues ajustadas: #795 (só a entrada de Contas a pagar), #730 (só "Copiar link"), #375 (só editar comunicado agendado), #175 (Novidades por data), #103 (sem taxa repassada); #534 fechada.
