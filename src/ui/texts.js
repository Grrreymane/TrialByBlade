// 界面上各种数值说明的写法。和 Godot 版的 ui_kit.gd 保持同一套措辞。
import { Content } from '../core/content.js';

export const num = (v) => (Number(v) === Math.floor(v) ? String(Math.floor(v)) : Number(v).toFixed(1));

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

/** 秘技 / 轻功的数值一行：气耗、移动、范围。 */
export function techniqueStats(t) {
  const parts = [`气 ${'●'.repeat(t.cost)}`];
  parts.push(t.move_max > 0 ? `移动 ${num(t.move_max)} 米` : '原地');
  const atk = t.attack;
  if (atk && typeof atk === 'object') {
    parts.push(atk.damage > 0 ? `伤害 ${atk.damage}` : '不伤人');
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

/** 任意内容 id 的说明：{name, kind, stats, desc, detail}。牌面上只写一句话，其余放进提示。 */
export function describe(id) {
  if (Content.isPassive(id)) {
    const p = Content.passive(id);
    return { name: p.name, kind: '心法', stats: '心法 · 装备后一直生效', desc: p.desc, detail: p.detail ?? '' };
  }
  const t = Content.technique(id);
  return { name: t.name, kind: kindLabel(id), stats: techniqueStats(t), desc: t.desc, detail: t.detail ?? '' };
}

/** 牌面上那个最要紧的数：打人的写“伤 N”，不打人的写它是哪一类（定身、化解、强化……）。 */
export function punch(id) {
  if (Content.isPassive(id)) return '';
  const t = Content.technique(id);
  const atk = t.attack;
  if (atk && typeof atk === 'object' && atk.damage > 0) return `伤 ${atk.damage}`;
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
  return [`${d.name}（${d.kind}）`, d.stats, d.desc, d.detail].filter(Boolean).join('\n');
};

export const WEAPON_WORD = { W_SWORD: '剑', W_SPEAR: '枪', W_BOW: '弓' };
