#!/usr/bin/env bash
# Prova de partes-it.sh (#1260): toda classe em exatamente uma parte, e classe que não rodou reprova.
set -euo pipefail
aqui="$(cd "$(dirname "$0")" && pwd)"; script="$aqui/partes-it.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
falha() { echo "FALHOU $1"; exit 1; }

# No repositório de verdade: a soma das 3 partes é a lista inteira, sem repetição.
raiz="$aqui/../.."
todas="$(cd "$raiz/backend/src/test/java" && find . -name '*IT.java' -o -name 'IT*.java' -o -name '*ITCase.java' | sed 's#^\./##' | LC_ALL=C sort)"
soma="$(for p in 1 2 3; do bash "$script" lista "$p" 3 "$raiz"; done | LC_ALL=C sort)"
[ "$todas" = "$soma" ] || falha "as 3 partes não somam a lista inteira"
echo "ok  as 3 partes somam as $(wc -l <<<"$todas") classes, sem repetição"

mkdir -p "$tmp/backend/src/test/java/a" "$tmp/backend/target/failsafe-reports"
for c in AIT BIT CIT DIT; do echo "class $c {}" > "$tmp/backend/src/test/java/a/$c.java"; done
echo "public abstract class BaseIT {}" > "$tmp/backend/src/test/java/a/BaseIT.java"
echo "class XTest {}" > "$tmp/backend/src/test/java/a/XTest.java"
[ "$(bash "$script" lista 1 2 "$tmp" | tr '\n' ' ')" = "a/AIT.java a/BaseIT.java a/DIT.java " ] || falha "divisão alternada"
echo "ok  divisão alternada, sem os *Test"
touch "$tmp/backend/target/failsafe-reports/TEST-a.AIT.xml"
out="$(bash "$script" conferir 1 2 "$tmp")" && falha "classe sem relatório deveria reprovar"
[[ "$out" == *"não rodou: a.DIT"* && "$out" != *BaseIT* ]] || falha "saída da conferência: $out"
touch "$tmp/backend/target/failsafe-reports/TEST-a.DIT.xml"
bash "$script" conferir 1 2 "$tmp" >/dev/null || falha "com todos os relatórios deveria passar"
echo "ok  classe que não rodou reprova; classe abstrata não conta"
bash "$script" lista 4 3 "$tmp" 2>/dev/null && falha "parte fora do total"
bash "$script" lista 5 5 "$tmp" >/dev/null || falha "quinta parte"
bash "$script" lista 6 6 "$tmp" 2>/dev/null && falha "parte vazia"
echo "ok  parte inválida ou vazia reprova"
