#!/usr/bin/env bash
# Decide quais etapas da esteira rodam (RNF-35).
# Uso: changed-areas.sh <base> <head> <branch-alvo>
# Saída: backend=true|false, frontend=true|false e frontend_tests=true|false (só o job do Vitest).
set -euo pipefail
base="${1:?base}"; head="${2:?head}"; target="${3:?branch alvo}"

if [ "$target" = "main" ]; then
  echo "backend=true"; echo "frontend=true"; echo "frontend_tests=true"; exit 0
fi

files="$(git diff --no-renames --name-only "$base" "$head")"
has() { grep -Eq "$1" <<<"$files"; }
shared='^(docs/openapi\.yaml|\.github/|infra/ci/|infra/scripts/(changed-areas|image-build|partes-it))'
# Arquivos de fora de frontend/ lidos por testes do front (#1144); teste novo que leia outro caminho entra aqui.
front_reads='^(backend/src/main/|backend/src/test/resources/permission-table\.csv$|backend/src/test/resources/class-names\.json$|infra/seed/|docs/especificacao/02-contas-e-acesso\.md$|docs/design/README\.md$)'
# Arquivos de fora de backend/ lidos por testes do back-end ou pela imagem dele (#1193), ou que sobem o banco da fumaça (#1194); teste novo que leia outro caminho entra aqui.
back_reads='^(docs/especificacao/03-auditoria-e-lgpd\.md$|docs/operacao/incidente-de-seguranca\.md$|infra/storage/s3\.json$|infra/docker-compose\.yml$|infra/scripts/(prepare-runtime-db\.(sh|sql)|declarar-homologacao\.sql)$|\.dockerignore$)'

be=false; fe=false; ft=false
{ has '^(backend/|infra/seed/)' || has "$shared" || has "$back_reads"; } && be=true
{ has '^frontend/' || has "$shared"; } && fe=true
{ $fe || has "$front_reads"; } && ft=true
echo "backend=$be"; echo "frontend=$fe"; echo "frontend_tests=$ft"
