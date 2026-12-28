# SMT-U2 本地复测

在 `integrated_Plant` 前端仓库根目录执行。每轮从相邻后端仓库复制源码，离线打包，在本机 Docker 新建临时数据库、缓存和对象存储。脚本只使用模拟设备。结束后回收服务并删除会话文件，截图、日志和核对结果留在终端打印的临时目录。

## 运行条件

- 前后端均在 `integrated_Plant`。默认后端目录为 `../factory-digital-twin-backend`，可通过 `TWIN_BACKEND_DIR` 指定。准备 Java 21、Maven 离线依赖、Node.js 24、前端依赖，以及[本机联调](../line-sources/README.md)所列的 Docker 镜像和 `scripts/line-control` 依赖。
- 使用已安装的 Chrome 和 Edge。Node 需能加载 `playwright`，如使用外部依赖目录，可将其 `node_modules` 的绝对路径加入 `NODE_PATH`。本机端口 18970 和 18980 需空闲。
- 使用[折返线生成器](../plant-demo/local-c1/u2/README.md)生成的 SMT-U2 模型。默认读取 `../SMT-U2折返线/SMT-U2.glb`，也可用 `LINE_MODEL` 指定。
- 完整复测另需 Python 3、Pillow 和 Blender 4.4。可通过 `BLENDER` 指定可执行文件的绝对路径。模型格式转换在临时目录中离线完成。

## 运行方式

```sh
bash scripts/line-verification/本地复测.command --demo
bash scripts/line-verification/本地复测.command --stream
bash scripts/line-verification/本地复测.command --check
bash scripts/line-verification/本地复测.command --all
```

| 参数 | 核对内容 |
| --- | --- |
| `--demo`（默认） | 在 Chrome 打开看板。点击「定位 SMT-U2 产线」和三维模型查看联动，点告警查看预设工单。关闭演示页退出。 |
| `--stream` | 在本机分进程验证画面接收和旋转视角，入口见终端，按 Ctrl+C 退出。 |
| `--check` | 自动复测工程发布、配置恢复、双向联动、触摸模拟、鼠标交互、画面接收及告警与工单对应关系。 |
| `--all` | 在上述检查后，核对班次报告、回放、手动恢复、订单复用、资源导入与删除、万图元静态显示、三维面数和采集时间戳。 |

历史脚本校验本机容器标签及临时存储后，直接写入指定日期的模拟记录。资源库测试分别检查不支持格式的拒收和转换后的导入。采集测试预期过期数据返回 `503 runtime_stale`，并验证新数据到达后恢复。以上结果只适用于本机模拟条件，不能推算现场延迟、长期留存或持续动态刷新能力。
