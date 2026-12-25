// 三个场地。每个给出：光和雾（mood）、石板的颜色（pal）、四边的摆设。
// 摆设按“后、左、右、前”四组放，跟着镜头走；棋盘横竖一换，四组往外挪到新的边上就行。
import { THREE, mulberry, at, many, matte, jitter, solid, CLOUD } from './mat.js';
import * as P from './props.js';
import { ART_SELF } from './beast_art.js';

const put = (g, o, x, z, yaw = 0, k = 1, y = -0.1) => {
  o.position.set(x, y, z);
  o.rotation.y = yaw;
  o.scale.multiplyScalar(k);
  g.add(o);
  return o;
};

export const SCENES = {
  // 第一章：武馆石院，午后
  yard: {
    mood: { sun: 0xffe6c4, power: 3.1, from: [-9, 12.5, 7.5], sky: 0xe2e6f2, ground: 0x94837a, fill: 1.9, fog: 0xd3c4b6, back: 0xc2b3a8, top: 0x9db0c2, near: 9, far: 58, cloud: 0.2, vig: 0.24, contrast: 1.03, sat: 1.04, bloom: 0.3, low: [0.97, 0.97, 1.03], high: [1.02, 1.0, 0.975], self: 0.5 },
    pal: { stone: [0xa99a93, 0xa59690, 0xada098], outer: [0x99897f, 0x93847c, 0x9e8f86, 0x968881], soil: 0x786a61, moss: [0x84875a, 0x8c8c5e, 0x7c8054], mossy: 0.42, grass: 0x868a55, pit: 0x34585c, lily: true },
    /** 棋盘上挡路的东西。 */
    block: (rng, c) => (c % 3 === 0 ? P.lantern(rng, { power: 0.7, k: 0.95 }) : c % 3 === 1 ? P.dummy(rng) : P.rocks(rng, { n: 3, s: 0.62 })),
    build(rng, { back, left, right, front, sky }, dust) {
      put(back, P.hills(rng), 0, 0, 0);
      put(back, P.wall(rng, 30, {}), 0, -0.7, 0.035);
      put(back, P.rack(rng), 5.2, 0.35, -0.12, 1.05);
      put(back, P.banner(rng, { glyph: '武', cloth: 0x9c3a2e }), -5.9, 0.15, 0.1, 1.05);
      put(back, P.banner(rng, { glyph: '侠', cloth: 0x9c3a2e }), 1.4, 0.15, -0.05, 1.0);
      put(back, P.drum(rng), -2.6, 0.45, 0.12, 0.95);
      put(back, P.tree(rng, { h: 3.6, r: 2.3 }), -9.2, -2.2, 0, 1.15);
      put(back, P.tree(rng, { h: 3.4, r: 2.0, leaf: [0xc78a3c, 0xd49c46, 0xb0702f] }), 9.4, -2.1, 1, 1.1);
      put(back, P.tree(rng, { h: 3.0, r: 1.8 }), 3.2, -3.2, 2, 1.0);
      put(back, P.tree(rng, { h: 3.2, r: 1.9, leaf: [0x8f9a4e, 0xa3a857, 0x7b8743] }), -4.4, -3.4, 2, 1.0);
      put(back, P.lantern(rng, { power: 0.8 }), 8.0, 0.5, 0, 1.0);
      put(left, P.well(rng), -0.55, 0.9, 0.2, 1.0);
      put(left, P.pot(rng), 0.0, -2.4, 0, 1.1);
      put(left, P.dummy(rng), -0.9, -3.2, 0.7, 1.0);
      put(left, P.rocks(rng, { n: 3, s: 0.42 }), 0.1, 3.4, 0, 1);
      put(right, P.dummy(rng), 0.35, 0.2, -1.2, 1.0);
      put(right, P.dummy(rng), 0.7, 2.3, -1.6, 1.0);
      put(right, P.pot(rng, { leaf: 0x7a8a4c }), 0.1, -2.5, 1, 1.0);
      put(right, P.lantern(rng, { power: 0.8 }), 0.35, 4.2, 0, 0.95);
      put(front, P.rocks(rng, { n: 2, s: 0.5 }), -7.8, 0.7, 0, 1);
      put(front, P.tree(rng, { h: 3.4, r: 2.1, blobs: 11 }), 10.6, 1.9, 0, 1.2);
      sky.add(P.drift(rng, Math.round(46 * dust), { color: 0xc9713a, fall: 0.42, wind: [0.7, 0.1], size: 0.1 }));
      sky.add(P.drift(rng, Math.round(60 * dust), { color: 0xffe9c0, fall: -0.05, wind: [0.15, 0.05], size: 0.022, glow: true, alpha: 0.35, spin: 0.2 }));
    },
  },

  // 第二章：竹林月夜，石灯笼点着
  bamboo: {
    mood: { sun: 0xb4ccff, power: 2.5, from: [-8, 12, 5.5], sky: 0x7fa0c4, ground: 0x32443f, fill: 1.75, fog: 0x1d3a40, back: 0x1d3a40, top: 0x0f2230, near: 3, far: 26, cloud: 0.35, vig: 0.4, contrast: 1.0, sat: 1.06, bloom: 0.75, exposure: 1.14, low: [0.9, 0.98, 1.06], high: [1.05, 1.02, 0.95], self: 0.52 },
    pal: { stone: [0x7d8b92, 0x77868e, 0x839199], outer: [0x62716f, 0x5b6a69, 0x6a7977, 0x566665], soil: 0x34433c, moss: [0x56766a, 0x648474, 0x4c6b60], mossy: 0.7, grass: 0x6b8f72, pit: 0x1d4350, pitLight: 0x9fd8e6, lily: true },
    block: (rng, c) => (c % 3 === 0 ? P.lantern(rng, { stone: 0x7f8c8f, power: 3.2, k: 1.0 }) : P.rocks(rng, { n: 3, s: 0.62, stone: 0x66757a })),
    build(rng, { back, left, right, front, sky }, dust, lights) {
      put(back, P.fence(rng, 26), 0, -0.2, 0.03);
      for (let i = 0; i < 9; i++) put(back, P.bamboo(rng, { n: 8, spread: 1.5 }), -13 + i * 3.25 + (rng() - 0.5), -2.4 - rng() * 1.6, rng() * 6);
      put(back, P.lantern(rng, { stone: 0x7f8c8f, power: 3.6 }), -5.4, 0.75, 0, 1.12);
      put(back, P.lantern(rng, { stone: 0x7f8c8f, power: 3.6 }), 5.0, 0.7, 0, 1.12);
      put(back, P.rocks(rng, { n: 4, s: 0.7, stone: 0x5f6f73 }), 0.4, 0.4, 0, 1);
      put(left, P.bamboo(rng, { n: 9, spread: 1.0 }), -1.7, -2.6, 0);
      put(left, P.bamboo(rng, { n: 7, spread: 0.8 }), -2.1, 1.6, 0);
      put(left, P.rocks(rng, { n: 3, s: 0.5, stone: 0x5f6f73 }), -0.2, 0.2, 0, 1);
      put(right, P.bamboo(rng, { n: 9, spread: 1.0 }), 1.7, -1.6, 0);
      put(right, P.bamboo(rng, { n: 6, spread: 0.8 }), 2.1, 2.6, 0);
      put(right, P.lantern(rng, { stone: 0x7f8c8f, power: 3.2 }), 0.3, 1.0, 0, 1);
      put(front, P.rocks(rng, { n: 3, s: 0.6, stone: 0x55656a }), -7.4, 0.6, 0, 1);
      put(front, P.bamboo(rng, { n: 5, spread: 0.6, h: 4.2, lean: 0.2 }), 10.8, 1.2, 0);
      lights.push([back, -5.4, 1.4, 0.95], [back, 5.0, 1.4, 0.9], [right, 0.3, 1.3, 1.1]);
      sky.add(P.mist(rng, Math.round(5 + 6 * dust), { color: 0x8fb8bc, a: 0.075, y: 0.25 }));
      sky.add(P.drift(rng, Math.round(40 * dust), { color: 0xd8f07a, fall: -0.06, wind: [0.12, 0.05], size: 0.045, glow: true, alpha: 0.9, spin: 0.2, blink: true, box: [22, 3.2, 16] }));
      sky.add(P.drift(rng, Math.round(26 * dust), { color: 0x7fa862, fall: 0.38, wind: [0.5, 0.1], size: 0.1 }));
    },
  },

  // 第三章：雪岭之巅，天刚亮
  snow: {
    cliff: 2.9,
    mood: { sun: 0xffd2a6, power: 3.0, from: [-12, 9.5, 5.5], sky: 0xb4cdf0, ground: 0x8fa3c0, fill: 2.05, fog: 0xd9e2ec, back: 0xb7cbe2, top: 0x86a9d2, near: 10, far: 60, cloud: 0.12, vig: 0.24, contrast: 1.04, sat: 1.08, bloom: 0.34, exposure: 0.97, low: [0.93, 0.98, 1.09], high: [1.04, 1.0, 0.95], self: 0.5 },
    pal: { stone: [0xa7b1be, 0xa1acba, 0xadb7c3], outer: [0xd3dde9, 0xc6d2e0, 0xdde6ef, 0xb7c4d4], soil: 0xe6edf5, moss: [0xf2f7fb, 0xe6eef6], mossy: 0.9, grass: 0x9aa77e, pit: 0x51718f, pitLight: 0xe6f4ff },
    block: (rng, c) => (c % 3 === 0 ? P.pine(rng, { h: 2.3, r: 0.85 }) : P.rocks(rng, { n: 3, s: 0.62, stone: 0x8492a4, snow: 0xf2f7fb })),
    build(rng, { back, left, right, front, sky }, dust) {
      put(back, P.cloudSea(rng), 0, 0, 0);
      put(back, P.rail(rng, 27.3), 0, -0.75, 0);
      put(back, P.stele(rng), 0, 0.35, 0, 1.0);
      put(back, P.banner(rng, { glyph: '剑', cloth: 0x3f5f8a, trim: 0xdfe8f0 }), -5.6, 0.2, 0.1, 1.05);
      put(back, P.banner(rng, { glyph: '论', cloth: 0x3f5f8a, trim: 0xdfe8f0 }), 5.2, 0.2, -0.1, 1.05);
      put(back, P.pine(rng), -9.3, 0.3, 0, 1.1);
      put(back, P.pine(rng), 9.0, 0.4, 1, 1.2);
      put(left, P.pine(rng), -1.1, -1.6, 0, 1.0);
      put(left, P.pine(rng, { h: 2.6, r: 1 }), -0.6, 1.9, 0, 1.0);
      put(left, P.rocks(rng, { n: 3, s: 0.6, stone: 0x8492a4, snow: 0xf2f7fb }), -0.3, 0.2, 0, 1);
      put(right, P.pine(rng), 1.3, 0.8, 0, 1.05);
      put(right, P.rocks(rng, { n: 4, s: 0.6, stone: 0x8492a4, snow: 0xf2f7fb }), 0.6, -1.8, 0, 1);
      put(right, P.pine(rng, { h: 2.4, r: 0.9 }), 0.9, 3.4, 0, 1.0);
      put(front, P.rocks(rng, { n: 3, s: 0.7, stone: 0x8492a4, snow: 0xf2f7fb }), -8, 0.7, 0, 1);
      put(front, P.pine(rng, { h: 3, r: 1.2 }), 10.4, 1.4, 0, 1.0);
      sky.add(P.drift(rng, Math.round(170 * dust), { color: 0xffffff, fall: 0.75, wind: [1.2, 0.3], size: 0.036, alpha: 0.9 }));
    },
  },
};

/** 搭一个场地。返回 {group, layout(half), pal, mood}。 */
export function buildScene(name, stage, seed = 3) {
  const S = SCENES[name];
  const rng = mulberry(seed);
  const group = new THREE.Group();
  const side = {};
  for (const k of ['back', 'left', 'right', 'front', 'sky']) group.add((side[k] = new THREE.Group()));
  const lights = [];
  S.build(rng, side, stage.q.dust, lights);
  for (const [g, x, y, z] of lights) {
    const l = new THREE.PointLight(0xffa85a, 14, 6.5, 1.7);
    l.position.set(x, y, z);
    g.add(l);
  }
  ART_SELF.value = S.mood.self ?? 0.5;
  CLOUD.scale.value = 0.055;
  const layout = ([hx, hz]) => {
    side.back.position.set(0, 0, -hz - 1.75);
    side.left.position.set(-hx - 1.5, 0, 0);
    side.right.position.set(hx + 1.1, 0, 0);
    side.front.position.set(0, 0, hz + 1.2);
  };
  return { group, layout, pal: S.pal, mood: S.mood, block: S.block, cliff: S.cliff ?? 0 };
}
void at; void many; void matte; void jitter; void solid;
