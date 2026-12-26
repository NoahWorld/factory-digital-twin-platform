# SMT-U2 本地折返线

八站，前排向右，横移接驳，后排向左。工位继承平台的基本设备定义，折返几何、单板位置和节拍由本目录的 `line.mjs` 统一计算。模型中自带 30 秒循环动作。离线 HTML 使用同一模型，基于本地事件时钟推演 8 小时。控制指令仅作用于页面内的模拟状态。

## 生成和复验

从此目录执行。使用 Node 24、项目现有的 Web 依赖、Python 3（Pillow、python-docx）。截图用本机 Chrome 与 Node 可解析的 Playwright。若 Playwright 在外部运行时，设 NODE_PATH 指向其 node_modules。输出使用仓库外的独立目录，每次生成会覆盖其中的同名文件。

```sh
set -e
DEST="$(mktemp -d)"
W="$(mktemp -d)"
echo "$DEST"
node generate.mjs "$DEST/SMT-U2.glb"
node dossier.mjs "$DEST/SMT-U2.glb" "$DEST/工程数据"
node drawing.mjs "$DEST/SMT-U2.glb" "$DEST/SMT-U2.svg"
node ../package.mjs "$DEST"
U2_DRAWING_GLB="$DEST/SMT-U2.glb" node --test *.test.mjs
node review.cjs "$DEST" "$W"
python3 archive.py "$DEST" "$W"
```

`review.cjs` 从本地文件打开交互页，核对 43 号板、联锁、测点导出和四种工况，并截取插图。技术档案生成前核对模型和逐板事件表的 SHA-256。更新工位或参数时同步复核图注、基准断言和五页排版。模型及档案均为模拟资料，不用作现场采集、Plant 验证或等级评定记录。
