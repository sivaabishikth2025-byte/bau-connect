"use strict";
const flatView = el("flat"),
  cancels = [];
const cameraAreas = {
  // Heading, tilt, approximate visible width and eye-level pitch
  kitchen: [-5, 65, 8.2, 15],
  room506: [175, 63, 4.4, 19],
  room507: [-175, 63, 4.4, 19],
  stage: [-61, 29, 5.6, 11],
  commons: [-12, 40, 7.68, 21],
  easttv: [-10, 36, 5.72, 9],
  lifts: [171, 24, 6.35, 6],
  storage: [-7, 43, 10.1, 23],
  center: [-34, 42, 10.24, 13],
  meeting: [162, 41, 7.5, 6],
  office: [-20, 38, 5.4, 14],
};
const scan = { x: 0, y: 0, zoom: 1 };
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const pointers = new Set(),
  heldKeys = new Set();
let rotating = !motion.matches,
  ready = false,
  lost = false,
  spinFrame = 0,
  resumeTimer = 0,
  previous = 0;
let modelAvailable = true;
function tellParent(name) {
  if (parent !== window) parent.postMessage("floor5:" + name, location.origin);
}
function canSpin() {
  return (
    ready &&
    modelAvailable &&
    mode === "model" &&
    rotating &&
    !lost &&
    !document.hidden &&
    !pointers.size &&
    !heldKeys.size
  );
}
function suspend() {
  clearTimeout(resumeTimer);
  cancelAnimationFrame(spinFrame);
  spinFrame = 0;
  previous = 0;
}
function tick(time) {
  spinFrame = 0;
  if (!canSpin()) return;
  if (!previous) previous = time;
  const elapsed = time - previous;
  if (!transition && elapsed >= (gpu ? 31 : 125)) {
    // The right side moves down on the screen as yaw increases.
    orbit.yaw = (orbit.yaw + min(elapsed, gpu ? 120 : 280) * 0.015) % 360;
    previous = time;
    if (!pending) paintScene();
  }
  spinFrame = requestAnimationFrame(tick);
}
function resume(delay = 1500) {
  suspend();
  if (canSpin())
    resumeTimer = setTimeout(() => {
      if (canSpin()) spinFrame = requestAnimationFrame(tick);
    }, delay);
}
function endPointer(e) {
  if (!pointers.delete(e.pointerId)) return;
  resume();
}
window.addEventListener(
  "pointerdown",
  (e) => {
    pointers.add(e.pointerId);
    suspend();
  },
  true
);
for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
  window.addEventListener(event, endPointer, true);
window.addEventListener("wheel", () => resume(), { passive: true, capture: true });
function clearActions() {
  pointers.clear();
  heldKeys.clear();
  release();
  for (const cancel of cancels) cancel();
}
window.addEventListener("blur", () => {
  clearActions();
  resume();
});
document.addEventListener("visibilitychange", () => {
  clearActions();
  resume();
});
window.addEventListener("pagehide", () => {
  clearActions();
  suspend();
});
window.addEventListener("pageshow", () => resume(0));
function setRotation(value) {
  rotating = value;
  const label = value ? "Pause rotation" : "Resume rotation";
  el("spin").classList.toggle("paused", !value);
  el("spin").title = label;
  el("spin").setAttribute("aria-label", label);
  resume(0);
}
motion.addEventListener("change", () => setRotation(!motion.matches));
el("spin").onclick = () => setRotation(!rotating);
function cancelEase() {
  cancelAnimationFrame(transition);
  transition = 0;
}
function setOrbit(next, animate = true) {
  cancelEase();
  const from = { ...orbit },
    start = performance.now();
  if (Number.isFinite(next.yaw)) from.yaw += 360 * round((next.yaw - from.yaw) / 360);
  const duration = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches ? 270 : 0;
  function step(now) {
    const t = duration ? clamp((now - start) / duration, 0, 1) : 1;
    for (const k in next) orbit[k] = from[k] + (next[k] - from[k]) * (1 - (1 - t) ** 3);
    if (t < 1) transition = requestAnimationFrame(step);
    else {
      Object.assign(orbit, next);
      transition = 0;
      sync();
    }
    requestPaint();
  }
  step(start);
}

function overviewPose() {
  const vertical = stage.clientHeight > stage.clientWidth * 1.06;
  return { x: 16.4, z: 6.3, yaw: vertical ? -89 : -5, tilt: 70, zoom: 1 };
}
function viewSize() {
  const w = stage.clientWidth,
    h = stage.clientHeight,
    vertical = h > w * 1.06;
  const aspect = vertical ? 1273 / 3293 : 3293 / 1273;
  const width = min(w - (vertical ? 20 : 110), (h - 22) * aspect);
  return { w, h, vertical, width, height: width / aspect };
}
function drawPlan() {
  const { w, h, vertical, width, height } = viewSize();
  el("vertical").hidden = !vertical;
  el("plan").hidden = vertical;
  const img = el(vertical ? "vertical" : "plan");
  img.style.width = width + "px";
  img.style.height = height + "px";
  scan.x = clamp(scan.x, -max(0, (width * scan.zoom - w) / 2 + 10), max(0, (width * scan.zoom - w) / 2 + 10));
  scan.y = clamp(
    scan.y,
    -max(0, (height * scan.zoom - h) / 2 + 10),
    max(0, (height * scan.zoom - h) / 2 + 10)
  );
  img.style.transform =
    "translate(-50%,-50%) translate(" + scan.x + "px," + scan.y + "px) scale(" + scan.zoom + ")";
}
function centerPlan(x, z, zoom) {
  const { vertical, width, height } = viewSize();
  const u = (x + 0.065) / 32.93,
    v = (z + 0.065) / 12.725316;
  scan.zoom = zoom;
  scan.x = (0.5 - (vertical ? v : u)) * width * zoom;
  scan.y = (0.5 - (vertical ? 1 - u : v)) * height * zoom;
  requestPaint();
}
function paintScene() {
  if (!ready) return;
  if (mode === "plan") {
    drawPlan();
    return;
  }
  if (lost || !modelAvailable) return;
  buildSurface();
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = gpu
    ? min(2, devicePixelRatio || 1, 2100 / width, 1850 / height)
    : min(1, 980 / width, 780 / height);
  const w = max(1, round(width * ratio)),
    h = max(1, round(height * ratio));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const cam = camera(w, h);
  if (gpu) renderGL(cam);
  else cpuDraw(cam);
  if (mode === "walk") drawLocator();
  else
    el("foot").style.clipPath =
      "polygon(" +
      floorBounds
        .map(([x, z]) => {
          const [u, v] = cam.project([x, -0.3, z]);
          return (u / w) * 100 + "% " + (v / h) * 100 + "%";
        })
        .join(",") +
      ")";
}
function requestPaint() {
  if (!pending)
    pending = requestAnimationFrame(() => {
      pending = 0;
      paintScene();
    });
}
function sync() {
  const walking = mode === "walk",
    plan = mode === "plan";
  for (const [id, value] of [
    ["model", "model"],
    ["planMode", "plan"],
    ["walk", "walk"],
  ]) {
    el(id).setAttribute("aria-pressed", String(mode === value));
  }
  el("spin").hidden = mode !== "model";
  el("shadow").hidden = mode !== "model";
  el("pad").hidden = !walking;
  el("locator").hidden = !walking;
  el("zoom").hidden = walking;
  canvas.hidden = plan;
  flatView.hidden = !plan;
  const mobile = matchMedia("(pointer: coarse)").matches;
  el("area").options[0].textContent = walking ? "Start point" : "Whole floor";
  el("tips").textContent = !modelAvailable
    ? "3D unavailable · Showing the floor plan"
    : walking
    ? mobile
      ? "Use the joystick to move · Drag to look around"
      : "Move with WASD or arrow keys · Drag to look around"
    : plan
    ? mobile
      ? "Pinch to zoom · Drag to pan"
      : "Scroll to zoom · Drag to pan"
    : mobile
    ? "Drag to rotate · Pinch to zoom · Tap to focus"
    : "Drag to rotate · Scroll to zoom · Click to focus";
  canvas.setAttribute(
    "aria-label",
    walking
      ? "Walk inside. Drag to look around. Use arrow keys or the joystick to move."
      : "3D model. Drag to rotate, tap to focus or use the arrow keys."
  );
}
function goArea(name, animate = true) {
  const [x, z, , wx, wz, heading] = presets[name],
    [yaw, tilt, span, pitch] = cameraAreas[name] || [0, 65, 34, 13];
  if (mode === "walk") {
    relocate(wx, wz);
    walker.yaw = heading;
    walker.tilt = pitch;
  } else if (mode === "plan") {
    centerPlan(x, z, name === "whole" ? 1 : clamp(25 / span, 1.8, 5));
  } else if (name === "whole") setOrbit(overviewPose(), animate);
  else {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    const base = min((w * 0.942) / 35.4, (h * 0.94) / 33.8);
    const zoom = clamp(min(w * 0.89, h * 1.1) / (span * base), 1.4, 12);
    setOrbit({ x, z, zoom, yaw, tilt }, animate);
  }
  requestPaint();
}
function reset() {
  cancelEase();
  release();
  el("area").value = "whole";
  goArea("whole", false);
  sync();
  resume();
}
let priorArea = "whole";
function activate(next) {
  if (mode === next) return;
  suspend();
  release();
  cancelEase();
  const area = el("area").value;
  const old = mode;
  mode = next;
  sync();
  if (mode === "walk") {
    goArea(area, false);
    if (area === "whole" && old === "model" && orbit.zoom > 1.42) {
      relocate(orbit.x, orbit.z);
      walker.yaw = orbit.yaw;
    } else if (area === "whole" && old === "plan" && scan.zoom > 1.2) {
      const { width, height, vertical } = viewSize();
      const u = 0.5 - scan.x / (width * scan.zoom),
        v = 0.5 - scan.y / (height * scan.zoom);
      relocate((vertical ? 1 - v : u) * 32.93 - 0.065, (vertical ? u : v) * 12.725316 - 0.065);
    }
  } else if (mode === "plan" || area !== priorArea) goArea(area, false);
  if (old === "model") priorArea = area;
  requestPaint();
  resume();
}
el("model").onclick = () => activate("model");
el("planMode").onclick = () => activate("plan");
el("walk").onclick = () => activate("walk");
el("reset").onclick = reset;
el("area").onchange = (e) => {
  goArea(e.target.value);
  resume();
};
function limitPan() {
  orbit.x = clamp(orbit.x, 0, data.width);
  orbit.z = clamp(orbit.z, 0, data.depth);
}
function panBy(dx, dy) {
  if (mode === "plan") {
    scan.x += dx;
    scan.y += dy;
    return;
  }
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const [x, z] = camera(w, h).ground(w * 0.5 - dx, h * 0.5 - dy);
  orbit.x = x;
  orbit.z = z;
  limitPan();
}
function zoomAt(ratio, x = stage.clientWidth * 0.5, y = stage.clientHeight * 0.5) {
  cancelEase();
  const w = stage.clientWidth,
    h = stage.clientHeight;
  if (mode === "plan") {
    const next = clamp(scan.zoom * ratio, 1, 12),
      r = next / scan.zoom;
    scan.x = (x - w / 2) * (1 - r) + scan.x * r;
    scan.y = (y - h / 2) * (1 - r) + scan.y * r;
    scan.zoom = next;
  } else if (mode === "model") {
    const cam = camera(w, h),
      before = cam.ground(x, y);
    orbit.zoom = clamp(
      orbit.zoom + (cam.scale * (ratio - 1)) / min((w * 0.942) / 35.4, (h * 0.94) / 33.8),
      1,
      15
    );
    const after = camera(w, h).ground(x, y);
    orbit.x += before[0] - after[0];
    orbit.z += before[1] - after[1];
    if (orbit.zoom === 1) {
      orbit.x = 16.4;
      orbit.z = 6.3;
      el("area").value = "whole";
    }
    limitPan();
  }
  requestPaint();
}
el("plus").onclick = () => zoomAt(1.35);
el("minus").onclick = () => zoomAt(1 / 1.35);
function focusAt(x, y) {
  if (mode === "plan") {
    if (scan.zoom <= 1.05) zoomAt(2.75, x, y);
    return;
  }
  const [u, v] = camera(canvas.clientWidth, canvas.clientHeight).ground(x, y, 0.15);
  if (u < -0.1 || u > 32.9 || v < -0.1 || v > 12.7) return;
  el("area").value = "whole";
  setOrbit({ x: clamp(u, 0.05, 32.75), z: clamp(v, 0.05, 12.55), zoom: max(orbit.zoom, 3.4) });
}
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    tellParent("close");
    return;
  }
  if (e.altKey || e.ctrlKey || e.metaKey || e.target.tagName === "SELECT") return;
  if (!e.repeat) {
    heldKeys.add(e.code);
    suspend();
  }
  if (e.key === "Home") {
    e.preventDefault();
    reset();
    return;
  }
  if (mode === "walk") {
    if (
      [
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "KeyQ",
        "KeyE",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
      ].includes(e.code)
    ) {
      e.preventDefault();
      keys.add(e.code);
      startMoving();
    }
    return;
  }
  if (["+", "=", "-"].includes(e.key)) {
    e.preventDefault();
    zoomAt(e.key === "-" ? 0.8 : 1.25);
    return;
  }
  if (!e.key.startsWith("Arrow")) return;
  e.preventDefault();
  cancelEase();
  const x = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"),
    y = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
  if (mode === "plan" || e.shiftKey) panBy(x * 30, y * 30);
  else {
    orbit.yaw -= x * 6;
    orbit.tilt = clamp(orbit.tilt + y * 5, 8, 90);
  }
  requestPaint();
});
window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
  heldKeys.delete(e.code);
  resume();
});
function flatFallback() {
  suspend();
  cancelEase();
  release();
  modelAvailable = false;
  el("model").disabled = true;
  el("walk").disabled = true;
  mode = "plan";
  ready = true;
  sync();
  goArea(el("area").value, false);
  paintScene();
  el("loading").hidden = true;
  tellParent("ready");
}
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  lost = true;
  flatFallback();
});
canvas.addEventListener("webglcontextrestored", () => {
  try {
    initGPU();
    lost = false;
    modelAvailable = true;
    el("model").disabled = false;
    el("walk").disabled = false;
    sync();
  } catch {
    flatFallback();
  }
});
async function start() {
  const decode = async (id) => {
    const im = el(id);
    if (im.decode) {
      try {
        await im.decode();
        return;
      } catch (e) {
        if (im.complete && im.naturalWidth) return;
        throw e;
      }
    }
    if (im.complete && im.naturalWidth) return;
    throw Error("Image not loaded");
  };
  await Promise.all(["plan", "vertical"].map(decode));
  new ResizeObserver(() => {
    requestPaint();
  }).observe(stage);
  try {
    await Promise.all(["dressed", "signs"].map(decode));
    initGPU();
    sync();
    ready = true;
    Object.assign(orbit, overviewPose());
    paintScene();
    el("loading").hidden = true;
    setRotation(!motion.matches);
    tellParent("ready");
  } catch {
    flatFallback();
  }
}
start().catch(() => {
  el("loading").textContent = "Unable to load the map.";
  tellParent("error");
});
