# 18 · Cadastro da organização e boas-vindas

Entrega 1 · Fase 18 · Depende de: 01, 02, 16 · Código: CAD

## Objetivo

A organização se cadastra, paga, configura e começa a usar sem ajuda da equipe.

## Fluxo

1. Formulário em `ctcore.com.br/cadastro`: nome da academia, CNPJ ou CPF do titular, nome do responsável, e-mail, telefone celular, senha, quantidade aproximada de alunos (só informação, não muda o preço), modalidades oferecidas, cidade e UF, como conheceu a ctcore e cupom (opcional, RF-PNL-12).
2. Confirmação do telefone por código SMS e do e-mail por link. **Sem SMS na 1.0** (pendência P9): só o e-mail é confirmado; o telefone vale sem confirmação até a conexão real de SMS (#177).
3. Aceite dos Termos de uso, do contrato de tratamento de dados e da política de privacidade.
4. Primeira fatura: a base, com o desconto do cupom, se houver (RN-ASS-25), e pagamento na página do Mercado Pago (RN-ASS-06). Cadastro com boleto pendente não é apagado antes de o boleto vencer. Até o pagamento, o que existe é só o cadastro pendente (estado "aguardando pagamento"); nenhuma organização nem assinatura é criada (RN-CAD-04). Fatura zerada: RN-CAD-09.
5. Com o pagamento confirmado: a organização nasce com uma unidade e as configurações padrão, a conta vira Coordenador e a assinatura fica Ativa com a primeira fatura quitada; o Coordenador entra e configura as duas etapas no primeiro acesso.
6. Assistente de configuração.
7. Lista "Primeiros passos" no Início, até tudo estar feito.

## Regras

- **RN-CAD-01.** O formulário tem limite por IP e desafio invisível.
- **RN-CAD-02.** CNPJ ou CPF já cadastrado gera aviso e não cria segunda organização sem confirmação. A conferência é feita no envio do formulário e de novo antes de cobrar: se outra organização com o mesmo documento nasceu nesse meio-tempo, o pagamento é recusado até a pessoa confirmar, e o cadastro não recebe lembrete. Se o dinheiro já estava a caminho (link aberto ou boleto gerado antes), a segunda organização não nasce e o pagamento vira divergência no painel, para devolução. CNPJ ou CPF que já recebeu reembolso pode assinar, mas não recebe outro reembolso, e o painel é alertado. (Issue 1175.)
- **RN-CAD-03.** Se o e-mail já tem conta, o cadastro usa a mesma conta e cria só o vínculo de Coordenador; a senha de quem já tem senha não muda. Conta que nunca teve senha (convite de outra academia não aceito) passa a ativa com a senha digitada no cadastro, só depois de o e-mail ser confirmado e de a organização nascer; o convite da outra academia continua valendo e é aceito com essa senha (RN-ACE-07). Conta desativada e conta de quem está ativo na equipe da plataforma (RN-PNL-10) não abrem academia: o pagamento é recusado antes de cobrar, com a mesma resposta, sem dizer o motivo. A tela final explica qual senha usar com o mesmo texto para todos, sem dizer se a conta já existia. (Issues 1175, 1136 e 1199.)
- **RN-CAD-04.** A organização só fica ativa depois do primeiro pagamento. Sem pagamento em 7 dias, o cadastro é apagado, com lembretes no 1º e no 5º dia; com dinheiro a devolver, é apagado depois da devolução.
- **RN-CAD-05.** Assistente com sete etapas, todas podem ser puladas, e ele guarda onde parou: 1) organização e primeira unidade (nome, logo, endereço, contato; sem cor própria, RNF-22); 2) modalidades; 3) faixas etárias e graduação; 4) professores e turmas; 5) planos (depois das turmas, porque a frequência oferecida depende delas, RN-PLA-02); 6) alunos (manual ou importação); 7) pagamento (conectar Mercado Pago e chave Pix). O que faltar vira "Primeiros passos".
- **RN-CAD-06.** Tudo o que o assistente pergunta continua editável em Configurações.
- **RN-CAD-07.** E-mails de boas-vindas ao Coordenador: dia 0 (boas-vindas e primeiros passos), dia 2 (cadastrar turmas e planos) e dia 5 (conectar o Mercado Pago). Cada um só sai se o passo ainda não foi feito.
- **RN-CAD-08.** O cupom é conferido ao ser digitado (existe, ativo, dentro da validade e do limite de usos, ainda não usado pela organização). Cupom inválido mostra o motivo e não impede o cadastro sem cupom. O uso só conta depois do primeiro pagamento. O limite de usos e o uso anterior pelo mesmo documento são conferidos de novo antes de pagar: se o cupom não vale mais, nada é cobrado até a tela mostrar o valor sem o desconto. Link de pagamento ou boleto já aberto mantém o valor com desconto, então o limite pode ser passado por quem já estava pagando. Desativar o cupom ou vencer a validade não tira o desconto de quem já o informou (RF-PNL-12). (Issue 1175.)
- **RN-CAD-09.** Fatura de R$ 0 (cupom de 100%, ou cupom fixo de valor igual ou maior que a base): não gera cobrança nem pede meio de pagamento; ao aceitar os documentos a organização é criada, a primeira fatura nasce quitada e o uso do cupom passa a contar (pendência P7, opção recomendada). O valor cobrado é o da tabela de preços do dia da cobrança e fica gravado com ela: se o pagamento só for confirmado depois (como no boleto), a fatura nasce com esse mesmo valor.

## Requisitos

- **RF-CAD-01.** Formulário de cadastro com validação de CNPJ/CPF, telefone e senha (RN-ACE-08) e o campo de cupom (RN-CAD-08).
- **RF-CAD-02.** Telas de confirmação de telefone e de e-mail. O código SMS vale 10 minutos, pode ser reenviado após 60 segundos, até 3 vezes; depois disso, a pessoa espera 1 hora ou fala com o suporte. A mesma regra vale no autocadastro e na troca de telefone pelo portal. **Sem SMS na 1.0** (pendência P9, issue 147): só o e-mail é confirmado, por link que vale 24 horas e confirma uma vez só. Aberto de novo depois da confirmação, o link leva à etapa seguinte. Vencido ou trocado por um mais novo, com o cadastro ainda aberto, oferece o reenvio para o mesmo e-mail (issue 1199); o reenvio do e-mail segue a mesma forma (60 segundos, até 3 reenvios, depois 1 hora contada do último envio). A tela e o código SMS entram com a conexão real de SMS (#177).
- **RF-CAD-03.** Tela de aceite e de pagamento da primeira fatura, com a base, o desconto do cupom (tipo, valor e por quantos ciclos) e o total (RN-ASS-25). Os Termos de uso, o contrato de tratamento de dados e a política de privacidade podem ser lidos antes do aceite, que guarda a versão vista; se uma versão nova saiu depois de a tela abrir, o pagamento é recusado e a tela mostra os documentos atuais (RF-PNL-07). Se o CPF ou CNPJ virou academia nesse meio-tempo, a tela pede a confirmação da RN-CAD-02; se o cupom não vale mais, diz o motivo e mostra o total sem o desconto antes de cobrar (RN-CAD-08).
- **RF-CAD-04.** Assistente em etapas com progresso, "Pular" e "Continuar depois".
- **RF-CAD-05.** Checklist "Primeiros passos" no Início do Coordenador e do Administrador da unidade, com "x de y", os passos feitos marcados e o atalho de cada pendente. É calculado dos dados atuais (sem guardar "feito" nem permitir dispensar) e some com tudo feito. O Coordenador vê, nesta ordem: dados da unidade (endereço e telefone ou e-mail), logo, modalidades, planos, professores, turmas, alunos, conta de recebimento (conectada ou "não usar pagamento online"), chave Pix e Administradores (ativo ou convidado, RN-ORG-07). O Administrador vê dados da unidade, planos, professores, turmas, alunos e chave Pix, só nas unidades do vínculo. Plano, professor e turma inativos não contam. Nos passos de unidade, dados, recebimento, chave Pix e Administradores pedem todas as unidades no alcance; planos, professores, turmas e alunos, ao menos uma. A ficha da organização no painel da plataforma mostra a mesma lista com a visão do Coordenador, sem atalhos (RF-PNL-03).

## Pronto quando

- Uma organização nova consegue sair do cadastro e cobrar o primeiro aluno sem falar com a equipe (teste ponta a ponta em sandbox).
- Um cadastro sem pagamento some no 7º dia.
