import test from "node:test";
import assert from "node:assert/strict";
import { addTile, defaultPanel, defaultProduct, definition, incompatible, validEquipment, validPanel } from "../src/equipment/schema.ts";

function sample() {
  const panel = {...defaultPanel(), id:"panel", revision:1};
  const product = {...defaultProduct(), id:"product", name:"机械臂", panelId:panel.id, modelId:"builtin:workshop-robot-arm-v2"};
  return definition(product,[panel]);
}

test("portable product includes the reusable panel and drops database identity",()=>{
  const product = sample();
  assert.ok(validEquipment(product));
  assert.equal(product.panel.items.length,4);
  assert.ok(!("id" in product) && !("id" in product.panel));
  assert.equal(incompatible(product.attributes,product.panel.items),false);
  assert.ok(incompatible(product.attributes.slice(0,1),product.panel.items));
  product.attributes[1].type="string";
  assert.ok(incompatible(product.attributes,product.panel.items));
});

test("rejects unsupported URLs, hidden fields, nonportable keys, invalid colors and geometry",()=>{
  const product=sample();
  for(const patch of [{modelId:"https://invalid/test.glb"},{auth:"private"},{attributes:[product.attributes[0],product.attributes[0]]}])
    assert.equal(validEquipment({...product,...patch}),false);
  for(const patch of [{kind:"constructor"},{key:"../invalid"},{color:"url(https://invalid)"},{w:0},{w:12,x:1},{h:9},{y:1.5},{max:0},{foreign:123}])
    assert.equal(validPanel({...product.panel,items:[{...product.panel.items[0],...patch}]}),false);
});

test("new tiles find a free grid area and never silently overlap existing tiles",()=>{
  const items=[];
  for(let i=0;i<24;i++){
    const item=addTile(items,"metric");
    if(!item)break;
    assert.equal(items.some(t=>item.x<t.x+t.w && item.x+item.w>t.x && item.y<t.y+t.h && item.y+item.h>t.y),false);
    items.push(item);
  }
  assert.ok(validPanel({name:"网格",items}));
  assert.equal(addTile(items,"lamp"),undefined);
});
