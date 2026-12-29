# ctcore

Plataforma de gestão para academias e equipes de artes marciais, vendida por assinatura. Cuida de alunos, matrículas, turmas, graduações, cobranças e comunicação, e não toca no dinheiro dos alunos: a academia recebe tudo na própria conta.

**Situação:** em desenvolvimento. O staging recebe cada merge na `dev`; a produção ainda não existe.

## O sistema

| Área | Quem usa |
| --- | --- |
| Site público | Qualquer pessoa: apresentação, preços, cadastro da academia, aula experimental e conferência de recibo |
| Gestão | Coordenador, Administrador e Professor |
| Portal | Aluno e Responsável |
| Painel da plataforma | Equipe da ctcore |

Nem tudo está pronto. O produto completo, com endereços, glossário e perfis, está na [visão geral da especificação](docs/especificacao/00-visao-geral.md).

## Estrutura

Monorepo:

| Pasta | O que tem | Detalhes |
| --- | --- | --- |
| `backend/` | API REST em Java 21, Spring Boot 3, Maven, Flyway e PostgreSQL com row-level security | [backend/README.md](backend/README.md) |
| `frontend/` | Aplicativo e site em TypeScript, React, Vite, Tailwind CSS e shadcn/ui | [frontend/README.md](frontend/README.md) |
| `infra/` | docker-compose, dados fictícios, scripts e publicação | [infra/README.md](infra/README.md) |
| `docs/` | Especificação, contrato da API, design, operação e histórico | [docs/README.md](docs/README.md) |
| `specs/` | Registro de cada item construído pelos agentes | [specs/projeto.md](specs/projeto.md) |

## Sumário

**Desenvolver**

- [Ambiente local](docs/desenvolvimento/ambiente-local.md): subir o sistema inteiro ou só as telas. **Comece por aqui.**
- [Dados fictícios](docs/desenvolvimento/dados-ficticios.md): o seed, as contas de teste e as [aulas na Agenda](docs/desenvolvimento/dados-ficticios.md#aulas-na-agenda-rn-age-01)
- [Fluxo de trabalho](docs/desenvolvimento/fluxo-de-trabalho.md): branches e planejamento
- [CI](docs/desenvolvimento/ci.md): o que roda em cada PR
- [Regras para os agentes](AGENTS.md)

**Entender o produto**

- [Especificação](docs/especificacao/00-visao-geral.md): a regra de cada código (RN, RF, RNF), um arquivo por módulo
- [Contrato da API](docs/openapi.yaml) (OpenAPI)
- [Design](docs/design/README.md): tokens, componentes e regras de tela
- [Qualidade e definição de pronto](docs/plano-de-sprints.md#qualidade-e-definição-de-pronto)

**Operar**

- [Ambientes](docs/operacao/ambientes.md): local, staging e produção, com as [variáveis obrigatórias](docs/operacao/ambientes.md#variáveis-obrigatórias) e o [endereço de quem acessa](docs/operacao/ambientes.md#endereço-de-quem-acessa)
- [Seed da homologação](docs/operacao/homologacao.md)
- [Site e aplicativo](docs/operacao/site-e-aplicativo.md): os dois projetos na Vercel
- [Imagens e Publicação](docs/operacao/imagens-e-publicacao.md)
- [Revisão e publicação semanal](docs/operacao/revisao-semanal.md)
- [Medição de desempenho](docs/operacao/medicao-de-desempenho.md)
- [Incidente de segurança](docs/operacao/incidente-de-seguranca.md)
