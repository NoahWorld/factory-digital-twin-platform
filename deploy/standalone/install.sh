#!/usr/bin/env bash
set -euo pipefail
if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "Usage: ./install.sh PUBLIC_URL [LOCAL_HTTP_PORT]" >&2
  exit 2
fi
cd "$(dirname "$0")"
umask 077
exec 9>.install.lock
flock -n 9 || { echo "Another installation is running in this directory." >&2; exit 1; }
sha256sum --check --strict SHA256SUMS
docker compose version
docker info >/dev/null
source ./release.env
machine=$(uname -m)
case "$machine" in x86_64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; *) echo "Unsupported host: $machine" >&2; exit 1 ;; esac
[[ "$arch" = "$IMAGE_ARCH" ]] || { echo "This bundle targets $IMAGE_ARCH, host is $arch." >&2; exit 1; }
project=kingdom-dtwin
if [[ ! -e .env && -n "$(docker volume ls -q --filter label=com.docker.compose.project=$project)" ]]; then
  echo "Existing data volumes found. Restore the instance .env before installing." >&2
  exit 1
fi
python3 instance.py configure "$@"
compose=(docker compose --project-name "$project" --env-file .env --env-file release.env -f compose.yaml)
"${compose[@]}" config --quiet
for component in backend web postgres valkey storage; do
  key=${component^^}_IMAGE
  tag=${!key}
  allowed=$(python3 instance.py image-ids "images/$component.tar.gz" "$tag")
  current=$(docker image ls --no-trunc -q "$tag")
  if ! grep -Fxq "$current" <<< "$allowed"; then
    gzip -dc "images/$component.tar.gz" | docker image load
  fi
  actual=$(docker image inspect --format '{{.Id}}' "$tag")
  platform=$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$tag")
  if [[ "$platform" != "linux/$arch" ]] || ! grep -Fxq "$actual" <<< "$allowed"; then
    echo "Incorrect image for $component: $platform $actual." >&2
    exit 1
  fi
done
if ! "${compose[@]}" up --detach --wait --wait-timeout 240; then
  "${compose[@]}" ps --all
  exit 1
fi
python3 instance.py bootstrap
"${compose[@]}" ps
