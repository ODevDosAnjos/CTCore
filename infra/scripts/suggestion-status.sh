#!/usr/bin/env bash
# Contingência: o caminho normal é Plataforma › Sugestões (issue 800, RF-PNL-13); este script muda a situação de uma sugestão (issue 797, RF-AJU-06, D5) com o papel administrativo se o painel estiver fora.
# Uso: suggestion-status.sh <id> <RECEIVED|IN_REVIEW|PLANNED|DONE|WONT_DO> [--url <conexão>]
# Sem --url: PostgreSQL do docker-compose local. Com --url: banco remoto pelo psql da máquina; recusa URL com "prod" no host ou no banco.
set -euo pipefail
cd "$(dirname "$0")/.."

usage() { echo "Uso: suggestion-status.sh <id> <RECEIVED|IN_REVIEW|PLANNED|DONE|WONT_DO> [--url <conexão>]" >&2; exit 2; }
id="${1:-}"; status="${2:-}"; url=""
[ $# -eq 2 ] || { [ $# -eq 4 ] && [ "${3}" = "--url" ] && url="${4}" && [ -n "$url" ]; } || usage
printf '%s' "$id" | grep -Eq '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' || { echo "Id inválido: use o uuid da sugestão." >&2; exit 2; }
case "$status" in RECEIVED|IN_REVIEW|PLANNED|DONE|WONT_DO) ;; *) echo "Situação inválida: $status" >&2; exit 2 ;; esac

export PGCLIENTENCODING=UTF8
sql="update suggestion set status = '$status', updated_at = now() where id = '$id'::uuid"
if [ -n "$url" ]; then
  alvo="${url#*://}"; alvo="${alvo##*@}"
  case "$(printf '%s' "$alvo" | tr 'A-Z' 'a-z')" in
    *prod*) echo "Recusado: a URL parece de produção (host ou banco com 'prod'). Nada foi alterado." >&2; exit 1 ;;
  esac
  rows="$(psql -v ON_ERROR_STOP=1 -tA -d "$url" -c "$sql")"
else
  rows="$(docker compose -f docker-compose.yml exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tA -c "$1"' sh "$sql")"
fi
case "$rows" in "UPDATE 1") echo "Sugestão $id: $status" ;; *) echo "Nenhuma sugestão com esse id. Nada foi alterado." >&2; exit 1 ;; esac
