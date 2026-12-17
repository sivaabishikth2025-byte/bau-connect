"use strict";
const el = (id) => document.getElementById(id);
const stage = el("viewport"),
  canvas = el("canvas");
let mode = "model";
const orbit = { x: 16.4, z: 6.3, yaw: -13, tilt: 51, zoom: 1 };
const walker = { x: 18, z: 9, yaw: 28, tilt: 13 };

const raster = document.createElement("canvas");
let gpu,
  program,
  vertices,
  vertexCount,
  atlas,
  sourcePixels,
  meshState = "",
  pending = 0;
const vertexSource = `
attribute vec3 point, color;
attribute float floorFace;
attribute vec2 plaqueUV;
uniform vec3 eye, right, up, fwd;
uniform vec2 magnification;
uniform bool walkMode;
varying vec3 pigment;
varying vec3 position;
varying float surface;
varying vec2 textUV;
void main(){
 vec3 delta=point-eye;
 float d=dot(delta,fwd);
 vec2 xy=vec2(dot(delta,right),dot(delta,up))*magnification;
 if(walkMode)gl_Position=vec4(xy,d*1.0005-.04,d);
 else gl_Position=vec4(xy,d/45.,1.);
 // Do not rasterize the thin oak slats from behind their opaque backing wall.
 if(walkMode && floorFace<0. && eye.x < -floorFace)gl_Position=vec4(2.,2.,2.,1.);
 pigment=color;
 surface=floorFace;
 textUV=plaqueUV;
 position=point;
}`;
const fragmentSource = `
precision highp float;
uniform sampler2D floorMap;
uniform sampler2D signage;
uniform bool reverseLabels;
uniform bool walkMode;
varying vec3 pigment;
varying vec3 position;
varying float surface;
varying vec2 textUV;
void main(){
 vec3 c=pigment;
 if(surface>6.5){
  float t=position.x*.83+position.z*.51;
  float spec=pow(max(0.,cos(t*27.)),7.);
  gl_FragColor=vec4(mix(vec3(.58,.84,.851),vec3(.99,1.,1.),spec),.345+.31*spec);
  return;
 }
 if(surface>5.5){
   vec2 thread=vec2(position.x+position.z,position.y+position.z);
   float speckle=fract(sin(dot(floor(thread*680.),vec2(74.23,38.42)))*395.1);
   c*=1.+.055*(speckle-.5);
   gl_FragColor=vec4(c,1.);
   return;
 }
 if(surface>4.5){
   float offset=position.z+.34*position.y;
   float ribbon=exp(-pow(abs(offset-10.18)*13.,2.))+.46*exp(-pow(abs(offset-10.34)*22.,2.));
   gl_FragColor=vec4(mix(vec3(.50,.79,.86),vec3(.96,.99,1.),ribbon),.235+.27*ribbon);
   return;
 }
 if(surface>2.5){
   vec2 uv=textUV;
   if(surface>3.5&&reverseLabels)uv=vec2(1.-uv.x,(floor(uv.y*8.)*2.+1.)/8.-uv.y);
   gl_FragColor=texture2D(signage,uv,-2.6);return;
 }
 if(surface>.5&&surface<1.5){
  vec2 uv=(position.xz+vec2(.065))/vec2(32.93,12.725316);
  c=texture2D(floorMap,uv).rgb;
 }
 if(position.x>14.90&&position.x<20.60&&position.y>.019){
  float z=position.z;
  if(abs(z-11.613)<.002){
   float y=position.y;
   float glint=exp(-pow(abs(y-1.74)*2.1,2.0));
   float grain=fract(sin(y*137.866+floor(position.x*30.0)*.03)*5134.23);
   c*=.98+.07*glint-.13*exp(-y*4.)+(grain-.5)*.032;
  }
  if(z>11.48&&z<11.7)c*=vec3(1.05,1.039,1.024);
 }
 if(walkMode){
  vec2 center=mod(position.xz-vec2(1.45,1.14)+vec2(1.525,1.275),vec2(3.05,2.55))-vec2(1.525,1.275);
  float pool=exp(-dot(center,center)*.87);
  float plaster=step(1.5,surface);
  float high=smoothstep(.0,2.66,position.y);
  float recess=1.-smoothstep(.0,.29,2.71-position.y);
  float beam=exp(-pow(abs(position.x-13.97),2.)*1.24)*smoothstep(4.1,4.85,position.z)*(1.-smoothstep(8.9,9.5,position.z));
  c*=vec3(1.02,1.012,.996)*(.968+pool*.072);
  c+=plaster*(vec3(.136,.108,.074)*pool*high+vec3(.025,.023,.019)-.11*recess);
  c+=beam*vec3(.092,.062,.027)*smoothstep(1.7,2.7,position.y);
  vec2 screen=gl_FragCoord.xy;
  c+=(fract(sin(dot(screen,vec2(12.9898,78.233)))*43758.5453)-.5)*.012;
 }
 gl_FragColor=vec4(c,1.);
}`;
function initGPU() {
  gpu = canvas.getContext("webgl", {
    antialias: true,
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
  });
  if (!gpu) return;
  const shader = (type, src) => {
    const obj = gpu.createShader(type);
    gpu.shaderSource(obj, src);
    gpu.compileShader(obj);
    if (!gpu.getShaderParameter(obj, gpu.COMPILE_STATUS)) throw Error(gpu.getShaderInfoLog(obj));
    return obj;
  };
  program = gpu.createProgram();
  gpu.attachShader(program, shader(gpu.VERTEX_SHADER, vertexSource));
  gpu.attachShader(program, shader(gpu.FRAGMENT_SHADER, fragmentSource));
  gpu.linkProgram(program);
  if (!gpu.getProgramParameter(program, gpu.LINK_STATUS)) throw Error(gpu.getProgramInfoLog(program));
  gpu.useProgram(program);
  gpu.enable(gpu.DEPTH_TEST);
  gpu.depthFunc(gpu.LEQUAL);
  vertices = gpu.createBuffer();
  gpu.bindBuffer(gpu.ARRAY_BUFFER, vertices);
  for (const [name, index, n] of [
    ["point", 0, 3],
    ["color", 3, 3],
    ["floorFace", 6, 1],
    ["plaqueUV", 7, 2],
  ]) {
    const key = gpu.getAttribLocation(program, name);
    gpu.enableVertexAttribArray(key);
    gpu.vertexAttribPointer(key, n, gpu.FLOAT, false, 36, index * 4);
  }
  atlas = gpu.createTexture();
  gpu.bindTexture(gpu.TEXTURE_2D, atlas);
  for (const key of [gpu.TEXTURE_WRAP_S, gpu.TEXTURE_WRAP_T])
    gpu.texParameteri(gpu.TEXTURE_2D, key, gpu.CLAMP_TO_EDGE);
  gpu.texParameteri(gpu.TEXTURE_2D, gpu.TEXTURE_MIN_FILTER, gpu.LINEAR);
  gpu.texParameteri(gpu.TEXTURE_2D, gpu.TEXTURE_MAG_FILTER, gpu.LINEAR);
  gpu.activeTexture(gpu.TEXTURE1);
  const signs = gpu.createTexture();
  gpu.bindTexture(gpu.TEXTURE_2D, signs);
  gpu.texImage2D(gpu.TEXTURE_2D, 0, gpu.RGBA, gpu.RGBA, gpu.UNSIGNED_BYTE, el("signs"));
  gpu.generateMipmap(gpu.TEXTURE_2D);
  gpu.texParameteri(gpu.TEXTURE_2D, gpu.TEXTURE_MIN_FILTER, gpu.LINEAR_MIPMAP_LINEAR);
  gpu.uniform1i(gpu.getUniformLocation(program, "signage"), 1);
  gpu.activeTexture(gpu.TEXTURE0);
  meshState = "";
}
function scaleAt(w, h) {
  // Bound the projected slab for every heading. Smooth the corners of its
  // bounding box so the model stays inside the frame without snapping at 90 degrees.
  const a = orbit.yaw * R,
    e = orbit.tilt * R;
  const u = hypot(cos(a), 0.09),
    v = hypot(sin(a), 0.09);
  const wide = 32.93 * u + 12.73 * v,
    tall = (32.93 * v + 12.73 * u) * sin(e) + 1.6 * cos(e);
  const fit = min((w * 0.945) / wide, (h * 0.94) / tall);
  // Keep close-ups at a fixed magnification as they spin.
  const base = min((w * 0.942) / 35.4, (h * 0.94) / 33.8);
  return fit + (orbit.zoom - 1) * base;
}
function camera(w, h) {
  const walking = mode === "walk",
    p = walking ? walker : orbit;
  const A = p.yaw * R,
    E = p.tilt * R;
  const ca = cos(A),
    sa = sin(A),
    ce = cos(E),
    se = sin(E);
  const deckDistance = min(p.x - 19.0167, 21.403 - p.x, 1.185 - abs(p.z - 6.866));
  const stepDistance = min(p.x - 18.7, 19.125 - p.x, 0.696 - abs(p.z - 6.866));
  const lift = max(
    0.245 * clamp(deckDistance / 0.11 + 0.5, 0, 1),
    0.121 * clamp(stepDistance / 0.09 + 0.5, 0, 1)
  );
  const eye = [p.x, walking ? 1.48 + lift : 0.37, p.z];
  const right = [ca, 0, -sa],
    up = [-sa * se, ce, -ca * se],
    fwd = [-sa * ce, -se, -ca * ce];
  let scale = walking ? max(w * 0.455, h * 0.605) : scaleAt(w, h);
  if (walking) {
    const name = el("area").value,
      origin = presets[name];
    const nearby =
      name === "kitchen"
        ? max(w * 0.405, h * 0.55)
        : name === "stage"
        ? min(w * 0.46, h * 0.744)
        : name === "lifts"
        ? min(w * 0.489, h * 0.79)
        : name === "lower"
        ? min(w * 0.444, h * 0.55)
        : scale;
    if (origin)
      scale = nearby + (scale - nearby) * clamp((hypot(p.x - origin[3], p.z - origin[4]) - 0.38) / 1.3, 0, 1);
  }
  function project(pt) {
    const v = diff(pt, eye),
      depth = dot(fwd, v),
      factor = walking ? scale / depth : scale;
    return [w / 2 + dot(right, v) * factor, h / 2 - dot(up, v) * factor, depth];
  }
  function ground(x, y, height = 0.37) {
    const u = (x - w / 2) / scale,
      v = ((y - h / 2) / scale + (height - eye[1]) * ce) / se;
    return [eye[0] + ca * u + sa * v, eye[2] - sa * u + ca * v];
  }
  return { eye, right, up, fwd, scale, w, h, project, ground, walking };
}
let clearCount = 0;
function buildSurface() {
  const key = mode === "walk" ? "inside" : "orbit";
  if (key === meshState) return;
  const inside = mode === "walk";
  sceneBuild(!inside);
  if (inside) {
    startItem({ id: -1, name: "Interior ceiling", angle: 0, x: 0, z: 0 });
    prism(16.4, 6.3, 33, 12.85, 2.71, 0.08, "#fcfaf4");
    for (let x = 1.45; x < 32.8; x += 3.05)
      for (let z = 1.14; z < 12.5; z += 2.55) {
        prism(x, z, 1.2, 0.34, 2.679, 0.031, "#ffffff");
      }
  }
  const image = el("dressed");
  if (gpu) {
    gpu.texImage2D(gpu.TEXTURE_2D, 0, gpu.RGB, gpu.RGB, gpu.UNSIGNED_BYTE, image);
  } else {
    raster.width = image.naturalWidth;
    raster.height = image.naturalHeight;
    const ctx = raster.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    sourcePixels = ctx.getImageData(0, 0, raster.width, raster.height).data;
  }
  const clear = scene.filter((f) => f.pane);
  scene = scene.filter((f) => !f.pane).concat(clear);
  clearCount = clear.reduce((k, f) => k + (f.v.length - 2) * 3, 0);
  let count = 0;
  for (const f of scene) count += 3 * (f.v.length - 2);
  const flat = gpu ? new Float32Array(count * 9) : null;
  let i = 0;
  const backingWalls = new Map(data.items.filter((o) => o.type === "wall").map((o) => [o.id, o.x]));
  for (const f of scene) {
    const normal = f.n;
    const intensity =
      f.id === -1
        ? f.col === "#ffffff"
          ? 1
          : 0.92
        : clamp(0.859 + normal[1] * 0.155 - normal[0] * 0.085 - normal[2] * 0.045, 0.62, 1.035);
    const rgb = tone(f.col, intensity);
    const c = [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
    const isFloor = f.col === "#fefefd";
    if (!gpu) {
      f.rgb = c;
      f.isFloor = isFloor;
      continue;
    }
    for (let j = 1; j < f.v.length - 1; j++) {
      for (const vi of [0, j, j + 1]) {
        const pt = f.v[vi];
        const occlusion = f.id > 0 ? 0.8 + 0.2 * clamp(pt[1] / 0.61, 0, 1) : 1;
        flat[i++] = pt[0];
        flat[i++] = pt[1];
        flat[i++] = pt[2];
        flat[i++] = (c[0] * occlusion) / 255;
        flat[i++] = (c[1] * occlusion) / 255;
        flat[i++] = (c[2] * occlusion) / 255;
        flat[i++] = f.p === "Oak wall finish"
          ? -backingWalls.get(f.id)
          : f.pane
          ? f.topGlass
            ? 7
            : 5
          : f.p === "Upholstery" || f.p === "Chair fabric"
          ? 6
          : f.uv
          ? f.n[1] > 0.9
            ? 4
            : 3
          : isFloor
          ? 1
          : f.col === "#f1eee6"
          ? 2
          : 0;
        flat[i++] = f.uv ? f.uv[vi][0] : 0;
        flat[i++] = f.uv ? f.uv[vi][1] : 0;
      }
    }
  }
  if (gpu) {
    gpu.bufferData(gpu.ARRAY_BUFFER, flat, gpu.STATIC_DRAW);
    vertexCount = count;
    scene = [];
  }
  meshState = key;
}
function renderGL(cam) {
  const loc = (name) => gpu.getUniformLocation(program, name);
  gpu.viewport(0, 0, cam.w, cam.h);
  gpu.clear(gpu.DEPTH_BUFFER_BIT | gpu.COLOR_BUFFER_BIT);
  for (const u of ["eye", "right", "up", "fwd"]) gpu.uniform3fv(loc(u), cam[u]);
  gpu.uniform1i(loc("walkMode"), cam.walking ? 1 : 0);
  gpu.uniform1i(loc("reverseLabels"), cam.right[0] < 0 ? 1 : 0);
  gpu.uniform2f(loc("magnification"), (2 * cam.scale) / cam.w, (2 * cam.scale) / cam.h);
  gpu.drawArrays(gpu.TRIANGLES, 0, vertexCount - clearCount);
  if (clearCount) {
    gpu.enable(gpu.BLEND);
    gpu.depthMask(false);
    gpu.blendFuncSeparate(gpu.SRC_ALPHA, gpu.ONE_MINUS_SRC_ALPHA, gpu.ONE, gpu.ONE_MINUS_SRC_ALPHA);
    gpu.drawArrays(gpu.TRIANGLES, vertexCount - clearCount, clearCount);
    gpu.depthMask(true);
    gpu.disable(gpu.BLEND);
  }
}
// The software path keeps both cameras available when hardware acceleration is disabled.
let labelPixels;
function cpuDraw(cam) {
  if (!labelPixels) {
    const signs = document.createElement("canvas");
    signs.width = signs.height = 1024;
    const ctx = signs.getContext("2d");
    ctx.drawImage(el("signs"), 0, 0);
    labelPixels = ctx.getImageData(0, 0, 1024, 1024).data;
  }
  const { w, h, eye, right, up, fwd, scale, walking } = cam;
  const buf = new ImageData(w, h),
    pixels = buf.data,
    zbuf = new Float32Array(w * h);
  zbuf.fill(-Infinity);
  function clip(poly) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length];
      const da = dot(diff(a, eye), fwd),
        db = dot(diff(b, eye), fwd);
      if (da >= 0.021) out.push(a);
      if (da >= 0.021 !== db >= 0.021) out.push(a.map((v, j) => v + ((b[j] - v) * (0.021 - da)) / (db - da)));
    }
    return out;
  }
  function paint(a, b, c, f) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      ex = c[0] - a[0],
      ey = c[1] - a[1],
      det = dx * ey - dy * ex;
    if (abs(det) < 1e-5) return;
    const x0 = max(0, floor(min(a[0], b[0], c[0]))),
      x1 = min(w - 1, ceil(max(a[0], b[0], c[0])));
    const y0 = max(0, floor(min(a[1], b[1], c[1]))),
      y1 = min(h - 1, ceil(max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = ((x + 0.5 - a[0]) * ey - (y + 0.5 - a[1]) * ex) / det,
          v = (dx * (y + 0.5 - a[1]) - dy * (x + 0.5 - a[0])) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const depth = (1 - u - v) * a[2] + u * b[2] + v * c[2],
          index = y * w + x;
        if (zbuf[index] >= depth) continue;
        zbuf[index] = depth;
        const p = index * 4;
        if (f.pane) {
          const d = walking ? 1 / depth : -depth,
            s = walking ? d / scale : 1 / scale;
          const y0 = eye[1] + fwd[1] * d + (h * 0.5 - y) * up[1] * s;
          const z0 = eye[2] + fwd[2] * d + ((x - w * 0.5) * right[2] + (h * 0.5 - y) * up[2]) * s;
          const offset = z0 + y0 * 0.34;
          const x0 = eye[0] + fwd[0] * d + ((x - w * 0.5) * right[0] + (h * 0.5 - y) * up[0]) * s;
          const ribbon = f.topGlass
            ? Math.pow(Math.max(0, Math.cos((x0 * 0.83 + z0 * 0.51) * 27)), 7)
            : Math.exp(-(((offset - 10.18) * 13) ** 2)) + 0.46 * Math.exp(-(((offset - 10.34) * 22) ** 2));
          const a = f.topGlass ? 0.345 + 0.31 * ribbon : 0.235 + 0.27 * ribbon,
            alpha = pixels[p + 3] / 255,
            final = a + alpha * (1 - a);
          const glass = [127 + 118 * ribbon, 201 + 51 * ribbon, 219 + 36 * ribbon];
          for (let i = 0; i < 3; i++)
            pixels[p + i] = (pixels[p + i] * alpha * (1 - a) + glass[i] * a) / final;
          pixels[p + 3] = 255 * final;
          continue;
        }
        if (f.isFloor || f.uv) {
          const d = walking ? 1 / depth : -depth,
            s = walking ? d / scale : 1 / scale;
          const xx = eye[0] + fwd[0] * d + ((x - w * 0.5) * right[0] + (h * 0.5 - y) * up[0]) * s;
          const zz = eye[2] + fwd[2] * d + ((x - w * 0.5) * right[2] + (h * 0.5 - y) * up[2]) * s;
          if (f.uv) {
            const yy = eye[1] + fwd[1] * d + (h * 0.5 - y) * up[1] * s;
            const p0 = f.v[0],
              p1 = f.v[1],
              p3 = f.v[3],
              along =
                ((xx - p0[0]) * (p1[0] - p0[0]) + (zz - p0[2]) * (p1[2] - p0[2])) /
                ((p1[0] - p0[0]) ** 2 + (p1[2] - p0[2]) ** 2);
            const across = p3[1] === p0[1] ? (zz - p0[2]) / (p3[2] - p0[2]) : (yy - p0[1]) / (p3[1] - p0[1]);
            let u = f.uv[0][0] + along * (f.uv[1][0] - f.uv[0][0]),
              v = f.uv[0][1] + across * (f.uv[3][1] - f.uv[0][1]);
            if (f.n[1] > 0.9 && right[0] < 0) {
              u = 1 - u;
              v = (2 * floor(v * 8) + 1) / 8 - v;
            }
            const off = 4 * (clamp(floor(u * 1024), 0, 1023) + 1024 * clamp(floor(v * 1024), 0, 1023));
            for (let k = 0; k < 3; k++) pixels[p + k] = labelPixels[off + k];
            pixels[p + 3] = 255;
            continue;
          }
          const off =
            4 *
            (clamp(floor((xx + 0.065) * 100), 0, raster.width - 1) +
              raster.width * clamp(floor((zz + 0.065) * 100), 0, raster.height - 1));
          for (let k = 0; k < 3; k++) pixels[p + k] = sourcePixels[off + k];
        } else for (let k = 0; k < 3; k++) pixels[p + k] = f.rgb[k];
        pixels[p + 3] = 255;
      }
  }
  for (const f of scene) {
    if (!f.pane && (walking ? dot(f.n, diff(eye, f.v[0])) <= 0 : dot(f.n, fwd) >= 0)) continue;
    const poly = walking ? clip(f.v) : f.v;
    if (poly.length < 3) continue;
    const q = poly.map((pt) => {
      const [x, y, z] = cam.project(pt);
      return [x, y, walking ? 1 / z : -z];
    });
    for (let j = 1; j < q.length - 1; j++) paint(q[0], q[j], q[j + 1], f);
  }
  canvas.getContext("2d").putImageData(buf, 0, 0);
}
