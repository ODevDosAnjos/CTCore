# Design do ctcore

O padrão do sistema vale mais que o canvas (RNF-60, decisão 39 de `docs/auditoria/decisoes-canvas.md`). A referência viva é a **vitrine** `frontend/src/dev/Vitrine.tsx` (rota `/dev/vitrine`, só em desenvolvimento), que mostra cada componente base com suas variantes nos dois temas, mais este documento. O canvas de Design (especificação 1.2) foi o ponto de partida e fica em `docs/design/canvas/` **só como histórico**: não se compara tela com ele.

- Tela nova nasce de um **modelo de tela** (#788, #650) e segue a vitrine; peça ou variante nova entra na vitrine antes de ser usada.
- Componente base não recebe classe de cor nem de espaçamento de quem o usa: variação vira variante do componente. `frontend/src/test/baseComponentClasses.test.ts` reprova o que fugir.
- `canvas/`: o código de cada tela do canvas (`Tela.dc.html`), mais `indice.json` (arquivo, título, página, largura e altura de cada tela) e `ver.html` (abre uma tela no navegador). Histórico.
- `prints/`: prints gerados das telas. Não vão para o Git.

As telas do canvas não são código para copiar. Usam estilo escrito no próprio elemento e dados fictícios da "Academia Leão". O código do sistema usa os tokens e componentes listados abaixo.

## Como ver uma tela

De dentro de `frontend/` (primeira vez: `npx playwright install chromium`):

```bash
node scripts/canvas-shot.mjs Alunos AlunoDetalhes   # gera docs/design/prints/Alunos.png e AlunoDetalhes.png
node scripts/canvas-shot.mjs                         # gera todas
```

Ou, sem gerar arquivo: `python3 -m http.server 8765 --directory docs/design/canvas` e abrir `http://localhost:8765/ver.html?f=Alunos.dc.html`.

Quando uma issue cita `Tela.dc.html` em "Telas no canvas", o arquivo é `docs/design/canvas/Tela.dc.html`.

## Tokens

Ficam como variáveis no `frontend/src/index.css` (`:root` e `.dark`), com os nomes do shadcn/ui. Nenhum componente usa cor solta: só as variáveis.

| Uso | Claro | Escuro |
| --- | --- | --- |
| Fundo da página | `#F4F2ED` | `#141416` |
| Cartão, campo, janela | `#FFFFFF` | `#1D1D21` |
| Fundo suave (cabeçalho de tabela, rodapé de janela) | `#FAF8F4` | `#19191C` |
| Texto | `#1B1B1F` | `#ECE9E2` |
| Texto secundário | `#6B675F` | `#A8A398` |
| Texto apagado | `#8C877D` | `#8F8A80` |
| Borda | `#E3DFD6` | `#34343A` |
| Divisória interna | `#EEEAE2` | `#2A2A2F` |
| Borda de campo e botão secundário | `#D9D4C9` | `#45454C` |
| Destaque (marca do ctcore, ação de venda) | `#C8462C` | `#C8462C` |
| Texto de link e destaque | `#B23C24` | `#F08A70` |
| Botão principal | fundo `#1B1B1F`, texto `#FFFFFF` | fundo `#ECE9E2`, texto `#1D1D21` |
| Menu lateral | fundo `#17171A`, texto `#D8D4CB`, item ativo `#2B2B30` | igual |
| Barra de rolagem (`--scrollbar-thumb`) | `#B8B2A5` | `#55555C` |
| Barra de rolagem do menu (`--sidebar-scrollbar`) | `#4A4A52` | igual |

Cores de situação (fundo / texto), usadas em etiquetas e avisos:

| Tom | Claro | Escuro | Exemplos |
| --- | --- | --- | --- |
| `ok` | `#E2EFE5` / `#1D5E34` | `#1E3626` / `#8FD3A3` | Ativo, Paga, Em dia, Confirmada |
| `warn` | `#FAEBC8` / `#7A4E00` | `#3D3018` / `#F0C674` | Vence hoje, Encerramento solicitado, Termo pendente |
| `danger` | `#F8DED8` / `#9C2516` | `#45231D` / `#F4A08F` | Em atraso, Bloqueada, E-mail com problema |
| `info` | `#E1E8F4` / `#23427A` | `#1E2A40` / `#A9C1EA` | Em conferência, Agendado, Bolsista, Substituição |
| `neutral` | `#ECE9E2` / `#4A4740` | `#2C2C31` / `#CFCAC0` | Pendente, Inativo, Encerrada, Cancelada |
| `acc` | `#FBE7E1` / `#9C2F18` | `#43241C` / `#F2A48F` | Aniversário hoje, destaque de venda |

O mapa completo de situação para tom fica num só lugar no código (`frontend/src/components/ui/status-tone.ts`), nunca repetido em cada tela.

**Tipografia.** Títulos (h1 das páginas, títulos de janelas, números grandes): **Barlow Condensed** 600, caixa alta, `letter-spacing: 0.02em`. Página 38 px, janela 28 px (com `size`; sem `size`, 20 px), número de destaque 34 px. Texto: **IBM Plex Sans** 400/500/600, base 14 px, secundário 13 px, legendas 12 px. As fontes entram pelo pacote npm (`@fontsource`), não por link externo, para funcionar no app instalável e sem internet.

**Forma.** Cantos: cartão 12 px, campo e botão 8 px, janela 16 px, etiqueta 999 px. Altura: campo e botão 40 px, botão pequeno 32 px, botão grande 48 px, etiqueta 22 px. Sombra só em janela, gaveta e menu suspenso. Barra de rolagem: fina, sem setas, nos tokens acima, visível só com o ponteiro sobre o elemento que rola (`scrollbar-width: thin` e `scrollbar-color` em `index.css`); onde não há o que rolar não há barra. Espaçamento da página: 28 px no topo e 32 px nas laterais; 16 px no celular. Ícones: `lucide-react`, traço 2, 16 a 20 px.

## Componentes

Cada peça do canvas tem um componente em `frontend/src/components`. Tela nova usa estes componentes; estilo solto (classe de cor ou tamanho fora dos tokens) só dentro deles.

| No canvas | Componente | Observação |
| --- | --- | --- |
| Botão | `Button` | `primary`, `secondary`, `ghost`, `ghostMuted` (ghost com texto apagado: o "Voltar" do portal no celular), `danger`, `dangerSolid`, `accent`; tamanhos `sm`, `md`, `lg`; com ícone |
| Etiqueta de situação | `StatusBadge` | recebe a situação e escolhe o tom pelo mapa |
| Selo (Bolsista, Novo, Termo pendente) | `Badge` | tom explícito |
| Cartão e seção com título | `Card`, `Section` | `padding`: `default`, `compact` (cartão de grade) ou `none` (o conteúdo encosta na borda); margem e disposição do conteúdo ficam no pai ou num contêiner de dentro |
| Número de destaque | `Stat` | rótulo, valor, nota com tom |
| Campo com rótulo, dica e erro | `Field` + `Input`, `Select`, `Textarea` | contador de caracteres no `Textarea`; `Input` aceita `suffix` (unidade), `action` (controle clicável dentro do campo, ex.: "Mostrar") e `muted` (só de leitura, fundo apagado); `Textarea` aceita `embedded` (sem borda nem canto, dentro de um quadro) |
| Caixa, opção e chave | `Checkbox`, `RadioCard`, `Switch` | `RadioCard` é a opção em cartão das janelas; `Switch` aceita `description` |
| Valor, percentual e número | `MoneyField`, `PercentField`, `NumberField` | só dígitos (digitar, colar e apagar); o limite vem do contexto (`max`, `min`) e o que passaria dele não entra; `MoneyField` mostra "R$ 0,00" no vazio; `PercentField` é inteiro de 1 a 100 com "%" no campo; `NumberField` aceita `suffix` ("dias", "alunos"); erro ("Até R$ x", "De 1 a 30") só depois de sair do campo. Limites iguais aos do servidor em `frontend/src/lib/limits.ts` |
| Grau de uma pessoa | `DegreeCounter` | "−" e "+" com o valor ao centro, de "Nenhum" ao grau máximo do nível; trocar o nível limita o grau; botões desabilitados nos extremos |
| Erro de campo só depois de usar | `useFormErrors` | `error(nome)` só mostra para o campo que perdeu o foco (`touch`) ou depois de `touchAll()` (que leva o foco e a rolagem ao primeiro erro, com `revealError`); o erro some quando o valor fica válido; campo opcional ou que depende de outra escolha não acusa antes de ser usado (RNF-50) |
| Data | `DateField` | sobre o campo nativo (`date` ou `datetime-local`); o "dd/mm/aaaa" vem do navegador e o ícone acompanha o tema |
| Arquivo | `FileField` | botão "Escolher arquivo" e nome do arquivo (texto do pt-BR.json); o `input` real fica no DOM; `className` soma ao alinhamento (ex.: `justify-center`) |
| Código em 6 caixas | `CodeInput` | um campo real (`one-time-code`, numérico) com 6 caixas desenhadas; colar preenche tudo; usado por `CodeField` |
| Tabela | `DataTable` | cabeçalho suave, linhas de 52 px, valores alinhados à direita |
| Busca e filtro em pílula | `SearchBox`, `PillFilter` | busca de 40 px com lupa; filtro de 36 px "Rótulo Valor ⌄" com lista de uma escolha (`usePopover`), opção "todas" primeiro, `disabled`, destaque quando ativo; em `QueryPage`, a busca vira `SearchBox` só com `searchPlaceholder`; a prop `defaultFilters` (ex.: `{ status: "ACTIVE" }`) vale quando a URL não traz o filtro e o "Todos" da pílula grava `ALL` para não reaplicar o padrão; a opção da pílula aceita `dot` (ponto de cor) |
| Abas e filtros rápidos | `Tabs`, `QuickFilters` | `Tabs` para painéis; `QuickFilters` são as abas em pílula com contagem que filtram a lista (aba que não funciona não aparece, RNF-57) |
| Paginação | `CanvasPagination` | "1–25 de 131", "Por página" (32 px) e botões de ícone; opt-in na `QueryPage` por `canvasPagination` |
| Filtros no celular | `FilterSheet` | a partir de 640 px os filtros ficam na linha; abaixo, botão "Filtros" e folha inferior com campos, "Ver N …" e "Limpar filtros"; `PillFilter` vira campo com seletor dentro da folha |
| Modelo de Lista | `ListPage` | RNF-51: título sozinho em cima; numa linha só, busca à esquerda e "Colunas", "Filtros" (com o filtro rápido e a contagem de cada opção) e a ação principal à direita; etiquetas dos filtros ligados (`FilterChips`) abaixo; totais (`ListSummary`, ou a variante em cartões `TotalsCards`, com barra de composição, ajuda e cartões que funcionam como atalho de filtro marcados por `aria-pressed`) acima da tabela; tabela em cartão (`bg-card` com borda, que contrasta com o fundo nos dois temas), linha inteira clicável, rodapé fixo e barra de seleção; a tela só informa colunas, filtros, filtro rápido (`quick`), ação principal (`primaryAction`), totais (`summary`) e ações da linha; "Filtros" abre para baixo na borda direita do botão, com seções que abrem e fecham e rolagem própria |
| Modelo de Ficha | `RecordPage`, `RecordSection` | issue 893: cabeçalho com uma ação visível e o resto no "⋯" (`RowMenu`), abas (`Tabs`), cartões iguais no Resumo e "Última alteração" no fim; a ficha só informa título, selos, ações, abas e `lastChange` |
| Botão de editar da ficha | `RecordEditButton` | issue 954: a ação visível da ficha ("Editar", nunca "Editar Dados") sai de um componente só, para aluno, professor e as fichas que vierem; a ação destrutiva (Inativar) vai em `destructive` na `RecordPage`, por último no "⋯" e em vermelho |
| Cartão de formulário | `FormCard` | issue 954: todo bloco de um formulário de página (turma, aluno, unidade, professor) fica num cartão com título, igual nas cinco telas; campo solto fora de cartão não existe; janelas não ganham cartão (a janela já é a superfície) |
| Abas da lista | `ListTabs` | issue 954: barra de abas do modelo de Lista; só aparece com duas ou mais abas (com uma só, o título já diz onde a pessoa está) |
| Filtro de escolha múltipla | `FilterMenu` | botão "Filtros" com a contagem de filtros ativos (o filtro padrão da lista não gera etiqueta nem conta, e a opção "Todos" mostra tudo; "Limpar" volta ao padrão); cada filtro aceita vários valores (`?modalityId=a,b`, OU entre os valores, E entre os filtros) e há "Limpar"; abaixo de 640 px o bloco ocupa a tela |
| Período | `PeriodFilter` | atalhos Hoje, Ontem, 7 dias, 15 dias, 30 dias e "Escolher datas" (`from` e `to`, fuso da unidade); recusa fim antes do início; `variant="report"` (issue 163) troca os atalhos por Este mês, Mês passado, 3, 6 e 12 meses e Ano atual (padrão: 6 meses) |
| Gráfico e exportação de relatório | `ReportChart`, `ReportExport`, `period.ts` (`frontend/src/components/report`) | issue 163: barras em CSS e a tabela dos mesmos dados, séries separadas por desenho e legenda, mês em andamento com "*", total das unidades; "Exportar CSV" com confirmação; `period.ts` dá o rótulo do mês e o texto da variação contra o período anterior |
| Ações da linha | `RowMenu` | menu "⋯" quando há mais de uma ação (a destrutiva por último, em vermelho; issue 954: abre numa camada própria, fixa a partir do botão, e não é cortado pela tabela nem pela última linha; fecha ao rolar); nenhuma lista tem botão solto na linha; com uma só, ela fica visível (`always`, em Unidades e Modalidades, mantém o "⋯"); abre por teclado e por toque |
| Rodapé da lista | `ListFooter` | fixo no fim da área central, só com a paginação única (`CanvasPagination`); os totais ficam acima da tabela, nunca no rodapé nem na tabela; a tabela rola por dentro e trocar de página volta ao topo dela |
| Barra de seleção | `SelectionBar` | aparece só com linhas marcadas, com as ações do lote (issue 799) |
| Lista em cartões no celular | `RowCard` | substitui a tabela abaixo de 640 px: `lead` (avatar), `title`, `meta`, `badge` (situação) e `action` ("Ver", sempre no fim, 44 px de toque); a `QueryPage` troca por `cardsBelow="sm"` (só uma das duas existe no DOM; o padrão `"md"` não muda); sem ordenação no celular |
| Janela | `Modal` (`size="sm"` 540 px, `"md"` 600 px ou `"lg"` 760 px, usado em Novo professor; `subtitle` é a linha de apoio sob o título, usada em Ativar duas etapas), `ConfirmDialog` (`confirmLabel` obrigatório, sempre "Sim, <verbo>", sem "Confirmar" genérico; `tone="danger"`: ação principal em `Button danger`; "Não" fantasma; `subtitle`, `cancelLabel`, `confirmDisabled`, `children`; usado em Inativar professor e Revogar uso de imagem) | com `size`: título em caixa alta, corpo que rola e rodapé fixo "Cancelar (fantasma) | ação (cheia)"; sem `size`, o visual anterior. Resumo do que vai acontecer, sempre na tela (`SummaryBox` com `emptyText` quando ainda não há itens); confirmação digitada nas ações graves. A janela de confirmação diz o que vai acontecer antes e fecha com "Não" e "Sim, <verbo>" (R13); janela com campos para preencher segue "Cancelar" e o verbo |
| Painel lateral (legado) | `SidePanel` | 680 px, abas no topo; em desuso desde 28/11/2026 (RNF-59): a ficha com abas é tela com trilha (modelo Ficha) e a consulta rápida é gaveta; nenhuma tela o usa, só a vitrine e os testes |
| Rodapé do formulário | `FormFooter` | barra de "Cancelar" e "Salvar" fixa embaixo da área central, acima das abas do celular; é o rodapé do modelo Formulário (#788). Quando a gravação termina com erro (o `aria-busy` do formulário volta de `true`), leva o foco e a rolagem ao primeiro campo com erro ou, sem erro de campo, a rolagem ao aviso novo; gravação que deu certo não move nada, e a tela não chama nada (issue 1200) |
| Formulário por blocos | `FormPage`, `FormBlock`, `OptionalBlock`, `AddressFields` (`frontend/src/components/forms`) | `FormBlock` só mostra o bloco quando o anterior está válido (e não o esconde de volta); `OptionalBlock` recolhe o opcional atrás de um botão ("Adicionar endereço") e abre aberto quando há dado; `AddressFields` junta CEP, rua, número, complemento, bairro, cidade e UF: ao completar o CEP preenche pelo servidor (`GET /postal-codes/{cep}`, sem sobrescrever o que a pessoa digitou depois) e leva o foco ao número; consulta que falha, não acha ou passa de 3 s só mostra "Não achamos o CEP; preencha o endereço."; `FormPage` põe o `FormFooter` fixo embaixo; sem um `form` com `aria-busy`, a tela informa `busy` (issue 1200). O asterisco de obrigatório é um só e vem do `Field`; o avatar do formulário usa `tone="neutral"` (a cor por pessoa fica nas listas e fichas) (#894) |
| Gaveta lateral | `Drawer` | 560 px à direita (tela cheia abaixo de 640 px), título em caixa alta com `eyebrow` e `badge`, corpo que rola e rodapé fixo com **uma** ação visível (`action`) e as outras no "⋯" (`moreActions`, "Ações de <título>", a destrutiva por último e em vermelho; sem `moreActions`, sem "⋯"); os botões do rodapé nunca quebram linha; ação que o perfil ou o servidor não libera não aparece; foco preso, Esc fecha e o foco volta a quem abriu. Usada no Painel da turma; as demais telas trocam do `SidePanel` nas próprias issues |
| Popover ancorado | `Popover` | 440 px sob o botão (canto de 14 px, sombra de menu), não modal: sem escurecer a tela; fecha com Esc (foco ao botão), clique fora e ao navegar (`children` recebe `close`); botão com `aria-expanded`; abaixo de 640 px ocupa a largura útil. Usado no sino das Notificações |
| Aviso na página | `Banner` | tons `info`, `warn`, `danger`, `ok` |
| Erro com saída (R15) | `components/errors`: `ActionError`, `HowToFix`, `TraceCode`, `SystemScreen` | ação, "Como resolver" (gaveta; painel de baixo abaixo de 1024 px), código de rastreio e tela do sistema |
| Aviso no canto (Toast) | `ToastProvider` (em cada moldura; `useToast()` com `success`, `warn` e `error`) | canto inferior; sucesso e atenção somem em 5 s, erro fica até fechar; região `aria-live`; só aviso de resultado, nunca decisão |
| Esqueleto | `Skeleton`; por modelo, `LoadingState shape="list" \| "record" \| "form"` (`components/states/ModelSkeletons`) | barra cinza pulsante; o carregamento tem o formato do modelo: lista (cabeçalho, busca e linhas), ficha (cabeçalho com foto, abas e cartões de resumo) e formulário (blocos de campos e rodapé); a frase de carregamento fica só para leitor de tela |
| Barra de troca de tela | `RouteProgress` | linha fina no topo da moldura enquanto a rota troca; transições de 150 a 250 ms e, com "reduzir movimento", tudo sem animação (`index.css`). **Transição de tela:** a troca de endereço faz um fade de 200 ms só no contêiner dentro do `<main>` (`useRouteFade`, sem remontar a tela); menu e topo não se mexem, e com "reduzir movimento" a animação nem começa. Janela sobe de baixo com zoom leve e gaveta/painel lateral entram pela direita, em 200 ms |
| Resumo do que vai acontecer | `SummaryBox` | lista com setas, usado nas janelas; com `label="Resumo"` ganha o rótulo em caixa alta do canvas |
| Blocos das janelas de ação | `ReasonSelect`, `ChoiceCards`, `SegmentedChoice` | `ReasonSelect` (RNF-47): lista de motivos do contexto com "Outro" por último (`context` escolhe a lista; rótulos em `reasons.*`); só o "Outro" abre o texto de 3 a 200 caracteres com contador "n/200", logo abaixo da lista, e trocar para um motivo da lista descarta o texto; `note` de apoio, `error` e `textError` (do servidor) ligados por `aria-describedby`, erro do texto só depois de sair do campo (RNF-50).; `ChoiceCards`: grupo (`fieldset`/`legend`) de `RadioCard` em 1 ou 2 colunas, setas trocam; `SegmentedChoice`: alternador de 2 ou 3 opções (Manter / Cancelar), botões de opção nativos de 44 px. A variante `soft` (fundo suave sem borda, opções de 32 px) é o alternador de turmas no topo da agenda do portal. Usados em Cancelar cobrança e Encerrar modalidade |
| Passos e bloqueio das janelas | `WindowSteps`, `BlockerChecklist`, `BlockedNotice` | `WindowSteps`: lista numerada em círculo (marca nos concluídos, destaque no atual, rótulo ao lado, `aria-current="step"` e "Passo N de M" para leitor de tela); o passo atual vem de quem usa. `BlockerChecklist`: bloco "O que impede agora" com uma linha por item, ✓ verde (livre) ou ✗ vermelho (impede, anunciado como "Impede"/"Livre") e link opcional para resolver. Usado em Desativar turma e Desativar unidade; em Editar professor, o aviso preventivo "O {modalidade} não pode sair do {nome}" usa o mesmo bloco (danger) montado das turmas do professor, e "Salvar" fica desabilitado até a modalidade voltar. `BlockedNotice`: aviso de "não dá" das recusas de Desativar modalidade e de desmarcar a modalidade na unidade: título com ícone de proibido, uma linha com seta por impedimento e, dentro, a orientação opcional |
| Pessoa com avatar | `Person`, `Avatar` | iniciais com cor estável pelo nome; `size="sm"` (32 px) nas listas, padrão 36 px |
| Linha de lista com pessoa | `PersonRow`, `PersonAvatar` | avatar (foto ou iniciais), nome ou `title` (link), selos ao lado, texto secundário e `action` no fim (ex.: um botão de ação); bloco de linha, serve à célula da tabela e ao `lead` do `RowCard` |
| Faixa de graduação | `GraduationBelt` | 44x10 px, cor, ponta secundária e um risco por grau; cores vêm dos dados |
| Ponto de modalidade | `ModalityDot` | ponto de 8 px com o nome; cor estável pelo nome, só tokens |
| Selo de situação | `Badge`, `StatusBadge` | tom pelo mapa único de situações |
| Etapas do assistente | `Stepper` | |
| Estados | `StateCard`, `LoadingState`, `EmptyState`, `ErrorState`, `ForbiddenState`, `BlockedState`, `LinkExpiredState` | `components/states`. `StateCard`: cartão (borda, canto e fundo dos tokens) com ícone sem círculo, título em caixa alta, texto, corpo livre e ações. Os quatro primeiros ganham o visual do canvas com `variant="card"` (opt-in; sem a prop, o visual antigo, até cada tela migrar; `QueryPage` usa `canvasStates`; nele o carregando vira `TableSkeleton` de `DataTable` (cabeçalho das colunas e 8 linhas) ou 6 cartões no celular, e a prop `header` põe o cabeçalho da tela acima da busca com os totais da lista): carregando com barras, vazio com ação sugerida, erro com "Tentar de novo" (`secondary` opcional) e sem permissão com cadeado e ação opcional. `BlockedState`: ícone de proibido, texto, corpo livre (ex.: `BlockerChecklist`) e ações ("Entendi"). `LinkExpiredState`: texto da validade, corpo livre (e-mail já preenchido) e ações ("Enviar um link novo", "Voltar para o login") |
| Menu lateral, barra de cima, cabeçalho da página | `AppLayout`, `PageHeader` | menu lateral (248 px, 72 recolhido; seletor de unidade no alto, abaixo da marca; Operação traz Agenda, Turmas, Pedidos, Comunicados e Graduações e Financeiro traz Cobranças, Próximas Mensalidades, Atrasos, Recebimentos, Contas a Pagar, Planos e Benefícios, sem grupo Comunicação; ícone só em Início e nos grupos, seta `>` no grupo; subitens só com texto, recuados e com linha fina à esquerda; os grupos abrem um de cada vez; recolhido, só os ícones dos grupos e, ao clicar num grupo, um painel flutuante ao lado com os subitens (Esc, clique fora e navegar fecham); rodapé só com o botão de recolher; item que não funciona não aparece, RNF-57) e barra de cima (trilha, sino e avatar; sem seletor de unidade, que fica no alto do menu; o número do sino aparece inteiro, "99+" acima de 99; a busca global fica nesta barra e Novidades, no menu da conta; Ajuda entra quando existir, RNF-57) são partes do `AppLayout`; celular: barra com marca, título e sino, abas embaixo e menu em tela cheia com o mesmo conteúdo do menu do avatar (Minha conta, Trocar academia ou área, Tema e Sair) |
| Marca da gestão | `BrandMark` | logo (quadrado arredondado com a inicial, cor `brand`) e nome da organização em fonte de título maiúscula; `compact` mostra só o logo |
| Menu da conta | `UserMenu` | o mesmo na gestão e no portal (RF-ACE-10): avatar, nome, perfil e seta; abre com "Minha conta", "Novidades" (só para quem tem a tela), "Trocar academia ou área" (só com mais de um vínculo), "Tema" (claro/escuro) e "Sair da conta"; `bar` é a variante sobre a barra escura do portal; Esc e clique fora fecham. Nenhuma função aparece em dois lugares da mesma moldura |
| Seletor de unidade | `UnitMenu` | no alto do menu lateral (decisão 50, 09/12/2026), não na barra de cima: foto de capa (ícone de prédio sem capa) e nome da unidade; uma unidade é só rótulo; com várias, abre a lista embaixo (menu aberto) ou ao lado (recolhido, só a foto, nome acessível "Unidade ativa: nome") e, no celular, a folha de baixo com cartões; "Todas as unidades" traz "Só consulta" |
| Barra e abas do portal | `PortalShell`, `PortalTabs`, `UserMenu` | barra escura de 64 px (56 px no celular) na coluna de 1120 px: marca em fonte de título, abas com sublinhado de 3 px na cor `brand`, e avatar com nome e perfil, que abre o menu da conta (Tema, Trocar academia ou área e Sair ficam nele); sem sino: o contador de não lidos fica só na aba Avisos (barra e abas de baixo); sem rodapé (endereço e telefone ficam em "Fale com a academia", em Minha conta › Meus dados). O Professor usa esta mesma moldura (issue 789), sem menu lateral, sino nem seletor de unidade: abas Início, Agenda e Avisos (notificações e comunicados, com o contador), tiradas do mapa de rotas por perfil; o Professor não envia comunicado (decisão 51) |
| Cabeçalho de tela do portal | `PortalHeading` | rótulo acima, título e subtítulo opcional; as telas do portal adotam nas suas issues; o Início usa `PageHeader`, como os outros Inícios (issue 907) |
| Moldura das telas de acesso | `AuthShell` | coluna escura da marca (ícone "ct", slogan e contato de ajuda) a partir de 768 px e formulário de 420 px; no celular marca no topo, formulário logo abaixo e ajuda no fim; sem botão de tema |

## Regras

1. Toda tela nova ou alterada segue este documento, os modelos de tela abaixo e a vitrine de componentes, nos dois temas e a partir de 360 px. O canvas é só histórico (RNF-60, decisão 39 de `docs/auditoria/decisoes-canvas.md`).
2. O que não funciona não aparece (RNF-57): nada de botão, aba, item de menu ou cartão visível e desabilitado. O previsto só aparece quando o item que o cria for entregue. Não se cria tela, dado ou regra que a issue não pede. (Reescrita em 28/11/2026: antes mandava mostrar o item desabilitado com selo; o componente foi retirado.)
3. O visual vem deste documento; a regra vem da especificação e da issue. Se divergirem, vale a especificação, e a diferença fica registrada no arquivo do item.
4. Peça que a tela usa e ainda não existe vira componente novo na pasta `components`, no mesmo PR, e entra na tabela acima.
5. Texto de tela continua nos arquivos de tradução.

## Modelos de tela

Decisão do dono de 28/11/2026 (RNF-59). Cada conteúdo abre no modelo certo; nunca uma janela ou gaveta por cima de outra.

| Modelo | Para quê | Estrutura |
| --- | --- | --- |
| Lista | Consulta de registros (alunos, mensalidades, contas a pagar) | título sozinho em cima; numa linha só, na altura da busca, busca, "Colunas", "Filtros" (com os filtros rápidos e a contagem ao lado de cada opção) e a ação principal (R3); totais acima da tabela quando a lista os tem; tabela em superfície com contraste, com a linha inteira clicável e o nome como link; "⋯" na linha quando há mais de uma ação, a destrutiva por último em vermelho; rodapé fixo com a paginação única |
| Ficha | Registro com abas (aluno, professor) | `RecordPage` e `RecordSection` (RNF-59, issue 893): tela própria irmã da lista, com trilha ("Pessoas › Alunos › Nome"); cabeçalho com foto, nome e selos e **uma** ação visível, as demais no "⋯" ("Ações de <nome>", a destrutiva por último e em vermelho; sem ação, sem "⋯"); abas só com o que se aplica, no endereço (`?aba=`); Resumo todo em cartões iguais (título h2); contato no cartão Contato; "Última alteração" como última linha, só para a gestão |
| Formulário | Formulário longo (editar dados pessoais, nova unidade, nova matrícula) | tela com trilha e campos em blocos (`FormPage`, `FormBlock`: o seguinte aparece quando o anterior está válido; opcional recolhido em `OptionalBlock`; endereço com `AddressFields` e CEP que preenche); erro na hora para data futura e CPF completo inválido; "Salvar" e "Cancelar" fixos embaixo (`FormFooter`) |
| Gaveta | Consulta rápida de um bloco (uma cobrança, uma aula) | `Drawer` à direita (RNF-59, issue 895): rodapé com uma ação visível e as outras no "⋯"; resumo (composição, valor final) estável, sem sumir nem voltar ao carregando quando os dados recarregam; tela cheia no celular |
| Janela | Ação curta, até uns 5 campos (cancelar, pagar, confirmar) | `Modal` ou `ConfirmDialog`, com resumo do que vai acontecer; a confirmação vem antes da ação e fecha com "Não" e "Sim, <verbo>" (R13) |
| Etapas | Fluxo em passos (matrícula: Aluno, Modalidades, Resumo, Conclusão) | tela com os passos no alto; blocos que aparecem quando o anterior é válido (R11); "Continuar" só com a etapa válida e "Voltar" guardando o que foi preenchido; o Resumo com "Alterar" em cada bloco (R14); a modalidade a mais entra por "Adicionar modalidade" (#896) |

Telas que a vitrine aprovou como modelo (decisão 71, 11/12/2026), além dos cinco modelos acima: barra de cima (com a busca global, `GlobalSearch`: campo largo e centralizado, janela do Ctrl+K com resultados por grupo e "Ver todos" só para termo por nome), menu lateral com a unidade no alto, lista de alunos, lista de cobranças (totais acima da tabela), ficha do aluno (cartões, "Última alteração" no fim), gaveta da cobrança (data e hora juntas no histórico), janela de troca de turma, matrícula em etapas (aluno, modalidades em cascata), formulário do professor (com Remuneração) e os Inícios do Administrador e do Coordenador.

## Regras gerais de tela

Decisão do dono de 11/12/2026 (decisão 71): valem para toda tela nova ou alterada, e a `verificar` as confere uma a uma (AGENTS.md). Cada defeito que o dono achar vira um teste de jornada na issue que o corrige (`docs/plano-de-sprints.md`, "Fluxos críticos").

- **R1. Uma coluna, uma informação.** "Meio" sem o valor, "Data" sem "agendado", data e hora em colunas separadas, turma separada da modalidade, unidade em coluna própria.
- **R2. Nada repetido na mesma tela.** Ex.: a linha abaixo do nome que repete as colunas Idade e Unidade.
- **R3. Barra da lista numa linha só, na altura da busca:** busca, Colunas, Filtros e a ação principal. Os filtros rápidos (Ativos, Em atraso…) entram em Filtros, com a contagem ao lado de cada opção. O título fica sozinho em cima.
- **R4. Pedido de algo que não está aqui vem depois do conteúdo.** Ex.: "Não achei minha modalidade" no fim da lista.
- **R5. Texto auxiliar e de estado vem depois do conteúdo,** nunca entre o título e o formulário ("Última alteração", "Ainda sem alterações").
- **R6. Botão sempre parece botão,** com hover e estado de clique (`active:` escurece e encolhe 2%, igual em toda variante do `Button`; desabilitado não muda). Nada de texto solto clicável.
- **R7. Com mais de uma ação, a principal fica visível e as outras vão para o "⋯".** A destrutiva vem por último, em vermelho, e botão de rodapé nunca quebra linha.
- **R8. Números:** dinheiro alinhado à direita; contagem, idade e quantidade no centro. Vale para tabela e campo.
- **R9. Nada técnico nem versionado na tela:** códigos, versões, chaves `{campo}`, limites internos.
- **R10. O que não funciona na 1.0 não aparece,** nem em texto de ajuda, rótulo ou opção (amplia a RNF-57 e a regra 2 acima).
- **R11. Formulário revela por blocos:** o bloco seguinte aparece quando o anterior está válido, e o erro aparece na hora (data no futuro, e-mail inválido).
- **R12. Resumo e avisos visíveis desde o início e estáveis:** o número muda lá dentro, sem o bloco sumir nem piscar enquanto se digita.
- **R13. Confirmação sempre antes da ação,** nunca depois.
- **R14. Etapas:** voltar é fácil e guarda o que foi preenchido; avançar só com a etapa válida; o Resumo tem "Alterar" em cada bloco.
- **R15. Erro com saída, sem sair da tela:** o erro aparece no tamanho do problema (campo, ação, bloco, tela ou sistema) e traz a ação que resolve; explicação em "Como resolver" ali mesmo, nunca "procure na Ajuda"; código de rastreio só em erro inesperado (RNF-61 e RNF-62, decisão do dono de 21/12/2026).

Ações: uma principal visível; as outras no menu "⋯"; a destrutiva por último, em vermelho. Nenhuma ação depende de passar o mouse: o que é clicável parece clicável (cursor, fundo ao passar, nome como link).

## Variantes

Componente base não recebe cor nem espaçamento da tela (RNF-60). Quando uma tela precisa de uma variação, ela vira uma variante do componente (propriedade `variant`, `tone` ou `size`) e entra na vitrine de componentes e na tabela acima; classe de cor, margem ou tamanho solto na tela é erro.

## Rotas e telas

Padrão da #675 e da #676 (RNF-43, RNF-27, RNF-56). Toda tela nova nasce nele; três testes do `npm test` reprovam o que fugir (`shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`).

1. **Moldura na rota-pai.** Menu, barra e abas do celular são montados uma vez pela rota-pai (`ManagementShell` para Coordenador e Administrador, `PortalShell` para Aluno, Responsável e Professor, escolhidas pelo `RoleShell`); a tela só devolve o conteúdo da área central e nunca importa a moldura. Só as telas de acesso usam o `AuthShell`.
2. **Mapa único de rotas.** Todo endereço de tela com moldura é uma linha de `frontend/src/routes.ts` (`id`, `path`, área, permissão, item do menu); o `App.tsx`, o menu, a trilha, as abas do celular e os destinos das notificações saem dele, com `P("<id>")` e `hrefOf`. Endereço que mudou leva ao novo por `redirect`. Só as telas de acesso e públicas ficam fora do mapa.
3. **Ficha com abas é tela irmã da lista, com trilha.** O registro com abas (aluno, professor, turma, comunicado e semelhantes) tem endereço próprio (`/alunos/:id`), é uma rota irmã da lista no mapa e abre como tela, com a trilha "Pessoas › Alunos › Nome"; clicar na lista, na trilha, volta a ela com página e filtros preservados (estão no endereço, regra 5). Não é painel nem janela sobre a lista. Consulta rápida de um bloco é gaveta, com endereço próprio (rota com `parent` no mapa e `<Outlet />` na lista), ou estado interno quando aberta de dentro de uma ficha; ação curta é janela, estado interno da tela; nunca abrem por cima de outra janela ou gaveta. (Reescrita em 28/11/2026, RNF-59: antes era painel rota-filha da lista com `<Outlet />`.)
4. **Aba no endereço.** A aba ativa fica em `?aba=<id>` (gestão e portal); aba inválida ou ausente vale a primeira; F5 e o link mantêm a aba.
5. **Consulta no endereço, pelo roteador.** Filtros, busca, página, ordem e tamanho ficam na query string e sobrevivem a abrir uma ficha e voltar pela trilha, a voltar, avançar e F5, lidos e gravados com `useQueryParams`. Nunca `window.history` nem `window.location`, e nunca `<a href="/...">`: link interno é `Link`. CPF e telefone não vão para o endereço: a busca (`q`) só com números, de 4 algarismos ou mais, leva uma senha sorteada (`?q=~…`), e o termo fica só na memória da página. Por isso ele some no F5 e na troca de conta ou de vínculo, mas continua ao abrir a ficha e voltar (issue 1200).
6. **Carregamento só na área central.** Trocar de rota troca só o conteúdo; o menu e a barra não piscam nem somem. O carregamento (`LoadingState`) fica dentro da tela, não na moldura.
7. **Endereço inexistente e troca de vínculo.** Endereço fora do mapa mostra "página não encontrada" dentro da moldura, com botão para o Início; sem sessão, a tela de acesso; sessão vencida com a tela aberta, o login por cima, em tela cheia, sem desmontar a tela (RN-ACE-19). Trocar de vínculo leva ao Início do vínculo novo.

Item que cria ou muda tela ou rota registra no arquivo do item "segue o padrão de rotas e telas": os três testes verdes e um e2e da tela abrindo dentro da moldura.
