#!/bin/zsh
set -eu
cd "$(dirname "$0")"
if [[ ! -s ../.local/online.host || ! -s ../.local/online.token ]]; then
  echo "请先按 online-models/README.md 配置本机连接。" >&2
  exit 1
fi
if /usr/sbin/lsof -nP -iTCP:18335 -sTCP:LISTEN >/dev/null; then
  exec python3 -B - <<'PY'
import json
from pathlib import Path
from urllib.request import ProxyHandler, Request, build_opener

token = Path("../.local/online.token").read_text(encoding="ascii").strip()
request = Request("http://127.0.0.1:18335/catalog", headers={"Authorization": "Bearer " + token})
with build_opener(ProxyHandler({})).open(request, timeout=50) as response:
    print(f"线上模型库已连接，共 {len(json.load(response))} 个模型。无需重复连接。")
PY
fi
echo "正在连接线上模型库。如提示输入 SSH 密码，请在本窗口输入。"
exec python3 -B bridge.py --host "$(<../.local/online.host)" --token-file ../.local/online.token
