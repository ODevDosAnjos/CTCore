# 1277 — Separar "Bloquear" de "Pausar" no aluno

Origem: issue #1277. Branch: `item/1277-bloquear-e-pausar`, sobre a #1269, a #1274 e a #1275.
Tempos: construir sem medida (etapas 1 e 2 numa sessão com compactação)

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
- [ ] Etapa 3: pausar, mudar data e cobranças da pausa (encerrar a pausa ao encerrar a modalidade; "Não serão cobrados" com o motivo da pausa; valor menor na geração e na troca do dia de vencimento; prévia e total da reativação em grupo).
- [ ] Etapa 4: volta na data, véspera, Avisos, e-mails e função Pausa.
- [ ] Etapa 5: contrato, isolamento e dados pessoais.
- [ ] Etapa 6: telas da gestão (inclui Reativar e Cancelar acumuladas na barra de seleção e um aluno pausado nos cenários do mock).
- [ ] Etapa 7: portal (Financeiro do aluno pausado).
- [ ] Etapa 8: ponta a ponta e imagens.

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

## 7. Prova

Etapas 1 e 2 (31/12/2026), só o que rodou:

- `npm run typecheck`, `npx eslint` dos arquivos alterados e `npm run test:estrutura` (56 arquivos, 1079 testes): verdes.
- Vitest dos arquivos do item e de `src/mocks`, `src/i18n` e `src/components/ui`: 135 arquivos; as 6 falhas da etapa 2 (chaves novas do contrato e códigos de Aviso) foram corrigidas e os 4 arquivos rodaram de novo (36 testes).
- Back-end: `ContractRoutesTest` e `OpenApiContractTest` verdes; `PausedSituationIT` (5), `ManualDeactivationIT`, `ManualReactivationIT`, `AccumulatedChargesIT`, `MigrationIT`, `OrganizationScopeCatalogIT`, `SeedDataIT` e os ITs de lista, ficha, turma, portal, exportação, anonimização e reajuste: verdes (o `StudentSimpleListIT` depois de incluir o campo `paused` no esperado).
- JaCoCo parcial: `AccumulatedCharges`, `ManualDeactivation`, `Repricing` e as rotas novas do `ChargeController` sem linha descoberta.
- Não rodaram: suíte inteira (só CI), e2e e visual (as imagens saem no fim do item).
