#!/usr/bin/env bash
# Cria o papel da API no PostgreSQL do compose, antes da primeira migração; rodar de novo não muda permissão nenhuma (#1195). Somente desenvolvimento local.
# O que ele faz está em prepare-runtime-db.sql.
set -euo pipefail
cd "$(dirname "$0")/.."
# POSTGRES_DB no ambiente de quem chama escolhe o banco (ex.: ctcore_perf da medição de desempenho); sem ele, o do contêiner.
docker compose -f docker-compose.yml exec -T ${POSTGRES_DB:+-e "POSTGRES_DB=$POSTGRES_DB"} \
  -e DB_RUNTIME_USER="${DB_RUNTIME_USER:-ctcore_app}" \
  -e DB_RUNTIME_PASSWORD="${DB_RUNTIME_PASSWORD:-ctcore_app_dev}" postgres sh -eu -c '
    [ "$DB_RUNTIME_USER" != "$POSTGRES_USER" ] || { echo "Runtime e migração precisam de usuários diferentes." >&2; exit 1; }
    psql -X -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 \
      -v runtime_user="$DB_RUNTIME_USER" -v runtime_password="$DB_RUNTIME_PASSWORD"
  ' < scripts/prepare-runtime-db.sql
