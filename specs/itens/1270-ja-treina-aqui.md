# 1270 — "Já treina aqui": cadastrar quem já é aluno sem cobrar errado

Origem: issue #1270, épico #1296. Branch: `item/1270-ja-treina-aqui`, a partir da branch da #1269, já com a `dev` (#1268).

Tempos: não medidos

## 1. Objetivo

A gestão marca "Já treina aqui" e informa o próximo vencimento, na Nova matrícula e no Cadastro rápido. Nada é cobrado na hora, nem mensalidade nem taxa: a primeira mensalidade nasce pela tarefa diária, 10 dias antes do vencimento informado. Antes de salvar, a tela mostra quantas cobranças vão nascer, de quem e o total, e o servidor refaz a conta.

Fora do escopo: tela de importação (#153), tela do autocadastro (#161), planos de vários meses (#1271), textos dos e-mails (#1289) e a correção do início da matrícula (ideia registrada na seção 7).

## 2. Requisitos

RN-MAT-26, RN-MAT-14, RF-MAT-01, RF-MAT-06, RF-ALU-02, RF-POR-03, RF-INI-01, RN-COB-01 a RN-COB-04 e RN-ALU-09 (texto na especificação e na issue).

## 3. Critérios de aceite

- CA1: com a marca, nenhuma cobrança nasce no dia; a primeira nasce uma vez só, 10 dias antes do vencimento informado.
- CA2: sem a confirmação da quantidade e do total (ou com número diferente), nada é gravado.
- CA3: o próximo vencimento vale de hoje a 31 dias à frente, no fuso da academia.
- CA4: menor sem responsável financeiro não derruba a geração nem a prévia.
- CA5: rota nova ou alterada com isolamento entre academias e perfis, no OpenAPI e no MSW.
- CA6: toda ação que altera dado grava na auditoria.
- CA7: telas com os quatro estados, a partir de 360 px, axe nos dois temas e R1 a R15.

## 4. Plano

- Banco: `V166__already_training.sql` (`enrollment.already_training`).
- Servidor: `NextDueRule`, `ChargeForecast` e `EnrollmentSchedule.alreadyTraining` em `billing`; `EnrollmentConclusion` e `StudentQuickRegistration` recebem `alreadyTraining`, `nextDueOn` e `confirmedCharges`; 409 `CHARGES_NOT_CONFIRMED`; a taxa conta como tratada para quem entrou com a marca; sem selo "Novo", "Aluno desde", entrada do mês nem e-mail de boas-vindas.
- Telas: Resumo e Conclusão da matrícula; colunas "Já treina aqui" e "Próximo Vencimento" na grade, com a janela "Confirmar Cadastro"; simulado e textos.

## 5. Tarefas

- [x] Etapa 1: banco, próximo vencimento, previsão das cobranças e menor sem responsável.
- [x] Etapa 2: matrícula, confirmação, contrato e especificação.
- [x] Etapa 3: cadastro rápido no servidor.
- [x] Etapa 4: sinais de aluno novo e boas-vindas.
- [x] Etapa 5: telas da matrícula e da conclusão, simulado e textos.
- [x] Etapa 6: grade e janela de resumo.
- [ ] Imagens de referência e e2e (ficam para o CI).

## 6. Decisões

Aprovadas antes da construção:

- D1: vencimento informado hoje nasce pela tarefa, na madrugada seguinte; a tela avisa.
- D2: no cadastro rápido a marca vem ligada (sem o vencimento a linha não salva); na Nova matrícula vem desligada.
- D3: aluno que já tem dia de vencimento o mantém; a data informada diz até quando está pago e os dias de diferença vão na próxima mensalidade.
- D5: quem já treina não aparece como aluno novo (selo, carteirinha, entradas do mês).
- D6: o convite do portal sai; o e-mail de boas-vindas não.
- D4 (correção do início da matrícula) ficou fora deste item.

Técnicas:

- A confirmação é exigida em toda matrícula e em todo lote da grade (sem matrícula, zero e zero).
- A marca vale para a matrícula inteira e pode ser usada por ex-aluno.
- `already_training` marca só a entrada (matrícula nova ou reabertura). Acrescentar uma modalidade com a marca a uma matrícula ativa não a liga, para não apagar o "Aluno desde" de quem entrou pelo sistema.
- Vencimento de 29 a 31: a primeira vence na data informada; o dia 28 vale a partir da segunda.
- O botão "Concluir Matrícula" espera a prévia do que está na tela.

## 7. Telas que este item pode mudar

Nova matrícula (Resumo e Conclusão, também dentro de Pedidos) e Cadastro rápido.

Referências a regerar: `matricula-resumo`, `matricula-concluida`, `alunos-cadastro-rapido`, `alunos-cadastro-rapido-erro`, `alunos-cadastro-rapido-fora-da-faixa`. Casos novos a criar: `matricula-resumo-ja-treina`, `matricula-concluida-ja-treina`, `alunos-cadastro-rapido-resumo`.

Sugestão para depois (não é deste item): ação "Corrigir início da matrícula" na ficha e campo "Treina desde".

## 8. Prova

Rodou na máquina (Testcontainers para os `*IT`):

- Compilação dos testes do back-end: sem erro.
- Unitários: `AlreadyTrainingScheduleTest`, `ChargeForecastTest`, `EnrollmentScheduleTest`, `NextDueRuleTest`, `OpenApiContractTest`, `ContractRoutesTest`: verdes.
- `*IT` do item e os afetados pela confirmação e pelos sinais (matrícula, cadastro rápido, geração, portal, carteirinha, selos, início do Dono, mudança do dia): verdes.
- `AdministratorHomeIT`: 2 testes falham por `charge_monthly_period` (o auxiliar do teste grava mensalidade sem período, exigido pela V161 da #1269). Vem da base, não deste item, e não foi alterado.
- Front-end: `typecheck`, `eslint` dos arquivos alterados e Vitest dos testes alterados mais as réguas de texto e de componente (28 arquivos, 228 testes): verdes.
- `bash infra/scripts/numeracao.sh`: sem número repetido.

Não rodou (fica para o CI): `mvnw verify` completo com JaCoCo (a cobertura de 100% das regras de cobrança não foi medida), suíte inteira do front, build, e2e e visual. As referências visuais não foram geradas.
