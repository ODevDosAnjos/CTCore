# 907 — Portal: Início do aluno e do responsável em cartões do modelo

Origem: issue #907 (item P20; módulo: portal), RF-POR-02, RF-POR-03, RN-POR-04, RN-POR-05 e RN-POR-06a (`docs/especificacao/14-portal-do-aluno.md`), regras R1 a R15 de `docs/design/README.md`. Branch: `item/907-portal-inicio-cartoes`.

Tempos: especificar 2 · construir 18 (2 rodadas) · verificar 59 (regressão 54; 2 rodadas) · entregar 2

## 1. Objetivo

O Início do aluno e o do responsável passam a usar o mesmo componente, com o cabeçalho dos outros Inícios, primeiro o que pede ação, cartões sem espaço sobrando e nenhum cartão vazio. O responsável vê um bloco por filho.

Fora do escopo: Financeiro, Agenda, Avisos, Carteirinha e moldura do portal; Início do Professor (#955) e da gestão; formato do nome da turma (#910).

## 2. Requisitos

- R1: O Início tem o cabeçalho "Olá, <nome>" com a data embaixo (`PageHeader`, como o do Professor).
- R2: O primeiro cartão é "Sua Próxima Aula", em destaque: dia (hoje, amanhã ou a data) e hora, turma, professor (só o nome, RN-POR-06a) e unidade. É a primeira aula não cancelada; sem nenhuma, o cartão não aparece. (D1)
- R3: O cartão de pagamento (valor, vencimento, "Pagar") só aparece com cobrança que pede ação; sem ela, há só a linha "Mensalidade em dia", com ligação para o Financeiro. Para quem não paga as cobranças daquele aluno, não aparece nem um nem outro. (D2, D3)
- R4: "Próximas Aulas" lista as demais aulas (sem repetir a destacada), com as canceladas e alteradas; o nome da turma vem sem dias e horário, e a modalidade aparece uma vez só. (D1, D4)
- R5: Avisos e Graduação ficam lado a lado, com a mesma altura, a partir de `md`; o selo "Nova" usa o `Badge`, não o bloco preto.
- R6: Cartão sem conteúdo não aparece (próximas aulas, avisos, graduação); o outro cartão do par ocupa a linha. Sem aula nenhuma, há a linha "Nenhuma aula por enquanto". (D5)
- R7: A ligação "Ver Carteirinha" continua no Início, mesmo sem graduação (RF-POR-03). (D5)
- R8: Com dois ou mais alunos na conta, há um bloco por aluno, com título ("Você" ou o nome), cada um igual ao Início do aluno; saem a faixa de cartões e "Toda a Família". (D6)
- R9: Com dois ou mais alunos com valor em aberto, um cartão no topo mostra o total da família e leva ao Financeiro da família. (D7)
- R10: Quatro estados, a partir de 360 px, axe nos dois temas, textos em pt-BR.

## 3. Critérios de aceite

- CA1 (R1): dado o aluno no Início, então há um `h1` "Olá, Bruno" com a data por extenso, no fuso padrão, embaixo.
- CA2 (R2): com relógio fixo, dada a próxima aula hoje, amanhã e em 10 dias, então o cartão mostra "Hoje", "Amanhã" e a data (dia da semana e dd/mm), sempre com a hora, a turma, o professor e a unidade.
- CA3 (R2, R6): dada a primeira aula cancelada, então o destaque é a seguinte e a cancelada fica em "Próximas Aulas" com o motivo; só com canceladas não há destaque; sem aula nenhuma não há cartão de aulas, só a linha.
- CA4 (R3): sem cobrança pendente, então aparece "Mensalidade em dia" e nenhum botão "Pagar"; com cobrança vencida, aparecem valor, vencimento e "Pagar", e não aparece "Mensalidade em dia".
- CA5 (R3): dado responsável que não paga as cobranças de um filho, então o bloco dele não mostra pagamento nem "Mensalidade em dia"; a API devolve `charges.payer: false`.
- CA6 (R4): dada turma "Jiu-Jitsu · Adulto · Seg e Qua 19h", então a API devolve `title` "Jiu-Jitsu · Adulto" e `teacherName`, e a tela mostra a unidade embaixo, sem repetir "Jiu-Jitsu"; na aula avulsa de título sem a modalidade, a linha de baixo traz unidade e modalidade; a aula destacada não se repete na lista.
- CA7 (R5, R6): com avisos e graduação, os dois cartões ficam na mesma linha a 1440 px com a mesma altura; sem avisos, o cartão de avisos não existe; sem faixa, o de graduação não existe e "Ver Carteirinha" continua; "Nova" é um `Badge`.
- CA8 (R8): dado responsável com dois filhos, então há duas regiões nomeadas pelos filhos, cada uma com a sua próxima aula e o seu pagamento, sem botões de troca de aluno; "Ver Carteirinha" de cada bloco leva ao aluno do bloco.
- CA9 (R9): com os dois filhos devendo, aparece o total "Em aberto na família" com "Ver Financeiro da Família"; com um só devendo ou um só aluno, não aparece.
- CA10 (R10): carregando, erro com "Tentar de Novo" e sem permissão como hoje (o erro de um bloco não derruba os outros); a 360 px, nos dois temas, sem rolagem horizontal nem violação do axe; `studentId` de aluno não ligado à conta segue 404, inclusive de outra organização.

## 4. Plano técnico

- Dados: não muda.
- API (`GET /portal/home`): `PortalHomeLesson` ganha `teacherName` (string); `title` de aula de turma passa a ser modalidade, faixa e variação, sem dias e hora; `charges` ganha `payer` (boolean). Permissões não mudam.
  - `backend/src/main/java/br/com/ctcore/student/PortalHome.java`: em `lessons`, juntar `teacher t` (como `PortalSchedule.lessons`) e `left join age_range r on r.id = tc.age_range_id`; título com `TrainingClasses.className(md.name, r.name, tc.variation, List.of())` quando há turma, `l.title` na avulsa. `ChargeSection` ganha `payer` (`payable.contains(selected)`).
  - `docs/openapi.yaml` (`PortalHomeLesson`, `PortalHome.charges`); `frontend/src/mocks/handlers.ts` (`portalHome`); `frontend/src/mocks/portal-home.msw.test.ts`.
  - `docs/especificacao/14-portal-do-aluno.md` (RF-POR-02, RN-POR-05) e `docs/auditoria/decisoes-canvas.md` (decisão nova, próximo número livre).
- Interface, em `frontend/src/features/portal/`:
  - `PortalHomePage.tsx`: `PageHeader`; um `StudentBlock({ student, first })` que chama `usePortalHome` (o primeiro reaproveita a leitura já feita, chave nula) e monta: destaque, pagamento ou linha, próximas aulas, avisos e graduação em `grid md:grid-cols-2` (esticados, `h-full`; filho único ocupa as duas colunas), ligação da carteirinha. Aluno único: o bloco sem título. Dois ou mais: cartão do total (R9) e um bloco por aluno em `section` com `h2`. O filtro de modalidade e unidade (RN-POR-04) continua dentro do bloco.
  - `PortalNextLessons.tsx`: exporta o destaque (`Card`), com "Amanhã" por `relativeDay`; a lista recebe as demais; linha de baixo com a modalidade só quando o título não a contém.
  - `PortalChargeCard.tsx`: sem pendência vira a linha; `payer` falso não desenha nada.
  - `PortalNoticesCard.tsx` e `PortalBelts.tsx`: sem itens, não desenham; "Nova" com `Badge`; a ligação da carteirinha sai de `PortalBelts` para o bloco.
  - `usePortalHome.ts` (tipos). Remover `PortalFamilyStrip.tsx` (só o Início a usa); `PortalHeading` fica para as outras telas.
  - `frontend/src/i18n/pt-BR.json` (`portalHome`): entram "Sua Próxima Aula", "Amanhã", "Mensalidade em dia"; saem as chaves sem uso.
  - `docs/design/README.md`, linha "Cabeçalho de tela do portal": o Início usa `PageHeader`.
  - Testes: `PortalHomePage.test.tsx`, `PortalShell.test.tsx`, `e2e/portal-inicio.spec.ts`, `e2e/portal-avisos.spec.ts`, `e2e/navegacao-sem-recarregar.spec.ts`, `visual/telas.visual.ts` (override de `inicioCanvas` com `payer: true`) e `backend/src/test/java/br/com/ctcore/student/PortalHomeIT.java`.
- Segurança: o nome do professor só ao matriculado (RN-POR-06a; a consulta já filtra pela matrícula); nada além do nome. Isolamento inalterado (rota e filtros existentes).
- Reuso: `Card`, `PageHeader`, `Badge`, `className` de `TrainingClasses`, `relativeDay`, `usePortalHome`, `PaymentDialog`.
- Telas que este item pode mudar: Início do portal (aluno e responsável). Casos visuais: `portal-aluno`, `portal-menu-avatar` e `portal-confirmar-modalidade` (ficam sobre o Início), `portal-inicio-em-dia`, `portal-inicio-responsavel`.
- Riscos: a #910 (em andamento) mexe em `className`; o item usa só a assinatura atual, que ela mantém. Uma leitura por filho: aceitável para o número de filhos de uma família.

## 5. Tarefas

Etapa 1 — servidor e contrato.

- [x] T1: `PortalHome.java` (`teacherName`, título sem horário, `charges.payer`), `openapi.yaml`, MSW e especificação — cobre CA5, CA6, CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalHomeIT -Djacoco.skip=true` e, em `frontend/`, `npx vitest run src/mocks/portal-home.msw.test.ts`

Etapa 2 — tela.

- [x] T2: destaque, pagamento ou linha, lista sem repetição, avisos e graduação, cabeçalho e textos — cobre CA1 a CA4, CA6, CA7 — prova: `npx vitest run src/features/portal/PortalHomePage.test.tsx`
- [x] T3: um bloco por aluno e total da família; remover a faixa de cartões — cobre CA8, CA9, CA10 — prova: `npx vitest run src/features/portal/PortalHomePage.test.tsx src/features/portal/PortalShell.test.tsx`
- [x] T4: e2e do Início e dos specs que citam o texto antigo — cobre CA10 — prova: `npm run e2e:full -- portal-inicio portal-avisos navegacao-sem-recarregar`
- [x] T5: regerar as referências dos casos listados no plano (390 e 1440, dois temas) — não cobre critério: "Pronto quando" da issue — prova: `npm run test:visual:docker -- --update-snapshots -g "portal-aluno|portal-menu-avatar|portal-confirmar-modalidade|portal-inicio" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): o destaque é a primeira aula não cancelada e não se repete na lista; o servidor segue devolvendo 3 aulas. Alternativa: destacar a cancelada (não é "sua próxima aula") ou pedir 4 ao servidor.
- D2: "Pede ação" continua sendo vencida, vence hoje, em até 3 dias ou em conferência. A linha é só "Mensalidade em dia", sem a data do próximo vencimento (o Financeiro a mostra). Alternativa: manter a data na linha.
- D3 (muda o comportamento): quem não paga as cobranças do aluno não vê pagamento nem "em dia" (hoje vê "Tudo em Dia", que pode ser falso). Alternativa: manter.
- D4: o nome da turma é montado no servidor sem dias e hora; cortar o texto no navegador quebraria com o formato. A linha de baixo traz a unidade, e a modalidade só se o título não a tiver.
- D5 (muda o comportamento): avisos e graduação vazios somem; sem aula nenhuma fica uma linha, porque a ausência é útil; a carteirinha sai do cartão de graduação para não sumir com ele.
- D6 (muda o comportamento): o responsável vê todos os blocos de uma vez, cada bloco com o mesmo conteúdo do Início do aluno (avisos e graduação são por filho, porque o alcance difere; um aviso para os dois aparece nos dois). Substitui, no Início, a faixa de cartões da RN-POR-05. Alternativa: blocos só com aula e pagamento e avisos unificados.
- D7 (muda o comportamento): o total é o `familyOpenCents` que já existe (tudo o que a conta paga em aberto, mesmo o que ainda não vence em 3 dias), mostrado quando dois ou mais filhos têm valor. Alternativa: somar só os cartões visíveis.
- Suposição: a ordem "primeiro o que pede ação" não passa o pagamento vencido para cima da próxima aula, porque a issue fixa a aula "no alto". Se estiver errada, troca a ordem dos dois cartões.

## Construção

- T1 — arquivos: `PortalHome.java`, `PortalHomeIT.java`, `docs/openapi.yaml`, `frontend/src/mocks/handlers.ts`, `portal-home.msw.test.ts`, `docs/especificacao/14-portal-do-aluno.md`, `docs/auditoria/decisoes-canvas.md` (decisão 78) — prova: `mvnw verify -Dit.test=PortalHomeIT` → 7/7; `vitest run src/features/portal src/mocks/portal-home.msw.test.ts` → 278/278; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → verde
- T2 e T3 — arquivos: `PortalHomePage.tsx` e teste, `PortalNextLessons.tsx`, `PortalChargeCard.tsx`, `PortalNoticesCard.tsx`, `PortalBelts.tsx`, `usePortalHome.ts`, `PortalFinancePage.tsx`, `components/Card.tsx`, `pt-BR.json`, `docs/design/README.md`, `PortalShell.test.tsx`, `buttonHover.test.ts`; removido `PortalFamilyStrip.tsx` — prova: `vitest run Card.test.tsx PortalHomePage.test.tsx PortalShell.test.tsx` → 49/49
- T4 — arquivos: `e2e/portal-inicio.spec.ts`, `portal-avisos.spec.ts`, `navegacao-sem-recarregar.spec.ts` — prova: `npm run e2e:full -- portal-inicio portal-avisos navegacao-sem-recarregar` → 18 passed
- T5 — arquivos: `visual/telas.visual.ts` (`payer: true`) e referências — prova: `npm run test:visual:docker -- --update-snapshots -g "portal-aluno|portal-menu-avatar|portal-confirmar-modalidade|portal-inicio" --workers=2` → 20 passed
Testes do item: `npm run lint` e `npm run typecheck` → verdes; `npm run test:estrutura` → 969/969
Regressão: não roda nesta fase.
Desvios:
- A linha "Mensalidade em dia" e o `payer` falso ficam no `PortalHomePage`, não dentro do `PortalChargeCard`: o Financeiro reduzido usa o mesmo cartão e não muda. Saiu só a propriedade `nextDueOn`, que ele sempre passava nula.
- `Card`/`Section` ganharam `labelledBy` (opcional, sem efeito visual): com um bloco por filho, duas regiões "Sua Próxima Aula" reprovariam no axe (`landmark-unique`).
- O primeiro filho reaproveita a leitura já feita passando os dados; os outros leem em componente próprio (sem chave nula).
Referências visuais: 20 PNGs em `frontend/visual/referencias` (`portal-aluno`, `portal-menu-avatar`, `portal-confirmar-modalidade`, `portal-inicio-em-dia`, `portal-inicio-responsavel`; 390 e 1440, claro e escuro).

### Correção da rodada 1

Causa: `produto` (spec de e2e quebrado pelo bloco por filho e caixa do título).

- `portal-carteirinha.spec.ts` clica "Ver Carteirinha" dentro da região de um filho — prova: `npm run e2e:full -- portal-carteirinha portal-inicio` → 10 passed
- título "Em Aberto na Família" (`pt-BR.json`, `PortalHomePage.test.tsx`, `e2e/portal-inicio.spec.ts`) — prova: `npx vitest run src/features/portal/PortalHomePage.test.tsx` → 18/18; e2e acima
- `npm run lint`, `typecheck` → verdes; `test:estrutura` → 969/969
- Referências visuais: os 4 PNGs de `portal-inicio-responsavel` regerados (`npm run test:visual:docker -- --update-snapshots -g "portal-inicio-responsavel" --workers=2` → 4 passed)
- Sugestões da rodada 1 não aplicadas; a instabilidade de `navegacao-sem-recarregar.spec.ts:39` (gestão) não é do item

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 22/12/2026, estado 4ad81fe1a41393483638987eb96ff57aa0440f07

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PortalHomePage.test.tsx` CA1 (dentro do `vitest related`); referência `portal-aluno-1440-claro` |
| CA2 | PASSOU | `PortalHomePage.test.tsx` CA2 (hoje, amanhã, data, com relógio fixo) |
| CA3 | PASSOU | `PortalHomePage.test.tsx` "CA3, CA6" e "CA3" |
| CA4 | PASSOU | `PortalHomePage.test.tsx` CA4; e2e `portal-inicio` |
| CA5 | PASSOU | `PortalHomePage.test.tsx` CA5; `PortalHomeIT` 7/7 (`charges.payer` falso) |
| CA6 | PASSOU | `PortalHomeIT` 7/7 (título sem horário, `teacherName`); `PortalHomePage.test.tsx` "CA3, CA6" |
| CA7 | PASSOU | `PortalHomePage.test.tsx` CA7; referências `portal-inicio-em-dia-1440-escuro` (mesma linha e altura) e visual 20/20 |
| CA8 | PASSOU | `PortalHomePage.test.tsx` "CA8, CA9"; e2e `portal-inicio` (um bloco por filho) |
| CA9 | PASSOU | `PortalHomePage.test.tsx` "CA8, CA9" e "CA9, CA10" |
| CA10 | PASSOU | `PortalHomePage.test.tsx` CA10 e CA15; e2e `portal-inicio` a 360 px, dois temas, axe; `PortalHomeIT` 404 de outra conta e organização |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 226/226 (inclui `OpenApiContractTest` e `ContractRoutesTest`)
- `verify -Dit.test=PortalHomeIT` → 7/7
- `npm run lint`, `typecheck`, `build` → verdes; `test:estrutura` → 969/969
- `npx vitest related` (arquivos de `features/portal` alterados, mais `Card.test`, `buttonHover.test`, `portal-home.msw.test`) → 105 arquivos, 1745/1745
- `npm run e2e:full -- portal-inicio portal-avisos navegacao-sem-recarregar portal-carteirinha` → 21 passaram, 2 falharam (`portal-carteirinha.spec.ts:42` claro; `navegacao-sem-recarregar.spec.ts:39`)
- `npm run e2e:full` dos demais specs com login de portal (13 specs) → 78/78
- `npm run test:visual:docker -- -g "portal-aluno|portal-menu-avatar|portal-confirmar-modalidade|portal-inicio" --workers=2` → 20/20 passaram (os quatro casos por tela: 390 e 1440, claro e escuro)
- Padrão de rotas e telas: segue (`test:estrutura` verde; e2e do Início dentro da moldura verde)

Achados:
- obrigatório, código, `frontend/e2e/portal-carteirinha.spec.ts:45` — esperado: o spec passa sempre; observado: com um bloco por filho há dois links "Ver Carteirinha" e o `click` falha com "strict mode violation: resolved to 2 elements" (tema claro; o escuro passou porque o segundo bloco ainda não tinha carregado); evidência: 1 falha na execução de 4 specs; o arquivo sozinho passou 3 de 3, ou seja, é uma corrida criada pelo item e pode reprovar o CI; corrigir: clicar no link dentro da região de um filho (`page.getByRole("region", { name: "Aluno Menor Fictício" }).getByRole("link", { name: "Ver Carteirinha" })`), sem `.first()` solto.
- obrigatório, código, `frontend/src/i18n/pt-BR.json` (`portalHome.family.totalTitle`) — esperado: "Em Aberto na Família" (regra M1 de `docs/design/textos.md`, RNF-55: título de cartão leva inicial maiúscula, como "Sua Próxima Aula" e "Ver Financeiro da Família" no mesmo cartão); observado: "Em aberto na família"; evidência: referência `portal-inicio-responsavel-390-escuro`; corrigir: o texto, os testes que o citam (`PortalHomePage.test.tsx`, `e2e/portal-inicio.spec.ts`) e regerar só as referências `portal-inicio-responsavel`. O CA9 cita o mesmo cartão; só muda a caixa das letras.
- sugestão, código, `PortalShell.test.tsx` (CA13) — a espera por `heading` de nível 1 não aguarda mais a leitura do Início (o `PageHeader` aparece antes dos dados), então o comentário "deixa a leitura terminar" deixou de valer; esperar um conteúdo que venha da API.
- sugestão, código, `PortalBelts.tsx` e `PortalChargeCard.tsx` — título pequeno ao lado de "AVISOS" grande e em caixa alta (já era assim antes, mas lado a lado fica desalinhado); usar o mesmo `titleClassName`.
- sugestão, código, `pt-BR.json` (`portalHome.lessons.empty`) — texto de estado vazio sem ponto final (regra M2).

Instáveis:
- `e2e/navegacao-sem-recarregar.spec.ts:39` "gestão no desktop: menu, voltar e avançar sem recarregar" — estourou 60 s com "element was detached from the DOM" em 2 de 7 execuções locais (1 na rodada de 4 specs, 1 em 3 repetições do arquivo; 3 de 3 passaram com `-g`). O trecho é da gestão, que o item não toca; não medido na `dev`.

### Rodada 2 — OK — 22/12/2026, estado 02bb94b6cadaac405d99e14d670b88101120ccf6

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PortalHomePage.test.tsx` (dentro do `vitest related`); visual 20/20 |
| CA2 | PASSOU | `PortalHomePage.test.tsx` CA2, com relógio fixo |
| CA3 | PASSOU | `PortalHomePage.test.tsx` "CA3, CA6" e "CA3" |
| CA4 | PASSOU | `PortalHomePage.test.tsx` CA4; e2e `portal-inicio` |
| CA5 | PASSOU | `PortalHomePage.test.tsx` CA5; `PortalHomeIT` 7/7 |
| CA6 | PASSOU | `PortalHomeIT` 7/7; `PortalHomePage.test.tsx` "CA3, CA6" |
| CA7 | PASSOU | `PortalHomePage.test.tsx` CA7; referência `portal-inicio-em-dia-1440-claro` (mesma linha e altura) |
| CA8 | PASSOU | `PortalHomePage.test.tsx` "CA8, CA9"; e2e `portal-inicio` e `portal-carteirinha` (ligação dentro do bloco do filho) |
| CA9 | PASSOU | `PortalHomePage.test.tsx` "CA8, CA9" e "CA9, CA10" com o título "Em Aberto na Família"; referências `portal-inicio-responsavel` |
| CA10 | PASSOU | `PortalHomePage.test.tsx` CA10; e2e `portal-inicio` a 360 px, dois temas, axe; `PortalHomeIT` 404 de outra conta e organização |

Achados obrigatórios da rodada 1: os dois corrigidos (o spec da carteirinha clica dentro da região do filho; "Em Aberto na Família" no i18n, nos testes e nas 4 referências).

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 226/226
- `verify -Dit.test=PortalHomeIT` → 7/7
- `npm run lint`, `typecheck`, `build` → verdes; `test:estrutura` → 969/969
- `npx vitest related` (mesmos arquivos da rodada 1) → 105 arquivos, 1745/1745 (692 s). A 1ª tentativa saiu com 124 por um limite de 600 s posto pela própria verificação, abaixo dos 20 min da regra; repetida uma vez com 1200 s
- `npm run e2e:full -- portal-inicio portal-avisos navegacao-sem-recarregar portal-carteirinha` → 23/23
- `npm run test:visual:docker -- -g "portal-aluno|portal-menu-avatar|portal-confirmar-modalidade|portal-inicio" --workers=2` → 20/20 passaram (`portal-aluno`, `portal-menu-avatar`, `portal-confirmar-modalidade`, `portal-inicio-em-dia`, `portal-inicio-responsavel`; cada um em 390 e 1440, claro e escuro)
- Padrão de rotas e telas: segue (`test:estrutura` verde; e2e do Início dentro da moldura verde)

Achados:
- nenhum obrigatório
- as 4 sugestões da rodada 1 seguem valendo
- sugestão, código, `PortalHome.java` (`lessons`) — `left join age_range r` sem filtro de `organization_id` (a RLS cobre); acrescentar `r.organization_id = tc.organization_id`

Instáveis: nenhum nesta rodada (`navegacao-sem-recarregar.spec.ts:39` passou).

## Entrega

O Início do aluno e do responsável vira uma tela de cartões do modelo: cartão de cobrança, próximas aulas, faixas, avisos e, para o responsável, o bloco "Em Aberto na Família" com um bloco por filho. A faixa de família (`PortalFamilyStrip`) sai. Back-end (`PortalHome.java`) e contrato (`docs/openapi.yaml`) passam a entregar o que os cartões pedem; MSW espelha o contrato.

Verificação: rodada 2 `OK` (estado `02bb94b6`). Regressão local rodada na verificação; a base `origin/dev` não avançou desde então. Visual das telas do item 20/20 sem `--update-snapshots`; e2e `portal-inicio`, `portal-avisos`, `navegacao-sem-recarregar` e `portal-carteirinha` 23/23.

Decisões: "Em Aberto na Família" como título do bloco do responsável (registrado na verificação). Sugestão aberta da rodada 2, não aplicada: filtrar `organization_id` no `left join age_range` de `PortalHome.java` (a RLS já cobre).

Limitações: nenhuma pendente nas telas do item.
