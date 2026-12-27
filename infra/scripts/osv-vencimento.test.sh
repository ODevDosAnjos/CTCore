#!/usr/bin/env bash
# Prova de osv-vencimento.sh com data fixa e `gh` falso (RNF-35, #1202).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; script="$here/osv-vencimento.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
# Guarda as issues criadas em $GH_DIR/titulos, para a segunda execução enxergar a primeira.
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
case "$*" in
  *"/issues?"*) [ -z "${GH_FALHA_LISTA:-}" ] || exit 1; cat "$GH_DIR/titulos" ;;
  *"/milestones?"*) [ -z "${GH_FALHA_MARCO:-}" ] || exit 1; printf '%s\n' "${GH_MARCOS:-}" ;;
  "issue create"*)
    [ -z "${GH_FALHA_CRIA:-}" ] || exit 1
    printf '%s\n' "$@" > "$GH_DIR/args"
    while [ $# -gt 0 ]; do
      case "$1" in --title) echo "$2" >> "$GH_DIR/titulos" ;; --body-file) cp "$2" "$GH_DIR/corpo" ;; esac
      shift
    done ;;
  *) echo "gh inesperado: $*" >&2; exit 9 ;;
esac
GH
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" GH_DIR="$tmp"

falha() { echo "FALHOU $1"; echo "${out:-}"; exit 1; }
toml() { # data, motivo (vazio = linha ausente) -> acrescenta uma exceção
  echo '[[IgnoredVulns]]'; echo "id = \"${3:-GHSA-aaaa}\""
  [ -z "$1" ] || echo "ignoreUntil = $1"
  [ -z "$2" ] || echo "reason = \"$2\""
}
check() { # nome, código esperado, trecho esperado na saída, argumentos extras
  local name="$1" want="$2" text="$3" code=0; shift 3
  out="$(bash "$script" "$tmp/osv.toml" "$@" 2>&1)" || code=$?
  [ "$code" = "$want" ] || falha "$name: código $code, esperado $want"
  grep -qF -- "$text" <<<"$out" || falha "$name: saída sem '$text'"
  echo "ok  $name"
}
zera() { : > "$tmp/titulos"; rm -f "$tmp/args" "$tmp/corpo"; }
nada() { [ ! -e "$tmp/args" ] || falha "$1: criou issue"; echo "ok  $1"; }

# Prazo (CA2): 45 dias antes de 15/03/2027 é 29/01/2027
{ echo '# comentário'; echo; toml 2027-03-15 "motivo (#1)"; } > "$tmp/osv.toml"
HOJE=2027-01-28 check "46 dias antes"      0 "Nenhuma exceção"
HOJE=2027-01-29 check "45 dias antes"      0 "\`GHSA-aaaa\` vence em 15/03/2027: motivo (#1)"
HOJE=2027-03-15 check "no dia"             0 "venceu em 15/03/2027"
HOJE=2027-04-01 check "já vencida"         0 "venceu em 15/03/2027"
HOJE=2027-02-20 DIAS=10 check "DIAS menor" 0 "Nenhuma exceção"
HOJE=29/01/2027 check "HOJE inválido"      1 "HOJE inválido"

# Formato (CA4)
export HOJE=2026-12-27
toml "" "motivo (#1)" > "$tmp/osv.toml";            check "sem data"        1 "GHSA-aaaa sem ignoreUntil"
toml 15/03/2027 "motivo (#1)" > "$tmp/osv.toml";    check "data errada"     1 "GHSA-aaaa sem ignoreUntil"
toml 2027-02-31 "motivo (#1)" > "$tmp/osv.toml";    check "dia inexistente" 1 "GHSA-aaaa sem ignoreUntil"
toml 2027-03-15 "" > "$tmp/osv.toml";               check "sem motivo"      1 "GHSA-aaaa sem reason"
toml 2027-03-15 "sem numero" > "$tmp/osv.toml";     check "sem issue"       1 "GHSA-aaaa sem reason"
{ toml "" "a (#1)"; toml 2027-03-15 "b (#2)" GHSA-bbbb; } > "$tmp/osv.toml"; check "a data da segunda não vale para a primeira" 1 "GHSA-aaaa sem ignoreUntil"
{ toml 2027-03-15 "a (#1)"; echo '[[PackageOverrides]]'; } > "$tmp/osv.toml"; check "seção desconhecida" 1 "linha 5: não reconheço"
echo '[[ IgnoredVulns ]]' > "$tmp/osv.toml";        check "bloco escrito de outro jeito" 1 "não reconheço"
: > "$tmp/osv.toml";                                check "sem exceções"    0 "Nenhuma exceção"

# Issue (CA3)
{ toml 2027-03-20 "outro (#2)" GHSA-bbbb; toml 2027-03-15 "motivo (#1)"; toml 2027-12-31 "longe (#3)" GHSA-cccc; } > "$tmp/osv.toml"
export HOJE=2027-02-05
zera; check "sem --issue só mostra" 0 "GHSA-aaaa"; nada "sem --issue não cria"
zera; HOJE=2026-12-27 check "fora do prazo" 0 "Nenhuma exceção" --issue; nada "fora do prazo não cria"
zera; GH_MARCOS=$'1.0\nManutenção · Dívida técnica' check "cria a issue" 0 "GHSA-aaaa" --issue
grep -qxF "Técnica: exceções do OSV vencem em 15/03/2027" "$tmp/args" || falha "título com a data mais próxima"
[ "$(grep -A1 -xF -- --label "$tmp/args" | grep -vxE -- '--(label)?' | tr '\n' ,)" = "técnica,back-end,módulo: técnica," ] || falha "etiquetas"
grep -qxF "Manutenção · Dívida técnica" "$tmp/args" || falha "marco"
grep -qF "\`GHSA-aaaa\` vence em 15/03/2027: motivo (#1)" "$tmp/corpo" || falha "corpo com a exceção"
grep -qF "\`GHSA-bbbb\` vence em 20/03/2027: outro (#2)" "$tmp/corpo" || falha "corpo com a segunda"
! grep -qE '@|GHSA-cccc' "$tmp/corpo" || falha "corpo com menção ou com exceção longe do prazo"
echo "ok  título, etiquetas, marco e corpo"
rm "$tmp/args"; check "segunda execução" 0 "Já há uma issue de aviso aberta" --issue; nada "segunda execução não cria outra"
zera; check "marco inexistente" 0 "GHSA-aaaa" --issue
[ -e "$tmp/args" ] && ! grep -qxF -- --milestone "$tmp/args" || falha "marco inexistente"
zera; GH_FALHA_MARCO=1 check "falha ao ler os marcos" 0 "GHSA-aaaa" --issue; [ -e "$tmp/args" ] || falha "falha ao ler os marcos não cria"
zera; GH_FALHA_LISTA=1 check "falha ao listar" 1 "::error::não consegui listar" --issue; nada "falha ao listar não cria"
zera; GH_FALHA_CRIA=1 check "falha ao criar" 1 "::error::não consegui criar a issue" --issue

# O arquivo do repositório, com data fixa: só o formato pode reprovar
cp "$here/../../osv-scanner.toml" "$tmp/osv.toml"
HOJE=2000-01-01 check "osv-scanner.toml do repositório" 0 "Nenhuma exceção"
