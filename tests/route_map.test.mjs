// 路线图的生成：同一个种子同一张图，每张图、每条路都守 data/route.json 里写的规矩。
import { test, T } from './kit.mjs';
import { Content } from '../src/core/content.js';
import { RouteMap } from '../src/run/route_map.js';

const SEEDS = 600;
const flat = (k) => (k === 'rest_final' ? 'rest' : k);

/** 一张图里所有该守的规矩；不对的地方记到 t 里。 */
function checkMap(t, map, tag) {
  const cfg = Content.route().map;
  const L = cfg.layers.length;
  t.eq(map.layers.length, L, `${tag} 层数`);
  const incoming = {};
  for (let i = 0; i < L; i++) {
    const row = map.layers[i];
    const spec = cfg.layers[i];
    if (spec.width) t.eq(row.length, spec.width, `${tag} 第 ${i} 层写死的节点数`);
    else t.ok(row.length >= cfg.flex_width[0] && row.length <= cfg.flex_width[1], `${tag} 第 ${i} 层有 ${row.length} 个节点`);
    const colsSeen = row.map((id) => map.nodes[id].col);
    t.ok(colsSeen.every((c, k) => [0, 1, 2].includes(c) && (k === 0 || c > colsSeen[k - 1])), `${tag} 第 ${i} 层的列 ${colsSeen}`);
    const encs = [];
    const calm = [];
    for (const id of row) {
      const n = map.nodes[id];
      t.eq(n.layer, i, `${tag} ${id} 记的层`);
      if (spec.kind) t.eq(n.kind, spec.kind, `${tag} ${id} 应该是写死的那种节点`);
      else t.ok(['battle', 'elite', 'rest', 'shop', 'study'].includes(n.kind), `${tag} ${id} 是 ${n.kind}`);
      if (RouteMap.isFight(n.kind)) {
        t.ok(!!Content.encounter(n.enc).name, `${tag} ${id} 配的遭遇 ${n.enc} 不存在`);
        encs.push(n.enc);
        const late = i >= cfg.late_from_layer;
        const key = n.kind === 'battle' ? (late ? 'late' : i >= cfg.mid_from_layer ? 'mid' : 'early') : n.kind === 'elite' ? (late ? 'elite_late' : 'elite_early') : n.kind;
        t.ok(cfg.pools[key].includes(n.enc), `${tag} ${id}（${n.kind}）配了别的池子里的 ${n.enc}`);
      } else {
        t.eq(n.enc, '', `${tag} ${id} 不打架却配了遭遇`);
        calm.push(n.kind);
      }
      if (n.kind === 'elite') t.ok(i >= cfg.elite_from_layer, `${tag} ${id} 强敌出现得太早`);
      if (n.kind === 'shop') t.ok(i >= cfg.shop_from_layer, `${tag} ${id} 商铺出现得太早`);
      // 线：只连到上一层、不重复；除了终点都有出路
      t.ok(i === L - 1 ? n.next.length === 0 : n.next.length >= 1, `${tag} ${id} 的出路 ${n.next}`);
      t.eq(new Set(n.next).size, n.next.length, `${tag} ${id} 的出路有重复`);
      for (const nx of n.next) {
        t.ok(map.layers[i + 1]?.includes(nx), `${tag} ${id} 连到了不在上一层的 ${nx}`);
        incoming[nx] = (incoming[nx] ?? 0) + 1;
      }
    }
    t.ok(row.filter((id) => map.nodes[id].kind === 'elite').length <= 1, `${tag} 第 ${i} 层有两个强敌`);
    if (!spec.kind) t.eq(new Set(encs).size, encs.length, `${tag} 第 ${i} 层有两场一样的遭遇 ${encs}`);
    if (calm.length > 1) t.ok(new Set(calm).size > 1, `${tag} 第 ${i} 层不打架的节点全是 ${calm[0]}`);
    if (i > 0) for (const id of row) t.ok(incoming[id] >= 1, `${tag} ${id} 没有来路`);
    // 线不交叉
    if (i + 1 < L) {
      const pairs = [];
      for (const id of row) for (const nx of map.nodes[id].next) pairs.push([map.nodes[id].col, map.nodes[nx].col]);
      let crossed = false;
      for (const p of pairs) for (const q of pairs) if ((p[0] - q[0]) * (p[1] - q[1]) < 0) crossed = true;
      t.ok(!crossed, `${tag} 第 ${i} 层往上的线有交叉`);
    }
  }
  // 每一条路
  const paths = RouteMap.paths(map);
  t.ok(paths.length >= 3, `${tag} 只有 ${paths.length} 条路`);
  for (const p of paths) {
    const ks = p.map((id) => map.nodes[id].kind);
    t.eq(p.length, L, `${tag} 路 ${p} 的长度`);
    const battles = ks.filter(RouteMap.isFight).length;
    t.ok(battles >= cfg.battles_per_path[0] && battles <= cfg.battles_per_path[1], `${tag} 路 ${ks} 有 ${battles} 战`);
    let fr = 0;
    let cr = 0;
    for (let k = 0; k < ks.length; k++) {
      const fight = RouteMap.isFight(ks[k]);
      fr = fight ? fr + 1 : 0;
      cr = fight ? 0 : cr + 1;
      t.ok(fr <= cfg.max_fight_run, `${tag} 路 ${ks} 连打了 ${fr} 场`);
      t.ok(cr <= cfg.max_calm_run, `${tag} 路 ${ks} 连着 ${cr} 站不打`);
      if (k > 0 && !fight) t.ok(flat(ks[k]) !== flat(ks[k - 1]), `${tag} 路 ${ks} 连着两站都是 ${ks[k]}`);
    }
    t.eq(ks[ks.length - 1], 'final', `${tag} 路的终点`);
  }
}

test('路线图：同一个种子同一张图', (t) => {
  const seen = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const a = RouteMap.generate(seed);
    t.same(RouteMap.generate(seed), a, `种子 ${seed} 生成两次`);
    seen.add(JSON.stringify(a));
  }
  t.ok(seen.size >= 55, `60 个种子只出了 ${seen.size} 张不同的图`);
  // 很大的种子（界面上用时间戳当种子）也一样
  t.same(RouteMap.generate(1796176610123), RouteMap.generate(1796176610123), '大种子生成两次');
});

test(`路线图：${SEEDS} 张图，每张、每条路都守规矩`, (t) => {
  let fallback = 0;
  const kinds = {};
  let branching = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const map = RouteMap.generate(seed);
    if (map.fallback) fallback++;
    checkMap(t, map, `种子 ${seed}`);
    for (const id in map.nodes) kinds[map.nodes[id].kind] = (kinds[map.nodes[id].kind] ?? 0) + 1;
    if (Object.values(map.nodes).some((n) => n.layer > 0 && n.layer < 3 && n.next.length > 1)) branching++;
  }
  t.ok(fallback <= SEEDS * 0.01, `${fallback} 张图排不出来、用了兜底的排法`);
  for (const k of ['battle', 'elite', 'rest', 'shop', 'study']) t.ok((kinds[k] ?? 0) >= SEEDS * 0.5, `${k} 节点太少：${kinds[k] ?? 0}`);
  t.ok(branching >= SEEDS * 0.8, `只有 ${branching} 张图在掌门之前有岔路`);
});

test('路线图：排不出来时兜底的排法也守规矩', (t) => {
  for (let seed = 1; seed <= 120; seed++) {
    const map = RouteMap.generate(seed, { attempts: 0 });
    t.ok(map.fallback, `种子 ${seed} 应该走兜底`);
    checkMap(t, map, `兜底·种子 ${seed}`);
  }
});

test('路线图：上面那套检查自己管用（把图改坏，要查得出来）', (t) => {
  const breakIt = (name, mutate) => {
    const map = structuredClone(RouteMap.generate(11));
    mutate(map);
    const probe = new T('probe');
    checkMap(probe, map, name);
    t.ok(probe.failures.length > 0, `${name}：改坏了却没查出来`);
  };
  const first = (map, pred) => Object.values(map.nodes).find(pred);
  breakIt('不打架的节点改成战斗', (m) => {
    const n = first(m, (x) => ['rest', 'shop', 'study'].includes(x.kind));
    n.kind = 'battle';
    n.enc = Content.route().map.pools.early[0];
    for (const o of Object.values(m.nodes)) if (!RouteMap.isFight(o.kind) && o.kind !== 'rest_final') { o.kind = 'battle'; o.enc = Content.route().map.pools.early[0]; }
  });
  breakIt('掐断一个节点的出路', (m) => { first(m, (x) => x.layer === 2).next = []; });
  breakIt('决战前塞一个歇脚', (m) => { for (const id of m.layers[6]) { m.nodes[id].kind = 'rest'; m.nodes[id].enc = ''; } });
  breakIt('第一层放商铺', (m) => { const n = m.nodes[m.layers[1][0]]; n.kind = 'shop'; n.enc = ''; });
  breakIt('连到隔一层的节点', (m) => { m.nodes[m.layers[0][0]].next = [m.layers[2][0]]; });
  // 没改的图是干净的
  const clean = new T('probe');
  checkMap(clean, RouteMap.generate(11), '原图');
  t.eq(clean.failures.length, 0, '没改的图不该报错');
});
