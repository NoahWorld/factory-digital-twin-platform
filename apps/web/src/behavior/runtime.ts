/** Pure, discrete-event simulation. Only the run's own blackboard is writable. */
export const nodeLabels = {
  root: "开始", sequence: "顺序", selector: "选择", parallel: "并行", race: "竞速",
  condition: "条件判断", guard: "守卫", repeat: "循环", retry: "重试", invert: "取反",
  alwaysSuccess: "强制成功", timeout: "超时", wait: "等待", device: "设备作业", set: "赋值", add: "累加",
  log: "输出日志", subtree: "引用子树", success: "成功", failure: "失败",
  feedOne: "单件上料", waitExit: "等待出货", pause:"暂停仿真",stop:"结束仿真",
} as const;
export type NodeKind = keyof typeof nodeLabels;
export const nodeKinds: readonly NodeKind[] = Object.keys(nodeLabels) as NodeKind[];
export const operators = ["==", "!=", ">", ">=", "<", "<="] as const;
export type Operator = typeof operators[number];
export type TreeNode = {
  id: string; kind: NodeKind; name: string; x: number; y: number; children: string[];
  breakpoint?: boolean; key?: string; value?: number; op?: Operator; treeId?: string; message?: string; until?:boolean;
  target?: {projectId:string;version:number;frameId:string;objectId:string;label:string};
};
export type TreeDoc = {
  id: string; name: string; nodes: TreeNode[]; variables: Record<string, number>;
  // References only. The caller resolves bound values before starting a run.
  bindings?: Record<string, { projectId: string; versionId: string; point: string }>;
};
export type RuntimeStatus = "running" | "success" | "failure" | "error";
export type RuntimeLog = {
  time: number; nodeId: string; treeId: string; name: string; status: RuntimeStatus; message: string;
};

export function childLimit(kind: NodeKind): number {
  switch (kind) {
    case "root": case "guard": case "repeat": case "retry": case "invert":
    case "alwaysSuccess": case "timeout": return 1;
    case "sequence": case "selector": case "parallel": case "race": return Infinity;
    default: return 0;
  }
}

const maxDepth = 128, maxNodes = 4096, maxSteps = 50_000;
const micros = 1_000_000;

function requireValid(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}

function identifier(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256 && value.trim() === value &&
    !/[\u0000-\u001f\u007f]/.test(value) && !["__proto__", "prototype", "constructor"].includes(value);
}

function validVariables(variables: Record<string, number>) {
  requireValid(variables && typeof variables === "object" && !Array.isArray(variables), "变量格式无效");
  for (const [key, value] of Object.entries(variables)) {
    requireValid(identifier(key) && Number.isFinite(value), "变量名或初始值无效");
  }
}

function validDuration(seconds: number | undefined, allowZero: boolean): seconds is number {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return false;
  const ticks = Math.round(seconds * micros);
  return Number.isSafeInteger(ticks) && (ticks > 0 || allowZero && seconds === 0);
}

function checkNode(n: TreeNode, doc: TreeDoc) {
  requireValid(n && identifier(n.id) && nodeKinds.includes(n.kind), "节点编号或类型无效");
  requireValid(typeof n.name === "string" && n.name.trim() && n.name.length <= 256, "请填写节点名称");
  const label = "「" + n.name + "」";
  if(n.kind==="feedOne"||n.kind==="waitExit"||n.target!==undefined){
    const t=n.target;
    requireValid((n.kind==="root"||n.kind==="feedOne"||n.kind==="waitExit") &&
      t && identifier(t.projectId) && Number.isSafeInteger(t.version) && t.version>0 &&
      identifier(t.frameId) && identifier(t.objectId) && identifier(t.label),label+"请选择产线设备");
  }
  requireValid(n.until===undefined || (typeof n.until==="boolean" && (n.kind==="guard"||n.kind==="condition")),
    label+"判断时机无效");
  requireValid(Number.isFinite(n.x) && Number.isFinite(n.y), label + "坐标无效");
  requireValid(n.breakpoint === undefined || typeof n.breakpoint === "boolean", label + "断点配置无效");
  requireValid(Array.isArray(n.children) && n.children.length <= maxNodes && n.children.every(identifier),
    label + "下级节点无效");
  const limit = childLimit(n.kind);
  requireValid(n.children.length <= limit, label + (limit ? "只能有一个下级节点" : "不能连接下级节点"));
  requireValid(!limit || n.children.length, label + "缺少下级节点");
  if (["condition", "guard", "add", "set", "device"].includes(n.kind)) {
    requireValid(identifier(n.key) && Object.hasOwn(doc.variables, n.key), label + "请选择已声明的变量");
    if(n.kind==="set"||n.kind==="add")
      requireValid(!doc.bindings?.[n.key]?.point?.startsWith("output:"),label+"不能写入只读出口计数");
    if (n.kind !== "device") requireValid(Number.isFinite(n.value), label + "请填写有效数值");
    if (n.kind === "guard" || n.kind === "condition") {
      requireValid(n.op && operators.includes(n.op), label + "比较方式无效");
    }
  }
  if (n.kind === "repeat" || n.kind === "retry") {
    requireValid(Number.isInteger(n.value) && n.value! >= 1 && n.value! <= 10_000, label + "次数应为 1 至 10000 的整数");
  }
  if (n.kind === "wait" || n.kind === "timeout") {
    requireValid(validDuration(n.value, n.kind === "wait"),
      label + (n.kind === "wait" ? "请填写非负秒数" : "请填写正数秒数"));
  }
  if (n.kind === "log") requireValid(n.message === undefined || typeof n.message === "string" && n.message.length <= 1024,
    label + "日志内容无效或超过 1024 字");
}

type Plan = { id: string; root: TreeNode; nodes: Map<string, TreeNode>; depth: number };

function compile(doc: TreeDoc, library: TreeDoc[]) {
  requireValid(doc && identifier(doc.id) && Array.isArray(library), "行为树或模板库无效");
  const docs = new Map<string, TreeDoc>(), plans = new Map<string, Plan>();
  for (const source of library) {
    requireValid(source && identifier(source.id), "子树编号无效");
    if (source.id === doc.id) continue; // Editors may also pass the saved copy of the draft.
    requireValid(!docs.has(source.id), "模板库存在重复编号");
    docs.set(source.id, source);
  }
  docs.set(doc.id, doc);
  let total = 0;
  const defaults: Record<string, number> = {};

  function build(tree: TreeDoc, offset: number): Plan {
    const known = plans.get(tree.id);
    if (known) {
      requireValid(known.depth, "子树引用存在循环");
      return known;
    }
    requireValid(offset < maxDepth, "行为树嵌套过深");
    requireValid(typeof tree.name === "string" && tree.name.trim() && tree.name.length <= 256, "请填写行为树名称");
    requireValid(Array.isArray(tree.nodes) && (total += tree.nodes.length) <= maxNodes, "含子树最多支持 4096 个节点");
    validVariables(tree.variables);
    // The caller owns shared keys. Subtrees can supply additional defaults.
    for (const [key, value] of Object.entries(tree.variables)) if (!Object.hasOwn(defaults, key)) defaults[key] = value;
    const nodes = new Map<string, TreeNode>();
    let root: TreeNode | undefined;
    const parents = new Set<string>();
    for (const node of tree.nodes) {
      checkNode(node, tree);
      requireValid(!nodes.has(node.id), "节点编号重复");
      const copy = { ...node, children: [...node.children] };
      nodes.set(node.id, copy);
      if (node.kind === "root") {
        requireValid(!root, "只能设置一个开始节点");
        root = copy;
      }
      for (const id of node.children) {
        requireValid(!parents.has(id), "节点有多个父节点或重复连线");
        parents.add(id);
      }
    }
    requireValid(root, "缺少开始节点");
    requireValid(!parents.has(root.id), "开始节点不能有父节点或形成循环");
    for (const id of parents) requireValid(nodes.has(id), "连线指向不存在的节点");
    const plan = { id: tree.id, root, nodes, depth: 0 };
    plans.set(tree.id, plan);
    // With at most one incoming edge, a cycle cannot be reachable from the root.
    // Check reachability separately, including detached cycles.
    let reached = 0;
    function visit(node: TreeNode, level: number): number {
      requireValid(level <= maxDepth, "行为树嵌套过深");
      reached++;
      if (node.kind === "subtree") {
        const target = node.treeId && docs.get(node.treeId);
        requireValid(target, "「" + node.name + "」请选择有效子树");
        return build(target, level).depth + 1;
      }
      let depth = 1;
      for (const id of node.children) depth = Math.max(depth, 1 + visit(nodes.get(id)!, level + 1));
      return depth;
    }
    plan.depth = visit(root, offset + 1);
    requireValid(reached === nodes.size, "行为树存在未连接到开始节点的节点或循环连线");
    requireValid(offset + plan.depth <= maxDepth, "行为树嵌套过深");
    return plan;
  }
  const entry = build(doc, 0);
  return { plans, entry, defaults };
}

export function validateTree(doc: TreeDoc, library: TreeDoc[] = []): string[] {
  try { compile(doc, library); return []; }
  catch (error) { return [error instanceof Error ? error.message : "行为树无效"]; }
}

// Separate activations allow the same subtree to be used by concurrent branches.
type Activation = {
  tree: Plan; node: TreeNode; parent?: Activation; children: Set<Activation>;
  started: boolean; closed: boolean; iteration: number; deviceSeconds?: number;
};
type Job = { owner: Activation; action: "enter" | "wake" | "timeout"; tick: number; order: number };

// Simultaneous events use their insertion order. A branch completing exactly
// at its deadline wins against its timer. No wall-clock timers run in the UI.
function earlier(a: Job, b: Job) {
  return a.tick !== b.tick ? a.tick < b.tick :
    (a.action === "timeout") !== (b.action === "timeout") ? b.action === "timeout" : a.order < b.order;
}

function compare(left: number, op: Operator, right: number) {
  switch (op) {
    case "==": return left === right;
    case "!=": return left !== right;
    case "<": return left < right;
    case "<=": return left <= right;
    case ">": return left > right;
    case ">=": return left >= right;
  }
}

export class TreeRuntime {
  readonly variables: Record<string, number>;
  readonly written = new Set<string>();
  readonly states: Record<string, RuntimeStatus> = Object.create(null);
  readonly logs: RuntimeLog[] = [];
  status: RuntimeStatus = "running";
  steps = 0;
  private readonly plans: Map<string, Plan>;
  private readonly entry: Plan;
  private readonly queue: Job[] = [];
  private tick = 0;
  private order = 0;

  constructor(doc: TreeDoc, library: TreeDoc[] = [], inputs: Record<string, number> = {}) {
    const { plans, entry, defaults } = compile(doc, library);
    validVariables(inputs);
    for (const key of Object.keys(inputs)) requireValid(Object.hasOwn(defaults, key), "输入变量未声明：" + key);
    this.plans = plans;
    this.entry = entry;
    this.variables = { ...defaults, ...inputs };
    this.schedule(entry, entry.root);
  }

  get time() { return this.tick / micros; }
  get next(): TreeNode | undefined { return this.queue[0]?.owner.node; }
  get nextTreeId(): string | undefined { return this.queue[0]?.owner.tree.id; }

  // Min-heap for virtual-time events. Limit pending work as well as steps
  // so nested parallel subtree references cannot allocate unbounded jobs.
  private enqueue(owner: Activation, action: Job["action"], delay = 0) {
    const tick = this.tick + Math.round(delay * micros);
    requireValid(Number.isSafeInteger(tick), "累计仿真时间超出上限");
    const q = this.queue, job = { owner, action, tick, order: this.order++ };
    let index = q.length;
    requireValid(index < maxSteps, "待执行事件过多，请减少并行分支");
    while (index) {
      const parent = (index - 1) >> 1;
      if (!earlier(job, q[parent])) break;
      q[index] = q[parent];
      index = parent;
    }
    q[index] = job;
  }

  private dequeue() {
    const q = this.queue, job = q[0], last = q.pop()!;
    if (q.length) {
      let index = 0;
      while (2 * index + 1 < q.length) {
        let child = 2 * index + 1;
        if (child + 1 < q.length && earlier(q[child + 1], q[child])) child++;
        if (!earlier(q[child], last)) break;
        q[index] = q[child];
        index = child;
      }
      q[index] = last;
    }
    return job;
  }

  private schedule(tree: Plan, node: TreeNode, parent?: Activation) {
    const owner: Activation = { tree, node, parent, children: new Set(), started: false, closed: false, iteration: 0 };
    parent?.children.add(owner);
    this.enqueue(owner, "enter");
  }

  private child(owner: Activation, index = 0) {
    this.schedule(owner.tree, owner.tree.nodes.get(owner.node.children[index])!, owner);
  }

  private record(owner: Activation, status: RuntimeStatus, message: string) {
    const { node, tree } = owner;
    if (tree === this.entry) this.states[node.id] = status;
    if (this.logs.length === 1000) this.logs.shift();
    this.logs.push({ time: this.time, treeId: tree.id, nodeId: node.id, name: node.name, status, message });
  }

  private cancel(owner: Activation) {
    owner.closed = true;
    if (owner.started && owner.tree === this.entry) delete this.states[owner.node.id];
    for (const child of owner.children) this.cancel(child);
  }

  private finish(owner: Activation, ok: boolean, message?: string) {
    owner.closed = true;
    for (const child of owner.children) this.cancel(child);
    const status = ok ? "success" : "failure";
    this.record(owner, status, message ?? (ok ? "成功" : "失败"));
    const parent = owner.parent;
    if (!parent) { this.status = status; return; }
    parent.children.delete(owner);
    const { node } = parent;
    parent.iteration++;
    switch (node.kind) {
      case "sequence":
      case "selector":
        if (ok === (node.kind === "sequence") && parent.iteration < node.children.length) {
          this.child(parent, parent.iteration);
          return;
        }
        break;
      case "parallel": // all must succeed, fail fast
        if (ok && parent.children.size > 0) return;
        break;
      case "repeat":
      case "retry": // includes the first attempt
        if (ok === (node.kind === "repeat") && parent.iteration < node.value!) {
          this.child(parent);
          return;
        }
        break;
      case "invert": ok = !ok; break;
      case "alwaysSuccess": ok = true; break;
      // race settles on the first terminal result. All other wrappers
      // propagate their single child's result.
    }
    this.finish(parent, ok);
  }

  private enter(owner: Activation) {
    const n = owner.node;
    owner.started = true;
    switch (n.kind) {
      case "feedOne": case "waitExit": case "pause": case "stop": throw Error("此节点需要 Plant 事件，请保存后选择「去产线试算」。");
      case "success": return this.finish(owner, true);
      case "failure": return this.finish(owner, false);
      case "log": return this.finish(owner, true, n.message || n.name);
      case "device": {
        // Capture the duration once. Concurrent writes only affect future jobs.
        const seconds = this.variables[n.key!];
        requireValid(validDuration(seconds, true), "模拟设备作业的时长「" + n.key + "」必须是有效的非负秒数");
        owner.deviceSeconds = Math.round(seconds * micros) / micros;
        this.record(owner, "running", "模拟设备作业，预计耗时 " + owner.deviceSeconds + " 秒");
        return this.enqueue(owner, "wake", seconds);
      }
      case "set":
      case "add": {
        const result = n.kind === "set" ? n.value! : this.variables[n.key!] + n.value!;
        requireValid(Number.isFinite(result), "计算结果溢出");
        this.variables[n.key!] = result;
        this.written.add(n.key!);
        return this.finish(owner, true, n.key + " = " + result);
      }
      case "condition":
      case "guard": {
        const value = this.variables[n.key!];
        const pass = compare(value, n.op!, n.value!);
        const expression = n.key + "(" + value + ") " + n.op + " " + n.value;
        if (!pass || n.kind === "condition") return this.finish(owner, pass, expression);
        this.record(owner, "running", expression);
        this.child(owner);
        return;
      }
    }
    this.record(owner, "running", n.kind === "wait" ? "等待 " + n.value + " 秒" : "进入");
    switch (n.kind) {
      case "wait": return this.enqueue(owner, "wake", n.value);
      case "timeout":
        this.enqueue(owner, "timeout", n.value);
        this.child(owner);
        return;
      case "subtree": {
        const tree = this.plans.get(n.treeId!)!;
        return this.schedule(tree, tree.root, owner);
      }
      case "parallel":
      case "race":
        n.children.forEach((_, index) => this.child(owner, index));
        return;
      default: this.child(owner);
    }
  }

  /** Enter exactly one node. Settle internal events up to the next node, so
   * callers can pause before a breakpoint by inspecting next?.breakpoint. */
  step(): void {
    if (this.status !== "running") return;
    let owner = this.dequeue().owner;
    try {
      requireValid(this.steps < maxSteps, "执行超过 50000 步，请减少循环次数");
      this.steps++;
      this.enter(owner);
      while (this.status === "running") {
        const job = this.queue[0];
        requireValid(job, "行为树无法继续执行");
        if (job.owner.closed) { this.dequeue(); continue; }
        this.tick = job.tick;
        if (job.action === "enter") return;
        owner = this.dequeue().owner;
        if (job.action === "wake") this.finish(owner, true,
          owner.deviceSeconds === undefined ? undefined : "模拟设备作业完成，耗时 " + owner.deviceSeconds + " 秒");
        else this.finish(owner, false, "已超时");
      }
      this.queue.length = 0;
    } catch (reason) {
      this.status = "error";
      this.queue.length = 0;
      for (const id of Object.keys(this.states)) if (this.states[id] === "running") this.states[id] = "error";
      this.record(owner, "error", reason instanceof Error ? reason.message : "执行异常");
    }
  }
}
