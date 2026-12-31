# 1277 — Separar "Bloquear" de "Pausar" no aluno

Origem: issue #1277. Branch: `item/1277-bloquear-e-pausar`, sobre a #1289, que traz a #1269, a #1270, a #1274, a #1275 e a #1276.
Tempos: construir sem medida (sessão com compactação). Arquivos contáveis sobre a #1289: 113 (sem imagens, especificação de item e OpenAPI)

<!-- Plano aprovado fora do repositório; aqui ficam o resumo, as decisões e a prova. -->

## 1. Objetivo

A gestão bloqueia quem deve ou pediu para parar de treinar e pausa quem vai ficar um tempo fora e volta, sem perder o lugar na turma.

Fora do escopo: a conta da volta (#1276), o desenho dos e-mails (#1289), filtro e relatório de pausados, histórico de pausas em tela.

## 2. Requisitos

- RN-INA-04, 06, 07 (retirado), 08 e 13; RF-INA-01 e 02; RN-MAT-04; RN-CHK-05; RN-COB-04; RNF-47, 57 e 63.

## 3. Critérios de aceite

- CA1: "Inativar" do aluno vira "Bloquear", com os motivos pedido do aluno, financeiro e outro; reativar não espera e vale para vários.
- CA2: as cobranças vencidas de vários alunos marcados são canceladas de uma vez, com o total conferido.
- CA3: a modalidade pausada é uma situação própria: o aluno fica Pausado quando não tem ativa nem bloqueada, guarda a turma e não aparece como ativo nela.
- CA4: o Professor não sabe se é pausa ou bloqueio; o motivo da pausa só a gestão lê, e some na anonimização.
- CA5: a gestão pausa, muda a data e o aluno volta sozinho, com as cobranças da pausa (etapas 3 e 4).
- CA6: função "Pausa de aluno" desligada de início; telas da gestão e do portal (etapas 4, 6 e 7).

## 4. Plano técnico

- **Dados:** `V168__paused_modality`: situação `PAUSED`, tabela `enrollment_pause` (RLS forçada, sem `DELETE` para a aplicação, uma pausa aberta por modalidade), `charge.pause_id` e os tipos novos de e-mail, Aviso e sino nas restrições. Sem seed.
- **Situação do aluno:** alguma ativa → Ativo; senão, alguma bloqueada → Inativo; senão, alguma pausada → Pausado; senão, Ex-aluno.
- **Servidor:** `ManualDeactivation` (bloquear e reativar, um ou vários; `bringBack` é o ponto em que a volta muda), `billing/AccumulatedCharges`; consultas de lista, ficha, turma, portal, exportação, anonimização e reajuste.
- **Telas que este item pode mudar:** ficha do aluno (Matrícula, Bloquear, Reativar, Pausar), lista de alunos (selo, barra de seleção e janelas), Atrasos (menu do alerta), Configurações › Funções, lista da turma e da aula, portal (moldura, carteirinha, Financeiro, Avisos) e auditoria.

## 5. Tarefas

- [x] Etapa 1: Bloquear no lugar de Inativar, sem espera, reativar em grupo e cancelar acumuladas em grupo (servidor, contrato, mocks e textos).
- [x] Etapa 2: situação Pausada no banco e nas consultas.
- [x] Etapa 3: pausar, mudar data e cobranças da pausa (encerrar a pausa ao encerrar a modalidade; "Não serão cobrados" com o motivo da pausa; valor menor na geração e na troca do dia de vencimento; prévia e total da reativação em grupo, sobre a conta da volta da #1276).
- [x] Etapa 4 (parte): volta na data, Avisos, sino e função Pausa.
- [x] Etapa 4 (e-mails): e-mail ao pausar e na véspera da volta, e a cobrança da volta na hora dos lembretes, sobre a #1289.
- [x] Etapa 5: contrato, isolamento e dados pessoais.
- [x] Etapa 6: telas da gestão (ficha, lista, Atrasos e Funções).
- [x] Etapa 7: portal do aluno pausado.
- [x] Etapa 8: ponta a ponta e imagens.

## 6. Decisões

- **D1:** função desligada não solta os pausados: voltam na data (exceção à RN-ORG-18).
- **D2:** mensalidade aberta que vence na pausa vem marcada para cancelar; "Manter" é possível.
- **D3:** o valor menor é em reais por mensalidade, maior que zero e menor que a atual.
- **D4:** quem pagou o menor e volta no meio do período não paga diferença.
- **D5:** com dívida antiga, aviso no dia seguinte à volta e bloqueio 6 dias depois dela.
- **D6:** adia-se até 6 meses contados do dia da mudança.
- **D7:** motivos de Bloquear: pedido do aluno, financeiro e outro.
- **D8:** quem tem pedido de encerramento aberto não é pausado.
- O código de auditoria `student.modality_inactivated` fica; muda só o texto.
- Para o Professor, a lista da turma devolve a pausada como `blocked`, com o mesmo aviso neutro.
- A exportação dos dados leva as pausas com o motivo, também no download do portal: é dado do próprio titular.
- O pedido de encerramento de uma modalidade pausada é aceito pelo portal; atendido, a pausa fecha (`ended_how = 'CLOSED'`). Trocar de turma, plano ou nova modalidade não oferecem a pausada.
- O motivo da pausa não vai para a auditoria: lesão e gestação são dado de saúde.
- Mudar a data e voltar não mandam e-mail, só Aviso no portal.
- O e-mail da pausa sai um por pessoa que paga, pela fila e depois de gravar (no lote de irmãos, um só, com a lista).
- O e-mail da véspera sai na hora dos lembretes, um por pessoa que paga, e ganha Aviso no portal (`PAUSE_EVE`), porque a RN-COM-11 pede que o que vai por e-mail apareça nos Avisos. Não sai no dia em que a pausa começou; data mudada avisa de novo (voltar a uma data já avisada, não).
- A cobrança da volta sozinha só é avisada (portal e e-mail) na hora dos lembretes da unidade; a volta lançada pela gestão avisa na hora, como as demais.
- Quem está pausado não recebe aviso de bloqueio nem mensalidade nova sem cobrança; a dívida anterior, as cobranças mantidas e a mensalidade menor continuam com os lembretes de sempre.
- O Aviso de modalidade pausada nasce no portal, mas o portal reduzido esconde os Avisos: quem está com tudo pausado os lê ao voltar.
- **Fim do período pago** (revisão do servidor, 31/12/2026): pausas sem cobrança se somam, cada uma contra o fim já empurrado, e conta até a volta mesmo quando a pausa passa do fim. A alternativa, parar no fim do período (`min(volta, fim)`), perdia os dias pagos e não usados, porque eles ficariam dentro da própria pausa; a RN-INA-13 pede os mesmos dias. A volta (da pausa ou de um bloqueio) não cobra dia que está no trecho empurrado. Limite conhecido: renovação gerada antes da pausa, mantida e ainda em aberto na volta não anda.

Desvio do plano: `api()` ganhou `readOnly` para o POST que só calcula (as três prévias em grupo). Sem isso a prévia invalidava todas as consultas, inclusive a própria, e se refazia sem parar.

## 7. Prova

Etapas 1 e 2 (31/12/2026), só o que rodou:

- `npm run typecheck`, `npx eslint` dos arquivos alterados e `npm run test:estrutura` (56 arquivos, 1079 testes): verdes.
- Vitest dos arquivos do item e de `src/mocks`, `src/i18n` e `src/components/ui`: 135 arquivos; as 6 falhas da etapa 2 (chaves novas do contrato e códigos de Aviso) foram corrigidas e os 4 arquivos rodaram de novo (36 testes).
- Back-end: `ContractRoutesTest` e `OpenApiContractTest` verdes; `PausedSituationIT` (5), `ManualDeactivationIT`, `ManualReactivationIT`, `AccumulatedChargesIT`, `MigrationIT`, `OrganizationScopeCatalogIT`, `SeedDataIT` e os ITs de lista, ficha, turma, portal, exportação, anonimização e reajuste: verdes (o `StudentSimpleListIT` depois de incluir o campo `paused` no esperado).
- JaCoCo parcial: `AccumulatedCharges`, `ManualDeactivation`, `Repricing` e as rotas novas do `ChargeController` sem linha descoberta.
- Não rodaram: suíte inteira (só CI), e2e e visual (as imagens saem no fim do item).

Etapas 3 a 8 e a junção com a #1289 (31/12/2026), só o que rodou:

- `npm run typecheck`, `npx eslint` dos arquivos alterados, `npm run test:estrutura` (56 arquivos, 1091 testes), `npm run build` e `bash infra/scripts/numeracao.sh`: verdes.
- Vitest de `account`, `announcements`, `charges`, `portal-requests`, `students`, `units`, `src/mocks` e `src/i18n` (163 arquivos, 1633 testes), e `auditoriaCampos` com `casos.test.ts`: verdes. Cobertura do front: `AlertModalityDialog` e `OverdueRows` com 100% das linhas.
- Back-end: unitários e 1040 ITs das classes de pausa, bloqueio, volta, e-mail, cobrança, portal, matrícula, lista, início e migração; a única falha (`ManualReactivationIT` esperava o e-mail de reativação que a #1289 tirou) foi corrigida e rodou de novo com o `PauseIT`; o `PauseIT` rodou mais uma vez com o caso de falha da véspera: verdes.
- JaCoCo parcial (soma das execuções acima): nenhuma linha nova em relação à #1289 sem cobertura.
- E2e (ficha, bloqueio, alunos, pausa, portal, agenda, cobranças, comprovantes, configurações e funções): 135 testes, 128 passaram. Dos 7, 2 eram do `pausa.spec.ts` (a matrícula passou a pedir o total das cobranças, #1270), corrigidos; 5 foram tempo esgotado sob carga. Os seis arquivos afetados rodaram de novo: 47 de 47.
- Visual: casos das telas do item gerados de novo no container (144); depois da junção mudou só `ficha-aluno-pausar` (a prévia simulada deixou de contar na volta a mensalidade que a pausa cancela). Imagens principais abertas e conferidas.
- Não rodaram: `mvnw verify` inteiro com a trava do JaCoCo, `test:cov`, e2e e visual inteiros e o gitleaks (CI).

Revisão do servidor e junção com o `c11f4926` da #1289 (31/12/2026). Rodada de correção 1, causa: produto (duas pausas sem cobrança no mesmo período pago perdiam dias, e a volta cobrava dias já empurrados).

- Testes novos no `PauseIT`: três vermelhos antes (fim em 31/03 em vez de 05/04; volta cobrando 28 e 27 dias dentro da extensão) e verdes depois; casos da conta em `EnrollmentScheduleTest`.
- `mvnw verify` inteiro em contêiner: 2573 ITs e 451 unitários, 1 falha, `EnvironmentGuardIT.refusesBeforeMigrating`, do ambiente (o banco de teste aparece como `172.17.0.1` e a guarda não o toma por local). Como a falha interrompe o Maven antes da trava, `jacoco:report` e `jacoco:check` rodaram à parte sobre a mesma execução: todas as metas cumpridas, e nenhuma linha nova em relação à #1289 sem cobertura.
- Cobertura do front: `AlertModalityDialog` e `OverdueRows` com 100% das linhas (`src/features/charges`, 205 testes).
- Visual: comparados 619 casos das telas que mostram texto ou moldura tocados (fichas, alunos, cobranças, início, configurações, portal, notificações); 14 divergiam, todos pelo botão "Inativar" que virou "Bloquear" atrás de um diálogo ou na barra da seleção (`aluno-encerrar-modalidade*`, `aluno-trocar-plano`, `aluno-trocar-turma*`, `ficha-mudar-dia`, `cobranca-avulsa-varios`, 1440 nos dois temas). Regerados e abertos.
