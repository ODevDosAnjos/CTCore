# 1276 — Volta do bloqueio por modalidade, cobrando só os dias que faltam

Origem: issue #1276. Branch: `item/1276-volta-do-bloqueio-por-modalidade`, sobre a #1269, a #1274 e a #1275.
Tempos: construir sem medida (feito em uma sessão longa, com esperas da trava de suítes)

<!-- Plano aprovado fora do repositório; aqui ficam o resumo, as decisões e a prova. -->

## 1. Objetivo

Cada modalidade bloqueada volta quando as mensalidades e parcelas vencidas dela são pagas, e a volta cobra só os dias até o próximo vencimento do aluno, com o valor à vista antes de confirmar.

Fora do escopo: Pausar e renomear "Inativar" para "Bloquear" (#1277, que reusa o mesmo núcleo da volta), e-mail de reativação (#1289).

## 2. Requisitos

- RN-INA-05 e 06; RN-PLA-10; RN-PAG-16; RN-COB-03 (plano e benefício do dia); RN-ASS-27; RN-RSP-02.

## 3. Critérios de aceite

- CA1: devendo duas modalidades, pagar uma volta só nela.
- CA2: taxa de matrícula e avulsa vencidas não seguram o bloqueio; comprovante em conferência da própria modalidade segura.
- CA3: nenhum dia é cobrado duas vezes; mensalidade paga ou já cobrada adiante não nasce de novo.
- CA4: a conta aparece antes de confirmar na reativação manual, no registro de pagamento (um ou vários), na conferência de comprovante e no portal.
- CA5: rota nova com isolamento entre organizações e perfis, no OpenAPI e no MSW; auditoria em toda escrita.

## 4. Plano técnico

- **Conta:** `EnrollmentSchedule.onReturn` (datas) e `billing/ReturnCharges` (`quote` só lê; `create` grava a cobrança de origem `REACTIVATION`, com 5 dias de tolerância, e as datas da modalidade).
- **Volta:** `Reactivation.bringBack` é o núcleo único do pagamento e da reativação manual, com o aluno travado; `apply` escolhe a modalidade da cobrança paga; `ifPaid` é a prévia do pagamento.
- **Bloqueio:** `billing/BlockedCharges` cancela a mensalidade em aberto que ainda não começou (origem `REPLACED`, motivo `STUDENT_BLOCKED`), na tarefa de atraso e no bloqueio pela gestão.
- **Contestação perdida:** `block_from` vira hoje, `block_pause_days` 0 e `block_not_before` nulo.
- **Contrato:** `GET /students/{id}/reactivation` (novo), `POST` com `totalCents`, `GET /charges/return-preview` (novo), `returns` nas opções do pagamento do portal.
- **Sem migração e sem mudança no seed.**
- **Telas que este item pode mudar:** ficha do aluno (Reativar e Inativar), lista de alunos (Inativar em grupo), Registrar Pagamento (ficha, cobranças, fim da matrícula), Registrar Pagamento em grupo, Conferência de comprovante, portal (Pagar e Pix na chave), sino.

## 5. Tarefas

- [x] Etapa 1: conta da volta.
- [x] Etapa 2: volta por modalidade (pagamento e reativação manual).
- [x] Etapa 3: mensalidade que não começou e contestação.
- [x] Etapa 4: conta antes de confirmar (prévias, contrato, avisos).
- [x] Etapa 5: telas, simulado e textos.
- [x] Etapa 6: testes e referências visuais.

## 6. Decisões

- **D1 (muda o uso).** Ao bloquear, por atraso ou pela gestão, a mensalidade em aberto que ainda não começou é cancelada pelo sistema, sem exigir a permissão de cancelar. A academia deixa de cobrar aquele mês. Motivo: sem isso a volta cobraria dias já cobrados.
- **D2 (muda o uso).** Contestação perdida reabre a cobrança e o prazo do bloqueio recomeça naquele dia.
- **D3.** A cobrança da volta tem 5 dias de tolerância, como a primeira da matrícula.
- **D4.** A conta aparece antes de confirmar. Se a prévia do pagamento falhar, a janela avisa e não impede registrar. O link de pagamento sem login fica fora.
- **D5.** Mensalidade cancelada ou devolvida não cobre dia nenhum.
- O dia da volta é o da confirmação, no fuso da academia. A bloqueada pela gestão só volta pagando cobrança que estava vencida ou parcela.
- O que o plano dizia "Já paga até" saiu "Já cobrada até": a cobertura também vale para cobrança aberta ainda não paga.

## 7. Prova

Rodado nesta construção, em 31/12/2026 (a regressão inteira é do CI):

- Back-end, só as classes do item e as que leem ou gravam cobrança, bloqueio e lembrete: `*IT` das etapas 2 e 3; `OpenApiContractTest`, `ContractRoutesTest`, `ReminderSenderTest`, `ReturnLineTest` e `EnrollmentSchedule*Test`; `ReturnPreviewIT` e `ReturnChargesIT` (com a volta simultânea); mais 27 classes `*IT` existentes. Tudo verde.
- Cobertura: rodada com JaCoCo só do subconjunto do item, conferindo as linhas alteradas nas pastas de 100%; a única sem teste (`ReturnLine.notCharged`) ganhou o `ReturnLineTest`.
- Front-end: `npm run typecheck` e `eslint` dos arquivos alterados; `npm run test:estrutura` (56 arquivos, 1081 testes); os testes dos arquivos alterados e dos mocks de cobrança e pagamento (39 arquivos; as 7 falhas da primeira rodada foram corrigidas e os arquivos rodados de novo, verdes).
- Visual: geradas 32 referências (`ficha-aluno-reativar` e `-inativar`, `alunos-selecao-inativar` e os casos novos `ficha-aluno-reativar-ja-paga`, `cobranca-registrar-volta`, `cobrancas-pagamento-grupo-volta`, `cobrancas-conferencia-volta`, `portal-pagamento-volta`); 52 casos vizinhos conferidos sem atualizar, verdes.
- Não rodou: `mvnw verify` completo, `test:cov`, suíte inteira do front, `e2e` e suíte visual inteira.

Limitação: o botão "Enviar comprovante de Pix" direto da lista do portal não mostra o aviso de quem volta (a janela "Pagar" e o caminho por ela mostram).
