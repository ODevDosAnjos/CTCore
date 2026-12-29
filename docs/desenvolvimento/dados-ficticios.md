# Dados fictícios

Com o ambiente de pé e o back-end rodado ao menos uma vez (ele aplica as migrações): `bash infra/scripts/seed.sh`. Aplica `infra/seed/*.sql` em ordem do nome no PostgreSQL local, sem duplicar nem sobrescrever (pode rodar de novo). Item que cria tabela acrescenta `infra/seed/NN-nome.sql` com `on conflict do nothing`. Para zerar tudo, de dentro de `infra/`: `docker compose down -v`.

O seed cria 2 organizações (a principal com 3 unidades), 6 professores, cerca de 60 alunos com responsáveis e irmãos, planos, cobranças em todas as situações, pedidos do portal, comunicados e notificações. Tudo é fictício (e-mails só em `.test`/`.example`, CPFs de teste).

## Contas de teste

**Contas de teste.** As senhas simples valem só no seed e só em banco local ou de homologação, gravadas em hash; a política de senha da RN-ACE-08 continua valendo para quem cria senha pelo sistema.

| E-mail | Senha | Perfil |
| --- | --- | --- |
| `coordenador@ctcore.test` | `coordenador123` | Coordenador da academia principal (duas etapas, abaixo) |
| `admin@ctcore.test` | `admin123` | Administrador de uma unidade |
| `admin2@ctcore.test` | `admin123` | Administrador de duas unidades |
| `professor@ctcore.test` | `professor123` | Professor com duas turmas |
| `aluno@ctcore.test` | `aluno123` | Aluno adulto ativo |
| `responsavel@ctcore.test` | `responsavel123` | Responsável de dois filhos menores |
| `multiplo@ctcore.test` | `multiplo123` | Professor na organização principal e aluno na segunda (escolha de organização no login) |
| `dono@ctcore.test` | `admin123` | Dono da plataforma: entra no Painel da plataforma (abaixo) com tudo liberado |
| `suporte@ctcore.test` | `admin123` | Suporte da plataforma: entra no Painel só com o que o Suporte pode (`docs/especificacao/17-painel-da-plataforma.md`, "Papéis") |

## Painel da plataforma

Área da equipe da ctcore, separada da gestão e do portal (`docs/especificacao/17-painel-da-plataforma.md`). Entra pela mesma tela de login: a conta da equipe não tem vínculo com organização e vai direto para `/plataforma` (no staging, `app.stg.ctcore.com.br/plataforma`). As duas etapas são obrigatórias e o seed não as configura para a equipe, então o primeiro acesso pede para cadastrar um app autenticador. Só entra quem está ativo na equipe da plataforma (`infra/seed/34-plataforma.sql`). Na produção, o primeiro Dono segue a RN-PNL-11.

## Duas etapas do Coordenador (só local)

`infra/seed/25-duas-etapas-local.sql` ativa as duas etapas de `coordenador@ctcore.test` com o segredo de teste `MN2GG33SMUWXGZLFMQWTEZTBFV2GK43U` (base32; cadastre num app autenticador ou gere o código por TOTP padrão: SHA-1, 6 dígitos, 30 s). O segredo é cifrado com a chave local de desenvolvimento, por isso o arquivo `*-local.sql` nunca vai para a homologação.

## Aulas na Agenda (RN-AGE-01)

O seed cria turmas, mas nenhuma aula: as aulas nascem pela tarefa diária do back-end, que roda às 03:00 UTC e mantém 8 semanas à frente, e também na hora quando uma turma é criada ou tem os horários alterados pela tela (só as aulas dessa turma). O back-end faz a rodada do dia ao subir, e o seed a libera de novo: para ver a Agenda com aulas logo depois do seed, reinicie o back-end. A Agenda mostra as 8 semanas a partir de hoje. Dia sem aula do seed (daqui a 10 dias) cancela as aulas do dia quando elas são geradas.

## Na homologação

O mesmo seed abastece o staging, com regras próprias: [Seed da homologação](../operacao/homologacao.md).
