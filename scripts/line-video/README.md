# SMT-U2 模拟摄像头

在前端仓库根目录执行 `node scripts/line-demo/start.mjs` 启动联动演示，按 Ctrl+C 结束。启动器负责生成自制 GLB、发放仅本次使用的 `LINE_TOKEN` 并传入 `LINE_MODEL`。视频服务读取模拟设备的位置反馈，不能下发控制指令。摄像机、PLC 均为模拟，未连接客户设备。这里使用通用 OpenCV 视频 SDK，尚未验证特定摄像机厂商的私有 SDK。

环境需有 Node 24 和当前仓库 Web 依赖、Python 3、OpenCV（启用 FFmpeg）、Playwright Python、Chrome、带 libx264 的 FFmpeg，以及模型生成工具所需的 Pillow。已在 macOS 上验证 Python 3.9、opencv-python 4.8.1.78、NumPy 1.24.3、Playwright 1.55.0 和 FFmpeg 9.0.1。启动不安装任何软件。

Windows 可先运行 [Setup-U2.cmd](../line-demo/Setup-U2.cmd) 安装隔离环境，再用 [Start-U2.cmd](../line-demo/Start-U2.cmd) 启动。已验证 Python 3.12、OpenCV 5.1、Chrome 和 imageio-ffmpeg 附带的 FFmpeg 9.0.2。启动器优先使用 `LINE_PYTHON` 指定的 Python，否则使用上述隔离环境。编码器按 `LINE_FFMPEG` 指定的绝对路径、系统 PATH、当前 Python 环境的 imageio-ffmpeg 顺序查找，渲染前先检查 libx264 支持。若 PATH 里的其他版本缺少此编码器，可将 `LINE_FFMPEG` 指向所需文件。启动器在退出时关闭专用管道，通知视频服务停止接收、释放编码器和临时文件。

1. 启动时本地 Chrome 使用 Three.js 从固定视角渲染 85 个横移姿态，覆盖 0 到 3.36 米。浏览器离线运行，临时目录在正常退出时清理。
2. 每 125 毫秒从本机 18867 的只读 `GET /state` 读取带时间戳的 MQTT 位置反馈，按最接近的 4 厘米位置选取对应姿态。编码器实时生成 640 × 360、8 帧/秒的 H.264 流。静止时位置保持不变，时间和帧号仍在更新。
3. OpenCV 通过 FFmpeg 后端向 `rtsp://127.0.0.1:18869/smt-u2` 发起会话，使用 RTSP/TCP 接收、解码视频。该本机单路端口由解码器独占。编码器到转发器之间的本机 UDP 队列申请 1 MiB 缓冲以容纳关键帧突发。转发器检查 RTP 序号、时间戳和帧末标记，收齐一帧再发送。若发生丢包，会记录错误并重建会话。画面上的 SIM 表示模拟，时钟和帧数在解码端叠加，不能用来计算设备指令延迟。
4. 18868 的 `GET /status` 返回在线状态、帧数、分辨率、RTSP 地址和 SDK 版本。平台网关从 `GET /frame.jpg` 获取最新 JPEG。设备离线、位置数据过期或控制服务不可达时，联动视频停止编码。连续 1 秒未解码新帧时在线状态变为 false，图像接口返回 HTTP 503。视频接收端自动重连。

## 复验

在仓库根目录执行 `python3 -B scripts/line-video/test_video.py`。Windows 默认隔离环境的 PowerShell 运行命令如下。

```powershell
& .\deploy\local\.local\line-tools\venv\Scripts\python.exe -B scripts/line-video/test_video.py
```

需已按 [模拟控制服务说明](../line-control/README.md) 准备依赖。测试使用独立的 18967、18968、18969 三个本机端口和临时令牌，验证 MQTT 启停后画面变化、编码器断流、503、自动恢复、控制服务停机及关闭管道后的资源回收。用例只终止其自行创建的子进程，不触碰联动演示。

单独执行 `python3 -B scripts/line-video/video.py` 可检查视频通道，需先退出使用相同端口的演示。未提供 `LINE_TOKEN` 时按固定速度往返模拟，会话期间不会切换到设备反馈模式。有令牌时只按真实收到的模拟点位选帧。未提供 `LINE_MODEL` 时使用现有 U2 生成脚本在临时目录构建 GLB。
