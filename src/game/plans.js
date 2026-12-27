// 每一场怎么摆：棋盘上的石头和坑、来些什么人、多硬、多凶。lv 是一路上的第几场难度（每章 0～5，第二章从 6 起…）。
import { board } from './hex.js';
import { stream } from './rng.js';
import { FLOOR, ROCK, PIT } from './battle.js';

export const W = 8, H = 5;
export const START = 16; // 主角起手站的格子（中间一排靠一头）
export const CENTER = 18; // 围攻：站在当中

/** 体力从 lo 到 hi 都有，小的多一点，大的少一点：小的垫脚，大的要一路斩上去才够得着。 */
export const hpTable = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, 1 - (0.65 * i) / (hi - lo)]);

/** 每一场难度一行：体力从几到几、场上几个人、斩够几个、每回合新发怒几个。一章五层加掌门。 */
const LV = [
  [1, 6, 12, 15, [1, 2, 2]], [1, 7, 13, 18, [2, 2, 3]], [1, 8, 14, 20, [2, 3, 3]], [1, 9, 14, 21, [3, 3, 3]], [1, 10, 14, 22, [3, 3, 4]], [1, 6, 10, 0, [2, 2, 2]],
  [2, 11, 14, 25, [3, 4, 4]], [2, 13, 15, 26, [4, 4, 4]], [3, 14, 15, 27, [4, 4, 5]], [3, 15, 15, 28, [4, 5, 5]], [4, 16, 15, 29, [4, 5, 5]], [2, 10, 11, 0, [3, 3, 3]],
  [6, 19, 16, 30, [5, 5, 5]], [6, 21, 16, 31, [5, 5, 6]], [7, 23, 16, 32, [5, 6, 6]], [8, 25, 17, 33, [6, 6, 6]], [9, 27, 17, 34, [6, 6, 7]], [6, 18, 12, 0, [3, 4, 4]],
];
/** 每一场来些什么人：头一章每一场都多认识一种。 */
const FOLK = [
  [['lou', 7], ['qiang', 1]],
  [['lou', 6], ['qiang', 2], ['gong', 1]],
  [['lou', 6], ['qiang', 2], ['gong', 1], ['ci', 2]],
  [['lou', 6], ['qiang', 2], ['gong', 1], ['ci', 1], ['dun', 2]],
  [['lou', 6], ['qiang', 2], ['gong', 2], ['ci', 2], ['dun', 1], ['chui', 1]],
  [['lou', 6], ['qiang', 1]],
  [['lou', 6], ['qiang', 2], ['ci', 1], ['huo', 2]],
  [['lou', 6], ['qiang', 2], ['gong', 2], ['huo', 1], ['ci', 2]],
  [['lou', 6], ['dun', 2], ['gong', 2], ['huo', 2], ['chui', 1], ['qiang', 1]],
  [['lou', 6], ['qiang', 2], ['ci', 2], ['yi', 1], ['dun', 2], ['huo', 1]],
  [['lou', 6], ['qiang', 2], ['gong', 2], ['ci', 1], ['chui', 1], ['huo', 2], ['yi', 1]],
  [['lou', 6], ['gong', 1], ['qiang', 1]],
  [['lou', 5], ['jia', 2], ['qiang', 2], ['gong', 2]],
  [['lou', 5], ['jia', 2], ['ci', 2], ['huo', 2], ['yi', 1]],
  [['lou', 5], ['jia', 2], ['dun', 2], ['chui', 1], ['gong', 2], ['yi', 1], ['qiang', 1]],
  [['lou', 5], ['jia', 2], ['ci', 2], ['chui', 1], ['huo', 2], ['qiang', 2]],
  [['lou', 5], ['jia', 2], ['ci', 2], ['chui', 1], ['huo', 1], ['gong', 2], ['yi', 1], ['dun', 1]],
  [['lou', 6], ['qiang', 1], ['ci', 1]],
];
export const BOSS = [
  { type: 'zhou', hp: 46, name: '周定岳', title: '一杆枪，划断你的路' },
  { type: 'lu', hp: 130, name: '陆听弦', title: '箭落在你最想停的地方' },
  { type: 'liu', hp: 320, name: '柳疏风', title: '他也只画一笔' },
];
/** 每一章的对头。体力一章只有这么多：上一回砍掉的，下一回见面还是少着。 */
export const RIVAL = [
  { type: 'tu', hp: 26, name: '屠三刀', title: '敢来砸场子？' },
  { type: 'ye', hp: 74, name: '夜无声', title: '你身后有人' },
  { type: 'shan', hp: 190, name: '铁山', title: '此路不通' },
];

/** 场面：每一场都有一样不同的东西。 */
export const SCENES = {
  jiu: { name: '酒坛', line: '一碰就炸，炸得到人，也炸得到你' },
  qi: { name: '旗阵', line: '一笔连过三面旗，绝学立刻攒满' },
  zei: { name: '飞贼', line: '背着银子，四回合后溜走' },
  gu: { name: '擂鼓', line: '鼓不停，怒气不停。斩了鼓手，全场泄气' },
  wei: { name: '围攻', line: '他们把你围在当中' },
  leng: { name: '冷箭', line: '墙外有人放箭，挡在线上的都躲不过' },
  ta: { name: '塌崖', line: '裂开的石板，下一回合就掉下去' },
};
const POOL = [['jiu', 'qi', 'zei', 'gu', 'wei'], ['gu', 'zei', 'leng', 'qi', 'jiu', 'wei'], ['ta', 'gu', 'leng', 'zei', 'qi', 'wei', 'jiu']];
/** 这一章里第 i 场是什么场面：先打乱，再一个个往下发，同一章里尽量不重样。 */
export function scenesOf(R, ch) {
  const a = POOL[ch].slice();
  for (let i = a.length - 1; i > 0; i--) { const j = R.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  if (ch === 0) { const k = a.indexOf('jiu'); [a[0], a[k]] = [a[k], a[0]]; } // 第一场先给个热闹又好懂的
  return a;
}

/** 赏格：打之前就说好的彩头，做到了另有赏。 */
export const BOUNTY = {
  lian: { name: (n) => `一笔斩 ${n} 个`, ok: (s, n) => s.best >= n, bad: () => false },
  kuai: { name: (n) => `${n} 笔内打完`, ok: (s, n) => s.over === 'win' && s.turn <= n, bad: (s, n) => s.turn > n || (s.turn === n && s.over === 'lose') },
  wu: { name: () => '一下不挨', ok: (s) => s.over === 'win' && s.hurt === 0, bad: (s) => s.hurt > 0 },
};

/** 重天：一重一重叠上去。 */
export const HEAT = [
  null,
  { text: '敌人体力多一成', hp: 0.1 },
  { text: '每场多斩三个', target: 3 },
  { text: '每回合多一个人发怒', mad: 1 },
  { text: '头目、掌门体力多一成半', chief: 0.15 },
  { text: '体力上限少一点', max: -1 },
  { text: '敌人体力再多一成', hp: 0.1 },
  { text: '客栈少回一点体力', heal: -1 },
  { text: '不能悔棋', undo: -1 },
];
/** 入门：给刚上手的朋友。敌人软一点、怒得慢一点，体力多两点，虚实直接亮给你看。 */
export const EASY = { text: '敌人软一点，体力多两点，虚招直接看破', hp: -0.15, target: -3, mad: -1, chief: -0.15, max: 2, open: 1 };
/** 到第 n 重为止，一共加了多少。-1 是入门。 */
export function heatSum(n) {
  const o = { hp: 0, target: 0, mad: 0, chief: 0, max: 0, heal: 0, undo: 0, open: 0 };
  if (n < 0) { for (const k in EASY) if (k !== 'text') o[k] = EASY[k]; return o; }
  for (let i = 1; i <= Math.min(n, HEAT.length - 1); i++) for (const k in HEAT[i]) if (k !== 'text') o[k] += HEAT[i][k];
  return o;
}

/**
 * 地形：kong 空场，lin 一根根石头隔着，jing 当中一口池子，qiao 两边断开、当中一条窄路。
 * 剩下的格子总连成一片，主角身边不堵。
 */
export const SHAPES = ['kong', 'lin', 'jing', 'qiao'];
export function terrain(R, shape = 'kong', start = START) {
  const B = board(W, H);
  const ok = (terr) => {
    const seen = new Set([start]), q = [start];
    while (q.length) {
      const c = q.pop();
      for (let d = 0; d < 6; d++) { const m = B.next(c, d); if (m >= 0 && terr[m] === FLOOR && !seen.has(m)) { seen.add(m); q.push(m); } }
    }
    return seen.size === terr.filter((t) => t === FLOOR).length;
  };
  for (let tries = 0; tries < 80; tries++) {
    const terr = new Array(B.n).fill(FLOOR);
    const put = (c, t) => { if (c >= 0 && B.dist(c, start) >= 2) terr[c] = t; };
    if (shape === 'lin') {
      const n = 5 + R.int(2), at = [];
      for (let k = 0; k < 40 && at.length < n; k++) { const c = R.int(B.n); if (B.dist(c, start) >= 2 && at.every((x) => B.dist(x, c) >= 2)) at.push(c); }
      for (const c of at) put(c, ROCK);
    } else if (shape === 'jing') {
      const mid = R.pick([19, 20, 26, 11]), d = R.int(6);
      for (const c of [mid, B.next(mid, d), B.next(mid, (d + 1) % 6)]) put(c, PIT);
      put(R.int(B.n), ROCK);
    } else if (shape === 'qiao') {
      const x = 3 + R.int(3);
      for (const [row, n] of [[0, 2], [1, 1], [3, 1], [4, 2]]) for (let k = 0; k < n; k++) for (let c = 0; c < B.n; c++) if (B.r[c] === row && Math.abs(B.x[c] - Math.sqrt(3) * (x + k - (W - 1) / 2)) < 0.9) { put(c, PIT); break; }
      put(R.int(B.n), ROCK);
    } else for (let k = 1 + R.int(2); k > 0; k--) put(R.int(B.n), R.chance(0.3) ? PIT : ROCK);
    if (ok(terr)) return terr;
  }
  return new Array(B.n).fill(FLOOR);
}

/**
 * kind: battle / elite / boss。depth：这一章的第几层（0～4）。heat：重天，-1 是入门。
 * o: {scene 场面, rival 对头 {hp, max}（这一场他会来）, chief 对头当头目 {hp, max}, hero}
 */
export function planFor(kind, ch, depth, heat, rng, o = {}) {
  const R = stream(rng);
  const lv = ch * 6 + (kind === 'boss' ? 5 : Math.min(4, depth));
  const hot = heatSum(heat);
  const [lo, hi, crowd, target, mad] = LV[lv];
  const hard = (x) => Math.max(1, Math.round(x * (1 + hot.hp)));
  const scene = kind === 'battle' ? o.scene ?? '' : '';
  const start = scene === 'wei' ? CENTER : START;
  const shape = kind === 'boss' || scene === 'wei' || scene === 'ta' ? 'kong' : R.pick(SHAPES);
  const terr = terrain(R, shape, start);
  const plan = {
    items: true, goal: 'count', target: target + hot.target, crowd: crowd + (scene === 'wei' ? 3 : 0), flow: 5 + ch, table: FOLK[lv], hp: hpTable(hard(lo), hard(hi)),
    mad: mad.map((x, i) => Math.max(1, x + hot.mad + (scene === 'wei' && i === 0 ? 1 : 0))), scene, open: hot.open > 0,
  };
  if (scene === 'jiu') {
    const at = [];
    for (let k = 0; k < 60 && at.length < 5; k++) { const c = R.int(terr.length); if (terr[c] === FLOOR && board(W, H).dist(c, start) >= 2 && at.every((x) => board(W, H).dist(x, c) >= 2)) at.push(c); }
    plan.fixed = at.map((c) => ['tan', c, 1]);
  }
  if (kind === 'battle') {
    plan.bounty = [['lian', LIAN[ch] + (depth > 2 ? 1 : 0)], R.chance(0.5) ? ['kuai', KUAI[ch]] : ['wu', 0]];
    if (o.rival) plan.rival = { type: RIVAL[ch].type, hp: o.rival.hp, max: o.rival.max, turn: 2, part: Math.ceil(o.rival.max / 4) };
  }
  if (kind === 'elite') Object.assign(plan, { goal: 'chief', crowd: crowd - 2, chief: { type: RIVAL[ch].type, ...(o.chief ?? { hp: RIVAL[ch].hp, max: RIVAL[ch].hp }) } });
  if (kind === 'boss') {
    const hp = Math.round(BOSS[ch].hp * (1 + hot.chief));
    Object.assign(plan, { goal: 'chief', chief: { type: BOSS[ch].type, hp, max: hp } });
    if (o.rival) plan.rival = { type: RIVAL[ch].type, hp: o.rival.hp, max: o.rival.max, turn: 3, part: 1e9 };
  }
  return { w: W, h: H, terr, start, plan };
}
const LIAN = [5, 6, 7], KUAI = [4, 5, 5]; // 赏格：一笔斩几个、几笔内打完
