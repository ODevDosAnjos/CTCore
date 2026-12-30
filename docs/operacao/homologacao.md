# Seed da homologação

Como o banco do staging recebe os [dados fictícios](../desenvolvimento/dados-ficticios.md).

## Automática

Com `CTCORE_SEED=homologacao` no serviço do back-end, a API, ao subir, antes de migrar, calcula o hash dos arquivos `infra/seed/*.sql` (sem `*-local.sql`; na imagem ficam em `/app/seed`, ou onde `CTCORE_SEED_DIR` apontar) e compara com o gravado no banco. Igual: não faz nada. Diferente ou primeira vez: **apaga tudo, recria as tabelas pelas migrações e aplica o seed**. Aviso: tudo o que foi feito à mão na homologação se perde sempre que o seed muda. Sem a variável nada disso acontece. **A API só apaga banco que se declara de homologação** (`infra/scripts/declarar-homologacao.sql`, rodado uma vez no banco, com o usuário da migração; nem a API nem as migrações criam a declaração). Sem a declaração, só aceita banco que o próprio seed já recriou (`ctcore_seed_state` com linha). Qualquer outro, inclusive vazio, é recusado: a API não apaga nem grava nada e não sobe. `ctcore.env=production` no banco ou `CTCORE_ENV=production` recusam mesmo com a declaração. A imagem do back-end é construída com a raiz do repositório como contexto (`docker build -f backend/Dockerfile .`); no Render, o contexto do serviço é a raiz e o Dockerfile é `backend/Dockerfile`.

Depois de recriar, entre com as [contas de teste](../desenvolvimento/dados-ficticios.md#contas-de-teste). O Coordenador configura as duas etapas no primeiro acesso (RN-ACE-17).

## Recriar sem mudar o seed

Para voltar ao estado inicial quando o seed não mudou. **Apaga tudo o que foi feito à mão na homologação.**

1. Confira que o banco está declarado (`infra/scripts/declarar-homologacao.sql`).
2. No banco de homologação, com o usuário da migração: `update ctcore_seed_state set hash = 'recriar';`. Não apague a linha: sem ela e sem a declaração, a API recusa o banco e não sobe.
3. Reinicie o back-end na hospedagem, com `CTCORE_SEED=homologacao`. O log mostra "Seed de homologação mudou" e, no fim, "Seed de homologação aplicado".

O `seed.sh` é só do banco local.
