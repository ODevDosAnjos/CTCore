# 888 — Especificação: decisões de 09 a 11/12/2026 (retorno de uso, Sprints 11.5 e 11.6)

Origem: issue #888 (Sprint 11.5 · Moldura e modelos, item P1 do plano de 10/12/2026; módulo: base). Branch: `item/888-especificacao-decisoes-dez-2026`.

Tempos: especificar 8 · construir 14 (1 correção) · verificar 12 (regressão 0; 2 rodadas) · entregar 4

## 1. Objetivo

Registrar nos documentos as decisões do dono de 09, 10 e 11/12/2026 (rodadas 1 a 4 e revisão da Sprint 11), para as issues das Sprints 11.5 e 11.6 nascerem de uma especificação sem contradição. Cada regra nova ou alterada leva "(Decisão do dono de DD/12/2026)". Entram também as regras gerais de tela R1 a R14 (guia de design e checagem obrigatória da `verificar` no `AGENTS.md`) e as jornadas de ponta a ponta com a issue que cria cada uma.

Fora do escopo: qualquer código de produto, teste, OpenAPI, MSW, tradução ou tela; os modelos de tela do canvas (`docs/design/canvas/Modelo*.dc.html`, já aprovados e commitados); a regra das taxas e do WhatsApp (já em RN-PAG-05, RNF-42 e decisão 49, `#875` e parada da Sprint 11); alterar issues, marcos ou etiquetas.

Telas que este item pode mudar: nenhuma (só documentos).

## 2. Requisitos

- R1 (D1): `docs/auditoria/decisoes-canvas.md` ganha a seção "Decisões de 09 a 11/12/2026" com as decisões 50 em diante, uma por assunto, cada uma dizendo o que substitui (RF-ORG-05 e RNF-58; RF-ACE-05 e RN-COM-01; RF-MAT-04; RF-AGE-04 e RF-AGE-05; RN-MAT-24; RF-COB-03; RF-ORG-10; RF-COM-03 e RN-COM-12; RN-MAT-21 e RN-MAT-14; RF-ORG-01; RN-BEN-09; RN-PLA-02 e RF-PLA-02; RN-TUR com horário por dia; RN-ORG-15 e o nome curto; RF-ORG-04 com fuso e Divulgação).
- R2 (D2): `00-visao-geral.md`: RNF-57 ampliada pela R10; ViaCEP como exceção da tabela de conexões externas; remuneração de professor sai do fora de escopo, só os dois tipos (fixo mensal e variável), com "por aula dada" continuando fora.
- R3 (D2): `01-organizacao-e-isolamento.md`: seletor de unidade no menu lateral (RF-ORG-05, RNF-58 mantida); RF-ORG-09 sem Visão geral; RF-ORG-10 sai; RF-ORG-01 com opções prontas e sem a aba Textos; RF-ORG-02 sem Nome curto; RN-ORG-15 fora da 1.0; RF-ORG-04 com abas Dados (sem fuso, que passa a vir do estado, e sem "Vale para todas as unidades"), Modalidades, Recebimento (antes Cobrança) e Regras (Lembretes, Pedidos pelo portal, Permissões do Professor); Divulgação sai.
- R4 (D2): `02-contas-e-acesso.md`: RF-ACE-05 sem "Enviar comunicado" e sem a permissão.
- R5 (D2): `05-professores.md`: sem "Apresentação (Diretório)" na 1.0; remuneração (rodada 1, item 10).
- R6 (D2): `06-turmas-e-agenda.md`: Evento com tipos Aula, Seminário, Reunião, Recesso, Outro (sem Exame de faixa), no lugar de Aula avulsa (RF-AGE-04); Recesso no lugar de Feriados e Recessos, cancelando aulas e avisando na hora e na véspera (RF-AGE-05, RN-AGE-09, RN-AGE-11); Reunião só para a equipe; Seminário só agenda e aviso; turma com um horário só para os dias escolhidos e nome gerado "Jiu-Jitsu · Infantil · Seg, Qua e Sex 18h"; grade sempre visível, com "Hoje" e setas.
- R7 (D2): `07-planos-e-beneficios.md`: frequência de 1x a 6x (segunda a sábado) mais Livre, limitada aos dias com turma da modalidade na unidade (RN-PLA-02, RF-PLA-02); "Desconto Familiar" no lugar de "Família" (RF-BEN-02, RN-BEN-09).
- R8 (D2): `08-alunos-e-responsaveis.md`: lista com "Modalidades e Faixa"; ficha em cartões, Responsáveis só para menor, benefícios ativos no Financeiro.
- R9 (D2): `09-matricula.md`: RN-MAT-24 com rascunho guardado pelo CPF sem criar o aluno; etapas Aluno, Modalidades (Unidade, Modalidade, Turma, Plano, Benefício em cascata), Resumo e Conclusão; campos por blocos; sem foto, "Como conheceu" e "Unidade de cadastro"; CEP pelo ViaCEP com digitação à mão se cair; RF-MAT-04 (troca de turma e de plano com confirmação e aplicação automática; nova modalidade abre o fluxo e o pedido só fica Aprovado ao concluir); RN-MAT-21 e RN-MAT-14 com cabeçalho automático (unidade, razão social, CNPJ, endereço), sem campos `{…}` nem versões na tela, "Salvar e publicar", versão guardada para o aceite (RN-MAT-12).
- R10 (D2): `10-cobrancas.md`: menu Financeiro (Cobranças, Em atraso, Recebimentos, Contas a pagar, Planos e Benefícios); RF-COB-03 sai e a linha "Previsto para o dia 1º" vai para o Início; RF-COB-02 (renegociação) em tela simples, com parcelas e sem "(Novo Valor e Vencimento)"; gaveta sem "Enviar lembrete" e com os avisos enviados; RF-COB-06 com "Enviar lembrete por e-mail" em lote só em Em atraso (os automáticos param 10 dias depois do vencimento); RF-COB-08 como Recebimentos, com filtro de período; totais acima da tabela; bloqueio por atraso com 15, 30, 45, 60 ou "Outro" e acesso de ex-aluno com 3, 6 ou 12 meses, se a regra estiver neste arquivo (senão, no arquivo que a tem).
- R11 (D2): `13-comunicacao-e-notificacoes.md`: Comunicados em Operação (Agenda, Turmas, Pedidos, Comunicados), grupo Comunicação sai do menu; RF-COM-03 (Textos) sai; comunicado sem imagens; RN-COM-01 sem o Professor; aula cancelada continua avisando por e-mail; aba Envios (todo e-mail enviado, "Enviado" ou "Não entregue", "Lido no portal" nos comunicados, mesma lista filtrada na ficha do aluno, sem rastrear abertura; Sprint 13).
- R12 (D2): `14-portal-do-aluno.md`: Minha conta com a aba "Meus dados" (junta Minhas informações); aceite de vários termos com uma caixa por termo e "Aceitar todos".
- R13 (D2): `15-inicio-atencao-e-busca.md`: Início do Coordenador (#923) e do Administrador (#924: aulas de hoje, recebido hoje, vencem hoje, "Precisa de atenção", aniversariantes numa linha); busca na Sprint 13 (#125, #126), barra do topo sem busca até lá.
- R14 (D3): decisões sem arquivo próprio entram onde cabem, com data: cache no navegador (TanStack Query) e sem Redis; banco no Supabase, região us-west-2; Seminário na 1.0 só agenda e aviso; encaixe das Sprints 11.5 e 11.6 antes da 12 com a parada no meio; WhatsApp fora do código na 11.5 (#898) e taxas na 11.6 (#919); RN-COM-10 da #885 conferida com e-mail real na #176; aviso de pagamento em duplicidade e de pagamento sem baixa na 11.6 (#922). Cada uma na decisão do assunto em `decisoes-canvas.md` e, quando é regra de produto, no arquivo da especificação.
- R15 (D4): `docs/design/README.md` traz R1 a R14 (seção própria "Regras gerais de tela") e atualiza os modelos de Lista, Ficha, Formulário, Gaveta, Janela e Etapas pelos modelos aprovados (`Modelo*.dc.html`), com o movimento da #896.
- R16 (D4): `AGENTS.md` ganha R1 a R14 como checagem obrigatória da `verificar` em todo item que cria ou muda tela, e a regra de que cada defeito achado pelo dono vira teste de jornada na issue que o corrige.
- R17 (D5): `docs/plano-de-sprints.md`, "Fluxos críticos de ponta a ponta", lista as 11 jornadas, cada uma com a issue que a cria (#892, #897, #900, #894, #903, #908, #909, #918, #917).
- R18: nenhuma regra antiga contradiz as novas: a busca por "Aula avulsa", "Feriados e Recessos", "Enviar comunicado", "Visão geral", "Textos", "Prévia", "Nome curto", "fuso", "Família", "imagem" e "Comunicação" não deixa ocorrência que diga o contrário (D6).
- R19: os arquivos de apoio que repetem as regras trocadas (`98-casos-de-uso.md`, `99-de-para.md`, `99-de-para-codigos.md`, `docs/auditoria/plano-de-issues.md`) são ajustados só onde dizem o contrário; histórico (decisões antigas, `specs/itens/`, `specs/revisoes/`, canvas) não é reescrito.

## 3. Critérios de aceite

- CA1 (R1): `decisoes-canvas.md` termina com a seção de 09 a 11/12/2026, decisões numeradas de 50 em diante, uma por assunto, cada uma com "Substitui:" citando os códigos listados em R1 e a data "Decisão do dono de DD/12/2026".
- CA2 (R2 a R13): cada arquivo citado traz as regras de sua lista, com a data entre parênteses nas regras novas ou alteradas, e mantém o formato do arquivo (códigos RN/RF/RNF existentes, sem renumerar; regra nova usa o próximo número livre do grupo).
- CA3 (R18): `grep -rniE "Aula avulsa|Feriados e Recessos|Enviar comunicado|Visão geral|Prévia|Nome curto|Família"` em `docs/especificacao` e `docs/design/README.md` só acha ocorrência que descreve a regra nova ou a substituição ("antes ...", "sai"); a revisão manual de "Textos", "fuso", "imagem" e "Comunicação" não acha regra antiga viva.
- CA4 (R15): `docs/design/README.md` lista R1 a R14 completas e os modelos atualizados, sem contradizer a regra 3 de "Rotas e telas" (RNF-59) nem a vitrine.
- CA5 (R16): `AGENTS.md` cita R1 a R14 (apontando para o guia de design, sem copiar o texto) como checagem da `verificar` e a regra do teste de jornada.
- CA6 (R17): a tabela de fluxos críticos tem as 11 jornadas, na coluna "Sprint" com a issue (ou "11.5"/"11.6" com a issue), sem apagar as linhas atuais.
- CA7 (R2 a R19): nenhum arquivo fora de `docs/`, `AGENTS.md` e `specs/itens/888-*.md` muda; `git diff --stat` não toca `backend/`, `frontend/`, `infra/` nem `docs/openapi.yaml`.
- CA8: nenhuma regra nova cita fornecedor (a regra das conexões) fora do ViaCEP na exceção da tabela de conexões, e nenhum texto de tela novo vira regra com WhatsApp, boleto ou taxa repassada (RNF-42, RN-PAG-05).

## 4. Plano técnico

- Dados, API, Interface, Segurança: não mudam (só documentos).
- Arquivos (todos vistos no repositório): `docs/auditoria/decisoes-canvas.md` (última seção hoje: "Decisões de 28/11/2026", decisões até 49); `docs/especificacao/00-visao-geral.md`, `01`, `02`, `05`, `06`, `07`, `08`, `09`, `10`, `13`, `14`, `15`; `docs/design/README.md` (seções "Regras", "Modelos de tela", "Rotas e telas"); `AGENTS.md` (seção "Regras que valem para todo item"); `docs/plano-de-sprints.md` (tabela "Fluxos críticos de ponta a ponta"). Apoio, só se disserem o contrário: `98-casos-de-uso.md`, `99-de-para.md`, `99-de-para-codigos.md`, `docs/auditoria/plano-de-issues.md`.
- Ocorrências já achadas por busca: "Aula avulsa" em `06` (3), `13` (1); "Feriados e Recessos/recessos" em `00`, `02`, `06`, `13`, `plano-de-sprints.md`; "Enviar comunicado" em `02` (2), `14`, `design/README.md`; "Visão geral" em `00`, `01` (2), `99-de-para.md`, `plano-de-sprints.md`; "Textos" em `00` (3), `01`, `13`, `99-de-para-codigos.md`, `AGENTS.md`; "Prévia" em `10` (2), `99-de-para-codigos.md`; "Família" em `07`; "fuso" em `00`, `01`, `06`, `08`, `10`, `12`, `14`, `design/README.md`, `AGENTS.md`; "Nome curto" não tem ocorrência com maiúscula (RN-ORG-15 usa "nome curto").
- Modelos aprovados a ler para o guia: `docs/design/canvas/ModeloBarra`, `ModeloFicha`, `ModeloFormularioProfessor`, `ModeloGaveta`, `ModeloJanela`, `ModeloListaAlunos`, `ModeloListaCobrancas`, `ModeloMatriculaAluno`, `ModeloMatriculaModalidades`, `ModeloMenu`, `ModeloInicioAdministrador`, `ModeloInicioCoordenador` (`.dc.html`, só leitura).
- Reuso: o formato "Decisões de DD/MM/2026" de `decisoes-canvas.md`; a seção "Decisões do dono depois da versão 1.2" de `plano-de-sprints.md`, se a decisão pedir registro lá.
- Riscos: contradição esquecida em arquivo de apoio (CA3 pega por busca); regra de negócio inventada ao preencher o que a issue não diz (D7); renumerar RN/RF e quebrar referência de issue e `99-de-para-codigos.md` (não renumerar); `AGENTS.md` ficar longo (só uma regra curta, o texto das R1 a R14 mora no guia).

## 5. Tarefas

Item único com etapas, na ordem; cada tarefa termina com a prova de busca dela.

- [x] T1: `decisoes-canvas.md`, decisões 50 em diante (R1, R14) — cobre CA1, CA8 — prova: `grep -c "Decisão do dono de 1[01]/12/2026\|Decisão do dono de 09/12/2026" docs/auditoria/decisoes-canvas.md` e leitura da seção
- [x] T2: `00-visao-geral.md`, `01`, `02`, `05` (R2 a R5) — cobre CA2, CA3 — prova: `grep -rniE "Visão geral|Nome curto|Enviar comunicado|Textos|fuso" docs/especificacao/00-visao-geral.md docs/especificacao/01-organizacao-e-isolamento.md docs/especificacao/02-contas-e-acesso.md docs/especificacao/05-professores.md`
- [x] T3: `06`, `07`, `08` (R6 a R8) — cobre CA2, CA3 — prova: `grep -rniE "Aula avulsa|Feriados e recessos|Família|Exame de faixa" docs/especificacao/06-turmas-e-agenda.md docs/especificacao/07-planos-e-beneficios.md docs/especificacao/08-alunos-e-responsaveis.md`
- [x] T4: `09`, `10` (R9, R10) — cobre CA2, CA3 — prova: `grep -rniE "Prévia|RF-COB-03|Novo Valor|foto|Como conheceu|Unidade de cadastro" docs/especificacao/09-matricula.md docs/especificacao/10-cobrancas.md`
- [x] T5: `13`, `14`, `15` (R11 a R13) — cobre CA2, CA3 — prova: `grep -rniE "Aula avulsa|Enviar comunicado|Textos|imagem|Comunicação" docs/especificacao/13-comunicacao-e-notificacoes.md docs/especificacao/14-portal-do-aluno.md docs/especificacao/15-inicio-atencao-e-busca.md`
- [x] T6: `docs/design/README.md` (R1 a R14 e modelos atualizados) e `AGENTS.md` (checagem e teste de jornada) (R15, R16) — cobre CA4, CA5 — prova: `grep -c "^- \*\*R[0-9]*\." docs/design/README.md` dá 14 (ou o formato escolhido em D4) e `grep -n "R1 a R14" AGENTS.md`
- [x] T7: `docs/plano-de-sprints.md`, jornadas (R17) — cobre CA6 — prova: `grep -c "#892\|#897\|#900\|#894\|#903\|#908\|#909\|#918\|#917" docs/plano-de-sprints.md`
- [x] T8: varredura final de contradição nos arquivos de apoio e em todo `docs/especificacao` (R18, R19) e conferência do diff (CA3, CA7) — prova: o `grep -rniE` de CA3 e `git diff --stat origin/dev | grep -E "backend/|frontend/|infra/|openapi"` sem saída

## 6. Decisões

- D1: uma decisão numerada por assunto, de 50 em diante, em seção "Decisões de 09 a 11/12/2026" (sem uma por rodada), porque a regra é consultada por assunto e a rodada vai na data. Alternativa: uma por rodada, que misturaria assuntos.
- D2: cada regra mora no arquivo do assunto e a decisão em `decisoes-canvas.md` aponta para o código que substitui; o texto antigo é trocado, não duplicado, e fica a marca "(Decisão do dono de DD/12/2026)". Códigos RN/RF existentes não são renumerados; saída de regra vira "Saiu em DD/12/2026 (decisão N)" em uma linha, para as issues antigas continuarem achando o código. Alternativa: apagar a regra, que quebraria referências de issues e do `99-de-para-codigos.md`.
- D3: decisões que não são regra de produto (cache no navegador, Redis fora, banco no Supabase em us-west-2, ordem das sprints, D1 a D3 da revisão da Sprint 11) entram só em `decisoes-canvas.md`, e o que tem texto de regra também no arquivo do assunto.
- D4: R1 a R14 ganham seção própria no `docs/design/README.md` ("Regras gerais de tela"), com o texto da issue; o `AGENTS.md` só diz que a `verificar` confere R1 a R14 e aponta para lá, para o texto ter um dono só. Alternativa: copiar o texto nos dois lugares, que divergiria.
- D5: as jornadas entram na tabela existente de "Fluxos críticos", com a issue na coluna "Sprint" (por exemplo "11.5 · #900"), sem mudar a regra de que cada fluxo roda em todo PR dali em diante.
- D6: "Pronto quando" de contradição vale para a especificação viva (`docs/especificacao`, design, `AGENTS.md`, plano). Decisões antigas de `decisoes-canvas.md`, `specs/` e canvas são histórico e ficam como estão; a nova decisão diz o que substitui.
- D7: onde a issue diz só o resultado e não o texto da regra (ex.: "Insumo" do Início do Administrador, ordem exata das colunas), o arquivo registra o que a issue diz e remete à issue de tela (#923, #924 etc.), sem inventar regra. O que for lacuna de negócio fica anotado no arquivo do item na construção, sem parar.
- Suposição: as issues citadas (#892, #894, #896, #897, #898, #900, #903, #908, #909, #917, #918, #919, #922, #923, #924) existem como a #888 diz; não foram abertas uma a uma aqui. Se algum número estiver errado, a tabela de jornadas e as remissões mudam na construção.
- Suposição: RN-ORG-15, RF-ORG-10 e RF-COB-03 "saem" como regra riscada com remissão (D2), não como arquivo apagado; se o dono quiser apagar, muda só o texto.

## Construção

- T1: `docs/auditoria/decisoes-canvas.md`, decisões 50 a 71 · `grep -c "Decisão do dono de 1[01]/12/2026\|Decisão do dono de 09/12/2026"` · 22 (cada decisão com data e o que substitui).
- T2: `00`, `01`, `02`, `05`, `23` · `grep -rniE` dos termos antigos · só restam as notas "Saiu" e o título "Visão geral da plataforma" do `00`.
- T3: `06`, `07`, `08` · mesma varredura · só restam notas de substituição ("antes Aula avulsa").
- T4: `09`, `10`, `12` · mesma varredura · RF-COB-03 virou "Saiu em 09/12/2026".
- T5: `13`, `14`, `15`, mais notas em `02` e `20` · mesma varredura · RN-COM-12 e RF-COM-03 viraram "Saiu"; RF-COM-04 (Envios) nova.
- T6: `docs/design/README.md` e `AGENTS.md` · `grep -c "^- \*\*R[0-9]*\." docs/design/README.md` = 14; `grep -n "R1 a R14" AGENTS.md` acha a regra.
- T7: `docs/plano-de-sprints.md` · `grep -c "#892\|#897\|#900\|#894\|#903\|#908\|#909\|#918\|#917"` = 11 (as 11 jornadas).
- T8: varredura global · `git status --short` sem `backend/`, `frontend/`, `infra/` nem `docs/openapi.yaml`; arquivos de apoio (`98`, `99`) sem texto contrário.

Testes do item: só as provas por `grep` acima; não há código.

Desvios:
- Decisões sem rodada declarada na issue (nome curto, Visão geral, fuso, Divulgação e outras) levam a data 10/12/2026.
- RN-PRO-10 entrou antes da RN-PRO-09; RN-MAT-25 e RN-AGE-14 são os próximos números livres do grupo.
- O título "Visão geral da plataforma" do `00` permanece (é o nome do documento, não a tela removida).
- Divulgação sai da unidade; o destino do conteúdo (links de aula experimental, autocadastro, limite) ficou para a issue de tela (D7), com nota em `20`.
- A linha da matriz de permissões "Eventos da agenda" no `02` não detalha que o Professor só cria Evento do tipo Aula (isso está na RN-AGE-07 do `06`).

Não é do item: nada novo.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-11, estado 4426f1e880b42123ee7ee02ac7c3d63fbf36372d

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `grep -c "Decisão do dono de 1[01]/12/2026\|...09/12/2026" decisoes-canvas.md` = 22; decisões 50 a 71, cada uma com "Substitui:" ou nota de decisão sem regra (69) |
| CA2 | PASSOU | diff lido nos 17 arquivos; datas nas regras novas, códigos não renumerados (RN-MAT-25, RN-AGE-14, RN-PRO-10 são números livres) |
| CA3 | NÃO PASSOU | `grep -rniE` de CA3 acha `00-visao-geral.md:38` ("nome curto ... que o Coordenador pode ajustar uma vez") e `98-casos-de-uso.md:103` ("abre a prévia do próximo dia 1º"), que dizem o contrário das regras novas (RN-ORG-15, RF-COB-03) |
| CA4 | PASSOU | `grep -c "^- \*\*R[0-9]*\." docs/design/README.md` = 14; seção "Regras gerais de tela" presente |
| CA5 | PASSOU | `AGENTS.md:103` cita "R1 a R14", aponta para o guia e traz a regra do teste de jornada |
| CA6 | PASSOU | `grep -c` das 9 issues em `plano-de-sprints.md` = 11 linhas (11 jornadas), linhas antigas mantidas |
| CA7 | PASSOU | `git diff --stat` só em `docs/`, `AGENTS.md` e `specs/itens/888-*.md`; nenhuma linha de backend/frontend/infra/openapi |
| CA8 | NÃO PASSOU | ViaCEP aparece fora da exceção da tabela de conexões: `09-matricula.md` RN-MAT-25 e decisão 54 de `decisoes-canvas.md` |

Comandos: os `grep` de CA1, CA3, CA4, CA5, CA6, CA7 acima (resultados na tabela); `git diff` do estado vs. `origin/dev` lido por arquivo. Sem código: não há teste, lint nem build a rodar (regressão da verificação não se aplica). Visual: não se aplica (nenhuma tela). Instáveis: nenhum.

Achados:
- obrigatório, código, `docs/especificacao/00-visao-geral.md` linha 38 (tabela de domínios) — esperado: sem "nome curto" que o Coordenador ajusta (RN-ORG-15 saiu em 10/12/2026: a unidade não tem nome curto nem endereço público derivado); observado: "`{unidade}` é um nome curto gerado do nome da unidade ..., que o Coordenador pode ajustar uma vez"; o mesmo `{unidade}` segue nas URLs de `20-aula-experimental-e-autocadastro.md` (linha 13 e a de Autocadastro) sem definição; evidência: grep de CA3; corrigir: trocar a frase por nota coerente com RN-ORG-15 (o identificador da URL pública é definido na issue de tela, D7) e conferir as duas URLs de `20`.
- obrigatório, código, `docs/especificacao/98-casos-de-uso.md` UC-12 passo 2 — esperado: sem a prévia (RF-COB-03 saiu em 09/12/2026; a linha "Previsto para o dia 1º" está no Início); observado: "O Administrador abre a prévia do próximo dia 1º e ajusta o que precisar"; evidência: grep de CA3 e R19 (arquivo de apoio que diz o contrário); corrigir: reescrever o passo (ver "Previsto para o dia 1º" no Início e ajustar benefício ou cancelar pela cobrança). Ajustar também `99-de-para.md` linha 22 ("Geração automática com prévia") e a nota de `99-de-para-codigos.md` G:RF-MEN-07 ("com prévia"), que mapeiam para a regra que saiu.
- obrigatório, código, `docs/especificacao/09-matricula.md` RN-MAT-25 e `docs/auditoria/decisoes-canvas.md` decisão 54 — esperado (CA8): ViaCEP só na exceção da tabela de conexões do `00`; observado: RN-MAT-25 diz "(ViaCEP, conexão liberada na Sprint 11.5 ...)" e a decisão 54 diz "endereço pelo CEP (ViaCEP)"; corrigir: trocar por "serviço de endereço pelo CEP (conexão da tabela do `00` §9)" nos dois lugares.
- sugestão, código, `00-visao-geral.md` RNF-46, RNF-47 e RNF-53 — ainda listam "dias sem aula, aulas avulsas" como registros; hoje são Recesso e Evento (RF-AGE-04, RF-AGE-05). Atualizar os nomes.

### Correção da rodada 1

Causa da rodada: `produto` (contradição esquecida em texto de apoio).
- CA3, `00` linha 38: "nome curto" trocado por nota coerente com RN-ORG-15 (identificador da URL fica para a issue de tela; as URLs de `20` já remetem a ela) — arquivos: `docs/especificacao/00-visao-geral.md` — prova: `grep -rniE "nome curto" docs/especificacao` → só as notas de saída da RN-ORG-15.
- CA3/R19, UC-12 e de-para: prévia removida — arquivos: `98-casos-de-uso.md`, `99-de-para.md`, `99-de-para-codigos.md` — prova: `grep -rniE "prévia do próximo|com prévia\."` → sem ocorrência.
- CA8, ViaCEP fora da exceção — arquivos: `09-matricula.md` (RN-MAT-25), `docs/auditoria/decisoes-canvas.md` (decisão 54) — prova: `grep -rn ViaCEP docs/especificacao` → só `00` §9 (exceção da tabela).
- Sugestão aplicada: RNF-46, RNF-47 e RNF-53 do `00` agora dizem recessos/eventos/recesso — prova: `grep -n "dias sem aula\|aulas avulsas"` no `00` → sem ocorrência.
- Conferência: `git diff --stat origin/dev | grep -E "backend/|frontend/|infra/|openapi"` → sem saída.

### Rodada 2 — OK — 2026-12-11, estado a814ac5573e5c650c11e326a872ce6c3b1e0253f

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU (mantido da rodada 1) | `grep -c` das datas em `decisoes-canvas.md` = 22; a decisão 54 mudou e foi relida |
| CA2 | PASSOU (mantido da rodada 1) | correção só tocou 00, 09, 98, 99, 99-codigos |
| CA3 | PASSOU | `grep -rniE` de CA3 em `docs/especificacao` e `design/README.md`: todas as ocorrências são notas de substituição ("antes", "saiu"), o título do `00`, "Toda a família" ou outro sentido ("prévia de link", "prévia" de importação, "Prévia de destinatários"); "nome curto" só nas notas da RN-ORG-15 (00:38, 01:64, 01:71); "prévia do próximo", "com prévia", "dias sem aula" e "aulas avulsas" no 00 sem ocorrência viva |
| CA4 | PASSOU (mantido) | `grep -c "^- \*\*R[0-9]*\."` = 14 |
| CA5 | PASSOU (mantido) | `AGENTS.md` cita R1 a R14 |
| CA6 | PASSOU (mantido) | `grep -c` das 9 issues = 11 |
| CA7 | PASSOU | `git diff --stat` base..estado: `grep -E "backend/\|frontend/\|infra/\|openapi"` sem saída; 23 arquivos, todos em `docs/`, `AGENTS.md` e `specs/itens/888-*` |
| CA8 | PASSOU | `grep -rniE viacep docs AGENTS.md`: só `00-visao-geral.md:160` (exceção da tabela); RN-MAT-25 e decisão 54 agora dizem "serviço de endereço pelo CEP" |

Comandos: os `grep` acima e `git diff --stat` base..estado. Sem código: sem teste, lint nem build (regressão da verificação não se aplica); visual não se aplica. Instáveis: nenhum.
Achados da rodada 1: os 3 obrigatórios conferidos como corrigidos (00:38, UC-12/de-para, ViaCEP); a sugestão de RNF-46/47/53 também aplicada.
Achados: nenhum obrigatório. Sugestões: nenhuma nova.

## Entrega

Item só de documentação: 23 arquivos em `docs/` (especificação, decisões de canvas, design, plano de sprints), `AGENTS.md` e este arquivo. Nenhum código, migração, seed ou contrato OpenAPI mudou.

O que muda: decisões do dono de 09 a 11/12/2026 (decisões 50 a 71 do `decisoes-canvas.md`) entram na especificação. Saem: prévia do dia 1º (RF-COB-03), Visão geral, nome curto da unidade (RN-ORG-15, fora da 1.0), aula avulsa, dias sem aula e a aba Divulgação. Entram: Recesso, Evento, Envios (RF-COM-04), regras de tela R1 a R14 em `docs/design/README.md` e a regra de rota de jornada em `AGENTS.md`.

Verificação: rodada 2 `OK` no estado `a814ac5573e5c650c11e326a872ce6c3b1e0253f`, com os greps de CA1 a CA8. A rodada 1 caiu em três achados de contradição (00:38, UC-12 e de-para, ViaCEP fora da exceção) e a correção foi aplicada antes da rodada 2. Entre o estado verificado e o atual só este arquivo mudou (tempos e esta seção).

Decisões que quem ler precisa saber: as decisões sem rodada declarada na issue levam a data de 10/12/2026 (ver Desvios). RN-MAT-25 e RN-AGE-14 são os próximos números livres do grupo.

Limitações: a regra de endereço pelo CEP (RN-MAT-25, decisão 54) fica como "serviço de endereço pelo CEP", conexão da tabela do `00` §9; o identificador da URL pública (`{unidade}`) fica para a issue de tela (D7).

Base: `origin/dev` = `60baf202`, sem commit novo desde a criação da branch; regressão não rodada aqui (sem código). Sem PR anterior; o PR é o único deste item.
