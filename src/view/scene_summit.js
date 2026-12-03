// 群山之巅：云海上的一座石台，刻着试剑二字，四周是危岩、老松、残剑和石碑，远处群峰淡入纸中。
import {
  THREE, toon, part, seeded, paintTexture, wash, speckle, inkRing, inDisc, groundDisc, rockGeometry, instances, xform,
  pine, mist, falling, softTexture, css,
} from './scenery_kit.js';

const ROCK = 0x9a9c9c;
const ROCK_DARK = 0x6f7378;

function topTexture(rng, r, R) {
  return paintTexture(2048, R * 2, (ctx, px) => {
    ctx.fillStyle = css(0xb1b2ad);
    ctx.fillRect(-1024, -1024, 2048, 2048);
    wash(ctx, rng, { count: 90, color: 0x7d8185, rMin: px(0.5), rMax: px(2.4), alpha: 0.24, area: inDisc(0, px(R)) });
    wash(ctx, rng, { count: 60, color: 0xd6d6cf, rMin: px(0.4), rMax: px(1.8), alpha: 0.32, area: inDisc(0, px(R)) });
    // 地衣
    wash(ctx, rng, { count: 30, color: 0x8f9a6a, rMin: px(0.2), rMax: px(0.8), alpha: 0.22, area: inDisc(px(r * 0.6), px(R)) });
    wash(ctx, rng, { count: 16, color: 0xb98a4e, rMin: px(0.15), rMax: px(0.5), alpha: 0.2, area: inDisc(px(r * 0.5), px(R)) });
    // 石头的裂纹
    ctx.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      let [x, y] = inDisc(0, px(R))(rng);
      let a = rng() * Math.PI * 2;
      ctx.strokeStyle = css(0x3c3f42, 0.28 + rng() * 0.25);
      ctx.lineWidth = px(0.012 + rng() * 0.02);
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = 5 + Math.floor(rng() * 9);
      for (let k = 0; k < steps; k++) {
        a += (rng() - 0.5) * 1.1;
        x += Math.cos(a) * px(0.25 + rng() * 0.4);
        y += Math.sin(a) * px(0.25 + rng() * 0.4);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // 刻在台心的字和一圈刻度
    ctx.strokeStyle = css(0x3c3f42, 0.4);
    ctx.lineWidth = px(0.035);
    for (const rr of [2.3, 2.05]) {
      ctx.beginPath();
      ctx.arc(0, 0, px(rr), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * px(2.05), Math.sin(a) * px(2.05));
      ctx.lineTo(Math.cos(a) * px(k % 3 ? 2.18 : 2.3), Math.sin(a) * px(k % 3 ? 2.18 : 2.3));
      ctx.stroke();
    }
    ctx.fillStyle = css(0x3c3f42, 0.34);
    ctx.font = `${px(1.5)}px "LjTitle", "KaiTi", "STKaiti", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('试', px(-0.82), px(0.05));
    ctx.fillText('剑', px(0.82), px(0.05));
    speckle(ctx, rng, { count: 1800, colors: [0x4f5357, 0x8a8d8d], sMin: 1, sMax: 3, alpha: 0.25, area: inDisc(0, px(R)) });
    // 背阴处的残雪
    wash(ctx, rng, { count: 44, color: 0xf7f8f6, rMin: px(0.25), rMax: px(0.9), alpha: 0.75, area: inDisc(px(r + 0.25), px(R)) });
    // 场地的边界：凿出来的一圈槽，填了朱砂
    inkRing(ctx, rng, px(r + 0.015), px(0.1), 0x2f3236, 0.5);
    inkRing(ctx, rng, px(r), px(0.07), 0xa7382b, 0.92);
  });
}

/** 一柄插在石缝里的残剑。 */
function oldSword(rng) {
  const g = new THREE.Group();
  const len = 0.7 + rng() * 0.4;
  g.add(part(new THREE.BoxGeometry(0.07, len, 0.014).translate(0, len / 2, 0), 0x9aa3a8, { outline: 1.2 }));
  g.add(part(new THREE.BoxGeometry(0.24, 0.04, 0.04).translate(0, len, 0), 0x6b5a3a, { outline: 1.1 }));
  g.add(part(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 6).translate(0, len + 0.12, 0), 0x3a2a22, { outline: 1.1 }));
  if (rng() < 0.6) {
    const rag = part(new THREE.PlaneGeometry(0.34, 0.07, 4, 1).translate(0.19, len + 0.2, 0), toon(0xa7382b, { side: THREE.DoubleSide, sway: -0.3 }), { outline: 0, cast: false });
    g.add(rag);
  }
  g.rotation.set((rng() - 0.5) * 0.5, rng() * 6, (rng() - 0.5) * 0.5);
  return g;
}

/** 石碑。 */
function stele() {
  const g = new THREE.Group();
  g.add(part(new THREE.BoxGeometry(1.5, 0.4, 0.9).translate(0, 0.2, 0), ROCK_DARK, { outline: 1.6 }));
  const tex = paintTexture(256, 1, (ctx) => {
    ctx.fillStyle = css(0x8c9093);
    ctx.fillRect(-128, -128, 256, 256);
    ctx.fillStyle = css(0xa7382b, 0.85);
    ctx.font = '74px "LjTitle", "KaiTi", "STKaiti", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ['无', '名', '流'].forEach((ch, i) => ctx.fillText(ch, 0, -78 + i * 78));
  });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.5, 0.26), [toon(0x8c9093), toon(0x8c9093), toon(0x8c9093), toon(0x8c9093), toon(0xffffff, { map: tex }), toon(0x8c9093)]);
  slab.position.y = 1.6;
  slab.castShadow = true;
  g.add(slab);
  const line = part(new THREE.BoxGeometry(1.0, 2.5, 0.26), 0x8c9093, { outline: 1.7 });
  line.material = new THREE.MeshBasicMaterial({ visible: false });
  line.position.y = 1.6;
  g.add(line);
  const cap = part(new THREE.BoxGeometry(1.2, 0.22, 0.4).translate(0, 2.95, 0), ROCK_DARK, { outline: 1.5 });
  g.add(cap);
  return g;
}

/** 远山：一座座尖峰，越远越淡。 */
function peak(rng, h, w, color) {
  const geo = new THREE.ConeGeometry(w, h, 7, 5);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = 1 + (rng() - 0.5) * 0.5;
    p.setXYZ(i, p.getX(i) * k + (rng() - 0.5) * w * 0.12, y + (y < h / 2 - 0.01 ? (rng() - 0.5) * h * 0.08 : 0), p.getZ(i) * k);
  }
  geo.translate(0, h / 2, 0);
  geo.computeVertexNormals();
  return part(geo, color, { outline: 1.5, cast: false });
}

export function buildSummit(radius, seed = 53) {
  const rng = seeded(seed);
  const group = new THREE.Group();
  const r = radius;
  const R = r + 0.7;

  // 石台：台面和往下收进云里的山体
  group.add(groundDisc(R, topTexture(rng, r, R), R * 2, 0));
  const body = new THREE.CylinderGeometry(R + 0.05, R + 2.6, 7, 40, 6, true);
  const bp = body.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i);
    if (y < 3.4) {
      const k = 1 + (rng() - 0.5) * 0.12;
      bp.setX(i, bp.getX(i) * k);
      bp.setZ(i, bp.getZ(i) * k);
    }
  }
  body.translate(0, -3.5, 0);
  body.computeVertexNormals();
  group.add(part(body, ROCK_DARK, { outline: 1.8 }));

  // 台沿的危岩：南面矮，北面高
  const crags = [];
  const lows = [];
  const f = R / 6.7;
  const n = Math.round(40 * f);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.1;
    const north = Math.sin(a);
    const d = R + 0.25 + rng() * 0.5;
    const x = Math.cos(a) * d;
    const z = -Math.sin(a) * d;
    if (north > 0.25 && rng() < 0.75) {
      const h = 0.6 + rng() * 1.6 * north;
      crags.push(xform(x, -0.5, z, rng() * 6, 0.6 + rng() * 0.5, h, 0.6 + rng() * 0.4, (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.3));
    } else {
      lows.push(xform(x, -0.75, z, rng() * 6, 0.6 + rng() * 0.5, 0.5 + rng() * 0.3, 0.6 + rng() * 0.4));
    }
  }
  group.add(instances(rockGeometry(rng, 1, 1.3, 1), ROCK, crags, { outline: 1.7, receive: true }));
  group.add(instances(rockGeometry(rng, 1, 1, 1), 0x8a8d8f, lows, { outline: 1.6 }));
  // 更外一层的岩峰，从云里冒出来
  const outer = [];
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const d = R + 3 + rng() * 5;
    const north = Math.sin(a) > -0.2;
    outer.push(xform(Math.cos(a) * d, -3.2, -Math.sin(a) * d, rng() * 6, 0.9 + rng() * 0.8, (north ? 2.4 : 1.2) + rng() * 1.6, 0.9 + rng() * 0.6, (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.2));
  }
  group.add(instances(rockGeometry(rng, 1, 1.5, 1), 0x7f8388, outer, { outline: 1.7 }));
  // 岩顶的积雪
  const snow = crags.filter((_, i) => i % 2 === 0).map((m) => {
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    m.decompose(p, q, s);
    return xform(p.x, p.y + s.y * 1.25, p.z, 0, s.x * 0.62, 0.14, s.z * 0.62);
  });
  group.add(instances(new THREE.SphereGeometry(1, 8, 5), 0xf4f6f4, snow, { outline: 0, cast: false }));

  // 老松：探出崖外
  const pines = [[-(R + 0.3), -(R * 0.62), 4.8, 0.9], [R + 0.5, -(R * 0.3), 4.0, 1.0], [R * 0.45, -(R + 0.9), 5.4, 0.6]];
  for (const [x, z, h, lean] of pines) {
    const t = pine(rng, h, lean, { leaf: 0x3f6150, bark: 0x4a3a30, layers: 5 });
    t.position.set(x, -0.4, z);
    group.add(t);
  }

  // 石碑、残剑
  const st = stele();
  st.position.set(-(R * 0.36), -0.1, -(R + 0.55));
  st.rotation.y = 0.2;
  group.add(st);
  const swordSpots = [[-(R - 0.1), -(R * 0.18)], [-(R * 0.86), -(R * 0.52)], [R * 0.72, -(R * 0.7)], [R - 0.05, -(R * 0.05)], [R * 0.12, -(R - 0.1)], [-(R * 0.62), -(R * 0.8)], [R * 0.9, -(R * 0.42)]];
  for (const [x, z] of swordSpots) {
    const s = oldSword(rng);
    s.position.set(x, -0.02, z);
    s.scale.setScalar(1.25);
    group.add(s);
  }

  // 远山
  const farTones = [0x8d98a3, 0xa3adb5, 0xb9c0c5, 0xcbd0d1];
  const peaks = [[-9, -17, 9, 4.2, 0], [5, -19, 12, 5, 0], [15, -15, 8, 3.8, 1], [-17, -13, 7, 3.6, 1], [-3, -25, 14, 6.5, 2], [11, -26, 13, 6, 2], [-13, -24, 12, 5.5, 2], [21, -22, 11, 5, 3], [-23, -20, 10, 5, 3], [0, -32, 16, 8, 3]];
  for (const [x, z, h, w, tone] of peaks) {
    const pk = peak(rng, h, w, farTones[tone]);
    pk.position.set(x * f, -5.5, z * f);
    pk.scale.setScalar(Math.sqrt(f));
    group.add(pk);
  }

  // 云海：一层层铺在台子下面
  const cloudMat = new THREE.MeshBasicMaterial({ map: softTexture(), color: 0xfbfaf4, transparent: true, opacity: 0.92, depthWrite: false });
  const clouds = [];
  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < 70; i++) {
    const a = rng() * Math.PI * 2;
    const d = R + 0.5 + rng() * 22;
    const m = new THREE.Mesh(cloudGeo, cloudMat);
    m.rotation.x = -Math.PI / 2;
    const y = -3.2 + rng() * 2.0 - Math.max(0, 6 - d) * 0.0;
    m.position.set(Math.cos(a) * d, y, -Math.sin(a) * d);
    const w = 6 + rng() * 9;
    m.scale.set(w, w * (0.5 + rng() * 0.3), 1);
    m.renderOrder = 3;
    group.add(m);
    clouds.push({ m, x: m.position.x, speed: 0.15 + rng() * 0.25, phase: rng() * 6 });
  }
  // 把山脚盖住的一大片云
  const sea = new THREE.Mesh(new THREE.CircleGeometry(90, 40), new THREE.MeshBasicMaterial({ color: 0xf6f4ec }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -4.6;
  group.add(sea);

  const wisps = mist([[-(R + 2), 0.3, -2, 9, 5], [R + 2, 0.4, -4, 9, 5], [0, 0.2, R + 3, 16, 5], [0, 0.6, -(R + 3), 14, 5]], 0xffffff, 0.5);
  group.add(wisps.group);
  const flakes = falling(rng, { count: 80, colors: [0xffffff, 0xf2f4f6], size: 0.05, long: 1, fall: 0.7, drift: [1.5, 0.4], top: 7, radius: R + 6, opacity: 0.9 });
  group.add(flakes.mesh);

  return {
    group,
    platform: R,
    fade: [R + 15, R + 27],
    fadeNorth: 9,
    mood: { sky: 0xf1f5fb, ground: 0x808a98, ambient: 1.2, sun: 0xfff4de, sunPower: 2.3, sunFrom: [-8, 11, 6] },
    update(dt, t) {
      wisps.update(t);
      flakes.update(dt, t);
      for (const c of clouds) c.m.position.x = c.x + Math.sin(t * 0.03 * c.speed * 6 + c.phase) * 2.5;
    },
  };
}
