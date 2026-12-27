# 652 — RF-COB-01 a 08 · Cobranças e pagamentos: ordem, criado por, painel, recibo e calendário

Origem: issue #652 (Sprint 10.5), `docs/especificacao/10-cobrancas.md` (RF-COB-01, 02, 03, 04, 08; RN-COB-10, RN-COB-09, RN-COB-16), decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/652-cobrancas-pagamentos-painel-recibo`.
Tempos: especificar 4 min · construir 27 min (2 rodadas) · verificar 27 min (regressão 23 min; 2 rodadas) · entregar 4 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Fechar os ajustes de Financeiro › Cobranças e pagamentos anotados pelo dono em 20/11/2026: botão "Ver atrasados" no cabeçalho, rodapé de totais alinhado às colunas de valor, painel da cobrança com as quatro seções sempre na mesma ordem e o histórico completo (quem, quando, motivo), "Baixar recibo" baixando o PDF de verdade, calendário em Recebimentos do dia (só hoje para trás e não antes da criação da unidade) e a lista "Ver alunos" da Prévia com valores alinhados. Serve ao Administrador e ao Coordenador, que conferem e recebem as cobranças.

Já entregue por itens anteriores e só conferido aqui (sem código novo): coluna "Criado por" e ordem padrão pela criação, a mais nova primeiro (#649, #650); Registrar pagamento sem "Lançado por" e sem "sem taxa no pagamento manual" (#649).

Fora do escopo: recibo do portal (`PortalChargeHistory`, mesmo padrão de link; ver D7), Estornar (Sprint 11), Exportar CSV (#151), a data de Recebimentos no endereço.

## 2. Requisitos

- R1 (RF-COB-01): o cabeçalho de Cobranças, na tela larga, tem o botão "Ver atrasados" no mesmo formato (contorno, ícone, altura) de "Recebimentos do dia" e "Prévia da geração", levando a `/cobrancas/atrasados`; o link "Ver atrasados" da linha das abas sai (D1).
- R2 (RF-COB-01, RNF-46, RNF-51): a lista mostra a coluna "Criado por" ("Sistema" ou o nome) e, sem ordem escolhida, pede `sort=createdAt,desc` e o servidor ordena por `c.created_at desc` (já existe; conferido por teste).
- R3 (RF-COB-01): o rodapé da tabela põe o total filtrado sob "Valor", o "Em aberto" sob "Situação" e o "Pago" sob "Meio" (a coluna que mostra o valor pago), à direita, com algarismos tabulares e no formato `R$ 1.234,56`; a contagem "N de T cobranças" fica sob as duas primeiras colunas (D2).
- R4 (RF-COB-02): o painel da cobrança mostra sempre, nesta ordem e para qualquer tipo e situação, as seções "Composição", "Pagamentos e recibos", "Lembretes enviados" e "Origem e histórico"; seção sem conteúdo mostra o texto de vazio, nunca some.
- R5 (RF-COB-02, RN-COB-09, RN-COB-10): "Origem e histórico" traz sempre quem criou e quando ("Criada por {nome ou Sistema} em {data}") e, quando houver, a cobrança substituída e as substitutas, "Renegociado por {nome} em {data e hora} · motivo: {motivo}" e "Cancelado por {nome} em {data e hora} · motivo: {motivo}" (D3).
- R6 (RF-COB-04): "Baixar recibo" (janela Registrar pagamento) e o número do recibo (tabela de pagamentos do painel) baixam o PDF pela rota com sessão `GET /receipts/{code}/pdf`, como arquivo `recibo-{número}.pdf`; falha mostra aviso de erro e nada é baixado (D4).
- R7 (RF-COB-04): a janela Registrar pagamento não tem "Lançado por" nem "sem taxa no pagamento manual" (já existe; conferido por teste).
- R8 (RF-COB-08): Recebimentos do dia tem, além de "Dia anterior" e "Próximo dia", um campo de data (calendário) com mínimo na data de criação da unidade e máximo em hoje, as duas no fuso da unidade; "Dia anterior" não aparece no primeiro dia e "Próximo dia" não aparece em hoje.
- R9 (RF-COB-08): o servidor recusa com 400 (campo `date`) data futura (já existe) e data anterior à criação da unidade, no fuso da unidade, e devolve na resposta `today` e `since` (hoje e a data de criação da unidade, no fuso dela) para a tela montar o calendário (D5).
- R10 (D5): a unidade passa a guardar a data de criação (`unit.created_at`), preenchida nas unidades existentes pela entrada da organização e, nas novas, no momento da criação.
- R11 (RF-COB-03): em "Ver alunos" da Prévia da geração, cada linha mostra aluno, modalidade e plano, desconto e valor em colunas, com os valores em `R$ 1.234,56`, à direita e alinhados entre as linhas (tabela na tela larga; cartão a 360 px).
- R12 (RNF-56, AGENTS.md): as telas mexidas abrem dentro da moldura, com os quatro estados, sem rolagem lateral a 360 px e com axe limpo nos dois temas; textos novos só no `pt-BR.json`.

## 3. Critérios de aceite

- CA1 (R1): dado Cobranças a 1440 px, quando a tela abre, então o cabeçalho tem os links-botão "Recebimentos do dia", "Prévia da geração" e "Ver atrasados", com a mesma variante; clicar em "Ver atrasados" leva a `/cobrancas/atrasados` dentro da moldura; a linha das abas não tem mais o link "Ver atrasados".
- CA2 (R2): dada a lista sem ordem escolhida, então o pedido leva `sort=createdAt,desc`, a coluna "Criado por" existe e a mensalidade gerada mostra "Sistema" (testes existentes `ChargesPage.test.tsx`; no servidor, `ChargesIT` ganha o caso: duas cobranças criadas em momentos diferentes voltam com a mais nova primeiro).
- CA3 (R3): dada a lista com cobranças pagas e abertas, então na última linha da tabela a célula do total está no índice da coluna "Valor", a de "Em aberto" no índice de "Situação" e a de "Pago" no de "Meio", as três com `text-right` e `tabular-nums` e textos como "R$ 1.234,56".
- CA4 (R4): dados cinco painéis (mensalidade aberta, avulsa, parcela, paga e cancelada), quando cada um abre, então os títulos de seção (`h3`) são exatamente, nessa ordem, "Composição", "Pagamentos e recibos", "Lembretes enviados", "Origem e histórico".
- CA5 (R5): dada uma mensalidade gerada pelo sistema, então o histórico mostra "Criada por Sistema em {data}"; dada uma avulsa cancelada por Ana com o motivo "Lançada em duplicidade", então mostra "Criada por Ana em …" e "Cancelado por Ana em {data e hora} · motivo: Lançada em duplicidade"; dada uma renegociada por Bia, então mostra "Renegociado por Bia em … · motivo: …" e as substitutas.
- CA6 (R6): dado um pagamento recém-registrado, quando se clica em "Baixar recibo", então o navegador baixa `recibo-1.pdf` cujo conteúdo começa com `%PDF` (e2e com o evento de download); o mesmo vale clicando em "Nº 0001" no painel.
- CA7 (R6): dado que a rota do PDF responde 404 ou 500, quando se clica em "Baixar recibo", então aparece o aviso de erro "Não foi possível baixar o recibo. Tente de novo." e nenhum arquivo é baixado (teste de componente).
- CA8 (R7): dada a janela Registrar pagamento, então não há o texto "Lançado por" nem "sem taxa" (teste existente ampliado).
- CA9 (R8): dado hoje 20/10/2026 na unidade criada em 15/10/2026, quando Recebimentos abre, então o campo de data tem `min=2026-10-15` e `max=2026-10-20`; escolher 18/10/2026 carrega aquele dia; "Próximo dia" não aparece em 20/10 e "Dia anterior" não aparece em 15/10.
- CA10 (R8, R9): dado o campo de data, quando se digita 21/10/2026 (futura) ou 14/10/2026 (antes da criação), então a tela mostra "Escolha uma data entre 15/10/2026 e hoje." e não faz o pedido (teste de componente); e2e com `page.clock.install` confere a recusa da data futura.
- CA11 (R9): dado o relógio fixo em 2026-10-20 e a unidade criada em 2026-10-15 (fuso `America/Sao_Paulo`), quando se pede `date=2026-10-21` ou `date=2026-10-14`, então 400 com o campo `date`; `date=2026-10-15` responde 200 com `today: "2026-10-20"` e `since: "2026-10-15"`; unidade fora do alcance continua com a resposta vazia, sem revelar a data de criação (`since` igual a `today`).
- CA12 (R10): dada a base antes da V70 com uma organização que entrou em 2026-01-05, quando a migração roda, então as unidades dela ficam com `created_at` igual a essa entrada; unidade criada depois (`UnitCreation`) grava o instante do relógio do servidor; o seed dá às unidades fictícias uma data dois anos antes.
- CA13 (R11): dada a Prévia com alunos, quando se abre "Ver alunos" a 1440 px, então os valores aparecem numa coluna "Valor" à direita, com `tabular-nums`, como "R$ 189,00"; a 360 px, cada aluno é um cartão sem rolagem lateral.
- CA14 (R12): as telas Cobranças, Recebimentos do dia, Prévia da geração e o painel da cobrança abrem dentro da moldura (e2e), os testes `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` ficam verdes e os testes de componente conferem axe nos dois temas.

## 4. Plano técnico

- Dados: migração `backend/src/main/resources/db/migration/V70__unit_created_at.sql` (a criar): `alter table unit add column created_at timestamptz`; `update unit u set created_at = o.joined_at from organization o where o.id = u.organization_id`; `alter column created_at set not null`, `set default now()`. Comentário de reversão no topo, como nas vizinhas. Seed `infra/seed/02-configuracoes.sql`: o insert de `unit` passa a gravar `created_at = now() - interval '2 years'` (os pagamentos fictícios ficam todos depois da criação). Sem dado pessoal novo.
- API (`docs/openapi.yaml`, rota nova nenhuma):
  - `/billing/daily-receipts` (linha ~1368): descrição acrescenta "`date` anterior à criação da unidade, no fuso dela: 400"; esquema `DailyReceipts` (linha ~4766) ganha `today` e `since` (`format: date`, obrigatórios).
  - `GET /receipts/{code}/pdf` não muda (cookie de sessão, `COLLECTIONS`, 404 fora do alcance).
- Back-end (`backend/src/main/java/br/com/ctcore/`):
  - `payment/DailyReceipts.java`: `Day` ganha `today` e `since`; dentro da transação lê `timezone` e `(created_at at time zone timezone)::date` da unidade; `day.isBefore(since)` → `ApiValidationException("date", "anterior à criação da unidade")`; no ramo fora do alcance, `since = today = LocalDate.now(clock)`.
  - `organization/UnitCreation.java` e `organization/Organizations.java`: o insert de `unit` grava `created_at` com `OffsetDateTime.now(clock)` (`Organizations` já recebe `Clock`; `UnitCreation` passa a receber).
  - Recibo: nenhuma mudança (D4).
- Interface (`frontend/src/`):
  - `lib/api.ts`: função `apiBlob(path)` (a criar no arquivo) que faz o `fetch` com `credentials: "same-origin"` e devolve `Blob`, lançando `ApiError` como `api`.
  - `features/payments/usePayment.ts`: `downloadReceipt(code, number)` (baixa por `apiBlob`, cria `URL.createObjectURL`, `<a download>` com o nome `t("payments.receiptFile", { number })`, revoga a URL; padrão de `features/account/PrivacyTab.tsx`); `receiptStaffPdfUrl` sai se ficar sem uso.
  - `features/payments/RegisterPaymentDialog.tsx`: "Baixar recibo" vira `Button` com `onClick` e estado de carregando; erro em `toast.error`.
  - `features/charges/ChargePanel.tsx` (`Body`): ordem Composição → Pagamentos e recibos → Lembretes enviados → Origem e histórico; o bloco de histórico sempre aparece, com a linha "Criada por … em {createdOn}" (sai a linha "Criado por" da Composição), origem, substitutas e as linhas de renegociação e cancelamento com o motivo (`reasonLabel`); o número do recibo vira botão com aparência de link que chama `downloadReceipt`.
  - `features/charges/ChargesPage.tsx`: botão "Ver atrasados" (`Button asChild variant="outline"`, ícone `AlertTriangle` do lucide) no `header`; `totals` passa a `colSpan=2` contagem · Valor · Vencimento vazio · Situação "Em aberto" · Meio "Pago" · `colSpan=2` vazio.
  - `features/charges/ChargeFilters.tsx` (`ChargeTabs`): sai o `Link` "Ver atrasados".
  - `features/charges/DailyReceiptsPage.tsx`, `useDailyReceipts.ts`, `receiptRows.ts`, `types.ts`: data inicial vazia (o pedido vai sem `date` e o servidor responde com hoje da unidade); depois da resposta, `DateField` com `min=since` e `max=today` entre as setas; validação local de faixa antes de pedir; setas escondidas nos limites. A data não vai para o endereço (D6).
  - `features/charges/ChargePreviewRows.tsx` (`Line` e `lines`): na tela larga, tabela com colunas Aluno, Modalidade · plano, Desconto, Valor (direita, `tabular-nums`) e Ações; abaixo de 640 px, o cartão atual.
  - `i18n/pt-BR.json`: `charges.panel.payments` → "Pagamentos e recibos"; novas `charges.panel.createdLine`, `charges.panel.canceledReason`, `charges.panel.renegotiatedReason`, `charges.daily.date`, `charges.daily.outOfRange`, `charges.preview.columns.{student,plan,discount,amount}`, `payments.receiptFile` ("recibo-{{number}}.pdf"), `payments.receiptFailed`; `charges.seeOverdue` continua (botão).
  - MSW `mocks/handlers.ts`: unidades com `createdAt` (as fixas em `"2025-01-01"`, as criadas no simulado na data do dia); `/billing/daily-receipts` devolve `today` e `since` e recusa data anterior a `since` com 400.
  - Estados: as telas já têm carregando, vazio, erro e sem permissão; a Recebimentos mostra o calendário só com a resposta.
- Segurança: sem rota nova e sem mudança de permissão; o PDF continua exigindo sessão e `COLLECTIONS` no alcance da unidade (o `fetch` leva o cookie); `since` não é revelado para unidade fora do alcance (CA11). Sem dado pessoal novo; leitura não audita (como hoje).
- Arquivos a criar: `V70__unit_created_at.sql`; `frontend/e2e/cobrancas.spec.ts`.
- Testes a alterar: back `payment/DailyReceiptsIT.java` (unidade com `created_at` fixo antes do relógio de 2026-10-20 e os casos de CA11), `payment/DailyReceiptsIsolationIT.java` (`since` não vaza), `billing/ChargesIT.java` (ordem padrão), `db/MigrationIT.java` (V69 → V70), `db/SeedDataIT.java`, `organization/UnitCreateIT.java` (grava `created_at` do relógio). Front `ChargesPage.test.tsx`, `ChargePanel.test.tsx`, `DailyReceiptsPage.test.tsx`, `ChargePreviewPage.test.tsx`, `RegisterPaymentDialog.test.tsx`, `mocks/dailyReceipts.msw.test.ts`; e2e `pagamento.spec.ts` (troca o `toHaveAttribute("href")` pelo evento de download) e `cobrancas.spec.ts`.
- Visual (`frontend/visual/casos.ts`): caso novo `cobrancas-previa-alunos` (rota `/cobrancas/previa`, admin, passo `{ clicar: "Ver alunos" }`).
- Reuso: `DateField` (`components/ui/date-field.tsx`, já usado com `max` em Registrar pagamento), `Button asChild`, `useToast`, `reasonLabel`, `formatCurrency`/`formatDate`/`formatDateTime`, `useBelowSm`, padrão de download de `PrivacyTab.tsx`.
- Contagem estimada de arquivos contáveis: cerca de 28 (back 8, front 20), sem as imagens do visual; só para medir.
- Telas que este item pode mudar (referências que podem ser regeradas, 1440 e 390, claro e escuro): `cobrancas`, `cobrancas-erro`, `cobrancas-sem-acesso` (cabeçalho), `cobrancas-recebimentos`, `cobrancas-previa`, `cobrancas-previa-alunos` (novo), `cobranca-painel`, `cobranca-registrar`, `cobranca-avulsa`, `cobranca-cancelar`, `cobranca-renegociar` (a lista de Cobranças fica atrás da janela). Qualquer outra referência que mude é defeito.
- Riscos: (a) ITs com relógio fixo antigo e unidade criada com `now()` real teriam `since > today`; mitigado pelo fixture gravar `created_at` e pela injeção do relógio na criação (percebido nos ITs de Recebimentos); (b) `URL.createObjectURL` não existe no jsdom: o teste de componente o simula; (c) mudar o rodapé muda as referências de Cobranças e as das janelas sobre ela (listadas acima); (d) `noInternalAnchors.test.ts` pode ter exceção para `/api/v1/receipts`: conferir e retirar se ficar sem uso.

## 5. Tarefas

Item em três etapas no mesmo branch e PR; cada etapa termina com `compile` (back) ou `lint` e `typecheck` (front) e os testes dela verdes, e um commit. Comandos do back-end a partir da raiz; do front-end, de dentro de `frontend/`. Para cada IT: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<Classes> -Djacoco.skip=true` (abaixo, "IT <Classes>").

Etapa 1: servidor e contrato

- [x] T1: `V70__unit_created_at.sql`, seed `02-configuracoes.sql`, `created_at` pelo relógio em `UnitCreation` e `Organizations`, caso novo em `MigrationIT` — cobre CA12 — prova: IT `MigrationIT,SeedDataIT,UnitCreateIT`.
- [x] T2: `DailyReceipts` com `today`, `since` e a recusa antes da criação; `DailyReceiptsIT`, `DailyReceiptsIsolationIT`; caso de ordem padrão em `ChargesIT`; `docs/openapi.yaml` — cobre CA11, CA2 (servidor) — prova: IT `DailyReceiptsIT,DailyReceiptsIsolationIT,ChargesIT` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.

Etapa 2: telas e MSW

- [x] T3: MSW (`createdAt` das unidades, `today`/`since` e 400 em `/billing/daily-receipts`) e Recebimentos do dia com calendário e setas nos limites — cobre CA9, CA10 (componente), CA11 (MSW) — prova: `npx vitest run src/features/charges/DailyReceiptsPage.test.tsx src/features/charges/receiptRows.test.ts src/mocks/dailyReceipts.msw.test.ts`.
- [x] T4: download do recibo (`apiBlob`, `downloadReceipt`) na janela Registrar pagamento e no painel; conferir a ausência de "Lançado por" e "sem taxa" — cobre CA6 (componente), CA7, CA8 — prova: `npx vitest run src/features/payments/RegisterPaymentDialog.test.tsx src/features/charges/ChargePanel.test.tsx src/test/noInternalAnchors.test.ts`.
- [x] T5: painel em ordem fixa com o histórico completo (cinco painéis do CA4, linhas do CA5) — cobre CA4, CA5 — prova: `npx vitest run src/features/charges/ChargePanel.test.tsx`.
- [x] T6: Cobranças com "Ver atrasados" no cabeçalho e rodapé alinhado; Prévia com "Ver alunos" em colunas — cobre CA1 (componente), CA2 (tela), CA3, CA13 — prova: `npx vitest run src/features/charges/ChargesPage.test.tsx src/features/charges/ChargePreviewPage.test.tsx src/test/a11y.test.tsx`.

Etapa 3: ponta a ponta e referências

- [x] T7: e2e `pagamento.spec.ts` (download real pela janela e pelo painel) e `cobrancas.spec.ts` (a criar: "Ver atrasados" leva à tela dentro da moldura; Recebimentos com `page.clock.install` recusa data futura; Prévia "Ver alunos" com valores em reais; cada tela dentro da moldura e sem rolagem lateral a 360 px) — cobre CA1, CA6, CA10 (e2e), CA14 — prova: `npx playwright test e2e/pagamento.spec.ts e2e/cobrancas.spec.ts` e `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts`.
- [x] T8: caso `cobrancas-previa-alunos` em `visual/casos.ts` e regerar só as referências de "Telas que este item pode mudar", conferindo a imagem de diferença das que mudarem — não cobre critério: passo 4 do fluxo da issue (caso visual das telas mexidas) — prova: `npm run test:visual:docker -- --update-snapshots -g "cobrancas|cobranca-painel|cobranca-registrar|cobranca-avulsa|cobranca-cancelar|cobranca-renegociar" --workers=2` e `git status frontend/visual/referencias` só com esses casos.

## 6. Decisões

- D1: "Ver atrasados" sai da linha das abas e fica só no cabeçalho, ao lado dos outros dois botões. Motivo: a issue pede o "mesmo formato" de Recebimentos e Prévia, e dois atalhos para a mesma tela na mesma vista repetem a ação. Alternativa: manter os dois. Na tela estreita os três botões continuam fora do cabeçalho, como hoje (a tela de atrasados é para a tela larga).
- D2: no rodapé, "Em aberto" fica sob "Situação" e "Pago" sob "Meio", porque são as colunas que mostram a situação em aberto e o valor pago; o total fica sob "Valor". Motivo: a RF-COB-01 pede os totais "alinhados com as colunas de valor", e o rodapé atual (#650) junta Pago e Em aberto num bloco à direita, sob Situação, Meio, Criado por e Ações. Alternativa: manter o bloco único à direita.
- D3: a linha "Criado por" sai do bloco Composição e vira a primeira linha de "Origem e histórico" ("Criada por … em …"), e o motivo passa a acompanhar a linha de quem cancelou ou renegociou. Motivo: a RF-COB-02 põe "quem criou" e "data e motivo" no histórico, e a seção passa a existir sempre (R4). Alternativa: repetir "Criado por" nos dois lugares.
- D4: o recibo é baixado pelo `fetch` da rota com sessão e salvo como arquivo (`Blob` + `<a download>`), sem mudar o servidor. Motivo: o link `<a href="/api/v1/receipts/…" target="_blank">` não passa pelo MSW (o service worker não intercepta navegação de nova aba) e, no servidor real, o PDF vem `inline` e abre em vez de baixar; com o `fetch`, a sessão vai pelo cookie, o MSW responde e o Playwright vê o evento de download. Alternativa: trocar o servidor para `attachment` e manter o link, que continua sem funcionar com o MSW.
- D5 (muda o comportamento): a data mínima do calendário vem da nova coluna `unit.created_at`, que não existia; as unidades já existentes recebem a data de entrada da organização. Motivo: a RF-COB-08 exige "não antes da criação da unidade" e a unidade não guardava essa data. O servidor também recusa a data anterior (não só a tela) e devolve `today`/`since` para a tela não calcular "hoje" no fuso do navegador. Alternativa: usar a entrada da organização para todas as unidades, que deixaria escolher dias antes de uma unidade nova existir.
- D6: a data escolhida em Recebimentos continua só no estado da tela, sem ir para o endereço. Motivo: hoje já é assim e a issue não pede; a RNF-56 trata de filtros de lista. Alternativa: `?data=` pelo `useQueryParams`, item de polimento se o dono quiser.
- D7: o recibo do portal (`PortalChargeHistory`, link para `/api/v1/portal/receipts/{code}/pdf`) tem o mesmo padrão de link e fica fora, porque a issue trata só da gestão e o portal não está na lista de telas. Sugestão de issue para a `entregar` conferir (abrir só se o mesmo defeito for confirmado lá).
- D8: "Criado por", ordem padrão e a janela Registrar pagamento sem "Lançado por" e sem "sem taxa" já foram entregues pelas #649 e #650; o item só acrescenta os testes que provam (CA2, CA8), sem refazer código.
- Suposição: o "Baixar recibo não baixa" observado pelo dono é o comportamento do link descrito em D4; se no ambiente real a causa for outra (por exemplo, sessão recusada na rota do PDF), a construção registra em "Construção" e o `PaymentReceiptIT` existente da rota com sessão continua sendo a prova do servidor.
- Suposição: a "Prévia da geração" já mostra os valores em formato brasileiro (`formatCurrency`); o que falta é o alinhamento em coluna. Se a construção achar valor fora do formato, corrige no mesmo T6.

## Construção

- T1 — arquivos: `backend/src/main/resources/db/migration/V70__unit_created_at.sql` (novo), `infra/seed/02-configuracoes.sql`, `organization/UnitCreation.java` (recebe `Clock`), `organization/Organizations.java`, testes `db/MigrationIT.java` (caso V70), `db/SeedDataIT.java` (unidades dois anos antes), `organization/UnitCreateIT.java` (relógio fixo, `created_at` igual ao do relógio) — prova: IT `MigrationIT,SeedDataIT,UnitCreateIT` → 8 + 28 + 11 testes, 0 falhas.
- T2 — arquivos: `payment/DailyReceipts.java` (`Day` com `today` e `since`; 400 antes da criação; fora do alcance `since = today`), `docs/openapi.yaml` (descrição da rota e esquema `DailyReceipts`), testes `payment/DailyReceiptsIT.java` (unidade criada em 15/10, caso `calendarBounds` com a borda de fuso: criada 23h de 15/10 em São Paulo, já 16/10 em UTC), `payment/DailyReceiptsIsolationIT.java` (`since` não vaza), `billing/ChargesIT.java` (`defaultOrderIsNewestCreated`) — prova: IT `DailyReceiptsIT,DailyReceiptsIsolationIT,ChargesIT` → 7 + 1 + 13, 0 falhas; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 4 + 3, 0 falhas.
- T3 — arquivos: `mocks/handlers.ts` (`unitCreatedOn`, `today`/`since`, 400 antes da criação), `features/charges/{DailyReceiptsPage.tsx,useDailyReceipts.ts,types.ts}`, `i18n/pt-BR.json` (`charges.daily.date`, `charges.daily.outOfRange`), testes `DailyReceiptsPage.test.tsx` (CA1 e CA2 sem ler o relógio; CA9; CA10 com 21/10 e 14/10), `mocks/dailyReceipts.msw.test.ts` (CA11 no MSW) — prova: `npx vitest run src/features/charges/DailyReceiptsPage.test.tsx src/features/charges/receiptRows.test.ts src/mocks/dailyReceipts.msw.test.ts` → 3 arquivos, 20 testes, 0 falhas.
- T4 — arquivos: `lib/api.ts` (`apiBlob` e o tratamento de erro comum `failure`), `features/payments/usePayment.ts` (`downloadReceipt`, `useReceiptDownload`; `receiptStaffPdfUrl` saiu), `RegisterPaymentDialog.tsx`, `ChargePanel.tsx` (número do recibo vira botão), `i18n` (`payments.receiptFile`, `payments.receiptFailed`), testes `RegisterPaymentDialog.test.tsx` (CA6, CA7 com 404 e 500, CA8) e `ChargePanel.test.tsx` (CA6 e CA7 pelo número do recibo) — prova: `npx vitest run src/features/charges/ChargePanel.test.tsx src/features/payments/RegisterPaymentDialog.test.tsx src/test/noInternalAnchors.test.ts` → 3 arquivos, 0 falhas. `noInternalAnchors.test.ts` não tinha exceção para `/api/v1/receipts` (risco d): nada a retirar.
- T5 — arquivos: `ChargePanel.tsx` (ordem Composição → Pagamentos e recibos → Lembretes enviados → Origem e histórico; histórico sempre presente, com "Criada por … em …" e o motivo junto de quem cancelou ou renegociou), `i18n` (`charges.panel.payments` = "Pagamentos e recibos", `createdLine`, `canceledReason`, `renegotiatedReason`), `ChargePanel.test.tsx` (CA4 com os cinco painéis, CA5, CA2 antigo atualizado) — prova: `npx vitest run src/features/charges/ChargePanel.test.tsx` → 0 falhas (no mesmo lote do T4: 43 testes).
- T6 — arquivos: `ChargesPage.tsx` ("Ver atrasados" no cabeçalho com `AlertTriangle`; rodapé com o total sob Valor, "Em aberto" sob Situação e "Pago" sob Meio), `ChargeFilters.tsx` (sai o link da linha das abas), `ChargePreviewRows.tsx` (`LinesTable` na tela larga, `LineActions` comum; cartão abaixo de 640 px), `i18n` (`charges.footerOpen`, `charges.footerPaid` no lugar de `footerPaidOpen`; `charges.preview.columns.{student,plan,discount,amount}`), testes `ChargesPage.test.tsx` (CA1, CA3 pelo índice da coluna), `ChargePreviewPage.test.tsx` (CA13 a 1440 e cartão a 360 no CA17) — prova: `npx vitest run src/features/charges/ src/features/payments/ src/mocks/dailyReceipts.msw.test.ts src/test/ src/components/tokens.test.ts telasCanvas` → 29 arquivos, 486 testes, 0 falhas (inclui `a11y.test.tsx` e `baseComponentClasses.test.ts`).
- T7 — arquivos: `frontend/e2e/pagamento.spec.ts` (evento de download pela janela e pelo painel, `recibo-1.pdf` começando com `%PDF`), `frontend/e2e/cobrancas.spec.ts` (novo: "Ver atrasados" no cabeçalho leva a `/cobrancas/atrasados` na moldura; Recebimentos com `page.clock.install` em 20/10/2026 recusa 21/10 e carrega 18/10; Prévia "Ver alunos" com valor em reais à direita; Cobranças, Recebimentos, Prévia e painel a 360 px na moldura e sem rolagem lateral) — prova: `npx playwright test e2e/pagamento.spec.ts e2e/cobrancas.spec.ts` → 5 passed; `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts` → 3 arquivos, 265 testes, 0 falhas.
- T8 — arquivos: `frontend/visual/casos.ts` (caso `cobrancas-previa-alunos`) e as referências abaixo — prova: `npm run test:visual:docker -- --update-snapshots -g "cobrancas|cobranca-painel|cobranca-registrar|cobranca-avulsa|cobranca-cancelar|cobranca-renegociar" --workers=2` → 56 passed; `git status frontend/visual/referencias` só com casos da lista "Telas que este item pode mudar" (atrasados, conferência, prévia sem alunos e sem acesso não mudaram). Imagens conferidas: `cobrancas-1440-claro` (três botões no cabeçalho, rodapé alinhado), `cobrancas-recebimentos-1440-claro` (campo de data entre as setas), `cobrancas-previa-alunos-1440-escuro` (colunas, valores à direita), `cobranca-painel-390-claro` (quatro seções na ordem, histórico com "Criada por Sistema em …"). A imagem `mcr.microsoft.com/playwright:v1.64.1-noble` já estava na máquina e ficou.

Testes do item: back `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT,SeedDataIT,UnitCreateIT -Djacoco.skip=true` e `… -Dit.test=DailyReceiptsIT,DailyReceiptsIsolationIT,ChargesIT …` → 68 testes, 0 falhas; contrato → 7, 0 falhas; `mvnw test-compile` → ok. Front `npm run lint` → 0 problemas; `npm run typecheck` → ok; vitest (lote do T6) → 486, 0 falhas; `npx vitest run telasCanvas tokens` → 6 arquivos, 292, 0 falhas; e2e dos dois specs → 5 passed. Regressão não roda nesta fase (AGENTS.md, "Quem roda o quê").
Desvios:
- `downloadReceipt(code, fileName)` recebe o nome já traduzido e o hook `useReceiptDownload` (em `usePayment.ts`) junta download, aviso de erro e estado de carregando, usado pela janela e pelo painel; o plano dizia `downloadReceipt(code, number)` com o `t` dentro. Motivo: `usePayment.ts` não tinha acesso ao `t` fora de um hook, e o mesmo tratamento de erro valia para os dois lugares.
- Recebimentos: além do `key` pela unidade da barra, trocar a unidade no seletor da própria tela zera a data e os limites (a data escolhida numa unidade pode estar antes da criação da outra).
- Sem commit por etapa: a skill `construir` não faz commit (o commit único é da `entregar`); as três etapas ficaram na pasta de trabalho, cada uma com a prova verde antes da seguinte.
- Durante a T6, um `npx prettier --write` sem configuração do projeto reformatou arquivos fora do item; todos foram devolvidos ao estado do `HEAD` (`git checkout --` arquivo a arquivo) e as mudanças do item, refeitas à mão. O diff final só tem as mudanças do item.
Referências visuais: regeradas `cobrancas-{1440}-{claro,escuro}`, `cobrancas-erro-1440-{claro,escuro}` (cabeçalho e rodapé), `cobrancas-recebimentos-{1440,390}-{claro,escuro}` (calendário), `cobranca-painel-{1440,390}-{claro,escuro}` (ordem das seções e histórico), `cobranca-avulsa-1440-*`, `cobranca-cancelar-1440-*`, `cobranca-registrar-1440-*`, `cobranca-renegociar-1440-*` (lista de Cobranças atrás da janela); novas `cobrancas-previa-alunos-{1440,390}-{claro,escuro}`. Todas em `frontend/visual/referencias/`.
Contagem de arquivos contáveis: 31 (back 10 com a migração e o seed; front 21 com e2e, i18n e o caso visual), sem as imagens.
Não é do item: nada.

### Correção da rodada 1

Causa: `produto`.
- MSW recusava data passada de unidade fora do alcance (deve ser 200 vazio, como o servidor e o contrato) — arquivos: `frontend/src/mocks/handlers.ts` (`if (reach && date < since)`), `frontend/src/mocks/dailyReceipts.msw.test.ts` (caso "#652, CA11" pede a unidade de fora com `date=2024-12-31` e espera 200, `count` 0 e `since === today`) — prova: `npx vitest run src/mocks/dailyReceipts.msw.test.ts src/features/charges/DailyReceiptsPage.test.tsx` → 2 arquivos, 16 testes, 0 falhas; `npm run lint` → 0 problemas; `npm run typecheck` → ok.
Achados opcionais (sugestões) não aplicados. Sem mudança visual: referências não regeradas.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 04/12/2026, estado 69b4f1344f94debce76a90d87245e6b7db23e0b4

Base: `8b99463f` (merge-base com `origin/dev`). Logs em `C:\Users\natha\AppData\Local\Temp\claude\s\830598282406\scratchpad\` (`be-*.log`, `fe-*.log`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ChargesPage.test.tsx` "#652 CA1" (três links-botão, sem link na linha das abas); e2e `cobrancas.spec.ts:56` "Ver atrasados no cabeçalho leva aos atrasados dentro da moldura" ✓ |
| CA2 | PASSOU | `ChargesIT.defaultOrderIsNewestCreated` ✓ (13/13); testes existentes de `ChargesPage.test.tsx` (`sort=createdAt,desc`, "Sistema") verdes no `npm test` |
| CA3 | PASSOU | `ChargesPage.test.tsx` (índice da coluna Valor, Situação, Meio com `text-right` e `tabular-nums`); `ChargesPage.tsx` rodapé: colSpan 2 · Valor · vazio · Em aberto · Pago · colSpan 2 |
| CA4 | PASSOU | `ChargePanel.test.tsx` `it.each` "#652 CA4" com os cinco painéis; histórico agora renderizado sempre (`ChargePanel.tsx`, bloco "Origem e histórico" sem condição) |
| CA5 | PASSOU | `ChargePanel.test.tsx` "#652 CA5" (criada por, cancelado por … · motivo); renegociada coberta pela linha `renegotiatedReason` e pelo caso de CA4 |
| CA6 | PASSOU | e2e `pagamento.spec.ts:34` ✓ (download `recibo-1.pdf` começando com `%PDF`, pela janela e pelo painel); componente `RegisterPaymentDialog.test.tsx` CA6 e `ChargePanel.test.tsx` "#652 CA6" |
| CA7 | PASSOU | `it.each([404, 500])` em `RegisterPaymentDialog.test.tsx` e `ChargePanel.test.tsx` ✓ |
| CA8 | PASSOU | `RegisterPaymentDialog.test.tsx` "#652 CA8" ✓ |
| CA9 | PASSOU | `DailyReceiptsPage.test.tsx` "#652 CA9" ✓ (`min`/`max`, 18/10 carrega, setas nos limites) |
| CA10 | PASSOU | `DailyReceiptsPage.test.tsx` `it.each` "#652 CA10" (21/10 e 14/10: aviso, sem pedido); e2e `cobrancas.spec.ts:69` com `page.clock.install` ✓ |
| CA11 | PASSOU | servidor: `DailyReceiptsIT.calendarBounds` (borda de fuso) e `DailyReceiptsIsolationIT` ✓. No MSW, o caso pedido no teste passa, mas o handler recusa data passada de unidade fora do alcance (ver achado) |
| CA12 | PASSOU | `MigrationIT.v70UnitCreatedAt` ✓, `UnitCreateIT.creates` (relógio fixo) ✓, `SeedDataIT` (dois anos antes) ✓ |
| CA13 | PASSOU | `ChargePreviewPage.test.tsx` "#652 CA13" (1440 tabela, 360 cartão); e2e `cobrancas.spec.ts:87` ✓ (`text-align: right`, `R$ …`) |
| CA14 | PASSOU | e2e `cobrancas.spec.ts:103` (moldura e sem rolagem lateral a 360 px) ✓; `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `a11y.test.tsx` verdes no `npm test` |

Comandos:
- `./backend/mvnw -f backend/pom.xml -q test` → EXIT 0 (inclui `OpenApiContractTest` e `ContractRoutesTest`).
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT,SeedDataIT,UnitCreateIT,DailyReceiptsIT,DailyReceiptsIsolationIT,ChargesIT -Djacoco.skip=true` → 68 testes, 0 falhas, 0 erros.
- `frontend/`: `npm run lint` → 0 problemas; `npm run typecheck` → ok; `npm run build` → ok; `npm test` → 287 arquivos, 3268 testes, 0 falhas.
- `npm run e2e -- e2e/pagamento.spec.ts e2e/cobrancas.spec.ts` → 1 passed (o script filtra `@critical`; `cobrancas.spec.ts` não tem marca), então também `npx playwright test e2e/pagamento.spec.ts e2e/cobrancas.spec.ts` → 5 passed.
- Visual das telas do item, sem `--update-snapshots`: `npm run test:visual:docker -- -g "cobrancas|cobranca-painel|cobranca-registrar|cobranca-avulsa|cobranca-cancelar|cobranca-renegociar" --workers=2` → 56 passed, 0 falhas (todos os casos `cobrancas-*`, `cobranca-painel`, `cobranca-registrar`, `cobranca-avulsa`, `cobranca-cancelar`, `cobranca-renegociar`, 1440 e 390, claro e escuro). Nenhum container deixado; referências não alteradas.
- Visual do CI (suíte inteira): no CI do PR.

Achados:
- obrigatório, código, `frontend/src/mocks/handlers.ts`, handler `GET /billing/daily-receipts` (`const since = reach ? … : today; if (date < since) return studentBad("date", "anterior à criação da unidade")`) — esperado: unidade fora do alcance responde 200 com a resposta vazia para qualquer data não futura, como o servidor (`DailyReceipts.java`, ramo `Access.NONE`, que não confere `since`; `DailyReceiptsIT` já prova `date=2026-01-01` vazio para a unidade de fora) e como o contrato ("Unidade fora do alcance: resposta vazia, com `since` igual a `today`") e o CA11 ("unidade fora do alcance continua com a resposta vazia"); observado: no MSW, unidade fora do alcance com qualquer data anterior a hoje cai no `since = today` e recebe 400 no campo `date`, o que antes do item era 200 vazio; evidência: leitura do handler (linhas ~4741-4744), o teste novo de `dailyReceipts.msw.test.ts` só pede a unidade de fora sem data; regra do AGENTS.md "os handlers MSW batem com ele [OpenAPI]"; corrigir: recusar a data anterior só no alcance (`if (reach && date < since)`), e acrescentar ao caso "#652, CA11" de `dailyReceipts.msw.test.ts` um pedido da unidade de fora com data passada esperando 200 vazio com `since === today`.
- sugestão, código, `frontend/src/mocks/handlers.ts` (`unitCreatedOn.set(unit.id, new Date()…)`) — o simulado lê o relógio direto; segue o padrão já existente do mesmo handler (`today` com `new Date()`), por isso não é achado obrigatório.
- sugestão, código, `frontend/src/features/payments/usePayment.ts` (`downloadReceipt`) — `URL.revokeObjectURL` logo depois do `click()` segue `PrivacyTab.tsx`; funciona no Chromium (e2e), mas alguns navegadores preferem revogar no próximo tique (`setTimeout`).
- sugestão, processo — `npm run e2e -- <spec>` do AGENTS.md só roda testes `@critical`; o `cobrancas.spec.ts` novo não tem marca e, assim, fica só no `e2e:full` do CI (PR para `main`). Avaliar se algum caso do spec deveria levar `@critical`.

Instáveis: nenhum.

### Rodada 2 — OK — 04/12/2026, estado 9ac45697cc76d33f185b1e2a48cc4a6b4a0278b3

Diff desde a rodada 1 (`69b4f134…`): só `frontend/src/mocks/handlers.ts` (`if (reach && date < since)`) e `frontend/src/mocks/dailyReceipts.msw.test.ts` (unidade de fora com `date=2024-12-31` → 200, `count` 0, `since === today`). Logs em `C:\Users\natha\AppData\Local\Temp\claude\s\830598282406\scratchpad\` (`*-r2.log`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1; e2e `cobrancas.spec.ts` rodado de novo ✓ |
| CA2 | PASSOU | mantido da rodada 1; `ChargesIT` 13/13 de novo |
| CA3 | PASSOU | mantido da rodada 1 |
| CA4 | PASSOU | mantido da rodada 1 |
| CA5 | PASSOU | mantido da rodada 1 |
| CA6 | PASSOU | mantido da rodada 1; e2e `pagamento.spec.ts:34` ✓ de novo |
| CA7 | PASSOU | mantido da rodada 1 |
| CA8 | PASSOU | mantido da rodada 1 |
| CA9 | PASSOU | mantido da rodada 1; `DailyReceiptsPage.test.tsx` verde no `npm test` |
| CA10 | PASSOU | mantido da rodada 1; e2e `cobrancas.spec.ts:69` ✓ de novo |
| CA11 | PASSOU | achado da rodada 1 corrigido: o handler só recusa data anterior à criação no alcance; `dailyReceipts.msw.test.ts` "#652, CA11" pede a unidade de fora com data passada e recebe 200 vazio com `since === today` ✓; servidor `DailyReceiptsIT` e `DailyReceiptsIsolationIT` ✓ |
| CA12 | PASSOU | mantido da rodada 1; `MigrationIT` 8, `SeedDataIT` 28, `UnitCreateIT` 11 ✓ de novo |
| CA13 | PASSOU | mantido da rodada 1 |
| CA14 | PASSOU | mantido da rodada 1; `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts` verdes no `npm test`; e2e `cobrancas.spec.ts:103` ✓ |

Comandos:
- `./backend/mvnw -f backend/pom.xml -q test` → EXIT 0.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=MigrationIT,SeedDataIT,UnitCreateIT,DailyReceiptsIT,DailyReceiptsIsolationIT,ChargesIT -Djacoco.skip=true` → 68 testes, 0 falhas, BUILD SUCCESS.
- `frontend/`: `npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0; `npm test` → 287 arquivos, 3268 testes, 0 falhas.
- `npm run e2e -- e2e/pagamento.spec.ts e2e/cobrancas.spec.ts` → 1 passed (só `@critical`); `npx playwright test e2e/pagamento.spec.ts e2e/cobrancas.spec.ts` → 5 passed.
- Visual das telas do item, sem `--update-snapshots`: `npm run test:visual:docker -- -g "cobrancas|cobranca-painel|cobranca-registrar|cobranca-avulsa|cobranca-cancelar|cobranca-renegociar" --workers=2` → 56 passed; referências não alteradas; nenhum container deixado.
- Visual do CI (suíte inteira): no CI do PR.

Achados:
- nenhum obrigatório. As sugestões da rodada 1 (relógio direto no MSW, revogar a URL no próximo tique, marca `@critical` no `cobrancas.spec.ts`) continuam valendo como sugestão.

Instáveis: nenhum.

## Entrega

- O que muda: "Ver atrasados" só no cabeçalho; rodapé de totais alinhado às colunas de valor; painel da cobrança com as quatro seções sempre na mesma ordem e "Origem e histórico" sempre presente (criada por, substituída/substitutas, renegociação e cancelamento com motivo); "Baixar recibo" baixa o PDF pela janela e pelo painel, com estado de carregando e erro em aviso; calendário de Recebimentos limitado a hoje para trás e à data de criação da unidade (migração V70, `unit.created_at`); lista "Ver alunos" da Prévia com valores alinhados.
- Verificação: rodada 2 `OK` (estado `9ac45697`). A única mudança depois dela é o próprio arquivo do item. Regressão local não rodada nesta fase: `origin/dev` está em `8b99463f`, igual à base do item, sem avanço.
- Decisões (detalhe em "Decisões"): D1 a D8. D4: recibo baixado por `fetch` com sessão. D5: `unit.created_at` novo, com a data de entrada da organização para unidades existentes. D7: recibo do portal fica fora.
- Limitações: o visual da suíte inteira e o `e2e:full` ficam só para o CI do PR. O `cobrancas.spec.ts` não tem marca `@critical`, então o `npm run e2e` local não o roda; o `e2e:full` do CI roda. Sugestões opcionais da rodada 1 (revogar a URL do recibo em `setTimeout`; relógio direto no MSW) não aplicadas.
