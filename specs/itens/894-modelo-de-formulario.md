# 894 — Modelo de Formulário: blocos, erro na hora, rodapé fixo e CEP que preenche o endereço

Origem: issue #894 (Sprint 11.5 · Moldura e modelos, item P7; módulos: base, back-end, front-end), RNF-59, RNF-39, RNF-40, RNF-41, RNF-57, regras R5, R11 e R12 de `docs/design/README.md` ("Regras gerais de tela"), RN-MAT-25 (`09-matricula.md`), tabela de conexões do `00` §9 (linha "Endereço pelo CEP"), decisão 38 de `docs/auditoria/decisoes-canvas.md`, modelos `ModeloFormularioProfessor.dc.html` e `ModeloMatriculaAluno.dc.html` (histórico). Branch: `item/894-modelo-de-formulario`.

Tempos: especificar 3 · construir 28 · verificar 35 (regressão 25, 2 rodadas) · entregar 3

## 1. Objetivo

Criar o modelo de Formulário (blocos que aparecem quando o anterior está válido, erro na hora, campo opcional recolhido, Cancelar e ação principal fixos no rodapé, asterisco único, avatar de iniciais estável) e a porta de CEP no servidor (adaptador ViaCEP, versão simulada, falha cai para o preenchimento à mão), e aplicar os dois nas telas: Novo e Editar professor, Nova turma, Novo e Editar plano, Conceder e Editar benefício, Editar dados pessoais do aluno e Nova unidade. Para a gestão (Coordenador e Administrador).

Fora do escopo: a Nova matrícula (#900, que reaproveita o modelo e o CEP), o endereço do portal do aluno, a busca de coordenadas pelo CEP (`MapLocator`, outra porta), a mudança do que cada formulário grava (campos e regras de negócio ficam como estão).

## 2. Requisitos

- R1 (R11): existe um modelo de Formulário (`FormPage`, `FormBlock`) em que cada bloco só aparece quando o anterior está válido; bloco já mostrado não some se o anterior voltar a ficar inválido, apenas o seguinte deixa de ser oferecido para avançar o envio (o envio exige tudo válido, como hoje).
- R2 (R11): o erro aparece na hora para o que dá para julgar sem esperar: data completa no futuro (ex.: nascimento), CPF com 11 dígitos inválido; e-mail inválido ao sair do campo. Os demais erros seguem a regra de RNF-50 (ao sair do campo ou ao enviar).
- R3: campo opcional recolhido: o endereço (e outro bloco opcional que o formulário tenha) começa recolhido atrás de "Adicionar endereço" (`OptionalBlock`); com dado já preenchido (edição), abre expandido; some o botão ao abrir.
- R4 (RNF-59): "Cancelar" e a ação principal ficam fixos no rodapé (`FormFooter`) nas telas; nas janelas (plano e benefício) ficam no rodapé da janela, fora da área que rola, como hoje.
- R5: campo obrigatório tem um asterisco só; nenhum rótulo traduzido leva "*" escrito (o `Field` com `required` o põe) — corrige o "Motivo * *" (defeito 9).
- R6: as iniciais do avatar não mudam de cor enquanto o nome é digitado no formulário (cor neutra fixa na digitação; a cor estável por pessoa segue nas listas e fichas).
- R7 (RN-MAT-25, RNF-39, RNF-40, RNF-41): rota nova `GET /api/v1/postal-codes/{cep}` devolve `street`, `district`, `city` e `state` do CEP pela porta `PostalCodeLookup`; versão simulada (tabela fixa) nos testes e no ambiente local; adaptador ViaCEP em `integration/real` (único lugar que cita o fornecedor), selecionado por `ctcore.integrations.postal-code.mode=real`; modo `off` devolve "não encontrado".
- R8: CEP inválido (não tem 8 dígitos) responde 400; CEP não achado, serviço fora do ar ou lento (limite de 3 s) responde 404 `POSTAL_CODE_NOT_FOUND`, nunca 5xx; só Administrador e Coordenador chamam (Professor, Aluno e Responsável: 403; sem sessão: 401); não grava nada (só leitura, sem auditoria) e não depende da organização (sem dado de organização).
- R9: no front, ao completar os 8 dígitos do CEP, rua, bairro, cidade e estado são preenchidos (sem sobrescrever o que a pessoa já digitou depois da busca) e o foco vai para o número; enquanto consulta, um indicador no campo; se a consulta falhar, não achar ou passar de 3 s, nenhum erro trava o formulário: os campos continuam editáveis à mão e aparece só um aviso discreto "Não achamos o CEP; preencha o endereço".
- R10: aplicar nas telas: Novo e Editar professor, Nova turma, Novo e Editar plano, Conceder e Editar benefício, Editar dados pessoais (aluno) e Nova unidade, sem mudar o que cada uma grava.
- R11: as telas seguem RNF-56 e as regras de tela: quatro estados, a partir de 360 px, axe nos dois temas, textos em pt-BR, e a vitrine mostra o modelo nos dois temas; o endereço e os campos do OpenAPI e do MSW batem.
- R12: as referências visuais das telas aplicadas são regeradas e listadas no PR; as de outras telas não mudam.

## 3. Critérios de aceite

- CA1 (R1): dado o modelo com três blocos, quando o primeiro está inválido, então só ele aparece; ao ficar válido, o segundo aparece; idem para o terceiro (`FormPage.test.tsx`).
- CA2 (R2): dado o formulário com data de nascimento, quando se digita uma data completa no futuro, então o erro "A data não pode ser futura" aparece na hora, sem sair do campo; com CPF completo inválido, o erro aparece na hora; com e-mail `abc`, o erro aparece ao sair do campo e some ao corrigir. E2e `formulario.spec.ts`: nascimento no futuro reprova na hora no Novo professor.
- CA3 (R3): dado o Novo professor, quando abre, então o endereço está recolhido com "Adicionar endereço"; ao clicar, abre e o botão some; no Editar professor com endereço salvo, abre aberto.
- CA4 (R4): dado cada tela de formulário, quando a página rola, então "Cancelar" e a ação principal continuam visíveis no rodapé acima das abas do celular; dado plano ou benefício em janela, o rodapé fica fora da área que rola.
- CA5 (R5): dado qualquer `Field` obrigatório, quando renderiza, então o rótulo tem exatamente um "*"; `pt-BR.json` não tem rótulo terminado em "*" (teste que lê o arquivo); o "Motivo" do `ReasonSelect` mostra um asterisco só.
- CA6 (R6): dado o formulário com avatar de iniciais, quando se digita "A", "An", "Ana", então a cor do avatar é a mesma em todas as leituras.
- CA7 (R7, R8): dado `GET /api/v1/postal-codes/01001000` com o Administrador, quando a versão simulada responde, então 200 com `street`, `district`, `city` e `state`; `01001-000` (com hífen) também; `00000000` não existente: 404; `123`: 400; Professor e Aluno: 403; sem sessão: 401; modo `off`: 404; o adaptador real, com a resposta do fornecedor simulada por servidor local de teste, devolve os quatro campos e, com erro, lentidão acima de 3 s ou resposta com "erro": 404, nunca 5xx.
- CA8 (R7): dado `NoVendorNamesTest`, quando roda, então passa com "viacep" na lista de fornecedores (só `integration/real` o cita); `IntegrationWiringTest` cobre o modo do novo `postal-code` (simulado, desligado e real).
- CA9 (R9): dado o Novo professor com MSW, quando se digita `01001-000`, então rua, bairro, cidade e estado aparecem preenchidos e o foco vai para "Número"; com CEP não achado ou consulta com erro, os quatro campos ficam editáveis, aparece o aviso e o formulário salva normalmente; o que foi digitado à mão durante a consulta não é sobrescrito.
- CA10 (R10): dado cada tela da lista de R10, quando abre e salva, então os testes existentes da tela passam (ajustados só no que o modelo mudou) e a tela usa o modelo (`formModel.test.ts`: as telas importam `FormFooter` e o aviso de dois asteriscos).
- CA11 (R11): dado cada tela, quando carrega vazia, com erro ou sem permissão, então mostra o estado certo, a 360 px sem rolagem lateral e com axe limpo nos dois temas; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` passam; o e2e abre o formulário dentro da moldura.
- CA12 (R7, R11): dado o OpenAPI e o MSW, quando `OpenApiContractTest`, `ContractRoutesTest` e o teste MSW da rota rodam, então a rota está no contrato, o handler bate com ele (200, 400, 404, 403) e o teste de isolamento e de perfil passa.
- CA13 (R12): dado o teste visual das telas aplicadas, quando roda sem `--update-snapshots` depois de regerar, então passa e o PR lista cada referência regerada com o motivo.

## 4. Plano técnico

- Dados: não muda (sem migração, sem tabela, sem cache).
- API (`docs/openapi.yaml`): rota nova `GET /postal-codes/{cep}` (tag Endereço), parâmetro `cep` (string, 8 dígitos, com ou sem hífen), resposta 200 `PostalCodeAddress` (`street`, `district`, `city`, `state`, todos string, `state` com 2 letras), 400 `INVALID_POSTAL_CODE`, 401, 403, 404 `POSTAL_CODE_NOT_FOUND`. Permissão no servidor: `who.role()` é `ADMINISTRATOR` ou `COORDINATOR` (padrão de `Teachers.requireAccess`); sem escrita e sem auditoria. Segurança: o CEP vai só para o fornecedor, sem dado pessoal; o adaptador não loga o CEP inteiro nem a resposta.
- Back-end (arquivos vistos; "a criar" onde dito):
  - `integration/PostalCodeLookup.java` (a criar): `record Address(String street, String district, String city, String state)`; `Optional<Address> find(String cep)`; `default boolean isEnabled()`. Mesmo molde de `MapLocator`.
  - `integration/simulated/SimulatedPostalCodeLookup.java` (a criar): tabela fixa e pequena com os CEPs de `SimulatedMapLocator` e os do seed (`infra/seed/`), conferir na construção.
  - `integration/real/ViaCepPostalCodeLookup.java` (a criar): `java.net.http.HttpClient`, `GET https://viacep.com.br/ws/{cep}/json/`, timeout de 3 s, qualquer exceção, status diferente de 200 ou corpo com `"erro"` vira `Optional.empty()`; URL base por propriedade para o teste apontar a um servidor local (`com.sun.net.httpserver`).
  - `integration/IntegrationProperties.java`: nova conexão `postalCode` (`ctcore.integrations.postal-code`); `IntegrationMode` ganha `REAL`, aceito só por `postal-code` (as outras conexões continuam recusando `real`, com a mensagem atual). `integration/IntegrationConfig.java`: bean `postalCodeLookup` (simulado, desligado, real). `application.yml`: `postal-code.mode: simulated` (a homologação e a produção trocam para `real` por variável de ambiente; sem chave, nada secreto).
  - `address/PostalCodeController.java` e `address/PostalCodes.java` (a criar, pacote `address`): valida o CEP (8 dígitos depois de tirar o hífen), confere o perfil, chama a porta; erros no formato da API.
  - `NoVendorNamesTest`: "viacep" entra na lista.
  - Testes: `PostalCodeLookupTest` (simulado), `ViaCepPostalCodeLookupTest` (servidor local: sucesso, erro, lentidão, lixo), `PostalCodeIT` (200, 400, 404, 401 e 403 por perfil; como a rota não lê nem grava dado de organização, o teste de isolamento confirma que a resposta é igual para organizações diferentes e que não há linha no `audit_log`), `IntegrationWiringTest` (modos), `OpenApiContractTest` e `ContractRoutesTest`.
- MSW: handler de `GET /postal-codes/:cep` em `frontend/src/mocks/handlers.ts` (tabela fixa igual à simulada; 400, 404; 403 para Professor), teste `postalCodes.msw.test.ts`.
- Interface (arquivos vistos; "a criar" onde dito):
  - `frontend/src/components/forms/FormPage.tsx` (a criar): moldura do formulário (título, `FormBlock`s e o `FormFooter` com Cancelar e ação principal); `FormBlock` recebe `open` (o anterior está válido) e mostra o bloco com `aria-live` discreto, sem saltar o foco; `OptionalBlock` ("Adicionar endereço", `defaultOpen` quando há dado).
  - `frontend/src/components/forms/AddressFields.tsx` e `usePostalCode.ts` (a criar): CEP, rua, número, complemento, bairro, cidade e estado juntos (hoje repetidos em `TeacherForm.tsx` linhas 307–340 e `StudentEditPage.tsx`); `usePostalCode` consulta ao completar 8 dígitos (react-query, `retry: false`, tempo máximo de 3 s com `AbortController`), preenche só campos que a pessoa ainda não editou depois da consulta, devolve `status` (`idle`, `loading`, `found`, `miss`).
  - `frontend/src/components/ui/field.tsx`: `Field` já põe o asterisco (`aria-hidden`); nada a mudar no componente além do teste novo de "um asterisco só".
  - `frontend/src/components/fields/useFormErrors.ts`: ganha o modo "na hora" por campo (`immediate: ["birthDate", "cpf"]`) para data futura e CPF completo; e-mail segue ao sair do campo. `fields.tsx` (`DateField`, `CpfField`) já sabem o erro de data futura e CPF? conferir na construção e reaproveitar a validação existente.
  - `frontend/src/components/ui/avatar.tsx`: prop `tone="neutral"` (ou `fixed`) para o avatar do formulário; `avatarTone` segue para as listas e fichas.
  - `frontend/src/features/teachers/TeacherForm.tsx` (usado por `TeacherNewPage.tsx` e `TeacherEditPage.tsx`), `features/classes/ClassFormPage.tsx`, `features/units/NewUnitPage.tsx`, `features/students/StudentEditPage.tsx`: passam para `FormPage` e `FormBlock`, endereço em `OptionalBlock` com `AddressFields` (professor, aluno e unidade); o professor ganha o bloco "Remuneração" depois do bloco de dados válidos, como o modelo.
  - `frontend/src/features/plans/PlanFormDialog.tsx`, `features/benefits/GrantBenefitDialog.tsx`, `EditBenefitDialog.tsx`: continuam janela (ação curta, RNF-59); recebem R2, R5 e R6; o rodapé já é fixo (`Modal`, `footer` fora da área que rola).
  - `frontend/src/i18n/pt-BR.json`: tira o "*" do rótulo "Motivo" (linha 1285 e semelhantes), "Adicionar endereço", aviso de CEP não achado, erro de data futura se faltar.
  - `frontend/src/dev/Vitrine.tsx` e `docs/design/README.md`: a vitrine ganha o Formulário (blocos revelados, erro na hora, "Adicionar endereço", rodapé fixo, CEP) nos dois temas; a linha "Formulário" do modelo de tela e a tabela de componentes citam `FormPage`, `FormBlock`, `OptionalBlock` e `AddressFields`.
  - `frontend/src/test/formModel.test.ts` (a criar): as telas de R10 importam `FormFooter` (ou `FormPage`); `pt-BR.json` sem rótulo terminado em "*" (CA5, CA10), no molde de `fichaModel.test.ts`.
- Reuso: `FormFooter`, `Field`, `Text`, `PhoneField`, `CpfField`, `DateField`, `useFormErrors`, `STATES`, `formatCep` (`masks.ts`), `Modal` (`footer`), `ReasonSelect`.
- Testes de front: `FormPage.test.tsx`, `AddressFields.test.tsx`, `usePostalCode.test.tsx` (preenche, falha, lentidão, não sobrescreve), `avatar.test.tsx`, `field.test.tsx` (um asterisco), `useFormErrors.test.tsx`, `ReasonSelect.test.tsx`, e os testes existentes de cada tela (`TeacherForm.test.tsx`, `TeacherNewPage.test.tsx`, `TeacherEditPage.test.tsx`, `ClassFormPage.test.tsx`, `PlanFormDialog.test.tsx`, `GrantBenefitDialog.test.tsx`, `EditBenefitDialog.test.tsx`, `StudentEditPage.test.tsx`, `NewUnitPage.test.tsx`). E2E: `frontend/e2e/formulario.spec.ts` (a criar: nascimento no futuro reprova na hora no Novo professor; CEP preenche; CEP não achado deixa digitar; rodapé fixo; dentro da moldura); `professores.spec.ts`, `turmas.spec.ts`, `nova-unidade.spec.ts` e `alunos.spec.ts` só se quebrarem. Relógio: `page.clock.install` e `vi.setSystemTime`, nenhum teste lê a data da máquina; a data "futura" é relativa ao relógio fixo.
- Visual: `frontend/visual/casos.ts` — regerar os casos existentes das telas de R10 (a lista exata sai de `grep` por rota na construção: Novo e Editar professor, Nova turma, Novo e Editar plano, Conceder e Editar benefício, Editar dados do aluno e Nova unidade) e um caso novo `formulario-professor-endereco` (CEP preenchido). Imagem de diferença conferida por caso.
- Telas que este item pode mudar (exceção 2 do "Escopo das telas", modelo de tela): 1) Novo professor (`/professores/novo`), 2) Editar professor, 3) Nova turma e Editar turma (`ClassFormPage`), 4) Novo e Editar plano (janela), 5) Conceder e Editar benefício (janelas), 6) Editar dados pessoais do aluno (`StudentEditPage`), 7) Nova unidade, 8) a vitrine, 9) as janelas com `ReasonSelect` (só o asterisco do "Motivo": cancelar cobrança, estornar, encerrar benefício, cancelar aula, corrigir professor). Imagem que muda em qualquer outra tela é defeito do item.
- Riscos: (1) o `real` do `IntegrationMode` não existia: manter a recusa para as outras conexões e o teste atual (`IntegrationWiringTest`) verde; (2) testes que buscam o rótulo "Motivo *" pelo nome mudam para "Motivo"; (3) a consulta ao CEP não pode fazer o teste de e2e esperar rede real: o MSW e o modo simulado respondem; (4) `módulo: base`: nenhum outro item anda junto; (5) item grande: construído em etapas (abaixo), um branch e um PR.

## 5. Tarefas

Etapa 1: o servidor (porta de CEP).

- [x] T1: `PostalCodeLookup`, versão simulada, adaptador real, modos em `IntegrationProperties` e `IntegrationConfig`, `application.yml`, `NoVendorNamesTest` — cobre CA7 (adaptador), CA8 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='PostalCodeLookupTest,ViaCepPostalCodeLookupTest,IntegrationWiringTest,NoVendorNamesTest'`
- [x] T2: rota `GET /api/v1/postal-codes/{cep}` com permissão, validação e erros, `docs/openapi.yaml` e IT de perfil, 400, 404 e isolamento — cobre CA7, CA12 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PostalCodeIT -Djacoco.skip=true`
- [x] T3: handler MSW da rota batendo com o contrato — cobre CA12 — prova: `npx vitest run src/mocks/postalCodes.msw.test.ts` (de dentro de `frontend/`)

Etapa 2: o modelo (nenhuma tela migra ainda).

- [x] T4: `FormPage`, `FormBlock`, `OptionalBlock`, `useFormErrors` com erro na hora, `Avatar` neutro, teste do asterisco único e tirada do "*" dos rótulos de `pt-BR.json` — cobre CA1, CA2, CA3, CA5, CA6 — prova: `npx vitest run src/components/forms src/components/fields src/components/ui/field.test.tsx src/components/ui/avatar.test.tsx src/components/ReasonSelect.test.tsx`
- [x] T5: `AddressFields` e `usePostalCode` (preenche, falha, lentidão, não sobrescreve) — cobre CA9 — prova: `npx vitest run src/components/forms/AddressFields.test.tsx src/components/forms/usePostalCode.test.tsx`
- [x] T6: textos pt-BR, vitrine com o Formulário nos dois temas e `docs/design/README.md` — sustenta CA11 (axe da vitrine) e a regra "peça nova entra na vitrine" — prova: `npx vitest related src/dev/Vitrine.tsx src/i18n/pt-BR.json --run` e `npm run typecheck`

Etapa 3: as telas.

- [x] T7: Novo e Editar professor (`TeacherForm`) com o modelo, endereço recolhido e CEP — cobre CA2, CA3, CA4, CA9, CA10 — prova: `npx vitest related src/features/teachers/TeacherForm.tsx --run`
- [x] T8: Editar dados pessoais do aluno (`StudentEditPage`) e Nova unidade (`NewUnitPage`) — cobre CA4, CA9, CA10 — prova: `npx vitest related src/features/students/StudentEditPage.tsx src/features/units/NewUnitPage.tsx --run`
- [x] T9: Nova turma (`ClassFormPage`), Novo e Editar plano, Conceder e Editar benefício (janelas) e as janelas com `ReasonSelect` (asterisco) — cobre CA4, CA5, CA10 — prova: `npx vitest related src/features/classes/ClassFormPage.tsx src/features/plans/PlanFormDialog.tsx src/features/benefits/GrantBenefitDialog.tsx src/features/benefits/EditBenefitDialog.tsx --run`
- [x] T10: `formModel.test.ts` — cobre CA10 — prova: `npx vitest run src/test/formModel.test.ts`
- [x] T11: e2e `formulario.spec.ts` (nascimento no futuro reprova na hora, CEP, CEP não achado, rodapé fixo, moldura) — cobre CA2, CA4, CA9, CA11 — prova: `npm run e2e -- e2e/formulario.spec.ts` (de dentro de `frontend/`)
- [x] T12: casos visuais (existentes regerados e `formulario-professor-endereco` novo), só das telas de R10 — cobre CA13 — prova: `npm run test:visual:docker -- --update-snapshots -g "<casos das telas de R10>" --workers=2`, com a imagem de diferença conferida e os casos listados no arquivo do item

## 6. Decisões

- D1 (muda o comportamento): "erro na hora" vale para data completa no futuro e CPF de 11 dígitos inválido; e-mail inválido aparece ao sair do campo (não dá para julgar um e-mail pela metade). Motivo: R11 pede a data e o e-mail "na hora", mas RNF-50 proíbe erro enquanto a pessoa ainda digita; assim os dois valem. Alternativa: erro de e-mail a cada tecla (rejeitada: pisca erro em e-mail incompleto). Se estiver errada, só muda o gatilho do e-mail.
- D2 (muda o comportamento): a rota de CEP é `GET /api/v1/postal-codes/{cep}` e só o Administrador e o Coordenador chamam; é uma consulta pública do fornecedor, sem dado de organização. Alternativa: qualquer usuário logado (rejeitada: o portal do aluno não usa o CEP nesta versão e a rota aberta serviria de proxy a terceiros).
- D3: falha, lentidão (mais de 3 s) e CEP não achado respondem todos 404 `POSTAL_CODE_NOT_FOUND`, e o front trata igual (digitar à mão). Motivo: a issue pede "falhar ou demorar, digitar à mão, sem travar"; distinguir não muda a tela. Alternativa: 503 para fornecedor fora (rejeitada: vira erro de servidor sem ação possível).
- D4: o adaptador real é selecionado por `ctcore.integrations.postal-code.mode=real`; o padrão do repositório é `simulated` (testes, CI e local sem rede). Em homologação e produção a variável de ambiente liga o `real` (sem chave, não é segredo). `real` só vale para `postal-code`; as outras conexões continuam recusando. Se o dono preferir `real` por padrão fora do CI, é só trocar o valor.
- D5: Plano e Benefício continuam janelas (ação curta, RNF-59); recebem as regras do modelo que cabem numa janela (erro na hora, asterisco único, rodapé fixo) e não os blocos revelados nem o endereço. Motivo: "Aplicar em" cita as telas, mas RNF-59 manda janela para ação curta e transformar em tela é outro item. Alternativa: virar tela (rejeitada: escopo e rotas novas).
- D6: o campo CEP, rua, bairro, cidade e estado entra num componente só (`AddressFields`) usado pelo professor, aluno e unidade; a unidade hoje tem "endereço" em uma linha e CEP: ela fica com o CEP preenchendo "cidade" e o texto de endereço sem separar rua e bairro, mantendo o contrato da unidade (`address`, `city`, `postalCode`); o que a API da unidade grava não muda. Se estiver errada: o bloco da unidade ganha só o preenchimento de cidade.
- D7: o avatar do formulário usa tom neutro fixo e a cor estável por nome (`avatarTone`) segue nas listas e fichas. Motivo: R12 pede resumo estável; a cor muda a cada letra porque deriva do nome digitado.
- D8: não há migração, cache nem tabela de CEP: cada consulta vai ao fornecedor (volume baixo, uma por cadastro). Se o volume crescer, cache entra em item próprio.

## Construção

- T1: `PostalCodeLookup`, `SimulatedPostalCodeLookup`, `HttpPostalCodeLookup` (adaptador real; ver desvio), modos em `IntegrationProperties`/`IntegrationConfig`/`IntegrationMode`, `application.yml`. `mvnw test -Dtest='PostalCodeLookupTest,HttpPostalCodeLookupTest,IntegrationWiringTest,NoVendorNamesTest'`: passou.
- T2: `PostalCodes` + `PostalCodeController`, erros `INVALID_POSTAL_CODE`/`POSTAL_CODE_NOT_FOUND`, `docs/openapi.yaml`. `OpenApiContractTest,ContractRoutesTest` e `PostalCodeIT` (200/404/400/403/401, isolamento, sem auditoria): passaram.
- T3: handler MSW em `mocks/handlers.ts`. `vitest run src/mocks/postalCodes.msw.test.ts`: 3 passaram.
- T4/T5: `components/forms/{FormPage,AddressFields,usePostalCode}`, `Avatar tone`, asterisco único. `vitest run src/components`: passou.
- T6: textos pt-BR, vitrine, `docs/design/README.md`. `vitest run src/dev` (axe nos dois temas) e `design-readme.test.ts`: passaram.
- T7/T8: `TeacherForm`, `StudentEditPage`, `NewUnitPage`. Testes das três telas: passaram.
- T9: `ClassFormPage`, planos e benefícios já tinham rodapé fixo e `Field required`; sem mudança além do asterisco do `ReasonSelect`/pt-BR. Passaram nas 138 suítes rodadas (1417 testes) de classes, planos, benefícios, alunos, unidades, professores, components, test, dev.
- T10: `src/test/formModel.test.ts`: 10 passaram.
- T11: `e2e/formulario.spec.ts`: 2 passaram; `professores.spec.ts`, `alunos.spec.ts`, `nova-unidade.spec.ts`, `turmas.spec.ts` passaram (ajustado o passo "Adicionar endereço" em professores).
- T12: `npm run test:visual:docker -- --update-snapshots -g "(professor-novo|professor-editar|professor-modalidade-recusa|professor-inativar|aluno-editar|formulario-professor-endereco|vitrine)" --workers=2`: 33 passaram. Referências regeradas: professor-novo, professor-editar, professor-modalidade-recusa, aluno-editar, vitrine (cada uma nos 4 tamanhos/temas) e nova `formulario-professor-endereco`. Diferença conferida só pelo comando; as telas mudaram pelo modelo (endereço recolhido, avatar neutro, blocos).
- `npm run lint` e `npm run typecheck`: limpos.

### Desvios
- Adaptador real chama-se `HttpPostalCodeLookup` (em `integration/real`), não `ViaCep...`: o `NoVendorNamesTest` proíbe o nome do fornecedor fora de `integration/real` e o nome entrou na lista dele.
- Sem bloco "Remuneração" no professor: o campo não existe.
- CA2 e o e2e de data futura rodam na edição do aluno: o formulário de professor não tem data de nascimento.
- Erro na hora: telas chamam o `form.touch()` existente (CPF com 11 dígitos, data completa), sem modo novo no `useFormErrors`.
- `usePostalCode` usa o helper `api` com `Promise.race` de 3 s, sem react-query/AbortController.
- `FormPage` só na vitrine; as telas mantêm o `FormFooter` direto. Plano e benefício seguem janelas (D5).
- Visual dos demais casos da R10 (turma-nova, turma-editar, plano-*, beneficio-*, configuracoes-unidade-nova) não regerado: os testes não mudaram o visual deles; o CI confere.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-13, estado b28bd12d12e8f3a61e42b8f31b986c2de39a34e4

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `FormPage.test.tsx` dentro de `npm test` (passou) |
| CA2 | PASSOU (desvio aceito) | `useFormErrors.test.tsx`, `StudentEditPage.test.tsx` e e2e `formulario.spec.ts` passaram; o e2e roda na edição do aluno, não no Novo professor (professor não tem nascimento) |
| CA3 | PASSOU | `TeacherNewPage.test.tsx`, `TeacherEditPage.test.tsx` passaram; e2e `professores.spec.ts` passou |
| CA4 | PASSOU | rodapé fixo coberto em `formulario.spec.ts` (passou); janelas já tinham `Modal footer` |
| CA5 | PASSOU | `field.test.tsx`, `formModel.test.ts` passaram; "Motivo" sem "*" duplo |
| CA6 | PASSOU | `avatar.test.tsx` passou |
| CA7 | PASSOU | `PostalCodeIT` (2 testes, 200/404/400/403/401, sem auditoria), `HttpPostalCodeLookupTest` na suíte `mvnw test` (207, 0 falhas) |
| CA8 | PASSOU | `NoVendorNamesTest`, `IntegrationWiringTest` na suíte `mvnw test` |
| CA9 | PASSOU | `AddressFields.test.tsx`, `usePostalCode` e e2e `formulario.spec.ts` passaram |
| CA10 | PASSOU (desvio) | `formModel.test.ts` passou; ver sugestão 1 |
| CA11 | NÃO PASSOU | `npm test`: `src/i18n/textos.test.ts` reprova `address.add` (M1); demais testes, axe da vitrine e e2e passaram |
| CA12 | PASSOU | `OpenApiContractTest`/`ContractRoutesTest` e `postalCodes.msw.test.ts` passaram |
| CA13 | PASSOU | visual sem `--update-snapshots`: 33 casos (professor-*, aluno-editar, formulario-professor-endereco, vitrine) e 9 casos das telas de turma, plano, benefício, cobrança, aula e modalidade com `ReasonSelect`: todos passaram |

Comandos: `npm run lint && npm run typecheck && npm run build`: ok; `npm test`: 326 de 327 arquivos, 1 falha (textos.test.ts); `mvnw test`: 207 testes, 0 falhas; `PostalCodeIT`: 2 passaram; `npm run e2e -- formulario professores alunos nova-unidade`: 14 passaram; visual: 33 + 36 casos passaram.
Instáveis: nenhum.
Achados:
- obrigatório, código, `frontend/src/i18n/pt-BR.json` chave `address.add` ("Adicionar endereço") — esperado: `textos.test.ts` verde (regra M1, as demais chaves são "Adicionar Modalidade", "Adicionar Foto"); observado: `address.add: M1, inicial minúscula em endereço`; evidência: `npm test`, `src/i18n/textos.test.ts:11`; corrigir: "Adicionar Endereço" (e ajustar os testes que buscam o texto, `TeacherNewPage.test.tsx`, `professores.spec.ts`), ou exceção justificada em `textosExcecoes`, sem regredir os CA3.
- sugestão, especificação, `FormPage` só aparece na vitrine; nenhuma tela o usa (só `FormBlock`/`OptionalBlock` no professor e `AddressFields` no professor e aluno): R1/R10 ficam parcialmente aplicados, já registrado nos Desvios.
- sugestão, código, `usePostalCode.ts` — o `setTimeout` de 3 s não é limpo quando a consulta responde antes; inofensivo, mas deixa timer pendente.

## Construção (correção)

### Correção da rodada 1
- M1 `address.add` → "Adicionar Endereço" — arquivos: `pt-BR.json`, `Vitrine.tsx`, `FormPage.test.tsx`, `TeacherNewPage.test.tsx`, `TeacherEditPage.test.tsx`, `e2e/formulario.spec.ts`, `e2e/professores.spec.ts`, `visual/casos.ts` — prova: `vitest run src/i18n src/components/forms src/features/teachers src/dev` → 11 arquivos, 126 passaram; `lint` e `typecheck` limpos.
- Referências visuais: regeradas (texto do botão mudou) professor-novo, professor-editar, professor-modalidade-recusa, vitrine (4 cada) e `formulario-professor-endereco` (4, nova), com `-g "(professor-novo|professor-editar|professor-modalidade-recusa|professor-inativar|formulario-professor-endereco|vitrine)"`: 29 passaram. `aluno-editar` já constava como alterada da construção.
- Causa da rodada: produto.

### Rodada 2 — OK — 2026-12-13, estado 2d769533dc55d88673e89bf46fcf9f50483de80c

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA4, CA5, CA6, CA9, CA10, CA12 | PASSOU | `npm test` inteiro: 327 arquivos, 3805 testes passaram; e2e `formulario` e `professores`: 9 passaram |
| CA7, CA8 | PASSOU (mantido da rodada 1) | nenhum arquivo de back-end mudou desde a rodada 1 |
| CA11 | PASSOU | `textos.test.ts` verde dentro de `npm test` (M1 corrigido: "Adicionar Endereço"); axe da vitrine e e2e passaram |
| CA13 | PASSOU | visual sem `--update-snapshots`: professor-novo, professor-editar, professor-modalidade-recusa, formulario-professor-endereco, vitrine e aluno-editar: 29 passaram; casos de ReasonSelect mantidos da rodada 1 |

Comandos: `npm run lint && npm run typecheck && npm run build`: ok; `npm test`: 327/327; e2e: 9 passaram; visual: 29 passaram. `mvnw` não repetido (back-end sem mudança).
Instáveis: nenhum.
Achados: o obrigatório da rodada 1 (`address.add`) foi corrigido. Sugestões da rodada 1 mantidas (FormPage só na vitrine, já nos Desvios; timer de 3 s não limpo em `usePostalCode`).

## Entrega

- O que muda: o formulário ganha o modelo comum (`components/forms/FormPage`, `AddressFields`, `usePostalCode`) e é usado no Novo e no Editar professor, na edição do aluno e na Nova unidade. Endereço com CEP: o back-end expõe `GET /api/v1/postal-codes/{cep}` (`PostalCodes`, `PostalCodeController`) pela porta `PostalCodeLookup`, com simulado por padrão e adaptador real `HttpPostalCodeLookup` em `integration/real`. Erro na hora por `form.touch()`, rodapé fixo, asterisco único, `Avatar` com tom neutro e textos pt-BR; vitrine e `docs/design/README.md` atualizados.
- Verificação: rodada 2 `OK` (estado 2d769533dc55d88673e89bf46fcf9f50483de80c; desde então só este arquivo mudou). `lint`, `typecheck` e `build` limpos; `npm test` 327 de 327 arquivos; e2e `formulario` e `professores` 9 passaram; visual 29 casos passaram sem `--update-snapshots`; `mvnw test` 207 testes sem falha; `PostalCodeIT` 2 passaram.
- Decisões: os desvios estão na seção "Desvios" (adaptador real chama `HttpPostalCodeLookup`; sem bloco "Remuneração" no professor; CA2 e o e2e de data futura na edição do aluno; `usePostalCode` com `Promise.race` de 3 s).
- Limitações: `FormPage` aparece só na vitrine (nenhuma tela o usa ainda); o timer de 3 s não é limpo quando a consulta responde antes (inofensivo, anotado como sugestão).
- Regressão local: a base `dev` não avançou desde a verificação (`HEAD` = `origin/dev` = 1e7ac4b5); nada novo a rodar aqui além da rodada de verificação.
