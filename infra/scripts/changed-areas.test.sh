#!/usr/bin/env bash
# Prova de changed-areas.sh em repositório temporário (RNF-35, CA2, CA3).
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/changed-areas.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
git init -q . && git config user.email t@t && git config user.name t
mkdir -p backend frontend docs .github docs
mkdir -p infra/seed; for f in backend/a frontend/a infra/seed/x.sql docs/openapi.yaml docs/x.md .github/w \
  backend/src/main/A.java backend/src/test/A.java backend/src/test/resources/permission-table.csv \
  docs/especificacao/02-contas-e-acesso.md docs/design/README.md docs/especificacao/03-auditoria-e-lgpd.md \
  docs/operacao/incidente-de-seguranca.md infra/storage/s3.json .dockerignore \
  infra/docker-compose.yml infra/scripts/prepare-runtime-db.sh infra/scripts/prepare-runtime-db.sql infra/scripts/declarar-homologacao.sql infra/scripts/partes-it.sh backend/src/test/resources/class-names.json; do mkdir -p "$(dirname "$f")"; echo 0 > "$f"; done
git add . && git commit -qm base

check() { # nome, arquivo alterado, alvo, esperado
  git checkout -q -B t HEAD~0 2>/dev/null || true
  echo 1 >> "$2"; git commit -qam c
  got="$(bash "$script" HEAD~1 HEAD "$3" | tr '\n' ' ')"
  git reset -q --hard HEAD~1
  [ "$got" = "$4 " ] || { echo "FALHOU $1: obtido '$got', esperado '$4'"; exit 1; }
  echo "ok  $1"
}
check "só frontend"       frontend/a        dev  "backend=false frontend=true frontend_tests=true"
check "só backend"        backend/a         dev  "backend=true frontend=false frontend_tests=false"
check "só docs"           docs/x.md         dev  "backend=false frontend=false frontend_tests=false"
check "seed de homologação" infra/seed/x.sql dev "backend=true frontend=false frontend_tests=true"
check "openapi"           docs/openapi.yaml dev  "backend=true frontend=true frontend_tests=true"
check "workflow"          .github/w         dev  "backend=true frontend=true frontend_tests=true"
check "divisão dos *IT"  infra/scripts/partes-it.sh dev "backend=true frontend=true frontend_tests=true"
check "main sem diferença" docs/x.md        main "backend=true frontend=true frontend_tests=true"
# Arquivos lidos por testes do front (#1144)
check "código do back-end" backend/src/main/A.java dev "backend=true frontend=false frontend_tests=true"
check "outro teste do back-end" backend/src/test/A.java dev "backend=true frontend=false frontend_tests=false"
check "tabela de permissões" backend/src/test/resources/permission-table.csv dev "backend=true frontend=false frontend_tests=true"
check "casos de nome de turma" backend/src/test/resources/class-names.json dev "backend=true frontend=false frontend_tests=true"
check "especificação 02"  docs/especificacao/02-contas-e-acesso.md dev "backend=false frontend=false frontend_tests=true"
check "README do design"  docs/design/README.md dev "backend=false frontend=false frontend_tests=true"

# Arquivos de fora de backend/ lidos por testes do back-end ou pela imagem dele (#1193)
check "especificação 03"  docs/especificacao/03-auditoria-e-lgpd.md dev "backend=true frontend=false frontend_tests=false"
check "roteiro de incidente" docs/operacao/incidente-de-seguranca.md dev "backend=true frontend=false frontend_tests=false"
check "armazenamento S3"  infra/storage/s3.json dev "backend=true frontend=false frontend_tests=false"
check "dockerignore da raiz" .dockerignore dev "backend=true frontend=false frontend_tests=false"
# Arquivos que sobem o banco da fumaça (#1194)
check "compose do ambiente" infra/docker-compose.yml dev "backend=true frontend=false frontend_tests=false"
check "declaração de homologação" infra/scripts/declarar-homologacao.sql dev "backend=true frontend=false frontend_tests=false"
check "papéis do banco"   infra/scripts/prepare-runtime-db.sh dev "backend=true frontend=false frontend_tests=false"
check "papéis do banco (SQL)" infra/scripts/prepare-runtime-db.sql dev "backend=true frontend=false frontend_tests=false"

# Arquivo movido conta na pasta de origem (#1193)
moved() { # nome, arquivo movido para docs/, esperado
  git mv "$2" docs/movido && git commit -qm m
  got="$(bash "$script" HEAD~1 HEAD dev | tr '\n' ' ')"
  git reset -q --hard HEAD~1
  [ "$got" = "$3 " ] || { echo "FALHOU $1: obtido '$got', esperado '$3'"; exit 1; }
  echo "ok  $1"
}
moved "frontend movido para fora" frontend/a "backend=false frontend=true frontend_tests=true"
moved "backend movido para fora"  backend/a  "backend=true frontend=false frontend_tests=false"

# Lista maior que o buffer do pipe (64 KiB): os acertos vêm primeiro e o resto não pode apagá-los.
mkdir zz; for i in {1..1000}; do printf -v n '%0150d' "$i"; : > "zz/$n"; done
echo 1 >> backend/a; echo 1 >> frontend/a; git add . && git commit -qm grande
got="$(bash "$script" HEAD~1 HEAD dev | tr '\n' ' ')"
[ "$got" = "backend=true frontend=true frontend_tests=true " ] || { echo "FALHOU lista grande: obtido '$got', esperado 'backend=true frontend=true frontend_tests=true'"; exit 1; }
echo "ok  lista grande"
