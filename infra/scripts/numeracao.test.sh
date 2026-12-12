#!/usr/bin/env bash
# Prova de numeracao.sh com árvores montadas à mão (#932).
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/numeracao.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

check() { # nome, código esperado, trecho esperado na saída, arquivos...
  local nome="$1" esperado="$2" trecho="$3"; shift 3
  local raiz="$tmp/$nome" f code=0 out
  mkdir -p "$raiz/backend/src/main/resources/db/migration" "$raiz/infra/seed"
  for f in "$@"; do : > "$raiz/$f"; done
  out="$(bash "$script" "$raiz" 2>&1)" || code=$?
  [ "$code" = "$esperado" ] || { echo "FALHOU $nome: código $code, esperado $esperado"; echo "$out"; exit 1; }
  case "$out" in *"$trecho"*) ;; *) echo "FALHOU $nome: saída sem '$trecho'"; echo "$out"; exit 1 ;; esac
  echo "ok  $nome"
}
m=backend/src/main/resources/db/migration
check "sem-repeticao"  0 "Numeração sem repetição" $m/V4__a.sql $m/V5__b.sql infra/seed/06-a.sql infra/seed/07-b.sql
check "migracao-igual" 1 "V5__b.sql" $m/V5__a.sql $m/V5__b.sql
check "migracao-zero"  1 "V07__a.sql" $m/V7__a.sql $m/V07__a.sql
check "seed-igual"     1 "07-b.sql" infra/seed/07-a.sql infra/seed/07-b.sql
check "seed-cita-ambos" 1 "07-a.sql" infra/seed/07-a.sql infra/seed/07-b.sql
