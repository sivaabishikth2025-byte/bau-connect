import { layout, move, radians } from "./layout.mjs";
import { places } from "./places.mjs";
import { locator, renderRoom } from "./render.mjs";

export async function startWalk(root, id, signal, onFailure) {
  const response = await fetch("/models/bau-floor-" + id + ".glb", { signal });
  if (!response.ok) throw new Error("Model unavailable");
  const data = await layout(await response.arrayBuffer(), id);
  if (signal.aborted) return;

  const canvas = root.querySelector("[data-view]");
  const mini = root.querySelector("[data-mini]");
  const pad = root.querySelector("[data-joystick]");
  const knob = pad.lastElementChild;
  const select = root.querySelector("select");
  const paintLocator = locator(mini, data);
  const room = renderRoom(canvas, data);
  const walker = { x: 0, z: 0, yaw: 0, pitch: 0 };
  const keys = new Set();
  let frame = 0, previous = 0, look = null, steering = null, stickX = 0, stickY = 0;
  const listen = (target, type, handler) => target.addEventListener(type, handler, { signal });

  function resetStick() {
    steering = null;
    stickX = stickY = 0;
    knob.style.transform = "";
  }
  function release() {
    keys.clear();
    look = null;
    resetStick();
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = 0;
    const dt = Math.min(0.06, (now - previous) / 1000);
    previous = now;
    const held = (...codes) => Number(codes.some((code) => keys.has(code)));
    const side = held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft") + stickX;
    const forward = held("KeyW", "ArrowUp") - held("KeyS", "ArrowDown") - stickY;
    const turn = held("KeyE") - held("KeyQ");
    if (side || forward || turn) {
      walker.yaw += turn * dt * 1.6;
      move(walker, data.nav, side, forward, dt);
      select.value = "";
      request();
    }
    room.draw(walker);
    paintLocator(walker);
  }
  function jump(index) {
    release();
    const [, x, north, heading] = places[id][index];
    Object.assign(walker, data.nav.nearest(x, -north), { yaw: heading * radians, pitch: -0.105 });
    select.value = String(index);
    canvas.focus({ preventScroll: true });
    request();
  }
  listen(select, "change", () => jump(Number(select.value)));
  listen(root.querySelector("[data-reset]"), "click", () => jump(0));
  listen(mini.parentElement, "click", (e) => {
    if (!e.detail) return jump(0);
    const r = mini.getBoundingClientRect();
    const { left, north, width, depth } = data.bounds;
    const spot = data.nav.nearest(left + (e.clientX - r.left) / r.width * width,
      north + (e.clientY - r.top) / r.height * depth);
    if (!spot) return;
    release();
    Object.assign(walker, spot, { pitch: -0.105 });
    select.value = "";
    canvas.focus({ preventScroll: true });
    request();
  });
  function steer(e) {
    if (e.pointerId !== steering) return;
    const rect = pad.getBoundingClientRect();
    const r = rect.width * 0.32;
    const x = e.clientX - rect.left - rect.width / 2, y = e.clientY - rect.top - rect.height / 2;
    const len = Math.max(r, Math.hypot(x, y));
    stickX = x / len;
    stickY = y / len;
    knob.style.transform = "translate(" + stickX * r + "px," + stickY * r + "px)";
    request();
  }
  listen(pad, "pointerdown", (e) => {
    if (steering !== null) return;
    e.preventDefault();
    steering = e.pointerId;
    pad.setPointerCapture(steering);
    steer(e);
  });
  listen(pad, "pointermove", steer);
  listen(canvas, "pointerdown", (e) => {
    if (look) return;
    canvas.setPointerCapture(e.pointerId);
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  listen(canvas, "pointermove", (e) => {
    if (look?.id !== e.pointerId) return;
    const scale = Math.PI / Math.max(340, Math.min(860, canvas.clientWidth));
    walker.yaw -= (e.clientX - look.x) * scale;
    walker.pitch = Math.min(1.15, Math.max(-1.15, walker.pitch + (e.clientY - look.y) * scale));
    look.x = e.clientX;
    look.y = e.clientY;
    request();
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    listen(canvas, event, (e) => { if (e.pointerId === look?.id) look = null; });
    listen(pad, event, (e) => { if (e.pointerId === steering) resetStick(); });
  }
  listen(window, "keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target === select) return;
    if (/^(Key[WASDQE]|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault();
      keys.add(e.code);
      request();
    }
  });
  listen(window, "keyup", (e) => keys.delete(e.code));
  listen(window, "blur", release);
  listen(document, "visibilitychange", release);
  listen(canvas, "webglcontextlost", onFailure);
  const observer = new ResizeObserver(() => { room.resize(); request(); });
  signal.addEventListener("abort", () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    room.dispose();
  }, { once: true });
  observer.observe(canvas);
  room.resize();
  jump(0);
}
