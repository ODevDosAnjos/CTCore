# 106 — RF-GRA-02 · Registrar graduação

Origem: issue #106, `docs/especificacao/04-modalidades-e-graduacao.md` (RF-GRA-02, RN-GRA-05, 06, 07, 10, 11, 14) e canvas `GraduacaoRegistrar.dc.html` (histórico). Branch: `item/106-registrar-graduacao`.
Tempos: especificar 5 · construir 41 (2 rodadas) · verificar 36 (2 rodadas; regressão 30) · entregar 3

## 1. Objetivo

Permitir que a gestão registre a graduação de um aluno, a partir de Operação › Graduações ou da ficha, com aviso ao aluno (selo "Nova" no portal e e-mail) conforme a marcação do registro e a chave da organização.

Fora do escopo: graduação em lote (#107), linha do tempo na ficha (#108), "Correção" (RN-GRA-12), anexar comprovante, exportar e importar, estado "modalidade bloqueada" (ainda não existe no sistema).

## 2. Requisitos

- R1: o Coordenador registra graduação de qualquer aluno; o Administrador, só de aluno cuja matrícula naquela modalidade é de uma unidade dele; Professor, Aluno e Responsável não registram (RN-GRA-03).
- R2: a janela "Registrar graduação" tem aluno (preenchido quando vem da ficha), modalidade, atual e nova lado a lado (grau por contador), data, professor que graduou, observação (até 500 caracteres) e "Avisar o aluno"; quem registra é a pessoa logada (RF-GRA-02, RNF-46, RNF-48, RNF-49). (D1, D9)
- R3: a data não pode ser futura nem anterior à da graduação atual (RN-GRA-05). (D4)
- R4: graduação fora do próximo passo mostra o aviso e exige motivo da lista, sem bloquear (RN-GRA-06, RNF-47). (D2, D3)
- R5: repetir o nível e o grau atuais, ou baixar o grau no mesmo nível, é recusado. (D3)
- R6: idade fora da faixa do nível gera aviso, sem bloquear (RN-GRA-07).
- R7: só se gradua aluno com a modalidade ativa na matrícula e com graduação ligada (RN-GRA-11). (D5)
- R8: com "Avisar o aluno" marcado, o portal mostra o selo "Nova" e sai um e-mail; desmarcado, nenhum dos dois (RN-GRA-10, RN-COM-11). (D6)
- R9: a chave da organização "Avisar o aluno ao registrar graduação", ligada por padrão, define se o aviso já vem marcado (RN-GRA-10). (D7)
- R10: o registro grava na auditoria e não altera mensalidade, matrícula nem cobrança (RN-GRA-08).

## 3. Critérios de aceite

- CA1 (R1, R2, R10): dado um aluno Azul 1º grau, quando o Coordenador registra Azul 2º grau com data, professor e observação, então a resposta é 201, a linha aparece em Graduações com anterior, nova, data e quem registrou, a auditoria tem `student.graduation_registered` no aluno, e matrícula e cobranças ficam iguais.
- CA2 (R3): data de amanhã (fuso da unidade, relógio fixo) ou anterior à da graduação atual dá 400 em `achievedOn`; a de hoje é aceita. Atual sem data (origem) não limita.
- CA3 (R4): próximo grau do mesmo nível, ou o nível seguinte com grau "Nenhum" quando o atual está no grau máximo, grava sem motivo (e o motivo enviado é ignorado); pular grau ou nível, ou ir para nível de posição anterior, sem motivo dá 400 em `reason`; com motivo grava o código e, em "Outro", o texto de 3 a 200 caracteres. A primeira graduação da modalidade não pede motivo. A tela mostra "Isso pula etapas. <atual> direto para <nova>. Confirmar?" (ou o aviso de volta de nível) com o campo de motivo.
- CA4 (R5): mesmo nível e grau, ou grau menor no mesmo nível, dá 400; o segundo envio do mesmo formulário não cria outro registro.
- CA5 (R6): aluno com idade, na data da graduação, fora de `minAge`/`maxAge` do nível vê o aviso de idade e consegue registrar (201).
- CA6 (R2): a lista de professores traz só os ativos que dão a modalidade; sem professor, ou professor inativo, de outra modalidade ou de outra organização, dá 400 em `teacherId`; sem nenhum disponível, a janela diz que é preciso cadastrar um professor na modalidade e não envia.
- CA7 (R7): aluno sem modalidade ativa (inativo ou encerrada) ou modalidade com graduação desligada não aparece nas opções e o envio dá 400 em `modalityId`; nível de outra modalidade ou grau acima do máximo dá 400.
- CA8 (R1): Administrador registra na unidade dele e recebe 404 fora dela; Professor, Aluno e Responsável recebem 403, sem sessão 401, aluno de outra organização 404. Vale para a consulta de opções e para o registro, e para o filtro no código e a RLS.
- CA9 (R8): marcado, o portal do aluno (ou do responsável) mostra "Nova" e há um e-mail `GRADUATION` para o aluno adulto ou o responsável financeiro do menor; sem endereço, grava sem e-mail; falha de envio não desfaz o registro. Desmarcado, a faixa do portal muda, sem selo e sem e-mail.
- CA10 (R9): a chave nasce ligada, o Coordenador a muda em Configurações › Organização › Regras (com auditoria), e a janela abre com "Avisar o aluno" marcado ou não conforme ela, podendo mudar no registro.
- CA11 (R2): a janela abre pelo botão "Registrar graduação" de Graduações (com busca de aluno) e da aba Graduações da ficha (aluno fixo), só para quem tem a permissão; uma modalidade só já vem escolhida; o grau vai de "Nenhum" ao máximo do nível; tem os quatro estados, funciona em 360 px, passa no axe nos dois temas, mostra o erro do servidor no campo e, ao gravar, avisa e recarrega a lista ou a ficha.
- CA12 (R8): e2e `@critical` "Graduação com aviso ao aluno": a gestão registra pela tela, dentro da moldura, e o aluno vê o selo "Nova" no Início do portal; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes (segue o padrão de rotas e telas).

## 4. Plano técnico

**Banco** (`V89__graduation_registration.sql`, número livre no momento da construção):
- `student_graduation`: `teacher_id uuid` (FK `(organization_id, teacher_id)` em `teacher`), `skip_reason_code text`, `skip_reason_text text`, `note text` (até 500), `notify boolean not null default true`. Nulos para os registros antigos e de origem.
- `organization_settings`: `notify_graduation boolean not null default true`.
- `email_message_template_check`: acrescentar `GRADUATION` (modelo da `V86`).

**Servidor:**
- `graduation/GraduationRegistration.java` (novo), rotas em `GraduationListController`: `GET /api/v1/graduations/context?studentId=` (nome, nascimento, `notifyDefault` e, por modalidade elegível: hoje da unidade, atual, níveis com `maxDegree`/`minAge`/`maxAge`, professores) e `POST /api/v1/graduations` `{studentId, modalityId, levelId, degree, achievedOn, teacherId, note, notify, reason, reasonText}` → 201. Exige `Permission.GRADUATION == FULL`, alcance como em `Graduations` (`Plans.reach`), `Clock` injetado, linha do aluno travada (`for update`).
- "Atual" = a mesma ordem da lista (`achieved_on desc nulls last, origin` depois, `created_at desc`). O nível anterior não é gravado: é derivado, como em #105.
- `reason/Reasons.java`: contexto `SKIP_GRADUATION_STEP` (e rótulos), com a validação única que já existe.
- `organization/OrganizationRules` e `OrganizationProfile`: campo `notifyGraduation` (obrigatório no PATCH, como os demais).
- `mail/EmailTemplate.GRADUATION` e `messages.properties`; destinatário por `PayerEmail.forStudent`; envio depois do commit (modelo `ReceiptMailer`).
- `student/PortalHome.belts()`: `is_new` passa a exigir `g.notify`.
- `docs/openapi.yaml`.

**Front** (de `frontend/src`):
- `features/graduations/RegisterGraduationDialog.tsx` sobre `ModalityDialog` (quatro estados, erros do servidor, `ReasonSelect`), reutilizando `StudentSearch`, `DegreeCounter`, `GraduationBelt` e `ReadOnlyField`; botão no cabeçalho de `GraduationsPage`.
- `features/students/RecordGraduations.tsx` (botão) e `StudentRecordPanel.tsx`.
- `features/organization/{RulesCard,rulesDraft,RulesTab,useOrganization}`: a chave no cartão "Alunos".
- `features/reasons/reasons.ts`, `mocks/{handlers,reasons}.ts`, `i18n/pt-BR.json` (janela, aviso, motivos, ação no Histórico da ficha).
- Sem rota nova. Não escrever número de issue com `#` em comentário do front.

**Telas que este item pode mudar:**
1. Operação › Graduações (`/graduacao`): botão e janela.
2. Ficha do aluno, aba Graduações (`/alunos/:id?aba=graduacoes`): botão e janela.
3. Ficha do aluno, aba Histórico: texto da nova ação.
4. Configurações › Organização › Regras: a chave.
5. Portal › Início: só o dado do selo "Nova" (sem mudança visual).

Casos visuais: `graduacoes`, `ficha-aluno-graduacoes`, `configuracoes-organizacao-regras` e um novo `graduacoes-registrar` (janela aberta).

**Tamanho:** cerca de 35 arquivos contáveis; feito em 4 etapas no mesmo item, cada uma com `lint`, `typecheck`, os testes dela verdes e um commit.

## 5. Tarefas

### Etapa 1: banco e chave da organização

- [x] T1: `V89` e a chave `notifyGraduation` de ponta a ponta (servidor, OpenAPI, aba Regras, MSW, textos, testes existentes ajustados) — cobre CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=OrganizationRulesTest -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=OrganizationProfileIT -Djacoco.skip=true` e, em `frontend/`, `npx vitest run src/features/organization src/features/units src/mocks/organization.msw.test.ts`

### Etapa 2: servidor do registro

- [x] T2: contexto de motivo, `GraduationRegistration`, as duas rotas, auditoria, OpenAPI e `GraduationRegistrationIT` — cobre CA1 a CA8 (servidor) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest='ReasonsTest,OpenApiContractTest,ContractRoutesTest' -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=GraduationRegistrationIT -Djacoco.skip=true`
- [x] T3: e-mail `GRADUATION` e selo "Nova" condicionado a `notify`, com os casos no IT do registro — cobre CA9 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='GraduationRegistrationIT,PortalHomeIT' -Djacoco.skip=true`
- [x] T4: registrar as decisões D1 a D7 em `docs/especificacao/04-modalidades-e-graduacao.md` (RN-GRA-05, 06, 10, 11 e RF-GRA-02) e em `14-portal-do-aluno.md` (RF-POR-02) — não cobre critério: o AGENTS.md manda a regra decidida ir para a especificação — prova: `git diff --stat docs/especificacao`

### Etapa 3: janela

- [x] T5: handlers MSW das duas rotas (mesmas validações e perfis; o registro aparece na lista e no Início do portal, sem mudar os dados de partida), espelho dos motivos e teste — cobre CA3, CA4, CA8, CA9 (mock) — prova: em `frontend/`, `npx vitest run src/mocks/graduations.msw.test.ts`
- [x] T6: `RegisterGraduationDialog`, botões em Graduações e na ficha, textos e testes (quatro estados, avisos de pulo e de idade, sem professor, aluno fixo, axe nos dois temas, permissão) — cobre CA3, CA5, CA6, CA10, CA11 — prova: em `frontend/`, `npx vitest run src/features/graduations src/features/students/RecordGraduations`

### Etapa 4: fluxo crítico e visual

- [x] T7: e2e `@critical` "Graduação com aviso ao aluno" (inclui 360 px), caso visual `graduacoes-registrar` e referências das telas do item — cobre CA11, CA12 — prova: em `frontend/`, `npm run e2e -- graduacoes` e `npm run test:visual:docker -- --update-snapshots --workers=2 -g "graduacoes|ficha-aluno-graduacoes|configuracoes-organizacao-regras"`

## 6. Decisões

- D1 (muda o comportamento): o campo é "Professor que graduou", obrigatório, escolhido entre os professores ativos da modalidade (qualquer unidade), no lugar do "decidido por" da issue. Motivo: a especificação (RF-GRA-02, RN-GRA-14, 20/11/2026) é mais nova que o texto da issue. Alternativa: campo opcional.
- D2 (muda o comportamento): o próximo passo é o grau seguinte do mesmo nível ou, no grau máximo, o nível seguinte pela ordem com "Nenhum"; qualquer outra mudança aceita pede motivo, inclusive ir para um nível anterior na ordem (ex.: criança registrada com Branca que passa a Cinza, porque os níveis infantis vêm antes). Motivos da lista: "Experiência anterior", "Resultado em competição", "Nível técnico acima do atual", "Graduação anterior não registrada" e "Outro". Alternativas: recusar nível anterior (travaria o caso infantil); motivo em texto livre (contra a RNF-47).
- D3 (muda o comportamento): mesmo nível e grau, ou grau menor no mesmo nível, é recusado. Motivo: não é graduação; erro se corrige por "Correção" (RN-GRA-12), e a recusa também impede o envio duplicado. Alternativa: aceitar com motivo.
- D4 (muda o comportamento): a data não pode ser anterior à da graduação atual. Motivo: a nova tem de passar a ser a atual (RN-GRA-04); registro retroativo é histórico, não este fluxo. Alternativa: aceitar e manter a atual.
- D5 (muda o comportamento): a RN-GRA-11 é conferida pela matrícula ativa na modalidade; o estado "bloqueada" ainda não existe e quem o criar (#109, #111) recusa aqui. A idade (RN-GRA-07) é só aviso na tela, calculado na data da graduação.
- D6 (muda o comportamento): desmarcar "Avisar o aluno" tira o selo "Nova" e o e-mail; a faixa atual aparece do mesmo jeito. O e-mail vai ao aluno adulto ou ao responsável financeiro do menor (mesmo destinatário das cobranças). Alternativa: desmarcar só o e-mail.
- D7: a chave fica na aba Regras, cartão "Alunos" (RF-ORG-01), não em "Geral" como diz a RN-GRA-10, texto anterior às abas; a especificação é alinhada em T4.
- D8: sem comprovante nesta janela (RF-GRA-02 não o pede).
- D9 (muda o comportamento): é janela, como no canvas, e não tela, apesar de passar dos "uns 5 campos" da RNF-59. Motivo: ação única, que não tira a pessoa da lista nem da ficha. Entradas: botão no cabeçalho de Graduações e botão na aba Graduações da ficha. Alternativa: tela própria de formulário.
- D10: a issue ganha `módulo: alunos`, `módulo: configurações` e `módulo: portal`; não leva `sozinho` (não muda moldura nem componente base). Sem arquivo de notas de versão no repositório e sem recurso a desligar por organização.

## Construção

- T1 — arquivos: `V89__graduation_registration.sql`, `OrganizationRules`/`OrganizationProfile`, `docs/openapi.yaml`, `features/organization`, `features/units`, mocks e i18n — prova: `mvnw verify -Dtest=OrganizationRulesTest -Dit.test=OrganizationProfileIT` → 2 e 20 testes, 0 falhas; `npx vitest run src/features/organization src/features/units src/mocks/organization.msw.test.ts` → 303 passaram
- T2 — arquivos: `reason/Reasons.java`, `graduation/GraduationRegistration.java`, `GraduationListController`, `GraduationRegistrationIT`, `GraduationListIT`, `docs/openapi.yaml` — prova: `mvnw verify -Dtest='ReasonsTest,OpenApiContractTest,ContractRoutesTest' -Dit.test=GraduationRegistrationIT` → passou
- T3 — arquivos: `mail/EmailTemplate`, `messages.properties`, `student/PortalHome`, `PortalHomeIT`, `GraduationRegistrationIT` — prova: `-Dit.test='GraduationRegistrationIT,PortalHomeIT'` e `EmailRegistryIT`, `EmailServiceIT` → passou
- T4 — arquivos: `docs/especificacao/04-modalidades-e-graduacao.md`, `14-portal-do-aluno.md` — prova: `git diff --stat docs/especificacao` → os dois arquivos, no commit da especificação
- T5 — arquivos: `mocks/handlers.ts`, `mocks/graduations.msw.test.ts`, `features/reasons/reasons.ts` — prova: `npx vitest run src/mocks/graduations.msw.test.ts src/mocks/portal-home.msw.test.ts` → 14 passaram
- T6 — arquivos: `features/graduations/{RegisterGraduationDialog,graduationStep,GraduationsPage,useGraduations}`, `features/students/{RecordGraduations,StudentRecordPanel}`, i18n e testes — prova: `npx vitest run src/features/graduations src/features/students/RecordGraduations src/features/students/StudentRecordPanel` → 58 passaram
- T7 — arquivos: `e2e/graduacoes.spec.ts`, `visual/casos.ts`, referências — prova: `npm run e2e -- graduacoes` → 3 passaram; `npm run test:visual:docker -- --update-snapshots --workers=2` nos 4 casos → passou

Testes do item: os das linhas acima; `lint` e `typecheck` verdes; `shell`, `noInternalAnchors`, `routePattern` e `visual/casos` → 223 passaram; `npx vitest related` nos arquivos da janela → 1505 passaram e 1 falhou (CA10 da ficha, asserção antiga; ajustada e reexecutada).

Commits: etapas 1 a 4 e a especificação, um cada, sem push. Arquivos contáveis: 40 (59 no diff, com imagens e documentos).

Desvios:
- O botão da lista fica na linha da busca (`primaryAction` do `ListPage`), não no cabeçalho como diz o plano: é o padrão do modelo de lista.
- `GraduationListIT`: saiu `POST` da lista de métodos que davam 405 (agora é rota).
- `StudentRecordPanel.test.tsx` (CA10) e `RecordGraduations.test.tsx`: passam a esperar o botão "Registrar Graduação".
- Sem matrícula no simulado, o MSW usa a turma das graduações de partida como modalidade do aluno.

Referências visuais (16 imagens, 1440 e 390, claro e escuro): `graduacoes` (botão), `graduacoes-registrar` (caso novo), `ficha-aluno-graduacoes` (botão), `configuracoes-organizacao-regras` (chave).

Não é do item: nada.

Pedido de ajuste: nenhum.

### Correção da rodada 1

Causa: `produto`.

- Régua de textos — arquivos: `i18n/pt-BR.json` (`register.button` virou `register.open`; `register.back` virou `register.goesBack`, sem mudar o texto da tela), `GraduationsPage.tsx`, `RecordGraduations.tsx`, `RegisterGraduationDialog.tsx` — prova: `npx vitest run src/i18n …` (linha abaixo), com `textos.test.ts` verde
- Rótulo da chave em M1 ("Avisar o Aluno ao Registrar Graduação") — arquivos: `pt-BR.json`, `RulesCard.test.tsx` — prova: mesma execução
- R11 na data — arquivos: `RegisterGraduationDialog.tsx` (erro no campo na hora e envio desabilitado para data futura ou anterior à atual), `pt-BR.json` (`register.futureDate`, `register.earlierDate`, mesmo texto do servidor), `RegisterGraduationDialog.test.tsx` (caso CA2) — prova: mesma execução
- As duas sugestões (posição do campo "Motivo", recuo em `GraduationsPage.tsx`) não foram feitas: são opcionais.

Testes do item: `npx vitest run src/i18n src/features/graduations src/features/students/RecordGraduations src/features/students/StudentRecordPanel src/features/organization` → 14 arquivos, 152 passaram; `npm run lint` e `npm run typecheck` → passaram; `npm run e2e -- graduacoes` → 3 passaram.

Referências visuais: `configuracoes-organizacao-regras` (1440 e 390, claro e escuro), pelo rótulo da chave; `npm run test:visual:docker -- --update-snapshots --workers=2 -g "configuracoes-organizacao-regras"` → 4 passaram. Ainda sem commit.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 15/12/2026, estado 04f9dac18b66e3cbb32e11337afe0210c86ffb3d

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `GraduationRegistrationIT.registers` (7 testes, 0 falhas): 201, lista com anterior e quem registrou, auditoria, matrícula/plano/cobranças iguais |
| CA2 | PASSOU | `datesAndRepeats`, relógio fixo e fuso da unidade |
| CA3 | PASSOU | `steps` (servidor) e `RegisterGraduationDialog.test.tsx` (avisos e motivo), no `npm test` |
| CA4 | PASSOU | `datesAndRepeats` (mesmo grau, grau menor, segundo envio) |
| CA5 | PASSOU | `steps` (menor grava) e teste da janela (aviso de idade) |
| CA6 | PASSOU | `teachers` e teste da janela (sem professor) |
| CA7 | PASSOU | `contextAndEligibility` |
| CA8 | PASSOU | `reachAndProfiles` (404, 403, 401, RLS) |
| CA9 | PASSOU | `notice`, `PortalHomeIT` (7 testes) e e2e do selo "Nova" |
| CA10 | PASSOU | `OrganizationProfileIT` (20 testes), `contextAndEligibility` e teste da janela (chave desligada) |
| CA11 | PASSOU | testes da janela (quatro estados, axe nos dois temas), `RecordGraduations.test.tsx`, e2e em 360 px |
| CA12 | PASSOU | `npm run e2e -- graduacoes` 3/3; `shell`, `noInternalAnchors` e `routePattern` passaram no `npm test` |

Comandos:
- `npm run lint`, `npm run typecheck`, `npm run build`: passaram
- `npm test`: 3896 passaram, **1 falhou** (`src/i18n/textos.test.ts`, "pt-BR.json cumpre a régua"); o arquivo rodado sozinho 3 vezes falhou nas 3
- `mvnw test`: 208 passaram
- `mvnw verify -Dit.test=<Classe>`: `GraduationRegistrationIT` 7, `GraduationListIT` 5, `OrganizationProfileIT` 20, `PortalHomeIT` 7, 0 falhas
- `npm run e2e -- graduacoes`: 3 passaram
- `npm run test:visual:docker -- -g "graduacoes|ficha-aluno-graduacoes|configuracoes-organizacao-regras" --workers=2`, sem atualizar: 16 passaram (`graduacoes`, `graduacoes-registrar`, `configuracoes-organizacao-regras`, `ficha-aluno-graduacoes`, cada um em 1440 e 390, claro e escuro)
- `numeracao.sh`: sem repetição

Regras de tela R1 a R14: falha só a R11 (achado abaixo); as demais sem achado no que o item mudou.

Instáveis: nenhum.

Achados:
- obrigatório, código, `frontend/src/i18n/pt-BR.json`, `graduationList.register.button` e `.back` — esperado: `src/i18n/textos.test.ts` verde (RNF-55); observado: 2 violações: "botão repete o título da janela (graduationList.register.title)" em `.button` e "M1, inicial minúscula em graduação, volta, nível, anterior" em `.back`; evidência: `npm test` e 3 execuções do arquivo; corrigir: `.back` é frase de aviso, não botão: renomear a chave (a janela a monta com `t(`${k}${step}`)` em `RegisterGraduationDialog.tsx`, então mapear o passo `back` para a chave nova); `.button` é o botão que abre a janela: dar a ele uma chave que o teste não leia como botão da própria janela ou registrar a exceção com o motivo em `textosExcecoes`, sem mudar o texto da tela.
- obrigatório, código, `pt-BR.json`, `organization.rules.notifyGraduation` — esperado: rótulo de chave em M1 (`docs/design/textos.md`), como os vizinhos ("Treinar em Outra Unidade", "Enviar Lembretes Automáticos"); observado: "Avisar o aluno ao registrar graduação"; evidência: texto na referência `configuracoes-organizacao-regras-1440-claro.png` (o teste não cobre essa chave); corrigir: "Avisar o Aluno ao Registrar Graduação", ajustar os testes que leem o rótulo e regerar as referências `configuracoes-organizacao-regras`.
- obrigatório, código, `frontend/src/features/graduations/RegisterGraduationDialog.tsx`, campo "Data da Graduação" — esperado: R11, o erro aparece na hora (data futura ou anterior à atual); observado: o campo só tem `min`/`max` nativos, que não impedem digitar; `canSubmit` não confere a data e o erro só aparece depois de "Registrar", pela resposta do servidor; evidência: `canSubmit` e o `Field` de `achievedOn` (`error={errors.achievedOn}`, só do servidor); corrigir: calcular o erro no cliente (`day > modality.today` ou `day < current.achievedOn`), mostrar no campo, desabilitar o envio e testar.
- sugestão, código, `RegisterGraduationDialog.tsx` — o campo "Motivo" fica no fim, depois de "Observação" e "Avisar o Aluno", longe do aviso de pulo que o pede (no 390 px, fora da vista).
- sugestão, código, `GraduationsPage.tsx` — `ListPage` ficou sem recuo dentro do `div` novo.

### Rodada 2 — OK — 15/12/2026, estado 1acf8422b290663e99aeea81d2ee2e5bf98e09e0

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1; `GraduationRegistrationIT` 7/7 de novo |
| CA2 | PASSOU | `GraduationRegistrationIT` e caso novo "CA2: data futura ou anterior à atual avisa no campo na hora e não envia" (`npm test`) |
| CA3 | PASSOU | IT e testes da janela (aviso de volta de nível com a chave `goesBack`), no `npm test` |
| CA4 | PASSOU | mantido da rodada 1; IT verde |
| CA5 | PASSOU | mantido da rodada 1; IT e `npm test` verdes |
| CA6 | PASSOU | mantido da rodada 1; IT e `npm test` verdes |
| CA7 | PASSOU | mantido da rodada 1; IT verde |
| CA8 | PASSOU | mantido da rodada 1; IT verde |
| CA9 | PASSOU | mantido da rodada 1; IT, `PortalHomeIT` 7/7 e e2e do selo "Nova" |
| CA10 | PASSOU | `OrganizationProfileIT` 20/20, `RulesCard.test.tsx` com o rótulo em M1, visual de Regras |
| CA11 | PASSOU | testes da janela e da ficha no `npm test`, e2e `graduacoes`, visual `graduacoes-registrar` |
| CA12 | PASSOU | `npm run e2e -- graduacoes ...` verde; `shell`, `noInternalAnchors` e `routePattern` no `npm test` |

Achados obrigatórios da rodada 1, conferidos:
- régua de textos: resolvido (`register.open` e `register.goesBack`, texto da tela igual; `textos.test.ts` verde)
- rótulo da chave em M1: resolvido ("Avisar o Aluno ao Registrar Graduação", visto na referência 390 claro)
- R11 na data: resolvido (`dateError` mostra no campo e desabilita o envio; testado)

Comandos:
- `npm run lint`, `npm run typecheck`, `npm run build`: passaram
- `npm test`: 338 arquivos, 3898 testes, 0 falhas
- `mvnw test`: 208 passaram
- `mvnw verify -Dit.test=<Classe>`: `GraduationRegistrationIT` 7, `GraduationListIT` 5, `OrganizationProfileIT` 20, `PortalHomeIT` 7, 0 falhas
- `npm run e2e -- graduacoes ficha organizacao`: 10 passaram; `npm run e2e:full -- ficha.spec`: 3 passaram
- `npm run test:visual:docker -- -g "graduacoes|ficha-aluno-graduacoes|configuracoes-organizacao-regras" --workers=2`, sem atualizar: 16 passaram
- `numeracao.sh`: sem repetição

Regras de tela R1 a R14: sem achado no que mudou desde a rodada 1 (R11 resolvida).

Instáveis: nenhum.

Achados: nenhum obrigatório. As 2 sugestões da rodada 1 continuam (posição do campo "Motivo"; recuo em `GraduationsPage.tsx`).

## Entrega

- O que muda: registro de graduação (RF-GRA-02) com tabela e chave da organização (Flyway), servidor do registro (RN-GRA-05, 06, 07, 10, 11, 14), janela "Registrar graduação" em Graduações e na aba Graduações da ficha, avisos de volta de nível, de idade (só aviso) e de data no campo, e o aviso "Avisar o Aluno ao Registrar Graduação" em Regras da organização (CA10).
- Verificação: rodada 2 OK (estado `1acf8422`). Rodou `lint`, `typecheck`, `build`, `npm test` (3898 testes), `mvnw test` (208) e os ITs do item (`GraduationRegistrationIT`, `GraduationListIT`, `OrganizationProfileIT`, `PortalHomeIT`), e2e `graduacoes`, `ficha` e `organizacao`, visual dos casos de graduações e regras sem atualizar referências, e `numeracao.sh`.
- Base: `origin/dev` não tem commit novo desde a branch; a regressão da verificação vale.
- Decisões: ver "Decisões" acima (D5: RN-GRA-11 conferida pela matrícula ativa; o estado "modalidade bloqueada" ainda não existe e #109 e #111 o recusam aqui).
- Limitações: graduação em lote (#107), linha do tempo na ficha (#108), "Correção" (RN-GRA-12), comprovante, exportar e importar ficam de fora. As duas sugestões da rodada 1 (posição do campo "Motivo"; recuo em `GraduationsPage.tsx`) não foram aplicadas.
