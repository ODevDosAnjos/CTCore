#!/usr/bin/env bash
# Reprova migração do Flyway (V<n>__) ou seed (NN-) com número repetido (#932).
# Uso: numeracao.sh [raiz do repositório]
set -euo pipefail
raiz="${1:-$(cd "$(dirname "$0")/../.." && pwd)}"

# lista "número arquivo" (número como inteiro, para 07 e 7 colidirem)
migracoes() {
  local f n
  for f in "$raiz"/backend/src/main/resources/db/migration/V*__*.sql; do
    [ -e "$f" ] || continue
    n="$(basename "$f")"; n="${n#V}"; n="${n%%__*}"
    printf '%d %s\n' "$((10#$n))" "${f#"$raiz"/}"
  done
}
seeds() {
  local f n
  for f in "$raiz"/infra/seed/[0-9]*-*.sql; do
    [ -e "$f" ] || continue
    n="$(basename "$f")"; n="${n%%-*}"
    printf '%d %s\n' "$((10#$n))" "${f#"$raiz"/}"
  done
}

falhou=0
conferir() { # tipo, lista "número arquivo"
  local lista="$2" n
  for n in $(printf '%s\n' "$lista" | cut -d' ' -f1 | sort -n | uniq -d); do
    echo "$1 com número $n repetido:"
    printf '%s\n' "$lista" | awk -v n="$n" '$1 == n { print "  " $2 }'
    falhou=1
  done
}
conferir "Migração" "$(migracoes)"
conferir "Seed" "$(seeds)"
[ "$falhou" = 0 ] || exit 1
echo "Numeração sem repetição"
