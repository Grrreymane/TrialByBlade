// 每一场怎么摆：棋盘上的石头和坑、来些什么人、多硬、多凶。lv 是一路上的第几场难度（每章 0～5，第二章从 6 起…）。
import { board } from './hex.js';
import { stream } from './rng.js';
import { FLOOR, ROCK, PIT } from './battle.js';

export const W = 8, H = 5;
export const START = 16; // 主角起手站的格子（中间一排靠一头）
export const CENTER = 18; // 围攻：站在当中

/**
 * 每一场难度一行：这一场的人按多少修为来配（四档见 LADDER）、场上几个人、斩够几个、每回合新发怒几个。
 * 一章五层加掌门。
 */
const LV = [
  [3, 12, 16, [1, 1, 2]], [4, 13, 20, [1, 2, 2]], [5.5, 13, 22, [2, 2, 3]], [6.5, 14, 24, [2, 3, 3]], [6.5, 14, 24, [2, 3, 3]], [6.5, 12, 0, [2, 2, 2]],
  [15, 14, 26, [3, 4, 5]], [19, 14, 28, [4, 5, 5]], [25, 15, 30, [5, 5, 6]], [31, 15, 32, [5, 6, 7]], [31, 15, 32, [5, 6, 7]], [31, 13, 0, [4, 5, 5]],
  [68, 15, 34, [6, 7, 7]], [84, 16, 36, [7, 7, 8]], [108, 16, 38, [7, 8, 8]], [132, 17, 40, [8, 8, 9]], [132, 17, 40, [8, 8, 9]], [132, 14, 0, [6, 7, 7]],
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
/** 越往后，大的越大：分四档，[从修为的几倍, 到几倍, 占几成]。 */
export const LADDER = [
  [[0.34, 1, 0.28], [1.3, 4, 0.27], [4, 12, 0.25], [12, 40, 0.2]],
  [[0.34, 1, 0.26], [1.5, 5, 0.26], [6, 24, 0.26], [30, 110, 0.22]],
  [[0.34, 1, 0.24], [1.6, 7, 0.26], [9, 45, 0.26], [60, 300, 0.24]],
];
/** 三位掌门。might 头一重的功力是那一场的几倍修为；破三次才倒，一次比一次高（battle.js 的 RISE）。 */
export const BOSS = [
  { type: 'zhou', might: 10, name: '周定岳', title: '一杆枪，划断你的路' },
  { type: 'lu', might: 40, name: '陆听弦', title: '箭落在你最想停的地方' },
  { type: 'liu', might: 125, name: '柳疏风', title: '他也只画一笔' },
];
export const TOUGH = 2; // 对头一章里总共要破几次
/** 每一章的对头：上一回破掉的，下一回见面还是少着。 */
export const RIVAL = [
  { type: 'tu', might: 6, name: '屠三刀', title: '敢来砸场子？' },
  { type: 'ye', might: 26, name: '夜无声', title: '你身后有人' },
  { type: 'shan', might: 80, name: '铁山', title: '此路不通' },
];

/** 场面：每一场都有一样不同的东西。 */
export const SCENES = {
  jiu: { name: '火药坛', line: '一碰就炸，炸得到人，也炸得到你' },
  qi: { name: '旗阵', line: '一笔连过三面旗，功力 ×3' },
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
  { text: '敌人功力高一成', hp: 0.1 },
  { text: '每场多斩四个', target: 4 },
  { text: '每回合多一个人发怒', mad: 1 },
  { text: '头目、掌门功力高一成半', chief: 0.15 },
  { text: '体力上限少一点', max: -1 },
  { text: '敌人功力再高一成', hp: 0.1 },
  { text: '客栈少回两点体力', heal: -2 },
  { text: '不能悔棋', undo: -1 },
];
/** 入门：给刚上手的朋友。敌人软一点、怒得慢一点，体力多两点，招式全亮给你看。 */
export const EASY = { text: '敌人软一点，体力多三点，招式全亮给你看', hp: -0.25, target: -4, mad: -1, chief: -0.5, max: 3, open: 1, breath: 1 };
/** 到第 n 重为止，一共加了多少。-1 是入门。 */
export function heatSum(n) {
  const o = { hp: 0, target: 0, mad: 0, chief: 0, max: 0, heal: 0, undo: 0, open: 0, breath: 0 };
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
 * o: {scene 场面, rival 这一场对头会来，还要破他几次, chief 对头当头目，还要破他几次}
 */
export function planFor(kind, ch, depth, heat, rng, o = {}) {
  const R = stream(rng);
  const hot = heatSum(heat);
  const [base, crowd, target, mad] = LV[ch * 6 + (kind === 'boss' ? 5 : Math.min(4, depth))];
  const scene = kind === 'battle' ? o.scene ?? '' : '';
  const start = scene === 'wei' ? CENTER : START;
  const shape = kind === 'boss' || scene === 'wei' || scene === 'ta' ? 'kong' : R.pick(SHAPES);
  const terr = terrain(R, shape, start);
  const plan = {
    items: true, goal: 'count', target: target + hot.target, crowd: crowd + (scene === 'wei' ? 3 : 0), flow: 9 + ch, table: FOLK[ch * 6 + (kind === 'boss' ? 5 : Math.min(4, depth))],
    base: Math.max(2, Math.round(base * (1 + hot.hp) * 10) / 10), tiers: LADDER[ch],
    mad: mad.map((x, i) => Math.max(1, x + hot.mad * (hot.mad < 0 ? ch + 1 : 1) + (scene === 'wei' && i === 0 ? 1 : 0))), scene, open: hot.open > 0 || ch === 0, // 头一章的招式全亮出来，虚实从第二章起
  };
  const might = (list) => Math.round(list[ch].might * plan.base * (1 + hot.chief));
  if (scene === 'jiu') {
    const at = [];
    for (let k = 0; k < 60 && at.length < 5; k++) { const c = R.int(terr.length); if (terr[c] === FLOOR && board(W, H).dist(c, start) >= 2 && at.every((x) => board(W, H).dist(x, c) >= 2)) at.push(c); }
    plan.fixed = at.map((c) => ['tan', c, 1]);
  }
  if (kind === 'battle') {
    plan.bounty = [['lian', LIAN[ch] + (depth > 2 ? 1 : 0)]];
    if (ch || depth) plan.bounty.push(R.chance(0.5) ? ['kuai', KUAI[ch]] : ['wu', 0]); // 头一场只说一样
    if (o.rival) plan.rival = { type: RIVAL[ch].type, might: might(RIVAL), total: TOUGH, lives: o.rival, turn: 2 };
  }
  if (kind === 'elite') Object.assign(plan, { goal: 'chief', crowd: crowd - 1, chief: { type: RIVAL[ch].type, might: might(RIVAL), total: TOUGH, lives: o.chief || TOUGH } });
  if (kind === 'boss') {
    Object.assign(plan, { goal: 'chief', chief: { type: BOSS[ch].type, might: might(BOSS) } });
    if (o.rival) plan.rival = { type: RIVAL[ch].type, might: might(RIVAL), total: TOUGH, lives: o.rival, turn: 3 };
  }
  return { w: W, h: H, terr, start, plan };
}
const LIAN = [8, 10, 12], KUAI = [4, 5, 5]; // 赏格：一笔斩几个、几笔内打完
