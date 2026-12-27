# 647 — RNF-48 a 50 · Campos de valor e número, campos dependentes e validação

Origem: issue #647 (Sprint 10.5, autor `ODevDosAnjos`), RNF-48, RNF-49 e RNF-50 em `docs/especificacao/00-visao-geral.md` (linhas 236 a 238), decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/647-campos-de-valor-numero-dependentes-validacao`.
Tempos: especificar 4 min · construir 59 min (1 rodada de correção) · verificar 30 min (regressão 22 min) (2 rodadas) · entregar 3 min

## 1. Objetivo

Dar ao sistema os componentes base de campo de valor e número (dinheiro com limite, percentual, número com mínimo e máximo, contador de grau) e a regra de validação "erro só depois de usar, some ao ficar válido", e aplicá-los em todas as telas que hoje têm esses campos. O servidor passa a conferir os mesmos limites. Para quem usa: nenhum campo aceita 999% nem desconto acima do plano, nem pela tela nem pela API; listas dependentes (turma pela modalidade, plano pela unidade e modalidade) não oferecem o que não vale.

Fora do escopo: a tela "Registrar graduação" (RF-GRA-02, #106, Sprint 12) não existe ainda; ela nasce com o contador de grau deste item. Nome gerado de turma e de plano, obrigatoriedade da capacidade (#656, #653). Destino em cascata do comunicado e "Uma turma" da aula avulsa (#658, #655, que dependem deste item e consomem os componentes). "Benefício alto" e edição no lugar de substituir (#654). Motivos em lista (#648).

## 2. Requisitos

- R1 (RNF-48): `MoneyField` mostra "R$ 0,00" como texto de apoio no campo vazio, aceita só dígitos (digitar, colar e apagar) e respeita um limite do contexto (`max`, e `min` quando houver): o que passaria do limite não entra, e valor fora do limite acusa erro depois de sair do campo.
- R2 (RNF-48): novo `PercentField`: só inteiro de 1 a 100, com "%" no campo, sem vazio válido, sem 0, negativo, decimal nem acima de 100.
- R3 (RNF-48): novo `NumberField`: inteiro com `min` e `max` do contexto, só dígitos, sem negativo; vazio e fora da faixa acusam erro depois de sair do campo; sufixo opcional ("dias", "alunos", "anos").
- R4 (RNF-48): novo `DegreeCounter`: botões "−" e "+" e o valor ao centro, de "Nenhum" (0) até o grau máximo do nível; os botões ficam desabilitados nos extremos; trocar o nível limita o grau ao novo máximo.
- R5 (RNF-48): os componentes de R1 a R4 são usados nos campos de: benefício (percentual e desconto em reais, este nunca acima do valor do plano), benefício na matrícula, cobrança avulsa, renegociação, taxa de matrícula, taxas por meio de pagamento, valor do plano, capacidade da turma (1 a 30), idades e grau máximo dos níveis, grau na matrícula e grau do professor (D2, D3). Nenhum `type="number"` nem campo de valor com `Input` solto fica nessas telas.
- R6 (RNF-48): o servidor confere os mesmos limites e responde 422 com o campo: desconto em reais acima do valor do plano (concessão, resumo prévio e matrícula), percentual fora de 1 a 100 (já existe), capacidade fora de 1 a 30, valor de renegociação acima do teto de cobrança (D4).
- R7 (RNF-49): em toda tela com campos dependentes, a lista do campo seguinte só traz o que vale para a escolha anterior (turmas pela modalidade e pela unidade, modalidades pela unidade, planos pela unidade e modalidade); trocar a escolha anterior limpa a seguinte quando ela deixa de valer.
- R8 (RNF-49): unidade, modalidade, turma, plano e pessoa são sempre escolhidos de lista, nunca digitados; campo revelado por uma opção aparece logo abaixo dela (D5).
- R9 (RNF-50): novo `useFormErrors` e `FieldError` em `components/fields`: o erro de um campo só aparece depois de sair dele ou de tentar avançar/salvar, e some quando o valor fica válido; campo opcional ou que só vale depois de outra escolha não acusa erro antes de ser usado. Os formulários que guardam erros calculados no envio migram para ele (D6).
- R10 (RNF-50): "Estado" da matrícula deixa de acusar "Campo obrigatório" depois de preenchido, e o comprovante da graduação de origem só acusa ao avançar, não antes de ser usado.
- R11: os componentes novos e as regras estão em `docs/design/README.md` e na vitrine (`frontend/src/dev/Vitrine.tsx`), nos dois temas, cada um com testes de limites, colar texto e apagar tudo.
- R12: o contrato (`docs/openapi.yaml`) e os handlers MSW trazem os mesmos limites que o servidor; toda tela mexida segue o padrão de rotas e telas.

## 3. Critérios de aceite

- CA1 (R1): dado `MoneyField` vazio, então mostra "R$ 0,00" como placeholder e entrega `null`; ao digitar "abc12x" o campo mostra "R$ 0,12" e entrega 12; ao apagar tudo volta a vazio e `null`; ao colar "R$ 1.250" mostra "R$ 1.250,00" e entrega 125000.
- CA2 (R1): dado `MoneyField` com `max={5000}`, quando se digita "6", "0", "0" (R$ 60,00 passaria), então o último dígito não entra e o campo fica em "R$ 6,00"; colar "R$ 80" deixa o valor anterior e mostra o erro "Até R$ 50,00" depois de sair do campo; dado `min` maior que o valor digitado, ao sair do campo mostra "A partir de R$ x".
- CA3 (R2): dado `PercentField`, quando se digita "999", então o campo fica em "99" e "%" aparece no campo; digitar "0" ou deixar vazio e sair acusa "Informe um valor de 1 a 100"; colar "12,5%" entrega 12 (o "5" que passaria de 100 não entra) e colar "-5" entrega 5; apagar tudo entrega `null`.
- CA4 (R3): dado `NumberField` com `min=1` e `max=30`, quando se digita "31", então o "1" não entra e fica "3"; digitar "0" e sair acusa "De 1 a 30"; colar "1e3" ou "-4" entrega só os dígitos; vazio com `required` acusa "Campo obrigatório" só depois de sair do campo.
- CA5 (R4): dado `DegreeCounter` com `max=4` e valor 0, então mostra "Nenhum" e "−" desabilitado; "+" quatro vezes mostra "4º grau" e "+" desabilitado; trocar `max` para 2 com valor 4 entrega 2; o conjunto tem nome acessível (rótulo) e os botões "Diminuir grau" e "Aumentar grau".
- CA6 (R5): dado cada tela de R5, então o campo usa o componente (lista no PR) e os testes de cada tela mostram o limite funcionando: benefício, benefício na matrícula, cobrança avulsa, renegociação, taxa de matrícula, taxas por meio, plano, capacidade, idades e grau máximo dos níveis, grau na matrícula e grau do professor.
- CA7 (R5, R6): dado um plano de R$ 150,00, quando se concede desconto em reais, então o campo não passa de R$ 150,00 e "Integral" (R$ 150,00) é aceito; a API recusa R$ 150,01 com 422 em `value` ("até o valor do plano"), na concessão, no resumo prévio e na conclusão da matrícula; percentual 0, 101 ou 12,5 segue recusado.
- CA8 (R6): dado `POST /classes` e `PATCH` de turma, quando `capacity` é 31, então 422 em `capacity` ("de 1 a 30"); 1 e 30 passam; dado renegociação com `amountCents` acima de 10.000.000, então 422 em `amountCents`.
- CA9 (R6): dado um usuário de outra organização ou sem perfil para a rota, quando chama concessão de benefício, turma ou renegociação, então segue 404 ou 403 como antes; a regra nova não revela o valor do plano de outra organização (teste de isolamento da concessão).
- CA10 (R7): dado o cadastro de turma, de plano, a concessão de benefício, a matrícula, o professor, o filtro de turmas e a agenda, quando a modalidade ou a unidade muda, então a lista seguinte mostra só o que vale e a escolha que deixou de valer é limpa (um teste por tela listada em "Auditoria RNF-49" da construção).
- CA11 (R8): dado cada tela do repositório, então nenhum campo de unidade, modalidade, turma, plano ou pessoa é `Input` de texto; o campo revelado ("Quando abre o valor", "Outro", "Uma turma") aparece imediatamente abaixo da opção que o revela (teste de cada tela alterada).
- CA12 (R9): dado `useFormErrors` com um campo inválido, então `error(nome)` é vazio antes de `touch(nome)` e antes de `touchAll()`; depois de um deles mostra o erro; ao o valor ficar válido, o erro some sem novo envio; `touchAll()` devolve `true` quando há erro e leva o foco ao primeiro campo com erro.
- CA13 (R10): dado o passo "Aluno" da matrícula, quando se escolhe o Estado depois de um envio que acusou "Campo obrigatório", então o erro some na hora; dado o passo "Modalidades" com comprovante exigido, então a mensagem de comprovante pendente não aparece ao escolher o nível e aparece ao tentar avançar sem ele, e some ao anexar.
- CA14 (R9): dado cada formulário migrado, então o teste existente de envio com erro continua verde e há um caso de "erro some ao corrigir" em ao menos um formulário de cada área tocada (Pessoas, Operação, Financeiro, Configurações).
- CA15 (R11): dado `docs/design/README.md`, então a tabela de componentes cita `MoneyField`, `PercentField`, `NumberField`, `DegreeCounter` e `useFormErrors`, e `design-readme.test.ts` reprova se um deles faltar; a vitrine mostra os quatro componentes vazios, preenchidos, com erro e desabilitados, nos dois temas, sem violação do axe.
- CA16 (R12): dado `docs/openapi.yaml`, então `capacity` tem `maximum: 30` e a regra do desconto em reais está descrita em `value`; `OpenApiContractTest` e `ContractRoutesTest` passam; o handler MSW de turma e de concessão recusa os mesmos valores (teste do handler).
- CA17 (R12): dado uma tela mexida, então `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` passam e um e2e abre a tela dentro da moldura e exercita um campo novo (matrícula com benefício e grau; turmas com capacidade).

## 4. Plano técnico

- Dados: não muda (sem migração). Nenhuma coluna nova; turma já existente com capacidade acima de 30 continua válida, mas ao editar a turma o campo exige 1 a 30 (D7).
- API: sem rota nova.
  - `BenefitWrite.value(type, raw)` passa a receber o valor do plano (`value(type, raw, planCents)`): em `AMOUNT`, acima de `planCents` lança `ApiValidationException("value", "até o valor do plano")`. Chamado em `preview`, `grant` (ambos já têm `Target.planCents`) e em `EnrollmentConclusion` (linha ~321, onde `planCents` já é lido).
  - `TrainingClassWrite` (linha 88): `capacity` de 1 a 30.
  - `ChargeActions` (renegociação, linha ~230): `total` acima de `OneOffCharges.MAX_CENTS` lança `ApiValidationException("amountCents", ...)`; constante compartilhada.
  - `UnitUpdate` (taxas por meio, taxa de matrícula), `PlanWrite`, `OneOffCharges`, `Graduation` (idades, grau máximo 0 a 10) e `TeacherWrite` (grau de 0 ao máximo) já conferem: só se registra o teto e o piso no contrato e nos testes.
  - Contrato: `docs/openapi.yaml` (turma: `capacity` `maximum: 30` nas linhas ~4969 e ~5213 e o texto da linha ~1879; concessão e matrícula: `value` com a regra do plano; renegociação: `amountCents` com `minimum: 1` e `maximum: 10000000`).
- Interface:
  - `frontend/src/components/fields/fields.tsx` (existe): `MoneyField` ganha `max`, `min`, placeholder "R$ 0,00" e erro pós-saída; `MaskedField` passa a usar `useFormErrors`/`touched` já existente. Novos `PercentField`, `NumberField` no mesmo arquivo (ou `numberFields.tsx` ao lado se o arquivo passar de 250 linhas) e `DegreeCounter` em `frontend/src/components/ui/degree-counter.tsx` (a criar; fica em `ui` porque é peça de tela e entra na vitrine, regra do teste de cobertura da vitrine).
  - `frontend/src/components/fields/masks.ts` (existe): `parseMoney` ganha limite opcional; novo `clampDigits(raw, max)` para percentual e número (a criar no mesmo arquivo).
  - `frontend/src/components/fields/useFormErrors.ts` (a criar): `useFormErrors(validate)` devolve `{ error, touch, touchAll, reset }`; o erro é recalculado a cada renderização a partir dos valores e só aparece para campo tocado ou depois de `touchAll()`.
  - `frontend/src/lib/limits.ts` (a criar): constantes de limite iguais às do servidor (plano 99.999.999, cobrança avulsa e renegociação 10.000.000, taxa por meio 100.000, matrícula 100.000.000, capacidade 1 a 30, grau 0 a 10, idade 0 a 120, percentual 1 a 100), cada uma com o nome da classe do servidor em comentário.
  - Textos: `frontend/src/i18n/pt-BR.json`, chaves `fields.moneyMax`, `fields.moneyMin`, `fields.percentRange`, `fields.numberRange`, `fields.degreeNone`, `fields.degreeLabel`, `fields.degreeDown`, `fields.degreeUp`, `fields.required` (texto de tela nunca no código).
  - Telas, componente a componente (arquivos vistos no repositório):
    - Dinheiro com limite: `features/benefits/GrantBenefitDialog.tsx` (max = valor do plano do resumo; percentual sai do `Input` da linha 165 para `PercentField`), `features/students/enrollment-wizard/StepModalities.tsx` (linhas 118 e 120: `Text` de percentual vira `PercentField`; `MoneyField` com `max` do plano escolhido), `features/charges/OneOffChargeDialog.tsx`, `features/charges/RenegotiateDialog.tsx`, `features/plans/PlanFormDialog.tsx` (linhas 183 e 228), `features/units/UnitPaymentsTab.tsx` (linhas 43, 115 e 175).
    - Número: `features/classes/ClassFormDialog.tsx` (linha 289, capacidade 1 a 30), `features/modalities/GraduationDialog.tsx` (linhas 284, 298 e 309: grau máximo 0 a 10, idades 0 a 120), `features/units/UnitRemindersTab.tsx` (linha 57, dias), `features/organization/RulesCard.tsx` (linha 17, regras em dias ou horas), `features/students/TransferDialog.tsx` (linha 107, dia de vencimento 1 a 28).
    - Contador de grau: `features/students/enrollment-wizard/StepModalities.tsx` (origem, linha ~72, `Select` vira `DegreeCounter` com o `maxDegree` do nível) e `features/teachers/TeacherFormDialog.tsx` (linha ~288).
    - Dependentes e revelados: auditoria tela a tela em `ClassFormDialog`, `PlanFormDialog`, `GrantBenefitDialog`, `StepModalities`, `ModalityPickers.tsx` (`PickSelect` ganha `disabled` para "escolha antes a unidade"), `TeacherFormDialog`, `AgendaFilters`, `ClassFilters`, `NewLessonDialog`, `EditLessonDialog`, `AnnounceLessonDialog`, `AnnouncementTargetPicker`, `TransferDialog`, `EndModalityDialog`, `ChargePreviewPage`, `OverduePage`, `DailyReceiptsPage`, `NoClassDaysPage`; só se altera o que a auditoria achar fora da regra (D5).
    - Validação: `features/students/enrollment-wizard/StepStudent.tsx` (linhas 78 a 105, `validate()`; `PickSelect` do Estado na linha 290), `StepModalities.tsx` (linhas 80 a 85, comprovante) e os demais formulários com `setErrors` de validação de campo: `agenda/CorrectTeacherDialog`, `EditLessonDialog`, `NewLessonDialog`, `CancelLessonDialog`, `announcements/NewAnnouncementPage`, `OrganizationAnnouncementDialog`, `AnnounceLessonDialog`, `classes/ClassFormDialog`, `modalities/GraduationDialog`, `noClassDays/NoClassDayDialog`, `organization/OrganizationSettingsPage`, `TransferCoordinationDialog`, `plans/PlanFormDialog`, `portal/PortalContactDialog`, `students/ModalityPickers`, `StudentEditDialog`, `teachers/TeacherFormDialog`, `texts/TextsTab`, `units/UnitSettingsPage`, `users/InviteUserDialog`. Ficam como estão `auth/LoginPage`, `ReauthDialog`, `TwoFactorSetupDialog`, `account/TwoFactorSection` e `ChangeEmailForm` (erro de credencial ou de código vem do servidor no envio, sem campo a validar antes).
  - Vitrine e documento: `frontend/src/dev/Vitrine.tsx` (seção "Campos de valor e número"), `docs/design/README.md` (tabela "Componentes" e regra de validação), `frontend/src/components/design-readme.test.ts` (lê os nomes).
  - MSW: `frontend/src/mocks/handlers` (arquivos de turma, concessão de benefício, matrícula e renegociação; achados por `grep -rn "capacity\|/benefits" frontend/src/mocks`) recusam os mesmos limites com o mesmo corpo 422.
- Segurança: validação sempre no servidor; a regra nova usa o plano já carregado pela organização da sessão (RLS e filtro continuam); a mensagem de erro não devolve dado de outra organização; a auditoria de concessão e de matrícula não muda (sem valor sensível novo).
- Arquivos (back-end): `benefit/BenefitWrite.java`, `student/EnrollmentConclusion.java`, `trainingclass/TrainingClassWrite.java`, `billing/ChargeActions.java`; testes `BenefitWriteTest`, `BenefitGrantIT`, `TrainingClassWriteIT`, `ChargeRenegotiationIT`, `EnrollmentConclusionIT` (existem).
- Reuso: `MoneyField`, `MaskedField`, `parseMoney`/`formatMoney`/`parsePastedMoney`, `Field`/`Input`, `PickSelect`, `Text` (units) e o teste `fields.test.tsx`.
- Riscos: (a) o item toca muitas telas; mudar só o campo e o erro, sem mexer em layout, para as referências visuais não se moverem fora das citadas. (b) Seeds ou testes com capacidade acima de 30: achar por `grep -rn "capacity" infra/seed backend/src/test` e ajustar o dado. (c) `type="number"` some e, com ele, o teclado numérico nativo: `inputMode="numeric"` compensa. (d) Texto literal ou "#NNN" em comentário reprova testes (`telasCanvas`, `tokens`): escrever "issue 764" nos comentários. (e) O teste `baseComponentClasses.test.ts` reprova classe de cor ou espaçamento passada a componente base: os campos novos não levam `className` de cor.

## 5. Tarefas

Etapa 1: componentes base, validação e documentação (nada de tela ainda).

- [x] T1: `limits.ts`, `masks.ts` (limite e `clampDigits`), `MoneyField` com `max`, `min`, placeholder e erro, `PercentField`, `NumberField`, textos do pt-BR — cobre CA1, CA2, CA3, CA4 — prova: `npm test -- src/components/fields`.
- [x] T2: `DegreeCounter` em `components/ui` — cobre CA5 — prova: `npm test -- src/components/ui/degree-counter.test.tsx`.
- [x] T3: `useFormErrors` (e `FieldError` se precisar) — cobre CA12 — prova: `npm test -- src/components/fields/useFormErrors.test.tsx`.
- [x] T4: vitrine, `docs/design/README.md` e `design-readme.test.ts` — cobre CA15 — prova: `npm test -- src/dev/Vitrine.test.tsx src/components/design-readme.test.ts`.

Etapa 2: servidor, contrato e MSW.

- [x] T5: desconto em reais até o valor do plano (`BenefitWrite`, `EnrollmentConclusion`), capacidade 1 a 30 (`TrainingClassWrite`), teto da renegociação (`ChargeActions`); testes de cada regra e de isolamento da concessão; ajuste de seeds e testes com capacidade acima de 30 — cobre CA7 (API), CA8, CA9 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=BenefitWriteTest` e, para cada IT, `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=BenefitGrantIT -Djacoco.skip=true` (idem `TrainingClassWriteIT`, `ChargeRenegotiationIT`, `EnrollmentConclusionIT`).
- [x] T6: `docs/openapi.yaml` e handlers MSW com os mesmos limites — cobre CA16 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `npm test -- src/mocks`.

Etapa 3: valores, números e grau nas telas.

- [x] T7: dinheiro e percentual: `GrantBenefitDialog`, `StepModalities` (benefício), `OneOffChargeDialog`, `RenegotiateDialog`, `PlanFormDialog`, `UnitPaymentsTab` — cobre CA6, CA7 (tela) — prova: `npm test -- GrantBenefitDialog StepModalities OneOffChargeDialog RenegotiateDialog PlanFormDialog UnitPaymentsTab`.
- [x] T8: números: `ClassFormDialog` (capacidade), `GraduationDialog` (grau máximo e idades), `UnitRemindersTab`, `RulesCard`, `TransferDialog` — cobre CA6 — prova: `npm test -- ClassFormDialog GraduationDialog UnitRemindersTab RulesCard TransferDialog`.
- [x] T9: contador de grau: origem na matrícula e `TeacherFormDialog` — cobre CA6 — prova: `npm test -- StepModalities TeacherFormDialog`.

Etapa 4: dependentes e validação.

- [x] T10: auditoria RNF-49 (anotar a tabela tela a tela na seção "Construção"), `PickSelect` com `disabled`, correção do que a auditoria achar (cascata, limpeza, campo revelado logo abaixo, nada digitado) e teste de cada tela corrigida — cobre CA10, CA11 — prova: `npm test -- <telas corrigidas>` (nomes anotados na auditoria).
- [x] T11: validação na matrícula (Estado e comprovante) com `useFormErrors` — cobre CA13 — prova: `npm test -- StepStudent StepModalities EnrollmentWizardPage`.
- [x] T12: migração dos demais formulários de R9 para `useFormErrors`, um caso "erro some ao corrigir" por área — cobre CA14 — prova: `npm test -- <formulários migrados>` (lista anotada na construção).

Etapa 5: ponta a ponta e visual.

- [x] T13: e2e da matrícula (benefício, grau, Estado) e das turmas (capacidade) dentro da moldura; testes de rota — cobre CA17 — prova: `npm run e2e -- matricula.spec.ts turmas.spec.ts` e `npm test -- src/test/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts`.
- [x] T14: referências visuais: regerar `vitrine` e só os casos de tela cuja imagem mudou de fato (candidatos: `planos`, `beneficios`, `turmas`, `configuracoes-unidade-pagamentos`, `configuracoes-unidade-lembretes`, `configuracoes-modalidades`, `configuracoes-organizacao`); listar no PR — não cobre critério de aceite: o `AGENTS.md` exige referência atualizada para componente novo na vitrine e para tela com mudança visual pedida — prova: `npm run test:visual:docker -- --update-snapshots -g "<caso>"` por caso, depois a conferência sem `--update-snapshots`.

## 6. Decisões

- D1: o item fica inteiro numa issue, com um branch e um PR, em cinco etapas (regra "Item é uma issue só" do `AGENTS.md`); cada etapa termina com `lint`, `typecheck` e os testes dela verdes e um commit no branch.
- D2: os componentes novos entram ao lado dos campos de hoje; cada tela é trocada na sua tarefa e o `type="number"` e o `Input` de valor soltos saem das telas de R5 na etapa 3. Alternativa descartada: reescrever o `MaskedField` inteiro de uma vez, que mexeria em CPF, telefone e data sem necessidade.
- D3 (muda o comportamento): grau máximo do nível e idades são `NumberField` (0 a 10 e 0 a 120, como o servidor já confere); o contador "−/+" com "Nenhum" é só para o grau escolhido de uma pessoa (matrícula, professor e, depois, registro de graduação), porque ali há "Nenhum" e um nível que limita. Alternativa: contador também no grau máximo do nível; descartada porque "Nenhum" não faz sentido num máximo (0 significa nível sem graus, mantido como número).
- D4 (muda o comportamento): o servidor passa a recusar renegociação acima de R$ 100.000,00 (mesmo teto da cobrança avulsa) e capacidade acima de 30. Motivo: "o servidor confere os mesmos limites" e RN-TUR-02. Alternativa: deixar a renegociação sem teto; descartada porque o campo de valor da tela precisa de um limite de contexto.
- D5: RNF-49 é aplicada por auditoria tela a tela, não por um componente novo de seleção em cascata: `PickSelect` e os `Select` atuais bastam, ganhando `disabled` enquanto falta a escolha anterior e limpeza do filho ao trocar o pai. O "Destino" do aviso de aula avulsa já é só leitura nesta versão (conferido em `AnnounceLessonDialog.tsx`); o destino em cascata do comunicado e o "Uma turma" da aula avulsa ficam com #658 e #655, que dependem deste item. Alternativa: criar `CascadeSelect`; descartada (abstração para um uso).
- D6: RNF-50 vira o hook `useFormErrors` (erro recalculado dos valores e mostrado só para campo tocado ou depois do envio). Telas de acesso (login, reautenticação, duas etapas) ficam fora: o erro delas vem do servidor. Alternativa: corrigir só os dois defeitos citados; descartada porque a regra vale para toda tela.
- D7: capacidade já gravada acima de 30 não é alterada; a regra vale ao criar e editar (ao editar, a pessoa corrige para 1 a 30). Alternativa: migração que corta para 30; descartada (altera dado sem decisão).
- D8: a capacidade continua opcional na API; a obrigatoriedade e o nome gerado ficam com #656. Este item só muda o limite e o componente do campo.
- Suposição: o preço do plano está disponível na tela da matrícula e da concessão (resumo da concessão traz `plan.valueCents`; a lista de planos da matrícula traz `valueCents`). Se a lista da matrícula não trouxer o valor, a construção o acrescenta à resposta de `/plans` (campo já existente na entidade) e ao MSW.
- Suposição: não há outros campos de valor ou número fora dos listados em R5; a auditoria da T10 e um `grep` por `type="number"`, `inputMode="numeric"` e `MoneyField` na T9 confirmam. Se aparecer outro, ele usa o mesmo componente na mesma etapa.

## Construção

- T1 — arquivos: `frontend/src/lib/limits.ts`, `components/fields/masks.ts` (`clampDigits`, `parseMoney(raw, max)`), `components/fields/fields.tsx` (`ValueField` interno, `MoneyField` com `max`/`min`/placeholder/erro, `PercentField`, `NumberField`; props `value` controlado, `error`, `hint`), `components/ui/field.tsx` (`Input` ganha `suffix`), `i18n/pt-BR.json`, `components/fields/valueFields.test.tsx` — prova: `npm test -- src/components/fields` → 36 testes verdes.
- T2 — `components/ui/degree-counter.tsx` e teste — prova: `npm test -- src/components/ui/degree-counter` → verde.
- T3 — `components/fields/useFormErrors.ts` (`error`, `visible`, `touch`, `touchAll`, `reset`) e teste — prova: `npm test -- src/components/fields/useFormErrors` → verde.
- T4 — `dev/Vitrine.tsx` (seção "Campos de valor e número": vazio, preenchido, erro e desabilitado), `docs/design/README.md`, `components/design-readme.test.ts` (CA15) — prova: `npm test -- src/dev/Vitrine.test.tsx src/components/design-readme.test.ts` → verde (axe sem violação nos dois temas).
- T5 — `BenefitWrite.withinPlan` (preview, grant), `EnrollmentConclusion`, `TrainingClassWrite` (1 a 30), `ChargeActions` (teto `OneOffCharges.MAX_CENTS`); testes `BenefitWriteTest`, `BenefitGrantIT` (inclui isolamento: acima do plano de outra organização segue 404), `TrainingClassWriteIT`, `ChargeRenegotiationIT`, `EnrollmentConclusionIT` — prova: `mvnw test -Dtest=BenefitWriteTest` e `verify -Dit.test=BenefitGrantIT,TrainingClassWriteIT,ChargeRenegotiationIT,EnrollmentConclusionIT -Djacoco.skip=true` → verdes (43 e 11 testes).
- T6 — `docs/openapi.yaml` (turma `capacity` máx. 30, `value` com a regra do plano, renegociação `amountCents` 1 a 10000000) e `mocks/handlers.ts` (turma, concessão, resumo prévio, matrícula, renegociação) + testes MSW — prova: `mvnw test -Dtest=OpenApiContractTest,ContractRoutesTest` → 7 verdes; `npm test -- src/mocks` → 373 verdes.
- T7 — `GrantBenefitDialog` (máx. = valor do plano da prévia), `StepModalities` (benefício), `OneOffChargeDialog`, `RenegotiateDialog`, `PlanFormDialog`, `UnitPaymentsTab` + um teste de limite em cada — prova: `npm test` dos seis → verde.
- T8 — `ClassFormDialog` (1 a 30), `GraduationDialog` (grau máximo 0 a 10, idades 0 a 120), `UnitRemindersTab`, `RulesCard`, `TransferDialog` (dia 1 a 28) + testes — prova: `npm test` dos cinco e de `UnitSettingsPage` e `OrganizationSettingsPage` → verde.
- T9 — `DegreeCounter` na graduação de origem (`StepModalities`) e em `TeacherFormDialog` + testes — prova: `npm test -- StepModalities EnrollmentWizardPage TeacherFormDialog` → verde. `grep` por `type="number"` nas telas: nenhum restou; os `inputMode="numeric"` que sobraram são CEP e CNPJ.
- T10 — auditoria abaixo; `PickSelect` ganhou `disabled`; a modalidade de `ClassFormDialog` e de `PlanFormDialog` fica desabilitada até escolher a unidade (teste em `PlanFormDialog.test.tsx`) — prova: `npm test -- ClassFormDialog PlanFormDialog` → verde.
- T11 — `StepStudent` usa `useFormErrors` (Estado deixa de acusar depois de preenchido; teste "CA13"); o comprovante da origem só acusa ao clicar em Continuar (`request.ts`: `modalityFilled` e `proofMissing`; `EnrollmentWizardPage`, `StepModalities`; teste CA20 atualizado) — prova: `npm test -- StepStudent StepModalities EnrollmentWizardPage` → verde.
- T12 — migrados para `useFormErrors`: `ClassFormDialog`, `PlanFormDialog`, `StudentEditDialog`, `TeacherFormDialog`, `NewLessonDialog`, `EditLessonDialog`, `CorrectTeacherDialog`, `CancelLessonDialog`, `NoClassDayDialog`, `InviteUserDialog` (com `reset()` ao fechar), `PortalContactDialog`, `StepStudent`. Casos "erro some ao corrigir": Pessoas (`StepStudent.test`, Estado), Operação (`ClassFormDialog.test`, link), Financeiro (`PlanFormDialog.test`, nome e modalidade), Configurações (`AdministratorsPage.test`, convite) — prova: `npm test` de cada arquivo → verde.
- T13 — `e2e/matricula.spec.ts` (benefício com percentual e desconto em valor limitados) e `e2e/turmas.spec.ts` (capacidade 31 vira 3) — prova: `npm run e2e -- matricula.spec.ts turmas.spec.ts` → 6 verdes; `npm test -- baseComponentClasses shell noInternalAnchors routePattern telasCanvas tokens` → 622 verdes. A lista `baseComponentClasses.excecoes.ts` diminuiu 3 linhas (`GrantBenefitDialog`, `RulesCard`, `UnitRemindersTab`).
- T14 — conferência sem `--update-snapshots` de 24 casos candidatos (96 imagens, `-g` por caso, `--workers=2`): 82 passaram e 14 mudaram de propósito; regeradas só essas e conferidas de novo → 16 passaram.

### Auditoria RNF-49 (lista seguinte só traz o que vale)

| Tela | Resultado |
| --- | --- |
| Cadastro de turma | modalidade pela unidade, limpa ao trocar a unidade (já era); agora desabilitada até escolher a unidade |
| Cadastro de plano | idem |
| Conceder benefício | modalidade pelo aluno; trocar o aluno limpa a modalidade (já era) |
| Matrícula (modalidades) | modalidade pela unidade, turma e plano pela unidade e modalidade, tudo limpo ao trocar o pai (já era); campos filhos só aparecem depois do pai |
| Transferir modalidade | turma e plano pela unidade nova, limpos ao trocar (já era) |
| Professor | unidades e modalidades são escolhas independentes (chips), sem lista dependente; grau pelo nível escolhido, limitado pelo contador |
| Agenda e filtro de turmas | unidade vem da barra; trocar a unidade limpa professor e modalidade (já era); professor e modalidade são filtros independentes |
| Aula avulsa, editar aula, avisar turma | turma e professor da unidade da agenda; "Uma turma" por modalidade e destino em cascata ficam com as issues 655 e 658 (fora do item) |
| Encerrar modalidade, cobranças a vencer, atrasados, recebimentos, dias sem aula | unidade vem da barra do topo; sem lista dependente |
| Campos de unidade, modalidade, turma, plano e pessoa | nenhum é texto digitado nas telas acima; pessoa é busca com lista (`StudentSearch`) |

### Desvios e decisões da construção

- Código HTTP: o servidor devolve 400 (`VALIDATION_ERROR`, como já fazia para os demais campos de turma e de concessão) e não 422 como a especificação escreveu; os testes existentes (`TrainingClassWriteIT`, `BenefitGrantIT`) já esperavam 400 para os mesmos campos. Opção recomendada mantida: não mudar o padrão da API.
- `BenefitWrite.value` não mudou de assinatura: o teto do plano é conferido por `BenefitWrite.withinPlan(type, value, planCents)`, chamado em `preview`, `grant` e `EnrollmentConclusion` (mesmo efeito, menos mudança).
- CA2 da especificação digita "6", "0", "0" com `max=5000`; em centavos isso é R$ 6,00 e entra por inteiro. O teste digita "6000" (o quarto dígito, que passaria de R$ 50,00, não entra e o campo fica em R$ 6,00).
- `FieldError` não foi criado: o `Field` já mostra o erro ligado ao campo; `useFormErrors` entrega o texto.
- `useFormErrors` recebe a função `validate` (como no plano) e devolve também `visible` (objeto com os erros já visíveis, para as telas que leem `errors.campo`).
- Telas cujo erro vem só do servidor ou já é limpo a cada edição ficam como estavam: `NewAnnouncementPage`, `OrganizationAnnouncementDialog`, `AnnounceLessonDialog`, `GraduationDialog` (`patch` já limpa os erros), `OrganizationSettingsPage`, `TransferCoordinationDialog`, `ModalityPickers`, `TextsTab`, `UnitSettingsPage`.
- Os componentes de número guardam o próprio valor (`initial`) ou aceitam `value` controlado (rascunhos em texto das telas de configuração), com `error` e `hint` vindos da tela.
- Como o campo só aceita dígitos até o limite, testes antigos que digitavam valor fora da faixa (31 dias, 61 dias, R$ 100.000,01, "1,5") foram ajustados para o novo comportamento (o dígito a mais não entra); o erro de faixa continua para o que fica abaixo do mínimo (0).
- Comprovante da graduação de origem: o botão Continuar fica habilitado e a mensagem aparece ao clicar (antes ficava desabilitado com a mensagem sempre visível).

Testes do item: front-end `npm run lint`, `npm run typecheck`, `npm run build` e `npm test` inteiro (287 arquivos, 3.252 testes) verdes depois de remover 3 linhas obsoletas da lista de exceções; back-end `BenefitWriteTest`, os quatro `*IT` e `OpenApiContractTest,ContractRoutesTest` verdes; e2e `matricula.spec.ts turmas.spec.ts` 6 verdes. Não rodou aqui (fica para a verificação e o CI): `mvnw test` e `mvnw verify` completos, `test:cov`, e2e inteiro e a suíte visual inteira.

Referências visuais: `frontend/visual/referencias/` `vitrine-{1440,390}-{claro,escuro}.png` (seção nova de campos de valor e número), `turma-nova-{1440,390}-{claro,escuro}.png` (modalidade desabilitada até escolher a unidade), `plano-novo-{1440,390}-{claro,escuro}.png` (modalidade desabilitada e "R$ 0,00" no valor vazio), `configuracoes-organizacao-390-{claro,escuro}.png` (unidade dentro do campo de regra). As demais telas candidatas (`planos`, `beneficios`, `turmas`, pagamentos e lembretes da unidade, graduação, `plano-editar`, `turma-editar`, `beneficio-conceder`, `cobranca-avulsa`, `cobranca-renegociar`, `matricula-modalidades`, `professor-novo`, `aluno-transferir-modalidade`, `administradores-convidar`) passaram sem mudança.

Não é do item: nenhuma mudança alheia na pasta de trabalho.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-01, estado 3efaff4ec685a289a6dc6a4f27c2559be711ee63

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA5 | PASSOU | `valueFields.test.tsx`, `degree-counter.test.tsx` dentro de `npm test` (3.251 de 3.252 verdes) |
| CA6, CA7, CA10, CA11 | PASSOU | testes de cada tela no `npm test`; `BenefitGrantIT`, `EnrollmentConclusionIT` verdes; auditoria registrada na construção |
| CA8, CA9 | PASSOU | `TrainingClassWriteIT`, `ChargeRenegotiationIT`, `BenefitGrantIT` (isolamento) verdes; servidor responde 400, desvio registrado na construção |
| CA12, CA13, CA14 | PASSOU | `useFormErrors.test.tsx`, `StepStudent.test`, `ClassFormDialog.test`, `PlanFormDialog.test`, `AdministratorsPage.test` verdes |
| CA15 | PASSOU | `design-readme.test.ts` e `Vitrine.test.tsx` (axe) verdes; casos visuais `vitrine` 4 de 4 passaram |
| CA16 | PASSOU | `OpenApiContractTest`/`ContractRoutesTest` dentro de `mvnw test` (162 verdes); testes MSW verdes |
| CA17 | PASSOU | e2e `matricula.spec.ts turmas.spec.ts` 6 verdes; `shell`, `noInternalAnchors`, `routePattern` dentro do `npm test` |

Comandos: `npm run lint` 0; `npm run typecheck` 0; `npm run build` 0; `npm test` 1 falha em 3.252 (instável, abaixo); `mvnw test` 162 verdes; os 4 `*IT` verdes; `npm run e2e -- matricula.spec.ts turmas.spec.ts` 6 verdes; `npm run test:visual:docker -- -g "<telas do item>" --workers=2` (sem `--update-snapshots`) 149 passaram e 4 falharam (`vitrine-avisos` 1440/390 claro/escuro).
Instáveis: `NewAnnouncementPage.test.tsx` > "CA25" falhou 1 vez na suíte inteira (esqueleto de carregamento ainda na tela); arquivo não tocado pelo item; 3 execuções isoladas com `--maxWorkers=2`: 23 de 23 verdes nas 3.
Achados:
- obrigatório, código, `frontend/visual/referencias/vitrine-avisos-{1440,390}-{claro,escuro}.png` (caso `vitrine-avisos` em `frontend/visual/casos.ts` linha 59, rota `/dev/vitrine`, página inteira) — esperado: referência igual ao print atual; observado: 4 casos reprovam (diferença de 32% a 46% dos pixels), porque o item acrescentou a seção "Campos de valor e número" à vitrine e a T14 regerou só `vitrine`, não `vitrine-avisos`, que é a mesma página; evidência: log em `%LOCALAPPDATA%/Temp/v647/visual.log`, "4 failed ... vitrine-avisos"; corrigir: regerar só esses quatro com `npm run test:visual:docker -- --update-snapshots -g "vitrine-avisos"`, conferir a diferença (só a seção nova) e conferir de novo sem `--update-snapshots`; vale a exceção 2 de "Escopo das telas" (a vitrine é a tela do item). Causa da rodada: `produto`.
- sugestão, código: a descrição do PR deve listar também `vitrine-avisos` entre as referências regeradas.

## Construção (correção)

### Correção da rodada 1
- `vitrine-avisos` reprovava porque é a mesma página `/dev/vitrine` e a seção nova de campos mudou a imagem; arquivos: `frontend/visual/referencias/vitrine-avisos-{1440,390}-{claro,escuro}.png` regerados (só a vitrine, exceção 2 de "Escopo das telas"); prova: `npm run test:visual:docker -- --update-snapshots -g "vitrine-avisos"` → 4 passaram; conferência sem `--update-snapshots` com `-g "vitrine"` → 9 passaram.
- Referências visuais regeradas a listar no PR, além das já registradas: `vitrine-avisos-{1440,390}-{claro,escuro}.png`.
- Causa da rodada: produto. Nenhum código alterado, então lint, typecheck e testes do item seguem como na construção.

### Rodada 2 — OK — 2026-12-01, estado 6fea0cc7c4e0bf982de0689523fd411f7c968a49

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA14, CA16, CA17 | PASSOU | mantido da rodada 1: desde o estado 3efaff4e só mudaram as 4 imagens `vitrine-avisos-*` e este arquivo (`git diff --stat`), nenhum código |
| CA15 | PASSOU | `npm run test:visual:docker -- -g "vitrine" --workers=2` sem `--update-snapshots`: 9 passaram (vitrine e vitrine-avisos, 1440 e 390, claro e escuro) |

Comandos: visual `-g "vitrine"` 9 passaram (log em `%LOCALAPPDATA%/Temp/v647/visual2.log`); lint, typecheck, build, `npm test`, `mvnw test`, os 4 `*IT` e e2e mantidos da rodada 1 (código idêntico).
Instáveis: `NewAnnouncementPage.test.tsx` > "CA25" (rodada 1, 23 de 23 verdes isolado); não repetido.
Achados:
- obrigatório da rodada 1 (`vitrine-avisos`): corrigido, os 4 casos passam.
- sugestão, código: listar `vitrine-avisos-{1440,390}-{claro,escuro}` entre as referências regeradas na descrição do PR.

## Entrega

- O que muda: componentes base de campo de valor (dinheiro com limite, percentual), número com mínimo e máximo e contador de grau (`frontend/src/components/fields/valueFields`, `components/ui/degree-counter`); hook `useFormErrors` (erro só depois de tocar no campo, some ao ficar válido); limites de renegociação (R$ 100.000,00) e capacidade (1 a 30) conferidos também no servidor; telas de cobrança, matrícula, turma, plano, benefício, graduação, agenda e configurações da organização trocadas para os componentes novos.
- Verificado (rodada 2, estado `6fea0cc7`): lint, typecheck, build, `npm test`, `mvnw test`, os 4 `*IT` alterados (`BenefitGrantIT`, `ChargeRenegotiationIT`, `EnrollmentConclusionIT`, `TrainingClassWriteIT`), e2e `matricula.spec.ts turmas.spec.ts`, visual `-g "vitrine"` sem `--update-snapshots` (9 passaram).
- Referências visuais regeradas (cada uma pela própria tela do item, por mudança visual pedida): `vitrine-{1440,390}-{claro,escuro}` (seção nova de campos de valor e número), `vitrine-avisos-{1440,390}-{claro,escuro}` (mesma página `/dev/vitrine`, regerada na rodada 1), `turma-nova-{1440,390}-{claro,escuro}`, `plano-novo-{1440,390}-{claro,escuro}`, `configuracoes-organizacao-390-{claro,escuro}`.
- Decisões que o revisor precisa saber: D3 (grau máximo do nível e idades viram campo numérico; contador "−/+" só no grau escolhido), D4 (renegociação acima de R$ 100.000,00 e capacidade acima de 30 recusadas pelo servidor com 400), D7 (capacidade já gravada acima de 30 não é alterada), D8 (capacidade segue opcional na API; obrigatoriedade fica com #656).
- Instável, sem issue: `NewAnnouncementPage.test.tsx` > "CA25" falhou 1 vez na suíte inteira (rodada 1), passou 23 de 23 isolado e não se repetiu na rodada 2. Arquivo não tocado pelo item; registrar comentário na issue de instabilidade se o `AGENTS.md` indicar.
- Limitações: a regressão completa (`verify`, `test:cov`, `e2e` inteiro) e a suíte visual inteira ficam para o CI do PR.
