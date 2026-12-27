// 谁长什么样：三个主角用设计稿的整套造型；敌人借这三个身子，换头、换毛色衣色、换兵器、加披挂。
import { THREE, solid } from './mat.js';
import { Figure } from './figure.js';
import { Clay, HEADS, HATS, ARMS, GEAR, shield, clayMaterial } from './heads.js';

const hue = (hex) => {
  const h = {};
  new THREE.Color(hex).getHSL(h, THREE.SRGBColorSpace);
  return h.h;
};
/** 衣服染成某个颜色：sat、val 是相对原来那件的倍数。 */
const cloth = (hex, sat = 1, val = 1) => ({ hue: hue(hex), sat, val });

const cache = new Map();
const shape = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
const clayOf = (fig) => {
  if (!fig._mats.has('clay')) fig._mats.set('clay', clayMaterial());
  return fig._mats.get('clay');
};
const hang = (fig, bone, key, make, at = [0, 0, 0]) => {
  const m = solid(shape(key, make), clayOf(fig), { at });
  fig.joints[bone].add(m);
  return m;
};

/** 换兵器：arms('saber')。握点沿用身子原来的那个。 */
const arms = (kind, k) => (fig, at) => {
  const info = {};
  const geo = shape(`arms|${kind}|${k ?? ''}`, () => {
    const c = new Clay(5).as('cloth');
    const r = ARMS[kind](c, k);
    const g = c.geo();
    g.userData = r;
    return g;
  });
  Object.assign(info, geo.userData);
  const g = new THREE.Group();
  g.add(solid(geo, clayOf(fig)));
  g.position.copy(at);
  g.userData = { ...info, hold: { at, brace: 0.2 }, setPull() {} };
  fig.weapon = g;
  fig.bothHands = false;
  fig.joints[fig.style === 'bow' ? 'handL' : 'handR'].add(g);
};

/** 头、帽子、披挂。o: {head:[种类, 选项], big 头放大, hat:[…], gear:[[名字, 选项]…], shield, cape} */
const wear = (o) => (fig) => {
  const j = fig.joints;
  if (o.head) {
    const [kind, opt] = o.head;
    const k = o.big ?? 1.2;
    hang(fig, 'head', `head|${kind}|${JSON.stringify(opt ?? 0)}|${k}|${JSON.stringify(o.hat ?? 0)}`, () => {
      const c = new Clay(3);
      HEADS[kind](c, opt);
      if (o.hat) HATS[o.hat[0]](c.as(o.hat[0] === 'straw' ? 'leaf' : 'cloth'), o.hat[1]);
      return c.geo(k, o.headAt ?? [0, 0, 0]);
    });
  } else if (o.hat) hang(fig, 'head', `hat|${JSON.stringify(o.hat)}`, () => { const c = new Clay(3).as(o.hat[0] === 'straw' ? 'leaf' : 'cloth'); HATS[o.hat[0]](c, o.hat[1]); return c.geo(1); });
  const S = { x: j.shoulderR.position.x, y: j.shoulderR.position.y, z: Math.abs(j.shoulderR.position.z) };
  for (const [name, opt] of o.gear ?? []) hang(fig, 'torso', `gear|${name}|${JSON.stringify(opt ?? 0)}|${S.y.toFixed(3)}|${S.z.toFixed(3)}`, () => { const c = new Clay(9).as({ shell: 'bone', basket: 'leaf' }[name] ?? 'cloth'); GEAR[name](c, S, opt); return c.geo(); });
  if (o.shield) {
    // 盾挡在身前偏左
    const m = hang(fig, 'torso', 'shield', () => shield(new Clay(4).as('lacquer')).geo(1.05), [0.36, S.y - 0.3, -0.2]);
    m.rotation.set(0, -1.25, 0.1, 'YXZ');
  }
  if (o.cape) {
    // 披风：一块几折的布，挂在 cloak 关节上，跟着动向飘（figure.js 的 _dangle）
    j.cloak = new THREE.Group();
    j.cloak.position.set(S.x - 0.13, S.y + 0.02, 0);
    j.torso.add(j.cloak);
    const geo = shape(`cape|${o.cape}|${S.z.toFixed(3)}`, () => {
      const c = new Clay(8).as('cloth');
      const rows = [[0, S.z * 0.72, 0], [-0.3, S.z * 1.1, -0.09], [-0.68, S.z * 1.3, -0.12], [-1.02, S.z * 1.42, -0.2]];
      const n = 6;
      const p = (r, k) => new THREE.Vector3(rows[r][2] - (k % 2 ? 0.05 : 0) * (r ? 1 : 0.3), rows[r][0] - (r === 3 ? (k % 2 ? 0.07 : 0) : 0), (k / n - 0.5) * 2 * rows[r][1]);
      for (let r = 0; r < 3; r++) for (let k = 0; k < n; k++) c.quad(p(r, k), p(r, k + 1), p(r + 1, k + 1), p(r + 1, k), k % 2 ? o.cape : new THREE.Color(o.cape).multiplyScalar(0.84).getHex(), new THREE.Vector3(1, p(r, k).y, 0));
      return c.geo();
    });
    j.cloak.add(solid(geo, clayOf(fig)));
  }
};

const pants = (hex, k = 9) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
export const LOOKS = {
  tiger: { body: 'tiger', scale: 1.28 },
  wolf: { body: 'wolf', scale: 1.24 },
  fox: { body: 'fox', scale: 1.3 },

  // 刀客 猴（三种毛色衣色）、枪手 斗笠黄犬、弓手 兔、盾卫 龟、火药郎 鼠、力士 熊、刺客 黑猫、郎中 羊、铁甲 牛
  lou: { body: 'lou', scale: 1.13 },
  lou1: { body: 'lou', scale: 1.13, pal: { cloth: 'a5804c', cloth2: '927040', sash: '4f5a5e', sash2: '434d52', band: '486a74', band2: '3e5c66', fur: '5f4634', fur2: '503a2b' } },
  lou2: { body: 'lou', scale: 1.13, pal: { cloth: '737a8c', cloth2: '656b7c', sash: '8a6a3a', sash2: '7a5c32', band: 'c79a4a', band2: 'b0873e', fur: '94694a', fur2: '7f583d' } },
  qiang: { body: 'qiang', scale: 1.1 },
  gong: { body: 'gong', scale: 1.14 },
  dun: { body: 'dun', scale: 1.16 },
  huo: { body: 'huo', scale: 1.16 },
  chui: { body: 'chui', scale: 1.14 },
  ci: { body: 'ci', scale: 1.12 },
  yi: { body: 'yi', scale: 1.1 },
  jia: { body: 'jia', scale: 1.12 },
  // 飞贼 黄鼠狼、鼓手 獾
  zei: { body: 'zei', scale: 1.14 },
  gu: { body: 'gu', scale: 1.16 },
  // 对头：屠三刀 野猪、夜无声 黑豹、铁山 犀牛
  tu: { body: 'tu', scale: 1.2 },
  ye: { body: 'ye', scale: 1.2 },
  shan: { body: 'shan', scale: 1.22 },
  // 掌门：周定岳 狮、陆听弦 鹿、柳疏风 鹤
  zhou: { body: 'zhou', scale: 1.28 },
  lu: { body: 'lu', scale: 1.26 },
  liu: { body: 'liu', scale: 1.24 },

  // 路上遇见的人：掌柜、庙祝、老乞丐、庄家
  shopman: { body: 'shopman', scale: 1.16 },
  monk: { body: 'yi', scale: 1.1, pal: { cloth: 'b98a4c', cloth2: 'a4783f', trim: '7c3a2e', sash: '6b4a36', sash2: '5a3d2c', fur: 'd8cfc2', horn: '8a7a68', horn2: '6c5e50' } },
  beggar: { body: 'lou', scale: 1.08, style: 'bow', arms: 'staff', pal: { cloth: '8a7d66', cloth2: '776b56', trim: '6d5f4a', sash: '5d5244', sash2: '4f463a', fur: '9a938a', fur2: '857e76', face: 'd8b49a', face2: 'c49f86', band: '7a6a52', band2: '695b46', pants: '62584a', pants2: '534a3e', gourd: 'c9913f', cord: 'c8b48c', red: 'a8402f', wood: '6e5138', grip: '5a4636' } },
  dealer: { body: 'ci', scale: 1.12, arms: 'none', pal: { cloth: '8f3440', cloth2: '7a2c36', trim: 'd0a552', sash: 'c79a45', sash2: 'ae863a', scarf: 'c79a45', scarf2: 'ae863a', fur: 'd8b48c', fur2: '8a5a3c', ear: 'd99c8c', iris: '6fae6a', pants: '3d3438', pants2: '332b2f', wrap: '6b4a44', wrap2: '5c3f3a', leather: '4a3a38' } },
};
export const make = (look) => new Figure(typeof look === 'string' ? LOOKS[look] : look);
