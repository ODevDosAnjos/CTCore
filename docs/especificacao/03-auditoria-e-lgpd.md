# 03 · Auditoria e LGPD

Entrega 1 · Fase 3 (o serviço de auditoria nasce na Fase 1 e todo módulo o usa) · Depende de: 01, 02 · Código: AUD, LGP

## Objetivo

Saber quem fez o quê, quando e onde, e cumprir a LGPD: a organização é a controladora dos dados dos alunos e a plataforma é a operadora.

## Dados

- **Registro de auditoria:** organização, unidade, quem (conta e perfil, ou "sistema", "portal", "site", "suporte da plataforma"), ação, entidade e identificador, valores antes e depois dos campos alterados, motivo (quando a regra exige), IP, data e hora.
- **Aceite:** conta, documento (Termos de uso, contrato de tratamento de dados, política de privacidade, termo de matrícula, uso de imagem), versão do texto, data, hora, IP.
- **Pedido de titular:** conta, organização, tipo (cópia dos dados, exclusão), situação, prazo, concluído em.

## Regras

### Auditoria

- **RN-AUD-01.** A auditoria é uma tabela só de inclusão no PostgreSQL. Nada é editado nem apagado, nem pela equipe da plataforma.
- **RN-AUD-02.** Entram na auditoria: toda criação, alteração e exclusão de dado de negócio; todo pagamento, estorno, cancelamento, renegociação; mudanças de vínculo e de permissão; exportações e importações; aceites; acessos e ações do suporte da plataforma; mudanças de situação da assinatura; ações vindas do portal e dos formulários públicos, com origem portal (a dispensa de avisos, o aceite, o pedido e a troca de e-mail pelo portal, "Baixar meus dados" e "Excluir minha conta").
- **RN-AUD-03.** Senha, tokens e dados de cartão nunca entram na auditoria.
- **RN-AUD-04.** Guardada por 5 anos enquanto a organização for cliente. Depois do cancelamento, segue o prazo de exclusão dos dados. Uma rotina diária apaga, por organização, o registro com 5 anos ou mais; é o único caminho de apagar auditoria e cada rodada que apaga grava um registro `audit.retention_purged`, sem os dados apagados.
- **RN-AUD-05.** O Coordenador vê a auditoria da organização inteira; o Administrador, só a operação da academia (o que foi registrado sem unidade, como o que é só do Coordenador, não aparece para ele); o Professor não vê.

### LGPD

- **RN-LGP-01.** Todo aceite guarda conta, versão do texto, data, hora e IP.
- **RN-LGP-02.** Nenhum dado de saúde é guardado. Existe só o contato de emergência (nome, parentesco, telefone). PDFs aceitos são termos e documentos não médicos; atestado médico não entra no sistema.
- **RN-LGP-03.** Dados de menores são cadastrados pela gestão ou pelo responsável, e só o responsável acessa o portal do menor.
- **RN-LGP-04.** Cópia dos dados: o próprio aluno ou responsável baixa pelo portal; a gestão tem o mesmo botão na ficha. O arquivo traz cadastro, matrículas, graduações, cobranças, pagamentos e aceites. Tudo vai para a auditoria.
- **RN-LGP-05.** Exclusão a pedido: o pedido feito no portal vira uma solicitação para cada organização ligada à conta, que anonimiza os dados em até 15 dias. Só é possível anonimizar aluno inativo ou ex-aluno sem débito. O financeiro fica guardado sem identificação. Anonimizar encerra o acesso do aluno e fecha os pedidos do portal abertos. O login é apagado, e o e-mail fica livre, quando não sobra vínculo ativo ou pendente, cadastro de aluno por anonimizar em outra academia, vínculo de equipe, mesmo encerrado, nem cadastro de academia em andamento (RN-CAD-03). A foto da conta é apagada com o login. O responsável que fica sem nenhum aluno na academia segue a mesma regra.
- **RN-LGP-06.** Anonimizar substitui nome, CPF, e-mail, telefone, endereço, nascimento (mantém só o ano), foto e contatos por valores sem identificação, de forma irreversível, com confirmação digitada. O arquivo do comprovante da graduação de origem é apagado; a graduação fica, sem o comprovante. O nome e o endereço também saem das mensagens e notificações guardadas na academia. A auditoria não é alterada (RN-AUD-01).
- **RN-LGP-07.** Aula experimental não convertida é anonimizada no prazo da organização (padrão 6 meses). O prazo conta do dia do pedido, na data da unidade; se a aula foi realizada ou a pessoa faltou, conta do dia da aula. Saem nome, celular, nome e idade da criança e mensagem; ficam unidade, modalidade, períodos, origem, situação e datas. Não é anonimizado o pedido com aula marcada, o que virou matrícula, nem o que tem matrícula com o mesmo celular, do aluno ou do responsável, em até 60 dias (RN-AEX-06), enquanto o aluno não for anonimizado. Uma rotina diária anonimiza, sem volta, e grava na auditoria só os identificadores; sem um prazo válido ela não anonimiza, e não roda enquanto a organização está Suspensa, Cancelada ou Encerrada. (Decisão do agente, issue 1197.)
- **RN-LGP-08.** Arquivo de importação é apagado em até 30 dias. Uma rotina diária apaga do armazenamento e do registro o arquivo com 30 dias ou mais; o que falhar é tentado de novo no dia seguinte.
- **RN-LGP-09.** Depois do cancelamento da assinatura, a exportação fica disponível por 30 dias; depois os dados da organização são apagados. Encerramento da plataforma: aviso de 60 dias com exportação durante todo o período. A rotina que apaga ainda não existe: espera a decisão do dono (issue 1197). Até lá, os dados da organização encerrada continuam guardados.
- **RN-LGP-10.** O acesso de suporte da plataforma segue `17` e consta no contrato de tratamento de dados.
- **RN-LGP-11.** Logs técnicos sem dado sensível, guardados por 30 dias.
- **RN-LGP-12.** Existe um procedimento escrito para incidente de segurança, com quem avisa as organizações e em quanto tempo (documento operacional, fora do código: `docs/operacao/incidente-de-seguranca.md`). O Dono da plataforma avisa o Coordenador de cada organização afetada em até 24 horas depois de confirmar o incidente que envolve dado pessoal.
- **RN-LGP-13.** Comprovante de graduação de origem enviado e não usado é apagado do armazenamento depois de 24 horas. Não é apagado o que uma graduação referencia, nem o citado em um rascunho de matrícula enquanto o rascunho existir. A rotina roda de hora em hora, grava na auditoria de cada organização só a quantidade e tenta de novo o que falhar.
- **RN-LGP-14.** O rascunho de matrícula (RN-MAT-24) sem gravação há mais de 30 dias é apagado; cada nova gravação reinicia o prazo. Uma rotina diária apaga, organização por organização, e grava na auditoria de cada uma só a quantidade, sem CPF nem conteúdo; o que falhar é tentado de novo na rodada seguinte.

Os prazos desta seção são decisões de produto e precisam da confirmação de um advogado antes de entrar nos Termos.

## Requisitos

- **RF-AUD-01.** Configurações › Dados e segurança › Auditoria: lista com quando, quem (nome e perfil), o que aconteceu e onde. Filtros por período, pessoa e área (Alunos, Financeiro, Agenda, Comunicação, Configurações, Acesso).
- **RF-AUD-02.** O painel do registro mostra o valor antes e depois de cada campo, o motivo e o atalho para o item.
- **RF-AUD-03.** Exportar a auditoria filtrada em CSV (vai para a própria auditoria).
- **RF-LGP-01.** Botão "Baixar meus dados" em Minha conta › Privacidade, para qualquer conta, e "Baixar dados do aluno" na ficha (RN-LGP-04). Para quem não é aluno nem responsável, o arquivo traz a conta (nome, e-mail, telefone, foto), os vínculos, os consentimentos e os acessos registrados; para aluno e responsável, o que a RN-LGP-04 lista. (Alterado em 19/11/2026: antes só no portal.)
- **RF-LGP-02.** "Excluir minha conta" no portal, explicando o que acontece em cada organização (RN-LGP-05).
- **RF-LGP-03.** Pedidos de exclusão aparecem no "Precisa de atenção" com o prazo de 15 dias.
- **RF-LGP-04.** "Anonimizar aluno" na ficha, com confirmação digitada.

## Pronto quando

- Não existe rota nem tela que edite ou apague registro de auditoria.
- Cada tipo de alteração dos outros módulos aparece na auditoria (teste que percorre as ações).
- Um aluno anonimizado não aparece em busca por nome, CPF, e-mail ou telefone, e os totais financeiros continuam batendo.
