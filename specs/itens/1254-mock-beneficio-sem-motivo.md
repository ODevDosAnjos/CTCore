# 1254 — Técnica · benefício sem código de motivo no mock derruba a tela Benefícios

Origem: issue #1254. Branch: `item/1254-mock-beneficio-sem-motivo`.
Tempos: especificar 0 (plano aprovado antes da construção) · construir 12

## 1. Objetivo

Com os cenários do mock ligados, a tela Benefícios e o painel da cobrança cancelada abrem, em vez de cair por chave de tradução ausente. Quem muda é o mock: a tela já segue o contrato e trata o registro antigo (`reason` nulo e texto em `reasonText`).

Fora do escopo: tela, back-end, contrato, seed e i18n; o `planValueCents` que o benefício da Isadora não informa (o mock devolve 0; não derruba nada).

## 2. Requisitos

- R1: no mock, `reason` é código do catálogo ou nulo; texto livre só em `reasonText` (`docs/openapi.yaml`, `BenefitRow` e `ChargeDetail`).
- R2: o benefício do cenário sai com todas as chaves obrigatórias de `BenefitRow`.

## 3. Critérios de aceite

- CA1 (R1, R2): dado os cenários ligados, quando `/beneficios` abre, então o benefício da Isadora mostra "Bolsa integral do projeto social".
- CA2 (R1): dado os cenários ligados, quando o painel da cobrança cancelada abre, então mostra "motivo: Cobrança lançada em duplicidade".
- CA3 (R1, R2): `GET /benefits` e `GET /charges/{id}` do cenário seguem o contrato nos campos de motivo.

## 4. Plano técnico

- Dados do back-end, API, segurança: não mudam. Telas que este item pode mudar: nenhuma (nenhum código de tela muda).
- `frontend/src/mocks/cenarios/cobrancas.ts`: a cobrança cancelada e o benefício passam o texto em `reasonText`; o benefício leva `reason: null` e o `as unknown as MockBenefit[]` dá lugar à anotação de tipo, para o `typecheck` acusar campo faltando.
- Testes: `cenarios-cobrancas.msw.test.ts`, `BenefitsPage.test.tsx` e `ChargePanel.test.tsx`, com data fixa e cenários ligados (o `setup.ts` os desliga depois de cada teste).

## 5. Tarefas

- [x] T1: testes do cenário e das duas telas, falhando antes da correção — cobre CA1, CA2, CA3
- [x] T2: corrigir o mock — cobre CA1, CA2, CA3

## 6. Decisões

- D1: corrigir o mock, não a tela. Um desvio na tela para código desconhecido esconderia o erro que o modo estrito do i18n existe para mostrar.
- D2: manter o benefício como registro antigo (`reason: null` + texto), caso que existe no banco real, em vez de dar um código válido.
- D3: incluir a cobrança cancelada do cenário, que a issue não cita: mesmo defeito, mesmo arquivo.
- D4: não restringir `MockCharge.reason` ao tipo dos códigos agora; mexeria em vários pontos de `handlers.ts`, e o teste novo cobre.

## Construção

Antes da correção (`npx vitest run` dos três arquivos de teste): 4 falhas, 60 passam.

- cenário, benefícios: `expected [ Array(15) ] to deeply equal [ Array(16) ]` (falta `reasonText`);
- cenário, cobranças: `expected [ 'Cobrança lançada em duplicidade' ] to deeply equal []` (texto livre em `reason`);
- `BenefitsPage`: `Chave de tradução ausente: reasons.Bolsa integral do projeto social`;
- `ChargePanel`: `Chave de tradução ausente: reasons.Cobrança lançada em duplicidade`.

Depois da correção, de dentro de `frontend/` (Node 26 local; o CI usa o 24):

- `npm run typecheck` e `npm run lint`: sem erro.
- `npx vitest run src/mocks/cenarios-cobrancas.msw.test.ts src/mocks/cenarios-listas.msw.test.ts src/mocks/benefits.msw.test.ts src/features/benefits/BenefitsPage.test.tsx src/features/charges/ChargePanel.test.tsx`: 5 arquivos, 76 testes passam.
- `npm run test:estrutura`: 54 arquivos, 1060 testes passam.
- `npm run build`: passa (só o aviso de tamanho de chunk do Vite).
- Vazamento de cenário: os três arquivos de teste do item com `--sequence.shuffle`, sementes 7 e 1254: 64 testes passam nas duas.

Não rodado local: e2e, visual e back-end (ficam para o CI). `vitest related` em `cobrancas.ts` não se usa: é importado pelo `handlers.ts`, que puxa quase a suíte inteira.
Desvios do plano: nenhum.
