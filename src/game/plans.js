// 每一场怎么摆：棋盘上的石头和坑、来些什么人、多硬、多凶。lv 是一路上的第几场难度（每章 0～5，第二章从 6 起…）。
import { board } from './hex.js';
import { stream } from './rng.js';
import { FLOOR, ROCK, PIT } from './battle.js';

export const W = 8, H = 5;
export const START = 16; // 主角起手站的格子（中间一排靠一头）

/** 平均体力 → 权重表：小的多、大的少，这样才能从小砍到大。 */
export const hpTable = (m) => [[0.45, 5], [0.75, 4], [1, 3], [1.5, 2], [2.2, 1]].map(([k, w]) => [Math.max(1, Math.round(m * k)), w]);

const MEAN = [1.4, 1.8, 2.2, 2.6, 3, 3, /**/ 4.2, 5, 6, 6.8, 7.6, 7, /**/ 11, 13, 15, 17, 19, 15];
const CROWD = [9, 10, 10, 10, 11, 9, /**/ 11, 11, 12, 12, 12, 10, /**/ 12, 12, 13, 13, 13, 10];
const TARGET = [12, 18, 22, 25, 28, 0, /**/ 26, 28, 30, 32, 34, 0, /**/ 32, 34, 36, 38, 40, 0];
const MAD = [[0, 1, 1], [1, 1, 2], [1, 2, 2], [2, 2, 2, 3], [2, 2, 3], [1, 1, 2], /**/ [1, 2, 3], [2, 2, 3], [2, 3, 3, 4], [2, 3, 4], [3, 3, 4], [1, 2, 2], /**/ [3, 4, 4], [3, 4, 5], [4, 4, 5], [4, 5, 5], [4, 5, 6], [2, 2, 3]];
const FOLK = [
  [['lou', 1]],
  [['lou', 6], ['qiang', 2]],
  [['lou', 6], ['qiang', 2], ['gong', 2]],
  [['lou', 6], ['qiang', 2], ['gong', 2], ['dun', 2]],
  [['lou', 6], ['qiang', 2], ['gong', 2], ['dun', 2], ['chui', 1]],
  [['lou', 6], ['qiang', 1]],
  [['lou', 6], ['qiang', 2], ['gong', 1], ['huo', 2]],
  [['lou', 6], ['qiang', 2], ['gong', 2], ['huo', 1], ['ci', 2]],
  [['lou', 6], ['dun', 2], ['gong', 2], ['huo', 2], ['chui', 1]],
  [['lou', 6], ['qiang', 2], ['ci', 2], ['yi', 1], ['dun', 2], ['huo', 1]],
  [['lou', 6], ['qiang', 2], ['gong', 2], ['ci', 1], ['chui', 1], ['huo', 2], ['yi', 1]],
  [['lou', 6], ['gong', 1], ['huo', 1]],
  [['lou', 5], ['jia', 2], ['qiang', 2], ['gong', 2]],
  [['lou', 5], ['jia', 2], ['ci', 2], ['huo', 2], ['yi', 1]],
  [['lou', 5], ['jia', 2], ['dun', 2], ['chui', 1], ['gong', 2], ['yi', 1]],
  [['lou', 5], ['jia', 2], ['ci', 2], ['chui', 1], ['huo', 2], ['qiang', 2]],
  [['lou', 5], ['jia', 2], ['ci', 2], ['chui', 1], ['huo', 1], ['gong', 2], ['yi', 1], ['dun', 1]],
  [['lou', 6], ['qiang', 1], ['ci', 1]],
];
export const BOSS = [
  { type: 'zhou', hp: 46, name: '周定岳', title: '一杆枪，划断你的路' },
  { type: 'lu', hp: 130, name: '陆听弦', title: '箭落在你最想停的地方' },
  { type: 'liu', hp: 320, name: '柳疏风', title: '他也只画一笔' },
];
const CHIEF_HP = [20, 62, 160];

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
/** 到第 n 重为止，一共加了多少。 */
export function heatSum(n) {
  const o = { hp: 0, target: 0, mad: 0, chief: 0, max: 0, heal: 0, undo: 0 };
  for (let i = 1; i <= Math.min(n, HEAT.length - 1); i++) for (const k in HEAT[i]) if (k !== 'text') o[k] += HEAT[i][k];
  return o;
}

/** 石头和坑：随机撒几个，保证剩下的格子还连成一片、主角身边不堵。 */
export function terrain(R, ch, few = false) {
  const B = board(W, H);
  for (let tries = 0; tries < 60; tries++) {
    const terr = new Array(B.n).fill(FLOOR);
    const n = few ? 1 + R.int(2) : 2 + R.int(3);
    for (let k = 0; k < n; k++) {
      const c = R.int(B.n);
      if (B.dist(c, START) < 2) continue;
      terr[c] = ch > 0 && R.chance(0.4) ? PIT : ROCK;
    }
    const seen = new Set([START]);
    const q = [START];
    while (q.length) {
      const c = q.pop();
      for (let d = 0; d < 6; d++) {
        const m = B.next(c, d);
        if (m >= 0 && terr[m] === FLOOR && !seen.has(m)) { seen.add(m); q.push(m); }
      }
    }
    if (seen.size === terr.filter((t) => t === FLOOR).length) return terr;
  }
  return new Array(B.n).fill(FLOOR);
}

/** kind: battle / elite / boss。depth：这一章的第几层（0～4）。heat：重天。 */
export function planFor(kind, ch, depth, heat, rng) {
  const R = stream(rng);
  const lv = ch * 6 + (kind === 'boss' ? 5 : Math.min(4, depth));
  const hot = heatSum(heat);
  const m = MEAN[lv] * (1 + hot.hp);
  const terr = terrain(R, ch, kind === 'boss');
  const mad = MAD[lv].map((x) => x + hot.mad);
  const plan = { items: true, goal: 'count', target: TARGET[lv] + hot.target, crowd: CROWD[lv], flow: 5 + ch, table: FOLK[lv], hp: hpTable(m), mad };
  const free = () => {
    const c = R.int(terr.length);
    return terr[c] === FLOOR && board(W, H).dist(c, START) >= 2 ? c : -1;
  };
  if (kind !== 'boss' && lv >= 2 && R.chance(0.45)) {
    const c = free();
    if (c >= 0) plan.fixed = [['tan', c, 1]];
  }
  if (kind === 'elite') Object.assign(plan, { goal: 'chief', crowd: CROWD[lv] - 1, chief: { type: 'tou', hp: Math.round(CHIEF_HP[ch] * (1 + depth * 0.06) * (1 + hot.chief)) } });
  if (kind === 'boss') Object.assign(plan, { goal: 'chief', chief: { type: BOSS[ch].type, hp: Math.round(BOSS[ch].hp * (1 + hot.chief)) } });
  return { w: W, h: H, terr, plan };
}
