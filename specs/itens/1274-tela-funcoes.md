# 1274 — Tela Funções: a academia liga e desliga o que usa

Origem: issue #1274. Branch: `item/1274-tela-funcoes`, saída da #1268 (PR #1320).
Tempos: construir 20 (máquina ocupada: nada compilado, nenhum teste rodado, nenhuma imagem gerada)

<!-- Plano aprovado fora do repositório; aqui ficam o resumo, as decisões e a prova. -->

## 1. Objetivo

A academia liga e desliga o que usa, em Configurações › Academia, aba **Funções**, com a base no servidor que qualquer função nova usa. A primeira função é **Contas a Pagar**.

Fora do escopo: as outras funções da RN-ORG-18 (cada uma entra com a issue dela; #1275 e #1277 usam esta base) e a página de aula experimental (D5).

## 2. Requisitos

- RN-ORG-18: só o Dono muda; desligar esconde (menu, telas, tarefas e rotas) e nunca apaga; ligar de novo mostra tudo como estava; a janela diz o que some e o que fica pendente; o servidor recusa; a mudança vai para a auditoria.
- RF-ORG-11: aba Funções, um cartão por função com nome, frase, chave e lugar para o ajuste; o Auxiliar só consulta.
- RNF-57: função que não existe não aparece.

## 3. Critérios de aceite

- CA1: desligar e ligar de novo mostra os dados como estavam.
- CA2: com a função desligada, as 10 rotas de `/payables` respondem 403 `FUNCTION_DISABLED`, mesmo chamadas direto.
- CA3: a tarefa diária pula só a academia desligada; ao ligar, a conta do mês corrente de cada série nasce uma vez, sem os meses pulados (RN-CPG-03).
- CA4: com a função desligada, a remuneração do professor não aparece e não é aceita; sem enviá-la, o que está gravado fica.
- CA5: rotas novas com isolamento entre academias e perfis, no OpenAPI e no MSW; mudança auditada uma vez.
- CA6: a aba tem os quatro estados, funciona a partir de 360 px e passa no axe nos dois temas; o endereço de função desligada mostra "Função Desligada".

## 4. Plano técnico

- **Dados:** `V162__organization_function` (sem linha vale o valor inicial). Sem seed e sem backfill. A camada de cima continua sendo `platform_feature`/`organization_feature` (RN-PNL-07): chave no catálogo da plataforma só vale se liberada; `payables` não entra no catálogo.
- **Servidor:** enum `AcademyFunction`; `AcademyFunctions` (`isOn`, `require`, `all`, `onSql`); `@RequiresFunction` com um só interceptador; `FunctionHooks` (`pending`, `switchedOn`, `switchedOff`); permissão `FUNCTIONS` (Dono muda, Auxiliar consulta, Professor não vê); rotas `GET /organization/functions`, `GET .../{key}/pending`, `PUT .../{key}`; auditoria `organization.function.update`; `/permissions` devolve `functions`.
- **Tela:** `fn` em `routes.ts`, lido por `canAccess` e pelo menu; `useFunctionOn` para pedaços de tela; `RequireArea` mostra `FunctionOffPage`; `FunctionsTab`/`FunctionCard`; `lib/api.ts` relê as permissões em qualquer 403 `FUNCTION_DISABLED`.
- **Telas que este item pode mudar:** Configurações › Academia (barra de abas e aba nova), tabela de permissões (linha nova), Contas a Pagar (só o estado desligado) e formulário do professor (só com a função desligada).

### Como acrescentar uma função nova

1. **Servidor:** uma linha em `features/AcademyFunction` com a chave e o valor inicial da tabela da RN-ORG-18. Não há migração: sem linha em `organization_function` vale o valor inicial. A chave segue `^[a-z][a-z0-9-]{0,63}$` (ex.: `overdue-block`, `pause`).
2. **Rotas só dela:** `@RequiresFunction(AcademyFunction.X)` no controller ou no método. Escreva o teste que varre as rotas, como `PayableFunctionIT.everyRouteIsMarked`.
3. **Rotas compartilhadas, tarefas, avisos e páginas públicas:** perguntam a `AcademyFunctions.isOn(org, X)` ou `require(org, X)`. Em consulta que percorre muitas linhas, `AcademyFunctions.onSql(X, "c.organization_id")` (coluna qualificada, escrita no código). Limpeza de dados por prazo legal nunca pergunta.
4. **Só se precisar:** um bean `FunctionHooks` no pacote da função (o que fica pendente ao desligar; o que roda ao ligar ou desligar, dentro da transação). Cada `kind` novo de pendência entra no enum do OpenAPI, em `PendingGroup` (`FunctionsTab.tsx`) e em `academyFunctions.pending.<KIND>_zero|_one|_other`.
5. **Contrato:** a chave no enum `AcademyFunctionKey` do `docs/openapi.yaml`.
6. **Tela:** a chave em `FunctionKey` (`features/permissions/types.ts`); `fn` na rota em `routes.ts` (menu, busca, atalhos e guarda saem daí) ou `useFunctionOn` no pedaço de tela; a linha em `TEXTS` (`FunctionsTab.tsx`). O cartão nasce sozinho da resposta do servidor. Para ajuste ao lado ou janela ao ligar, passe `children` e `onTurnOn` ao `FunctionCard` dessa chave no `map` da `FunctionsTab`.
7. **Mock:** a chave em `INITIAL` (`mocks/functions.ts`, com o valor inicial), `functionOff(key)` nas rotas simuladas e `setPending` se houver pendência.
8. **Textos:** `academyFunctions.<key>.name|description|off` e `audit.fields.<key>`.
9. **Testes:** rota recusada, tarefa que pula, ligar de novo sem perda e isolamento entre academias.

## 5. Tarefas

- [x] Etapa 1: tabela, enum, serviço de consulta, anotação, interceptador e erro `FUNCTION_DISABLED`.
- [x] Etapa 2: permissão `FUNCTIONS` (servidor, contrato, especificação, tabela da tela e mock).
- [x] Etapa 3: rotas de Funções, auditoria, `functions` em `/permissions` e contrato.
- [x] Etapa 4: Contas a Pagar (rotas, tarefa diária, pendências, religar e remuneração).
- [x] Etapa 5: menu, rotas, busca, atalho da auditoria, estado "Função Desligada" e formulário do professor.
- [x] Etapa 6: aba Funções, janela de desligar, mocks, textos e RF-ORG-01.
- [x] Etapa 7: testes, e2e `funcoes.spec.ts` e casos visuais escritos.
- [ ] Compilar o back-end e rodar os testes (fica para o CI).
- [ ] Gerar as referências visuais.

## 6. Decisões

- **D1.** Pergunta: ao religar, criar os meses em que ficou desligada? Opções: (A) só o mês corrente; (B) todos os pulados. Escolhida: **A**. Motivo: a RN-CPG-03 nunca cria mês pulado, e a academia não usou a função naquele período.
- **D2.** Pergunta: a remuneração do professor some junto? Opções: (A) some, com o valor guardado; (B) continua no cadastro. Escolhida: **A**. Motivo: ela só serve para gerar conta a pagar.
- **D3.** Pergunta: desligar com contas em aberto? Opções: (A) pode, depois de ver a lista, sem cancelar nada; (B) só sem pendência. Escolhida: **A**. Motivo: a RN-ORG-18 manda listar e nunca apagar.
- **D4.** Pergunta: o suporte da plataforma muda funções? Opções: (A) com a liberação do Dono e o motivo, como as demais escritas; (B) nunca. Escolhida: **A**. Motivo: é o comportamento atual do modo suporte, sem regra nova.
- **D5.** Pergunta: a aba Funções liga a "Aula experimental pelo site"? Opções: (A) não, entra com a issue dela; (B) já oferecer a chave. Escolhida: **A**. Motivo: a issue manda que "as outras entram com a issue de cada uma", e a #1315 (fechada) deixou a chave e o painel dos pedidos com a #157 e a #158. A página segue desligada desde a V159 (`trial_link_enabled`), sem interruptor na tela.
- **D6.** `canAccess`, `buildMenu` e `searchScreens` recebem `functions` como parâmetro opcional, não obrigatório como no plano: menos mudança em arquivos que outras issues mexem em paralelo. Todos os chamadores do código que alcançam rota com função o passam.
- **D7.** As tabelas de recursos (`organization_feature`, `platform_feature`) são lidas direto em SQL, dentro da mesma consulta; a classe `FeatureFlags`, citada na issue, não muda e não é usada (sem linha ela vale "desligado", e Contas a Pagar nasce ligada).
- **D8.** Com a assinatura em Somente leitura ou no suporte sem liberação, a chave fica desabilitada com o motivo escrito abaixo.
- **D9.** O teste que varre as rotas de `/payables` ficou dentro de `PayableFunctionIT`, sem um `FunctionRoutesTest` à parte.

## Construção

- **Ordem de merge:** a V161 é da #1269 e a V162 é desta. O Flyway não está com `outOfOrder`: se a V162 entrar na `dev` (e no staging) antes da V161, a validação falha quando a V161 chegar. A #1269 entra antes, ou este item renumera na hora do merge.
- **Casos visuais que mudam** (barra de abas ou linha nova): `configuracoes-organizacao`, `configuracoes-organizacao-regras`, `configuracoes-organizacao-recebimento`, `configuracoes-unidade-pagamentos-admin`, `configuracoes-modalidades`, `configuracoes-modalidades-administrador`, `configuracoes-modalidade-desativar`, `configuracoes-modalidades-graduacao`, `configuracoes-modalidades-graduacao-desligada`, `configuracoes-modalidades-graduacao-nivel`, `configuracoes-modalidades-pedido`, `modalidades-aviso`, `configuracoes-faixas-etarias`, `configuracoes-faixas-aviso`, `configuracoes-faixa-nova`, `configuracoes-faixa-editar`, `configuracoes-termos`, `configuracoes-transferir-coordenacao` e `configuracoes-permissoes`. Parte pode sair igual (celular ou atrás de janela).
- **Casos novos:** `configuracoes-funcoes`, `configuracoes-funcoes-auxiliar`, `configuracoes-funcoes-desligar`, `configuracoes-funcoes-desligar-sem-pendencia`, `contas-a-pagar-desligada`, `professor-editar-sem-remuneracao`. Nenhum removido.
- **Não podem mudar:** `contas-a-pagar*` e `professor-*` com a função ligada.

## Prova

- `tsc -p tsconfig.app.json --noEmit` e `tsc -p tsconfig.node.json --noEmit` (em `frontend/`, o mesmo projeto do `typecheck`, com o `tsbuildinfo` fora do `node_modules` emprestado): sem erro.
- `eslint` nos arquivos do front alterados: sem erro.
- Não rodou local, fica para o CI: compilação do back-end, todos os testes (JUnit, IT, Vitest, `test:estrutura`, e2e), teste visual, build e as imagens de referência.
