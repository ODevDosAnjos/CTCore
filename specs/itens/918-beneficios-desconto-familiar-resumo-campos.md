# #918 · Benefícios: Desconto Familiar, resumo estável e campos da mesma largura

Origem: issue #918 (Sprint 11.6 · Telas, item P31). Regras: RN-BEN-09, RF-BEN-02 (`docs/especificacao/07-planos-e-beneficios.md`, já alteradas), RF-BEN-03, decisão 61 em `docs/auditoria/decisoes-canvas.md`, R6, R7 e R12 de `docs/design/README.md`.
Módulo: planos e benefícios. Telas que este item pode mudar: janelas "Conceder benefício" (aberta por Benefícios, pela ficha do aluno e pela prévia de cobranças) e "Editar benefício"; na lista Benefícios e no histórico, só o texto do motivo "Família". Nenhuma outra.
Tempos: especificar 5 min · construir 28 min (2 rodadas) · verificar 47 min (regressão 43 min, 2 rodadas) · entregar ENTREGAR_MIN

## 1. Objetivo

Coordenador e Administrador veem o motivo "Desconto Familiar" no lugar de "Família", e as janelas de conceder e editar benefício mostram o resumo desde a abertura, sem sumir ao trocar o tipo, com "Cancelar" e "Encerrar" com cara de botão e os campos da mesma largura. Fica fora: regra de cálculo, permissões, rotas, a janela "Encerrar benefício" e o botão "Cancelar" das outras janelas.

## 2. Requisitos

- R1: o motivo de código `FAMILY` se chama "Desconto Familiar" na tela e no servidor (RN-BEN-09, RF-BEN-02).
- R2: benefício antigo com o motivo gravado como texto "Família" passa a ter o código `FAMILY` (migração).
- R3: nas janelas Conceder e Editar o bloco "Resumo" aparece desde a abertura e não some ao trocar o tipo nem ao digitar (R12).
- R4: em Conceder e Editar, "Cancelar" e "Encerrar" são botões com contorno (R6), "Encerrar" em vermelho (R7), e o rodapé cabe em 360 px sem quebrar (D3).
- R5: os campos das duas janelas têm a mesma largura.

## 3. Critérios de aceite

- CA1 (R1): a lista de motivos de Conceder e de Editar mostra "Desconto Familiar" e não "Família"; a coluna "Motivo" de um benefício `FAMILY` mostra "Desconto Familiar"; `Reasons.label("FAMILY")` devolve o mesmo.
- CA2 (R2): depois da migração, benefício sem código com texto "Família" (com ou sem acento, maiúsculas ou espaços nas pontas) fica com `reason_code = 'FAMILY'` e `reason` nulo; texto diferente ("Situação financeira da família") e benefício com código não mudam; `SeedDataIT` verde.
- CA3 (R3): ao abrir Conceder, antes de escolher o aluno, o bloco "Resumo" já existe com a linha de apoio; com os dados completos mostra plano, benefício, nova mensalidade e mês.
- CA4 (R3): em Conceder e em Editar, trocar de "Bolsa" para "Desconto em Reais" sem valor mantém o bloco, com a linha de apoio; enquanto a prévia nova carrega, o bloco continua (sem trocar por "Carregando").
- CA5 (R4): "Cancelar" (Conceder e Editar) e "Encerrar" (Editar, nome acessível "Encerrar benefício") têm contorno de botão; "Encerrar" continua abrindo a janela de encerrar; em 360 px o rodapé não estoura a janela.
- CA6 (R5): a 1440 px o campo "Motivo" tem a mesma largura de "Percentual"/"Valor" e "Validade".
- CA7: as duas janelas seguem com axe sem violações nos dois temas e usáveis a 360 px; os estados de erro e sem permissão da prévia continuam como hoje.

## 4. Plano técnico

- Banco: migração nova `V116__family_discount_reason.sql` (usar o próximo número livre da `dev`; hoje V115 é a última): `update benefit set reason_code = 'FAMILY', reason = null where reason_code is null and lower(btrim(reason)) in ('família', 'familia');`. O código `FAMILY` não muda. Sem seed novo. A auditoria antiga não é reescrita.
- Back-end: só o rótulo em `backend/src/main/java/br/com/ctcore/reason/Reasons.java`. Teste da migração em `backend/src/test/java/br/com/ctcore/db/MigrationIT.java`, no formato de `v72BenefitRules`.
- API, contrato e MSW: não mudam (trafega o código).
- Front-end (em `frontend/src/`):
  - `i18n/pt-BR.json`: `reasons.FAMILY` = "Desconto Familiar"; `benefits.edit.end` = "Encerrar", `benefits.edit.endLabel` = "Encerrar benefício" (novo); linha de apoio do resumo (`benefits.grant.summary.empty`).
  - `features/benefits/BenefitTerms.tsx`: `BenefitSummary` devolve sempre o `SummaryBox` (que já cumpre a R12, com `emptyText`): `ready` mostra as linhas; `loading` mantém as últimas linhas mostradas; `idle` mostra a linha de apoio (sem número do tipo anterior). `error` e `forbidden` seguem como hoje. `BenefitTermsFields`: `ReasonSelect` entra na grade de duas colunas.
  - `features/benefits/EditBenefitDialog.tsx`: botão `variant="danger"`, texto curto com `aria-label`; `cancelVariant="secondary"`.
  - `features/benefits/GrantBenefitDialog.tsx`: `cancelVariant="secondary"`.
  - `features/students/ModalityPickers.tsx`: `ModalityDialog` ganha `cancelVariant` (padrão `ghost`, as outras janelas não mudam).
- Visual: casos `beneficio-conceder`, `beneficio-editar`, `beneficio-ja-tem` já existem; regerar só o que mudar (`beneficio-encerrar` e `beneficios` não devem mudar).
- Rotas e telas: nenhuma rota nova; segue o padrão (e2e abre dentro da moldura).
- Risco: testes que procuram o botão pelo texto "Encerrar Benefício"; o nome acessível passa a "Encerrar benefício".

## 5. Tarefas

- [x] T1: migração V116 e teste em `MigrationIT`; rótulo em `Reasons.java`. CA1, CA2. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='MigrationIT,SeedDataIT' -Djacoco.skip=true`.
- [x] T2: textos pt-BR e `BenefitTerms.tsx` (resumo estável, motivo na grade), com testes em `GrantBenefitDialog.test.tsx` e `EditBenefitDialog.test.tsx`. CA1, CA3, CA4, CA6, CA7. Prova: `npx vitest run src/features/benefits` (em `frontend/`).
- [x] T3: `cancelVariant` em `ModalityDialog` e botões nas duas janelas, com os testes ajustados. CA5. Prova: mesmo comando de T2.
- [x] T4: jornada e2e `frontend/e2e/beneficios-resumo.spec.ts` (@critical): dentro da moldura, Conceder e Editar, trocar o tipo sem o resumo sumir; rodapé da edição sem estouro em 360 px. CA3 a CA5. Prova: `npm run e2e -- beneficios-resumo`.
- [x] T5: regerar as referências que mudaram (`npm run test:visual:docker -- --update-snapshots -g "beneficio" --workers=2`) e listar no PR. CA5, CA6.
- [x] T6: `npm run lint`, `npm run typecheck` e `npm run test:estrutura`. CA7.

## 6. Decisões

- D1: o código continua `FAMILY`; muda só o rótulo. Alternativa: renomear o código; rejeitada por mexer em contrato e dados sem ganho na tela.
- D2 (decisão do agente, muda dado): a "migração dos benefícios existentes" converte o texto antigo exatamente igual a "Família" para o código `FAMILY`; textos livres que só citam família ficam como estão. Motivo: benefícios com código já passam a mostrar o nome novo sozinhos. Alternativa: converter todo texto com "família"; rejeitada por trocar o sentido de motivos como "Situação financeira da família".
- D3 (decisão do agente, texto): o botão mostra "Encerrar" (como a issue escreve), com nome acessível "Encerrar benefício"; com o texto atual os três botões não cabem em 360 px. Alternativa: rodapé em duas linhas; rejeitada pela R7.
- D4 (decisão do agente, visual): "mesma largura" é o campo "Motivo", o único mais largo que os demais; ele entra na grade de duas colunas (no celular segue inteiro). Alternativa: todos os campos em uma coluna; rejeitada por alongar a janela.
- D5 (decisão do agente, visual): sem valor, o resumo mostra só a linha de apoio; não repete números do tipo anterior.
- Suposição: "Cancelar" como botão vale só para Conceder e Editar; se o dono quiser em todas as janelas, muda o padrão de `ModalityDialog` em item próprio.

## Construção

- T1: `V116__family_discount_reason.sql` (V115 segue a última da dev), `Reasons.java`, `MigrationIT.v116FamilyDiscountReason`. `mvnw verify -Dit.test='MigrationIT,SeedDataIT'` → passou.
- T2: `pt-BR.json`, `BenefitTerms.tsx`, `GrantBenefitDialog.test.tsx`, `EditBenefitDialog.test.tsx`. `npx vitest run src/features/benefits` → 44 passaram.
- T3: `ModalityPickers.tsx` (`cancelVariant`), `EditBenefitDialog.tsx`, `GrantBenefitDialog.tsx`. Mesmo comando → passou.
- T4: `e2e/beneficios-resumo.spec.ts`. `npm run e2e -- beneficios-resumo` → 1 passou.
- T5: `npm run test:visual:docker -- --update-snapshots -g "beneficio" --workers=2` → 20 passaram. Regeradas 12 referências (`beneficio-conceder`, `beneficio-ja-tem` e `beneficio-editar`, 390 e 1440, claro e escuro): botões com contorno, "Encerrar" e campo Motivo na grade. `beneficios` e `beneficio-encerrar` não mudaram. Conferidas à vista `beneficio-editar-390-claro` e `beneficio-conceder-1440-claro`.
- T6: `npm run lint`, `npm run typecheck` → sem erros; `npm run test:estrutura` → 955 passaram.
- Regressão completa: não é da construção; fica para a verificação e o CI.
- Arquivos contáveis: 11 (código, testes e i18n).
- Desvios: nenhum.

### Correção da rodada 1

- Causa: `produto`. Achado 1 (CA2): `V116` passa a tirar e repor a `force row level security` de `benefit` em volta do `update`, como na V115. A sugestão 1 não foi feita.
- Teste: `MigrationIT.v116FamilyDiscountReason` agora roda o script como dono `nosuperuser nobypassrls`. Sem as duas linhas, falhou (`expected "FAMILY|null" but was "null|Família"`); com elas, `mvnw verify -Dit.test='MigrationIT,SeedDataIT' -Djacoco.skip=true` → passou.
- Front-end não mudou nesta correção; nada rodado nele.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — d081cd0aa34f11485920b54f4d2a6111c2b05d8f

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | Teste do Editar (opção "Desconto Familiar", sem "Família"; lista comum `ReasonSelect` nas duas janelas); coluna usa `t("reasons.FAMILY")` (`reasons/reasonLabel.ts`), alterado em `pt-BR.json`; `Reasons.label` conferido no diff |
| CA2 | NÃO PASSOU | `MigrationIT` e `SeedDataIT` verdes, mas só com o Flyway como superusuário; com dono sem superusuário a migração não muda nada (achado 1) |
| CA3 | PASSOU | `GrantBenefitDialog.test.tsx` "#918 CA3/CA5" e e2e |
| CA4 | PASSOU | testes "#918 CA4" (Conceder, prévia pendente) e do Editar; e2e nas duas janelas |
| CA5 | PASSOU | testes (classe `border`, vermelho, nome acessível), e2e em 360 px, referências 390 e 1440 vistas |
| CA6 | PASSOU | referência `beneficio-editar-1440-escuro`: "Motivo" com a largura de "Valor" e "Validade"; visual verde |
| CA7 | PASSOU | axe nos dois temas nos testes das duas janelas, verdes; erro e sem permissão sem mudança no diff |

Comandos:

- `npm run lint`, `npm run typecheck`, `npm run build` → sem erros; `npm run test:estrutura` → 955 passaram.
- `npx vitest related <BenefitTerms, Edit/GrantBenefitDialog e testes, ModalityPickers> --run` → 119 arquivos, 1881 testes passaram (1189 s; `ModalityPickers` puxa boa parte da suíte).
- `mvnw test` → 225 passaram. `mvnw verify -Dit.test=MigrationIT,SeedDataIT -Djacoco.skip=true` → 42 passaram (13 + 29).
- `npm run e2e:full -- beneficios-resumo` → 1 passou.
- `npm run test:visual:docker -- -g "beneficio" --workers=2` (sem `--update-snapshots`) → 20 passaram: `beneficios`, `beneficio-conceder`, `beneficio-ja-tem`, `beneficio-editar` e `beneficio-encerrar`, cada um em 1440 e 390, claro e escuro.
- Prova do achado 1: `postgres:16.4-alpine` descartável (removido), tabela com a mesma política e `force row level security`, dono `nosuperuser nobypassrls`, o `update` da V116 → `UPDATE 0`, linha continua "Família" sem código.

Achados obrigatórios:

1. [código] `backend/src/main/resources/db/migration/V116__family_discount_reason.sql`: o `update` roda sob a `force row level security` de `benefit` (V34), sem `app.organization_id`.
   - Esperado (CA2, card "migração dos benefícios existentes"): os benefícios antigos ganham o código `FAMILY` com o dono das tabelas sem superusuário, configuração que o projeto prevê (`HomologationSeedIT`; comentário e solução na V115).
   - Observado: nesse caso o `update` afeta 0 linhas, sem erro, e a versão fica marcada como aplicada (não roda de novo). `MigrationIT` não pega porque migra como superusuário.
   - Corrigir: envolver o `update` em `alter table benefit no force row level security;` e `alter table benefit force row level security;`, como na V115, e fazer o `v116FamilyDiscountReason` aplicar a V116 com um dono `nosuperuser nobypassrls` (ou provar o mesmo de outra forma que falhe sem as duas linhas).

Sugestões:

1. `BenefitTerms.tsx`: durante o carregamento, `last` pode mostrar por um instante as linhas da modalidade ou do tipo anterior (trocar de modalidade direto, ou de tipo com os dois valores preenchidos). O botão de salvar fica desabilitado; não impede.

Observação fora do item: V72 também altera `benefit` sem tirar o `force`; não julgada aqui.

Resultado: CORRIGIR_CODIGO.

### Rodada 2 — OK — 6ef5f6fe8e02321959c81e44939a75a49216e689

Desde a rodada 1 mudaram só `V116`, `MigrationIT` e este arquivo; o front-end é o mesmo.

| Critério | Status | Evidência |
| --- | --- | --- |
| CA1 | PASSOU | mantido da rodada 1; testes rodados de novo |
| CA2 | PASSOU | `V116` tira e repõe a `force row level security` em volta do `update` (como na V115); `v116FamilyDiscountReason` aplica o script como dono `nosuperuser nobypassrls`; `MigrationIT` 13 e `SeedDataIT` 29, verdes |
| CA3 | PASSOU | mantido da rodada 1; testes e e2e rodados de novo |
| CA4 | PASSOU | mantido da rodada 1; testes e e2e rodados de novo |
| CA5 | PASSOU | mantido da rodada 1; testes, e2e e visual rodados de novo |
| CA6 | PASSOU | mantido da rodada 1; visual rodado de novo |
| CA7 | PASSOU | mantido da rodada 1; testes rodados de novo |

Achado 1 da rodada 1: corrigido.

Comandos:

- `mvnw test` → 225 passaram. `mvnw verify -Dit.test=MigrationIT,SeedDataIT -Djacoco.skip=true` → 42 passaram.
- `npm run lint`, `npm run typecheck`, `npm run build` → sem erros; `npm run test:estrutura` → 955 passaram.
- `npx vitest related <BenefitTerms, Edit/GrantBenefitDialog e testes> --run` → 106 arquivos, 1778 testes passaram. `ModalityPickers.tsx` e `pt-BR.json` ficaram fora por serem compartilhados (AGENTS.md); o resto é do CI.
- `npm run e2e:full -- beneficios-resumo` → 1 passou.
- `npm run test:visual:docker -- -g "beneficio" --workers=2` (sem `--update-snapshots`) → 20 passaram.

Achados obrigatórios: nenhum. Sugestão 1 da rodada 1 (linhas antigas no resumo durante o carregamento) segue opcional.

Resultado: OK.

## Entrega

Closes #918

- O motivo `FAMILY` passa a se chamar "Desconto Familiar" na tela e no servidor; a migração `V116` converte o texto antigo "Família" para o código `FAMILY`, inclusive com o dono das tabelas sem superusuário.
- Conceder e Editar benefício: resumo visível desde a abertura, sem sumir ao trocar o tipo; "Cancelar" e "Encerrar" com contorno ("Encerrar" em vermelho, nome acessível "Encerrar benefício"); campo "Motivo" na grade de duas colunas.
- Verificação (rodada 2, OK): `mvnw test`, `MigrationIT` e `SeedDataIT`, lint, typecheck, build, estrutura, testes ligados aos arquivos do item, e2e `beneficios-resumo` e 20 casos visuais `beneficio*`.
- Referências visuais regeradas (12): `beneficio-conceder`, `beneficio-ja-tem` e `beneficio-editar`, 390 e 1440, claro e escuro (botões com contorno, "Encerrar" e "Motivo" na grade).
- Decisões do agente: D2 (só o texto exatamente "Família" é convertido), D3 (botão "Encerrar"), D4 e D5 (largura do "Motivo" e resumo sem valor).
- Limitação: durante o carregamento, o resumo pode mostrar por um instante as linhas do tipo ou da modalidade anterior; o botão de salvar fica desabilitado.
