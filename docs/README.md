# docs

Mapa da documentação. Cada assunto mora em um arquivo só; os outros apontam para ele.

## Em vigor

| Onde | O que tem |
| --- | --- |
| `especificacao/` | A regra de cada código (RN, RF, RNF), um arquivo por módulo; comece por [00-visao-geral.md](especificacao/00-visao-geral.md). Mudou uma regra, muda primeiro aqui |
| [openapi.yaml](openapi.yaml) | OpenAPI 3.0.3, fonte única do contrato da API (`/api/v1`): convenções, paginação, ordenação e erros. Rota nova entra neste arquivo no mesmo PR que a cria. Teste de contrato (RNF-32): `./backend/mvnw -f backend/pom.xml test -Dtest=OpenApiContractTest` |
| [plano-de-sprints.md](plano-de-sprints.md) | Qualidade, definição de pronto, fluxos críticos e decisões do dono. A tabela de sprints é histórico: a ordem de trabalho é a fila de issues |

**`desenvolvimento/`: trabalhar no código**

| Arquivo | O que tem |
| --- | --- |
| [ambiente-local.md](desenvolvimento/ambiente-local.md) | Subir o sistema inteiro ou só as telas, serviços do compose, papel do banco |
| [dados-ficticios.md](desenvolvimento/dados-ficticios.md) | Seed, contas de teste, Painel da plataforma, duas etapas, aulas na Agenda |
| [fluxo-de-trabalho.md](desenvolvimento/fluxo-de-trabalho.md) | Branches e planejamento |
| [ci.md](desenvolvimento/ci.md) | Etapas do CI, quando rodam e o que exigem |

**`operacao/`: hospedar, publicar e manter**

| Arquivo | O que tem |
| --- | --- |
| [ambientes.md](operacao/ambientes.md) | Local, staging e produção; e-mails no staging; primeiro Dono; variáveis obrigatórias; endereço de quem acessa |
| [homologacao.md](operacao/homologacao.md) | Como o seed recria o banco do staging |
| [site-e-aplicativo.md](operacao/site-e-aplicativo.md) | Os dois projetos na Vercel e a troca de endereço no staging |
| [imagens-e-publicacao.md](operacao/imagens-e-publicacao.md) | Imagens Docker e o workflow `Publish` |
| [revisao-semanal.md](operacao/revisao-semanal.md) | Rotina do dono para revisar e publicar na `main` |
| [medicao-de-desempenho.md](operacao/medicao-de-desempenho.md) | Medir o RNF-01 com a base de referência |
| [incidente-de-seguranca.md](operacao/incidente-de-seguranca.md) | Quem avisa, quem recebe e em quanto tempo |

**`design/` e decisões de tela**

| Arquivo | O que tem |
| --- | --- |
| [design/README.md](design/README.md) | Tokens, componentes, regras gerais de tela, rotas e telas |
| [design/textos.md](design/textos.md) | Guia de textos (RNF-55) |
| [auditoria/decisoes-canvas.md](auditoria/decisoes-canvas.md) | Decisões do dono sobre as telas |

## Histórico

Não vale como regra; fica para consulta.

| Onde | O que é |
| --- | --- |
| [historico/varias-unidades.md](historico/varias-unidades.md) | Como funcionavam as várias unidades por organização |
| [historico/ctcore-especificacao-1.2.pdf](historico/ctcore-especificacao-1.2.pdf) | Registro da versão 1.2 da especificação |
| `design/canvas/` | Telas do canvas de Design |
| [design/textos-maiusculas.md](design/textos-maiusculas.md) | Lista da revisão de textos de 20/11/2026 |
| [auditoria/auditoria-canvas-sprint-10.5.md](auditoria/auditoria-canvas-sprint-10.5.md) | Auditoria do sistema contra o canvas |
| [auditoria/plano-de-issues.md](auditoria/plano-de-issues.md) | Issues que saíram dessa auditoria |
| [auditoria/568-medicao-visual-canvas.md](auditoria/568-medicao-visual-canvas.md) | Medição do limite do `visual:canvas`, que não existe mais |
| [especificacao/99-de-para.md](especificacao/99-de-para.md) e [99-de-para-codigos.md](especificacao/99-de-para-codigos.md) | De onde veio cada código |
