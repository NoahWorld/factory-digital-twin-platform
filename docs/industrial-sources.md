# MQTT 与 PostgreSQL JDBC 数据接入

适用于独立 Java 后端和配套 Web 前端。两种接入均只读。先创建项目，取得地址栏中 `#/projects/<项目 ID>/…` 的项目 ID，再由管理员为项目授权。

## 1. 准备数据

| 来源 | 连接与授权 | 提供给平台的数据 |
| --- | --- | --- |
| MQTT 3.1.1 | `mqtt://主机:端口` 或 `mqtts://主机:端口`，允许账号订阅单个精确主题 | 每条消息是一个 UTF-8 JSON 对象。使用 QoS 0，禁止共享订阅、`+` 和 `#`。 |
| JDBC | `jdbc:postgresql://主机:端口/数据库`，只读账号具有目标模式的 USAGE 和视图的 SELECT 权限 | 指定 `模式名.视图名`，普通视图或物化视图必须返回恰好一行。每列为标量，列名作为字段名。 |

例如，设备按固定周期发送以下字段，时间用实际采样时间替换。

```json
{"timestamp":"2026-12-26T01:48:12.662Z","position":1.75,"active":true}
```

若使用 PostgreSQL，视图可返回 `timestamp`（timestamptz）、`position`（数值）和 `active`（布尔值）。由数据库管理员在视图内选出目标设备的最新记录。平台只读视图，禁止在界面输入 SQL、表名、连接参数或密码。视图每段名称不超过 63 个字符，使用英文字母、数字或下划线，首字符不能是数字。

## 2. 配置服务端授权

将下面的示例放入服务器私有 `.env`，保持单行。替换项目、地址、资源、用户名和口令。示例适用于 Docker Compose，直接向进程传入环境变量时使用 JSON 数组本身。不要把包含实际凭据的文件提交到仓库或发给浏览器。

```dotenv
TWIN_SOURCE_PROFILES='[{"tenant":"local","project":"PROJECT_ID","credentialRef":"line1","url":"mqtts://broker.example:8883","topic":"smt/line1","username":"device_reader","password":"REPLACE_ME"},{"tenant":"local","project":"PROJECT_ID","credentialRef":"mes","url":"jdbc:postgresql://db.example:5432/plant","view":"public.current_state","username":"view_reader","password":"REPLACE_ME"}]'
```

- 本地示例使用 `deploy/local/.env` 和租户 `local`。服务器默认使用 `/data/dtwin/config/.env`，独立安装包使用实例目录中的 `.env`，两者默认租户为 `dtwin`。以实际租户为准。
- 每个租户、项目、授权名组合只允许一个目标。地址、主题或视图必须与编辑器输入完全一致。授权名限 1–64 个英文字母、数字、下划线或连字符，以字母或数字开头。两个项目接入同一设备需要分别授权。授权为空时这两种接入默认关闭。
- 匿名 MQTT 可同时省略 username 和 password。优先使用 mqtts，确保 Java 信任服务端证书。限制消息体至 256 KiB，并在 Broker 侧设置报文大小限制。数据库应通过可信内网和受限账号访问。容器内的 127.0.0.1 指向容器自己。
- 更新配置后，用匹配版本的镜像重新创建 `api` 和 `collector` 容器，使二者读到相同配置。独立包在实例目录执行 `docker compose --env-file .env --env-file release.env up -d --wait api collector`。只重启原容器不会重新读取环境变量。

## 3. 连接与验证

**二维画布**　打开「数据源」，选择 MQTT 或 JDBC，输入授权名、地址与主题或视图，填写采集周期和超时。建议填写时间戳路径 `$.timestamp`。保存后使用「测试连接并发现字段」或「持续预览」。在资产指标映射中使用发现的字段路径，如 `$["position"]`，值类型选数字，单位填 m。修改上游值后检查资产指标是否同步。

**三维场景**　打开「数据与模型 → 连接接口」，选择「MQTT 订阅」或「JDBC 轮询」，填写相同的连接信息和采样时间字段 `timestamp`。点击「连续预览」，确认能看到样本与时间变化。在「绑定动作」中把 `position` 绑定到模型部件的平移动作，设置轴向与工程量范围。检查效果、启用数据驱动并保存。三维项目一次使用一个来源，改变数值时必须同步推进 ISO 8601 采样时间。数值和布尔字段可驱动动作，字符串可预览。

## 运行方式与排查

- 二维按周期取样，三维 JDBC 轮询。MQTT 连接测试、预览和二维每轮采集只读取订阅后的首条消息，建议上游周期发布或保留最新状态。超时要覆盖等待消息的时间。适用于显示当前状态，不能用于逐条事件归档。
- 三维运行时保持 MQTT 订阅。首次等不到样本会超时，后续消息间隔过长按点位陈旧时间标记。断线触发退避重连，恢复有效数据后继续驱动。错误期间保留最近观测，不补零。
- `source_profile_denied` 时核对租户、项目 ID、授权名、地址和资源。查不到 JDBC 数据时检查视图类型、行数、列类型及账号权限。采样时间倒退、重复时间对应不同数据、字段缺失或超出工程范围都会阻止三维动作更新。
