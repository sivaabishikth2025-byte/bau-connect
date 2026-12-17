import {
  BoxGeometry, CanvasTexture, Color, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, WebGLRenderer,
} from "three";

function sheet(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d");
}

function footprint(ctx, part, color, extra = 0) {
  const { x, z, w, d, angle } = part;
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.fillRect(-w / 2 - extra, -d / 2 - extra, w + extra * 2, d + extra * 2);
  ctx.restore();
}

// Bake the many small tile meshes and contact shadows once. The locator
// uses exactly the same transform and wall openings as the walking camera.
function plan(data, mini) {
  const { left, north, width, depth } = data.bounds;
  const ctx = sheet(mini ? 660 : 2048, Math.round((mini ? 660 : 2048) * depth / width));
  ctx.scale(ctx.canvas.width / width, ctx.canvas.height / depth);
  ctx.translate(-left, -north);
  for (const slab of data.slabs) footprint(ctx, slab, mini ? "#eef3f8" : "#d5d1c8");
  if (mini) {
    for (const o of data.solid) footprint(ctx, o, o.furniture ? "#bccad8" : "#344b68", o.wall ? 0.05 : 0);
  } else {
    if (!data.tiles.length) {
      // The first two exports have a plain slab instead of individual tiles.
      ctx.lineWidth = 0.014;
      ctx.strokeStyle = "#bcbab340";
      for (let x = left; x < left + width; x += 0.75) {
        for (let z = north; z < 0; z += 0.75) ctx.strokeRect(x, z, 0.75, 0.75);
      }
    }
    for (const tile of data.tiles) footprint(ctx, tile, "#" + tile.color.toString(16).padStart(6, "0"));
    for (const o of data.solid) {
      if (o.furniture && (o.w < 0.12 || o.d < 0.12)) continue;
      ctx.shadowBlur = o.wall ? 24 : 14;
      ctx.shadowColor = "#1b202d88";
      footprint(ctx, o, o.wall ? "#39404a" : "#2d25303a");
    }
  }
  return ctx.canvas;
}

export function locator(canvas, data) {
  const map = plan(data, true);
  canvas.width = map.width;
  canvas.height = map.height;
  const ctx = canvas.getContext("2d");
  const { left, north, width, depth } = data.bounds;
  return ({ x, z, yaw }) => {
    ctx.clearRect(0, 0, map.width, map.height);
    ctx.drawImage(map, 0, 0);
    ctx.save();
    ctx.translate((x - left) * map.width / width, (z - north) * map.height / depth);
    ctx.rotate(yaw);
    ctx.fillStyle = "#04796f44";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 81, -2.32, -0.82);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#007869";
    ctx.strokeStyle = "white";
    ctx.lineWidth = 8;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(0, -29);
    ctx.lineTo(19, 17);
    ctx.lineTo(0, 11);
    ctx.lineTo(-19, 17);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  };
}

function texture(canvas) {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function addPlaque(scene, door) {
  const ctx = sheet(768, 160);
  ctx.fillStyle = "#152e52";
  ctx.fillRect(0, 0, 768, 160);
  ctx.fillStyle = "#d4a659";
  ctx.fillRect(0, 148, 768, 12);
  ctx.fillStyle = "white";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 76px system-ui, sans-serif";
  ctx.fillText(door.title, 384, 71, 706);
  const material = new MeshBasicMaterial({ map: texture(ctx.canvas) });
  const geo = new PlaneGeometry(Math.min(1.34, door.w + 0.05), 0.236);
  const sign = new Mesh(geo, material);
  const gap = door.side * (door.d / 2 + 0.018);
  sign.rotation.y = -door.angle + (door.side < 0 ? Math.PI : 0);
  sign.position.set(door.x - Math.sin(door.angle) * gap, 2.414, door.z + Math.cos(door.angle) * gap);
  scene.add(sign);
}

// A single instanced pass for solid geometry, with ceiling light pools,
// soft edge darkening and a recessed grid above the original cutaway.
const vertexShader = `
  varying vec3 p, n, paint;
  void main() {
    vec4 world = instanceMatrix * vec4(position, 1.);
    p = world.xyz;
    n = normalize(mat3(instanceMatrix) * normal);
    paint = instanceColor;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
const fragmentShader = `
  varying vec3 p, n, paint;
  float hash(vec2 uv) { return fract(sin(dot(uv, vec2(17.832,92.441))) * 43758.54); }
  void main() {
    vec2 cell = mod(p.xz + vec2(.4, .7), vec2(3., 2.4)) - vec2(1.5, 1.2);
    float pool = exp(-dot(cell, cell)*.84);
    float height = clamp(p.y / 2.7, 0., 1.);
    vec3 c = paint;
    if (p.y > 2.693 && n.y < -.9) {
      vec2 seams = .3 - abs(mod(cell + .3, .6) - .3);
      vec2 pixel = max(vec2(.004), fwidth(p.xz));
      vec2 line = (1. - smoothstep(vec2(0.), pixel + .008, seams)) * min(vec2(1.), .014 / pixel);
      float rim = max(abs(cell.x) - .55, abs(cell.y) - .255);
      c = mix(vec3(.78,.79,.79),vec3(.51,.52,.53),max(line.x,line.y)) * (.87 + .19 * pool);
      if(rim < .024) c = mix(vec3(1.),vec3(.45,.48,.5), smoothstep(-.006,.01,rim));
    } else {
      float light = .74 + .25*n.y - .055*n.x + .048*n.z;
      light += (.13 + .21 * height)*pool + .07*height;
      light -= .16 * exp(-max(0., p.y)*5.5) + .17 * smoothstep(2.49, 2.7, p.y);
      c *= vec3(1.036,1.014,.985)*light;
      c += .012*height + .009*(hash(floor(vec2(p.x+p.z,p.y+p.z)*520.))-.5);
    }
    gl_FragColor = vec4(c,1.);
    #include <colorspace_fragment>
  }`;

export function renderRoom(canvas, data) {
  const scene = new Scene();
  scene.background = new Color(0xebf2fa);
  const camera = new PerspectiveCamera(72, 1, 0.035, 46);
  const { left, north, width, depth } = data.bounds;
  const floor = new Mesh(new PlaneGeometry(width, depth), new MeshBasicMaterial({ map: texture(plan(data, false)) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(left + width / 2, 0, north + depth / 2);
  scene.add(floor);
  const cube = new BoxGeometry();
  const material = new ShaderMaterial({ vertexShader, fragmentShader });
  const batches = new Map();
  const ceiling = { x: 16, y: 2.75, z: -8, angle: 0, w: 40, d: 22, h: 0.1, color: 0xf7f5f2 };
  for (const o of [...data.parts, ceiling]) {
    const shape = o.mesh?.geometry ?? cube;
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape).push(o);
  }
  for (const [shape, objects] of batches) {
    const batch = new InstancedMesh(shape, material, objects.length);
    objects.forEach((o, i) => {
      const matrix = o.mesh?.matrixWorld ?? new Matrix4().makeRotationY(-o.angle)
        .scale({ x: o.w, y: o.h, z: o.d }).setPosition(o.x, o.y, o.z);
      batch.setMatrixAt(i, matrix);
      batch.setColorAt(i, new Color(o.color));
    });
    scene.add(batch);
  }
  for (const door of data.signs) addPlaque(scene, door);
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(1750000 / (w * h)));
    renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
    camera.aspect = w / h;
    camera.fov = Math.min(99, Math.max(64, 82 / Math.sqrt(camera.aspect)));
    camera.updateProjectionMatrix();
  }
  return {
    resize,
    draw(walker) {
      camera.position.set(walker.x, 1.49, walker.z);
      camera.rotation.set(walker.pitch, -walker.yaw, 0, "YXZ");
      renderer.render(scene, camera);
    },
    dispose() {
      const resources = new Set();
      for (const item of scene.children) {
        if (item.isInstancedMesh) item.dispose();
        resources.add(item.material.map);
        resources.add(item.material);
        resources.add(item.geometry);
      }
      for (const resource of resources) resource?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
