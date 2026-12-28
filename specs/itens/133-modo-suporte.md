# 133 — Modo suporte: consulta, liberação pelo Coordenador e auditoria

Origem: issue #133 (RN-PNL-01, RN-PNL-02, RN-PNL-03, RN-LGP-10; `docs/especificacao/17-painel-da-plataforma.md`; RF-PNL-04 "entrar em modo suporte"; canvas `SuporteAcesso.dc.html` e `PainelModoSuporte.dc.html`, só histórico). Branch: `item/133-modo-suporte`.
Tempos: especificar 10 (1 ajuste) · construir 57 (1 correção) · verificar 53 (regressão 42; 2 rodadas) · entregar 6

## 1. Objetivo

A equipe da plataforma (Dono e Suporte) entra numa organização pela ficha do painel e vê a gestão como o Coordenador vê, só para consulta. O Coordenador libera alterações por 24 horas na aba Configurações › Dados e segurança › Acesso do suporte, e cada alteração pede um motivo. Tudo aparece na auditoria da organização.

Fora do escopo: chamados e o vínculo da liberação com um chamado (#134, #144); escolha de duração; bloco de acessos de suporte na ficha do painel (RF-PNL-03); portal do aluno em modo suporte; aviso por e-mail.

## 2. Requisitos

- R1 (RN-PNL-02, RF-PNL-04): Dono e Suporte ativos entram em modo suporte numa organização sem liberação, e saem quando quiserem.
- R2 (RN-PNL-02): em modo suporte a gestão é vista com o alcance do Coordenador, só daquela organização, com a faixa "Modo suporte".
- R3 (RN-PNL-01, D2): dados de alunos só são alcançados pela equipe dentro do modo suporte; fora dele as rotas da organização continuam recusadas.
- R4 (RN-PNL-03): sem liberação ativa, toda escrita é recusada no servidor.
- R5 (RN-PNL-03): com liberação ativa, cada escrita exige um motivo.
- R6 (RN-PNL-03, D3): só o Coordenador libera o acesso (24 horas) e o encerra antes, na aba Acesso do suporte, que mostra os acessos anteriores.
- R7 (D4): ações de autoridade do Coordenador são recusadas ao suporte mesmo com liberação.
- R8 (RN-PNL-02, D5): entrar, sair, cada consulta e cada alteração do suporte, e liberar e encerrar, vão para a auditoria que o Coordenador vê, com o autor "Suporte da plataforma".
- R9 (RN-LGP-10, D7): o contrato de tratamento de dados descreve o acesso de suporte.

## 3. Critérios de aceite

- CA1 (R1): Dono e Suporte com duas etapas entram pela ficha (`POST /platform/support`) e caem no Início da gestão daquela organização; "Sair do modo suporte" volta à ficha. Coordenador, Administrador, Professor, portal e equipe desativada recebem 403; sem sessão, 401; sem duas etapas, `TWO_FACTOR_SETUP_REQUIRED`; organização inexistente, 404.
- CA2 (R2, R3): em modo suporte na organização A, as leituras devolvem só dados de A (id de registro de B dá 404); sem modo suporte, a mesma rota dá 403 à equipe; depois de sair ou de ser desativada, também.
- CA3 (R2): a faixa "Modo suporte · <organização>" aparece em toda tela da gestão, diz se é só consulta ou se as alterações estão liberadas e até quando, e tem "Sair do modo suporte"; o sino e o "Trocar academia" não aparecem.
- CA4 (R2, D8): organização com assinatura suspensa ou cancelada, ou com aceite de termos pendente, pode ser consultada.
- CA5 (R4): sem liberação, encerrada ou vencida (24 h, relógio fixo), qualquer POST, PUT, PATCH ou DELETE de rota da organização dá 403 `SUPPORT_ACCESS_REQUIRED` e nada muda; na tela os botões que gravam ficam desabilitados com o motivo.
- CA6 (R5): com liberação, escrita sem motivo dá 422 `SUPPORT_REASON_REQUIRED` e nada muda; motivo com menos de 3 ou mais de 500 caracteres também. A tela abre a janela "Motivo da alteração", e confirmar repete a ação com o motivo; cancelar não grava.
- CA7 (R6): o Coordenador libera, vê a validade e usa "Encerrar agora"; liberar com liberação ativa dá 409; encerrar a já encerrada ou vencida dá 409; Administrador, Professor e portal recebem 403 nas três rotas e não veem a aba; liberação de outra organização dá 404.
- CA8 (R6): a lista mostra, do mais recente ao mais antigo, quando foi liberado, por quem, validade, situação (Ativa, Encerrada, Vencida) e quantas alterações o suporte fez no período; vazio, carregando, erro e sem permissão; 360 px e axe nos dois temas.
- CA9 (R7): em modo suporte, com liberação e motivo, dão 403: liberar ou encerrar acesso de suporte, rotas da assinatura, aceite dos termos da plataforma, as ações de `CriticalAction`, as exportações de dados e `POST /users/coordinator-appointment` (D4: o suporte nunca ganha vínculo, e nenhum `account_link` nasce). Na tela, "Nomear a Mim Mesmo" não aparece.
- CA10 (R8): entrar grava `support.entered`; sair, `support.left`; a primeira leitura de cada caminho em cada entrada grava `support.viewed`; cada escrita aceita grava `support.changed` com método, caminho e motivo; liberar e encerrar gravam `support.access_granted` e `support.access_ended`. Todos na organização, na área Acesso, sem corpo de requisição nem dado de aluno. Os registros que o próprio módulo grava durante a escrita saem com ator de suporte e, se não tiverem motivo próprio, com o motivo informado. Escrita recusada não grava.
- CA11 (R9): a versão atual do contrato de tratamento de dados cita o acesso de suporte (consulta, liberação de 24 h, motivo e auditoria).
- CA12 (R8, D11): em modo suporte, com ou sem liberação, `PUT /auth/profile`, `PUT` e `DELETE /auth/profile/photo` e `GET /auth/data-export` dão 403, a conta não muda e nada entra na auditoria da organização. "Minha conta" mostra só a aba Segurança, sem a lista de atalhos do celular.

## 4. Plano técnico

- Dados (migração com o próximo número livre; hoje `V133`):
  - `account_session`: `support_organization_id` (fk `organization`) e `support_since`.
  - `support_grant` (id, organization_id, granted_by_account_id, granted_at, expires_at, ended_at, ended_by_account_id), com RLS como as demais. Seed com o próximo `NN-` livre.
  - Contrato de tratamento de dados: conferir o texto em `V130__platform_documents.sql`; se não citar o suporte, publicar o trecho como versão nova na migração, sem pedir novo aceite (D7).
- Servidor:
  - `AccountPrincipal` ganha a marca de suporte, mantendo o construtor de 6 campos. `SessionService.authenticate`: sessão sem vínculo, com `support_organization_id` e equipe ativa, devolve a organização, papel `COORDINATOR`, todas as unidades e `activeLinkId` nulo. Nenhum `account_link` é criado (não conta vaga nem "último acesso da gestão").
  - `SessionView` ganha `support {organizationId, organizationName, canWrite, until}` e um vínculo sintético ativo em `links`, para o front montar a gestão.
  - Filtro novo, depois do `OrganizationScopeFilter` em `SecurityConfig`: só age em sessão de suporte; grava `support.viewed` e `support.changed`; aplica CA5, CA6 e CA9; motivo no cabeçalho `X-Support-Reason` (URL-encoded).
  - `SubscriptionGuardFilter`: leitura do suporte não é barrada. `PlatformTermsFilter`: sessão de suporte não é barrada.
  - `AuditService.record`: com escrita de suporte em curso (contexto por thread posto pelo filtro), troca o ator por `PLATFORM_SUPPORT` ou `PLATFORM_OWNER` e preenche o motivo vazio. É o único ponto; os módulos não mudam.
  - `AuditArea.ACCESS` ganha o prefixo `support`.
  - `activeLinkId` nulo com organização: conferir `notification/Notifications.java` (leituras devolvem vazio, sem erro).
- API (`docs/openapi.yaml`):
  - `POST` e `DELETE /api/v1/platform/support` (equipe).
  - `GET` e `POST /api/v1/support-access`, `POST /api/v1/support-access/{id}/end` (permissão `SUPPORT_ACCESS`, já existe e é só do Coordenador).
  - Códigos novos em `ErrorCode`: `SUPPORT_ACCESS_REQUIRED`, `SUPPORT_REASON_REQUIRED`, `SUPPORT_ACTION_FORBIDDEN`.
- Interface:
  - Botão "Entrar em modo suporte" em `features/platform/PlatformOrganizationPage.tsx` (Dono e Suporte).
  - Faixa no `notice` de `features/permissions/ManagementShell.tsx`; `RoleShell` não passa suporte pelo `RequirePlatformTerms`; sem sino, troca de vínculo e primeiros passos pessoais.
  - Reuso do somente leitura (`ReadOnlyContext` + `components/ui/button.tsx`): o contexto passa a levar o texto do motivo (assinatura ou suporte sem liberação).
  - Motivo: em `lib/api.ts`, ao receber `SUPPORT_REASON_REQUIRED`, pedir o motivo por um handler (mesmo padrão de `setReadOnlyHandler`) e repetir a requisição com o cabeçalho; a janela fica num componente só. Nenhuma tela de formulário muda.
  - Aba `features/data-security/SupportAccessTab.tsx` (a criar), em `?aba=acesso-suporte`, entre "Importar e exportar" e "Duas etapas", com `permissions.SUPPORT_ACCESS`.
  - `i18n/pt-BR.json` (textos e `audit.actions.support_*`), MSW em `mocks/`.
- Segurança: a barreira é o servidor; a organização vem da sessão gravada pela rota da equipe, nunca de cabeçalho; RLS vale igual. Risco principal: escrita por GET ou rota fora de `/api/v1/` escaparia do filtro (conferir o mapa de rotas no teste).
- Telas que este item pode mudar: moldura da gestão (faixa, só em modo suporte); `Button` (só o texto do motivo desabilitado); Configurações › Dados e segurança (aba nova; as outras abas só na barra); Plataforma › ficha da organização (botão); janela "Motivo da alteração" (nova); Minha conta (só em modo suporte: só a aba Segurança); janela de desativar Administrador (sem "Nomear a Mim Mesmo" em modo suporte).
- Ajuste da rodada 1:
  - `support/SupportModeFilter.java`, `FORBIDDEN_WRITE`: acrescentar `/api/v1/users/coordinator-appointment`; a mesma rota em `FORBIDDEN` de `frontend/src/mocks/support.ts`.
  - `features/users/DeactivateUserDialog.tsx`: `coordinator` é falso quando `session.support` existe (fica o texto `adminHelp`).
  - `identity/AccountProfile.requireAccess`: recusar também `who.support()`. É o único ponto: perfil, foto e `AccountDataExport.export` passam por ele, e são as únicas escritas de `/auth/**` que auditam na organização da sessão (`AccountAudit` só alcança organização com vínculo ativo; `EmailPreferences` já recusa a gestão). O mock dessas rotas não muda, porque a tela não as chama em modo suporte.
  - `features/account/AccountPage.tsx`: `platform` vale também com `session.support` (só a aba Segurança), e a lista de atalhos do celular não abre em modo suporte.

## 5. Tarefas

Etapa 1 — servidor

- [x] T1: acrescentar em `17-painel-da-plataforma.md` as regras D3, D4, D5 e D8, migração e seed — base de CA5 a CA10 — prova: `bash infra/scripts/numeracao.sh`
- [x] T2: entrar e sair, principal de suporte, sessão, isentos de assinatura e termos, OpenAPI — cobre CA1, CA2, CA4 — prova: IT `SupportModeIT` e `-Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T3: liberação do Coordenador (rotas, permissões, isolamento) — cobre CA7, CA8 — prova: IT `SupportAccessIT`
- [x] T4: filtro (bloqueio, motivo, ações proibidas) e auditoria — cobre CA5, CA6, CA9, CA10 — prova: IT `SupportWriteIT`, `-Dtest=AuditAreaTest` e teste unitário do filtro
- [x] T5: contrato de tratamento de dados — cobre CA11 — prova: IT da versão publicada

Etapa 2 — telas

- [x] T6: botão na ficha, faixa, somente consulta, janela de motivo, textos e MSW — cobre CA1, CA3, CA5, CA6 — prova: `npx vitest run` dos arquivos do item e `npm run test:estrutura`
- [x] T7: aba Acesso do suporte — cobre CA7, CA8 — prova: `npx vitest run src/features/data-security` e `npx vitest run src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts`
- [x] T8: `e2e/modo-suporte.spec.ts` (entrar, faixa na moldura, liberar, motivo, sair, 360 px, axe nos dois temas) — cobre CA1, CA3, CA6, CA8 — prova: `npm run e2e:full -- modo-suporte plataforma`
- [x] T9: casos visuais da aba, da faixa e da janela de motivo, e referências afetadas (abas de Dados e segurança, ficha da plataforma) — cobre CA3, CA8 — prova: `npm run test:visual:docker -- --update-snapshots --workers=2 -g "<casos>"`

Ajuste da rodada 1

- [x] T10: recusar a autonomeação (filtro, mock e botão) — cobre CA9 — prova: IT `SupportWriteIT` (403 `SUPPORT_ACTION_FORBIDDEN` e nenhum `account_link`), `-Dtest=SupportModeFilterTest` e `npx vitest run src/features/support src/features/users`
- [x] T11: recusar a conta pessoal em modo suporte e esconder na tela — cobre CA12 — prova: IT `SupportModeIT` (as quatro rotas com 403, sem linha nova na auditoria) e `npx vitest run src/features/account/AccountPage.test.tsx`

## 6. Decisões

- D1 (muda o comportamento): o suporte vê a gestão com o alcance do Coordenador, na mesma moldura. Alternativa: telas de consulta próprias no painel, que duplicariam a gestão. O portal do aluno fica fora.
- D2: o modo vale para a sessão, até "Sair" ou o fim da sessão da equipe.
- D3 (muda o comportamento): a liberação dura 24 horas fixas, uma ativa por vez, sem vínculo com chamado. O canvas tinha 2, 8 e 24 horas e o chamado; a regra diz 24 horas e os chamados não existem (RNF-57).
- D4 (muda o comportamento): mesmo com liberação, o suporte não mexe no acesso de suporte, na assinatura, no aceite dos termos, nas ações que pedem senha de novo (`CriticalAction`) nem exporta dados. São atos do Coordenador, irreversíveis ou de saída de dados; o painel tem as ações próprias (RF-PNL-04). Alternativa: liberar tudo, o que deixaria o suporte estender o próprio acesso.
- D5 (muda o comportamento): "tudo vai para a auditoria" é a entrada, a saída, cada caminho consultado uma vez por entrada e cada alteração. Alternativas: só entrada e saída (não diz o que foi visto) ou toda requisição (ruído que esconde o resto).
- D6: o motivo é pedido por requisição de escrita; ação da tela que faz duas requisições pede duas vezes. Teto aceito; se incomodar, guardar o motivo por ação.
- D7 (muda o comportamento): o trecho do suporte entra no contrato de tratamento de dados sem pedir novo aceite (o texto é rascunho até a revisão jurídica). Só se o texto atual não o tiver.
- D8 (muda o comportamento): assinatura suspensa ou cancelada e aceite pendente não impedem a consulta do suporte, que existe justamente para ajudar nesses casos; as escritas continuam sujeitas à assinatura.
- D9: item muda a moldura e o `Button`: etiquetas `sozinho` e `módulo: base`.
- D10 (muda o comportamento): o motivo dado para uma prévia (POST que só calcula: matrícula, comunicado, benefício) é reaproveitado nas prévias seguintes do mesmo endereço até sair do modo suporte. Alternativa: perguntar a cada prévia, o que abriria a janela enquanto a pessoa preenche.
- D11 (muda o comportamento): em modo suporte, a conta da equipe não altera o próprio perfil nem baixa os dados da conta (403, como fora do modo, quando ela não tem vínculo). Alternativa: aceitar e só não auditar na organização, o que criaria uma ação sem registro e botões presos à liberação da academia. Verificação, rodada 1, achado 2.
- Ajuste da D4 (verificação, rodada 1, achado 1): a autonomeação como Administrador (RN-ORG-07) entra nas recusas, porque criava um vínculo sem prazo para a conta da equipe. RN-PNL-03 atualizada.
- Rodada de correção 1: causas `especificação` (achado 1) e `produto` (achado 2).
- Suposição: onde a gestão mostra "quem fez" pelo nome da conta, o registro feito pelo suporte mostra o nome da pessoa da equipe (RNF-46); na auditoria sai "Suporte da plataforma".

## Construção

Etapa 1 (servidor) e Etapa 2 (telas) feitas.

- T1 — arquivos: `docs/especificacao/17-painel-da-plataforma.md`, `V149__support_mode.sql`, `infra/seed/46-suporte.sql` — prova: `bash infra/scripts/numeracao.sh` → sem número repetido; `SeedDataIT` verde
- T2 — arquivos: `identity/{AccountPrincipal,SessionService,AuthController,AccountProfileController}`, `support/{SupportSessions,SupportSessionController}`, `SubscriptionGuardFilter`, `PlatformTerms`, `docs/openapi.yaml` — prova: `SupportModeIT`, `OpenApiContractTest`, `ContractRoutesTest` → verdes
- T3 — arquivos: `support/{SupportAccess,SupportAccessController}` — prova: `SupportAccessIT` → verde
- T4 — arquivos: `support/SupportModeFilter`, `audit/{SupportWrite,AuditService,AuditArea}`, `SecurityConfig`, `Permissions`, `ErrorCode`, `messages.properties`, textos de erro e de auditoria em `pt-BR.json` — prova: `SupportWriteIT`, `SupportModeFilterTest`, `AuditAreaTest` → verdes
- T5 — arquivos: `V149` (contrato versão 2, `requires_acceptance = false`), `PlatformTerms` — prova: `PlatformTermsIT` (caso CA11) → verde

Testes do item: `mvnw verify -Dtest=SupportModeFilterTest,AuditAreaTest,SubscriptionGuardFilterTest,OpenApiContractTest,ContractRoutesTest -Dit.test=Support*IT,PlatformTermsIT,PlatformDocumentsIT,PlatformDocumentsUseIT,PlatformCouponsIT,SeedDataIT,OrganizationScopeCatalogIT,<ITs que herdam SignupBase> -Djacoco.skip=true` → 154 ITs e os unitários, sem falha. Front: `npm run lint`, `npm run typecheck` e `npx vitest run src/i18n src/components/errors src/test/{auditoriaAcoes,auditoriaCampos,historicoAcoes}.test.ts src/mocks/msw.test.ts` → 56 testes, sem falha.

Desvios:
- Migração `V149` (o plano citava `V133`, já usado).
- "Não pede novo aceite" (D7) precisou da coluna `platform_document.requires_acceptance`: sem ela, toda versão acima de 1 pede aceite. Os testes que supunham o contrato na versão 1 foram ajustados.
- A conferência da liberação fica em `SupportAccess.active`, que o filtro usa (o filtro não recebe o relógio).
- Textos de erro e de auditoria entraram já na Etapa 1, porque os testes do front leem os códigos e as ações do servidor.
- Coluna de auditoria `httpMethod` (e não `method`, que já é "forma de pagamento").

Observações para a verificação e para a Etapa 2:
- Pela CA5, os POST de prévia (matrícula, comunicado, benefício) também exigem liberação e, com ela, motivo, e contam como `support.changed`. A tela precisa prever isso.
- `POST /users/coordinator-appointment` não está na lista de recusas da CA9 (não pede senha de novo); com liberação, o suporte consegue chamá-lo.

Etapa 2 (telas)

- T6 — arquivos: `features/support/SupportMode.tsx`, `features/permissions/ManagementShell.tsx`, `features/platform/PlatformOrganizationPage.tsx`, `lib/api.ts`, `features/subscription/ReadOnlyContext.tsx`, `components/ui/button.tsx`, `features/auth/{RoleShell,RequireSession,SessionProvider}.tsx`, `App.tsx`, `i18n/pt-BR.json`, `mocks/{support,handlers}.ts` — prova: `npx vitest run src/features/support` e `npm run test:estrutura` → verdes
- T7 — arquivos: `features/data-security/{SupportAccessTab,DataSecurityPage}.tsx`, `AuditTab.test.tsx` (a lista de abas ganhou a nova) — prova: `npx vitest run src/features/data-security src/test/auditoriaAcoes.test.ts src/test/historicoAcoes.test.ts` → verdes
- T8 — arquivos: `e2e/modo-suporte.spec.ts` — prova: `npm run e2e:full -- modo-suporte plataforma.spec` → 3 verdes (tela dentro da moldura, 360 px e axe nos dois temas)
- T9 — arquivos: `visual/{casos,telas.visual}.ts` — prova: `npm run test:visual:docker -- --update-snapshots --workers=2 -g "<casos>"` → verdes

Testes do item (Etapa 2): `npm run lint`, `npm run typecheck`, `npm run test:estrutura` (1059 testes) e `npx vitest run` de support, data-security, platform, permissions, subscription, auth, lib, components/ui, i18n, mocks, visual e dos testes de ações de auditoria → 174 arquivos, 1617 testes, sem falha; e2e acima.

Referências visuais: novas `configuracoes-acesso-suporte`, `modo-suporte-faixa` e `modo-suporte-motivo`; regeradas `configuracoes-dados-seguranca`, `configuracoes-duas-etapas`, `configuracoes-auditoria-painel` (aba nova na barra) e `plataforma-organizacao` (botão). `plataforma-organizacao-acoes` rodou e não mudou.

Desvios (Etapa 2):
- D10: motivo reaproveitado nas prévias.
- Somente consulta: como na assinatura, fica desabilitado o `Button` que grava (`writes` ou `submit`); o que não é `Button` (ex.: interruptor) continua clicável e o servidor recusa com o aviso.
- Na aba Acesso do suporte, a equipe em modo suporte não vê "Liberar" nem "Encerrar" (o servidor recusa sempre).
- Em modo suporte o assistente de primeiro acesso não abre.
- O caso visual do motivo força a resposta `SUPPORT_REASON_REQUIRED`, por isso a faixa dele mostra "Só consulta".

### Correção da rodada 1

- T10 (achado 1, autonomeação) — arquivos: `support/SupportModeFilter.java`, `mocks/support.ts`, `features/users/DeactivateUserDialog.tsx`, `SupportModeFilterTest`, `SupportWriteIT`, `AdministratorsPage.test.tsx` — prova: `SupportWriteIT` (403 `SUPPORT_ACTION_FORBIDDEN`, só o vínculo do Coordenador), `SupportModeFilterTest`, `npx vitest run src/features/support src/features/users` → verdes
- T11 (achado 2, conta pessoal) — arquivos: `identity/AccountProfile.java`, `features/account/AccountPage.tsx`, `SupportModeIT`, `AccountPage.test.tsx` — prova: `SupportModeIT` (quatro rotas com 403, conta e auditoria sem mudança), `npx vitest run src/features/account/AccountPage.test.tsx` → verdes

Testes do item (correção): `mvnw verify -Dtest=SupportModeFilterTest -Dit.test=SupportWriteIT,SupportModeIT,AccountProfileIT -Djacoco.skip=true` → 2 unitários e 17 ITs, sem falha; `npx vitest run src/features/support src/features/users src/features/account/AccountPage.test.tsx` → 155 testes, sem falha; `npm run lint` e `npm run typecheck` → sem erro. Arquivos contáveis alterados na correção: 10.

## Verificação

### Rodada 1 — CORRIGIR_ESPEC — 28/12/2026, estado b99489e9527a1986c435fef993cebe8e61cdaa8c

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `SupportModeIT` (entrar, sair, recusas) e `modo-suporte.spec.ts`; equipe desativada: `PlatformStaff` só devolve membro ativo |
| CA2 | PASSOU | `SupportModeIT.isolation` |
| CA3 | PASSOU | `SupportMode.test`, e2e e visual `modo-suporte-faixa` |
| CA4 | PASSOU | `SupportModeIT.readsAnySituation` |
| CA5 | PASSOU | `SupportWriteIT.noGrantNoWrite`; `SupportMode.test` |
| CA6 | PASSOU | `SupportWriteIT.reasonAndAudit`, `SupportModeFilterTest`, `SupportMode.test`, e2e |
| CA7 | PASSOU | `SupportAccessIT` (409, 403 por perfil, 404 entre organizações); `SupportAccessTab.test` |
| CA8 | PASSOU | `SupportAccessIT`, `SupportAccessTab.test` (estados, axe nos dois temas), e2e a 360 px, visual `configuracoes-acesso-suporte` |
| CA9 | PASSOU | `SupportWriteIT.forbidden` e `SupportModeFilterTest`, para a lista escrita (achado 1: a lista está incompleta) |
| CA10 | NÃO PASSOU | rotas da organização passam (`SupportWriteIT`, `SupportModeIT`); escritas em `/api/v1/auth/profile` em modo suporte vão para a auditoria da organização com ator de conta (achado 2, por leitura do código) |
| CA11 | PASSOU | `PlatformTermsIT` |

Comandos:
- `mvnw test` → 382 testes, sem falha
- `mvnw verify -Dtest=NaoExiste ... -Djacoco.skip=true -Dit.test=<Support*IT, documentos, cupons, seed, signup, OrganizationScopeCatalogIT>` → 154 ITs, sem falha
- `npm run lint`, `typecheck`, `build` → sem erro; `test:estrutura` → 1059 testes, sem falha
- `npx vitest run` de support, data-security, platform, permissions, subscription, auth, i18n, mocks, lib, components/{ui,errors} e testes de auditoria → 177 arquivos, 1318 testes, sem falha. No lugar de `vitest related`, porque com `mocks/support.ts` na lista ele puxa a suíte quase inteira (essa tentativa foi encerrada por mim, sem resultado)
- `npm run e2e:full -- modo-suporte plataforma.spec` → 3 verdes
- `npm run test:visual:docker -- -g "acesso-suporte|modo-suporte|dados-seguranca|auditoria-painel|duas-etapas|plataforma-organizacao" --workers=2` (sem atualizar) → 48 casos passaram, nenhuma referência divergente

Achados:
1. obrigatório, especificação (CA9, D4 e RN-PNL-03 em `17-painel-da-plataforma.md`), com código em `support/SupportModeFilter.java` (`FORBIDDEN_WRITE`) — esperado: o suporte nunca ganha vínculo com a organização (RN-PNL-10; plano: "Nenhum `account_link` é criado"; R7). Observado: `POST /api/v1/users/coordinator-appointment` não é recusado e `StaffUsers.appointCoordinator` insere um `account_link` `ADMINISTRATOR` ativo para `who.accountId()`, que em modo suporte é a conta da equipe. Com uma liberação de 24 h e um motivo, o suporte fica Administrador da academia sem prazo, e na requisição seguinte `SessionService.authenticate` passa a usar esse vínculo. Evidência: leitura das duas classes e a lista exata de recusas em `SupportModeFilterTest`, verde sem essa rota. Corrigir: incluir a ação nas recusas da CA9, da D4 e da RN-PNL-03; recusar no servidor e no mock `mocks/support.ts`; esconder em modo suporte o botão de se nomear; acrescentar o caso em `SupportWriteIT` e `SupportModeFilterTest`.
2. obrigatório, código, `identity/AccountProfile.java` (`requireAccess`, `record`) e `identity/AccountDataExport.java` (`export`) — esperado: nada da conta pessoal da equipe entra na auditoria da organização, e o que o suporte faz ali sai como "Suporte da plataforma". Observado: o principal de suporte tem papel `COORDINATOR` e organização, então passa em `requireAccess` (antes do item dava 403, sem vínculo). `/api/v1/auth/**` fica fora do `SupportModeFilter`; `PUT /auth/profile` (e a foto) abre o escopo da academia e grava `account.profile_updated` com ator `ACCOUNT`/`COORDINATOR` e o nome antigo e o novo da pessoa da equipe; `GET /auth/data-export` grava `account.data_downloaded` do mesmo jeito. Evidência: leitura do código. Corrigir: com `who.support()`, a ação da própria conta não grava na auditoria da organização (ou é recusada), com teste em `SupportWriteIT` ou `SupportModeIT`.

Sugestões:
- Página Conta em modo suporte: os botões ficam desabilitados com o motivo do suporte, embora o servidor aceite `/auth/**`, e as preferências de notificação dão 403.
- CA1: falta teste do `POST /platform/support` por membro desativado.

Instáveis: nenhum.

### Rodada 2 — OK — 28/12/2026, estado a787b606849691cb98e04f1bebabd8cfe3836877

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `SupportModeIT` e e2e `modo-suporte` |
| CA2 | PASSOU | `SupportModeIT` |
| CA3 | PASSOU | `SupportMode.test`, e2e e visual `modo-suporte-faixa` |
| CA4 | PASSOU | `SupportModeIT.readsAnySituation` |
| CA5 | PASSOU | `SupportWriteIT`, `SupportMode.test` |
| CA6 | PASSOU | `SupportWriteIT`, `SupportModeFilterTest`, `SupportMode.test`, e2e |
| CA7 | PASSOU | mantido da rodada 1; `SupportAccessIT` e `SupportAccessTab.test` rodados de novo |
| CA8 | PASSOU | mantido da rodada 1; mesmos testes, e2e e visual `configuracoes-acesso-suporte` rodados de novo |
| CA9 | PASSOU | achado 1 corrigido: `SupportWriteIT` (403 na autonomeação, só o vínculo do Coordenador), `SupportModeFilterTest`, `AdministratorsPage.test` (sem o botão). Convite para conta da equipe já é recusado em `InviteService.linkFor` (RN-PNL-10) |
| CA10 | PASSOU | achado 2 corrigido: `SupportModeIT.ownAccountIsRefused` (auditoria da academia sem linha nova) e `SupportWriteIT` |
| CA11 | PASSOU | `PlatformTermsIT` |
| CA12 | PASSOU | `SupportModeIT.ownAccountIsRefused` (quatro rotas com 403, conta e auditoria iguais) e `AccountPage.test` (computador e celular) |

Comandos:
- `mvnw test` → 382 testes, sem falha
- `mvnw verify -Dtest=NaoExiste ... -Djacoco.skip=true -Dit.test=Support*IT,PlatformTermsIT,PlatformDocumentsIT,PlatformDocumentsUseIT,PlatformCouponsIT,SeedDataIT,OrganizationScopeCatalogIT,AccountProfileIT,AccountDataExportIT,CouponCheckIT,Onboarding*IT,Signup*IT` → 169 ITs, sem falha
- `npm run lint`, `typecheck`, `build` → sem erro; `test:estrutura` → 1059 testes, sem falha; `numeracao.sh` → sem repetição
- `npx vitest run` de support, data-security, platform, permissions, subscription, auth, account, users, i18n, mocks, lib, components/{ui,errors} e testes de auditoria e histórico → 1544 de 1545; a falha é o teste instável abaixo (no lugar de `vitest related`, pelo motivo da rodada 1)
- `npm run e2e:full -- modo-suporte plataforma.spec` → 3 verdes
- `npm run test:visual:docker -- -g "acesso-suporte|modo-suporte|dados-seguranca|auditoria-painel|duas-etapas|plataforma-organizacao|conta |conta-celular|conta-seguranca|conta-perfil|administradores-desativar" --workers=2` (sem atualizar) → 68 casos passaram, nenhuma referência divergente

Achados: nenhum obrigatório.

Sugestões:
- Minha conta em modo suporte (aba Segurança): os botões que gravam ficam desabilitados com o motivo do suporte quando não há liberação, embora o servidor aceite essas rotas de `/auth/**`.
- CA1: falta teste do `POST /platform/support` por membro desativado (mantida da rodada 1).

Instáveis: `src/lib/api.test.ts` "passou do tempo máximo vira TIMEOUT" (recebeu `NETWORK`): 1 falha na execução conjunta, 0 falhas em 3 execuções do arquivo sozinho. O caminho do teste (GET) não muda com o item.

## Entrega

Modo suporte: a equipe da plataforma (Dono e Suporte ativos) entra numa organização pela ficha do painel e vê a gestão com o alcance do Coordenador, só para consulta, na faixa "Modo suporte". O Coordenador libera alterações por 24 horas na aba Configurações › Dados e segurança › Acesso do suporte; cada alteração pede motivo. Entrar, sair, cada consulta, cada alteração e liberar/encerrar vão para a auditoria da organização com o autor "Suporte da plataforma". O contrato de tratamento de dados ganhou o trecho do suporte (versão 2, sem novo aceite).

Verificação: rodada 2 OK no estado a787b606849691cb98e04f1bebabd8cfe3836877. A base (`origin/dev`, 60c741f6) não avançou desde a construção, então a regressão da verificação vale e não foi repetida.

Decisões (detalhe na seção 6): D3 (liberação de 24 horas fixas, sem chamado), D4 (ações de autoridade do Coordenador recusadas ao suporte mesmo com liberação, incluindo a autonomeação como Administrador), D5 (o que vai para a auditoria), D8 (suspensão e aceite pendente não impedem a consulta), D10 (motivo reaproveitado nas prévias do mesmo endereço), D11 (conta pessoal da equipe recusada em modo suporte).

Limitações: o motivo é pedido por requisição de escrita (D6); a liberação não é ligada a chamado (#134, #144).

Instável: `src/lib/api.test.ts` "passou do tempo máximo vira TIMEOUT" falhou 1 vez (recebeu `NETWORK`) na execução conjunta da verificação e passou em 3 de 3 execuções isoladas. O caminho do teste (GET) não muda com o item. Sem issue de instabilidade aberta (#724 está fechada); registrado aqui e no PR.
