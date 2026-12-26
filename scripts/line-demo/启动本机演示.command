#!/bin/bash
# Reuse an existing platform session. Only stop processes launched here.
set -eu
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
cd "$(dirname "$0")/../.."
run=http://127.0.0.1:5173
sources=http://127.0.0.1:18874/sources
model="$PWD/deploy/local/.local/line-demo/SMT-U2.glb"
original="$PWD/../SMT-U2折返线/SMT-U2.glb"
owned=()
cleanup() {
  if (( ! ${#owned[@]} )); then return; fi
  for pid in "${owned[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then kill -TERM "$pid"; fi
  done
  wait
}
trap cleanup EXIT
trap 'exit 0' INT TERM
fetch() { curl --noproxy '*' -fs --max-time 3 "$1"; }
ready() { fetch http://127.0.0.1:18868/status | grep -q '"online": true'; }
wait_ready() {
  for ((i=0;i<90;i++)); do
    if "$1"; then return 0; fi
    if ! kill -0 "$2" 2>/dev/null; then echo "进程已退出，请检查上方日志。"; return 1; fi
    sleep 1
  done
  echo "服务在 90 秒内未就绪，请检查上方日志。"
  return 1
}
portal() { fetch "$sources" | grep -q '运行发布版'; }
for url in "$run" http://127.0.0.1:18080; do
  status=$(curl --noproxy '*' -s --max-time 5 -o /dev/null -w "%{http_code}" "$url/api/v1/auth/me" || true)
  if [[ "$status" != 401 ]]; then echo "请先启动本地平台并检查 $url 的登录接口，当前 HTTP $status。"; exit 1; fi
done
if ! ready; then
  if [[ -z "${LINE_MODEL:-}" && -r "$original" ]]; then export LINE_MODEL="$original"; fi
  node scripts/line-demo/start.mjs &
  owned+=("$!")
  wait_ready ready "$!"
fi
if ! portal; then
  LINE_MODEL="$model" node scripts/line-sources/start.mjs &
  owned+=("$!")
  wait_ready portal "$!"
fi
echo "本机运行台 $run/#/plant-lines?demo=u2"
echo "工程发布与数据接入 $sources"
if [[ "${LINE_NO_OPEN:-0}" != 1 ]]; then open "$run/#/plant-lines?demo=u2"; fi
if (( ${#owned[@]} )); then
  echo "请保留此窗口。按 Ctrl+C 可结束本次启动的模拟服务。"
  while sleep 3; do
    for pid in "${owned[@]}"; do
      if ! kill -0 "$pid" 2>/dev/null; then echo "模拟服务已退出，请检查上方日志。"; exit 1; fi
    done
  done
fi
