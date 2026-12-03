// 古渡口：水上一座圆形的木台，北岸有渡亭、垂柳和镖车，东侧泊着乌篷船。
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  THREE, toon, part, seeded, paintTexture, wash, speckle, inkRing, inDisc, groundDisc, rockGeometry, instances, xform,
  mist, falling, ringPoints, banner, css, FADE, TIME, PAPER,
} from './scenery_kit.js';
import { FADE_CENTER } from './toon.js';

const WOOD = 0x8a6a45;
const WOOD_DARK = 0x4f3a28;

function deckTexture(rng, r, R) {
  return paintTexture(2048, R * 2, (ctx, px) => {
    ctx.fillStyle = css(0xb39468);
    ctx.fillRect(-1024, -1024, 2048, 2048);
    // 一条条木板，长短错开
    const w = 0.3;
    for (let i = -Math.ceil(R / w); i <= Math.ceil(R / w); i++) {
      const y = i * w;
      let x = -R - rng() * 2;
      while (x < R) {
        const len = 2.2 + rng() * 2.6;
        const tone = [0xb39468, 0xa88a5f, 0xbd9f73, 0x9c7f57, 0xc2a67c][Math.floor(rng() * 5)];
        ctx.fillStyle = css(tone);
        ctx.fillRect(px(x), px(y), px(len), px(w));
        // 木纹
        ctx.strokeStyle = css(0x5d4630, 0.16);
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 4; k++) {
          const yy = px(y + 0.04 + rng() * (w - 0.08));
          ctx.beginPath();
          ctx.moveTo(px(x), yy);
          ctx.bezierCurveTo(px(x + len * 0.3), yy + (rng() - 0.5) * 5, px(x + len * 0.7), yy + (rng() - 0.5) * 5, px(x + len), yy);
          ctx.stroke();
        }
        // 板头的缝和钉
        ctx.fillStyle = css(0x3a2b1e, 0.6);
        ctx.fillRect(px(x + len) - 1.5, px(y), 3, px(w));
        ctx.fillStyle = css(0x2c2018, 0.55);
        for (const dx of [0.08, len - 0.08]) {
          ctx.beginPath();
          ctx.arc(px(x + dx), px(y + w / 2), 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        x += len;
      }
      ctx.fillStyle = css(0x3a2b1e, 0.55);
      ctx.fillRect(-1024, px(y) - 1.2, 2048, 2.4);
    }
    wash(ctx, rng, { count: 70, color: 0x6b5238, rMin: px(0.4), rMax: px(1.8), alpha: 0.18, area: inDisc(0, px(R)) });
    wash(ctx, rng, { count: 50, color: 0xd9c49c, rMin: px(0.4), rMax: px(1.5), alpha: 0.22, area: inDisc(0, px(R)) });
    // 水渍
    wash(ctx, rng, { count: 26, color: 0x4f5d58, rMin: px(0.3), rMax: px(1.0), alpha: 0.14, area: inDisc(px(r * 0.5), px(R)) });
    speckle(ctx, rng, { count: 900, colors: [0x4a3828, 0x6b5238], sMin: 1, sMax: 2.6, alpha: 0.25, area: inDisc(0, px(R)) });
    // 场地的边界：刷了一道白灰，底下压一笔墨
    inkRing(ctx, rng, px(r + 0.02), px(0.11), 0x3a2b1e, 0.4);
    inkRing(ctx, rng, px(r), px(0.085), 0xf1e9d6, 0.92);
    const g = ctx.createRadialGradient(0, 0, px(r + 0.1), 0, 0, px(R));
    g.addColorStop(0, css(0x3a2b1e, 0));
    g.addColorStop(1, css(0x3a2b1e, 0.32));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, px(R), 0, Math.PI * 2);
    ctx.fill();
  });
}

function bankTexture(rng) {
  return paintTexture(1024, 60, (ctx, px) => {
    ctx.fillStyle = css(0xb7ab82);
    ctx.fillRect(-512, -512, 1024, 1024);
    const any = () => [(rng() - 0.5) * 1024, (rng() - 0.5) * 1024];
    wash(ctx, rng, { count: 200, color: 0x7f9463, rMin: px(1), rMax: px(4), alpha: 0.3, area: any });
    wash(ctx, rng, { count: 120, color: 0x9a8c63, rMin: px(1), rMax: px(3), alpha: 0.25, area: any });
    wash(ctx, rng, { count: 80, color: 0xd3c69f, rMin: px(1), rMax: px(3), alpha: 0.3, area: any });
    speckle(ctx, rng, { count: 2200, colors: [0x5d6a43, 0x7a6f48, 0x8f8a45], sMin: 1, sMax: 3, alpha: 0.3, area: any });
  });
}

/** 水面：缓缓流动的波纹，台子底下暗一些，远处晕进纸里。 */
function water(R) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uWmTime: TIME, uWmFade: FADE, uWmCenter: FADE_CENTER, uWmPaper: { value: new THREE.Color(PAPER) },
      uDeep: { value: new THREE.Color(0x6f9797) }, uShallow: { value: new THREE.Color(0xa9c7c0) }, uFoam: { value: new THREE.Color(0xf2f1e2) },
      uR: { value: R },
    },
    vertexShader: `
      varying vec3 vWmWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWmWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uWmTime; uniform vec2 uWmFade; uniform vec2 uWmCenter; uniform vec3 uWmPaper;
      uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform float uR;
      varying vec3 vWmWorld;
      float wmHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wmNoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wmHash(i), wmHash(i + vec2(1.0, 0.0)), f.x), mix(wmHash(i + vec2(0.0, 1.0)), wmHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 p = vWmWorld.xz;
        float n = wmNoise(p * 0.3 + vec2(uWmTime * 0.05, uWmTime * 0.02));
        float n2 = wmNoise(p * vec2(0.5, 1.6) - vec2(uWmTime * 0.11, 0.0));
        float bands = sin(p.y * 2.3 + n * 6.0 + n2 * 2.0 + uWmTime * 0.55);
        float ripple = smoothstep(0.78, 0.97, bands) * smoothstep(0.3, 0.62, n2);
        float tone = floor((n * 0.7 + n2 * 0.3) * 4.0) / 4.0;
        vec3 col = mix(uDeep, uShallow, tone * 0.85 + 0.1);
        col = mix(col, uFoam, ripple * 0.6);
        float d = length(p);
        // 木台的影子和台脚边的一圈水纹
        col *= mix(0.62, 1.0, smoothstep(uR - 0.4, uR + 2.4, d));
        float ring = smoothstep(0.75, 1.0, sin((d - uR) * 5.0 - uWmTime * 1.2)) * smoothstep(uR + 2.2, uR + 0.2, d) * step(uR, d);
        col = mix(col, uFoam, ring * 0.35);
        float n3 = wmNoise(vWmWorld.xz * 0.55) * 1.7 + wmNoise(vWmWorld.xz * 1.9) * 0.6;
        float fade = smoothstep(uWmFade.x, uWmFade.y, length(vWmWorld.xz - uWmCenter) + n3 - 1.0);
        col = mix(col, uWmPaper, fade);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.95;
  return m;
}

/** 乌篷船。 */
function boat(len = 4.6) {
  const g = new THREE.Group();
  const hull = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  hull.scale(len / 2, 0.55, 0.72);
  g.add(part(hull, WOOD_DARK, { outline: 1.7 }));
  const deckShape = new THREE.CircleGeometry(1, 14);
  deckShape.rotateX(-Math.PI / 2);
  deckShape.scale(len / 2 - 0.08, 1, 0.64);
  const deck = part(deckShape, 0x9c7f57, { outline: 0, cast: false });
  deck.position.y = -0.02;
  g.add(deck);
  // 竹篷
  const awning = new THREE.CylinderGeometry(0.62, 0.62, len * 0.42, 10, 1, true, -Math.PI / 2, Math.PI);
  awning.rotateZ(Math.PI / 2);
  const aw = part(awning, 0x3f3a33, { outline: 1.6, side: THREE.DoubleSide });
  aw.position.set(-len * 0.06, 0.0, 0);
  g.add(aw);
  for (const s of [-1, 0, 1]) {
    const hoop = part(new THREE.TorusGeometry(0.63, 0.025, 5, 10, Math.PI), 0x8f7a4a, { outline: 0, cast: false });
    hoop.rotation.y = Math.PI / 2;
    hoop.position.set(-len * 0.06 + s * len * 0.2, 0, 0);
    g.add(hoop);
  }
  const pole = part(new THREE.CylinderGeometry(0.025, 0.03, 4.2, 5), 0x8f7a4a, { outline: 1.1 });
  pole.position.set(len * 0.3, 0.9, 0.2);
  pole.rotation.z = 1.1;
  g.add(pole);
  return g;
}

/** 渡亭：四根柱子，茅草顶。 */
function pavilion() {
  const g = new THREE.Group();
  const posts = [];
  for (const [x, z] of [[-1.5, -1.3], [1.5, -1.3], [-1.5, 1.3], [1.5, 1.3]]) posts.push(xform(x, 0, z));
  g.add(instances(new THREE.CylinderGeometry(0.12, 0.13, 2.7, 8).translate(0, 1.35, 0), 0x6b4630, posts, { outline: 1.5 }));
  const roof = part(new THREE.ConeGeometry(3.3, 1.7, 4).rotateY(Math.PI / 4), 0xb59a5a, { outline: 1.8 });
  roof.position.y = 3.5;
  roof.scale.set(1, 1, 0.88);
  g.add(roof);
  const thatch = part(new THREE.ConeGeometry(3.45, 0.5, 4).rotateY(Math.PI / 4), 0x9a8048, { outline: 1.5 });
  thatch.position.y = 2.9;
  thatch.scale.set(1, 1, 0.88);
  g.add(thatch);
  const floor = part(new THREE.BoxGeometry(3.8, 0.2, 3.4), 0x9c7f57, { outline: 1.4, receive: true });
  floor.position.y = 0.1;
  g.add(floor);
  // 条凳和小桌
  const bench = part(new THREE.BoxGeometry(2.4, 0.1, 0.36), 0x6b4630, { outline: 1.2 });
  bench.position.set(0, 0.62, -1.0);
  g.add(bench);
  const table = part(new THREE.BoxGeometry(0.8, 0.08, 0.8), 0x6b4630, { outline: 1.2 });
  table.position.set(0.2, 0.85, 0.1);
  g.add(table);
  const pot = part(new THREE.SphereGeometry(0.14, 8, 6), 0x7a3b2a, { outline: 1.1 });
  pot.position.set(0.2, 1.0, 0.1);
  g.add(pot);
  return g;
}

/** 垂柳：粗干，一把垂下来随风摆的枝条。 */
function willow(rng, h = 5.2) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.2, h * 0.35, 0.1), new THREE.Vector3(-0.1, h * 0.7, 0.3), new THREE.Vector3(0.3, h, 0.5)]);
  g.add(part(new THREE.TubeGeometry(curve, 12, 0.2, 7), 0x4a3a2c, { outline: 1.7 }));
  const crown = part(new THREE.SphereGeometry(1.5, 10, 7), 0x7f9a5c, { outline: 1.6, sway: 0.0015 });
  crown.scale.set(1.2, 0.6, 1.2);
  crown.position.set(0.3, h + 0.2, 0.5);
  g.add(crown);
  // 垂枝：一条条细长的三角带，下端摆得大
  const strands = [];
  const strand = new THREE.PlaneGeometry(0.09, 1, 1, 6).translate(0, -0.5, 0);
  for (let i = 0; i < 70; i++) {
    const a = rng() * Math.PI * 2;
    const d = 0.5 + rng() * 1.45;
    const len = 2.2 + rng() * 2.2;
    strands.push(xform(0.3 + Math.cos(a) * d * 1.2, h + 0.35 - d * 0.18, 0.5 + Math.sin(a) * d * 1.2, rng() * 6, 1, len, 1));
  }
  const mat = toon(0x8eab63, { side: THREE.DoubleSide });
  const leafMat = mat.clone();
  leafMat.gradientMap = mat.gradientMap;
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWmTime = TIME;
    shader.uniforms.uWmFade = FADE;
    shader.uniforms.uWmCenter = FADE_CENTER;
    shader.uniforms.uWmPaper = { value: new THREE.Color(PAPER) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWmTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 b = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float k = transformed.y * transformed.y;
          transformed.x += sin(uWmTime * 1.3 + b.x * 2.1 + b.z) * 0.22 * k;
          transformed.z += cos(uWmTime * 1.0 + b.z * 1.7) * 0.18 * k;
        }`);
  };
  leafMat.customProgramCacheKey = () => 'lj-willow';
  const mesh = new THREE.InstancedMesh(strand, leafMat, strands.length);
  strands.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  g.add(mesh);
  return g;
}

/** 镖车：两轮的板车，上面摞着箱子，插一面镖旗。 */
function cart() {
  const g = new THREE.Group();
  const bed = part(new THREE.BoxGeometry(2.2, 0.14, 1.2), WOOD, { outline: 1.5 });
  bed.position.y = 0.7;
  g.add(bed);
  for (const s of [-1, 1]) {
    const wheel = part(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 14).rotateX(Math.PI / 2), WOOD_DARK, { outline: 1.5 });
    wheel.position.set(-0.2, 0.55, s * 0.7);
    g.add(wheel);
    const hub = part(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8).rotateX(Math.PI / 2), 0x8f7a4a, { outline: 1.1 });
    hub.position.set(-0.2, 0.55, s * 0.72);
    g.add(hub);
    const shaft = part(new THREE.BoxGeometry(1.8, 0.08, 0.08), WOOD, { outline: 1.2 });
    shaft.position.set(1.9, 0.56, s * 0.45);
    shaft.rotation.z = -0.16;
    g.add(shaft);
  }
  const boxes = [[-0.5, 1.02, 0, 0.9, 0.5, 0.9, 0x7a5a3a], [0.45, 0.98, 0.05, 0.8, 0.42, 0.8, 0x8a6a45], [-0.1, 1.48, 0, 0.7, 0.4, 0.7, 0x6b4630]];
  for (const [x, y, z, w, h, d, c] of boxes) {
    const b = part(new THREE.BoxGeometry(w, h, d), c, { outline: 1.4 });
    b.position.set(x, y, z);
    b.rotation.y = (x * 7) % 0.3;
    g.add(b);
    const strap = part(new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.1), 0x2c2018, { outline: 0, cast: false });
    strap.position.copy(b.position);
    strap.rotation.y = b.rotation.y;
    g.add(strap);
  }
  return g;
}

export function buildBridge(radius, seed = 37) {
  const rng = seeded(seed);
  const group = new THREE.Group();
  const r = radius;
  const R = r + 0.55;

  group.add(water(R));

  // 木台：台面、厚厚的台沿、底下的木桩
  group.add(groundDisc(R, deckTexture(rng, r, R), R * 2, 0));
  const rim = new THREE.CylinderGeometry(R + 0.04, R + 0.04, 0.3, 64, 1, true).translate(0, -0.15, 0);
  group.add(part(rim, WOOD_DARK, { outline: 1.7 }));
  const piles = [];
  const mooring = [];
  const stubs = [];
  const f = R / 7.5;
  const nP = Math.round(22 * f);
  for (let i = 0; i < nP; i++) {
    const a = (i / nP) * Math.PI * 2 + 0.07;
    const x = Math.cos(a) * (R - 0.25);
    const z = -Math.sin(a) * (R - 0.25);
    piles.push(xform(Math.cos(a) * (R - 0.5), -1.0, -Math.sin(a) * (R - 0.5), 0, 1));
    const north = Math.sin(a) > 0.18;
    if (north && Math.abs(a - Math.PI / 2) > 0.24) mooring.push([x, z]);
    else if (!north) stubs.push(xform(x, 0, z, rng() * 6, 1, 0.8 + rng() * 0.5, 1));
  }
  group.add(instances(new THREE.CylinderGeometry(0.16, 0.18, 1.6, 7), WOOD_DARK, piles, { outline: 1.4 }));
  group.add(instances(new THREE.CylinderGeometry(0.11, 0.13, 0.95, 7).translate(0, 0.47, 0), 0x6b5238, mooring.map(([x, z]) => xform(x, 0, z)), { outline: 1.5 }));
  group.add(instances(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 7).translate(0, 0.97, 0), 0x3a2b1e, mooring.map(([x, z]) => xform(x, 0, z)), { outline: 0 }));
  group.add(instances(new THREE.CylinderGeometry(0.1, 0.12, 0.3, 7).translate(0, 0.15, 0), 0x6b5238, stubs, { outline: 1.4 }));
  // 北半圈的缆绳
  const ropes = [];
  for (let i = 0; i < mooring.length - 1; i++) {
    const [x0, z0] = mooring[i];
    const [x1, z1] = mooring[i + 1];
    if (Math.hypot(x1 - x0, z1 - z0) > 3) continue;
    const mid = new THREE.Vector3((x0 + x1) / 2, 0.52, (z0 + z1) / 2);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x0, 0.82, z0), mid, new THREE.Vector3(x1, 0.82, z1));
    ropes.push(new THREE.TubeGeometry(curve, 8, 0.03, 5));
  }
  if (ropes.length) group.add(part(mergeGeometries(ropes), 0xc9b88a, { outline: 1.1 }));

  // 北岸
  const bank = groundDisc(30, bankTexture(rng), 60, -0.45);
  bank.position.z = -(R + 5.2 + 30);
  group.add(bank);
  const shore = [];
  for (let i = 0; i < 46; i++) {
    const x = -22 + i * 0.98 + (rng() - 0.5) * 0.5;
    const dz = 30 - Math.sqrt(Math.max(0, 900 - x * x));
    shore.push(xform(x, -0.75, -(R + 5.2) - dz + (rng() - 0.5) * 0.3, rng() * 6, 0.45 + rng() * 0.5));
  }
  group.add(instances(rockGeometry(rng, 1, 0.8, 1), 0x8d8f86, shore, { outline: 1.4 }));

  // 栈桥：从木台正北通到岸上
  const walk = part(new THREE.BoxGeometry(1.9, 0.16, 5.6), 0xa88a5f, { outline: 1.5, receive: true });
  walk.position.set(0, -0.1, -(R + 2.6));
  group.add(walk);
  const slats = [];
  for (let i = 0; i < 16; i++) slats.push(xform(0, -0.01, -(R + 0.1 + i * 0.34), 0, 1));
  group.add(instances(new THREE.BoxGeometry(1.86, 0.02, 0.03), 0x4f3a28, slats, { outline: 0, cast: false }));
  const wp = [];
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) wp.push(xform(s * 0.95, -0.9, -(R + 0.7 + i * 1.5)));
  group.add(instances(new THREE.CylinderGeometry(0.1, 0.11, 2.1, 6).translate(0, 0.75, 0), 0x6b5238, wp, { outline: 1.4 }));
  for (const s of [-1, 1]) {
    const rail = part(new THREE.BoxGeometry(0.07, 0.07, 4.9), 0x6b5238, { outline: 1.2 });
    rail.position.set(s * 0.95, 0.72, -(R + 2.95));
    group.add(rail);
  }

  // 渡亭、柳、镖车、渡口的幡
  const pv = pavilion();
  pv.position.set(-5.2, -0.45, -(R + 8.6));
  pv.rotation.y = 0.2;
  group.add(pv);
  const w1 = willow(rng, 5.6);
  w1.position.set(5.6, -0.45, -(R + 7.4));
  group.add(w1);
  const w2 = willow(rng, 4.6);
  w2.position.set(-11.5, -0.45, -(R + 7.0));
  group.add(w2);
  const ct = cart();
  ct.position.set(2.2, -0.45, -(R + 8.2));
  ct.rotation.y = -0.5;
  group.add(ct);
  const flag = banner(0x2f4d75, 4.2, '渡');
  flag.position.set(-1.9, -0.45, -(R + 6.1));
  group.add(flag);
  const flag2 = banner(0x9c3327, 3.4, '镖');
  flag2.position.set(3.3, -0.45, -(R + 7.5));
  group.add(flag2);
  // 岸上的箱笼和酒坛
  const jars = [];
  for (let i = 0; i < 7; i++) jars.push(xform(-8.6 + (rng() - 0.5) * 1.6, -0.45, -(R + 6.6 + rng() * 1.2), 0, 0.8 + rng() * 0.4));
  group.add(instances(new THREE.SphereGeometry(0.28, 9, 7).scale(1, 1.2, 1).translate(0, 0.32, 0), 0x6f3a2a, jars, { outline: 1.4 }));

  // 船：一条靠在木台东侧，一条在西边远处
  const b1 = boat(4.8);
  b1.position.set(R + 1.5, -0.62, -1.6);
  b1.rotation.y = Math.PI / 2 - 0.25;
  group.add(b1);
  const b2 = boat(4.2);
  b2.position.set(-(R + 6.5), -0.62, -(R - 2));
  b2.rotation.y = 0.5;
  group.add(b2);
  const line = part(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(R - 0.3, 0.5, -2.6), new THREE.Vector3(R + 0.4, -0.5, -2.2), new THREE.Vector3(R + 1.0, -0.3, -2.4)), 8, 0.025, 5), 0xc9b88a, { outline: 1 });
  group.add(line);

  // 芦苇和荷叶
  const reedSpots = ringPoints(rng, 150, R + 3.2, R + 6.4, { arc: [0.5, Math.PI - 0.5], minGap: 0.14 })
    .concat(ringPoints(rng, 60, R + 4.5, R + 9, { arc: [Math.PI + 0.25, Math.PI + 0.75], minGap: 0.14 }))
    .concat(ringPoints(rng, 60, R + 4.5, R + 9, { arc: [-0.75, -0.25], minGap: 0.14 }));
  const reeds = reedSpots.map(([x, z]) => xform(x, -0.95, z, rng() * 6, 0.8 + rng() * 0.7, 0.8 + rng() * 0.9, 1, (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.2));
  group.add(instances(new THREE.ConeGeometry(0.03, 1.7, 4).translate(0, 0.85, 0), 0x8d9a5a, reeds, { outline: 0, sway: 0.06, cast: false }));
  const heads = reedSpots.filter((_, i) => i % 3 === 0).map(([x, z]) => xform(x, -0.95, z, rng() * 6, 1, 0.9 + rng() * 0.7, 1));
  group.add(instances(new THREE.CapsuleGeometry(0.045, 0.22, 2, 5).translate(0, 1.6, 0), 0xb89b6a, heads, { outline: 0, sway: 0.06, cast: false }));
  const padSpots = ringPoints(rng, 60, R + 1.4, R + 7.5, { arc: [Math.PI + 0.15, Math.PI * 2 - 0.15], minGap: 0.5, avoid: [[R + 1.5, -1.6, 3.2]] })
    .concat(ringPoints(rng, 30, R + 1.6, R + 5, { arc: [Math.PI * 0.62, Math.PI * 0.95], minGap: 0.5 }));
  const pads = padSpots.map(([x, z]) => xform(x, -0.93, z, rng() * 6, 0.28 + rng() * 0.3));
  group.add(instances(new THREE.CircleGeometry(1, 9, 0.3, Math.PI * 1.85).rotateX(-Math.PI / 2), 0x6f9a6a, pads, { outline: 0, cast: false }));
  const buds = padSpots.filter((_, i) => i % 5 === 0).map(([x, z]) => xform(x + 0.2, -0.93, z + 0.1, 0, 0.8 + rng() * 0.5));
  group.add(instances(new THREE.ConeGeometry(0.1, 0.3, 6).translate(0, 0.3, 0), 0xe6a3a6, buds, { outline: 1, cast: false }));

  const fog = mist([[-11, -0.4, -4, 14, 7], [11, -0.4, -9, 14, 7], [-13, -0.5, 5, 12, 8], [13, -0.5, 6, 12, 8], [0, -0.5, 12, 22, 7]].map(([x, y, z, w, d]) => [x * f, y, z * f, w * f, d * f]).concat([[0, 0.2, -(R + 11), 26, 7]]), 0xf5f3e6, 0.6);
  group.add(fog.group);
  const leaves = falling(rng, { count: 30, colors: [0xa9b866, 0xc9c27a], size: 0.045, long: 4, fall: 0.45, drift: [0.6, 0.15], top: 6, radius: R + 5 });
  group.add(leaves.mesh);

  const boats = [b1, b2];
  return {
    group,
    platform: R,
    fade: [R + 6.5, R + 13],
    fadeNorth: 4,
    mood: { sky: 0xeef5ee, ground: 0x7a8a86, ambient: 1.25, sun: 0xfff0d6, sunPower: 2.0, sunFrom: [-7, 13, 8] },
    update(dt, t) {
      fog.update(t);
      leaves.update(dt, t);
      boats.forEach((b, i) => {
        b.position.y = -0.62 + Math.sin(t * 0.9 + i * 2) * 0.03;
        b.rotation.z = Math.sin(t * 0.7 + i) * 0.025;
      });
    },
  };
}
