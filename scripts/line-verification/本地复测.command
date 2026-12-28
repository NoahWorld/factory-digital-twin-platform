#!/bin/bash
set -euo pipefail
umask 077
here="$(cd "$(dirname "$0")" && pwd)"
mode="${1:---demo}"
case "$mode" in --demo|--check|--all|--stream) ;; *) echo "可用参数 --demo、--check、--all、--stream"; exit 2;; esac
export F="$(cd "$here/../.." && pwd)"
B="$(cd "${TWIN_BACKEND_DIR:-$F/../factory-digital-twin-backend}" && pwd)"
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
if [ -z "${JAVA_HOME:-}" ] && [ -x /opt/homebrew/opt/openjdk@21/bin/java ]; then
  export JAVA_HOME=/opt/homebrew/opt/openjdk@21
fi
if [ -n "${JAVA_HOME:-}" ]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
export NODE_PATH="$F/node_modules:$F/apps/web/node_modules${NODE_PATH:+:$NODE_PATH}"
export LINE_MODEL="${LINE_MODEL:-$F/../SMT-U2折返线/SMT-U2.glb}"
case "$LINE_MODEL" in /*) ;; *) LINE_MODEL="$PWD/$LINE_MODEL";; esac
node -e "require('playwright')"
if [ "$mode" = --all ]; then
  python3 -c 'import PIL'
  blender="${BLENDER:-$(command -v blender || echo /Applications/Blender.app/Contents/MacOS/Blender)}"
  test -x "$blender" || { echo '请设置 BLENDER 为 Blender 可执行文件的完整路径'; exit 2; }
fi
for d in "$F" "$B"; do
  if test "$(git -C "$d" branch --show-current)" != integrated_Plant; then echo "需要先切回 integrated_Plant，当前仓库为 $d"; exit 2; fi
  git -C "$d" log -1 --oneline
done
test -r "$LINE_MODEL" || { echo '未找到 SMT-U2 折返线模型'; exit 1; }
endpoint="${DOCKER_HOST:-$(docker context inspect --format '{{(index .Endpoints "docker").Host}}')}"
case "$endpoint" in unix:///*) ;; *) echo '请使用本机 Docker'; exit 2;; esac
docker info >/dev/null
run=$(mktemp -d "${TMPDIR:-/tmp}/SMT-local.XXXXXXXX")
echo "本次运行目录 $run"
cd "$run"
export TWIN_BACKEND_DIR="$run/java"
mkdir java runtime
cp -R "$B/src" "$B/pom.xml" java/
cp "$here"/runtime/*.cjs "$here/runtime/receiver.html" runtime/
cp "$here/serve.mjs" .
echo "离线构建后端并启动本机临时实例"
(cd java && mvn -q -o -DskipTests package)
node serve.mjs >service.log 2>&1 & pid=$!
cleanup() {
  if kill -0 "$pid" 2>/dev/null; then kill -TERM "$pid"; wait "$pid"; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM
for i in {1..180}; do
  test -s session.json && break
  kill -0 "$pid" 2>/dev/null || break
  sleep 0.5
done
test -s session.json || { tail -15 service.log; echo '临时实例未能启动'; exit 1; }
echo '正在建立 SMT-U2 工程，核对二维、三维配置并配置双向联动'
(cd runtime && node setup.cjs && node restore.cjs && node link.cjs)
case "$mode" in
  --demo) (cd runtime && node tickets.cjs && SHOW_PREVIEW=1 node preview.cjs);;
  --stream) (cd runtime && DEMO=1 node stream.cjs);;
  --check|--all) (cd runtime && node preview.cjs && node touch.cjs && node stream.cjs && node tickets.cjs);;
esac
if test "$mode" = --all; then
  mkdir scale history library clock
  cp "$here"/scale/*.cjs "$here"/scale/verify.py scale/
  cp "$here"/history/*.cjs "$here"/history/verify.py history/
  cp "$here"/library/*.cjs "$here/library/convert.py" library/
  cp "$here/clock/clock.mjs" clock/
  echo '核对班次报告、跨期记录、手工恢复、订单复用'
  (cd history && node capture.cjs && node history.cjs && node inspect.cjs && node orders.cjs && python3 verify.py)
  echo '核对模型库和图标资源'
  (cd library && "$blender" --background --offline-mode --factory-startup --python-exit-code 2 --python convert.py && node library.cjs)
  echo '验证静态阀门图元与三维模型的同屏显示'
  (cd scale && node seed2.cjs && node seed3.cjs && node capture.cjs 2d editor && node capture.cjs 2d && node capture.cjs 3d editor && node capture.cjs 3d && python3 verify.py)
  echo '验证两路采集的时间戳及过期保护'
  (cd clock && node clock.mjs data)
fi
printf "复测结束  %s  本轮记录位于 %s\n" "$mode" "$run"
