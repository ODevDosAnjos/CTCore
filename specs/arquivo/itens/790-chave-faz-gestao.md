# 790 — RN-ACE-27 · Chave "Também faz gestão nesta unidade" no cadastro do professor

Origem: issue #790 (Sprint 10.5, autor `ODevDosAnjos`); RN-ACE-27, RF-ACE-06 e RF-ACE-10 em `docs/especificacao/02-contas-e-acesso.md`; RN-ASS-21 a RN-ASS-23 em `16-assinatura.md`; RN-ORG-07 em `01`; RN-ACE-24; decisão 41 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/790-chave-faz-gestao`.
Tempos: especificar 3 min · construir 27 min · verificar 17 min (regressão 14 min) (1 rodada) · entregar 1 min

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Em Pessoas › Professores, o painel do professor ganha, por unidade, a chave "Também faz gestão nesta unidade". Só o Coordenador liga e desliga, depois de uma janela que diz o custo (+R$ 50/mês por unidade, a partir da próxima fatura), a exigência de duas etapas e a ausência de devolução; o Administrador vê o estado em leitura. Ligar cria o vínculo de Administrador da mesma conta naquela unidade (convite, se a conta ainda não aceitou); desligar tira a unidade desse vínculo e mantém o de Professor. O vínculo aparece em Pessoas › Administradores com o custo, e as duas direções vão para a auditoria.

Fora do escopo: a moldura do Professor (#789, já feita); a fatura e o registro do pico de vagas (RN-ASS-22, itens de assinatura); a exigência de duas etapas em si (RN-ACE-24, já existe); mudar as telas de Administradores além de conferir que o vínculo aparece.

## 2. Requisitos

- R1 (RN-ACE-27): o painel do professor mostra, para cada unidade do professor, a chave "Também faz gestão nesta unidade" com o estado atual; só o Coordenador a muda e o Administrador a vê desabilitada, em leitura (D1).
- R2 (RN-ACE-27, RN-ASS-21, RN-ASS-23, RN-ACE-24): antes de ligar, a janela de confirmação diz "+R$ 50/mês por unidade, a partir da próxima fatura" (valor lido do servidor), que o professor terá de ativar a verificação em duas etapas e que desligar no meio do ciclo não devolve valor; ao desligar, a janela diz que não há devolução (D4).
- R3 (RN-ACE-27, RN-ASS-21): ligar cria o vínculo de Administrador da conta do professor naquela unidade: direto ativo quando a conta já aceitou; vínculo pendente com convite quando não aceitou. Já existindo vínculo de Administrador (ativo, pendente ou encerrado), a unidade entra nele ou ele é reaberto (D2).
- R4 (RN-ACE-27, RN-ORG-07): desligar tira a unidade do vínculo de Administrador; se não sobra unidade, o vínculo é encerrado; o vínculo de Professor não muda. Desligar a última pessoa que administra uma unidade ativa é recusado (D3).
- R5 (RF-ACE-06, RN-ASS-21): o vínculo criado aparece em Pessoas › Administradores com as unidades e o custo da vaga (uma por unidade; convite pendente não custa); nada muda na tela, só se confere.
- R6 (RN-ACE-27): ligar e desligar gravam auditoria (ator, professor, unidade e estado antes e depois), sem dado sensível.
- R7 (AGENTS.md): a rota nova confere perfil no servidor (só Coordenador muda), isola por organização e responde 404 para professor de outra organização; a leitura vale para quem já vê o painel (`TEACHERS`).
- R8 (D5): a chave só vale para professor com acesso dado (vínculo de Professor pendente ou ativo), ativo e com a unidade entre as dele e ativa.
- R9 (RF-ACE-10): a pessoa com os dois vínculos troca entre Professor e Administrador pelo menu do avatar (já existe; só se prova).
- R10 (AGENTS.md): painel com os quatro estados, a partir de 360 px, axe nos dois temas, textos em pt-BR, contrato e MSW iguais ao servidor.

## 3. Critérios de aceite

- CA1 (R1, R7): dado o painel de um professor com acesso e duas unidades, quando o Coordenador abre, então vê uma chave por unidade com o estado certo; o Administrador vê as chaves desabilitadas e o Professor e demais perfis sem `TEACHERS` não chegam ao painel (403, como hoje).
- CA2 (R2): dado o Coordenador, quando aciona a chave desligada, então abre a janela com o valor da vaga vindo do servidor ("+R$ 50/mês por unidade, a partir da próxima fatura"), a frase das duas etapas e a da não devolução, e nada muda até confirmar; "Cancelar" não altera nada.
- CA3 (R3): dado professor com conta ativa, quando o Coordenador liga a unidade, então `PUT` responde 200, existe vínculo `ADMINISTRATOR` ativo da mesma conta com a unidade, o de Professor segue igual e a chave aparece ligada.
- CA4 (R3): dado professor com convite ainda não aceito, quando o Coordenador liga a unidade, então o vínculo de Administrador nasce pendente com convite enviado ao e-mail do cadastro, a chave aparece ligada ("convite enviado") e a vaga ainda não conta.
- CA5 (R5): dado o vínculo criado ativo, quando o Coordenador abre `GET /users`, então a pessoa aparece como Administradora com a unidade e `seats` igual ao número de unidades ligadas; a do convite pendente aparece com `seats` 0.
- CA6 (R4): dado vínculo ligado, quando o Coordenador desliga a unidade, então ela sai do vínculo de Administrador, o vínculo de Professor continua ativo e a chave aparece desligada; desligando a última unidade o vínculo de Administrador fica `ENDED` (ou o convite pendente é cancelado) e as sessões de gestão dessa conta, se só ele as sustentava, acabam (RN-ACE-20).
- CA7 (R4): dado que a pessoa é o único Administrador ativo da unidade, quando o Coordenador tenta desligar, então 409 `LAST_UNIT_ADMINISTRATOR` e nada muda.
- CA8 (R7): dado o Administrador (mesmo da unidade) ou o Professor, quando chama o `PUT`, então 403 sem alterar nada; sem sessão, 401.
- CA9 (R7): dado professor de outra organização, quando o Coordenador chama o `PUT` ou `GET /teachers/{id}`, então 404 e nenhum vínculo é criado; a lista de Administradores de uma organização nunca mostra o vínculo da outra.
- CA10 (R8): dado professor sem acesso dado, ou inativo, ou unidade que não é dele ou inativa, quando o Coordenador liga, então 409 (sem acesso ou inativo) ou 400 (unidade inválida) e nada é criado; desligar professor inativo é permitido.
- CA11 (R6): dado ligar e depois desligar, então a auditoria tem uma entrada para cada direção com ator, professor, unidade e estados, sem senha, código de convite nem dado pessoal.
- CA12 (R3): dado ligar duas vezes a mesma unidade, então a segunda é idempotente (200, um só vínculo, uma só vaga, sem nova auditoria).
- CA13 (R9): dado login com vínculos de Professor e de Administrador, quando troca pelo avatar, então vai ao Início e a moldura muda (portal para gestão e o inverso).
- CA14 (R10): dado o painel a 360 px nos dois temas, então não rola para o lado, passa no axe e mostra os quatro estados; erro ao ligar mostra aviso e a chave volta ao estado anterior.
- CA15 (R1, R2, R3): e2e: o Coordenador abre o professor, liga a chave vendo o custo, confirma e a chave fica ligada; o professor com os dois vínculos troca pelo menu do avatar.

## 4. Plano técnico

- Dados: não muda. Reaproveita `account_link` e `account_link_unit` (vínculo `ADMINISTRATOR`, uma linha por conta e organização, com N unidades). Não há tabela de pico de vagas no repositório (RN-ASS-22 é do item de assinatura); a vaga é a contagem viva de `StaffUsers.Row.seats`, e a auditoria guarda o histórico (D6).
- API (`docs/openapi.yaml`, fonte única):
  - `TeacherDetail` ganha `management`: `{ canChange: boolean, units: [{ unitId, name, enabled, invitePending }] }`, uma entrada por unidade do professor ao alcance de quem lê (o Administrador só as dele). `canChange` é verdadeiro só para o Coordenador com `TEACHERS`; `enabled` = vínculo de Administrador `ACTIVE` ou `PENDING` com a unidade; `invitePending` = vínculo `PENDING`. Professor sem acesso: lista vem com `enabled` falso e o `PUT` recusa (R8).
  - Rota nova `PUT /teachers/{id}/units/{unitId}/management`, corpo `{ enabled: boolean }`, resposta `TeacherDetail`. Só Coordenador (403 para os demais); 404 professor de outra organização ou inexistente; 400 unidade inválida; 409 sem acesso, inativo (só ao ligar), `LAST_UNIT_ADMINISTRATOR` e `STAFF_LIMIT_REACHED`. Grava `teacher.management_enabled` e `teacher.management_disabled` (além de `link.*` dos serviços reaproveitados). Idempotente.
  - `ContractRoutesTest` e `OpenApiContractTest` passam a conhecer a rota.
- Servidor (`backend/src/main/java/br/com/ctcore/`):
  - `teacher/TeacherManagement.java` (a criar): serviço com `set(who, teacherId, unitId, enabled, ip)`; confere Coordenador e `TEACHERS` como `StaffUsers.manager`, carrega o professor com `Teachers.find` (404 fora da organização), tranca a organização (`lock`, como `StaffUsers`), aplica R3/R4/R8 e audita. Ligar: sem vínculo de Administrador da conta, conta `ACTIVE` insere `account_link` `ACTIVE` (como `StaffUsers.appointCoordinator`) e conta `INVITED` chama `InviteService.invite(... Role.ADMINISTRATOR ...)`; com vínculo, reabre (`ENDED`) ou acrescenta a unidade em `account_link_unit` (`on conflict do nothing`). Confere o limite com `Organizations.requireManagementUserCapacity` como o convite de Administrador. Desligar: apaga a unidade de `account_link_unit`; checa RN-ORG-07 pela mesma regra de `StaffUsers.requireOtherAdministrators`; sem unidade restante, `LinkService.endInScope` (ativo, e `sessionsAfter` depois do commit) ou `InviteService.cancel` (pendente).
  - Para não duplicar, `StaffUsers.requireOtherAdministrators`, `lock` e `requireActiveUnits` passam a pacote-visível ou vão para uma classe comum `staff/AdministratorLinks` usada pelas duas (decide a construção, a menor mudança).
  - `teacher/Teachers.java` (`detail`): monta `management` com uma consulta das unidades do professor cruzadas com o vínculo de Administrador da conta; `TeacherController.java`: o `PUT` novo, delegando a `TeacherManagement`.
  - Isolamento: toda consulta filtra por `organization_id` e roda dentro de `OrganizationTransactions` (RLS).
- Interface (`frontend/src`):
  - `features/teachers/TeacherPanel.tsx`: nova `Section` "Gestão" (ao lado de Turmas e Próximas aulas) com um `Switch` por unidade (`components/ui/switch.tsx`), rótulo "Também faz gestão nesta unidade", desabilitado sem `canChange`; sem acesso do professor, a seção mostra a frase "Dê acesso ao professor para ligar" e as chaves desabilitadas.
  - `features/teachers/ManagementSwitchDialog.tsx` (a criar): janela de confirmação, modelo das janelas de `features/teachers` (`RemoveTeacherAccessDialog`), com o valor da vaga de `fetchSeatPrice` (já em `features/users/useUsers.ts`, reaproveitar), formatado pelo formatador de centavos que as telas de Administradores já usam; estados carregando, erro e confirmar; ligar mostra as três frases, desligar mostra a da não devolução.
  - `features/teachers/useTeachers.ts`: tipo `TeacherDetail.management` e `setTeacherManagement(id, unitId, enabled)`.
  - `i18n/pt-BR.json`: `teachers.panel.management.*` (título, rótulo, convite enviado, sem acesso, janela de ligar e de desligar, erros). Nada de texto no código.
  - `features/users/AdministratorsPage.tsx`: não muda (R5 só se confere).
  - Menu do avatar e escolha de vínculo (RF-ACE-10): não mudam; `ChooseLinkPage` já faz a troca.
- MSW (`mocks/handlers.ts`): `GET /teachers/:id` devolve `management` conforme o perfil; `PUT /teachers/:id/units/:unitId/management` com as mesmas regras e códigos do servidor (403 não Coordenador, 404, 400, 409), mudando o estado em memória e criando o Administrador na lista de `/users`; uma conta de teste com os dois vínculos para o e2e (ver riscos).
- Segurança: a barreira é o servidor (perfil Coordenador conferido na rota); o front só desabilita. Perfil e organização vêm da sessão, nunca do corpo (RNF-05). Auditoria sem senha, código de convite nem CPF. Dado novo na resposta: só nomes de unidade e booleanos.
- Reuso: `StaffUsers` (regras de último Administrador, trava da organização, unidades ativas), `InviteService.invite/cancel`, `LinkService.endInScope/sessionsAfter`, `Organizations.requireManagementUserCapacity`, `Teachers.find`, `fetchSeatPrice`, `Switch`, janelas de `features/teachers`.
- Riscos: (1) a aceitação do convite (`InviteService.accept`) ativa só o vínculo do convite; para a conta `INVITED` o professor recebe dois convites (Professor e Administrador) e cada um se aceita; a construção confere se a segunda aceitação (conta já com senha) funciona e, se não, ajusta só a chamada do convite; (2) `Role.ADMINISTRATOR` com `InviteRules.allowed` para o Coordenador: conferir que o `Inviter` do Coordenador passa sem unidades próprias; (3) ligar para o próprio Coordenador que também é professor: não ocupa vaga (`seats` já trata) e não deve exigir duas etapas extra; (4) o MSW precisa de uma conta com os dois vínculos para o e2e: conferir `mocks` antes de criar outra; (5) `baseComponentClasses.test.ts` reprova classe de cor ou espaçamento solta em componente base: usar só os componentes existentes.

## 5. Tarefas

- [x] T1: contrato (`docs/openapi.yaml`: `TeacherDetail.management` e `PUT /teachers/{id}/units/{unitId}/management`) e serviço `TeacherManagement` com a rota no `TeacherController`, mais `management` em `Teachers.detail`, e o compartilhamento das regras de `StaffUsers` — cobre CA3, CA4, CA6, CA7, CA10, CA12 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: `TeacherManagementIT` (conta ativa liga; conta convidada liga com convite pendente; `GET /users` mostra o vínculo com `seats`; desligar mantém o Professor; encerra o vínculo ao desligar a última unidade; último Administrador 409; idempotência; limite de usuários; auditoria nas duas direções) — cobre CA3, CA4, CA5, CA6, CA7, CA11, CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TeacherManagementIT -Djacoco.skip=true`
- [x] T3: `TeacherManagementIsolationIT` (Administrador 403, Professor 403, sem sessão 401, professor de outra organização 404 no `PUT` e no `GET`, sem acesso/inativo 409, unidade inválida 400, desligar professor inativo permitido, leitura do Administrador sem `canChange`, RLS) — cobre CA1, CA8, CA9, CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=TeacherManagementIsolationIT -Djacoco.skip=true`
- [x] T4: MSW (`handlers.ts`: detalhe com `management`, `PUT` novo, Administrador na lista de `/users`, conta com os dois vínculos) com teste do handler — cobre CA1, CA3, CA8, CA9 (lado MSW) — prova: em `frontend/`, `npx vitest run src/mocks/teachers.msw.test.ts`
- [x] T5: `useTeachers.ts`, `ManagementSwitchDialog.tsx`, seção "Gestão" em `TeacherPanel.tsx` e textos pt-BR, com testes (Coordenador liga com janela e custo, cancela, desliga, erro volta a chave, Administrador em leitura, professor sem acesso, convite pendente, quatro estados, 360 px, axe nos dois temas) — cobre CA1, CA2, CA14 — prova: `npx vitest run src/features/teachers src/test/a11y.test.tsx src/i18n`
- [x] T6: e2e `e2e/professor-gestao.spec.ts`: Coordenador liga a chave vendo o custo e confirma; a pessoa com os dois vínculos troca pelo menu do avatar (Professor e Administrador); 360 e 1440 px, "segue o padrão de rotas e telas" (painel abre dentro da moldura da gestão) — cobre CA13, CA15 — prova: `npm run e2e -- e2e/professor-gestao.spec.ts` e `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/routePattern.test.ts`
- [x] T7: visual: atualizar o caso `professor-painel` (e `professor-painel-gestao-ligar`, novo, com a janela de ligar aberta) em `visual/casos.ts`, regerando só as referências deles (`npm run test:visual:docker -- --update-snapshots -g "professor-painel"`), e atualizar `docs/design/README.md` se a janela for peça nova (usa as existentes; só conferir) — cobre CA14 — prova: o mesmo comando sem `--update-snapshots` e `npx vitest run src/components/design-readme.test.ts src/test/baseComponentClasses.test.ts`

## 6. Decisões

- D1 (muda o comportamento): a chave fica no painel do professor (Pessoas › Professores), uma por unidade do professor; o Administrador a vê desabilitada com o estado real. Quem não tem `TEACHERS` não chega ao painel. Motivo: texto da RN-ACE-27. Alternativa descartada: esconder a chave do Administrador.
- D2: ligar reaproveita o vínculo de Administrador da conta se existir (uma linha por conta e organização, como o resto do sistema), acrescentando a unidade; só cria novo se não houver. Motivo: `account_link` tem um vínculo por papel e conta; duplicar quebraria Pessoas › Administradores. Alternativa descartada: marcar o vínculo como "de professor" com coluna nova (o custo e as regras seriam os mesmos).
- D3 (muda o comportamento): desligar a única pessoa que administra uma unidade ativa é recusado (409 `LAST_UNIT_ADMINISTRATOR`), pela RN-ORG-07, em vez de deixar a unidade sem Administrador. Alternativa descartada: permitir e avisar.
- D4: o valor da vaga vem de `GET /organization/admin-seat-price` (tabela de preços, RN-ASS-20) e a frase sai com ele formatado, nunca fixo no texto; se a leitura falhar, a janela mostra erro e não deixa confirmar. Alternativa descartada: texto fixo "R$ 50".
- D5 (muda o comportamento): a chave só liga para professor com acesso dado (vínculo de Professor pendente ou ativo), ativo no cadastro, com a unidade entre as dele e ativa; sem isso, o painel mostra o motivo e o servidor recusa (409 ou 400). Motivo: a regra diz "a mesma conta", que só existe com acesso; criar conta sozinho pularia o convite do Professor (RN-PRO-02). Alternativa descartada: ligar e criar o acesso de Professor junto.
- D6 (suposição): "a vaga conta na fatura seguinte" fica provada pela vaga viva (`seats` em `GET /users`) e pela auditoria datada, porque o registro do pico (RN-ASS-22) e a fatura são de itens de assinatura ainda não feitos. "Desligar não devolve" é a ausência de crédito: não há valor a devolver no sistema hoje, e o texto da janela diz isso. Se o dono quiser um registro de pico já neste item, é item novo de assinatura.
- D7 (suposição): a exigência de duas etapas (RN-ACE-24) só vale quando o Coordenador a ligou; a janela traz a frase da RN-ACE-27 (o professor "terá de ativar") como está na especificação, sem condicionar ao estado da exigência. Se estiver errada, a frase passa a ser condicional.
- D8: a conta ainda não aceita recebe um segundo convite, o de Administrador, pelo mesmo serviço de convites (um por vínculo); não há convite novo para conta já ativa (vínculo ativo na hora, como a nomeação do Coordenador). Alternativa descartada: ativar o vínculo de Administrador junto com a aceitação do convite de Professor (mudaria o `accept`, regra de outro item).
- D9: Pessoas › Administradores não ganha selo "também é professor": a lista já mostra o vínculo e o custo (RF-ACE-06); selo seria função que a issue não pede.
- D10: rota no formato `/teachers/{id}/units/{unitId}/management` (recurso por unidade, como `/teachers/{id}/access`); o corpo traz só `enabled`, nunca perfil ou organização.

## Construção

- T1 — arquivos: `docs/openapi.yaml` (`TeacherDetail.management`, rota `PUT /teachers/{id}/units/{unitId}/management`), `teacher/TeacherManagement.java` (novo), `TeacherController.java`, `Teachers.java` (`Detail.management`), `StaffUsers.java` (`requireOtherAdministrators` pública) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, 0 falhas
- T2 — `TeacherManagementIT` (5 testes: conta ativa liga e vaga, convite pendente, desligar e encerrar, último Administrador, limite de 200) — prova: `verify -Dit.test=TeacherManagementIT -Djacoco.skip=true` → 5 passaram
- T3 — `TeacherManagementIsolationIT` (4 testes: perfis 403/401, outra organização 404 e lista, recusas 409/400, leitura do Administrador) — prova: `verify -Dit.test=TeacherManagementIsolationIT -Djacoco.skip=true` → 4 passaram
- T4 — `mocks/handlers.ts` (detalhe com `management`, `PUT` novo, Administrador na lista de `/users`, conta `doisvinculos@exemplo.com` com os dois vínculos), `mocks/teachers.msw.test.ts` — prova: `npx vitest run src/mocks/teachers.msw.test.ts` → 24 passaram
- T5 — `useTeachers.ts`, `ManagementSwitchDialog.tsx` (novo), `TeacherPanel.tsx` (seção "Gestão"), `i18n/pt-BR.json`, testes em `TeacherPanel.test.tsx` e fixtures (`teacherKit.tsx`, `TeachersPage.test.tsx`) — prova: `npx vitest run src/features/teachers src/test/a11y.test.tsx src/i18n src/test/baseComponentClasses.test.ts` → 118 passaram (axe nos dois temas a 360 px)
- T6 — `e2e/professor-gestao.spec.ts` (liga a chave vendo o custo a 360 e 1440 px; troca Administrador/Professor pelo avatar) — prova: `npm run e2e -- e2e/professor-gestao.spec.ts` → 3 passaram; `npx vitest run src/components/layout/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts` → verdes ("segue o padrão de rotas e telas")
- T7 — `visual/casos.ts` (caso novo `professor-painel-gestao-ligar`) e referências regeradas no Docker — prova: `npm run test:visual:docker -- -g "professor-(painel|inativar|remover-acesso)" --workers=2` sem `--update-snapshots` → 16 passaram; `npx vitest run src/components/design-readme.test.ts src/test/baseComponentClasses.test.ts` → verdes (janela usa só peças existentes; `docs/design/README.md` não muda)

Testes do item: `lint` e `typecheck` limpos; backend `mvnw test` → 190 passaram; `npx vitest run src/mocks src/test src/features/teachers` → verdes. Regressão completa não rodou (é da verificação).
Desvios:
- Auditoria: o estado antes e depois vai em `before/after` (`enabled`) e a unidade na coluna `unit_id` do registro (o sanitizador da auditoria derrubava `unitIds` em lista).
- CA6 "as sessões de gestão acabam se só ele as sustentava": o vínculo de Professor também é de gestão (`Role.TEACHER.management()`), então as sessões ficam e só deixam de apontar para o vínculo encerrado (`active_link_id` nulo); provado no IT.
- Janela "ligar": o texto sai com `formatCurrency` ("+R$ 50,00/mês por unidade, a partir da próxima fatura.").
- Referências regeradas além das duas da T7: `professor-inativar` (1440) e `professor-remover-acesso` (4), porque a gaveta do painel aparece atrás da janela e ganhou a seção "Gestão" (exceção 1 do "Escopo das telas": é a mesma tela do item).
Referências visuais: `professor-painel-{1440,390}-{claro,escuro}.png` (alteradas); `professor-painel-gestao-ligar-{1440,390}-{claro,escuro}.png` (novas); `professor-inativar-1440-{claro,escuro}.png`; `professor-remover-acesso-{1440,390}-{claro,escuro}.png`.
Arquivos contáveis: 20 (código, testes e i18n; sem imagens).
Visual do CI: a anotar na entrega.

## Verificação

### Rodada 1 — OK — 2026-12-07, estado 13ac04828af2061d06e91dc3f40153638bfb5b32

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `TeacherManagementIsolationIT` (leitura do Administrador sem `canChange`), `TeacherPanel.test.tsx`, `teachers.msw.test.ts` |
| CA2 | PASSOU | `TeacherPanel.test.tsx` (janela com valor do servidor, cancelar não altera); e2e vê o custo a 360 e 1440 px |
| CA3 | PASSOU | `TeacherManagementIT` (conta ativa liga, 5 testes) |
| CA4 | PASSOU | `TeacherManagementIT` (convite pendente, vaga não conta) |
| CA5 | PASSOU | `TeacherManagementIT` (`GET /users` com `seats`) |
| CA6 | PASSOU | `TeacherManagementIT` (desligar mantém Professor, encerra na última unidade); desvio sobre sessões aceito: o vínculo de Professor também é de gestão e foi provado no IT |
| CA7 | PASSOU | `TeacherManagementIT` (409 `LAST_UNIT_ADMINISTRATOR`) |
| CA8 | PASSOU | `TeacherManagementIsolationIT` (403/401) |
| CA9 | PASSOU | `TeacherManagementIsolationIT` (404 no PUT e no GET, lista isolada) |
| CA10 | PASSOU | `TeacherManagementIsolationIT` (409/400, desligar inativo) |
| CA11 | PASSOU | `TeacherManagementIT` (auditoria nas duas direções) |
| CA12 | PASSOU | `TeacherManagementIT` (idempotência) |
| CA13 | PASSOU | e2e `professor-gestao.spec.ts` (troca pelo avatar) |
| CA14 | PASSOU | `TeacherPanel.test.tsx`, `a11y.test.tsx` (360 px, dois temas), visual 16 de 16 |
| CA15 | PASSOU | e2e 3 de 3 |

Comandos:
- `npm run lint && npm run typecheck && npm run build` (frontend): ok.
- `npm test` (frontend): 302 arquivos, 3587 testes, 0 falhas.
- `./backend/mvnw -f backend/pom.xml test`: 190 testes, 0 falhas.
- `verify -Dit.test=TeacherManagementIT`: 5 passaram; `TeacherManagementIsolationIT`: 4 passaram.
- `npm run e2e -- e2e/professor-gestao.spec.ts`: 3 passaram (360 e 1440 px; moldura da gestão).
- `npm run test:visual:docker -- -g "professor-(painel|inativar|remover-acesso)" --workers=2` sem `--update-snapshots`: 16 passaram (professor-painel, professor-painel-gestao-ligar, professor-inativar, professor-remover-acesso).
Instáveis: nenhum.
Achados:
- sugestão, código, `TeacherManagement.set` — religar com vínculo de Administrador `ENDED` e conta ainda `INVITED` cai em `invites.invite`; caso de borda sem teste, não exigido pelos critérios.

## Entrega

- O que muda: chave "Também faz gestão nesta unidade" no painel do professor (Pessoas › Professores), uma por unidade, só para o Coordenador; ligar cria ou acrescenta a unidade no vínculo de Administrador da mesma conta (convite se a conta ainda não aceitou); desligar tira a unidade e mantém o vínculo de Professor; última unidade administrada é recusada (409 `LAST_UNIT_ADMINISTRATOR`). Auditoria nas duas direções.
- Verificação: rodada 1 OK (estado `13ac048`), 15 critérios passaram. Comandos e referências visuais estão no bloco "Verificação" acima.
- Decisões: D1 a D10 (ver seção 6). Desvios aceitos: auditoria com estado em `before/after` e unidade em `unit_id`; sessões de gestão ficam quando o vínculo de Professor também é de gestão (só o `active_link_id` deixa de apontar para o vínculo encerrado); texto da janela de ligar com `formatCurrency`.
- Regressão local: a base (`dev`) não avançou desde o início do item (0 commits à frente); a regressão rodou na verificação.
- Limitação: a conferência visual das referências commitadas e a suíte visual inteira ficam para o job `visual` do CI.
