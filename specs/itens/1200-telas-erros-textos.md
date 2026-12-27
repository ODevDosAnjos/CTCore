# 1200 — Telas: erros fora da vista, textos trocados e endereços que quebram

Origem: issue #1200 (épico #1170). Branch: `item/1200-telas-erros-textos`.
Tempos: especificar não medido · construir não medido · verificar — · entregar —

Caminhos do front são de `frontend/src/`. Só front: sem migração, sem Java, sem OpenAPI. As seções 1 a 6 são o plano aprovado, com as linhas do código de antes; o que mudou na construção está em "Construção".

## 1. Objetivo e fora do escopo

Falha ao salvar fica sempre à vista; endereço errado diz que não existe; textos certos.

Fora do escopo: reescrever as mensagens no servidor; a janela do Recesso só descobrir o conflito ao salvar (aqui melhora só o texto); tratar 401 (#1192); apagar `bio` do banco e da API; mudar `/search`; log do nginx (sem CPF no endereço, não há o que filtrar).

**Telas que este item pode mudar:** editar aluno; novo e editar professor, ficha do professor; nova e editar turma, lista de turmas; planos (lista no celular e gaveta); nova matrícula (Aluno, Modalidades, Resumo, Conclusão); pedidos do portal (troca de turma); Financeiro do portal; ficha da unidade e tabela de permissões; avisos da plataforma; Minha conta da equipe da plataforma; convite; aula experimental; conceder e editar benefício; cadastro rápido. Sem mudança visual inicial: editar Administrador, nova unidade, renegociar e graduação em lote (só o foco no erro).

## 2. Requisitos e critérios de aceite

✗ = falha no código de hoje.

- **CA1 ✗ (TEL-08)** dado editar aluno com CPF de outro aluno, quando salvar responde 409 `STUDENT_CPF_EXISTS`, então o campo CPF fica marcado (`aria-invalid`), com "já é de X", recebe o foco e fica no meio da tela, em 1440 e 390 px. O cartão "Abrir ficha" continua.
- **CA2 ✗ (TEL-08)** dado novo professor com os dados válidos e sem unidade, quando salvar, então o foco vai à primeira opção de Unidades, com o erro à vista.
- **CA3 ✗ (TEL-08)** dado qualquer formulário com `FormFooter`, quando a gravação termina com um aviso que não é de campo, então o aviso é rolado para a vista. Um aviso que já estava na tela antes do envio não é escolhido no lugar do novo. Gravação que deu certo não move nada.
- **CA4 ✗ (TEL-08)** CPF ou telefone obrigatório vazio marca o próprio campo e entra na ordem do primeiro erro.
- **CA5 ✗ (TEL-01)** gestão em `/portal/agenda` e `/portal/avisos` vê "Esta área não está disponível"; portal reduzido segue indo ao Financeiro; Professor segue indo ao Início.
- **CA6 ✗ (TEL-13)** `/alunos/abc`, `/turmas/abc`, `/cobrancas/abc`, `/professores/abc`, `/agenda/aulas/abc`, `/planos/abc` e unidade inexistente mostram "não encontrado", sem "Tentar de Novo". 400 em outro campo continua sendo erro; 403 continua "sem acesso".
- **CA7 ✗ (TEL-13)** Suporte em `/plataforma/avisos`, nas duas abas, não vê "Novo aviso" nem "Nova nota".
- **CA8 ✗ (TEL-04)** `/planos/<ativo>` mostra "Ativo", os dados e o histórico, sem o aviso de consulta nem "Reativar". Desativado segue igual. Enquanto carrega, não há selo nem ação.
- **CA9 ✗** Dono e Suporte em `/conta` veem só Segurança; `?aba=notificacoes` cai nela; nenhum 403.
- **CA10 ✗ (TEL-03)** conclusão de aluno com responsável financeiro diz "Responsável Paga pelo Portal", inclusive na frase de quem não registra pagamento; adulto segue "Aluno".
- **CA11 ✗ (TEL-05)** 1 item usa singular em todos os textos de 3.6; um teste reprova `{{count}}` seguido de plural sem par `_one`/`_other`.
- **CA12 ✗ (TEL-12)** "Responsável Financeiro"; o horário aparece uma vez no Resumo, no pedido do portal e em Outros horários.
- **CA13 ✗ (TEL-09)** `fields: [{message: "já existe recesso neste período"}]` aparece "Já existe recesso neste período."; "obrigatório" aparece "Campo obrigatório."; nome de turma, nome de aluno, id, número e código não mudam.
- **CA14 ✗ (TEL-14)** axe sem violação em `/turmas` (com turma desativada) e `/planos` (390 px), nos dois temas; o nome do cartão de plano inclui valor e situação.
- **CA15 ✗ (TEL-07)** sem "Apresentação" no cadastro, na edição e na ficha; editar um professor que tem `bio` gravada não a apaga.
- **CA16 ✗ (CTA-03)** com sessão de A aberta e convite de B, há aviso com os dois e-mails antes do botão; mesmo e-mail (sem olhar maiúsculas) ou sem sessão, nenhum aviso.
- **CA17 ✗ (AEX-01)** link antigo: o formulário aparece uma vez, o que foi digitado durante a segunda busca fica e o endereço vira o atual.
- **CA18 ✗ (busca)** "529.982.247-25" ou telefone na busca filtra a lista e não aparece no endereço; abrir a ficha e voltar pela trilha ou pelo navegador mantém o termo; F5 o limpa. Nome continua em `?q=`.
- **CA19 ✗ (benefício)** validade anterior à próxima mensalidade: o resumo diz que nenhuma mensalidade muda e não mostra "Nova mensalidade" nem "Vale a partir de".
- **CA20 ✗ (cadastro rápido)** clicar em Salvar com o cursor na linha: a gravação só sai depois da resposta da conferência em curso; um clique basta.

## 3. Plano técnico

### 3.1 Erro à vista, num lugar só (TEL-08)

**Causas.** (a) `useFormErrors` só procura `[aria-invalid="true"]` e só no `touchAll`: as opções de unidade e o CPF e telefone com máscara não têm essa marca. (b) Erro que volta do servidor não leva a lugar nenhum: os botões ficam fixos embaixo e o aviso nasce fora da vista.

**Solução.** Uma função e dois pontos de chamada; nenhuma tela chama nada.

1. `components/fields/revealError.ts` (novo), `revealError(root, before?)`:
   - alvo 1: o primeiro, na ordem do documento, de `[aria-invalid="true"], [id$="-erro"]`. O sufixo `-erro` já é a convenção do `Field` e dos `fieldset`. Se for o parágrafo, foca o primeiro `input, select, textarea, button` do `fieldset` dele;
   - alvo 2, sem alvo 1: o primeiro `[role="alert"]` que não estava em `before`; se todos estavam, o último. Só rola, não foca (o `role` já anuncia);
   - `focus({ preventScroll: true })` e `scrollIntoView?.({ block: "center" })`: no meio, para o rodapé fixo não cobrir. O `?.` é por causa do jsdom, como em `GlobalSearch.tsx:111`.
2. `useFormErrors.ts:19`: troca a linha do `querySelector` por `revealError(document)`.
3. `components/ui/form-footer.tsx`: efeito a cada desenho. A raiz é `closest("[aria-busy]")` ou, com o rodapé fora do formulário (turma), o `form[aria-busy]` dentro do elemento pai. `aria-busy` virou `true`: guarda os alertas presentes. Voltou de `true`: `revealError(form, guardados)`.
4. `aria-busy={busy}` no `form` de `NewUnitPage.tsx` (o aviso de falha dele fica fora do `form`: mover para dentro). A graduação em lote não tem `form`: `FormPage` ganha a prop opcional `busy`, que vira `aria-busy` na `div` dele, e só ela a usa.
5. `fields.tsx`, `MaskedField`: prop `error?: string`, que vence o erro próprio, como `ValueField` já faz. Usar em `StudentEditPage` (CPF, telefone, telefone de emergência), `TeacherForm` (telefone, CPF), `StepStudent` e `GuardianCard`, apagando o `<p>` solto de cada um. Hoje podem sair duas mensagens no mesmo campo.
6. `StudentEditPage`, `STUDENT_CPF_EXISTS`: além do cartão, `next.cpf` com o texto `cpfExists`.

**Alcance.** Pelo rodapé: aluno (editar), professor (novo, editar), turma (nova, editar), Administrador (editar), unidade (nova), renegociar, graduação em lote. Pelo `useFormErrors`, também: plano, recesso, evento, aula avulsa, editar aula, cancelar aula, corrigir professor, contato do portal, convidar usuário, cadastro da academia, aula experimental e etapa Aluno da matrícula. Nesses, o que muda é o campo ir ao meio da tela.

**Descartadas.** Rolar em todo `Banner` vermelho: há avisos vermelhos permanentes. Chamar em cada `catch`: é o "tela por tela" que o próximo formulário esquece.

### 3.2 Endereços e permissões

- **TEL-01.** `RequireFullPortal` passa a receber `children` no lugar do `<Outlet />`, e as duas rotas ficam `portal("portalAgenda", <RequireFullPortal><PortalAgendaPage /></RequireFullPortal>)`. O guarda de perfil passa a rodar antes de ler a moldura do portal.
- **TEL-13, id.** `useApiQuery`: 400 `VALIDATION_ERROR` com `fields` contendo `field === "id"` vira `notFound`. É o que o `ApiExceptionHandler` devolve para `@PathVariable UUID id` malformado. Vale de uma vez para todas as fichas, que já tratam `notFound`. Nenhuma rota tem `@RequestParam` chamado `id`, então consulta de lista não é afetada.
- **TEL-13, unidade.** `useUnitDetail` devolve `notFound` separado. O comentário de hoje diz que não dá para distinguir, mas o servidor já distingue (`UnitSettings.java:146` e `:152`). `EmptyState` em `UnitSettingsPage` e em `PermissionsTablePage:49-51`, senão lá cairia em erro. Conferir `PaymentStep` e `OrganizationStep`.
- **TEL-13, avisos.** `PlatformNoticesPage`: o botão da seção só com `q.status !== "forbidden"`.
- **TEL-04.** `usePlanDetail` devolve `notFound`; a gaveta usa `plan.status` no selo, e aviso e ação só com `INACTIVE`.
- **Minha conta.** `ids` vira `["seguranca"]` quando `session.platform` e não há vínculo. Perfil também sai: sem vínculo, é um cartão "vínculos" vazio. Apagar as duas entradas de `EXCECOES`; a lista vazia e `excecao` em `vigia.ts` ficam.

### 3.3 Busca com CPF ou telefone

Em `useQueryParams`, só para a chave `q`. Termo sem letra e com 4 dígitos ou mais (`/^[\d\s()./+-]+$/`) é guardado num `Map` do módulo e o endereço leva uma senha aleatória, `?q=~k3f9a1b2`; `get("q")` a troca pelo termo, ou por vazio se não a conhece (depois do F5). Senha nova a cada termo, para o endereço mudar e a tela redesenhar.

**Por que assim.** A regra 5 pede que a busca sobreviva a abrir a ficha e voltar pela trilha, e a trilha só carrega a query string. Guardar só no estado da tela ou em `location.state` perderia o termo na trilha. Fica num lugar e serve a todas as listas. Os prefixos (`envios.q`) funcionam igual. Endereço antigo com CPF continua sendo lido.

### 3.4 Convite, aula experimental, cadastro rápido, benefício

- **Convite.** `useSession()`; com sessão pronta e e-mail diferente, `Banner tone="warn"` acima do formulário: "Você está conectado como {{current}}. Ao aceitar, este navegador passa para a conta {{invited}}." Não bloqueia.
- **Aula experimental.** `useApiQuery(path, true)` e `const unit = q.data ?? q.last`. O dado anterior segura o formulário montado enquanto a chave nova carrega. As checagens de `notFound` e `error` continuam antes. Conferir que o `reload` de unidade que fechou segue mostrando "fechada".
- **Cadastro rápido.** `check` guarda a promessa em `checking.current`; `save` faz `setSaving(true)` e `await checking.current` antes de gravar. A conferência já engole o próprio erro, então nunca rejeita. Se ela achar duplicidade, a gravação recebe o 409 previsto e marca a linha, como hoje. Só olhar `relatedTarget` foi descartado: o Safari não o informa e não cobre a conferência já em curso. Tirar o contorno de `fluxos.fumaca.ts:30-33`.
- **Benefício.** `BenefitSummary`: se `draft.validUntil` existe e é menor que `${effectiveFrom}-01`, troca as linhas `monthly`, `from` e `zero` por `summary.never`: "Com esta validade, o benefício acaba antes da mensalidade de {{month}} e nenhuma cobrança muda." Mesma regra de `ChargePricing.java:18`. A geração usa o dia 1º do mês (`MonthlyGeneration`, RN-COB-03), então a comparação é a mesma do servidor. Vale para conceder e editar.

### 3.5 Acessibilidade e professor

- `ClassesPage:118`: `opacity-60` vira `text-muted-foreground`, igual a `PlansPage`.
- `PlansPage:113`: sai o `aria-label`; entra `<span className="sr-only">` com o mesmo texto antes do cartão. O leitor lê tudo, e os passos do visual ("Editar o plano X") continuam achando o botão.
- `TeacherForm`: sai o campo e o estado; `input()` envia `bio: teacher?.bio ?? null`, porque o PUT grava o que recebe. `TeacherPanel`: sai a seção. Apagar as chaves `teachers.form.bio`, `bioCount`, `teachers.panel.about` e `noBio`. "Apresentação" da **unidade** é outra coisa e fica.

### 3.6 Textos

- **Singular** (`_one`/`_other`): `portalFinance.open.selected`, `students.showResults`, `classes.showResults`, `charges.showResults`, `units.studentsLine`, `students.record.enrollment.enrolled`, `notifications.time.days`, `charges.preview.cardLine`, `platform.organization.discount.couponCycles`, `portalShell.unread`, `notifications.bell.withCount`, `organization.rules.daysOption` e `monthsOption`, `platform.home.alerts.texts.SEAT_SWAP`.
- **Teste**, em `i18n/textos.test.ts`, com a regra em `textRules.ts`: chave sem sufixo de plural em que `{{count}}` é seguido de palavra terminada em "s". Exceções com motivo: `ageRanges.usedIn.many`, `unitModalities.studentMany`, `portalTerm.introMany`, que o código só usa acima de 1. Outros nomes de variável (`{{n}}`, `{{days}}`) ficam fora: já têm ramo próprio ou mínimo maior que 1.
- **TEL-12.** Duas chaves para "Responsável Financeiro"; `StepSummary`, `PortalRequestDialog` (e `{{schedule}}` da chave `option`) e `ModalityPickers:86` deixam de anexar o horário, que já está no nome (RN-TUR-01). `scheduleText` de `modalityDialogSummary.ts` fica sem uso: apagar.
- **TEL-03.** `StepDone`: a mesma escolha do `StepSummary` (`detail?.guardians.some((g) => g.financial)`), no título, no `aria-label` e em `forbidden`.
- **TEL-09.** `lib/api.ts`, em `failure()`: função `sentence`, só para `VALIDATION_ERROR`, `UNPROCESSABLE` e `CONFLICT`. Mensagem que começa em minúscula e é uma palavra só de letras ou tem espaço ganha maiúscula e ponto; "obrigatório" → "Campo obrigatório.", "inválido" → "Valor inválido.". Os códigos próprios (`STUDENT_CPF_EXISTS`, `TEACHER_*_IN_USE` etc.) levam nomes e ids em `fields` e não passam por ela. Exportar e usar também em `QuickGrid` (`e.message` da conferência, que chega num 200).
  - Descartado: corrigir 493 mensagens no Java, ou formatar no `ApiExceptionHandler`: o efeito na tela é o mesmo, e o contrato e os testes do servidor mudariam.
  - Fica de fora: textos técnicos que só um cliente adulterado provoca ("PERCENT ou AMOUNT") e frases que já começam com nome próprio, que seguem sem ponto.

### 3.7 Documentos

- `docs/design/README.md`: linha do `useFormErrors` e do Formulário (o rodapé leva ao erro); regra 5 (o termo com CPF ou telefone vira senha e some no F5).
- `07-planos-e-beneficios.md`, RF-BEN-02: "Se a validade acaba antes da próxima mensalidade, a janela diz que nenhuma cobrança muda."
- `02-contas-e-acesso.md`: RN-ACE-07, aviso ao aceitar com outra conta aberta; RF-ACE-04, a equipe da plataforma tem só Segurança.
- RF-PRO-03 não muda. Arquivo do item: `specs/itens/1200-telas-erros-textos.md`.

## 4. Testes

**Vão quebrar, por fixarem o errado:** `PortalFinancePage.test:237` ("1 selecionadas"); `GuardianCard.test:12,19` e `StepStudent.test:214` ("Financeira"); `ClassesPage.test:209` (`opacity-60`); `TeacherNewPage.test:131` e `TeacherPanel.test:485-488` (Apresentação); `PortalRequestsPage.test:165` (horário na opção). Cerca de 25 arquivos que esperam a mensagem do servidor em minúscula, entre eles `GrantBenefitDialog`, `EditBenefitDialog`, `EndBenefitDialog`, `NewLessonDialog`, `PlanFormDialog`, `ClassFormPage`, `RefundDialog`, `RenegotiatePage`, `ChargePanel`, `OneOffChargeDialog`, `PixProofDialog`, `UnitSettingsPage`, `NewUnitPage`, `EnrollmentWizardPage`, `ChangePlanDialog`, `ChangeClassDialog`, `TransferDialog`, `StudentEditPage`, `QuickRegistrationPage`: muda só o texto esperado.

**Novos:** um por critério, no teste da própria tela; `revealError.test.ts`, `form-footer.test.tsx` e `useQueryParams.test.tsx`; e2e em `alunos.spec` (CPF repetido, 1440 e 390 px, `toBeInViewport`), `professores.spec` (sem unidade), `area-indisponivel.spec` (TEL-01) e axe nos dois temas em `turmas.spec` e na lista de planos. O jsdom não mede rolagem: só o e2e prova "à vista".

**Referências visuais, a gerar no PR final:**
- certas: `professor-novo`, `formulario-professor-endereco`, `professor-editar`, `professor-editar-remuneracao`, `professor-modalidade-recusa`, `professor-unidade-recusa`, `professor-painel`, `professor-painel-gestao-ligar`, `professor-inativar`, `professor-inativar-gestao`, `professor-remover-acesso` (sem Apresentação); `turmas` em 1440, se a lista tiver turma desativada; `matricula-resumo` e `portal-pedido-turma` (horário uma vez);
- a conferir: `matricula-aluno` e `matricula-concluida` (só se o caso for de menor), `alunos-cadastro-rapido-erro` e as de unidades (só se houver contagem 1).
- **TEL-08 não muda nenhuma referência:** só age depois de uma falha.

## 5. Etapas

Cada uma termina com `npm run lint` e `npm run typecheck`, pela trava, e um commit. Testes escritos, não executados: rodam no PR final.

1. **Erro à vista:** 3.1. CA1 a CA4.
2. **Endereços e permissões:** 3.2 e exceções da fumaça. CA5 a CA9.
3. **Textos:** 3.6. CA10 a CA13.
4. **Acessibilidade e professor:** 3.5. CA14 e CA15.
5. **Convite, aula, busca, benefício, cadastro rápido e documentos:** 3.3, 3.4 e 3.7. CA16 a CA20.

Tamanho estimado: 40 arquivos de código e textos, 45 de teste (metade só troca de texto esperado), 4 documentos.

## 6. Decisões (as visíveis têm ★)

- **D1 ★ Apresentação do professor:** tirar da tela e guardar o dado (recomendada) ou mudar a RF-PRO-03. A especificação já registra a decisão do dono de 10/12/2026.
- **D2 ★ Convite com outra conta aberta:** avisar e deixar seguir (recomendada) ou exigir sair antes. Sair antes acrescenta um passo a quem já entendeu.
- **D3 ★ CPF na busca:** some só no F5 (recomendada) ou também ao abrir a ficha. A segunda contraria a regra 5.
- **D4 ★ Benefício que nunca vale:** avisar (recomendada) ou impedir. Impedir seria regra nova no servidor.
- **D5 ★ Minha conta da plataforma:** só Segurança (recomendada) ou Perfil e Segurança, com o Perfil vazio.
- **D6 ★ Plano ativo aberto pelo endereço:** mesma gaveta, só leitura (recomendada) ou ir para a edição.
- **D7 Mensagens do servidor:** arrumar na entrada do front (recomendada) ou no Java.

## Construção

Código e testes escritos nas cinco etapas, um commit por etapa. **Nenhum teste rodou: não executado; roda no PR final.** Em cada commit passaram `typecheck`, `lint`, `numeracao.sh` e o gitleaks.

### O que saiu diferente do plano

- `revealError` não rola para "o último aviso" quando todos já estavam na tela: os formulários de aluno, professor e turma limpam a falha antiga ao reenviar, e gravação que deu certo nunca move nada.
- O grupo de opções com erro é achado por `aria-describedby`, não pelo `fieldset` mais próximo, que poderia ser o de fora. Com uma janela aberta por cima, a busca pelo erro fica dentro dela. A rolagem segue o CSS, que já respeita `prefers-reduced-motion`.
- `useFormErrors` só leva o foco quando há erro. O CPF repetido aparece no campo e também no cartão "Abrir ficha".
- O 400 no campo `id` só vale como "não encontrado" quando o identificador está no caminho; `?id=` inválido continua erro.
- As chaves `students.showResults`, `classes.showResults` e `charges.showResults` não eram usadas: apagadas, em vez de ganhar singular.
- `agenda.edit.saveFollowing` é a quarta exceção da regra do singular: só é usada com mais de uma aula. O sino e as abas do portal passaram a receber `count` e `shown`, porque "99+" não escolhe entre singular e plural.
- `sentence` não mexe nos campos `class` e `student`, que são nomes, nem na linha de um lote que começa por nome (`items[0]`: "<nome>: …").
- O texto do benefício que nunca vale diz também que a próxima mensalidade sai pelo valor do plano: ao editar, "nenhuma cobrança muda" sozinho esconderia que ela sai sem o desconto.
- Aula experimental: o dado anterior só segura o formulário quando é da unidade do endereço. Sem isso, ir de uma unidade para outra levaria de volta à primeira.
- Busca: o termo guardado também some na troca de conta ou de vínculo, junto com o cache de consultas.
- A apresentação do professor não aparece mais, mas o servidor grava nulo quando `bio` não vem. A tela devolve o valor recebido, também ao corrigir o e-mail de um cadastro recém-criado.
- `FirstUnit`, no assistente, mostra o estado de erro para unidade inexistente: ali não há endereço digitado.

**Junção com a branch do épico** (`b226e15d`, com #1189, #1195, #1197, #1199 e #1202): sem conflito; `typecheck` e `lint` passaram de novo no resultado.

### Limitações

- Nome próprio gravado em minúscula que venha numa mensagem geral, fora dos campos acima, ganha maiúscula e ponto na tela. O dado não muda.
- Data digitada na busca ("10/05/2026") também vira senha no endereço, por ter só números e sinais.

### Tarefas e testes escritos

Todos: não executado; roda no PR final.

- [ ] CA1 a CA4: `components/fields/revealError.test.ts`, `components/ui/form-footer.test.tsx`, `StudentEditPage.test.tsx`, `TeacherNewPage.test.tsx`, `e2e/alunos.spec.ts` e `e2e/professores.spec.ts` (1440 e 390 px).
- [ ] CA5: `PortalShell.test.tsx`, `e2e/area-indisponivel.spec.ts`.
- [ ] CA6: `lib/useApiQuery.test.tsx`, `UnitSettingsPage.test.tsx`, `PermissionsTablePage.test.tsx`, `PlanInspectDrawer.test.tsx`.
- [ ] CA7: `PlatformNoticesPage.test.tsx`. CA8: `PlanInspectDrawer.test.tsx`. CA9: `AccountPage.test.tsx` e a fumaça sem exceções.
- [ ] CA10: `StepDone.test.tsx`. CA11: `i18n/textos.test.ts`, `BellButton.test.tsx`, `NotificationPanel.test.tsx`, `PortalFinancePage.test.tsx`.
- [ ] CA12: `GuardianCard.test.tsx`, `StepStudent.test.tsx`, `StepSummary.test.tsx`, `StepModalities.test.tsx`, `PortalRequestsPage.test.tsx`. CA13: `lib/api.test.ts` e o texto esperado nos testes das telas.
- [ ] CA14: `ClassesPage.test.tsx`, `PlansPage.test.tsx` e axe a 390 px, nos dois temas, em `e2e/turmas.spec.ts`. CA15: `TeacherNewPage.test.tsx`, `TeacherEditPage.test.tsx`, `TeacherPanel.test.tsx`.
- [ ] CA16: `InvitePage.test.tsx`. CA17: `TrialPage.test.tsx`. CA18: `components/query/searchTerms.test.tsx`. CA19: `GrantBenefitDialog.test.tsx`. CA20: `QuickRegistrationPage.test.tsx` e a fumaça sem o contorno.

### A gerar no PR final

- Certas: `professor-novo`, `formulario-professor-endereco`, `professor-editar`, `professor-editar-remuneracao`, `professor-modalidade-recusa`, `professor-unidade-recusa`, `professor-painel`, `professor-painel-gestao-ligar`, `professor-inativar`, `professor-inativar-gestao`, `professor-remover-acesso`, `matricula-resumo`, `portal-pedido-turma` e `turmas` (1440).
- A conferir: `matricula-aluno`, `matricula-concluida`, `alunos-cadastro-rapido-erro` e as de unidades.
