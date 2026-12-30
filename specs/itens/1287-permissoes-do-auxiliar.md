# 1287 — Dono escolhe o que cada Auxiliar pode: estornar, cancelar cobrança e ver faturamento

Origem: issue #1287. Branch: `item/1287-permissoes-do-auxiliar` (empilhada no PR #1308).
Tempos: especificar não medido · construir 110 (com uma interrupção) · verificar 0 · entregar 0

<!-- No código, Dono é o Coordenador e Auxiliar é o Administrador. -->

## 1. Objetivo

O Coordenador libera, em cada Administrador, três ações: estornar, cancelar cobrança e ver o faturamento. A recusa é do servidor, e a tela esconde o que não foi liberado.

Fora do escopo: esconder cada pagamento (só os totais), fechar a renegociação por valor baixo (D3), relatórios financeiros, trocar "Administrador" por "Auxiliar" nas telas, copiar o texto da RN-ACE-32 (está no PR #1262).

## 2. Requisitos

- R1: cada vínculo de Administrador tem três liberações. Quem já era Administrador ativo recebe as três; vínculo novo ou reaberto nasce sem nenhuma.
- R2: sem a liberação, estorno e cancelamentos (um, em lote, próxima mensalidade, encerrar modalidade escolhendo cancelar) são 403, sem gravar nada. Fora do alcance continua 404.
- R3: sem o faturamento, não há Resumo do mês; Recebimentos só mostra o dia de hoje; a lista de cobranças não traz Total nem Pago (na consulta por aluno, traz).
- R4: só o Coordenador muda as liberações; a mudança vale no pedido seguinte e é registrada na auditoria.
- R5: registrar pagamento, ver cobranças, conferir comprovante e renegociar continuam livres; os caminhos do sistema (provedor, encerramento pedido pelo aluno) não dependem das liberações.

## 3. Critérios de aceite

- CA1 (R1): depois da V157, o Administrador ativo tem as três; pendente, encerrado, Professor e Aluno não.
- CA2 (R1): sair e voltar (convite) e reabrir "Também faz gestão" deixam as três desligadas; reenvio de convite e troca de unidades mantêm.
- CA3 (R2): sem a chave, cada rota de estorno e cancelamento responde 403 e a cobrança não muda; com ela, funciona.
- CA4 (R3): sem o faturamento, resumo 403, recebimentos de ontem 403 e de hoje 200, `amountCents` e `paidCents` nulos.
- CA5 (R4): desligar com a sessão aberta faz o pedido seguinte ser 403; outro perfil não altera as liberações.
- CA6 (R2, R3): a tela não mostra os botões, os totais nem o período; volta a ler as permissões ao voltar à janela e depois de um 403.
- CA7: telas a 360 px, sem violação no axe nos dois temas.

## 4. Plano técnico

- Banco: `V157__administrator_permissions.sql` (`account_link.can_refund`, `can_cancel_charge`, `can_see_revenue`), com `force row level security` suspenso durante o `update`.
- Permissões: sai `CHARGE_ADJUSTMENTS`; entram `REFUND`, `CHARGE_CANCEL`, `RENEGOTIATION` e `REVENUE`.
- API: `PUT /api/v1/users/{linkId}/permissions`; `StaffUser.permissions`; totais anuláveis em `GET /charges`; contrato e MSW juntos.
- Interface: cartão "O que Está Liberado" na edição do Administrador, seção na ficha, coluna na lista, avisos no convite e em "Também faz gestão"; botões, totais e período escondidos.

## 5. Tarefas

- [x] Etapa 1: banco e vínculo.
- [x] Etapa 2: permissões por ação.
- [x] Etapa 3: recusas no servidor e contrato.
- [x] Etapa 4: o Coordenador libera as três.
- [x] Etapa 5: a tela esconde o que não foi liberado.

## 6. Decisões

Aprovadas pelo usuário no plano:

- D1: sem o faturamento, Recebimentos mostra só o dia de hoje.
- D2: sem o faturamento, a lista de cobranças esconde "Total" e "Pago" e mantém "Em aberto" e o vencido.
- D3: renegociar continua livre. Fica a brecha de renegociar por valor muito baixo.
- D4: convite pendente começa sem as três.
- D5: antigo Coordenador que vira Administrador, e Coordenador que se nomeia, ficam com as três.
- Seed: não mexer. Em banco recriado do zero o Administrador fictício começa sem as três.

Do agente, na construção:

- O Administrador sem liberações do MSW é uma conta própria (`restrito@exemplo.com`); o Administrador de sempre tem as três.
- Salvar a edição sem mudar nada não chama o servidor; há três mensagens de sucesso (unidades, liberações, as duas).
- Sem a chave de cancelar, a janela "Encerrar modalidade" mostra "Manter" em cada cobrança e troca a frase "Decida abaixo…" por "As já geradas ficam mantidas.", porque não há o que decidir.

## Telas que este item pode mudar

Lista, convite, desativação, aviso, ficha e edição de Administradores; Configurações › Permissões; janela "Também faz gestão"; e, para o Administrador sem liberação, Cobranças, Recebimentos, Contas a pagar e "Encerrar modalidade".

Casos visuais regerados: `administradores`, `administradores-convidar`, `administradores-desativar`, `administradores-aviso`, `administrador-ficha`, `administrador-ficha-pendente`, `administrador-editar`, `configuracoes-permissoes`, `professor-painel-gestao-ligar`.

Casos visuais novos: `administrador-editar-liberacoes`, `cobrancas-sem-faturamento`, `cobrancas-recebimentos-so-hoje`, `aluno-encerrar-modalidade-sem-cancelar`.

## Construção

Testes novos: `AdministratorKeysTest`, `StaffPermissionsIT`, `AdministratorKeysLifecycleIT`, `AdministratorPermissionsMigrationIT`, `PermissionsLiveSessionIT`, `ChargeKeysIT`, `RefundKeyIT`, `RevenueKeyIT`, `releasedKeys.msw.test.ts`, `permissionsRefresh.test.tsx`; casos novos nos testes de tela e nos e2e de usuários, cobranças e contas a pagar.

Rodado no local:

- `npm run lint` e `npm run typecheck` (em `frontend/`): sem erro.
- `test-compile` do back-end, no Docker: sem erro.
- `bash infra/scripts/numeracao.sh`: sem número repetido (migração V157).
- `npm run test:visual:docker -- --update-snapshots`, só dos 13 casos da lista acima: 52 passaram, 52 imagens (36 regeradas e 16 novas), conferidas uma a uma em folhas por caso.

Não rodou local, fica para o CI: Vitest, testes do Maven (unitários e `*IT`), `build`, e2e e a comparação visual.

## Verificação

Não rodou local; fica para o CI do PR.
