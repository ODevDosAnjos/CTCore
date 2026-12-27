# 1180 — Listas: filtro de nível, busca por CPF e telefone e filtro de Benefícios

Origem: issue #1180 (épico #1170). Branch: `item/1180-listas-nivel-busca-beneficios`.
Tempos: especificar não registrado · construir 117 (quase todo na fila de testes da máquina) · verificar 12 (regressão 4) · entregar 3

Código de referência: `epico/1170-correcoes` em `2b5e8e9e`. Aprovado pela coordenação em 26/12/2026, com D1 a D4 como propostas; D5 fica fora deste item e vai para a #1200.

## O que muda para quem usa

- **Nível (D1):** o filtro acha a faixa **atual** do aluno na modalidade, a mesma que a linha mostra; faixa antiga não conta.
- **Busca (D2):** a lista de alunos acha por nome, e-mail, início do CPF e trecho do telefone, com ou sem pontuação. CPF e telefone só contam quando o termo tem apenas números e pontuação, com 3 dígitos ou mais.
- **Responsável (D3):** o CPF ou telefone do responsável não acha o menor nesta lista; a busca global (Ctrl+K) já acha o responsável e mostra de quem ele é.

**Tamanho:** pequeno, um PR, duas etapas. Sem migração, sem tela e sem referência visual.

## 1. Objetivo

Fazer três consultas de lista devolverem o que a tela já promete: alunos de um nível, alunos por CPF, e-mail ou telefone, e benefícios dos dois tipos juntos. Contrato e mock passam a dizer o mesmo que o servidor.

Fora do escopo:
- qualquer mudança no front fora de `src/mocks` (ver D5, o termo com CPF no endereço da página);
- escolha múltipla em Nível e Selo (hoje um por vez, na tela, no contrato e no servidor);
- a busca global e as outras listas (Cobranças e Benefícios continuam buscando pelo nome do aluno);
- achar o aluno pelo CPF ou telefone do responsável (D3).

## 2. Requisitos

- R1 (ALU-08, RF-ALU-01): `levelId` devolve quem tem aquele nível **como faixa atual**, numa modalidade não encerrada, a mesma faixa que a linha mostra. Combina com modalidade e turma na mesma linha da matrícula.
- R2 (ALU-09, RF-ALU-01): `q` acha por nome, CPF, e-mail e telefone do aluno, com ou sem pontuação, sem ampliar o alcance e sem pôr esses dados na resposta.
- R3 (CTR-01, RNF-51): `type` de `/benefits` aceita os dois tipos, separados por vírgula.
- R4: `docs/openapi.yaml` e o mock dizem o mesmo que o servidor nos três.

## 3. Critérios de aceite

Os marcados com [falha hoje] reprovam no código atual.

- **CA1 [falha hoje].** Dado Ana com faixa atual Azul e Bia sem graduação no Jiu-Jitsu, quando a gestão filtra `modalityId=<Jiu>&levelId=<Azul>`, então vem só Ana e `total` é 1. Só com `levelId`, também.
- **CA2.** Dado Ana que já foi Branca, ou que tem um registro Roxa corrigido, quando filtra por Branca ou Roxa, então não vem ninguém: vale a faixa atual.
- **CA3.** Dado o nível de uma modalidade com a graduação desligada, ou numa matrícula encerrada, então vem vazio, como a linha. Nível inexistente ou de outra organização: 200 vazio. `levelId` que não é UUID: 400.
- **CA4.** Dado `levelId=<Azul do Jiu>` com `modalityId=<Judô>`, ou com a turma de outra modalidade, então vem vazio. Com a turma certa do Jiu, vem Ana.
- **CA5 [falha hoje].** Dado o aluno com CPF 52998224725, e-mail ana@exemplo.test e telefone 21987654321, quando busca por `529.982.247-25`, `52998224725`, `529.982`, `ANA@exemplo`, `(21) 98765-4321`, `21987654321`, `98765` ou `+55 21 98765-4321`, então vem só ele.
- **CA6.** Dado um termo com letras e número (`ana1@exemplo.test`, `Turma 2`) ou com menos de 3 dígitos (`21`), então CPF e telefone não entram na comparação; nome e e-mail, sim.
- **CA7 (alcance).** Dado um aluno só de outra unidade, quando o Administrador busca pelo CPF, e-mail ou telefone dele, então `items` vem vazio e `total` é 0, igual a um CPF que não existe. O mesmo com aluno de outra organização, para o Coordenador. Professor, Aluno e Responsável: 403 com esses termos.
- **CA8.** Dado o aluno achado pelo CPF, então a resposta não traz CPF, e-mail nem telefone, e `counts` é igual ao da lista sem `q`.
- **CA9 [falha hoje].** Dado um benefício de cada tipo, quando `type=PERCENT,AMOUNT`, então vêm os dois, e `total` e `counts` os contam. `type=PERCENT,X` e `type=X`: 400 em `type`. `type=` vazio: sem filtro.
- **CA10 [falha hoje].** O mock responde igual em CA1, CA5, CA6 e CA9, e o contrato declara `type` como lista e não diz mais que o nível fica "sem resultado".

## 4. Plano técnico

### Quem pode buscar por CPF

Conferido na especificação e no código. Nada é ampliado:
- a lista exige `STUDENT_MANAGE` (`Students.requireAccess`): Coordenador e Administrador. O Professor "nunca vê CPF" e não tem esta lista (`02-contas-e-acesso.md:119`, RF-ALU-01);
- o `where` soma `reachPredicate` (RN-ALU-07) com "e". A busca só escolhe entre alunos que a pessoa já lista e cuja ficha, com CPF e telefone, ela já abre (`Students.detail` usa o mesmo alcance). Fora dele, a resposta é a mesma de um CPF inexistente;
- o caminho que alcança a organização inteira continua sendo só o `GET /students/lookup` da matrícula (RN-ALU-06). **Não usar** `inOrganization`, da #1179, aqui;
- a linha segue sem CPF, e-mail e telefone.

**Cuidado que decide o isolamento:** o grupo de alternativas de `q` precisa ficar entre parênteses. Sem eles, o `or` fura o filtro de organização e de alcance. CA7 existe para isso.

### Causas

1. Nível: `student/Students.java:197-198`, `and false` posto antes de a graduação existir.
2. Busca: `Students.java:146`, só `s.name_key like :q`.
3. Benefícios: `benefit/BenefitController.java:34` recebe `String type`, e `Benefits.java:67` compara o texto inteiro `PERCENT,AMOUNT` com os valores aceitos.

### Servidor

**`student/Students.java`**

- *Nível.* A faixa da linha já é calculada em `rows()` (`left join lateral ... g`). Extrair o miolo dela, do `from` ao `limit 1`, para uma constante `CURRENT_GRADUATION` (alias `m` = `enrollment_modality`) e usar nos dois lugares, para filtro e linha nunca divergirem:
  ```java
  // na linha:   "left join lateral (select sg.level_id, gl.name, ..., sg.degree" + CURRENT_GRADUATION + ") g on true "
  // no filtro:  " and (select sg.level_id" + CURRENT_GRADUATION + ") = :level"
  ```
  O filtro entra **dentro** do `exists` de modalidade e turma (`:182`), cuja condição passa a ser `modalityIds != null || classIds != null || f.levelId() != null`. Assim nível, modalidade e turma valem na mesma linha. A regra de situação de lá não muda: sem turma, `<> 'ENDED'` (a bloqueada entra); com turma, `= 'ACTIVE'`. Apagar o `and false` e o comentário D13.
  Descartado: `exists` em qualquer graduação do aluno, porque acharia a faixa antiga.
- *Busca.* No lugar da linha 146:
  ```java
  where.append(" and (s.name_key like :q escape '\\' or lower(s.email) like :q escape '\\'");
  params.put("q", ...);            // como hoje
  String digits = contactDigits(q);
  if (digits != null) {
      where.append(" or s.cpf like :cpf or s.phone like :phone");
      params.put("cpf", digits + "%");
      params.put("phone", "%" + digits + "%");
  }
  where.append(")");
  ```
  `contactDigits`: nulo se o termo tem algo além de dígito, espaço e `( ) . + - /`; tira a pontuação; com mais de 11 dígitos e começo 55, tira o 55 (como `NewUnit.phone`); nulo com menos de 3 dígitos.
  É o critério da busca global (RF-BUS-01: CPF pelo início, telefone e e-mail por trecho), com uma diferença proposital: `GlobalSearch` tira os dígitos de qualquer termo, então `ana1@...` procura telefones que contêm "1" e traz quase todo mundo.
  `s.phone` dispensa `regexp_replace`: o único `insert` de aluno (`StudentRegistration.java:163`), a edição e o portal passam por `NewUnit.phone`, que grava só dígitos. O cadastro rápido e o seed também.

**`benefit/BenefitController.java`**: `type` vira `java.util.List<String>`.

**`benefit/Benefits.java`**: `Filter.type` vira `List<String>`; `MultiFilter.of("type", f.type())` e recusa com `ApiValidationException("type", "valor inválido")` se algum não estiver em `PERCENT, AMOUNT`; a condição vira `b.type in (:type)`. É o modelo de `Charges.java:169-172`. `enumValue` continua para `status`.

### Índice e custo

Sem índice novo. O nome já é buscado por trecho (`%termo%`), que lê os alunos da organização; e-mail e telefone somam duas comparações por aluno já lido. O índice único `student_org_cpf` não ajuda, porque o `or` obriga a ler as linhas de todo jeito. A busca global faz a mesma leitura, com o mesmo registro ("criar o índice de trigrama se passar de 300 ms com 10 mil alunos"). O nível usa `student_graduation_student (organization_id, student_id, modality_id)`, uma busca por linha de matrícula. O tempo não foi medido.

### Contrato (`docs/openapi.yaml`)

- `/students` (`:4301`): `q` acha por nome (sem acento nem caixa), e-mail, CPF pelo início e telefone por trecho; CPF e telefone só entram quando o termo tem só números e pontuação, com 3 dígitos ou mais. Só dentro do alcance, e nunca na resposta.
- `levelId` (`:4313`): "Faixa atual do aluno numa modalidade não encerrada, a mesma de `level` na linha; vale na mesma modalidade de `modalityId` e `classId`. Nível inexistente ou de outra organização: lista vazia." Continua um UUID só.
- `type` de `/benefits` (`:4008`): `style: form, explode: false`, `type: array`, `maxItems: 50`, `items` com o enum, e a descrição dos outros filtros de lista.

### Mock (`frontend/src/mocks/handlers.ts`)

- `/benefits` (`:4941`, `:4946`, `:4960`): `type` por `multi(p, "type")`; algum valor fora do enum, 400; filtro `!type || type.includes(b.type)`; `"type"` entra em `multiBad`.
- `/students`: `sameRow` ganha `(!levelId || rowBelt(s.id, m.modalityId)?.id === levelId)` e passa a valer também só com nível; sai o `.filter(() => !p.get("levelId"))` e o trecho do comentário que diz que o nível não existe. O filtro por nome (`:6116`) vira uma função pequena com a mesma regra de `contactDigits`.
- O mock da busca global (`busca.ts`) acha só por nome; fica como está.

### Telas

Nada muda. A lista já manda `q` e `levelId`, e Benefícios já manda `PERCENT,AMOUNT`. Os três primeiros critérios da issue fecham sem tela.

### Especificação

`docs/especificacao/08-alunos-e-responsaveis.md:42` (RF-ALU-01) não diz o que a busca acha nem qual nível o filtro usa.
- Texto atual: "filtros por modalidade, turma, nível, faixa etária, situação financeira e selos; colunas configuráveis por usuário; paginação."
- Texto novo: "busca por nome, CPF, e-mail ou telefone do aluno, com ou sem pontuação, só entre os alunos que o perfil alcança; filtros por modalidade, turma, nível (a faixa atual na modalidade), faixa etária, situação financeira e selos; colunas configuráveis por usuário; paginação."

RNF-51 e RF-BEN-01 já cobrem o R3.

### Quem mais usa

| O que muda | Uso | Efeito |
| --- | --- | --- |
| `Students.list` | `StudentController`; `home/CoordinatorHome.java:157` (contagem por selo) | o segundo passa `q` e `levelId` nulos: nenhum |
| `Students.Filter` | os mesmos | a assinatura não muda |
| `rows()` | lista e ficha | só a extração da constante; o SQL final é igual |
| `Benefits.Filter` | só `BenefitController` | troca de tipo |
| `GET /benefits` | página de Benefícios e ficha do aluno (`studentId`) | a ficha não manda `type` |

### Testes que existem

Nenhum deve quebrar. `StudentListEnrollmentIT:124-125` usa um nível aleatório e continua vazio, mas o comentário ("ninguém o tem") fica errado: corrigir. `StudentListIT` busca `100%`, `%` e `_`; o `%` não é pontuação de CPF ou telefone, então só o nome conta. `students.msw.test.ts:246` também usa nível desconhecido. Todos os alunos de `StudentListIT` têm o mesmo telefone e e-mail: os casos de CA5 precisam gravar os seus.

### Riscos

- **Isolamento:** os parênteses do `or`, coberto por CA7.
- **Mais resultados ao digitar um nome:** o e-mail entra por trecho, então "silva" traz também quem só tem "silva" no e-mail. É o que a busca global já faz (D2).
- **Auditoria e concorrência:** só leitura, nada a gravar.
- **Cruzamentos:** a #1194 mexe em `handlers.ts` e `openapi.yaml`. Se ela entrar antes, rodar `npm run contrato:mock` aqui, porque `type` de `/benefits` muda no contrato, e tirar as três exceções da #1180 na fumaça. Se entrar depois, ela regera a tabela sozinha. #1186, #1190 e #1196 também tocam `openapi.yaml`, em outros trechos.

## 5. Tarefas

**Etapa 1: servidor, contrato e especificação**
- [x] T1: testes primeiro, para ver falhar. `StudentListEnrollmentIT` (CA1 a CA4; reaproveitar `level` e `graduate`), `StudentListIT` (CA5 a CA8), `BenefitListIT` (CA9).
- [x] T2: `Students.java`, `BenefitController.java`, `Benefits.java`.
- [x] T3: `openapi.yaml` e RF-ALU-01.
  Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest='OpenApiContractTest,ContractRoutesTest' -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=StudentListIT,StudentListEnrollmentIT,BenefitListIT,StudentAnonymizationIT" -Djacoco.skip=true`

**Etapa 2: mock**
- [x] T4 (CA10): `students.msw.test.ts` (nível Azul do adulto matriculado, que hoje volta vazio; CPF e telefone, com e sem pontuação), `benefits.msw.test.ts` e `listsMulti.msw.test.ts` (dois tipos; um inválido no meio dá 400), depois `handlers.ts`.
  Prova, em `frontend/`: `npm run lint`, `npm run typecheck` e `npx vitest run src/mocks/students.msw.test.ts src/mocks/benefits.msw.test.ts src/mocks/listsMulti.msw.test.ts src/mocks/cenarios-alunos.msw.test.ts src/features/students/StudentsPage.test.tsx src/features/benefits/BenefitsPage.test.tsx`. `handlers.ts` puxa quase a suíte toda no `vitest related`; o resto é do CI.

## 6. Decisões

- **D1. Qual nível o filtro acha?** (a) a faixa atual; (b) qualquer faixa que o aluno já teve. **Recomendada: a**, que é o que a linha mostra. Visível.
- **D2. Quando comparar CPF e telefone?** (a) só com termo de números e pontuação, com 3 dígitos ou mais; (b) com os dígitos de qualquer termo, como a busca global. **Recomendada: a**, para um número no meio de um nome ou e-mail não trazer a lista inteira. O e-mail entra sempre, como na busca global. Visível.
- **D3. O CPF ou telefone do responsável acha o menor?** (a) não; (b) sim. **Recomendada: a.** O campo e a issue falam do aluno, e a busca global já acha o responsável e mostra de quem ele é. Consequência: o menor sem CPF próprio não aparece pelo CPF do pai nesta lista. Visível.
- **D4. Benefícios: aceitar lista ou travar a tela em um tipo?** (a) o servidor aceita lista; (b) `single: true` na tela. **Recomendada: a**, pela RNF-51 e por não mexer em tela. `type` passa a exigir maiúsculas, como o contrato diz; nenhum chamador manda minúsculas.
- **D5. CPF e telefone no endereço da página (fica fora, na #1200).** A regra 5 de "Rotas e telas" (`docs/design/README.md:186`) diz que CPF e telefone não vão para o endereço. A lista de alunos já desrespeita isso: o campo convida a digitar o CPF e o `QueryPage.tsx:296` grava o termo em `?q=`, que também segue para o endereço da ficha. Este item não cria o problema, mas a busca passa a funcionar e será mais usada. Corrigir é mudança de comportamento da tela, num componente de todas as listas: o termo que parece CPF, telefone ou e-mail ficaria só na memória e se perderia ao recarregar. (a) deixar fora e abrir registro próprio; (b) incluir aqui. **Recomendada: a**, porque nenhum critério da issue depende disso e a ordem é não mudar tela.

## Construção

Os testes das duas etapas foram escritos antes e falharam pelo motivo certo: 4 no back-end (nível vazio, CPF vazio nas duas classes de caso e 400 com os dois tipos) e 3 no mock (contrato sem lista, CPF vazio e nível vazio).

| Critério | Prova |
| --- | --- |
| CA1 a CA4 | `StudentListEnrollmentIT.levelFilter`, também com a bloqueada, a encerrada e outra organização |
| CA5, CA6, CA8 | `StudentListIT.searchByContact` |
| CA7 | `StudentListIT.searchByContactKeepsReach`: a resposta fora do alcance é idêntica à de um CPF inexistente |
| CA9 | `BenefitListIT.filters` |
| CA10 | `students.msw.test.ts`, `benefits.msw.test.ts` |

Rodada final, com a branch do épico até a #1190: back-end 48 testes em 8 classes, sem falha (as do plano mais `GlobalSearchIT` e `StudentsFinancialIT`); front 108 testes em 6 arquivos, sem falha; `lint` e `typecheck` verdes.

**CPF em log, conferido por leitura.** O servidor não grava a query string: não há log de acesso do Tomcat nem filtro que registre a requisição, o tratador de erros registra só a exceção, e a métrica HTTP usa o modelo da rota. O log em JSON ainda mascara CPF (`SensitiveDataMasker`), mas não telefone nem e-mail. Duas ressalvas fora do código da API: o log de acesso padrão do nginx da imagem do front registra o endereço da página ao recarregar, com `?q=` (parte da D5, na #1200), e o proxy da hospedagem pode registrar o endereço da chamada.

Desvios do plano: `listsMulti.msw.test.ts` não mudou, porque os casos de tipo couberam em `benefits.msw.test.ts`. A #1194 não tinha entrado: quem vier depois roda `npm run contrato:mock` e tira as três exceções da #1180 na fumaça.

## Verificação

### Rodada 1 — OK

- Leitura do diff: os parênteses do `or` mantêm organização e alcance valendo para nome, e-mail, CPF e telefone; `CURRENT_GRADUATION` é a mesma consulta na linha e no filtro.
- Com a #1196 e a #1172 trazidas: 324 testes rápidos e 40 de integração em 7 classes; lint, tipos, build, 1.020 de estrutura e 444 do front (alunos, benefícios e mocks). 0 falhas.
