#!/usr/bin/env bash
# Divide os testes de integração do back-end (*IT) em partes, para o CI rodar uma por job (#1260).
# Uso: partes-it.sh lista <parte> <total> [raiz]     caminhos das classes da parte, para -Dfailsafe.includesFile
#      partes-it.sh conferir <parte> <total> [raiz]  reprova se alguma classe da parte ficou sem relatório do failsafe
# A divisão alterna as classes em ordem alfabética: classe nova entra sozinha, sem lista para manter.
set -euo pipefail
acao="${1:?lista ou conferir}"; parte="${2:?parte}"; total="${3:?total}"; raiz="${4:-.}"
[[ "$parte" =~ ^[1-9][0-9]*$ && "$total" =~ ^[1-9][0-9]*$ ]] && [ "$parte" -le "$total" ] || { echo "parte inválida: $parte de $total" >&2; exit 2; }
testes="$raiz/backend/src/test/java"; relatorios="$raiz/backend/target/failsafe-reports"

lista() { # os mesmos nomes que o failsafe procura por padrão
  (cd "$testes" && find . -type f \( -name 'IT*.java' -o -name '*IT.java' -o -name '*ITCase.java' \)) | sed 's#^\./##' | LC_ALL=C sort \
    | awk -v p="$parte" -v t="$total" '(NR - 1) % t == p - 1'
}

classes="$(lista)"
[ -n "$classes" ] || { echo "nenhuma classe *IT na parte $parte de $total" >&2; exit 1; }
case "$acao" in
  lista) echo "$classes" ;;
  conferir)
    rodaram=0; faltam=0
    while read -r arquivo; do
      grep -qE '^(public )?abstract class' "$testes/$arquivo" && continue
      classe="${arquivo%.java}"; classe="${classe//\//.}"
      if [ -f "$relatorios/TEST-$classe.xml" ]; then rodaram=$((rodaram + 1)); else echo "não rodou: $classe"; faltam=$((faltam + 1)); fi
    done <<<"$classes"
    echo "parte $parte de $total: $rodaram classes *IT rodaram, $faltam sem relatório"
    [ "$faltam" = 0 ] ;;
  *) echo "ação desconhecida: $acao" >&2; exit 2 ;;
esac
