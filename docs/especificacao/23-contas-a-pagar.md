# 23 · Contas a pagar

Entrega 1 · Fase 23 · Depende de: 01, 02, 10 · Código: CPG

## Objetivo

Deixar a academia registrar o que paga (aluguel, luz, IPTU, pagamento de professor) sem complicar: sem banco e sem conciliação. Mostrar, mês a mês, o que entrou, o que saiu e o que ainda falta pagar. (Decisão do dono de 28/11/2026.)

Não é folha de pagamento: o pagamento de professor é só um lançamento de conta; o sistema não calcula salário nem comissão (`00`, seção Fora do escopo). Quem cadastra o professor com "Valor fixo mensal" ou "Valor variável" (RN-PRO-10) ganha uma conta de remuneração por mês: a fixa com o mesmo valor, a variável como "valor a confirmar", com o valor anterior à vista; remuneração por aula dada continua fora (Decisão do dono de 09/12/2026). A conta é sempre da unidade e o isolamento entre organizações e entre unidades vale como no resto do sistema (`01`). Entra na Sprint 15 · Contas a pagar.

## Dados

- **Conta a pagar:** organização, unidade, descrição, categoria (com o texto, quando for "Outro"), professor (só em "Pagamento de professor"), valor em centavos (vazio enquanto for "valor a confirmar"), vencimento, tipo, observação, situação, conta de origem (a que gerou esta, nas recorrentes), recorrência ativa, quem criou e quando.
- **Pagamento da conta:** data, meio, comprovante (arquivo da organização) e quem registrou.
- **Cancelamento:** motivo e quem cancelou.

Permissão (RF-CPG-01): as rotas de `/payables` usam a linha "Cobranças e pagamentos" da tabela de permissões (Coordenador e Administrador com alcance na unidade).

## Regras

- **RN-CPG-01.** A conta é sempre de uma unidade. Lançar, editar, pagar e cancelar: Coordenador e Administrador da unidade. Professor, Aluno e Responsável não acessam (403) e nenhum valor chega a eles. Uma conta geral (por exemplo, a do contador) é lançada pelo Coordenador numa unidade. (Decisão do dono de 28/11/2026.)
- **RN-CPG-02.** Campos: descrição; categoria (Aluguel, Energia, Água, Internet e telefone, IPTU e taxas, Pagamento de professor, Material e equipamento, Limpeza e manutenção, ou Outro, que abre um texto de 3 a 60 caracteres); valor (RNF-48); vencimento; tipo; observação. "Pagamento de professor" pede o professor, escolhido da lista dos professores da unidade (RNF-49); não há cálculo de salário nem de comissão. (Decisão do dono de 28/11/2026.)
- **RN-CPG-03.** Tipos: **fixa mensal** (a do mês seguinte nasce com o mesmo valor), **variável mensal** (nasce "valor a confirmar", mostrando o valor anterior como referência, e só pode ser paga depois de confirmada) e **única**. A conta do mês seguinte nasce no dia 1º, por um agendador com trava. Parar a recorrência é uma ação própria. (Decisão do dono de 28/11/2026.) O dia do vencimento é o da primeira conta, ajustado ao último dia nos meses curtos; editar a conta sem mudar o vencimento não muda o dia das seguintes. (Issue 1198.)
- **RN-CPG-04.** Situações: **A pagar**, **Vencida** (depois do vencimento, pela data da unidade), **Paga** e **Cancelada**. (Decisão do dono de 28/11/2026.)
- **RN-CPG-05.** Pagar: data, meio (Pix, transferência, dinheiro, cartão, boleto ou outro) e comprovante opcional (arquivo da organização, por URL assinada). Cancelar pede o motivo da lista (RNF-47). Não há juros, multa nem pagamento parcial. (Decisão do dono de 28/11/2026.) Várias contas marcadas podem ser pagas juntas, com a mesma data e o mesmo meio, ou canceladas juntas, com um motivo, tudo ou nada (RNF-63).
- **RN-CPG-06.** Toda alteração vai para a auditoria, e quem fez é a pessoa logada (RNF-46). Valores em centavos. (Decisão do dono de 28/11/2026.)
- **RN-CPG-07.** **Desfazer pagamento.** A conta paga por engano volta para "A pagar" ou "Vencida", conforme o vencimento, com motivo da lista (paguei a conta errada, valor errado, data ou meio errado, outro). O pagamento desfeito, com o comprovante, fica no histórico da conta, riscado, com quem desfez e quando; o Resumo do mês daquela data deixa de contá-lo. Na recorrente, a conta do mês seguinte que já nasceu fica como está. Conta desfeita pode ser editada, paga de novo ou cancelada. Quem pode pagar pode desfazer. (Decisão do dono de 29/12/2026.)

## Requisitos

- **RF-CPG-01.** Contas a pagar no servidor: rotas para listar (com filtros por categoria, situação e período, RNF-51), lançar, editar, confirmar o valor da variável, pagar, desfazer pagamento, cancelar e parar a recorrência, todas com as regras RN-CPG-01 a RN-CPG-06, no OpenAPI, no MSW e no seed fictício. Em "Todas as unidades" a consulta é permitida e a escrita não (RN-ORG-08). (Decisão do dono de 28/11/2026.)
- **RF-CPG-02.** Financeiro › Contas a pagar, no modelo de Lista (RNF-51 e RNF-59): (Decisão do dono de 28/11/2026.)
  - Abas **A pagar**, **Vencidas**, **Pagas no mês** e **Todas**, com contagem.
  - Colunas: descrição, categoria, vencimento, valor, tipo, situação e "Criado por" (RNF-46).
  - Filtros por categoria e período, com os atalhos da RNF-51.
  - Ação principal "Nova conta"; no menu "⋯" de cada linha: Pagar, Desfazer pagamento (na paga), Confirmar valor (variável), Editar, Parar recorrência e Cancelar, a destrutiva por último.
  - Janelas Nova conta, Pagar e Confirmar valor.
  - Segue a unidade do topo (RNF-58); em "Todas as unidades", mostra a coluna Unidade e só consulta (RN-ORG-08).
  - Total do filtro (soma das contas de todas as páginas) e quantidade acima da tabela, no resumo da lista (R5).
- **RF-CPG-03.** Financeiro › Contas a pagar › Resumo do mês, tela própria em `/contas-a-pagar/resumo`, irmã da lista e aberta por um botão "Resumo do mês" no cabeçalho dela (sem item de menu; decisão do dono de 09/12/2026), por unidade ou somado em "Todas as unidades" (RNF-58), pelo dinheiro que entrou e saiu no mês; só Coordenador e Administrador liberado (RN-ACE-32): (Decisão do dono de 28/11/2026.)
  - **Recebido:** mensalidades e cobranças pagas no mês, pela data do pagamento (não pelo vencimento), **menos o que foi devolvido, na data da devolução** (RF-COB-08). Devolver em janeiro um pagamento de dezembro não muda o resultado de dezembro.
  - **Pago:** contas pagas no mês, por categoria.
  - **Resultado:** recebido menos pago.
  - **A pagar até o fim do mês.**
  - Escolha do mês e comparação com o mês anterior.

### Menu

- O grupo **Financeiro** do menu lateral tem, nesta ordem, **Cobranças**, **Próximas Mensalidades** (decisão 81, 13/12/2026), **Atrasos**, **Recebimentos**, **Contas a Pagar**, **Planos** e **Benefícios**; o Resumo do mês não tem item de menu e abre pelo botão da lista de Contas a pagar; o endereço antigo redireciona. **Pedidos** sai de Pessoas e vai para o grupo **Operação**, com o mesmo contador; o endereço antigo redireciona, e os pedidos também aparecem no "Precisa de atenção" quando ele existir. Os textos seguem o vocabulário de `docs/design/textos.md`: "mensalidade" é o que o aluno paga à academia e "assinatura" é o que a academia paga à plataforma (`16`). (Decisão do dono de 28/11/2026.)

## Pronto quando

- Cada regra RN-CPG tem teste, com relógio fixo no agendador da recorrência.
- Nenhuma rota entrega conta ou valor a Professor, Aluno ou Responsável, nem a outra organização ou a unidade fora do alcance do Administrador.
- Pagar uma conta variável sem confirmar o valor é recusado, e a conta do mês seguinte nasce uma só vez mesmo com o agendador rodando em duas instâncias.
- O resumo bate com dados conhecidos, inclusive uma cobrança paga em mês diferente do vencimento.
- O pacote tem 100% de cobertura, porque é dinheiro.
