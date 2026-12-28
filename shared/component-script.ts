/**
 * An intentionally small function-body language. Parsed closures only use the
 * operations below. No ambient names, prototype lookups, callbacks or loops.
 * Inputs must be plain JSON. Run this before the component's normal validator.
 */
type Fields = Record<string, unknown>;
type Run = {
  component: Fields;
  data: unknown;
  event: Fields;
  locals: unknown[];
  budget: number;
  characters: number;
};
type Expr = (run: Run) => unknown;
type Statement = (run: Run) => boolean; // true propagates return out of a block
type Token = { text: string; line: number };

const forbidden = new Set(["__proto__", "prototype", "constructor"]);
const layout = new Set(["x", "y", "width", "height", "zIndex", "visible"]);
const identifier = /^[$_\p{ID_Start}][$_\p{ID_Continue}]*$/u;
const precedence = new Map([
  ["??", 1], ["||", 2], ["&&", 3],
  ["==", 4], ["!=", 4], ["===", 4], ["!==", 4],
  ["<", 5], ["<=", 5], [">", 5], [">=", 5],
  ["+", 6], ["-", 6], ["*", 7], ["/", 7], ["%", 7],
]);
const math = new Map<string, (...args: number[]) => number>([
  ["round", Math.round], ["abs", Math.abs], ["floor", Math.floor], ["ceil", Math.ceil],
  ["min", Math.min], ["max", Math.max],
]);

function fail(line: number, message: string): never {
  throw new Error("第 " + line + " 行：" + message);
}

function tokenize(code: string): Token[] {
  if (typeof code !== "string" || code.length > 4096) fail(1, "函数体最多 4096 个字符");
  const pattern = /\s+|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\r\n])*'|"(?:\\.|[^"\\\r\n])*"|(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?|[$_\p{ID_Start}][$_\p{ID_Continue}]*|===|!==|[!=<>+\-*/]=|&&|\|\||\?\?|\?\.|[{}()[\].,;?:!=+\-*/%<>]/uy;
  const tokens: Token[] = [];
  let line = 1;
  while (pattern.lastIndex < code.length) {
    const text = pattern.exec(code)?.[0];
    if (!text) fail(line, "不支持的字符或字符串未闭合");
    if (!/^\s|^\/\/|^\/\*/.test(text)) {
      if (tokens.length >= 1024) fail(line, "函数体过于复杂，请拆简条件");
      tokens.push({ text, line });
    }
    line += text.match(/\r\n?|\n|\u2028|\u2029/g)?.length ?? 0;
  }
  if (!tokens.length) fail(1, "请输入函数体");
  tokens.push({ text: "", line });
  return tokens;
}

function stringLiteral({ text, line }: Token): string {
  // Adapt single-quoted literals to JSON string escapes.
  const body = text.slice(1, -1).replace(/\\.|"/g, c => c === "\\'" ? "'" : c === '"' ? '\\"' : c);
  try { return JSON.parse('"' + body + '"'); }
  catch { fail(line, "字符串转义无效"); }
}

function keyOf(value: unknown, line: number): string {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value !== "string" || value.length > 200 || forbidden.has(value)) fail(line, "不允许访问此字段");
  return value;
}

function read(value: unknown, key: string, line: number) {
  if (value == null) fail(line, "无法读取空值，请先判断数据或使用 ?.");
  // Only own data properties. Don't execute getters or read methods.
  const field = Object.getOwnPropertyDescriptor(value, key);
  if (field && (!("value" in field) || typeof field.value === "function")) fail(line, "仅支持数据字段");
  return field?.value as unknown;
}

function scalar(value: unknown, line: number) {
  if (typeof value === "string" && value.length > 4096) fail(line, "字段文字过长");
  if (value == null || typeof value === "number" || typeof value === "boolean" || typeof value === "string") return value;
  fail(line, "需要单个值，请指定数据字段或数组下标");
}

function number(value: unknown, line: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(line, "需要有限数值，请检查数据类型和除数");
  return value;
}

function charge(run: Run, line: number, cost = 1) {
  run.budget -= cost;
  if (run.budget < 0) fail(line, "计算量超限，请减少运算或数组元素");
}

function textValue(run: Run, value: string, line: number) {
  run.characters -= value.length;
  if (value.length > 4096 || run.characters < 0) fail(line, "生成的文字过长");
  return value;
}

// Budget every materialized element, including repeated aliases within nested
// arrays. Never store a reference to the source, event, or authored properties.
function copyValue(run: Run, value: unknown, line: number, depth: number): unknown {
  charge(run, line);
  if (depth > 12) fail(line, "属性嵌套太深");
  if (value === undefined) fail(line, "数据字段缺失，请检查字段路径或使用 ?? 设置默认值");
  if (Array.isArray(value)) {
    if (value.length > 256) fail(line, "单个数组最多 256 项");
    return Array.from({ length: value.length }, (_, i) => copyValue(run, read(value, String(i), line), line, depth + 1));
  }
  if (typeof value === "string") return textValue(run, value, line);
  return typeof value === "number" ? number(value, line) : scalar(value, line);
}

function write(run: Run, path: string[], value: unknown, line: number) {
  let target = run.component;
  for (const [i, key] of path.entries()) {
    if (!Object.hasOwn(target, key) && !(i === 0 && key === "visible")) fail(line, "组件没有属性 " + path.slice(0, i + 1).join("."));
    if (Array.isArray(target) && !/^(?:0|[1-9]\d*)$/.test(key)) fail(line, "仅可修改已有数组项");
    if (i === path.length - 1) {
      target[key] = copyValue(run, value, line, path.length);
      break;
    }
    const current = read(target, key, line);
    if (!current || typeof current !== "object") fail(line, "无法修改 " + key + " 的下级字段");
    charge(run, line, Array.isArray(current) ? current.length : Object.keys(current).length);
    // Copy each path segment before assigning. Snapshot aliases and inputs
    // stay immutable even when writing into component.props.values or rows.
    target[key] = Array.isArray(current) ? current.slice() : { ...current };
    target = target[key] as Fields;
  }
}

function operation(run: Run, op: string, a: unknown, b: unknown, line: number): unknown {
  if (op === "===" || op === "!==") return op === "===" ? a === b : a !== b;
  if (op === "==" || op === "!=") {
    const same = a === b || (a == null && b == null);
    return op === "==" ? same : !same;
  }
  if (op === "+" && (typeof a === "string" || typeof b === "string")) {
    return textValue(run, String(scalar(a, line)) + String(scalar(b, line)), line);
  }
  const x = number(a, line), y = number(b, line);
  switch (op) {
    case "<": return x < y;
    case "<=": return x <= y;
    case ">": return x > y;
    case ">=": return x >= y;
    case "+": return number(x + y, line);
    case "-": return number(x - y, line);
    case "*": return number(x * y, line);
    case "/": return number(x / y, line);
    case "%": return number(x % y, line);
    default: fail(line, "不支持的运算符");
  }
}

/** Compile once per saved function. The caller supplies a fresh base node on each event. */
export function compileComponentScript(code: string): (component: Fields, data: unknown, event: Fields) => Fields {
  const tokens = tokenize(code);
  let index = 0, depth = 0, nextLocal = 0;
  let locals = new Map<string, { slot: number; constant: boolean }>();
  const current = () => tokens[index];
  const at = (s: string) => current().text === s;
  const take = (s: string) => {
    if (!at(s)) return false;
    index++;
    return true;
  };
  const expect = (s: string) => {
    if (!take(s)) fail(current().line, "此处需要 " + s);
  };
  const name = () => {
    const { text, line } = current();
    if (!identifier.test(text) || forbidden.has(text)) fail(line, "变量名或字段名无效");
    index++;
    return text;
  };
  const enter = () => {
    if (++depth > 32) fail(current().line, "表达式或条件嵌套过深");
  };

  function list(end: string): Expr[] {
    const items: Expr[] = [];
    if (!at(end)) {
      do { items.push(expression()); } while (take(",") && !at(end));
    }
    expect(end);
    return items;
  }

  function builtin(id: string, line: number): Expr {
    let fn: ((...args: number[]) => number) | undefined;
    if (id === "Math") {
      expect(".");
      fn = math.get(name());
      if (!fn) fail(line, "不支持此 Math 函数");
    }
    expect("(");
    const args = list(")");
    if (!args.length || (fn !== Math.min && fn !== Math.max && args.length !== 1)) fail(line, "函数参数数量不正确");
    return run => {
      if (fn) return number(fn(...args.map(arg => number(arg(run), line))), line);
      const value = scalar(args[0](run), line);
      if (id === "Boolean") return Boolean(value);
      if (id === "Number") return number(Number(value), line);
      return textValue(run, String(value), line);
    };
  }

  function primary(): Expr {
    const t = current();
    const { text, line } = t;
    if (take("(")) {
      const expr = expression();
      expect(")");
      return expr;
    }
    if (take("[")) {
      const items = list("]");
      if (items.length > 256) fail(line, "单个数组最多 256 项");
      return run => items.map(item => item(run));
    }
    if (/^["']/.test(text)) {
      index++;
      const value = stringLiteral(t);
      return () => value;
    }
    if (/^[\d.]/.test(text)) {
      index++;
      const value = number(Number(text), line);
      return () => value;
    }
    const id = name();
    if (id === "true" || id === "false") return () => id === "true";
    if (id === "null") return () => null;
    if (id === "undefined") return () => undefined;
    if (id === "data" || id === "event" || id === "component") return run => run[id];
    if (["Math", "String", "Number", "Boolean"].includes(id)) return builtin(id, line);
    const variable = locals.get(id);
    if (!variable) fail(line, "未定义变量 " + id);
    return run => run.locals[variable.slot];
  }

  function operand(): Expr {
    const { text, line } = current();
    if (take("!") || take("-") || take("+")) {
      const rhs = expression(8);
      return run => {
        const value = rhs(run);
        if (text === "!") return !value;
        return text === "-" ? -number(value, line) : number(Number(scalar(value, line)), line);
      };
    }
    const base = primary();
    const chain: { optional: boolean; key: Expr; line: number }[] = [];
    while (at(".") || at("?.") || at("[")) {
      const keyLine = current().line;
      const optional = take("?.");
      if (take("[")) {
        const key = expression();
        expect("]");
        chain.push({ optional, key, line: keyLine });
      } else {
        if (!optional) expect(".");
        const key = name();
        chain.push({ optional, key: () => key, line: keyLine });
      }
    }
    if (at("(")) fail(current().line, "只能调用指定的内置函数");
    return run => {
      charge(run, line, 1 + chain.length);
      let value = base(run);
      for (const field of chain) {
        if (value == null && field.optional) return undefined;
        value = read(value, keyOf(field.key(run), field.line), field.line);
      }
      return value;
    };
  }

  function expression(min = 0): Expr {
    enter();
    let result = operand();
    while (true) {
      const { text: op, line } = current();
      const priority = precedence.get(op);
      if (!priority || priority < min) break;
      index++;
      const left: Expr = result;
      const right = expression(priority + 1);
      result = run => {
        const a = left(run);
        if (op === "&&") return a && right(run);
        if (op === "||") return a || right(run);
        if (op === "??") return a ?? right(run);
        return operation(run, op, a, right(run), line);
      };
    }
    if (min === 0 && take("?")) {
      const test = result, yes = expression();
      expect(":");
      const no = expression();
      result = run => test(run) ? yes(run) : no(run);
    }
    depth--;
    return result;
  }

  function terminate() {
    if (take(";") || at("}") || at("") || current().line > tokens[index - 1].line) return;
    fail(current().line, "此处需要分号或换行");
  }

  function assignment(): Statement {
    const line = current().line;
    const declaration = take("const") || take("let") ? tokens[index - 1].text : "";
    const id = name();
    const path: string[] = [];
    let variable = locals.get(id);
    if (declaration) {
      if (variable || /^(component|event|data|Math|String|Number|Boolean|true|false|null|undefined|if|else|const|let|return|this|new|function|class)$/.test(id))
        fail(line, "保留或重复的变量名 " + id);
    } else if (id === "component") {
      expect(".");
      const root = name();
      path.push(root);
      if (root === "props") {
        while (at(".") || at("[")) {
          if (take(".")) path.push(name());
          else {
            expect("[");
            const token = current();
            if (!/^(0|[1-9]\d*)$/.test(token.text) && !/^["']/.test(token.text)) fail(token.line, "写入目标需要固定字段或下标");
            path.push(keyOf(/^["']/.test(token.text) ? stringLiteral(token) : token.text, token.line));
            index++;
            expect("]");
          }
        }
        if (path.length === 1) fail(line, "请具体指定 component.props 下的属性");
      } else if (!layout.has(root)) fail(line, "此组件字段不可写");
    } else if (!variable || variable.constant) fail(line, "只能修改组件属性或 let 变量");
    const op = current().text;
    if (declaration || !["+=", "-=", "*=", "/="].includes(op)) expect("=");
    else index++;
    const rhs = expression();
    terminate();
    if (declaration) {
      variable = { slot: nextLocal++, constant: declaration === "const" };
      locals.set(id, variable);
    }
    return run => {
      let value = rhs(run);
      if (op !== "=") {
        const previous = variable ? run.locals[variable.slot] :
          path.reduce<unknown>((obj, field) => read(obj, field, line), run.component);
        value = operation(run, op[0], previous, value, line);
      }
      if (variable) run.locals[variable.slot] = value;
      else write(run, path, value, line);
      return false;
    };
  }

  function statement(): Statement {
    if (take(";")) return () => false;
    if (take("{")) {
      const block = sequence();
      expect("}");
      return block;
    }
    if (take("if")) {
      expect("(");
      const test = expression();
      expect(")");
      const yes = branch(), no = take("else") ? branch() : null;
      return run => test(run) ? yes(run) : no?.(run) ?? false;
    }
    if (take("return")) {
      if (current().line === tokens[index - 1].line) take("component");
      terminate();
      return () => true;
    }
    return assignment();
  }

  function branch(): Statement {
    enter();
    const outer = locals;
    locals = new Map(outer);
    const body = statement();
    locals = outer;
    depth--;
    return body;
  }

  function sequence(): Statement {
    const items: Statement[] = [];
    while (!at("") && !at("}")) {
      if (at("{")) items.push(branch());
      else items.push(statement());
    }
    return run => items.some(item => item(run));
  }

  const body = sequence();
  if (!at("")) fail(current().line, "多余的结束花括号");
  return (component, data, event) => {
    const result = { ...component, props: { ...(component.props as Fields) } };
    body({ component: result, data, event, locals: [], budget: 4096, characters: 32768 });
    return result;
  };
}
