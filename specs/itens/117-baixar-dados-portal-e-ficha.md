# 117 — RF-LGP-01 · Baixar dados (portal e ficha)

Origem: issue #117, `docs/especificacao/03-auditoria-e-lgpd.md` (RF-LGP-01, RN-LGP-04), `02-contas-e-acesso.md` (RF-ACE-04, aba Privacidade), `08-alunos-e-responsaveis.md` (RF-ALU-05) e canvas `PortalConta.dc.html` (histórico). Branch: `item/117-baixar-dados-portal-e-ficha`.
Tempos: especificar 10 (2 rodadas) · construir 29 (2 rodadas) · verificar 84 (regressão 73; 2 rodadas) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O Aluno e o Responsável baixam, em Minha conta › Privacidade no portal, um arquivo com os dados do aluno na academia da sessão (o próprio aluno, ou os filhos, no Responsável). A gestão baixa o mesmo arquivo de um aluno pelo menu da ficha ("Baixar dados do aluno"). O arquivo traz cadastro, matrículas, graduações, cobranças, pagamentos e aceites (RN-LGP-04), e cada download vai para a auditoria. A cópia da conta da gestão (`GET /auth/data-export`, #764) não muda.

Fora do escopo: "Anonimizar aluno" e o restante das ações de LGPD da ficha (#121, #120); excluir minha conta (#118, já feito); pedido de cópia com prazo ("Pedido de titular" de `03` seção de auditoria, sem requisito próprio aqui); `Baixar meus dados` para o Professor no portal (já tem o da gestão); exportação completa da organização (RN-ACE-21).

## 2. Requisitos

- R1: o portal do Aluno e do Responsável ganha, na aba Privacidade de Minha conta, o cartão "Baixar meus dados" com o botão que baixa o arquivo, ao lado de "Excluir minha conta" (RF-LGP-01, RN-LGP-04). (D1)
- R2: o arquivo do portal vale para a organização do vínculo ativo da sessão e traz, para cada aluno ligado à conta nela (o próprio, ou os filhos do Responsável), as seções cadastro, matrículas, graduações, cobranças, pagamentos e aceites. (D1, D2)
- R3: a ficha ganha a ação "Baixar dados do aluno" no menu de ações, para quem tem a permissão de gerir alunos e alcança o aluno; o arquivo é o mesmo do R2 para esse aluno, exceto que o do Administrador traz só as cobranças das unidades do alcance dele e só os pagamentos dessas cobranças. O Professor não vê a ação. (D3, D8)
- R4: o arquivo é montado no servidor só com as colunas listadas em D4: sem senha, hash, token, segredo, URL assinada, id de conta, observação interna, motivo de cobrança, comprovante, dado de outro aluno nem dado de responsável; IP sempre mascarado (RN-ACE-25); dinheiro em centavos. Foto vai embutida em base64, como no #764.
- R5: cada download grava `student.data_downloaded` na auditoria da organização, uma linha por aluno do arquivo, com quem baixou (conta e perfil), IP e o aluno, sem o conteúdo (RN-LGP-04, RN-AUD-02); o texto do histórico da ficha mostra o evento em português.
- R6: as duas rotas agem só sobre a organização da sessão (RLS e filtro no código) e nunca recebem id de conta nem de organização; a rota da ficha recebe só o id do aluno, e aluno de outra organização ou fora do alcance responde 404.
- R7: a tela tem os quatro estados (carregando o botão, erro com mensagem e nova tentativa, sem permissão, vazio para conta sem aluno ligado), funciona a partir de 360 px, passa no axe nos dois temas, tem os textos em pt-BR e segue o padrão de rotas e telas.
- R8: o OpenAPI e os handlers MSW descrevem as duas rotas e o esquema do arquivo.

## 3. Critérios de aceite

- CA1 (R2, R4): dado um Aluno adulto com matrícula, graduação, cobranças pagas e em aberto, pagamento e aceites, quando baixa pelo portal, então recebe 200 com `Content-Disposition: attachment` e um arquivo com um aluno contendo as seis seções com esses dados, valores em centavos e IP sem o último número.
- CA2 (R2): dado um Responsável com dois filhos na organização, quando baixa, então o arquivo traz os dois filhos e nenhum aluno que não é ligado a ele, nem do mesmo nome ou de outro Responsável.
- CA3 (R2, R6): dada uma conta com vínculo ativo em duas organizações, quando baixa com a sessão da organização A, então o arquivo não traz nada da B.
- CA4 (R4): dado o arquivo de CA1, quando se lê o JSON inteiro, então não há senha, hash, token, segredo, URL assinada, id de conta, `observation`, `reason`, dado de responsável nem IP inteiro.
- CA5 (R3, R4, R6): dado um Coordenador, quando chama `GET /api/v1/students/{id}/data-export` de um aluno da organização, então 200 com o arquivo desse aluno, igual ao do portal para o mesmo aluno; e um Administrador só baixa o aluno da sua unidade (aluno de outra unidade, 404); para um aluno da unidade A com cobranças e pagamentos em A e em B, o Administrador só de A recebe as cobranças e os pagamentos de A e nenhum de B, enquanto o Coordenador e o portal recebem os de A e de B.
- CA6 (R3, R6): dados o Professor, o Aluno, o Responsável e a chamada sem sessão, quando chamam a rota da ficha, então 403 (401 sem sessão), sem auditoria; o Administrador sem a permissão de gerir alunos recebe 403; aluno de outra organização, 404.
- CA7 (R2, R6): dados Professor, Administrador e Coordenador no `GET /api/v1/portal/data-export`, e sem sessão, quando chamam, então 403 (401 sem sessão), sem auditoria; a conta não passa id: com `?studentId=` de outro aluno o parâmetro é ignorado.
- CA8 (R5): dado um download pelo portal com dois filhos e outro pela ficha, quando terminam, então há uma entrada `student.data_downloaded` por aluno na organização, com o perfil de quem baixou (Responsável, Coordenador) e IP, sem o conteúdo do arquivo; o histórico da ficha mostra "Dados do aluno baixados" (sem o código cru) e a "última alteração" do cadastro não muda.
- CA9 (R6): dadas duas organizações com alunos, quando cada sessão baixa, então a leitura está sob RLS (o papel de execução não vê a outra organização) e nenhuma auditoria cai na outra.
- CA10 (R1, R7): dado um Aluno no portal, quando abre Minha conta › Privacidade, então vê "Baixar meus dados" e "Excluir minha conta"; ao clicar, o navegador salva o arquivo e aparece "Arquivo com os seus dados baixado."; com 500 aparece o erro com nova tentativa; com 403, o estado sem permissão; sem aluno ligado, o cartão diz que não há dados de aluno e não tem botão.
- CA11 (R3, R7): dada a ficha aberta pela gestão, quando abre o menu de ações, então vê "Baixar dados do aluno" (o Professor não vê); ao escolher, o arquivo é salvo com o aviso de sucesso; erro mostra aviso de erro.
- CA12 (R7): dados 360 px e os dois temas, quando se abre a aba do portal e o menu da ficha, então não há rolagem horizontal e o axe não aponta violação.
- CA13 (R8): dado o OpenAPI e os handlers MSW, quando se rodam os testes de contrato, então `ContractRoutesTest` e `OpenApiContractTest` passam e o MSW responde igual ao servidor (200, 403, 404).

## 4. Plano técnico

- Dados: não muda (sem tabela nem migração). As políticas de RLS por organização das tabelas lidas já valem; só leitura. O número de migração e de seed não é tocado.
- API: `GET /api/v1/portal/data-export` (Aluno e Responsável) e `GET /api/v1/students/{id}/data-export` (gestão com `STUDENT_MANAGE` e o alcance de `Students.detail`; Professor 403). Sem corpo nem parâmetro de conta ou organização. Resposta 200 `StudentDataExport` como anexo `application/json`: `{ generatedAt, organization, students: [{ cadastro, matriculas, graduacoes, cobrancas, pagamentos, aceites }] }` (nomes em inglês no JSON: `registration`, `enrollments`, `graduations`, `charges`, `payments`, `acceptances`). A ficha devolve `students` com um só item. Erros: 401, 403, 404 (só a da ficha). Só GET: sem CSRF. A auditoria é gravada na mesma chamada (efeito colateral de leitura, como no #764). Contrato em `docs/openapi.yaml`, perto de `/auth/data-export`.
- Interface: no portal, `PrivacyTab` (ramo `portal`) passa a mostrar dois cartões: "Baixar meus dados" (botão com `loading`, texto de apoio e o mesmo comportamento de `DownloadData`) e `DeleteAccountCard`. Na ficha, uma ação nova "Baixar dados do aluno" no `actions` de `StudentRecordPanel` (junto de "Nova cobrança" etc.), só quando `canEdit`; sem tela nova, sem rota nova, sem janela. Estados do portal: carregando o botão ("Preparando o arquivo…"), erro (aviso com nova tentativa), sem permissão (`ForbiddenState`) e vazio (conta sem aluno ligado; o arquivo viria sem aluno). O arquivo é montado no navegador por um utilitário comum `downloadJson`. A aba `?aba=privacidade` e o menu já existem.
- Segurança: perfil conferido no servidor (portal: `STUDENT` ou `GUARDIAN` no mesmo molde de `PortalStudents`; ficha: `STUDENT_MANAGE` e alcance como `StudentRecords.record`, sem a via do Professor); leitura dentro de `OrganizationTransactions` (RLS) com filtro por organização e aluno no código; os alunos do portal vêm de `PortalShell.LINKED`, nunca de parâmetro; a lista de colunas é fixa (D4) e a consulta nunca usa `select *`; IP por `AccountDataExport.mask`; a auditoria não leva o conteúdo; nada vai para log.
- Arquivos, a criar (back-end): `student/StudentDataExport.java` (serviço: `forStudent(who, id, ip)` e `forPortal(who, ip)`, que usam a mesma montagem por aluno), `student/StudentDataExportController.java` (as duas rotas), `student/StudentDataExportIT.java` e `student/StudentDataExportAccessIT.java` (em `backend/src/test/java/br/com/ctcore/student`, no molde de `PortalAccountDeletionBase`). A alterar: `identity/AccountDataExport.java` (`mask` passa a `public`, só leitura), `docs/openapi.yaml` (as duas rotas e `StudentDataExport`); `StudentRecords.LAST_CHANGE_ACTIONS` não muda e o histórico já lista a ação nova (só tira as `INTERNAL_ACTIONS`).
- Arquivos, a criar (front-end): `frontend/src/lib/downloadJson.ts` (chama `api`, monta o arquivo e salva; extraído de `PrivacyTab.DownloadData`), com `downloadJson.test.ts`; `frontend/e2e/portal-baixar-dados.spec.ts`. A alterar: `features/account/PrivacyTab.tsx` (usa `downloadJson`; ramo do portal com os dois cartões), `features/students/StudentRecordPanel.tsx` (ação), `features/account/PrivacyTab.test.tsx`, `AccountPage.test.tsx`, `StudentRecordPanel.test.tsx`, `i18n/pt-BR.json` (`account.privacy.portalDownload`, `account.privacy.portalEmpty`, `students.record.downloadData`, `students.record.dataFileName`, `students.record.history.actions.student_data_downloaded`), `mocks/handlers.ts` (as duas rotas) e `mocks/account.msw.test.ts`. O caso visual `conta-aluno-privacidade` (`visual/casos.ts`) já existe: só se regera a imagem.
- Reuso: `AccountDataExport` (mesmo padrão de colunas listadas, `mask`, base64 da foto, `ScopedAudit.record`/`AuditEntry` com `AuditActor.Type.ACCOUNT`); `PortalShell.LINKED`; `OrganizationTransactions`; `Permissions.effective` e o alcance de `Students.detail` para a ficha; `FileStorage.get` para a foto do aluno; no front `DownloadData`, `useToast`, `ForbiddenState`, `Card`, `RowAction` do `actions` da ficha.
- Ajuste (D8): em `StudentDataExport`, `forStudent` passa a `build`/`load` o alcance (`who.units()` se `Role.ADMINISTRATOR`, `null` nos demais e no portal); em `load`, com alcance, a consulta de `charges` ganha `and c.unit_id in (:reach)` e a de `payments` ganha `and exists (select 1 from charge c where c.organization_id = p.organization_id and c.id = p.charge_id and c.unit_id in (:reach))` (alcance vazio já dá 404 em `Students.detail`). O caso novo entra em `StudentDataExportIT` (dados em `StudentDataExportBase`, se precisar). O esquema do contrato e o MSW não mudam.
- Riscos: (1) o #118 já pôs só o cartão de exclusão em Privacidade e diz que o #117 acrescenta o dele: o ramo do portal de `PrivacyTab` e as referências visuais de `conta-aluno-privacidade` (1440 e 390, claro e escuro) mudam; só essas. (2) O #121 (ações de LGPD na ficha, ainda aberto) também pede "Baixar dados do aluno": este item entrega a ação e a rota; o #121 acrescenta "Anonimizar" ao lado e não refaz o download. (3) O filtro de termo do portal pode impedir o download antes do aceite; a construção confere e segue o que as demais rotas do portal fazem. (4) Foto grande (até 5 MB) embutida deixa o arquivo pesado; aceito, como no #764. (5) O histórico da ficha ganha um evento novo: sem rótulo em `pt-BR.json` ele apareceria cru, por isso o rótulo entra neste item.

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

Etapa 1: back-end e contrato.

- [x] T1: `StudentDataExport` (montagem por aluno: cadastro, matrículas, graduações, cobranças, pagamentos e aceites; `forPortal` e `forStudent`; auditoria por aluno), controller com as duas rotas, `AccountDataExport.mask` pública — cobre CA1, CA2, CA3, CA4, CA5, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentDataExportIT -Djacoco.skip=true`
- [x] T2: testes de acesso e isolamento: perfis, sem sessão, aluno de outra unidade e de outra organização, RLS, parâmetro de aluno ignorado no portal, auditoria só onde deve — cobre CA6, CA7, CA9 — prova: mesmo comando com `-Dit.test=StudentDataExportAccessIT`
- [x] T3: OpenAPI das duas rotas e do esquema `StudentDataExport` — cobre CA13 (contrato) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`

Etapa 2: front-end.

- [x] T4: `downloadJson`, handlers MSW das duas rotas (200, 403, 404, vazio) e `account.msw.test.ts` — cobre CA13 (MSW) — prova: `npx vitest run src/lib/downloadJson.test.ts src/mocks/account.msw.test.ts` (de dentro de `frontend/`)
- [x] T5: aba Privacidade do portal com o cartão "Baixar meus dados" e os quatro estados, textos em `pt-BR.json` — cobre CA10 — prova: `npx vitest run src/features/account/PrivacyTab.test.tsx src/features/account/AccountPage.test.tsx`
- [x] T6: ação "Baixar dados do aluno" na ficha e texto do evento no histórico — cobre CA8 (texto), CA11 — prova: `npx vitest run src/features/students/StudentRecordPanel.test.tsx src/features/students/RecordHistory.test.tsx`
- [x] T7: e2e do portal abrindo dentro da moldura, com o download, axe nos dois temas e 360 px, e da ficha com a ação; referências visuais regeradas só de `conta-aluno-privacidade` — cobre CA10, CA11, CA12 — prova: `npm run e2e -- e2e/portal-baixar-dados.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "conta-aluno-privacidade" --workers=2`
- [x] T8: testes do padrão de rotas e telas sobre os arquivos alterados — não cobre critério: o AGENTS.md pede "segue o padrão de rotas e telas" e a memória do projeto manda rodar `telasCanvas` e `tokens` na construção — prova: `npx vitest related src/features/account/PrivacyTab.tsx src/features/students/StudentRecordPanel.tsx src/lib/downloadJson.ts --run`

Etapa 3: ajuste da verificação, rodada 1.

- [x] T9: recorte por unidade das cobranças e dos pagamentos no arquivo do Administrador (D8), com o caso de aluno em duas unidades baixado por Administrador de uma, Coordenador e portal — cobre CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentDataExportIT -Djacoco.skip=true`
- [x] T10: regerar as 4 referências de `ficha-aluno-acoes` (1440 e 390, claro e escuro), que mudam pelo item novo do menu (R3) e ficaram fora do T7, conferir a diferença e listá-las na Construção para o PR — cobre CA11 — prova: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-acoes" --workers=2` (de dentro de `frontend/`)

## 6. Decisões

- D1 (muda o comportamento): no portal o arquivo cobre a organização da sessão (a academia do vínculo ativo), não todas as organizações da conta, e traz os dados de aluno (RN-LGP-04), não a conta e os acessos do #764. Motivo: o portal é uma academia por vez (troca de vínculo), a leitura fica sob RLS numa transação só e o #764 já cobre a cópia da conta da gestão. Quem está em duas academias baixa uma vez em cada. Alternativas descartadas: juntar todas as organizações numa chamada (a leitura cruzaria organizações, como o #118 precisou fazer, sem ganho para quem pede), e reutilizar `GET /auth/data-export` abrindo-o ao portal (mistura o formato da conta com o do aluno e o 403 do portal já é regra testada do #764).
- D2: o Responsável baixa as fichas dos filhos ligados a ele e não os dados dos outros responsáveis, que são terceiros e fora da lista da RN-LGP-04. O Aluno baixa só a própria ficha. O ex-aluno, com vínculo encerrado, segue a regra das demais rotas do portal (a sessão da organização decide).
- D3 (muda o comportamento): a ação da ficha vale para quem tem `STUDENT_MANAGE` com o alcance da ficha (Coordenador e Administrador da unidade do aluno; o recorte financeiro do Administrador está em D8); o Professor não baixa, mesmo com "ver ficha do aluno", porque o arquivo leva dados financeiros e de contato que a ficha dele omite. Não pede a senha de novo: a RN-ACE-21 é uma lista fechada e a cópia de um aluno não está nela (a exportação completa está). Alternativa descartada: pedir a senha, que mudaria a RN-ACE-21.
- D4: colunas incluídas. Cadastro: nome, nascimento, CPF, e-mail, telefone, gênero, origem (`referral`), endereço, contato de emergência, unidade de cadastro (nome), data de cadastro e foto (base64). Matrículas: data da matrícula e, por modalidade, nome da unidade, da modalidade, da turma principal e do plano, dia de vencimento, situação, início e fim. Graduações: modalidade, nível, grau, data, se é de origem, se há comprovante (sem o arquivo), se foi corrigida e data do registro. Cobranças: tipo, mês de referência, descrição, vencimento, valores do plano, do benefício e total em centavos, situação e data de criação. Pagamentos: cobrança, valor e taxa em centavos, forma, origem, data e situação. Aceites: aceites e revogações do termo e do uso de imagem (tipo, evento, versão, data, IP mascarado) e as confirmações de modalidade (plano, valor em centavos, data, IP mascarado). Fora: observação do pagamento, motivo da cobrança, id externo do pagamento, comprovante, ids de conta, responsáveis e histórico de auditoria. Alternativa descartada: incluir tudo o que há na linha, que vazaria texto interno de terceiros.
- D5: a auditoria é uma linha `student.data_downloaded` por aluno do arquivo, na organização, com o ator da sessão (perfil e IP) e sem o conteúdo, para o histórico de cada ficha mostrar quem baixou. O portal e a ficha usam a mesma ação; o perfil do ator diz qual foi. Alternativa descartada: uma linha por download na conta, que não apareceria no histórico do aluno.
- D6: o nome do arquivo no portal é `meus-dados-ctcore.json` (texto que já existe) e na ficha `dados-do-aluno-ctcore.json`, ambos em `pt-BR.json`; sem nome do aluno no arquivo, para não levar dado pessoal ao disco do navegador no nome.
- D7: não há chave de "recurso liberado aos poucos" por organização (é obrigação da LGPD), e "Notas de versão" não existe ainda (Novidades é da #175), então nada a atualizar.
- D8 (muda o comportamento; ajuste pedido em "Verificação", rodada 1, achado 1): no arquivo baixado pela ficha por um Administrador, as cobranças são filtradas por `charge.unit_id` no alcance dele e os pagamentos pela unidade da cobrança a que pertencem, o mesmo recorte de `Charges.list`; Coordenador e portal continuam com o arquivo completo, e as demais seções não mudam. Motivo: o download não entrega o que a permissão dele não mostra na tela de cobranças. Alternativas descartadas: negar o download de aluno de mais de uma unidade (tira a ação de quem atende o aluno) e manter o arquivo completo (vaza dados de outra unidade).
- Suposição: o "vazio" do portal é a conta sem aluno ligado na organização da sessão (Responsável sem filho cadastrado); o servidor responde 200 com `students` vazio e a tela, que sabe da lista pela ficha do portal, esconde o botão. Se a tela não tiver esse dado à mão, o botão fica e baixa o arquivo vazio, sem mudar o resto.
- Suposição: o filtro de termo pendente do portal (se existir) vale também para esta rota, como nas demais; se a construção achar que ele bloqueia a cópia de dados, a rota fica fora do filtro como a do #118.

## Construção

A sessão anterior foi interrompida com o código de T1 e T2 escrito e nada marcado; o código foi conferido, mantido e provado nesta.

- T1: arquivos `student/StudentDataExport.java`, `student/StudentDataExportController.java`, `identity/AccountDataExport.java` (`mask` pública), `StudentDataExportIT.java`, `StudentDataExportBase.java` — prova: `verify -Dit.test=StudentDataExport*IT -Djacoco.skip=true` → StudentDataExportIT 5 de 5
- T2: arquivo `StudentDataExportAccessIT.java` — prova: mesma execução → 3 de 3. A limpeza da base foi trocada de `delete` por tabela para `truncate ... cascade` (AGENTS.md) e os ITs rodados de novo
- T3: arquivo `docs/openapi.yaml` — prova: `-Dtest=OpenApiContractTest,ContractRoutesTest` → 7 de 7
- T4: arquivos `lib/downloadJson.ts`, `lib/downloadJson.test.ts`, `mocks/handlers.ts`, `mocks/account.msw.test.ts` — prova: `npx vitest run` dos dois testes → 20 de 20
- T5: arquivos `features/account/PrivacyTab.tsx`, `PrivacyTab.test.tsx`, `AccountPage.test.tsx`, `i18n/pt-BR.json` — prova: `npx vitest run` dos dois testes → 97 de 97
- T6: arquivos `features/students/StudentRecordPanel.tsx`, `StudentRecordPanel.test.tsx`, `RecordHistory.test.tsx`, `i18n/pt-BR.json` — prova: `npx vitest run` dos dois testes → 48 de 48
- T7: arquivo `e2e/portal-baixar-dados.spec.ts` — prova: `npm run e2e -- e2e/portal-baixar-dados.spec.ts` → 4 de 4 (portal e ficha, 360 px, dois temas, axe, moldura); `npm run test:visual:docker -- --update-snapshots -g "conta-aluno-(privacidade|excluir)" --workers=2` → 12 de 12
- T8: prova: `npx vitest related <3 arquivos> --run` → 1529 de 1529 (83 arquivos); `npx vitest run telasCanvas tokens` → 322 de 322

Testes do item: os acima, todos passando; `npm run lint` e `npm run typecheck` → sem erro.
Regressão: não roda nesta fase (é da verificação).

Telas que este item pode mudar: Minha conta › Privacidade no portal (inclusive como fundo da janela Excluir minha conta) e o menu de ações da ficha do aluno.

Desvios:
- CA6, "Administrador sem a permissão de gerir alunos recebe 403": não há teste desse caso porque o estado não existe (`PermissionTable` dá `STUDENT_MANAGE` fixo ao Administrador, sem chave para desligar). A conferência está no código (`Students.requireAccess`).
- A rota do portal fica fora do bloqueio de termo pendente, como a do #118 (suposição prevista em "Decisões").
- O vazio do portal usa `GET /portal/students`, que já existe; com termo pendente ou lista não carregada o botão fica.
- O rótulo do histórico ficou "Dados do Aluno Baixados", na caixa dos demais rótulos do histórico (o CA8 cita em minúsculas), e a ação da ficha "Baixar Dados do Aluno", na caixa dos demais itens do menu.
- Os testes da ficha que afirmavam a ausência de "Baixar dados do aluno" e o conteúdo do menu "⋯", e o do #118 que afirmava não haver "Baixar meus dados" no portal, foram atualizados para o comportamento novo.

Referências visuais: `conta-aluno-privacidade` (1440 e 390, claro e escuro), pelo cartão novo; `conta-aluno-excluir` (1440, claro e escuro) e `conta-aluno-excluir-celular` (1440, claro e escuro), porque a mesma aba aparece atrás da janela. Em 390 os dois casos da janela não mudaram.

### Correção da rodada 1

Causa: `especificação` (achado 1, D8) e `produto` (achado 2, referências não regeradas).

- T9, achado 1 (cobranças e pagamentos de outra unidade no arquivo do Administrador): arquivos `student/StudentDataExport.java`, `StudentDataExportIT.java` (caso `fichaTwoUnits`) — prova: `verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=StudentDataExport*IT -Djacoco.skip=true` → 9 de 9 (StudentDataExportIT 6, StudentDataExportAccessIT 3)
- T10, achado 2 (referências do menu da ficha): prova: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-acoes" --workers=2` → 4 de 4 regeradas; imagens conferidas em 1440 claro e 390 escuro, com o item novo "Baixar Dados do Aluno" no menu
- `npm run lint` e `npm run typecheck` → sem erro

Referências visuais: `ficha-aluno-acoes-1440-claro.png`, `ficha-aluno-acoes-1440-escuro.png`, `ficha-aluno-acoes-390-claro.png`, `ficha-aluno-acoes-390-escuro.png` (item novo no menu de ações, R3).

## Verificação

### Rodada 1 — CORRIGIR_ESPEC — 15/12/2026, estado 82bb9d9bf0a0b92bd2eb5b716dcd94fb732ed300

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `StudentDataExportIT.portalAdult` (5/5 na classe) |
| CA2 | PASSOU | `StudentDataExportIT.guardianTwoChildren` |
| CA3 | PASSOU | `StudentDataExportIT.sessionOrganization` |
| CA4 | PASSOU | `StudentDataExportIT.portalAdult` (JSON inteiro sem os termos proibidos nem IP inteiro) |
| CA5 | PASSOU | `StudentDataExportIT.ficha` (passa como escrito; o alcance por unidade do conteúdo é o achado 1) |
| CA6 | PASSOU | `StudentDataExportAccessIT.fichaRoles` (3/3 na classe); o caso "Administrador sem a permissão" não existe na `PermissionTable`, conferido no código (`Students.requireAccess`) |
| CA7 | PASSOU | `StudentDataExportAccessIT.portalRoles` |
| CA8 | PASSOU | `StudentDataExportIT.audit`; `RecordHistory.test.tsx` "117 CA8" |
| CA9 | PASSOU | `StudentDataExportAccessIT.isolation` |
| CA10 | PASSOU | `PrivacyTab.test.tsx` (4 casos do portal) e e2e do portal nos dois temas |
| CA11 | PASSOU | `StudentRecordPanel.test.tsx` "117 CA11" (200 e 500) e "893 CA3" (Professor sem ⋯); e2e da ficha |
| CA12 | PASSOU | e2e a 360 px, sem rolagem horizontal e axe sem violação, claro e escuro |
| CA13 | PASSOU | contrato dentro de `mvnw test`; `account.msw.test.ts` dentro de `npm test` |

Comandos:
- `mvnw test` → 210 testes, 0 falhas
- `mvnw verify -Dit.test=StudentDataExportIT,StudentDataExportAccessIT -Djacoco.skip=true` → 8 de 8
- `npm run lint`, `npm run typecheck`, `npm run build` → sem erro
- `npm test`: inteiro numa chamada passou do limite de 10 min da ferramenta; rodado inteiro em 3 partes (`--shard=1/3`, `2/3`, `3/3`) → 342 arquivos, 3973 de 3974 testes; a única falha é a instável abaixo
- `npm run e2e -- e2e/portal-baixar-dados.spec.ts` → 4 de 4
- `npm run test:visual:docker -- -g "conta-aluno-privacidade|conta-aluno-excluir|ficha-aluno-acoes" --workers=2`, sem `--update-snapshots` → 12 passaram (`conta-aluno-privacidade` 4, `conta-aluno-excluir` 4, `conta-aluno-excluir-celular` 4), 4 falharam (`ficha-aluno-acoes` 1440 e 390, claro e escuro)
- prova do achado 1: IT temporário numa cópia do estado 82bb9d9b, fora do repositório e já apagada

Instáveis:
- `DeleteAccountCard.test.tsx` > "DeleteAccountCard: estados (RNF-25) > sem permissão: 403": 1 falha em 4 execuções (falhou no shard 3/3; o arquivo sozinho com `--maxWorkers=2` passou 3 de 3, 14/14). O teste e o componente não foram tocados pelo item.

Achados:
- obrigatório, especificação, R3/D3 da especificação e `backend/src/main/java/br/com/ctcore/student/StudentDataExport.java` (`forStudent` e `load`: cobranças e pagamentos filtrados só por organização e aluno) — esperado: o Administrador não recebe pela ficha cobranças nem pagamentos de unidade fora do alcance dele (`Charges.list` filtra `c.unit_id in (:reach)` para o Administrador; regra do AGENTS.md "permissão conferida no servidor"); observado: R3 manda entregar "o mesmo arquivo do R2", que leva todas as unidades; evidência: aluno com matrícula na unidade A e uma cobrança aberta na unidade B, sessão de Administrador só de A: `GET /api/v1/charges?studentId=` responde 200 sem a cobrança de B e `GET /api/v1/students/{id}/data-export` responde 200 com ela; corrigir: a especificação decide o arquivo do Administrador para aluno de mais de uma unidade (recomendado: cobranças e pagamentos, incluídos os das cobranças, só das unidades do alcance; Coordenador e portal continuam com o arquivo completo), ajusta R3, D3 e CA5 e ganha IT com esse caso.
- obrigatório, código, `frontend/visual/referencias/ficha-aluno-acoes-{1440,390}-{claro,escuro}.png` — esperado: referências do menu de ações da ficha atualizadas pela mudança visual pedida (R3); observado: não foram regeradas, os 4 casos divergem e o job `visual` do CI reprovaria; evidência: 843 a 6842 pixels diferentes, o print atual mostra o item novo "Baixar Dados do Aluno" no menu; corrigir: `npm run test:visual:docker -- --update-snapshots -g "ficha-aluno-acoes" --workers=2` e listar as 4 na Construção e no PR.
- sugestão, código, `frontend/src/i18n/pt-BR.json` (`students.record.history.actions`) — linha em branco solta depois de `student_data_downloaded`.

### Rodada 2 — OK — 15/12/2026, estado 30e80cff293b3ed571d1283da1317ce7122f80e2

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `StudentDataExportIT.portalAdult` (6/6 na classe) |
| CA2 | PASSOU | `StudentDataExportIT.guardianTwoChildren` |
| CA3 | PASSOU | `StudentDataExportIT.sessionOrganization` |
| CA4 | PASSOU | `StudentDataExportIT.portalAdult` |
| CA5 | PASSOU | `StudentDataExportIT.ficha` e `fichaTwoUnits` (Administrador de A só recebe cobranças e pagamentos de A; Coordenador e portal recebem A e B) |
| CA6 | PASSOU | `StudentDataExportAccessIT.fichaRoles` (3/3 na classe); "Administrador sem a permissão" mantido da rodada 1 |
| CA7 | PASSOU | `StudentDataExportAccessIT.portalRoles` |
| CA8 | PASSOU | `StudentDataExportIT.audit`; `RecordHistory.test.tsx` dentro de `npm test` |
| CA9 | PASSOU | `StudentDataExportAccessIT.isolation` |
| CA10 | PASSOU | `PrivacyTab.test.tsx` dentro de `npm test`; e2e do portal |
| CA11 | PASSOU | `StudentRecordPanel.test.tsx` dentro de `npm test`; e2e da ficha; visual `ficha-aluno-acoes` 4/4 |
| CA12 | PASSOU | e2e a 360 px e axe nos dois temas |
| CA13 | PASSOU | contrato dentro de `mvnw test`; `account.msw.test.ts` dentro de `npm test` |

Achados da rodada 1: os dois obrigatórios estão resolvidos (recorte por unidade em `StudentDataExport.load`, com IT; 4 referências de `ficha-aluno-acoes` regeradas, só com o item novo no menu). Regras gerais de tela R1 a R14 conferidas sobre o diff de tela: sem achado (ação nova no "⋯", botão do portal é `Button`; as demais não se aplicam).

Comandos:
- `mvnw test` → 210 testes, 0 falhas
- `mvnw verify -Dtest=NaoExiste -Dit.test=StudentDataExportIT,StudentDataExportAccessIT -Djacoco.skip=true` → 9 de 9
- `npm run lint`, `npm run typecheck`, `npm run build` → sem erro
- `npm test`, inteiro em 3 partes (`--shard=1/3`, `2/3`, `3/3`, uma de cada vez) → 342 arquivos, 3974 de 3974
- `npm run e2e -- e2e/portal-baixar-dados.spec.ts` → 4 de 4
- `npm run test:visual:docker -- -g "conta-aluno-privacidade|conta-aluno-excluir|ficha-aluno-acoes" --workers=2`, sem `--update-snapshots` → 16 de 16 (`conta-aluno-privacidade` 4, `conta-aluno-excluir` 4, `conta-aluno-excluir-celular` 4, `ficha-aluno-acoes` 4)

Instáveis: nenhum nesta rodada (o de `DeleteAccountCard.test.tsx` anotado na rodada 1 passou).

Achados:
- sugestão, código, `frontend/src/i18n/pt-BR.json` (`students.record.history.actions`) — a linha em branco solta depois de `student_data_downloaded` continua.

## Entrega

O que muda: o aluno e o Responsável baixam, em Minha conta › Privacidade no portal, o arquivo com os dados do aluno na academia da sessão; a gestão baixa o mesmo arquivo pelo menu da ficha, "Baixar Dados do Aluno" (Coordenador e Administrador; o Administrador recebe só cobranças e pagamentos das unidades do alcance dele, D8). O arquivo é JSON, cobre a RN-LGP-04 e grava uma linha `student.data_downloaded` na auditoria por aluno. O contrato está em `docs/openapi.yaml`.

Verificado: rodada 2, `OK`, estado 30e80cff293b3ed571d1283da1317ce7122f80e2 (`mvnw test` 210 de 210; ITs do item 9 de 9; `lint`, `typecheck`, `build`; `npm test` 3974 de 3974; e2e do portal 4 de 4; visual de `conta-aluno-privacidade`, `conta-aluno-excluir` e `ficha-aluno-acoes` 16 de 16). A única mudança depois da rodada 2 é este arquivo.

Decisões: D1 a D8 e as suposições em "Decisões" do arquivo do item.

Limitações: o CA6 ("Administrador sem a permissão") não tem teste porque o estado não existe na `PermissionTable`; a conferência está no código. O visual da suíte inteira fica para o job `visual` do CI.
