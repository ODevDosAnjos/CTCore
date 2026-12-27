#!/usr/bin/env bash
# Exceções do osv-scanner.toml: confere o formato e mostra as que estão perto de vencer (RNF-35, #1202).
# Uso: osv-vencimento.sh <osv-scanner.toml> [--issue]
#   sem opção: só confere (CI); reprova exceção sem data, motivo ou número de issue, nunca por vencimento.
#   --issue: havendo exceção perto de vencer, abre uma issue de aviso, se não houver uma aberta (osv-vencimento.yml).
# HOJE (AAAA-MM-DD, padrão a data UTC, a mesma do OSV-Scanner no CI) e DIAS (padrão 45) mudam a conta.
set -euo pipefail
file="${1:?osv-scanner.toml}"; mode="${2:-}"
case "$mode" in ''|--issue) ;; *) echo "opção desconhecida: $mode" >&2; exit 2 ;; esac
hoje="${HOJE:-$(date -u +%F)}"; dias="${DIAS:-45}"
prefix="Técnica: exceções do OSV vencem em "
milestone="Manutenção · Dívida técnica"

erro() { echo "::error::$1"; exit 1; }
valid_date() { [[ "$1" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && [ "$(date -u -d "$1" +%F 2>/dev/null)" = "$1" ]; }
br() { date -u -d "$1" +%d/%m/%Y; }

valid_date "$hoje" || erro "HOJE inválido: use AAAA-MM-DD"
[[ "$dias" =~ ^[0-9]+$ ]] || erro "DIAS inválido: use um número"
[ -r "$file" ] || erro "não consegui ler $file"
limite="$(date -u -d "$hoje + $dias days" +%F)"

# Uma linha por exceção: id, data e motivo separados por "|" (o motivo é o último). Linha que não reconhece vira "?", para nada passar sem conferência.
entries="$(awk '
  function flush() { if (open) print id "|" until "|" reason; id = until = reason = "" }
  function text(s) { sub(/^[^=]*=[ \t]*"/, "", s); sub(/"[ \t]*$/, "", s); return s }
  { sub(/\r$/, "") }
  /^[ \t]*(#.*)?$/ { next }
  /^\[\[IgnoredVulns\]\][ \t]*$/ { flush(); open = 1; next }
  open && /^id[ \t]*=[ \t]*"[^"]*"[ \t]*$/ { id = text($0); next }
  open && /^reason[ \t]*=[ \t]*"[^"]*"[ \t]*$/ { reason = text($0); next }
  open && /^ignoreUntil[ \t]*=/ { until = $0; sub(/^[^=]*=[ \t]*/, "", until); sub(/[ \t]*(#.*)?$/, "", until); next }
  { print "?|" NR "|" $0 }
  END { flush() }' "$file")"

bad=0; due=""
while IFS='|' read -r id until reason; do
  [ -n "$id$until$reason" ] || continue
  if [ "$id" = "?" ]; then echo "::error::$file, linha $until: não reconheço '$reason'"; bad=1; continue; fi
  [ -n "$id" ] || { echo "::error::$file: exceção sem id"; bad=1; }
  valid_date "$until" || { echo "::error::$file: ${id:-exceção} sem ignoreUntil no formato AAAA-MM-DD"; bad=1; }
  [[ "$reason" =~ \#[0-9]+ ]] || { echo "::error::$file: ${id:-exceção} sem reason com o número da issue que a resolve (#123)"; bad=1; }
  if [ "$bad" = 0 ] && [[ ! "$until" > "$limite" ]]; then due+="$until|$id|$reason"$'\n'; fi
done <<<"$entries"
[ "$bad" = 0 ] || exit 1

if [ -z "$due" ]; then echo "Nenhuma exceção do OSV vence até $(br "$limite")."; exit 0; fi
due="$(printf '%s' "$due" | sort)"
lines=""
while IFS='|' read -r until id reason; do
  verb=vence; [[ "$until" > "$hoje" ]] || verb="venceu"
  lines+="- \`$id\` $verb em $(br "$until"): $reason"$'\n'
done <<<"$due"
printf '%s' "$lines"
[ "$mode" = --issue ] || exit 0

# Lista pela API, não pela busca: a busca demora a enxergar issue recém-criada, e a segunda execução abriria outra.
titles="$(gh api --paginate 'repos/{owner}/{repo}/issues?state=open&per_page=100' --jq '.[].title')" \
  || erro "não consegui listar as issues abertas; o aviso de vencimento do OSV não foi criado"
if grep -qF -- "$prefix" <<<"$titles"; then echo "Já há uma issue de aviso aberta."; exit 0; fi

# O marco é opcional: sem ele, a issue nasce assim mesmo.
extra=()
if marcos="$(gh api --paginate 'repos/{owner}/{repo}/milestones?state=open&per_page=100' --jq '.[].title')" && grep -qxF -- "$milestone" <<<"$marcos"; then
  extra=(--milestone "$milestone")
fi

body="$(mktemp)"; trap 'rm -f "$body"' EXIT
{
  echo "Exceções do \`osv-scanner.toml\` que vencem até $(br "$limite"):"
  echo; printf '%s' "$lines"; echo
  echo "Da data em diante, o job \`security\` reprova todo PR enquanto a falha existir na versão usada."
  echo
  echo "**O que fazer:** concluir a issue citada no motivo de cada exceção, que atualiza a biblioteca e tira a exceção. Se não der tempo, conferir de novo se o código usa o recurso afetado e gravar nova data com o motivo."
  echo
  echo "Aberta pela tarefa semanal \`osv-vencimento.yml\`. Se for fechada com a exceção ainda perto de vencer, outra é aberta na semana seguinte."
} > "$body"
title="$prefix$(br "${due%%|*}")"
gh issue create --title "$title" --body-file "$body" --label técnica --label back-end --label "módulo: técnica" "${extra[@]}" \
  || erro "não consegui criar a issue '$title'; confira a permissão issues: write e as etiquetas"
