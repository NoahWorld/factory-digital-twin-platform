module.exports = (assert, machines) => {
  function run(id, value, overrides = {}) {
    const spec = machines[id];
    const base = Object.fromEntries(Object.entries(spec.fields).map(([k, f]) => [k, f.initial]));
    return spec.evaluate(Object.freeze({ ...base, value, ...overrides }));
  }
  const metrics = (...args) => run(...args).metrics.map(m => m.value);
  for (let mask = 0; mask < 4096; mask++) {
    const binary = mask.toString(2).padStart(12, "0").split("").reverse();
    const expected = binary.filter(b => b === "0").length;
    const first = binary.indexOf("0") + 1;
    assert.deepEqual(metrics("stock-rack", mask), [expected + " 格", first ? String(first).padStart(2,"0") : "—"]);
  }
  assert.equal(run("stock-rack", 4094).tone, "warning");
  assert.equal(run("stock-rack", 4095).tone, "danger");
  assert.deepEqual(metrics("stock-pallet",0), ["0 mm","20 箱"]);
  assert.deepEqual(metrics("stock-pallet",9), ["735 mm","11 箱"]);
  assert.equal(run("stock-pallet",20).status,"满垛");
  assert.equal(run("stock-pallet",21).status,"超高");
  assert.deepEqual(metrics("stock-hopper",50),["100 L","4 批"]);
  assert.equal(run("stock-hopper",10).status,"不足一批");
  assert.equal(run("stock-hopper",0).tone,"danger");
  assert.deepEqual(metrics("stock-scale",12.65),["12 kg","0 kg"]);
  assert.equal(run("stock-scale",12.75).status,"合格");
  assert.equal(run("stock-scale",12.751).status,"超重");
  assert.equal(run("stock-scale",12.54).status,"欠重");
  assert.equal(run("stock-scale",0).status,"检查皮重");
  assert.equal(run("meter-pressure",-60).status,"右高");
  assert.equal(run("meter-pressure",61).tone,"warning");
  assert.equal(run("meter-pressure",-101).tone,"danger");
  assert.deepEqual(metrics("meter-phases",10,{b:10,c:10}),["10 A","0%"]);
  assert.deepEqual(metrics("meter-phases",0,{b:0,c:0}),["0 A","—"]);
  assert.equal(run("meter-phases",45.1).tone,"danger");
  for (const [n,text] of [[3.9,"—"],[4,"-50"],[12,"50"],[20,"150"],[20.1,"—"]])
    assert.equal(metrics("meter-loop",n)[0],text);
  assert.deepEqual(metrics("meter-encoder",-256),["270°","-2 mm"]);
  assert.deepEqual(metrics("meter-encoder",2048),["0°","16 mm"]);
};
