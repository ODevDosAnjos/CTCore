# 1189 — Anonimizar o aluno também encerra o acesso e apaga o login que ninguém mais usa

Origem: issue #1189 (épico #1170, achados COM-08 e COM-09). Branch: `item/1189-anonimizar-login`, a partir de `epico/1170-correcoes`.
Tempos: especificar 5 min · construir cerca de 25 min (2 rodadas, com a correção da revisão) · verificar — (testes só no PR final do épico) · entregar —

## 1. Objetivo

Anonimizar um aluno encerra o acesso de portal dele e o dos responsáveis que ficam sem aluno, apaga o login de quem não usa mais o sistema em papel nenhum e academia nenhuma, e fecha os pedidos do portal que ficariam na fila.

Fora do escopo: o cadastro do responsável na academia (nome, CPF e celular), que não muda (D1); registros antigos da auditoria (RN-AUD-01); o arquivo do comprovante de pagamento, que é documento financeiro; aula experimental (RN-LGP-07); quem foi anonimizado antes deste item, porque a ligação com a conta já foi desfeita.

## 2. Requisitos

- R1 (COM-08): encerra o vínculo de Aluno, pendente ou ativo, e cancela o convite aberto.
- R2 (COM-08): conta sem outro uso é apagada na mesma transação. Conta com outro uso não muda.
- R3: o responsável ligado ao aluno que fica sem nenhum aluno na academia segue a mesma regra. O cadastro dele não muda.
- R4 (COM-09): os pedidos do portal abertos do aluno são fechados.
- R5: mensagens e notificações guardadas na academia não mantêm o nome nem o endereço do aluno.
- R6: especificação, contrato e o texto da janela dizem o que acontece.

"Uso" é qualquer uma destas situações, em qualquer academia: vínculo pendente ou ativo; vínculo de Coordenador, Administrador ou Professor, mesmo encerrado; cadastro de aluno por anonimizar ligado à conta, direto ou como responsável; linha em `platform_staff`; cadastro de academia (`signup`) ainda não ativado, ligado à conta ou com o mesmo e-mail, mesmo vencido.

## 3. Critérios de aceite

- CA1 (R1, R2): ex-aluno com convite aceito, sessão, duas etapas, aparelho e links: o vínculo termina, a conta fica desativada e sem identificação, as tabelas do login ficam sem linhas dela, a sessão recebe 401 e o login responde como e-mail inexistente. Vale também para convite nunca aceito e acesso encerrado pelo prazo.
- CA2 (R2): cobrança, pagamento, recibo e aceite do termo continuam; o mesmo e-mail convida uma conta nova.
- CA3 (R2): cada outro uso preserva o login, e nenhuma linha da outra academia muda.
- CA4 (R2): de duas academias, a última a anonimizar apaga o login, também quando as duas anonimizam ao mesmo tempo.
- CA5 (R3): só o responsável que ficou sem aluno perde acesso e login; cadastro e recibo não mudam; antigo pagador já desligado não é tocado.
- CA6 (R3): o mesmo CPF pode ser ligado de novo e convida uma conta nova; nada é enviado nem mostrado com o endereço `.invalid`.
- CA7 (R4): pedido aberto fica Fechado, sai da fila e entra na auditoria, sem e-mail; o já decidido não muda de situação.
- CA8 (R5): o nome sai das notificações do aluno e do corpo das mensagens guardadas, só na própria academia; as de outra pessoa com o mesmo nome não mudam.
- CA9 (R2): a auditoria e a resposta são iguais com e sem a pessoa em outra academia.
- CA10: qualquer erro, inclusive ao conferir a outra academia, deixa tudo como estava.
- CA11 (R6): especificação, OpenAPI e texto da janela descrevem R1 a R5.
- CA12 (R2): o arquivo da foto da conta sai com o login, só depois do commit; fica quando o login fica ou a transação desfaz.

## 4. Plano técnico

- `student/AccountErasure.java` (nova): trava a conta, confere os usos (lendo cada academia no escopo dela), volta ao escopo de quem chamou e só então apaga. A linha da conta fica, porque pagamento, aceite e auditoria apontam para ela; `DEACTIVATED` já é recusado no login, na sessão, na nova senha e no convite. Devolve o nome do arquivo da foto, lido na mesma trava, para `StudentAnonymization` apagar depois do commit.
- `student/StudentAnonymization.java`: fecha os pedidos com `PortalRequests.closeOpenOfStudent`, que usa o mesmo trecho do `closeOpen` por modalidade (#1181), encerra os vínculos com `StudentAccess.close` e chama `AccountErasure` por último, em ordem de conta.
- Leitores do e-mail do responsável: quase todos partem de `student_guardian` e não alcançam quem ficou sem aluno. Filtram a conta desativada os que partem de outro registro: `PaymentConfirmations` (recibo e recusa a quem iniciou o pagamento), `PaymentProofs` (recusa do comprovante), `PortalRequests` (resposta do pedido) e `GlobalSearch` (pagador gravado na cobrança).
- Sem migração. Tela que este item muda: a janela "Anonimizar Aluno" (só o texto). MSW: nada muda.

## 5. Tarefas

- [x] T1: `AccountErasure`, acesso e login do aluno — cobre CA1 a CA4, CA9, CA10, CA12.
- [x] T2: responsáveis e leitores do endereço — cobre CA5, CA6.
- [x] T3: pedidos, mensagens, notificações, especificação, contrato e texto — cobre CA7, CA8, CA11.

## 6. Decisões

- D1 (coordenação): o cadastro do responsável não é anonimizado: ele não pediu e não tem volta. Mantém a D1 do item 120.
- D2: vínculo de equipe encerrado preserva o login, porque a auditoria e as baixas mostram o nome pela conta.
- D3: cadastro por anonimizar em outra academia preserva o login; a última academia apaga.
- D4: pedido aberto fica "Fechado", sem e-mail.
- D5: o responsável que perde o acesso não recebe e-mail.
- D6: conta apagada é conta sem identificação e desativada, com o e-mail livre.
- D7: texto da janela: "O acesso ao portal termina, também o do responsável que ficar sem aluno, e o login é apagado se não for usado em mais nada."
- D8 (construção): apagar o login não gera registro próprio na auditoria. Gravar só quando apaga diria à academia se a pessoa usa outra. Ficam `student.anonymized`, `link.ended` e `portal_request.closed`.
- D9 (construção): `login_attempt` não é apagada: perde o e-mail e o aparelho e continua contando na trava por IP (RN-ACE-10).
- D10 (construção): conta sem vínculo nenhum na academia fica: é estado inesperado, e na dúvida o login fica.
- D11 (construção): o corpo de mensagem não tem o identificador do aluno, salvo os lembretes de cobrança. Os outros são achados pelo nome completo, só se ninguém mais da academia tem esse nome (ou um nome que o contenha) e se ele tem mais de uma palavra.
- D12 (revisão): cadastro de academia em andamento preserva o login, sem olhar o vencimento. Sem a conta ele não ativa, nem depois de pago. O já ativado não conta: vale o vínculo de Coordenador.

## Construção

- Testes em `StudentAnonymizationAccessIT` (novo, 17 casos) e um caso em `CheckoutFlowIT`. **Escritos e não executados**; rodam no PR final do épico. Por isso também não foi registrado que falham no código anterior.
- `AdultPortalBase.queued` deixou de ser privado, para o teste de concorrência.
- A gerar no PR final: `ficha-aluno-anonimizar` (4 imagens), pelo texto novo da janela.

### Limitações

- Nome, CPF e celular do responsável continuam na academia.
- Se a gestão tirou o acesso antes (RN-ACE-29), o cadastro já não aponta para a conta, e o login dela não é apagado.
- A auditoria mostra "Pessoa anonimizada" como autora quando o login foi apagado, e o nome quando ele ficou. O nome de quem ficou continua visível à gestão.
- Mensagem na fila que cita o aluno não muda; se o envio falhar, o corpo fica até a limpeza por prazo.
- Convite ou ligação feita no mesmo instante, em outra transação, pode apontar para a conta apagada. A gestão convida de novo.
- Cadastro de academia enviado no mesmo instante pode escapar: o formulário acha a conta, espera a trava ao gravar e fica ligado à conta apagada. O pagamento é recusado antes de cobrar (`SIGNUP_ACCOUNT_UNAVAILABLE`); um cadastro novo com o mesmo e-mail, já livre, funciona.
- Se a exclusão do arquivo da foto da conta falhar depois do commit, ele fica órfão no armazenamento: o nome não está em mais nenhum lugar e nenhuma rotina o procura.
- Mensagem guardada por outra academia com o endereço da pessoa não é apagada daqui; sai quando ela anonimizar ou na limpeza por prazo.
