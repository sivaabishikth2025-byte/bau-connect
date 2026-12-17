"use strict";
for (const target of [canvas, flatView]) {
  const touches = new Map();
  cancels.push(() => touches.clear());
  let prevX = 0,
    prevY = 0,
    prevSpan = 0,
    travel = 0,
    multi = false;
  function sample() {
    if (!touches.size) return [0, 0, 0];
    const [a, b = a] = Array.from(touches.values());
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, hypot(a.x - b.x, a.y - b.y)];
  }
  const coords = (e) => {
    const rect = target.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  target.onpointerdown = (e) => {
    if (e.button > 2 || touches.size >= 2) return;
    cancelEase();
    target.focus({ preventScroll: true });
    target.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, coords(e));
    multi = touches.size > 1;
    travel = 0;
    [prevX, prevY, prevSpan] = sample();
    e.preventDefault();
  };
  target.onpointermove = (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, coords(e));
    const [x, y, span] = sample(),
      dx = x - prevX,
      dy = y - prevY;
    travel += hypot(dx, dy);
    if (mode === "walk") {
      walker.yaw -= dx * 0.22;
      walker.tilt = clamp(walker.tilt + dy * 0.2, -75, 78);
    } else if (touches.size > 1 || mode === "plan" || e.shiftKey || e.buttons & 6) {
      panBy(dx, dy);
      if (span > 1 && prevSpan > 1) zoomAt(span / prevSpan, x, y);
    } else {
      const speed = clamp(230 / canvas.clientWidth, 0.18, 0.46);
      orbit.yaw -= dx * speed;
      orbit.tilt = clamp(orbit.tilt + dy * 0.24, 8, 90);
    }
    prevX = x;
    prevY = y;
    prevSpan = span;
    requestPaint();
  };
  function end(e) {
    if (!touches.has(e.pointerId)) return;
    if (mode !== "walk" && e.type === "pointerup" && !multi && travel < 4 && e.button === 0 && !e.shiftKey)
      focusAt(prevX, prevY);
    touches.delete(e.pointerId);
    [prevX, prevY, prevSpan] = sample();
  }
  for (const type of ["pointerup", "lostpointercapture", "pointercancel"]) target.addEventListener(type, end);
  target.oncontextmenu = (e) => e.preventDefault();
  target.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (mode === "walk") return;
      const { x, y } = coords(e);
      zoomAt(Math.exp(clamp(-e.deltaY * (e.deltaMode ? 16 : 1) * 0.00155, -0.55, 0.55)), x, y);
    },
    { passive: false }
  );
}
