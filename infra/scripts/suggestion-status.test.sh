#!/usr/bin/env bash
# Prova de suggestion-status.sh (validação, trava de produção e o comando enviado) com psql simulado.
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/suggestion-status.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
cat > "$tmp/bin/psql" <<'F'
#!/usr/bin/env bash
echo "psql $*" >> "$LOG"
echo "${FAKE_ROWS:-UPDATE 1}"
F
chmod +x "$tmp/bin/psql"
id="0a1b2c3d-0000-4000-8000-000000000001"
run() { # nome, código esperado, args...
  nome="$1"; esperado="$2"; shift 2
  export LOG="$tmp/log"; : > "$LOG"
  code=0; PATH="$tmp/bin:$PATH" bash "$script" "$@" >"$tmp/out" 2>&1 || code=$?
  [ "$code" = "$esperado" ] || { echo "FALHOU $nome: código $code, esperado $esperado"; cat "$tmp/out"; exit 1; }
  echo "ok  $nome"
}
run "situação fora das cinco" 2 "$id" OPEN
run "id que não é uuid" 2 "x'; drop table suggestion; --" DONE
run "sem argumentos" 2
run "produção recusada" 1 "$id" DONE --url "postgres://u:p@db.prod.example.test/ctcore"
[ ! -s "$LOG" ] || { echo "FALHOU: chamou o banco de produção"; exit 1; }
run "muda a situação" 0 "$id" IN_REVIEW --url "postgres://u:p@h.example.test/ctcore"
grep -q "status = 'IN_REVIEW'" "$LOG" || { echo "FALHOU: comando sem a situação"; exit 1; }
FAKE_ROWS="UPDATE 0" run "id que não existe" 1 "$id" DONE --url "postgres://u:p@h.example.test/ctcore"
