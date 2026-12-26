# SMT-U2 本机订阅采集

复用 `line-sources` 的隔离存储和 Java 启动器、`line-control` 的 MQTT 依赖、Web 工程的 Vite。生成物、账号和测量结果均不入库。供复测历史订阅场景使用，无需在现场演示时启动。

## 离线复核

从仓库根目录执行。使用 Node 24、Python 3 标准库与现有 Web 依赖。生成模型另需 Pillow 和 `atlas.py` 支持的字体。已有 SMT-U2 文件时跳过生成命令。

```sh
mkdir -p deploy/local/.local/line-demo
test -f deploy/local/.local/line-demo/SMT-U2.glb || node scripts/plant-demo/local-c1/u2/generate.mjs deploy/local/.local/line-demo/SMT-U2.glb
node --test scripts/line-subscription/fixture.test.mjs
```

`mapping.py` 按完整文件 SHA-256 校验模型。已核对的版本如下。

| 文件来源 | 字节数 | SHA-256 |
| --- | ---: | --- |
| C2 原始实测 | 6,587,800 | `c51ab6f6fee58297f2c9a7e2d36868c212b0a52ed816deb08de0256244600c7f` |
| 本机重新生成 | 6,596,388 | `71bf7a651adff82ccd1c8e874a72a7444040bacd31f0872d76dde4fb42a7c6a0` |

两个版本仅 `atlas:color` 贴图的 PNG 编码和相关长度字段不同。解码后像素、585 个节点、50 条动画轨道、15 个测点、21 个节点绑定和 13 条模拟曲线均一致。原始实测数据对应第一版。其他环境生成的文件如摘要不同，脚本会停止，需先复核模型及映射。

执行 `node --test scripts/line-subscription/generated.test.mjs` 可在临时目录重新生成模型，核对映射并确认未知版本会被拒绝。此检查需要上述生成依赖，结束后自动清理临时模型，不启动采集服务。

已有原始记录时，可用以下命令复算六张 CSV 和 summary.json。RAW 是含 smt.jsonl、frames.json、timing.json、recovery.json 和 smt-config.json 的采集目录。OUT 必须是尚不存在的目录。复算仅读取原记录。

```sh
python3 scripts/line-subscription/stats.py "$RAW" "$OUT"
```

## 重新采集

沿用 `line-sources` 的本机 Docker 镜像、Java 21 和已编译的后端 JAR、`line-control` 已安装的依赖。Playwright 通过 NODE_PATH 或 PLAYWRIGHT_MODULE_PATH 加载，CHROME_PATH 默认指向 macOS 正式版 Chrome。确保 127.0.0.1 的 18875 端口空闲。

```sh
node scripts/line-subscription/run.mjs
```

命令在本机创建一次性数据库、缓存、对象存储和受限 MQTT 服务。它在空项目中载入两份模型，关闭内置动画，仅在本次临时 Web 构建中加入绘制后观测。退出时清理本轮服务和临时构建，采集目录由命令打印，内含原始记录及通过校验后生成的统计表。该入口只采集数据，不重拍文档截图。

- 每 250 ms 发布一次 smt/line1，15 个模拟测点驱动 21 个节点。横移台先记录基准，随后变更目标 240 次。按源时间戳匹配每组有效绘制帧，首帧间隔使用浏览器单调时钟，P95 取升序第 228 个。
- 首屏与项目切换各三轮，终点均为接收有效数据并完成绘制的首帧。切换测量从工位总览返回实时监控。
- 三轮中断各约 5 秒，仅关闭本次 MQTT 服务。校验中断期间托架和板件保持原位、恢复后重新订阅并同帧到达新目标。

所有时延来自同机模拟，不能代替现场设备链路、网络或持续运行验收。复测结果随机器负载变化。
