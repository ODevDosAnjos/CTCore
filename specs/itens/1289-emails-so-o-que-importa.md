# 1289 — E-mails: mandar só o que importa e com os dados da academia

Origem: issue #1289 (RN-COM-10, RN-COM-11, RN-COM-13, RN-COB-17). Branch: `item/1289-emails-so-o-que-importa`, sobre a `dev` e as branches da #1269, da #1274 e da #1275.

Tempos: construir 140 min (com as provas e as esperas pela trava) · especificar: plano feito antes, não medido · verificar e entregar: ainda não rodaram

## 1. Objetivo

A pessoa recebe poucos e-mails, só os que pedem uma ação ou guardam um registro, com o nome da academia no alto e a resposta indo para ela. O resto fica nos Avisos do portal.

Fora do escopo: pausa e volta (#1277), envio real, SPF, DKIM e descadastro (#176), resumo diário da equipe (#1241), push (#178).

## 2. Requisitos

- R1: todo e-mail sai com o nome de quem fala no alto, em HTML e em texto puro; os da academia levam o nome dela no remetente e a resposta vai para o contato dela; os de cobrança têm rodapé com nome, CNPJ (ou CPF do titular), endereço e contato (RN-COM-10).
- R2: os lembretes, a cobrança nova e o aviso de bloqueio da mesma pessoa no mesmo dia saem num e-mail só; o histórico e o aviso do portal continuam por cobrança (RN-COM-11, RN-COB-17).
- R3: a cobrança nova só vai por e-mail quando nasce faltando menos de 3 dias para vencer.
- R4: recibos do mesmo pagamento à mesma pessoa vão num e-mail; a recusa vai uma vez por cobrança e dia; os bloqueios da mesma pessoa na mesma rodada vão num e-mail.
- R5: o primeiro convite do portal é também as boas-vindas; não há e-mail de boas-vindas à parte.
- R6: graduação, reativação, troca só de professor, pedido aprovado, recusado ou vencido e maioridade ficam só no portal; comunicado só vai por e-mail quando marcado "Importante".

## 3. Critérios de aceite

- CA1 (R1): dadas duas academias, quando cada uma manda um e-mail, então nome, remetente, resposta e rodapé são os da própria; nome com quebra de linha não chega ao cabeçalho; texto da academia sai escapado no HTML.
- CA2 (R2): dado um responsável com três filhos com cobrança no mesmo dia, quando a tarefa roda, então sai um e-mail com três linhas, e cada cobrança tem sua linha no histórico e seu aviso no portal; rodando duas vezes, nada repete; quem pagou antes do envio sai do e-mail.
- CA3 (R2): o aviso de bloqueio do dia abre o e-mail, dá o assunto e guarda a data anunciada; ele nunca é cortado.
- CA4 (R2): lembrete manual de cobrança que já saiu por e-mail nas últimas 24 horas dá "Enviado Há Pouco"; o manual da manhã substitui o automático do dia.
- CA5 (R3): cobrança que nasce faltando 3 dias ou mais fica só no portal ("Cobrança Nova · Portal"); faltando menos, vai por e-mail.
- CA6 (R4): duas cobranças pagas de uma vez pela mesma pessoa geram um e-mail com os dois recibos, e o lote continua contando recibos.
- CA7 (R5): o primeiro convite do aluno adulto e de cada responsável tem o assunto das boas-vindas; o reenvio é só o convite.
- CA8 (R6): cada item que saiu do e-mail continua aparecendo nos Avisos do portal.
- CA9 (R6): no comunicado e no "Avisar Turma", a caixa "Importante: enviar também por e-mail" nasce desmarcada; na aula cancelada não há caixa.

## 4. Plano técnico

- Dados: `V167__email_text_and_portal_only_notice.sql` (`email_message.body_text`; `charge_reminder.channel` aceita `PORTAL`). Sem mudança no seed.
- Envio: `mail/EmailContent`, `mail/Letterhead`, `mail/EmailLayout`, `OutgoingEmail` e `EmailSender.send(OutgoingEmail)`.
- Cobrança: `ReminderSender` agrupa por endereço; `ReminderJob` faz uma transação por pessoa, trava com `ChargeLocks.lock` e relê; se o grupo falhar, tenta uma a uma; `ChargeNoticeJob` e `OverdueCharges` usam o mesmo envio.
- Demais: recibos, recusa, comprovante, plano, bloqueio, convite, comunicado e avisos de aula.
- API: `docs/openapi.yaml` (canal `PORTAL` e descrições). Nenhuma rota nova.
- Telas que este item pode mudar: Novo e Editar comunicado, janela "Avisar Turma", Configurações da academia (Lembretes), painel da cobrança, preferências do portal, janelas de reativar, aprovar e recusar pedido e de renegociar (textos).

## 5. Tarefas

- [x] Etapa 1: migração V167, montagem, porta, remetente, texto puro e caixa de saída.
- [x] Etapa 2: lembretes, cobrança nova e manual num e-mail só, com as regras do mesmo dia.
- [x] Etapa 3: recibos, recusa, comprovante, reajuste e bloqueio.
- [x] Etapa 4: convite do portal com as boas-vindas e termo pendente.
- [x] Etapa 5: o que saiu do e-mail; avisos de aula e comunicado no servidor.
- [x] Etapa 6: contrato, telas, mocks e textos.
- [x] Etapa 7: referências visuais.

## 6. Decisões

Do plano (D1 a D7, valem como recomendadas):

- D1: o aviso de bloqueio vai no mesmo e-mail dos lembretes do dia, vem primeiro e dá o assunto.
- D2: **academia sem CNPJ mostra o CPF do titular no rodapé** (RN-COM-10; o CDC, art. 42-A, pede CPF ou CNPJ em documento de cobrança). **O CPF completo chega a todos os alunos cobrados.** Quem não quiser informa o CNPJ nos dados da academia.
- D3: aluno que faz 18 anos: o responsável não recebe e-mail, só o aviso do portal.
- D4: **o lembrete manual é recusado ("Enviado Há Pouco") se qualquer e-mail daquela cobrança saiu nas últimas 24 horas.**
- D5: com o bloqueio ligado, mesmo parado porque a conta de recebimento caiu, não há lembrete de 10 dias depois.
- D6: aula cancelada: "Avisar Turma" não oferece e-mail; o texto vai só para o portal.
- D7: bloqueio e encerramento de menor vão só ao responsável financeiro.

Da construção:

- O termo pendente não ganha aviso no portal (o portal já abre pedindo o aceite).
- "Antes" acima de 10 dias continua saindo 10 dias antes, quando a mensalidade é criada.
- Responsável que já tem conta não recebe convite nem boas-vindas ao ganhar o segundo filho.
- Os e-mails de cobrança vão pela fila (saem em até 30 segundos): se a gravação desfaz, nada sai.
- E-mail com uma cobrança só mantém o texto que já existia; com várias, lista até 10 e diz quantas faltam.
- A recusa de pagamento só se cala quando todas as cobranças da tentativa já tiveram outra recusa no dia.
- O botão do e-mail de bloqueio leva ao Financeiro do portal, não a um link de pagamento.
- A frase "a partir de" do reajuste só entra para quem não tem linha de valor ajustado e tem a próxima data conhecida.
- O aviso do portal do reajuste mantém a frase sem data ("a partir da próxima cobrança gerada"), igual para quem recebe.
- A prova da divisão entre e-mail e portal está nos testes de cada fluxo (que já provavam o aviso do portal e agora provam que não há e-mail), sem um `EmailSplitIT` à parte.
- O endereço do remetente é uma constante de teste; a configuração entra com o envio real (#176).

Da junção com a #1276 (e a #1275) e a #1270:

- A volta de quem foi bloqueado não tem e-mail próprio (RN-COM-11). A frase do que foi cobrado vai no aviso do portal; a cobrança da volta segue a regra da cobrança nova e, por vencer no mesmo dia, sai por e-mail. A janela "Reativar" passa a dizer isso.
- A cobrança só dos dias continua dizendo "Mensalidade MM/aaaa · N dias" nos e-mails, depois do primeiro nome do aluno e da modalidade.
- Quem entra com "Já treina aqui" recebe o convite sem as boas-vindas (RN-MAT-26): quem conclui a matrícula passa o sinal ao convite, do aluno adulto e dos responsáveis cadastrados nela. Responsável cadastrado antes, ou acrescentado depois, segue a regra do primeiro convite.

## 7. Prova

Rodado na construção (31/12/2026), com o Docker local e a trava das tarefas pesadas:

- Back-end: `test-compile` verde; `mvn test` com 392 testes, 0 falhas; `*IT` em várias rodadas, na última de cada classe 196 classes e 1.302 testes, 0 falhas (todas as que inserem ou leem cobrança, bloqueio ou lembrete, mais as de e-mail, convite, comunicado, aula, graduação, pedido e reativação).
- Cobertura: nenhuma linha alterada sem teste nos pacotes `billing`, `payment`, `subscription`, `deactivation`, `isolation` e `payable` (relatório do JaCoCo dessas rodadas). O limite do JaCoCo ficou desligado nas rodadas parciais.
- Front-end: `typecheck`, `lint`, `test:estrutura` (56 arquivos, 1.079 testes), `auditoriaCampos` (4) e os testes ligados aos arquivos alterados, verdes.
- Visual: 104 casos das telas do item gerados com `--update-snapshots` (todos passaram) e 4 referências novas do caso `configuracoes-lembretes-sem-bloqueio`; conferidas a olho as principais. A comparação sem `--update-snapshots` fica para a verificação e o CI.
- Não rodou: suíte inteira do front, `mvn verify` completo, e2e, suíte visual inteira e `build` (ficam para a verificação e o CI).

Arquivos contáveis (código, testes, contrato e textos): 100.

Depois da junção com a #1276 e a #1270:

- Back-end: `test-compile` verde; testes rápidos verdes; 1.100 testes de integração (e-mail, bloqueio, volta, matrícula, cadastro rápido e os das classes em conflito), com 1 falha numa asserção nova, corrigida e rodada de novo; depois do último ajuste no bloqueio, as classes de bloqueio e volta de novo, verdes.
- Front-end: `typecheck`, `lint`, `test:estrutura` (1.081), `auditoriaCampos`, os testes alterados pelos três itens (35 arquivos, 500 testes) e `numeracao.sh`, verdes.
- E2e: ficha, bloqueio, cadastro rápido, alunos, comunicados, matrícula, cobranças, comprovantes, configurações, filtros, portal, pedidos, convite, agenda, turmas, graduações e planos. Uma falha (lembretes da unidade ainda esperava o segundo lembrete depois), corrigida e rodada de novo.
- Visual: os 68 casos que os três itens mudam gerados de novo (272 passaram); ficaram as que mudaram de fato. Em `matricula-concluida-1440` a diferença local era de 1 px no menu, e ficou a referência da #1270.
