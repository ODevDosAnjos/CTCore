#!/usr/bin/env bash
# Constrói a imagem de uma pasta e repete quando a construção falha por download (#1193).
# Uso: image-build.sh <backend|frontend>
# O limite de dados do ECR público é por endereço e não passa com espera: a 2ª tentativa usa outro espelho das mesmas imagens.
set -euo pipefail
area="${1:-}"
case "$area" in
  backend) args=(-f backend/Dockerfile .) ;;
  frontend) args=(frontend) ;;
  *) echo "Uso: image-build.sh <backend|frontend>" >&2; exit 2 ;;
esac
cd "$(dirname "$0")/../.."

n=0
for registro in public.ecr.aws/docker/library mirror.gcr.io/library public.ecr.aws/docker/library; do
  n=$((n + 1))
  [ "$n" = 1 ] || sleep $(( (n - 1) * ${IMAGE_BUILD_ESPERA:-30} ))
  docker build --build-arg BASE_REGISTRY="$registro" -t "ctcore-$area" "${args[@]}" && exit 0
  echo "::warning::imagem $area: tentativa $n de 3 falhou ($registro)"
done
exit 1
