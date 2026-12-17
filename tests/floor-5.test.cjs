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

// Exercise the same collision geometry and movement function as Walk inside.
function walkthrough() {
  const controls = { addEventListener() {} };
  const ctx = vm.createContext({
    el: () => controls,
    mode: "walk",
    walker: {},
    requestPaint() {},
    requestAnimationFrame() { return 1; },
  });
  for (const file of ["layout.js", "scene.js", "walk.js"]) vm.runInContext(read(file), ctx);
  return vm.runInContext("({safe, presets, keys, move, walker})", ctx);
}
test("every open leaf meets its frame and has a clear two-way path", () => {
  const { safe, walker, move, keys } = walkthrough();
  const doors = items.filter((o) => o.type === "door");
  assert.equal(doors.length, 19);
  let time = 0;
  keys.add("ArrowUp");
  for (const door of doors) {
    const { x, z, angle, span, pin, swing } = door.frame;
    const alongX = angle === -90;
    assert(span >= 1.17 && door.h >= 2.2, door.name);
    assert(Math.abs((alongX ? door.x - x : door.z - z) - pin) < 1e-5, door.name);
    const hinge = (alongX ? z - door.z : door.x - x) * swing - door.w / 2;
    assert(Math.abs(hinge - 0.042) < 1e-5, door.name);
    assert(!safe(door.x, door.z), door.name);
    for (const sign of [-1, 1]) {
      for (const offset of [-0.39, 0, 0.39]) {
        walker.x = x + (alongX ? offset : -sign * 0.58);
        walker.z = z + (alongX ? -sign * 0.58 : offset);
        walker.yaw = alongX ? (sign === 1 ? 180 : 0) : -90 * sign;
        const msg = door.name + " at offset " + offset + " direction " + sign;
        assert(safe(walker.x, walker.z), msg);
        for (let step = 0; step < 11; step++) move((time += 50));
        assert(sign * (alongX ? walker.z - z : walker.x - x) > 0.62, msg);
      }
    }
  }
});
test("506, 507 and the kitchen have clear approaches and walkable floor space", () => {
  const { safe, presets } = walkthrough();
  const item = (id) => items.find((o) => o.id === id);
  for (const [name, [, , , x, z]] of Object.entries(presets)) assert(safe(x, z), name);
  for (const [room, left, right] of [["room506", 105, 103], ["room507", 86, 104]]) {
    const [x, z] = presets[room];
    assert(item(right).x - item(left).x > 2.16);
    assert(item(left).d > 2.6 && item(right).d > 2.6);
    assert(safe(x, z), room);
  }
  assert.equal(items.filter((o) => o.style === "dining" && o.type === "chair").length, 4);
  assert(!safe(item(602).x, item(602).z));
  for (let x = 6.1; x < 13.5; x += 0.04) assert(safe(x, 7.46), "kitchen aisle");
  for (let z = 8.05; z < 11.4; z += 0.04) assert(safe(28.01, z), "office approach");
  for (let x = 20.2; x < 23.25; x += 0.04) assert(safe(x, 9.03), "lounge passage");
});
