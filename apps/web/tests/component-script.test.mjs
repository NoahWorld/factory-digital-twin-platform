import test from "node:test";
import assert from "node:assert/strict";
import { compileComponentScript as compile } from "../../../shared/component-script.ts";
import { COMPONENT_FUNCTION_LIMIT } from "../../../shared/component-function.ts";

const node = Object.freeze({
  id: "station",
  x: 20, y: 10, width: 150, height: 100, zIndex: 1,
  props: Object.freeze({ text: "设备", textColor: "#fff", values: Object.freeze([20, 80]) }),
});
const init = { type: "init" };
const sample = { type: "data", sourceType: "websocket" };
const valueOf = (expr, data = {}) => compile("component.props.text = " + expr + ";")(node, data, sample).props.text;

test("one function handles init and later samples without changing the authored node", () => {
  const run = compile([
    'if (event.type === "init") { component.props.text = "等待数据"; return; }',
    "component.props.text = '设备 ' + String(data.temperature);",
    'component.props.textColor = data.temperature >= 80 ? "#ef4444" : "#22c55e";',
    "return component;",
  ].join("\n"));
  const waiting = run(node, null, init);
  assert.equal(waiting.props.text, "等待数据");
  const warning = run(node, { temperature: 80 }, sample);
  assert.equal(warning.props.text, "设备 80");
  assert.equal(warning.props.textColor, "#ef4444");
  const normal = run(node, { temperature: 79 }, { ...sample, sourceType: "rest_polling" });
  assert.equal(normal.props.textColor, "#22c55e");
  assert.notEqual(normal, warning);
  assert.notEqual(normal.props, node.props);
  assert.equal(node.props.text, "设备");
});

test("numeric fields, local scope, grouping, comparisons, optional paths and early returns", () => {
  const run = compile([
    "// 临时变量仅限本次调用",
    "const 数值 = Number(data?.rows?.[0]?.value ?? 0)",
    "let score = 0",
    "if (数值 > 80 && event.type === 'data') { score = Math.min(100, 数值) }",
    "else if (数值 >= 60) score = Math.floor(数值 / 10) * 10;",
    "else { component.visible = false; return component }",
    "component.visible = true;",
    "component.width = Math.round(component.width * score / 100);",
    "component.x += 2; component.y -= 1; component.height *= 2; component.zIndex = 3",
    "component.props.text = '进度 ' + score + '%'",
  ].join("\n"));
  assert.equal(run(node, null, init).visible, false);
  assert.equal(run(node, { rows: [] }, sample).visible, false);
  assert.equal(run(node, { rows: [{ value: "65" }] }, sample).width, 90);
  const result = run(node, { rows: [{ value: 123 }] }, sample);
  assert.equal(result.props.text, "进度 100%");
  assert.deepEqual([result.x, result.y, result.height, result.zIndex], [22, 9, 200, 3]);
  assert.equal(result.visible, true);
});

test("copy-on-write protects nested fields and input arrays", () => {
  const equipment = Object.freeze({ ...node, props: Object.freeze({ values: Object.freeze({ value: 10, speed: 5 }) }) });
  const modify = compile("component.props.values.value = data.amount");
  const result = modify(equipment, { amount: 42 }, sample);
  assert.deepEqual(result.props.values, { value: 42, speed: 5 });
  assert.equal(equipment.props.values.value, 10);
  const data = { a: 9, b: 2, pairs: Object.freeze([Object.freeze([1, 2])]) };
  assert.deepEqual(compile("component.props.values = [data.a, data.b]")(node, data, sample).props.values, [9, 2]);
  const next = compile("component.props.values = data.pairs; component.props.values[0][1] *= 4;")(node, data, sample);
  assert.deepEqual(next.props.values, [[1, 8]]);
  assert.deepEqual(data.pairs, [[1, 2]]);
  assert.notEqual(next.props.values, data.pairs);
  assert.deepEqual(node.props.values, [20, 80]);
  assert.throws(() => compile("component.x = 3; component.props.badKey = 1;")(node, {}, sample), /没有属性/);
  assert.equal(node.x, 20);
});

test("only explicit values and allowed operators are evaluated", () => {
  assert.equal(valueOf("1 + 5 * 4 % 7"), 7);
  assert.equal(valueOf("true ? 5 : 1 / 0"), 5);
  assert.equal(valueOf("Math.ceil(Math.abs(-.3)) + Math.max(2,3)"), 4);
  assert.equal(valueOf("Boolean(false || 2 >= 1 && 5 !== 3)"), true);
  assert.equal(valueOf("data.none == null || data.none.value"), true);
  assert.equal(valueOf("!data.flag && false && data.missing[0]"), false);
  assert.equal(valueOf("data['工位'][1] ?? 0", { 工位: [2, 7] }), 7);
  assert.equal(valueOf("/* literal */ 'a\\'b\"c\\n\\u4e2d'"), "a'b\"c\n中");
  assert.equal(valueOf("data.text.length", { text: "ABC" }), 3);
  assert.equal(valueOf("data.shadow ?? '无'", Object.create({ shadow: "inherited" })), "无");
  let called = false;
  assert.throws(() => valueOf("data.value", { get value() { called = true; } }), /仅支持数据字段/);
  assert.equal(called, false);
});

test("syntax errors, forbidden writes, untrusted names and local side effects are rejected", () => {
  for (const code of [
    "while(true) {}", "for(;;) {}", "return data", "return component.x",
    "component.id = 'x'", "component.props = []", "component.props.__proto__.value = 1",
    "component.props['prototype'] = 4", "data.value = 2", "event.type = 'x'",
    "const a = 2; a = 3", "if (true) {let a = 3;} component.x = a",
    "component.x = data.constructor", "component.x = data.hasOwnProperty('x')",
    "component.x = this.x", "component.x = Math.random()", "component.x = window",
    "component.x = String.fromCharCode(3)", "component.x = document.cookie",
    "component.x = (data.value = 4)", "component.x = (() => 1)()",
    "component.x = 2e999", "if (true) {", 'component.x = "invalid', "", "// empty",
  ]) assert.throws(() => compile(code), /第 \d+ 行/, code);
  for (const key of ["constructor", "prototype", "__proto__"]) {
    assert.throws(() => valueOf("data[data.key]", { key }), /不允许访问/);
  }
  assert.throws(() => compile("component.x = 3;\n/* line */\ncomponent.y = ;"), /第 3 行/);
  assert.throws(() => compile("const a = 2;\ncomponent.x = a / 0;")(node, {}, sample), /第 2 行/);
  assert.throws(() => valueOf("data.missing"), /缺失/);
  assert.throws(() => valueOf("data.obj", { obj: { value: 1 } }), /单个值/);
});

test("size, expansion and nesting budgets bound both parsing and evaluation", () => {
  assert.throws(() => compile("x".repeat(COMPONENT_FUNCTION_LIMIT + 1)), /4096/);
  assert.throws(() => compile(";".repeat(1050)), /复杂/);
  assert.throws(() => valueOf("(".repeat(40) + "1" + ")".repeat(40)), /嵌套/);
  assert.throws(() => compile("let a = 'xx';" + "a += a;".repeat(13))(node, {}, sample), /过长/);
  assert.throws(() => valueOf("data.cells", { cells: Array(257).fill(2) }), /256/);
  const deep = []; deep.push(deep);
  assert.throws(() => valueOf("data.value", { value: deep }), /嵌套/);
  assert.throws(() => compile("let arr = [1];" + "arr = [arr,arr,arr,arr];".repeat(7)
    + "component.props.values = arr;")(node, {}, sample), /计算量/);
});
