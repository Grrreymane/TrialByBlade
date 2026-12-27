// 战斗以外的界面。每个函数搭一页 DOM，按钮按下去调 act 里的事。字尽量少。
import { h, svg } from './dom.js';
import { icon } from './icons.js';
import { seal, NUM, FOE_LINE, BOUNTY_ICON, SCENE_ICON } from './hud.js';
import { ARTS, SCHOOLS, compile } from '../game/arts.js';
import { HEROES } from '../game/heroes.js';
import { FOES } from '../game/foes.js';
import { BOSS, RIVAL, SCENES, HEAT, EASY } from '../game/plans.js';
import { EVENTS, options, node, canRaise } from '../game/run.js';
import { snap } from './snap.js';

const WEAPON = { tiger: 'sword', wolf: 'spear', fox: 'bow' };
export const CHAPTERS = [['第一章', '武馆石院'], ['第二章', '竹林月夜'], ['第三章', '雪岭之巅']];
const btn = (cls, on, ...kids) => {
  const p = kids[0] && typeof kids[0] === 'object' && !(kids[0] instanceof Node) && !Array.isArray(kids[0]) ? kids.shift() : {};
  return h('button.' + cls, { onclick: on, ...p }, ...kids);
};
const purse = (n) => h('span.purse', icon('coin'), h('b.num', n));

// ---------- 首页 ----------

export function titlePage(app) {
  const s = app.store;
  const k = app.hero;
  const H = HEROES[k];
  const run = s.run;
  const heat = app.heat;
  const top = s.heat ?? 0;
  return h('div.page.title',
    h('div.brand', h('h1', '论剑'), h('p', '画一笔，斩一路')),
    h('div.side',
      h('div.who',
        h('div.nm', h('span.wp', icon(WEAPON[k])), h('b', H.name), h('span.st', Array.from({ length: H.hp }, () => icon('heart', 'r')), Array.from({ length: H.qi }, () => icon('qi', 'q')))),
        h('p', H.line),
        s.wins?.[k] ? h('p.dim', `通关 ${s.wins[k]} 次`) : null,
      ),
      h('div.heat', btn('mini', () => app.setHeat(heat - 1), { disabled: heat <= -1 }, '◀'), h('span', h('b', heat > 0 ? `${NUM[heat]}重天` : heat < 0 ? '入门' : '江湖'), h('em', heat > 0 ? HEAT[heat].text : heat < 0 ? EASY.text : top ? '' : '通关一次，再往上走')), btn('mini', () => app.setHeat(heat + 1), { disabled: heat >= top }, '▶')),
      run ? btn('go', () => app.resume(), icon('fast'), '接着打') : null,
      btn(run ? 'go.ghost' : 'go', () => app.newGame(), run ? '重新开始' : '出发'),
    ),
    h('nav',
      btn('nav', () => app.daily(), icon('sun'), h('em', '每日')),
      btn('nav', () => app.codex(), icon('book'), h('em', '图鉴')),
      btn('nav', () => app.settings(), icon('gear'), h('em', '设置')),
    ),
  );
}

// ---------- 路线 ----------

const KIND = { battle: ['battle', '遭遇'], elite: ['elite', '强敌'], shop: ['shop', '商铺'], rest: ['rest', '客栈'], event: ['event', '奇遇'], boss: ['boss', '掌门'] };
const ridge = (rng, w, y, amp, step) => {
  let d = `M0 ${y}`;
  for (let x = 0; x <= w + step; x += step) d += ` L${x} ${(y - amp * (0.3 + rng() * 0.7) * (0.6 + 0.4 * Math.sin(x * 0.008 + y))).toFixed(0)}`;
  return d + ` L${w + step * 2} 900 L0 900Z`;
};
export function mapPage(app) {
  const run = app.run;
  const wide = app.wide;
  const can = options(run);
  const W = wide ? 1000 : 560, Hh = wide ? 440 : 820;
  const pos = (n) => {
    const u = (n.layer + 0.5) / 6, v = n.n === 1 ? 0.5 : 0.17 + (0.66 * n.col) / (n.n - 1);
    const j = ((n.seed % 97) / 97 - 0.5) * 0.045, j2 = ((n.seed % 89) / 89 - 0.5) * 0.05;
    return wide ? [W * (0.045 + 0.92 * u + j), Hh * (0.06 + 0.86 * (n.layer === 5 ? 0.48 : v + j2))] : [W * (n.layer === 5 ? 0.5 : v + j), Hh * (0.965 - 0.93 * u + j2)];
  };
  let r = run.seed >>> 0;
  const rng = () => { r = (Math.imul(r ^ (r >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return r / 4294967296; };
  const walked = new Set(run.trail.filter((t) => t.ch === run.ch).map((t) => t.id));
  let lines = '';
  for (const a of run.map) for (const id of a.to) {
    const b = node(run, id);
    const [x0, y0] = pos(a), [x1, y1] = pos(b);
    const done = walked.has(a.id) && walked.has(b.id), next = a.id === run.at && can.includes(b.id);
    const mx = (x0 + x1) / 2 + (wide ? 0 : (y1 - y0) * 0.08), my = (y0 + y1) / 2 + (wide ? (x1 - x0) * 0.08 * ((a.col + b.col) % 2 ? 1 : -1) : 0);
    lines += `<path class="${done ? 'done' : next ? 'next' : ''}" d="M${x0} ${y0} Q${mx} ${my} ${x1} ${y1}"/>`;
  }
  const hills = [0.5, 0.68, 0.86].map((k, i) => `<path class="hill h${i}" d="${ridge(rng, W, Hh * k, Hh * 0.24, 26 + i * 9)}"/>`).join('');
  const field = h('div.field', { style: { aspectRatio: `${W} / ${Hh}` } },
    svg(`<svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none"><g class="road">${lines}</g></svg>`),
    run.map.map((n) => {
      const [x, y] = pos(n);
      const scene = n.kind === 'battle' ? n.scene : '', foe = n.kind === 'elite' && run.rival.hp > 0; // 强敌那一站：对头守着
      const ic = scene ? SCENE_ICON[scene] : KIND[n.kind][0], name = scene ? SCENES[scene].name : foe ? RIVAL[run.ch].name : KIND[n.kind][1];
      const st = n.id === run.at ? 'here' : walked.has(n.id) ? 'past' : can.includes(n.id) ? 'can' : n.layer < (run.at ? node(run, run.at).layer : 0) ? 'gone' : '';
      const boss = n.kind === 'boss';
      return h('button.node.k-' + n.kind, { class: st + (foe ? ' foe' : ''), style: { left: `${(x / W) * 100}%`, top: `${(y / Hh) * 100}%` }, disabled: st !== 'can', onclick: () => app.enter(n.id), 'aria-label': name },
        boss || foe ? h('img', { src: snap(app.stage, (boss ? BOSS : RIVAL)[run.ch].type, { zoom: 0.8, lift: -0.02 }), alt: '' }) : icon(ic),
        h('em', boss ? BOSS[run.ch].name : name),
      );
    }),
  );
  return h('div.page.map',
    h('div.scroll',
      svg(`<svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none">${hills}</svg>`, 'hills'),
      h('div.head', h('div.ch', h('small', CHAPTERS[run.ch][0]), h('b', CHAPTERS[run.ch][1])), bag(app), btn('nav', () => app.pause(), icon('menu'))),
      field,
    ),
  );
}

/** 身上的东西：体力、剑锋、银子、心法。 */
export function bag(app) {
  const run = app.run;
  return h('div.bag',
    h('span.hp', icon('heart', 'r'), h('b.num', `${run.hp}/${run.max}`)),
    h('span', icon(WEAPON[run.hero]), h('b.num', run.edge)),
    purse(run.silver),
    h('span.mine', Object.keys(run.arts).map((id) => btn('x', (e) => app.artInfo(id, e.currentTarget), seal(id, run.arts[id])))),
  );
}

// ---------- 心法牌 ----------

/** 一张心法牌。have：已经几重。 */
export function artCard(id, have, { price = null, sold = false, poor = false, on = null, count = 0 } = {}) {
  const a = ARTS[id], lv = Math.min(a.lv.length, have + 1), S = SCHOOLS[a.school];
  const next = S.at.find((n) => count < n);
  return h('button.card.s-' + a.school, { class: `t${a.tier}${sold ? ' sold' : ''}${poor ? ' poor' : ''}`, onclick: on, disabled: sold || poor },
    h('span.sch', S.name, next ? h('i', `${Math.min(next, count + 1)}/${next}`) : null),
    h('b.ch', a.char),
    h('div.tx', h('h3', a.name, have ? h('em', `升到${NUM[lv]}重`) : null), h('p', a.text(lv)), h('span.pips', Array.from({ length: a.lv.length }, (_, k) => h(k < have ? 'u.on' : k < lv ? 'u.new' : 'u')))),
    price !== null ? h('span.price', sold ? '卖了' : [icon('coin'), price]) : null,
  );
}

/** 点开一枚印：这一门凑了几重、有什么送。 */
export function artSheet(app, id) {
  const lv = app.run?.arts[id] ?? 0, a = ARTS[id], S = SCHOOLS[a.school];
  const n = app.run ? compile(app.run.arts).count[a.school] ?? 0 : 0;
  return h('div.sheet.s-' + a.school,
    h('b.big', a.char),
    h('div', h('h3', a.name), a.lv.map((_, k) => h('p', { class: k + 1 === lv ? 'now' : k + 1 < lv ? 'dim' : 'dim' }, `${NUM[k + 1]}重　${a.text(k + 1)}`)),
      h('div.gift', h('h4', `${S.name}　${n} 重`), S.at.map((need, k) => h('p', { class: n >= need ? 'now' : 'dim' }, `凑 ${need}　${S.text[k]}`)))),
  );
}

// ---------- 出师、奖励 ----------

/** 开局：三招里带走一招。 */
export function startPage(app) {
  const run = app.run;
  return h('div.page.reward',
    h('h2', '带一招下山'),
    h('div.cards', run.offer.picks.map((id) => artCard(id, 0, { on: () => app.setOut(id) }))),
  );
}

export function rewardPage(app) {
  const run = app.run, o = run.offer;
  const { count } = compile(run.arts);
  return h('div.page.reward',
    h('h2', o.kind === 'boss' ? '胜过掌门' : o.slain ? `斩了${RIVAL[run.ch].name}` : '学一个'),
    h('div.gain', purse('+' + o.silver), o.pay.won.map((k) => h('span.won', icon(BOUNTY_ICON[k]), { lian: '多看一张', kuai: '打得快', wu: '没挨打' }[k])), o.kind === 'boss' ? h('span', icon(WEAPON[run.hero]), '剑锋 +1　', icon('heart', 'r'), '+3') : h('span', icon('heart', 'r'), '+1')),
    h('div.cards', { class: o.picks.length > 3 ? 'four' : '' }, o.picks.map((id) => artCard(id, run.arts[id] ?? 0, { on: () => app.pick(id), count: count[ARTS[id].school] ?? 0 }))),
    h('div.row', btn('sub', () => app.reroll(), { disabled: run.silver < o.reroll }, '换一批', icon('coin'), o.reroll), btn('sub', () => app.skip(), '不要', icon('coin'), '+8')),
  );
}

// ---------- 商铺、客栈、奇遇 ----------

export function shopPage(app) {
  const run = app.run, o = run.offer;
  const { count } = compile(run.arts);
  const ware = (ic, name, text, it, what, off = false) => h('button.ware', { disabled: it.sold || run.silver < it.price || off, class: it.sold ? 'sold' : '', onclick: () => app.buy(what) }, icon(ic), h('div', h('b', name), h('p', text)), h('span.price', it.sold ? '卖了' : [icon('coin'), it.price]));
  return h('div.page.side-page',
    h('div.panel', h('header', h('h2', '商铺'), purse(run.silver)),
      h('div.cards.small', o.arts.map((it, i) => artCard(it.id, run.arts[it.id] ?? 0, { price: it.price, sold: it.sold, poor: run.silver < it.price, on: () => app.buy(i), count: count[ARTS[it.id].school] ?? 0 }))),
      h('div.wares', ware('wine', '药酒', '回 2 点体力', o.wine, 'wine', run.hp >= run.max), ware('stone', '磨刀石', '剑锋 +1，每一下都重 1 点', o.stone, 'stone')),
      btn('go', () => app.leave(), '走')),
  );
}

export function restPage(app) {
  const run = app.run, o = run.offer;
  const can = canRaise(run);
  return h('div.page.side-page',
    h('div.panel', h('header', h('h2', '客栈'), h('span.purse', icon('heart', 'r'), h('b.num', `${run.hp}/${run.max}`))),
      h('button.ware', { onclick: () => app.rest('heal'), disabled: run.hp >= run.max }, icon('rest'), h('div', h('b', '睡一觉'), h('p', `回 ${o.heal} 点体力`))),
      can.length ? h('p.or', '或者，练熟一个') : h('p.or', '还没有能练的心法'),
      h('div.cards.small', can.slice(0, 12).map((id) => artCard(id, run.arts[id], { on: () => app.rest(id), count: compile(run.arts).count[ARTS[id].school] ?? 0 }))),
      can.length || run.hp < run.max ? null : btn('go', () => app.leave(), '走')),
  );
}

export function eventPage(app) {
  const run = app.run, o = run.offer, E = EVENTS[o.id];
  return h('div.page.side-page',
    h('div.panel', h('header', h('h2', E.name), h('span.purse', icon('heart', 'r'), h('b.num', `${run.hp}/${run.max}`)), purse(run.silver)),
      o.result
        ? [h('p.line', o.result.line), o.result.art ? h('div.cards.small', artCard(o.result.art, (run.arts[o.result.art] ?? 1) - 1, {})) : null, btn('go', () => app.leave(), '走')]
        : [h('p.line', E.line), E.opts.map((x, i) => h('button.ware', { disabled: !x.ok(run), onclick: () => app.choose(i) }, h('div', h('b', x.text))))]),
  );
}

// ---------- 结局 ----------

export function endPage(app, r) {
  const st = r.stats;
  const win = r.result === 'win';
  return h('div.page.end', { class: win ? 'win' : 'lose' },
    h('h1', win ? '天下第一' : '惜败'),
    h('p.where', r.daily ? `每日论剑 ${r.daily}　` : '', win ? `${HEROES[r.hero].name}通关${r.heat > 0 ? `　${NUM[r.heat]}重天` : r.heat < 0 ? '　入门' : ''}` : `${HEROES[r.hero].name}止步于${CHAPTERS[r.ch][1]}`),
    h('div.stats',
      h('div', h('b', st.kills), h('em', '斩')), h('div', h('b', st.best), h('em', '最长一笔')), h('div', h('b', st.turns), h('em', '笔')), h('div', h('b', st.clean), h('em', '无伤')),
    ),
    h('div.mine', Object.keys(r.arts).map((id) => seal(id, r.arts[id]))),
    r.unlock ? h('p.new', `开了${NUM[r.unlock]}重天：${HEAT[r.unlock].text}`) : null,
    h('div.row', app.canRescue ? btn('go', () => app.rescue(), icon('undo'), '悔这一步') : null, btn(app.canRescue ? 'go.ghost' : 'go', () => app.again(), '再来'), btn('sub', () => app.share(r), icon('share'), '战绩'), btn('sub', () => app.home(), '回首页')),
  );
}

// ---------- 图鉴、设置、暂停 ----------

export function codexPage(app, tab = 'arts') {
  const seen = app.store.seen ?? {};
  const body = h('div.body');
  const page = h('div.modal', h('div.box.codex',
    h('header', h('div.tabs', [['arts', '心法'], ['foes', '对手']].map(([k, t]) => btn('tab' + (k === tab ? '.on' : ''), () => app.codex(k), t))), btn('nav', () => app.close(), icon('close'))),
    body));
  if (tab === 'arts') {
    for (const k in SCHOOLS) {
      const list = Object.keys(ARTS).filter((id) => ARTS[id].school === k);
      body.append(h('section.s-' + k, h('h3', h('b', SCHOOLS[k].name), SCHOOLS[k].at.map((n, i) => h('span', `凑 ${n}　${SCHOOLS[k].text[i]}`))),
        h('div.grid', list.map((id) => h('button.item', { class: seen[id] ? '' : 'new', onclick: () => app.artInfo(id) }, seal(id, seen[id] ? ARTS[id].lv.length : 0), h('span', ARTS[id].name))))));
    }
  } else {
    body.append(h('div.grid.foes', Object.keys(FOES).filter((k) => k !== 'cao' && k !== 'tan').map((k) => h('div.foe', { class: FOES[k].boss ? 'master' : '' }, h('img', { src: snap(app.stage, k, { zoom: 0.86 }), alt: '' }), h('b', FOES[k].name), h('p', FOE_LINE[k])))));
  }
  return page;
}

/** 每日论剑：同一天，所有人同一个主角、同一张图。 */
export function dailyPage(app, day, hero) {
  const best = app.store.daily[day];
  return h('div.modal', h('div.box.daily',
    h('header', h('h2', '每日论剑'), btn('nav', () => app.close(), icon('close'))),
    h('div.who', h('img', { src: snap(app.stage, hero, { w: 200, h: 200, zoom: 0.8 }), alt: '' }), h('div', h('b', HEROES[hero].name), h('p', day), h('p.dim', best ? `今天最多斩了 ${best}` : '今天所有人都是这一局'))),
    app.store.run ? h('p.dim', '打到一半的那局会丢掉') : null,
    btn('go', () => app.playDaily(), '开打'),
  ));
}

export function settingsPage(app) {
  const s = app.store.set;
  const slide = (k, name) => h('label', h('span', name), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s[k], oninput: (e) => app.setVol(k, Number(e.target.value)) }));
  const pickOne = (k, name, list) => h('label', h('span', name), h('div.seg', list.map(([v, t]) => h('button', { class: s[k] === v ? 'on' : '', onclick: () => app.setOpt(k, v) }, t))));
  return h('div.modal', h('div.box.settings',
    h('header', h('h2', '设置'), btn('nav', () => app.close(), icon('close'))),
    slide('music', '配乐'), slide('sfx', '音效'),
    pickOne('quality', '画质', [['auto', '自动'], ['high', '高'], ['mid', '中'], ['low', '低']]),
    pickOne('speed', '演出', [[1, '一倍'], [1.5, '一倍半'], [2, '两倍']]),
    h('div.row', btn('sub', () => app.replayGuide(), '重看教学'), btn('sub.danger', () => app.wipe(), app.wiping ? '再按一次就清空' : '清空进度')),
  ));
}

export function pausePage(app) {
  return h('div.modal', h('div.box.pause', h('h2', '歇一歇'), btn('go', () => app.close(), '接着打'), btn('go.ghost', () => app.settings(), '设置'), btn('go.ghost', () => app.codex(), '图鉴'), btn('go.ghost', () => app.home(), '回首页'), btn('sub.danger', () => app.giveUp(), app.wiping ? '再按一次认输' : '认输')));
}

export function sharePage(app, text) {
  return h('div.modal', h('div.box.share', h('header', h('h2', '战绩'), btn('nav', () => app.close(), icon('close'))), h('pre', text), btn('go', (e) => app.copy(text, e.currentTarget), '复制')));
}
