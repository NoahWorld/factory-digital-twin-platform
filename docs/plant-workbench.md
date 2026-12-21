# Plant 集成工作台

`fenghuo` 分支的独立演示入口。平台首页「Plant 集成」打开工作台，原「SMT 仿真」和 `#/plant-demo` 继续用于完整班次演示。两者复用 SMT 模型和已经验证过的桥接协议。工作台只绑定这条产线的八个工位，不会修改 GLB、SPP 或项目文档。

## Mac 上先演练

前端和后端均切到 `fenghuo`。需要 Node.js 24、pnpm 10 和平台已有依赖。首次在前端仓库根目录执行 `pnpm install --frozen-lockfile`，已有依赖可直接启动。

```sh
pnpm dev:fenghuo
```

打开 [本地工作台](http://127.0.0.1:5173/#/plant-workbench)。启动器读取同级 `factory-digital-twin-backend/scripts/plant-workbench/preview.mjs`。后端目录有变时可先设置环境变量 `TWIN_BACKEND_DIR` 为绝对路径。两个端口需要空闲，按 Ctrl+C 一起关闭。

- `5173` 运行平台开发服务器。工作台无需登录，也不调用业务 API。
- `18863` 运行本地 Node 演练服务，以 `apps/web/src/plant/line.ts` 计算班次。HTTP 请求实际发送，返回值标记为 `source: local-preview`，不代表 Plant 或现场实测。演练不依赖 Java、数据库、Windows、OBS 或客户模型。
- 同一服务的页面共享内存中的班次。重启服务恢复默认配方。模型绑定保存在当前浏览器，按来源分隔，可逐个解除。

## 现场演示顺序

1. 点击「测试连接」看版本和耗时，再点「连接」。在「接口调试」点击「发送请求」。展开实际发出的 `POST /v1/snapshot` 和响应，说明批次号、仿真时间、`states.aoi` 和 `out` 的含义。
2. 在三维产线上点选 AOI 检测机，或点击下方第 07 工位。在「模型绑定」选择状态字段 `states.aoi` 和数字标签 `out · 累计下板`，点击「保存绑定」。状态控制该工位的塔灯，标签显示全线累计下板。换成 `nativeWip.aoi` 可显示该工位在制数。未保存的选择只在右侧预览。
3. 切到「参数下发」。保持贴片 30 秒、AOI 24 秒、缓存 5 位，把「AOI 停检」改为 7 分钟。点击「应用并重跑」，在「API 调用记录」打开对应记录，核对请求参数、回执、新批次和回读值。新班次在仿真第 30 分钟停检，停检时长为 420 秒。
4. 依次点击「停检前」「查看积压」「恢复后」，分别定位到 00:29:50、00:32:00、00:37:30。定位后仿真暂停，点「继续」可看动态过程。演练中第 32 分钟 AOI 亮红灯、缓存 5/5、贴片阻塞，累计下板 54 块。点击「设备特写」可看塔灯。恢复后 AOI 重启作业。Windows 上以真实回读为准。
5. 在运行中点「断开连接」。页面冻结最后一次确认的数据，服务端继续推演。「重新连接」后对照时钟和批次。结束前可「跑完本班」，或「复位」回到空线。复位会保留当前参数。

自动同步只每 5 秒留一条正常快照记录，手动操作、指令、回执查询和错误独立记录，最近 24 条保留在当前页面。点击记录可以检查请求与响应，Esc 关闭。

## Windows 联调

沿用已通过演示的 Windows 目录、专用模型副本、Plant 2606、OBS 和原桥接。确认启动脚本实际使用的前端检出为 `fenghuo`。实时模式无需启动 18863，也不要同时再占用 5173。

1. 双击原 `Start-Plant.cmd`，让它启动绑定的 Plant 演示实例。保留自动打开的旧演示页，另开 [实时工作台](http://127.0.0.1:5173/?plant=live#/plant-workbench)。页面只预选「Plant 实时」，在点击测试或连接之前不访问桥接。
2. 测试并连接本机 `18861`，核对 PID、批次、仿真时钟和累计值。先用只读模式，尝试「同屏」和「Plant 画面」，确认视频只捕获该窗口。观察原页面控制后的状态变化。视频与数据分开传输。
3. 确认可以重跑当前演示班次后，在新页面点「启用控制」，旧页仅观察。重复上面读取、绑定、下发、回读与三次定位。核对 Plant 端真实参数与停检、恢复时刻。定位要求桥接返回 `canSeek`。向前回溯可能重建批次。
4. 再切回只读，验证断开与重连后不能直接写入。停止演示仍使用原 `Stop-Plant.cmd`。原模型、脚本、仿真仓库和采集配置无需替换。

**两个实时页面共用同一演示实例。** 启用控制后，复位、重跑、停止、定位等会改变该实例的班次。需要保留之前的结果时先在旧页导出。只连接现有桥接管理的专用副本，不接管其他已打开的工程。

## 接口与验证

浏览器只允许本机 5173 页面访问固定的环回服务，使用 JSON 和 `X-SMT-Client: plant-demo-v1`。快照以 `runId` 和 `after` 增量读取已完成板，并更新全部在制板。命令携带 `requestId`、`runId` 和 `revision`。丢失命令响应时查询 `/v1/receipt`，不重复下发。来源不匹配、计数校验失败或数据过期时不以本地推演填补真实结果。

在前端仓库根目录执行以下命令。浏览器测试需要 Python Playwright、Chrome 和正在运行的本地演练，测试会重置演练班次。实际 Windows 端口由浏览器测试拦截，不启动 COM 和采集。

```sh
pnpm --filter @factory-twin/web check
node --experimental-strip-types --test scripts/plant-demo/test.mjs scripts/plant-demo/model.test.mjs scripts/plant-demo/plant/*.test.mjs
TWIN_PLATFORM_DIR="$PWD" node --experimental-strip-types --test ../factory-digital-twin-backend/scripts/plant-workbench/preview.test.mjs
python3 scripts/plant-demo/workbench_test.py
PLANT_URL=http://127.0.0.1:5173 python3 scripts/plant-demo/preview_test.py
```

可另设 `SMT_SESSION_MODULE` 指向仿真仓库 `scripts/plant-demo/plant/session.mjs` 的绝对路径，再跑演练接口测试。额外用例使用 Windows 桥接的纯校验逻辑检查 4 组参数的 73 份快照。真实 COM、视频、同屏和现场时序须在 Windows 按上述步骤复验。
