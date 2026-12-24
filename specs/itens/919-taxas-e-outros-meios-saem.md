# 919 — Taxas por meio de pagamento e Outros meios saem do servidor e das telas (RN-PAG-05)

Origem: issue #919. Branch: `item/919-taxas-e-outros-meios-saem`.
Tempos: especificar 7 · construir 81 · verificar 71 (regressão 70) · entregar ~10 (estimativa, início não anotado)

## 1. Objetivo

Tirar do produto o repasse de taxa: o aluno paga o valor da cobrança em qualquer meio, e a taxa do meio fica com a academia (RN-PAG-05, decisão 49). Saem a tabela de taxas da unidade, "Outros meios", o campo de taxa do pagamento e a taxa em Recebimentos.

Fora do escopo: interruptores por meio online, chave Pix de contingência (RN-PAG-17a), taxa de matrícula (`enrollment_fee_*`, `feeExempt`), recibo em PDF (linha já saiu na #102), reorganização das abas da unidade (#921).

## 2. Requisitos

- R1: o valor pago é o valor da cobrança; o servidor não calcula, grava, lê nem devolve taxa de meio de pagamento (pagamento, tentativa online, recibo, Recebimentos, exportação de dados do aluno).
- R2: a unidade não tem mais taxa por meio de pagamento, online nem de balcão: sai do banco, da API, da auditoria, do contrato, do MSW e da tela.
- R3: os interruptores por meio online (RN-PAG-04a) e a chave Pix de contingência (RN-PAG-17a) continuam como estão.
- R4: Recebimentos não mostra "Taxa Repassada".
- R5: nenhum texto de tela ou do site diz que há taxa somada ou repassada ao aluno (D3).

## 3. Critérios de aceite

- CA1 (R1, R2): dado o banco migrado, quando se consulta `information_schema.columns`, então não existem as nove `*_fee_cents` de meio em `unit_settings`, `payment.fee_passed_cents` nem `payment_attempt.fee_cents`; `enrollment_fee_cents` continua.
- CA2 (R1): dado um pagamento confirmado (online ou de balcão), quando se abre o recibo (página e PDF), então ele sai com o valor da cobrança, e o envio por e-mail continua.
- CA3 (R1, R4): dado pagamentos no dia, quando se pede Recebimentos, então `byMethod` traz só `method`, `count` e `totalCents`, e a tela não tem a coluna "Taxa Repassada" (tabela e cartões de 360 px).
- CA4 (R1): quando o aluno baixa os dados dele, então cada pagamento não tem `feePassedCents`.
- CA5 (R2): quando se lê ou grava a configuração da unidade, então `settings` não tem `feesCents`; o registro de auditoria não tem `fee.*`; o `OpenApiContractTest` e os testes de contrato do MSW passam.
- CA6 (R2, R3): na aba de recebimento da unidade, então há só Meio e o interruptor por meio online, sem valor de taxa, exemplo, linha "No portal, o aluno vê" nem o cartão "Outros Meios"; ligar e desligar um meio e a chave 17a grava como antes, e desligar todos continua mostrando o erro atual.
- CA7 (R3): os testes de permissão e isolamento já existentes da configuração da unidade, de Recebimentos e do portal continuam verdes (nenhuma rota nova).
- CA8 (R5): na aba Financeiro da ficha do aluno não há a frase das taxas, e o botão "Nova Cobrança Avulsa" continua à direita; o texto do site diz que o total é igual em todos os meios.
- CA9 (R2): quando o seed é aplicado sobre o banco migrado, então o `SeedDataIT` passa.

## 4. Plano técnico

**Dados.** Uma migração nova, `V118__drop_payment_method_fees.sql` (a criar; usar o próximo número livre da `dev`), nas duas primeiras etapas:
- `drop function receipt_pdf_data(text)` e recriar igual à de `V85__payment_refund.sql` sem `fee_passed_cents` (mesmos `security definer`, `search_path` e sem revoke, como lá);
- `alter table payment drop column fee_passed_cents`; `alter table payment_attempt drop column fee_cents`;
- `alter table unit_settings drop column` das nove: `cash_`, `pix_`, `bank_slip_`, `credit_card_`, `debit_card_`, `automatic_debit_`, `manual_pix_`, `terminal_card_`, `transfer_fee_cents`;
- comentário de reversão no topo, como as outras. Migrações antigas não mudam.

**API** (`docs/openapi.yaml`, sem rota nova): sai o schema `FeesCents` e `feesCents` das duas configurações que o referenciam; sai `feePassedCents` de `DailyReceipts.byMethod` (inclusive do `required`) e do pagamento da exportação de dados; ajustar as descrições que citam "Taxas por meio" (atualização da unidade) e "taxa repassada" (recibo público).

**Back-end** (`backend/src/main/java/br/com/ctcore/`):
- `payment/DailyReceipts.java`: `ByMethod` e `Row` sem taxa; consulta sem `p.fee_passed_cents`.
- `payment/ReceiptPdf.java` (`Data` e o construtor auxiliar) e `payment/ReceiptFiles.java` (select da função).
- `student/StudentDataExport.java`: record `Payment` e select.
- `organization/UnitUpdate.java`: saem `feesCents` de `Settings`, `FEE_COLUMNS`, `MAX_FEE_CENTS` e a validação.
- `organization/UnitSettings.java`: `SELECT` (sai o `%s` e o `formatted`), update, `detail` e auditoria (`fee.*`). Atenção: `detail` lê por índice; depois de `s.enrollment_fee_cents` (15) todo índice baixa 9 (conferir também `reminders(rs)`).

**Interface** (`frontend/src/`):
- `features/units/UnitPaymentsTab.tsx`: cartão com título "Pagamento Online", tabela Meio + Online; saem `money`, `total`, `portal`, `EXAMPLE_CENTS`, `COUNTER`, o ícone `Eye` e o cartão "Outros Meios" (D2).
- `features/units/useUnitSettings.ts` (`FEE_KEYS`, `FeeKey`, `feesCents`), `unitDraft.ts` (`fees`), `UnitSettingsPage.tsx` (linhas de taxa do resumo de alterações), `unitTabKit.tsx`, `lib/limits.ts` (`paymentFeeCents`).
- `features/charges/DailyReceiptsPage.tsx` (coluna e `money`), `receiptRows.ts` (`feeCents`), `types.ts` (`feePassedCents`).
- `features/students/StudentFinancialTab.tsx`: sai o `<p>` de `${k}note`; o contêiner passa a `justify-end`.
- `i18n/pt-BR.json`: saem `feesHelp`, `feeMethod` (se a coluna passar a usar outra chave, senão fica), `feePassed`, `feeExample`, `portalSees`, `portalCard`, `portalLine`, `portalNone`, `otherMethods`, `otherMethodsHelp`, `financial.note` e `charges.daily.columns.fee`; `unitSettings.fees` fica só com os cinco meios online; `feesTitle` vira "Pagamento Online". `i18n/funcoesFora1Excecoes.ts`: a chave `unitSettings.fees.automaticDebit` continua se o nome do bloco não mudar.
- `site/textos.pt-BR.json`: na frase "A taxa de cada meio é repassada ao aluno, com o total mostrado antes." usar "O aluno vê um total só, igual em todos os meios." (D3).
- MSW: `mocks/handlers.ts` (`feesCents` da unidade e sua validação; `feePassedCents` de Recebimentos; `feeCents` de `MockReceipt`, não o de matrícula), `mocks/cenarios/cobrancas.ts`.
- Visual: `frontend/visual/telas.visual.ts` (o override com `feesCents` e o comentário).

**Segurança.** Nenhuma rota, permissão ou dado pessoal novo.

**Testes que mudam.** Back: `OrganizationsIT` (colunas e checks; acrescentar a prova de CA1), `UnitBase`, `UnitSettingsIT`, `UnitUpdateValidationTest`, `DailyReceiptsIT` (sai `feePassedByMethod`), `StudentDataExportBase`, `StudentDataExportIT`, `ReceiptPdfTest`. Front: `UnitPaymentsTab.test`, `UnitSettingsPage.test`, `unit-settings.msw.test`, `receiptRows.test`, `DailyReceiptsPage.test`, `dailyReceipts.msw.test`, `cenarios-cobrancas.msw.test`, `StudentFinancialTab.test`, `EnrollmentWizardPage.test` (só o fixture com `feesCents`).

**Reuso.** Componentes já usados na aba (`Card`, `Switch`, `SwitchRow`).

**Riscos.** Índices do `ResultSet` em `UnitSettings.detail` (pegos por `UnitSettingsIT`). #697 (em andamento) migra ITs de student/portal para `Clock` fixo e pode tocar os mesmos ITs de exportação: conflito resolvido na entrega.

**Telas que este item pode mudar.** Unidade › Cobrança (conectada, desconectada, expirada e visão do Administrador), Recebimentos, ficha do aluno › Financeiro e Início do site (`site-inicio`). A janela de pagamento (portal e gestão) já não mostra taxa: conferir, sem mudança esperada.

## 5. Tarefas

Etapa 1: taxa do pagamento e de Recebimentos.

- [x] T1: migração (função do recibo, `payment`, `payment_attempt`), `DailyReceipts`, `ReceiptPdf`, `ReceiptFiles`, `StudentDataExport`, contrato e testes do back — cobre CA2, CA3, CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=ReceiptPdfTest,OpenApiContractTest,ContractRoutesTest -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=DailyReceiptsIT,StudentDataExportIT,PublicReceiptIT,ReceiptEmailIT -Djacoco.skip=true`
- [x] T2: Recebimentos no front (tela, tipos, i18n, MSW) — cobre CA3 — prova: em `frontend/`, `npm run lint && npm run typecheck && npx vitest run src/features/charges/receiptRows.test.ts src/features/charges/DailyReceiptsPage.test.tsx src/mocks/dailyReceipts.msw.test.ts src/mocks/cenarios-cobrancas.msw.test.ts`

Etapa 2: taxas da unidade.

- [x] T3: colunas de `unit_settings` na migração, `UnitUpdate`, `UnitSettings`, `FeesCents` no contrato, testes do back (com CA1 em `OrganizationsIT`) — cobre CA1, CA5, CA7, CA9 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=UnitUpdateValidationTest,OpenApiContractTest,ContractRoutesTest -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=OrganizationsIT,UnitSettingsIT,SeedDataIT -Djacoco.skip=true`
- [x] T4: aba de recebimento da unidade e o que a alimenta (tipos, rascunho, resumo de alterações, limite, i18n, MSW) — cobre CA5, CA6 — prova: em `frontend/`, `npm run lint && npm run typecheck && npx vitest run src/features/units src/mocks/unit-settings.msw.test.ts src/features/students/enrollment-wizard/EnrollmentWizardPage.test.tsx`

Etapa 3: textos e referências.

- [x] T5: frase da ficha do aluno e texto do site — cobre CA8 — prova: em `frontend/`, `npm run lint && npm run typecheck && npx vitest run src/features/students/StudentFinancialTab.test.tsx src/site`
- [x] T6: ajustar `visual/telas.visual.ts` e regerar as referências das telas listadas — não cobre critério: "Pronto quando" da issue — prova: em `frontend/`, `npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade-pagamentos|cobrancas-recebimentos|ficha-aluno-financeiro|site-inicio" --workers=2`

## 6. Decisões

- D1: as colunas são apagadas, não só ignoradas. A issue pede a saída "no banco (migração)". `payment.fee_passed_cents` e `payment_attempt.fee_cents` nunca são gravados pelo código (ficam em 0); os valores de `unit_settings` são só configuração, sem produção ainda. Alternativa: manter colunas mortas.
- D2 (muda o comportamento): sai também a linha "No portal, o aluno vê: ..." e a coluna de exemplo; sem taxa, repetiriam o mesmo valor por meio. A tabela fica com Meio e Online (menor mudança, interruptores iguais) e o cartão se chama "Pagamento Online". Alternativa: trocar a tabela por lista de `SwitchRow`.
- D3 (muda o comportamento): o texto do Início do site e a frase da ficha do aluno saem/mudam, embora a issue não cite as telas: afirmam o que a RN-PAG-05 proíbe (e a RNF-57 cita "taxa repassada"). Alternativa: issue separada, deixando texto falso no ar.
- D4: por causa de D3 e da exportação, a issue ganha `módulo: alunos` e `módulo: site` (nenhum item em andamento com esses módulos em 24/12/2026).
- Suposição: "janela de pagamento" do "Pronto quando" não muda de imagem, porque já não mostra taxa; se o visual divergir, a referência é regerada na T6.

## Construção

- T1 — arquivos: `V118__drop_payment_method_fees.sql`, `DailyReceipts`, `ReceiptPdf`, `ReceiptFiles`, `StudentDataExport`, `docs/openapi.yaml`, ITs de Recebimentos e exportação, `ReceiptPdfTest` — prova: comando da T1 → BUILD SUCCESS
- T2 — arquivos: `DailyReceiptsPage`, `receiptRows`, `charges/types`, i18n, MSW (`handlers`, `cenarios/cobrancas`) e testes — prova: `lint`, `typecheck`, vitest da T2 → 29/29
- T3, primeira tentativa (travou; concluída depois, ver abaixo) — arquivos: V118 (nove colunas), `UnitUpdate`, `UnitSettings`, `FeesCents` no contrato, `OrganizationsIT` (prova de CA1), `UnitBase`, `UnitSettingsIT`, `UnitUpdateValidationTest` — prova: `UnitUpdateValidationTest`, `OpenApiContractTest`, `ContractRoutesTest` → 0 falhas; `SeedDataIT` 29/29; `OrganizationsIT` 5/5; **`UnitSettingsIT` não terminou**: passou de 20 min, com a última saída em 00:43 (`HikariPool-3 - Failed to validate connection ... This connection has been closed`), e o Docker passou a responder 500 e depois a não responder. Processo da fase encerrado. O código de teste compila.
- T4 — arquivos: `UnitPaymentsTab`, `useUnitSettings`, `unitDraft`, `UnitSettingsPage`, `unitTabKit`, `lib/limits`, i18n, MSW e testes — prova: `lint`, `typecheck`, vitest da T4 → 238/239 na primeira (o caso que preenchia a taxa do Pix em `UnitSettingsPage.test`), corrigido; `UnitSettingsPage.test` → 75/75
- T5 — arquivos: `StudentFinancialTab` (e teste), i18n, `site/textos.pt-BR.json` — prova: `lint`, `typecheck`, vitest da T5 → 52/52
- T6, primeira tentativa (Docker fora do ar) — `visual/telas.visual.ts` ajustado; **nenhuma referência regerada**. Abertura do Docker Desktop tentada, sem resposta do motor; última conferência às 01:12.

- T3, conclusão — `UnitSettingsIT.migrationCopiesTrialLimit` e, pela mesma causa, `MigrationIT`, `RecessMigrationIT` e `GraduationCatalogIT` falhavam no `V41` (`column p.fee_passed_cents does not exist`): migram um schema à parte, e a função antiga com `search_path = public` era validada contra o `public` já sem a coluna. Correção só nos testes: `PostgresIT.SIDE_SCHEMA` (`set check_function_bodies = off`) como `initSql` desses Flyway. Banco de verdade (só `public`, em ordem) não é afetado — prova: `-Dit.test=UnitSettingsIT,RecessMigrationIT,MigrationIT,GraduationCatalogIT` → 37/37
- T6, conclusão — `npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade-pagamentos|cobrancas-recebimentos|ficha-aluno-financeiro|site-inicio" --workers=2` → 28 passed

Testes do item (24/12, 01:39): `verify` com `ReceiptPdfTest,UnitUpdateValidationTest,OpenApiContractTest,ContractRoutesTest` → 26/26 e `DailyReceiptsIT,StudentDataExportIT,PublicReceiptIT,ReceiptEmailIT,OrganizationsIT,SeedDataIT` → 54/54; `UnitSettingsIT` e as outras três classes de migração → 37/37; `lint` e `typecheck` verdes; vitest por tarefa, acima.
Regressão: não roda nesta fase.
Desvios: o cabeçalho da coluna do interruptor continua "Aceitar" (chave `onlineColumn`, já existente), não "Online"; `visual.ts` só perdeu o override de `feesCents`; quatro ITs de migração e `PostgresIT` alterados, fora da lista do plano (ver T3).
Referências visuais (em `frontend/visual/referencias`): `cobrancas-recebimentos` (1440 claro e escuro; 390 sem mudança), `configuracoes-unidade-pagamentos` e variantes `-admin`, `-desconectado`, `-expirado` (1440 e 390, claro e escuro), `ficha-aluno-financeiro` (1440 claro e escuro; 390 sem mudança), `site-inicio` (1440 e 390, claro e escuro).
Arquivos contáveis: 44.
Commits no branch: etapa 1; etapas 2 e 3; limpeza de espaço; ITs de migração e referências visuais. O arquivo do item fica sem commit.
Fora do escopo: o texto fictício do termo em `visual/telas.visual.ts` (dados de duas telas de termo) ainda diz que a taxa do meio online é somada; não é texto do produto e mudar regeraria telas fora da lista.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado b50f3ca2363a3488ac7dda665e42922a04aa9aa5

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `OrganizationsIT` 5/5: em `unit_settings`, `payment` e `payment_attempt` só restam as duas colunas `enrollment_fee_*` |
| CA2 | PASSOU | `ReceiptPdfTest` (nos 243 unitários), `PublicReceiptIT` 3/3, `ReceiptEmailIT` 4/4; V118 recria `receipt_pdf_data` sem a taxa |
| CA3 | PASSOU | `DailyReceiptsIT` 7/7, testes de tela e MSW; visual `cobrancas-recebimentos` 4/4, sem a coluna |
| CA4 | PASSOU | `StudentDataExportIT` 6/6 (`has("feePassedCents")` falso) |
| CA5 | PASSOU | `UnitSettingsIT` 20/20; `OpenApiContractTest` nos unitários; `unit-settings.msw.test`; `fee.*` saiu de `UnitSettings` (diff) |
| CA6 | PASSOU | `UnitPaymentsTab.test` e `UnitSettingsPage.test` 75/75; e2e `configuracao-unidade`; visual `configuracoes-unidade-pagamentos*` 16/16 |
| CA7 | PASSOU | `UnitSettingsRouteIT`, `UnitRouteIT`, `UnitReachableIT`, `DailyReceiptsIT` verdes; ITs do portal: no CI do PR (nenhum código do portal mudou) |
| CA8 | PASSOU | `StudentFinancialTab.test`, `src/site`; visual `ficha-aluno-financeiro` 4/4 e `site-inicio` 4/4 |
| CA9 | PASSOU | `SeedDataIT` 29/29 |

Comandos:
- `mvnw test` → 243/243
- `verify -Dit.test=` das 10 classes do item (inclui `SeedDataIT`) → 91/91
- `verify -Dit.test=` das 12 classes que herdam `UnitBase` e `StudentDataExportBase`, fora `UnitSettingsIT` → 55/55
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → verdes
- `npx vitest related` dos arquivos de tela e de recurso alterados (sem os compartilhados: `handlers`, `cenarios/cobrancas`, i18n, `lib/limits`), limite de 20 min → 108 arquivos, 1775/1775. Antes, duas execuções cortadas aos 590 s pelo limite da ferramenta (a primeira incluía `cenarios/cobrancas`, que puxa a suíte inteira)
- testes próprios (units, Recebimentos, ficha, assistente, MSW, site) → 318/320; os 2 são os instáveis abaixo
- `e2e:full -- configuracao-unidade cobrancas.spec ficha.spec site.spec` → 21/21
- visual sem `--update-snapshots`, `-g` das quatro telas → 28/28
- suíte inteira do front, `test:cov`, `verify` completo, e2e e visual inteiros: no CI do PR

Instáveis (CPU a 100%, estouro de tempo; cada arquivo passou 3 de 3 sozinho com `--maxWorkers=2`):
- `DailyReceiptsPage.test.tsx` "#912 CA9: o padrão é Hoje..." (estouro de 20 s)
- `UnitSettingsPage.test.tsx` (issue 627) "CA16: dia sem período mostra Fechado..." (estouro de 20 s)
- `PortalStates.test.tsx` "/conta?aba=meus-dados ... sem permissão no 403" (1 falha na execução cortada)

Telas (R1 a R15): as mudanças só retiram colunas, cartão e frases; referências de Unidade › Cobrança e Recebimentos conferidas sem nada contra as regras. Rotas não mudaram.

A `dev` andou depois da base (#698, ITs com Clock fixo): sem uso novo das colunas removidas nem de `Flyway.configure` no diff dela.

Achados:
- sugestão, código, `frontend/src/lib/limits.ts` — ficou o comentário órfão `/** UnitUpdate: taxa por meio de pagamento (centavos). */` sobre `enrollmentFeeCents`; apagar a linha.
- sugestão, código, `frontend/src/features/units/useUnitSettings.ts` — o comentário de `ONLINE_KEYS` ainda diz "as chaves são as mesmas das taxas".

## Entrega

O que muda: o aluno paga o valor da cobrança em qualquer meio, e a taxa do meio fica com a academia (RN-PAG-05). Saem do servidor e das telas: as taxas por meio da unidade (nove colunas de `unit_settings`, pela migração V118), `payment.fee_passed_cents` e `payment_attempt.fee_cents`; a taxa no recibo (página e PDF), em Recebimentos ("Taxa Repassada"), na exportação de dados do aluno, no contrato da API e na auditoria (`fee.*`); na aba de recebimento da unidade, o cartão "Outros Meios", a coluna de exemplo e a linha "No portal, o aluno vê". Também saem a frase de taxas da ficha do aluno (Financeiro) e a frase do site que dizia que a taxa era repassada. A taxa de matrícula, os interruptores por meio online e a chave Pix de contingência continuam.

Verificação: rodada 1 OK (estado `b50f3ca2363a3488ac7dda665e42922a04aa9aa5`). Depois dela só este arquivo mudou.

Decisões (ver "Decisões"): D1 colunas apagadas; D2 tabela online sem coluna de exemplo; D3 texto do site e do Financeiro trocados; D4 módulos `alunos` e `site` acrescentados.

Limitações e registros:
- A regressão completa não roda aqui; o CI do PR é a prova do conjunto (`AGENTS.md`, "Quem roda o quê").
- Instáveis já registrados na verificação, sem nova falha: `DailyReceiptsPage.test.tsx` ("#912 CA9"), `UnitSettingsPage.test.tsx` ("CA16") e `PortalStates.test.tsx` (sob carga, cortado pelo limite de tempo).
- `visual/telas.visual.ts` ainda tem, no texto fictício de um termo, a frase de taxa somada. Não é texto do produto e mudar regeraria telas fora da lista.
- Sugestões de comentário órfão da verificação (`frontend/src/lib/limits.ts`, `useUnitSettings.ts`, `ONLINE_KEYS`) não aplicadas: entrega não altera código.
- `specs/backlog.md` não existe mais (o backlog são as issues); a situação "feito" sai pelo `Closes #919` no merge.
