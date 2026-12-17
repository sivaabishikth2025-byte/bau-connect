// Run with node scripts/generate-floor-5-plan.cjs after an edit to the 3D layout.
// Both orientations use the same geometry. Labels stay upright on narrow phones.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "../public/models/floor-5");
const { items } = require(path.join(root, "layout.js"));
const ink = "#213958",
  wood = "#c99966",
  teal = "#287d80",
  sky = "#bedfe9";
const pc = (x) => Math.round(x * 1000) / 10;
const box = (x, y, w, h, fill, rx = 0, line = "none", thick = 1.8) =>
  '<rect x="' +
  pc(x - w / 2) +
  '" y="' +
  pc(y - h / 2) +
  '" width="' +
  pc(w) +
  '" height="' +
  pc(h) +
  '" rx="' +
  pc(rx) +
  '" fill="' +
  fill +
  '" stroke="' +
  line +
  '" stroke-width="' +
  thick +
  '"/>';
const dot = (x, y, r, color, line = "none") =>
  '<circle cx="' +
  pc(x) +
  '" cy="' +
  pc(y) +
  '" r="' +
  pc(r) +
  '" fill="' +
  color +
  '" stroke="' +
  line +
  '" stroke-width="2"/>';
const art = [];
const put = (...v) => art.push(...v);
put(
  box(16.4, 6.3, 32.93, 12.73, "#fcf9f3"),
  box(10.94, 1.24, 19.52, 2.43, "#e6eaf1"),
  box(3.24, 11.68, 6.36, 1.69, "#e6eaf1"),
  box(10.16, 7.48, 7.35, 2.75, "#d3e9e2"),
  box(17.7, 8.31, 7.53, 8.34, "#f2e9da"),
  box(24.78, 1.975, 6.42, 3.8, "#f3e8d5"),
  box(30.39, 3.39, 4.66, 6.62, "#f3e8d5"),
  box(30.68, 9.64, 4.1, 5.72, "#f6ebdc"),
  box(22.645, 11.2, 2.21, 2.68, "#f3e8d5"),
  box(26.25, 11.2, 2.22, 2.68, "#f3e8d5"),
  box(10.47, 11.76, 5.42, 1.52, "#e4f0f5")
);
for (const o of items) {
  const { type: t, style: s, w, d, col: c, id } = o;
  put(
    '<g id="item-' + id + '" transform="translate(' + pc(o.x) + " " + pc(o.z) + ") rotate(" + o.angle + ')">'
  );
  if (t === "wall") put(box(0, 0, Math.max(w, 0.109), Math.max(d, 0.109), ink, 0.005, ink, 1.4));
  else if (t === "glass") {
    const v = w < d;
    put(box(0, 0, v ? 0.09 : w, v ? d : 0.09, sky, 0.01, "#4e8da8", 2));
  } else if (t === "door") {
    put(box(0, 0, w, d, "#93613d", 0.004, "#946642", 2.4));
  } else if (s === "dining" && t === "table") {
    put(box(0, 0, w, d, c, 0.07, "#825030", 2));
    for (const i of [-1, 0, 1]) put(box(0, (i * d) / 4, w - 0.08, 0.012, "#e0b683"));
  } else if (t === "chair" || t === "sofa") {
    const k =
      {
        "#346521": "#60896b",
        "#28332a": "#316d73",
        "#681f1a": "#94554b",
        "#585859": "#426780",
        "#ab2b36": "#b5594a",
        "#28456e": "#355b83",
        "#e7e0d2": "#c8a887",
      }[c] || c;
    put(
      box(0, 0, w, d, k, 0.105, "#ffffff", 1.4),
      box(0, d * 0.074, w * 0.79, d * 0.75, k, 0.07, "#ffffff", 1.6)
    );
    if (t === "sofa")
      for (const sign of [-1, 1]) put(box(w * 0.142 * sign, d * 0.07, 0.015, d * 0.7, "white"));
  } else if (t === "ottoman")
    put(dot(0, 0, w / 2, "#d88e54", "#a86437"), dot(0, 0, w * 0.413, "none", "#f7c297"));
  else if (t === "screen") put(box(0, 0, w, 0.085, "#007cb6"));
  else if (t === "lift" || t === "stairdoor") {
    const stair = t === "stairdoor";
    put(box(0, 0, w, d, stair ? "#286b69" : "#375d87", 0.024, "#eef8ff", 3));
    put(
      '<path d="' +
        (stair
          ? "M-32 23h15V8h16V-7h16V-22h15"
          : "M-21 23v-45m-12 12 12-12 12 12M21-22v45M9 11l12 12 12-12") +
        '" stroke="white" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" fill="none"/>'
    );
  } else if (t === "stage") {
    put(box(0, 0, w, d, "#c3915c", 0.012, "#a87842"), box(-w / 2 - 0.15, 0, 0.3, 1.39, "#dfb889"));
    for (let i = -6; i < 7; i++) put(box(0, i * 0.165, w, 0.011, "#d8ad7c"));
  } else if (t === "storage") {
    put(box(0, 0, w, d, "#b79672", 0.036, "#99744e"));
    const n = Math.max(2, Math.round(w / 0.31));
    for (let i = 1; i < n; i++) put(box((i / n - 0.5) * w, 0, 0.02, d, "#f2dfc7"));
  } else if (s === "kitchen") {
    put(box(0, 0, w, d, "#fffdfa", 0.018, "#52736f"));
    for (const x of [10.183, 11.508])
      put(box(x - o.x, 0.025, 0.49, 0.39, "#a6c3c8", 0.04, "#537c86"), dot(x - o.x, -0.22, 0.039, ink));
    put(box(8.7 - o.x, 0, 0.72, 0.54, ink, 0.02));
    for (const x of [-0.153, 0.153])
      for (const z of [-0.126, 0.126]) put(dot(8.7 - o.x + x, z, 0.091, "none", sky));
    put(box(13.36 - o.x, -0.05, 0.34, 0.35, "#49595a", 0.024));
  } else if (s === "fridge")
    put(box(0, 0, w, d, "#9bb1b6", 0.03, "#51747a"), box(0, 0.305, w, 0.03, "#eaf7fa"));
  else if (t === "vase") put(dot(0, 0, 0.08, "#ecc55c", "white"));
  else if (s === "sinks") {
    put(box(0, 0, w, d, "#e3c6a0"));
    for (const side of [-1, 1]) put(box(side * w * 0.32, 0, w * 0.23, d * 0.73, "#ffffff", 0.024, "#7694a5"));
  } else if (s === "round" || s === "roundGlass")
    put(dot(0, 0, w / 2, s === "roundGlass" ? sky : c, s === "roundGlass" ? teal : "#84533b"));
  else if (s === "glass" || s === "squareGlass") put(box(0, 0, w, d, sky, 0.025, teal));
  else if (t === "desk" || t === "unit")
    put(box(0, 0, w, d, s === "tvCabinet" ? "#704534" : wood, 0.026, "#976c45"));
  else put(box(0, 0, w, d, c, 0.025, "#aa9583", 1));
  put("</g>");
}
function plan(vertical) {
  const width = vertical ? 1273 : 3293,
    height = vertical ? 3293 : 1273;
  const center = (x, y) => (vertical ? [pc(y) + 6.5, 3293 - (pc(x) + 6.5)] : [pc(x) + 6.5, pc(y) + 6.5]);
  const labels = [];
  function label(text, x, y, size = 40, bg = ink) {
    const [u, v] = center(x, y),
      w = Math.round(text.length * size * 0.556 + size * 0.86);
    labels.push(
      '<g transform="translate(' +
        u +
        " " +
        v +
        ')">' +
        box(0, 0, w / 100, size * 0.014, bg, 0.12, "white", 2) +
        '<text text-anchor="middle" fill="white" font-size="' +
        size +
        '" font-family="Arial, sans-serif" font-weight="bold" y="' +
        Math.round(size * 0.34) +
        '">' +
        text +
        "</text></g>"
    );
  }
  label("Storage", 8.98, 3.24, vertical ? 48 : 40);
  label("Storage", 3.04, vertical ? 9.51 : 9.18, vertical ? 48 : 40);
  label("Kitchen", 8.98, 7.85, vertical ? 35 : 43, teal);
  label("Central lounge", vertical ? 18.28 : 17.79, vertical ? 8.37 : 9.55, vertical ? 46 : 42);
  label("Stage", 20.15, 6.87, 34, "#864b22");
  label("Elevators", vertical ? 17.34 : 17.75, vertical ? 10.31 : 11.04, 37, "#375d87");
  for (const x of [15.46, 20.04]) label("Stairs", x, vertical ? 10.62 : 11.08, vertical ? 34 : 27, "#286b69");
  label("Meeting room", 24.84, 1.99, vertical ? 38 : 38);
  label("East commons", vertical ? 23.07 : 24.83, vertical ? 6.96 : 7.55, vertical ? 48 : 40);
  label("TV lounge", 30.31, 3.41, vertical ? 30 : 36);
  label("Office", 29.604, 10.56, 30);
  // Keep numbers upright and separate from the room names in both orientations.
  function room(number, x, y) {
    const [u, v] = center(x, y);
    labels.push(
      `<g id="room-${number}" transform="translate(${u} ${v})">` +
        box(0, 0, 1.22, 0.64, "white", 0.13, ink, 4) +
        `<text y="16" text-anchor="middle" fill="${ink}" font-family="Arial, sans-serif" font-size="47" font-weight="bold">${number}</text></g>`
    );
  }
  room(502, vertical ? 27.54 : 24.78, vertical ? 1.99 : 1.04);
  room(503, vertical ? 30.48 : 30.31, 1.02);
  room(504, 29.47, 8.01);
  room(505, vertical ? 30.2 : 29.604, vertical ? 10.56 : 9.86);
  room(506, 26.37, vertical ? 10.84 : 10.49);
  room(507, vertical ? 22.33 : 22.64, vertical ? 10.84 : 10.49);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '" viewBox="0 0 ' +
    width +
    " " +
    height +
    '" role="img" aria-labelledby="title"><title id="title">BAU Connect · Fifth floor plan</title><g transform="' +
    (vertical ? "translate(0 3293) rotate(-90) " : "") +
    'translate(6.5 6.5)">' +
    art.join("") +
    "</g>" +
    labels.join("") +
    "</svg>\n"
  );
}
for (const v of [false, true])
  fs.writeFileSync(path.join(root, v ? "plan-vertical.svg" : "plan.svg"), plan(v));
