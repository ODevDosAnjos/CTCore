# 17 · Painel da plataforma e suporte

Entrega 1 · Fase 17 · Depende de: 16 · Código: PNL, SUP

## Objetivo

Área da equipe da plataforma para acompanhar e administrar as organizações, atender o suporte e operar o produto.

## Papéis

| Papel | Pode |
| --- | --- |
| Dono | Tudo: preços, cupons, descontos, catálogo, modelos, recursos por organização, cortesia, suspender, reativar, cancelar organização, reembolso, ocultar unidade do diretório, gerir a equipe |
| Suporte | Ver organizações, indicadores e chamados; consultar uma organização; alterar dados só com liberação do Coordenador; transferir coordenação mediante comprovação |

Duas etapas obrigatória para os dois.

### Acesso

- **RN-PNL-10.** A equipe entra pela mesma tela de login do sistema. A conta da equipe não tem vínculo com organização e vai direto para o painel, no endereço `/plataforma` do aplicativo. As duas etapas são configuradas no primeiro acesso (RN-ACE-17). Só entra quem está ativo na equipe da plataforma, como Dono ou Suporte. O convite de organização, em qualquer papel, recusa o e-mail de quem está ativo na equipe, com a mesma recusa da conta desativada, sem revelar o motivo (issue 1115). O cadastro público também não abre academia com esse e-mail (RN-CAD-03, issue 1136). As contas de teste do seed estão no README, em "Dados fictícios". (Decisão do dono de 21/12/2026.)
- **RN-PNL-11.** Primeiro Dono: a produção nasce sem equipe. Na subida, se não existe nenhum Dono ativo, a conta do e-mail informado na configuração da hospedagem passa a ser o Dono, com senha e duas etapas definidas no primeiro acesso. A conta criada nasce sem senha: a própria pessoa a define em "Esqueci minha senha" (RN-ACE-11), sem segredo em log nem em variável. Se o e-mail já tem conta, ela vira Dono sem mudar a senha; conta desativada ou com vínculo ativo ou pendente com organização não é promovida (RN-PNL-10). Com um Dono ativo, essa configuração não faz nada. Os demais membros entram pelo convite da RF-PNL-11. Ninguém entra na equipe por alteração direta no banco. (Decisão do dono de 21/12/2026.)

## Regras

- **RN-PNL-01.** Listas e indicadores mostram só números e dados da organização. Dados pessoais de alunos aparecem apenas dentro do acesso de suporte.
- **RN-PNL-02.** Acesso de suporte: consultar uma organização não precisa de liberação; a tela mostra a faixa "Modo suporte" e tudo vai para a auditoria que o Coordenador vê.
- **RN-PNL-03.** Alterar algo dentro de uma organização exige que o Coordenador libere o acesso de suporte em Configurações › Dados e segurança › Acesso do suporte (vale 24 horas) e um motivo por ação. Sem liberação, o suporte só consulta.
- **RN-PNL-04.** Selo "Em risco", com o motivo, quando: a gestão está sem acesso há 14 dias, a fatura está em atraso, o Mercado Pago está desconectado há 7 dias, ou os alunos ativos caíram 20% em 2 ciclos.
- **RN-PNL-05.** Alertas: cadastro novo que repete CNPJ, CPF, telefone ou pagador de quem já teve reembolso; muitas ativações e desativações de Administrador em sequência (troca de vaga para fugir do pico, RN-ASS-22); divergências da conciliação; falhas de webhook.
- **RN-PNL-06.** Preços mudam com data de início e aviso de 30 dias às organizações.
- **RN-PNL-07.** Recursos novos nascem desligados e são ligados por organização. Um recurso com problema é desligado sem novo deploy.
- **RN-PNL-08.** O Dono pode ocultar uma unidade do diretório, com motivo e e-mail ao Coordenador. Cada resultado do diretório tem um link discreto "Denunciar", que chega aqui.
- **RN-PNL-09.** Avisos da plataforma: faixa no topo da gestão para os perfis escolhidos e, nos importantes, e-mail ao Coordenador. Alunos não recebem. Notas de versão vão para "Novidades".

### Suporte

- **RN-SUP-01.** Canal único: o chamado dentro do sistema, que registra sozinho a organização, a pessoa, o perfil, a tela de onde foi aberto e o código do erro, quando houver. Sem chat, WhatsApp nem chamada de vídeo. Com o sistema fora do ar, o contato é o e-mail do suporte da plataforma, mostrado na tela de erro do sistema (RNF-61) e nas telas antes do login. (Decisão do dono de 21/12/2026; antes, chamado e WhatsApp comercial para urgências.)
- **RN-SUP-02.** Resposta em até 1 dia útil, de segunda a sexta, das 9h às 18h. Sistema fora do ar é atendido a qualquer hora.
- **RN-SUP-03.** Antes do login, as telas mostram o contato do suporte da plataforma; depois do login, o contato da unidade (para alunos) ou o chamado (para a equipe da organização).
- **RN-SUP-04.** Primeiro o próprio usuário resolve, sem sair da tela (RNF-62). O chamado é para o que é sensível ou não se resolveu: Coordenador sem acesso, pagamento diferente do que está no Mercado Pago, pedido sobre dados pessoais (LGPD), erro que se repete. O chamado nunca pede ao usuário dado técnico: o que a RN-SUP-01 registra vai sozinho, e ele escreve só o que quiser. (Decisão do dono de 21/12/2026.)
- **RN-SUP-05.** O suporte age só pelo painel e pelo modo suporte (RN-PNL-02 e RN-PNL-03): nada de acesso remoto ao computador do cliente nem alteração direta no banco. Correção que se repete vira ação do painel. (Decisão do dono de 21/12/2026.)

## Requisitos

- **RF-PNL-01.** Início do painel com blocos escolhidos pelo Dono: receita e perda de clientes (receita mensal prevista, cadastros e cancelamentos), funil de vendas (aberturas da demonstração, cliques em "Criar minha academia", cadastros, pagos), uso do produto e saúde técnica (erros, fila de e-mails, webhooks).
- **RF-PNL-02.** Lista de organizações: nome, Coordenador, cidade, unidades, vagas de Administrador (hoje e pico do ciclo), desconto ativo, valor da fatura, situação da assinatura, Mercado Pago conectado, último acesso da gestão, data de entrada, selo "Em risco". Filtros: em atraso, cortesia, sem acesso há 14 dias, configuração incompleta, em risco.
- **RF-PNL-03.** Detalhe da organização: dados, unidades, Coordenador e Administradores (com as vagas de cada um), assinatura, desconto ativo, cupom usado no cadastro e faturas, primeiros passos concluídos, recursos ligados, chamados, auditoria de acessos de suporte.
- **RF-PNL-04.** Ações: conceder cortesia (dias), conceder, trocar e encerrar desconto (percentual ou valor fixo, por número de ciclos ou sem prazo, RN-ASS-24), suspender, reativar, cancelar, reenviar convite do Coordenador, transferir coordenação (com comprovação), registrar reembolso, ligar e desligar recursos, entrar em modo suporte.
- **RF-PNL-05.** Catálogo de modalidades e graduação padrão; pedidos de modalidade nova (só o Dono, com duas etapas). A lista mostra o nome, a graduação padrão ("N níveis" ou "Sem graduação") e quantas organizações têm a modalidade ativa. O Dono cria modalidade só com o nome (2 a 60 caracteres, único sem diferença de acento e de maiúsculas), que vale para todas as organizações sem ser ativada em nenhuma; edita o padrão de graduação (0 a 30 níveis, RN-GRA-01), e a mudança não altera as cópias já feitas. "Incluir no catálogo" cria a modalidade do pedido (ou usa a de nome equivalente) e encerra como incluídos os pedidos abertos de mesmo nome; "Recusar" encerra o pedido, que pode ser feito de novo. O pedido mostra a organização e nunca a pessoa (RN-PNL-01). Não há renomear nem excluir modalidade. (Issue 139.)
- **RF-PNL-06.** Preços da assinatura: valor da base e valor da vaga de Administrador (RN-ASS-20), cada mudança com data de início e o aviso da RN-PNL-06. Só o Dono consulta, programa e cancela. Base maior que zero e vaga de zero ou mais, ambas até R$ 10.000,00. Há no máximo um preço programado por vez; antes do início ele pode ser cancelado, com aviso aos Coordenadores, e não se edita (cancela-se e programa-se outro, com 30 dias). O preço inicial aparece como "Preço de lançamento", sem data. (Issue 140.)
- **RF-PNL-07.** Modelos: Termos de uso, contrato de tratamento de dados, política de privacidade, termo de matrícula, termo de uso de imagem, textos padrão dos e-mails (boas-vindas e textos iniciais dos comunicados; os e-mails de sistema, com link ou código, não são editáveis). Cada mudança gera nova versão. Só o Dono vê e publica. A lista mostra, por modelo, a versão atual, a data de publicação e a regra de novo aceite. Cada publicação grava uma versão imutável (número seguinte, texto, autor, data) e vai para a auditoria; texto igual ao atual ou inválido é recusado (documentos de 20 a 50.000 caracteres; matrícula e imagem de 20 a 20.000, sem chaves; e-mails com assunto de 1 a 150 e corpo até 2.000, só com os campos automáticos do modelo). Termos, contrato e privacidade nascem na versão 1, em vigor desde 01/09/2026 (o contrato é um rascunho até a revisão jurídica); os demais nascem na versão 1 com o texto inicial da plataforma. O que foi publicado passa a valer: organização sem termo próprio usa o modelo atual de matrícula e de uso de imagem, sem pedir novo aceite a ninguém; as boas-vindas e os comunicados usam o texto atual; as páginas Termos de uso e Política de privacidade do site mostram a versão atual. No cadastro, os três documentos podem ser lidos antes do aceite. Versão nova dos Termos ou do contrato pede novo aceite do Coordenador no próximo acesso (conta, versão, data e IP guardados); até aceitar, as rotas da organização ficam bloqueadas para ele, e só para ele. A política de privacidade não pede novo aceite. (Issue 141.)
- **RF-PNL-08.** Avisos da plataforma e notas de versão.
- **RF-PNL-09.** Diretório: denúncias e unidades ocultas.
- **RF-PNL-10.** Chamados: lista com organização, assunto, situação, prazo; responder (por e-mail e dentro do sistema).
- **RF-PNL-11.** Equipe da plataforma: convidar e desativar (Dono). Só o Dono vê a lista, com os membros ativos: nome, e-mail, papel, duas etapas (ativa ou pendente) e último acesso; desativados saem da lista e a história fica na auditoria. O convite leva nome, e-mail e papel (Dono ou Suporte): a pessoa passa a fazer parte da equipe na hora e recebe um e-mail. Conta nova define a senha pelo link, válido por 7 dias e de uso único (vencido, serve "Esqueci minha senha"); conta que já tem senha entra com ela. Em todos os casos as duas etapas são exigidas antes de qualquer tela do painel (RN-ACE-17). Não entra conta desativada, com vínculo ativo ou pendente com organização (RN-PNL-10), nem quem já é membro ativo; quem foi desativado pode ser convidado de novo, com o papel escolhido, e trocar o papel é desativar e convidar. Desativar tira o acesso na hora (encerra as sessões e cancela os links de senha abertos); ninguém desativa a si mesmo, então sempre sobra um Dono ativo. Convidar e desativar vão para a auditoria. (Issue 145.)
- **RF-PNL-12.** Cupons (Dono): criar, editar e desativar cupom com código (letras e números, único, sem diferença entre maiúsculas e minúsculas), tipo (percentual ou valor fixo em reais), valor, número de ciclos ou sem prazo, validade (data de fim) e limite de usos (opcional). A lista mostra os usos e as organizações que usaram. Um cupom vale uma vez por organização e só no cadastro (`18`). Depois que um cadastro usou o cupom (mesmo pendente), código, tipo, valor e número de ciclos não mudam; a validade e o limite de usos continuam editáveis. Desativar não tem volta (não há reativação) e não tira o desconto de quem já informou o cupom. O limite de usos é conferido de novo no pagamento (RN-CAD-08). Criar, editar e desativar vai para a auditoria. (Issue 1011.)
- **RF-PNL-13.** Sugestões (Dono e Suporte): lista de todas as sugestões enviadas pelas gestões (RF-AJU-06), da mais nova para a mais antiga, com a organização, a área, o texto e a data, filtro por situação e por área e paginação. A situação (Recebida, Em análise, Planejada, Feita, Não vai entrar) é trocada na própria linha, de qualquer uma para qualquer outra; a pessoa que sugeriu vê a nova situação na aba Sugestões de Novidades. O painel mostra a organização e nunca a pessoa que sugeriu (RN-PNL-01). Trocar a situação vai para a auditoria da plataforma (`suggestion.status_changed`, com a situação anterior e a nova, sem o texto); trocar para a mesma situação não grava nada. (Issue 800.)

## Pronto quando

- O Suporte não altera nada numa organização sem liberação ativa, também pela API.
- Todo acesso de suporte aparece na auditoria da organização.
- Nenhuma lista do painel mostra nome de aluno.
- A equipe muda a situação de uma sugestão pelo painel, sem script, e a gestão vê a mudança (RF-PNL-13).
