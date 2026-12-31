# 1316 — A academia nasce com as modalidades escolhidas no cadastro, sem modalidade principal

Origem: issue #1316. Branch: `item/1316-modalidades-do-cadastro` (sai da #1268, PR #1320, com a `dev` até a V159).
Tempos: especificar 0 (plano pronto) · construir 10 · verificar 0 (testes ficam para o CI) · entregar 0 (push e PR ficam com a sessão principal)

## 1. Objetivo

A academia nasce com as modalidades que a pessoa escolheu no cadastro, e nem a especificação nem o site tratam uma modalidade como principal.

Fora do escopo: os padrões de graduação (#1318); o site novo (#1293).

## 2. Requisitos

- R1 (RN-CAD-10): a academia nasce com as modalidades do cadastro, e só elas, ativas e oferecidas na unidade, com a graduação desligada.
- R2 (RN-CAD-10): modalidade fora do catálogo, ou que der erro ao ser ativada, fica de fora e a academia nasce assim mesmo.
- R3 (RN-CAD-10): ativar de novo não duplica nem religa o que o Dono desativou.
- R4 (RN-AUD-02): a ativação e a oferta entram na auditoria, com a conta do cadastro como autora.
- R5 (RN-MOD-08): nenhuma modalidade em destaque no site; o catálogo sai em ordem alfabética.

## 3. Critérios de aceite

- CA1 (R1): cadastro com Judô e Karatê; graduação padrão copiada e desligada; fatura zerada (`SignupModalitiesIT`).
- CA2 (R2): retirada do catálogo antes do pagamento; todas retiradas; padrão com dois níveis de mesmo nome; erro depois de a auditoria ser gravada desfaz também a auditoria (`SignupModalitiesIT`).
- CA3 (R3): duas ativações ao mesmo tempo, uma repetida, e a desativada continua desativada (`SignupModalitiesIT`).
- CA4 (R4): autor, perfil e unidade na auditoria (`SignupModalitiesIT`).
- CA5 (R1): isolamento entre academias, também pela RLS; a tela de Modalidades e os "Primeiros passos" mostram a escolha (`SignupModalitiesIT`, `OnboardingPage.test.tsx`).
- CA6 (R5): ordem alfabética com acento e minúsculas (`ModalityIT`, `SignupModalitiesIT`); nenhuma página do site cita Jiu-Jitsu ou Muay Thai (`site.test.ts`).

## 4. Plano técnico

- `Modalities`: o miolo de `setActive` virou um método só (`apply`), usado pela tela e por `activate(org, modalidade, autor, ip)`, que não confere permissão. A unidade continua vindo de `Organizations.academyUnit`.
- `SignupActivation`: lê `signup.modality_ids` e, depois de "Organização Criada" e antes do cupom e da assinatura, ativa cada uma num ponto de retorno (`TransactionTemplate` com `PROPAGATION_NESTED`), dentro de `Scope.run`.
- Ordem do catálogo: `Modalities.ALPHABETICAL` na lista da gestão, nas opções do cadastro e no painel da plataforma.
- Sem migração, sem seed, sem rota nova; contrato e MSW sem mudança.

## 5. Tarefas

- [x] T1: especificação (00, 04, 18) e arquivo do item.
- [x] T2: servidor e testes de integração (não compilado).
- [x] T3: textos do site, `site.test.ts` e teste do assistente.

## 6. Decisões

- D1 (aprovada no plano): cada modalidade é isolada; a que der erro fica de fora, com log de erro, e a academia nasce. Alternativa descartada: o erro parar a ativação, deixando quem pagou sem academia.
- D2 (aprovada): o autor na auditoria é a conta de quem se cadastrou.
- D3 (aprovada): feito depois da #1268, sobre a unidade única que ela deixou.
- D4 (aprovada): a RN-MOD-01 passa a listar o catálogo em ordem alfabética.
- D5: a RN-MOD-08 ficou depois da RN-MOD-06, na seção "Modalidades" (o plano dizia depois da RN-MOD-07, que é da seção "Faixas etárias").

## 7. Telas que este item pode mudar

Só o Início do site (`site-inicio`). Gestão sem mudança de código: o assistente e os "Primeiros passos" passam a vir preenchidos.

## 8. Prova

- `tsc -p tsconfig.app.json --noEmit --incremental false` (sem gravar no `node_modules` compartilhado) e `eslint` dos dois testes alterados, pela trava: passaram.
- Java: não compilado (máquina ocupada); fica para o CI.
- Testes (ITs, Vitest, e2e, visual): não rodaram local; ficam para o CI.
- Referências visuais: não geradas. Mudam os quatro casos de `site-inicio`.
