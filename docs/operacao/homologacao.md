# Seed da homologação

Como o banco do staging recebe os [dados fictícios](../desenvolvimento/dados-ficticios.md).

## Automática

Com `CTCORE_SEED=homologacao` no serviço do back-end, a API, ao subir e depois das migrações, calcula o hash dos arquivos `infra/seed/*.sql` (sem `*-local.sql`; na imagem ficam em `/app/seed`, ou onde `CTCORE_SEED_DIR` apontar) e compara com o gravado no banco. Igual: não faz nada. Diferente ou primeira vez: **apaga tudo, recria as tabelas pelas migrações e aplica o seed**. Aviso: tudo o que foi feito à mão na homologação se perde sempre que o seed muda. Sem a variável nada disso acontece. **A API só apaga banco que se declara de homologação** (`infra/scripts/declarar-homologacao.sql`, rodado uma vez no banco, com o usuário da migração; nem a API nem as migrações criam a declaração). Sem a declaração, só aceita banco que o próprio seed já recriou (`ctcore_seed_state` com linha). Qualquer outro, inclusive vazio, é recusado: a API não apaga nem grava nada e não sobe. `ctcore.env=production` no banco ou `CTCORE_ENV=production` recusam mesmo com a declaração. A imagem do back-end é construída com a raiz do repositório como contexto (`docker build -f backend/Dockerfile .`); no Render, o contexto do serviço é a raiz e o Dockerfile é `backend/Dockerfile`.

## Caminho manual

**Hoje este caminho falha** (issue 1243): a auditoria recusa ser esvaziada, a transação é desfeita e nada muda no banco. Use a homologação automática.

Alternativa sem a variável: com o `psql` instalado, a URL de conexão do banco de homologação (da hospedagem; nunca no repositório) e o back-end já implantado uma vez (migrações):

1. `bash infra/scripts/seed.sh --url "postgres://USUARIO:SENHA@HOST:5432/BANCO"` (apaga os dados de todas as tabelas e aplica o seed numa transação; o esquema fica).

2. O script segue a mesma regra da API: sem a declaração (ou o histórico do seed), não aplica nada. Recusa também URL com `prod` no host ou no nome do banco e banco marcado com `ctcore.env=production`. Os arquivos `*-local.sql` são pulados.
3. Entre com as [contas de teste](../desenvolvimento/dados-ficticios.md#contas-de-teste). O Coordenador configura as duas etapas no primeiro acesso (RN-ACE-17).
4. Rodar de novo é seguro: recria sempre do zero.
