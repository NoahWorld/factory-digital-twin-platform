#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 1 ]]; then echo "Usage: $0 NEW_OUTPUT_DIRECTORY" >&2; exit 2; fi
deployment=$(cd "$(dirname "$0")" && pwd)
platform=$(cd "$deployment/../.." && pwd)
backend=$(cd "${TWIN_BACKEND_DIR:-$platform/../factory-digital-twin-backend}" && pwd)
arch=${TARGET_ARCH:-amd64}
case "$arch" in amd64|arm64) ;; *) echo "Unsupported image architecture: $arch" >&2; exit 2;; esac
mkdir -p "$(dirname "$1")"
output=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
if [[ -e "$output" ]]; then echo "Output directory already exists: $output" >&2; exit 1; fi
work=$(mktemp -d "$(dirname "$output")/.dtwin-build.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
bundle=$work/package
mkdir -p "$bundle/images" "$work/web"
web_rev=$(git -C "$platform" rev-parse HEAD)
backend_rev=$(git -C "$backend" rev-parse HEAD)
for source_dir in "$platform" "$backend"; do
  git -C "$source_dir" diff --quiet HEAD -- apps/web shared pnpm-lock.yaml package.json src engineering meshopt pom.xml Dockerfile.runtime deploy/standalone deploy/server/verify.mjs || {
    echo "Commit application changes before labelling a release: $source_dir" >&2; exit 1;
  }
done

cd "$platform"
pnpm install --frozen-lockfile
VITE_API_BASE_URL=. pnpm --filter @factory-twin/web run build --base=./
cp -R apps/web/dist "$work/web/dist"
# Use predictable permissions in the public web root, including assets copied from private source files.
chmod -R u=rwX,go=rX "$work/web/dist"
cp "$deployment/nginx.conf" "$work/web/"

# Prefer an already fetched image of the requested architecture.
official_image() {
  local source="registry-1.docker.io/$1" found
  found=$(docker image ls -q "$source")
  if [[ -z "$found" || $(docker image inspect --format '{{.Architecture}}' "$found") != "$arch" ]]; then
    docker pull --platform "linux/$arch" "$source" >&2
  fi
  docker image inspect --format '{{.Id}}' "$source"
}
tag_image() {
  local name=$1 source=$2 image_id
  image_id=$(docker image inspect --format '{{.Id}}' "$source")
  local short_id=${image_id#sha256:}
  local tag="kingdom-dtwin/$name:${short_id:0:12}-$arch"
  docker tag "$image_id" "$tag"
  printf '%s' "$tag"
}
export_image() {
  local key=$1 component=$2 source=$3 tag
  tag=$(tag_image "$component" "$source")
  printf '%s=%s\n' "$key" "$tag" >> "$bundle/release.env"
  echo "Exporting $tag"
  docker image save "$tag" | gzip -1n > "$bundle/images/$component.tar.gz"
}
printf 'IMAGE_ARCH=%s\nWEB_REVISION=%s\nBACKEND_REVISION=%s\n' "$arch" "$web_rev" "$backend_rev" > "$bundle/release.env"

if [[ -n "${DTWIN_VERIFIED_BACKEND_IMAGE:-}" ]]; then
  backend_image=$DTWIN_VERIFIED_BACKEND_IMAGE
  metadata=$(docker image inspect --format '{{.Architecture}} {{index .Config.Labels "org.opencontainers.image.revision"}}' "$backend_image")
  [[ "$metadata" = "$arch $backend_rev" ]] || { echo "Prebuilt backend does not match the architecture and Git revision." >&2; exit 1; }
  # Compare the actual application and conversion workers inside the reused image.
  python3 - "$backend" "$backend_image" "$arch" <<'PY'
import hashlib, pathlib, subprocess, sys
root, image, arch = pathlib.Path(sys.argv[1]), *sys.argv[2:]
sources = {"backend.jar": "target/backend-0.1.0.jar", "meshopt/worker.mjs": "meshopt/worker.mjs"}
tracked = subprocess.check_output(["git", "-C", str(root), "ls-files", "engineering"], text=True).splitlines()
sources.update((path, path) for path in tracked)
args = ["docker", "run", "--rm", "--network", "none", "--platform", f"linux/{arch}", "--entrypoint", "sha256sum", image]
contents = subprocess.check_output(args + ["/app/" + path for path in sources], text=True).splitlines()
for line in contents:
    digest, path = line.split(None, 1)
    if hashlib.sha256((root / sources[path.removeprefix("/app/")]).read_bytes()).hexdigest() != digest:
        raise SystemExit("Prebuilt backend content mismatch for " + path)
PY
else
  (cd "$backend" && "${MAVEN_EXECUTABLE:-mvn}" -B -ntp clean verify)
  backend_image="kingdom-dtwin/build-backend:$backend_rev-$arch"
  docker build --platform "linux/$arch" --label "org.opencontainers.image.revision=$backend_rev" -f "$backend/Dockerfile.runtime" -t "$backend_image" "$backend"
fi
export_image BACKEND_IMAGE backend "$backend_image"
nginx=$(tag_image build-nginx "$(official_image library/nginx:1.28-alpine)")
web_image="kingdom-dtwin/build-web:$web_rev-$arch"
docker build --platform "linux/$arch" -f "$deployment/Dockerfile.web" --build-arg "NGINX_IMAGE=$nginx" --build-arg "WEB_REVISION=$web_rev" -t "$web_image" "$work/web"
export_image WEB_IMAGE web "$web_image"
export_image POSTGRES_IMAGE postgres "$(official_image library/postgres:17-alpine)"
export_image VALKEY_IMAGE valkey "$(official_image valkey/valkey:8.1.3-alpine)"
export_image STORAGE_IMAGE storage "$(official_image chrislusf/seaweedfs:4.47)"
cp "$deployment"/{compose.yaml,install.sh,instance.py,gateway.locations.conf.example,README.md} "$bundle/"
cp "$platform/docs/industrial-sources.md" "$bundle/"
cp "$platform/deploy/server/verify.mjs" "$bundle/verify.mjs"
(
  cd "$bundle"
  python3 - <<'PY'
import hashlib, pathlib
files = sorted(path for path in pathlib.Path(".").rglob("*") if path.is_file())
with open("SHA256SUMS", "x") as manifest:
    for path in files:
        with path.open("rb") as source:
            hasher = hashlib.sha256()
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                hasher.update(chunk)
        manifest.write(f"{hasher.hexdigest()}  {path}\n")
PY
)
mv "$bundle" "$output"
echo "Offline deployment package: $output"
