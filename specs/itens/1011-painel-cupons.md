# 1011 · RF-PNL-12 · Painel: cupons

Origem: issue #1011 (marco Atualizações · Funcionalidades, `liberada`, `módulo: painel`); regras RF-PNL-12 (`17`), RN-ASS-24 (`16`), RN-CAD-08 e RN-CAD-09 (`18`), RN-SUP-05 (`17`).
Tempos: especificar 3 · construir 34 · verificar 50 (regressão 38, 2 rodadas) · entregar 5 (2 rodadas)

## 1. Objetivo

O Dono da plataforma cria, edita, desativa e acompanha cupons pelo painel, sem alterar o banco à mão (RN-SUP-05). O cadastro, a conferência do cupom, o desconto na fatura e a ficha da organização já existem e não mudam. Fora: reativar e excluir cupom, desconto concedido pelo painel (RF-PNL-04), busca, filtro e paginação da lista.

## 2. Requisitos

- R1: só o Dono (com duas etapas) lista, cria, edita e desativa cupom; Suporte, gestão e portal recebem 403, e o item de menu só aparece para o Dono (RF-PNL-12, `17`).
- R2: cupom tem código de 3 a 30 letras e números, único sem diferença entre maiúsculas e minúsculas, gravado em maiúsculas (D1).
- R3: tipo percentual (inteiro de 1 a 100) ou valor fixo em reais (maior que zero, em centavos); ciclos de 1 a 120 ou sem prazo; validade (data de fim, opcional, último dia vale, fuso de Brasília); limite de usos (opcional, mínimo 1) (RF-PNL-12, D1).
- R4: depois que um cadastro usou o cupom (mesmo pendente), código, tipo, valor e ciclos não mudam; validade e limite de usos continuam editáveis (D2).
- R5: desativar deixa o cupom inválido no cadastro (RN-CAD-08) e não tira o desconto de quem já o informou; não há reativação (D3).
- R6: a lista mostra código, desconto, ciclos, validade, usos (e o limite), situação e as organizações que usaram; uso é organização distinta com a assinatura já ativada, a mesma conta de `coupon_check` (RN-CAD-08).
- R7: criar, editar e desativar gravam auditoria sem organização (`coupon.created`, `coupon.updated`, `coupon.deactivated`), na mesma transação.
- R8: cupom criado pelo painel vale no cadastro e na primeira fatura como hoje (RN-CAD-08, RN-CAD-09, RN-ASS-24).
- R9: tela com os quatro estados, a partir de 360 px, axe nos dois temas, textos em pt-BR nos arquivos de tradução, dentro da moldura do painel (RNF-56) e sob as regras R1 a R15.

## 3. Critérios de aceite

- CA1 (R1): sem sessão, 401; Suporte, Coordenador, Administrador, Professor, Aluno, Responsável e Dono sem duas etapas, 403 nas quatro rotas, sem gravar nada. O Suporte não vê "Cupons" no menu; abrindo o endereço, vê "sem permissão".
- CA2 (R2, R3): o Dono cria `BemVindo15`, percentual 15, 3 ciclos; a lista mostra `BEMVINDO15`, "15%", "3", "Ativo", "0 usos".
- CA3 (R2): criar `bemvindo15` com `BEMVINDO15` existente, mesmo desativado, dá 400 no campo `code`; o mesmo ao trocar o código de outro cupom na edição. Duas criações simultâneas não geram dois cupons (índice único; a segunda recebe o mesmo 400).
- CA4 (R3): código com espaço, acento ou símbolo, ou fora de 3 a 30; percentual 0 ou 101; valor fixo 0; ciclos 0 ou 121; limite 0; validade anterior a hoje na criação: 400 no campo certo. Na edição, a validade já vencida pode ser mantida sem mudança. Validade igual a hoje é aceita.
- CA5 (R4): com um cadastro pendente ou uma organização ligada ao cupom, mudar código, tipo, valor ou ciclos dá 400 no campo; mudar validade e limite funciona. Sem nenhum uso, tudo muda. Na tela, os quatro campos ficam desabilitados com a explicação.
- CA6 (R5): depois de "Sim, Desativar", `coupon-check` responde `INACTIVE`, a lista mostra "Desativado" sem a ação "Desativar" e o cadastro pendente que já tinha o cupom mantém o desconto na primeira fatura. Desativar de novo ou editar id inexistente: 204 sem nova auditoria e 404, respectivamente.
- CA7 (R6): cupom com cadastro sem pagamento mostra 0 usos; após o primeiro pagamento (ou fatura zerada) mostra 1 e o nome da organização com link para a ficha. Situação: desativado > vencido > esgotado > ativo, na mesma ordem de `coupon_check`.
- CA8 (R7): cada escrita gera uma linha de auditoria com ator `PLATFORM_OWNER`, organização nula, e os dados do cupom (antes e depois na edição).
- CA9 (R8): cupom criado pela rota é aceito por `coupon-check` sem diferenciar maiúsculas; percentual 100 gera primeira fatura de R$ 0 quitada, que conta o uso (RN-CAD-09).
- CA10 (R9): carregando, vazio (com "Novo cupom"), erro com "Tentar de novo" e sem permissão; em 360 px vira cartões sem rolagem lateral; axe sem violação nos dois temas; a janela valida antes de enviar e mostra o erro do servidor no campo.

## 4. Plano técnico

**Banco.** Migração nova (próximo número livre, hoje `V120__platform_coupons.sql`), no padrão do `do $$` das V98 e V102:
- `grant insert, update on coupon` ao papel de execução (a V98 revogou a escrita; `delete` continua revogado);
- função `platform_coupons()` `security definer` (as tabelas `subscription_discount`, `subscription`, `organization` têm RLS): por cupom, as colunas de `coupon`, `locked` (existe `signup.coupon_id` ou `subscription_discount.coupon_id`) e as organizações `[{id,name}]` com `subscription.activated_at is not null`; `revoke ... from public` e `grant execute` como em `coupon_check`.
- Nenhuma coluna nova: `coupon` (V98) e o índice `coupon_code_unique` já bastam. Sem seed novo (`infra/seed/35-cadastro.sql` já tem cupons).

**API** (`backend/src/main/java/br/com/ctcore/platform/`, a criar `PlatformCoupons.java` e `PlatformCouponsController.java`, copiando o padrão de `PlatformReleaseNotes`: `PlatformStaff.requireOwner`, `transactions.provision(null, ...)`, `AuditService.record`, `Clock`):
- `GET /api/v1/platform/coupons` → lista de `{id, code, kind: PERCENT|FIXED, value, cyclesTotal, validUntil, maxUses, status: ACTIVE|INACTIVE|EXPIRED|EXHAUSTED, locked, organizations[]}`, do mais novo ao mais antigo.
- `POST /api/v1/platform/coupons` (201 `{id}`), `PUT /api/v1/platform/coupons/{id}` (204), `POST /api/v1/platform/coupons/{id}/deactivation` (204).
- Erros por `ApiValidationException(campo, ...)` (400), inclusive código repetido e campo travado; `ErrorCode` não muda. Edição lê a linha com `for update`.
- `docs/openapi.yaml`: as quatro rotas e os esquemas `Coupon` e `CouponInput`. `SecurityConfig` e `OrganizationScopeFilter` não mudam (`/api/v1/platform/**` já é tratado).

**Front** (`frontend/src/`):
- `routes.ts`: `{ id: "platformCoupons", path: "/plataforma/cupons", area: "platform" }`; `App.tsx`: linha com `PlatformRoute`.
- `features/platform/PlatformShell.tsx`: item "Cupons" (ícone `Ticket`, já em `components/layout/icons.ts`) só para `OWNER`, com o `activeId`.
- A criar `features/platform/PlatformCouponsPage.tsx`, `PlatformCouponDialog.tsx`, `usePlatformCoupons.ts`; `platformWrite.ts` passa a aceitar o escopo `coupon` (textos em `platform.coupons.errors`).
- Página no padrão de `PlatformNoticesPage`: `PageHeader` "Plataforma › Cupons", "Novo cupom", `DataTable` com uma coluna por informação (R1; usos no centro, desconto de valor fixo por `formatCurrency`), `RowCard` no celular como em `PlatformSuggestionsPage`, `RowMenu` (`components/query/RowMenu.tsx`) com "Editar" e "Desativar" (`danger`), `ConfirmDialog` com "Não" e "Sim, Desativar", `StatusBadge` com rótulo traduzido (tom em `components/ui/status-tone.ts` se faltar).
- Janela (`Modal`): código (`Input`), tipo (`Select`), valor (`PercentField` ou `MoneyField`), ciclos (`NumberField`, vazio = sem prazo), validade (`DateField`, vazio = sem data de fim), limite de usos (`NumberField`, vazio = sem limite). Erros na hora (R11).
- `i18n/pt-BR.json`: `platform.menu.coupons` e `platform.coupons.*`.
- MSW: a criar `mocks/platformCoupons.ts` (mesmas regras: só OWNER, 400 por campo, travado, desativação, função de reset) e rotas em `mocks/handlers.ts`, junto das de `release-notes`; `platformCoupons.msw.test.ts`.

**Segurança.** A autorização é do servidor (CA1). Só nome e id de organização saem na lista (RN-PNL-01), nunca documento ou contato.

**Especificação.** `docs/especificacao/17-painel-da-plataforma.md`, RF-PNL-12: acrescentar R4 e a ausência de reativação (D2, D3).

**Riscos.** Próximo número de migração pode mudar na `dev`. O menu do painel muda: as referências visuais de todas as telas `plataforma-*` mudam (regerar local e listar no PR).

**Telas que este item pode mudar.** Nova: Plataforma › Cupons (lista e janela). Só pelo item de menu do `PlatformShell`: Plataforma › Início, Organizações, ficha da organização (e sua janela), Sugestões (e o vazio), Avisos e Novidades (avisos, notas, janela). Casos visuais: `plataforma-*` em `frontend/visual/casos.ts`.

Segue o padrão de rotas e telas (RNF-56): provar com `npm run test:estrutura` e o e2e da tela.

## 5. Tarefas

Etapa 1: servidor

- [x] T1: migração com o `grant` e `platform_coupons()`, `PlatformCoupons` e o controller, OpenAPI, especificação (RF-PNL-12) e `PlatformCouponsIT` (em `backend/src/test/java/br/com/ctcore/identity/`, ao lado de `PlatformReleaseNotesIT`) com permissão, isolamento, validação, travas, situação e usos, auditoria e RN-CAD-08/09 e RN-ASS-24. CA1 a CA9. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlatformCouponsIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.

Etapa 2: tela

- [x] T2: MSW (`platformCoupons.ts`, handlers) e seu teste. CA1, CA3 a CA6. Prova (em `frontend/`): `npx vitest run src/mocks/platformCoupons.msw.test.ts`.
- [x] T3: rota, menu, página, janela, hook, `platformWrite`, i18n e `PlatformCouponsPage.test.tsx` (quatro estados, axe, validação, travas, desativar, Suporte sem menu). CA1, CA2, CA5 a CA7, CA10. Prova: `npx vitest run src/features/platform/PlatformCouponsPage.test.tsx` e `npm run test:estrutura`.
- [x] T4: a criar `frontend/e2e/plataforma-cupons.spec.ts` (Dono entra, abre Cupons na moldura, cria, edita, desativa; 360 px sem rolagem lateral; axe nos dois temas) e ajuste da lista do menu em `e2e/plataforma.spec.ts`. CA2, CA6, CA10. Prova: `npm run e2e:full -- plataforma`.
- [x] T5: casos visuais `plataforma-cupons` e `plataforma-cupons-novo` e regeração das referências `plataforma-*` (menu novo). CA10. Prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-" --workers=2`, conferindo as imagens.

## 6. Decisões

- D1 (muda o comportamento): código de 3 a 30 letras e números sem acento, guardado em maiúsculas; ciclos até 120; limite mínimo 1. Motivo: a issue diz "letras e números" e não dá faixa. Alternativa: sem faixa.
- D2 (muda o comportamento): código, tipo, valor e ciclos travam depois do primeiro cadastro que usou o cupom. Motivo: o desconto de um cadastro pendente é lido do cupom na cobrança e de novo na ativação (`SignupFirstInvoice`, `SignupActivation`); editar no meio mudaria o valor já combinado ou pago (RN-CAD-09). Alternativas: edição livre; copiar os termos para o cadastro (mais mudança no fluxo de cadastro).
- D3 (muda o comportamento): sem reativar. Motivo: a issue pede criar, editar e desativar; a confirmação evita o engano e um cupom novo resolve. Custo: o código desativado não volta a ser usado. Alternativa: ação "Reativar".
- D4: lista sem busca, filtro e paginação, e formulário em janela (6 campos), como em Avisos e Novidades; poucos cupons são esperados. Alternativa: modelo de Lista completo e tela de formulário.
- D5: sem etiqueta `sozinho`: o menu que muda é o do `PlatformShell`, restrito a `módulo: painel`, como nas issues #142 e #800.
- Suposição: o limite de usos continua sendo conferido só quando o cupom é digitado ou o cadastro enviado (RN-CAD-08), então cadastros pendentes podem ultrapassá-lo. Se o limite tiver de ser rígido, é mudança no fluxo de cadastro, outro item.

## Construção

- T1: arquivos: `V120__platform_coupons.sql`, `PlatformCoupons.java`, `PlatformCouponsController.java`, `docs/openapi.yaml`, `docs/especificacao/17-painel-da-plataforma.md`, `identity/PlatformCouponsIT.java`. Prova: `mvnw verify -Dit.test=PlatformCouponsIT` → 9 testes, passou; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passou.
- T2: arquivos: `mocks/platformCoupons.ts`, `mocks/handlers.ts`, `mocks/platformCoupons.msw.test.ts`. Prova: `vitest run` do teste → 4 passaram.
- T3: arquivos: `routes.ts`, `App.tsx`, `PlatformShell.tsx`, `PlatformCouponsPage.tsx`, `PlatformCouponDialog.tsx`, `usePlatformCoupons.ts`, `platformWrite.ts`, `status-tone.ts` (EXHAUSTED), `i18n/pt-BR.json`, `PlatformCouponsPage.test.tsx`, `PlatformHomePage.test.tsx` (menu). Prova: `vitest run PlatformCouponsPage.test.tsx` → 8 passaram; `npm run test:estrutura` → 963 passaram; `vitest run src/features/platform src/components/ui/status-tone.test.ts src/mocks/platform src/test` → 146 passaram e 1 falhou (menu do Início sem "Cupons"), corrigido e `PlatformHomePage.test.tsx` → passou.
- T4: arquivos: `e2e/plataforma-cupons.spec.ts`, `e2e/plataforma.spec.ts`. Prova: `npm run e2e:full -- plataforma` → 7 passaram.
- T5: arquivos: `visual/casos.ts`, `visual/referencias/plataforma-*`. Prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-" --workers=2` → 44 passaram; imagens de cupons e de sugestões conferidas.

Testes do item: os acima; `npm run lint` e `npm run typecheck` → passaram.

Desvios: o campo Código usa dois textos (`codeFormat` na conferência da tela, `code` para o repetido vindo do servidor). Um `vitest related` que incluía o `status-tone.ts` (compartilhado) puxou quase a suíte inteira, passou de 10 minutos e foi interrompido; rodaram os testes próprios. Arquivos contáveis: 23.

Referências visuais: novas `plataforma-cupons-{1440,390}-{claro,escuro}` e `plataforma-cupons-novo-{1440,390}-{claro,escuro}`; regeradas pelo item de menu novo, só 1440 claro e escuro, `plataforma-inicio`, `plataforma-organizacoes`, `plataforma-organizacao`, `plataforma-organizacao-acoes`, `plataforma-sugestoes`, `plataforma-sugestoes-vazio`, `plataforma-avisos`, `plataforma-avisos-notas` e `plataforma-avisos-novo`.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado dfb23793f9163d3870a194be1a9031e4302ba732

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformCouponsIT.permission` (401 e 403 nas quatro rotas, nada gravado); `PlatformCouponsPage.test` (Suporte sem menu e "sem permissão") |
| CA2 | PASSOU | IT `createEditAudit`; teste da tela CA2; e2e `plataforma-cupons` |
| CA3 | PASSOU | IT `duplicate` (desativado, edição e duas criações simultâneas: 201 e 400) |
| CA4 | PASSOU | IT `validation` (cada campo, hoje aceito, vencida mantida) |
| CA5 | PASSOU | IT `locked` (cadastro pendente) e `createEditAudit` (sem uso muda tudo); teste da tela CA5 (quatro campos desabilitados); `locked` do `platform_coupons()` cobre `signup` e `subscription_discount` |
| CA6 | PASSOU | IT `deactivate` (204 sem nova auditoria, 404, `INACTIVE`, desconto de 7500 mantido); teste da tela CA6 e e2e |
| CA7 | PASSOU | IT `uses` e `signupWithCoupon`; teste da tela CA7 (link para a ficha) |
| CA8 | PASSOU | IT (`audits()` filtra organização nula e `PLATFORM_OWNER`; antes e depois na edição) |
| CA9 | PASSOU | IT `signupWithCoupon` (`coupon-check` em minúsculas; fatura de R$ 0 `PAID` conta o uso) |
| CA10 | PASSOU | vazio, erro, validação e cartões no teste da tela; carregando conferido com teste temporário (resposta pendente mostra "Carregando…", sem tabela nem botão; arquivo removido); e2e a 360 px com axe nos dois temas; visual das telas |

Comandos:
- `mvnw test` → 242, 0 falhas (inclui contrato OpenAPI); `verify -Dit.test=PlatformCouponsIT` → 9, 0 falhas.
- `npm run lint`, `typecheck`, `build` → ok; `test:estrutura` → 963 passaram.
- `vitest run src/features/platform src/mocks/platform src/components/ui/status-tone src/test src/routes` → 222 passaram; testes próprios dos compartilhados (`src/i18n`, `msw`, `reset`, `reachable`, `src/mocks/platform`, `src/components/ui`) → 157 passaram. O `vitest related` dos arquivos da tela puxa a suíte pelo `App.tsx`; foi interrompido e trocado por essa lista.
- `npm run e2e:full -- plataforma` → 7 passaram.
- `npm run test:visual:docker -- -g "plataforma-" --workers=2` (sem atualizar) → 44 passaram, um por caso, inclusive `plataforma-cupons` e `plataforma-cupons-novo` (1440 e 390, claro e escuro).
- Referências regeradas comparadas pixel a pixel com as da `dev`: as 18 só mudam dentro do menu lateral (x até 229). `numeracao.sh` → sem repetição.

Achados (nenhum obrigatório):
- sugestão, código, `PlatformCouponDialog.tsx` — o erro posto no envio (tela ou servidor) continua no campo depois de corrigido, até o próximo envio; limpar o erro do campo no `onChange` (R11).
- sugestão, código, `PlatformCouponsPage.test.tsx` e `platformCoupons.msw.test.ts` — sem `vi.setSystemTime`; as asserções de hoje só dependem de datas já passadas e não mudam com o tempo (mesmo padrão de Avisos), mas o relógio fixo evitaria surpresa.
- sugestão, código, `PlatformCoupons.clean` — cupom gravado à mão fora das faixas (ex.: `ESGOTADO` do seed, limite 0, ou código com símbolo já usado) não salva a edição sem mudar o campo, e o travado com código fora do padrão não salva de jeito nenhum.

### Rodada 2 — OK — 24/12/2026, estado 10007bd10c0794d03065cf6303304c539d8cc086

Confere a correção da rodada 1 do CI do PR #1099 e a mesclagem da `dev` (`524286a2`, com a migração renumerada para `V121__platform_coupons.sql`, ainda só no índice).

Correção da rodada 1 (registro): `security`/gitleaks, causa `produto` (senha fictícia do IT); `backend` estourou 22 min sem falha de teste, causa `ambiente`. CI pegou o que o local não pegou: gitleaks na senha fictícia de `PlatformCouponsIT`.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA9 | PASSOU | `PlatformCouponsIT` rodado de novo sobre a `dev` mesclada e a V121: 9 testes, 0 falhas; `PlatformCouponsPage.test` e o MSW na lista do `vitest` |
| CA10 | PASSOU | testes da tela, `e2e:full -- plataforma` (7) e visual `plataforma-` (44) rodados de novo; "carregando" mantido da rodada 1 |

Comandos:
- `mvnw test` → 242, 0 falhas; `verify -Dit.test=PlatformCouponsIT` → 9, 0 falhas.
- `lint`, `typecheck`, `build` → ok; `test:estrutura` → 965 passaram.
- `vitest run src/features/platform src/mocks src/components/ui src/test src/routes src/i18n` → 133 arquivos, 860 passaram.
- `e2e:full -- plataforma` → 7 passaram (479 s de fila).
- `test:visual:docker -- -g "plataforma-" --workers=2`, sem atualizar → 44 passaram.
- `numeracao.sh` → sem repetição; `pt-BR.json` sem chave repetida depois da mesclagem.
- gitleaks: não roda local (job do CI). O literal novo tem entropia baixa (cerca de 1,3 bit; a regra `generic-api-key` pede 3,5) e o fingerprint do commit `72270efc`, linha 88, está no `.gitleaksignore` com o motivo.

Achados (nenhum obrigatório; as três sugestões da rodada 1 continuam):
- sugestão, código, "Construção" e "Entrega" deste arquivo — ainda citam `V120__platform_coupons.sql`; a `entregar` deve usar `V121` na descrição do PR e incluir o renome no commit.

## Entrega

O que muda: o painel da plataforma ganha a tela de cupons (lista, cadastro, edição e desativação), com o menu "Cupons" só para o Dono da plataforma. Backend: quatro rotas em `/api/v1` (contrato em `docs/openapi.yaml`), migração `V121__platform_coupons.sql` (era V120; renumerada na mesclagem com a `dev`, que já usa V120 em `modality_situation`) e auditoria de cada criação, edição e desativação. Front: rotas, janela de formulário, MSW, e2e e casos visuais da tela.

Como foi verificado: rodada 2 OK (estado `10007bd10c0794d03065cf6303304c539d8cc086`, que inclui a correção do CI e a mesclagem com a `dev`); rodada 1 OK (estado `dfb23793f9163d3870a194be1a9031e4302ba732`), com `mvnw test`, `verify -Dit.test=PlatformCouponsIT`, `lint`, `typecheck`, `build`, `test:estrutura`, os testes da área, `e2e:full -- plataforma` e o visual das telas `plataforma-*` (44 casos passaram, sem atualizar referências).

Decisões que o revisor precisa conhecer (detalhes em "Decisões"): código de 3 a 30 letras e números, guardado em maiúsculas (D1); cupom trava código, tipo, valor e ciclos depois do primeiro cadastro que o usou (D2); sem reativar cupom desativado (D3); lista sem busca nem paginação (D4).

Limitações: o limite de usos é conferido só no envio do cadastro, então cadastros pendentes podem passar do limite (suposição em "Decisões"). Achados de sugestão, sem bloqueio: o erro do campo continua até o próximo envio; testes sem relógio fixo (`vi.setSystemTime`); cupom gravado à mão fora das faixas não salva a edição sem mudar o campo.

**CI do PR #1099 (rodada de correção 1, run 51643861037), CORRIGIR_CODIGO:**
- `security` (gitleaks) reprovou: `backend/src/test/java/br/com/ctcore/identity/PlatformCouponsIT.java:88`, regra `generic-api-key`, senha fictícia de teste `Zq7wertyuiop` (commit `72270efc`). Falso positivo: não é segredo. Correção pedida: registrar o fingerprint no `.gitleaksignore` com o motivo, como o cadastro (#146) já faz.
- `backend` (`./mvnw -B verify`) estourou o limite de 22 minutos do job, sem falha de teste; os testes que apareceram no log passaram. Causa provável: tempo do job; a verificação local não rodou o `verify` completo. Correção pedida: conferir se a suíte de integração do item cabe no tempo ou se o `verify` do item roda só o que o item toca.
- `ci-gate` falhou por causa dos dois acima. Os demais jobs (frontend, e2e, visual, image) passaram.

## Pausa para troca de sessão (24/12/2026, 16:00)

**Onde parou:** fase 3, `construir 1011 --corrigir`, interrompida no meio. PR #1099 já aberto (não abrir outro); sem merge; issue com `em andamento`.

Feito na correção (**sem nenhum teste rodado depois**):
- Senha fictícia de `PlatformCouponsIT.java` trocada por outro literal.
- Fingerprint do commit `72270efc` registrado no `.gitleaksignore`.

Falta:
1. Rodar `PlatformCouponsIT` e conferir o gitleaks com o literal novo.
2. Timeout do job `backend` (`mvnw -B verify`, 22 min): sem falha de teste no log. Na `dev` o mesmo passo levou de 10 a 21 min hoje, e a `item/701` também estourou 22 min às 09:10 UTC. Parece variação do CI, não do item. Não há issue aberta sobre isso: vale abrir uma `técnica` (`liberada` + `urgente`, porque derruba o CI).
3. Registrar o título "Correção da rodada 1" na Construção, rodar `verificar 1011`, depois `entregar 1011` e esperar o CI.
