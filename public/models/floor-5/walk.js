"use strict";
const keys = new Set(),
  pad = el("pad");
let stick = { x: 0, z: 0 },
  padID = null,
  moveFrame = 0,
  previousTime = 0,
  transition = 0;
const presets = {
  kitchen: [10.166, 7.238, 4.45, 8.55, 7.32, -99],
  stage: [20.13, 6.7, 6.05, 17.69, 8.34, -65],
  commons: [24.92, 7.13, 4.27, 24.89, 8.16, 0],
  room506: [26.25, 11.2, 4.2, 26.61, 9.44, 168],
  room507: [22.64, 11.2, 4.2, 22.30, 9.44, -170],
  easttv: [30.47, 1.58, 5.12, 30.56, 3.76, 2],
  lifts: [17.749, 12.18, 5.34, 17.749, 8.095, 180],

  storage: [5.585, 1.31, 3.2, 4.43, 1.93, 28],
  whole: [16.4, 6.3, 1, 17.68, 9.7, -34],
  west: [4.1, 6.0, 2.1, 3.4, 8.45, 2],
  center: [17.73, 7.65, 2.65, 17.68, 9.71, -34],
  east: [26.65, 6.22, 2.12, 22.03, 9.62, -42],
  meeting: [24.72, 1.96, 4.05, 24.35, 0.68, -166],
  office: [30.7, 10.92, 5.1, 29.12, 10.26, -132],
};
const obstructors = data.items
  .filter((o) =>
    [
      "wall",
      "glass",
      "door",
      "sofa",
      "desk",
      "unit",
      "table",
      "chair",
      "ottoman",
      "storage",
      "lift",
      "stairdoor",
    ].includes(o.type)
  )
  .map((o) => ({
    ...o,
    c: cos(o.angle * R),
    s: sin(o.angle * R),
    fixed: ["wall", "glass", "door", "lift", "stairdoor"].includes(o.type),
  }));
function safe(x, z) {
  if (x < 0.14 || z < 0.14 || x > 32.65 || z > data.depth - 0.14) return false;
  for (const o of obstructors) {
    const dx = x - o.x,
      dz = z - o.z;
    const gap = o.type === "wall" || o.type === "door" ? 0.085 : 0.055;
    if (o.type === "ottoman" || o.style === "roundGlass") {
      if (hypot(dx, dz) < o.w / 2 + gap) return false;
      continue;
    }
    if (abs(dx * o.c + dz * o.s) < o.w / 2 + gap && abs(dz * o.c - dx * o.s) < o.d / 2 + gap) return false;
  }
  return true;
}
function relocate(x, z) {
  for (let step = 0; step < 55; step++) {
    const count = step * 5 + 1;
    for (let i = 0; i < count; i++) {
      const ang = (2 * Math.PI * i) / count,
        xx = x + 0.063 * step * cos(ang),
        zz = z + 0.063 * step * sin(ang);
      if (safe(xx, zz)) {
        walker.x = xx;
        walker.z = zz;
        return;
      }
    }
  }
}
function drawLocator() {
  const mini = el("mini"),
    ctx = mini.getContext("2d"),
    w = mini.width,
    h = mini.height;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(el("plan"), 0, 0, w, h);
  ctx.save();
  ctx.translate(((walker.x + 0.065) * w) / 32.93, ((walker.z + 0.065) * h) / 12.725316);
  ctx.rotate(-walker.yaw * R);
  ctx.fillStyle = "#07706050";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-49, -66);
  ctx.lineTo(49, -66);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -25);
  ctx.lineTo(17, 15);
  ctx.lineTo(0, 10);
  ctx.lineTo(-17, 15);
  ctx.closePath();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.fillStyle = "#04675b";
  ctx.fill();
  ctx.restore();
}
el("locator").onclick = (e) => {
  const box = el("mini").getBoundingClientRect();
  if (e.detail)
    relocate(
      ((e.clientX - box.left) / box.width) * 32.93 - 0.065,
      ((e.clientY - box.top) / box.height) * 12.725316 - 0.065
    );
  else goArea("center");
  requestPaint();
};
function move(now) {
  moveFrame = 0;
  if (mode !== "walk") return;
  const dt = min(0.05, (now - previousTime) / 1000);
  previousTime = now;
  const key = (...codes) => Number(codes.some((c) => keys.has(c)));
  const forward = key("KeyW", "ArrowUp") - key("KeyS", "ArrowDown") - stick.z;
  const side = key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft") + stick.x;
  const spin = key("KeyQ") - key("KeyE");
  if (!(forward || side || spin)) return;
  walker.yaw += spin * dt * 89;
  const amount = (dt * 2.22) / max(1, hypot(forward, side)),
    a = walker.yaw * R;
  const dx = amount * (side * cos(a) - forward * sin(a)),
    dz = amount * (-side * sin(a) - forward * cos(a));
  const steps = ceil(hypot(dx, dz) / 0.024) || 1;
  for (let i = 0; i < steps; i++) {
    if (safe(walker.x + dx / steps, walker.z)) walker.x += dx / steps;
    if (safe(walker.x, walker.z + dz / steps)) walker.z += dz / steps;
  }
  requestPaint();
  moveFrame = requestAnimationFrame(move);
}
function startMoving() {
  if (!moveFrame) {
    previousTime = performance.now();
    moveFrame = requestAnimationFrame(move);
  }
}
function stopPad() {
  padID = null;
  stick = { x: 0, z: 0 };
  el("knob").style.transform = "translate(0,0)";
}
function release() {
  keys.clear();
  stopPad();
  cancelAnimationFrame(moveFrame);
  moveFrame = 0;
}
function steer(e) {
  if (e.pointerId !== padID) return;
  const bounds = pad.getBoundingClientRect(),
    radius = bounds.width * 0.325;
  let x = (e.clientX - bounds.left - bounds.width / 2) / radius,
    z = (e.clientY - bounds.top - bounds.height / 2) / radius;
  const len = max(1, hypot(x, z));
  x /= len;
  z /= len;
  stick = { x, z };
  el("knob").style.transform = "translate(" + x * radius + "px," + z * radius + "px)";
  startMoving();
}
pad.onpointerdown = (e) => {
  if (padID !== null) return;
  padID = e.pointerId;
  pad.setPointerCapture(e.pointerId);
  e.preventDefault();
  steer(e);
};
pad.onpointermove = steer;
for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
  pad.addEventListener(type, (e) => {
    if (e.pointerId === padID) stopPad();
  });
