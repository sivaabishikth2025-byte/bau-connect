"use strict";
// Coordinates are local metres. The top left of the drawing is (0,0).
const BASEW = 32.8,
  BASED = 12.595316,
  R = Math.PI / 180,
  { sin, cos, sqrt, abs, min, max, round, floor, ceil, hypot } = Math;
const clamp = (a, b, c) => min(c, max(b, a)),
  fix = (n) => round(n * 1000) / 1000;
const tone = (hex, k = 1) => {
  const i = parseInt(hex.slice(1), 16);
  return (
    (min(255, round((i >> 16) * k)) << 16) |
    (min(255, round(((i >> 8) & 255) * k)) << 8) |
    min(255, round((i & 255) * k))
  );
};
const color = (n) => "#" + n.toString(16).padStart(6, "0");
const shade = (hex, k) => color(tone(hex, k));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const diff = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function unit(v) {
  let m = hypot(...v) || 1;
  return v.map((x) => x / m);
}
let scene = [],
  owner,
  part,
  root,
  preview = true;
function face(v, col) {
  const n = unit(cross(diff(v[1], v[0]), diff(v[2], v[0])));
  scene.push({ v, n, col, id: owner.id, p: part });
}
function place(x, y, z) {
  return [owner.x + x * root[0] - z * root[1], y, owner.z + x * root[1] + z * root[0]];
}
function startItem(o) {
  owner = o;
  root = [cos(o.angle * R), sin(o.angle * R)];
  part = o.name;
}
function prism(x, z, w, d, y, h, col, r = 0, ang = 0, tilt = 0) {
  if (min(w, h, d) < 0.00001) return;
  const a = w / 2,
    b = d / 2,
    c = cos(ang * R),
    s = sin(ang * R),
    ct = cos(tilt * R),
    st = sin(tilt * R);
  const pt = (u, v, t) =>
    place(
      x + c * u - s * (v * ct - t * st),
      y + h * 0.5 + v * st + t * ct,
      z + s * u + c * (v * ct - t * st)
    );
  const p = [];
  r = min(r, a, b);
  if (!r) p.push([a, -b], [a, b], [-a, b], [-a, -b]);
  else
    for (let i = 0; i < 4; i++)
      for (let j = 0; j <= 3; j++) {
        const f = ((i + j / 3 - 1) * Math.PI) / 2;
        p.push([
          (i < 2 ? 1 : -1) * (a - r) + r * cos(f),
          (i === 0 || i === 3 ? -1 : 1) * (b - r) + r * sin(f),
        ]);
      }
  let l = p.map(([u, v]) => pt(u, v, -h * 0.5)),
    t = p.map(([u, v]) => pt(u, v, h * 0.5));
  face(l, col);
  face(t.slice().reverse(), col);
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length;
    if (hypot(...diff(l[i], l[j])) > 0.00001) face([l[i], t[i], t[j], l[j]], col);
  }
}
function furnitureDetail(o) {
  const { type: t, style: s, w, d, h, col: c } = o,
    y = o.base || 0;
  const a = w * 0.5,
    b = d * 0.5,
    metal = "#425058",
    pale = "#e6e5dc";
  const B = (x, z, W, D, Y, H, k, r = 0, rot = 0, tilt = 0) => prism(x, z, W, D, y + Y, H, k, r, rot, tilt);
  if (s === "round") {
    B(0, 0, w * 0.68, d * 0.68, 0, 0.027, shade(c, 0.7), 10);
    B(0, 0, w * 0.17, d * 0.17, 0.027, h * 0.87, shade(c, 0.78), 10);
    B(0, 0, w, d, h * 0.887, h * 0.113, c, 10);
    return true;
  }
  if (s === "trestle" || s === "glass") {
    const frame = s === "glass" ? metal : "#be8954";
    for (let j of [-1, 1])
      for (let k of [-1, 1]) {
        B(j * w * 0.4, k * d * 0.35, 0.042, 0.042, 0.003, h * 0.94, frame, 0.008);
      }
    B(0, 0, w, d, h * 0.89, h * 0.092, "#899ba1", 0.025);
    B(0, 0, w - 0.035, d - 0.035, h * 0.982, h * 0.018, c, 0.013);
    if (s === "trestle") {
      for (let j of [-1, 1])
        for (let k of [-1, 1])
          B(
            j * w * 0.31,
            k * d * 0.21,
            hypot(w * 0.305, d * 0.421),
            0.029,
            h + 0.002,
            0.01,
            frame,
            0.007,
            j * k * atan((d * 0.421) / (w * 0.305))
          );
      B(0, 0, w * 0.328, 0.035, h + 0.002, 0.01, frame);
    }
    return true;
  }
  if (t === "table") {
    const r = min(0.047, min(w, d) * 0.128);
    for (const i of [-1, 1])
      for (const j of [-1, 1]) B(i * w * 0.402, j * d * 0.396, r, r, 0.003, h * 0.938, metal, 0.004);
    B(0, 0, w, d, h * 0.918, h * 0.082, c, 0.009);
    return true;
  }
  if (s === "sinks" || s === "service") {
    B(0, 0, w * 0.96, d * 0.91, 0, h * 0.89, shade(c, 0.91));
    B(0, 0, w, d, h * 0.88, h * 0.12, c, 0.008);
    for (let j of [-1, 1]) {
      B(j * w * 0.32, 0, w * 0.22, d * 0.7, h, 0.021, "#f9f6ec", 0.015);
      B(j * w * 0.32, 0, w * 0.17, d * 0.51, h + 0.021, 0.006, "#afbbbc", 0.011);
      B(j * w * 0.32, -d * 0.37, 0.019, 0.018, h, 0.098, metal);
      B(j * w * 0.32, -d * 0.25, 0.018, d * 0.28, h + 0.09, 0.02, metal);
    }
    B(0, 0, w * 0.216, d * 0.775, h, 0.037, "#ddc89f");
    return true;
  }
  if (s === "bench" || s === "pillow") {
    if (s === "bench") B(0, 0, w * 0.9, d * 0.91, 0, h * 0.55, shade(c, 0.75));
    B(
      0,
      0,
      w,
      d,
      s === "bench" ? h * 0.54 : 0,
      s === "bench" ? h * 0.46 : h,
      c,
      s === "bench" ? 0.013 : 0.063
    );
    return true;
  }
  if (s === "monitor") {
    B(0, -d * 0.21, w * 0.33, d * 0.34, 0, h * 0.06, "#494f56");
    B(0, -d * 0.21, 0.034, 0.046, 0, h * 0.64, c);
    B(0, -d * 0.21, w * 0.94, 0.034, h * 0.21, h * 0.79, metal, 0.005);
    B(0, -d * 0.21 + 0.018, w * 0.89, 0.008, h * 0.24, h * 0.71, "#64717b");
    B(0, d * 0.21, w * 0.48, d * 0.34, 0.001, 0.015, "#d2d0c9");
    return true;
  }
  if (s === "bowl") {
    B(0, 0, w, d, 0, h, c, 2);
    B(0, 0, w * 0.58, d * 0.58, h, 0.01, metal, 2);
    return true;
  }
  if (t === "mat") {
    B(0, 0, w, d, 0.002, h, c, 0.007);
    return true;
  }
  if (t === "block" || t === "unit") {
    B(0, 0, w, d, 0.001, h, c, 0.004);
    return true;
  }
  return false;
}
function atan(x) {
  return Math.atan(x) / R;
}

// The walking view and cutaway share one footprint. Elevations are illustrative.
const floorBounds = [
  [-0.065, -0.065],
  [32.865, -0.065],
  [32.865, 12.660316],
  [-0.065, 12.660316],
];
function slab() {
  function layer(y, h, col, top = col) {
    const bottom = floorBounds.map(([x, z]) => [x, y, z]),
      upper = floorBounds.map(([x, z]) => [x, y + h, z]);
    face(bottom, col);
    face(upper.slice().reverse(), top);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face([bottom[i], upper[i], upper[j], bottom[j]], col);
    }
  }
  layer(-0.3, 0.18, "#324754");
  layer(-0.12, 0.024, "#c69762");
  layer(-0.096, 0.096, "#e5dfd2", "#fefefd");
}
// Rounded cushions with sculpted lower and upper lips.
function cushion(x, z, w, d, y, h, material, angle = 0, backRadius = 0) {
  const a = w / 2,
    b = d / 2,
    rounding = min(w * 0.21, d * 0.28, 0.095),
    bevel = min(rounding * 0.64, h * 0.38);
  const ca = cos(angle * R),
    sa = sin(angle * R);
  function ring(shrink, elevation) {
    const points = [];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j <= 3; j++) {
        const rr = backRadius && (i === 0 || i === 3) ? backRadius : rounding,
          r = rr - shrink;
        const theta = (i + j / 3 - 1) * Math.PI * 0.5;
        const xx = (i < 2 ? 1 : -1) * (a - rr) + r * cos(theta);
        const zz = (i === 0 || i === 3 ? -1 : 1) * (b - rr) + r * sin(theta);
        points.push(place(x + ca * xx - sa * zz, elevation, z + sa * xx + ca * zz));
      }
    return points;
  }
  const rings = [
    ring(bevel, y),
    ring(0, y + bevel),
    ring(0, y + h - bevel),
    ring(0.29 * bevel, y + h - 0.23 * bevel),
    ring(bevel, y + h),
  ];
  face(rings[0], material);
  for (let t = 0; t < rings.length - 1; t++) {
    const l = rings[t],
      u = rings[t + 1],
      col = shade(material, [0.84, 0.97, 1, 1.03][t]);
    for (let j = 0; j < l.length; j++) {
      const k = (j + 1) % l.length;
      face([l[j], u[j], u[k], l[k]], col);
    }
  }
  face(rings[4].slice().reverse(), material);
}
// Continuous building envelope. The window frames and wall caps share the same planes.
function envelope(o) {
  const { w, d } = o,
    height = preview ? 1.12 : 2.7;
  const B = prism;
  if (o.type === "wall") {
    B(0, 0, w, d, 0, height - 0.052, "#eeeae0");
  } else {
    const panels = max(1, round(d / 0.78)),
      glassHeight = height - 0.236;
    B(0, 0, w, d, 0, 0.129, "#e6e2dc");
    B(0, 0, w, d, 0.129, 0.037, "#637681");
    B(0, 0, 0.038, d, 0.166, glassHeight, "#a2c2cd");
    B(0, 0, w, d, height - 0.084, 0.032, "#334b58");
    for (let j = 0; j <= panels; j++) {
      const z = (d - 0.036) * (j / panels - 0.5);
      B(0, z, w, 0.036, 0.158, height - 0.237, "#415b65");
    }
    B(0, 0, 0.079, d, height * 0.57, 0.019, "#778f98");
  }
  B(0, 0, w, d, height - 0.052, 0.052, "#415966");
  B(0, 0, w, d, 0, 0.065, "#839299");
}
// Each plaque is a flat, UV-mapped sign on the frame, or on the cabin floor in cutaway view.
function sign(x, y, z, width, height, index, orientation) {
  const a = width / 2,
    b = height / 2;
  let vertices;
  if (orientation === "front") {
    vertices = [
      [a, b, 0],
      [-a, b, 0],
      [-a, -b, 0],
      [a, -b, 0],
    ];
  } else if (orientation === "back") {
    vertices = [
      [-a, b, 0],
      [a, b, 0],
      [a, -b, 0],
      [-a, -b, 0],
    ];
  } else {
    vertices = [
      [-a, 0, -b],
      [a, 0, -b],
      [a, 0, b],
      [-a, 0, b],
    ];
  }
  // Outside-facing winding for all three orientations.
  const vv = vertices.map(([dx, dy, dz]) => place(x + dx, y + dy, z + dz));
  const top = (index + 0.015) / 8,
    bottom = (index + 0.985) / 8;
  const uv = [
    [0, top],
    [1, top],
    [1, bottom],
    [0, bottom],
  ];
  face(vv.reverse(), "#ffffff");
  const f = scene[scene.length - 1];
  f.uv = uv.reverse();
}
function liftOrStairs(o) {
  const { w, d } = o,
    edge = w / 2,
    z = -d / 2,
    exit = o.type === "stairdoor";
  const B = prism,
    h = preview ? 1.12 : 2.7,
    opening = preview ? 0.896 : 2.145;
  const gap = exit ? 0.78 : 1.135,
    trim = exit ? 0.039 : 0.055,
    stone = "#e1dbcf",
    shadow = "#283336";
  // The lobby is one enclosed volume. Only the finished faces are visible.
  part = "Core walls";
  B(0, 0.064, w, d - 0.128, 0, h - 0.049, "#e6e1d6");
  const skin = (x, width, depth, bottom, height, color, inset = 0, r = 0) => {
    B(x, z + inset + depth / 2, width, depth, bottom, height, color, r);
  };
  const outside = gap / 2 + trim,
    pier = edge - outside;
  for (const s of [-1, 1]) {
    const x = s * (outside + pier / 2);
    skin(x, pier, 0.128, 0, h - 0.049, stone);
    skin(x, pier, 0.02, 0.004, 0.084, "#7f7d75", -0.009);
    skin(s * (gap / 2 + trim * 0.5), trim, 0.127, 0.002, opening + 0.006, "#444e50", 0.001);
    skin(
      s * (gap / 2 + trim * 0.49),
      trim * 0.93,
      0.028,
      0.001,
      opening + 0.009,
      exit ? "#364845" : "#8c9391",
      -0.011
    );
    skin(
      s * (gap / 2 + trim * 0.79),
      0.006,
      0.009,
      0.01,
      opening - 0.01,
      exit ? "#72837e" : "#d7d9d5",
      -0.016
    );
    skin(s * (gap / 2 - 0.004), 0.011, 0.068, 0.01, opening - 0.01, "#272f31", 0.013);
  }
  skin(0, gap + trim * 2, 0.128, opening + 0.006, h - opening - 0.056, stone);
  skin(0, gap + trim * 2, 0.101, opening - 0.014, 0.049, exit ? "#354541" : "#7f8889", -0.012);
  skin(0, gap, 0.027, opening - 0.04, 0.03, "#394448", 0.027);
  skin(0, gap, 0.106, 0, 0.012, "#959e9c", -0.008);
  skin(0, gap, 0.006, 0.012, 0.003, "#464f51", 0.027);
  // Continuous, plain cap across the entire row. No duplicate overhead plaques.
  {
    const span = w,
      mid = 0;
    B(mid, 0, span, d, h - 0.051, 0.015, "#a19c91");
    B(mid, 0, span, d, h - 0.036, 0.036, "#eeeae0");
    B(mid, d / 2 + 0.004, span, 0.01, 0.003, 0.085, "#858178");
  }
  if (exit) {
    part = "Stair entrance";
    const leaf = gap - 0.018,
      green = "#335756",
      side = o.id === 543 ? -1 : 1;
    skin(0, leaf, 0.05, 0.016, opening - 0.05, green, 0.048);
    skin(0, leaf - 0.015, 0.016, 0.025, opening * 0.086, "#9da7a5", 0.039);
    const wy = opening * 0.595,
      wh = opening * 0.261,
      wx = side * 0.111;
    skin(wx, 0.214, 0.026, wy, wh, "#193435", 0.029);
    skin(wx, 0.187, 0.013, wy + 0.014, wh - 0.028, "#798f92", 0.025);
    skin(wx, 0.157, 0.014, wy + 0.026, wh - 0.053, "#a9b9bb", 0.021);
    skin(wx - 0.052, 0.016, 0.006, wy + 0.026, wh - 0.053, "#cbd6d5", 0.017);
    const ph = opening * 0.459;
    for (const s of [-1, 1]) {
      skin(0.265 * s, 0.067, 0.052, ph - 0.009, 0.086, "#263236", 0.004);
      skin(0.265 * s, 0.056, 0.038, ph + 0.005, 0.055, "#737b7c", -0.004);
    }
    skin(0, 0.577, 0.042, ph + 0.013, 0.041, "#c6cece", -0.039, 0.005);
    skin(0, 0.553, 0.035, ph + 0.046, 0.011, "#e1e7e7", -0.034);
    const y = opening + (h - opening) * 0.46,
      ht = preview ? 0.112 : 0.139,
      sw = ht * 3.52;
    skin(0, sw + 0.011, 0.027, y - ht / 2 - 0.005, ht + 0.01, "#285e4b", -0.02);
    sign(0, y, z - 0.021, sw, ht, 0, "front");
    return;
  }
  part = "Brushed stainless steel doors";
  skin(0, gap, 0.018, 0.012, opening - 0.04, "#253237", 0.079);
  for (const side of [-1, 1]) {
    const cw = gap * 0.5 - 0.013,
      center = side * (gap * 0.25 + 0.002);
    skin(center, cw, 0.03, 0.017, opening - 0.055, "#a3a9aa", 0.045);
    const n = 65;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        x = center + cw * (t - 0.5);
      const brightness =
        1 +
        0.11 * cos((x + 0.22) * 5.24) +
        0.052 * sin((x + 0.11) * 10.7) +
        0.021 * cos(x * 15) -
        0.095 * (t < 0.03 || t > 0.98 ? 1 : 0);
      skin(x, cw / n, 0.003, 0.02, opening - 0.058, shade("#b9bdbd", brightness), 0.043);
    }
    skin(center - side * (cw / 2 - 0.006), 0.006, 0.008, 0.021, opening - 0.059, "#e0e4e2", 0.04);
  }
  part = "Hall position indicator";
  const mid = opening + (h - opening) * 0.46;
  {
    const ht = preview ? 0.107 : 0.138;
    skin(0, 0.289, 0.027, mid - ht * 0.5 - 0.006, ht + 0.012, "#8b8d88", -0.019);
    sign(0, mid, z - 0.02, 0.275, ht, o.style, "front");
  }
  // One shared call station between the two passenger elevators.
  if (o.id === 544) {
    const pos = edge,
      ph = opening * 0.462;
    skin(pos, 0.118, 0.028, ph - 0.092, 0.282, "#666c6b", -0.019, 0.005);
    skin(pos, 0.107, 0.012, ph - 0.084, 0.267, "#afbab9", -0.025, 0.003);
    for (const offset of [-0.02, 0.103]) {
      skin(pos, 0.058, 0.013, ph + offset, 0.058, "#26393d", -0.032, 0.006);
      skin(pos, 0.042, 0.011, ph + offset + 0.008, 0.042, "#e0e1db", -0.039, 0.005);
      skin(pos, 0.02, 0.006, ph + offset + 0.024, 0.009, "#647f84", -0.043, 0.001);
    }
  }
  const x = o.id === 544 ? -0.709 : 0.709;
  const sy = opening * 0.615;
  skin(x, 0.117, 0.018, sy, 0.149, "#333f42", -0.013);
  sign(x, sy + 0.0745, z - 0.014, 0.11, 0.14, 3, "front");
}

function storeSupplies(o) {
  const B = prism,
    { w, d, style } = o;
  const steel = "#435961",
    oak = "#b98d5d",
    paper = "#ede7d4";
  const palette = ["#3b6877", "#bf6f3e", "#ddd9c7", "#263f54", "#789184", "#e1b363", "#8f4640"];
  function carton(x, y, z, width, depth, height, n) {
    const col = ["#bb8a5b", "#dbb581", "#b88c63", "#dab78c"][n % 4];
    B(x, z, width, depth, y, height - 0.027, col);
    B(x, z, width + 0.013, depth + 0.012, y + height - 0.029, 0.029, shade(col, 1.08));
    B(x, z, 0.047, depth + 0.016, y + height, 0.003, "#dfc190");
    B(x, z + depth / 2 + 0.002, width * 0.39, 0.006, y + height * 0.31, height * 0.34, paper);
    B(x, z + depth / 2 + 0.006, width * 0.27, 0.004, y + height * 0.5, 0.012, steel);
  }
  function caseBox(x, y, z, width, depth, height, accent) {
    B(x, z, width, depth, y, height, steel, 0.018);
    B(x, z, width + 0.008, depth + 0.01, y + height * 0.68, 0.014, accent);
    B(x, z + depth / 2, 0.115, 0.024, y + height * 0.35, 0.031, "#b4bbb6");
    for (const s of [-1, 1])
      B(x + s * width * 0.32, z + depth / 2, 0.034, 0.016, y + height * 0.54, 0.057, "#a8b4b1");
  }
  if (style === "chairs") {
    part = "Stacked classroom chairs";
    for (let j = 0; j < 2; j++) {
      const cx = (j - 0.5) * w * 0.465;
      for (let i = 0; i < 4; i++) {
        const y = i * 0.077;
        for (const s of [-1, 1])
          for (const k of [-1, 1]) B(cx + s * w * 0.151, k * d * 0.194, 0.019, 0.022, y, 0.34, steel);
        B(cx, 0, w * 0.403, d * 0.53, y + 0.34, 0.046, "#385765", 0.027);
        B(
          cx,
          -d * 0.237 - i * 0.021,
          w * 0.393,
          d * 0.052,
          y + 0.378,
          0.223,
          i % 2 ? "#477389" : "#315d6d",
          0.017
        );
      }
    }
  } else if (style === "tables") {
    part = "Folded seminar tables";
    B(0, 0, w - 0.05, d - 0.06, 0.042, 0.071, steel);
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * d * 0.19;
      B(0, z, w * 0.89, 0.065, 0.114, 0.82, oak, 0.012);
      for (let j of [-1, 1]) B(j * w * 0.32, z + 0.049, 0.026, 0.032, 0.18, 0.63, "#485963");
      B(0, z + 0.049, w * 0.65, 0.032, 0.79, 0.029, "#485963");
    }
  } else if (style === "av") {
    part = "Mobile AV cart";
    for (const s of [-1, 1])
      for (const k of [-1, 1]) {
        B(s * w * 0.414, k * d * 0.345, 0.04, 0.04, 0.04, 0.69, steel);
        B(s * w * 0.414, k * d * 0.345, 0.07, 0.075, 0.001, 0.07, "#27373b", 0.018);
      }
    for (const y of [0.11, 0.437, 0.71]) B(0, 0, w * 0.94, d * 0.84, y, 0.031, "#526970");
    caseBox(0, 0.144, 0, w * 0.7, d * 0.58, 0.21, "#96a49a");
    B(0, 0, w * 0.69, d * 0.52, 0.475, 0.155, "#d7dfd9", 0.012);
    B(0, d * 0.258, 0.12, 0.034, 0.5, 0.083, "#2d4347");
    B(0, 0, w * 0.41, d * 0.24, 0.742, 0.028, steel);
    B(0, 0, 0.048, 0.043, 0.76, 0.167, steel);
    B(0, -0.026, w * 0.87, 0.045, 0.844, 0.329, "#1e3036", 0.009);
    B(0, 0, w * 0.818, 0.01, 0.862, 0.284, "#426678");
    B(0, d * 0.244, w * 0.636, 0.117, 0.747, 0.016, "#dddcd2");
  } else if (style === "boxes") {
    part = "Spare teaching supplies";
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2 + i; j++)
        carton((i - 0.5) * w * 0.48, j * 0.252, 0, w * 0.444, d * 0.74, 0.244, i + j);
  } else {
    part = "Shelving";
    const levels = preview ? 3 : 4,
      pitch = 0.356;
    for (let i of [-1, 1])
      for (let k of [-1, 1])
        B(i * (w / 2 - 0.019), k * (d / 2 - 0.026), 0.027, 0.027, 0, levels * pitch + 0.05, steel);
    for (let j = 0; j < levels; j++) {
      const h = 0.087 + j * pitch,
        base = h + 0.031;
      B(0, 0, w, d, h, 0.029, oak);
      B(0, d * 0.489, w, 0.025, h - 0.021, 0.032, steel);
      const n = max(2, floor(w / 0.36));
      const step = (w - 0.096) / n;
      for (let k = 0; k < n; k++) {
        const x = (k + 0.5 - n / 2) * step;
        const num = j * n + k + o.id;
        part = "University supplies";
        if (style === "archive" || (style === "paper" && j === 0)) {
          carton(x, base, 0, step - 0.033, d * 0.837, 0.254, num);
        } else if (style === "equipment") {
          caseBox(x, base, 0, step - 0.04, d * 0.77, 0.187 + (num % 3) * 0.029, "#a4b5b8");
        } else if (style === "books") {
          for (let i = 0; i < 5; i++) {
            const xpos = x + (i - 2) * step * 0.187,
              bh = 0.208 + ((num + i * 11) % 5) * 0.017;
            B(xpos, 0.029, step * 0.169, 0.312, base, bh, palette[(num + i) % 7]);
            B(xpos, 0.186, step * 0.131, 0.007, base + 0.043, 0.043, paper);
            B(xpos, 0.186, step * 0.155, 0.008, base + bh - 0.032, 0.009, "#d5b673");
          }
        } else {
          for (let i = 0; i < 4 + (num % 2); i++) {
            B(x, 0, step - 0.04, d * 0.75, base + 0.052 * i, 0.048, i % 2 ? "#d3dcd8" : "#f4efdf");
            B(
              x,
              d * 0.379,
              (step - 0.049) * 0.62,
              0.009,
              base + 0.052 * i + 0.007,
              0.031,
              i % 2 ? "#2b6279" : "#d79c57"
            );
          }
        }
      }
    }
  }
}

function fitout(o) {
  const { w, d, h, style, id } = o,
    B = prism;
  if (style === "stage") {
    part = "Stage plinth";
    B(0.041, 0, w - 0.082, d - 0.05, 0.001, 0.164, "#443327");
    B(0.012, 0, w - 0.024, d, 0.045, 0.159, "#855332");
    B(0, 0, w + 0.008, d + 0.014, 0.195, 0.026, "#513b2a");
    B(0, 0, w + 0.022, d + 0.024, 0.216, 0.018, "#c08e5b");
    part = "Oak stage deck";
    const palette = ["#b58256", "#c18c60", "#cc966a", "#b98052", "#c68b5a", "#bd8558"];
    for (let k = 0; k < 15; k++) {
      const step = (w - 0.046) / 15;
      B((k - 7) * step, 0, step - 0.002, d - 0.045, 0.234, 0.011, palette[(k * 7 + 3) % 6]);
    }
    B(-w / 2 + 0.016, 0, 0.043, d + 0.013, 0.234, 0.011, "#dfa564");
    part = "Stage step";
    B(-w / 2 - 0.152, 0, 0.312, 1.38, 0.002, 0.092, "#62432e");
    B(-w / 2 - 0.154, 0, 0.324, 1.394, 0.094, 0.025, "#ba8658");
    B(-w / 2 - 0.302, 0, 0.024, 1.39, 0.119, 0.003, "#dfb17c");
    return;
  }
  if (style === "cabinet") {
    part = "Oak cabinet";
    B(0, 0, w - 0.069, d - 0.071, 0.001, 0.08, "#503e30");
    B(0, 0, w, d - 0.033, 0.079, h - 0.107, "#805535");
    B(0, 0, w + 0.027, d + 0.031, h - 0.032, 0.033, "#c79462", 0.009);
    for (let i = 0; i < 4; i++) {
      const cx = ((i - 1.5) * (w - 0.035)) / 4,
        sw = (w - 0.035) / 4 - 0.007;
      B(cx, d * 0.5 - 0.006, sw, 0.023, 0.103, h - 0.158, i % 2 ? "#b77e4c" : "#c68d57", 0.002);
      for (let j = 0; j < 6; j++) {
        const x = cx + (sw * (j - 2.5)) / 6;
        B(
          x,
          d * 0.5 + 0.006,
          sw / 6 - 0.001,
          0.003,
          0.11,
          h - 0.17,
          shade(i % 2 ? "#ad794c" : "#bc8657", 1 + [0.02, -0.012, 0.04, 0, 0.027, 0.009][(j + i) % 6])
        );
      }
      const sx = cx + (i % 2 ? -1 : 1) * (sw / 2 - 0.037);
      for (const k of [-1, 1]) B(sx, d * 0.5 + 0.022, 0.012, 0.033, h * 0.61 + k * 0.082, 0.013, "#363639");
      B(sx, d * 0.5 + 0.04, 0.014, 0.014, h * 0.61 - 0.089, 0.19, "#2d3435", 0.004);
    }
    return;
  }
  if (style === "tv") {
    const width = preview ? 1.38 : w,
      screen = width - 0.039,
      sh = (screen * 9) / 16,
      H = sh + 0.047;
    const y = preview ? (id === 160 ? 0.279 : 0.216) : id === 160 ? 1.09 : 0.9;
    part = "Wall mount";
    B(0, -0.028, width * 0.415, 0.063, y + sh * 0.28, sh * 0.48, "#2c3032");
    for (let s of [-1, 1]) B(s * width * 0.201, -0.013, 0.045, 0.043, y + sh * 0.2, sh * 0.61, "#191b1d");
    part = "Television frame";
    B(0, 0.014, width, 0.051, y, H, "#14191c", 0.01);
    B(0, 0.038, width - 0.017, 0.009, y + 0.009, H - 0.018, "#090e13");
    B(0, 0.042, width - 0.014, 0.008, y + 0.004, 0.011, "#343e46");
    B(width * 0.429, 0.047, 0.012, 0.003, y + 0.007, 0.006, "#54bee2");
    const X = screen / 2,
      Y = y + 0.027,
      Z = 0.0445;
    face([place(-X, Y, Z), place(X, Y, Z), place(X, Y + sh, Z), place(-X, Y + sh, Z)], "#ffffff");
    const f = scene[scene.length - 1];
    f.uv = [
      [0.0625, 1019 / 1024],
      [0.9375, 1019 / 1024],
      [0.9375, 515 / 1024],
      [0.0625, 515 / 1024],
    ];
    return;
  }
  // Surface of revolution for the table, ceramic vase and curved neck.
  function lathe(profile, segments = 24) {
    let last;
    for (const [r, y, col] of profile) {
      const ring = Array.from({ length: segments }, (_, i) =>
        place(r * cos((i * Math.PI * 2) / segments), y, r * sin((i * Math.PI * 2) / segments))
      );
      if (last) {
        for (let i = 0; i < segments; i++) {
          const j = (i + 1) % segments;
          face([last[i], ring[i], ring[j], last[j]], col);
        }
      } else face(ring, col);
      last = ring;
    }
    face(last.reverse(), profile[profile.length - 1][2]);
  }
  if (style === "chrysanthemum") {
    const y = o.base || 0,
      tall = o.tall,
      scale = tall ? 1.87 : 1;
    const end = y + 0.309 * scale,
      stem = 0.004 * scale;
    part = "Ceramic bud vase";
    lathe(
      [
        [0.042, 0, "#a5aaa4"],
        [0.051, 0.007, "#c1c4b7"],
        [0.055, 0.02, "#dbdfd7"],
        [0.057, 0.051, "#e6e9e1"],
        [0.056, 0.072, "#e8eae3"],
        [0.052, 0.087, "#ecece7"],
        [0.044, 0.102, "#efefe8"],
        [0.031, 0.122, "#f2eee6"],
        [0.023, 0.136, "#efeee6"],
        [0.018, 0.152, "#efebe5"],
        [0.018, 0.183, "#efece3"],
        [0.02, 0.191, "#ecebe5"],
        [0.019, 0.195, "#f6f3e9"],
        [0.014, 0.195, "#eeeae1"],
        [0.014, 0.19, "#506560"],
      ].map(([r, Y, c]) => [r * scale, y + Y * scale, c]),
      22
    );
    part = "Single stem";
    B(0, 0, stem * 1.85, stem * 1.85, y + 0.19 * scale, 0.12 * scale, "#517140");
    const size = tall ? 1.16 : 1;
    part = "Chrysanthemum";
    // A single flower head with five nested whorls of ray florets.
    const t = (id * 0.441) % 6.28,
      cs = cos(t),
      sn = sin(t);
    const put = (x, h, z) =>
      place(
        size * (x * cs - (z * 0.922 + h * 0.387) * sn),
        end + size * (h * 0.922 - z * 0.387),
        size * (x * sn + (z * 0.922 + h * 0.387) * cs)
      );
    const cream = ["#eec788", "#f5da98", "#ffeabb", "#fff4dc", "#fffff0"];
    const honey = ["#efa029", "#ffc02f", "#ffd245", "#ffe16b", "#fff09b"];
    const colors = id % 3 === 1 ? honey : cream;
    for (let j = 0; j < 5; j++) {
      const n = [19, 16, 14, 11, 7][j],
        r = [0.063, 0.062, 0.054, 0.04, 0.023][j],
        b = [0.012, 0.012, 0.011, 0.01, 0.008][j];
      for (let i = 0; i < n; i++) {
        const a = ((i + j * 0.386) * 2 * Math.PI) / n,
          ca = cos(a),
          sa = sin(a);
        const point = (u, v, k) => put(ca * u - sa * v, k, sa * u + ca * v);
        const k = j * 0.01 - 0.011 + 0.003 * sin(9 * i + j);
        const root = point(0.002, 0, -0.009),
          p = point(r * 0.73, -b, k),
          q = point(r * 0.73, b, k);
        const lip = 0.008 + 0.003 * j,
          crest = point(r * 0.67, 0, k - 0.003);
        const l = point(r * 0.98, -b * 0.68, k + lip),
          m = point(r * 1.015, 0, k + lip + 0.002),
          right = point(r * 0.98, b * 0.68, k + lip);
        for (const [tri, shade] of [
          [[root, p, crest], 2],
          [[root, crest, q], 2],
          [[p, l, crest], 3],
          [[l, m, crest], 4],
          [[m, right, crest], 4],
          [[crest, right, q], 3],
        ]) {
          const vs = tri.slice().reverse();
          face(vs, colors[shade]);
          face(tri, colors[Math.max(1, shade - 1)]);
        }
      }
    }
    B(0, 0, 0.023, 0.023, end + 0.018, 0.009, "#cd8520", 0.011);
    return;
  }
}

function roomEntrance(o) {
  const B = prism,
    h = preview ? 0.93 : o.h,
    H = preview ? 1.12 : 2.7;
  const w = o.w,
    d = o.d,
    jamb = "#905b37",
    oak = "#c88d5b",
    steel = "#8d9798";
  // The open leaf pivots at its positive local x end. The hardware is at the free edge.
  part = "Oak door leaf";
  B(0, 0, w, d, 0.01, h - 0.01, "#8c5837", 0.002);
  for (const side of [-1, 1]) {
    B(0, side * 0.022, w - 0.009, 0.004, 0.016, h - 0.014, oak);
    const winY = h * 0.565,
      winH = h * 0.28;
    B(0, side * 0.026, w * 0.675, 0.006, winY - 0.019, winH + 0.038, "#956740");
    B(0, side * 0.03, w * 0.645, 0.005, winY - 0.008, winH + 0.014, "#505b5d");
    B(0, side * 0.033, w * 0.616, 0.004, winY, winH, "#c1d2d1");
    B(-w * 0.5 + 0.089, side * 0.031, 0.059, 0.024, 0.44 * h, 0.053, steel, 0.005);
    B(-w * 0.5 + 0.089, side * 0.059, 0.023, 0.041, 0.44 * h + 0.014, 0.021, "#5d6768");
    B(-w * 0.5 + 0.139, side * 0.077, 0.132, 0.022, 0.44 * h + 0.014, 0.018, "#b7baba", 0.006);
  }
  part = "Pin and hinges";
  for (const y of [0.12, 0.52, 0.88]) {
    B(w / 2, 0, 0.031, 0.031, h * y - 0.042, 0.084, "#525b5e", 0.014);
    B(w / 2, 0, 0.032, 0.032, h * y - 0.006, 0.012, "#c7c8c6", 0.014);
  }
  // The frame follows the wall independently of the open leaf.
  const { span, pin, swing } = o.frame;
  startItem({ ...o, ...o.frame });
  part = "Lining";
  for (const z of [0.012 - span / 2, span / 2 - 0.012]) {
    B(0, z, 0.137, 0.032, 0.002, h + 0.041, jamb);
    for (const side of [-1, 1]) B(side * 0.066, z, 0.013, 0.048, 0.003, h + 0.049, "#ac7850");
  }
  if (!preview) {
    B(0, 0, 0.134, span + 0.028, h + 0.007, 0.045, "#ac7850");
    B(0, 0, 0.107, span + 0.019, h + 0.052, H - h - 0.094, "#f1eee6");
    B(0, 0, 0.115, span + 0.002, H - 0.042, 0.042, "#485e69");
  }
  for (const y of [0.12, 0.52, 0.88]) B(swing * 0.055, pin, 0.052, 0.04, y * h - 0.035, 0.07, steel);
}
function solidLite(o) {
  const H = preview ? 1.12 : 2.7,
    z = o.d / 2;
  // One sheet extending between the two end walls, with a polished exposed edge.
  part = "Fixed glass";
  face([place(0, 0, -z), place(0, 0, z), place(0, H, z), place(0, H, -z)], "#a6d6e4");
  scene[scene.length - 1].pane = true;
  part = "Polished edge";
  prism(0, 0, 0.015, o.d, H - 0.009, 0.009, "#7bb8bd");
  prism(0, 0, 0.013, o.d, 0.001, 0.007, "#98bfc1");
}
function upholsteredSeat(o) {
  const N = 40,
    r = o.w / 2;
  const colors = ["#cb8758", "#c07b4a", "#c9824e", "#cf8e60", "#c98550", "#ce8c59", "#c6824b"];
  const cover = colors[o.id - 153];
  let prev;
  // Continuous rounded sides and a softly crowned top cushion above a recessed foot.
  const band = (R, y, col, detail = 0) => {
    const ring = Array.from({ length: N }, (_, i) =>
      place(R * cos((2 * Math.PI * i) / N), y, R * sin((2 * Math.PI * i) / N))
    );
    if (prev) {
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const c = detail && i % 10 === 0 ? shade(col, 0.963) : col;
        face([prev[i], ring[i], ring[j], prev[j]], c);
      }
    } else face(ring, col);
    prev = ring;
  };
  part = "Recessed base";
  band(r * 0.78, 0.001, "#49382e");
  band(r * 0.81, 0.016, "#48382c");
  band(r * 0.81, 0.027, "#362d27");
  part = "Upholstery";
  band(r * 0.884, 0.027, shade(cover, 0.69));
  band(r * 0.94, 0.031, shade(cover, 0.76));
  band(r * 0.976, 0.045, shade(cover, 0.89));
  band(r * 0.992, 0.071, cover, 1);
  band(r, 0.256, cover, 1);
  band(r * 0.995, 0.316, cover, 1);
  band(r * 0.98, 0.329, shade(cover, 0.94));
  part = "Welt";
  band(r * 0.964, 0.332, shade(cover, 0.68));
  band(r * 0.996, 0.337, shade(cover, 0.81));
  band(r, 0.343, shade(cover, 1.06));
  band(r * 0.994, 0.346, cover);
  part = "Upholstery";
  band(r * 0.98, 0.349, shade(cover, 0.8));
  band(r * 0.994, 0.362, cover);
  band(r * 0.99, 0.384, cover);
  band(r * 0.973, 0.399, cover);
  band(r * 0.936, 0.413, cover);
  band(r * 0.875, 0.423, cover);
  band(r * 0.78, 0.429, cover);
  band(r * 0.62, 0.433, cover);
  band(r * 0.36, 0.436, cover);
  face(prev.slice().reverse(), cover);
}

// A fitted cushion and a swept upholstered shell. All dimensions are in model metres.
function armchair(o) {
  const { w, d, h, seat } = o,
    B = prism;
  const cloth =
    {
      "#346521": "#688666",
      "#28456e": "#315678",
      "#e4dcc9": "#d6bca0",
      "#ab2b36": "#ac4741",
      "#28332a": "#2f5352",
      "#8c7b61": "#a28768",
      "#681f1a": "#874f45",
      "#335d99": "#3a6287",
    }[o.col] || o.col;
  const work = o.profile === "work",
    foot = work ? 0.274 : w < 0.56 ? 0.09 : 0.112;
  const wood = work ? "#344545" : "#73513c";
  part = "Chair frame";
  // Splayed, tapered feet with inset glides.
  for (const ix of [-1, 1])
    for (const iz of [-1, 1]) {
      const ring = (height, inset, r) =>
        Array.from({ length: 8 }, (_, i) => {
          const t = (Math.PI * i) / 4;
          return place(ix * (w * inset) + r * cos(t), height, iz * (d * inset) + r * sin(t));
        });
      const a = ring(0.002, 0.343, 0.016),
        b = ring(foot + 0.029, 0.287, work ? 0.022 : 0.029);
      face(a, wood);
      face(b.slice().reverse(), wood);
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        face([a[i], b[i], b[j], a[j]], shade(wood, 1 + 0.042 * cos(i * 0.9)));
      }
    }
  if (work) {
    B(0, 0, w * 0.92, d * 0.918, foot, 0.068, shade(cloth, 0.68), 0.045);
    part = "Chair fabric";
    cushion(0, d * 0.057, w - 0.072, d * 0.872, foot + 0.06, seat - foot - 0.06, cloth);
    cushion(0, -d * 0.405, w * 0.905, d * 0.185, 0.342, h - 0.342, shade(cloth, 1.05));
    part = "Armrests";
    for (const sign of [-1, 1]) {
      const X = (sign * (w - 0.036)) / 2;
      B(X, -d * 0.01, 0.031, d * 0.127, 0.29, 0.263, wood, 0.008);
      B(X, -d * 0.034, 0.039, d * 0.7, 0.545, 0.037, shade(cloth, 0.77), 0.014);
    }
    return;
  }
  const t = Math.min(w * 0.123, 0.091),
    a = w / 2,
    b = d / 2;
  const r = Math.min(w * 0.322, d * 0.34),
    padding = w < 0.56 ? 0.098 : 0.116;
  const start = foot + 0.009;
  part = "Chair fabric";
  cushion(
    0,
    d * 0.009,
    w - 2 * t * 0.19,
    d - t * 0.45,
    foot,
    seat - foot - padding + 0.006,
    shade(cloth, 0.87),
    0,
    r - 0.012
  );
  cushion(
    0,
    0.45 * t,
    w - 2 * t + 0.003,
    d - t - 0.006,
    seat - padding,
    padding,
    shade(cloth, 1.045),
    0,
    r - t + 0.008
  );
  // Sweep the armrests in a U around the seat, rising to a low curved back.
  const path = [];
  const arm = seat + (w < 0.56 ? 0.114 : 0.131);
  const add = (x, z, nx, nz, lift, tip = 0) => path.push({ x, z, nx, nz, top: arm + (h - arm) * lift, tip });
  for (const side of [-1, 1]) {
    const half = [];
    const arc = (x, z, nx, nz, lift, tip = 0) => half.push([x, z, nx, nz, lift, tip]);
    arc(side * a, b * 0.754, side, 0, 0.005, 1);
    arc(side * a, b * 0.682, side, 0, 0.023);
    arc(side * a, b * 0.196, side, 0, 0.101);
    for (let j = 0; j <= 7; j++) {
      const ang = (j * Math.PI) / 14;
      arc(
        side * (a - r + r * cos(ang)),
        -b + r - r * sin(ang),
        side * cos(ang),
        -sin(ang),
        0.32 + 0.675 * Math.pow(sin(ang), 1.4)
      );
    }
    if (side === 1) {
      add(0, -b, 0, -1, 1);
      half.reverse();
    }
    for (const p of half) add(...p);
  }
  const sections = path.map(({ x, z, nx, nz, top, tip }) => {
    const at = (q, y) => place(x - q * t * nx, y, z - q * t * nz);
    return [
      at(0.165 + 0.09 * tip, start),
      at(0.056 + 0.075 * tip, start + 0.025),
      at(0.005 + 0.075 * tip, seat - 0.035),
      at(0.002 + 0.073 * tip, top - 0.037 - 0.01 * tip),
      at(0.068 + 0.06 * tip, top - 0.014 - 0.009 * tip),
      at(0.216 + 0.04 * tip, top - 0.003 - 0.008 * tip),
      at(0.51, top - 0.006 * tip),
      at(0.762 - 0.04 * tip, top - 0.003 - 0.006 * tip),
      at(0.914 - 0.055 * tip, top - 0.014 - 0.008 * tip),
      at(0.978 - 0.084 * tip, top - 0.031 - 0.007 * tip),
      at(1.05 - 0.093 * tip, seat - 0.023),
      at(0.98 - 0.1 * tip, start + 0.025),
      at(0.84 - 0.1 * tip, start),
    ];
  });
  const values = [0.78, 0.89, 0.96, 1, 1.025, 1.025, 1.015, 0.995, 0.985, 0.955, 0.86, 0.79, 0.74];
  for (let i = 0; i < sections.length - 1; i++) {
    const L = sections[i],
      U = sections[i + 1];
    for (let j = 0; j < L.length; j++) {
      const k = (j + 1) % L.length;
      const color = shade(cloth, values[j]);
      face([L[j], L[k], U[k], U[j]], color);
    }
  }
  face(sections[0].slice().reverse(), shade(cloth, 0.978));
  face(sections[sections.length - 1], shade(cloth, 0.978));
}

function kitchenFitout(o) {
  const { w, d, style } = o;
  const steel = "#b3bcbe",
    chrome = "#dce2e3",
    graphite = "#293738",
    quartz = "#f3efe9",
    warm = "#b88758",
    sage = "#456660",
    bronze = "#cbaa75",
    black = "#172328";
  if (style === "fridge") {
    part = "Refrigerator";
    const B = prism,
      H = preview ? 1.104 : 1.988,
      Y = preview ? 0.415 : 0.65;
    B(0, 0, w - 0.07, d - 0.08, 0.002, 0.077, "#475056");
    B(0, -0.028, w - 0.019, d - 0.055, 0.076, H - 0.089, "#889297", 0.019);
    B(0, d * 0.5 - 0.04, w - 0.016, 0.037, 0.081, H - 0.098, "#344146", 0.009);
    B(0, d * 0.5 - 0.012, w - 0.022, 0.05, 0.095, Y - 0.098, steel, 0.011);
    B(0, d * 0.5 + 0.022, w * 0.64, 0.039, Y - 0.092, 0.024, chrome, 0.009);
    for (const sign of [-1, 1]) {
      B(
        sign * w * 0.246,
        d * 0.5 - 0.012,
        w * 0.484,
        0.052,
        Y + 0.011,
        H - Y - 0.032,
        sign < 0 ? "#bfc8c9" : "#b5bfc1",
        0.014
      );
      const y = Y + 0.085,
        len = (H - Y) * 0.54;
      B(sign * 0.057, d * 0.5 + 0.033, 0.023, 0.025, y, len, "#7f8b91", 0.005);
      B(sign * 0.057, d * 0.5 + 0.054, 0.027, 0.029, y - 0.015, len + 0.027, "#edf0eb", 0.009);
    }
    B(-w * 0.26, d * 0.5 + 0.016, 0.189, 0.012, Y + 0.166, preview ? 0.226 : 0.371, "#424f54", 0.005);
    B(-w * 0.26, d * 0.5 + 0.024, 0.169, 0.011, Y + 0.184, preview ? 0.132 : 0.24, "#28363b");
    B(-w * 0.26, d * 0.5 + 0.035, 0.166, 0.033, Y + 0.177, 0.01, steel);
    B(-w * 0.26, d * 0.5 + 0.026, 0.053, 0.006, Y + (preview ? 0.351 : 0.482), 0.011, "#a7ede6");
    B(0, -0.022, w - 0.026, d - 0.045, H - 0.024, 0.024, "#a9b4b7", 0.012);
    return;
  }
  // Coordinates along the tiled room's existing service wall.
  const B = (x, z, W, D, y, H, col, r = 0, a = 0, tilt = 0) =>
    prism(x - o.x, z + 0.009 - o.z, W, D, y, H, col, r, a, tilt);
  const L = 7.64,
    Rt = 13.728,
    W = Rt - L,
    Z = 6.17,
    F = 6.816,
    Y = 0.907;
  const strip = (x0, x1, z0, z1, y, h, col) => B((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y, h, col);
  const disc = (x, z, r, y, h, c) => B(x, z, 2 * r, 2 * r, y, h, c, r);
  const pull = (x, y, len, z = 6.817) => {
    for (const s of [-1, 1]) B(x + s * (len / 2 - 0.018), z - 0.008, 0.012, 0.042, y, 0.012, "#937549");
    B(x, z + 0.012, len, 0.015, y - 0.001, 0.015, bronze, 0.005);
  };
  part = "Kitchen base cabinets";
  B(o.x, 6.453, W - 0.042, 0.545, 0.001, 0.117, "#334644");
  B(o.x, 6.463, W - 0.012, 0.582, 0.108, 0.75, "#253d3c");
  function fronts(left, right, n, drawers = false) {
    const span = (right - left) / n;
    for (let j = 0; j < n; j++) {
      const x = left + span * (j + 0.5);
      for (const [lo, hi] of drawers
        ? [
            [0.121, 0.381],
            [0.388, 0.633],
            [0.64, 0.855],
          ]
        : [[0.121, 0.855]]) {
        B(x, 6.774, span - 0.006, 0.044, lo, hi - lo, sage, 0.004);
        B(x, 6.797, span - 0.059, 0.006, lo + 0.025, hi - lo - 0.05, "#4f716b", 0.002);
        pull(x, hi - 0.065, Math.min(0.213, span * 0.52));
      }
    }
  }
  fronts(L, 8.32, 1, true);
  fronts(9.079, 9.747, 1, true);
  fronts(9.747, 11.874, 4);
  fronts(12.486, Rt, 2);
  part = "Pale quartz worktop";
  const sinks = [10.183, 11.508];
  strip(L, Rt, Z, 6.326, 0.861, 0.046, quartz);
  strip(L, Rt, 6.711, F, 0.861, 0.046, quartz);
  let start = L;
  for (const x of sinks) {
    strip(start, x - 0.244, 6.326, 6.711, 0.861, 0.046, quartz);
    start = x + 0.244;
  }
  strip(start, Rt, 6.326, 6.711, 0.861, 0.046, quartz);
  for (const x of sinks) {
    part = "Stainless steel sink";
    B(x, 6.518, 0.483, 0.377, 0.844, 0.016, "#778d94", 0.024);
    for (const sign of [-1, 1]) {
      B(x + sign * 0.24, 6.518, 0.019, 0.403, 0.844, 0.067, steel);
      B(x, 6.5185 + sign * 0.192, 0.498, 0.017, 0.844, 0.067, sign < 0 ? "#a6b4b9" : "#d1d8d6");
    }
    disc(x + 0.106, 6.49, 0.032, 0.86, 0.004, "#c5d0cf");
    disc(x + 0.106, 6.49, 0.023, 0.864, 0.003, "#516168");
    part = "Curved mixer tap";
    const k = preview ? 0.63 : 1;
    disc(x, 6.263, 0.032, Y, 0.009, steel);
    disc(x, 6.263, 0.018, Y + 0.008, 0.168 * k, graphite);
    for (let j = 0; j < 12; j++) {
      const a = ((j + 0.5) * Math.PI) / 12;
      B(
        x,
        6.353 - 0.09 * cos(a),
        0.022,
        0.027,
        Y + 0.157 * k + 0.09 * k * sin(a),
        0.021,
        graphite,
        0.008,
        0,
        90 - (a * 180) / Math.PI
      );
    }
    disc(x, 6.443, 0.015, Y + 0.123 * k, 0.057 * k, steel);
    B(x + 0.032, 6.263, 0.057, 0.018, Y + 0.038, 0.016, graphite, 0.004);
  }
  for (let j = 0; j < 9; j++) B(10.554 + j * 0.073, 6.511, 0.008, 0.321, Y, 0.002, "#c0c7c2", 0.004);
  part = "Dishwasher";
  B(12.18, 6.772, 0.598, 0.05, 0.119, 0.732, steel, 0.006);
  B(12.18, 6.799, 0.596, 0.011, 0.747, 0.105, "#8d9b9e");
  B(12.181, 6.812, 0.348, 0.028, 0.761, 0.046, "#3d5257", 0.01);
  B(12.437, 6.812, 0.023, 0.012, 0.793, 0.011, "#8cdedf");
  part = "Oven";
  const c = 8.7;
  B(c, 6.769, 0.748, 0.057, 0.119, 0.736, "#727d80", 0.007);
  B(c, 6.801, 0.729, 0.014, 0.142, 0.588, black);
  B(c, 6.809, 0.604, 0.009, 0.207, 0.382, "#2f4146", 0.013);
  for (let j = 0; j < 3; j++) B(c, 6.815, 0.533, 0.004, 0.268 + j * 0.09, 0.006, "#405459");
  B(c, 6.84, 0.594, 0.035, 0.648, 0.03, chrome, 0.009);
  for (const k of [-1, 1]) B(c + k * 0.269, 6.817, 0.021, 0.058, 0.644, 0.035, steel);
  B(c, 6.8, 0.728, 0.019, 0.743, 0.109, steel);
  B(c, 6.815, 0.17, 0.008, 0.767, 0.062, black);
  for (let i = 0; i < 4; i++) {
    B(c + [-0.277, -0.166, 0.166, 0.277][i], 6.83, 0.045, 0.042, 0.773, 0.045, "#303d40", 0.009);
    B(c - 0.046 + i * 0.029, 6.82, 0.015, 0.005, 0.787, 0.019, "#caeee8");
  }
  part = "Induction hob";
  B(c, 6.494, 0.718, 0.556, Y, 0.019, black, 0.019);
  for (const [x, z, r] of [
    [-0.16, -0.126, 0.104],
    [0.167, -0.116, 0.122],
    [-0.17, 0.119, 0.115],
    [0.164, 0.13, 0.089],
  ]) {
    disc(c + x, 6.49 + z, r, Y + 0.019, 0.003, "#98abab");
    disc(c + x, 6.49 + z, r - 0.007, Y + 0.022, 0.002, "#253336");
    B(c + x, 6.49 + z, 0.036, 0.004, Y + 0.024, 0.002, "#758887");
    B(c + x, 6.49 + z, 0.004, 0.036, Y + 0.024, 0.002, "#758887");
  }
  for (let i = 0; i < 5; i++)
    disc(c - 0.05 + i * 0.024, 6.744, 0.006, Y + 0.021, 0.003, i === 0 ? "#e19d70" : "#abc2c1");
  part = "Tile backsplash";
  const bh = preview ? 0.19 : 0.644;
  B(o.x, 6.17, W, 0.019, Y, bh, "#a3afa9");
  for (let row = 0; row < (preview ? 2 : 6); row++)
    for (let k = 0; k <= (row % 2 ? 23 : 22); k++) {
      const step = W / 23,
        x = L + (k - (row % 2) * 0.5) * step;
      strip(
        max(L, x) + 0.002,
        min(Rt, x + step) - 0.002,
        6.18,
        6.19,
        Y + 0.004 + row * 0.104,
        preview ? 0.089 : 0.101,
        ["#d7e0da", "#dee5df", "#dce2db", "#e1e7e2"][(k + row * 3) % 4]
      );
    }
  if (!preview) {
    part = "Upper oak cupboards";
    function uppers(A, D, n, bottom) {
      const width = (D - A) / n;
      B((A + D) / 2, 6.331, D - A - 0.003, 0.325, bottom, 2.326 - bottom, "#795537");
      B((A + D) / 2, 6.457, D - A - 0.058, 0.035, bottom - 0.009, 0.01, "#fff1c9");
      for (let j = 0; j < n; j++) {
        const x = A + (j + 0.5) * width;
        B(
          x,
          6.505,
          width - 0.006,
          0.022,
          bottom + 0.015,
          2.299 - bottom,
          shade("#ca996e", 1 + 0.036 * sin(j * 4)),
          0.004
        );
        for (let t = 0; t < 7; t++) {
          const px = x + width * ((t + 0.5) / 7 - 0.5);
          B(
            px,
            6.517,
            width / 7 - 0.001,
            0.003,
            bottom + 0.018,
            2.293 - bottom,
            shade("#cd9e71", 1 + 0.035 * sin(13 * j + t * 1.7))
          );
        }
        B(x, 6.527, 0.136, 0.018, bottom + 0.065, 0.012, graphite, 0.004);
      }
    }
    uppers(L, 8.33, 1, 1.54);
    uppers(8.33, 9.07, 2, 1.993);
    uppers(9.07, 12.489, 6, 1.54);
    part = "Microwave and integrated hood";
    B(c, 6.402, 0.729, 0.459, 1.55, 0.44, steel, 0.01);
    B(c, 6.633, 0.704, 0.009, 1.59, 0.375, black);
    B(c - 0.058, 6.64, 0.472, 0.009, 1.66, 0.23, "#334448");
    B(c + 0.181, 6.656, 0.024, 0.029, 1.63, 0.311, chrome, 0.006);
    B(c + 0.28, 6.642, 0.084, 0.012, 1.892, 0.026, "#a8d8ca");
    for (let j = 0; j < 4; j++)
      for (let k = 0; k < 3; k++)
        B(c + 0.248 + k * 0.032, 6.642, 0.017, 0.01, 1.67 + j * 0.041, 0.018, "#93a2a5");
    part = "Open oak shelves";
    for (let y of [1.534, 1.901, 2.288]) B(13.109, 6.33, 1.231, 0.311, y, 0.037, warm);
    for (let x of [12.501, 13.712]) B(x, 6.33, 0.03, 0.311, 1.534, 0.791, warm);
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 5; i++)
        disc(12.728 + k * 0.253, 6.343, 0.108, 1.94 + i * 0.022, 0.019, k < 2 ? "#edeee7" : "#d5ded6");
      disc(12.67 + k * 0.271, 6.354, 0.065, 1.571, 0.182, k % 2 ? "#eaece0" : "#8bafae");
      disc(12.67 + k * 0.271, 6.354, 0.067, 1.753, 0.019, "#b78253");
    }
  }
  part = "Tea and coffee";
  const coffee = 13.357;
  B(coffee, 6.37, 0.348, 0.278, Y, 0.382, "#333c3c", 0.036);
  B(coffee, 6.507, 0.323, 0.136, Y, 0.04, steel, 0.019);
  B(coffee, 6.503, 0.307, 0.067, Y + 0.038, 0.218, "#172125");
  B(coffee, 6.514, 0.35, 0.149, Y + 0.247, 0.128, "#667474", 0.021);
  B(coffee, 6.59, 0.165, 0.01, Y + 0.281, 0.068, black);
  B(coffee, 6.598, 0.082, 0.008, Y + 0.298, 0.021, "#abcfd0");
  for (const dx of [-0.035, 0.035]) disc(coffee + dx, 6.55, 0.008, Y + 0.213, 0.036, steel);
  for (let i = 0; i < 3; i++) {
    const x = [coffee, 12.784, 12.939][i],
      z = [6.538, 6.465, 6.38][i],
      y = Y + (i ? 0 : 0.04);
    disc(x, z, 0.047, y, 0.09, quartz);
    disc(x, z, 0.041, y + 0.09, 0.002, i ? "#909d99" : "#684631");
    B(x + 0.056, z, 0.029, 0.019, y + 0.028, 0.038, quartz, 0.007);
  }
  part = "Prep board";
  B(9.459, 6.495, 0.415, 0.278, Y, 0.021, warm, 0.024, -8);
  for (let j = 0; j < 3; j++) {
    disc(7.796 + j * 0.169, 6.285, 0.067, Y, 0.167 + j * 0.024, j === 1 ? "#b9d2d2" : "#e0dbcd");
    disc(7.796 + j * 0.169, 6.285, 0.069, Y + 0.167 + j * 0.024, 0.017, warm);
  }
}

function loungeDetail(o) {
  const B = prism,
    { w, d, h, style } = o;
  if (style === "divider") {
    const H = preview ? 1.12 : 2.7;
    part = "Solid partition";
    B(0, 0, w, d, 0, H - 0.042, "#f1eee6");
    part = "Baseboard and wall cap";
    B(0, 0, w + 0.012, d + 0.012, 0, 0.085, "#aba89e");
    B(0, 0, w + 0.014, d + 0.016, 0.085, 0.012, "#ebe7dc");
    B(0, 0, w + 0.008, d + 0.008, H - 0.042, 0.042, "#485e69");
    return;
  }
  if (style === "tvCabinet") {
    part = "Walnut cabinet case";
    B(0, 0, w - 0.071, d - 0.075, 0.002, 0.064, "#332825");
    B(0, -0.012, w - 0.012, d - 0.027, 0.062, h - 0.09, "#493329");
    B(0, 0, w, d, 0.606, 0.036, "#53382f", 0.007);
    const sw = (w - 0.038) * 0.5;
    for (const s of [-1, 1]) {
      const X = s * (sw + 0.005) * 0.5;
      part = "Walnut cabinet door";
      B(X, d / 2 - 0.015, sw, 0.021, 0.078, 0.516, "#74503e", 0.002);
      for (let j = 0; j < 13; j++) {
        const x = X + (sw * (j - 6)) / 13;
        B(
          x,
          d / 2 - 0.003,
          sw / 13 - 0.001,
          0.004,
          0.081,
          0.51,
          shade("#815941", [0.99, 1.03, 0.97, 1.04, 0.96, 0.975][(j + 2 + s) % 6])
        );
      }
      part = "Brushed brass pull";
      for (const y of [0.33, 0.443]) B(s * 0.036, d / 2 + 0.01, 0.012, 0.027, y, 0.012, "#8e6947");
      B(s * 0.036, d / 2 + 0.024, 0.014, 0.014, 0.322, 0.14, "#d2ac6f", 0.005);
    }
    return;
  }
  const square = style === "squareGlass";
  const n = square ? 4 : 40,
    r = w * 0.5;
  function loop(radius, y) {
    if (square)
      return [
        [radius, -radius],
        [radius, radius],
        [-radius, radius],
        [-radius, -radius],
      ].map(([x, z]) => place(x, y, z));
    return Array.from({ length: n }, (_, j) =>
      place(radius * cos((2 * Math.PI * j) / n), y, radius * sin((2 * Math.PI * j) / n))
    );
  }
  const steel = "#45575c",
    brass = "#c09a63";
  part = "Steel frame";
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) * Math.PI) / 2,
      k = square ? 0.8 : 0.575;
    const x = k * r * (i === 0 || i === 3 ? 1 : -1),
      z = k * r * (i < 2 ? 1 : -1);
    B(x, z, 0.021, 0.021, 0.003, h - 0.022, steel, 0.004);
    B(x, z, 0.022, 0.022, 0.003, 0.024, "#927b5a", 0.004);
    B(x, z, 0.03, 0.03, h - 0.033, 0.019, brass, 0.006);
  }
  for (const a of [45, -45])
    B(0, 0, w * (square ? 1.17 : 0.836), 0.014, 0.059 + (a === 45 ? 0.015 : 0), 0.015, steel, 0, a);
  const lower = loop(r - 0.014, h - 0.031),
    upper = loop(r - 0.014, h - 0.014);
  const inner = loop(r - 0.026, h - 0.014),
    base = loop(r - 0.026, h - 0.031);
  const edge = loop(r, h - 0.013),
    top = loop(r, h - 0.001),
    lip = loop(r - 0.006, h);
  part = "Glass edge and narrow metal rim";
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    face([lower[i], upper[i], upper[j], lower[j]], steel);
    face([upper[i], inner[i], inner[j], upper[j]], "#acb9b5");
    face([inner[i], base[i], base[j], inner[j]], steel);
    face([base[i], lower[i], lower[j], base[j]], steel);
    face([edge[i], top[i], top[j], edge[j]], "#6ea3a9");
    face([top[i], lip[i], lip[j], top[j]], "#d6f4ef");
  }
  part = "Clear glass top";
  face(lip.reverse(), "#aae3ed");
  const f = scene[scene.length - 1];
  f.pane = true;
  f.topGlass = true;
}

function diningFurniture(o) {
  const { w, d, h } = o;
  const oak = "#c58b55", frame = "#815334";
  if (o.type === "table") {
    part = "Oak dining table";
    for (const sign of [-1, 1]) {
      for (const end of [-1, 1]) {
        prism(sign * (w / 2 - 0.096), end * (d / 2 - 0.085), 0.061, 0.061, 0, h - 0.044, frame, 0.009);
      }
      prism(0, sign * (d / 2 - 0.085), w - 0.19, 0.033, h - 0.127, 0.078, "#9b6a41");
      prism(sign * (w / 2 - 0.096), 0, 0.033, d - 0.17, h - 0.127, 0.078, "#9b6a41");
    }
    prism(0, 0, w - 0.016, d - 0.016, h - 0.057, 0.027, "#87562f", 0.061);
    prism(0, 0, w, d, h - 0.036, 0.036, oak, 0.071);
    for (const i of [-1, 0, 1]) prism(0, (i * d) / 4, w - 0.018, 0.002, h, 0.001, "#ab7342");
    return;
  }
  part = "Dining chair";
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      prism(side * w * 0.39, end * d * 0.38, 0.036, 0.036, 0, o.seat - 0.045, frame, 0.006);
    }
    prism(side * w * 0.39, -d * 0.41, 0.032, 0.033, o.seat - 0.082, h - o.seat + 0.054, frame, 0.006);
  }
  prism(0, 0, w - 0.012, d - 0.012, o.seat - 0.092, 0.045, frame, 0.04);
  cushion(0, 0.016, w, d - 0.044, o.seat - 0.048, 0.048, o.col);
  prism(0, -d * 0.41, w, 0.041, h - 0.193, 0.193, oak, 0.016);
}

function detail(o) {
  if (o.style === "dining") return diningFurniture(o);
  if (o.style === "kitchen" || o.style === "fridge") return kitchenFitout(o);
  if (["divider", "squareGlass", "roundGlass", "tvCabinet"].includes(o.style)) return loungeDetail(o);
  if (o.type === "chair") return armchair(o);
  if (o.type === "door") return roomEntrance(o);
  if (o.style === "clear") return solidLite(o);
  if (o.type === "ottoman") return upholsteredSeat(o);
  if (["stage", "cabinet", "tv", "chrysanthemum"].includes(o.style)) return fitout(o);
  if (o.shell) return envelope(o);
  if (o.type === "lift" || o.type === "stairdoor") return liftOrStairs(o);
  if (o.type === "storage") return storeSupplies(o);
  const { w, d, h, type, style } = o;
  const B = prism,
    metal = "#394749",
    brass = "#c99b5d",
    wood = "#bc8455",
    walnut = "#704936",
    cream = "#f7f2e7";
  if (type === "wall") {
    const H = preview ? 1.12 : 2.7;
    const vert = d > w,
      t = o.name.includes("perimeter") ? 0.124 : 0.107;
    const width = vert ? t : max(w, 0.056) + 0.012,
      depth = vert ? max(d, 0.056) + 0.012 : t;
    B(0, 0, width, depth, 0, H - 0.042, "#f1eee6");
    part = "Wall trim";
    B(0, 0, width + 0.008, depth + 0.008, H - 0.042, 0.042, "#485e69");
    B(0, 0, width + 0.019, depth + 0.019, 0, 0.085, "#aba89e");
    B(0, 0, width + 0.021, depth + 0.021, 0.085, 0.012, "#ebe7dc");
    if (o.name === "Central block · east" || o.name === "Northeast meeting · west") {
      part = "Oak wall finish";
      const span = d * 0.79,
        top = H - 0.092;
      B(0.062, 0, 0.018, span, 0.1, top - 0.1, "#644b39");
      const n = round(span / 0.078);
      for (let i = 0; i < n; i++) {
        const panel = shade("#b68658", [1.03, 0.98, 1, 0.96, 1.04][i % 5]);
        B(0.079, ((i + 0.5 - n / 2) * span) / n, 0.026, span / n - 0.015, 0.1, top - 0.1, panel);
      }
      B(0.079, 0, 0.031, span, top - 0.04, 0.03, "#e2ad69");
      if (!preview) B(0.098, 0, 0.013, span, top - 0.06, 0.021, "#fff3d3");
    }
    return;
  }
  if (type === "glass") {
    const vertical = d > w,
      H = preview ? 0.97 : 2.48,
      span = max(w, d);
    const rail = (p, l, t, y, ht, c) =>
      B(vertical ? 0 : p, vertical ? p : 0, vertical ? t : l, vertical ? l : t, y, ht, c);
    const count = max(1, ceil(span / 0.91));
    rail(0, span, 0.033, 0.045, H - 0.085, "#a5c4ca");
    rail(0, span, 0.108, 0, 0.08, metal);
    rail(0, span, 0.105, H - 0.046, 0.046, metal);
    for (let j = 0; j <= count; j++) rail(span * (j / count - 0.5), 0.03, 0.085, 0, H, metal);
    rail(0, span, 0.045, H * 0.39, 0.025, "#769194");
    return;
  }
  if (type === "sofa") {
    const sofa = type === "sofa",
      office = style === "meeting",
      bottom = sofa ? 0.112 : 0.35;
    const n = sofa ? max(2, round(w / 0.72)) : 1,
      arm = sofa ? 0.115 : office ? 0.028 : min(0.055, w * 0.14);
    let cloth =
      {
        "#585859": "#456573",
        "#346521": "#63805c",
        "#28456e": "#315678",
        "#e4dcc9": "#d6bca0",
        "#ab2b36": "#a23f3a",
        "#28332a": "#2f5352",
        "#8c7b61": "#947052",
        "#681f1a": "#854739",
      }[o.col] || o.col;
    part = "Frame";
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        B(i * w * 0.36, j * d * 0.36, 0.029, 0.03, 0.003, bottom, office ? metal : walnut, 0.006);
    B(0, 0, w * 0.95, d * 0.95, bottom - 0.007, sofa ? 0.192 : 0.058, shade(cloth, 0.68), 0.055);
    part = "Seat and back";
    const step = (w - arm * 2) / n;
    for (let i = 0; i < n; i++) {
      const cx = (i + 0.5 - n / 2) * step;
      cushion(cx, d * 0.09, step - 0.008, d * 0.79, sofa ? 0.29 : 0.399, sofa ? 0.16 : 0.08, cloth);
      cushion(cx, -d * 0.377, step - 0.005, d * 0.229, 0.39, h - 0.39, shade(cloth, 1.07));
    }
    for (const sign of [-1, 1]) {
      const xx = (sign * (w - arm)) / 2;
      if (office) {
        B(xx, 0, arm, d * 0.12, 0.36, 0.23, metal);
        B(xx, 0, arm, d * 0.71, 0.587, 0.035, walnut, 0.014);
      } else cushion(xx, 0, arm, d * 0.975, sofa ? 0.158 : 0.365, sofa ? 0.485 : 0.27, shade(cloth, 0.91));
      if (sofa)
        cushion(
          sign * w * 0.286,
          -d * 0.037,
          w * 0.17,
          d * 0.28,
          0.45,
          0.238,
          sign < 0 ? "#e0b375" : "#efe5ce",
          sign * 13
        );
    }
    return;
  }
  if (style === "reception" || style === "office") {
    B(0, 0, w - 0.09, d - 0.05, 0, 0.09, metal);
    B(0, -d * 0.27, w - 0.07, d * 0.29, 0.08, h - 0.1, walnut, 0.02);
    for (const side of [-1, 1]) B(side * w * 0.4, 0, w * 0.16, d - 0.065, 0.08, h - 0.1, walnut, 0.025);
    for (let i = 0; i < 29; i++)
      B(((i - 14) * (w - 0.15)) / 29, -d * 0.434, 0.034, 0.035, 0.09, h - 0.14, wood, 0.008);
    B(0, 0, w, d, h - 0.04, 0.04, style === "reception" ? cream : wood, 0.024);
    if (style === "reception") {
      B(0, -d * 0.335, w - 0.05, d * 0.3, h, 0.12, walnut, 0.017);
      B(0, -d * 0.335, w, d * 0.34, h + 0.12, 0.032, cream, 0.012);
    }
    return;
  }
  if (style === "pillow") {
    cushion(0, 0, w, d, o.base || 0, h, shade(o.col, 1.16));
    return;
  }
  if (!furnitureDetail(o)) throw Error("Unknown part " + o.name);
}
function sceneBuild(cutaway = true) {
  scene = [];
  preview = cutaway;
  startItem({ id: 0, name: "Floor slab", angle: 0, x: 0, z: 0 });
  slab();
  for (const o of data.items) {
    startItem(o);
    detail(o);
  }
  return scene;
}
