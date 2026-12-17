# 136 — RF-PNL-02 · Painel: lista de organizações

Origem: issue #136 (marco 1.0, módulo: painel) e `docs/especificacao/17-painel-da-plataforma.md` (RF-PNL-02, RN-PNL-01, RN-PNL-04). Canvas: `docs/design/canvas/PainelOrganizacoes.dc.html`. Branch: `item/136-painel-plataforma-organizacoes`.
Tempos: especificar 2 · construir 26 + 9 (1 rodada) · verificar 33 + 36 + 17 (regressão 33 + 17) (3 rodadas) · entregar 4

## 1. Objetivo

Dar à equipe da plataforma (Dono e Suporte) a tela **Plataforma › Organizações**, em `/plataforma/organizacoes`: uma lista paginada de todas as organizações, com os dados da RF-PNL-02, o selo "Em risco" com o motivo (RN-PNL-04) e os filtros rápidos (em atraso, cortesia, sem acesso há 14 dias, configuração incompleta, em risco), cada um com a contagem. Só dados da organização, nunca de alunos (RN-PNL-01).

Reaproveita a base da #135 (conta da equipe, moldura `PlatformShell`, rota `/plataforma`, guarda de papel, funções `security definer` entre organizações).

Fora do escopo: detalhe da organização e o clique na linha (#137, RF-PNL-03), ações sobre a organização (RF-PNL-04), "Exportar CSV" do canvas (D5), modo suporte, o cartão "Em risco" do Início (RNF-57: entra quando a #135 o pedir; não é desta issue).

## 2. Requisitos

- R1: `GET /platform/organizations` lista as organizações, paginada (`page`, `size`), com busca por nome (`q`), filtro rápido (`filter`) e ordem (`sort`); só a equipe da plataforma (Dono e Suporte) lê; os demais perfis, sem sessão e equipe desativada são recusados; sem duas etapas, `TWO_FACTOR_SETUP_REQUIRED` (D1).
- R2: cada linha traz: nome, Coordenador (nome), cidade, unidades ativas, vagas de Administrador hoje e pico do ciclo, desconto ativo, valor da fatura, situação da assinatura, Mercado Pago, último acesso da gestão, data de entrada e o selo "Em risco" com os motivos (D2, D3, D4).
- R3: a resposta traz as contagens de cada filtro rápido sobre a busca (sem o filtro rápido), como a lista de alunos (`counts`).
- R4: RN-PNL-04: a organização está "Em risco" quando a gestão está sem acesso há 14 dias, a fatura está em atraso, o Mercado Pago está desconectado há 7 dias, ou os alunos ativos caíram 20% em 2 ciclos; a linha traz todos os motivos que valem (D6).
- R5: os filtros: Em atraso (situação `OVERDUE` ou `READ_ONLY`), Cortesia (`COURTESY`), Sem acesso há 14 dias, Configuração incompleta (D7) e Em risco (qualquer motivo da R4); um filtro por vez.
- R6: nada na resposta nem na tela traz dado pessoal de aluno, nem CPF, CNPJ, telefone ou e-mail de ninguém; o nome do Coordenador é o único dado de pessoa (RN-PNL-01, D8).
- R7: a leitura não altera dado (sem auditoria) e as datas e os 14 e 7 dias usam o fuso de Brasília e o relógio injetado.
- R8: a tela tem a rota `/plataforma/organizacoes` e o item "Organizações" no menu da moldura da plataforma (RNF-57: só o que existe); os quatro estados; busca, filtro, página e ordem no endereço (`useQueryParams`); funciona a partir de 360 px, passa no axe nos dois temas, textos em `pt-BR.json` e segue o padrão de rotas e telas (RNF-56).

## 3. Critérios de aceite

- CA1 (R1): dado a equipe sem duas etapas, quando chama a rota, então `TWO_FACTOR_SETUP_REQUIRED`; dado Dono e Suporte, então 200; dado Coordenador, Administrador, Professor, Aluno, Responsável e equipe desativada, então 403; sem sessão, 401.
- CA2 (R2): dado uma organização com Coordenador, duas unidades ativas (uma inativa), 3 vagas hoje e pico 5, desconto ativo, fatura de R$ 280,00, assinatura ativa, Mercado Pago conectado e acesso ontem, quando lista, então a linha traz exatamente esses valores; desconto encerrado ou esgotado não aparece como ativo.
- CA3 (R2): dado organização sem assinatura, sem fatura ou sem acesso, quando lista, então os campos vêm vazios (`null`), sem erro; sem acesso, o "último acesso" é vazio.
- CA4 (R2): dado unidades conectadas, uma desconectada e nunca conectadas, quando lista, então o Mercado Pago é `CONNECTED` (todas as unidades ativas conectadas), `DISCONNECTED` (alguma perdida, com `since`) ou `NOT_CONNECTED` (os demais casos) (D4).
- CA5 (R4): dado quatro organizações, cada uma com um só motivo (sem acesso há 14 dias; fatura em atraso; Mercado Pago desconectado há 7 dias; alunos ativos 20% abaixo de dois ciclos atrás) e uma sem motivo, quando lista, então as quatro têm o selo com o motivo certo e a quinta não; no limite (13 dias, 6 dias, queda de 19%) não há selo.
- CA6 (R4): dado organização com dois motivos ao mesmo tempo, quando lista, então a linha traz os dois motivos.
- CA7 (R5, R3): dado organizações de cada situação, quando filtra por cada um dos cinco filtros, então volta só o que cabe nele, e `counts` traz as seis contagens (todas e as cinco) independentes do filtro escolhido.
- CA8 (R1): dado 30 organizações, quando pede `size=25`, `page=2` e `q` com parte do nome sem caixa nem acento, então a página e o total batem; `sort` aceita só os campos declarados e recusa outro com 400.
- CA9 (R6): dado dados de alunos, CPF, CNPJ, telefone e e-mail nos casos acima, quando a resposta é lida como texto, então nenhum desses valores aparece (só o nome do Coordenador).
- CA10 (R8): dado a equipe logada, quando abre `/plataforma/organizacoes`, então vê a moldura do painel com "Organizações" ativo no menu, a tabela, os filtros com contagem e a busca; trocar filtro, página e ordem muda o endereço; lista vazia mostra "Nenhuma organização"; carregamento, erro (com "Tentar de novo") e sem permissão mostram o estado certo só na área central; a 360 px e nos dois temas passa no axe.
- CA11 (R8): dado Coordenador ou aluno logado, quando abre `/plataforma/organizacoes`, então vê "página não encontrada" na moldura dele.

## 4. Plano técnico

- Dados (migração `V<próximo livre>__platform_organizations.sql`; hoje a `dev` está em V96, conferir com `bash infra/scripts/numeracao.sh`): uma função `platform_organization_rows(p_now timestamptz, p_today date)` `security definer`, `stable`, `set search_path = public, pg_temp`, `revoke all ... from public` e `grant execute` aos mesmos papéis das vizinhas da V96 (copiar o bloco `do $$` dela), que devolve uma linha por organização, sem filtro nem página. Colunas: `id`, `name`, `coordinator_name`, `city`, `units`, `seats_now`, `seats_peak`, `discount_kind`, `discount_value`, `invoice_cents`, `status`, `courtesy_until`, `mp_state`, `mp_since`, `last_access_at`, `joined_at`, `incomplete` e as quatro bandeiras de risco `risk_access`, `risk_overdue`, `risk_mp`, `risk_students`. Regras dentro da função:
  - Coordenador: nome da conta do vínculo `COORDINATOR` ativo (o mais antigo se houver mais de um); cidade: a da primeira unidade ativa por nome; unidades: ativas.
  - vagas hoje: `admin_seat` por organização; pico do ciclo: a regra de `SeatPeaks.peak` (o total que já valia no início do ciclo e o maior dentro dele, em `admin_seat_log`), com o ciclo da `subscription`; sem assinatura, vazio.
  - desconto ativo: `subscription_discount` com `ended_at is null` e (`cycles_total is null or cycles_used < cycles_total`), o mais antigo (mesma regra de `Discounts`).
  - valor da fatura: `total_cents` da fatura do ciclo atual (`cycle_start` igual ao da assinatura); vazio se não houver.
  - último acesso da gestão: maior `last_access_at` dos vínculos `COORDINATOR` e `ADMINISTRATOR` ativos. `risk_access`: esse acesso (ou, se nunca houve, `joined_at`) é anterior a `p_now - 14 dias`.
  - `risk_overdue`: situação `OVERDUE` ou `READ_ONLY`. `risk_mp`: alguma unidade ativa com `payment_lost_reason` preenchido e `payment_status_at <= p_now - 7 dias`. `mp_state`/`mp_since` conforme a CA4 (`since` = a data mais antiga de perda).
  - `risk_students`: alunos ativos agora (alunos com `enrollment_modality` `ACTIVE`) menos de 80% dos alunos ativos em `cycle_start` menos 2 meses (aluno ativo em t = linha com `started_at <= t` e `ended_at` nulo ou `> t`); só se a base de dois ciclos atrás for maior que zero e a assinatura existir.
  - `incomplete` (D7): nenhuma unidade ativa com turma (`training_class`) ou nenhum aluno cadastrado.
  - A função só devolve contagens, nomes, valores e datas; nunca documento, telefone, e-mail nem dado de aluno.
- API (`docs/openapi.yaml`, junto de `/platform/overview`): `GET /api/v1/platform/organizations?page&size&q&filter&sort` (parâmetros `Page` e `Size` já existentes; `filter`: `OVERDUE|COURTESY|NO_ACCESS|INCOMPLETE|AT_RISK`; `sort`: `name`, `joinedAt`, `lastAccessAt`, `invoiceCents`, `seatsNow`, padrão `name,asc`). Resposta `PlatformOrganizationList` = `Page` mais `counts: { all, overdue, courtesy, noAccess, incomplete, atRisk }`; item `PlatformOrganizationRow`: `id, name, coordinatorName, city, units, seatsNow, seatsPeak, discount: { kind, value } | null, invoiceCents, subscriptionStatus, courtesyUntil, mercadoPago: { state, since }, lastAccessAt, joinedAt, risk: { atRisk, reasons: [NO_ACCESS|OVERDUE|MERCADO_PAGO|STUDENTS_DROP] }`. Erros: 400 (`sort` ou `filter` inválido), 401, 403 `FORBIDDEN` e `TWO_FACTOR_SETUP_REQUIRED`.
- Servidor (arquivos):
  - `platform/PlatformOrganizations.java` (a criar): serviço com `list(who, query)`: confere o papel como `PlatformOverview.read` (copiar a guarda para um método comum, sem duplicar), lê a função com `Clock` injetado e o fuso `America/Sao_Paulo`, aplica busca (`unaccent`/`lower` como a busca da lista de alunos, se existir; senão `lower`), filtro, `sort` por lista fixa (nunca monta SQL com texto livre) e `limit/offset`, e calcula `counts` numa consulta só.
  - `platform/PlatformOrganizationsController.java` (a criar) e, se `PlatformOverview` guarda o papel em método privado, extrair o método para `identity/PlatformStaff.java` (`require(who)`), reaproveitado pelos dois.
  - `config/SecurityConfig.java` e `isolation/OrganizationScopeFilter.java`: nada muda (o prefixo `/api/v1/platform/` já é coberto pela #135).
- Interface:
  - `frontend/src/routes.ts`: rota `platformOrganizations` em `/plataforma/organizacoes`, `area: "platform"`, sem `item` na busca (como `platformHome`); `PlatformShell.tsx`: item "Organizações" no menu, ativo pela rota.
  - `frontend/src/features/platform/PlatformOrganizationsPage.tsx` e `usePlatformOrganizations.ts` (a criar): tabela com `DataTable` (`@/components/query/DataTable`), filtros rápidos com contagem (modelo da lista de alunos, `StudentsPage.tsx`), busca, `Badge`/`StatusBadge` dos componentes base para situação e selo "Em risco" com o motivo; nenhuma classe de cor solta (`baseComponentClasses.test.ts`). Linha sem clique (D5).
  - `frontend/src/mocks/platform.ts` e `handlers.ts` (a alterar): `GET /platform/organizations` com os mesmos filtros, `counts`, página e 403 a quem não é da equipe; cenários cheio, vazio, erro e sem permissão; `frontend/src/i18n/pt-BR.json`: `platform.organizations.*`, `platform.menu.organizations`.
  - Visual: caso `plataforma-organizacoes` (claro e escuro, 1440 e 390) em `frontend/visual/casos.ts`; a referência é nova. O menu ganha um item, então as referências `plataforma-inicio-*` mudam: regerar só as quatro e listar no PR (exceção 2 de "Escopo das telas": mudança da moldura da plataforma, conferir a diferença).
- Segurança: perfil conferido no servidor (R1); sem `organization_id` na sessão da equipe, a RLS continua fechada e a leitura entre organizações passa só pela função, que devolve campos fixos; `sort` e `filter` por lista de valores; `q` como parâmetro, nunca concatenado; o Coordenador é o único dado de pessoa devolvido.
- Reuso: `PlatformOverview` (guarda, relógio, fuso), `platform_*` da V96 (modelo da função e dos `grant`), `SeatPeaks` e `Discounts` (regras), `admin_seat`, `admin_seat_log`, `Page` e `Size` do OpenAPI, `PlatformBase`/`PlatformIsolationIT` (apoio dos testes), `PlatformShell`, `useQueryParams`, `DataTable`.
- Riscos: (a) a função varre todas as organizações a cada leitura; com algumas centenas está bem, e a faixa é até 2 s com 500 organizações (meta 1 s); se passar, o plano B é abrir item `técnica` para guardar o resultado em tabela atualizada pela tarefa diária (não parar o item); (b) `risk_students` depende de `enrollment_modality.started_at/ended_at` serem fiéis; (c) módulos em comum com itens `em andamento`: só `painel` hoje (a #136 é a única em andamento); (d) número de migração já usado na `dev`: renumerar.
- Telas que este item pode mudar: só a nova `Plataforma › Organizações` e o menu da moldura da plataforma (as quatro referências `plataforma-inicio-*` mudam só pelo item novo do menu). Nenhuma outra tela muda.

## 5. Tarefas

- [x] T1: migração com `platform_organization_rows` e as concessões — não cobre critério: base da lista (provada pelos ITs seguintes); prova: `bash infra/scripts/numeracao.sh` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`
- [x] T2: `PlatformOrganizations` (lista, busca, filtro, ordem, página, `counts`) e extração da guarda de papel — cobre CA2, CA3, CA4, CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PlatformOrganizationsIT -Djacoco.skip=true`
- [x] T3: regras do selo "Em risco" nos limites, com relógio fixo — cobre CA5, CA6, CA9 — prova: `-Dit.test=PlatformOrganizationsRiskIT` (mesma forma de comando da T2)
- [x] T4: `PlatformOrganizationsController`, OpenAPI e isolamento de perfis — cobre CA1 — prova: `-Dit.test=PlatformIsolationIT` (estendido) e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T5: MSW (`platform.ts`, `handlers.ts`, cenários) e `pt-BR.json` — não cobre critério: base da tela; prova: `cd frontend && npx vitest run src/mocks/platform.msw.test.ts src/i18n`
- [x] T6: rota, item do menu, `PlatformOrganizationsPage` e `usePlatformOrganizations` com os quatro estados — cobre CA10, CA11 — prova: `cd frontend && npx vitest run src/features/platform src/routes.test.ts src/components/layout/shell.test.ts src/test/baseComponentClasses.test.ts`
- [x] T7: caso visual `plataforma-organizacoes`, regeração das quatro `plataforma-inicio-*` e e2e da tela dentro da moldura — cobre CA10 e o padrão de rotas e telas — prova: `cd frontend && npm run e2e -- plataforma.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "plataforma-"`
- `npm run lint && npm run typecheck` em `frontend/` fecham a construção; a regressão, o visual completo e a cobertura ficam para a verificação e o CI.

## 6. Decisões

- D1 (decidido pelo agente): a lista é só da equipe (Dono e Suporte), como o Início; a RF-PNL-02 não diferencia os dois e o Suporte "vê organizações" (especificação, papéis). Duas etapas obrigatória, como no Início (RN-ACE-17).
- D2 (decidido pelo agente): "cidade" é a da primeira unidade ativa (por nome), porque a organização não guarda cidade e a unidade não guarda UF; o canvas mostra "Rio de Janeiro/RJ", aqui só a cidade. "Unidades" conta as ativas. "Desde" do canvas é a "data de entrada" (`joined_at`).
- D3 (decidido pelo agente; muda o comportamento): as colunas seguem a RF-PNL-02 e não o canvas: vagas de Administrador (hoje e pico do ciclo) no lugar de "Pico de alunos" (a cobrança é por vaga desde 19/11/2026, e a especificação vence o histórico), e entram "desconto ativo" e "data de entrada".
- D4 (decidido pelo agente): "Mercado Pago conectado" por organização: `CONNECTED` se todas as unidades ativas estão conectadas; `DISCONNECTED` se alguma perdeu a conexão (o `since` é a perda mais antiga); `NOT_CONNECTED` nos demais casos (inclui organização sem unidade ativa). Alternativa descartada: mostrar "2 de 3 unidades" (mais detalhe do que a especificação pede; o detalhe por unidade é da #137).
- D5 (decidido pelo agente; muda o comportamento): fora o "Exportar CSV" e o clique na linha do canvas (RNF-57: o que não funciona não aparece; o detalhe é a #137 e a exportação nenhuma issue pede). O link da linha entra com o detalhe.
- D6 (decidido pelo agente): "sem acesso há 14 dias" conta o último acesso da gestão (Coordenador e Administrador ativos); se nunca houve acesso, vale a data de entrada. "Fatura em atraso" = situação `OVERDUE` ou `READ_ONLY` (a cadeia de atraso da assinatura). "Alunos ativos caíram 20% em 2 ciclos" compara os alunos ativos de agora com os de dois meses antes do início do ciclo atual, reconstruídos de `enrollment_modality` (sem tabela de histórico); queda de 20% ou mais, com base maior que zero. Alternativa descartada: tabela de fotos por ciclo (não existe necessidade antes de haver relatório).
- D7 (decidido pelo agente; muda o comportamento): a especificação não define "configuração incompleta"; fica como: nenhuma unidade ativa com turma ou nenhum aluno cadastrado (organização que ainda não tem como operar). Mercado Pago não entra, porque já tem coluna própria e motivo de risco. Se o dono quiser outra regra (por exemplo, os "Primeiros passos" da RF-CAD-05, que ainda não existem no servidor), troca-se só a coluna `incomplete` da função.
- D8 (decidido pelo agente): o nome do Coordenador é o único dado de pessoa da lista (a RF-PNL-02 o pede e a RN-PNL-01 proíbe dado de aluno, não de equipe da organização); sem e-mail nem telefone dele.
- D9 (decidido pelo agente): um filtro rápido por vez (como os chips do canvas e a lista de alunos); busca, página e ordem se combinam com ele. Página de 25, 50 ou 100 (parâmetro `Size`), como no canvas.
- D10 (decidido pelo agente): módulos além de `módulo: painel`: nenhum (não mexe em login nem em assinatura, só lê). Notas de versão e "recurso desligado por organização" não se aplicam (área interna da plataforma).
- Suposição: o papel de execução consegue executar a função como as vizinhas da V96; se `unaccent` não estiver instalado, a busca usa só `lower` (a T2 confere na construção).

## Construção

- T1 — `backend/src/main/resources/db/migration/V97__platform_organizations.sql` (função `platform_organization_rows(timestamptz)` e concessões) — prova: `bash infra/scripts/numeracao.sh` → ok; a migração roda nos ITs abaixo (Testcontainers).
- T2 — `platform/PlatformOrganizations.java`, `identity/PlatformStaff.require`, `PlatformOverview` usa `require`, `PlatformOrganizationsIT` — prova: `mvnw verify -Dit.test=PlatformOrganizationsIT -Djacoco.skip=true` → 5 testes, 0 falhas.
- T3 — `PlatformOrganizationsRiskIT`, helpers novos em `PlatformBase` — prova: `-Dit.test=PlatformOrganizationsRiskIT` → 3 testes, 0 falhas.
- T4 — `PlatformOrganizationsController`, `docs/openapi.yaml` (`/platform/organizations`, `PlatformOrganizationRow`, `PlatformOrganizationList`), `PlatformIsolationIT.organizationsAccess` — prova: `-Dit.test=PlatformIsolationIT` → 3 testes, 0 falhas; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 4 + 3, 0 falhas.
- T5 — `mocks/platform.ts` (8 organizações fictícias, `platformOrganizationList`), `mocks/handlers.ts`, `i18n/pt-BR.json`, `mocks/platform.msw.test.ts` — prova: `npx vitest run src/mocks/platform.msw.test.ts src/i18n` → 19 testes passam.
- T6 — `routes.ts`, `App.tsx`, `PlatformShell.tsx` (item "Organizações", ativo pela rota), `PlatformOrganizationsPage.tsx`, `usePlatformOrganizations.ts`, `PlatformOrganizationsPage.test.tsx`, `PlatformHomePage.test.tsx` (menu com dois itens) — prova: `npx vitest run src/features/platform src/routes.test.ts src/components/layout/shell.test.ts src/test/baseComponentClasses.test.ts` → 400 testes passam (inclui axe nos dois temas e os quatro estados).
- T7 — `visual/casos.ts` (`plataforma-organizacoes`), `e2e/plataforma.spec.ts` (abre Organizações dentro da moldura) — prova: `npm run e2e -- plataforma.spec.ts` → 1 passou; `npm run test:visual:docker -- --update-snapshots -g "plataforma-" --workers=2` → 8 passaram.

Testes do item: os `*IT` acima e os testes do front acima, todos verdes. `npm run lint` e `npm run typecheck` em `frontend/` sem erro; `npx vitest run src/test src/routes.test.ts` → 124 passam. A regressão, o visual completo e a cobertura ficam para a verificação e o CI.
Referências visuais: novas `plataforma-organizacoes-{1440,390}-{claro,escuro}.png`; regeradas `plataforma-inicio-1440-claro.png` e `plataforma-inicio-1440-escuro.png` (só o item novo no menu; as de 390 não mudaram, o menu fica no painel do celular).
Desvios:
- A busca, o filtro, a ordem, a página e as contagens são feitos em Java sobre as linhas da função (que devolve uma linha por organização), em vez de SQL com `limit/offset`: não há `unaccent` no banco, a busca sem acento usa `Modalities.normalize` como as outras listas, e `sort`/`filter` seguem listas fixas. Mesmo contrato; vale para centenas de organizações (risco (a) do plano).
- A função recebe só `p_now` (sem `p_today`): nenhuma regra precisou da data separada.
- A guarda de papel já existia em `PlatformStaff.role`; extraí `PlatformStaff.require(who)` (em `identity/`, como o plano pedia) e o Início passou a usá-la.
- Menu da plataforma: um grupo "Plataforma" com os itens Início e Organizações (antes um grupo "Início").
- Título vazio "Nenhuma Organização" com iniciais maiúsculas, pela régua de textos (`textos.test.ts`).
- Cenários cheio, vazio, erro e sem permissão ficam nos testes da página (`server.use`), não como cenário nomeado em `mocks/cenarios`.
Não é do item: nada.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-16, estado be9e5d18447e261a7eeef402ee4b01eb6edc1e9e

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformIsolationIT` 3 testes, 0 falhas |
| CA2 | PASSOU | `PlatformOrganizationsIT` 5 testes, 0 falhas |
| CA3 | PASSOU | `PlatformOrganizationsIT` |
| CA4 | PASSOU | `PlatformOrganizationsIT` |
| CA5 | PASSOU | `PlatformOrganizationsRiskIT` 3 testes, 0 falhas |
| CA6 | PASSOU | `PlatformOrganizationsRiskIT` |
| CA7 | PASSOU | `PlatformOrganizationsIT` |
| CA8 | PASSOU | `PlatformOrganizationsIT` |
| CA9 | PASSOU | `PlatformOrganizationsRiskIT` |
| CA10 | PASSOU | `PlatformOrganizationsPage.test.tsx` (4 estados, axe), e2e `plataforma.spec.ts` 1 passou, visual 8 passaram |
| CA11 | PASSOU | testes de rota na `npm test` (4127 passaram) |

Comandos:
- `bash infra/scripts/numeracao.sh` → ok
- `mvnw test` → 218 testes, 1 falha (`NoVendorNamesTest`, causada pelo item)
- `mvnw verify -Dit.test=PlatformOrganizationsIT,PlatformOrganizationsRiskIT,PlatformIsolationIT,SeedDataIT -Djacoco.skip=true` → 40 testes, 0 falhas
- `npm run lint && npm run typecheck && npm run build` → ok; `npm test` → 354 arquivos, 4127 testes, 0 falhas
- `npm run e2e -- plataforma.spec.ts` → 1 passou
- `npm run test:visual:docker -- -g "plataforma-" --workers=2` (sem `--update-snapshots`) → 8 passaram (plataforma-inicio e plataforma-organizacoes, 1440 e 390, claro e escuro)

Achados:
- obrigatório, código, `backend/src/main/java/br/com/ctcore/platform/PlatformOrganizations.java` (record `MercadoPago`, campo `mercadoPago`, linhas 32, 36, 72) e `backend/src/test/java/br/com/ctcore/platform/PlatformOrganizationsIT.java` e `PlatformOrganizationsRiskIT.java` — esperado: nenhum nome de fornecedor fora de `integration/real/` (AGENTS.md "nenhuma regra cita fornecedor"; `NoVendorNamesTest`); observado: `NoVendorNamesTest.noVendorNameOutsideRealPackage` falha listando esses três arquivos (`mvnw test`, 218 testes, 1 falha); a falha não existe na base, pois os arquivos são todos do item; corrigir: renomear o record e o campo para um nome neutro (ex.: `paymentAccount`) em Java, testes, `docs/openapi.yaml`, handlers e tipos do MSW e componentes do front, mantendo o texto de tela "Mercado Pago" só no `pt-BR.json` se o padrão do projeto o permitir; rodar `NoVendorNamesTest` e os ITs e testes do item de novo.
- sugestão, código, `PlatformOrganizations.java` — busca, filtro, ordem e página em Java sobre todas as linhas (desvio já registrado em "Construção"); aceitável para centenas de organizações, rever se passar de 1 s.

Instáveis: nenhum.

### Rodada 2 — NAO_CONFERIDO (regressão parcial) — 2026-12-16, estado 8debc5c2127a271632022ef1084c2df56d06cce9

Achado da rodada 1 (nome de fornecedor fora de `integration/real/`): corrigido. Diff desde a rodada 1 lido (renome `MercadoPago`/`mercadoPago` para `PaymentAccount`/`paymentAccount` em Java, testes, OpenAPI, front, MSW e `pt-BR.json`): só renomeação, sem mudança de comportamento; o motivo de risco `MERCADO_PAGO` e o texto de tela "Mercado Pago" ficaram, e `NoVendorNamesTest` passa. Os demais critérios mantêm o status da rodada 1 e foram reconferidos pelos testes abaixo.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformIsolationIT` 3 testes, 0 falhas |
| CA2, CA3, CA4, CA7, CA8 | PASSOU | `PlatformOrganizationsIT` 5 testes, 0 falhas |
| CA5, CA6, CA9 | PASSOU | `PlatformOrganizationsRiskIT` 3 testes, 0 falhas |
| CA10 | PASSOU | `PlatformOrganizationsPage.test.tsx` (4 estados, axe); e2e `plataforma.spec.ts` 1 passou; visual `plataforma-` 8 passaram |
| CA11 | PASSOU | `routes.test.ts` e `shell.test.ts` |

Comandos:
- `mvnw test -q` → exit 0, sem falha (inclui `NoVendorNamesTest`, `OpenApiContractTest`, `ContractRoutesTest`)
- `mvnw verify -Dit.test=PlatformOrganizationsIT,PlatformOrganizationsRiskIT,PlatformIsolationIT,SeedDataIT -Djacoco.skip=true` → 40 testes, 0 falhas
- `npm run lint && npm run typecheck && npm run build` → ok
- `npx vitest run src/features/platform src/mocks/platform.msw.test.ts src/i18n src/test src/routes.test.ts src/components/layout/shell.test.ts` → 21 arquivos, 480 testes, 0 falhas
- `npm run e2e -- plataforma.spec.ts` → 1 passou
- `npm run test:visual:docker -- -g "plataforma-" --workers=2` (sem `--update-snapshots`) → 8 passaram

Não rodou: `npm test` (suíte inteira do front) estourou o limite de 20 minutos sem imprimir resumo (`timeout 1200 npm test`; última saída: avisos de canvas do jsdom). Na rodada 1 a mesma suíte passou (354 arquivos, 4127 testes) e o diff desta rodada é só renomeação, coberta pelos 480 testes acima. Causa: ambiente (lentidão da máquina). Pela regra 2 de "Autonomia", o CI do PR (`test:cov`) é a prova.

Achados: nenhum obrigatório.
Sugestões: 1 (a da rodada 1: busca, filtro e página em Java; rever se passar de 1 s).
Instáveis: nenhum.

### Rodada 3 — OK — 2026-12-16, estado 49571abd740fc16e323d8881f193686d8e28ed7f

Só complementa a rodada 2: o código é idêntico (o diff entre os estados das rodadas 2 e 3 é só o arquivo do item). A parte que não rodou na rodada 2 (`npm test`, suíte inteira do front) rodou agora, uma vez, e passou. Os critérios mantêm o status da rodada 2 (CA1 a CA11 PASSOU).

Comandos:
- `timeout 1200 npm test` (em `frontend/`) → 354 arquivos, 4127 testes, 0 falhas, 1003 s

Não rodou: nada da regressão da verificação. Ficam para o CI do PR, por regra: suíte visual inteira, `mvnw verify` completo, `e2e` inteiro e `test:cov`.

Achados: nenhum obrigatório.
Sugestões: 1 (a da rodada 1: busca, filtro e página em Java; rever se passar de 1 s).
Instáveis: nenhum.

## Correção da rodada 1

### Correção da rodada 1
- Nome de fornecedor fora de `integration/real/` (`NoVendorNamesTest`; causa: `produto`) — renomeado `MercadoPago`/`mercadoPago` para `PaymentAccount`/`paymentAccount` em `PlatformOrganizations.java`, `PlatformOrganizationsIT`, `PlatformOrganizationsRiskIT`, `docs/openapi.yaml`, `usePlatformOrganizations.ts`, `PlatformOrganizationsPage.tsx`, `mocks/platform.ts` e nas chaves `platform.organizations.*.paymentAccount` do `pt-BR.json` (o texto de tela "Mercado Pago" fica só no JSON) — prova: `mvnw verify -Dtest=NoVendorNamesTest -Dit.test=PlatformOrganizationsIT,PlatformOrganizationsRiskIT,PlatformIsolationIT -Djacoco.skip=true` → 1 + 11 testes, 0 falhas; `mvnw test -Dtest='NoVendorNamesTest,OpenApiContractTest,ContractRoutesTest'` → sem falha; `npx vitest run src/features/platform src/mocks/platform.msw.test.ts src/i18n` → 37 passam; `npm run lint` e `npm run typecheck` sem erro.

## Entrega

**O que muda:** a tela Plataforma › Organizações, em `/plataforma/organizacoes`, com a lista paginada de todas as organizações (RF-PNL-02): dados da organização, selo "Em risco" com o motivo (RN-PNL-04), filtros rápidos com contagem (em atraso, cortesia, sem acesso há 14 dias, configuração incompleta, em risco), busca, página (25, 50 ou 100) e ordem no endereço. Item "Organizações" no menu da moldura da plataforma. Só dados da organização; o único dado de pessoa é o nome do Coordenador (RN-PNL-01). Migração `V97__platform_organizations.sql` (funções `security definer` entre organizações), rota no OpenAPI e MSW.

**Como foi verificado:** a rodada 3 da verificação deu `OK` (estado `49571abd`, CA1 a CA11 passaram). Inclui `npm test` inteiro do front (4127 testes), `PlatformIsolationIT`, `PlatformOrganizationsIT`, `PlatformOrganizationsRiskIT`, e2e `plataforma.spec.ts` e o visual do Docker dos casos da tela. A regressão completa (`mvnw verify` completo, suíte visual inteira, `e2e` inteiro, `test:cov`) fica para o CI do PR, por regra.

**Decisões do agente** (todas com `decidido pelo agente` na issue #136, em "Decisões" acima): lista só para a equipe (Dono e Suporte); "cidade" é a da primeira unidade ativa; colunas de vagas de Administrador e "desconto ativo" no lugar de "Pico de alunos" (cobrança por vaga, RF-PNL-02 vence o canvas); "Mercado Pago conectado" com três estados por organização; "Exportar CSV" e clique na linha fora (RNF-57; detalhe é a #137); "configuração incompleta" = sem unidade ativa com turma ou sem aluno cadastrado; um filtro rápido por vez.

**Correção da rodada 1:** o nome de fornecedor saiu de `MercadoPago` para `PaymentAccount` no back-end, no OpenAPI, no front e no MSW (o texto de tela "Mercado Pago" fica só no `pt-BR.json`), porque o `NoVendorNamesTest` reprova nome de fornecedor fora de `integration/real/`.

**Limitações:** a ordem e a busca são feitas em Java (sugestão da verificação: rever se passar de 1 s). Não há arquivo de backlog no repositório (`specs/backlog.md` saiu em 11/12/2026), então não há linha a marcar como `feito`.
