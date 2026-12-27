# 906 — Portal: aceite de vários termos com uma caixa por termo e Aceitar todos

Origem: issue #906 (item P19; módulo: portal), RN-POR-03 (`docs/especificacao/14-portal-do-aluno.md`), RN-MAT-11, RN-MAT-12 e RN-MAT-14 (`09-matricula.md`), decisão 59 de `docs/auditoria/decisoes-canvas.md`, regras R1 a R15 de `docs/design/README.md`. Branch: `item/906-portal-aceite-varios-termos`.

Tempos: especificar 2 · construir 6 · verificar 13 (regressão 10, 1 rodada) · entregar 3

## 1. Objetivo

Quem tem mais de um termo para aceitar no portal (um de matrícula por aluno e o de uso de imagem) passa a ver todos na mesma tela, cada um na própria caixa com o texto em rolagem, com o botão "Aceitar Todos" e um envio só.

Fora do escopo: servidor, contrato, banco e MSW (a rota de aceite por aluno já grava versão, data e IP); gestão dos termos; revogação do uso de imagem em Meus dados.

## 2. Requisitos

- R1: `/portal/termo` mostra ao mesmo tempo todos os termos pendentes: para cada aluno, o termo de matrícula e o de uso de imagem, cada um com título, texto em área rolável própria e caixa de marcar própria. (D1)
- R2: Com mais de uma caixa na tela há o botão "Aceitar Todos", que marca todas, inclusive as de uso de imagem, sem enviar; cada uma pode ser desmarcada depois. (D2)
- R3: O uso de imagem é opcional: o envio exige só as caixas de matrícula. Uso de imagem já concedido não aparece. (D3)
- R4: Um único "Aceitar e Continuar" grava um aceite de matrícula por aluno, com o uso de imagem marcado; conta, versão, data, hora e IP continuam guardados (RN-MAT-12). (D4)
- R5: Falha ou texto mudado (409) num aluno não desfaz os aceites já gravados: a tela mostra o aviso, passa a listar só o que falta, mantém as marcas do que não mudou e desmarca o que mudou. (D4)
- R6: A tela não mostra número de versão do termo (R9 das regras de tela) nem a lista de progresso por aluno. (D5)
- R7: Espaçamento revisto, quatro estados, 360 px, axe nos dois temas, textos em pt-BR.

## 3. Critérios de aceite

- CA1 (R1): dado Responsável com dois filhos pendentes, quando abre `/portal/termo`, então há quatro áreas roláveis focáveis, com nomes acessíveis distintos que citam o aluno, e quatro caixas desmarcadas.
- CA2 (R2): na mesma situação, quando usa "Aceitar Todos", então as quatro caixas ficam marcadas e nenhum POST sai.
- CA3 (R4): depois de "Aceitar Todos", quando usa "Aceitar e Continuar", então saem dois POSTs, um por aluno, cada um com `version`, `hash` e `imageUse: true`, e a tela vai ao Início; no servidor ficam um registro `ENROLLMENT` e um `IMAGE_USE` por aluno.
- CA4 (R3): com alguma caixa de matrícula desmarcada, "Aceitar e Continuar" fica desabilitado; com as de matrícula marcadas e as de imagem não, habilita e envia `imageUse: false`.
- CA5 (R2, R3): dado um aluno só, a tela tem as duas caixas (matrícula e imagem) e "Aceitar Todos"; com o uso de imagem já concedido, há só a de matrícula e não há o botão.
- CA6 (R5): dado dois filhos, quando o segundo POST devolve 409, então o primeiro fica gravado, o aviso "O termo mudou" aparece, só o segundo aluno é listado, com o texto novo e a caixa de matrícula desmarcada; o novo envio conclui. Com erro 500, o aviso genérico aparece e o botão volta a habilitar.
- CA7 (R6): nenhum texto da tela traz "Versão N", "Falta Aceitar" ou "Aceito Agora".
- CA8 (R7): a 360 px, nos dois temas, não há rolagem horizontal nem violação do axe; carregando, vazio, erro e sem permissão continuam como hoje.

## 4. Plano técnico

- Dados: não muda.
- API: não muda (`GET /portal/term`, `POST /portal/students/{id}/term-acceptance`; `PortalTerms.accept` já grava um registro por aluno e tipo).
- Interface, em `frontend/`:
  - `src/features/portal/PortalTermPage.tsx`: `TermBlock` e `Check` viram um só componente de "termo" (título, `div role="region"` rolável com `tabIndex={0}`, caixa com `Checkbox` de `components/ui/checkbox` ou a marcação atual), usado para matrícula (altura `h-64`) e imagem (`max-h-32`), agrupados por aluno. As marcas ficam num `Set` na página, com chave `matricula:<id>:<hash ou versão>` e `imagem:<id>:<versão>`, para a chave nova desmarcar sozinha o que mudou (substitui o remonte por `key`). Envio: laço sequencial em `term.data`, chamando `term.accept`; `busy` e a mensagem de erro ficam na página (o bloco some quando o aluno é aceito). "Aceitar Todos" (`Button` secundário) vem depois do último termo; "Sair" e "Aceitar e Continuar" no rodapé. Saem a seção de progresso, `initial`, `Avatar` e `Badge`; a abertura usa `term.data.length`.
  - Títulos das caixas: "Matrícula" e "Uso de Imagem"; com mais de um aluno, "Matrícula · {{name}}" e "Uso de imagem · {{name}}". Caixa: "Li e aceito o termo de matrícula" (com " de {{name}}" quando há mais de um aluno); a de imagem mantém o rótulo atual e a dica de revogação. O `h1` e a frase de abertura não mudam.
  - `src/i18n/pt-BR.json` (`portalTerm`): acrescenta os títulos, o rótulo com nome e "Aceitar Todos"; remove `termTitle`, `termTitleNamed`, `version`, `students`, `progress`, `doneNow`, `missing`; `introMany` continua em uso.
  - `src/features/portal/usePortalTerm.ts`: não muda.
  - Testes: `PortalTermPage.test.tsx`; `e2e/portal-termo.spec.ts` (nome da região muda). Os demais e2e com aluno único usam "Li e aceito o termo de matrícula" e "Aceitar e Continuar", que se mantêm.
  - Visual: `visual/casos.ts`, caso `portal-termo-filhos`, passo passa a ser só `{ clicar: "Aceitar todos" }`; regerar `portal-termo-*` e `portal-termo-filhos-*`. O gancho `__mswTermo` (`src/mocks/browser.ts`) não muda.
- Back-end: só teste novo em `PortalTermsIT` (dois filhos, um registro por aluno e tipo).
- Segurança: não muda; o servidor continua decidindo quem aceita.
- Riscos: `api` invalida o cache a cada POST e a lista encolhe no meio do laço, por isso o laço percorre a lista capturada no clique; rótulos repetidos quebrariam o axe e os testes (CA1).
- Telas que este item pode mudar: só o aceite do termo no portal (`/portal/termo`).

## 5. Tarefas

- [x] T1: reescrever `PortalTermPage.tsx`, ajustar `pt-BR.json` e `PortalTermPage.test.tsx` (CA1 a CA7). Prova: `npx vitest run src/features/portal/PortalTermPage.test.tsx src/features/portal/PortalStates.test.tsx`, `npm run lint`, `npm run typecheck`.
- [x] T2: caso em `PortalTermsIT` para responsável com dois filhos (CA3). Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PortalTermsIT -Djacoco.skip=true`.
- [x] T3: atualizar `e2e/portal-termo.spec.ts` (CA8). Prova: `npm run e2e:full -- portal-termo`.
- [x] T4: ajustar o caso em `visual/casos.ts` e regerar só as referências da tela (CA8, "Pronto quando" da issue). Prova: `npm run test:visual:docker -- --update-snapshots -g "portal-termo" --workers=2`.

## 6. Decisões

- D1 (muda o comportamento): o uso de imagem é um termo com caixa própria e texto em rolagem, como o de matrícula. Motivo: RN-POR-03 conta "um por filho e o de uso de imagem". Alternativa: manter o texto como dica sob a caixa.
- D2 (muda o comportamento): "Aceitar Todos" marca também o uso de imagem e só marca, sem enviar. Motivo: RN-POR-03 ("marca todas de uma vez"); o opcional segue desmarcável antes do envio (RN-MAT-12). Alternativa: marcar só matrícula.
- D3 (muda o comportamento): uso de imagem já concedido não aparece no aceite. Motivo: não há o que aceitar e o servidor ignora. Alternativa: mostrar desmarcado, como hoje.
- D4: o envio usa a rota atual, um POST por aluno, sem rota em lote. Motivo: cada aceite é um registro jurídico independente, completo por si, de algo que a pessoa marcou; a falha parcial deixa o portal bloqueado e a tela mostra só o que falta, e a repetição é idempotente. A regra "lotes gravam tudo ou nada" não se aplica a consentimentos independentes. Alternativa: criar `POST /portal/term-acceptances` transacional (rota, contrato, MSW e testes de isolamento).
- D5 (muda o comportamento): saem a lista de progresso por aluno e o número de versão. Motivo: com tudo na mesma tela a lista repete os títulos (R2), e R9 proíbe versão na tela; a versão continua gravada (RN-MAT-14). Alternativa: manter ambos.

## Construção

- T1 — arquivos: `frontend/src/features/portal/PortalTermPage.tsx`, `PortalTermPage.test.tsx`, `frontend/src/i18n/pt-BR.json` — prova: `npx vitest run src/features/portal/PortalTermPage.test.tsx src/features/portal/PortalStates.test.tsx` → 46 passaram; `npm run lint` e `npm run typecheck` → sem erros.
- T2 — arquivos: `backend/src/test/java/br/com/ctcore/student/PortalTermsIT.java` — prova: `mvnw verify -Dit.test=PortalTermsIT` (comando da tarefa) → 11 testes, BUILD SUCCESS.
- T3 — arquivos: `frontend/e2e/portal-termo.spec.ts` — prova: `npm run e2e:full -- portal-termo` → 2 passaram (claro e escuro, 360 px).
- T4 — arquivos: `frontend/visual/casos.ts`, comentário em `frontend/visual/telas.visual.ts` — prova: `npm run test:visual:docker -- --update-snapshots -g "portal-termo" --workers=2` → 8 passaram.
Testes do item: os acima e `npx vitest run visual/casos.test.ts` → 272 passaram.
Regressão: não roda nesta fase.
Desvios: nenhum. Arquivos contáveis: 7.
Referências visuais: `portal-termo-{390,1440}-{claro,escuro}.png` e `portal-termo-filhos-{390,1440}-{claro,escuro}.png`.

## Verificação

### Rodada 1 — OK — 2026-12-22, estado 4385676293f6625b8dcab80ade8074b8e7b2556e

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PortalTermPage.test.tsx` "dois filhos: quatro termos…": quatro regiões com `tabindex=0` e nomes com o aluno, quatro caixas desmarcadas |
| CA2 | PASSOU | mesmo teste: quatro marcadas, nenhum POST |
| CA3 | PASSOU | mesmo teste (dois POSTs com `version`, `hash`, `imageUse: true`, vai ao Início); `PortalTermsIT.twoChildren`, um registro por aluno e tipo |
| CA4 | PASSOU | teste "o envio exige todas as caixas de matrícula e nenhuma de imagem" |
| CA5 | PASSOU | testes "um aluno: …" e "uso de imagem já concedido não aparece…" |
| CA6 | PASSOU | testes "409 no segundo aluno…" e "falha no aceite mostra o erro…" (botão volta a habilitar) |
| CA7 | PASSOU | testes sem "Versão N", "Falta Aceitar" nem "Aceito Agora"; referências abertas |
| CA8 | PASSOU | `e2e:full -- portal-termo` a 360 px, claro e escuro, sem rolagem horizontal e axe limpo; `PortalStates.test.tsx` e testes dos estados; visual 8 de 8 |

Comandos: `npm run lint`, `typecheck` e `build` sem erro; `test:estrutura` 971 passaram (45 arquivos); `vitest related` (`PortalTermPage`, seu teste e `visual/casos.ts`) 1989 passaram (102 arquivos); `PortalTermPage` + `PortalStates` 46 passaram; `mvnw test` 226 passaram; `mvnw verify -Dit.test=PortalTermsIT` 11 passaram; `e2e:full -- portal-termo` 2 passaram.
Visual (`test:visual:docker -- -g "portal-termo" --workers=2`, sem atualizar): `portal-termo` 390/1440 claro/escuro passaram; `portal-termo-filhos` 390/1440 claro/escuro passaram.
Regras de tela R1 a R15: nenhuma violação nova.
Achados:
- sugestão, código, `frontend/src/features/portal/PortalTermPage.tsx` (`Term`) — usar `Checkbox` de `components/ui/checkbox`: o `input` solto (já era assim antes) não leva `color-scheme` e aparece branco no tema escuro.
- sugestão, código, `frontend/src/i18n/pt-BR.json` (`portalTerm.imageTitleNamed`) — "Uso de imagem · {{name}}" diverge na caixa de "Uso de Imagem" (segue o texto do plano).
- sugestão, código, `PortalTermPage.tsx` — o aviso de 409 fica no alto e o botão no fim de uma página agora mais longa; levar o foco ao aviso ajudaria (a posição já era essa).

## Entrega

A tela de aceite do portal junta todos os termos pendentes do responsável numa só página: uma caixa por termo, por aluno, e o botão "Aceitar todos", que só marca (não envia). O envio exige todas as caixas de matrícula; a de uso de imagem é opcional. Cada aceite segue o POST atual, um por aluno. Uso de imagem já concedido não aparece no aceite. Saem a lista de progresso por aluno e o número da versão na tela (a versão continua gravada).

Verificação: rodada 1 OK (estado `4385676293f6625b8dcab80ade8074b8e7b2556e`), CA1 a CA8 passaram. Testes locais: lint, typecheck, build, `test:estrutura`, `vitest related`, `mvnw test`, `PortalTermsIT` (11), `e2e:full -- portal-termo` (2), visual dos casos `portal-termo` e `portal-termo-filhos` (8 de 8).

Decisões: D1 a D5 em "Decisões" (D2 e D3 mudam comportamento; D4 mantém um POST por aluno, sem rota em lote).

Limitações: sugestões da verificação ficam para depois (Checkbox do `ui` no tema escuro; texto "Uso de Imagem" em maiúscula; foco no aviso de 409).
