// 三个场地。每个给出：光和天（mood，见 stage.js 的 setMood）、石板（pal，见 ground.js）、四边的摆设。
// 摆设按“后、左、右、前”四组放，跟着镜头走；棋盘横竖一换，四组往外挪到新的边上就行。远景放在“天边”那组，不挪。
import { THREE, mulberry, CLOUD } from './mat.js';
import * as P from './props.js';
import * as F from './vista.js';
import { tree, bamboo, pine, grass, RICH } from './trees.js';

const put = (g, o, x, z, yaw = 0, k = 1, y = -0.1) => {
  o.position.set(x, y, z);
  o.rotation.y = yaw;
  o.scale.multiplyScalar(k);
  g.add(o);
  return o;
};
/** 沿着一条线长的草。 */
const verge = (rng, n, x0, x1, z, color, k = 1.5) => grass(rng, Array.from({ length: n }, () => [x0 + rng() * (x1 - x0), -0.12, z + (rng() - 0.5) * 0.5, k * (0.6 + rng() * 0.8)]), color);

export const SCENES = {
  // 第一章：武馆石院，太阳偏西，从大殿背后斜着照过来
  yard: {
    mood: {
      sun: 0xffd29a, power: 5.3, from: [-9, 8.6, -4.6], fill: 0.92, bounce: 0xa08468, front: [0xffe6cc, 0.35],
      sky: { top: 0x3d6cb2, mid: 0x9dbfe6, glow: 0xffc98c, at: [-7, 3.4, -14], disk: 3, cloud: [0.55, 0.2, 0.95, 1.0], lit: 0xfff2e0, dark: 0x93a4c6 },
      fog: 0xe6cdb2, near: 8, far: 66, sunFog: [0xffd7a0, 0.75], rim: [0xffdcae, 1.5], pen: [0.24, 0.06, -0.08],
      cloud: 0.22, leaf: 0.3, vig: 0.26, contrast: 1.1, sat: 1.1, bloom: 0.27, exposure: 1.02, key: [0xffe9d0, 0.32], low: [0.95, 0.95, 1.07], high: [1.04, 1.0, 0.94], self: 0.28,
    },
    pal: { stone: [0xb0a096, 0xa99a92, 0xb7a698], outer: [0x9a8a80, 0x91827a, 0xa19186, 0x968880], soil: 0x5f5147, moss: [0x71794a, 0x7c8450, 0x667044], mossy: 0.36, creep: 0.34, wet: 0.5, worn: 0.24, grass: 0x7f8a48, pit: 0x2c5a60, lily: true, pebble: 0x9a8c80, litter: [0xc25a2c, 0xd98a3a, 0xa8432a, 0xd8a648], litterN: 70 },
    /** 棋盘上挡路的东西。 */
    block: (rng, c) => (c % 3 === 0 ? P.lantern(rng, { power: 0.9, k: 0.95 }) : c % 3 === 1 ? P.dummy(rng) : P.rocks(rng, { n: 3, s: 0.62 })),
    build(rng, { back, left, right, front, far, sky }, dust) {
      far.add(F.mountains([
        { z: -92, h: 34, y: -4, top: 0x6f86a8, base: 0xe6d3c0, air: 0.5, sharp: 1.5 },
        { z: -70, h: 22, y: -4, top: 0x5a7290, base: 0xe4ccb4, air: 0.3, sharp: 1.8 },
        { z: -52, h: 12, y: -3, top: 0x4c6070, base: 0xdfc4a8, air: 0.12, sharp: 1.3 },
      ]));
      far.add(F.meadow(rng), F.woods(rng, Math.round(110 + 130 * dust)), F.woods(rng, 46, { z: [-11, -19], s: [0.4, 0.95], near: -99, clear: 12, x: 34 }), F.birds(rng, 7, { y: 9, z: -34 }));
      put(back, F.hall(rng), 1.2, -6.6);
      // 院墙在殿前开着门
      put(back, P.wall(rng, 12.4, {}), -7.8, -0.7, 0.03);
      put(back, P.wall(rng, 12.4, {}), 10.2, -0.7, -0.03);
      for (const x of [-1.35, 3.75]) put(back, P.lantern(rng, { power: 1.1 }), x, -0.45, 0, 1.12);
      put(back, P.rack(rng), 6.6, 0.4, -0.12, 1.05);
      put(back, P.banner(rng, { glyph: '武' }), -6.2, 0.15, 0.1, 1.05);
      put(back, P.banner(rng, { glyph: '侠' }), 4.6, -0.1, -0.05, 1.0);
      put(back, P.drum(rng), -3.4, 0.45, 0.16, 0.98);
      put(back, tree(rng, { h: 4.6, r: 2.7, clumps: 14 }), -9.6, -2.6, 0, 1.12);
      put(back, tree(rng, { h: 4.2, r: 2.4, leaf: [0xd08a34, 0xe0a848, 0xb8702c, 0xd99a3c], clumps: 13 }), 10.6, -2.7, 1, 1.12);
      put(back, tree(rng, { h: 3.6, r: 2.0, leaf: [0x8c9a48, 0xa8ac54, 0x748440] }), -5.0, -4.2, 2, 1.05);
      put(back, tree(rng, { h: 3.4, r: 1.8, leaf: [0x9aa048, 0xc0a24a, 0x7c8840] }), 7.4, -4.4, 2, 1.0);
      back.add(verge(rng, 26, -13, -2, -0.15, 0x8a9250), verge(rng, 22, 4.4, 15, -0.15, 0x8a9250));
      put(left, P.well(rng), -0.55, 0.9, 0.2, 1.0);
      put(left, P.pot(rng), 0.0, -2.4, 0, 1.1);
      put(left, P.dummy(rng), -0.9, -3.2, 0.7, 1.0);
      put(left, P.rocks(rng, { n: 3, s: 0.42 }), 0.1, 3.4, 0, 1);
      put(right, P.dummy(rng), 0.35, 0.2, -1.2, 1.0);
      put(right, P.dummy(rng), 0.7, 2.3, -1.6, 1.0);
      put(right, P.pot(rng, { leaf: [0xc8743a, 0xd89a4a, 0xa8502c], glaze: 0x8a4a34 }), 0.1, -2.5, 1, 1.0);
      put(right, P.lantern(rng, { power: 0.9 }), 0.35, 4.2, 0, 0.95);
      put(front, P.rocks(rng, { n: 2, s: 0.5 }), -7.8, 0.7, 0, 1);
      put(front, tree(rng, { h: 3.4, r: 2.1 }), 10.6, 1.9, 0, 1.2);
      const beams = F.shafts(rng, Math.round(9 * dust), { color: 0xffcf8a, a: 0.2, box: [22, 0.2, 5], size: [1.9, 11] });
      put(back, beams, -1, 0.6);
      sky.add(F.drift(rng, Math.round(46 * dust), { color: 0xc85a2a, color2: 0xe09a40, fall: 0.42, wind: [0.7, 0.1], size: 0.1 }));
      sky.add(F.drift(rng, Math.round(70 * dust), { color: 0xffe2b0, fall: -0.05, wind: [0.15, 0.05], size: 0.02, glow: true, alpha: 0.4, spin: 0.2 }));
    },
  },

  // 第二章：竹林月夜，刚下过雨，石灯笼点着
  bamboo: {
    mood: {
      sun: 0xa8c6ff, power: 3.2, from: [-7, 10, -6], fill: 1.3, bounce: 0x27403c, front: [0x7aa4c8, 0.45],
      sky: { top: 0x0a1830, mid: 0x1b4356, glow: 0xb8d4f4, at: [-5, 2.7, -16], moon: 1, stars: 1, cloud: [0.36, 0.3, 0.8, 0.42], lit: 0x7f9cb8, dark: 0x1c3044 },
      fog: 0x1f454c, near: 2, far: 30, sunFog: [0x6fa6b4, 0.5], mist: [0.9, 0.3], rim: [0x9cc8ff, 1.5], pen: [0.0, 0.05, 0.12],
      cloud: 0.3, leaf: 0.42, vig: 0.36, contrast: 1.08, sat: 1.12, bloom: 0.55, exposure: 1.24, key: [0xc4d8ff, 0.85], low: [0.88, 0.98, 1.1], high: [1.06, 1.02, 0.94], self: 0.24,
    },
    pal: { stone: [0x7f8d94, 0x788890, 0x86949b], outer: [0x62716f, 0x5b6a69, 0x6a7977, 0x566665], soil: 0x2c3a34, moss: [0x4c7058, 0x5a8064, 0x406450], mossy: 0.62, creep: 0.55, wet: 0.95, worn: 0.18, dirt: 0x6a7f78, grass: 0x5f8f66, pit: 0x173844, pitLight: 0x9fd8e6, lily: true, pebble: 0x6a7a7c, litter: [0x7fa05c, 0xa8b060, 0x5f8450], litterN: 110, leaf: true },
    block: (rng, c) => (c % 3 === 0 ? P.lantern(rng, { stone: 0x7f8c8f, power: 3.0, k: 1.0 }) : P.rocks(rng, { n: 3, s: 0.62, stone: 0x66757a })),
    build(rng, { back, left, right, front, far, sky }, dust, lights) {
      far.add(F.mountains([
        { z: -80, h: 30, y: -4, top: 0x1c3a4c, base: 0x2a5560, air: 0.42, sharp: 1.0, lit: 0x9cc4e8 },
        { z: -56, h: 17, y: -4, top: 0x16303e, base: 0x25505a, air: 0.2, sharp: 1.1, lit: 0x9cc4e8 },
      ]));
      far.add(F.stalks(rng, Math.round(110 + 130 * dust)));
      put(back, P.hut(rng), 5.4, -6.2, -0.32, 1.05);
      put(back, P.fence(rng, 11), -8.0, -0.2, 0.03);
      put(back, P.fence(rng, 11), 8.6, -0.2, -0.03);
      for (let i = 0; i < 9; i++) { const x = -13 + i * 3.25 + (rng() - 0.5); if (Math.abs(x - 4.6) > 1.5) put(back, bamboo(rng, { n: 8, spread: 1.5 }), x, -2.4 - rng() * 1.6, rng() * 6); }
      for (let i = 0; i < 6; i++) put(back, bamboo(rng, { n: 6, spread: 2.0, h: 8 }), -15 + i * 6 + rng(), -8.5 - rng() * 3, rng() * 6);
      put(back, P.lantern(rng, { stone: 0x7f8c8f, power: 3.4 }), -5.4, 0.75, 0, 1.12);
      put(back, P.lantern(rng, { stone: 0x7f8c8f, power: 3.4 }), 5.0, 0.7, 0, 1.12);
      put(back, P.rocks(rng, { n: 4, s: 0.7, stone: 0x5f6f73 }), 0.4, 0.4, 0, 1);
      back.add(verge(rng, 40, -14, 14, -0.1, 0x5f8f66, 1.7));
      put(left, bamboo(rng, { n: 9, spread: 1.0 }), -1.7, -2.6, 0);
      put(left, bamboo(rng, { n: 7, spread: 0.8 }), -2.1, 1.6, 0);
      put(left, P.rocks(rng, { n: 3, s: 0.5, stone: 0x5f6f73 }), -0.2, 0.2, 0, 1);
      put(right, bamboo(rng, { n: 9, spread: 1.0 }), 1.7, -1.6, 0);
      put(right, bamboo(rng, { n: 6, spread: 0.8 }), 2.1, 2.6, 0);
      put(right, P.lantern(rng, { stone: 0x7f8c8f, power: 3.0 }), 0.3, 1.0, 0, 1);
      put(front, P.rocks(rng, { n: 3, s: 0.6, stone: 0x55656a }), -7.4, 0.6, 0, 1);
      put(front, bamboo(rng, { n: 5, spread: 0.6, h: 4.2, lean: 0.2 }), 10.8, 1.2, 0);
      lights.push([back, -5.4, 1.5, 0.95], [back, 5.0, 1.5, 0.9]); // 最多两盏
      put(back, F.shafts(rng, Math.round(10 * dust), { color: 0x8fc0e8, a: 0.15, box: [24, 0.2, 6], size: [1.7, 10] }), 0, 0.8);
      sky.add(F.mist(rng, Math.round(5 + 6 * dust), { color: 0x8fb8bc, a: 0.055, y: 0.1 }));
      sky.add(F.drift(rng, Math.round(44 * dust), { color: 0xd8f07a, fall: -0.06, wind: [0.12, 0.05], size: 0.04, glow: true, alpha: 0.9, spin: 0.2, blink: true, power: 5, box: [22, 3.2, 16] }));
      sky.add(F.drift(rng, Math.round(26 * dust), { color: 0x7fa862, color2: 0xa8b868, fall: 0.38, wind: [0.5, 0.1], size: 0.09, long: true }));
    },
  },

  // 第三章：雪岭之巅，天刚亮，太阳从云海那边升起来
  snow: {
    cliff: 2.9,
    mood: {
      sun: 0xffc698, power: 5.0, from: [9, 7.4, -5.5], fill: 1.0, bounce: 0xb8c8e0, front: [0xdfe8ff, 0.2],
      sky: { top: 0x3f74bc, mid: 0xa8c8ec, glow: 0xffb482, at: [8, 1.7, -14], disk: 5, cloud: [0.46, 0.2, 0.8, 1.04], lit: 0xffe6d2, dark: 0x8fa6cc },
      fog: 0xf0d6cc, near: 8, far: 70, sunFog: [0xffc9a0, 0.85], rim: [0xffd0b0, 1.6], pen: [0.26, 0.05, 0.0],
      cloud: 0.14, vig: 0.24, contrast: 1.1, sat: 1.12, bloom: 0.34, exposure: 0.9, key: [0xf4f4ff, 0.36], low: [0.92, 0.97, 1.1], high: [1.05, 1.0, 0.95], self: 0.24,
    },
    pal: { stone: [0xa7b1be, 0xa1acba, 0xadb7c3], outer: [0xd3dde9, 0xc6d2e0, 0xdde6ef, 0xb7c4d4], soil: 0xe6edf5, soft: 'snow', moss: [0xf2f7fb, 0xe6eef6], mossy: 0.9, creep: 0.75, wet: 0.35, worn: 0.16, dirt: 0xd8e2f0, dust: 0.9, grass: 0x9aa77e, pit: 0x3f6584, pitLight: 0xe6f4ff },
    block: (rng, c) => (c % 3 === 0 ? pine(rng, { h: 2.3, r: 0.85 }) : P.rocks(rng, { n: 3, s: 0.62, stone: 0x8492a4, snow: 0xf2f7fb })),
    build(rng, { back, left, right, front, far, sky }, dust) {
      far.add(F.cloudSea({ low: 0xa9b8dc, high: 0xffe4d0, far: 0xf4d8cc }));
      far.add(F.mountains([
        { z: -100, h: 38, y: -9, top: 0x6f8abc, base: 0xe6d2d6, snow: 0xf6f4fa, line: 0.26, air: 0.26, sharp: 1.35, wide: 2.0, lit: 0xffc89c, dim: 0x9fb2e0 },
        { z: -72, h: 25, y: -9, top: 0x4c6a9a, base: 0xd2cadc, snow: 0xf4f6fc, line: 0.28, air: 0.08, sharp: 1.4, wide: 1.7, lit: 0xffc89c, dim: 0x8fa6dc, clear: 2.4 },
        { z: -46, h: 11, y: -8, top: 0x3c5882, base: 0xbcc0da, snow: 0xf0f4fb, line: 0.34, air: 0.0, sharp: 1.5, wide: 1.4, lit: 0xffc89c, dim: 0x8098d0, w: 100, clear: 2.8 },
      ]));
      far.add(F.birds(rng, 5, { y: 7, z: -30, color: 0x4a5a78 }));
      put(back, P.rail(rng, 27.3), 0, -0.75, 0);
      put(back, P.drifts(rng, 30, { box: [27, 1.4] }), 0, -0.3);
      put(back, P.stele(rng), 0, 0.35, 0, 1.0);
      put(back, P.banner(rng, { glyph: '剑', cloth: 0x3a5f98, trim: 0xe6eef8 }), -5.6, 0.2, 0.1, 1.05);
      put(back, P.banner(rng, { glyph: '论', cloth: 0x3a5f98, trim: 0xe6eef8 }), 5.2, 0.2, -0.1, 1.05);
      put(back, pine(rng), -9.3, 0.3, 0, 1.15);
      put(back, pine(rng), 9.0, 0.4, 1, 1.25);
      put(left, pine(rng), -1.1, -1.6, 0, 1.0);
      put(left, pine(rng, { h: 2.6, r: 1 }), -0.6, 1.9, 0, 1.0);
      put(left, P.rocks(rng, { n: 3, s: 0.6, stone: 0x8492a4, snow: 0xf2f7fb }), -0.3, 0.2, 0, 1);
      put(right, pine(rng), 1.3, 0.8, 0, 1.05);
      put(right, P.rocks(rng, { n: 4, s: 0.6, stone: 0x8492a4, snow: 0xf2f7fb }), 0.6, -1.8, 0, 1);
      put(right, pine(rng, { h: 2.4, r: 0.9 }), 0.9, 3.4, 0, 1.0);
      put(front, P.rocks(rng, { n: 3, s: 0.7, stone: 0x8492a4, snow: 0xf2f7fb }), -8, 0.7, 0, 1);
      put(front, pine(rng, { h: 3, r: 1.2 }), 10.4, 1.4, 0, 1.0);
      sky.add(F.drift(rng, Math.round(170 * dust), { color: 0xffffff, fall: 0.75, wind: [1.2, 0.3], size: 0.036, alpha: 0.9 }));
      sky.add(F.drift(rng, Math.round(60 * dust), { color: 0xffe8d0, fall: 0.1, wind: [0.5, 0.1], size: 0.016, glow: true, alpha: 0.7, spin: 3, blink: true }));
    },
  },
};

/** 同一个场地的夜里（客栈）：太阳换成月亮，四周压暗，留给火光。 */
export const nightOf = (m) => ({
  ...m, sun: 0x9fbcff, power: 2.6, from: [-6, 10, -5], fill: 0.85, bounce: 0x2c2e40, front: [0x6a80b8, 0.4],
  sky: { top: 0x0a1434, mid: 0x263a6e, glow: 0xb8ccf4, at: [-4, 3, -16], moon: 1, stars: 1, cloud: [0.4, 0.3, 0.8, 0.42], lit: 0x8a9cc8, dark: 0x1e2846 },
  fog: 0x2a3866, sunFog: [0x5a74b0, 0.4], rim: [0x9cb8ff, 1.2], key: [0xffc890, 0.3], pen: [0, 0.03, 0.1], farTint: 0x3a4a7c, beam: 0,
  low: [0.92, 0.97, 1.1], high: [1.06, 1.0, 0.92], bloom: 0.5, exposure: 1.15, vig: 0.4,
});

/** 搭一个场地。返回 {group, layout(half), relight() 把灯挂回场地里, pal, mood}。 */
export function buildScene(name, stage, seed = 3) {
  const S = SCENES[name];
  const rng = mulberry(seed);
  RICH.value = stage.q.rich;
  const group = new THREE.Group();
  const side = {};
  for (const k of ['back', 'left', 'right', 'front', 'far', 'sky']) group.add((side[k] = new THREE.Group()));
  const lights = [];
  stage.setMood(S.mood, name);
  S.build(rng, side, stage.q.dust, lights);
  const relight = () => { stage.unlight(); lights.forEach(([g, x, y, z], i) => stage.light(i, g, [x, y, z])); };
  relight();
  CLOUD.scale.value = 0.055;
  const layout = ([hx, hz]) => {
    side.back.position.set(0, 0, -hz - 1.75);
    side.left.position.set(-hx - 1.5, 0, 0);
    side.right.position.set(hx + 1.1, 0, 0);
    side.front.position.set(0, 0, hz + 1.2);
  };
  return { group, layout, relight, pal: S.pal, mood: S.mood, block: S.block, cliff: S.cliff ?? 0 };
}
