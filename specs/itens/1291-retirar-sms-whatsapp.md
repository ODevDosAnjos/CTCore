# 1291 — Retirar SMS e o que sobrou do WhatsApp

Origem: issue #1291 (épico #1296; módulos: cobranças, configurações, site), RNF-42, RN-INA-03, RF-AEX-01 e RF-CAD-02. Branch: `item/1291-retirar-sms-whatsapp`.

**Depende do PR #1262** (especificação nova, lida em `fa27561a`). Sem ele, a `dev` ainda manda enviar SMS (RN-COB-17, RN-COB-20, RN-INA-03) e prevê a volta do WhatsApp (RNF-42). Este item não toca `docs/especificacao`; o #1262 precisa entrar antes.

Tempos: especificar (plano aprovado antes, sem medida) · construir 10 · verificar 70 (regressão 70, boa parte esperando a trava das suítes pesadas)

## 1. Objetivo

O sistema não envia SMS e não tem WhatsApp. O aviso de bloqueio continua saindo por e-mail, uma vez só. Na aula experimental, o contato da unidade é o telefone em texto.

Fora do escopo: escolha de turma e aula e a tela "Confira seu e-mail" (#157); aviso do bloqueio no portal (#1288); migração de banco.

## 2. Requisitos

- R1: o aviso de bloqueio (5 dias antes) sai só por e-mail, uma vez, com ou sem telefone e com ou sem e-mail anterior aberto (RN-INA-03).
- R2: nenhum envio de SMS, porta, versão simulada, configuração nem texto de envio; nada novo grava `sms_log` nem linha `SMS` (RNF-42).
- R3: nenhum registro antigo é apagado nem some da tela: `sms_log`, `charge_reminder` e `email_message.opened_at` ficam no banco, e a linha SMS antiga continua legível.
- R4: nenhum botão, link ou texto de WhatsApp, inclusive na aula experimental (RNF-42).
- R5: na aula experimental, a falha no envio mantém o preenchido e mostra o telefone da unidade em texto; sem telefone, o aviso vem sem ele (RF-AEX-01).

## 3. Critérios de aceite

- CA1 (R1, R2): três mensalidades no prazo do aviso (com telefone, sem telefone, com e-mail anterior aberto) geram um e-mail `BLOCK_WARNING` cada, com link e "5 dias"; a segunda rodada não repete; nenhum `sms_log`.
- CA2 (R1): o aviso continua só para mensalidade e parcela de modalidade ativa, em unidade com conta conectada.
- CA3 (R2): nenhum texto de tela cita SMS fora do histórico antigo e do alerta das duas etapas; nenhum arquivo do servidor cita `SmsSender` nem `sms_log`.
- CA4 (R3): aviso antigo por SMS aparece em "Avisos Enviados" (enviado, sem telefone e limite do mês) e como último lembrete em Atrasos.
- CA5 (R4): o teste que proíbe WhatsApp vale sem nenhuma exceção.
- CA6 (R5): falha no envio mantém os campos e mostra o telefone, sem link `wa.me`; unidade fechada mostra o contato em texto.
- CA7: a aula experimental continua abrindo sem sessão, a 360 px e sem violação no axe nos dois temas.

## 4. Plano técnico

**Dados.** Sem migração: basta o código parar de gravar. Apertar o `check` de `channel` falharia onde houver linha antiga, e apagar `sms_log` descartaria registro de envio (a função da V132 também usa a tabela).

**Servidor.** Saem `billing/BlockWarningSms`, `integration/SmsSender`, `integration/simulated/SimulatedSmsSender` e `mail/EmailOpens`, o bean, a conexão `sms`, o tipo `SMS` da Caixa de saída e o texto `sms.block-warning`. `ReminderJob` deixa de chamar o SMS e de ler o fuso da unidade para ele; o envio do e-mail não muda.

**Contrato.** `SMS`, `NO_PHONE` e `SMS_LIMIT` ficam no OpenAPI, com a descrição de que só aparecem em registro antigo. Nenhuma rota muda; o MSW não muda.

**Interface.** Sai `components/WhatsAppButton.tsx`; `TrialPage` usa `trial.failedWithPhone` na falha; textos da aula experimental, do aviso do sino e do aviso fixo dos Lembretes.

## 5. Telas que este item pode mudar

| Tela | Casos visuais |
|---|---|
| Aula experimental, pública (`/aula/<unidade>`) | `aula-experimental`, `aula-experimental-enviado`, `aula-experimental-fechada` |
| Configurações › Unidade › Regras (Lembretes) | `configuracoes-unidade-regras`, `configuracoes-unidade-regras-desligado` |
| Painel do sino (texto do pedido de aula experimental) | nenhum: o caso `notificacoes` não tem esse tipo |

## 6. Decisões (aprovadas pelo dono, todas na opção recomendada)

- D1: o histórico de SMS já gravado fica visível e no contrato, com o rótulo "SMS". Alternativa: filtrar o canal na leitura, o que faria o histórico da cobrança mentir.
- D2: `EmailOpens` sai e a coluna `opened_at` fica. A classe só existia para decidir o SMS. Alternativa: deixar como código morto.
- D3: o telefone da unidade é texto simples, como no rodapé. Alternativa: link `tel:`.
- D4: o aviso fixo diz "Fixo. Vai por e-mail.". Dizer "e no portal" prometeria o que ainda não existe (RNF-57).
- D5: "Não existe código por e-mail ou SMS" (duas etapas) fica: orienta contra golpe e não oferece SMS.
- D6: nenhuma migração.

## 7. Construção

- Teste primeiro: `BlockWarningIT.emailOnlyOnce` (CA1), rodado contra o código antigo, falhou só na conta da Caixa de saída (4 mensagens em vez de 3, o SMS a mais); as conferências do e-mail já passavam.
- Servidor: os quatro arquivos apagados, `ReminderJob` (também o comentário, sem "diferença de reajuste"), integração, `application.yml`, `messages.properties`. Testes: caem `smsRules`, `openedNoticeStillSendsSms`, `monthlyLimit`, `refused` e `EmailOpensIT`; `EmailScopeIT` passa a provar a devolução da mensagem sem organização no lugar da abertura.
- Front: `TrialPage`, textos, comentário em `features/charges/types.ts`, `semWhatsapp.test.ts` sem exceções (mais os dois casos de SMS), caso novo em `ChargePanel.test.tsx` (CA4).
- Documentos: `docs/openapi.yaml`, `backend/README.md`, `docs/desenvolvimento/ambiente-local.md`, `docs/design/textos.md`, `specs/projeto.md`.
- Desvio do plano: o alerta das duas etapas é a chave `twoFactor.setup.warning` (o plano citava `account.twoFactor...`).

## 8. Verificação

Back-end (JDK 21 em container, `-Djacoco.skip=true`):

- `clean verify -Dit.test=BlockWarningIT,ReminderJobIT,MinorRecipientIT,ProofBlockDateIT,OverdueChargesIT,StudentJobsOutOfServiceIT,EmailScopeIT` → testes rápidos 380 de 380; integração 43 de 43.
- `verify -Dit.test=PaymentCasesIT,ReminderRaceIT,ChargeReminderIsolationIT,ReminderCustomTextIT,OverdueFlowIT` → 13 de 13.

Front, em `frontend/`:

- `npm run lint`, `typecheck` e `build` → ok.
- `npm run test:estrutura` → 1060 de 1060.
- `npx vitest run` de `semWhatsapp`, `auditoriaCampos`, `features/trial`, `UnitRemindersTab`, `NotificationPanel`, `ChargePanel` e `OverduePage` → 107 de 107.
- `npm run e2e:full -- aula-experimental.spec.ts` → 2 de 2; `-- configuracao-unidade.spec.ts` → 6 de 6.
- `test:visual:docker -- --update-snapshots -g "aula-experimental|configuracoes-unidade-regras"` e depois sem atualizar → 20 de 20.

Na primeira rodada dos testes do front, dois testes novos falharam por erro neles (chave do alerta das duas etapas; consulta guardada com o telefone da leitura anterior) e foram corrigidos. O e2e das configurações não começou na primeira tentativa (`EACCES`: a pasta `test-results` ficou com dono root depois do visual em container); com a posse devolvida, passou.

Referências visuais regeradas (todas conferidas imagem a imagem, antes e depois):

- `aula-experimental` (4): sai o botão, "Celular" no campo e o passo 2 novo.
- `aula-experimental-enviado` (4): texto "vai entrar em contato pelo celular".
- `aula-experimental-fechada` (4): sai o botão.
- `configuracoes-unidade-regras` e `-desligado` (8): "Fixo. Vai por e-mail."; a 390 px a página fica 16 px mais curta.

Não rodado, fica para o CI: `mvnw verify` completo com JaCoCo, `test:cov`, suíte inteira do front, e2e inteiro e a suíte visual inteira.
