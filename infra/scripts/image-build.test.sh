#!/usr/bin/env bash
# Prova de image-build.sh com docker simulado (#1193): repete, troca de espelho e reprova depois da 3ª.
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/image-build.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
cat > "$tmp/bin/docker" <<'F'
#!/usr/bin/env bash
echo "$*" >> "$LOG"
[ "$(wc -l < "$LOG")" -gt "$FALHAS" ]
F
chmod +x "$tmp/bin/docker"
export LOG="$tmp/log" IMAGE_BUILD_ESPERA=0

check() { # nome, falhas antes de passar, código esperado, chamadas esperadas, trecho da última chamada, argumento
  export FALHAS="$2"; : > "$LOG"; code=0
  PATH="$tmp/bin:$PATH" bash "$script" $6 >"$tmp/out" 2>&1 || code=$?
  [ "$code" = "$3" ] && [ "$(wc -l < "$LOG")" = "$4" ] && [[ "$(tail -n1 "$LOG")" == *"$5"* ]] \
    || { echo "FALHOU $1: código $code"; cat "$LOG" "$tmp/out"; exit 1; }
  echo "ok  $1"
}
check "passa na primeira"        0 0 1 "BASE_REGISTRY=public.ecr.aws/docker/library -t ctcore-backend -f backend/Dockerfile ." backend
check "2ª tentativa, outro espelho" 1 0 2 "BASE_REGISTRY=mirror.gcr.io/library -t ctcore-frontend frontend" frontend
check "passa na terceira"        2 0 3 "BASE_REGISTRY=public.ecr.aws" backend
check "reprova depois da 3ª"     9 1 3 "" backend
check "argumento inválido"       0 2 0 "" outra
