# CI (GitHub Actions)

O workflow `CI` (`.github/workflows/ci.yml`) roda em todo PR para a `dev` e em cada push na `dev`, com todas as etapas. O PR de `dev` para `main` não tem execução própria: vale o `ci-gate` do último push na `dev`, que é o mesmo commit. O status a exigir é `ci-gate`: falha se qualquer etapa falhar ou for cancelada; etapa pulada por pasta conta como verde.

| Etapa | Roda quando | O que exige |
| --- | --- | --- |
| `backend` | `backend/` ou `infra/seed/` muda, ou um arquivo lido por teste do back-end ou pela imagem dele: `docs/especificacao/03-auditoria-e-lgpd.md`, `docs/operacao/incidente-de-seguranca.md`, `infra/storage/s3.json`, `.dockerignore` | `mvnw verify`: build, testes `*Test` e `*IT` e contrato OpenAPI, em 3 partes paralelas. `infra/scripts/partes-it.sh` divide os `*IT` (classe nova entra sozinha) e reprova se alguma classe não rodou; os `*Test` rodam na parte 1 |
| `backend-coverage` | as 3 partes de `backend` passam | soma a cobertura das partes e exige 80% de linhas (100% nos pacotes `billing`, `payment`, `subscription`, `deactivation`, `isolation`, `payable`) |
| `frontend` | `frontend/` muda, ou um arquivo lido por teste do front: `backend/src/main/`, `backend/src/test/resources/permission-table.csv`, `infra/seed/`, `docs/especificacao/02-contas-e-acesso.md`, `docs/design/README.md` | lint, tipos, build, Vitest com axe nos dois temas, cobertura de linhas 80% (100% em `src/features/{billing,charges,payments,subscription,deactivation}`) |
| `e2e` | `frontend/` muda | Playwright na imagem oficial `mcr.microsoft.com/playwright:v1.64.1-noble` (sem `playwright install`): a suíte completa (`e2e:full`), também nos PRs para a `dev`. Ao atualizar `@playwright/test`, a tag da imagem muda junto no `ci.yml`; um passo reprova se as versões divergirem |
| `visual` | `frontend/` muda | teste visual (`npm run test:visual`) na mesma imagem do Playwright, em pt-BR, dividido em 2 partes; cada tela é comparada com a referência commitada em `frontend/visual/referencias` |
| `smoke` | a etapa `backend` ou a `frontend` roda | teste de fumaça (`npm run fumaca`): o front sem mock, com servidor e banco de verdade |
| `image-backend` e `image-frontend` | a etapa da pasta roda | constroem as imagens (sem enviar), para o Dockerfile não quebrar sem ninguém ver; `infra/scripts/image-build.sh` tenta até 3 vezes, a 2ª em outro espelho |
| `security` | sempre | gitleaks (segredos no histórico do PR; falso positivo só por impressão digital em `.gitleaksignore`, com o motivo) e OSV-Scanner (dependências Maven e npm com severidade alta, crítica ou sem nota; filtro em `infra/scripts/osv-high.sh`, provado por `osv-high.test.sh` no próprio job). Confere também a numeração de migrações e seeds e roda as provas das regras do gitleaks, da divisão dos testes de integração, da fila dos testes pesados, da seleção por pasta, da trava do seed, da espera do CI, da situação da sugestão e da repetição da imagem. Exceção em `osv-scanner.toml` exige data, motivo e número de issue; 45 dias antes de vencer, `osv-vencimento.yml` (toda segunda) abre uma issue de aviso |

Cada job tem limite de tempo (`timeout-minutes`, logo após `runs-on`): `changes` e `ci-gate` 5 min; `security` 10 min; `frontend` 25 min; `e2e` 25 min; `smoke`, `image-backend` e `image-frontend` 20 min; `backend` 30 min por parte (o passo do `verify` tem 25); `backend-coverage` 10 min; `visual` 40 min por parte; em `publish.yml`, `changes` 10 min e `image` 20 min. Se um job passar a estourar, ajuste o `timeout-minutes` dele em `.github/workflows/ci.yml` ou `.github/workflows/publish.yml`.

`docs/openapi.yaml`, `.github/`, `infra/scripts/changed-areas*`, `infra/scripts/image-build*` e `infra/scripts/partes-it*` contam como mudança do back-end e do front-end; no push da `dev` rodam todas. A seleção é de `infra/scripts/changed-areas.sh` (prova local: `bash infra/scripts/changed-areas.test.sh`).

Os jobs são gratuitos porque o repositório é público. Quando ele voltar a ser privado, os minutos passam a contar e a estratégia do CI será reavaliada (#1260).

Local, o equivalente: `./backend/mvnw -f backend/pom.xml verify` e, em `frontend/`, `npm run lint && npm run typecheck && npm run build && npm run test:cov && npm run e2e:full`.
