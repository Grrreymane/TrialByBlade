// 武馆庭院：圆形的青石演武台，北面是正堂，两侧兵器架、战鼓、旗幡，墙角一株老梅。
import {
  THREE, toon, part, seeded, paintTexture, wash, speckle, inkRing, inDisc, groundDisc, rockGeometry, instances, xform,
  pine, stoneLantern, mist, falling, banner, css,
} from './scenery_kit.js';

const STONE = 0xb9b2a2;
const STONE_DARK = 0x8f897b;
const WOOD = 0x5a3f2b;
const RED = 0x9c3327;
const TILE = 0x4e5863;
const PLASTER = 0xe7dfca;

function platformTexture(rng, r, R) {
  return paintTexture(2048, R * 2, (ctx, px) => {
    ctx.fillStyle = css(0xbfb8a6);
    ctx.fillRect(-1024, -1024, 2048, 2048);
    wash(ctx, rng, { count: 60, color: 0x8d8676, rMin: px(0.5), rMax: px(2.2), alpha: 0.2, area: inDisc(0, px(R)) });
    wash(ctx, rng, { count: 40, color: 0xdcd5c2, rMin: px(0.4), rMax: px(1.6), alpha: 0.3, area: inDisc(0, px(R)) });
    // 一圈圈的石板
    const step = 1.02;
    ctx.lineCap = 'round';
    for (let i = 1; i * step < R + step; i++) {
      const r0 = i * step + 0.45;
      const r1 = r0 + step;
      ctx.strokeStyle = css(0x4a4439, 0.32);
      ctx.lineWidth = px(0.028);
      ctx.beginPath();
      ctx.arc(0, 0, px(r0), 0, Math.PI * 2);
      ctx.stroke();
      const n = Math.max(6, Math.round((Math.PI * 2 * (r0 + step / 2)) / 1.25));
      const off = rng() * 6;
      for (let k = 0; k < n; k++) {
        const a = off + (k / n) * Math.PI * 2;
        ctx.strokeStyle = css(0x4a4439, 0.2 + rng() * 0.16);
        ctx.lineWidth = px(0.022);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * px(r0), Math.sin(a) * px(r0));
        ctx.lineTo(Math.cos(a) * px(r1), Math.sin(a) * px(r1));
        ctx.stroke();
        // 个别石板颜色深浅不一
        if (rng() < 0.3) {
          ctx.fillStyle = css(rng() < 0.5 ? 0x7f7868 : 0xe3dcc9, 0.12);
          ctx.beginPath();
          ctx.arc(0, 0, px(r1) - 2, a, a + (Math.PI * 2) / n);
          ctx.arc(0, 0, px(r0) + 2, a + (Math.PI * 2) / n, a, true);
          ctx.fill();
        }
      }
    }
    // 正中的团花
    ctx.fillStyle = css(0xa69f8d, 0.55);
    ctx.beginPath();
    ctx.arc(0, 0, px(1.45), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = css(0x3a352d, 0.5);
    ctx.lineWidth = px(0.04);
    for (const rr of [1.45, 1.22, 0.42]) {
      ctx.beginPath();
      ctx.arc(0, 0, px(rr), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(px(0.42), 0);
      ctx.quadraticCurveTo(px(0.85), px(0.34), px(1.2), 0);
      ctx.quadraticCurveTo(px(0.85), px(-0.34), px(0.42), 0);
      ctx.fillStyle = css(0xcfc8b5, 0.5);
      ctx.fill();
      ctx.lineWidth = px(0.03);
      ctx.stroke();
      ctx.restore();
    }
    speckle(ctx, rng, { count: 1500, colors: [0x5d564a, 0x8a8372], sMin: 1, sMax: 3, alpha: 0.25, area: inDisc(0, px(R)) });
    // 场地的边界：一笔朱砂
    inkRing(ctx, rng, px(r), px(0.085), 0xa13a2b, 0.9);
    inkRing(ctx, rng, px(r - 0.2), px(0.02), 0x3a352d, 0.5);
    // 台沿压暗一点
    const g = ctx.createRadialGradient(0, 0, px(r + 0.1), 0, 0, px(R));
    g.addColorStop(0, css(0x4a4439, 0));
    g.addColorStop(1, css(0x4a4439, 0.3));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, px(R), 0, Math.PI * 2);
    ctx.fill();
  });
}

function yardTexture(rng, R, M) {
  return paintTexture(2048, M, (ctx, px) => {
    ctx.fillStyle = css(0xa9a493);
    ctx.fillRect(-1024, -1024, 2048, 2048);
    const any = () => [(rng() - 0.5) * 2048, (rng() - 0.5) * 2048];
    wash(ctx, rng, { count: 120, color: 0x7f7d70, rMin: px(0.8), rMax: px(3.5), alpha: 0.2, area: any });
    wash(ctx, rng, { count: 70, color: 0xc4bfae, rMin: px(0.8), rMax: px(3), alpha: 0.28, area: any });
    wash(ctx, rng, { count: 50, color: 0x7f8f6a, rMin: px(0.6), rMax: px(2.2), alpha: 0.16, area: inDisc(px(R + 3), px(M / 2 - 3)) });
    // 方砖
    ctx.strokeStyle = css(0x3a362e, 0.3);
    ctx.lineWidth = px(0.03);
    const s = 0.92;
    const half = Math.ceil(M / 2 / s);
    for (let i = -half; i <= half; i++) {
      ctx.beginPath();
      ctx.moveTo(px(-M / 2), px(i * s));
      ctx.lineTo(px(M / 2), px(i * s));
      ctx.stroke();
      for (let k = -half; k <= half; k++) {
        const x = (k + (i % 2 ? 0.5 : 0)) * s;
        ctx.globalAlpha = 0.5 + rng() * 0.5;
        ctx.beginPath();
        ctx.moveTo(px(x), px(i * s));
        ctx.lineTo(px(x), px((i + 1) * s));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    speckle(ctx, rng, { count: 2600, colors: [0x5d564a, 0x8a8372, 0x6f7d59], sMin: 1, sMax: 3.5, alpha: 0.22, area: any });
    // 台基脚下的一圈阴影
    const g = ctx.createRadialGradient(0, 0, px(R), 0, 0, px(R + 1.5));
    g.addColorStop(0, css(0x3a352d, 0.5));
    g.addColorStop(1, css(0x3a352d, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, px(R + 1.5), 0, Math.PI * 2);
    ctx.fill();
  });
}

/** 一段卷棚式的屋顶：沿 X 方向长 len，进深 depth，屋脊高 rise。原点在屋檐高度的正中。 */
function roof(len, depth, rise, color = TILE) {
  const g = new THREE.Group();
  const half = depth / 2;
  // 屋面的剖面：屋脊陡，到檐口放平并微微翘起
  const prof = (u) => rise * (1 - u) ** 1.7 + 0.16 * Math.max(0, u - 0.8) / 0.2;
  const shape = new THREE.Shape();
  const N = 10;
  for (let i = -N; i <= N; i++) {
    const u = Math.abs(i) / N;
    const z = (i / N) * half;
    if (i === -N) shape.moveTo(z, prof(u));
    else shape.lineTo(z, prof(u));
  }
  for (let i = N; i >= -N; i--) {
    const u = Math.abs(i) / N;
    shape.lineTo((i / N) * (half - 0.1), prof(u) - 0.2 - 0.25 * (1 - u));
  }
  shape.closePath();
  const slab = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
  slab.translate(0, 0, -len / 2);
  slab.rotateY(Math.PI / 2);
  g.add(part(slab, color, { outline: 1.8 }));
  // 瓦垄：顺着屋面往下的一条条
  const ribs = [];
  const rib = new THREE.BoxGeometry(0.1, 0.07, 1);
  const n = Math.floor(len / 0.5);
  for (const side of [-1, 1]) {
    for (let s = 0; s < 4; s++) {
      const u0 = s / 4;
      const u1 = (s + 1) / 4;
      const z0 = u0 * half;
      const z1 = u1 * half;
      const y0 = prof(u0);
      const y1 = prof(u1);
      const segLen = Math.hypot(z1 - z0, y1 - y0);
      const ang = Math.atan2(y1 - y0, z1 - z0);
      for (let k = 0; k <= n; k++) {
        const x = -len / 2 + 0.25 + (k * (len - 0.5)) / n;
        ribs.push(xform(x, (y0 + y1) / 2 + 0.03, side * (z0 + z1) / 2, 0, 1, 1, segLen, side * -ang, 0));
      }
    }
  }
  g.add(instances(rib, 0x3f4852, ribs, { outline: 0, cast: false }));
  // 正脊和两头的吻
  const ridge = part(new THREE.BoxGeometry(len + 0.3, 0.28, 0.3), 0x3a424b, { outline: 1.6 });
  ridge.position.y = rise + 0.1;
  g.add(ridge);
  for (const s of [-1, 1]) {
    const horn = part(new THREE.ConeGeometry(0.2, 0.7, 5), 0x3a424b, { outline: 1.5 });
    horn.position.set(s * (len / 2 + 0.05), rise + 0.42, 0);
    horn.rotation.z = s * -0.5;
    g.add(horn);
    // 四角的翘檐
    for (const zs of [-1, 1]) {
      const tip = part(new THREE.ConeGeometry(0.16, 0.9, 5), 0x3a424b, { outline: 1.4 });
      tip.position.set(s * (len / 2 + 0.2), 0.3, zs * (half - 0.05));
      tip.rotation.set(zs * 0.9, 0, s * -0.9);
      g.add(tip);
    }
  }
  // 檐口的一道浅边
  for (const zs of [-1, 1]) {
    const eave = part(new THREE.BoxGeometry(len, 0.1, 0.12), 0x8f8a7c, { outline: 0, cast: false });
    eave.position.set(0, 0.1, zs * (half - 0.02));
    g.add(eave);
  }
  return g;
}

function hall(rng) {
  const g = new THREE.Group();
  const W = 15;
  const D = 5.2;
  // 台基和台阶
  const base = part(new THREE.BoxGeometry(W + 1.6, 0.7, D + 1.6), STONE, { outline: 1.6, receive: true });
  base.position.y = 0.35;
  g.add(base);
  for (let i = 0; i < 3; i++) {
    const st = part(new THREE.BoxGeometry(4.4, 0.24, 0.42), 0xc4bdab, { outline: 1.2, receive: true });
    st.position.set(0, 0.58 - i * 0.23, D / 2 + 0.95 + i * 0.4);
    g.add(st);
  }
  // 后墙和格子门
  const wall = part(new THREE.BoxGeometry(W - 0.6, 3.3, 0.3), PLASTER, { outline: 1.4 });
  wall.position.set(0, 0.7 + 1.65, -0.4);
  g.add(wall);
  const doorTex = paintTexture(256, 1, (ctx) => {
    ctx.fillStyle = css(0x6b4630);
    ctx.fillRect(-128, -128, 256, 256);
    ctx.strokeStyle = css(0x2c1f16, 0.9);
    ctx.lineWidth = 7;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(i * 36, -128); ctx.lineTo(i * 36, 40); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-128, i * 28 - 44); ctx.lineTo(128, i * 28 - 44); ctx.stroke();
    }
    ctx.fillStyle = css(0xe9dcb8, 0.5);
    ctx.fillRect(-128, -128, 256, 168);
    ctx.fillStyle = css(0x4a3020);
    ctx.fillRect(-128, 44, 256, 84);
  });
  const doorMat = toon(0xffffff, { map: doorTex });
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.7, 0.12), doorMat);
    d.position.set(i * 1.95, 0.7 + 1.4, -0.2);
    g.add(d);
  }
  // 正门敞着，里面是暗的
  const dark = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 0.1), new THREE.MeshBasicMaterial({ color: 0x2a2320 }));
  dark.position.set(0, 0.7 + 1.4, -0.22);
  g.add(dark);
  // 朱红的柱子
  const cols = [];
  for (let i = 0; i < 8; i++) cols.push(xform(-W / 2 + 0.5 + (i * (W - 1)) / 7, 0.7, D / 2 - 0.45));
  g.add(instances(new THREE.CylinderGeometry(0.2, 0.22, 3.3, 10).translate(0, 1.65, 0), RED, cols, { outline: 1.6 }));
  g.add(instances(new THREE.CylinderGeometry(0.3, 0.34, 0.2, 8).translate(0, 0.1, 0), STONE_DARK, cols, { outline: 1.2 }));
  // 额枋和匾
  const beam = part(new THREE.BoxGeometry(W, 0.42, 0.3), 0x2f4d54, { outline: 1.4 });
  beam.position.set(0, 0.7 + 3.45, D / 2 - 0.45);
  g.add(beam);
  const plaqueTex = paintTexture(256, 1, (ctx) => {
    ctx.fillStyle = css(0x1f1a17);
    ctx.fillRect(-128, -128, 256, 256);
    ctx.strokeStyle = css(0xb07c1e);
    ctx.lineWidth = 10;
    ctx.strokeRect(-118, -56, 236, 112);
    ctx.fillStyle = css(0xd9a938);
    ctx.font = '84px "LjTitle", "KaiTi", "STKaiti", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('演武', 0, 6);
  });
  plaqueTex.repeat.set(1, 0.5);
  plaqueTex.offset.set(0, 0.25);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.12), toon(0xffffff, { map: plaqueTex }));
  plaque.position.set(0, 0.7 + 3.1, D / 2 - 0.2);
  plaque.rotation.x = 0.35;
  g.add(plaque);
  const r = roof(W + 2.6, D + 3.4, 2.5);
  r.position.y = 0.7 + 3.6;
  g.add(r);
  // 檐下两盏灯笼
  for (const s of [-1, 1]) {
    const lamp = part(new THREE.SphereGeometry(0.3, 10, 8), 0xc8442f, { outline: 1.4 });
    lamp.scale.set(1, 1.2, 1);
    lamp.position.set(s * 2.4, 0.7 + 2.85, D / 2 + 0.75);
    g.add(lamp);
    const cap = part(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 8), 0xb07c1e, { outline: 0 });
    cap.position.set(s * 2.4, 0.7 + 3.2, D / 2 + 0.75);
    g.add(cap);
  }
  return g;
}

function weaponRack() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const post = part(new THREE.BoxGeometry(0.1, 1.5, 0.1).translate(0, 0.75, 0), WOOD, { outline: 1.3 });
    post.position.x = s * 0.95;
    g.add(post);
    const foot = part(new THREE.BoxGeometry(0.14, 0.1, 0.7).translate(0, 0.05, 0), WOOD, { outline: 1.2 });
    foot.position.x = s * 0.95;
    g.add(foot);
  }
  for (const y of [0.55, 1.4]) {
    const bar = part(new THREE.BoxGeometry(2.1, 0.08, 0.1), WOOD, { outline: 1.2 });
    bar.position.y = y;
    g.add(bar);
  }
  const kinds = [0xdfe5e6, 0xb5382c, 0xdfe5e6, 0x6b4a2f, 0xdfe5e6];
  kinds.forEach((c, i) => {
    const x = -0.72 + i * 0.36;
    const len = 1.9 + (i % 2) * 0.35;
    const shaft = part(new THREE.CylinderGeometry(0.022, 0.024, len, 6).translate(0, len / 2, 0), 0x6b4a2f, { outline: 1.1 });
    shaft.position.set(x, 0.05, 0.12);
    shaft.rotation.x = -0.12;
    g.add(shaft);
    const head = i % 2 ? new THREE.ConeGeometry(0.06, 0.3, 4) : new THREE.BoxGeometry(0.02, 0.5, 0.12);
    const hm = part(head, c === 0x6b4a2f ? 0xdfe5e6 : 0xdfe5e6, { outline: 1.1 });
    hm.position.set(x, len + (i % 2 ? 0.18 : 0.26), 0.12 - Math.sin(0.12) * len);
    hm.rotation.x = -0.12;
    g.add(hm);
    if (i % 2) {
      const tassel = part(new THREE.ConeGeometry(0.07, 0.16, 7), 0xb5382c, { outline: 1 });
      tassel.position.set(x, len - 0.02, 0.12 - Math.sin(0.12) * (len - 0.1));
      tassel.rotation.x = Math.PI;
      g.add(tassel);
    }
  });
  return g;
}

function drum() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    for (const z of [-1, 1]) {
      const leg = part(new THREE.CylinderGeometry(0.05, 0.06, 1.2, 6).translate(0, 0.6, 0), WOOD, { outline: 1.2 });
      leg.position.set(s * 0.42, 0, z * 0.3);
      leg.rotation.z = s * -0.18;
      g.add(leg);
    }
  }
  const body = part(new THREE.CylinderGeometry(0.62, 0.62, 0.7, 16).rotateX(Math.PI / 2), 0xa3382a, { outline: 1.7 });
  body.scale.set(1, 1, 1);
  body.position.y = 1.35;
  g.add(body);
  const bulge = part(new THREE.SphereGeometry(0.68, 16, 10).scale(1, 1, 0.52), 0xa3382a, { outline: 0 });
  bulge.position.y = 1.35;
  g.add(bulge);
  for (const z of [-1, 1]) {
    const skin = part(new THREE.CylinderGeometry(0.6, 0.6, 0.04, 16).rotateX(Math.PI / 2), 0xe6d7b0, { outline: 1.2 });
    skin.position.set(0, 1.35, z * 0.36);
    g.add(skin);
  }
  return g;
}

/** 老梅：黑瘦的枝，点点红花。 */
function plum(rng, h = 3.4) {
  const g = new THREE.Group();
  const branches = [];
  const blossoms = [];
  const grow = (from, dir, len, thick, depth) => {
    const to = from.clone().addScaledVector(dir, len);
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    branches.push(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(thick, len, thick)));
    if (depth <= 0) {
      for (let i = 0; i < 5; i++) blossoms.push(xform(to.x + (rng() - 0.5) * 0.5, to.y + (rng() - 0.5) * 0.4, to.z + (rng() - 0.5) * 0.5, 0, 0.07 + rng() * 0.06));
      return;
    }
    const n = depth > 2 ? 2 : 2 + (rng() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const d = dir.clone().add(new THREE.Vector3((rng() - 0.5) * 1.5, rng() * 0.5 - 0.1, (rng() - 0.5) * 1.5)).normalize();
      grow(to, d, len * (0.62 + rng() * 0.2), thick * 0.62, depth - 1);
    }
    if (depth < 3) for (let i = 0; i < 3; i++) blossoms.push(xform(mid.x + (rng() - 0.5) * 0.3, mid.y + (rng() - 0.5) * 0.3, mid.z + (rng() - 0.5) * 0.3, 0, 0.06 + rng() * 0.05));
  };
  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.25, 1, 0.1).normalize(), h * 0.36, 0.17, 4);
  g.add(instances(new THREE.CylinderGeometry(0.7, 1, 1, 6), 0x2b2420, branches, { outline: 1.3 }));
  g.add(instances(new THREE.IcosahedronGeometry(1, 0), 0xc9485a, blossoms, { outline: 0, cast: false }));
  return g;
}

export function buildCourt(radius, seed = 11) {
  const rng = seeded(seed);
  const group = new THREE.Group();
  const r = radius;
  const R = r + 0.55;
  const H = 0.55;

  // 院子的地面（比演武台低一截）
  const G = R + 16;
  const f = R / 7;
  group.add(groundDisc(G, yardTexture(rng, R, G * 2), G * 2, -H));

  // 演武台：鼓形的台身、压边的石沿、铺石的台面
  const drumGeo = new THREE.CylinderGeometry(R, R + 0.08, H - 0.12, 64, 1, true).translate(0, -(H - 0.12) / 2 - 0.12, 0);
  group.add(part(drumGeo, STONE_DARK, { outline: 1.6, receive: true }));
  const lip = new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.13, 64, 1, true).translate(0, -0.065, 0);
  group.add(part(lip, 0xcbc4b2, { outline: 1.6 }));
  const top = groundDisc(R + 0.1, platformTexture(rng, r, R + 0.1), (R + 0.1) * 2, 0);
  group.add(top);
  // 台身上一圈回纹似的凹槽
  const notches = [];
  const nNotch = Math.round(40 * f);
  for (let i = 0; i < nNotch; i++) {
    const a = (i / nNotch) * Math.PI * 2;
    notches.push(xform(Math.cos(a) * (R + 0.06), -0.33, Math.sin(a) * (R + 0.06), -a + Math.PI / 2, 1));
  }
  group.add(instances(new THREE.BoxGeometry(0.5, 0.2, 0.05), 0x7b7568, notches, { outline: 0, cast: false }));

  // 四面的踏步（南面的正对镜头）
  for (const a of [Math.PI / 2, 0, Math.PI, -Math.PI / 2]) {
    for (let i = 0; i < 3; i++) {
      const st = part(new THREE.BoxGeometry(2.6 - i * 0.0, 0.2, 0.4), 0xc4bdab, { outline: 1.3, receive: true });
      const d = R + 0.22 + i * 0.36;
      st.position.set(Math.cos(a) * d, -0.1 - (i + 1) * 0.15, Math.sin(a) * d);
      st.rotation.y = -a + Math.PI / 2;
      group.add(st);
    }
  }

  // 北半圈的石栏：望柱和横栏
  const posts = [];
  const rails = [];
  const n = Math.round(13 * f) | 1;
  const gap = 1.5 / R;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.1 + (0.8 * i) / (n - 1));
    if (Math.abs(a - Math.PI / 2) < gap) continue; // 正北留个口子
    const x = Math.cos(a) * (R - 0.12);
    const z = -Math.sin(a) * (R - 0.12);
    posts.push(xform(x, 0, z, 0));
    if (i < n - 1) {
      const a2 = Math.PI * (0.1 + (0.8 * (i + 1)) / (n - 1));
      if (Math.abs(a2 - Math.PI / 2) < gap) continue;
      const x2 = Math.cos(a2) * (R - 0.12);
      const z2 = -Math.sin(a2) * (R - 0.12);
      const len = Math.hypot(x2 - x, z2 - z);
      rails.push(xform((x + x2) / 2, 0.52, (z + z2) / 2, Math.atan2(-(z2 - z), x2 - x), len, 1, 1));
      rails.push(xform((x + x2) / 2, 0.24, (z + z2) / 2, Math.atan2(-(z2 - z), x2 - x), len, 1, 1));
    }
  }
  group.add(instances(new THREE.CylinderGeometry(0.1, 0.11, 0.8, 6).translate(0, 0.4, 0), 0xcbc4b2, posts, { outline: 1.3 }));
  group.add(instances(new THREE.SphereGeometry(0.13, 8, 6).translate(0, 0.86, 0), 0xcbc4b2, posts, { outline: 1.3 }));
  group.add(instances(new THREE.BoxGeometry(1, 0.09, 0.09), 0xb9b2a2, rails, { outline: 1.1 }));

  // 正堂
  const h = hall(rng);
  h.position.set(0, -H, -(R + 5.6));
  group.add(h);

  // 两侧的院墙：白墙黛瓦
  for (const s of [-1, 1]) {
    const wall = part(new THREE.BoxGeometry(9, 2.3, 0.4), PLASTER, { outline: 1.4 });
    wall.position.set(s * (R + 6.6), -H + 1.15, -(R + 6.0));
    group.add(wall);
    const cap = part(new THREE.BoxGeometry(9.3, 0.3, 0.9), TILE, { outline: 1.4 });
    cap.position.set(s * (R + 6.6), -H + 2.4, -(R + 6.0));
    group.add(cap);
  }

  // 兵器架（西）、战鼓（东）
  const rack = weaponRack();
  rack.position.set(-(R + 3.0), -H, -3.4);
  rack.rotation.y = Math.PI / 2 - 0.25;
  group.add(rack);
  const rack2 = weaponRack();
  rack2.position.set(-(R + 3.6), -H, 0.2);
  rack2.rotation.y = Math.PI / 2 + 0.1;
  group.add(rack2);
  const dr = drum();
  dr.position.set(R + 3.2, -H, -2.6);
  dr.rotation.y = -Math.PI / 2 + 0.35;
  group.add(dr);

  // 旗幡
  const flags = [[-(R + 1.9), -(R + 2.4), 0x9c3327, '武'], [R + 1.9, -(R + 2.4), 0x2f4d75, '艺']];
  for (const [x, z, c, t] of flags) {
    const b = banner(c, 4.6, t);
    b.position.set(x, -H, z);
    group.add(b);
  }

  // 石灯笼（靠南的两盏放在两侧，不挡场地）
  for (const [x, z] of [[-(R + 1.7), R * 0.55], [R + 1.7, R * 0.55], [-(R + 1.2), -(R * 0.75)], [R + 1.2, -(R * 0.75)]]) {
    const l = stoneLantern(1.15);
    l.position.set(x, -H, z);
    group.add(l);
  }

  // 老梅和松
  const pl = plum(rng, 3.8);
  pl.position.set(-(R + 4.6), -H, -(R + 1.2));
  group.add(pl);
  const pn = pine(rng, 5.2, 0.5);
  pn.position.set(R + 5.2, -H, -(R + 1.6));
  group.add(pn);

  // 墙根的几块石头
  const rocks = [];
  for (let i = 0; i < 14; i++) {
    const s = rng() < 0.5 ? -1 : 1;
    rocks.push(xform(s * (R + 2 + rng() * 6), -H, -(R + 2.5 + rng() * 3) + (rng() < 0.3 ? R + 6 : 0), rng() * 6, 0.25 + rng() * 0.5));
  }
  group.add(instances(rockGeometry(rng), 0x8d8a80, rocks, { outline: 1.4 }));

  const fog = mist([[-9, 0.2, -11, 12, 6], [8, 0.3, -12, 14, 6], [-13, 0.1, 3, 9, 8], [13, 0.1, 4, 9, 8], [0, 0.1, 12, 18, 6]].map(([x, y, z, w, d]) => [x * f, y, z * f, w * f, d * f]), 0xf3ecd9, 0.42);
  group.add(fog.group);
  const petals = falling(rng, { count: 46, colors: [0xd97b86, 0xe8a7a9, 0xf0d9cf], size: 0.09, long: 1.2, fall: 0.55, drift: [0.5, 0.25], top: 6, radius: R + 5 });
  group.add(petals.mesh);

  return {
    group,
    platform: R,
    fade: [R + 6, R + 12],
    fadeNorth: 3.5,
    mood: { sky: 0xfff3dc, ground: 0x8f8573, ambient: 1.2, sun: 0xffecc8, sunPower: 2.2, sunFrom: [-8, 13, 7] },
    update(dt, t) {
      fog.update(t);
      petals.update(dt, t);
    },
  };
}
