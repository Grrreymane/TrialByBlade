// 竹林空地：踩实的土场，一圈半埋的石头，三面是密竹，光从竹梢漏下来。
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  THREE, toon, part, seeded, paintTexture, wash, speckle, inkRing, inDisc, groundDisc, rockGeometry, instances, xform,
  stoneLantern, mist, falling, ringPoints, clearHeight, softTexture, css,
} from './scenery_kit.js';

function groundTexture(rng, r, M) {
  const G = M / 2;
  return paintTexture(2048, M, (ctx, px) => {
    ctx.fillStyle = css(0xa9a878);
    ctx.fillRect(-1024, -1024, 2048, 2048);
    const any = () => [(rng() - 0.5) * 2048, (rng() - 0.5) * 2048];
    // 外面是苔和草
    wash(ctx, rng, { count: 260, color: 0x6f8a55, rMin: px(0.8), rMax: px(3.2), alpha: 0.32, area: inDisc(px(r + 0.5), px(G)) });
    wash(ctx, rng, { count: 160, color: 0x8fa468, rMin: px(0.6), rMax: px(2.4), alpha: 0.3, area: inDisc(px(r), px(G)) });
    wash(ctx, rng, { count: 90, color: 0x4f6a48, rMin: px(0.8), rMax: px(2.8), alpha: 0.26, area: inDisc(px(r + 2), px(G)) });
    // 场子里是踩实的黄土
    const g = ctx.createRadialGradient(0, 0, px(r * 0.3), 0, 0, px(r + 1.4));
    g.addColorStop(0, css(0xd3c49b, 1));
    g.addColorStop(0.8, css(0xc9b98f, 0.96));
    g.addColorStop(1, css(0xc9b98f, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, px(r + 1.4), 0, Math.PI * 2);
    ctx.fill();
    // 从南边进来的小路
    for (let i = 0; i < 46; i++) {
      const t = i / 45;
      const y = px(r - 0.5 + t * 16);
      const x = px(Math.sin(t * 4) * 1.4);
      const w = px(1.5 + rng() * 0.6);
      const gg = ctx.createRadialGradient(x, y, 0, x, y, w);
      gg.addColorStop(0, css(0xcbbb92, 0.7));
      gg.addColorStop(1, css(0xcbbb92, 0));
      ctx.fillStyle = gg;
      ctx.fillRect(x - w, y - w, w * 2, w * 2);
    }
    wash(ctx, rng, { count: 60, color: 0x9c8c63, rMin: px(0.4), rMax: px(1.6), alpha: 0.22, area: inDisc(0, px(r)) });
    wash(ctx, rng, { count: 40, color: 0xe2d5ae, rMin: px(0.4), rMax: px(1.4), alpha: 0.3, area: inDisc(0, px(r)) });
    // 脚印似的浅痕
    speckle(ctx, rng, { count: 240, colors: [0x8a7b55], sMin: px(0.03), sMax: px(0.07), alpha: 0.16, area: inDisc(0, px(r)), long: 2.2 });
    // 落叶
    speckle(ctx, rng, { count: 1700, colors: [0xb9b866, 0xcdb85c, 0x8f8a45, 0x6f8448], sMin: px(0.018), sMax: px(0.034), alpha: 0.85, area: inDisc(0, px(G)), long: 4.2 });
    speckle(ctx, rng, { count: 2400, colors: [0x5d6a43, 0x7a6f48], sMin: 1, sMax: 3, alpha: 0.3, area: any });
    // 场地的边界：一笔浓墨
    inkRing(ctx, rng, px(r), px(0.075), 0x2b2a24, 0.82);
  });
}

/** 一根竹子（高 1 个单位，实际高度靠缩放）加上它的枝叶，返回 [竿, 叶]。 */
function bambooGeometry(rng, height) {
  const segs = 9;
  const parts = [];
  const rad = 0.062;
  for (let i = 0; i < segs; i++) {
    const y0 = (i / segs) * height;
    const y1 = ((i + 1) / segs) * height;
    const k0 = 1 - (i / segs) * 0.55;
    const k1 = 1 - ((i + 1) / segs) * 0.55;
    const seg = new THREE.CylinderGeometry(rad * k1, rad * k0, y1 - y0, 6, 1, true);
    seg.translate(0, (y0 + y1) / 2, 0);
    parts.push(seg);
    const node = new THREE.CylinderGeometry(rad * k0 * 1.22, rad * k0 * 1.22, 0.035, 6, 1, false);
    node.translate(0, y0, 0);
    parts.push(node);
  }
  const stalk = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  // 枝叶：上半截四面伸出去的小枝，每枝一把下垂的竹叶
  const pos = [];
  const nor = [];
  const tri = (a, b, c) => {
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    for (const v of [a, b, c]) {
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, Math.abs(n.y) * 0.5 + 0.5, n.z);
    }
  };
  const sprays = 11;
  for (let s = 0; s < sprays; s++) {
    const y = height * (0.42 + 0.58 * (s / (sprays - 1)));
    const az = rng() * Math.PI * 2;
    const reach = (0.5 + rng() * 0.7) * (1.25 - s / sprays);
    const tip = new THREE.Vector3(Math.cos(az) * reach, y + 0.15 + rng() * 0.3, Math.sin(az) * reach);
    const base = new THREE.Vector3(0, y, 0);
    // 小枝：细长的三角
    const side = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az)).multiplyScalar(0.012);
    tri(base.clone().add(side), base.clone().sub(side), tip);
    const leaves = 6;
    for (let l = 0; l < leaves; l++) {
      const u = 0.35 + (l / leaves) * 0.65;
      const root = base.clone().lerp(tip, u);
      const a2 = az + (rng() - 0.5) * 2.4;
      const len = 0.42 + rng() * 0.3;
      const dir = new THREE.Vector3(Math.cos(a2) * 0.75, -0.55 - rng() * 0.3, Math.sin(a2) * 0.75).normalize();
      const end = root.clone().addScaledVector(dir, len);
      const mid = root.clone().addScaledVector(dir, len * 0.45);
      const w = new THREE.Vector3(-dir.z, 0.15, dir.x).normalize().multiplyScalar(0.05);
      tri(root, mid.clone().add(w), end);
      tri(root, end, mid.clone().sub(w));
    }
  }
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaf.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return [stalk, leaf];
}

/** 木人桩。 */
function dummy() {
  const g = new THREE.Group();
  const wood = 0x7a5a3a;
  g.add(part(new THREE.CylinderGeometry(0.16, 0.18, 1.7, 10).translate(0, 0.85, 0), wood, { outline: 1.6 }));
  g.add(part(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 10).translate(0, 1.72, 0), 0x5a3f2b, { outline: 1.3 }));
  for (const [y, a] of [[1.35, 0.5], [1.35, -0.5], [1.0, 0]]) {
    const arm = part(new THREE.CylinderGeometry(0.035, 0.045, 0.6, 6).rotateZ(Math.PI / 2).translate(0.42, 0, 0), wood, { outline: 1.2 });
    arm.position.y = y;
    arm.rotation.y = a;
    g.add(arm);
  }
  const leg = part(new THREE.CylinderGeometry(0.04, 0.05, 0.7, 6).rotateZ(Math.PI / 2 - 0.5).translate(0.36, 0.42, 0), wood, { outline: 1.2 });
  g.add(leg);
  const base = part(new THREE.BoxGeometry(0.9, 0.12, 0.5).translate(0, 0.06, 0), 0x5a3f2b, { outline: 1.3 });
  g.add(base);
  return g;
}

export function buildBamboo(radius, seed = 23) {
  const rng = seeded(seed);
  const group = new THREE.Group();
  const r = radius;
  const G = r + 17;
  const f = r / 6;
  group.add(groundDisc(G, groundTexture(rng, r, G * 2), G * 2, 0));

  // 一圈半埋的界石（矮，不挡视线）
  const stones = [];
  const nStone = Math.round(34 * f);
  for (let i = 0; i < nStone; i++) {
    if (rng() < 0.16) continue;
    const a = (i / nStone) * Math.PI * 2 + (rng() - 0.5) * 0.06;
    const d = r + 0.42 + (rng() - 0.5) * 0.16;
    const s = 0.2 + rng() * 0.16;
    stones.push(xform(Math.cos(a) * d, -0.03, Math.sin(a) * d, rng() * 6, s * 1.3, s * 0.8, s));
  }
  group.add(instances(rockGeometry(rng, 1, 0.6, 1), 0x9a988b, stones, { outline: 1.4, receive: true }));

  // 竹子：北、东、西三面密，南面只在远处两角有
  const spots = ringPoints(rng, Math.round(150 * f), r + 1.5, r + 11, { arc: [-0.5, Math.PI + 0.5], minGap: 0.55 })
    .concat(ringPoints(rng, Math.round(26 * f), r + 6.5, r + 11, { arc: [Math.PI + 0.5, Math.PI * 2 - 0.5], minGap: 0.8 }));
  const variants = [bambooGeometry(rng, 8.2), bambooGeometry(rng, 6.8), bambooGeometry(rng, 9.4)];
  const stalkGreens = [0x7d9b62, 0x8aa86b, 0x6f8f5a, 0x97a86a];
  const leafGreens = [0x5f8554, 0x76995c, 0x4f7550, 0x86a25f];
  const leafMats = leafGreens.map((c) => toon(c, { side: THREE.DoubleSide, sway: 0.0032 }));
  variants.forEach(([stalk, leaf], vi) => {
    const mats = [];
    const tints = [];
    spots.forEach(([x, z], i) => {
      if (i % variants.length !== vi) return;
      const maxH = clearHeight(x, z, r);
      const s = Math.min(0.75 + rng() * 0.45, maxH / 8.5);
      if (s < 0.3) return;
      mats.push(xform(x, 0, z, rng() * 6, s, s, s, (rng() - 0.5) * 0.12, (rng() - 0.5) * 0.12));
      tints.push(new THREE.Color(stalkGreens[Math.floor(rng() * stalkGreens.length)]));
    });
    group.add(instances(stalk, 0xffffff, mats, { outline: 1.3, sway: 0.0032, tints }));
    // 叶子不勾线，分两种深浅叠出层次
    for (let half = 0; half < 2; half++) {
      const sub = mats.filter((_, i) => i % 2 === half);
      const mesh = new THREE.InstancedMesh(leaf, leafMats[(vi + half * 2) % leafMats.length], sub.length);
      sub.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
  });

  // 竹笋和砍过的竹桩
  const shoots = ringPoints(rng, 26, r + 0.9, r + 4, { minGap: 0.5 }).map(([x, z]) => xform(x, 0, z, rng() * 6, 0.6 + rng() * 0.8));
  group.add(instances(new THREE.ConeGeometry(0.09, 0.42, 6).translate(0, 0.2, 0), 0x8b7a4d, shoots, { outline: 1.2 }));
  const stumps = ringPoints(rng, 14, r + 1, r + 5, { minGap: 0.6 }).map(([x, z]) => xform(x, 0, z, rng() * 6, 1, 0.5 + rng() * 1.2, 1));
  group.add(instances(new THREE.CylinderGeometry(0.06, 0.065, 0.4, 6).translate(0, 0.2, 0), 0x9aa970, stumps, { outline: 1.2 }));

  // 长苔的大石
  const boulders = [[-(r + 2.6), -2.2, 1.5], [-(r + 3.6), -3.4, 1.0], [r + 2.2, -4.6, 1.3], [r + 3.4, 1.2, 0.9], [-(r + 1.8), r * 0.72, 0.5], [2.6, -(r + 2.4), 1.1]];
  const bm = boulders.map(([x, z, s]) => xform(x, -0.05, z, rng() * 6, s * 1.2, s, s));
  group.add(instances(rockGeometry(rng, 1, 0.8, 1), 0x8f9086, bm, { outline: 1.6, receive: true }));
  const moss = boulders.map(([x, z, s]) => xform(x - s * 0.1, s * 0.42, z - s * 0.1, rng() * 6, s * 0.75, s * 0.3, s * 0.65));
  group.add(instances(new THREE.SphereGeometry(1, 8, 5), 0x6f8a55, moss, { outline: 0, cast: false }));

  // 草丛
  const tufts = ringPoints(rng, Math.round(180 * f), r + 0.7, r + 10, { minGap: 0.3 }).map(([x, z]) => xform(x, 0, z, rng() * 6, 0.5 + rng() * 0.9));
  const blade = new THREE.ConeGeometry(0.05, 0.4, 3).translate(0, 0.2, 0);
  const tuft = mergeGeometries([blade, blade.clone().rotateZ(0.5).translate(0.06, 0, 0), blade.clone().rotateZ(-0.5).translate(-0.06, 0, 0), blade.clone().rotateX(0.5).translate(0, 0, 0.05)]);
  group.add(instances(tuft, 0x6d8a52, tufts, { outline: 0, cast: false, sway: 0.25 }));

  // 石灯笼、木人桩
  const lamp = stoneLantern(1.2);
  lamp.position.set(-(r + 1.5), 0, -(r * 0.55));
  group.add(lamp);
  const d1 = dummy();
  d1.position.set(r + 1.9, 0, -1.2);
  d1.rotation.y = Math.PI + 0.3;
  group.add(d1);
  const d2 = dummy();
  d2.position.set(r + 2.6, 0, -3.3);
  d2.rotation.y = Math.PI - 0.4;
  group.add(d2);

  // 竹梢漏下来的光
  const shaftMat = new THREE.MeshBasicMaterial({ map: softTexture(), color: 0xfff3c4, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const shafts = [];
  for (const [x, z, w] of [[-(r + 0.5), -(r * 0.5), 3.2], [-(r * 0.2), -(r + 1.5), 2.6], [r * 0.6, -(r + 0.6), 3.4]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 11), shaftMat);
    m.position.set(x, 4.2, z);
    m.rotation.set(0, 0.5, 0.62);
    m.renderOrder = 4;
    group.add(m);
    shafts.push(m);
  }

  const fog = mist([[-10, 0.3, -9, 12, 7], [9, 0.4, -10, 13, 7], [-13, 0.2, 2, 9, 9], [13, 0.2, 3, 9, 9], [0, 0.3, -13, 16, 6], [0, 0.1, 12, 18, 6]].map(([x, y, z, w, d]) => [x * f, y, z * f, w * f, d * f]), 0xeef0dc, 0.5);
  group.add(fog.group);
  const leaves = falling(rng, { count: 54, colors: [0xa9b866, 0xcdb85c, 0x86a25f], size: 0.05, long: 4.5, fall: 0.5, drift: [0.45, 0.2], top: 7, radius: r + 5 });
  group.add(leaves.mesh);

  return {
    group,
    platform: 0,
    fade: [r + 6.5, r + 12.5],
    fadeNorth: 2.5,
    mood: { sky: 0xf4f6dc, ground: 0x6f7f5c, ambient: 1.22, sun: 0xfff0c4, sunPower: 2.1, sunFrom: [-9, 13, 3] },
    update(dt, t) {
      fog.update(t);
      leaves.update(dt, t);
      shafts.forEach((m, i) => {
        m.material.opacity = 0.13 + Math.sin(t * 0.4 + i) * 0.04;
      });
    },
  };
}
