# 781 — Especificação: decisões de 28/11/2026 (melhorias de uso e contas a pagar)

Origem: issue #781 (Sprint 10.5, etiqueta `documentation`; autor `ODevDosAnjos`; "fazer antes da #645"). Branch: `item/781-decisoes-de-28-11`.
Tempos: especificar 4 min · construir 9 min · verificar 6 min (regressão 0; 1 rodada) · entregar 2 min

## 1. Objetivo

Registrar nos documentos as decisões do dono de 28/11/2026 (RNF-57 a RNF-60, regras novas e alteradas de acesso, notificações, comunicados, busca, ajuda, matrícula, organização e o módulo novo Contas a pagar), para que as issues #782 a #801 construam a partir da especificação e não do texto das issues. Cada regra nova ou alterada leva "(Decisão do dono de 28/11/2026)". Quando uma regra nova contraria uma antiga, a antiga é reescrita ou retirada na mesma edição.

Fora do escopo: qualquer código, teste, i18n, OpenAPI, MSW ou seed (nenhum código muda); implementar as regras (issues #782 a #801); reescrever as issues; alterar `specs/projeto.md`.

## 2. Requisitos

- R1: `docs/especificacao/00-visao-geral.md` sem "despesas da academia" na lista de fora do escopo (remuneração e comissão de professor continuam fora) e com RNF-57, RNF-58, RNF-59 e RNF-60 com o texto da issue (D1).
- R2: `02-contas-e-acesso.md`: RF-ACE-05 e a seção do Professor com a moldura do portal e abas próprias (#789); RN-ACE-27 (chave "Também faz gestão nesta unidade", #790); menu do avatar com Minha conta, Trocar academia ou área, Tema, Ajuda, Novidades e Sair (#786).
- R3: `08-alunos-e-responsaveis.md`, RF-ALU-03: ficha do aluno como tela própria com trilha, no lugar do painel lateral (#788). `09-matricula.md`: RF-MAT-06, cadastro rápido em grade (#796).
- R4: `01-organizacao-e-isolamento.md`: RF-ORG-01 com a aba Regras agrupada por tema (#798); RF-ORG-02 com linha clicável e "⋯" (#650); RF-ORG-09 sem abas "Em breve" (RNF-57).
- R5: `13-comunicacao-e-notificacoes.md`: RN-NOT-06, RN-NOT-07 e RN-NOT-08; RF-COM-02 com o destino em cascata e a frase de contagem (#791); RF-NOT-01 com o grupo Anteriores; portal sem sino, só a aba Avisos com o contador.
- R6: `14-portal-do-aluno.md`: abas por papel (Aluno, Responsável, Professor) e sem rodapé.
- R7: `15-inicio-atencao-e-busca.md` (onde estão RF-BUS e RF-AJU, D2): RF-BUS-01 e RF-BUS-02 com a apresentação dos resultados (#125, #126); RF-AJU-04 Novidades com três abas (#175); RF-AJU-06 Sugestões (#797).
- R8: novo `23-contas-a-pagar.md` com RN-CPG-01 a RN-CPG-06 e RF-CPG-01 a RF-CPG-03, com o texto das #792 a #795.
- R9: `docs/auditoria/decisoes-canvas.md`: decisões 36 em diante, uma por assunto, dizendo o que cada uma substitui (decisões 8, 9 e 23; R3, o "Em breve"; regra 3 de rotas; RF-ALU-03) (D3).
- R10: `docs/design/README.md`: modelos de tela (Lista, Ficha, Formulário, Gaveta, Janela), regra de variantes, regra 3 de "Rotas e telas" reescrita (ficha com abas é tela irmã com trilha) e a regra 2 de "Regras" (Em breve) retirada. `docs/design/textos.md`: "Mensalidade" e "Assinatura" fechando a P10.
- R11: `AGENTS.md`, regra "Canvas e decisões do dono": o "Em breve" sai (RNF-57) e o canvas deixa de vencer em layout; o resto da regra do canvas sai com a #785 (D4).
- R12: `specs/backlog.md` lista as issues novas de 28/11/2026 na ordem certa, com as mudanças de marco, e a P10 sai das pendências.
- R13: nenhuma regra antiga contradiz as novas (busca por "Em breve", "painel lateral", "um grupo aberto" e "despesas").

## 3. Critérios de aceite

- CA1 (R1): dado `00-visao-geral.md`, então a linha de fora do escopo não cita "despesas da academia" (cita só remuneração e comissão) e existem as linhas `**RNF-57.**` a `**RNF-60.**`, depois da RNF-56, cada uma com "(Decisão do dono de 28/11/2026)".
- CA2 (R2): dado `02`, então existe `**RN-ACE-27.**` com a chave, "só o Coordenador", "+R$ 50/mês por unidade, a partir da próxima fatura", duas etapas (RN-ACE-24) e "não devolve valor" (RN-ASS-23); RF-ACE-05 e a seção do Professor citam a moldura do portal com Início, Agenda, Avisos e Enviar comunicado; o menu do avatar lista os seis itens.
- CA3 (R3): dado `08` e `09`, então RF-ALU-03 diz tela própria em `/alunos/:id` com trilha e não diz "painel lateral"; existe `**RF-MAT-06.**` com colunas, limite de 200 linhas, "tudo ou nada" e selo "Cadastro incompleto".
- CA4 (R4): dado `01`, então RF-ORG-01 lista a aba **Regras** com os grupos Cobrança, Alunos e Aulas experimentais e Geral só com dados da organização; RF-ORG-02 diz linha clicável e "⋯" com Desativar; RF-ORG-09 não tem abas nem itens "Em breve".
- CA5 (R5): dado `13`, então RN-NOT-06 (janela de 30 dias, grupos Hoje, Esta semana e Anteriores), RN-NOT-07 (abrir marca como lida) e RN-NOT-08 (sino segue a unidade, RNF-58) existem; RF-COM-02 descreve Unidade › Modalidade › Turma e a frase "Vai para 42 alunos de ..."; há a nota "portal sem sino".
- CA6 (R6): dado `14`, então as abas aparecem por papel (Aluno, Responsável, Professor) e não há rodapé "feito com ctcore".
- CA7 (R7): dado `15`, então RF-BUS-01 agrupa por tipo (Pessoas, Turmas, Mensalidades, Telas e ações), até 5 por grupo, com "Ver todos"; RF-BUS-02 cita a mesma janela; RF-AJU-04 tem as abas Novidades, Em breve (único lugar com "Em breve") e Sugestões; RF-AJU-06 traz as regras da #797 (10 a 1000 caracteres, 10 por conta por dia, cinco situações).
- CA8 (R8): dado `23`, então RN-CPG-01 a 06 e RF-CPG-01 a 03 existem com o texto das #792 a #794, mais a regra do menu da #795 (Mensalidades, Contas a pagar, Planos, Benefícios e Resumo no Financeiro; Pedidos em Operação), no formato dos outros arquivos (cabeçalho, Objetivo, regras, Requisitos, Pronto quando).
- CA9 (R9): dado `decisoes-canvas.md`, então há decisões numeradas de 36 em diante, cada uma com "Substitui:" (ou "Não substitui nenhuma") e com as regras citadas.
- CA10 (R10): dado o `README.md` de design, então existem os cinco modelos, a regra de variantes (componente base não recebe cor nem espaçamento da tela), a regra 3 de rotas reescrita e nenhuma regra mandando "visível e desabilitado com Em breve"; `textos.md` define "Mensalidade" e "Assinatura".
- CA11 (R11): dado `AGENTS.md`, então a regra do canvas não manda `ComingSoon` nem "Em breve" e não diz que o canvas vence em layout; o texto de comparação com o canvas, `visual:canvas` e `limiteCanvas` só sai na #785 e fica como está.
- CA12 (R12): dado `specs/backlog.md`, então toda issue aberta de #781 a #801 (e a #805, #749 e #771, se faltarem) tem linha, com o marco igual ao do GitHub (`gh issue view`), e a P10 não está mais em "Pendências para o dono".
- CA13 (R13): dado o repositório, então a busca por "Em breve", "painel lateral", "um grupo aberto" e "despesa" em `docs/especificacao`, `docs/design/README.md`, `docs/design/textos.md`, `docs/auditoria/decisoes-canvas.md` e `AGENTS.md` só devolve linhas que registram a mudança (histórico das decisões), a regra RNF-57 e a aba Em breve de Novidades.

## 4. Plano técnico

- Dados, API, interface, segurança, código: não mudam. Só Markdown.
- Arquivos a alterar (todos existem): `docs/especificacao/00`, `01`, `02`, `08`, `09`, `13`, `14`, `15`; `docs/auditoria/decisoes-canvas.md` (última decisão hoje: 35); `docs/design/README.md` (tabela de componentes, linhas 79 e 81, cita "Em breve" e `ComingSoon`; "Regras" itens 2 e 3; "Rotas e telas" regra 3), `docs/design/textos.md`; `AGENTS.md` (regra "Canvas e decisões do dono": o trecho "Item de sprint futura que o canvas já mostra aparece visível e desabilitado com Em breve" e o "canvas vence em layout"); `specs/backlog.md`.
- A criar: `docs/especificacao/23-contas-a-pagar.md`. Seguir o formato de `22-site-diretorio-e-demo.md` e `16-assinatura.md`: título `# 23 · Contas a pagar`, linha "Entrega 1 · Fase 15 · Depende de: ... · Código: CPG", Objetivo, regras RN-CPG, Requisitos RF-CPG, Pronto quando. Citar RNF-47, RNF-48, RNF-51, RNF-58 e RN-ORG-08 como estão. Se algum índice listar os arquivos de especificação, acrescentar o 23 (a busca por `22-site-diretorio` fora de `specs/itens` não achou índice).
- Onde cada coisa vai: as regras da ajuda e da busca estão em `15` (RF-AJU-01 a 05 e RF-BUS-01/02), não em `22`; RF-AJU-04 é reescrito (a página Novidades com notas de versão e ponto no menu passa a ter três abas e a abrir pelo menu do avatar) e RF-AJU-06 entra depois da RF-AJU-05.
- Texto das regras: copiar das issues #782 a #801 (e #125, #126, #175, #650), sem acrescentar regra. Nome de classe, arquivo e detalhe de implementação das issues (`NotificationPanel`, `PortalShell.tsx`, `WINDOW_DAYS`) ficam fora da especificação; só o comportamento entra.
- Reuso: o formato das decisões 33 a 35 em `decisoes-canvas.md`; a numeração RNF-43 a 56 em `00`; a tabela de "Pendências" e a linha "Último número usado" do backlog.
- Riscos: (a) o GitHub já mostra #125, #126 e #175 em Sprint 13 e Sprint 17, e o backlog ainda as lista em Atualizações · Funcionalidades; o backlog segue o GitHub (D5). (b) Contradição em arquivo não citado na issue: `99-de-para*.md` e `specs/projeto.md` são histórico ou fora do escopo e não mudam; qualquer outro achado em `docs/` que seja regra viva é corrigido e registrado na Construção.

## 5. Tarefas

- [x] T1: `00-visao-geral.md`: tirar "despesas da academia" do fora de escopo; acrescentar RNF-57 a RNF-60 depois da RNF-56 — cobre CA1 — prova: `grep -n "RNF-5[7-9]\|RNF-60\|despesas" docs/especificacao/00-visao-geral.md`.
- [x] T2: `02`, `08`, `09`: RF-ACE-05, Professor, RN-ACE-27, menu do avatar; RF-ALU-03; RF-MAT-06 — cobre CA2, CA3 — prova: `grep -n "RN-ACE-27\|RF-MAT-06\|painel lateral" docs/especificacao/02*.md docs/especificacao/08*.md docs/especificacao/09*.md`.
- [x] T3: `01` e `13`: RF-ORG-01, 02 e 09; RN-NOT-06 a 08, RF-COM-02, RF-NOT-01 e a nota do portal sem sino — cobre CA4, CA5 — prova: `grep -n "Regras\|Em breve" docs/especificacao/01*.md` e `grep -n "RN-NOT-0[678]\|Anteriores" docs/especificacao/13*.md`.
- [x] T4: `14` e `15`: abas por papel e sem rodapé; RF-BUS-01/02; RF-AJU-04 e RF-AJU-06 — cobre CA6, CA7 — prova: `grep -n "RF-AJU-0[46]\|RF-BUS-0[12]" docs/especificacao/15*.md`.
- [x] T5: criar `23-contas-a-pagar.md` — cobre CA8 — prova: `grep -o "\*\*R[NF]-CPG-0[1-6]\.\*\*" docs/especificacao/23-contas-a-pagar.md` (seis RN e três RF, cada código uma vez como definição).
- [x] T6: `decisoes-canvas.md`, decisões 36 em diante, uma por assunto: 36 RNF-57 (substitui R3, decisões 8 e 9 no que dizem "Em breve" e a regra 2 do README de design); 37 RNF-58; 38 RNF-59 (substitui a regra 3 de rotas e o RF-ALU-03 em painel); 39 RNF-60 (canvas só histórico); 40 moldura: menu do avatar, portal sem sino e sem rodapé (substitui o rodapé do menu lateral da decisão 23, D6); 41 Professor na moldura do portal e RN-ACE-27; 42 sino (RN-NOT-06 a 08); 43 destino do comunicado; 44 aba Regras; 45 busca, Novidades e Sugestões; 46 cadastro rápido; 47 Contas a pagar e menu Financeiro — cobre CA9 — prova: `grep -n "^3[6-9]\.\|^4[0-9]\." docs/auditoria/decisoes-canvas.md`.
- [x] T7: `docs/design/README.md` e `textos.md`: modelos, variantes, regra 3 de rotas, retirar o "Em breve" (linhas 79, 81 e regra 2); "Mensalidade" × "Assinatura" — cobre CA10 — prova: `grep -n "Em breve\|ComingSoon\|Gaveta\|Janela" docs/design/README.md` e `grep -n "Mensalidade\|Assinatura" docs/design/textos.md`.
- [x] T8: `AGENTS.md`: na regra "Canvas e decisões do dono", tirar o "Em breve" e o "canvas vence em layout" — cobre CA11 — prova: `grep -n "Em breve\|vence em layout" AGENTS.md`.
- [x] T9: `specs/backlog.md`: linhas das issues novas na posição do marco do GitHub (por número dentro do marco; as "fazer antes da #645, #651 ou #664" antes dessas), mudança de marco de #125, #126 e #175, e tirar a P10 — cobre CA12 — prova: `grep -n "^| 78[1-9] \|^| 79[0-9] \|^| 80[015] " specs/backlog.md` e `gh issue list --state open --limit 300 --json number,milestone`.
- [x] T10: busca final de contradições (CA13) e correção do que sobrar em regra viva — cobre CA13 — prova: `grep -rn -i "Em breve\|painel lateral\|um grupo aberto\|despesa" docs/especificacao docs/design/README.md docs/design/textos.md docs/auditoria/decisoes-canvas.md AGENTS.md`, com cada linha restante explicada na Construção.

## 6. Decisões

- D1: RNF-57 a RNF-60 entram em `00` depois da RNF-56, com o texto da issue. Motivo: é o fim da lista de requisitos não funcionais. Alternativa: arquivo novo; descartada.
- D2: RF-BUS, RF-AJU-04 e RF-AJU-06 vão em `15-inicio-atencao-e-busca.md`, onde RF-AJU-01 a 05 já estão; a issue diz "22 (ou onde está a ajuda)". Alternativa: `22`, que é do site público; descartada.
- D3: decisões 36 em diante, uma por assunto (lista na T6), cada uma com a linha "Substitui:". Se a construção juntar ou dividir assuntos, só importa a numeração ser única e crescente.
- D4: no `AGENTS.md` mexer só no que a issue manda (o "Em breve" e o canvas vencer em layout). `visual:canvas`, `limiteCanvas`, autonomias 3 e 4 e capturas ficam até a #785. É mudança de regra do agente pedida pelo dono na própria issue (autor `ODevDosAnjos`, conferido).
- D5: o backlog segue o marco que o GitHub mostra hoje (#125 e #126 na Sprint 13; #175 na Sprint 17; #792 a #795 na Sprint 15; #796, #797 e #799 na 17; #800 na 18; #780 em Atualizações · Polimento). Motivo: as issues prevalecem sobre o backlog.
- D6 (suposição): a issue manda buscar "um grupo aberto" (decisão 23) mas não diz o novo comportamento do menu lateral. Entendido como: a decisão 23 só perde o rodapé do menu (Ajuda, Novidades e Tema vão para o avatar, #786); "um grupo aberto por vez" e o painel flutuante do menu recolhido ficam. Se o dono quis mudar os grupos, a decisão 40 precisa de ajuste.
- D7: a P10 do backlog fecha com a T7 (vocabulário em `textos.md`); a linha sai de "Pendências para o dono" e a linha "Último número usado" (P20) não muda.
- Fora do item (sugestão): se `docs/plano-de-sprints.md` listar a Sprint 15 com conteúdo diferente de Contas a pagar, abrir issue de atualização; não é parte da #781.

## Construção

- T1 — `docs/especificacao/00-visao-geral.md`: "despesas da academia" fora do escopo; RNF-57 a RNF-60 depois da RNF-56; RNF-27 reescrita (citava painel lateral) — prova: `grep -n "RNF-5[7-9]|RNF-60|despesas" 00-visao-geral.md` → RNF-57 a 60 nas linhas 245 a 248, sem "despesas".
- T2 — `02`: RF-ACE-05 (Professor na moldura do portal), RF-ACE-10 (menu do avatar, novo), parágrafo do Professor na moldura do portal, RN-ACE-27 (em Conta e vínculos); `08`: RF-ALU-03 em tela com trilha e RF-ALU-04 em tela; `09`: RF-MAT-06 e linha no "Pronto quando" — prova: `grep -n "RN-ACE-27|RF-ACE-10|RF-MAT-06" 02*.md 09*.md` e `grep -n "painel lateral" 08*.md` → cada código uma vez como definição; "painel lateral" só na nota "antes era".
- T3 — `01`: RF-ORG-01 com aba Regras agrupada, RF-ORG-02 com linha clicável, "⋯" e Nova unidade em tela, RF-ORG-09 sem "Em breve"; `13`: RN-NOT-06 a 08, nota do portal sem sino, RF-COM-02 em cascata com a frase de contagem, RF-NOT-01 com Anteriores — prova: `grep -n "RN-NOT-0[678]|Anteriores" 13*.md` → ok.
- T4 — `14`: RF-POR-01 com abas por papel, sem sino e sem rodapé; `15`: RF-BUS-01 e RF-BUS-02 com a apresentação (texto das #125 e #126, seção "Alterações de 28/11/2026"), RF-AJU-04 com três abas, RF-AJU-06 novo — prova: `grep -n "RF-AJU-0[46]|RF-BUS-0[12]" 15*.md` → ok.
- T5 — criado `23-contas-a-pagar.md` (cabeçalho, Objetivo, Dados, RN-CPG-01 a 06, RF-CPG-01 a 03, seção Menu com a regra da #795, Pronto quando) — prova: `grep -o "**R[NF]-CPG-0[1-6].**"` → seis RN e três RF, uma vez cada.
- T6 — `docs/auditoria/decisoes-canvas.md`: decisões 36 a 47, cada uma com "Substitui:" ou "Não substitui nenhuma decisão"; R1, R3 e as decisões 8, 9, 23 e 34 ganharam nota de substituição — prova: `grep -n "^3[6-9].|^4[0-9]." docs/auditoria/decisoes-canvas.md` → 36 a 47.
- T7 — `docs/design/README.md`: linha `ComingSoon` da tabela retirada; `soon` retirado de Tabs e QuickFilters; `SidePanel` marcado como legado; menu lateral sem "Em breve" e barra de cima com o avatar; regras 1 a 4 de "Regras" ajustadas (a 2 virou a RNF-57); novas seções "Modelos de tela" (Lista, Ficha, Formulário, Gaveta, Janela) e "Variantes"; regra 3 de "Rotas e telas" reescrita (ficha com abas é tela irmã com trilha); "painel lateral" na sombra trocado por "gaveta". `textos.md`: linhas "Mensalidade", "Assinatura" e "Conta a pagar" no vocabulário V1 e a nota que fecha a P10 — prova: `grep -n "Gaveta|Janela|ComingSoon" README.md` → cinco modelos, sem ComingSoon.
- T8 — `AGENTS.md`, regra "Canvas e decisões do dono": saiu "o canvas vence em layout, textos, rótulos, botões, janelas e confirmações" (vira "o padrão do sistema vale mais que o canvas, que é só histórico") e saiu o "Em breve" (vira a RNF-57). Capturas, `visual:canvas`, `limiteCanvas` e autonomias 3 e 4 ficam até a #785 — prova: `grep -n "Em breve|vence em layout" AGENTS.md` → nenhuma linha.
- T9 — `specs/backlog.md`: 24 linhas novas (#781 a #801 e #749, #771, #805), 20 linhas movidas de marco conforme o GitHub, P10 retirada, parágrafo das decisões de 28/11/2026 — prova: script comparando `gh issue list --state open --limit 400` com o backlog → 174 issues abertas, 0 faltando, 0 com marco diferente.
- T10 — busca de contradições: `grep -rn -i "Em breve|painel lateral|um grupo aberto|despesa"` nos arquivos citados. Corrigidas regras vivas fora da lista da issue: `10-cobrancas.md` (Exportar CSV "Em breve" e Estornar desabilitado) e `14-portal-do-aluno.md` ("Baixar imagem" e "Baixar meus dados"/"Excluir minha conta" desabilitados). Linhas restantes e por quê: 00:245 (RNF-57), 01:79 e 08:44 (notas "antes era"), design/README:113 (regra 2 reescrita, cita o termo para proibir), decisões 8, 9, 23, 34 e R3 (histórico com nota de substituição), 36 a 47 (registro da mudança), 89 (aba Em breve de Novidades). Em `docs/design/README.md` e `decisoes-canvas.md` o "um grupo aberto por vez" só resta na decisão 23, com a nota da decisão 40; no README a frase foi reescrita ("os grupos abrem um de cada vez"), mesma regra (D6).

Testes do item: nenhum código muda; provas são as buscas acima. Regressão: não roda (item só de documentos).
Desvios: (1) o backlog tinha mais marcos diferentes do GitHub do que a issue citava (#627, #631, #633 a #635, #639, #640, #655, #657, #658, #660, #661 em Sprint 10.5 e #135 a #138, #142 em Sprint 18); todos foram alinhados ao GitHub (D5) e as da Sprint 10.5 ficaram depois da #659 e antes da #122, com a #658 antes da #655. (2) RNF-27 foi reescrita porque citava o painel lateral e contradizia a RNF-59. (3) RF-ACE-10 é código novo, para o menu do avatar. (4) RF-BUS e RF-AJU foram para o `15` (D2).
Referências visuais: nenhuma (só documentos).
Não é do item: nenhum arquivo fora de `docs/`, `AGENTS.md`, `specs/`. Observação: `RN-ACE-26` (convite do portal por link, #730) ainda não existe em `02`; fora do escopo.

## Verificação

### Rodada 1 — OK — 2026-11-30, estado dc3fe09c7d69a448bd8f8231b743d2580c082dee

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `00`: sem "despesas da academia"; RNF-57 a RNF-60 nas linhas 245 a 248, depois da RNF-56, cada uma com a decisão de 28/11/2026 |
| CA2 | PASSOU | `02`: RN-ACE-27 (chave, só Coordenador, +R$ 50/mês, RN-ACE-24, RN-ASS-23); RF-ACE-05 e parágrafo do Professor citam a moldura do portal; RF-ACE-10 lista os seis itens do avatar |
| CA3 | PASSOU | `08` RF-ALU-03 em `/alunos/:id` com trilha ("painel lateral" só na nota "antes era"); `09` RF-MAT-06 com colunas, 200 linhas, tudo ou nada e "Cadastro incompleto" |
| CA4 | PASSOU | `01`: RF-ORG-01 com a aba Regras agrupada (Cobrança, Alunos, Aulas experimentais); RF-ORG-02 com linha clicável e "⋯" com Desativar; RF-ORG-09 sem abas "Em breve" |
| CA5 | PASSOU | `13`: RN-NOT-06 a 08, RF-COM-02 em cascata com "Vai para 42 alunos de ...", RF-NOT-01 com Anteriores; RF-POR-01 diz que não há sino no portal |
| CA6 | PASSOU | `14` RF-POR-01: abas por papel e "Não há rodapé" |
| CA7 | PASSOU | `15`: RF-BUS-01/02, RF-AJU-04 com três abas (Em breve único lugar), RF-AJU-06 (10 a 1000, 10 por dia, cinco situações) |
| CA8 | PASSOU | `23`: RN-CPG-01 a 06 e RF-CPG-01 a 03, uma definição cada; texto da RN conferido com a #792 (igual, sem regra nova); seção Menu da #795; Objetivo, Requisitos, Pronto quando |
| CA9 | PASSOU | `decisoes-canvas.md`: decisões 36 a 47, todas com "Substitui"/"Não substitui" |
| CA10 | PASSOU | README de design: cinco modelos, Variantes, regra 3 de rotas, regra 2 sem "desabilitado com Em breve", sem `ComingSoon`; `textos.md` com Mensalidade e Assinatura |
| CA11 | PASSOU | `AGENTS.md`: `git diff` mostra só o trecho do canvas/Em breve; `grep "vence em layout\|ComingSoon"` vazio; o resto da regra fica para a #785 |
| CA12 | PASSOU | 174 issues abertas no GitHub, todas com linha no backlog e marco igual ao do GitHub (script); P10 só em texto histórico, fora da tabela de pendências |
| CA13 | PASSOU | `grep -rni` nos arquivos citados: só RNF-57, aba Em breve de Novidades, notas "antes era", histórico das decisões 8, 9, 23, 34, R3 e 36 a 47; `99-de-para*.md` é histórico (fora do escopo) |

Comandos: `git diff --stat` do ponto de partida (16 arquivos, só Markdown); `grep` por critério; comparação `gh issue list --state open` x `specs/backlog.md` (0 faltando, 0 com marco diferente); `git diff --check` limpo. Regressão: não se aplica (item só de documentos, nenhum código muda).
Achados:
- sugestão, especificação, `docs/design/README.md` linha 85 e `99-de-para-codigos.md` — "painel lateral" resta como legado/histórico, correto; nada a fazer.
- sugestão, processo, `docs/plano-de-sprints.md` — a Sprint 15 pode precisar de atualização para Contas a pagar (já anotado como fora do item).

## Entrega

Só documentos: especificação (`00`, `01`, `02`, `08`, `09`, `10`, `13`, `14`, `15`, `23` novo), `docs/auditoria/decisoes-canvas.md` (decisões 36 a 47), `docs/design/README.md` e `textos.md`, `AGENTS.md` (uma linha da regra do canvas) e `specs/backlog.md` (24 issues novas, 20 movidas de marco conforme o GitHub, P10 fechada).

Verificação: rodada 1 OK no estado `dc3fe09c`, critérios CA1 a CA13 passaram. Nenhum código muda; regressão não se aplica.

Decisões que quem ler precisa saber: RNF-27 reescrita (citava o painel lateral); RF-ACE-10 é código novo (menu do avatar); RF-BUS e RF-AJU ficaram no `15`; marcos de 15 issues alinhados ao GitHub (lista no backlog).

Limitações: `RN-ACE-26` (convite do portal por link, #730) não existe ainda em `02`; fora do escopo. A #785 ainda tem que trocar o trecho do `AGENTS.md` que ficou para ela (capturas, `visual:canvas`, `limiteCanvas`).
