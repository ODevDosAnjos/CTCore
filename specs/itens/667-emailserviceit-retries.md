# 667 — Teste instável: EmailServiceIT.retries falha na regressão completa e passa isolado

Origem: issue #667. Branch: `item/667-emailserviceit-retries`.
Tempos: especificar 3 · construir 9 · verificar 21 (regressão 8; 1 rodada) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Confirmar que `EmailServiceIT.retries` não depende mais de ordem, carga ou data da execução, e fechar a issue com a causa registrada. A correção já está na `dev` (#690 e #590); o item não muda código.

Fora do escopo: código de produção; a troca do `delete from email_message` por `truncate` (#701); a migração de relógio dos testes (#693).

Causa (lida no código e no histórico; a primeira linha do erro original não foi anotada):

- O `EmailServiceIT` usa relógio fixo em 17/10/2026 e deixa a linha `PENDING` no banco, que é um só para toda a execução.
- Um `EmailRetryJob` agendado de outro contexto em cache usa o relógio real: para ele a linha já venceu, e ele a envia (`SENT`, `attempts` 2) antes do `runOnce()` do teste.
- Quando a issue foi aberta (20/11/2026, commit `e497f5ee`), os testes não desligavam o agendador (`matchIfMissing = true`): os contextos em cache o rodavam.
- A #690 (24/11/2026) pôs `ctcore.scheduler.enabled=false` no perfil de teste; a #590 (23/12/2026) passou a fechar, com `@DirtiesContext`, os três contextos que ainda o ligam, com a guarda `SchedulerContextTest`.

## 2. Requisitos

- R1: nenhuma tarefa agendada de outro IT altera as mensagens do `EmailServiceIT`.
- R2: `EmailServiceIT.retries` passa junto com os ITs que ligam o agendador, sem caso removido, desligado ou afrouxado.

## 3. Critérios de aceite

- CA1 (R1): dado o `retries` com uma execução extra de `EmailRetryJob` em relógio real logo depois do primeiro `send` (experimento temporário, não vai para o commit), quando o teste roda, então ele falha; sem essa execução, passa. Isso prova o mecanismo da causa.
- CA2 (R2): dado `SeedDataIT`, `DailyCatchUpIT`, `SchedulerLockIT` e `EmailServiceIT`, quando rodam juntos com os três primeiros antes (ordem `reversealphabetical`), então todos passam.
- CA3 (R1): dado o código de teste da `dev`, quando roda `SchedulerContextTest`, então passa.

O `verify` completo verde é provado pelo job `backend` do CI (AGENTS.md, "Quem roda o quê").

## 4. Plano técnico

- Dados, API, interface: não muda. Telas que este item pode mudar: nenhuma. Segurança: não se aplica.
- Código: não muda. Arquivo do experimento (temporário, desfeito em seguida): `backend/src/test/java/br/com/ctcore/mail/EmailServiceIT.java`, em `retries`, depois do primeiro `send`: `new EmailRetryJob(new EmailService(jdbc, new SimulatedEmailSender(outbox), messages, Clock.systemUTC(), metrics, 5, BACKOFF), jdbc, manager, Clock.systemUTC()).runOnce();`.
- Riscos: se o CA2 falhar, a causa é outra e o item volta para a especificação.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [ ] T1: rodar o experimento do CA1, registrar a falha e desfazer (`git diff --stat -- backend` vazio) — cobre CA1. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='EmailServiceIT#retries' -Djacoco.skip=true`.
- [ ] T2: rodar os quatro ITs juntos e a guarda — cobre CA2, CA3. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=SchedulerContextTest -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='SeedDataIT,DailyCatchUpIT,SchedulerLockIT,EmailServiceIT' -Dfailsafe.runOrder=reversealphabetical -Djacoco.skip=true`.

## 6. Decisões

- D1: fechar o item sem mudar código, porque a causa já foi corrigida na origem (#690 e #590). Alternativa: pôr o relógio do teste no futuro, como segunda defesa; rejeitada por repetir a proteção que a guarda já dá (mesma linha da D1 da #590).
- D2: não esperar a #701. O comentário do dono de 25/11/2026 pedia reavaliar depois dela; a troca da limpeza não toca esta causa (tarefa de fundo, não sobra de dados), e o comentário de dependência posterior aponta a #590, já mesclada.
- D3 (suposição): a falha original foi a tarefa de fundo descrita acima. Se o teste voltar a falhar no CI, a ocorrência vai para a issue de instabilidade aberta, com a primeira linha do erro.

## Construção

- T1 — não rodou: Docker travado (o `*IT` usa Testcontainers). O experimento do CA1 não foi aplicado; CA1 NÃO CONFERIDO.
- T2 — não rodou a parte dos ITs: Docker travado; CA2 NÃO CONFERIDO. A guarda do CA3 rodou: `./backend/mvnw -f backend/pom.xml test -Dtest=SchedulerContextTest -Dsurefire.failIfNoSpecifiedTests=false -Djacoco.skip=true` → 1 teste, 0 falhas (CA3 passa). A tarefa fica sem marcar.

Ambiente (23/12/2026): Docker Desktop aberto, mas o daemon não responde. `docker info` deu erro 500 na primeira tentativa e depois passou do tempo (`timeout`); reaberto o Docker Desktop e esperados 3 minutos, continuou sem resposta. O Docker não foi reiniciado, porque outros agentes usam a mesma máquina. Vale a regra 2 de "Autonomia": o CI do PR é a prova (job `backend`, `verify` completo).
Testes do item: só a guarda acima; nenhum IT rodou.
Desvios: nenhum no código (`git status` mostra só este arquivo).

## Verificação

### Rodada 1 — OK — 23/12/2026, estado f035d128c62b497a7b5df3099effda7ae13ed023

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | Cópia do `backend/` fora do repositório, com a execução extra em relógio real: `EmailServiceIT#retries` falhou (`EmptyResultDataAccessException`, `EmailServiceIT.row` chamado por `retries`). Sem ela, a classe passou (10 de 10, execução do CA2). |
| CA2 | PASSOU | Cópia com os dois ITs de `scheduling` movidos para o pacote `db` (só na cópia, com `DailyCatchUp.Task` e o construtor públicos), ordem real `DailyCatchUpIT`, `SchedulerLockIT`, `SeedDataIT`, `EmailServiceIT`: 47 testes, 0 falhas. Na árvore sem mudança, comando da T2: 47 testes, 0 falhas. |
| CA3 | PASSOU | `SchedulerContextTest` dentro dos testes rápidos: 244 testes, 0 falhas. |

Comandos: `./backend/mvnw -f backend/pom.xml verify -Dit.test='SeedDataIT,DailyCatchUpIT,SchedulerLockIT,EmailServiceIT' -Dfailsafe.runOrder=reversealphabetical -Djacoco.skip=true` (testes rápidos e os quatro ITs) → BUILD SUCCESS; na cópia, `verify -Dtest=NaoExiste ... -Dit.test='EmailServiceIT#retries'` → falha esperada, e o mesmo com os quatro ITs e `-Dfailsafe.runOrder=alphabetical` → BUILD SUCCESS. O Docker, travado na construção, respondeu nesta rodada. Front-end não tocado; nenhuma tela. `verify` completo com JaCoCo: no CI do PR.
Achados:
- sugestão, especificação, seções 1 e 6 (D3) — a tarefa de fundo não só envia a linha: como `created_at` (17/10) tem mais de 30 dias pelo relógio real, o `EmailRetryJob` também a apaga. O erro esperado é `EmptyResultDataAccessException`, não `attempts` 2. A causa (tarefa de fundo) se mantém.
- sugestão, especificação, CA2 e T2 — `reversealphabetical` ordena pelo nome com pacote: a ordem é `SchedulerLockIT`, `DailyCatchUpIT`, `EmailServiceIT`, `SeedDataIT`, ou seja, o `SeedDataIT` roda depois, e não antes. O critério foi provado pela cópia reordenada.
- T1 e T2 seguem sem `[x]` (a construção não rodou os ITs); as duas provas foram executadas nesta rodada.

## Entrega

- Muda: só este arquivo da especificação. Nenhum código de produto nem de teste muda.
- Causa registrada: o `EmailServiceIT.retries` usa relógio fixo e uma linha `PENDING` compartilhada; um `EmailRetryJob` agendado de outro contexto em cache usava o relógio real e mexia nessa linha. A #690 desligou o agendador no perfil de teste e a #590 fechou com `@DirtiesContext` os contextos que ainda o ligam, com a guarda `SchedulerContextTest`.
- Verificado (rodada 1, OK): CA1 e CA2 pelas cópias de prova da verificação, CA3 pela guarda (244 testes, 0 falhas). Detalhes em "Verificação".
- Limitação: o Docker não respondeu na construção, então os ITs do item rodaram só na verificação. O `verify` completo com JaCoCo é provado pelo job `backend` do CI.
- Base `dev` não avançou desde a verificação (`92968a50`), então a regressão não foi rodada de novo.
- Backlog: o repositório não tem `specs/backlog.md` (ver `AGENTS.md`, "Backlog"); o fechamento é pela issue #667, no merge.
- Closes #667
