// 界面上各种数值说明的写法。
import { Content } from '../core/content.js';

export const num = (v) => (Number(v) === Math.floor(v) ? String(Math.floor(v)) : Number(v).toFixed(1));
/** 倍率：保留到两位小数（0.25、0.6、1.5）。 */
export const times = (v) => String(Math.round(Number(v) * 100) / 100);

/** 对手打法的三档：名字和一句话。 */
export const LEVELS = {
  1: { name: '直追', desc: '朝你现在站的地方来，朝你现在站的地方打。', color: 'var(--ink-soft)' },
  2: { name: '抢位', desc: '会猜你怎么对付“直追”，先一步封住那一手。', color: 'var(--gold)' },
  3: { name: '读招', desc: '把你这一回合能走的都掂量一遍，没有定式。', color: 'var(--cinnabar)' },
};
/**
 * 一个对手的打法怎么写给玩家看：{name, desc, color}。
 * tier: {level, sharp}。第 2、3 档还分成数（sharp，0～1）：只有那么多回合会抢位 / 读招，其余回合只是直追——
 * 小印上写“偶尔 / 时常 / 多半”，说明里写“十回合里大约几回合”。
 */
export function levelOf(tier) {
  const level = tier?.level ?? 1;
  const base = LEVELS[level] ?? LEVELS[1];
  const sharp = tier?.sharp ?? 1;
  if (level < 2 || sharp >= 0.995) return base;
  const often = sharp >= 0.62 ? '多半' : sharp >= 0.42 ? '时常' : '偶尔';
  const n = Math.max(1, Math.min(9, Math.round(sharp * 10)));
  const what = level === 2 ? '会猜你怎么对付“直追”、先一步封住那一手' : '会把你这一回合能走的都掂量一遍';
  return { name: often + base.name, desc: `十回合里大约 ${n} 回合${what}；其余回合只是直追。`, color: base.color };
}

/** 攻、守的档位写成“出手 +15%”“少挨 10%”这样的短句；没有档位（都是 1）返回空数组。 */
export function tierNotes(atk = 1, def = 1) {
  const out = [];
  const pct = (v) => Math.round(Math.abs(v - 1) * 100);
  if (Math.abs(atk - 1) > 1e-6) out.push(`出手 ${atk > 1 ? '+' : '-'}${pct(atk)}%`);
  if (Math.abs(def - 1) > 1e-6) out.push(`${def < 1 ? '少挨' : '多挨'} ${pct(def)}%`);
  return out;
}

export const weaponStats = (w) => `伤害 ${w.damage} · 范围 ${num(w.min_range)}–${num(w.max_range)} 米 · ${w.angle}°`;

// ---------- 秘技的重数 ----------

export const LEVEL_WORD = { 2: '二重', 3: '三重' };

/** 三选一里“升三重、再二选一”的那一项（id 写成 '某招+3'）。 */
export const isBranchOffer = (id) => /\+3$/.test(id);

/** 这一项升上来之前是哪一重（一重返回 ''）。'某招+3' 和 '某招+3A' 都是从二重升上来的。 */
export function prevLevelOf(id) {
  const lv = Content.levelOf(id);
  const base = Content.baseOf(id);
  return lv === 2 ? base : lv === 3 ? `${base}+2` : '';
}

/** 一下打多少：'20'、'14×2'；不伤人返回 ''。 */
function hurtText(t) {
  const atk = t.attack && typeof t.attack === 'object' ? t.attack : null;
  if (!atk || !(atk.damage > 0)) return '';
  return `${atk.damage}${t.hits > 1 ? `×${t.hits}` : ''}`;
}
const targetsText = (mt) => (mt === 1 ? '单体' : mt < 0 ? '全部' : `${mt} 人`);

/** 升一重改了什么，写成几小段：['伤 20 → 24', '气 3 → 2', '破防' …]。 */
export function changesOf(fromId, toId) {
  const a = Content.technique(fromId);
  const b = Content.technique(toId);
  const A = a.attack && typeof a.attack === 'object' ? a.attack : null;
  const B = b.attack && typeof b.attack === 'object' ? b.attack : null;
  const out = [];
  const pair = (word, x, y, unit = '') => {
    if (x === y) return;
    out.push(x ? `${word} ${x} → ${y || 0}${unit}` : `${word} ${y}${unit}`);
  };
  if (hurtText(a) !== hurtText(b)) out.push(hurtText(a) ? `伤 ${hurtText(a)} → ${hurtText(b) || 0}` : `伤 ${hurtText(b)}`);
  pair('气', a.cost, b.cost);
  if (A && B) {
    if (A.min_range !== B.min_range || A.max_range !== B.max_range) out.push(`${num(A.min_range)}–${num(A.max_range)} → ${num(B.min_range)}–${num(B.max_range)} 米`);
    if (A.angle !== B.angle) out.push(`${A.angle}° → ${B.angle}°`);
    if (A.max_targets !== B.max_targets) out.push(`${targetsText(A.max_targets)} → ${targetsText(B.max_targets)}`);
  }
  if (!a.pierce && b.pierce) out.push('破防');
  for (const [k, word, unit] of [['root', '定身', ' 回合'], ['silence', '封技', ' 回合'], ['drain', '削气', ' 点']]) pair(word, a.inflict?.[k] ?? 0, b.inflict?.[k] ?? 0, unit);
  for (const [k, word] of [['atk', '攻↑'], ['def', '守↑'], ['move', '快']]) pair(word, a.buff?.[k] ?? 0, b.buff?.[k] ?? 0, ' 回合');
  if (a.damage_taken_mult !== b.damage_taken_mult) out.push(`挨打 ×${times(a.damage_taken_mult ?? 1)} → ×${times(b.damage_taken_mult ?? 1)}`);
  if (a.effect !== 'COUNTER' && b.effect === 'COUNTER') out.push('反击');
  else if (b.effect === 'COUNTER' && (a.counter_mult ?? 1) !== (b.counter_mult ?? 1)) out.push(`还手 ×${times(a.counter_mult ?? 1)} → ×${times(b.counter_mult ?? 1)}`);
  pair('放了回气', a.qi_gain ?? 0, b.qi_gain ?? 0);
  pair('打中回气', a.qi_on_hit ?? 0, b.qi_on_hit ?? 0);
  pair('回血', a.heal ?? 0, b.heal ?? 0);
  return out;
}

/** 一招往上还能怎么升，写给图鉴的提示看：['二重：伤 20 → 24', '三重 · 梅花刺：直刺，一口气刺两下。', …]。没有重数返回 []。 */
export function upgradePath(id) {
  const [two] = Content.nextLevels(id);
  if (!two) return [];
  return [`二重：${changesOf(id, two).join(' · ')}`, ...Content.nextLevels(two).map((w) => `三重 · ${Content.nameOf(w)}：${Content.technique(w).desc}`)];
}

/** 秘技的效果，一条一句，全从数据里来（伤害、范围在 techniqueStats 里）。 */
export function effectLines(t) {
  const st = Content.config().status ?? {};
  const out = [];
  if (t.hits > 1) out.push(`一次打 ${t.hits} 下，每下单算`);
  if (t.pierce) out.push('破防：对方在防御也不减半');
  const inf = t.inflict ?? {};
  if (inf.root) out.push(`定身 ${inf.root} 回合：不能移动，照样能出手、防御`);
  if (inf.silence) out.push(`封技 ${inf.silence} 回合：不能用秘技`);
  if (inf.drain) out.push(`削气 ${inf.drain} 点：这一回合回完气再扣`);
  if (inf.dispel) out.push('清掉对方身上的强化');
  if (t.effect === 'EVADE') out.push('这一回合对你的攻击和定身、封技、削气全部落空');
  if (t.damage_taken_mult !== undefined) out.push(`这一回合挨打 ×${times(t.damage_taken_mult)}`);
  if (t.effect === 'COUNTER') out.push(`反击：打你的对手在你普通出招够得着的地方，就还一下（普通出招 ×${times(t.counter_mult ?? 1)}）`);
  if (t.effect === 'FOCUS') out.push(`下一箭伤害 +${Content.config().combat.bow_focus_bonus}`);
  const b = t.buff ?? {};
  if (b.atk) out.push(`从下一回合起 ${b.atk} 回合，出手 ×${st.atk_mult}`);
  if (b.def) out.push(`从下一回合起 ${b.def} 回合，挨打 ×${st.def_mult}`);
  if (b.move) out.push(`从下一回合起 ${b.move} 回合，多走 ${num(st.move_bonus)} 米`);
  if (t.heal) out.push(`这一回合结束时回 ${t.heal} 点体力`);
  if (t.qi_gain) out.push(`放了就回 ${t.qi_gain} 点气`);
  if (t.qi_on_hit) out.push(`打中回 ${t.qi_on_hit} 点气`);
  if (['BUFF', 'HEAL', 'FOCUS'].includes(t.effect)) out.push('运功：这一回合挨了普通出招算被看破');
  return out;
}

/** 秘技 / 轻功的数值一行：气耗、移动、范围。 */
export function techniqueStats(t) {
  const parts = [`气 ${'●'.repeat(t.cost)}`];
  parts.push(t.move_max > 0 ? `移动 ${num(t.move_max)} 米` : '原地');
  const atk = t.attack;
  if (atk && typeof atk === 'object') {
    parts.push(atk.damage > 0 ? `伤害 ${hurtText(t)}` : '不伤人');
    parts.push(`范围 ${num(atk.min_range)}–${num(atk.max_range)} 米 · ${atk.angle}°`);
    const mt = atk.max_targets;
    parts.push(mt === 1 ? '单体' : mt < 0 ? '全部目标' : `最多 ${mt} 人`);
  } else parts.push('不出手');
  return parts.join(' · ');
}

export function kindLabel(id) {
  if (Content.isPassive(id)) return '心法';
  const t = Content.technique(id);
  return t.slot === 'qinggong' ? '轻功' : '秘技';
}

/**
 * 任意内容 id 的说明：{name, kind, level, stats, desc, detail}。牌面上只写一句话，其余放进提示。
 * level：'' / '二重' / '三重'。'某招+3'（升三重、再二选一）也认得：说明里写两条路。
 */
export function describe(id) {
  if (Content.isPassive(id)) {
    const p = Content.passive(id);
    return { name: p.name, kind: '心法', level: '', stats: '心法 · 装备后一直生效', desc: p.desc, detail: p.detail ?? '' };
  }
  if (isBranchOffer(id)) {
    const base = Content.baseOf(id);
    const ways = Content.nextLevels(`${base}+2`);
    return {
      name: Content.nameOf(base), kind: '秘技', level: '三重', stats: techniqueStats(Content.technique(`${base}+2`)),
      desc: `二选一：${ways.map((w) => Content.nameOf(w)).join(' / ')}`,
      detail: ways.map((w) => `${Content.nameOf(w)}：${Content.technique(w).desc}`).join('\n'),
    };
  }
  const t = Content.technique(id);
  const level = LEVEL_WORD[Content.levelOf(id)] ?? '';
  return { name: t.name, kind: kindLabel(id), level, stats: techniqueStats(t), desc: t.desc, detail: [...effectLines(t), t.note ?? ''].filter(Boolean).join('\n') };
}

/** 牌面上那个最要紧的数：打人的写“伤 N”（连击写“伤 14×2”），不打人的写它是哪一类（定身、化解、强化……）。 */
export function punch(id) {
  if (Content.isPassive(id)) return '';
  const t = Content.technique(isBranchOffer(id) ? `${Content.baseOf(id)}+2` : id);
  const hurt = hurtText(t);
  if (hurt) return `伤 ${hurt}`;
  return t.kind ?? (t.slot === 'qinggong' ? '轻功' : '');
}

/** 一个人身上持续几回合的状态，写成小印：[{text, color, tip}]。 */
export function statusChips(actor) {
  const st = actor.status ?? {};
  const cfg = Content.config().status ?? {};
  const out = [];
  const add = (key, word, color, tip) => {
    if (st[key] > 0) out.push({ text: `${word} ${st[key]}`, color, tip: `${word}（还剩 ${st[key]} 回合）\n${tip}` });
  };
  add('atk', '攻↑', 'var(--cinnabar)', `出手伤害 ×${cfg.atk_mult}。`);
  add('def', '守↑', 'var(--indigo)', `受到的伤害 ×${cfg.def_mult}。`);
  add('move', '快', 'var(--jade)', `走位多 ${cfg.move_bonus} 米。`);
  add('root', '定身', 'var(--ink)', '不能移动，照样能出手、防御。');
  add('silence', '封技', 'var(--ink)', '不能用秘技。');
  return out;
}

export const tipOf = (id) => {
  const d = describe(id);
  const base = Content.isTechnique(id) || isBranchOffer(id) ? Content.baseOf(id) : id;
  // 三重有自己的名字，标上它是哪一招的三重
  const lv = d.level ? ` · ${base !== id && Content.nameOf(base) !== d.name ? `${Content.nameOf(base)}${d.level}` : d.level}` : '';
  return [`${d.name}（${d.kind}${lv}）`, d.stats, d.desc, d.detail].filter(Boolean).join('\n');
};

export const WEAPON_WORD = { W_SWORD: '剑', W_SPEAR: '枪', W_BOW: '弓' };
