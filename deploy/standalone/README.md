# Kingdom 3D Vision 独立版 Docker 部署

发行目录包含完整 Web、Java 后端、模型转换环境、PostgreSQL、Valkey、SeaweedFS 镜像和内置模型。目标服务器只需 Linux、匹配架构的 Docker Engine、支持 `up --wait` 和多个 `--env-file` 的 Compose v2.20 或更新版本、Bash 4、Python 3.9+、gzip、sha256sum 和 flock。预留约 8 GiB 可用内存，磁盘按上传模型及备份规模分配。默认构建 linux/amd64，ARM64 服务器需要单独构建匹配的发行包。

## 在服务器安装

将完整发行目录复制到与其他产品同级的目录，进入该目录，按服务器的实际浏览器地址执行一次：

```bash
./install.sh http://SERVER:19080
```

替换 `SERVER` 为浏览器会使用的域名或 IP。入口、API、WebSocket 和模型签名下载共用这个地址。安装器核验 SHA-256、从本地导入镜像、等待七个服务健康，并通过本机服务接口初始化管理员。登录名为 `admin`，随机密码保存在服务器 `private/admin.json`，权限为 0600。重复执行同一命令会保留密码和数据卷。

如果前置网关已配置 HTTPS，可执行 `./install.sh https://3d.example.com 19080`。此方式默认监听 `127.0.0.1:19080`。网关需将整站转发到该地址，保留原始 Host、签名查询参数、Range 和 WebSocket 升级头，并允许 102 MiB 请求。直接使用非回环 HTTP 地址时默认绑定所有 IPv4 接口。首次安装可通过 `BIND_ADDRESS` 指定实际监听地址。后续调整入口时同步更新实例 `.env` 的 `PUBLIC_ORIGIN`、`PUBLIC_BASE_PATH`、`HTTP_PORT`、`BIND_ADDRESS`、`SECURE_COOKIE`，再按新地址运行安装器。

产品共用一个域名时，例如公开入口为 `/dtwin/`，运行 `./install.sh https://3d.example.com/dtwin/ 19080`。在现有 Nginx 的 server 块加入 [子路径示例](gateway.locations.conf.example)，将示例中的上游地址换成网关实际可达的地址。网关为独立容器时，可在安装命令前设置 `BIND_ADDRESS` 为该容器网络的宿主机网桥地址。须同时保留 `/factory-twin/` 作为签名对象路径。站点资源和接口跟随网页前缀，同一套 Web 镜像也可用于整站部署。

## 从工作台直接进入演示空间

管理员初始化完成后，在工作台的 3D 应用卡片选择「OAuth2 授权码」，为 3D 应用单独登记一个 Client ID（例如 `kingdom-dtwin`）并生成随机 Client Secret。假设工作台为 `https://portal.example.com`、3D 平台位于同站的 `/dtwin/`，卡片配置如下。

| 工作台字段 | 值 |
| --- | --- |
| 应用入口 | `https://portal.example.com/dtwin/api/v1/auth/workbench/login` |
| SSO 回调地址 | `https://portal.example.com/dtwin/api/v1/auth/workbench/callback` |

在 3D 实例的私有 `.env` 中填入 `TWIN_WORKBENCH_URL=https://portal.example.com`，以及匹配的 `TWIN_WORKBENCH_CLIENT_ID`、`TWIN_WORKBENCH_CLIENT_SECRET`。Compose 按现有 `PUBLIC_ORIGIN`、`PUBLIC_BASE_PATH` 生成浏览器回调地址。如果 API 容器需要通过内网连接工作台，可另设 `TWIN_WORKBENCH_INTERNAL_URL`。公网部署使用 HTTPS 和 Secure Cookie。加载包含本功能的发行包后执行 `docker compose --env-file .env --env-file release.env up -d --wait api`。

给工作台用户分配该应用后，点击卡片即进入 3D 场景列表。首次成功授权会为这个工作台和 Client ID 创建独立租户、共享账号、模拟生产车间和生产运营看板。每位来访者获得独立浏览器会话。授权用户可以新建项目、编辑和保存画面与模型、上传资源，改动会对同一空间的其他用户可见。工作台会话不能管理账号或删除已保存的内容，也不能用模板替换已保存的模型和画布组件。匿名分享只读。平台按工作台用户复核授权（缓存 60 秒），退出只撤销当前会话。更换 Client Secret 可继续使用原来的空间，更换工作台公开基址或 Client ID 会创建独立空间。

## 运行与数据

```bash
docker compose --env-file .env --env-file release.env ps
docker compose --env-file .env --env-file release.env logs --tail 100 api
curl -fsS http://127.0.0.1:19080/health
```

Docker 服务设为开机启动时，七个容器按 `unless-stopped` 策略恢复。外部只需访问 Web 端口。用户、项目和权限保存在 PostgreSQL，上传的模型和媒体保存在此实例的 S3 兼容存储。Compose 项目名固定为 `kingdom-dtwin`，独立命名卷为 `postgres-data`、`valkey-data`、`object-data`，均带项目前缀。备份时将数据库、对象、状态卷与实例 `.env` 配套保存。管理员凭据文件单独保管。外部 REST/WS 来源在 `.env` 中按业务设置 `RUNTIME_ALLOWED_ORIGINS`。MQTT 和 PostgreSQL 视图需要单独配置 `TWIN_SOURCE_PROFILES`，租户为 `dtwin`，按安装包随附的 `industrial-sources.md` 配置并重新创建 api、collector 容器。

升级前备份数据并保留上一份发行包。将新版发行文件覆盖到同一目录，保留 `.env`、`private/` 和命名卷，再运行原安装命令。数据库结构已升级时，回退要使用与旧版匹配的备份。

## 从源码制作发行包

构建机需要 Docker、Git、Node.js、pnpm 10、JDK 21、Maven 和 Python 3.9+，首次构建需要能下载构建依赖。将独立 Java 后端仓库放在本仓库同级，或设置 `TWIN_BACKEND_DIR`。

```bash
./deploy/standalone/package.sh ./deploy/standalone/.local/kingdom-dtwin-linux-amd64
```

输出目录需为新目录。打包工具编译 Web、验证 Java、构建运行镜像，并按镜像内容标识导出。目标架构可用 `TARGET_ARCH=arm64` 指定。复用已验证的后端镜像时，可传 `DTWIN_VERIFIED_BACKEND_IMAGE`，该镜像须带当前后端 Git 修订标签；打包工具会逐文件核对本轮 Maven 验证产物、Meshopt Worker 和工程转换文件。发行目录中的 `release.env` 记录前后端修订、架构和实际镜像标签，`SHA256SUMS` 覆盖镜像包与安装文件。安装主机无需访问镜像仓库、Git 或语言包管理服务。

## 验收

子路径部署需额外设置 `DTWIN_BASE_PATH=/dtwin`，并将 `DTWIN_CONNECT_ORIGIN` 指向网关的回环入口。随包的 `verify.mjs` 可用 Node 22+ 运行。它以临时项目验证登录、2D/3D 项目、内置模型、签名下载、分片上传和 WebSocket，结束时清理本轮项目。验收结果与凭据文件存放在同一私有目录。

```bash
DTWIN_ORIGIN=http://SERVER:19080 DTWIN_CONNECT_ORIGIN=http://127.0.0.1:19080 \
  DTWIN_ADMIN_FILE="$PWD/private/admin.json" node verify.mjs
```
