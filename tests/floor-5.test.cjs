const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const dir = path.join(__dirname, "../public/models/floor-5");
const read = (file) => fs.readFileSync(path.join(dir, file), "utf8");
const context = vm.createContext({});
const run = (code) => vm.runInContext(code, context);
run(read("layout.js"));
run(read("scene.js"));
const items = run("data.items");
test("both map orientations reflect the current 3D layout", () => {
  const ids = items.map((o) => o.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const name of ["plan.svg", "plan-vertical.svg"]) {
    const plan = read(name);
    const actual = [...plan.matchAll(/id="item-(\d+)"/g)].map((m) => Number(m[1]));
    assert.deepEqual(actual, Array.from(ids));
    for (const o of items) {
      const xy = [o.x, o.z].map((n) => Math.round(n * 1000) / 10);
      assert(
        plan.includes(
          'id="item-' + o.id + '" transform="translate(' + xy.join(" ") + ") rotate(" + o.angle + ')"'
        )
      );
    }
    for (const label of ["Kitchen", "Central lounge", "Elevators", "Stairs", "Meeting room"])
      assert(plan.includes(label));
    const rooms = [...plan.matchAll(/<text [^>]*>(\d+)<\/text>/g)].map((m) => m[1]);
    assert.deepEqual(rooms.sort(), ["502", "503", "504", "505", "506", "507"]);
  }
});
test("both fifth-floor scenes include every fixture and the correct wall height", () => {
  for (const cutaway of [true, false]) {
    const faces = run("sceneBuild(" + cutaway + ")");
    const ids = new Set(faces.map((f) => f.id));
    for (const item of items) assert(ids.has(item.id), item.name);
    const peak = (id) => Math.max(...faces.filter((f) => f.id === id).flatMap((f) => f.v.map((v) => v[1])));
    for (const id of [96, 543, 544, 545, 546]) assert(Math.abs(peak(id) - (cutaway ? 1.12 : 2.7)) < 0.0001);
    assert.equal(faces.filter((f) => f.topGlass).length, 4);
    assert.equal(
      faces.some((f) => f.p === "Upper oak cupboards"),
      !cutaway
    );
  }
});
test("the mobile viewer has only the three intended modes and no offsite assets", () => {
  const html = read("viewer.html");
  assert.equal((html.match(/aria-pressed=/g) || []).length, 3);
  assert.doesNotMatch(html, /original plan|sourceMode|<iframe/i);
  for (const [, src] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.equal(path.basename(src), src);
    assert(fs.statSync(path.join(dir, src)).size > 0, src);
  }
});
