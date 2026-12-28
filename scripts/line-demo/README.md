# SMT-U2 本机演示

## Windows 启动

1. 准备 Node.js 24 或更高版本、Web 工作区依赖、64 位 Python 3.12 和 Chrome。首次双击 [Setup-U2.cmd](./Setup-U2.cmd)，按锁文件安装控制依赖，在 `deploy/local/.local/line-tools/venv` 创建独立 Python 环境。安装需要能访问 npm 和 Python 软件源。启动器不会自动联网安装软件。
2. 启动本机 Java 后端（18080）和 `apps/web` 的 dev（5173），确保 Web 的 API 指向本机 Java。双击 [Start-U2.cmd](./Start-U2.cmd)，保留窗口，打开 [SMT-U2 运行台](http://127.0.0.1:5173/#/plant-lines?demo=u2)。用有 3D 权限的本机账号登录，控制需平台管理员。摄像头会先渲染 85 个姿态，预热完成后自动显示。
3. 结束时按 Ctrl+C 或双击 [Stop-U2.cmd](./Stop-U2.cmd)。停止文件只通知持有本机网关的 CMD 实例退出。不会结束日常 Java、Web、Plant 和独立临时工程。重复启动遇到端口已占用时，先核对原来的运行台。
4. 只看整线、切换工位、调节接驳台和看视频时，无需另外启动 Plant 或临时 Docker 工程。需要演示真实编辑器的工程发布与数据接入时，另按[隔离工程说明](../line-sources/README.md)双击 [Start-U2-Sources.cmd](../line-sources/Start-U2-Sources.cmd)，就绪后刷新运行台。临时工程独立登录，关闭时清理，请勿当作长期存储。

若系统 `python` 仅是商店别名，在 PowerShell 中将 `$env:LINE_PYTHON` 设为已安装的 `python.exe` 完整路径后运行安装脚本。安装完在新窗口启动以使用项目虚拟环境。若启动时仍指定 `LINE_PYTHON`，该解释器优先，需自行具备相同依赖。可用 `LINE_FFMPEG` 指定支持 libx264 的可执行文件，否则优先使用 PATH 内的 FFmpeg，再使用独立环境自带的版本。

启动器检查本机登录接口和 U2 网关。当 Vite 在合并前已经启动，若 `/__line/project.json` 未登录时返回 HTML 而非 HTTP 401 JSON，重启 Web 的 dev 后重新运行启动器。页面加载异常时可点「重新连接」。

## macOS 启动

1. 在 `integrated_Plant` 分支按[平台说明](../../README.md)准备 Node.js 24、pnpm 和 Web 依赖。先启动本机 Java API（18080）和 Vite（5173）。两个端口的 `/api/v1/auth/me` 在未登录时都应返回 HTTP 401。
2. 首次在前端仓库根目录执行 `npm ci --prefix scripts/line-control --ignore-scripts --no-audit --no-fund`。准备 Chrome、Python 3、Pillow、NumPy、OpenCV、Python Playwright 和支持 libx264 的 FFmpeg，详见[视频依赖](../line-video/README.md)。另需 Java 21、已编译的后端 JAR、运行中的 Docker 和[临时工程所需的本机镜像](../line-sources/README.md)。
3. 在访达双击本目录的 `启动本机演示.command`。等终端打印两个入口并自动打开[运行台](http://127.0.0.1:5173/#/plant-lines?demo=u2)。用有 3D 权限的本机平台账号登录，下发指令还需平台管理员权限。请使用 `127.0.0.1`，换用 `localhost` 会被网关拒绝。
4. 保留终端窗口。演示结束按 Ctrl+C，仅停止本次启动的服务。脚本会复用已就绪的运行台或临时工程，更换模型前应在原启动窗口结束相应服务。

本机 18866 为运行台网关，18867 为[模拟设备控制](../line-control/README.md)，18868 提供视频帧和状态，18869 为单路 RTSP。18874 的[工程发布与 MQTT、JDBC 联调](http://127.0.0.1:18874/sources)使用独立登录会话和临时存储，仅在可信的单用户电脑上打开。可查看 U2 发布版本、测试小车数据绑定。正常退出会清理临时工程，日常项目不受影响。

启动脚本优先使用 `LINE_MODEL` 指定的 GLB，其次读取仓库同级的 `SMT-U2折返线/SMT-U2.glb`。已有文件须与旁边的 `工程数据/model.json` 中的产线编号和 SHA-256 一致。未指定且找不到同级文件时，按[自制模型脚本](../plant-demo/local-c1/u2/README.md)生成。运行副本和工程清单位于 `deploy/local/.local/line-demo/`。

## 操作与导出

看到「工程已加载」及视频后，可通过「工位导航」直接进入 8 个工位中的任意一个，或点选模型按已配置的路径跳转。试用网格图层、锁定视角和复位。点选全线右侧接驳台，再点「返回全线」。依次启动、调速、开门联锁，确认停机且再次启动被拒绝。解除联锁后手动启动，再停止。核对模型、位置反馈和模拟视频中的接驳台运动。

管理员可在「跳转路径」为 8 个工位模型分别选择点击后打开的设备场景。保存按浏览器和模型摘要区分，刷新后仍生效。选「恢复默认」再「保存路径」可恢复各工位对应的设备特写。所有设备场景的返回按钮都指向整线。右侧视频和控制只关联 CV-01。

等最后一条回执出现，在刷新或离开前点「导出记录」。JSON 含模型信息、场景切换和指令回执，后两类各保留最近 100 条，页面显示最近 5 条回执。切换记录和点击至回执耗时仅保留在当前页面，重启控制服务会清空指令历史。

## 可选的发布构建

默认发布包不显示模拟入口。需要随内网演示环境发布时，Web 构建变量 `VITE_U2_ORIGIN` 与启动网关的 `LINE_ORIGIN` 必须配置为同一个站点源，例如 `https://demo.example.test`。仅接受 HTTPS 站点或本机 HTTP 127.0.0.1，不含路径和末尾斜杠。Windows 的 Start-U2.cmd 固定本机 5173，发布演示请在准备好依赖后直接执行 `node scripts/line-demo/start.mjs`。前端构建变量只控制入口，身份与控制角色仍由网关请求本机 Java 18080 校验。

反向代理与网关同机时可在目标站点中配置以下 Nginx 路由。若代理运行在容器中，先明确回环地址所属网络命名空间。只暴露受权限检查的同源网关，保留原始 Host、Origin 和平台会话，不将设备令牌交给浏览器。

```nginx
location ^~ /__line/ {
    proxy_pass http://127.0.0.1:18866;
    proxy_set_header Host $http_host;
    proxy_set_header Origin $http_origin;
    proxy_set_header Cookie $http_cookie;
    proxy_cache off;
}
```

模拟后端仍须具备 Chrome、Python 和本地 Web 依赖。视频流、临时工程和 MQTT 仿真设备均为内部服务。此构建不能直接控制现场设备。正式授权、网络时延、摄像机 SDK 和 PLC 动作另行验收。

## 自动复验

在新启动、设备在线且停机、无联锁、指令历史为空的运行台上复验。运行期间避免手动操作。Node 环境须能加载 `playwright`。在仓库外保存仅本人可读写的 JSON 文件（权限 `600`），字段为 `identifier` 和 `password`，使用有 3D 权限的本机平台管理员凭据。将 `LINE_ADMIN` 设为该文件路径并导出，在前端仓库根目录执行

```sh
export LINE_RESULTS="$(mktemp -d)"
printf '复验目录 %s\n' "$LINE_RESULTS"
node scripts/line-demo/verify.cjs
```

脚本通过 Chrome 检查 10 次已加载场景间的切换（每次 ≤2 秒）、15 次成功指令（下发至执行、点击至回执均 ≤1 秒）、1 次联锁拒绝和 RTSP 解码帧增长。测试还包含首屏服务失败后重试、8 个工位逐个进入与返回、改跳 AOI、刷新与恢复默认。使用本机 4173 的发布预览时，需将上述两个站点变量均设置为 http://127.0.0.1:4173，并在复验进程中设置 `LINE_PREVIEW=1`，只对本机验证。截图、`records.json` 和 `stream.json` 保存在复验目录。凭据和结果均不提交。

PLC 和摄像头均为模拟，视频通过 OpenCV 的 FFmpeg 后端解码。结果只适用于本机链路，现场网络、真实设备动作和厂商私有 SDK 需另验。[C2 订阅复测](../line-subscription/README.md)使用独立的 18875 端口，覆盖 15 个模拟测点驱动 21 个节点、240 次更新、首屏、项目切换和断线恢复，双击演示不会启动该采集。
