# 21 · Relatórios

Entrega 1 (o resumo financeiro do mês e os recebimentos do dia já existem antes, em `10` e `15`) · Fase 21 · Depende de: 09 a 12, 20 · Código: REL

## Objetivo

Mostrar o andamento da academia ao longo do tempo, com números que batem com as telas de operação.

## Regras

- **RN-REL-01.** Relatórios são só de leitura e mostram números somados. Nenhum dado pessoal, exceto o recorte "cancelado no período por pessoa" da equipe.
- **RN-REL-02.** Período por atalhos (este mês, mês passado, últimos 3, 6 e 12 meses, ano atual) ou intervalo livre. Cada número mostra a variação contra o período anterior de mesmo tamanho ("+8% vs. setembro").
- **RN-REL-03.** O mês em andamento aparece marcado, para não ser lido como fechado.
- **RN-REL-04.** Cada relatório tem gráfico e tabela com a mesma informação. Os gráficos são legíveis sem depender de cor.
- **RN-REL-05.** Saiu em 30/12/2026 (issue #1268): não há números somados nem comparados entre unidades; Coordenador e Administrador veem os da academia (o faturamento, RN-ACE-32). O código fica para as issues antigas acharem a regra.
- **RN-REL-06.** O Professor vê só o próprio resumo: aulas dadas, cobertas como substituto e canceladas. Sem valores.
- **RN-REL-07.** Todo relatório tem "Exportar CSV".

## Relatórios

- **RF-REL-01. Financeiro:** recebido (pela data do pagamento, batendo com o extrato), com opção "por competência" (mês de referência); a receber; em atraso no fim de cada mês; cancelado no período, por pessoa; recebimentos por meio; benefícios concedidos (quantidade e valor que deixou de entrar).
- **RF-REL-02. Alunos:** alunos ativos no fim de cada mês; entradas, saídas com motivos e saldo; taxa de evasão (percentual dos ativos no início do mês que saíram no mês); origem ("Como conheceu", link da academia, diretório); distribuição por modalidade, turma, nível, faixa etária e sexo/gênero (quando informado); tempo médio de permanência.
- **RF-REL-03. Aulas experimentais:** pedidos, agendadas, realizadas, não compareceu, matrículas geradas, taxa de conversão, por origem e por modalidade.
- **RF-REL-04. Aulas:** aulas dadas, canceladas (com motivos) e substituições, por professor e por turma. Sem presença.

## Pronto quando

- Os números de um mês batem com Cobranças, Alunos e Agenda.
- O Professor não vê nenhum relatório além do próprio resumo.
