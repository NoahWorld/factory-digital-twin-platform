module.exports = (assert, widgets, interactionMath) => {
  const { rowKey, matches, toggleMany, checklistState, seatState, transferSide } = interactionMath;
  const names = ["fold-panels", "step-guide", "transfer-list", "checklist", "seat-map"];
  for (const name of names) {
    const spec = widgets[name];
    assert.equal(spec.category, "交互工具");
    const keys = spec.sample.map(row => JSON.stringify(spec.uniqueBy.map(i => row[i])));
    assert.equal(keys.length, new Set(keys).size, name + " identities");
    for (const row of spec.sample) {
      assert.equal(row.length, spec.columns.length);
      spec.columns.forEach(({ options }, i) => {
        if (options) assert.ok(options.includes(row[i]), name + " options");
      });
    }
  }

  const faq = widgets["fold-panels"].sample;
  assert.equal(faq.filter(row => matches(row, "  东门 ")).length, 1);
  assert.equal(matches(["Title", "long\nBody?"], "BODY?"), true);
  assert.equal(matches(["Title", "body"], ".*"), false);
  assert.equal(matches(["Title", "body"], " "), true);
  const previous = new Set(["first", "hidden"]);
  const after = toggleMany(previous, ["first", "next"], true);
  assert.deepEqual([...previous], ["first", "hidden"]);
  assert.deepEqual([...toggleMany(after, ["first", "next"], false)], ["hidden"]);
  assert.equal(widgets["step-guide"].columns[1].kind, "long");

  const choices = [["甲", "周末", "可选"], ["乙", "平日", "已选"], ["丙", "周末", "已选"]];
  const moved = new Map([["甲", true], ["乙", false]]);
  assert.deepEqual(transferSide(choices, moved, true, "周末"), [choices[0], choices[2]]);
  assert.deepEqual(transferSide(choices, moved, false, ""), [choices[1]]);
  assert.deepEqual(transferSide(choices.slice(0, 1), moved, false, ""), []);
  assert.deepEqual(transferSide(choices, new Map(), false, "甲"), [choices[0]]);

  const tasks = [["a/b", "c", "已完成"], ["a", "b/c", "待完成"], ["a", "c", "已完成"]];
  const [a, b, c] = tasks.map(rowKey);
  assert.notEqual(a, b);
  const changed = new Map([[a, false], [b, true]]);
  const { groups, done } = checklistState(tasks, changed);
  assert.equal(groups.size, 2);
  assert.deepEqual(groups.get("a"), tasks.slice(1));
  assert.deepEqual([...done], [b, c]);
  assert.deepEqual([...checklistState(tasks.slice(0, 1), changed).done], []);
  assert.deepEqual([...checklistState(tasks, new Map()).done], [a, c]);

  const rows = [["A", "1", "空闲"], ["B", "1", "占用"], ["B", "3", "空闲"]];
  const selected = new Set([...rows.map(rowKey), rowKey(["C", "1"])]);
  const plan = seatState(rows, selected);
  assert.deepEqual(plan.aisles, ["A", "B"]);
  assert.deepEqual(plan.columns, ["1", "3"]);
  assert.equal(plan.places.has(rowKey(["A", "3"])), false);
  assert.deepEqual(plan.selected, [rows[0], rows[2]]);
  assert.deepEqual(seatState(rows.slice(1, 2), selected).selected, []);
  assert.deepEqual(seatState([], selected).selected, []);
};
