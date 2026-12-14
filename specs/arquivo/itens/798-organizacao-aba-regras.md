# 798 — RF-ORG-01 · Organização › aba Regras agrupada por tema

Origem: issue #798 (decisão do dono de 28/11/2026; decisão 44 de `docs/auditoria/decisoes-canvas.md`; RF-ORG-01 em `docs/especificacao/01-organizacao-e-isolamento.md`). Branch: `item/798-organizacao-aba-regras`.

Tempos: especificar 2 · construir 15 (1 correção) · verificar 26 (regressão 22; 2 rodadas) · entregar 3 (2 rodadas)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Para o Coordenador (edita) e o Administrador (só vê): as regras da organização saem da aba Geral e vão para uma aba nova, **Regras**, agrupadas por assunto, com chave e valor juntos: **Cobrança** (prazo para bloquear por atraso), **Alunos** (acesso de ex-aluno ao histórico e treinar em outra unidade) e **Aulas experimentais** (guarda de experimentais sem matrícula). A Geral fica só com dados da organização (nome, titular, logo, site e redes, coordenação).

Fora do escopo: nova regra, mudança de faixa ou de padrão, rota, contrato e migração (nenhum muda); "Permissões" e Duas etapas (ficam onde estão); a chave "Avisar o aluno ao registrar graduação" (D1).

## 2. Requisitos

- R1: `/configuracoes/organizacao` passa a ter seis abas, nesta ordem: Geral, Regras, Modalidades, Faixas etárias, Termos e Textos, com `?aba=regras` para a nova (RF-ORG-01; D2).
- R2: a aba Regras mostra três grupos, cada um com título: Cobrança (prazo para bloquear por atraso, 15 a 90 dias), Alunos (acesso de ex-aluno ao histórico, 1 a 60 meses; treinar em outra unidade: sim, não ou depende do plano) e Aulas experimentais (guarda de experimentais sem matrícula, 1 a 60 meses), com as mesmas faixas, dicas e mensagens de hoje (RN-ORG-13).
- R3: a aba Geral deixa de mostrar o cartão "Regras da organização"; mantém nome, titular, logo, site e redes, coordenação com "Transferir coordenação" e "Última alteração" (RF-ORG-01, RF-ORG-08).
- R4: as regras têm formulário próprio, com Salvar e Descartar: salvar grava só as regras, com a mesma rota (`PATCH /organization` com `If-Match`), sem alterar nome, titular, logo nem links; a Geral grava sem alterar as regras (D3).
- R5: conflito de edição (409) e erro de campo (`rules.<campo>`) continuam funcionando na aba Regras, com a janela de conflito listando as regras que diferem (RNF-15).
- R6: o Administrador vê a aba em leitura (campos desabilitados, aviso de leitura, sem Salvar); o servidor continua sendo a barreira (RF-ORG-01).
- R7: o "Alterar em Organização" das abas Cobrança e Divulgação da unidade leva à aba Regras (RF-ORG-04).
- R8: a tela segue o padrão de rotas e telas (RNF-56), tem os quatro estados, funciona a partir de 360 px, passa no axe nos dois temas, textos em pt-BR e casos do teste visual (RNF-57, RNF-60).

## 3. Critérios de aceite

- CA1 (R1): dado um Coordenador em Organização, quando abre `?aba=regras`, então vê a aba Regras selecionada, a segunda da linha de abas; `?aba=` inválido continua abrindo a Geral.
- CA2 (R2): dado a aba Regras, então há três títulos (Cobrança, Alunos, Aulas experimentais) e cada regra aparece sob o seu: o prazo sob Cobrança; ex-aluno e "Treinar em outra unidade" sob Alunos; experimentais sob Aulas experimentais, com os valores da organização.
- CA3 (R2): dado um valor fora da faixa ou vazio, quando digita, então a mensagem "use um valor de X a Y" aparece no campo e Salvar fica desabilitado.
- CA4 (R3): dado a aba Geral, então não há "Regras da organização" nem campos de prazo, ex-aluno, experimentais ou treino em outra unidade, e salvar nome ou titular leva `rules` com os valores atuais da organização.
- CA5 (R4): dado a aba Regras, quando muda uma regra e salva, então o PATCH leva nome, titular e links iguais aos atuais e `rules` com os novos valores, o aviso de sucesso aparece e a tela mostra os valores novos; Descartar volta aos valores gravados.
- CA6 (R4): dado edição não salva na Geral, quando troca para Regras e volta, então a edição é descartada, como nas demais abas (a aba anterior desmonta).
- CA7 (R5): dado que outra pessoa salvou antes, quando salva na aba Regras, então abre a janela de conflito com as regras que diferem; "Sobrescrever" salva com a versão atual; dado 400 com `rules.trialRetentionMonths`, então o erro aparece no campo.
- CA8 (R6): dado um Administrador, quando abre a aba Regras, então todos os campos estão desabilitados, há o aviso de leitura e não há Salvar nem Descartar; dado um Professor ou perfil do portal, a área é recusada como hoje.
- CA9 (R7): dado um Coordenador na aba Cobrança ou Divulgação da unidade, quando clica em "Alterar em Organização", então vai a `/configuracoes/organizacao?aba=regras`; em Dados e Lembretes o link não muda.
- CA10 (R8): dado a aba Regras a 360 px e nos dois temas, então não há rolagem horizontal da página nem violação do axe; carregando, erro e sem permissão aparecem abaixo das abas; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` passam e há e2e da aba dentro da moldura (abrir, editar, salvar, recarregar).
- CA11 (R8): dado os casos visuais das telas mexidas, então `configuracoes-organizacao` (Geral, sem regras) e o novo `configuracoes-organizacao-regras` têm referência regerada nos dois temas e em 1440 e 390 px, e a conferência sem `--update-snapshots` das telas do item passa.

## 4. Plano técnico

- Dados, API, contrato e MSW: não mudam. `rules` já é opcional no PATCH; `OrganizationUpdate`, `useOrganization.save` e o `GET` servem como estão. Como nome e titular são obrigatórios e links omitidos limpam, a aba Regras monta o corpo a partir do `view` atual.
- Interface (caminhos a partir de `frontend/src/`):
  - `features/organization/OrganizationSettingsPage.tsx`: `TABS` ganha `"regras"` na 2ª posição, com `content.regras = <RulesTab canEdit=... />`. `OrganizationForm` perde o estado `rules`, `ruleErrors`, `RulesCard`, a parte de regras de `dirty`, `blocked`, `discard`, `reload` e `differences`, e envia `rules: view.rules` no `save`; a grade de duas colunas fica só com `BrandCard` (ou vira uma coluna, conforme a vitrine). `GeneralTab` extrai o que for comum (estados, "Última alteração", aviso de leitura) para não duplicar na nova aba.
  - `features/organization/RulesTab.tsx` (a criar): usa `useOrganization`, os mesmos estados (`LoadingState`, `ForbiddenState`, `ErrorState`), `LastChange`, `Banner` de leitura e um formulário com `RulesCard`, Salvar e Descartar, `useEditConflict` e `EditConflictDialog` (diferenças só das regras), erro de campo `rules.*` e aviso de sucesso, seguindo o `OrganizationForm`. O corpo do `save` é `{ name, holderName, holderDocument, website, instagram, facebook, youtube }` do `view` mais `rules: toRules(draft)`.
  - `features/organization/RulesCard.tsx`: deixa de ser um cartão só e passa a três cartões `Card` (Cobrança, Alunos, Aulas experimentais) com as mesmas `NumberRule` e `RadioCard`; o nome do arquivo e as props (`draft`, `onChange`, `canEdit`, `errors`) ficam. Os títulos dos grupos usam `Card`/`Section` do padrão, sem classe de cor ou espaçamento solto (`baseComponentClasses.test.ts`).
  - `features/units/OrganizationRulesCard.tsx`: em `ORG_TAB`, `payments` e `links` passam de `"geral"` para `"regras"`; o comentário que cita a #798 sai.
  - `i18n/pt-BR.json`: em `organization.tabs`, criar `regras: "Regras"`; em `organization.rules`, criar `groups.billing` ("Cobrança"), `groups.students` ("Alunos") e `groups.trial` ("Aulas experimentais"); o `organization.rules.title` ("Regras da organização") só continua se algo ainda o usa (conferir antes de tirar).
  - `mocks/` e `routes.ts`: não mudam (a aba é parâmetro, não rota).
  - Escrever "issue 798" e não `#798` em comentários do front (um `#798` casa com a regra de cor hexadecimal dos testes `tokens` e `telasCanvas*`).
- Segurança: não muda. Mesma permissão de rota (`ORGANIZATION_SETTINGS`) e mesma rota de escrita, só do Coordenador; leitura do Administrador e isolamento entre organizações são do servidor e já têm testes. Sem rota nova, sem teste de isolamento novo. Auditoria do PATCH (antes e depois das regras) não muda.
- Testes a alterar ou criar: `OrganizationSettingsPage.test.tsx` (Geral sem regras, abas, `rules` preservadas no PATCH da Geral, o que hoje testa regras sai para o novo arquivo), `RulesTab.test.tsx` (a criar: CA1 a CA8, 360 px e axe nos dois temas), `RulesCard.test.tsx` (três grupos), `features/units/OrganizationRulesCard.test.tsx` e `UnitSettingsPage.test.tsx` (destino do link), `frontend/e2e/organizacao.spec.ts` (aba Regras), `frontend/visual/casos.ts` (caso novo, e o `configuracoes-organizacao` com `?aba=geral` explícito se preciso), `frontend/visual/casos.test.ts` se contar casos.
- Referências visuais afetadas: `configuracoes-organizacao`, `configuracoes-organizacao-contraste` e `configuracoes-transferir-coordenacao` (a Geral perde o cartão de regras), mais a nova `configuracoes-organizacao-regras`; a linha de abas ganha uma aba, então as demais abas de Organização (modalidades, faixas, termos, textos e seus casos de janela) também mudam e são regeradas; as telas da unidade não mudam (o destino do link não aparece). Só as da Organização, 1440 e 390, claro e escuro.
- Reuso: `Card`, `NumberField`, `RadioCard`, `rulesDraft.ts` (`RANGES`, `toDraft`, `toRules`, `invalidRules`, `sameRules`), `useEditConflict`, `EditConflictDialog`, `LastChange`, `Banner`, `Tabs`/`useTabParam`.
- Riscos: duas abas gravando na mesma rota; cada uma lê a visão ao montar e o 409 cobre o caso raro de versão velha; testes que hoje salvam regras pela Geral migram para a aba nova; o PATCH da Geral leva `rules: view.rules` (igual ao comportamento anterior).

## Telas que este item pode mudar

Configurações › Organização: abas Geral e Regras (conteúdo), e a linha de abas das cinco abas, incluindo Modalidades, Faixas etárias, Termos e Textos e as janelas que abrem nelas (graduação, desativar modalidade, pedido de modalidade, nova faixa, transferir coordenação). Nenhuma outra tela: a unidade só muda o destino do link "Alterar em Organização".

## 5. Tarefas

- [x] T1: `RulesCard` em três grupos, `RulesTab` (formulário próprio, conflito, leitura, estados), textos pt-BR e testes — cobre CA2, CA3, CA5, CA7, CA8, CA10 — prova: em `frontend/`, `npx vitest run src/features/organization/RulesTab.test.tsx src/features/organization/RulesCard.test.tsx`
- [x] T2: `OrganizationSettingsPage` com a aba `regras` na 2ª posição e a Geral sem regras (preservando `rules` no PATCH), e o destino do link em `OrganizationRulesCard` — cobre CA1, CA4, CA6, CA9 — prova: em `frontend/`, `npx vitest run src/features/organization src/features/units/OrganizationRulesCard.test.tsx src/features/units/UnitSettingsPage.test.tsx src/test/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/components/tokens.test.ts src/test/baseComponentClasses.test.ts`
- [x] T3: e2e da aba Regras na moldura (abrir `?aba=regras`, editar, salvar, recarregar; Administrador em leitura) — cobre CA10 — prova: em `frontend/`, `npm run e2e -- organizacao`
- [x] T4: caso visual `configuracoes-organizacao-regras` e regerar só as referências de Organização (1440 e 390, claro e escuro), listando cada uma — cobre CA11 — prova: em `frontend/`, `npx vitest run visual/casos.test.ts` e `npm run test:visual:docker -- --update-snapshots -g "configuracoes-(organizacao|modalidade|faixa|termos|textos|transferir)" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): a chave "Avisar o aluno ao registrar graduação" (RN-GRA-10) **não entra** na aba agora. A issue e o RF-ORG-01 a listam em Alunos, mas ela não tem campo no servidor, no contrato nem no MSW, e o registro de graduação é da #106 (Sprint 12); pela RNF-57, o que não funciona não aparece. Ela entra na aba Regras, grupo Alunos, quando a #106 criar o dado. Recomendada porque a alternativa (chave visível sem efeito, ou campo novo no servidor sem quem o leia) contraria a RNF-57 e o escopo "nenhuma regra muda". Se o dono quiser a chave já, é item de dado + tela, não só de tela.
- D2: id da aba `regras` (português, como `faixas-etarias`), na 2ª posição, depois da Geral, como na RF-ORG-01.
- D3: formulário próprio por aba, e não um formulário único acima das abas. Motivo: a Geral e as Regras têm botão Salvar próprio, cada aba é independente como as demais (Modalidades, Faixas…) e trocar de aba desmonta a anterior. O PATCH continua único: cada aba envia o que não edita igual ao `view` atual. Alternativa: elevar o estado e um só Salvar para as duas abas, descartada por manter edição pendente invisível em outra aba.
- D4: a comparação com o canvas não se faz (saiu com a decisão 39); vale a vitrine e `docs/design/README.md`.
- D5: sem migração de dados: as regras e os padrões (30, 12, 6, "Depende do plano") não mudam.

## Construção

- T1 — arquivos: `features/organization/RulesCard.tsx` (três cartões: Cobrança, Alunos, Aulas experimentais), `RulesTab.tsx` (novo; formulário próprio, conflito só das regras, erro `rules.*`, leitura), `OrganizationPane.tsx` (novo; estados, "Última alteração" e aviso de leitura comuns à Geral e às Regras), `i18n/pt-BR.json` (`organization.tabs.regras`, `organization.rules.groups.*`; `organization.rules.title` saiu, sem outro uso), `RulesTab.test.tsx` (novo), `RulesCard.test.tsx` — prova: `npx vitest run src/features/organization` → passou
- T2 — arquivos: `OrganizationSettingsPage.tsx` (aba `regras` em 2º; Geral sem regras e com `rules: view.rules` no PATCH), `OrganizationSettingsPage.test.tsx` (testes de regras migraram para `RulesTab.test.tsx`; novo teste da Geral sem regras e com `rules` atuais), `features/units/OrganizationRulesCard.tsx` (`payments` e `links` → `regras`), `OrganizationRulesCard.test.tsx`, `UnitSettingsPage.test.tsx` — prova: `npx vitest run src/features/organization src/features/units/OrganizationRulesCard.test.tsx src/features/units/UnitSettingsPage.test.tsx src/test/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts src/components/tokens.test.ts src/test/baseComponentClasses.test.ts visual/casos.test.ts` → 13 arquivos, 447 testes passaram
- T3 — arquivos: `e2e/organizacao.spec.ts` (abas com Regras; teste novo da aba Regras na moldura: abrir por `?aba=regras`, editar, salvar, sair e voltar à tela, 360 px, Administrador em leitura) — prova: `npm run e2e -- organizacao` → 7 passaram. O teste volta à tela saindo e entrando (não recarrega a página), porque o servidor simulado do e2e vive na memória da página.
- T4 — arquivos: `visual/casos.ts` (caso `configuracoes-organizacao-regras`) — prova: `npx vitest run visual/casos.test.ts` → passou; `npm run test:visual:docker -- --update-snapshots -g "configuracoes-(organizacao|modalidade|faixa|termos|textos|transferir)" --workers=2` → 60 casos regerados, 60 passaram

Testes do item: `npm run lint` e `npm run typecheck` → limpos; vitest acima e e2e acima → verdes. Regressão não rodou aqui (é da verificação).
Conferência visual contra as referências, sem `--update-snapshots`: não rodou aqui (é da verificação).

Desvios: (1) o tipo `Api` e o carregamento da visão foram para `OrganizationPane.tsx` (arquivo novo), para a Geral e as Regras não repetirem estados, "Última alteração" e aviso de leitura; o plano só falava em extrair de `GeneralTab`. (2) O 400 da mensagem de faixa manteve o texto de hoje ("Use um número inteiro de X a Y."), como diz a R2 ("mesmas mensagens"); o CA3 cita "use um valor de X a Y" só como exemplo. (3) O prettier do projeto não está configurado; arquivos mexidos foram formatados com largura 180 (a que o repositório já usa) e os arquivos não tocados foram mantidos como estavam.

Referências visuais (frontend/visual/referencias, 1440 e 390, claro e escuro):
- novas: `configuracoes-organizacao-regras` (4 imagens)
- regeradas (mudaram): `configuracoes-organizacao` (4); `configuracoes-termos` (4); `configuracoes-textos` (4); `configuracoes-faixas-etarias` (4); `configuracoes-faixas-aviso` (4); `configuracoes-faixa-nova` (4); `configuracoes-modalidades` (4); `configuracoes-modalidades-administrador` (4); `configuracoes-modalidade-desativar` (4); `configuracoes-modalidades-pedido` (4); `configuracoes-modalidades-graduacao` (1440 claro e escuro); `configuracoes-modalidades-graduacao-desligada` (4); `configuracoes-modalidades-graduacao-nivel` (1440 claro e escuro); `configuracoes-transferir-coordenacao` (1440 claro e escuro). Motivo: a linha de abas ganhou "Regras" e a Geral perdeu o cartão de regras.
- sem mudança de pixel (arquivo não alterado): `configuracoes-modalidades-graduacao` e `-nivel` em 390, `configuracoes-transferir-coordenacao` em 390 (janela cobre a linha de abas).
- `configuracoes-organizacao-contraste` não existe como caso nesta base; nada a regerar.
Não é do item: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-07, estado d0b3130da0b8c597cbce1ae18a06d7fda0d25292

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA5, CA7, CA8 | PASSOU | `RulesTab.test.tsx` e `RulesCard.test.tsx` dentro de `npm test` (303 arquivos, 3601 testes verdes); leitura do `RulesTab.tsx` confere PATCH com nome/titular/links atuais e `rules` novas, conflito só das regras, erro `rules.*` |
| CA4, CA6, CA9 | PASSOU | `OrganizationSettingsPage.test.tsx` (Geral sem regras, `rules: view.rules` no PATCH), `OrganizationRulesCard.test.tsx`, `UnitSettingsPage.test.tsx` verdes; abas desmontam ao trocar (`Tabs`) |
| CA10 | PASSOU | `shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`, `tokens` verdes em `npm test`; `npm run e2e -- organizacao` 7 passaram, incluindo aba Regras na moldura a 360 px e Administrador em leitura |
| CA11 | PASSOU | `npm run test:visual:docker -- -g "configuracoes-(organizacao\|modalidade\|faixa\|termos\|textos\|transferir)" --workers=2` sem `--update-snapshots`: 60 passaram; só referências `configuracoes-*` mudaram |

Comandos: `npm run lint` limpo; `npm run typecheck` limpo; `npm run build` ok; `npm test` 303 arquivos / 3601 testes verdes; e2e organizacao 7 verdes; visual 60 verdes.
Instáveis: nenhum.
Achados:
- sugestão, especificação, linha 3 do arquivo do item — o branch citado em "Origem" (`item/798-organizacao-aba-regras`) difere do branch atual (`item/798-regras-por-tema`); ajustar o nome na entrega.

## Entrega

O que muda: a aba Organização ganha "Regras" em 2º lugar. A aba traz o `RulesCard` em três grupos (Cobrança, Alunos, Aulas experimentais), formulário próprio com Salvar e Descartar, conflito de edição só das regras, erro de campo `rules.*` e leitura para o Administrador. A aba Geral perde as regras e envia `rules: view.rules` no PATCH. Estados, "Última alteração" e aviso de leitura ficam em `OrganizationPane.tsx`, comuns às duas abas.

Verificação: rodada 2 OK (estado 73def59752bf7f884e182fd609301f3c5ebc8317). A rodada 1 (d0b3130d) já tinha passado; a 2 confirma a correção do `modalidades-aviso`, que reprovou no CI do commit `9aacfbfb` (`visual (2/2)`, 1440 claro e escuro). `lint`, `typecheck`, `build` verdes; `npm test` 3600 de 3601 (a falha é instável e fora do item, abaixo); visual `configuracoes-*` e `modalidades-aviso` (64) passou sem `--update-snapshots`.

Regressão local: `npm test` da rodada 2, com 1 falha instável: `AccountPage.test.tsx > sessões (CA6, CA13) > carregando, erro com Tentar de novo e sessão expirada` ("Found multiple elements with the text: Carregando..."). Passou isolado (3 de 3). O item não toca `features/account`. Registrada como comentário na issue #851, aberta e do mesmo assunto (a #724 está fechada). A base `dev` estava em 31cc1b4a, igual à branch, então não houve merge com a base e a regressão não foi rodada de novo nesta entrega.

Decisões: formulário próprio por aba, e não um formulário único acima das abas (D3 desta especificação).

Branch: a branch real é `item/798-regras-por-tema`. O número e o formato batem com o `AGENTS.md`; a linha 3 cita o slug `organizacao-aba-regras`, e o nome não foi alterado aqui porque a entrega só mexe em "Entrega" e no campo `entregar`.

Referências visuais regeradas: `configuracoes-*` (construção, por causa da linha de abas) e `modalidades-aviso` 1440 claro e escuro (correção da entrega). Lista em "Construção" e "Construção — correção da entrega".

Limitações: nenhuma conhecida.

## Construção — correção da entrega

### Correção da entrega
- Causa (categoria `produto`): o CI (job `visual (2/2)`) reprovou `modalidades-aviso` 1440 claro e escuro (1943 e 1968 px). O caso abre `?aba=modalidades` em Organização, então a linha de abas ganhou "Regras", mas o nome não casou com o `-g` da construção (`configuracoes-(organizacao|...)`) e ficou fora da regeração. Escopo coberto pela exceção 2 do "Escopo das telas" (tela de Organização listada em "Telas que este item pode mudar"). — arquivos: `frontend/visual/referencias/modalidades-aviso-1440-claro.png`, `modalidades-aviso-1440-escuro.png` — prova: `npm run test:visual:docker -- --update-snapshots -g "modalidades-aviso" --workers=2` → 4 passaram; as de 390 não mudaram de pixel.
Referências visuais: `modalidades-aviso` 1440 claro e escuro (a linha de abas ganhou "Regras").
Tempos: construir +4 (rodada de correção 1)

### Rodada 2 — OK — 2026-12-07, estado 73def59752bf7f884e182fd609301f3c5ebc8317

Achado da rodada anterior: sem obrigatório; a sugestão do slug do branch segue só como sugestão. Mudança desde a rodada 1 (`git diff d0b3130d… 73def597…`): só `modalidades-aviso-1440-claro.png` e `-escuro.png`, mais o arquivo do item e `specs/backlog.md`; nenhum código mudou.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA10 | PASSOU (mantido da rodada 1) | código e testes inalterados; `npm test` de novo: 3600 de 3601 verdes, a única falha é instável e fora do item (abaixo) |
| CA11 | PASSOU | `npm run test:visual:docker -- -g "configuracoes-(organizacao\|modalidade\|faixa\|termos\|textos\|transferir)\|modalidades-aviso" --workers=2` sem `--update-snapshots`: 64 passaram, incluindo `modalidades-aviso` 1440 e 390 nos dois temas (a falha do CI da rodada de correção) |

Comandos: `npm run lint`, `typecheck`, `build` limpos; `npm test` 302 de 303 arquivos (1 falha instável); visual acima 64 verdes. E2e `organizacao` não rodou de novo: nenhum código nem spec mudou desde a rodada 1 (7 verdes lá).
Instáveis: `AccountPage.test.tsx > sessões (CA6, CA13) > carregando, erro com Tentar de novo e sessão expirada` ("Found multiple elements with the text: Carregando...") falhou 1 vez na suíte inteira e passou 3 de 3 execuções isoladas do arquivo (`--maxWorkers=2`); o item não toca `features/account`. Para o `maestro` registrar na issue de instabilidade (#724) ou abrir issue `técnica`.
Achados: nenhum obrigatório.
