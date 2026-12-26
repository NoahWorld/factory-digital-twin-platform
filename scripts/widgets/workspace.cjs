module.exports = (assert, widgets, workspaceMath) => {
  const { shiftMonth, monthCells, timeline, lanes, pivot, tree } = workspaceMath;

  // Monday-first alignment, six-week layouts, leap years and month boundaries.
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2024-01", -1), "2023-12");
  assert.equal(shiftMonth("9999-12", 1), "9999-12");
  assert.equal(monthCells("9999-12").filter(Boolean).at(-1), "9999-12-31");
  assert.equal(monthCells("2021-02").length, 28);
  assert.equal(monthCells("2020-08").length, 42);
  assert.equal(monthCells("2024-02").filter(Boolean).length, 29);
  assert.equal(monthCells("2100-02").filter(Boolean).length, 28);
  assert.equal(monthCells("2026-09")[1], "2026-09-01");
  assert.equal(lanes(widgets["agenda-calendar"].sample).get("2026-09-03").length, 2);

  assert.deepEqual(widgets["task-gantt"].orderedDates, [1, 2]);
  const only = timeline([["活动", "2024-02-29", "2024-02-29", "100"]], 5);
  assert.equal(only.days, 1);
  assert.deepEqual(only.axis, [{ date: "2024-02-29", left: 0 }]);
  assert.equal(only.tasks[0].width, 1);
  const plan = timeline([["后期", "2024-03-01", "2024-03-02", "45.25"], ["准备", "2024-02-28", "2024-03-01", "0"]], 4);
  assert.equal(plan.days, 4);
  assert.deepEqual(plan.axis.map(tick => tick.date), ["2024-02-28", "2024-02-29", "2024-03-01", "2024-03-02"]);
  assert.equal(plan.tasks[0].left, .5);
  assert.equal(plan.tasks[0].width, .5);
  assert.equal(plan.tasks[0].progress, 45.25);
  assert.equal(plan.tasks[1].duration, 3);
  assert.equal(timeline([], 4).tasks.length, 0);

  const source = [["研究", "同名", "王一", "访谈"], ["__proto__", "同名", "王二", "调研"], ["研究", "同名", "王一", "补充"]];
  const board = lanes(source);
  assert.deepEqual([...board.keys()], ["研究", "__proto__"]);
  assert.deepEqual(board.get("研究"), [source[0], source[2]]);
  assert.equal(lanes(source.slice(1, 2)).size, 1);

  // Duplicate cells are summed and an explicit zero differs from a missing observation.
  const crossed = pivot([["甲", "Q1", "0.1"], ["甲", "Q1", ".2"], ["乙", "Q2", "-3"], ["甲", "Q2", "0"]]);
  assert.deepEqual(crossed.columns, ["Q1", "Q2"]);
  assert.deepEqual(crossed.lines[0].cells, [.3, 0]);
  assert.deepEqual(crossed.lines[1].cells, [null, -3]);
  assert.deepEqual(crossed.columnTotals, [.3, -3]);
  assert.equal(crossed.total, -2.7);
  assert.equal(crossed.lines[0].subtotal, .3);
  assert.equal(pivot([["a", "b", "0.1"], ["a", "b", "0.2"], ["a", "b", "-0.3"]]).total, 0);
  assert.equal(pivot([["abc", "x", "98.6"]]).total, 98.6);
  assert.deepEqual(pivot([]).lines, []);

  // Direct entries on a branch count exactly once alongside all descendant rows.
  const sample = [["甲/乙/丙", "1.5"], ["甲/乙/丙", "2"], ["甲/乙", "-0.1"], ["丁/乙", "4.5"]];
  const summary = tree(sample);
  assert.deepEqual(summary.lines.map(x => x.path), ["甲", "甲/乙", "甲/乙/丙", "丁", "丁/乙"]);
  assert.deepEqual(summary.lines.map(x => x.subtotal), [3.4, 3.4, 3.5, 4.5, 4.5]);
  assert.equal(summary.lines[1].count, 3);
  assert.equal(summary.lines[1].direct, 1);
  assert.equal(summary.lines[2].branch, false);
  assert.equal(summary.total, 7.9);
  assert.equal(tree(sample.slice(-1)).total, 4.5);
  assert.equal(tree([["one/two/three/four/five/six", "1"]]).lines.at(-1).depth, 5);
  assert.equal(tree([]).total, 0);
};
