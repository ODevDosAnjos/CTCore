# Várias unidades por organização (referência)

**O que é este documento.** O ctcore nasceu com uma organização podendo ter até 10 unidades, geridas por um Coordenador. Em 29/12/2026 o dono decidiu que, no lançamento, **cada academia tem uma unidade só**, e que as funções de várias unidades saem do sistema. Este texto registra o que existia, por que e como foi feito, para servir de base se a função voltar.

**Não é regra em vigor.** A regra atual está em `docs/especificacao/`. O agente não constrói nada a partir daqui sem uma issue do dono.

**Onde está o código.** O retrato usado é o commit [`bf5de503`](https://github.com/ODevDosAnjos/ctcore/tree/bf5de503b3de49f6d77504192890488c3145ec3a) da `dev`, de 30/12/2026, o último com tudo ainda funcionando. Para ler um arquivo como era: `git show bf5de503:<caminho>`.

## 1. Por que existia

- Atender equipes com mais de um endereço sob o mesmo dono, com uma assinatura só. O preço não mudava com o número de unidades (RN-ASS-20), e isso era argumento de venda.
- Dar ao Coordenador os números somados e comparados, e ao Administrador só a unidade dele.
- Manter uma ficha por pessoa: quem treina em duas unidades tinha um cadastro, uma matrícula e uma faixa por modalidade.

## 2. Por que saiu

Decisão do dono de 29/12/2026: diminuir o escopo e a dificuldade de entender o sistema enquanto ele não está consolidado.

- **Quase toda tela tinha duas versões:** com uma unidade escolhida e em "Todas as unidades".
- **Configurações em dois lugares:** Organização (Geral, Regras, Modalidades, Faixas etárias, Termos, Recebimento) e Unidade (Dados, Modalidades, Recebimento, Regras), três delas com o mesmo nome.
- **Função sem uso para quem tem uma unidade:** mesmo sem o seletor, ainda apareciam "Treinar em outra unidade", "Outras unidades" nos planos, "Transferir" na ficha, a escolha de unidades no convite e "Nova unidade".

Regra que fica no lugar: uma academia, um Dono e os Auxiliares dela. Quem tem duas academias usa um login para cada uma, sem ligação entre elas. A visão de várias academias num login só é ideia para um futuro distante.

## 3. Como funcionava

### Modelo

- **Organização:** o cliente que assina e a fronteira de isolamento. **Unidade:** o endereço onde se treina; toda organização nascia com uma.
- **Limites:** 10 unidades e 200 usuários da gestão por organização (RN-ORG-05).
- **Perfis:** um Coordenador por organização, que alcançava todas as unidades; Administrador e Professor, só as unidades do vínculo.

| Da organização | Da unidade |
| --- | --- |
| Nome, logo, site e redes; Coordenador; assinatura | Nome, endereço, contato, CNPJ, razão social, fuso, fotos, horário |
| Modalidades ativas, graduação, faixas etárias, termos | Modalidades oferecidas |
| Prazo de bloqueio, acesso do ex-aluno, guarda da experimental | Dia de vencimento, taxa de matrícula, meios de pagamento, chave Pix, lembretes |
| Contas do Mercado Pago | Qual conta recebe (padrão, outra ou nenhuma) |
| Cadastro do aluno, matrícula e faixa | Turmas, planos, agenda, cobranças, contas a pagar |
| "Treinar em outra unidade" | Permissões do Professor, pedidos pelo portal |

### Funções que dependiam de duas ou mais unidades

| Função | Como era | Regras |
| --- | --- | --- |
| Seletor de unidade | No alto do menu lateral; a escolha valia em telas, filtros, sino e resumos | RF-ORG-05, RNF-58, RN-NOT-08 |
| "Todas as unidades" | Só para o Coordenador e só consulta: números somados e comparados | RN-ORG-08, RN-REL-05 |
| Lista de unidades, criar e desativar | Assistente curto para criar; desativar exigia não haver aluno, turma nem comprovante em aberto, e nunca a última ativa | RF-ORG-02, 03 e 07, RN-ORG-11 |
| Administrador por unidade | Convite e edição com escolha das unidades; nenhuma unidade ativa ficava sem Administrador | RF-ACE-06, RN-ORG-07, RN-ORG-09 |
| Vaga paga por unidade | Um Administrador em duas unidades ocupava duas vagas de R$ 50 | RN-ASS-20 a 23 |
| Transferir modalidade | Levava a modalidade da matrícula para outra unidade; cobranças já geradas ficavam na origem | RN-ORG-12, RN-MAT-20 |
| Treinar em outra unidade | Sim, não ou depende do plano; cada plano dizia "Vale em outras unidades" | RN-ORG-13, RF-PLA-02 e 03 |
| Matrícula em várias unidades | Cada modalidade tinha a própria unidade, turma, plano e vencimento | RN-MAT-01 a 03 |
| Contas de recebimento | Uma ou mais contas; cada unidade usava a padrão, outra ou nenhuma | RN-PAG-01 e 01a |
| Professor em várias unidades | Vínculo por unidade; substituto podia vir de outra e via a turma só no dia | RN-PRO-01, 02 e 06, RN-ACE-27 |
| Recesso e comunicado gerais | O Coordenador lançava recesso em várias unidades e enviava comunicado à organização inteira | RN-AGE-10, RN-COM-01 e 07 |
| Transferir coordenação | O antigo Coordenador marcava em quais unidades continuava como Administrador | RN-ORG-06, RF-ORG-06 |
| Portal | Uma visão só, com etiqueta de unidade; cobranças de unidades diferentes não se pagavam juntas | RN-POR-04, RN-COB-14 |

## 4. Como foi feito

### Banco

- **Toda tabela de negócio tem `organization_id`; as operacionais têm também `unit_id`** (turma, aula, plano, matrícula por modalidade, cobrança, pagamento, recibo, comunicado, notificação, conta a pagar, auditoria e outras). A chave estrangeira é composta, `(organization_id, unit_id)`, para uma linha nunca apontar para a unidade de outra organização.
- **A row-level security isola organizações, não unidades.** Ela lê `app.organization_id`. A separação entre unidades da mesma organização era só do código do servidor.
- `unit`, `unit_settings` e `organization_settings`: migração `V3`. `account_link_unit` (unidades de cada vínculo): `V6`. Um Coordenador ativo por organização, por índice único: `V16`.
- `payment_account` e a view `unit_payment_account`, único lugar que resolve a conta de uma unidade: `V128`. Cada tentativa de pagamento guarda a conta em que nasceu, para a troca de conta não perder o que está pendente.
- `admin_seat` (view) e `admin_seat_log`: `V93` e `V137`. Um gatilho no fim da transação grava o total de vagas quando ele muda; o pico do ciclo sai desse registro.
- `plan.valid_other_units` (`V30`) e `organization_settings.cross_unit_training` (`V3`).

### Servidor (`backend/src/main/java/br/com/ctcore/`)

| Peça | O que fazia |
| --- | --- |
| `organization/UnitScope` | As unidades ao alcance da sessão e se há "Todas as unidades". Era a fonte de alcance das outras classes |
| `permission/Permissions` e `PermissionTable` | Nível por perfil, permissão e unidade. Sem unidade informada, só passava quem tinha alcance total |
| `organization/UnitCreation` | Permissão, limite de 10 com a organização travada (`for update`), identificador público e convite opcional |
| `organization/UnitDeactivation` e `UnitDeactivationBlockers` | Impedimentos, palavra "DESATIVAR", senha e nova conferência com a organização travada |
| `organization/UnitList` e `UnitController` | Lista, dados, fotos e as rotas de unidade |
| `organization/CoordinationTransfer` | Troca de Coordenador e as unidades que o antigo mantinha |
| `staff/StaffUsers` | Administradores, unidades de cada um e a trava do último Administrador |
| `teacher/TeacherManagement` | A chave "Também faz gestão nesta unidade" |
| `student/Enrollments.transfer` | Transferência de modalidade; pedia permissão na origem e no destino |
| `payment/PaymentAccounts` | Contas de recebimento e a escolha de cada unidade |
| `report/ReportScope` | Unidades que um relatório soma. "Hoje" era a maior data entre os fusos delas |
| `home/CoordinatorHome` | Números por unidade e somados. Aluno em duas unidades contava uma vez no total |
| `subscription/SeatPeaks` | Vagas de hoje e pico do ciclo |

Rotas próprias: `GET` e `POST /units`, `/units/mine`, `/units/reachable`, `/units/{id}/deactivation-check`, `/units/{id}/deactivation`, `/units/{id}/payment-account`, `/payment-accounts` e as filhas, `/users/{linkId}/units`, `/teachers/{id}/units/{unitId}/management`, `/students/{id}/modalities/{modalityRowId}/transfer` e o campo `keepUnitIds` de `/organization/coordination-transfer`. Muitas listas aceitavam o filtro `unitId`.

Erros próprios: `UNIT_LIMIT_REACHED`, `UNIT_HAS_BLOCKERS` e `LAST_UNIT_ADMINISTRATOR`.

### Telas (`frontend/src/`)

- `features/units/UnitScopeProvider.tsx`: carregava `/units/reachable` e guardava a escolha no navegador, por vínculo. A escolha era conveniência; quem decidia o acesso era o servidor.
- `lib/useApiQuery.ts`: a unidade escolhida fazia parte da chave de toda consulta, e por isso trocar de unidade atualizava a tela sem recarregar.
- `features/units/UnitSwitcher.tsx` e `components/layout/UnitMenu.tsx`: o seletor. Com uma unidade, mostrava só o nome e a foto.
- `features/units/`: lista, nova unidade, desativar e as abas da unidade.
- `features/users/`: `UnitChecks.tsx` (escolha de unidades) e `SeatCost.tsx` (custo da vaga).
- `features/organization/`: `PaymentAccountsTab.tsx`, `TransferCoordinationDialog.tsx` e `RulesCard.tsx` ("Treinar em outra unidade").
- `features/students/TransferDialog.tsx`: transferência de modalidade.
- O item `allUnits` ("Todas as unidades") de `routes.ts` nunca foi ligado; a tela não chegou a existir.

### Testes que mostram o comportamento

- **Servidor:** `UnitRouteIT`, `UnitListIT`, `UnitDeactivationIT`, `CoordinationTransferIT`, `CoordinationTransferKeepUnitsIT`, `PaymentAccountRouteIT`, `PaymentAccountSwitchIT`, `SeatPeaksIT` e `CoordinatorHomeIT`.
- **Ponta a ponta:** `unidades`, `nova-unidade`, `unidade-do-topo`, `sino-unidade`, `usuarios` e `organizacao-recebimento`, em `frontend/e2e/`.

### Issues de origem

#13 (banco), #29 a #32 e #34 (lista, assistente, configuração, seletor e desativar), #609 (transferir coordenação), #783 e #784 (sino e unidade do topo), #790 (professor que também faz gestão), #891 (seletor no menu lateral), #921 (abas da unidade), #1006 (contas de recebimento), #1184 (professores e unidades). As decisões do dono estão em `docs/auditoria/decisoes-canvas.md`, principalmente as de número 19, 37, 48, 50, 65 e 85.

## 5. O que fica no sistema

A tabela `unit` e a coluna `unit_id` **continuam no banco**, com uma linha por academia, sem aparecer para ninguém.

- **Por quê:** `unit_id` está em quase 30 tabelas, nas chaves estrangeiras, no recibo, na auditoria e em cerca de 150 arquivos do servidor. Arrancá-lo reescreveria cobrança e pagamento, que já funcionam, sem mudar nada para quem usa.
- **O que isso não é:** não é função escondida. Rotas, telas, configurações e regras de várias unidades saem do código. O servidor não tem mais como criar a segunda unidade.
- **Ganho:** se a função voltar, os dados já estão separados por unidade.

## 6. Se um dia voltar

1. **Comece pela pergunta de produto.** O pedido é ver os números de várias academias num login só, ou dividir alunos, planos e professores entre elas? O primeiro resolve-se com uma visão só de leitura sobre academias separadas, sem trazer nada da seção 3.
2. **Decida quem paga o quê** antes da tela: assinatura por academia, por grupo ou por vaga.
3. **Uma configuração, um lugar.** O que confundia era a mesma aba em Organização e em Unidade. Se voltar, um padrão do grupo com exceção por unidade é mais simples que duas telas.
4. **"Todas as unidades" multiplica trabalho.** Cada lista, filtro e aviso precisou de duas versões. Limite a visão somada ao Início e aos relatórios.
5. **O isolamento entre unidades era só do código.** Se unidades de donos diferentes passarem a dividir uma organização, isso precisa ir para o banco.
6. **Guarde a conta em cada pagamento e a unidade em cada cobrança.** Foi o que permitiu trocar a conta e transferir aluno sem perder o histórico.
7. **Use os testes da seção 4** como lista de casos a cobrir.

## 7. O que foi retirado

Retirada feita na issue #1268, em 30/12/2026. Último commit da `dev` com a função: `bf5de503`. O PR é o que fecha a issue.

O que mudou em relação às seções anteriores, que descrevem o retrato de 29/12/2026:

- **Limite:** passou de 10 unidades para uma, garantida no banco (RN-ORG-04).
- **Vaga paga por unidade:** já não existia na retirada (assinatura de preço único, #1266); não há `SeatPeaks` nem `SeatCost` para consultar no commit acima, e as tabelas de vaga da seção 4 são só história.
- **Contas de recebimento:** ficou uma em uso; as antigas continuam guardadas para pagamentos e estornos pendentes.
- **Alcance:** as conferências por unidade continuam no servidor; o vínculo recebe a unidade sozinho.
