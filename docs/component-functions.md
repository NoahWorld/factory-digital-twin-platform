# 2D 组件函数

每个组件实例可以保存一个函数。进入运行视图时执行初始化，收到所选来源的新样本时执行更新。两个同类型组件可以有完全不同的逻辑。运行时修改只影响当前画面，不会改写画布里的原始配置。

## 试一条温度告警

1. 在二维工程里添加一个普通文本组件，选中它，打开右侧「组件函数」→「添加函数」。
2. 选择项目中已保存的 HTTP(S) 轮询或 WebSocket 数据源。也可以先保留「仅初始化」，用手填数据试算。手填数据不会成为运行时数据源。
3. 直接在「函数体」中粘贴下面的代码。编辑器已提供 `function update(component, data, event)` 外层声明。
4. 点「测试初始化」，文字应为“等待读数”。填写测试数据 `{"temperature":83}` 后点「测试数据」，应看到“设备温度 83 ℃”和橙色。再用 `{"temperature":72}` 测试，文字应变为绿色。
5. 绑定了独立数据源时，点「读取样本」核对实际 JSON。按真实字段修改函数后点「应用函数」，保存画布，进入「预览」。需要解绑时点「编辑函数」→「清除函数」并保存。

```js
if (event.type === "init") {
  component.props.text = "等待读数";
  return;
}
const temp = data.temperature;
component.props.text = "设备温度 " + temp + " ℃";
component.props.textColor = temp >= 80 ? "#ff7744" : "#2dd8ab";
```

若使用项目自带的机械臂 WebSocket 示例，可先在「数据源」中点「填写 WebSocket 示例」并保存，然后选中这个来源，读取样本。从 `data.items[0].angleDeg` 取第一个关节的角度。更多设置见[项目数据集](./datasets.md)。

## 编辑代码

函数和测试 JSON 支持语法高亮、行号、括号匹配和自动缩进。输入 `component.props.` 可按当前组件补全字段，方向键选择后按 Enter 接受。用 Tab 缩进，Shift+Tab 取消缩进，Ctrl+M 切换 Tab 的焦点导航。测试报告脚本行号时，编辑器会选中出错行。

默认字号 15 像素。工具栏的 A− 和 A+ 可以在 12 至 22 像素之间调节，点击中间的数字恢复默认字号。偏好保存在当前浏览器。桌面端还可展开编辑区。代码高亮不改变支持的函数语法。

## 函数能读写什么

| 变量 | 使用方式 |
| --- | --- |
| `component` | 只读 `id` 和 `type`。可写 `x`、`y`、`width`、`height`、`zIndex`、`visible`，以及编辑器列出的 `props` 字段。不同组件的字段不同。 |
| `data` | 初始化为 `null`。数据事件传入原始 JSON 对象或数组、当前组件已绑定的数据集，或 IoT 点位。 |
| `event` | 初始化为 `{type:"init", source:null}`。数据事件的 `type` 为 `"data"`，`source` 标明来源。 |

在函数体中放置光标，点击右侧「组件对象」中的字段行，即可插入完整的属性路径。选中一段代码后点击字段，会替换这段代码。若已输入 `component.props.`，点击 `textColor` 会补齐为 `component.props.textColor`。数组项按实际下标插入，`id` 和 `type` 仅供读取。测试后点「查看组件对象」可以继续选择字段。

例如，上板机可用 `component.props.values.value = data.remaining;` 设置余板数，柱状图可用 `component.props.values[0] = data.count;` 设置第一个数值。请把这类读取写在数据事件分支中。

每次更新都以初始化结果为基础，先合入组件已有的绑定值，再执行函数。若要在超温时隐藏一个图形，可以写 `if (event.type === "data") component.visible = data.temperature < 80;`。下一次温度正常时，图形会恢复显示。函数不在多次更新之间累计局部变量或位移。

| 来源 | 数据示例 | 触发方式 |
| --- | --- | --- |
| `rest_polling` | `data.temperature` 或 `data[0].temperature` | 按项目数据源的轮询间隔采集，最短间隔由数据源配置限制。 |
| `websocket` | `data.items[0].angleDeg` | Java 维护上游长连接。页面约每秒读取一次最新样本，按采集时间去重。高频消息可能合并，不适用于逐条事件计数。 |
| `dataset` | `data.rows[0].count` | 沿用组件已绑定的数据集，按字段键读取。也可读取 `fields`、`totalRows`、`truncated`。 |
| `iot` | `data.value` | 沿用组件已有的 IoT 点位绑定，更新时可读取 `event.timestamp`。 |

一个函数同一时间使用一个来源。显式选择的 HTTP(S) 或 WebSocket 优先。未选择独立来源时使用组件现有绑定，没有绑定时只执行初始化。独立来源的事件携带 `sourceId`、`collectedAt` 和可为空的 `sourceTimestamp`。同一画面中直接选择同一来源的多个函数共用一次采样。

例如，柱状图已将数据集的 `line` 和 `count` 分别绑定到分类和数值，可在函数中设置标题。

```js
if (event.type === "data" && data.rows.length > 0) {
  component.props.title = data.rows[0].line + " 产量 " + data.rows[0].count;
}
```

## 执行与权限

- 支持最多 4096 个字符的受限 JavaScript 语法，包括变量、分支、条件表达式、数组下标、四则运算、提前 `return;`、`String`、`Number`、`Boolean` 和常用 `Math` 运算。不能调用浏览器 API、网络接口、循环或任意脚本，不能改写链接、资源引用、事件动作或其他组件。
- 「应用函数」检查语法和初始化。通过「测试数据」检查实际字段与类型。每次执行后沿用组件自身的属性校验。采集或执行失败时组件显示错误，独立数据源在失败后退避重试，恢复后用新样本重新计算。
- 项目编辑者可在项目预览中读取独立数据源的完整 JSON。普通查看者在已授权的工程里可使用组件已绑定的数据集或 IoT 点位。公开分享、发布快照和离线包不自动访问项目原始数据源。请勿在函数中写入密钥或口令。
- 画布节点的 `componentFunction` 只保存 `code` 和可选的 `sourceId`。样本及运行时结果不保存。使用配套 Java 后端，旧版 API 不支持保存带函数的节点。函数本身无需新增数据库表。

## 采样接口和回归

项目编辑者调用 `POST /api/v1/projects/{project}/data-sources/{id}/component-sample`，请求体为空。只允许当前二维工程已复核的 HTTP(S) 和 WebSocket 来源。示例响应如下。

```json
{
  "sample": {
    "sourceType": "rest_polling",
    "intervalSeconds": 5,
    "collectedAt": "2026-12-28T09:00:00Z",
    "sourceTimestamp": null,
    "data": { "temperature": 83 }
  }
}
```

前端运行 `pnpm test:component-functions` 检查函数语法、各组件的初始化、数据更新、无效属性、断流恢复和共享采样。运行 `pnpm test:component-functions:browser` 需提供 Playwright 和 Chromium，可使用 `PLAYWRIGHT_MODULE_PATH`、`CHROMIUM_EXECUTABLE` 指定本机路径。此测试在内存中验证深浅主题下的代码编辑、属性补全、错误行定位和字号偏好。运行 `node scripts/backend-contracts.mjs --check` 核对后端契约。Java 项目中的 `ComponentFunctionTest` 验证权限、来源类型和采样响应。
