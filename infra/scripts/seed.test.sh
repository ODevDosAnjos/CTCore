#!/usr/bin/env bash
# Prova de seed.sh (só o banco local; --url recusado sem tocar em banco nenhum, #1243) com psql e docker simulados.
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/seed.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
# psql simulado: só registra a chamada, para provar que o seed.sh não usa o psql da máquina.
cat > "$tmp/bin/psql" <<'F'
#!/usr/bin/env bash
echo "psql $*" >> "$LOG"
F
cat > "$tmp/bin/docker" <<'F'
#!/usr/bin/env bash
echo "docker $*" >> "$LOG"
case "$*" in *to_regclass*) echo t ;; *"select count"*) echo 2 ;; esac
F
chmod +x "$tmp/bin/psql" "$tmp/bin/docker"

run() { # nome, código esperado, args...
  nome="$1"; esperado="$2"; shift 2
  export LOG="$tmp/log"; : > "$LOG"
  code=0; PATH="$tmp/bin:$PATH" bash "$script" "$@" >"$tmp/out" 2>&1 || code=$?
  [ "$code" = "$esperado" ] || { echo "FALHOU $nome: código $code, esperado $esperado"; cat "$tmp/out"; exit 1; }
}

# #1243: quem ainda chamar com --url é recusado antes de qualquer chamada a banco, e a URL (que tem senha) não é repetida.
url="postgres://u:p@h.example.test/ctcore_hml"
recusa() { # nome, args...
  nome="$1"; shift; run "$nome" 2 "$@"
  [ ! -s "$LOG" ] || { echo "FALHOU $nome: chamou o banco"; cat "$LOG"; exit 1; }
  grep -q 'docs/operacao/homologacao.md' "$tmp/out" || { echo "FALHOU $nome: sem o caminho certo"; cat "$tmp/out"; exit 1; }
  ! grep -q 'postgres://' "$tmp/out" || { echo "FALHOU $nome: mostrou a URL"; exit 1; }
  echo "ok  $nome recusado sem tocar no banco"
}
recusa "--url" --url "$url"
recusa "--url sem valor" --url
recusa "--url=" "--url=$url"

run "local" 0
grep -q '^docker compose' "$LOG" && ! grep -q '^psql' "$LOG" || { echo "FALHOU: o local deveria usar o docker"; cat "$LOG"; exit 1; }
echo "ok  sem argumentos usa o PostgreSQL do compose"
total="$(ls "$(dirname "$script")/../seed"/*.sql | grep -c .)"
[ "$(grep -c -e '--single-transaction' "$LOG")" = "$total" ] || { echo "FALHOU: esperava $total arquivos aplicados"; cat "$LOG"; exit 1; }
grep -q 'Aplicando seed/25-duas-etapas-local.sql' "$tmp/out" || { echo "FALHOU: o local pulou o -local.sql"; exit 1; }
! grep -q -i 'truncate' "$LOG" || { echo "FALHOU: o seed local apaga"; cat "$LOG"; exit 1; }
echo "ok  local aplica $total arquivos, com os -local, sem apagar"

run "uso" 2 --foo
[ ! -s "$LOG" ] || { echo "FALHOU: argumento inválido chamou o banco"; cat "$LOG"; exit 1; }
echo "ok  argumento inválido"
