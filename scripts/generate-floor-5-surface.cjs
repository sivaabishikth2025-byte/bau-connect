// Build the walker's floor material and contact shadows from the live layout.
// Run alongside generate-floor-5-plan.cjs whenever walls or furniture move.
const path = require("node:path");
const sharp = require("sharp");
const root = path.join(__dirname, "../public/models/floor-5");
const { items, width, depth } = require(path.join(root, "layout.js"));
const W = Math.round((width + 0.13) * 100);
const H = Math.round((depth + 0.13) * 100);
const pixels = Buffer.alloc(W * H * 3);
const shade = new Float32Array(W * H);
const { abs, ceil, cos, exp, floor, max, min, sin, sqrt } = Math;
const hash = (a, b) => {
  let n = Math.imul(a, 73856093) ^ Math.imul(b, 19349663);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

function material(x, z, i) {
  const wood =
    (x > 119 && x < 2071 && z < (x > 1914 ? 234 : 246)) ||
    (x < 645 && z > 1082) ||
    (x > 2154 && x < 2803 && z < 391) ||
    (x > 2803 && z < 672) ||
    (x > 2856 && z >= 672) ||
    (z > 986 && ((x > 2154 && x < 2375) || (x > 2514 && x < 2736)));
  const service =
    (x > 643 && x < 1387 && z > 412 && z < 888) ||
    (x > 775 && x < 1319 && z > 1097);
  const grain = 4.4 * (hash(x, z) - 0.5);
  let r, g, b;
  if (wood) {
    const row = floor(z / 17);
    const u = x + 200 + (row % 3) * 56;
    const v = z + 0.55 * sin(u * 0.043 + row);
    const tint = hash(floor(u / 168), row);
    const line = z % 17 === 0 || u % 168 === 0 ? -14 : z % 17 === 1 ? 5 : 0;
    const l = grain + line + 14 * tint + 2.4 * sin(v * 2.5 + cos(u * 0.061)) + 1.7 * sin(v * 1.02);
    r = 205 + l;
    g = 171 + l;
    b = 135 + l;
  } else {
    const period = service ? 53 : 81;
    const a = x + 221, c = z + 200;
    const line = a % period === 0 || c % period === 0 ? -22 : a % period === 1 || c % period === 1 ? 7 : 0;
    const tile = 4 * hash(floor(a / period), floor(c / period));
    const l = grain + line + tile + 1.5 * cos(x * 0.047 + z * 0.065) + sin(x * 0.021 - z * 0.33);
    r = (service ? 199 : 222) + l;
    g = (service ? 213 : 218) + l;
    b = (service ? 206 : 210) + l;
  }
  const light = 1 - min(0.74, shade[i]);
  pixels[3 * i] = Math.round(light * r);
  pixels[3 * i + 1] = Math.round(light * g);
  pixels[3 * i + 2] = Math.round(light * b);
}

for (const o of items) {
  if (o.base || ["vase", "screen"].includes(o.type)) continue;
  const a = (o.angle * Math.PI) / 180, ca = cos(a), sa = sin(a);
  const x = o.x * 100 + 6, z = o.z * 100 + 6;
  const w = o.w * 50, d = o.d * 50;
  const dx = ceil(w * abs(ca) + d * abs(sa)) + 65;
  const dz = ceil(w * abs(sa) + d * abs(ca)) + 65;
  const round = o.type === "ottoman" || ["roundGlass", "round"].includes(o.style);
  const feet = o.type === "chair" || o.type === "table";
  const wall = o.type === "wall" || o.type === "glass";
  const door = o.type === "door";
  for (let j = max(0, floor(z - dz)); j < min(H, z + dz); j++) {
    for (let i = max(0, floor(x - dx)); i < min(W, x + dx); i++) {
      const u = abs((i - x) * ca + (j - z) * sa);
      const v = abs((j - z) * ca - (i - x) * sa);
      const distance = round
        ? max(0, sqrt(u * u + v * v) - w)
        : sqrt(max(0, u - w) ** 2 + max(0, v - d) ** 2);
      const weight = feet ? 0.12 : door ? 0.31 : 0.46;
      const shadow = weight * exp(-distance / 5.6) + (wall ? 0.21 : door ? 0.06 : 0.12) * exp(-distance / 19);
      const leg = feet ? 0.25 * exp(-((u - 0.71 * w) ** 2 + (v - 0.72 * d) ** 2) / 18) : 0;
      const index = j * W + i;
      shade[index] += (shadow + leg) * (1 - shade[index]);
    }
  }
}
for (let j = 0; j < H; j++) {
  for (let i = 0; i < W; i++) material(i - 6, j - 6, j * W + i);
}
sharp(pixels, { raw: { width: W, height: H, channels: 3 } })
  .webp({ quality: 88, effort: 5 })
  .toFile(path.join(root, "floor.webp"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
