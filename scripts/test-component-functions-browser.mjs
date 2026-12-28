import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");

// Exercise the real dialog in memory. No workspace session, backend or external assets.
const fixture = `
  import { StrictMode, useState } from "react";
  import { createRoot } from "react-dom/client";
  import { ComponentFunctionEditor } from "./canvas/ComponentFunctionEditor";
  import { createCanvasNode } from "./canvas/types";
  import "./styles.css";
  import "./theme/theme-palette.css";
  function App() {
    const params = new URLSearchParams(location.search);
    const editable = !params.has("readonly");
    const [node, setNode] = useState(() => {
      const initial = createCanvasNode(params.get("type") || "plain-text", 0, 0, 1);
      return editable ? initial : { ...initial, componentFunction: { code: "component.x = 2;" } };
    });
    return <ComponentFunctionEditor projectId="test" editable={editable} node={node} onNodeChange={setNode} />;
  }
  createRoot(document.getElementById("root")).render(<StrictMode><App /></StrictMode>);
`;
const { outputFiles } = await build({
  stdin: { contents: fixture, resolveDir: fileURLToPath(new URL("../apps/web/src", import.meta.url)), loader: "tsx" },
  bundle: true, write: false, outfile: "fixture.js", platform: "browser", format: "esm", jsx: "automatic",
  define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' }, loader: { ".woff2": "dataurl" },
});

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE });
try {
  for (const [theme, width, height] of [["light", 1366, 768], ["dark", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://127.0.0.1") return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body:
        '<!doctype html><html lang="zh-CN" data-ui-theme="' + theme + '"><meta charset="utf-8">' +
        '<link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>' });
      if (url.pathname.endsWith("/data-sources")) return route.fulfill({ json: { dataSources: [] } });
      const asset = outputFiles.find(file => file.path.endsWith(url.pathname.slice(1)));
      return asset ? route.fulfill({ body: asset.text, contentType: asset.path.endsWith(".css") ? "text/css" : "text/javascript" }) : route.abort();
    });

    const button = name => page.getByRole("button", { name, exact: true });
    const script = page.getByLabel("函数体", { exact: true });
    const json = page.getByLabel("测试数据 JSON", { exact: true });
    const result = page.locator(".function-test pre");
    const replace = async (editor, value) => {
      await editor.focus();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.insertText(value);
    };
    await page.goto("http://127.0.0.1/");
    await button("添加函数").click();
    const insert = path => button("插入 " + path).click();
    const original = JSON.parse(await result.innerText());
    await button("props.text").click();
    assert.equal(await script.innerText(), "component.props.text");
    await script.press("ControlOrMeta+a");
    await insert("component.x");
    assert.equal(await script.innerText(), "component.x");
    assert.ok(await script.evaluate(el => el === document.activeElement));
    await script.press("ControlOrMeta+z");
    assert.equal(await script.innerText(), "component.props.text");
    await replace(script, "const color = component.props.;");
    await script.press("ArrowLeft");
    await insert("component.props.textColor");
    assert.equal(await script.innerText(), "const color = component.props.textColor;");
    assert.deepEqual(JSON.parse(await result.innerText()), original);
    await script.press("ControlOrMeta+a");
    await page.keyboard.type("component.props.");
    await page.locator(".cm-tooltip-autocomplete").filter({ hasText: "textColor" }).waitFor();
    await page.keyboard.type("textCol");
    await page.locator(".cm-tooltip-autocomplete li").filter({ hasText: "textColor" }).click();
    assert.equal(await script.innerText(), "component.props.textColor");

    await replace(script, 'if (event.type === "init") {\n  component.props.text = "等待";\n} else {\n  component.props.text = "温度 " + data.value;\n}');
    await replace(json, '{"value":81}');
    await script.locator(".fn-keyword").first().waitFor();
    assert.notEqual(await script.locator(".fn-keyword").first().evaluate(el => getComputedStyle(el).color),
      await script.locator(".fn-string").first().evaluate(el => getComputedStyle(el).color));
    await json.locator(".fn-literal").first().waitFor();
    await button("增大字号").click();
    assert.equal(await script.evaluate(el => getComputedStyle(el).fontSize), "16px");
    await button("测试初始化").click();
    await result.filter({ hasText: "等待" }).waitFor();
    await button("测试数据").click();
    await result.filter({ hasText: "温度 81" }).waitFor();
    assert.ok(await page.locator("dialog").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await button("应用函数").click();
    await button("编辑函数").click();
    await script.filter({ hasText: "data.value" }).waitFor();
    assert.equal(await script.evaluate(el => getComputedStyle(el).fontSize), "16px");

    await replace(script, "component.x = 1;\nwindow.alert(1);");
    await button("测试初始化").click();
    await result.filter({ hasText: "第 2 行" }).waitFor();
    assert.match(await page.evaluate(() => window.getSelection().toString()), /window/);
    await button("取消").click();
    await button("编辑函数").click();
    await script.filter({ hasText: "data.value" }).waitFor();
    await button("取消").click();
    for (const [type, path, value] of [
      ["smt-loader", "component.props.values.value", 65],
      ["bar-chart", "component.props.values[1]", 97],
    ]) {
      await page.goto("http://127.0.0.1/?type=" + type);
      await button("添加函数").click();
      await insert(path);
      await page.keyboard.insertText(" = " + value + ";");
      assert.equal(await script.innerText(), path + " = " + value + ";");
      await button("测试初始化").click();
      await result.filter({ hasText: String(value) }).waitFor();
      assert.equal(await result.locator("button").count(), 0);
      await button("查看组件对象").click();
      await button("插入 " + path).waitFor();
      await button("取消").click();
    }
    await page.goto("http://127.0.0.1/?readonly");
    await button("查看函数").click();
    await result.waitFor();
    assert.equal(await result.locator("button").count(), 0);
    await button("关闭组件函数").click();
    assert.deepEqual(errors, []);
    await page.close();
    console.log("PASS component editor", theme, width);
  }
} finally {
  await browser.close();
}
