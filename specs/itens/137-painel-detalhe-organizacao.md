# 137 — RF-PNL-03 · Painel: detalhe da organização

Origem: issue #137 (marco 1.0, módulo: painel) e `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-03, RN-PNL-01, RN-PNL-04, RN-PNL-07). Canvas: `docs/design/canvas/PainelOrganizacao.dc.html` (só histórico). Branch: `item/137-painel-detalhe-organizacao`.
Tempos: especificar 3 · construir 55 + 4 (1 correção) · verificar 43 + 12 (regressão 38 + 4; 2 rodadas) · entregar 2

## 1. Objetivo

Dar à equipe da plataforma (Dono e Suporte) a tela **Plataforma › Organizações › Nome**, em `/plataforma/organizacoes/:id`: a ficha de uma organização, só para consulta, com os dados da RF-PNL-03 que já existem no servidor: dados da organização, unidades (com Mercado Pago de cada uma), Coordenador e Administradores com as vagas de cada um, assinatura, desconto ativo, cupom usado no cadastro, faturas e recursos ligados. A lista da #136 passa a abrir a ficha pelo nome da linha. Só dados da organização, nunca de alunos (RN-PNL-01).

Reaproveita a #135 e a #136 (equipe da plataforma, `PlatformShell`, `PlatformStaff.require`, `platform_organization_rows`, `PlatformOrganizations`, MSW e página da lista).

Fora do escopo (RNF-57: o que ainda não existe no servidor não aparece; cada bloco entra com a issue que cria o dado, D3): chamados (#144, #134), primeiros passos concluídos (#150), auditoria de acessos de suporte e "Entrar em modo suporte" (#133). Também fora: todas as ações da coluna "Ações" do canvas (#138, RF-PNL-04), o gráfico de pico em alunos do canvas (a cobrança é por vaga, D6) e a forma de pagamento "Cartão final ####" (a referência do cartão nunca sai do servidor).

## 2. Requisitos

- R1: `GET /platform/organizations/{id}` devolve a ficha; só a equipe da plataforma (Dono e Suporte) lê; os demais perfis, sem sessão e equipe desativada são recusados; sem duas etapas, `TWO_FACTOR_SETUP_REQUIRED`; organização inexistente, 404 (D1).
- R2: o cabeçalho traz os mesmos campos e o mesmo selo "Em risco", com os motivos, da linha da lista (RN-PNL-04, regras da #136), mais o documento do titular: CNPJ inteiro; CPF mascarado, só os dois dígitos finais (D5).
- R3: unidades: nome, cidade, ativa ou inativa, Mercado Pago da unidade (`CONNECTED`, `DISCONNECTED` com `since`, `NOT_CONNECTED`) e os nomes dos Administradores ativos dela.
- R4: pessoas: Coordenador e Administradores (vínculos `ACTIVE` ou `PENDING`), cada um com nome, perfil, situação, último acesso, unidades e as vagas que ocupa (um Administrador ocupa uma vaga por unidade; o Coordenador, nenhuma, RN-ASS-21); total de vagas hoje e pico do ciclo iguais aos da lista (D7).
- R5: assinatura: situação, início e fim do ciclo, cortesia até, cancelamento pedido em, vagas hoje e pico, valor da fatura do ciclo; vazios sem assinatura.
- R6: desconto ativo (tipo, valor, ciclos usados e total ou sem prazo, origem painel ou cupom) com a mesma regra da lista, e cupom usado no cadastro (código, tipo, valor, ciclos), mesmo se o desconto dele já acabou (D8).
- R7: faturas: as 12 mais recentes por ciclo, da mais nova para a mais antiga: ciclo, vencimento, valor da base, vagas, desconto, total, situação, pago em e forma de pagamento (D9).
- R8: recursos ligados: as chaves com `enabled` verdadeiro em `organization_feature`; sem linha ou desligado não aparece (RN-PNL-07) (D10).
- R9: nada na resposta nem na tela traz dado de aluno, e-mail, telefone, endereço, referência de cartão, nem CPF inteiro; os nomes do Coordenador e dos Administradores são os únicos dados de pessoa (RN-PNL-01, D5).
- R10: a leitura não altera dado e não grava auditoria (D4); as datas e os 14 e 7 dias usam o fuso de Brasília e o relógio injetado.
- R11: a tela tem a rota `/plataforma/organizacoes/:id`, irmã da lista e com trilha "Plataforma › Organizações › Nome" (RNF-59, RNF-56); o menu mantém "Organizações" ativo; o nome da organização na lista é link para a ficha, com página, filtro, busca e ordem preservados ao voltar pela trilha; quatro estados (carregando, vazio nos blocos sem dado, erro com "Tentar de novo", sem permissão e organização não encontrada); funciona a partir de 360 px, passa no axe nos dois temas e usa só textos de `pt-BR.json`.

## 3. Critérios de aceite

- CA1 (R1): dado a equipe sem duas etapas, quando chama a rota, então `TWO_FACTOR_SETUP_REQUIRED`; dado Dono e Suporte, então 200; dado Coordenador, Administrador, Professor, Aluno, Responsável e equipe desativada, então 403; sem sessão, 401; id de organização inexistente, 404; id que não é UUID, 400.
- CA2 (R2, R5): dado uma organização com Coordenador, assinatura ativa, vagas hoje 3 e pico 5, fatura do ciclo de R$ 280,00 e acesso ontem, quando abre a ficha, então o cabeçalho e a assinatura trazem exatamente esses valores e o selo igual ao da lista; sem assinatura, os campos de assinatura vêm `null`, sem erro.
- CA3 (R2): dado titular com CNPJ e outro com CPF, quando lê, então o CNPJ vem inteiro e o CPF vem mascarado (`***.***.***-12`); sem documento, `null`.
- CA4 (R3): dado duas unidades ativas (uma com Mercado Pago conectado, outra perdido há 9 dias) e uma inativa, quando lê, então as três aparecem com a situação certa, o `since` da perdida e os Administradores ativos de cada uma.
- CA5 (R4): dado um Coordenador, um Administrador em duas unidades, um Administrador com convite pendente e um vínculo encerrado, quando lê, então o Coordenador tem 0 vagas, o primeiro Administrador 2, o pendente 0 e aparece como `PENDING`, o encerrado não aparece, e a soma das vagas é igual ao `seatsNow` do cabeçalho; uma pessoa que é Coordenador e Administrador aparece uma vez, com 0 vagas.
- CA6 (R6): dado desconto de cupom ainda ativo, dado o mesmo desconto esgotado e dado desconto do painel, quando lê, então o desconto ativo traz só o que vale hoje (esgotado ou encerrado fica fora), e o cupom usado traz o código nos dois primeiros casos e `null` no terceiro.
- CA7 (R7): dado 14 faturas, quando lê, então vêm as 12 mais recentes por ciclo, na ordem certa, com os valores, a situação e a forma de pagamento (`null` se não paga).
- CA8 (R8): dado três recursos (um ligado, um desligado, um sem linha), quando lê, então só o ligado aparece.
- CA9 (R9): dado alunos, CPF, e-mail, telefone, endereço e referência de cartão nos casos acima, quando a resposta é lida como texto, então nenhum desses valores aparece (só os nomes do Coordenador e dos Administradores e o documento mascarado ou CNPJ).
- CA10 (R10): dado a leitura da ficha, quando termina, então a contagem de linhas em `audit_log` é a mesma; relógio fixo no limite de 14 e de 7 dias (13 dias sem selo, 14 com; 6 sem, 7 com).
- CA11 (R11): dado a equipe logada, quando clica no nome de uma organização na lista, então abre `/plataforma/organizacoes/<id>` dentro da moldura com "Organizações" ativo no menu, a trilha e os blocos; voltar pela trilha mostra a lista com filtro, busca, página e ordem de antes; bloco sem dado (sem fatura, sem cupom, sem recurso) mostra a mensagem de vazio dele; carregamento, erro (com "Tentar de novo"), sem permissão e organização não encontrada mostram o estado certo só na área central; a 360 px e nos dois temas passa no axe.
- CA12 (R11): dado Coordenador ou aluno logado, quando abre `/plataforma/organizacoes/<id>`, então vê "página não encontrada" na moldura dele.

## 4. Plano técnico

- Dados (migração `V99__platform_organization_detail.sql`; a `dev` está em V98, conferir com `bash infra/scripts/numeracao.sh`): função `platform_organization_detail(p_id uuid)` que devolve `jsonb`, `stable`, `security definer`, `set search_path = public, pg_temp`, `revoke all ... from public` e `grant execute` pelo mesmo bloco `do $$` da V97. O `jsonb` tem campos fixos: `document` (só os dados para o Java mascarar; o Java nunca o devolve inteiro se for CPF), `units` (`name, city, active, payment_state, payment_since, administrators[]`), `people` (`name, role, status, last_access_at, units[], seats`), `subscription` (`status, cycle_start, cycle_end, courtesy_until, cancel_requested_at`), `discount_active` (mesma regra da V97), `coupon` (`code, kind, value, cycles_total` do `coupon` ligado ao desconto de origem `COUPON` mais antigo), `invoices` (12 mais recentes por `cycle_start desc`: `cycle_start, cycle_end, due_date, base_cents, seats, discount_cents, total_cents, status, paid_at, payment_method`), `features` (`feature_key` com `enabled`, ordem alfabética). Nunca devolve e-mail, telefone, endereço, `card_reference`, `gateway_charge_id`, `holder_document_hash` nem dado de aluno. Cabeçalho, risco, vagas hoje e pico, fatura do ciclo, desconto e Mercado Pago da organização vêm da `platform_organization_rows` já existente (V97), filtrada pelo id no Java: sem repetir regra.
  - Pessoa: um vínculo `COORDINATOR` ou `ADMINISTRATOR` com `status in ('ACTIVE','PENDING')`; quem tem os dois perfis aparece uma vez como `COORDINATOR`; vagas = linhas de `admin_seat` dele (view da V93, a mesma regra de `admin_seat_count`).
- API (`docs/openapi.yaml`, depois de `/platform/organizations`): `GET /api/v1/platform/organizations/{id}` (`id` UUID). Resposta `PlatformOrganizationDetail`: `organization` (`PlatformOrganizationRow`, o esquema da lista, sem repetir), `document: { kind: CNPJ|CPF, masked: string } | null`, `units[]`, `people[]`, `subscription | null`, `activeDiscount | null` (já em `organization.discount`; o esquema do detalhe a acrescenta só com ciclos usados e total e a origem), `coupon | null`, `invoices[]`, `features[]`. Erros: 400 (id inválido), 401, 403 `FORBIDDEN` e `TWO_FACTOR_SETUP_REQUIRED`, 404. Descrição diz "só leitura, sem auditoria" (D4).
- Servidor (arquivos):
  - `platform/PlatformOrganizations.java` (alterar): `detail(who, id)`: `staff.require(who)`, lê a linha da lista pelo id (reutilizando o mapeamento da `Row`: extrair o `query` da `list` para um método privado comum, sem copiar), lê a função nova, monta os `record`s do detalhe, mascara o CPF e devolve 404 (`NotFoundException` já usado no projeto; conferir o nome na construção) se a linha não existe. Não usa SQL com texto livre.
  - `platform/PlatformOrganizationsController.java` (alterar): `@GetMapping("/api/v1/platform/organizations/{id}")` com `UUID id`.
  - `config/SecurityConfig.java`, `isolation/OrganizationScopeFilter.java`: não mudam (o prefixo `/api/v1/platform/` já é coberto pela #135).
- Interface:
  - `frontend/src/routes.ts`: `platformOrganization` em `/plataforma/organizacoes/:id`, `area: "platform"`, `trail: "platform.organization.trail"`, `menu: "platformOrganizations"` (como as fichas da gestão); `App.tsx`: rota com `PlatformRoute`; `PlatformShell.tsx` já marca "Organizações" pelo prefixo, não muda.
  - `frontend/src/features/platform/PlatformOrganizationPage.tsx` e `usePlatformOrganization.ts` (a criar): a ficha em blocos (cabeçalho com selo, unidades, equipe e vagas, assinatura, desconto e cupom, faturas, recursos), tabelas pelo `DataTable` ou pelos componentes de ficha já usados em `StudentRecordPage`/`ClassPanel`, `Badge`/`StatusBadge` dos componentes base, nome da organização na trilha por `useScreenTrail`; nenhuma classe de cor ou espaçamento solta (`baseComponentClasses.test.ts`); nenhum botão de ação (D2).
  - `PlatformOrganizationsPage.tsx` (alterar): o nome da linha vira `Link` para `hrefOf("platformOrganization", { id })` (D2 da #136).
  - `frontend/src/mocks/platform.ts` e `handlers.ts` (alterar): `GET /platform/organizations/:id` com 403 a quem não é da equipe e 404 para id desconhecido, nas oito organizações fictícias da #136, cobrindo pelo menos uma com cupom, uma sem assinatura e uma com unidade desconectada; `frontend/src/i18n/pt-BR.json`: `platform.organization.*` (inclui o nome de cada recurso conhecido; chave sem tradução aparece como a própria chave).
  - Visual: caso novo `plataforma-organizacao` (claro e escuro, 1440 e 390) em `frontend/visual/casos.ts`; a referência é nova. O nome da linha da lista vira link, então as quatro `plataforma-organizacoes-*` podem mudar: conferir a diferença e regerar só se mudar, listando no PR.
- Segurança: perfil conferido no servidor (R1); sem `organization_id` na sessão da equipe, a RLS continua fechada e a leitura passa só pela função, que devolve campos fixos; `id` como parâmetro tipado (UUID), nunca concatenado; só nomes, contagens, valores e datas; CPF mascarado no servidor, nunca no front.
- Reuso: `PlatformOrganizations` (linha da lista, guarda, relógio), `PlatformStaff.require`, `platform_organization_rows` e o bloco de `grant` da V97, view `admin_seat`, `PlatformBase` e `PlatformIsolationIT` (apoio dos testes), `PlatformShell`, `useQueryParams`, `useScreenTrail`, `DataTable`.
- Riscos: (a) a ficha chama `platform_organization_rows`, que varre todas as organizações, só para ler uma linha: a meta é 1 s com 500 organizações, a faixa aceitável é até 2 s e o plano B é abrir item `técnica` para a função receber o id (e a lista usar a mesma); não para o item; (b) nome de fornecedor fora de `integration/real/` reprova (`NoVendorNamesTest`): usar `paymentAccount`/`payment_state` no código e "Mercado Pago" só no `pt-BR.json`, como na #136; (c) módulos em comum com itens `em andamento`: só `painel` (esta é a única em andamento); (d) número de migração já usado na `dev`: renumerar.
- Telas que este item pode mudar: só a nova `Plataforma › Organizações › Detalhe` e a lista `Plataforma › Organizações` (nome vira link). Nenhuma outra tela muda.

## 5. Tarefas

Etapa 1: back-end.

- [x] T1: migração `V99` com `platform_organization_detail` e as concessões — não cobre critério: base da ficha, provada pelos ITs seguintes; prova: `bash infra/scripts/numeracao.sh` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`
- [x] T2: `PlatformOrganizations.detail` (extração do mapeamento da linha, máscara do CPF, 404) — cobre CA2, CA3, CA4, CA5, CA6, CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlatformOrganizationDetailIT -Djacoco.skip=true`
- [x] T3: privacidade e leitura sem auditoria, com relógio fixo nos limites — cobre CA9, CA10 — prova: `-Dit.test=PlatformOrganizationDetailPrivacyIT` (mesma forma de comando da T2)
- [x] T4: rota no controller, OpenAPI e isolamento de perfis — cobre CA1 — prova: `-Dit.test=PlatformIsolationIT` (estendido) e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest'`

Etapa 2: front-end.

- [x] T5: MSW (`platform.ts`, `handlers.ts`) e `pt-BR.json` — não cobre critério: base da tela; prova: `cd frontend && npx vitest run src/mocks/platform.msw.test.ts src/i18n`
- [x] T6: rota `platformOrganization`, `PlatformOrganizationPage`, `usePlatformOrganization`, link na lista e os quatro estados — cobre CA11, CA12 — prova: `cd frontend && npx vitest run src/features/platform src/routes.test.ts src/components/layout/shell.test.ts src/test/baseComponentClasses.test.ts`
- [x] T7: caso visual `plataforma-organizacao`, conferência da lista e e2e da ficha dentro da moldura, com volta pela trilha — cobre CA11 e o padrão de rotas e telas — prova: `cd frontend && npm run e2e -- plataforma.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "plataforma-organizacao" --workers=2` (e, sem `--update-snapshots`, `-g "plataforma-organizacoes"` para conferir a lista)
- `npm run lint && npm run typecheck` em `frontend/` fecham a construção; a regressão, o visual completo e a cobertura ficam para a verificação e o CI.

## 6. Decisões

- D1 (decidido pelo agente): a ficha é só da equipe (Dono e Suporte), como a lista; duas etapas obrigatória (RN-ACE-17). Organização inexistente responde 404 e id mal formado, 400.
- D2 (decidido pelo agente; muda o comportamento): a ficha é só consulta. A coluna "Ações" e o botão "Entrar em modo suporte" do canvas ficam fora (RNF-57: o que não funciona não aparece); entram com a #138 e a #133.
- D3 (decidido pelo agente; muda o comportamento): chamados, primeiros passos e auditoria de acessos de suporte, citados na issue, não entram: o dado deles não existe no servidor (#144 e #134, #150, #133 ainda abertas) e RNF-57 proíbe bloco morto. Cada uma dessas issues acrescenta o bloco dela à ficha. Alternativa descartada: bloco vazio "em breve" (quebra RNF-57). Nada a bloquear: nenhuma depende desta.
- D4 (decidido pelo agente; muda o comportamento): abrir a ficha pelo painel é leitura de dados da organização (como a lista) e não grava auditoria. O que a RN-PNL-02 manda auditar é a consulta dentro da organização (modo suporte), que é a #133. Alternativa descartada: gravar `audit_log` a cada abertura (ruído sem dado de aluno; a #133 define o formato que o Coordenador vê).
- D5 (decidido pelo agente): o documento do titular entra porque a ficha é "dados" da organização e o canvas o mostra: CNPJ inteiro (é de empresa); CPF mascarado no servidor (é de pessoa; sobram os dois últimos dígitos). Sem e-mail, telefone nem endereço (o Reenviar convite é da #138 e usa o servidor, não precisa mostrar).
- D6 (decidido pelo agente): o canvas mostra "Pico do ciclo 219 alunos"; vale a especificação: vagas de Administrador hoje e pico do ciclo (cobrança por vaga desde 19/11/2026).
- D7 (decidido pelo agente): "Administradores com as vagas de cada um" = quantas unidades o Administrador ativo atende (uma vaga por unidade, RN-ASS-21); o Coordenador não ocupa vaga; convite pendente aparece com 0.
- D8 (decidido pelo agente): "cupom usado no cadastro" = o cupom do desconto de origem `COUPON` mais antigo da organização, mostrado com o desconto ainda ativo ou não. Sem tabela de cadastro com cupom nesta etapa (a #148 grava o desconto); o cupom some se a organização nunca usou um.
- D9 (decidido pelo agente): faturas: as 12 mais recentes, sem paginação (a ficha é resumo; a lista inteira é de quem pedir). Sem `gateway_charge_id`.
- D10 (decidido pelo agente): "recursos ligados" lista só o que está ligado, pela chave em `organization_feature`, com nome em `pt-BR.json` para os conhecidos e a própria chave para os demais. Ligar e desligar é a #138.
- D11 (decidido pelo agente): a ficha é tela irmã da lista, com trilha (README, "Rotas e telas", regra 3, RNF-59), e não painel nem gaveta; sem abas, em blocos como o canvas.
- D12 (decidido pelo agente): módulos além de `módulo: painel`: nenhum (só lê). Notas de versão e "recurso desligado por organização" não se aplicam (área interna da plataforma).
- Suposição: o papel de execução consegue executar a função como as vizinhas da V96 e V97. Se o nome da exceção de "não encontrado" for outro na `dev`, a T2 usa o que o projeto já tem; se `admin_seat` não puder ser lida pela função (`security_invoker`), a função conta direto de `account_link_unit`.

## Construção

- T1 — arquivos: `backend/src/main/resources/db/migration/V99__platform_organization_detail.sql` — prova: `bash infra/scripts/numeracao.sh` → ok; `-Dit.test=SeedDataIT` → 29 testes, 0 falhas
- T2 — arquivos: `PlatformOrganizations.java` (`detail`, `entries()` extraído da lista, `document` mascara o CPF, 404 por `ApiStatusException(NOT_FOUND)`), `PlatformBase.java` (`detail`, `person`), `PlatformOrganizationDetailIT.java` — prova: `-Dit.test=PlatformOrganizationDetailIT` → 7 testes, 0 falhas (CA2 a CA8)
- T3 — arquivos: `PlatformOrganizationDetailPrivacyIT.java` — prova: `-Dit.test=PlatformOrganizationDetailPrivacyIT` → 2 testes, 0 falhas (CA9, CA10)
- T4 — arquivos: `PlatformOrganizationsController.java`, `docs/openapi.yaml`, `PlatformIsolationIT.java` (novo teste CA1) — prova: `-Dit.test=PlatformIsolationIT` → 4 testes, 0 falhas; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest'` → 8 testes, 0 falhas
- T5 — arquivos: `mocks/platform.ts`, `mocks/handlers.ts`, `mocks/platform.msw.test.ts`, `i18n/pt-BR.json` — prova: `npx vitest run src/mocks/platform.msw.test.ts src/i18n` → verde
- T6 — arquivos: `routes.ts`, `App.tsx`, `PlatformShell.tsx` (trilha da tela), `PlatformOrganizationPage.tsx`, `usePlatformOrganization.ts`, `PlatformOrganizationsPage.tsx` (nome vira link), `PlatformOrganizationPage.test.tsx` — prova: `npx vitest run src/mocks/platform.msw.test.ts src/features/platform src/routes.test.ts src/components/layout src/test src/i18n` → 36 arquivos, 558 testes, 0 falhas
- T7 — arquivos: `visual/casos.ts`, `e2e/plataforma.spec.ts` — prova: `npm run e2e -- plataforma.spec.ts` → 1 passou; visual `-g "plataforma-organizacao "` gerou 4 referências; `-g "plataforma-organizac"` (sem `--update-snapshots`) → 8 passaram
Testes do item: back-end 7 + 2 + 4 ITs e 8 de contrato verdes; front-end acima; `npm run lint` e `npm run typecheck` → 0 erros
Desvios: (1) a ficha traz `subscription` inteira nula sem assinatura (CA2 diz campos nulos; o OpenAPI declara o objeto `nullable`). (2) Limites de 14 e 7 dias testados com 14 dias e 3 h e 7 dias e 3 h (a regra da V97 é `<` sobre o instante, igual à lista); 13 dias e 3 h e 6 dias e 3 h não dão selo. (3) Nenhuma chave de recurso conhecida no código: o nome sai da chave quando não há tradução (`platform.organization.features.keys.<chave>` é opcional).
Referências visuais: novas `plataforma-organizacao-{1440,390}-{claro,escuro}.png`; regeradas `plataforma-organizacoes-{1440,390}-{claro,escuro}.png` (o nome da linha virou link em negrito)
Não é do item: nada

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-17, estado 66a066d50bf3de9d020ad973130e58bb65bfc5d9

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformIsolationIT` 4 testes, 0 falhas; `OpenApiContractTest,ContractRoutesTest,NoVendorNamesTest` dentro de `mvnw test` (219, 0 falhas) |
| CA2 a CA8 | PASSOU | `PlatformOrganizationDetailIT` 7 testes, 0 falhas |
| CA9, CA10 | PASSOU | `PlatformOrganizationDetailPrivacyIT` 2 testes, 0 falhas |
| CA11 | PASSOU | `PlatformOrganizationPage.test.tsx` (na suíte), e2e `plataforma.spec.ts` 1 passou (ficha na moldura, Organizações ativo, volta pela trilha); visual `plataforma-organizacao` e `plataforma-organizacoes` 8 de 8 passaram sem `--update-snapshots` |
| CA12 | PASSOU | e2e `plataforma.spec.ts` (Coordenador) e testes da rota, verdes |

Comandos:
- `bash infra/scripts/numeracao.sh` → ok (V99 livre; `dev` em V98)
- `npm run lint`, `npm run typecheck`, `npm run build` → 0 erros
- `mvnw test` → 219 testes, 0 falhas; ITs do item e `PlatformOrganizationsIT` (5) → 0 falhas
- `npm test` → 2 execuções completas: 1ª 1 falha, 2ª 2 falhas (ver abaixo); `npx vitest run src/mocks/msw.test.ts` → 1 falha, reproduzida
- `npm run e2e -- plataforma.spec.ts` → 1 passou; `test:visual:docker -- -g "plataforma-organizac" --workers=2` → 8 passaram

Instáveis:
- `StepStudent.test.tsx` "CA4 (item 659)" (não toca o item): falhou na suíte completa (tela de carregamento no lugar do formulário); isolado, 3 execuções com `--maxWorkers=2` → 15 de 15 passaram em todas.

Achados:
- obrigatório, código, `frontend/src/mocks/handlers.ts` (handler `path: "/platform/organizations/:id"`) — esperado: o caminho do handler segue o formato do OpenAPI (`/platform/organizations/{id}`, como `/notifications/{id}/read` e `/auth/sessions/{id}`), para `msw.test.ts` "todo handler base corresponde a um caminho e método do OpenAPI" passar; observado: o teste falha com `get /platform/organizations/:id: expected undefined to be defined`; evidência: `npx vitest run src/mocks/msw.test.ts` → 1 falha, reproduzida; corrigir: trocar para `{id}` no handler (conferir que `platform.msw.test.ts` e a página seguem verdes; a construção só rodou `platform.msw.test.ts`, não o `msw.test.ts`).
- sugestão, código, `PlatformOrganizationPage.tsx` — `rowKey` das unidades usa só `u.name` e o das pessoas `role-name-status`; nomes repetidos duplicam a chave do React.

### Correção da rodada 1
- achado obrigatório (caminho do handler fora do formato do OpenAPI) — arquivos: `frontend/src/mocks/handlers.ts` (`/platform/organizations/:id` → `/platform/organizations/{id}`) — prova: `npx vitest run src/mocks src/features/platform` → 526 testes, 0 falhas (inclui `msw.test.ts`); `npm run lint` e `npm run typecheck` → 0 erros
- sugestão (`rowKey` das unidades e pessoas): não aplicada, opcional
- Causa da rodada: produto

### Rodada 2 — OK — 2026-12-17, estado 3d862296512cd6c328b7df213cae28f350825d6a

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA10 | PASSOU | mantido da rodada 1 (back-end sem mudança desde o estado 66a066d) |
| CA11, CA12 | PASSOU | e2e `plataforma.spec.ts` 1 passou; visual `plataforma-organizac` 8 de 8 passaram sem `--update-snapshots`; testes da página verdes |

Comandos:
- `npx vitest run src/mocks src/features/platform src/routes.test.ts src/components/layout src/test src/i18n` → 106 arquivos, 1046 testes, 0 falhas (inclui `msw.test.ts`)
- `npm run lint`, `npm run typecheck` → 0 erros
- `npm run e2e -- plataforma.spec.ts` → 1 passou; `test:visual:docker -- -g "plataforma-organizac" --workers=2` → 8 passaram
- Diff desde a rodada 1: só `handlers.ts` (`:id` → `{id}`)

Achados:
- achado obrigatório da rodada 1 (caminho do handler): resolvido.
- sugestão, código, `PlatformOrganizationPage.tsx` — `rowKey` de unidades e pessoas pode repetir com nomes iguais (mantida da rodada 1).

## Entrega

Painel de detalhe da organização (RF-PNL-03): a ficha `/plataforma/organizacoes/<id>` abre dentro da moldura da plataforma, com trilha de volta para a lista (filtro, busca, página e ordem preservados), blocos de dados da organização e os estados carregando, vazio, erro, sem permissão e não encontrada na área central.

Verificação: rodada 2 `OK` (estado `3d862296512cd6c328b7df213cae28f350825d6a`). A rodada 1 achou que o handler MSW usava `:id` fora do formato do OpenAPI; corrigido para `{id}` e conferido com `msw.test.ts`.

Regressão local: não rodada nesta fase. A base (`origin/dev`) não avançou desde a branch, então vale a regressão da verificação.

Instável já registrado: `StepStudent.test.tsx` "CA4 (item 659)" falhou na suíte completa e passou isolado (15 de 15 em 3 execuções). Não toca este item.

Limitações: sugestão de `rowKey` em `PlatformOrganizationPage.tsx` (unidades e pessoas podem repetir a chave com nomes iguais) não aplicada, por ser opcional.
