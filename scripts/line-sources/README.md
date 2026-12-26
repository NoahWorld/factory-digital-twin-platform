# SMT-U2 工程发布与 MQTT、JDBC 联调

仅供本机演示。运行的是仓库中的实际二维、三维编辑器与 Java 接口，设备行程由程序模拟。数据不写入日常项目，演示结束后清除本次工程、账号和快照。此入口仅限可信单用户电脑使用，本机访问者可直接进入临时演示工程。

## 运行

在前端仓库根目录使用 Node.js 22.19+，需要已有的前端依赖、Java 21 和本机 Docker。默认读取相邻仓库 `../factory-digital-twin-backend/target/backend-0.1.0.jar`，也可以用 `TWIN_BACKEND_DIR` 指定后端仓库。需已存在 `postgres:17-alpine`、`valkey/valkey:8.1.3-alpine`、`chrislusf/seaweedfs:4.47` 三个本机镜像。脚本不会拉取镜像。

```sh
# 仅在尚未安装 line-control 的依赖时执行
npm ci --prefix scripts/line-control
# 已有 SMT-U2 模型时，启动独立工程发布和小车演示
LINE_MODEL="$PWD/deploy/local/.local/line-demo/SMT-U2.glb" node scripts/line-sources/start.mjs
```

只演示小车可运行 `node scripts/line-sources/start.mjs`。未提供 `LINE_MODEL` 时，页面不显示 U2 入口。等到终端打印本机网址再打开 [本机演示入口](http://127.0.0.1:18874/sources)。各演示进程和宿主机映射端口使用 127.0.0.1，登录会话与日常工作台分离。每次启动都生成新工程，重启后从入口重新进入。

## 操作

1. 「SMT-U2 示范线」→「打开工程」→「发布版本」能看到 1 个工程、1 个模型资源和当前激活的快照。选择「打开当前运行版本」或在入口选择「运行发布版」。刷新固定版本后核对版本名和场景。每次服务启动都会在新的临时库中发布并逐字节校验模型，版本标识和发布时间随之更新。
2. 选择 MQTT 或 JDBC 的「查看运行」。观察小车沿轨道往返，货箱与车轮同步。MQTT 订阅本机主题 `smt/line1`，JDBC 使用专用只读账号从 PostgreSQL 视图 `public.current_state` 采样。
3. 返回入口，点击对应「编辑绑定」→「数据与模型」→「检查效果」。观察「实时连接」、已绑定 6 个部件、行程值与更新序号。行程在 0.25 至 3.75 米间变化。
4. 「打开画布」→「数据源」→ 选择 MQTT 或 JDBC 小车状态 →「测试连接并发现字段」。可检查 `position`、`active`、`timestamp` 三个字段，也可点「持续预览」。

需要手动复现发布时，可在临时三维工程保存后点击「发布版本」→「创建快照」→「激活版本」→「打开当前运行版本」。工程发布快照与 MQTT、JDBC 实时接入分别验证。

按 Ctrl+C 停止，脚本会回收本次临时容器、前端缓存与进程。若异常断电或强制结束，可用 `docker ps --filter label=factory-twin.line-sources=local` 核对残留。

## 验证

```sh
node --test scripts/line-sources/demo.test.mjs
# 服务运行后，在能加载 playwright 的 Node 环境执行
node scripts/line-sources/verify.cjs
```

浏览器验证复用本机 Chrome，可通过 `CHROME_PATH` 指定路径。脚本验证可用的 U2 当前版本及重载、两个协议在二维编辑器的字段发现、三维实际行程和画面更新、跨来源访问限制与会话隔离，验证期间不会再次发布工程。指定 `LINE_SHOTS` 时会将截图保存到该目录，建议使用仓库以外的路径。
