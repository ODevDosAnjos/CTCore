# 1273 — Retirar a "Diferença de reajuste"

Origem: issue #1273 (marco 1.0, decisão do dono de 29/12/2026). Branch: `item/1273-retirar-diferenca-de-reajuste`, a partir de `origin/dev` (`3b340873`). Sem migração.
Tempos: especificar não medido (plano aprovado) · construir 93 min (inclui a espera na trava das suítes) · verificar fica para o CI do PR · entregar pela coordenação

**Depende do PR #1262** (especificação nova, `fa27561a`): a RN-PLA-05, a RN-INA-01 e a RN-COB-17 citadas aqui ainda não estão na `dev`. Este item não edita `docs/especificacao`; o #1262 entra antes dele.

## 1. Objetivo e fora do escopo

Nada mais cria a cobrança "Diferença de reajuste": saem a escolha na janela de reajuste, a criação, o modelo de e-mail e os textos. A cobrança desse tipo que já está gravada continua consultável e pode ser paga.

Fora do escopo:
- Migração e dado gravado: nada é apagado, cancelado nem alterado.
- O ajuste das cobranças em aberto (`adjustUnpaid`, com o cancelamento da zerada): não muda.
- A menção no comentário de `billing/ReminderJob.java`: sai na #1291, que edita o mesmo trecho.
- `docs/especificacao` (PR #1262).

## 2. Requisitos

Texto da RN-PLA-05 no PR #1262: "Cobrança paga nunca muda. Se houver cobranças já geradas e ainda não pagas, a gestão escolhe: mantê-las no valor antigo (padrão) ou ajustá-las. (...) **Não existe "Diferença de reajuste"**: o que já foi pago não gera cobrança nova."

- **R1** Reajustar o plano não cria cobrança, com manter ou ajustar.
- **R2** A janela "Editar plano" só oferece manter ou ajustar; o filtro Tipo não oferece a diferença.
- **R3** A cobrança antiga aparece na lista, no filtro `type` da API, no painel e no portal, com o rótulo, e pode ser paga.
- **R4** E-mail antigo pendente com o modelo retirado ainda sai.
- **R5** Cliente antigo que envia `paidFutureDifference` continua salvando o plano.

## 3. Critérios de aceite

- **CA1** Mensalidade paga de mês futuro e reajuste com `KEEP` e com `ADJUST`: nenhuma linha nova em `charge`, a paga não muda, a auditoria não grava `createdCharges` nem `paidFutureDifference`. (`RepricingIT.paidNeverGeneratesACharge`)
- **CA2** `PUT /plans/{id}` com `paidFutureDifference: true`: 200, nada cobrado. (`PlanWriteIT.oldClientStillSaves`)
- **CA3** O reajuste continua oferecendo manter ou ajustar as cobranças em aberto, com auditoria. (`RepricingIT.adjust`, `zeroedIsCanceled`, CA8 do `PlanFormDialog.test.tsx`, visual `plano-editar`)
- **CA4** Cobrança antiga: lista e filtro (`ChargesIT`), painel, origem e pagamento (`ChargePanelIT`), portal (`PortalFinanceIT`), rótulo na tela (`ChargePanel.test.tsx`).
- **CA5** Mensagem `PENDING` com o modelo `READJUSTMENT_DIFF` é entregue. (`EmailScopeIT.retiredTemplateStillLeaves`)
- **CA6** A diferença antiga ainda não avisada sai como `CHARGE_CREATED`, com a descrição dela. (`ChargeNoticeIT`)
- **CA7** A diferença antiga vencida não bloqueia mais. (`OverdueBlockJobIT`)
- **CA8** Isolamento e perfis de PUT e `value-impact`: os testes que já existiam (`PlanWriteIT`). Nenhuma rota nova.

## 4. Plano

Plano aprovado, sem mudança de rumo: `Repricing` e `PlanWrite` perdem a criação e o campo; `ChargeNoticeJob` usa sempre `CHARGE_CREATED`; o modelo sai de `EmailTemplate` e de `messages.properties`, e `EmailService` passa a ler o modelo da linha como texto; `BLOCKING_TYPE` fica com mensalidade e parcela; OpenAPI, mock e telas acompanham.

## 5. Tarefas

- [x] Testes antes, vermelhos no código antigo
- [x] Servidor
- [x] Contrato e mock
- [x] Telas e textos
- [x] Referências `plano-editar`

## 6. Decisões (aprovadas, D1 a D4 do plano)

- **D1** O tipo antigo fica só para leitura: banco, enum do contrato, rótulos e filtro da API. A opção sai do filtro Tipo (RNF-57).
- **D2** A diferença antiga vencida não bloqueia mais (RN-INA-01 e RN-COB-17 do #1262 citam só mensalidade, parcela e dívida importada). Segue em Atrasos e recebe lembrete. Quem já foi bloqueado por ela só volta ao pagar.
- **D3** Diferença antiga em aberto não é cancelada nem alterada.
- **D4** O modelo de e-mail sai do enum; `EmailService` tolera modelo retirado.
- Pela leitura de `FilterChips`: um endereço antigo com `?type=READJUSTMENT_DIFF` ainda filtra a lista, mas sem a etiqueta do filtro (a opção não existe mais). Não tratado.
- Ficam os rótulos `charges.types.READJUSTMENT_DIFF`, `audit.values.READJUSTMENT_DIFF`, `audit.fields.createdCharges` e `audit.fields.paidFutureDifference`: cobrança e auditoria antigas ainda os mostram.

## 7. Telas que este item pode mudar

- **Planos › Editar plano:** some o segundo grupo de escolha. Referência: `plano-editar`. Regeradas com mudança só as duas de 1440 (claro e escuro); as de 390 saíram iguais, porque o recorte para antes das escolhas.
- **Financeiro › Cobranças, menu Filtros:** some uma opção. Nenhum caso visual abre o menu.

## 8. Prova

O usuário decidiu em 29/12/2026 parar os testes locais e deixar a regressão para o CI do PR. Abaixo, só o que rodou.

**Antes da mudança (devem falhar)**
- 9 classes `*IT` no código antigo: 85 testes, 6 falhas (`RepricingIT` 2, `PlanWriteIT` 2, `ChargeNoticeIT` 1, `OverdueBlockJobIT` 1). Os `*IT` de cobrança antiga (lista, painel, portal) passam antes e depois: protegem o que não muda.
- `EmailScopeIT.retiredTemplateStillLeaves` com o enum já sem o modelo e `EmailTemplate.valueOf`: falhou (`IllegalArgumentException`).
- Vitest de 5 arquivos no código antigo: 7 falhas de 109.

**Depois da mudança**
- 18 classes `*IT` (as do item e as ligadas a e-mail, bloqueio, lembrete e atraso): 141 testes, 0 falhas.
- `mvnw test`: 382 testes, 0 falhas (inclui `OpenApiContractTest` e `ContractRoutesTest`).
- `npm run lint`, `typecheck` e `build`: ok.
- `npm run test:estrutura`: 1060 testes, 0 falhas.
- `vitest related` dos arquivos alterados: 1995 passaram e **1 falhou**, o teste novo do painel em `ChargePanel.test.tsx` (procurava o nome do tipo na linha da composição; ele fica na etiqueta do cabeçalho). O teste foi corrigido, e **a correção não foi conferida**: fica para o CI.
- `contratoConsultas`, `plans.msw`, `cenarios-listas` e `auditoriaCampos`: 24 testes, 0 falhas.
- Visual `plano-editar`: `--update-snapshots` e a conferência sem atualizar, 4 casos ok; imagens de 1440 conferidas a olho (some só o segundo grupo).
- `bash infra/scripts/numeracao.sh`: ok.

**Não rodou local; fica para o CI**
- E2e `planos-aviso-estavel.spec.ts`: a tentativa parou antes dos testes (`EACCES` em `test-results`, sobra da execução visual) e não foi repetida.
- `mvnw verify` completo (JaCoCo), `test:cov`, e2e inteiro e a suíte visual inteira.

## 9. A conferir na homologação (dono)

Só leitura:

```sql
select rolbypassrls or rolsuper as ve_tudo from pg_roles where rolname = current_user;
select status, count(*), sum(amount_cents) from charge where type = 'READJUSTMENT_DIFF' group by status;
select status, count(*) from email_message where template = 'READJUSTMENT_DIFF' group by status;
```

A primeira precisa dar `true` (as duas tabelas têm RLS forçada). Se houver diferença `OPEN`, o dono decide se cobra ou cancela (D3).
