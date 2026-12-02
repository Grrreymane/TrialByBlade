// “路上”那一页的路线图：整张图画出来，走过的、现在能去的、以后还走得到的一眼分得清；
// 点一个节点看那里有什么，能去的再点“出发”。右边（窄屏在下面）还是行囊。
import { h, clear, add } from './dom.js';
import { icon, glyph, emblem, healArt } from './art.js';
import { LEVELS, tierNotes } from './texts.js';
import { Content } from '../core/content.js';
import { RunLogic } from '../run/run_logic.js';
import { RouteMap } from '../run/route_map.js';
import { portrait } from '../view/portraits.js';
import { statusBar, loadoutPanel, sceneArt } from './pages.js';

/** 每种节点长什么样：图标、图例上的叫法、颜色。掌门不用图标，用他本人的头像。 */
export const KIND_LOOK = {
  start: { glyph: 'clash', name: '战斗', tone: 'ink' },
  battle: { glyph: 'clash', name: '战斗', tone: 'ink' },
  elite: { glyph: 'elite', name: '强敌', tone: 'cinnabar' },
  rest: { glyph: 'fire', name: '歇脚', tone: 'jade' },
  rest_final: { glyph: 'fire', name: '歇脚', tone: 'jade' },
  shop: { glyph: 'coin', name: '商铺', tone: 'gold' },
  study: { glyph: 'scroll', name: '研习', tone: 'indigo' },
  trial: { glyph: '', name: '掌门', tone: 'cinnabar' },
  final: { glyph: '', name: '掌门', tone: 'cinnabar' },
};
const LEGEND = ['battle', 'elite', 'rest', 'shop', 'study', 'trial'];
const FACE = { w: 132, h: 132, zoom: 2.5, lift: 0.83, turn: -22, pitch: 6 };
const COL_X = [20, 50, 80];

/** 把一个字符串变成 -1～1 之间的一个固定的数（让节点别排得太整齐，每局、每个节点各不一样）。 */
function wobble(text) {
  let x = 2166136261;
  for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
  return ((x >>> 0) % 2001) / 1000 - 1;
}

/** 每一层在竖直方向占多少地方（掌门的头像大，前后要多留一点）。 */
const ROOM = { trial: 1.3, final: 1.5 };

/** 每个节点画在哪：{id: [左起百分之几, 上起百分之几]}。最下面是起点，最上面是决战。 */
export function layout(map, seed) {
  const room = map.layers.map((row) => ROOM[map.nodes[row[0]].kind] ?? 1);
  const total = room.reduce((a, b) => a + b, 0);
  const pos = {};
  let below = 0;
  map.layers.forEach((row, i) => {
    for (const id of row) {
      const n = map.nodes[id];
      const alone = row.length === 1;
      const x = COL_X[n.col] + (alone ? 0 : wobble(`${seed}x${id}`) * 5);
      const v = (below + room[i] / 2 + (alone ? 0 : wobble(`${seed}y${id}`) * 0.06)) / total;
      pos[id] = [x, 98.5 - v * 97];
    }
    below += room[i];
  });
  return pos;
}

/** 图后面淡淡的一层景：下面竹林，中间云，上面群山。 */
function backdrop() {
  const W = 400;
  const H = 548;
  let s = '';
  s += `<path d="M0 118 L46 52 L78 96 L128 22 L170 92 L214 44 L258 102 L306 38 L352 96 L400 60 V150 H0 Z" fill="#9aa5ae" opacity=".34"/>`;
  s += `<path d="M40 150 L112 70 L160 132 L210 84 L262 140 L320 92 L380 150 Z" fill="#74828e" opacity=".3"/>`;
  s += `<path d="M128 22 l-11 16 l9 -3 l5 7 l7 -6 Z M306 38 l-10 14 l8 -3 l5 6 l6 -5 Z M214 44 l-8 12 l7 -2 l4 5 l5 -4 Z" fill="#fbfaf4" opacity=".8"/>`;
  for (const [cx, cy, rx] of [[60, 170, 90], [300, 182, 120], [180, 160, 70], [350, 330, 90], [40, 318, 80], [210, 344, 60]]) {
    s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="13" fill="#fbfaf4" opacity=".55"/>`;
  }
  for (let i = 0; i < 16; i++) {
    const x = 6 + ((i * 53) % 392);
    const g = ['#6f8f5a', '#7d9b62', '#8aa86b', '#5f8554'][i % 4];
    const lean = ((i * 7) % 9) - 4;
    const top = 392 + ((i * 29) % 46);
    s += `<path d="M${x} ${H} L${x + lean} ${top}" stroke="${g}" stroke-width="${3 + (i % 3)}" opacity=".3"/>`;
    s += `<path d="M${x + lean} ${top + 10} q14 4 22 16 M${x + lean} ${top + 18} q-12 6 -18 18" stroke="#5f8554" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".3"/>`;
  }
  return `<svg class="backdrop" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${s}</svg>`;
}

/** 不打架的节点，预览牌上面那幅图。 */
function calmArt(pv, run) {
  if (pv.kind === 'shop') {
    const sc = Content.config().shop;
    const tile = (what, name, price, x) => `<g transform="translate(${x} 14)">
      <rect width="84" height="80" rx="6" fill="#f4eedd" stroke="#26221e" stroke-width="1.6"/>
      <g transform="translate(26 8) scale(.66)" fill="none" stroke="#b07c1e" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="color:#b07c1e">${glyph(what)}</g>
      <text x="42" y="56" text-anchor="middle" font-family="WmTitle, KaiTi, serif" font-size="17" fill="#26221e">${name}</text>
      <text x="42" y="73" text-anchor="middle" font-size="13" fill="#b07c1e">${price} 银两</text></g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 108"><rect width="300" height="108" fill="#ece4cf"/>${tile('sword', '秘技', sc.technique_price, 12)}${tile('breath', '心法', sc.passive_price, 108)}${tile('heal', '汤药', sc.potion_price, 204)}</svg>`;
  }
  if (pv.kind === 'study') return emblem('scroll', '研习', 300, 108, '#2f4d75');
  return healArt(300, 108, pv.heal);
}

/** 选中一个节点之后的那张预览牌。state: open 现在能去 / here、done 走过了 / ahead 还没到 / off 走不到了。 */
function previewCard(app, run, id, state) {
  const pv = RunLogic.nodePreview(run, id);
  const look = KIND_LOOK[pv.kind];
  const fight = pv.enemies.length > 0;
  const foes = pv.enemies.map((e) => {
    const img = portrait(app.stage, e.id, e.weapon, { w: 120, h: 150, turn: 20, zoom: 1.0, lift: 0.5, pitch: 10 });
    const known = Content.enemy(e.id).techniques ?? [];
    const lv = LEVELS[e.tier?.level ?? 1];
    const notes = tierNotes(e.tier?.atk, e.tier?.def);
    const el = h('div.foe',
      h('img', { src: img, alt: e.name, draggable: false }),
      h('span', e.kind === 'master' ? `${e.school} · ${e.name}` : `${e.name} × ${e.count}`),
      h('span.seal-chip', { style: { color: lv.color } }, lv.name),
    );
    app.tip.bind(el, () => `${e.name}（${lv.name}${notes.length ? ' · ' + notes.join(' · ') : ''}）\n${lv.desc}\n${e.blurb}${known.length ? '\n会用：' + known.map((t) => Content.nameOf(t)).join('、') : ''}`);
    return el;
  });
  let body;
  if (fight) body = [h('div.foes', foes), pv.reward_text ? h('div.reward', `胜利可得 · ${pv.reward_text}`) : null];
  else {
    let line = pv.desc;
    if (pv.heal > 0) {
      const actual = RunLogic.healPreview(run, pv.heal);
      line = actual === pv.heal ? `体力 +${pv.heal}` : `体力 +${pv.heal}（你现在去，实际 +${actual}）`;
    } else if (pv.kind === 'shop') line = `${pv.desc}你现在有 ${run.silver} 银两。`;
    body = [h('div.desc', line)];
  }
  const NOTE = { here: '刚走过这里', done: '已经走过', ahead: '还没走到这里', off: '这条路走不到了' };
  const action = state === 'open'
    ? h('button.btn.seal.go', { onclick: () => app.depart(id) }, pv.final ? '登台 ▸' : '出发 ▸')
    : h('div.note', NOTE[state]);
  return h(`div.card.still.node-card.t-${look.tone}`,
    h('div.scene', { html: fight ? sceneArt(pv.theme) : calmArt(pv, run) }),
    h('div.row.between',
      h('div.name', pv.name),
      h('span.kind-chip', { html: look.glyph ? icon(look.glyph, 17) : '' }, fight ? (pv.label || look.name) : look.name),
    ),
    body,
    action,
  );
}

export function mapHubPage(app, run) {
  const page = h('div.page.fade-in.hub-map');
  const map = run.map;
  const pos = layout(map, run.seed);
  const picked = { id: '' };

  const draw = () => {
    const keep = page.scrollTop;
    clear(page);
    const options = RunLogic.routeOptions(run);
    const walked = new Set(run.path);
    const ahead = RouteMap.reachable(map, options);
    const stateOf = (id) => (id === run.at ? 'here' : walked.has(id) ? 'done' : options.includes(id) ? 'open' : ahead.has(id) ? 'ahead' : 'off');
    if (picked.id === '' && options.length === 1) picked.id = options[0];

    // 线
    let edges = '';
    for (const id in map.nodes) {
      for (const nx of map.nodes[id].next) {
        const [x1, y1] = pos[id];
        const [x2, y2] = pos[nx];
        const ym = (y1 + y2) / 2;
        const i = run.path.indexOf(id);
        const cls = i >= 0 && run.path[i + 1] === nx ? 'walked'
          : id === run.at && options.includes(nx) ? 'open'
          : (ahead.has(id) && ahead.has(nx)) ? 'ahead' : 'off';
        edges += `<path class="${cls}" d="M${x1.toFixed(2)} ${y1.toFixed(2)} C${x1.toFixed(2)} ${ym.toFixed(2)} ${x2.toFixed(2)} ${ym.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}" vector-effect="non-scaling-stroke"/>`;
      }
    }

    // 节点
    const slot = h('div.picked');
    const nodeEls = {};
    const select = (id, quiet = false) => {
      picked.id = id;
      for (const k in nodeEls) nodeEls[k].classList.toggle('sel', k === id);
      clear(slot);
      if (id) slot.append(previewCard(app, run, id, stateOf(id)));
      else slot.append(h('div.pick-hint', { html: icon('eye', 22) }, h('span', options.length > 1 ? '点一个发亮的节点，看看那里有什么' : '点图上的节点，看看那里有什么')));
      if (!quiet) {
        app.sound('click');
        // 窄屏上预览牌贴在屏幕底下：别让它把刚点的节点盖住
        requestAnimationFrame(() => {
          const el = nodeEls[id];
          if (!el || !slot.isConnected || getComputedStyle(slot).position !== 'sticky') return;
          const over = el.getBoundingClientRect().bottom + 10 - slot.getBoundingClientRect().top;
          if (over > 0) page.scrollBy({ top: over, behavior: 'smooth' });
        });
      }
    };
    const board = h('div.map', { html: backdrop() + `<svg class="edges" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">${edges}</svg>` });
    for (const id in map.nodes) {
      const n = map.nodes[id];
      const look = KIND_LOOK[n.kind];
      const st = stateOf(id);
      const master = n.kind === 'trial' || n.kind === 'final';
      let face;
      if (master) {
        const mid = Content.encounterEnemyIds(n.enc, run.weapon)[0];
        face = h('img', { src: portrait(app.stage, mid, Content.enemy(mid).weapon, FACE), alt: '', draggable: false });
      } else face = h('span', { html: icon(look.glyph, 26) });
      const el = h(`div.map-node.k-${n.kind}.t-${look.tone}.${st}` + (master ? '.big' : ''), {
        style: { left: `${pos[id][0]}%`, top: `${pos[id][1]}%` },
        title: look.name,
        onclick: () => select(id),
      }, h('span.mn-face', face));
      el.dataset.node = id;
      if (st === 'here') el.append(h('img.mn-you', { src: portrait(app.stage, 'PLAYER', run.weapon, FACE), alt: '', draggable: false }));
      nodeEls[id] = el;
      board.append(el);
    }
    const legend = h('div.map-legend', LEGEND.map((k) => h(`span.lg.t-${KIND_LOOK[k].tone}`,
      k === 'trial' ? h('i.lg-dot') : h('i', { html: icon(KIND_LOOK[k].glyph, 17) }), KIND_LOOK[k].name)));

    add(page, [h('div.inner',
      statusBar(app, run, '问锋之路'),
      h('div.hub-body',
        h('div.map-panel', board, legend),
        h('div.hub-side', slot, loadoutPanel(app, run, draw)),
      ),
    )]);
    select(picked.id, true);
    page.scrollTop = keep;
    return nodeEls;
  };

  const nodeEls = draw();
  // 一进来先把“现在能去的那一层”放到看得见的地方（手机上图比一屏高）
  requestAnimationFrame(() => {
    const first = RunLogic.routeOptions(run)[0];
    nodeEls[first]?.scrollIntoView({ block: 'center' });
  });
  return page;
}

/** 结局页上那一行“这一趟走过的路”。 */
export function pathTrail(app, run) {
  if (!run.map) return null;
  return h('div.end-trail', run.path.map((id, i) => {
    const n = run.map.nodes[id];
    const look = KIND_LOOK[n.kind];
    const master = n.kind === 'trial' || n.kind === 'final';
    const lost = run.result.outcome !== 'VICTORY' && i === run.path.length - 1;
    let face;
    if (master) {
      const mid = Content.encounterEnemyIds(n.enc, run.weapon)[0];
      face = h('img', { src: portrait(app.stage, mid, Content.enemy(mid).weapon, FACE), alt: '', draggable: false });
    } else face = h('span', { html: icon(look.glyph, 20) });
    return [i > 0 ? h('i.seg') : null, h(`span.map-node.mini.t-${look.tone}` + (lost ? '.lost' : '.done') + (master ? '.big' : ''), { title: look.name }, h('span.mn-face', face))];
  }));
}
