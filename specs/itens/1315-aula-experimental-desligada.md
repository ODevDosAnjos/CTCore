# 1315 — Página pública de aula experimental nasce ligada, contra a regra

Origem: issue #1315. Branch: `item/1315-aula-experimental-desligada` (a base traz a `dev` mais os PRs #1309 a #1312).
Tempos: especificar 0 (a issue traz tudo) · construir 10 · verificar 0 (testes ficam para o CI) · entregar 0 (push e PR ficam com a sessão principal)

## 1. Objetivo

A página `/aula/{academia}` nasce desligada, como manda a RN-ORG-18, e quem já existe passa a desligada. Sem a #157 e a #158, a academia não tem como tratar os pedidos nem desligar a página.

Fora do escopo: a chave na tela Funções e o painel dos pedidos (#157 e #158); `infra/seed`.

## 2. Requisitos

- R1 (RN-ORG-18): academia e unidade novas nascem com "Aula experimental pelo site" desligada.
- R2: as que já existem passam a desligada.
- R3 (RN-ORG-18): desligada, o servidor recusa o pedido e nada é gravado; a página mostra o contato, sem formulário.
- R4 (RN-ORG-18, RN-LGP-07): nenhum pedido é apagado, e a anonimização por prazo continua rodando.

## 3. Critérios de aceite

- CA1 (R1): unidade nova, pelo cadastro da academia ou por "Nova unidade", tem `trial_link_enabled` falso (`OrganizationsIT`, `UnitCreateIT`).
- CA2 (R2, R4): a V159 desliga todas as unidades existentes, mesmo com dono das tabelas sem `BYPASSRLS`, deixa o pedido como estava e a RLS volta forçada (`TrialLinkOffMigrationIT`).
- CA3 (R3): sem ligar, o GET responde `accepting: false` com o contato, o POST responde 409 e não há pedido, notificação nem auditoria (`PublicTrialIT`).
- CA4 (R3): a página desligada mostra o aviso com o telefone, sem o botão de envio (`TrialPage.test.tsx`, CA8/CA10, que já existia).
- CA5 (R4): com a página desligada, a rotina anonimiza o pedido no prazo (`TrialRetentionJobIT`).

## 4. Plano técnico

- Migração `V159__trial_link_off.sql`: padrão `false` e `update` das linhas ligadas, com a RLS forçada solta só durante o `update` (como na V157).
- Servidor: nenhum código muda. Os dois caminhos que criam `unit_settings` (`Organizations.initialize`, usado por `SignupActivation`, e `UnitCreation`) não citam a coluna, e a importação não cria unidade.
- MSW: o padrão de `unit-settings` vai para `false` (também em `unitTabKit`). Em `mocks/trial.ts`, `unidade-centro` segue como uma unidade que ligou a página (visual e e2e).
- Contrato: só a descrição de `UnitSettingsView.trialLinkEnabled`.
- Especificação: a tabela de padrões da unidade em `01` dizia "Ligados" para o link de aula experimental, contra a RN-ORG-18; corrigida.

## 5. Tarefas

- [x] T1: migração V159 (R1, R2).
- [x] T2: testes (CA1 a CA5) e unidades do `PublicTrialIT` ligadas explicitamente.
- [x] T3: MSW, contrato e especificação.

## 6. Decisões

- D1: a migração não grava auditoria nem sobe `unit.version`; é mudança de padrão, não ação de usuário. Uma tela de unidade aberta durante a publicação, se salva depois, devolve o valor que leu.
- D2: sem chave na tela, a unidade só volta a ligar pela API até a #157 e a #158 (previsto na issue).

## 7. Telas que este item pode mudar

Nenhuma. A tela da unidade não mostra a chave, e nenhuma referência visual muda.

## 8. Prova

- `test-compile` do back-end (pelo script do Docker, com a trava): passou.
- `bash infra/scripts/numeracao.sh`: passou.
- `npm ci`, `npm run lint` e `npm run typecheck` em `frontend/`: passaram.
- Testes (ITs, Vitest, e2e, fumaça e visual): não rodaram local; ficam para o CI.
