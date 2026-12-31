# 1269 — Vencimento no dia do cadastro e mensalidade criada 10 dias antes

Origem: issue #1269 (decisão do dono de 29/12/2026), épico #1296. Branch: `item/1269-vencimento-no-dia-do-cadastro`, a partir da branch da #1268 (PR #1320, `2d52e7b1`), já com a `dev` até a V159.

Tempos: não medidos

## 1. Objetivo

O vencimento passa a ser o dia em que o aluno é cadastrado, e não um dia único da academia. A mensalidade nasce 10 dias antes de vencer, grava o período que paga, e o banco recusa dois períodos que se cruzem na mesma modalidade da matrícula.

Fora do escopo: plano de vários meses (#1271), aluno que já treina (#1270), volta proporcional do bloqueio (#1276), pausa (#1277), e-mails (#1289), ações em grupo (#1280).

## 2. Requisitos

RN-COB-01, RN-COB-02, RN-COB-05, RN-MAT-03, RN-MAT-05, RN-MAT-22, RN-PLA-10, RF-COB-03 e RF-INI-01 (texto na especificação e na issue).

## 3. Critérios de aceite

- CA1: rodar a tarefa duas vezes, ou deixá-la parada 3 dias, não cria cobrança repetida nem deixa faltar.
- CA2: aluno cadastrado no dia 29, 30 ou 31 vence no dia 28.
- CA3: nenhum período é cobrado duas vezes ao mudar o dia, acrescentar modalidade ou reabrir a matrícula.
- CA4: toda rota nova ou alterada tem teste de isolamento entre academias e entre perfis, e está no OpenAPI e no MSW.
- CA5: toda ação que altera dado grava na auditoria.
- CA6: telas com os quatro estados, a partir de 360 px, axe nos dois temas e R1 a R15.

## 4. Plano

Plano aprovado fora do repositório, com as decisões D1 a D6.

- Banco (`V161__student_due_day.sql`): `enrollment.due_day`; `enrollment_modality.next_period_start` e `next_due_on` no lugar de `next_charge_ref`; `charge.period_start`, `period_end`, `full_months` e `prorated_days`; `charge_period_once` (exclusão com `btree_gist`) e `charge_generated_once` no lugar de `charge_monthly_once`; sai `unit_settings.due_day`.
- Servidor: contas puras `DueDates`, `ProRata` e `EnrollmentSchedule`; `MonthlyCharges` é o único ponto que insere mensalidade; a tarefa roda uma transação por aluno e põe em dia o que ficou para trás; `AccessRestored` pula os vencimentos da academia parada; `DueDayChange` com as rotas `GET` e `PUT /students/{id}/enrollment/due-day`.
- Telas: matrícula, ficha (janela "Mudar dia de vencimento"), Próximas mensalidades, Início, painel da cobrança, portal, benefício e configurações.

## 5. Tarefas

- [x] Etapa 1: banco (V161), seed, `referencia.sql`. A prova da extensão num banco está pendente (seção 8).
- [x] Etapa 2: contas puras.
- [x] Etapa 3: geração, `MonthlyCharges`, `AccessRestored`.
- [x] Etapa 4: matrícula, primeira e segunda cobrança, volta de ex-aluno.
- [x] Etapa 5: prévia, cancelamento, benefício, preço, lembrete e nomes nas cobranças e recibos.
- [x] Etapa 6: mudança do dia, auditoria.
- [x] Etapa 7: contrato, especificação, telas, textos e simulado.
- [x] Testes do item (servidor, telas e simulado). Os `*IT` compilam e não rodaram.
- [ ] Imagens de referência e e2e.

Arquivos contáveis (código, testes, i18n e seed): 156.

## 6. Decisões

Aprovadas pelo usuário em 30/12/2026:

- D1: os dados fictícios mudam neste PR (`14`, `16`, `18` e `39`); o staging é apagado e recriado (segunda vez, depois da #1268).
- D2: o ex-aluno que volta com período ainda coberto não paga na volta; o dia passa a ser o da volta e a próxima leva os dias desde o fim do que já estava cobrado. Cobrança cancelada ou devolvida não conta.
- D3: "Vence nos próximos 30 dias" soma o que ainda se espera receber; a tela Próximas mensalidades ganha a linha "Já criadas".
- D4: mensalidade que nasce depois do vencimento conta o bloqueio a partir do dia em que nasceu.
- D5: sai a coluna "Diferença" das Próximas mensalidades.
- D6: quem já está matriculado fica com o dia que a academia usa hoje.

Do plano: a conta por dias arredonda uma vez, no fim; a modalidade bloqueada só recalcula a data quando volta; o dia pode mudar quantas vezes for preciso antes de a cobrança nascer.

Na construção:

- A tarefa usa uma transação por aluno; a auditoria `charge.generation_run` só é gravada quando houve algo.
- `cancelNext` recebe `dueOn` e só alcança a próxima mensalidade dentro dos 30 dias (409 fora disso).
- A volta do bloqueio mantém o período já pago à frente; os dias entre a volta e o vencimento seguem sem cobrança até a #1276.
- Academia que volta a ter acesso: os vencimentos que passaram parados não viram cobrança.
- `POST /students/{id}/modalities` (sem tela) grava as datas sem cobrar na hora.
- A mudança de dia move só modalidade ativa (inclusive com encerramento pedido) e usa o plano agendado, se houver. A bloqueada não se move, mas o dia do aluno muda.
- O painel da cobrança só de dias esconde as linhas de plano; recibo e portal levam " · N dias" no nome.
- O cartão de configurações que perdeu o dia passa a se chamar "Matrícula".
- A linha do dia nas Próximas mensalidades mostra também a data; o endereço segue `?dia=N`.
- A nota da janela "Encerrar benefício" cita a data da próxima cobrança.
- A lista de Cobranças não mostra o período.
- Sem caso visual separado para o resumo com dias: o `matricula-resumo` atual já é esse caso.

Limites conhecidos:

- No dia em que uma mensalidade nasce, a seguinte pode estar a 31 dias e não aparecer na prévia de 30 (consequência de D3).
- O preenchimento da V161 pode deixar alguns dias sem cobrança entre o último período existente e a próxima data, como o mês cheio fazia antes.
- A trava de períodos é por linha da modalidade da matrícula; entre uma matrícula encerrada e a nova, quem garante é o código (D2), com o aluno travado.

## 7. Telas que este item pode mudar

- Matrícula (resumo e concluída), ficha do aluno (Matrícula e a janela nova), Próximas mensalidades, Início do Dono, painel da cobrança, benefício (conceder, editar, encerrar), Configurações › Academia › Recebimento, portal (Meus treinos e Financeiro).

Casos visuais:

- **Mudam:** `cobrancas-previa`, `cobrancas-previa-alunos`, `cobrancas-previa-nao-cobrados`, `inicio`, `matricula-resumo`, `matricula-concluida`, `ficha-aluno-matricula`, `configuracoes-unidade-pagamentos` (e `-admin`, `-desconectado`, `-expirado`), `configuracoes-organizacao-recebimento`, `beneficio-conceder`, `beneficio-editar`.
- **Podem mudar:** `beneficio-ja-tem`, `beneficio-encerrar`, `administrador-ficha`, `cobranca-painel`, `portal-financeiro`, `portal-informacoes`, `cobrancas-atrasados`.
- **Novos, ainda sem referência:** `ficha-mudar-dia`, `cobranca-painel-dias`.
- **Saem:** nenhum.

## 8. Prova

Rodou local:

- `mvnw test-compile` (em contêiner): verde.
- `mvnw test -Dtest=ProRataTest,EnrollmentScheduleTest,ChargePricingTest,EnrollmentPreviewTest,BenefitWriteTest,UnitUpdateValidationTest,OpenApiContractTest,ContractRoutesTest`: 57 de 58 na primeira vez (o contrato tinha descrições com vírgula sem aspas); corrigido, `OpenApiContractTest` e `ContractRoutesTest` 7 de 7.
- Vitest, os 23 arquivos de teste do item, um processo: 435 de 437. Um texto esperado antigo (corrigido) e `CoordinatorHomePage` "carregando", que falhou uma vez e passou ao repetir. Os dois arquivos: 44 de 44.
- `typecheck`, `eslint` nos arquivos alterados e `numeracao.sh`: verdes.

Não rodou local; fica para o CI: os `*IT` (inclusive a V161 e a `PeriodBackfillMigrationIT`), `mvnw verify` e JaCoCo, a suíte inteira do front, `build`, e2e, visual e gitleaks.

**Pendente: prova da extensão `btree_gist` com o papel de migração.** O papel não é superusuário e tem `CREATE` no banco; limpar e migrar duas vezes. No Supabase não há como provar daqui. Comandos, da raiz da worktree:

```bash
SENHA=$(openssl rand -hex 12)
docker run -d --rm --name ctcore-1269-btree -e POSTGRES_PASSWORD="$SENHA" postgres:16.4-alpine
docker exec ctcore-1269-btree sh -c 'until pg_isready -q -h localhost -U postgres; do sleep 1; done'
docker exec ctcore-1269-btree psql -v ON_ERROR_STOP=1 -U postgres \
  -c "create role migrador login password '$SENHA' nosuperuser nobypassrls nocreatedb nocreaterole" \
  -c "create database prova" -c "grant create on database prova to migrador"
docker exec ctcore-1269-btree psql -v ON_ERROR_STOP=1 -U postgres -d prova -c "grant usage, create on schema public to migrador"
docker run --rm --network container:ctcore-1269-btree -v "$PWD/backend/src/main/resources/db/migration:/flyway/sql:ro" flyway/flyway:11.7.2 \
  -url=jdbc:postgresql://localhost:5432/prova -user=migrador -password="$SENHA" -cleanDisabled=false migrate clean migrate clean migrate
docker exec ctcore-1269-btree psql -U postgres -d prova \
  -c "select extname, pg_get_userbyid(extowner) from pg_extension where extname = 'btree_gist'" \
  -c "select conname from pg_constraint where conname = 'charge_period_once'"
docker rm -f ctcore-1269-btree
docker rmi flyway/flyway:11.7.2
```

Se a extensão não puder ser criada ou sobreviver à limpeza, o plano B é um gatilho que trava a linha da modalidade e confere o cruzamento.
