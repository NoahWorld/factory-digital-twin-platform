module.exports = (assert, widgets, math) => {
  const { scatter, heatmap, boxes, histogram, waterfall, funnel } = math;
  const inputs = {
    "scatter-plot": scatter, "matrix-heatmap": heatmap, "distribution-box": boxes, histogram,
    waterfall, "conversion-funnel": funnel,
  };
  for (const [type, calculate] of Object.entries(inputs)) {
    const rows = widgets[type].sample;
    const copy = rows.map(row => row.slice());
    for (const input of [rows, [rows[0]], rows.slice(-2), [rows[0], rows[0]], []]) {
      const result = calculate(input);
      assert.deepEqual(result, calculate(input), type + " must be deterministic");
      assert.doesNotMatch(JSON.stringify(result), /NaN|Infinity|undefined/);
    }
    assert.deepEqual(rows, copy, type + " must not reorder source data");
  }

  const points = scatter([["A","-1","0","X"],["C","2","-3","Y"],["B","-1.0","0.0","Y"]]);
  assert.equal(points.length, 2);
  assert.deepEqual(points[0].entries.map(e => e.label), ["A","B"]);
  assert.equal(points[1].y,-3);

  const grid = heatmap([["__proto__","a","-1"],["b","a","-3"],["__proto__","a","1"],["b","c","5"]]);
  assert.deepEqual(grid.names, ["__proto__","b"]);
  assert.deepEqual(grid.columns, ["a","c"]);
  assert.equal(grid.cells.length, 3, "absent cells should not be counted as zeros");
  assert.deepEqual(grid.cells[0], { name:"__proto__", column:"a", count:2, mean:0 });
  assert.deepEqual(heatmap([]), { names:[], columns:[], cells:[] });

  const grouped = boxes([["A","99"],["B","-2"],["A","2"],["A","3"],["A","1"],["A","4"]]);
  assert.deepEqual(grouped[0], { name:"A", count:5, q1:2, median:3, q3:4, low:1, high:4, outliers:[99] });
  assert.deepEqual(grouped[1], { name:"B", count:1, q1:-2, median:-2, q3:-2, low:-2, high:-2, outliers:[] });
  assert.deepEqual(boxes([["A","1"],["A","4"]])[0], { name:"A", count:2, q1:1.75, median:2.5, q3:3.25, low:1, high:4, outliers:[] });
  assert.deepEqual(boxes([-5,0,0,0,0,0,5].map(n=>["A", String(n)]))[0].outliers, [-5,5]);

  assert.deepEqual(histogram([["3"],["3"]]), [{low:3, high:3, count:2}]);
  assert.deepEqual(histogram([["-3"],["-1"],["1"],["3"]]).map(b => b.count), [1,1,2]);
  assert.deepEqual(histogram([["0.1"],["0.3"],["0.5"],["0.7"]]).map(b => b.count), [1,1,2]);
  for (let count=1; count<=100; count++) {
    const bins = histogram(Array.from({ length:count }, (_,i)=>[String(i-50)]));
    assert.equal(bins.reduce((sum,bin)=>sum+bin.count,0),count);
    assert.equal(bins.length,Math.ceil(1+Math.log2(count)));
  }

  const steps = waterfall([["A","-3"],["A","1.25"],["B","0"],["A","3"]]);
  assert.deepEqual(steps.map(d => d.end), [-3,-1.75,-1.75,1.25,1.25]);
  assert.equal(steps.at(-1).total, true);
  assert.equal(steps.at(-1).start, 0);
  assert.equal(waterfall([["A","+.1"],["B","0.2"],["C","-.3"]]).at(-1).value, 0);
  assert.equal(waterfall([]).length, 0);
  const conversion = funnel([["A","10"],["B","0"],["C","3"],["D","6"]]);
  assert.deepEqual(conversion.map(s => s.previous), [null,0,null,200]);
  assert.deepEqual(conversion.map(s => s.total), [100,0,30,60]);
  assert.deepEqual(funnel([["A","0"],["B","50"]]).map(s => s.total), [null,null]);
};
