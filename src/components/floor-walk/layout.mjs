import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { boundaries, places } from "./places.mjs";

const { sin, cos, hypot, abs, ceil, floor, min, max, PI } = Math;
export const radians = PI / 180;

// BAU's exported models use a unit box for walls, slabs and most furnishings.
// Keep the original mesh for the non-box shapes (round tables, planters, etc).
function part(mesh) {
  const m = mesh.matrixWorld.elements;
  const box = mesh.geometry.boundingBox;
  const size = box.getSize(box.min.clone());
  const center = box.getCenter(box.min.clone()).applyMatrix4(mesh.matrixWorld);
  const { x, y, z } = center;
  const round = mesh.geometry.attributes.position.count !== 24;
  return {
    name: mesh.name, x, y, z,
    angle: Math.atan2(m[2], m[0]),
    w: hypot(m[0], m[2]) * size.x, d: hypot(m[8], m[10]) * size.z, h: m[5] * size.y,
    color: mesh.material.color.getHex(),
    mesh: round ? mesh : null,
  };
}

function along(o, distance) {
  return { x: o.x + distance * cos(o.angle), z: o.z + distance * sin(o.angle) };
}

// Extend a narrow portal only into the adjoining collinear segments. Leave
// the posts at junctions intact, including the angled classroom entries.
function widen(door, walls) {
  const gap = max(0, 1.22 - door.w) / 2;
  // A second pass uses the other side if the first met a corner.
  for (const sign of [-1, 1, -1, 1]) {
    if (door.w >= 1.219) break;
    const edge = along(door, sign * door.w / 2);
    const wall = walls.find((o) => {
      if (abs(sin(o.angle - door.angle)) > 0.001 || o.y > 2) return false;
      const end = along(o, -sign * Math.sign(cos(o.angle - door.angle)) * o.w / 2);
      return hypot(edge.x - end.x, edge.z - end.z) < 0.01;
    });
    if (!wall) continue;
    const trim = min(gap, 1.22 - door.w, max(0, wall.w - 0.09));
    wall.w -= trim;
    Object.assign(wall, along({ ...wall, angle: door.angle }, sign * trim / 2));
    door.w += trim;
    Object.assign(door, along(door, sign * trim / 2));
  }
}

export async function layout(bytes, id) {
  const { scene } = await new GLTFLoader().parseAsync(bytes, "");
  const walls = [], doors = [], parts = [], tiles = [], slabs = [], signs = [];
  scene.updateMatrixWorld();
  scene.traverse((node) => {
    if (!node.isMesh) return;
    const o = part(node);
    if (/slab|West_projection/.test(o.name)) slabs.push(o);
    else if (/floor_tile|oak_floor/.test(o.name)) tiles.push(o);
    else if (o.name.startsWith("Wall_")) walls.push(o);
    else if (o.name.startsWith("Door_lintel")) {
      const number = Number(o.name.slice(-2));
      doors.push({ ...o, number, sealed: boundaries[id].includes(number) });
    } else if (!o.name.startsWith("Door_")) {
      o.furniture = !!node.parent.userData.isFurniture;
      parts.push(o);
    }
  });
  if (!slabs.length || !doors.length || !walls.length) throw new Error("Unrecognized campus model");
  for (const door of doors) {
    const head = walls.find((o) => o.y > 2 && hypot(o.x - door.x, o.z - door.z) < 0.035);
    if (!door.sealed) widen(door, walls);
    const height = 2.25;
    const { x, z, angle, w, d, number } = door;
    if (head) Object.assign(head, { x, z, w, y: (2.7 + height) / 2, h: 2.7 - height });
    const frame = { x, z, angle, d: d + 0.02, color: 0x73523c, name: "Frame" };
    for (const sign of [-1, 1]) {
      parts.push({ ...frame, ...along(door, sign * (w - 0.05) / 2), w: 0.05, h: height, y: height / 2 });
    }
    parts.push({ ...frame, w, y: height - 0.04, h: 0.08 });
    if (door.sealed) {
      parts.push({ ...frame, name: "Boundary", w: w - 0.1, h: height - 0.08, y: (height - 0.08) / 2,
        d: 0.055, color: 0x8296a0 });
    }
    const place = places[id].find((p) => p[4] === number);
    if (place) {
      const side = Math.sign((place[1] - x) * sin(angle) + (place[2] + z) * cos(angle));
      signs.push({ ...door, side, title: place[0] });
    }
  }
  for (const o of walls) {
    o.wall = true;
    if (o.y - o.h / 2 < 0.1) {
      parts.push({ ...o, wall: false, name: "Trim", h: 0.105, d: o.d + 0.024, y: 0.0525, color: 0x51616c });
    }
  }
  parts.push(...walls);
  for (const o of parts.filter((item) => item.name.startsWith("Elevator_doors"))) {
    // Keep the camera out of the gap between the lift doors and the shaft.
    parts.push({ ...o, name: "Lift surround", d: 0.09, w: o.w + 0.62, z: o.z - 0.08, color: 0x435564 });
    const head = walls.find((w) => w.y > 2 && hypot(w.x - o.x, w.z - o.z) < 0.5);
    signs.push({ ...(head ?? o), side: 1, title: "Elevator  ·  " + id });
  }
  const left = min(...slabs.map((o) => o.x - o.w / 2));
  const north = min(...slabs.map((o) => o.z - o.d / 2));
  const bounds = { left, north, width: max(...slabs.map((o) => o.x + o.w / 2)) - left, depth: -north };
  const solid = parts.filter((o) => o.name !== "Trim" && o.y - o.h / 2 < 1.8 && o.y + o.h / 2 > 0.16);
  const [start] = places[id];
  const nav = navigation(bounds, slabs, solid, start);
  return { bounds, doors, parts, signs, slabs, tiles, solid, nav };
}

// Rasterize the actual oriented footprints once at 4 cm resolution. Retain
// only the connected component of the lobby so neither a map tap nor a
// movement step can strand a visitor in a wall cavity or an elevator shaft.
function navigation(bounds, slabs, solid, start) {
  const { left, north, width, depth } = bounds;
  const scale = 25, cols = ceil(width * scale), rows = ceil(depth * scale);
  const cells = new Uint8Array(rows * cols);
  function stamp(o, pad, value) {
    const a = o.w / 2 + pad, b = o.d / 2 + pad;
    const c = cos(o.angle), s = sin(o.angle);
    const rx = abs(c * a) + abs(s * b), rz = abs(s * a) + abs(c * b);
    const x0 = (o.x - left) * scale, z0 = (o.z - north) * scale;
    const hiX = min(cols, ceil(x0 + rx * scale)), hiZ = min(rows, ceil(z0 + rz * scale));
    for (let j = max(0, floor(z0 - rz * scale)); j < hiZ; j++) {
      const dz = (j + 0.5 - z0) / scale;
      for (let i = max(0, floor(x0 - rx * scale)); i < hiX; i++) {
        const dx = (i + 0.5 - x0) / scale;
        if (abs(dx * c + dz * s) <= a && abs(dz * c - dx * s) <= b) cells[j * cols + i] = value;
      }
    }
  }
  for (const o of slabs) stamp(o, 0, 1);
  for (const o of solid) stamp(o, o.furniture ? 0.06 : 0.12, 0);
  function index(x, z) {
    const i = floor((x - left) * scale), j = floor((z - north) * scale);
    return i >= 0 && i < cols && j >= 0 && j < rows ? j * cols + i : -1;
  }
  const queue = new Int32Array(cells.length);
  let end = 0;
  function visit(k) {
    if (cells[k] !== 1) return;
    cells[k] = 2;
    queue[end++] = k;
  }
  visit(index(start[1], -start[2]));
  if (!end) throw new Error("Blocked arrival point");
  for (let read = 0; read < end; read++) {
    const k = queue[read];
    visit(k + cols);
    visit(k - cols);
    if (k % cols) visit(k - 1);
    if ((k + 1) % cols) visit(k + 1);
  }
  const safe = (x, z) => cells[index(x, z)] === 2;
  function nearest(x, z) {
    if (safe(x, z)) return { x, z };
    for (let r = 1; r <= 80; r++) {
      for (let k = 0; k < 6 * r; k++) {
        const angle = PI * k / (3 * r);
        const xx = x + r * cos(angle) / scale, zz = z + r * sin(angle) / scale;
        if (safe(xx, zz)) return { x: xx, z: zz };
      }
    }
    return null;
  }
  return { safe, nearest };
}

export function move(walker, nav, side, forward, dt) {
  const step = min(0.06, dt) * 2.22 / max(1, hypot(side, forward));
  const c = cos(walker.yaw), s = sin(walker.yaw);
  const dx = (side * c + forward * s) * step, dz = (side * s - forward * c) * step;
  const count = ceil(hypot(dx, dz) / 0.02);
  for (let i = 0; i < count; i++) {
    if (nav.safe(walker.x + dx / count, walker.z)) walker.x += dx / count;
    if (nav.safe(walker.x, walker.z + dz / count)) walker.z += dz / count;
  }
}
