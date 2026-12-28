# 133 — Modo suporte: consulta, liberação pelo Coordenador e auditoria

Origem: issue #133 (RN-PNL-01, RN-PNL-02, RN-PNL-03, RN-LGP-10; `docs/especificacao/17-painel-da-plataforma.md`; RF-PNL-04 "entrar em modo suporte"; canvas `SuporteAcesso.dc.html` e `PainelModoSuporte.dc.html`, só histórico). Branch: `item/133-modo-suporte`.
Tempos: especificar 8 · construir 52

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
- CA9 (R7): em modo suporte, com liberação e motivo, dão 403: liberar ou encerrar acesso de suporte, rotas da assinatura, aceite dos termos da plataforma, as ações de `CriticalAction` e as exportações de dados.
- CA10 (R8): entrar grava `support.entered`; sair, `support.left`; a primeira leitura de cada caminho em cada entrada grava `support.viewed`; cada escrita aceita grava `support.changed` com método, caminho e motivo; liberar e encerrar gravam `support.access_granted` e `support.access_ended`. Todos na organização, na área Acesso, sem corpo de requisição nem dado de aluno. Os registros que o próprio módulo grava durante a escrita saem com ator de suporte e, se não tiverem motivo próprio, com o motivo informado. Escrita recusada não grava.
- CA11 (R9): a versão atual do contrato de tratamento de dados cita o acesso de suporte (consulta, liberação de 24 h, motivo e auditoria).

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
- Telas que este item pode mudar: moldura da gestão (faixa, só em modo suporte); `Button` (só o texto do motivo desabilitado); Configurações › Dados e segurança (aba nova; as outras abas só na barra); Plataforma › ficha da organização (botão); janela "Motivo da alteração" (nova).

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
