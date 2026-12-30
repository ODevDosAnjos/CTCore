# 07 · Planos e benefícios

Entrega 1 · Fase 7 · Depende de: 01, 04 · Código: PLA, BEN

## Objetivo

Definir quanto cada modalidade custa na academia e os benefícios individuais que reduzem esse valor.

## Dados

- **Plano:** modalidade, nome (gerado, RN-PLA-07), faixa etária (opcional), período (mensal, trimestral, semestral ou anual), valor do período (em centavos), frequência semanal informativa (de 1x a 6x por semana, de segunda a sábado, ou Livre), situação (Ativo, Desativado), histórico de valores com data de início.
- **Benefício:** modalidade da matrícula, tipo (Bolsa em percentual de 1 a 100, ou Desconto em reais), valor, motivo (da lista ou "Outro"), lançado por (a pessoa logada), início, validade (sem prazo ou data), situação (Ativo, Vencido, Encerrado).

## Regras

### Planos

- **RN-PLA-01.** Um plano por modalidade da matrícula, com período **mensal, trimestral, semestral ou anual**. O valor é o do período inteiro e é cobrado de uma vez, no começo de cada período (RN-COB-01). (Decisão do dono de 29/12/2026.) Quem treina duas ou mais modalidades continua com um plano em cada uma; o "combo" é o desconto automático da RN-PLA-08.
- **RN-PLA-02.** A frequência semanal é só informativa. Nada controla quantas aulas o aluno faz. As opções vão de 1x a 6x por semana (segunda a sábado) mais Livre, e o formulário só oferece até o número de dias da semana em que há turma ativa daquela modalidade (com turmas em 3 dias, de 1x a 3x e Livre; "Livre" sempre aparece). Plano já salvo com frequência acima disso continua valendo até ser editado. (Decisão do dono de 10/12/2026, decisão 62.)
- **RN-PLA-03.** Todo valor é guardado em centavos inteiros.
- **RN-PLA-04.** Troca de plano e reajuste valem a partir da próxima cobrança gerada. No plano trimestral, semestral ou anual, **o preço fica travado até o fim do período pago**, e a troca e o reajuste valem na renovação. O reajuste avisa por e-mail os alunos afetados, com o valor novo e a partir de quando vale. Afetado é o aluno com modalidade ativa que estará nesse plano na próxima mensalidade: conta quem tem troca pendente para ele e não conta quem tem troca pendente para outro. Quem teve a cobrança já gerada ajustada ou cancelada (RN-PLA-05) também é avisado, e o e-mail diz o que mudou nela. Quem paga recebe um só e-mail por reajuste, mesmo respondendo por mais de um aluno. (Períodos: decisão do dono de 29/12/2026.)
- **RN-PLA-05.** Cobrança paga nunca muda. Se houver cobranças já geradas e ainda não pagas, a gestão escolhe: mantê-las no valor antigo (padrão) ou ajustá-las. A escolha vai para a auditoria. "Ainda não pagas" são as abertas com vencimento de hoje em diante; vencidas e abertas de períodos passados nunca mudam. Ajustar recalcula com o benefício que a cobrança já tem, com o tipo e o valor de quando ela foi gerada, mesmo que ele tenha sido editado, vencido ou encerrado depois. A cobrança que ficaria em R$ 0,00 é cancelada, com o motivo "Valor zerado pelo reajuste do plano". Cobrança em conferência não muda. **Não existe "Diferença de reajuste"**: o que já foi pago não gera cobrança nova. (Decisão do dono de 29/12/2026: a diferença só servia para mensalidades pagas adiantadas, que não existem desde 20/11/2026.)
- **RN-PLA-06.** Plano com alunos ou histórico não é excluído, só desativado. Plano desativado some das escolhas e continua nas matrículas que já o usam até troca. Desativar e reativar são ações próprias: reativar só se não houver plano ativo com o mesmo nome, e plano desativado não é editável (reativa-se antes). A modalidade do plano não muda depois de criado: para outra, cria-se outro plano e desativa-se o antigo. Cada mudança de valor fica no histórico de valor do plano. A consulta do plano desativado mostra quem desativou, quando, e o histórico de valor.
- **RN-PLA-07.** O nome do plano é gerado da modalidade, da frequência, do período (só quando não é mensal) e da faixa etária (se houver), como "Jiu-Jitsu · 2x por semana", "Jiu-Jitsu · Livre · Trimestral" ou "Judô · Livre · Infantil", e nunca é digitado (RNF-54). Não existem dois planos ativos com a mesma modalidade, frequência, período e faixa etária. (Decisão do dono de 20/11/2026; período em 29/12/2026.)
- **RN-PLA-08.** Desconto para quem treina mais de uma modalidade ("combo"): a academia define um percentual, de 1 a 100, e ele entra sozinho nas mensalidades do aluno com duas ou mais modalidades ativas. A modalidade de maior valor mensal fica cheia e as outras recebem o desconto. Desligado de início. Vale na próxima cobrança gerada, e sai sozinho quando o aluno volta a ter uma modalidade só. A composição da cobrança mostra "Desconto por mais de uma modalidade". Com benefício na mesma modalidade, vale só o maior abatimento, nunca os dois. (Decisão do dono de 29/12/2026.) (Percentual sobre as de menor valor e a escolha do maior abatimento: decisão do agente.)
- **RN-PLA-09.** Saída no meio de um plano trimestral, semestral ou anual: a academia decide em cada caso se devolve e quanto. A janela de encerramento mostra o que foi pago, até quando vale e o valor dos dias que faltam, só como informação, e pede a escolha: "Não devolver" ou "Devolver", com valor e motivo (o registro segue as regras de estorno, `11`). Nada é calculado e devolvido sozinho. O termo de matrícula fala dessa regra, e o texto passa por advogado antes do lançamento. (Decisão do dono de 29/12/2026.)
- **RN-PLA-10.** Conta por dias, usada na segunda modalidade (RN-MAT-05), na mudança do dia de vencimento (RN-MAT-03) e na volta de quem foi bloqueado ou pausado (RN-INA-05, RN-INA-13): valor da mensalidade já com o abatimento, dividido por 30 e multiplicado pelos dias, arredondado para baixo no centavo, nunca acima da mensalidade cheia. No plano de vários meses, o valor da mensalidade é o do período dividido pelos meses. A tela mostra a conta antes de confirmar. (Decisão do agente, 29/12/2026.)

### Benefícios

- **RN-BEN-01.** No máximo um benefício ativo por modalidade da matrícula; ele não se soma ao desconto por mais de uma modalidade (RN-PLA-08). Ao conceder a quem já tem, a janela avisa que o aluno já tem um benefício naquela modalidade e oferece "Editar o benefício atual"; não se cria outro. (Alterado em 20/11/2026.)
- **RN-BEN-02.** Bolsa em percentual inteiro de 1 a 100% ou desconto em reais até o valor do plano (RNF-48); nos dois, "Integral" cobre o plano inteiro (bolsa de 100%). Não existe desconto por faixa nem por pontualidade. (Alterado em 20/11/2026.)
- **RN-BEN-03.** Todo benefício guarda motivo, quem lançou (a pessoa logada, RNF-46) e validade. Editar um benefício (tipo, valor, validade, motivo) vale a partir da próxima cobrança gerada e vai para a auditoria. (Alterado em 20/11/2026.)
- **RN-BEN-04.** O benefício vale a partir da próxima cobrança gerada. Cobrança já gerada não muda. Benefício vencido deixa de ser aplicado.
- **RN-BEN-05.** Com bolsa de 100%, a modalidade não gera mensalidade, mas o aluno segue Ativo.
- **RN-BEN-06.** **Retirado** (20/11/2026): não existe "benefício alto": sem aviso ao Coordenador, sem filtro e sem selo.
- **RN-BEN-07.** Desconto em reais nunca deixa a mensalidade negativa: o valor mínimo é zero.
- **RN-BEN-08.** O desconto para um professor que também é aluno é um benefício comum, com o motivo "Professor da academia" da lista; não existe marcação "desconto de professor". (Alterado em 20/11/2026.)
- **RN-BEN-09.** O desconto de irmãos também é o benefício comum, dado em cada matrícula, com o motivo "Desconto Familiar" (antes "Família"; Decisão do dono de 10/12/2026, decisão 61). Não existe cobrança por família.

## Requisitos

- **RF-PLA-01.** Financeiro › Planos (item próprio do menu Financeiro, RF-COB-01): só planos (os benefícios ficam no item Benefícios), sem subtítulo nem notas de regra (RNF-45) e com um só botão "Novo plano". A permissão de planos é do Coordenador e do Administrador; Professor sem acesso. (Alterado em 20/11/2026.)
- **RF-PLA-02.** Planos: tabela com nome (gerado), modalidade, faixa etária, valor, frequência (1x a 6x ou Livre, RN-PLA-02), alunos usando e situação; "Editar" como botão visível em cada linha; filtro por modalidade. (Alterado em 20/11/2026.)
- **RF-PLA-03.** Janela de plano: modalidade, frequência (só até o número de dias com turma da modalidade, RN-PLA-02), faixa etária (opcional), período (RN-PLA-01), valor do período ("R$ 0,00" no campo vazio, RNF-48), com o nome gerado mostrado enquanto se preenche; na edição, o nome não se edita. Mudar o valor mostra quantos alunos serão afetados, a partir de quando e as escolhas da RN-PLA-05. Só Coordenador e Administrador criam e editam plano. (Alterado em 20/11/2026.)
- **RF-BEN-01.** Financeiro › Benefícios (item próprio do menu): sem subtítulo nem notas de regra (RNF-45); tabela com aluno, modalidade, plano, tipo, valor, motivo, lançado por, validade e situação, com "Editar" em cada linha (encerrar fica dentro da edição); abas Ativos e Encerrados (que junta encerrados e vencidos), com contagem; filtros por tipo e modalidade. (Alterado em 20/11/2026.)
- **RF-BEN-02.** Conceder benefício, com campos separados e em cascata (RNF-49): aluno, modalidade (entre as dele) e o plano mostrado só para leitura, com o valor; tipo (Bolsa em % ou Desconto em R$, RN-BEN-02, com "Integral"); motivo da lista ("Bolsa atleta", "Professor da academia", "Desconto Familiar", "Parceria ou convênio", "Situação financeira", "Promoção", "Outro"); validade. Antes de confirmar, mostra plano, benefício, nova mensalidade e a partir de qual mês vale. Se a validade acaba antes da próxima mensalidade, diz que ela sai pelo valor do plano e que nenhuma cobrança muda. (Issue 1200.) Vale também para vários alunos marcados com a mesma modalidade, com o mesmo benefício para todos; quem já tem um fica de fora e é listado (RNF-63). Se o aluno já tem benefício na modalidade, segue a RN-BEN-01. (Alterado em 20/11/2026.)
- **RF-BEN-03.** Editar benefício (RN-BEN-03), com "Encerrar benefício" dentro da edição, com motivo da lista; ao encerrar, mostra o valor que a próxima cobrança gerada volta a ter. (Alterado em 20/11/2026.)

## Pronto quando

- Mudar um plano não altera nenhuma cobrança já gerada sem a escolha explícita do Administrador.
- Não existe tela nem API que aceite dois benefícios ativos na mesma modalidade da matrícula.
- O Professor não vê planos nem benefícios.
