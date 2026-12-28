import { test } from "node:test";
import assert from "node:assert/strict";
import { TreeRuntime, childLimit, nodeKinds, nodeLabels, operators, validateTree } from "../src/behavior/runtime.ts";

const key = "工位.计数";
const node = (id, kind, children=[], props={}) => ({ id, kind, children, name:id, x:10, y:20, ...props });
const leaf = (id, kind, props) => node(id,kind,[],props);
const wait = (id, value) => leaf(id,"wait",{value});
const add = (id, value=1) => leaf(id,"add",{key,value});
const doc = (nodes, id="main") => ({
  id, name:id, variables:{[key]:0}, nodes:[node("root","root",[nodes[0].id]), ...nodes],
});
const sequence = (...nodes) => doc([node("sequence","sequence",nodes.map(n=>n.id)),...nodes]);

function finish(run) {
  let count = 0;
  while (run.status === "running") {
    assert.ok(++count < 51000);
    assert.ok(run.next);
    run.step();
  }
  assert.equal(run.next,undefined);
  assert.equal(run.nextTreeId,undefined);
  const steps = run.steps;
  run.step();
  assert.equal(run.steps,steps);
  return run;
}
const simulate = (tree, library, inputs) => finish(new TreeRuntime(tree,library,inputs));

test("palette exposes distinct names and valid connection counts",()=>{
  assert.ok(nodeKinds.length >= 15);
  assert.equal(new Set(Object.values(nodeLabels)).size,nodeKinds.length);
  for (const kind of nodeKinds) {
    const expected = ["sequence","selector","parallel","race"].includes(kind) ? Infinity :
      ["root","guard","repeat","retry","invert","alwaysSuccess","timeout"].includes(kind) ? 1 : 0;
    assert.equal(childLimit(kind),expected,kind);
  }
});

test("one step per entry, breakpoint before writes, deterministic wait and isolated blackboard",()=>{
  const set = leaf("write","set",{key,value:7,breakpoint:true});
  const tree = sequence(wait("start",.1),wait("transfer",.2),set,add("count",3),leaf("done","log",{message:"工单完成"}));
  const run = new TreeRuntime(tree,[],{[key]:42});
  assert.equal(run.steps,0);
  assert.equal(run.next.kind,"root");
  assert.equal(run.nextTreeId,"main");
  for (const id of ["root","sequence","start","transfer"]) {
    assert.equal(run.next.id,id);
    run.step();
  }
  assert.equal(run.steps,4);
  assert.equal(run.next.breakpoint,true);
  assert.equal(run.variables[key],42);
  assert.equal(run.time,.3);
  assert.equal(run.states.sequence,"running");
  assert.equal(run.states.transfer,"success");
  // Editing the draft cannot alter a run that is paused at the breakpoint.
  set.value = 100;
  tree.nodes[1].children.length = 0;
  run.step();
  assert.equal(run.variables[key],7);
  finish(run);
  assert.equal(run.status,"success");
  assert.equal(run.steps,7);
  assert.equal(run.variables[key],10);
  assert.equal(tree.variables[key],0);
  assert.ok(run.logs.some(line=>line.message === "工单完成" && line.time === .3));
});

test("device simulation captures a variable per job, even when another branch changes it",()=>{
  const job = id=>leaf(id,"device",{key});
  const tree=doc([node("line","sequence",["both","second"]),
    node("both","parallel",["first","adjust"]),job("first"),leaf("adjust","set",{key,value:2}),job("second")]);
  const run=simulate(tree,[],{[key]:1.25});
  assert.equal(run.status,"success");
  assert.equal(run.time,3.25);
  assert.equal(run.variables[key],2);
  assert.deepEqual(run.logs.filter(line=>line.nodeId==="first" || line.nodeId==="second")
    .map(line=>[line.time,line.status,line.message]),[
    [0,"running","模拟设备作业，预计耗时 1.25 秒"],[1.25,"success","模拟设备作业完成，耗时 1.25 秒"],
    [1.25,"running","模拟设备作业，预计耗时 2 秒"],[3.25,"success","模拟设备作业完成，耗时 2 秒"],
  ]);
  const zero=simulate(doc([job("instant")]));
  assert.equal(zero.status,"success");
  assert.equal(zero.time,0);
  const stopped=simulate(doc([node("deadline","timeout",["slow"],{value:1}),job("slow")]),[],{[key]:2});
  assert.equal(stopped.status,"failure");
  assert.equal(stopped.time,1);
  assert.ok(!stopped.logs.some(line=>line.nodeId==="slow" && line.status==="success"));
});

test("device duration requires a declared variable and a safe value at node entry",()=>{
  for(const name of [undefined,"missing"]) {
    assert.match(validateTree(doc([leaf("work","device",{key:name})]))[0],/已声明/);
  }
  for(const value of [-1,1e-8,Number.MAX_VALUE]) {
    const run=simulate(sequence(leaf("update","set",{key,value}),leaf("work","device",{key}),add("after")));
    assert.equal(run.status,"error");
    assert.equal(run.time,0);
    assert.equal(run.states.after,undefined);
    assert.match(run.logs.at(-1).message,/非负秒数/);
  }
});

test("all numeric comparisons and guard branches respect external input overrides",()=>{
  const conditions={"==":[false,true,false],"!=":[true,false,true],"<":[true,false,false],"<=":[true,true,false],
    ">":[false,false,true],">=":[false,true,true]};
  for (const op of operators) {
    for (const [index,input] of [-1,0,1].entries()) {
      const check={key,op,value:0};
      const expected=conditions[op][index];
      const inputs={[key]:input};
      const tested=simulate(doc([leaf("test","condition",check)]),[],inputs);
      const guarded=simulate(doc([node("test","guard",["work"],check),add("work")]),[],inputs);
      assert.equal(tested.status,expected?"success":"failure",op);
      assert.equal(guarded.status,tested.status,op);
      assert.equal(guarded.variables[key],input+Number(expected));
      assert.equal(inputs[key],input);
    }
  }
});

test("selector skips remaining choices and failed sequences skip side effects",()=>{
  const tree = doc([node("choices","selector",["first","second","third"]),
    node("first","sequence",["bad","ignored"]),leaf("bad","failure"),add("ignored",100),add("second"),add("third",20)]);
  const run=simulate(tree);
  assert.equal(run.status,"success");
  assert.equal(run.variables[key],1);
  assert.equal(run.states.first,"failure");
  assert.equal(run.states.third,undefined);
  assert.equal(run.states.ignored,undefined);
});

test("parallel joins the slowest branch, orders writes by virtual time and preserves ties",()=>{
  const tree=doc([node("join","parallel",["A","B","C"]),
    node("A","sequence",["long","late"]),wait("long",4),add("late",3),
    node("B","sequence",["short","set"]),wait("short",2),leaf("set","set",{key,value:5}),
    node("C","sequence",["same","now"]),wait("same",2),add("now",1)]);
  const run=simulate(tree);
  assert.equal(run.time,4);
  assert.equal(run.variables[key],9);
  assert.deepEqual(run.logs.filter(l=>l.message.includes(" = ")).map(l=>[l.time,l.nodeId]),[[2,"set"],[2,"now"],[4,"late"]]);
  assert.deepEqual(simulate(tree).logs,run.logs);
});

test("parallel fails fast and race cancels all slower pending work",()=>{
  for (const [kind,end] of [["race","success"],["race","failure"],["parallel","failure"]]) {
    const tree=doc([node("join",kind,["A","B"]),
      node("A","sequence",["long","late"]),wait("long",90),add("late"),
      node("B","sequence",["short","result"]),wait("short",2),leaf("result",end)]);
    const run=simulate(tree);
    assert.equal(run.time,2);
    assert.equal(run.status,end);
    assert.equal(run.variables[key],0);
    assert.ok(!Object.values(run.states).includes("running"));
  }
});

test("deadlines cancel the unfinished branch but allow exact completion",()=>{
  for (const seconds of [1,2,3]) {
    const run=simulate(doc([node("deadline","timeout",["job"],{value:2}),
      node("job","sequence",["delay","increment"]),wait("delay",seconds),add("increment")]));
    assert.equal(run.time,Math.min(2,seconds));
    assert.equal(run.status,seconds<=2?"success":"failure");
    assert.equal(run.variables[key],Number(seconds<=2));
  }
});

test("repeat, retry, invert and force-success use different termination rules",()=>{
  const tree=doc([node("loop","repeat",["attempt"],{value:3}),
    node("attempt","retry",["cycle"],{value:5}),
    node("cycle","sequence",["incr","test"]),add("incr"),
    leaf("test","condition",{key,op:">=",value:3})]);
  const run=simulate(tree);
  assert.equal(run.variables[key],5);
  assert.equal(run.status,"success");
  tree.nodes[2].value=2;
  const failed=simulate(tree);
  assert.equal(failed.status,"failure");
  assert.equal(failed.variables[key],2);
  for(const kind of ["invert","alwaysSuccess"]) for(const result of ["success","failure"]) {
    const decorated=simulate(doc([node("wrapper",kind,["task"]),leaf("task",result)]));
    assert.equal(decorated.status,kind==="invert" && result==="success"?"failure":"success");
  }
});

test("two concurrent subtree activations share input values and keep parent states distinct",()=>{
  const sub=sequence(wait("delay",1),add("part"));
  sub.id="unit";
  sub.variables[key]=80;
  const tree=doc([node("both","parallel",["A","B"]),
    ...["A","B"].map(id=>leaf(id,"subtree",{treeId:"unit"}))]);
  const run=new TreeRuntime(tree,[tree,sub],{[key]:10});
  run.step();
  run.step();
  run.step();
  run.step();
  assert.equal(run.nextTreeId,"unit");
  finish(run);
  assert.equal(run.variables[key],12);
  assert.equal(run.time,1);
  assert.equal(run.states.part,undefined);
  assert.equal(run.states.A,"success");
  assert.equal(run.states.B,"success");
  assert.equal(run.logs.filter(l=>l.treeId==="unit" && l.nodeId==="part").length,2);
});

test("reject malformed roots, disconnected cycles, shared children and dangling edges",()=>{
  const ok=leaf("ok","success");
  for(const invalid of [
    [ok,ok], [node("r","root",["ok"]),ok], [ok,leaf("unused","success")],
    [node("bad","sequence",[])], [node("leaf","log",["ok"]),ok],
    [node("p","guard",["ok","other"],{key,value:0,op:"=="}),ok,leaf("other","success")],
    [node("a","sequence",["b"]),node("b","sequence",["root"])],
    [ok,node("a","invert",["b"]),node("b","invert",["a"])],
    [node("a","sequence",["b","c"]),node("b","invert",["ok"]),node("c","invert",["ok"]),ok],
    [node("bad","parallel",["missing"])], [node("bad","sequence",["ok","ok"]),ok],
  ]) {
    assert.ok(validateTree(doc(invalid)).length);
    assert.throws(()=>new TreeRuntime(doc(invalid)));
  }
  assert.ok(validateTree({...doc([ok]),nodes:[ok]}).length);
  assert.ok(validateTree(null).length);
});

test("reject missing subtree, direct or indirect recursion, excessive depth and duplicate IDs",()=>{
  const ref=(id,target)=>doc([leaf("ref","subtree",{treeId:target})],id);
  const a=ref("A","B"), b=ref("B","A");
  assert.match(validateTree(a)[0],/子树/);
  assert.match(validateTree(a,[b])[0],/循环/);
  assert.match(validateTree(ref("A","A"))[0],/循环/);
  assert.match(validateTree(a,[b,b])[0],/重复/);
  const deep=doc([...Array.from({length:130},(_,i)=>node("n"+i,"invert",["n"+(i+1)])),leaf("n130","success")]);
  assert.match(validateTree(deep)[0],/嵌套/);
});

test("untrusted imports cannot inject operations, variable names or nonfinite values",()=>{
  for(const bad of [
    leaf("ok","script"),leaf("ok","constructor"),leaf("__proto__","success"),
    leaf("x","set",{key:"undeclared",value:1}), add("add",Infinity),wait("delay",-1),
    leaf("expr","condition",{key,value:1,op:"|| true"}),
    node("retry","retry",["ok"],{value:2.5}),node("loop","repeat",["ok"],{value:0}),
    node("timer","timeout",["ok"],{value:0}),
  ]) {
    assert.ok(validateTree(doc([bad,...(bad.children.length?[leaf("ok","success")]:[])])).length);
  }
  const tree=doc([add("increment")]);
  for(const invalid of [{["__proto__"]:1},{constructor:0},{[key]:NaN},{[key]:"1"}]) {
    assert.throws(()=>new TreeRuntime({...tree,variables:invalid}));
    assert.throws(()=>new TreeRuntime(tree,[],invalid));
  }
  assert.throws(()=>new TreeRuntime(tree,[],{other:1}));
});

test("large parallel runs preserve all 1000 increments and bound log size",()=>{
  const branches=Array.from({length:1000},(_,i)=>"station"+i);
  const run=simulate(doc([node("all","parallel",branches),...branches.map(id=>add(id))]));
  assert.equal(run.variables[key],1000);
  assert.equal(run.steps,1002);
  assert.equal(run.logs.length,1000);
});

test("an overflow or nested repeat budget violation stops safely",()=>{
  const error=simulate(doc([add("count",Number.MAX_VALUE)]),[],{[key]:Number.MAX_VALUE});
  assert.equal(error.status,"error");
  assert.match(error.logs.at(-1).message,/溢出/);
  assert.equal(error.variables[key],Number.MAX_VALUE);
  const run=simulate(doc([node("outer","repeat",["inner"],{value:10000}),
    node("inner","repeat",["inc"],{value:10000}),add("inc")]));
  assert.equal(run.status,"error");
  assert.equal(run.steps,50000);
  assert.match(run.logs.at(-1).message,/50000/);
  assert.ok(!Object.values(run.states).includes("running"));
});
