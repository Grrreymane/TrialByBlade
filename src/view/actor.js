// 棋盘上的一个人（或一件东西）：身子、动作、头上的体力牌、脚下的圈。
import { THREE, matte, solid, weld } from './mat.js';
import { make } from './cast.js';
import { Animator } from './animator.js';
import { STRUCK, DOWN, WINDUP } from './poses.js';
import { Clay } from './clay.js';
import { FOES } from '../game/foes.js';
import { short } from '../game/num.js';
import { heat } from './trail.js';
import { ease } from './clock.js';

const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);

// ---------- 头上的功力牌 ----------

const cache = new Map();
const LOOK = { // 底色、字色、边色、边宽
  calm: ['rgba(38,32,30,.8)', '#d8ccb8', 'rgba(239,228,208,.24)', 1.5],
  mad: ['#a8321f', '#ffe3cf', 'rgba(255,214,170,.7)', 2],
  ready: ['#3a2a18', '#ffd257', '#ffc02e', 3.5],
  readymad: ['#a8321f', '#ffe07a', '#ffc02e', 3.5],
  dead: ['#f0c04a', '#3a2412', '#fff0c0', 2.5],
  hurt: ['rgba(38,32,30,.92)', '#ffffff', 'rgba(255,255,255,.62)', 2.5],
};
/**
 * 画一块牌：num 功力，mode：calm 斩不倒 / mad 斩不倒、发怒 / ready 斩得倒 / readymad / dead 这一笔里会倒 / hurt 会被砍掉一截 / me 你自己（hot 0～6，越涨越红）；
 * ward 护体，left 还有几回合就溜（飞贼），lives 头目还要破几次。
 */
function plate(num, mode, { ward = false, left = 0, lives = 0, hot = 0 } = {}) {
  const key = `${num}|${mode}|${ward}|${left}|${lives}|${hot}`;
  if (cache.has(key)) return cache.get(key);
  const S = 2, me = mode === 'me';
  const text = short(num);
  const drop = mode === 'hurt' ? 15 : 0; // 右边留个地方画往下的箭头
  const w = 34 + drop + [...text].reduce((n, ch) => n + (ch === '.' ? 7 : ch > '9' ? 24 : 15), -15), h = 40, foot = lives ? 13 : 0;
  const c = document.createElement('canvas');
  c.width = (w + 16) * S;
  c.height = (h + 16 + foot) * S;
  const x = c.getContext('2d');
  x.scale(S, S);
  x.translate(8, 8);
  const tone = me ? '#' + heat(hot).getHexString() : '';
  const look = me ? ['#17282a', '#ffffff', tone, 4] : LOOK[mode];
  const r = 9;
  x.beginPath();
  // 削掉四个角的牌子，和底下那条操作栏一个样
  x.moveTo(r, 0); x.lineTo(w - r, 0); x.lineTo(w, r); x.lineTo(w, h - r); x.lineTo(w - r, h); x.lineTo(r, h); x.lineTo(0, h - r); x.lineTo(0, r);
  x.closePath();
  x.shadowColor = me && hot ? tone : 'rgba(0,0,0,.45)';
  x.shadowBlur = me && hot ? 12 : 5;
  x.shadowOffsetY = me && hot ? 0 : 2;
  x.fillStyle = look[0];
  x.fill();
  x.shadowColor = 'transparent';
  x.lineWidth = look[3];
  x.strokeStyle = look[2];
  x.stroke();
  x.fillStyle = me && hot ? tone : look[1];
  x.font = `700 27px LjNum, "LjBody", system-ui, sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, (w - drop) / 2, h / 2 + 1.5);
  if (drop) {
    x.fillStyle = '#ff6a4a';
    x.beginPath();
    x.moveTo(w - 21, h / 2 - 4); x.lineTo(w - 7, h / 2 - 4); x.lineTo(w - 14, h / 2 + 6);
    x.closePath();
    x.fill();
  }
  if (mode === 'dead') {
    x.strokeStyle = 'rgba(150,40,24,.95)';
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(-3, h - 7);
    x.lineTo(w + 3, 7);
    x.stroke();
  }
  if (ward) {
    x.strokeStyle = '#9fe3f0';
    x.lineWidth = 3;
    x.beginPath();
    x.arc(w / 2, h / 2, h * 0.62, -2.6, -0.54);
    x.stroke();
  }
  if (left) {
    x.fillStyle = '#ffcf5c';
    x.beginPath();
    x.arc(w - 1, 2, 9, 0, 7);
    x.fill();
    x.fillStyle = '#3a2412';
    x.font = '700 14px LjNum, "LjBody", system-ui, sans-serif';
    x.fillText(String(left), w - 1, 3);
  }
  // 头目：下面几颗菱形，破一次灭一颗
  for (let i = 0; i < lives; i++) {
    const cx = w / 2 + (i - (lives - 1) / 2) * 15, cy = h + 9;
    x.beginPath();
    x.moveTo(cx, cy - 6); x.lineTo(cx + 6, cy); x.lineTo(cx, cy + 6); x.lineTo(cx - 6, cy);
    x.closePath();
    x.fillStyle = '#ff7a4a';
    x.strokeStyle = '#2a1512';
    x.lineWidth = 2;
    x.stroke();
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const out = { t, w: w + 16, h: h + 16 + foot };
  cache.set(key, out);
  return out;
}

class Badge {
  constructor() {
    this.s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.s.renderOrder = 12;
    this.bump = 0;
    this.k = 1;
  }
  set(num, mode, o = {}) {
    const key = `${num}|${mode}|${o.ward}|${o.left}|${o.lives}|${o.hot}`;
    if (key === this.key) return;
    if (this.key) this.bump = 1;
    this.key = key;
    this.p = plate(num, mode, o);
    this.s.material.map = this.p.t;
    this.s.material.needsUpdate = true;
    // 斩得倒的大一圈，斩不倒的退后：一眼看出能走哪
    this.k = mode === 'me' ? 1.3 : mode.startsWith('ready') ? 1.2 : mode === 'dead' ? 1.12 : mode === 'hurt' ? 1.1 : o.lives ? 1.15 : 0.92;
    this.s.renderOrder = mode === 'me' ? 14 : mode.startsWith('ready') ? 13 : 12;
  }
  update(dt) {
    this.bump = Math.max(0, this.bump - dt * 5);
    if (!this.p) return;
    const h = 0.0112 * this.k * (1 + this.bump * 0.35);
    this.s.scale.set(h * this.p.w, h * this.p.h, 1);
  }
}

// ---------- 摆着的东西 ----------

/** 一团火的轮廓：[右, 上]。 */
const FLAME = [[0, -0.12], [0.075, -0.085], [0.095, -0.01], [0.055, 0.03], [0.06, 0.09], [0.012, 0.055], [-0.015, 0.135], [-0.045, 0.05], [-0.085, 0.02], [-0.09, -0.045], [-0.06, -0.1]];
const things = {
  tan() {
    const c = new Clay(2);
    c.loft([[0, 0, 0.24, 0.24], [0.12, 0, 0.36, 0.36], [0.42, 0, 0.42, 0.42], [0.68, 0, 0.32, 0.32], [0.78, 0, 0.18, 0.18], [0.86, 0, 0.2, 0.2]], (i, v) => (i === 4 ? 0x5a3626 : v > 0.2 ? 0x9a5b3a : 0x7d4630), { axis: 'y', n: 9 });
    c.loft([[0.84, 0, 0.24, 0.24], [0.95, 0, 0.17, 0.17]], 0xb5382c, { axis: 'y', n: 8 });
    // 四面各贴一张斜着的红纸，上面一团火；坛口一根点着的引信
    for (let k = 0; k < 4; k++) c.on((k * Math.PI) / 2, () => {
      c.box([0.405, 0.46, 0], [0.03, 0.33, 0.33], 0xd23a26, [Math.PI / 4, 0, 0]);
      c.flat(FLAME, 0.425, 0.46, 0xffc83c);
      c.flat(FLAME.map(([z, y]) => [z * 0.46, y * 0.46 - 0.05]), 0.431, 0.46, 0xfff0b0);
    });
    c.tube([[0, 0.94, 0], [0.07, 1.06, 0.03], [0.02, 1.17, 0.06]], [0.022, 0.018, 0.014], 0xe0cf9c, 4);
    c.ball([0.02, 1.19, 0.06], 0.05, 0xffd24a, [1, 1.3, 1], 0);
    return c.geo(1.15);
  },
  cao() {
    const c = new Clay(6);
    const straw = (i, v, s) => ([0xcdb074, 0xb99a5e, 0xd9bf86][Math.abs(Math.round(Math.atan2(s, v) * 3) + i) % 3]);
    c.tube([[0, 0, 0], [0, 0.7, 0]], [0.06, 0.06], 0x6f4e3a, 6);
    c.loft([[0.5, 0, 0.2, 0.2], [0.62, 0, 0.27, 0.25], [1.0, 0, 0.3, 0.26], [1.3, 0, 0.24, 0.2], [1.38, 0, 0.1, 0.1]], straw, { axis: 'y', n: 9 });
    c.loft([[0.86, 0, 0.31, 0.275], [0.95, 0, 0.312, 0.275]], 0xa8382c, { axis: 'y', n: 9, caps: false });
    c.tube([[0, 1.18, -0.62], [0, 1.2, 0], [0, 1.18, 0.62]], [0.075, 0.09, 0.075], 0xc2a468, 6);
    for (const k of [1, -1]) c.loft([[1.1, 0, 0.09, 0.09], [1.26, 0, 0.09, 0.09]], 0xa8382c, { axis: 'y', z: k * 0.5, n: 6, caps: false });
    c.loft([[1.4, 0, 0.12, 0.12], [1.5, 0, 0.18, 0.18], [1.66, 0, 0.18, 0.18], [1.76, 0, 0.08, 0.08]], straw, { axis: 'y', n: 8 });
    c.loft([[1.7, 0, 0.34, 0.34], [1.74, 0, 0.32, 0.32], [1.92, 0, 0.03, 0.03]], 0x9c7c46, { axis: 'y', n: 9 });
    c.box([0.175, 1.6, 0], [0.02, 0.02, 0.12], 0x3a2a20);
    return c.geo(1.05);
  },
};
const thingGeo = new Map();
/** 地上捡得到的：大还丹、真气、钱袋、药葫芦。 */
export const LOOT = {
  qian(c) {
    c.loft([[0, 0, 0.15, 0.15], [0.06, 0, 0.22, 0.22], [0.2, 0, 0.21, 0.21], [0.32, 0, 0.09, 0.09], [0.36, 0, 0.1, 0.1], [0.43, 0, 0.14, 0.14]], (i) => (i === 3 ? 0x8c2f24 : 0xc79a45), { axis: 'y', n: 8 });
    for (const [x, z] of [[0.24, 0.14], [0.3, -0.05], [0.18, 0.26]]) c.loft([[0.0, x, 0.075, 0.075], [0.03, x, 0.075, 0.075]], 0xf0c95c, { axis: 'y', z, n: 7 });
  },
  dan(c) {
    c.loft([[0, 0, 0.2, 0.2], [0.05, 0, 0.27, 0.27], [0.11, 0, 0.2, 0.2]], (i) => (i === 1 ? 0xf0d28a : 0x8c5a2a), { axis: 'y', n: 9 });
    c.ball([0, 0.29, 0], 0.2, 0xe2442c, [1, 1, 1], 1);
    c.loft([[0.27, 0, 0.206, 0.206], [0.31, 0, 0.206, 0.206]], 0xffd97a, { axis: 'y', n: 10, caps: false });
    c.ball([0.09, 0.4, 0.09], 0.045, 0xffe9c0, [1, 1, 1], 0);
  },
  qi(c) {
    c.ball([0, 0.3, 0], 0.17, 0x9ff2ea, [1, 1.25, 1], 0);
    c.tube([[0.28, 0.2, 0], [0.18, 0.3, 0.2], [-0.05, 0.36, 0.28], [-0.26, 0.42, 0.1]], [0.004, 0.025, 0.025, 0.003], 0xd6fffa, 4);
    c.tube([[-0.28, 0.2, 0], [-0.18, 0.3, -0.2], [0.05, 0.36, -0.28], [0.26, 0.42, -0.1]], [0.004, 0.025, 0.025, 0.003], 0xd6fffa, 4);
  },
  yao(c) {
    c.ball([0, 0.17, 0], 0.17, 0xc58a3e, [1, 1, 1], 1);
    c.ball([0, 0.38, 0], 0.115, 0xd09a4c, [1, 1, 1], 1);
    c.loft([[0.27, 0, 0.09, 0.09], [0.31, 0, 0.09, 0.09]], 0xb5382c, { axis: 'y', n: 8 });
    c.tube([[0, 0.48, 0], [0.02, 0.56, 0]], [0.035, 0.03], 0x6f4a2c, 6);
    c.box([0.165, 0.17, 0], [0.02, 0.05, 0.15], 0xe8f4e0);
    c.box([0.168, 0.17, 0], [0.02, 0.15, 0.05], 0xe8f4e0);
  },
};
export function lootMesh(kind) {
  const key = 'loot|' + kind;
  if (!thingGeo.has(key)) { const c = new Clay(3); LOOT[kind](c); thingGeo.set(key, c.geo(1.25)); }
  return solid(thingGeo.get(key), matte(0xffffff, { vc: true, glow: { qian: 0x5a3a08, dan: 0x7a1a08, qi: 0x2a8a84, yao: 0x3a2408 }[kind], power: kind === 'qi' || kind === 'dan' ? 1.1 : 0.6 }));
}

/** 旗子：一根竹竿，一面三角旗。userData.cloth 是旗面，跟着风摆。 */
export function flagMesh() {
  const part = (key, make) => {
    if (!thingGeo.has(key)) { const c = new Clay(5); make(c); thingGeo.set(key, c.geo(1)); }
    return solid(thingGeo.get(key), matte(0xffffff, { vc: true }));
  };
  const g = new THREE.Group();
  g.add(part('flagpole', (c) => {
    c.tube([[0, 0, 0], [0, 1.05, 0.01], [0, 2.1, 0]], [0.035, 0.03, 0.024], 0xa98a55, 6);
    c.ball([0, 2.14, 0], 0.055, 0xe6b54c);
    c.loft([[0, 0, 0.16, 0.16], [0.08, 0, 0.1, 0.1]], 0x8b7d74, { axis: 'y', n: 7 });
  }));
  const cloth = new THREE.Group();
  cloth.position.y = 1.72;
  cloth.add(part('flagcloth', (c) => {
    const P = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const s of [0.008, -0.008]) {
      c.quad(P(0.02, 0.34, s), P(0.02, -0.3, s), P(0.42, -0.14, s + 0.03), P(0.42, 0.2, s + 0.03), 0xc23a2a, P(0.2, 0, s * 20));
      c.quad(P(0.42, 0.2, s + 0.03), P(0.42, -0.14, s + 0.03), P(0.86, 0.02, s - 0.01), P(0.86, 0.04, s - 0.01), 0xa82f22, P(0.6, 0, s * 20));
    }
    c.box([0.03, 0.02, 0], [0.03, 0.7, 0.03], 0xe6b54c);
  }));
  g.add(cloth);
  g.userData.cloth = cloth;
  return g;
}

const ringGeo = (() => {
  // 脚下的圈：两段弧，像设计稿里那样
  let g = null;
  return () => {
    if (g) return g;
    const parts = [new THREE.RingGeometry(0.62, 0.67, 24, 1, 0.35, 2.3), new THREE.RingGeometry(0.62, 0.67, 24, 1, 0.35 + Math.PI, 2.3)].map((r) => [r.rotateX(-Math.PI / 2), 0xffffff]);
    return (g = weld(parts));
  };
})();
const ringMat = new Map();
const ringOf = (color) => {
  if (!ringMat.has(color)) ringMat.set(color, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  return ringMat.get(color);
};
const blobMat = () => {
  if (blobMat.m) return blobMat.m;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(30,18,20,.62)');
  g.addColorStop(0.55, 'rgba(30,18,20,.3)');
  g.addColorStop(1, 'rgba(30,18,20,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return (blobMat.m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
};
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** 摆着的东西碎了是什么颜色（人碎出来的是自己衣服和毛的颜色）。 */
const BITS = { tan: [0x9a5b3a, 0xb5382c, 0x7d4630], cao: [0xcdb074, 0xb99a5e, 0xa8382c] };

/** 刀客最多，衣服分三种颜色，免得一片都一样。 */
const variant = (type, id) => (type === 'lou' && id % 3 ? `lou${id % 3}` : type);

export class Actor {
  constructor(view, type, id = 0) {
    this.view = view;
    this.type = type;
    this.id = id;
    this.def = FOES[type] ?? null;
    this.root = new THREE.Group();
    if (things[type]) {
      this.bits = BITS[type];
      if (!thingGeo.has(type)) thingGeo.set(type, things[type]());
      this.mesh = solid(thingGeo.get(type), matte(0xffffff, { vc: true }));
      this.root.add(this.mesh);
      this.tall = type === 'cao' ? 2.0 : 1.15;
    } else {
      this.fig = make(variant(type, id));
      this.bits = this.fig.tones;
      this.root.add(this.fig.root);
      this.anim = new Animator(this.fig);
      this.tall = this.fig.tall * this.fig.size + (this.def?.chief ? 0.42 : type === 'gong' ? 0.34 : type === 'qiang' ? 0.08 : 0.12);
    }
    this.blob = new THREE.Mesh(blobGeo, blobMat());
    this.blob.position.y = 0.022;
    this.blob.scale.setScalar(1.25 * (this.fig?.size ?? 1));
    this.blob.renderOrder = 3;
    this.root.add(this.blob);
    this.badge = null;
    this.yaw = 0;
    this.wantYaw = 0;
    this.turning = 14;
    this.flash = 0;
    this.phase = Math.random();
    this.tick = Math.floor(Math.random() * 3);
    this.cell = -1;
    this.gone = false;
    if (this.def && !this.def.thing) {
      this.badge = new Badge();
      this.badge.s.position.y = Math.min(this.tall, 2.15) + 0.24; // 兔子的耳朵不算
      this.root.add(this.badge.s);
      this.sideBadge = !!this.def.chief; // 头目、掌门个子高，牌子挂在肩膀旁边：顶在头上会跑出画面，放脚前会压住破绽、被前排挡住
    }
  }

  ring(color) {
    if (!color) { if (this.hoop) this.hoop.visible = false; return; }
    if (!this.hoop) {
      this.hoop = new THREE.Mesh(ringGeo(), ringOf(color));
      this.hoop.position.y = 0.035;
      this.hoop.scale.setScalar(this.def?.chief ? 1.3 : 1);
      this.hoop.renderOrder = 3;
      this.root.add(this.hoop);
    }
    this.hoop.visible = true;
    this.hoop.material = ringOf(color);
  }

  /** 照着局面更新：功力、发怒、定住、护体。 */
  sync(f) {
    this.hp = f.hp;
    this.lives = f.lives ?? 0;
    this.mad = f.mad;
    this.stun = f.stun > 0;
    this.poison = f.poison;
    this.ward = f.ward > 0;
    this.open = f.open;
    this.left = f.left ?? 0;
    if (this.anim) {
      this.anim.calm(!f.mad);
      this.anim.still = this.stun;
      if (f.wind > 0) this.anim.hold(WINDUP[this.fig.style] ?? WINDUP.sword, 0.2);
    }
    this.ring(f.mad && !this.stun ? 0xd8452c : this.def?.guest ? 0xffcf5c : null);
    this.show(f.hp, f.mad ? 'mad' : 'calm');
    this.aura();
    if (this.def?.chief) this.gap(f.bare ? 6 : f.open);
  }
  /** 破绽：脚下那一边亮着一道金色的口子，从这边进去伤害翻倍。6：识破了，四面都是。 */
  gap(d) {
    for (const x of this.more ?? []) x.visible = d === 6;
    if (d < 0) { if (this.slit) this.slit.visible = false; return; }
    if (!this.slit) {
      const g = new THREE.BufferGeometry();
      // 一个朝里的箭头加一段弧
      g.setAttribute('position', new THREE.Float32BufferAttribute([0.56, 0, 0, 1.06, 0, -0.36, 1.06, 0, 0.36, 1.12, 0, -0.52, 1.25, 0, -0.56, 1.25, 0, 0.56, 1.12, 0, -0.52, 1.25, 0, 0.56, 1.12, 0, 0.52], 3));
      this.slit = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffcf4a, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      this.slit.position.y = 0.05;
      this.slit.renderOrder = 6;
      this.view.fx.root.add(this.slit);
    }
    this.slit.visible = true;
    this.slitDir = ((d % 6) * Math.PI) / 3;
    if (d === 6 && !this.more) this.more = [1, 2, 3, 4, 5].map((k) => { const x = new THREE.Mesh(this.slit.geometry, this.slit.material); x.rotation.y = (k * Math.PI) / 3; x.renderOrder = 6; this.slit.add(x); return x; });
  }
  show(num, mode, o) { this.badge?.set(num, mode, { ward: this.ward, left: this.left ?? 0, lives: this.lives ?? 0, ...o }); }
  /** 主角头上的功力：pow 眼下，from 起手。 */
  level(pow, from) {
    if (!this.badge) { this.badge = new Badge(); this.badge.s.position.y = Math.min(this.tall, 2.15) + 0.58; this.root.add(this.badge.s); }
    this.badge.set(pow, 'me', { hot: pow > from ? Math.min(8, 1 + Math.round(Math.log2(pow / from) * 1.5)) : 0 });
  }

  /** 毒、定住、护体：身上一点颜色。 */
  aura() {
    const c = this.stun ? 0x7fb4e8 : this.poison > 0 ? 0x7fb04a : null;
    if (!c) { if (this.halo) this.halo.visible = false; return; }
    if (!this.halo) {
      this.halo = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: this.view.fx.soft, transparent: true, depthWrite: false, opacity: 0.6, fog: false }));
      this.halo.scale.setScalar(2);
      this.halo.position.y = 0.03;
      this.halo.renderOrder = 3;
      this.root.add(this.halo);
    }
    this.halo.visible = true;
    this.halo.material.color.set(c);
  }

  at(x, z, y = 0) { this.root.position.set(x, y, z); return this; }
  place(cell) {
    this.cell = cell;
    const B = this.view.B;
    return this.at(B.x[cell], B.z[cell]);
  }
  get pos() { return this.root.position; }
  face(yaw, now = false) {
    this.wantYaw = yaw;
    if (now) { this.yaw = yaw; this.root.rotation.y = yaw; }
  }
  faceCell(cell, now) {
    const B = this.view.B;
    if (cell !== this.cell) this.face(Math.atan2(-(B.z[cell] - B.z[this.cell]), B.x[cell] - B.x[this.cell]), now);
  }
  faceDir(d, now) { this.face((d * Math.PI) / 3, now); }

  /** 挪到一格。style: run 跑 / hop 跳 / slide 被顶过去 / blink 一闪。 */
  async go(cell, { style = 'run', sec = 0.26 } = {}) {
    const B = this.view.B, C = this.view.clock;
    const x0 = this.pos.x, z0 = this.pos.z, x1 = B.x[cell], z1 = B.z[cell];
    this.cell = cell;
    const far = Math.hypot(x1 - x0, z1 - z0);
    if (style === 'blink') {
      this.view.fx.puff(this.pos, { n: 7, color: 0x4a4252, s: 0.22, a: 0.7 });
      await C.run(0.09, (u) => this.root.scale.set(1 - u * 0.9, 1 + u * 0.4, 1 - u * 0.9));
      this.at(x1, z1);
      this.view.fx.puff(this.pos, { n: 7, color: 0x4a4252, s: 0.22, a: 0.7 });
      await C.run(0.12, (u) => this.root.scale.set(0.1 + u * 0.9, 1.4 - u * 0.4, 0.1 + u * 0.9), ease.back);
      this.root.scale.set(1, 1, 1);
      return;
    }
    if (this.anim && style === 'run') this.anim.run();
    let last = 0;
    const lift = style === 'hop' ? 0.55 + far * 0.16 : 0;
    await C.run(sec, (u) => {
      this.at(x0 + (x1 - x0) * u, z0 + (z1 - z0) * u, Math.sin(u * Math.PI) * lift);
      this.anim?.advance((u - last) * far);
      last = u;
    }, style === 'slide' ? ease.out : style === 'hop' ? ease.lin : ease.quad);
    if (this.anim && style === 'run' && this.anim.state === 'run') this.anim.idle(0.12);
  }

  /** 登场：从高处翻下来。 */
  async enter(delay = 0) {
    const C = this.view.clock;
    this.root.visible = false;
    await C.wait(delay);
    this.root.visible = true;
    const { x, z } = this.pos;
    if (!this.fig) {
      await C.run(0.3, (u) => this.at(x, z, (1 - u) * 3), ease.bounce);
      return;
    }
    const hx = (Math.random() - 0.5) * 2, hz = -2.4;
    if (this.badge) this.badge.s.visible = false;
    await C.run(0.34, (u) => {
      this.at(x + hx * (1 - u), z + hz * (1 - u), 2.6 * (1 - u) * (1 + u * 1.2));
    });
    this.at(x, z);
    if (this.badge) this.badge.s.visible = true;
    this.view.fx.puff(this.pos, { n: 5, s: 0.13 });
    this.squash(0.18);
  }
  squash(sec = 0.16) {
    return this.view.clock.run(sec, (u) => { const k = Math.sin(u * Math.PI) * 0.16; this.root.scale.set(1 + k, 1 - k, 1 + k); });
  }

  struck() { this.anim?.hold(STRUCK[this.fig.style], 0.04); this.flash = 1; }
  hit(dirYaw) {
    this.flash = 1;
    if (this.anim) {
      const a = wrap(dirYaw - this.yaw);
      this.anim.flinch(1, [Math.cos(a), -Math.sin(a)]);
      if (this.anim.state === 'hold' && !(this.anim.held === this.anim.poses.get(WINDUP.sword))) this.anim.idle(0.2);
    } else this.view.clock.run(0.3, (u) => { this.mesh.rotation.z = Math.sin(u * Math.PI * 3) * 0.2 * (1 - u); });
  }

  /** 倒下。dir：力道往哪去（弧度），k：多重。 */
  async fall(dir, k = 1) {
    if (this.gone) return;
    this.gone = true;
    this.unbrand?.();
    this.unbrand = null;
    const C = this.view.clock, fx = this.view.fx;
    this.ring(null);
    if (this.halo) this.halo.visible = false;
    if (this.badge) this.badge.s.visible = false;
    const d = { x: Math.cos(dir), z: -Math.sin(dir) };
    fx.burst(this.pos, this.bits, d, k);
    if (!this.fig) {
      this.root.visible = false;
      return;
    }
    this.flash = 1;
    const x = this.pos.x, z = this.pos.z;
    // 朝着力道来的方向往后仰：先转过去面对刀来的方向
    this.face(dir + Math.PI);
    this.turning = 30;
    this.anim.hold(DOWN[this.fig.style], 0.16);
    const far = 0.7 * k, up = 0.5 + 0.28 * k;
    await C.run(0.34, (u) => this.at(x + d.x * far * u, z + d.z * far * u, Math.sin(u * Math.PI * 0.86) * up * (1 - u * 0.2)));
    fx.puff(this.pos, { n: 4, s: 0.13 });
    await C.run(0.3, (u) => this.fig.setOpacity(1 - u));
    this.root.visible = false;
  }

  update(dt, real) {
    if (!this.root.visible) return;
    const t = this.view.stage.time;
    const dy = wrap(this.wantYaw - this.yaw);
    if (Math.abs(dy) > 0.001) {
      this.yaw += dy * (1 - Math.exp(-this.turning * dt));
      this.root.rotation.y = this.yaw;
    }
    if (this.hoop?.visible) this.hoop.rotation.y = t * 0.8 + this.phase * 6 - this.yaw;
    if (this.slit?.visible) {
      const k = 1 + Math.sin(t * 5) * 0.06;
      this.slit.position.set(this.pos.x, 0.05, this.pos.z);
      this.slit.rotation.y = this.slitDir;
      this.slit.scale.set(k, 1, k);
      this.slit.material.opacity = 0.75 + 0.25 * Math.sin(t * 5);
      if (this.gone) this.slit.visible = false;
    }
    if (this.badge?.s.visible) {
      this.badge.update(real);
      if (this.sideBadge) {
        // 朝着场子中间那一侧；手机横着的时候上面没地方，挂在胸前
        const S = this.view.stage, port = S.portrait, a = this.yaw + (port ? Math.PI / 2 : 0), flat = !port && S.h < 480;
        const k = flat ? 0 : (port ? this.pos.z : this.pos.x) > 0.1 ? -0.88 : 0.88;
        this.badge.s.position.set(Math.cos(a) * k, this.tall * (flat ? 0.45 : 0.62), Math.sin(a) * k);
      }
    }
    if (this.flash > 0 || this.lit) {
      this.flash = Math.max(0, this.flash - dt * 8);
      if (this.fig) this.fig.setFlash(this.flash * this.flash * 0.75, 0xfff1d8);
      this.lit = this.flash > 0;
    }
    // 站着不动的人隔两帧才更新一次骨架，人多的时候省一半
    if (this.anim) {
      this.acc = (this.acc ?? 0) + dt;
      const lazy = this.anim.state === 'idle' && this.anim._fade >= 1 && this.anim._flinch < 0.01 && !this.hero;
      if (!lazy || ++this.tick % 3 === 0) {
        this.anim.update(this.acc);
        this.acc = 0;
      }
    }
  }
  dispose() {
    this.root.removeFromParent();
    if (this.slit) { this.slit.removeFromParent(); this.slit.geometry.dispose(); this.slit.material.dispose(); }
    this.badge?.s.material.dispose();
    this.fig?.dispose();
  }
}
