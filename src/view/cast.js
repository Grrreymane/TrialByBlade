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

  // 刀客 猴 / 枪手 戴斗笠的狼 / 弓手 兔 / 盾卫 龟 / 火药郎 鼠 / 力士 熊 / 刺客 黑猫 / 郎中 羊 / 铁甲 牛 / 头目 野猪
  lou: { beast: 'wolf', style: 'sword', scale: 1.08, bob: true, head: 1, dye: cloth(0x7d8a4e, 0.75, 1.25), fur: 0xe0a878, furSat: 0.2, pants: pants(0x5a4636), arms: arms('saber', 1.15), wear: wear({ head: ['monkey'], hat: ['band', { hex: 0xa8402f }] }) },
  lou1: { beast: 'wolf', style: 'sword', scale: 1.08, bob: true, head: 1, dye: cloth(0xb07a3a, 0.8, 1.35), fur: 0xd09a78, furSat: 0.2, pants: pants(0x4c4a4e), arms: arms('saber', 1.15), wear: wear({ head: ['monkey', { fur: 0x6b4a34 }], hat: ['band', { hex: 0x3f5f6a }] }) },
  lou2: { beast: 'wolf', style: 'sword', scale: 1.08, bob: true, head: 1, dye: cloth(0x6a6f8a, 0.45, 1.25), fur: 0xe4b48a, furSat: 0.2, pants: pants(0x5a4640), arms: arms('saber', 1.15), wear: wear({ head: ['monkey', { fur: 0x9a6b44, face: 0xe4b99a }], hat: ['band', { hex: 0xc9a24a }] }) },
  qiang: { beast: 'wolf', scale: 1.1, dye: cloth(0x44698a, 0.75, 1.2), fur: 0xd8c6b0, furSat: 0.6, pants: pants(0x4a4f5e), wear: wear({ hat: ['straw', { y: 0.27, r: 0.3 }] }) },
  gong: { beast: 'fox', scale: 1.16, bob: true, head: 1, dye: cloth(0xa05a78, 0.7, 1.9), fur: 0xf6ece0, furSat: 0.1, pants: pants(0x6a5668, 7), wear: wear({ head: ['rabbit'], big: 1.15 }) },
  dun: { beast: 'wolf', style: 'sword', scale: 1.08, wide: 1.12, bob: true, head: 1, dye: cloth(0xb08a3c, 0.85, 1.35), fur: 0xaeca94, furSat: 0.1, pants: pants(0x55583e), arms: arms('saber', 0.8), wear: wear({ head: ['turtle'], gear: [['shell']], shield: true }) },
  huo: { beast: 'wolf', style: 'sword', scale: 1.0, bob: true, head: 1, dye: cloth(0xd07a2a, 1.05, 1.7), fur: 0xe2d6ca, furSat: 0.15, pants: pants(0x5a4a44), arms: arms('bomb'), wear: wear({ head: ['rat'], gear: [['pack']] }) },
  chui: { beast: 'tiger', scale: 1.24, wide: 1.1, bob: true, head: 1, dye: cloth(0xa86a3a, 1.35, 2.2), fur: 0xa87850, furSat: 0, pants: pants(0x4a4038, 12), arms: arms('mace'), wear: wear({ head: ['bear'], big: 1.2 }) },
  ci: { beast: 'wolf', style: 'sword', scale: 1.02, head: 1, dye: cloth(0x4b4366, 0.6, 0.62), fur: 0x6a6474, furSat: 0.1, pants: pants(0x35323f), arms: arms('dagger'), wear: wear({ head: ['cat'], gear: [['scarf', { hex: 0x9a3038 }]] }) },
  yi: { beast: 'fox', style: 'bow', scale: 1.1, bob: true, head: 1, dye: cloth(0x4f9a86, 0.75, 2.6), fur: 0xf0e4ca, furSat: 0.1, pants: pants(0x7a7460, 7), arms: arms('staff'), wear: wear({ head: ['goat'], gear: [['basket']] }) },
  jia: { beast: 'tiger', scale: 1.2, wide: 1.06, bob: true, head: 1, dye: cloth(0x6a5a50, 0.7, 1.5), fur: 0x8a6a55, furSat: 0, pants: pants(0x4d4a4c, 12), arms: arms('axe'), wear: wear({ head: ['ox'], gear: [['pads'], ['plate']] }) },
  tou: { beast: 'tiger', scale: 1.44, wide: 1.06, bob: true, head: 1, dye: cloth(0x8c3428, 1.5, 1.5), fur: 0x7a6660, furSat: 0, pants: pants(0x3f3436, 12), arms: arms('broad'), wear: wear({ head: ['boar'], gear: [['pads', { hex: 0x5a3a30 }]], cape: 0x9c3529, big: 1.2 }) },
  // 掌门：周定岳 狮，陆听弦 鹿，柳疏风 鹤
  zhou: { beast: 'wolf', scale: 1.54, wide: 1.1, head: 1, dye: cloth(0xa03828, 1.0, 1.25), fur: 0xffcf88, furSat: 0.15, pants: pants(0x5a3a2c), wear: wear({ head: ['lion'], gear: [['pads', { hex: 0x7a3a2a, rim: 0xd9a94a }], ['plate', { hex: 0x5c4038, rim: 0xd9a94a }]], cape: 0x8c2f24, big: 1.12 }) },
  lu: { beast: 'fox', scale: 1.54, bob: true, head: 1, dye: cloth(0x4a5aa0, 0.85, 2.6), fur: 0xd2ab80, furSat: 0.15, pants: pants(0x3f4560, 8), wear: wear({ head: ['deer'], cape: 0x505c8c, big: 1.1 }) },
  liu: { beast: 'tiger', scale: 1.44, wide: 0.94, bob: true, head: 1, dye: cloth(0xaec2cc, 0.22, 8.5), fur: 0xffffff, furSat: 0, pants: pants(0x3c4650, 14), wear: wear({ head: ['crane'], cape: 0xe9ece9, big: 1.2 }) },

  // 路上遇见的人：掌柜、庙祝、老乞丐、庄家、采药人
  shopman: { beast: 'wolf', style: 'sword', scale: 1.06, bob: true, head: 1, dye: cloth(0x3f6f6a, 0.8, 1.5), fur: 0xe2d6ca, furSat: 0.15, pants: pants(0x4a4640), arms: arms('none'), wear: wear({ head: ['rat'], hat: ['cap', { hex: 0x2f4a4a, y: 0.26, r: 0.115 }] }) },
  monk: { beast: 'fox', style: 'bow', scale: 1.14, bob: true, head: 1, dye: cloth(0xc98a3a, 0.9, 3.0), fur: 0xf0e4ca, furSat: 0.1, pants: pants(0x7a5a3a, 7), arms: arms('none'), wear: wear({ head: ['goat'] }) },
  beggar: { beast: 'fox', style: 'bow', scale: 1.08, bob: true, head: 1, dye: cloth(0x8a7a60, 0.5, 1.5), fur: 0xc8bcae, furSat: 0.1, pants: pants(0x5f564a, 7), arms: arms('staff'), wear: wear({ head: ['monkey', { fur: 0x9a938a, face: 0xd8b49a }] }) },
  dealer: { beast: 'wolf', style: 'sword', scale: 1.08, head: 1, dye: cloth(0x8a2f3a, 1.0, 1.1), fur: 0x6a6474, furSat: 0.1, pants: pants(0x35323f), arms: arms('none'), wear: wear({ head: ['cat', { eye: 0xf0d060 }], hat: ['band', { hex: 0xc79a45, y: 0.235, r: 0.128, x: 0.02 }] }) },
};
Object.assign(LOOKS, { tu: LOOKS.tou, ye: { ...LOOKS.ci, scale: 1.34 }, shan: { ...LOOKS.jia, scale: 1.5 }, gu: LOOKS.lou1, zei: { ...LOOKS.shopman, scale: 1.0 } });
export const make = (look) => new Figure(typeof look === 'string' ? LOOKS[look] : look);
