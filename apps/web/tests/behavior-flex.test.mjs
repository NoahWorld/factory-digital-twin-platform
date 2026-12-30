import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

test("SMT Flex independently pinned sample",()=>{
  const data=readFileSync(new URL("../public/samples/SMT-Flex.spp",import.meta.url));
  const page=readFileSync(new URL("../src/plant-lines/PlantLinesPage.tsx",import.meta.url),"utf8");
  assert.ok(page.includes('file:"SMT-Flex.spp",integrity:"sha256-'+createHash("sha256").update(data).digest("base64")+'"'));
});
