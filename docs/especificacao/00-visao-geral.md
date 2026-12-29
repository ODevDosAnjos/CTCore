# 00 · Visão geral da plataforma

Especificação única da plataforma ctcore (nome provisório). Substitui o docx de arquitetura, o documento "Evolução para SaaS" e os três guias de desenvolvimento (Gestão, Portal do aluno, Site e acesso). As decisões que deram origem a este texto estão no Claude Doc "ctcore · Especificação única do SaaS", que fica como histórico.

Versão 1.2 · 09/10/2026 · Dono do produto: Nathan.

## 1. Como usar esta especificação

- Cada módulo tem um arquivo próprio nesta pasta. Este arquivo vale para todos.
- Toda mudança de regra começa por um PR nesta pasta. Só depois vira código.
- Um requisito é citado pelo código (ex.: `RN-COB-04`). Os códigos são únicos e nunca são reaproveitados. Requisito retirado fica marcado como **Retirado**, com a data.
- Os textos de tela entre aspas são o texto final, salvo quando marcados como exemplo.
- **[proposta]** marcaria um valor ainda não decidido pelo dono do produto. Na versão 1.1 não há nenhum: todos foram decididos em 09/10/2026.
- Prefixos: `RN` regra de negócio, `RF` requisito funcional, `RNF` requisito não funcional, `UC` caso de uso.

## 2. O produto

Plataforma de gestão para academias e equipes de artes marciais, vendida por assinatura. Começa pelo Jiu-Jitsu, mas o núcleo é genérico: modalidades vêm de um catálogo e as particularidades (graduação, por exemplo) são opcionais por modalidade.

A plataforma não toca no dinheiro dos alunos: a academia recebe 100% na própria conta do Mercado Pago (uma para todas as unidades ou uma por unidade, RN-PAG-01). A única receita da plataforma é a assinatura mensal das organizações.

> **Uma unidade por academia (decisão do dono de 29/12/2026).** No lançamento, cada academia tem uma unidade só, com um Dono (hoje "Coordenador") e os Auxiliares dela (hoje "Administrador"). Quem tem duas academias usa um login para cada uma, sem ligação entre elas. As regras deste repositório que falam de várias unidades ("Todas as unidades", seletor, transferência, treinar em outra unidade, várias contas de recebimento, vaga por unidade) descrevem o código atual e saem com a issue da retirada. **Até lá, nenhum item novo cria ou amplia função entre unidades.** Como funcionava: `docs/historico/varias-unidades.md`.

> **Revisão das regras (decisão do dono de 29/12/2026).** As regras marcadas com essa data já valem como destino, mas **o código ainda segue a versão anterior até a issue de cada uma ser feita**. Um item que não é o dessa mudança não a antecipa nem é reprovado por ela: respeita o que o código faz hoje e não cria nada novo em cima do que vai sair. A lista está na decisão 87 de `docs/auditoria/decisoes-canvas.md`.

### Áreas

| Área | Endereço | Quem usa |
| --- | --- | --- |
| Site da plataforma | `ctcore.com.br/` | Qualquer pessoa |
| Diretório de academias | `ctcore.com.br/academias` | Qualquer pessoa |
| Aula experimental | `ctcore.com.br/aula/{unidade}` | Qualquer pessoa |
| Autocadastro de aluno | `ctcore.com.br/matricula/{codigo}` | Quem recebeu o link da academia (RN-AUT-01) |
| Pagar uma cobrança | `ctcore.com.br/pagar/{codigo}` | Quem recebeu o link da cobrança (RN-COB-21) |
| Cadastro da organização | `ctcore.com.br/cadastro` | Qualquer pessoa |
| Conferir recibo | `ctcore.com.br/recibo/{codigo}` | Qualquer pessoa com o código |
| Login | `app.ctcore.com.br/entrar` | Todas as contas |
| Gestão | `app.ctcore.com.br/gestao` | Coordenador, Administrador, Professor |
| Portal | `app.ctcore.com.br/portal` | Aluno, Responsável |
| Painel da plataforma | `app.ctcore.com.br/plataforma` | Equipe da plataforma |

O domínio é exemplo até a escolha do nome definitivo. `{unidade}` é o identificador da unidade na URL pública; a unidade não tem nome curto próprio (RN-ORG-15 saiu em 10/12/2026, decisão 64). Hoje a página da aula experimental usa um identificador gerado do nome da unidade, sem campo para editá-lo; o formato definitivo está em aberto na issue #1239.

## 3. Glossário

| Termo | Significado |
| --- | --- |
| Plataforma | O produto e a empresa que o opera |
| Organização | O cliente que assina. Uma academia ou uma equipe com várias unidades. Na interface, com uma unidade só, aparece como "academia" |
| Unidade | Cada estabelecimento da organização |
| Vínculo | Ligação entre uma conta, uma organização, um papel e, quando se aplica, unidades |
| Coordenador | Dono da organização. Um por organização |
| Administrador | Gere as unidades a que está ligado |
| Professor | Dá aula. Vê só as próprias turmas |
| Aluno | Pessoa matriculada. Menor de idade não tem conta |
| Responsável | Adulto ligado a um aluno menor. Tem a conta do portal |
| Modalidade | Arte marcial do catálogo da plataforma (Jiu-Jitsu, Judô, Muay Thai…) |
| Matrícula | O vínculo do aluno com a organização. Uma por aluno |
| Modalidade da matrícula | Cada modalidade que o aluno faz, com unidade, turma, plano e cobrança próprios |
| Turma | Grupo com modalidade, professor e horários em uma unidade |
| Aula | Um encontro de uma turma em uma data. Nasce dos horários da turma |
| Plano | Valor de uma modalidade, por mês, trimestre, semestre ou ano |
| Dia de vencimento | O dia em que o aluno foi cadastrado, um só por aluno (RN-MAT-03) |
| Função | Parte do sistema que a academia liga ou desliga (RN-ORG-18) |
| Bloquear | Tirar da turma quem deve (RN-INA-06) |
| Pausar | Guardar o lugar de quem vai ficar um tempo fora (RN-INA-13) |
| Benefício | Bolsa (percentual) ou desconto (reais) em uma modalidade da matrícula |
| Cobrança | Valor devido com vencimento: mensalidade, taxa de matrícula, avulsa ou parcela |
| Precisa de atenção | Lista de pendências que pedem ação, no Início da gestão |
| Equipe da plataforma | Dono e Suporte, que usam o painel da plataforma |

## 4. Perfis

| Perfil | Alcance |
| --- | --- |
| Equipe da plataforma · Dono | Todas as organizações. Preços, planos, catálogo, cancelar organização |
| Equipe da plataforma · Suporte | Consulta organizações e chamados. Altera só com liberação do Coordenador |
| Coordenador | Organização inteira: assinatura, unidades, configurações da organização, visão consolidada. Para operar uma unidade, entra nela |
| Administrador | Tudo dentro das unidades a que está ligado. Cada unidade é uma vaga paga da assinatura (`16`) |
| Professor | Suas turmas: alunos e aulas. Quatro permissões ligáveis por unidade, a ficha do aluno desligada por padrão |
| Aluno | Próprios dados no portal |
| Responsável | Dados dos alunos menores ligados a ele, no portal |

Perfis são fixos. Não existe edição de perfis. A tabela completa de permissões está em `02-contas-e-acesso.md`.

## 5. Princípios

1. **Configuração com padrão.** O que varia entre organizações vira configuração com valor padrão. Mudar um padrão depois não altera o que as organizações já salvaram.
2. **Regras fixas.** Segurança, prazos de acesso e boas práticas são iguais para todos. Mudança em regra fixa vale para todos, com aviso de 30 dias.
3. **Situação é calculada.** Nenhuma situação (de aluno, cobrança, assinatura) é digitada por alguém. Ela vem das regras.
4. **Nada se apaga do que tem história.** Aluno, cobrança, pagamento, graduação e auditoria nunca são excluídos; só anonimizados por pedido. Excluir só o que nunca foi usado.
5. **O sistema informa, a academia decide.** Sem sugestão de graduação nem pontuação automática. A presença, quando a academia usa o Check-in, só informa (RN-CHK-07).
6. **Mínimo de dado pessoal.** Cada perfil vê só o que precisa. Nenhum dado de saúde é guardado.

## 6. Fora do escopo

Avaliação física, competições, eventos, loja com estoque, chat, comissão de professor e remuneração do professor por aula dada (a remuneração por valor fixo mensal ou variável entra na 1.0, no cadastro do professor e em Contas a pagar, `05` e `23`; decisão do dono de 09/12/2026), site próprio por academia, API pública, split de pagamento, juros e multa, pagamento parcial, desconto por pontualidade, cupons para alunos (o cupom da assinatura existe, RF-PNL-12), plano anual da assinatura, WhatsApp, SMS, demonstração e teste grátis, limite de alunos por turma, nota fiscal, domínio próprio por academia.

## 7. Entregas

| Entrega | Para quê | Módulos |
| --- | --- | --- |
| **1 · Produto** | Todas as funcionalidades prontas no ambiente de teste, com as conexões externas na versão simulada | 01 a 24 |
| **2 · Conexões** | Trocar as versões simuladas pelas reais: e-mail, push, desafio invisível, mapa, métricas e Mercado Pago | §9 Conexões externas |
| **3 · Piloto e lançamento** | A academia piloto opera e cobra de verdade com tudo funcionando; depois, o cadastro abre ao público | — |
| **Depois** | Sem data | Programa de indicação, domínio próprio, plano anual, nota fiscal, mensalidade automática no cartão (por último, testada com a academia piloto; decisão do dono de 29/12/2026) |

A academia piloto usa de graça até o lançamento. Depois, assina com desconto (exemplo: 50% por 12 ciclos), registrado no painel (RN-ASS-24).

## 8. Ordem das fases

| Fase | Entrega | Módulo | Arquivo |
| --- | --- | --- | --- |
| 0 | 1 | Fundação: repositórios, ambientes, CI, design system, OpenAPI, dados fictícios | este arquivo |
| 1 | 1 | Organização, unidades e isolamento | 01 |
| 2 | 1 | Contas, acesso e permissões | 02 |
| 3 | 1 | Auditoria e LGPD (serviço de auditoria nasce na fase 1) | 03 |
| 4 | 1 | Modalidades, faixas etárias e graduação | 04 |
| 5 | 1 | Professores | 05 |
| 6 | 1 | Turmas e agenda | 06 |
| 7 | 1 | Planos e benefícios | 07 |
| 8 | 1 | Alunos e responsáveis | 08 |
| 9 | 1 | Matrícula | 09 |
| 10 | 1 | Cobranças | 10 |
| 11 | 1 | Pagamentos e Mercado Pago | 11 |
| 12 | 1 | Inativação e reativação | 12 |
| 13 | 1 | Comunicação e notificações | 13 |
| 14 | 1 | Portal do aluno | 14 |
| 15 | 1 | Inícios, Precisa de atenção e busca | 15 |
| 16 | 1 | Assinatura da plataforma | 16 |
| 17 | 1 | Painel da plataforma | 17 |
| 18 | 1 | Cadastro da organização e boas-vindas | 18 |
| 19 | 1 | Importação e exportação | 19 |
| 20 | 1 | Aula experimental, autocadastro e links públicos | 20 |
| 21 | 1 | Relatórios | 21 |
| 22 | 1 | Site e diretório | 22 |
| 23 | 1 | Contas a pagar | 23 |
| 24 | 1 | Check-in | 24 |
| 25 | 2 | Conexões externas reais | 00 §9 |
| 26 | 3 | Entrada da piloto e lançamento | 00 §7 |

Roteiro de toda fase: reler o módulo; modelar dados e migração; regras no servidor com testes; API no OpenAPI com verificação de perfil; handlers MSW; telas; testes de tela, acessibilidade e ponta a ponta; conferir "Pronto quando".

## 9. Arquitetura

- **Monólito modular.** Um back-end com módulos de fronteira clara: Identity & Access, Organizations, Units, People, Students, Teachers, Modalities, Graduation, Classes, Enrollments, Billing, Payments, Communication, Reports, Audit, Platform Subscription, Platform Admin, Public.
- **Banco.** PostgreSQL compartilhado. Toda tabela de negócio tem `organization_id`; as operacionais também `unit_id`.
- **Isolamento em duas camadas.** O código filtra por organização e unidade na camada de dados, e o próprio PostgreSQL recusa linhas de outra organização (row-level security, com a organização da requisição na sessão do banco).
- **Back-end.** Java 21, Spring Boot 3, Maven, Flyway, identificadores UUID, API REST em `/api/v1`, datas em UTC no banco e exibidas no fuso da unidade, tarefas agendadas com trava (uma execução por vez em vários servidores).
- **Front-end.** TypeScript, React, Vite, shadcn/ui, Tailwind CSS, Radix. Textos em arquivos de tradução (só pt-BR por enquanto). MSW simula a API; os handlers são o mapa do que o front espera.
- **Contrato.** OpenAPI em `docs/openapi.yaml` é a fonte única para servidor e mocks.
- **Pagamento.** Mercado Pago atrás de uma interface de provedor, para outro poder entrar sem mexer nas regras de cobrança (ver Conexões externas).
- **Arquivos.** Serviço compatível com S3, pastas por organização, 5 MB por arquivo.
- **E-mail.** Fornecedor a escolher, com domínio autenticado, registro de falhas e reenvio (ver Conexões externas).
- **Hospedagem.** Plataforma gerenciada com Docker e PostgreSQL gerenciado. Fornecedor a escolher.

### Conexões externas

Conexão externa é todo serviço de terceiro que uma funcionalidade usa para funcionar. Elas são construídas por último, na Entrega 2, e podem trocar de fornecedor ou sair do projeto sem reescrever regras: cada uma fica atrás de uma porta (RNF-39), tem versão simulada (RNF-40) e pode ser desligada (RNF-41). Até a Entrega 2, todas as funcionalidades são construídas e testadas com a versão simulada.

| Conexão | Usada em | Versão simulada | Sem esta conexão |
| --- | --- | --- | --- |
| **Pagamento online** (Mercado Pago, `11`) | Pagar na página do Mercado Pago, reflexo do estorno feito lá, conciliação, fatura da assinatura | Simulador de pagamento: aprovar, recusar, expirar, estornar, contestar e repetir o aviso | O aluno paga no balcão ou por Pix na chave da unidade com comprovante (RN-COB-12, RN-COB-13); estornos são marcados à mão (RN-PAG-15); a fatura da assinatura é paga por Pix na chave da plataforma e baixada pelo Dono no painel |
| **E-mail** | Convites, nova senha, cobranças, lembretes, recibos, comunicados, resumo da equipe (ainda não feito, RN-NOT-01, issue #1241) | Caixa de saída | A gestão copia o link do convite ou da nova senha e envia por conta própria; os avisos ficam só no portal e no sino. Na prática, o caso real é trocar de fornecedor |
| **Push** | Cobrança vencendo, pagamento confirmado, aviso novo e aula cancelada no app instalado | Caixa de saída | Os avisos seguem por e-mail e portal |
| **Desafio invisível** (Cloudflare Turnstile) | Login, recuperação de senha, cadastro e formulários públicos | Sempre aprova | Ficam o limite por IP e o bloqueio por tentativas |
| **Mapa e localização** | Coordenadas do endereço da unidade, busca por CEP e mapa do diretório | Coordenadas fixas para os CEPs do script de dados | O diretório busca por cidade e bairro, em lista, sem mapa nem distância |
| **Endereço pelo CEP** (ViaCEP) | Preencher rua, bairro, cidade e estado a partir do CEP na matrícula (RN-MAT-24). **Exceção à regra de que as conexões só entram na Entrega 2:** liberada já na Sprint 11.5, por ser gratuita e sem chave; entra pela porta (RNF-39), com versão simulada nos testes (Decisão do dono de 10/12/2026) | Endereços fixos para os CEPs do script de dados | O endereço é digitado à mão, sem erro para quem usa |
| **Métricas de uso** (Plausible ou Umami) | Uso do site e da gestão | Nada é enviado | O painel usa só os próprios contadores do cadastro (RF-PNL-01) |

Para retirar uma conexão de vez: desligá-la (RNF-41), marcar como **Retirado** os códigos que só existem por ela, tirar dos outros códigos o trecho que a cita e apagar o adaptador real. Nenhuma outra regra muda. Códigos afetados por conexão:

| Conexão | Códigos que só existem por ela | Códigos que perdem um trecho |
| --- | --- | --- |
| Pagamento online | Todo o `11`, RNF-09, RN-COB-14, RN-COB-15, RN-COB-21, RN-ASS-06, RF-ASS-02 | RNF-08, RNF-12, RNF-14, RN-INA-02, RN-PNL-04, RN-PNL-05, RF-PNL-02 |
| E-mail | RN-COM-10, RN-COM-14, RN-ALU-10, RNF-28 | Toda regra que diz "por e-mail" (convites, lembretes, recibos, comunicados, notificações) |
| Push | RN-POR-12 | RN-COM-03 |
| Desafio invisível | nenhum | RNF-10, RN-ACE-10, RN-CAD-01, RN-AEX-10 |
| Mapa e localização | nenhum | RN-ORG-14, RN-DIR-03, RN-DIR-04 |
| Endereço pelo CEP | nenhum | RN-MAT-24 (só o preenchimento automático) |
| Métricas de uso | RN-SIT-07 | RF-PNL-01 |

Hospedagem, banco, arquivos e monitoramento são infraestrutura, não conexões de funcionalidade: entram na Fundação.

### Repositórios

Monorepo `ODevDosAnjos/ctcore`, com as pastas `backend/`, `frontend/`, `infra/` (docker-compose, scripts, publicação) e `docs/` (esta especificação e o OpenAPI), o `AGENTS.md` geral na raiz e as issues. Decisão do dono em 13/10/2026, no lugar do repositório compose com submódulos da versão 1.2.

### Ambientes e publicação

- **Teste** (branch `dev`) e **produção** (branch `main`), com publicação automática.
- Testes rodam em todo PR e bloqueiam o merge.
- O agente faz merge em `dev`. Levar `dev` para `main` exige aprovação humana e a suíte ponta a ponta completa verde.
- O ambiente de teste só tem dados fictícios, criados por script (o mesmo que monta a organização de referência), com as conexões externas na versão simulada (depois da Entrega 2, o Mercado Pago em sandbox). Dado de produção nunca é copiado.
- Versões pela data (ex.: `2026.11.03`), com notas de versão na página "Novidades" da gestão.
- Recursos novos nascem desligados e são ligados por organização no painel da plataforma.

## 10. Requisitos não funcionais

### Desempenho

- **RNF-01.** Telas e listas em até 2 segundos, medidas com a organização de referência: 10 unidades, 2.000 alunos, 5 anos de cobranças, num banco com 200 organizações.
- **RNF-02.** Listas paginadas em 25, com opção de 50 ou 100, mostrando o total. Filtros e página ficam no endereço da tela, para voltar à mesma posição e compartilhar o link. Nenhuma tela carrega todos os registros.
- **RNF-03.** O site público carrega a primeira parte em até 2,5 segundos no celular e não carrega código da gestão nem do portal.

### Segurança

- **RNF-04.** Sempre HTTPS. Senha com hash Argon2.
- **RNF-05.** Permissão conferida no servidor em toda rota e toda ação. O front nunca é a única barreira.
- **RNF-06.** Isolamento entre organizações nas duas camadas (código e banco).
- **RNF-07.** Sessão em cookie protegido (HttpOnly, Secure, SameSite), com proteção contra envio forjado.
- **RNF-08.** Credenciais de integração criptografadas no banco e nunca devolvidas à tela.
- **RNF-09.** Dados de cartão são digitados só na página do Mercado Pago. O sistema não guarda nenhum dado de cartão (RN-PAG-08). (Issue 1005, 25/12/2026.)
- **RNF-10.** Formulários públicos com limite por IP e desafio invisível (Cloudflare Turnstile). Em todo limite e registro do sistema, o IP é o que a hospedagem informa, nunca o que o visitante escreve na requisição (#1177).
- **RNF-11.** Logs sem dado sensível (senha, token, CPF completo, dados de cartão), guardados por 30 dias. Até o lançamento, nos ambientes publicados (staging e a produção da piloto), vale a retenção que a hospedagem oferece; os 30 dias voltam a ser exigidos no lançamento (decisão do dono, 14/12/2026, #962).

### Confiabilidade

- **RNF-12.** Operações financeiras são idempotentes: gerar duas vezes não duplica; o mesmo aviso de pagamento recebido duas vezes não gera dois pagamentos.
- **RNF-13.** Operações em lote gravam tudo ou nada e informam o resultado.
- **RNF-63.** **O que se faz com um, se faz com vários.** Toda ação que a gestão repete em vários itens (alunos, cobranças, contas, benefícios, turmas, pedidos, presenças) existe também em grupo: marcar as linhas, ou escolher uma turma, e agir uma vez só, com a mesma regra, a mesma permissão e a mesma auditoria da ação individual. Antes de gravar, mostra a lista, a quantidade e, se houver dinheiro, o total; vale a RNF-13 e repetir o envio não duplica (RNF-12). Limite de 100 itens marcados na lista e 200 quando o destino é uma turma. Ficam de fora só as ações que pedem uma decisão para cada item (renegociar, conferir comprovante, aprovar cadastro, estornar) e as críticas que pedem senha (RN-ACE-21). Tela nova já nasce com a ação em grupo, ou o arquivo do item diz por que não. (Decisão do dono de 29/12/2026; limites e exceções são decisão do agente.)
- **RNF-14.** Falha de serviço externo (e-mail, Mercado Pago) não perde a operação: registra, avisa e tenta de novo.
- **RNF-15.** Edição simultânea: quem salva por último é avisado, vê o que mudou e escolhe recarregar ou sobrescrever.
- **RNF-16.** Meta interna de disponibilidade de 99,5%, fora do contrato. Manutenção entre 1h e 5h, avisada com 48 horas.
- **RNF-17.** Backup diário guardado por 30 dias, recuperação até um ponto no tempo nos últimos 7 dias quando a hospedagem oferecer, restauração testada todo mês.
- **RNF-18.** Monitoramento com alertas de erro, lentidão, fila de e-mail e falhas de webhook.

### Interface

- **RNF-19.** Gestão, portal e site responsivos, de 360 px a telas grandes. Chrome, Edge, Firefox e Safari nas duas últimas versões; Android 10+ e iOS 15+.
- **RNF-20.** Acessibilidade AA: uso só com teclado, foco visível, rótulos para leitor de tela, situação nunca só por cor, zoom de 200% sem quebrar, alvos de toque de 44 px.
- **RNF-21.** Tema claro e escuro, seguindo o aparelho, com botão para trocar. Cada tela é conferida nos dois.
- **RNF-22.** A marca da organização (nome e logo) aparece no portal, na carteirinha, nos recibos e nos e-mails ao aluno, com "feito com ctcore" no rodapé. Cores, ícones e o resto do visual seguem só a identidade do ctcore: não existe cor por organização nem por unidade. (Alterado em 19/11/2026: antes havia cor principal da organização com contraste AA.)
- **RNF-23.** Formatos brasileiros: 08/10/2026, 19h30, R$ 1.250,00, telefone com DDD, no fuso da unidade. Notificações e histórico usam "hoje", "ontem", "há 3 dias", com a data exata ao passar o mouse ou tocar.
- **RNF-24.** Textos tratam por "você", com frases curtas e cordiais, sem gíria e sem "prezado". Erros dizem o que aconteceu, o que foi ou não alterado e o que fazer. Cobrança nunca em tom de ameaça. Erro de campo na API é 400 com o código `VALIDATION_ERROR` e o campo.
- **RNF-25.** Toda tela tem os estados carregando, vazio (com uma frase e a ação principal), erro (com "Tentar de novo") e sem permissão. Nenhuma conta nova vem com dados de exemplo.
- **RNF-26.** Ações com efeito abrem uma janela com o resumo do que vai acontecer e pedem motivo quando a regra exige. Confirmação digitada para cancelar assinatura, transferir coordenação, anonimizar aluno e desativar unidade.
- **RNF-27.** Padrões de tela: lista (filtros e tabela), ficha (registro com abas, tela própria com trilha), formulário (tela com Salvar e Cancelar fixos), gaveta (consulta rápida de um bloco; tela cheia no celular), janela, etapas (processos longos) e cartões. Qual usar em cada caso é a RNF-59. (Reescrita em 28/11/2026.)
- **RNF-28.** E-mails em uma coluna, fonte grande e botão largo, conferidos em Gmail e Outlook no celular.
- **RNF-43.** Navegação sem recarregar: trocar de item ou subitem do menu, de aba ou de tela dentro da gestão e do portal nunca recarrega a página inteira; só a área central muda. A página só recarrega ao entrar, ao sair ou ao abrir algo fora do aplicativo (arquivo, link externo). (Decisão do dono de 20/11/2026.)
- **RNF-44.** Movimento e retorno: o menu recolhe e abre com transição suave, a rolagem é suave e janelas, painéis e menus entram e saem com animação curta (150 a 250 ms). Toda ação com efeito mostra um aviso no canto inferior (sucesso, erro ou atenção), que some sozinho e pode ser fechado. Carregamento tem indicador: barra fina no topo ao trocar de tela, esqueleto nas listas e no conteúdo, e o botão que salva mostra que está trabalhando. Com "reduzir movimento" ligado no aparelho, as animações são cortadas. (Decisão do dono de 20/11/2026.)
- **RNF-45.** Cabeçalho das telas: título e, quando houver, ações e filtros. Não há subtítulo com o nome da unidade (que já está no seletor do menu lateral), contagens soltas nem frases que explicam regra interna (como "valores guardados em centavos" ou "sem juros, multa ou pagamento parcial"). Uma explicação de regra só aparece onde a pessoa precisa dela para decidir, curta, junto do campo. (Decisão do dono de 20/11/2026.) Data e hora ficam em colunas separadas nas listas e juntas nos históricos. (Decisão do dono de 10/12/2026, decisão 66.)
- **RNF-46.** Quem fez: o responsável por uma ação é sempre a pessoa logada; nenhuma tela pede para escolher outra pessoa da gestão como "decidido por" ou "lançado por". Listas e painéis de registros (cobranças, cobranças avulsas, pagamentos, benefícios, comunicados, recessos, eventos) mostram quem criou ("Sistema" para o que o sistema gera) e, quando houver, quem cancelou, renegociou ou alterou, com a data. (Decisão do dono de 20/11/2026.)
- **RNF-47.** Motivos: todo campo de motivo é uma lista de motivos daquele contexto mais "Outro", que abre um texto de 3 a 200 caracteres. Vale para cancelar cobrança, renegociar, isentar taxa de matrícula, estornar, conceder e encerrar benefício, cancelar aula, recesso, inativar aluno ou professor, recusar pedido ou comprovante, pular etapa, corrigir graduação e desligar as duas etapas de uma conta. (Decisão do dono de 20/11/2026.)
- **RNF-48.** Campos de valor e número: dinheiro sempre com máscara e "R$ 0,00" no campo vazio, só dígitos, e o limite do contexto (um desconto nunca passa o valor do plano); percentual só inteiro, de 1 a 100, com "%" no campo; números com mínimo e máximo do contexto, sem vazio, negativo ou zero quando não fazem sentido; grau como contador com "−" e "+", de "Nenhum" até o grau máximo do nível. (Decisão do dono de 20/11/2026.)
- **RNF-49.** Campos que dependem de outro: a lista de um campo é filtrada pela escolha anterior (turmas pela modalidade, modalidades pela unidade, planos pela unidade e modalidade). Unidade, modalidade, turma, plano e pessoa são escolhidos de uma lista, nunca digitados. O campo que aparece por causa de uma opção surge logo abaixo dela. (Decisão do dono de 20/11/2026.)
- **RNF-50.** Validação: o erro de um campo só aparece depois que a pessoa sai dele ou tenta avançar, e some assim que o valor fica válido. Campo opcional, ou que só vale depois de outra escolha, não acusa erro antes de ser usado. (Decisão do dono de 20/11/2026.)
- **RNF-51.** Listas: os registros mais recentes vêm primeiro (pela criação), salvo filas de conferência (o mais antigo primeiro) e agendas (pela data). Os filtros ficam num botão "Filtros", como "Colunas", com escolha múltipla em cada filtro; período com os atalhos Hoje, Ontem, 7 dias, 15 dias, 30 dias e "Escolher datas". Com mais de uma ação por linha, elas ficam num menu "⋯". A tabela fica numa superfície com contraste em relação ao fundo, nos dois temas. O estado vazio só aparece quando a tela inteira não tem nada. Totais e valores alinhados à direita, no formato brasileiro (RNF-23). (Decisão do dono de 20/11/2026.)
- **RNF-52.** Depois de uma ação numa lista (aprovar, recusar, salvar, cancelar), a pessoa continua na mesma tela e vê o aviso do resultado (RNF-44). Se a ação precisa de mais dados, eles vêm numa janela sobre a lista. (Decisão do dono de 20/11/2026.)
- **RNF-53.** Agendamentos: data e hora de um envio agendado nunca ficam no passado nem depois do fato de que o aviso trata (a aula, o recesso). Escolher "Agendar" pode ser desfeito antes de confirmar, voltando a "Enviar agora", e há um só botão para confirmar o agendamento. (Decisão do dono de 20/11/2026.)
- **RNF-54.** Nomes gerados: turmas e planos não têm nome digitado; o nome vem dos dados deles (RN-TUR-01, RN-PLA-07), para que nunca descreva algo que o registro não é. (Decisão do dono de 20/11/2026.)
- **RNF-55.** Textos seguem `docs/design/textos.md`: inicial maiúscula em tudo o que não é frase (títulos, menu, abas, colunas, botões, rótulos de campo, opções e selos, como "Contas a Pagar"), com artigos e preposições curtos em minúsculas; frases em maiúscula só no começo; botões curtos quando a tela ou a janela já diz o que é ("Enviar" na janela "Novo Comunicado"), com o `aria-label` completo; frases de no máximo duas orações e, de preferência, até 15 palavras; erros que terminam com "Nada foi salvo." quando nada mudou; e um só termo para cada coisa (Inativar pessoa, Desativar coisa, Encerrar matrícula ou benefício, Cancelar cobrança, aula ou comunicado). Vale para gestão, portal, telas públicas, e-mails e PDFs. (Decisão do dono de 20/11/2026.)
- **RNF-56.** Navegação e endereço: quem usa vê o menu e a barra fixos ao trocar de tela, e só a área central muda (RNF-43). O endereço guarda o estado da tela: filtros, busca, página, ordem, registro aberto e aba ativa; voltar, avançar, recarregar ou enviar o link reencontram a mesma tela (RNF-27). Endereço que não existe mostra "página não encontrada" dentro da moldura, com botão para o Início, e trocar de vínculo leva ao Início do vínculo novo. (Decisão do dono de 20/11/2026.)
- **RNF-57.** O que não funciona não aparece: nenhum botão, aba, item de menu ou cartão fica visível e desabilitado com "Em breve", **nem texto de ajuda, rótulo ou opção que fale de função que a 1.0 não tem** (taxa repassada, inscrição em seminário). O que está previsto aparece só em Novidades › Em breve (RF-AJU-04). (Decisão do dono de 28/11/2026; ampliada pela regra R10 de tela, decisão do dono de 10/12/2026.)
- **RNF-58.** A unidade escolhida no seletor do alto do menu lateral (RF-ORG-05) é o contexto do sistema: com uma unidade escolhida, telas, listas, filtros, sino e resumos mostram só ela, e o filtro "Unidade" não aparece; em "Todas as unidades" (Coordenador), mostram todas, com o nome da unidade em cada item. (Decisão do dono de 28/11/2026; o seletor saiu da barra do topo para o menu lateral em 09/12/2026, sem mudar a regra.)
- **RNF-59.** Modelos de tela: registro com abas é tela própria com trilha; consulta rápida de um bloco é gaveta; ação curta é janela; formulário longo é tela com Salvar e Cancelar fixos. Nunca uma janela ou gaveta por cima de outra. Uma ação principal visível, as outras no menu "⋯", a destrutiva por último. Nenhuma ação depende de passar o mouse: o que é clicável parece clicável. (Decisão do dono de 28/11/2026.)
- **RNF-60.** O padrão do sistema (`docs/design/README.md` e a vitrine de componentes) vale mais que o canvas, que passa a ser só histórico. Componente base não recebe cor nem espaçamento da tela; variação vira variante do componente. (Decisão do dono de 28/11/2026.)
- **RNF-61.** Erros pelo tamanho do problema, iguais do computador ao celular e ao tablet:
  1. **Campo:** a mensagem fica no próprio campo, na hora.
  2. **Ação:** salvar ou enviar falhou; o aviso aparece no lugar da ação, com o que fazer.
  3. **Bloco:** só a parte que não carregou mostra o erro, com "Tentar de novo"; o resto da tela continua funcionando.
  4. **Tela:** não encontrado, sem permissão, link expirado e bloqueado, dentro da moldura e sempre com um caminho de volta.
  5. **Sistema:** a tela quebrou, o servidor está fora do ar ou não há internet. Tela cheia com "Tentar de novo", "Ir ao Início" e "Avisar o suporte" (RN-SUP-01), e, com o servidor fora, o e-mail do suporte. "Avisar o suporte" só aparece onde o chamado pode ser enviado: tela quebrada, para a equipe da organização com sessão; com o servidor fora, sem internet, sem sessão ou para Aluno e Responsável, fica só o e-mail (issue 134).

  Falha passageira (rede caiu, servidor demorando) é tentada de novo sozinha antes de aparecer. Só o erro inesperado, nos níveis 2 e 5, mostra o código de rastreio: curto, discreto e com botão de copiar, o mesmo dos logs. Erro de campo e erro previsto nunca mostram código. No celular e no tablet, os botões do erro são grandes e ficam ao alcance do polegar, e nada depende de passar o mouse. (Decisão do dono de 21/12/2026.)
- **RNF-62.** O usuário resolve sozinho, sem sair da tela. Todo erro previsto traz, na própria mensagem, a ação que resolve (gerar um link novo, reenviar o convite, tentar de novo, reativar). Quando é preciso explicar, "Como resolver" abre dois ou três passos curtos ali mesmo: numa gaveta no computador e num painel que sobe de baixo no celular e no tablet. O artigo da Ajuda aparece só como "Ver mais", quando existe; o sistema nunca manda o usuário procurar na Ajuda. O chamado fica para o que é sensível ou não se resolveu (RN-SUP-04). (Decisão do dono de 21/12/2026.)

### Testes e qualidade

Testes são indispensáveis em todo o sistema. Toda mudança vem com teste.

- **RNF-29.** Unitários para toda regra de negócio.
- **RNF-30.** Integração com PostgreSQL real (Testcontainers), incluindo migrações e row-level security.
- **RNF-31.** Isolamento: para cada rota, um teste prova que um usuário da organização A não lê nem altera dados da organização B, e que um perfil não alcança o que não deve.
- **RNF-32.** Contrato da API contra o OpenAPI: as rotas, o status e o corpo das respostas do servidor, e os parâmetros de consulta que o mock do front aceita.
- **RNF-33.** Componentes e telas (Vitest e Testing Library com MSW): carregando, vazio, erro e permissões por perfil.
- **RNF-34.** Acessibilidade automática (axe) em todas as telas, nos dois temas.
- **RNF-35.** Segurança: varredura de dependências com falha conhecida e de segredos no código a cada PR.
- **RNF-36.** Ponta a ponta (Playwright) nos fluxos críticos a cada PR, um teste de fumaça que abre as telas de cada perfil com o servidor e o banco de verdade, sem mock, também a cada PR, e a suíte completa antes de levar `dev` para `main`.
- **RNF-37.** Cobertura mínima de 80%; o PR falha abaixo disso. Cobrança, pagamentos, assinatura, inativação e isolamento exigem 100% das regras com teste.
- **RNF-38.** Desempenho medido contra RNF-01 antes de cada ida para `main` que mexa em consultas.

### Conexões externas

- **RNF-39.** Toda conexão externa (pagamento, e-mail, push, desafio invisível, mapa e localização, métricas) fica atrás de uma porta: uma interface no back-end, ou um componente único no front-end, com uma versão simulada e uma real. Regras de negócio, telas e testes falam com a porta e nunca citam o fornecedor.
- **RNF-40.** Até a conexão real existir, e sempre no ambiente de teste, vale a versão simulada: e-mails e push vão para a "Caixa de saída", guardada só na memória do servidor, sem tela nem rota, porque quem vê um link de convite ou de nova senha entra na conta de outra pessoa; no ambiente local, os e-mails vão também para uma caixa de e-mail falsa (issue 1201); o simulador de pagamento permite aprovar, recusar, expirar, estornar, contestar e repetir o aviso. Os testes ponta a ponta rodam contra a versão simulada; a real tem os próprios testes contra o sandbox do fornecedor.
- **RNF-41.** Cada conexão pode ser desligada por configuração da plataforma. Desligada, o sistema segue o comportamento "Sem esta conexão" de `00` §9 (Conexões externas), sem erro para quem usa.
- **RNF-42.** **Não há WhatsApp no sistema, nem na 1.0 nem depois.** Nenhum botão, link, campo, texto de tela, mensagem pronta ou envio usa o WhatsApp, inclusive na página da aula experimental. A comunicação com alunos, responsáveis e equipe é pelo portal e por e-mail e, com o aplicativo, pela notificação no celular (RN-POR-12). Também não há SMS. (Decisão do dono de 29/12/2026; a de 09/12/2026 previa a volta depois da 1.0.)

Fluxos críticos de ponta a ponta: login com duas etapas; convite e criação de senha; matrícula com primeira cobrança; pagamento por Pix com baixa automática (simulador na Entrega 1, sandbox do Mercado Pago na Entrega 2); atraso até a inativação e reativação pelo pagamento; responsável pagando dois filhos; cancelamento de aula com aviso; graduação; troca de senha encerrando sessões.

## 11. Limites e prazos fixos

| Item | Limite |
| --- | --- |
| Unidades por organização | 10 (acima, só pelo suporte) |
| Usuários da gestão por organização | 200 (acima, só pelo suporte) |
| Modalidades ativas por aluno | 10 |
| Nome de pessoa | 120 caracteres |
| Nome de plano e unidade | 60 caracteres (o nome da turma é gerado, RN-TUR-01) |
| Motivo "Outro" | 3 a 200 caracteres (RNF-47) |
| Apresentação do professor | 300 caracteres |
| Descrição de cobrança avulsa | 80 caracteres |
| Comunicado | 2.000 caracteres; 20 por dia por unidade |
| Termo da organização | 20.000 caracteres |
| Arquivo enviado | 5 MB. Fotos (aluno, professor, logo) em JPG, PNG ou WebP, cortadas em quadrado e reduzidas para 512 px no envio. PDF só para termos e documentos não médicos |
| Importação | 5.000 linhas e 5 MB por arquivo |
| Reenvio de convite | 3 por dia por pessoa |
| Pacote completo de exportação | 1 por hora |

Campos de texto mostram um contador perto do limite.

| Link enviado | Validade |
| --- | --- |
| Convite | 7 dias, uso único |
| Nova senha | 1 hora, uso único |
| Confirmar troca de e-mail | 24 horas |
| Pacote completo de exportação | 7 dias |
| Acesso de suporte liberado | 24 horas |
| Link de pagamento nos e-mails de cobrança | Enquanto a cobrança existir: abre só ela, sem login (RN-COB-21) |
| Código para entrar sem senha (RN-ACE-30) | 10 minutos, uso único |
| Computador confiável (RN-ACE-31) | 7 dias; dispensa só o código das duas etapas |
| Recibo | Permanente, com código de conferência |
| Link da página de pagamento | 15 minutos (RN-PAG-06) |

**Limites do plano no banco.** O banco guarda, por organização, limites de alunos, usuários, unidades e módulos, para planos futuros. Hoje o preço é único (`16`) e nada é bloqueado por limite de plano além da RN-ORG-05.

## 12. Pendências fora do código

1. CNPJ da empresa titular, antes da primeira cobrança real e da conta da plataforma no Mercado Pago.
2. Revisão de advogado: Termos de uso, contrato de tratamento de dados, política de privacidade, reembolso de 7 dias (Decreto 7.962/2013), prazos de 30 dias após cancelamento e 60 dias de encerramento da plataforma.
3. Confirmar na documentação do Mercado Pago, antes da conexão real: conexão por autorização (OAuth) em nome da unidade, cartão de débito, Checkout Pro (link, meios excluídos e validade), webhooks, consulta de estorno parcial. Se algum item não existir, a regra correspondente muda ou a conexão é retirada (§9 Conexões externas).
4. Nome definitivo e domínio (o domínio é preciso para autenticar o remetente dos e-mails).
5. Fornecedores de infraestrutura: hospedagem, arquivos, monitoramento. Decisão do dono em 13/10/2026: tudo o que depende dele fica no fim do plano; a contratação e a publicação automática foram para a Sprint 22 (issues #192 e #193). Até lá, o projeto roda com o docker-compose e o CI do GitHub.
6. Fornecedores das conexões externas, antes da Entrega 2: e-mail, mapa e localização, métricas (Plausible ou Umami).
