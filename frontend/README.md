# frontend

Aplicação web do ctcore: TypeScript, React, Vite, shadcn/ui, Tailwind CSS, Radix e MSW. Os handlers MSW seguem o OpenAPI de `../docs/`. A API que ela consome é a de `../backend/`.

Precisa do Node 24 e do npm. Rode os comandos de dentro de `frontend/`.

| Para quê | Comando |
| --- | --- |
| Instalar as dependências | `npm ci` |
| Subir em desenvolvimento (http://localhost:5173) | `npm run dev` |
| Construir | `npm run build` |
| Lint (inclui a regra de texto literal) | `npm run lint` |
| Conferir tipos | `npm run typecheck` |
| Testes | `npm test` |
| Testes de estrutura (padrões de rota, tela e componente, régua de textos e tom das situações; menos de 1 min) | `npm run test:estrutura` |
| Testes com cobertura (falha abaixo de 80% de linhas; 100% em `src/features/{billing,charges,payments,subscription,deactivation}`) | `npm run test:cov` |
| Ponta a ponta, só `@critical` (Playwright; 1ª vez: `npx playwright install chromium`) | `npm run e2e` |
| Porta do e2e fora do CI: `E2E_PORT=<porta> npm run e2e`; sem ela, 5200 a 5299 derivada da pasta (no CI, 5173) | `npm run e2e` |
| Ponta a ponta, suíte completa | `npm run e2e:full` |
| Teste de fumaça: front sem mock, servidor e banco de verdade (Docker e Java 21) | `npm run fumaca` |
| Atualizar as regras de consulta do mock, depois de mudar `docs/openapi.yaml` | `npm run contrato:mock` |
| Teste visual, no container do CI (gera/atualiza as referências da tela do item com `-- --update-snapshots -g "<caso>"`) | `npm run test:visual:docker` |
| Teste visual direto (só vale no container do CI; ver "Teste visual") | `npm run test:visual` |
| Dependências com falha conhecida (alta ou crítica) | `npm run audit` |

## Como o projeto funciona

- **Proxy:** em desenvolvimento, `/api` vai para `http://localhost:8080` (o back-end local).
- **MSW:** em desenvolvimento o MSW liga sozinho; para desligar, `VITE_USE_MSW=false npm run dev` (com o back-end de pé: `docs/desenvolvimento/ambiente-local.md`, "Sistema inteiro"). Nos testes ele sempre liga e rota sem handler falha o teste. Os handlers ficam em `src/mocks/handlers.ts`, com o caminho como está no OpenAPI; `src/mocks/msw.test.ts` confere cada um contra `docs/openapi.yaml`.
- **Cenários do MSW (#449):** massa de dados fictícia em `src/mocks/cenarios/`, ligada em `npm run dev` e no teste visual; desligada nos testes unitários (`setup.ts`) e no e2e (`VITE_MSW_CENARIOS=false`). Um teste liga com `setScenarios(true)` (o `resetMockSession()` volta ao cenário; `{ termoFamilia: true }` deixa os dois filhos de `familia@` com o termo pendente, "1 de 2"). Datas sempre relativas (`dayShift`).

  | Perfil | Rota / dado | O que o cenário traz | Arquivo / teste |
  | --- | --- | --- | --- |
  | `ana@exemplo.com` | Alunos | 13 alunos em situações variadas (ativo, em atraso, ex-aluno, termo pendente, e-mail com problema) | `alunos.ts` / `cenarios-alunos.msw.test.ts` |
  | `ana@exemplo.com` | Ficha, Responsáveis; Transferir | menor com 2 responsáveis (um financeiro, um com acesso), adulto sem, limite de 2; unidade de destino com turma | `alunos.ts` |
  | `ana@exemplo.com` | Turmas e painel | 6 turmas (31/30, desativada, sem limite); painel com 4 ou mais alunos | `alunos.ts` |
  | `ana@exemplo.com` | Cobranças, Em atraso, Em conferência, Recebimentos do dia, Prévia da geração | 21 cobranças em todos os tipos e situações; 5 em atraso com lembrete e bloqueio; comprovantes; recibos por meio e por quem lançou; prévia com "não será cobrado" | `cobrancas.ts` / `cenarios-cobrancas.msw.test.ts` |
  | `aluno@exemplo.com` | Portal: financeiro, informação, pedidos | 3 abertas de modalidades diferentes (uma vencida), histórico, chave Pix, uso de imagem concedido, um pedido de cada tipo | `portal.ts` / `cenarios-portal.msw.test.ts` |
  | `familia@exemplo.com` | Portal: financeiro "Toda a família", termo | abertas de dois filhos em unidades diferentes, comprovante para várias | `portal.ts` |
  | `termo@exemplo.com` | Portal: termo | adulto com termo pendente | `portal.ts` |
  | `ana@exemplo.com` | Agenda; professores, benefícios, planos, comunicados, usuários, unidades | aula cancelada, substituição, dia sem aula, avulsa; listas cheias | `listas.ts` / `cenarios-listas.msw.test.ts` |

  Estado forçado (só com o MSW ligado): `?estado=erro|carregando|vazio|semPermissao` e, opcional, `&rota=<prefixo da API>` (ex.: `/students?...` vira `&rota=/students`). Teste: `cenarios-estado.msw.test.ts`.
- **Tema:** claro e escuro, com os tokens como variáveis CSS em `src/index.css`. Sem escolha salva, segue o aparelho; o botão do cabeçalho troca e guarda a escolha neste navegador. Um script em `index.html` aplica o tema antes da pintura.
- **Textos:** todo texto de tela está em `src/i18n/pt-BR.json` e entra por `useTranslation`. `npm run lint` falha com texto literal em JSX e em `aria-label`, `title`, `placeholder` e `alt`. Fora de produção, chave de tradução inexistente lança erro.
- **Mensagens de erro:** ficam em `errors.<nome>` com três partes: `aconteceu`, `alterado` e `fazer`.
- **Testes:** Vitest, Testing Library, MSW e axe (contraste dos tokens por teste de razão, pois o jsdom não mede cor). `src/test/screen-states.test.tsx` é o modelo dos quatro estados de tela.

## Componentes

Ficam em `src/components/`; todo texto padrão vem de `pt-BR.json` e pode ser sobrescrito por propriedade. A página `src/test/Showcase.tsx` (só para teste, usada no axe) mostra todos juntos.

| Componente | Uso |
| --- | --- |
| `layout/AppLayout` | Menu lateral (gaveta no celular) e topo com tema. Recebe `groups` e `activeId`; itens são links comuns. |
| `states/` (`LoadingState`, `EmptyState`, `ErrorState`, `ForbiddenState`) | Os quatro estados de tela. `ErrorState` recebe `onRetry`; `EmptyState` recebe a ação principal. |
| `query/QueryPage` | Filtros, busca, ordenação e tabela paginada, com o estado no endereço (`q`, `pagina`, `ordem`, `tamanho`). `tamanho` é 25, 50 ou 100, como o `size` do contrato (padrão 25, fora do endereço; valor inválido vira 25). Recebe `columns`, `fetchPage` (identidade estável) e `rowKey`; mostra o total e o seletor de itens por página. Mostra "busca sem resultado" com "Limpar filtros". `DataTable`, `Pagination` e `useQueryParams` também saem soltos. |
| `Modal` | Janela sobre Radix Dialog (tela cheia no celular): foco preso, Esc e retorno do foco. `SidePanel`, o painel lateral, ficou só na vitrine: nenhuma tela o usa. |
| `ConfirmDialog` | Resumo, `reason` (`none`, `optional`, `required`) e `typedText` para confirmação digitada; impede duplo clique. Fechar de qualquer jeito (Cancelar, Esc, X) limpa motivo e texto. |
| `Stepper` | Etapas com `valid` por etapa, "Voltar" e "Avançar". |
| `Card` e `CardGrid` | Cartão com título e ações; grade de 1 coluna a 360 px até 3. |
| `CharCounter` | Campo de texto com contador e limite `max`. |
| `fields/` (`CpfField`, `PhoneField`, `MoneyField`, `DateField`) | Máscara ao digitar; `onChange` entrega o valor limpo (dígitos, centavos, data ISO). Telefone colado com `+55` perde o código do país; valor colado em `MoneyField` é lido em reais (`R$ 1.250` vira 125000 centavos). Funções puras em `masks.ts`. |

## Formatos brasileiros e datas relativas

- **Formatadores** (`src/lib/format.ts`), todos no fuso recebido (padrão `America/Sao_Paulo`): `formatDate` (`08/10/2026`), `formatTime` (`19h30`), `formatDateTime`, `formatCurrency(centavos)` (`R$ 1.250,00`), `formatPhoneDisplay` (`(11) 91234-5678`; número inválido volta o texto original) e `relativeDay`. Ex.: `formatDateTime(iso, "America/Manaus")`. Data de calendário do contrato (`date`, `AAAA-MM-DD`, ex.: vencimento) é o mesmo dia em qualquer fuso e sai sem hora (`isCalendarDate`).
- **`RelativeDate`**: `<RelativeDate value={iso} timeZone="America/Sao_Paulo" />` mostra "hoje", "ontem" e "há N dias" (até 30; depois, a data). A data e a hora exatas aparecem ao passar o mouse, focar ou tocar; Esc fecha. Valor vazio ou inválido mostra "—".

## Login e sessão

Rotas em `src/App.tsx` (`react-router`); `SessionProvider` carrega `GET /auth/session` e `RequireSession` manda quem não tem sessão para `/entrar?next=<caminho>`. `src/lib/api.ts` chama `/api/v1` e manda `X-XSRF-TOKEN` nos métodos que alteram dado. Variáveis (veja `.env.example`): `VITE_SUPPORT_EMAIL` (suporte mostrado antes do login), `VITE_TURNSTILE_SITE_KEY` (sem ela, nenhum script é carregado). No `npm run dev` o MSW aceita qualquer senha, menos `errada` (401) e `limite` (429). Convites simulados em `/convite/<código>`: `valido` (conta nova), `existente` (já tem senha: aceita qualquer senha menos `errada` e `limite`), `duas-etapas` (como `existente`, e pede o código em seguida), `vencido`, `usado` e `cancelado`; outro código é desconhecido. Recuperação de senha em `/redefinir-senha/<código>`: `valido` (aceita senha forte), `duas-etapas` (idem, e pede o código em seguida), `fraca` e `vazada` (sempre 400), `vencido` ou outro código (410); em `/esqueci-senha`, o e-mail `limite@exemplo.com` dá 429. Escolha de organização e área (RF-ACE-05): `RequireSession` mostra `ChooseLinkPage` com mais de um vínculo e nenhum ativo; dá para trocar depois pelo menu da conta, em Minha conta e em "Área indisponível"; no MSW, entrar com `varios@exemplo.com` dá três vínculos (Gestão e Portal em duas organizações) sem vínculo ativo, e `PUT /auth/session/link` escolhe um deles.

Duas etapas (#26): no MSW, `duas@exemplo.com` pede o segundo passo (código `123456` ou de reserva `RESERVA001`; `vencida@exemplo.com` dá bilhete vencido) e `coord@exemplo.com` é Coordenador sem as duas etapas e cai em `/configurar-duas-etapas`. Componentes reutilizáveis para a #36: `TwoFactorSetupDialog`, `BackupCodesDialog` e `ReauthDialog` (em `features/auth`).

## Ponta a ponta

Os testes ficam em `e2e/` e rodam contra `npm run dev` (MSW ligado, só Chromium). O CI roda a suíte completa em todo PR que mexe em `frontend/`. Marque com `@critical` no título o fluxo que entra na seleção curta (`npm run e2e`). Fora do CI, `e2e`, `e2e:full` e `test:visual:docker` entram na fila de `infra/scripts/fila.mjs`: um por vez na máquina, somando todas as worktrees. O relatório sai em `playwright-report/`.

**Trocar a resposta do MSW num teste:** importe `test` e `expect` de `e2e/support/msw` e use `msw.override({ método, caminho do contrato, status, corpo })`. Só vale naquele teste (a fixture chama `resetHandlers` ao fim) e não mexe em `src/mocks/handlers.ts`. O gancho (`window.__mswOverride`) existe só em `npm run dev` com MSW ligado. Registre **antes do login**: o login e o estado do mock vivem na página e se perdem em recarga; antes do `page.goto` vale já para a primeira leitura (ex.: erro de `/units/reachable`).

```ts
import { expect, test } from "./support/msw";

test("sino 99+", async ({ page, msw }) => {
  await msw.override({ method: "get", path: "/notifications/unread-count", status: 200, body: { count: 150 } });
  await page.goto("/entrar");
  // ...login...
  await expect(page.getByRole("button", { name: /99\+/ })).toBeVisible();
});
```

## Teste de fumaça

`npm run fumaca` (`fumaca/rodar.mjs`) sobe um PostgreSQL próprio, o servidor, que ao subir migra, aplica `infra/seed` e gera as aulas, e o build de produção do front, sem mock. Num navegador só, entra com cada perfil do seed, abre todas as telas dele e compara as respostas com `docs/openapi.yaml`; no fim desmonta tudo, também com Ctrl+C. Roda ao lado do ambiente de desenvolvimento: usa o projeto `ctcore-fumaca` do Docker, com volume próprio, e as portas 56432, 58180, 58181, 58182 e 5188. Precisa do Docker, do Java 21 e, na primeira vez, de `npx playwright install chromium`. No CI é o job `smoke`.

- **Um teste só:** `npm run fumaca -- -g "coordenador"`. Entra na fila dos testes pesados.
- **Investigar:** `FUMACA_MANTER=1 npm run fumaca` deixa tudo de pé e diz como desmontar. `FUMACA_JAR=<jar>` pula a compilação do servidor. O log do servidor fica em `.fumaca/servidor.log`; o rastro de cada falha, em `.fumaca/resultados/`.
- **Tela nova** entra sozinha, por `src/routes.ts`. Se o endereço tem parâmetro, diga em `ORIGEM` (`telas.fumaca.ts`) de onde ele sai. **GET novo** com parâmetro entra em `contrato.fumaca.ts`.
- **Defeito conhecido** é uma `excecao(...)`, com o número da issue, o que o sistema faz hoje e o certo. Corrigido o defeito, a fumaça reprova até a exceção ser apagada, no mesmo PR da correção.

**Consultas no mock.** O mock recusa a consulta que o servidor recusa (página, tamanho, ordem, valor de lista, data e identificador), pelas regras de `src/mocks/contratoConsultas.json`, geradas do contrato. Em teste, use UUID nos identificadores que vão na consulta.

## Site pré-renderizado

O site público (Início, Funcionalidades, Preços, Contato, Termos, Privacidade e Conferir recibo, item 168) é HTML estático, sem React no navegador e sem código do app. Páginas e textos ficam em `src/site/` (`textos.pt-BR.json` guarda todo o texto; `paginas.ts` lista as páginas). Valor de preço não se escreve ali: a página Preços o busca em `GET /api/v1/public/prices` do app (`precos.inline.js`) e, sem resposta, não mostra número. `npm run build:site` gera `dist-site/` (uma pasta por página, `404.html`, `sitemap.xml`, `robots.txt`, `og.png`) e confere o orçamento de bytes (`scripts/conferir-site.mjs`); `npm run build` já o roda. Endereços: `VITE_SITE_URL` (padrão `https://ctcore.com.br`) e `VITE_APP_URL` (padrão `https://app.ctcore.com.br`); na publicação do site na Vercel as duas são obrigatórias (`docs/operacao/site-e-aplicativo.md`). Em desenvolvimento, `npm run dev` serve cada página em `/site/<página>` (ex.: `/site/precos`), que é o que o teste visual e o e2e abrem. `node scripts/gerar-og.mjs` refaz `public-site/og.png`. O app (`index.html`, `nginx.conf`, `vercel.ts`) responde `noindex`.

## Imagem Docker

`docker build -t ctcore-frontend frontend` (Node 24 gera o `dist`; nginx sem root serve em `8080`). `docker run --rm -p 8082:8080 ctcore-frontend`: `/` e rotas do app (ex.: `/qualquer`) devolvem `index.html`, `/assets/*` inexistente e `/api/*` devolvem 404. O CI constrói esta imagem no job `image-frontend`, quando a etapa `frontend` roda. Publicação: `docs/operacao/imagens-e-publicacao.md`.

## Teste visual

`visual/` guarda o teste que abre as telas de `visual/casos.ts` com os dados do MSW, em 1440 × 1000 e 390 × 844, nos temas claro e escuro, e compara com as imagens de `visual/referencias/` (`toHaveScreenshot`, até 20 pixels diferentes: `maxDiffPixels: 20`, `threshold: 0.05`). Relógio fixo em 29/10/2026 12:00 (America/Sao_Paulo). É uma configuração à parte (`playwright.visual.config.ts`): `e2e` e `e2e:full` não o executam. O CI roda o job `visual` em todo PR que mexe em `frontend/`.

- **Rode no container:** `npm run test:visual:docker` usa a mesma imagem do CI (`mcr.microsoft.com/playwright:v<versão>-noble`). Rodar `npm run test:visual` direto na sua máquina dá fontes e serrilhado diferentes e reprova sem motivo; não é o caminho.
- **Quando atualizar as referências:** só quando a issue pede a mudança visual. Rode `npm run test:visual:docker -- --update-snapshots -g "<caso>"`, só com os casos da tela do item (sem `-g`, a suíte inteira, só quando muda a moldura), **olhe cada imagem alterada** (o diff do PR mostra) e commite. Nunca atualize só para o teste passar.
- **Tela nova:** acrescente um caso em `visual/casos.ts` (`nome`, `rota`, `perfil`); `visual/casos.test.ts` confere a rota.
- **Capture sempre em pt-BR:** o Chromium completo (`channel: "chromium"`) com `--lang=pt-BR` e `LANG`/`LANGUAGE` no container mostra "dd/mm/aaaa" e "Escolher arquivo"; o headless shell ignora o idioma. `visual/idioma.visual.ts` reprova se o navegador voltar ao inglês, e `scripts/canvas-shot.mjs` (ferramenta de histórico do canvas) usa a mesma configuração.
