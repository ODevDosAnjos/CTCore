# 1288 — Avisos do portal: mostrar também os avisos automáticos

Origem: issue #1288 (RF-POR-06, RN-COM-11). Branch: `item/1288-avisos-automaticos-no-portal`, a partir de `origin/dev` 3b340873.

Tempos: especificar (plano aprovado, feito antes desta branch) · construir 41 (etapas 1 a 4) · verificar (fica no CI) · entregar (sessão principal)

## 1. Objetivo

A aba Avisos do portal mostra, além dos comunicados, os avisos que o sistema gera quando algo acontece: cobrança, lembretes, pagamento, comprovante, valor do plano, aula e turma, pedido, graduação, situação da modalidade e maioridade. Os e-mails de hoje não mudam (quem os retira é a #1289).

Fora do escopo: retirar ou juntar e-mails (#1289), pausa (#1277), notificação no celular (RN-POR-12), avisos do Professor e sino da gestão, `docs/especificacao` e `infra/seed`.

## 2. Requisitos

- R1: cada um dos 21 tipos automáticos é gravado na mesma transação do fato, para quem deve ver e só para ele; sem conta, sem vínculo, sem modalidade ou evento sem turma não dá erro.
- R2: aviso com valor só chega a quem paga; o texto da plataforma nunca traz o nome do aluno.
- R3: a aba junta comunicados e automáticos, com os filtros Todos, Não Lidos, Da Academia, Financeiro e um por modalidade, e o não lido de cada aluno no seletor.
- R4: o contador da aba, o Início e a lista saem da mesma leitura; abrir grava a leitura; "Marcar todos" dispensa os dois tipos.
- R5: o aviso aberto mostra a situação atual da cobrança e o botão que ela permite.
- R6: isolamento por organização (RLS forçada), por conta e por vínculo; automático some 12 meses depois; anonimização apaga os do aluno.

## 3. Critérios de aceite

- CA1 (R1): cada tipo aparece para quem deve e só para ele.
- CA2 (R1): não gera quando não deve (graduação sem "Avisar", turma sem "Avisar", pedido fechado em silêncio, tarefa repetida, operação desfeita).
- CA3 (R4): o contador bate com a lista (um aluno; dois filhos; depois de abrir e de marcar todos; Início e moldura com o mesmo número).
- CA4 (R3): lista em ordem, paginada, com cada filtro e contagem; 12 meses (na véspera aparece, no dia não).
- CA5 (R2, R5): "Pagar" só para quem paga; em conferência, paga e cancelada mudam o botão.
- CA6 (R6): outra academia, conta ou responsável recebem 404; gestão e Professor, 403; RLS nas duas tabelas; contrato e MSW batem.
- CA7 (R4): abrir e marcar todos gravam auditoria uma vez, sem título nem texto.
- CA8 (R6): anonimização, limpeza e desfazer importação com aviso existente.
- CA9 (R3, R5): tela a partir de 360 px, quatro estados, axe nos dois temas, R1 a R15.

## 4. Plano técnico

- Dados: `V152__portal_notice.sql` (`portal_notice` e `portal_notice_recipient`, RLS forçada, `update` só de `read_at` e `dismissed_at`). A V151 é da #1278; o número é fixo.
- Gravar: `notification/PortalNotices` (inserção simples, sem envio) chamado por cada emissor dentro da transação do fato.
- Ler: `student/PortalNoticeReader` (SQL dos automáticos) e `PortalAnnouncements`, `PortalShell`, `PortalHome`.
- API: nenhuma rota nova; filtros `ACADEMY` e `FINANCIAL`, campos `origin`, `category`, `situation`, `action`, `academyCount`, `financialCount`, `students[].unreadCount`.
- Tela: a mesma, com as pílulas novas e o botão da ação (`portalNoticeAction.ts`).

Telas que este item pode mudar: Portal › Avisos (lista e aviso aberto); Portal › Início, só o conteúdo do cartão Avisos; número da aba Avisos; Auditoria, só o texto de duas ações.

## 5. Tarefas

- [x] Etapa 1: V152, tipos, `PortalNotices`, `payerAccount`, limpeza e anonimização (CA2, CA6, CA8).
- [x] Etapa 2: emissores (cobrança, pagamento, aula, pedido, graduação, situação, plano e maioridade) (CA1, CA2).
- [x] Etapa 3: lista, abrir, marcar todos, contador, Início e OpenAPI (CA3 a CA7).
- [x] Etapa 4: simulado, tela, testes, e2e e casos visuais (CA9).

"Feito" quer dizer escrito e compilado; os testes não rodaram local (seção Prova).

## 6. Decisões

As do plano aprovado, todas na opção recomendada:

- D1: o aviso é gravado no fato, na mesma transação; o que desfaz o fato desfaz o aviso.
- D2: fatos anteriores à publicação não são mostrados.
- D3: situação da modalidade do menor vai aos dois responsáveis; o texto não traz valor.
- D4: adulto com responsável ligado: só o aluno; os responsáveis se ele não tem conta.
- D5: pagamento confirmado gera aviso mesmo sem envio do recibo.
- D6: termo pendente e boas-vindas não viram aviso.
- D7: "Da Academia" é só comunicado.
- D8: o cartão do Início mostra os automáticos não lidos.
- D9: o não lido de cada aluno aparece no seletor.
- D10: avisos do filho inativo aparecem quando outro está ativo.
- D11: a ação fica no aviso aberto.
- D12: cobrança paga com lembrete não lido continua não lida.
- D13: automático com 12 meses é escondido e apagado.
- D14: a maioridade entra.

Da construção:

- `action` leva também `studentId`: a tela precisa do aluno para montar o endereço quando não há cobrança única.
- A "Diferença de reajuste" sai como `CHARGE_CREATED`, sem tipo próprio. Os PRs #1301 e #1302 não foram trazidos para a branch.
- Os exemplos do simulado são só do segundo filho e nascem lidos, para o número da aba e as contagens do primeiro cartão não mudarem. No e2e, o número do sino é trocado para provar que abrir o automático o relê.
- Os auxiliares dos testes do portal não criam `account_link` (a suposição do plano não valia): os testes criam o vínculo.
- `contratoConsultas.json` foi ajustado à mão, só o `enum` do filtro, no formato do gerador (`npm run contrato:mock` roda Vitest, que fica para o CI).
- `auditoriaCampos.test.ts` lê o código do servidor e as migrações: os parâmetros de consulta `sid` e `since` entraram em `NOT_FIELDS` e os tipos e categorias de `portal_notice`, que não vão para a auditoria, em `NOT_AUDITED`.

## Construção

Rótulos novos de tipo, categoria, situação e ação em `pt-BR.json`; auditoria "Aviso Aberto no Portal" e "Avisos do Portal Marcados como Lidos".

## Prova

Regime desta rodada: os testes rodam só no CI do PR.

- `test-compile` do back-end (Maven em Docker) → passou depois de cada etapa.
- `npm run lint` e `npm run typecheck` → passaram.
- `bash infra/scripts/numeracao.sh` → passou.
- `npm run test:visual:docker -- --update-snapshots -g "(portal-avisos|portal-aviso-automatico) " --workers=2` → 8 passaram; as 8 imagens foram abertas e conferidas.
- Testes unitários, `*IT`, Vitest, build, e2e e conferência visual sem atualizar → não rodaram local; ficam para o CI.

Referências visuais: `portal-avisos` (4: pílulas novas e dois automáticos na resposta trocada) e `portal-aviso-automatico` (4, caso novo). `portal-aviso-aberto` só ganhou campos na resposta trocada e não foi regerado.
