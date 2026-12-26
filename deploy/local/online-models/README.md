# 本机读取线上模型

本机 Docker Desktop 的 Java API 使用可选 Compose 配置。启用后，`local` 租户的资源库、3D 编辑器和 2D 模型组件仅从线上目录选择模型。旧项目继续按原 ID 读取已有模型。图片、音视频、项目数据库及其他租户沿用原配置。

## 日常使用

双击本目录的 `connect.command`，按终端提示登录 SSH，出现模型数量后保持窗口打开。已连接时再次运行会检查目录，不会重复登录。SSH 中断或电脑重启后重新运行脚本，刷新资源库。退出可按 Ctrl+C。重启原 API 容器会保留配置，若用默认 Compose 重建过容器，需要重新应用下方的覆盖配置。

## 首次配置或重建 API

SSH 主机须已验证主机密钥，具有 Python 3、boto3 和读取现有 MinIO 容器配置的权限。主机名和本地鉴权令牌仅存于忽略目录。不要把 SSH 密码或 MinIO 密钥写入文件。

在平台仓库根目录运行以下命令，`TWIN_BACKEND_DIR` 指向配套 Java 仓库，`LOCAL` 指向当前项目实际使用且已有 `.env` 的本地部署目录。使用原有数据库的场合不要重新初始化。

```sh
umask 077
mkdir -p deploy/local/.local
printf '%s\n' "${MODEL_SSH_HOST:?设置为用户@主机}" > deploy/local/.local/online.host
test -s deploy/local/.local/online.token || openssl rand -hex 32 > deploy/local/.local/online.token
deploy/local/online-models/connect.command
```

在另一个终端从同一仓库根目录执行。已有本地镜像且后端未变时，可跳过验证和构建两步。

```sh
export TWIN_BACKEND_DIR="${TWIN_BACKEND_DIR:?设置 Java 仓库绝对路径}"
export LOCAL="${LOCAL:?设置已有部署目录绝对路径}"
pnpm backend:verify && docker build -t factory-twin-backend:integrated-plant-online -f "$TWIN_BACKEND_DIR/Dockerfile.runtime" "$TWIN_BACKEND_DIR"
export TWIN_ONLINE_MODELS_TOKEN="$(cat deploy/local/.local/online.token)"
docker compose --project-directory "$LOCAL" --env-file "$LOCAL/.env" \
  -f "$PWD/deploy/local/compose.yml" -f "$PWD/deploy/local/prebuilt.yml" \
  -f "$PWD/deploy/local/online-models/compose.yml" up -d --no-build --no-deps --pull never api
unset TWIN_ONLINE_MODELS_TOKEN
```

## 读取范围与核验

- `reader.py` 由 SSH 在服务器内存中运行，仅列举 AGV、Assembly、Buffer、SMT、Server、THT 的 GLB 文件。使用现有 MinIO 配置，不开放公网端口，不修改桶权限，不读取其他项目私有目录。
- 本机只监听 `127.0.0.1:18335`，仅接受带令牌的目录和模型 GET 请求。目录元数据在 API 端缓存 30 秒。首次连接要检查文件，之后只检查变动对象。模型内容按需在线读取，按文件大小和 SHA-256 校验。
- 文件的路径或内容变化会产生新 ID。保留已被场景引用的源文件，避免移走或覆盖。连接断开、源文件删除或变化时，已保存的线上引用可能无法读取。恢复默认 Compose 会停用线上读取。
- 本目录执行 `python3 -B -m unittest`。浏览器在资源库选择目录并预览模型，在 3D 项目中添加、保存后重开，核对模型和引用数量。
