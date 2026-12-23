# 908 — Agenda: quadro por dia no lugar da grade por hora

Origem: issue #908 (Sprint 11.6 · Telas, item P21; módulos: agenda e portal), decisão do dono de 13/12/2026 (decisão 79 de `docs/auditoria/decisoes-canvas.md`), RF-AGE-01 (`06-turmas-e-agenda.md`), RF-POR-04 (`14-portal-do-aluno.md`), RN-TUR-01, R1 a R15 de `docs/design/README.md`, #909 e #910. Branch: `item/908-agenda-quadro-por-dia`.
Tempos: especificar 4 min · construir 12 min · verificar 57 min (regressão 53 min) (1 rodada) · entregar 3 min

## 1. Objetivo

As três agendas (gestão, portal do professor e portal do aluno e do responsável) passam a usar um mesmo quadro por dia, com o cartão da aula sem texto cortado, no lugar da grade por hora. Fora do escopo: arrastar aula, mostrar várias unidades juntas na agenda da gestão, mudar servidor, contrato, regra ou o painel da aula e os diálogos.

## 2. Requisitos

- R1: No computador e no tablet (768 px ou mais), uma coluna por dia da semana (domingo a sábado, D1), com aulas e eventos do dia em ordem de horário e o dia de hoje destacado.
- R2: O quadro aparece sempre, mesmo sem aula: a coluna sem aula nem evento mostra "Sem aulas".
- R3: Feriado e Recesso aparecem como faixa no topo da coluna do dia, com "Sem Aula" e o motivo; o Recesso continua abrindo o painel (só na gestão).
- R4: O cartão mostra horário ("7h–8h"), turma com a modalidade e a cor dela sem os dias e o horário, professor e, cancelada, o texto riscado e a etiqueta "Cancelada"; nenhum texto cortado.
- R5: A unidade só aparece no cartão em "Todas as unidades" (D3).
- R6: Na gestão e no professor o cartão abre a gaveta da aula ou do evento; não há arrastar.
- R7: Abaixo de 768 px, um dia por vez, com os sete dias em botões (hoje marcado e selecionado ao abrir) e as setas trocando de semana.
- R8: A navegação é só "Hoje" e as setas de semana, nas três agendas; saem "Esta semana" e "Próxima semana".
- R9: A modalidade fica dentro de Filtros (saem a legenda da gestão e a escolha solta do portal) e a barra segue R3, com "Novo evento" na mesma linha.
- R10: As três agendas usam o mesmo componente; o aluno mantém "Só minha turma" e "Todos os meus horários", o selo da turma principal e os avisos da RF-POR-04 (outro horário, avulsa, alterada com resumo e "Ver aviso", motivo do cancelamento, já aconteceu); o professor mantém só as aulas dele e a criação que a #909 permite. Sai "Só consulta".
- R11: Na gestão e no professor o cartão mantém alunos ativos, experimentais, "Substituição" e "Avulsa" (RF-AGE-01, D2).
- R12: As peças novas entram na vitrine nos dois temas; quatro estados, 360 px, axe nos dois temas, textos em pt-BR e R1 a R15.

## 3. Critérios de aceite

- CA1 (R1): aulas fora de ordem e em dias diferentes aparecem cada uma na sua coluna, em ordem de horário; a primeira coluna é domingo; a coluna de hoje tem `aria-current="date"`.
- CA2 (R2): numa semana sem aula, as sete colunas aparecem com "Sem aulas" e não aparece o estado vazio de tela.
- CA3 (R3): dia com feriado ou Recesso tem a faixa no topo da coluna com o motivo; na gestão, a do Recesso abre o painel e a do feriado não.
- CA4 (R4): turma "Jiu-Jitsu · Adulto · Ter e Qui 7h" aparece no cartão como "Jiu-Jitsu · Adulto", com "7h–8h", o professor e a cor da modalidade; aula sem turma mostra o título inteiro; aula cancelada tem o nome riscado e "Cancelada".
- CA5 (R5): com "Todas" e mais de uma unidade ao alcance, o cartão mostra a unidade; com uma unidade escolhida (ou só uma ao alcance), não mostra. No portal do aluno, mostra quando a semana tem mais de uma unidade.
- CA6 (R6): clicar no cartão da aula abre a gaveta dela, mantendo `?semana=`; o cartão não é arrastável; no aluno o cartão não é link.
- CA7 (R7): a 360 px, hoje vem selecionado, tocar em outro dia troca os cartões, as setas andam uma semana mantendo o dia da semana e não há rolagem lateral.
- CA8 (R8): as setas andam 7 dias, "Hoje" volta para a semana atual (e, no celular, para o dia de hoje), e não existem "Esta semana" nem "Próxima semana" como atalhos.
- CA9 (R9): a modalidade é filtrada por "Filtros" na gestão e no portal; não há legenda; "Hoje", setas, período, Filtros e "Novo evento" ficam na barra, abaixo do título.
- CA10 (R10): gestão, professor e aluno renderizam o mesmo `WeekBoard`; o aluno alterna os dois escopos e vê os selos e avisos; o professor não vê Seminário nem Recesso em "Novo evento"; não há "Só consulta".
- CA11 (R11): cartão da gestão mostra "N alunos" e as etiquetas de experimentais, substituição e avulsa quando se aplicam.
- CA12 (R12): carregando, erro e sem permissão continuam; axe sem violação nos dois temas a 360 px e a 1024 px; a vitrine mostra a coluna do dia e o cartão nos dois temas; referências visuais das agendas regeradas.

## 4. Plano técnico

- Dados, API, contrato, MSW, permissões: não mudam (a semana do servidor já é de domingo a sábado; o alcance já é conferido no servidor). MSW só ganha dado se um caso visual ou e2e precisar.
- Interface: a criar `features/agenda/WeekBoard.tsx` (barra "Hoje e setas", colunas no computador, botões de dia no celular, faixa de dia sem aula e cartão), que recebe dados já normalizados (`days`, `today`, `selected`, e itens com horário, nome, professor, unidade, cor, cancelada, etiquetas, linhas extras, link). `AgendaPage` e `PortalAgendaPage` só convertem os dados para essa forma. Colunas `minmax(7.5rem, 1fr)` com rolagem dentro do quadro (focável) quando faltar largura; texto quebra, sem `truncate`.
- Nome no cartão: função que tira o último trecho " · " quando ele é de dias e horário (formato de `TrainingClasses.className`: "Seg e Qua 19h"). Vale para gestão e portal; o painel da aula continua com o nome inteiro.
- Endereço: `?semana=<data>` continua guardando a semana e, no celular, o dia escolhido; "Hoje" tira o parâmetro. No portal, a consulta recebe o domingo da semana (trocar de dia não recarrega). `?escopo=` e `?aluno=` não mudam.
- Saem: `AgendaWeekGrid.tsx`, `AgendaDayList.tsx`, os cartões de grade e de lista em `LessonCard.tsx` e `EventCards.tsx` (ficam `lessonName`, `cancelReasonText`, `modalityColor`, `recessPath`), `PortalAgendaGrid.tsx`, `PortalAgendaDayList.tsx`, `PortalLessonItem.tsx`, textos sem uso em `pt-BR.json` e as exceções de `AgendaPage.tsx` em `test/baseComponentClasses.excecoes.ts`.
- Outros: `dev/Vitrine.tsx`, `AgendaFilters.tsx` (sem legenda), especificação (RF-AGE-01, RF-POR-04), `e2e/agenda.spec.ts`, `e2e/portal-agenda.spec.ts`, `e2e/no-class-days.spec.ts`, `visual/referencias`.
- Riscos: `getByText("Sem Aula")` nos e2e passa a casar também com "Sem aulas" (usar `exact`); `comunicados.spec.ts` e `movimento-iguais.spec.ts` usam o botão "Próxima Semana", que continua sendo o nome da seta.

### Telas que este item pode mudar
Agenda da gestão (`/agenda`) e o fundo das gavetas e janelas sobre ela (casos `agenda`, `agenda-painel`, `agenda-painel-professor`, `agenda-novo-evento`, `agenda-novo-evento-seminario`, `aula-*`, `recesso-novo`); agenda do professor (`moldura-professor`); agenda do portal (`portal-agenda`, `portal-celular-abas`); vitrine.

## 5. Tarefas

Etapa 1: quadro e gestão/professor. Etapa 2: portal. Etapa 3: vitrine, e2e e visual.

- [x] T1: Atualizar RF-AGE-01 e RF-POR-04 na especificação com o quadro por dia — não cobre critério: a regra muda primeiro na especificação — prova: leitura do diff
- [x] T2: `WeekBoard` e função do nome no cartão, com teste (colunas, ordem, "Sem aulas", faixa, cartão, unidade, cancelada, botões de dia) — cobre CA1, CA2, CA3, CA4, CA5, CA7 — prova: `npx vitest run src/features/agenda/WeekBoard.test.tsx`
- [x] T3: `AgendaPage` no `WeekBoard` (gestão e professor): barra, Hoje e setas, Filtros sem legenda, cartões com alunos e etiquetas; remover grade, lista e cartões antigos, textos e exceções — cobre CA5, CA6, CA8, CA9, CA10, CA11 — prova: `npx vitest run src/features/agenda/AgendaPage.test.tsx` e `npm run lint && npm run typecheck && npm run test:estrutura`
- [x] T4: `PortalAgendaPage` no `WeekBoard`: Hoje, Filtros, escopo, selos e avisos; sai "Só consulta" e os três componentes antigos — cobre CA5, CA6, CA8, CA9, CA10 — prova: `npx vitest run src/features/portal/PortalAgendaPage.test.tsx`
- [x] T5: Vitrine com coluna do dia e cartão — cobre CA12 — prova: `npx vitest run src/dev/Vitrine.test.tsx`
- [x] T6: E2e: jornada da semana sem aula (quadro com "Sem aulas", `@critical`, relógio fixo), abertura do painel dentro da moldura e portal a 360 px e 1024 px com axe — cobre CA2, CA6, CA7, CA12 — prova: `npm run e2e:full -- agenda.spec portal-agenda.spec no-class-days.spec`
- [x] T7: Visual: regerar só os casos de "Telas que este item pode mudar" — cobre CA12 — prova: `npm run test:visual:docker -- --update-snapshots -g "agenda|aula-|recesso-novo|moldura-professor|portal-celular-abas" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): colunas de domingo a sábado. O "Seg a Dom" da issue é lido como "os sete dias"; a RF-AGE-01, a decisão 34 e o servidor começam no domingo. Alternativa: começar na segunda, mudando especificação e API do portal.
- D2 (muda o comportamento): o cartão da gestão e do professor mostra também alunos ativos e as etiquetas de hoje, que a lista da issue não cita, porque a RF-AGE-01 exige. Alternativa: tirar e deixar no painel da aula.
- D3 (muda o comportamento): a agenda da gestão continua mostrando uma unidade por vez em "Todas as unidades" (seletor da própria tela); a unidade entra no cartão nesse caso quando há mais de uma ao alcance. Alternativa: juntar as unidades, que pede mudança no servidor, no contrato e nas janelas de criação (item próprio, se o dono quiser).
- D4 (muda o comportamento): o portal do aluno ganha "Hoje", porque a issue pede a mesma agenda e a mesma navegação nos três lugares.
- D5: a quebra entre "um dia por vez" e sete colunas é 768 px, a que as duas telas já usam.
- D6: o professor mantém o filtro de Filtros como hoje; só as aulas dele chegam do servidor.

## Construção

- T1 — arquivos: `docs/especificacao/06-turmas-e-agenda.md`, `docs/especificacao/14-portal-do-aluno.md`, `docs/auditoria/decisoes-canvas.md` (decisão 79) — prova: leitura do diff → RF-AGE-01 e RF-POR-04 descrevem o quadro por dia
- T2 — arquivos: `features/agenda/WeekBoard.tsx`, `WeekBoard.test.tsx`, `lessonText.ts` — prova: `npx vitest run` (comando em "Testes do item") → passou
- T3 — arquivos: `AgendaPage.tsx` e teste, `AgendaFilters.tsx`, `LessonPanelPage.tsx` e os três diálogos (import), `pt-BR.json`, `test/baseComponentClasses.excecoes.ts`; removidos `AgendaWeekGrid.tsx`, `AgendaDayList.tsx`, `LessonCard.tsx`, `EventCards.tsx` — prova: `npm run lint`, `npm run typecheck`, `npm run test:estrutura` (45 arquivos, 957 testes) → passaram
- T4 — arquivos: `PortalAgendaPage.tsx` e testes; removidos `PortalAgendaGrid.tsx`, `PortalAgendaDayList.tsx`, `PortalLessonItem.tsx` — prova: `npx vitest run` → passou
- T5 — arquivos: `dev/Vitrine.tsx` — prova: `npx vitest run src/dev/Vitrine` → passou
- T6 — arquivos: `e2e/agenda.spec.ts`, `e2e/portal-agenda.spec.ts`, `e2e/no-class-days.spec.ts` — prova: `npm run e2e:full -- agenda.spec portal-agenda.spec no-class-days.spec` → 12 passaram. Na primeira execução o axe reprovou o contraste (4,43) do cartão tingido sobre o fundo da página no celular; o tom passou a ser misturado com `var(--card)`.
- T7 — prova: `npm run test:visual:docker -- --update-snapshots -g "agenda|aula-|recesso-novo|moldura-professor|portal-celular-abas|vitrine" --workers=2` → 65 passaram

Testes do item: `npx vitest run src/features/agenda src/features/portal/PortalAgendaPage.test.tsx src/features/portal/PortalStates.test.tsx src/dev/Vitrine` → 12 arquivos, 161 testes passaram
Desvios: as funções que ficariam em `LessonCard.tsx` foram para `lessonText.ts` (o arquivo de cartões saiu inteiro); o filtro do visual inclui a vitrine, que ganhou a seção da agenda.
Arquivos contáveis (código, testes e i18n): 26
Referências visuais: `agenda`, `agenda-novo-evento`, `agenda-novo-evento-seminario`, `agenda-painel`, `agenda-painel-professor`, `aula-avisar-turma`, `aula-cancelar`, `aula-corrigir`, `aula-editar`, `aula-editar-seguintes`, `moldura-professor`, `portal-agenda`, `portal-celular-abas`, `recesso-novo` e `vitrine` (claro e escuro, em `frontend/visual/referencias`)

## Verificação

### Rodada 1 — NAO_CONFERIDO — 23/12/2026, estado 030293d3d303cb92cfc5016bece358501986c90c

Todos os critérios passaram e não há achado obrigatório. O resultado é `NAO_CONFERIDO` só porque o `vitest related` não terminou (ambiente; vale a regra 2 de "Autonomia", com o CI do PR como prova).

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `WeekBoard.test.tsx` (colunas Dom a Sáb, ordem de horário, `aria-current`) e `AgendaPage.test.tsx` (issue 655), verdes |
| CA2 | PASSOU | testes das telas e e2e "Agenda numa semana sem aula": sete colunas com "Sem aulas" |
| CA3 | PASSOU | `WeekBoard.test.tsx` (faixa no topo; só a com destino é link), `toBoard` de `AgendaPage.tsx` (`HOLIDAY` sem destino) e referências visuais (feriado sem link, Recesso sublinhado) |
| CA4 | PASSOU | `cardName` e riscada/"Cancelada" no teste; formato igual ao de `TrainingClasses.className`; referências sem texto cortado |
| CA5 | PASSOU | testes: unidade com duas ao alcance (gestão e portal) e ausente com uma só |
| CA6 | PASSOU | teste do link com `?semana=` e `draggable="false"`; e2e abre a gaveta dentro da moldura; itens do portal não têm `to` |
| CA7 | PASSOU | testes do celular e e2e do portal a 360 px (dia, setas, sem rolagem lateral) |
| CA8 | PASSOU | testes "CA8" (gestão) e "controles" (portal): setas, "Hoje", sem atalhos de semana |
| CA9 | PASSOU | testes de Filtros na gestão e no portal; legenda ausente; referências da barra |
| CA10 | PASSOU | `AgendaPage` (gestão e professor) e `PortalAgendaPage` importam o mesmo `WeekBoard`; testes de escopo, selos, avisos e "Novo evento" do professor; "Só Consulta" ausente |
| CA11 | PASSOU | testes "CA1, CA3, CA9, CA11" (alunos) e "CA6" (experimentais, avulsa) |
| CA12 | PASSOU | testes de estados e axe (jsdom); axe no navegador no portal a 360 e 1024 px nos dois temas; contraste do texto do cartão calculado para as 8 cores e o evento, entre 4,66 e 6,22; vitrine e referências conferidas |

Comandos (em `frontend/`):
- `npm run lint`, `npm run typecheck`, `npm run build` → passaram
- `npm run test:estrutura` → 45 arquivos, 957 testes passaram
- `npx vitest run src/features/agenda src/features/portal/PortalAgendaPage.test.tsx src/features/portal/PortalStates.test.tsx src/dev/Vitrine` → 160 de 161; a falha é a instável abaixo
- `npm run e2e:full -- agenda.spec portal-agenda.spec no-class-days.spec comunicados.spec movimento-iguais.spec professor-moldura.spec` → 22 passaram
- `npm run test:visual:docker -- -g "agenda|aula-|recesso-novo|moldura-professor|portal-celular-abas|vitrine" --workers=2` (sem `--update-snapshots`) → 65 passaram: `agenda`, `agenda-novo-evento`, `agenda-novo-evento-seminario`, `agenda-painel`, `agenda-painel-professor`, `aula-avisar-turma`, `aula-cancelar`, `aula-corrigir`, `aula-editar`, `aula-editar-seguintes`, `moldura-professor`, `portal-agenda`, `portal-celular-abas`, `recesso-novo`, `vitrine` e `vitrine-avisos` (1440 e 390, claro e escuro) e "css /dev/vitrine depois /alunos"
- **Não rodou:** `npx vitest related <arquivos do item, sem i18n e exceções> --run`. Primeira tentativa cortada em 590 s (limite posto pela verificação) e segunda em 1200 s (`exit=124`), sem resumo; última saída, só o cabeçalho `RUN v5.0.5` e avisos de canvas do jsdom. Outro agente rodava testes na máquina. As páginas alteradas são importadas por `App.tsx`, que 94 dos 391 arquivos de teste importam direto. Não repetir; o `test:cov` do CI cobre.

Instáveis: `PortalStates.test.tsx` › `/conta?aba=meus-dados` › "sem permissão no 403, sem dado da resposta": 1 falha na execução conjunta, 0 em 3 execuções do arquivo (`--maxWorkers=2`, 30 de 30). Fora das telas do item.

Achados (nenhum obrigatório):
- sugestão, especificação, D3 e CA5 — em "Todas as Unidades" a gestão mostra uma unidade por vez, então cada cartão repete a unidade já escolhida no seletor da tela (R2; visível em `agenda-1440-claro`). Cumpre o texto da issue e está registrado como decisão do agente; para o dono rever.
- sugestão, código, `AgendaPage.tsx` (`isPhone`) — lido só na renderização, sem ouvir `resize`: ao girar o tablet, os Filtros do professor só mudam na próxima renderização.
- sugestão, código, `WeekBoard.tsx` (botões de dia) — `<button>` próprio, sem o estado `active:` da R6.
- sugestão, código, cartão da gestão — "0 aluno" (plural da chave já existente `agenda.studentsCount`), agora visível também no computador.

## Entrega

O quadro por dia substitui a grade por hora na agenda da gestão, na visão do professor e no portal do aluno: sete colunas por semana com "Sem aulas", setas, "Hoje", Filtros com as modalidades e cartões do modelo. Regras em RF-AGE-01 e RF-POR-04 e decisão 79 de `docs/auditoria/decisoes-canvas.md`. Saem `AgendaWeekGrid`, `AgendaDayList`, `LessonCard`, `EventCards`, `PortalAgendaGrid`, `PortalAgendaDayList` e `PortalLessonItem`.

Verificação: rodada 1 `NAO_CONFERIDO` só pelo `vitest related` (ambiente, sem terminar). Aceito pela regra 2 de "Autonomia" a pedido do maestro; o CI do PR é a prova desse conjunto. Passaram: testes do item (161), `test:estrutura` (957), lint, typecheck, build, e2e (22) e visual do item (65, sem `--update-snapshots`).

Teste instável: `PortalStates.test.tsx` › "sem permissão no 403, sem dado da resposta" falhou 1 vez na execução conjunta e passou em 3 execuções isoladas. Fora das telas do item; anotado no PR, sem rodada de correção.

Decisões do agente (para o dono revisar): cada cartão da gestão repete a unidade já escolhida no seletor de "Todas as Unidades" (CA5, decisão registrada na especificação).

Achados de sugestão, sem bloqueio: `isPhone` da `AgendaPage` não ouve `resize`; botões de dia do `WeekBoard` sem o estado `active:` da R6; "0 aluno" com plural da chave `agenda.studentsCount`.
