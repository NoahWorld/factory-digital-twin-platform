import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { flexTemplate,planFlex } from "../src/behavior/flex.ts";

test("SMT Flex independently pinned sample",()=>{
  const data=readFileSync(new URL("../public/samples/SMT-Flex.spp",import.meta.url));
  const page=readFileSync(new URL("../src/plant-lines/PlantLinesPage.tsx",import.meta.url),"utf8");
  assert.ok(page.includes('file:"SMT-Flex.spp",integrity:"sha256-'+createHash("sha256").update(data).digest("base64")+'"'));
});
test("SMT Flex branches and edited policy",()=>{
  const t=flexTemplate();
  assert.deepEqual(planFlex(t,47),{capacity:2,seconds:100});
  assert.deepEqual(planFlex(t,48),{capacity:6,seconds:48});
  t.nodes.find(n=>n.id==="expand").value=8;
  assert.deepEqual(planFlex(t,60),{capacity:8,seconds:48});
  assert.equal(t.variables.返修缓存,0);
});
test("SMT Flex refuses unbounded orders, invalid outputs and unresolved bindings",()=>{
  const t=flexTemplate();
  assert.throws(()=>planFlex(t,-1));
  assert.throws(()=>planFlex({...t,bindings:{投板数:{}}},60));
  t.nodes.find(n=>n.id==="fast").value=0;
  assert.throws(()=>planFlex(t,60));
});
