// 对手“动脑子”的那部分（打法的第 2、3 档）。
//
// 做法：把这一回合双方各自能选的走法列成有限的几百种（落点 × 朝向 × 用哪一手），估出每一对走法碰在一起的结果，再挑。
//   第 2 档「抢位」：先想“我要是照老样子直追，你最划算的应对是哪些”，然后针对这些应对选自己的走法。
//   第 3 档「读招」：把这一回合当成一局同时出手的小博弈，来回推演（你针对我、我再针对你……）出一个按比例混着用的打法，再按比例抽一手。
//
// 只读回合开始的局面：对方站在哪、拿什么兵器、会哪几手、有多少气——都是台面上看得见的。
// 这里拿不到、也不读对方这一回合下的指令；函数的参数里就没有它。随机数用这一局的种子（run.rng.ai），读档不会重抽。
//
// 这套推演对谁都能用（actor 是自己，foe 是对面那个人），测试里“不偷看的自动玩家”用的是同一套。
import { Geom } from '../core/geom.js';
import { Content } from '../core/content.js';
import { Rules, MOVE_ATTACK, DEFEND, TECHNIQUE } from '../core/rules.js';
import { Rng } from '../core/rng.js';

const RNG_M = 2147483646;
const mind = () => Content.config().ai.mind;

/** 想和对方保持多远：敌人看自己的 behavior.desired；没有的（玩家）按兵器的射程取个中间偏外的数。 */
export function desiredOf(actor) {
  if (actor.behavior?.desired !== undefined) return actor.behavior.desired;
  return (actor.basic.min_range + actor.basic.max_range) / 2 + 0.3;
}

/**
 * 一手秘技在“谁打中谁”之外的那些用处，给估分用：
 *   perk   放了就有的好处（凝弦、强化、恢复），已经在身上的强化不重复算
 *   first  先手：要打人 / 上状态的秘技按对面回合开始时的位置算
 *   evade  化解；counter 反击；touch 打中了给对面上的东西值多少（定身、封技、削气）
 */
function extrasOf(actor, foe, kind, tid) {
  const w = mind().weights;
  const cc = Content.config().combat;
  const x = { ...NOX, hurts: kind !== TECHNIQUE };
  if (kind !== TECHNIQUE || !tid) return x;
  const t = Content.technique(tid);
  const atk = t.attack && typeof t.attack === 'object' ? t.attack : null;
  x.hurts = !!atk && atk.damage > 0;
  x.first = !!atk && !!cc.technique_first;
  // 重数带来的：一下打几次、破防、打中回气、放了回气；运功的挨了平砍算看破
  x.hits = t.hits ?? 1;
  x.pierce = !!t.pierce;
  x.qiHit = t.qi_on_hit ?? 0;
  x.qiGain = t.qi_gain ?? 0;
  x.lands = !!atk && (x.hurts || !!t.inflict);
  x.channel = ['BUFF', 'HEAL', 'FOCUS'].includes(t.effect ?? '');
  if (t.effect === 'FOCUS' && !actor.bow_focus) x.perk += w.focus;
  for (const key in t.buff ?? {}) if (Rules.statusOf(actor, key) <= 0) x.perk += (w[`buff_${key}`] ?? 0) * (key === 'def' && actor.hp < actor.max_hp * 0.5 ? 1.3 : 1);
  if (t.heal > 0) x.perk += (w.heal ?? 0) * Math.min(t.heal, actor.max_hp - actor.hp) * (100 / actor.max_hp);
  x.evade = t.effect === 'EVADE';
  if (t.effect === 'COUNTER') x.counter = actor.basic.damage * (t.counter_mult ?? 1);
  const inf = t.inflict;
  if (inf) {
    if (inf.root && Rules.statusOf(foe, 'root') <= 0) x.touch += (w.root ?? 0) * inf.root;
    if (inf.silence && Rules.statusOf(foe, 'silence') <= 0 && (foe.techniques ?? []).length) x.touch += (w.silence ?? 0) * inf.silence;
    if (inf.drain) x.touch += w.qi * Math.min(inf.drain, foe.qi + 1);
  }
  return x;
}

/** 这个人这一回合合法的行动种类：[{kind, tid, limit, profile, cost}]。防御总在里面。 */
function kindsOf(snapshot, actor) {
  const out = [];
  const add = (kind, tid) => {
    const probe = kind === DEFEND ? Rules.defendCommand(snapshot, actor) : Rules.command(snapshot.round, actor.id, kind, actor.pos, actor.facing, tid);
    if (Rules.checkCommand(snapshot, actor, probe) !== '') return;
    const p = kind === DEFEND ? {} : Rules.attackProfile(actor, kind, tid);
    out.push({
      kind, tid,
      limit: kind === DEFEND ? 0 : Rules.moveLimit(actor, kind, tid),
      profile: p.max_range !== undefined ? p : null,
      cost: kind === DEFEND ? 0 : Rules.costOf(kind, tid),
    });
  };
  add(MOVE_ATTACK, '');
  for (const tid of [...(actor.techniques ?? []), actor.qinggong ?? '']) if (tid) add(TECHNIQUE, tid);
  add(DEFEND, '');
  return out;
}

/** 这一回合能落脚的点：原地（下标 0）、额外给的几个点、每一种“能走多远”各一圈圈。 */
function destsOf(snapshot, actor, kinds, extra) {
  const m = mind();
  const r = Content.actorRadius();
  const R = snapshot.arena.radius ?? 0;
  const out = [];
  const seen = new Set();
  const add = (p) => {
    const key = `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(p);
  };
  add([actor.pos[0], actor.pos[1]]);
  const limits = [...new Set(kinds.map((k) => k.limit).filter((l) => l > Geom.eps))];
  for (const limit of limits) {
    for (const p of extra) add(Geom.clampMove(actor.pos, p, limit, R, r));
    for (let i = 0; i < m.ring_directions; i++) {
      const dir = Geom.dirOf((360 * i) / m.ring_directions);
      for (const f of m.ring_fractions) {
        const raw = [actor.pos[0] + dir[0] * limit * f, actor.pos[1] + dir[1] * limit * f];
        if (Geom.insideArena(raw, R, r)) add(Geom.clampMove(actor.pos, raw, limit, R, r));
      }
    }
  }
  return out;
}

/** 从 a 现在的位置朝 b 走（或者退）到相距 want 的那一点。 */
function spacingPoint(a, b, want) {
  let dx = a.pos[0] - b.pos[0];
  let dy = a.pos[1] - b.pos[1];
  let d = Math.hypot(dx, dy);
  if (d <= Geom.eps) {
    const back = Geom.dirOf(a.facing + 180);
    dx = back[0];
    dy = back[1];
    d = 1;
  }
  return [b.pos[0] + (dx / d) * want, b.pos[1] + (dy / d) * want];
}

/**
 * 一方这一回合的全部走法。other：对面那一方已经列好的落点（朝向只往“对面可能站的地方”取）。
 * 每个走法：{kind, tid, di, dest, facing, cover, profile, disp, flat, defMult, gain, fires}
 *   cover[j] = 1：这一手打得到站在对面第 j 个落点上的人；不出手的是 null。
 */
function optionsOf(snapshot, side, other) {
  const m = mind();
  const cc = Content.config().combat;
  const { actor, kinds, dests } = side;
  const r = Content.actorRadius();
  const out = [];
  const bow = Rules.isBow(actor);
  for (const k of kinds) {
    const base = { kind: k.kind, tid: k.tid, profile: k.profile, defMult: Rules.defenseMult(actor, k.kind, k.tid) };
    // （每个走法最后都经过 finish：补上朝向和挪动）
    const qiBase = k.kind === DEFEND ? cc.qi_gain_defend : k.kind === TECHNIQUE ? cc.qi_gain_technique : cc.qi_gain_move_attack;
    const shotTech = k.kind === TECHNIQUE && (Content.technique(k.tid).tags ?? []).includes('BOW_SHOT');
    const shot = shotTech || (bow && k.kind === MOVE_ATTACK);
    // 这一手本身的好处，结果里看不出来的：凝弦、强化、恢复……
    const extra = extrasOf(actor, other.actor, k.kind, k.tid);
    const perk = extra.perk;
    for (let di = 0; di < dests.length; di++) {
      const dest = dests[di];
      const disp = Geom.dist(actor.pos, dest);
      if (disp > k.limit + Geom.eps) continue;
      if (k.kind !== DEFEND && di > 0) {
        const probe = Rules.command(snapshot.round, actor.id, k.kind, dest, actor.facing, k.tid);
        if (Rules.checkCommand(snapshot, actor, probe) !== '') continue;
      }
      const common = {
        ...base, di, dest, disp, gain: qiBase - k.cost + extra.qiGain, perk, x: extra,
        flat: k.profile ? Rules.flatBonus(actor, k.kind, disp, shot) : 0,
        // 放了箭下一回合要整弦：秘技是放了就算；普通放箭要有目标才放（在算结果时再判）
        shot, fires: shotTech,
      };
      const toFoe = Geom.facingTo(dest, other.actor.pos, actor.facing);
      if (!k.profile) {
        out.push({ ...common, facing: k.kind === DEFEND ? actor.facing : toFoe, cover: null });
        continue;
      }
      // 朝向只往“对面可能落脚、而且够得着”的点上取；每个朝向记下它罩得住对面哪些落点
      const p = k.profile;
      const reach = [];
      for (let j = 0; j < other.dests.length; j++) {
        const d = Geom.dist(dest, other.dests[j]);
        if (d <= p.max_range + r + Geom.eps && d >= p.min_range - r - Geom.eps) reach.push(j);
      }
      const cands = [];
      const seenF = new Set();
      for (const j of reach) {
        const f = Geom.facingTo(dest, other.dests[j], toFoe);
        const key = Math.round(f / m.facing_step);
        if (seenF.has(key)) continue;
        seenF.add(key);
        const cover = new Uint8Array(other.dests.length);
        let n = 0;
        for (const q of reach) {
          if (Geom.circleHitsSector(other.dests[q], r, dest, f, p.min_range, p.max_range, p.angle)) {
            cover[q] = 1;
            n++;
          }
        }
        if (n > 0) cands.push({ f, cover, n });
      }
      if (cands.length === 0) {
        out.push({ ...common, facing: toFoe, cover: new Uint8Array(other.dests.length) });
        continue;
      }
      // 罩住的点是别人的子集的朝向没有用；剩下的留罩得最多的几个
      cands.sort((x, y) => y.n - x.n || x.f - y.f);
      const kept = [];
      for (const c of cands) {
        if (kept.length >= m.facings_per_dest) break;
        if (kept.some((g) => reach.every((q) => !c.cover[q] || g.cover[q]))) continue;
        kept.push(c);
      }
      for (const c of kept) out.push({ ...common, facing: c.f, cover: c.cover });
    }
  }
  for (const o of out) finish(o, actor.pos, other.actor.pos);
  return out;
}

const NOX = { perk: 0, first: false, evade: false, counter: 0, touch: 0, hurts: true, hits: 1, pierce: false, qiHit: 0, qiGain: 0, lands: true, channel: false };

/** 补上估分要用、每一对走法都会查的东西：最后的朝向（单位向量）；是不是在躲对面（from：自己回合开始的位置，foe：对面的）。 */
function finish(o, from, foe) {
  const d = Geom.dirOf(o.facing);
  o.fx = d[0];
  o.fy = d[1];
  o.dodge = Rules.dodging(from, o.dest, foe);
  return o;
}

/** a 的平砍打中 b，算不算看破（和 Rules.critOf 一样的三条）。 */
function critOn(a, b, k) {
  if (!k || a.kind !== MOVE_ATTACK) return false;
  if (b.dodge || (b.x ?? NOX).channel) return true;
  const dx = a.dest[0] - b.dest[0];
  const dy = a.dest[1] - b.dest[1];
  const len = Math.sqrt(dx * dx + dy * dy);
  return len > Geom.eps && (b.fx * dx + b.fy * dy) / len <= Math.cos(k.behind_angle * Math.PI / 180) + 1e-9;
}

/** 两边各出一手，站在 A 的立场上这一回合值多少（正的对 A 好）。 */
function valueOf(A, a, B, b, w, cc) {
  // 先手的秘技看对面回合开始时站的地方（落点表的第 0 个）；化解的人什么都不中
  const ax = a.x ?? NOX;
  const bx = b.x ?? NOX;
  let hitA = a.cover !== null && a.cover[ax.first ? 0 : b.di] === 1 && !bx.evade;
  let hitB = b.cover !== null && b.cover[bx.first ? 0 : a.di] === 1 && !ax.evade;
  // 看破的加成、破防、一下打几次
  const k = cc.crit;
  const multA = (b.kind === DEFEND ? A.atkDef : A.atkNorm) * (hitA && critOn(a, b, k) ? k.mult : 1);
  const multB = (a.kind === DEFEND ? B.atkDef : B.atkNorm) * (hitB && critOn(b, a, k) ? k.mult : 1);
  const defA = ax.pierce && b.kind === DEFEND ? b.defMult / cc.defend_damage_mult : b.defMult;
  const defB = bx.pierce && a.kind === DEFEND ? a.defMult / cc.defend_damage_mult : a.defMult;
  const dmgA = hitA && ax.hurts ? Math.min(B.actor.hp, Rules.damageAmount(a.profile.damage, a.flat, multA, defA) * ax.hits) : 0;
  const dmgB = hitB && bx.hurts ? Math.min(A.actor.hp, Rules.damageAmount(b.profile.damage, b.flat, multB, defB) * bx.hits) : 0;
  // 被先手打倒的人，如果做的不是秘技，这一下就出不来了
  if (ax.first && dmgA >= B.actor.hp && b.kind !== TECHNIQUE) hitB = false;
  if (bx.first && dmgB >= A.actor.hp && a.kind !== TECHNIQUE) hitA = false;
  let v = 0;
  // 伤害按“占对方（自己）整条体力的百分之几”算：体力少的一方一换一是亏的
  if (hitA) {
    if (dmgA > 0) v += w.deal * dmgA * B.per + (dmgA >= B.actor.hp ? w.kill : 0);
    v += ax.touch;
    if (bx.counter && dmgA > 0 && Geom.dist(a.dest, b.dest) <= B.actor.basic.max_range + 0.4) v -= w.take * bx.counter * A.per;
  }
  if (hitB) {
    if (dmgB > 0) v -= w.take * dmgB * A.per + (dmgB >= A.actor.hp ? w.death : 0);
    v -= bx.touch;
    if (ax.counter && dmgB > 0 && Geom.dist(a.dest, b.dest) <= A.actor.basic.max_range + 0.4) v += w.deal * ax.counter * B.per;
  }
  // 气：这一回合之后手里的气值多少（挨打也回气；够放最贵的一招之后，再多的气就不怎么值钱了），两边相减
  const backA = hitA && ax.lands ? ax.qiHit : 0;
  const backB = hitB && bx.lands ? bx.qiHit : 0;
  v += qiWorth(A, a.gain + backA + (hitB ? cc.qi_gain_hit : 0), w, cc) - qiWorth(B, b.gain + backB + (hitA ? cc.qi_gain_hit : 0), w, cc);
  // 站位：结束时离自己想保持的距离差多少
  v -= w.dist * Math.abs(Geom.dist(a.dest, b.dest) - A.desired);
  // 放了箭，下一回合整弦，动不了
  if (a.fires || (a.shot && hitA)) v -= w.recover;
  if (b.fires || (b.shot && hitB)) v += w.recover;
  return v + a.perk - b.perk;
}

/** 气从现在的数变化 delta 之后，“值”变了多少。need：这个人最贵的一招要多少气（没有招的人，气没什么用）。 */
function qiWorth(side, delta, w, cc) {
  const worth = (q) => Math.min(q, side.need) + w.qi_spare * Math.max(0, q - side.need);
  const now = side.actor.qi;
  const then = Math.max(0, Math.min(cc.qi_max, now + delta));
  return w.qi * (worth(then) - worth(now));
}

function sideOf(snapshot, actor, foe, extra) {
  const kinds = kindsOf(snapshot, actor);
  let need = 0;
  for (const tid of [...(actor.techniques ?? []), actor.qinggong ?? '']) if (tid) need = Math.max(need, Content.technique(tid).cost ?? 0);
  return {
    need,
    actor, kinds,
    dests: destsOf(snapshot, actor, kinds, [spacingPoint(actor, foe, desiredOf(actor)), ...extra]),
    desired: desiredOf(actor),
    per: 100 / actor.max_hp,
    atkNorm: Rules.attackMult(actor, MOVE_ATTACK),
    atkDef: Rules.attackMult(actor, DEFEND),
  };
}

/** 把一条已有的指令（比如“直追”那一手）变成和上面同样格式的一个走法。 */
function optionFromCommand(snapshot, side, other, cmd) {
  const actor = side.actor;
  const kind = cmd.kind;
  const tid = kind === TECHNIQUE ? cmd.technique_id ?? '' : '';
  const dest = kind === DEFEND ? actor.pos : cmd.destination;
  const facing = kind === DEFEND ? actor.facing : cmd.facing_degrees;
  let di = side.dests.findIndex((p) => Geom.dist(p, dest) <= 0.011);
  if (di < 0) {
    side.dests.push([dest[0], dest[1]]);
    di = side.dests.length - 1;
  }
  const p = kind === DEFEND ? {} : Rules.attackProfile(actor, kind, tid);
  const profile = p.max_range !== undefined ? p : null;
  const cc = Content.config().combat;
  const r = Content.actorRadius();
  const disp = Geom.dist(actor.pos, dest);
  const shotTech = kind === TECHNIQUE && (Content.technique(tid).tags ?? []).includes('BOW_SHOT');
  const shot = shotTech || (Rules.isBow(actor) && kind === MOVE_ATTACK);
  let cover = null;
  if (profile) {
    cover = new Uint8Array(other.dests.length);
    for (let j = 0; j < other.dests.length; j++) {
      if (Geom.circleHitsSector(other.dests[j], r, dest, facing, profile.min_range, profile.max_range, profile.angle)) cover[j] = 1;
    }
  }
  const qiBase = kind === DEFEND ? cc.qi_gain_defend : kind === TECHNIQUE ? cc.qi_gain_technique : cc.qi_gain_move_attack;
  const x = extrasOf(actor, other.actor, kind, tid);
  return finish({
    kind, tid, profile, di, dest, facing, cover, disp, shot, fires: shotTech,
    perk: x.perk, x,
    defMult: Rules.defenseMult(actor, kind, tid),
    gain: qiBase - (kind === DEFEND ? 0 : Rules.costOf(kind, tid)) + x.qiGain,
    flat: profile ? Rules.flatBonus(actor, kind, disp, shot) : 0,
  }, actor.pos, other.actor.pos);
}

function toCommand(snapshot, actor, foe, o) {
  if (o.kind === DEFEND) return Rules.defendCommand(snapshot, actor);
  return Rules.command(snapshot.round, actor.id, o.kind, o.dest, o.facing, o.tid, foe.id);
}

/** 从 rng（{ai: 状态}）里取一个 [0, 1) 的数。没给 rng 就总是 0（取第一个）。 */
export function roll(rng) {
  if (!rng) return 0;
  const r = Rng.next(rng.ai);
  rng.ai = r[1];
  return r[0] / RNG_M;
}

export const Mind = {
  /** 给测试用：估分里判断看破的那一份，和 Rules.critOf 要一致。a、b：{kind, dest, disp, facing, x}。 */
  critOnForTest: (a, aFrom, b, bFrom) => critOn(finish({ ...a }, aFrom, bFrom), finish({ ...b }, bFrom, aFrom), Content.config().combat.crit),

  /**
   * 替 actor 想这一回合怎么走。
   *   foe      对面那个人
   *   level    2 抢位 / 3 读招
   *   baseCmd  actor“照老样子”会下的那条指令（第 1 档的打法）；它本身也是候选之一
   *   rng      {ai: 状态}，会被往前推；不给就不随机
   *   avoid    别站上去的点（同伴站的、要去的地方）
   * 返回一条合法的指令。
   */
  plan(snapshot, actor, foe, level, baseCmd, rng = null, avoid = []) {
    const t = Mind.table(snapshot, actor, foe, baseCmd, avoid);
    if (t.A.length === 0) return baseCmd;
    const pick = level >= 3 ? Mind.read(t, rng) : Mind.outflank(t, rng);
    return toCommand(snapshot, actor, foe, t.A[pick]);
  },

  /**
   * 列出双方的走法和每一对走法的结果。返回 {A, B, V, nA, nB, base, foeBase}：V[i * nB + j] 是 A 出第 i 手、B 出第 j 手时对 A 值多少。
   * foeCmd：（可选）对面“照老样子”会下的指令——只在“猜它会直追、专门针对它”时用（answer）。
   */
  table(snapshot, actor, foe, baseCmd, avoid = [], foeCmd = null) {
    const m = mind();
    const cc = Content.config().combat;
    const sa = sideOf(snapshot, actor, foe, []);
    const sb = sideOf(snapshot, foe, actor, []);
    // “照老样子”那一手的落点也算进候选落点，这样对面的朝向会把它考虑进去
    const also = (side, who, cmd) => {
      const d = cmd.kind === DEFEND ? who.pos : cmd.destination;
      if (!side.dests.some((p) => Geom.dist(p, d) <= 0.011)) side.dests.push([d[0], d[1]]);
    };
    also(sa, actor, baseCmd);
    if (foeCmd) also(sb, foe, foeCmd);
    const A = optionsOf(snapshot, sa, sb);
    const B = optionsOf(snapshot, sb, sa);
    for (const o of A) {
      if (avoid.some((p) => Geom.dist(o.dest, p) < Content.config().ai.crowd_distance)) o.perk -= m.weights.crowd;
    }
    const base = optionFromCommand(snapshot, sa, sb, baseCmd);
    const nA = A.length;
    const nB = B.length;
    const V = new Float32Array(nA * nB);
    for (let i = 0; i < nA; i++) {
      const a = A[i];
      for (let j = 0; j < nB; j++) V[i * nB + j] = valueOf(sa, a, sb, B[j], m.weights, cc);
    }
    const foeBase = foeCmd ? optionFromCommand(snapshot, sb, sa, foeCmd) : null;
    // 对面要是“直来直去”（走到合适的距离、朝我现在站的地方打），会是 B 里的哪一手
    const ai = Content.config().ai;
    let direct = -1;
    let top = -Infinity;
    for (let j = 0; j < nB; j++) {
      const o = B[j];
      if (o.kind !== MOVE_ATTACK) continue;
      const sc = -ai.score_distance_per_m * Math.abs(Geom.dist(o.dest, actor.pos) - sb.desired)
        + (o.cover && o.cover[0] ? ai.score_cover_bonus : 0) - ai.score_move_per_m * o.disp;
      if (sc > top + 1e-9) {
        top = sc;
        direct = j;
      }
    }
    return { A, B, V, nA, nB, base, foeBase, direct, sa, sb };
  },

  /**
   * 第 1 档的通用写法（给没有现成“直追”代码的一方用，比如测试里的自动玩家）：
   * 走到离对方现在的位置合适的距离，朝它现在站的地方出手。返回指令。
   */
  direct(snapshot, actor, foe) {
    const ai = Content.config().ai;
    const sa = sideOf(snapshot, actor, foe, []);
    const sb = { actor: foe, dests: [[foe.pos[0], foe.pos[1]]] };
    let best = null;
    let top = -Infinity;
    for (const o of optionsOf(snapshot, sa, sb)) {
      if (o.kind !== MOVE_ATTACK) continue;
      const s = -ai.score_distance_per_m * Math.abs(Geom.dist(o.dest, foe.pos) - sa.desired)
        + (o.cover && o.cover[0] ? ai.score_cover_bonus : 0) - ai.score_move_per_m * o.disp;
      if (s > top + 1e-9) {
        top = s;
        best = o;
      }
    }
    return best ? toCommand(snapshot, actor, foe, best) : Rules.defendCommand(snapshot, actor);
  },

  /** 认定对面会下 foeCmd 这条指令，挑针对它最好的一手。返回指令。（“看穿了直追的对手”的打法。） */
  answer(snapshot, actor, foe, baseCmd, foeCmd) {
    const t = Mind.table(snapshot, actor, foe, baseCmd, [], foeCmd);
    const m = mind();
    const cc = Content.config().combat;
    let bi = -1;
    let top = -Infinity;
    for (let i = 0; i < t.nA; i++) {
      const v = valueOf(t.sa, t.A[i], t.sb, t.foeBase, m.weights, cc);
      if (v > top + 1e-9) {
        top = v;
        bi = i;
      }
    }
    return bi < 0 ? baseCmd : toCommand(snapshot, actor, foe, t.A[bi]);
  },

  /** 第 2 档：对面针对“我照老样子”的最好的那些应对 → 我针对这些应对的最好的一手。返回 A 里的下标。 */
  outflank(t, rng = null) {
    const m = mind();
    const { V, nA, nB } = t;
    const likely = Mind.likely(t);
    const score = new Float64Array(nA);
    let top = -Infinity;
    for (let i = 0; i < nA; i++) {
      let s = 0;
      for (const j of likely) s += V[i * nB + j];
      score[i] = s / likely.length;
      if (score[i] > top) top = score[i];
    }
    const good = [];
    for (let i = 0; i < nA; i++) if (score[i] >= top - m.level2.pick_within) good.push(i);
    return good[Math.min(good.length - 1, Math.floor(roll(rng) * good.length))];
  },

  /** 对面针对“我照老样子走”最划算的那些应对（B 里的下标）。 */
  likely(t) {
    const m = mind();
    const cc = Content.config().combat;
    const { B, nB, base, sa, sb } = t;
    const reply = new Float64Array(nB);
    let best = -Infinity;
    for (let j = 0; j < nB; j++) {
      reply[j] = -valueOf(sa, base, sb, B[j], m.weights, cc);
      if (reply[j] > best) best = reply[j];
    }
    const out = [];
    for (let j = 0; j < nB; j++) if (reply[j] >= best - m.level2.near) out.push(j);
    return out;
  },

  /**
   * 第 3 档：来回推演（虚拟对局）。每一轮双方各自针对“对方到目前为止用过的走法的比例”选最好的一手；
   * 轮数够了以后，我方各手被选中的比例就是一个不容易被针对的混合打法。按这个比例抽一手。返回 A 里的下标。
   */
  read(t, rng = null) {
    const m = mind();
    const { nA } = t;
    const mix = Mind.mix(t);
    // 很少被选中的走法不要（推演的零头），剩下的按比例抽
    let total = 0;
    for (let i = 0; i < nA; i++) {
      if (mix[i] < m.level3.floor) mix[i] = 0;
      total += mix[i];
    }
    if (total <= 0) return Mind.outflank(t, rng);
    let x = roll(rng) * total;
    let last = 0;
    for (let i = 0; i < nA; i++) {
      if (mix[i] <= 0) continue;
      last = i;
      x -= mix[i];
      if (x < 0) return i;
    }
    return last;
  },

  /** 虚拟对局推演出来的我方混合打法：每一手的比例（加起来是 1）。 */
  mix(t) {
    const m = mind();
    const { V, nA, nB } = t;
    const sumA = new Float64Array(nA);   // 我方每一手，对上对方历次走法的总分
    const sumB = new Float64Array(nB);   // 对方每一手，对上我方历次走法的总分（越小对它越好）
    const count = new Float64Array(nA);
    const n = m.level3.iterations;
    // 对面不一定想得那么深：先垫上一部分“它就是直来直去”和“它以为我会直追、专门针对那一手”的分量，
    // 推演出来的打法才会去吃这两种人，而不只是求个不吃亏
    const prior = m.level3.prior;
    if (t.direct >= 0 && prior.direct > 0) {
      for (let p = 0; p < nA; p++) sumA[p] += prior.direct * n * V[p * nB + t.direct];
    }
    if (prior.counter > 0) {
      const likely = Mind.likely(t);
      const k = (prior.counter * n) / likely.length;
      for (let p = 0; p < nA; p++) {
        let s = 0;
        for (const q of likely) s += V[p * nB + q];
        sumA[p] += k * s;
      }
    }
    let i = Mind.outflank(t, null);
    let j = 0;
    let low = Infinity;
    for (let q = 0; q < nB; q++) {
      if (V[i * nB + q] < low) {
        low = V[i * nB + q];
        j = q;
      }
    }
    for (let it = 0; it < n; it++) {
      count[i] += 1;
      for (let p = 0; p < nA; p++) sumA[p] += V[p * nB + j];
      const row = i * nB;
      for (let q = 0; q < nB; q++) sumB[q] += V[row + q];
      let bi = 0;
      for (let p = 1; p < nA; p++) if (sumA[p] > sumA[bi]) bi = p;
      let bj = 0;
      for (let q = 1; q < nB; q++) if (sumB[q] < sumB[bj]) bj = q;
      i = bi;
      j = bj;
    }
    for (let p = 0; p < nA; p++) count[p] /= n;
    return count;
  },
};
