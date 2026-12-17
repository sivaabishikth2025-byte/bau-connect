import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { layout, move, radians } from "../src/components/floor-walk/layout.mjs";
import { places } from "../src/components/floor-walk/places.mjs";

const openings = { 1: 14, 2: 13, 3: 11, 4: 17, 6: 13, 7: 15, 8: 17, 9: 18 };

for (const [id, expected] of Object.entries(openings)) {
  test("floor " + id + " uses connected, traversable geometry from its own model", async () => {
    const bytes = await readFile(new URL("../public/models/bau-floor-" + id + ".glb", import.meta.url));
    const { nav, doors, solid, bounds, signs } = await layout(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), id);
    const areas = places[id];
    assert.equal(areas[0][0], "Lobby");
    assert.equal(areas[1][0], "Elevators");
    assert.equal(signs.filter((item) => item.title.startsWith("Elevator")).length, 2);
    for (const [name, x, north, heading, portal] of areas) {
      assert(nav.safe(x, -north), name + " must be reachable from the lobby without snapping");
      if (portal !== undefined) assert(signs.some((s) => s.number === portal && s.title === name && s.side), name);
      if (name === "Lobby") {
        const camera = { x, z: -north, yaw: heading * radians };
        for (let i = 0; i < 6; i++) move(camera, nav, 0, 1, 0.05);
        assert(Math.hypot(camera.x - x, camera.z + north) > 0.55, "clear starting aisle");
      }
    }
    assert.equal(doors.filter((o) => !o.sealed).length, expected);
    for (const { x, z, angle, number, sealed } of doors) {
      if (sealed) {
        assert(!nav.safe(x, z), "stair or exterior boundary " + number);
        continue;
      }
      for (const sign of [-1, 1]) {
        const nx = -sign * Math.sin(angle), nz = sign * Math.cos(angle);
        const camera = { x: x - 0.4 * nx, z: z - 0.4 * nz, yaw: Math.atan2(nx, -nz) };
        const description = "door " + number + ", direction " + sign;
        assert(nav.safe(camera.x, camera.z), description);
        for (let i = 0; i < 8; i++) move(camera, nav, 0, 1, 0.05);
        assert((camera.x - x) * nx + (camera.z - z) * nz > 0.38, description);
      }
    }
    for (const o of solid) {
      assert(!nav.safe(o.x, o.z), o.name + " blocks movement");
    }
    assert(!nav.safe(bounds.left - 0.1, -2));
    assert(!nav.safe(12, bounds.north - 0.1));
    assert(!nav.safe(12, 0.1));
    assert(!nav.safe(bounds.left + bounds.width + 0.1, -2));
    assert.equal(nav.nearest(-50, -50), null);
  });
}
