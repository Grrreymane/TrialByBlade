// 一局的路线图：从下往上若干层，每层一到三个节点，用线连到上一层；玩家沿着线一层层选着走。
// 每局按种子生成（用自己的一条随机流，不动奖励和对手那两条），生成规则和各种节点给什么都在 data/route.json 的 map 里。
//
// 图的样子：{layers: [[节点 id…]…], nodes: {id: {id, layer, col, kind, enc, next}}}
//   kind  start 起手战 / battle 战斗 / elite 强敌 / rest 歇脚 / shop 商铺 / study 研习
//         trial 问艺掌门 / rest_final 决战前的歇脚 / final 决战掌门
//   enc   要打的那一场遭遇（encounters.json 里的 id）；不打架的节点是 ''
//   col   0 左 / 1 中 / 2 右（只管画在哪）
//   next  能走到上一层的哪些节点
import { Content } from '../core/content.js';
import { Rng } from '../core/rng.js';

const RNG_M = 2147483646;
const FIGHTS = ['start', 'battle', 'elite', 'trial', 'final'];
const CALM = ['rest', 'shop', 'study'];

/** 歇脚和“决战前的歇脚”算同一种。 */
const flat = (kind) => (kind === 'rest_final' ? 'rest' : kind);

export const RouteMap = {
  isFight: (kind) => FIGHTS.includes(kind),

  /** 第 layer 层的这种节点，遭遇从哪个池子里抽。普通战斗分前、中、后三段（中段开始有偶尔会抢位的对手）。 */
  poolKey(kind, layer) {
    const cfg = Content.route().map;
    const late = layer >= cfg.late_from_layer;
    if (kind === 'battle') return late ? 'late' : layer >= cfg.mid_from_layer ? 'mid' : 'early';
    if (kind === 'elite') return late ? 'elite_late' : 'elite_early';
    return kind;
  },

  /**
   * 按种子生成一张图。同一个种子、同一份配置，图一模一样。
   * opts.attempts 只给测试用（设成 0 可以直接看兜底的那种排法）。
   */
  generate(seed, opts = {}) {
    const cfg = Content.route().map;
    let state = Rng.seedState(seed, 3);
    const rnd = () => {
      const r = Rng.next(state);
      state = r[1];
      return r[0] / RNG_M;
    };
    const int = (n) => Math.min(n - 1, Math.floor(rnd() * n));
    const weighted = (table, keys = Object.keys(table)) => {
      let total = 0;
      for (const k of keys) total += table[k];
      let x = rnd() * total;
      for (const k of keys) {
        x -= table[k];
        if (x < 0) return k;
      }
      return keys[keys.length - 1];
    };
    const shuffled = (list) => {
      const a = list.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const L = cfg.layers.length;
    const idOf = (layer, col) => `${layer}-${col}`;

    // 1. 每层几个节点、落在哪几列
    const cols = cfg.layers.map((spec) => {
      const w = spec.width ?? cfg.flex_width[0] + int(cfg.flex_width[1] - cfg.flex_width[0] + 1);
      return w >= 3 ? [0, 1, 2] : w === 2 ? [[0, 1], [0, 2], [1, 2]][int(3)] : [1];
    });

    // 2. 连线：每个节点至少有一条出路、一条来路；线不交叉；偶尔多连一条到斜对面
    const next = {};
    for (let i = 0; i < L; i++) for (const c of cols[i]) next[idOf(i, c)] = [];
    for (let i = 0; i + 1 < L; i++) {
      const A = cols[i];
      const B = cols[i + 1];
      const pairs = [];
      const has = (a, b) => pairs.some((p) => p[0] === a && p[1] === b);
      const crosses = (a, b) => pairs.some((p) => (p[0] - a) * (p[1] - b) < 0);
      const nearest = (list, x) => {
        let best = [];
        let bd = Infinity;
        for (const y of list) {
          const d = Math.abs(y - x);
          if (d < bd) {
            bd = d;
            best = [y];
          } else if (d === bd) best.push(y);
        }
        return best;
      };
      if (A.length === 1 || B.length === 1) {
        for (const a of A) for (const b of B) pairs.push([a, b]);
      } else {
        for (const a of A) {
          const cand = nearest(B, a).filter((b) => !crosses(a, b));
          const b = cand.length ? cand[int(cand.length)] : nearest(B, a)[0];
          if (!has(a, b)) pairs.push([a, b]);
        }
        for (const b of B) {
          if (pairs.some((p) => p[1] === b)) continue;
          const cand = nearest(A, b).filter((a) => !crosses(a, b));
          pairs.push([cand.length ? cand[int(cand.length)] : nearest(A, b)[0], b]);
        }
        for (const a of A) {
          for (const b of B) {
            if (Math.abs(a - b) > 1 || has(a, b) || crosses(a, b)) continue;
            if (rnd() < cfg.extra_edge_chance) pairs.push([a, b]);
          }
        }
      }
      for (const [a, b] of pairs) next[idOf(i, a)].push(idOf(i + 1, b));
    }
    for (const id in next) next[id].sort();
    const starts = cols[0].map((c) => idOf(0, c));

    // 3. 没写死的那几层，每个节点是什么。
    //    先定这一层的“脾气”（都打 / 都不打 / 有打有不打），再往里填；填完看每条路合不合规矩，不合就重排。
    const kinds = {};
    const flexLayers = [];
    for (let i = 0; i < L; i++) {
      if (cfg.layers[i].kind) for (const c of cols[i]) kinds[idOf(i, c)] = cfg.layers[i].kind;
      else flexLayers.push(i);
    }
    const calmKindsAt = (i) => CALM.filter((k) => k !== 'shop' || i >= cfg.shop_from_layer);
    const fillLayer = (i, lean, plain = false) => {
      const cs = cols[i];
      let fights = new Set();
      if (lean === 'fight') fights = new Set(cs);
      else if (lean === 'mixed' && cs.length > 1) fights = new Set(shuffled(cs).slice(0, 1 + int(cs.length - 1)));
      const eliteOk = !plain && i >= cfg.elite_from_layer && fights.size > 0 && rnd() < cfg.elite_chance;
      const elite = eliteOk ? [...fights][int(fights.size)] : -1;
      // 不打的节点：先各放一种不一样的，种类不够了再从头轮
      const table = {};
      for (const k of calmKindsAt(i)) table[k] = cfg.calm_kinds[k];
      const order = [];
      const left = Object.keys(table);
      while (left.length) {
        const k = plain ? left[0] : weighted(table, left);
        order.push(k);
        left.splice(left.indexOf(k), 1);
      }
      let n = plain ? i : 0;
      for (const c of cs) {
        if (fights.has(c)) kinds[idOf(i, c)] = c === elite ? 'elite' : 'battle';
        else kinds[idOf(i, c)] = order[n++ % order.length];
      }
    };
    const pathsOk = () => {
      let ok = true;
      const walk = (id, battles, fightRun, calmRun) => {
        if (!ok) return;
        const kind = kinds[id];
        const fight = RouteMap.isFight(kind);
        const b = battles + (fight ? 1 : 0);
        const fr = fight ? fightRun + 1 : 0;
        const cr = fight ? 0 : calmRun + 1;
        if (fr > cfg.max_fight_run || cr > cfg.max_calm_run || b > cfg.battles_per_path[1]) {
          ok = false;
          return;
        }
        if (next[id].length === 0) {
          if (b < cfg.battles_per_path[0]) ok = false;
          return;
        }
        for (const n of next[id]) {
          // 连着两站不能是同一种不打架的节点（歇脚之后又是歇脚）
          if (!fight && flat(kind) === flat(kinds[n])) {
            ok = false;
            return;
          }
          walk(n, b, fr, cr);
        }
      };
      for (const id of starts) walk(id, 0, 0, 0);
      return ok;
    };
    let ok = false;
    const attempts = opts.attempts ?? cfg.attempts;
    for (let attempt = 0; attempt < attempts && !ok; attempt++) {
      for (const i of flexLayers) fillLayer(i, weighted(cfg.lean));
      ok = pathsOk();
    }
    if (!ok) flexLayers.forEach((i, n) => fillLayer(i, cfg.fallback_lean[n % cfg.fallback_lean.length], true));

    // 4. 要打的节点各配一场遭遇：同一层尽量不重样
    const nodes = {};
    const layers = [];
    for (let i = 0; i < L; i++) {
      const used = new Set();
      const row = [];
      for (const c of cols[i]) {
        const id = idOf(i, c);
        const kind = kinds[id];
        let enc = '';
        if (RouteMap.isFight(kind)) {
          const key = RouteMap.poolKey(kind, i);
          const pool = cfg.pools[key];
          const fresh = pool.filter((e) => !used.has(e));
          const from = fresh.length ? fresh : pool;
          enc = from[int(from.length)];
          used.add(enc);
        }
        nodes[id] = { id, layer: i, col: c, kind, enc, next: next[id] };
        row.push(id);
      }
      layers.push(row);
    }
    return { layers, nodes, fallback: !ok };
  },

  /** 从这几个节点出发（含它们自己）还走得到的所有节点。 */
  reachable(map, fromIds) {
    const seen = new Set();
    const stack = fromIds.slice();
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      for (const n of map.nodes[id].next) stack.push(n);
    }
    return seen;
  },

  /** 从起点到终点的每一条路（节点 id 的列表）。图很小，直接全列出来。 */
  paths(map) {
    const out = [];
    const walk = (id, trail) => {
      const t = trail.concat(id);
      const nx = map.nodes[id].next;
      if (nx.length === 0) out.push(t);
      else for (const n of nx) walk(n, t);
    };
    for (const id of map.layers[0]) walk(id, []);
    return out;
  },
};
