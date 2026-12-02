// 战斗以外的页面：标题、选兵器、路上（选下一站、整理行囊）、战后的传艺 / 商店 / 研习、结局。
import { h, clear } from './dom.js';
import { icon, artFor, weaponArt, healArt, techniqueArt, WEAPON_GLYPH } from './art.js';
import { describe, tipOf, punch, weaponStats, num, levelOf, tierNotes } from './texts.js';
import { Content } from '../core/content.js';
import { RunLogic } from '../run/run_logic.js';
import { portrait } from '../view/portraits.js';
import { mapHubPage, pathTrail } from './map_page.js';

const KIND_CLASS = { 秘技: 't', 心法: 'p', 轻功: 'q' };

/** 一张秘技 / 心法的牌：上面是图，下面是名字和一句话；细则在提示里。 */
export function itemCard(app, id, weaponId, opts = {}) {
  const d = describe(id);
  const el = h('div.card', { onclick: opts.onPick },
    h('span.kind.' + (KIND_CLASS[d.kind] ?? 't'), d.kind),
    opts.price ? h('span.price', { html: icon('coin', 16) }, opts.price) : null,
    h('div.pic', { html: artFor(id, weaponId, 208, 118) }),
    h('div.name', d.name),
    h('div.line', d.desc),
    d.kind === '心法' ? h('div.stats', '装备后一直生效')
      : h('div.stats.row.center', h('span.cost', Array.from({ length: Content.technique(id).cost ?? 0 }, () => h('i'))), h('b', punch(id))),
    opts.stamp ? h('span.stamp', opts.stamp) : null,
  );
  if (opts.off) el.classList.add(opts.stamp ? 'done' : 'off');
  app.tip.bind(el, () => tipOf(id) + (opts.offWhy ? `\n（${opts.offWhy}）` : ''));
  return el;
}

function healCard(app, run, title, heal, opts = {}) {
  const actual = RunLogic.healPreview(run, heal);
  const line = actual === heal ? `体力 +${heal}` : `体力 +${heal}（已近上限，实际 +${actual}）`;
  const el = h('div.card', { onclick: opts.onPick },
    opts.price ? h('span.price', { html: icon('coin', 16) }, opts.price) : null,
    h('div.pic', { html: healArt(208, 118, heal) }),
    h('div.name', title),
    h('div.line', line),
    opts.stamp ? h('span.stamp', opts.stamp) : null,
  );
  if (opts.off) el.classList.add(opts.stamp ? 'done' : 'off');
  return el;
}

export function statusBar(app, run, title) {
  const stages = RunLogic.stageCount();
  let trail;
  if (run.map) {
    // 路线图：走到第几层了（图本身就在“路上”那一页，这里只留一个数）
    trail = h('span.stage-chip', `第 ${Math.min(run.stage + 1, stages)} / ${stages} 站`);
  } else {
    trail = h('div.trail');
    for (let i = 0; i < stages; i++) {
      if (i > 0) trail.append(h('span.seg'));
      trail.append(h('span.dot' + (i < run.stage ? '.past' : i === run.stage ? '.now' : ''), { title: `第 ${i + 1} 战` }));
    }
  }
  return h('div.status-bar',
    h('h3', title),
    trail,
    h('div.hp', '体力', h('div.bar', h('i', { style: { width: `${(run.hp / run.max_hp) * 100}%` } })), `${run.hp} / ${run.max_hp}`),
    h('div.row', { html: icon('coin', 20, '#b07c1e') }, h('span', { style: { color: 'var(--gold)' } }, `银两 ${run.silver}`)),
    h('div.icon-btn', { html: icon('menu', 24), title: '菜单', onclick: () => app.openMenu() }),
  );
}

// ---------- 标题 ----------

export function titlePage(app) {
  const has = app.hasSave();
  return h('div.page.title-page.fade-in',
    h('div.title-box',
      h('div.title-name', '无名流', h('span.seal-stamp', '问锋')),
      h('div.title-sub', '一回合 · 一个决定'),
      h('div.title-menu',
        has ? h('button.btn.seal', { onclick: () => app.continueRun() }, '续行') : null,
        h('button.btn' + (has ? '' : '.seal'), { onclick: () => app.showWeapons() }, has ? '另起一局' : '启程'),
        h('button.btn', { onclick: () => app.openCodex() }, '技能图鉴'),
        h('button.btn.plain', { onclick: () => app.openSettings() }, '设置'),
      ),
    ),
    h('div.corner', `规则 ${Content.config().rules_version} · 浏览器版`),
  );
}

// ---------- 选兵器 ----------

export function weaponsPage(app) {
  const cards = Content.weaponIds().map((wid) => {
    const w = Content.weapon(wid);
    const look = { W_SWORD: { turn: 34 }, W_SPEAR: { turn: 22, zoom: 0.86 }, W_BOW: { clip: 'shoot', t: -0.03, turn: 62 } }[wid];
    const img = portrait(app.stage, 'PLAYER', wid, { w: 260, h: 250, zoom: 0.95, lift: 0.5, pitch: 12, ...look });
    const el = h('div.card.big', { onclick: () => app.startRun(wid) },
      h('div.pic', h('img', { src: img, alt: w.name, draggable: false })),
      h('div.name', { style: { fontSize: '40px' } }, w.name),
      h('div.line', w.summary),
      h('div.shape', { html: weaponArt(wid, 250, 92) }),
      h('div.stats', `${weaponStats(w)} · 移动 ${num(w.move)} 米`),
      h('div.stats', '开局不带秘技，路上挑'),
    );
    app.tip.bind(el, () => `${w.name}\n${weaponStats(w)}\n${w.note ? w.note + '\n' : ''}开局不带秘技，路上挑。`);
    return el;
  });
  return h('div.page.fade-in',
    h('div.inner',
      h('div.row.between', h('h2', '带哪一件兵器上路'), h('button.btn.plain.small', { onclick: () => app.showTitle() }, '返回')),
      h('div.sub', '三件兵器，三种站位。蓝色扇形是打得到的地方，虚线圈是一回合能走多远。'),
      h('div.cards', cards),
    ),
  );
}

// ---------- 路上 ----------

/** 每种场景的一小幅景，给下一站的牌用。 */
export function sceneArt(theme) {
  const W = 300;
  const H = 108;
  const wrap = (bg, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><rect width="${W}" height="${H}" fill="${bg}"/>${body}</svg>`;
  if (theme === 'bamboo') {
    let s = `<ellipse cx="150" cy="96" rx="110" ry="20" fill="#d3c49b"/>`;
    for (let i = 0; i < 22; i++) {
      const x = 8 + ((i * 53) % 290);
      const g = ['#6f8f5a', '#7d9b62', '#8aa86b', '#5f8554'][i % 4];
      const lean = ((i * 7) % 9) - 4;
      s += `<path d="M${x} ${H} L${x + lean} -4" stroke="${g}" stroke-width="${3 + (i % 3)}"/>`;
      for (let k = 1; k < 5; k++) s += `<path d="M${x + (lean * k) / 5 - 3} ${H - k * 24} h7" stroke="#4f7550" stroke-width="1"/>`;
      s += `<path d="M${x + lean} ${12 + (i % 5) * 8} q14 4 22 16 M${x + lean} ${20 + (i % 4) * 9} q-12 6 -18 18" stroke="#5f8554" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
    }
    return wrap('#dfe3c4', s);
  }
  if (theme === 'bridge') {
    let s = `<rect y="52" width="${W}" height="60" fill="#a9c7c0"/><path d="M0 62 q40 -6 80 0 t80 0 t80 0 t80 0 M10 78 q40 -6 80 0 t80 0 t80 0 M0 94 q40 -6 80 0 t80 0 t80 0 t80 0" stroke="#f2f1e2" stroke-width="1.6" fill="none" opacity=".8"/>`;
    s += `<ellipse cx="150" cy="84" rx="80" ry="17" fill="#b39468" stroke="#4f3a28" stroke-width="2"/><path d="M82 80 h136 M76 86 h148 M84 92 h132" stroke="#4f3a28" stroke-width=".8" opacity=".6"/>`;
    s += `<path d="M228 66 q26 -4 44 6 q-20 12 -44 4 Z" fill="#4f3a28"/><path d="M236 64 q14 -12 28 0" stroke="#3f3a33" stroke-width="5" fill="none"/>`;
    s += `<path d="M0 52 q60 -14 130 -6 t170 -2 V40 H0 Z" fill="#b7ab82"/><path d="M36 50 V20 M34 22 q-16 10 -18 28 M38 22 q14 12 12 30 M36 20 q-4 16 -8 30" stroke="#7f9a5c" stroke-width="2.4" fill="none"/>`;
    for (let i = 0; i < 9; i++) s += `<path d="M${14 + i * 9} 70 l${(i % 3) - 1} -22" stroke="#8d9a5a" stroke-width="1.6"/>`;
    return wrap('#e6ecdf', s);
  }
  if (theme === 'summit') {
    let s = `<path d="M0 70 L40 26 L70 60 L110 10 L150 58 L186 22 L226 62 L262 30 L300 66 V108 H0 Z" fill="#b9c0c5"/><path d="M60 80 L120 34 L170 78 L214 46 L260 84 V108 H40 Z" fill="#8d98a3"/>`;
    s += `<path d="M110 10 l-10 14 l8 -3 l5 6 l6 -5 Z M186 22 l-8 11 l7 -2 l4 4 l5 -4 Z" fill="#f7f8f6"/>`;
    s += `<ellipse cx="150" cy="90" rx="74" ry="14" fill="#b1b2ad" stroke="#3c3f42" stroke-width="2"/><ellipse cx="150" cy="90" rx="60" ry="10" fill="none" stroke="#a7382b" stroke-width="1.6"/>`;
    s += `<ellipse cx="40" cy="98" rx="60" ry="12" fill="#fbfaf4"/><ellipse cx="262" cy="100" rx="64" ry="12" fill="#fbfaf4"/><ellipse cx="150" cy="108" rx="90" ry="10" fill="#fbfaf4"/>`;
    return wrap('#eef1f3', s);
  }
  let s = `<rect y="60" width="${W}" height="50" fill="#a9a493"/><path d="M0 72 H300 M0 88 H300 M30 60 V108 M90 60 V108 M150 60 V108 M210 60 V108 M270 60 V108" stroke="#3a362e" stroke-width=".8" opacity=".35"/>`;
  s += `<path d="M40 30 Q150 -6 260 30 L272 40 H28 Z" fill="#4e5863" stroke="#26221e" stroke-width="1.6"/><rect x="52" y="40" width="196" height="26" fill="#e7dfca"/>`;
  for (let i = 0; i < 6; i++) s += `<rect x="${58 + i * 36}" y="40" width="7" height="28" fill="#9c3327"/>`;
  s += `<ellipse cx="150" cy="90" rx="84" ry="15" fill="#bfb8a6" stroke="#4a4439" stroke-width="2"/><ellipse cx="150" cy="89" rx="70" ry="11" fill="none" stroke="#a13a2b" stroke-width="1.6"/>`;
  return wrap('#ece4cf', s);
}

function nodeCard(app, run, nodeId) {
  const pv = RunLogic.nodePreview(run, nodeId);
  const foes = pv.enemies.map((e) => {
    const img = portrait(app.stage, e.id, e.weapon, { w: 120, h: 150, turn: 20, zoom: 1.0, lift: 0.5, pitch: 10 });
    const known = Content.enemy(e.id).techniques ?? [];
    const lv = levelOf(e.tier);
    const notes = tierNotes(e.tier?.atk, e.tier?.def);
    const el = h('div.foe',
      h('img', { src: img, alt: e.name, draggable: false }),
      h('span', e.kind === 'master' ? `${e.school} · ${e.name}` : `${e.name} × ${e.count}`),
      // 打法的档：一个小印，路上就看得到要对付的是哪种脑子
      h('span.seal-chip', { style: { color: lv.color } }, lv.name),
    );
    app.tip.bind(el, () => `${e.name}（${lv.name}${notes.length ? ' · ' + notes.join(' · ') : ''}）\n${lv.desc}\n${e.blurb}${known.length ? '\n会用：' + known.map((t) => Content.nameOf(t)).join('、') : ''}`);
    return el;
  });
  return h('div.card.node-card', { onclick: () => app.depart(nodeId) },
    h('div.scene', { html: sceneArt(pv.theme) }),
    h('div.row.between', h('div.name', { style: { color: 'var(--cinnabar-dark)' } }, pv.name), h('span.faint', pv.label)),
    h('div.foes', foes),
    h('div.reward', `胜利可得 · ${pv.reward_text}`),
    h('div.go', pv.final ? '登台 ▸' : '出发 ▸'),
  );
}

/** 行囊：上面是装着的秘技、轻功、心法，下面是学会但没装的。点一个栏位，再点要换上的。 */
export function loadoutPanel(app, run, refresh) {
  const state = { kind: '', index: -1 };
  const box = h('div.loadout');
  const draw = () => {
    clear(box);
    const slot = (kind, i, id, label, fixed = false) => {
      const sel = state.kind === kind && state.index === i;
      const el = h('div.slot' + (id ? '' : '.empty') + (sel ? '.sel' : '') + (fixed ? '.fixed' : ''), {
        onclick: fixed ? null : () => {
          if (sel && id) {
            const err = RunLogic.setSlot(run, kind, i, '');
            if (err) app.toast(err);
            else app.save();
            state.kind = '';
            refresh();
            return;
          }
          state.kind = kind;
          state.index = i;
          app.sound('click');
          draw();
        },
      }, h('span.tagk', label), id ? [h('div.pic', { html: artFor(id, run.weapon, 92, 58) }), h('div.nm', Content.nameOf(id))] : '空');
      if (id) app.tip.bind(el, () => tipOf(id) + (fixed ? '' : sel ? '\n（再点一下卸下）' : ''));
      return el;
    };
    const top = h('div.slots');
    run.loadout.techniques.forEach((id, i) => top.append(slot('techniques', i, id, `秘技 ${i + 1}`)));
    top.append(h('span.sep'));
    top.append(slot('qinggong', 0, run.loadout.qinggong, '轻功', true));
    top.append(h('span.sep'));
    run.loadout.passives.forEach((id, i) => top.append(slot('passives', i, id, `心法 ${i + 1}`)));
    const owned = h('div.slots');
    const list = [...run.learned.techniques.map((id) => ['techniques', id]), ...run.learned.passives.map((id) => ['passives', id])];
    for (const [kind, id] of list) {
      const inUse = run.loadout[kind].includes(id);
      const usable = state.kind === kind;
      const el = h('div.slot.owned' + (inUse ? '.inuse' : ''), {
        onclick: () => {
          if (!usable) {
            app.toast(state.kind ? `这个栏位只能放${state.kind === 'techniques' ? '秘技' : '心法'}` : '先点上面要换的栏位');
            return;
          }
          const err = RunLogic.setSlot(run, kind, state.index, id);
          if (err) app.toast(err);
          else {
            app.save();
            app.sound('select');
          }
          state.kind = '';
          refresh();
        },
      }, h('div.pic', { html: artFor(id, run.weapon, 80, 48) }), h('div.nm', Content.nameOf(id)));
      if (usable && !inUse) el.style.borderColor = 'var(--cinnabar)';
      app.tip.bind(el, () => tipOf(id) + (inUse ? '\n（已装备）' : ''));
      owned.append(el);
    }
    box.append(
      h('div.row.between', h('h3', '行囊'), h('span.faint', state.kind ? '再点下面要换上的那一项（再点一次栏位则卸下）' : '点一个栏位来更换；战斗外随时可以调整'),
        h('button.btn.plain.small.codex-btn', { html: icon('scroll', 17), onclick: () => app.openCodex() }, '图鉴')),
      top,
      list.length ? h('div.faint', '学会的') : null,
      list.length ? owned : null,
    );
  };
  draw();
  return box;
}

export function hubPage(app, run) {
  if (run.map) return mapHubPage(app, run);
  const page = h('div.page.fade-in');
  const draw = () => {
    clear(page);
    const options = RunLogic.routeOptions(run);
    page.append(h('div.inner',
      statusBar(app, run, `问锋之路 · 第 ${run.stage + 1} 战`),
      h('div.sub', options.length === 1 ? '下一站' : '下一站有两条路，选一条'),
      h('div.cards', options.map((id) => nodeCard(app, run, id))),
      loadoutPanel(app, run, draw),
    ));
  };
  draw();
  return page;
}

// ---------- 战后：传艺、歇脚、商店、研习 ----------

export function stepPage(app, run) {
  const page = h('div.page.fade-in');
  const act = (action) => {
    const err = RunLogic.act(run, action);
    if (err) {
      app.toast(err);
      app.sound('deny');
      return;
    }
    app.sound(action.type === 'leave' || action.type === 'take' ? 'click' : 'confirm');
    app.save();
    app.go();
  };
  const step = RunLogic.currentStep(run);
  const titles = { pick: '传艺', fallback: '传艺', rest: step.name ?? '歇脚点', either: '渡口歇息', shop: '小商店', study: '问艺研习' };
  const spoils = run.spoils ?? {};
  let spoilLine = '';
  if (spoils.node) {
    const bits = [`${Content.encounter(spoils.node).name} 得胜`];
    if (spoils.silver > 0) bits.push(`银两 +${spoils.silver}`);
    if (spoils.heal > 0) bits.push(`体力 +${spoils.heal}（实际恢复 ${spoils.healed}）`);
    spoilLine = bits.join(' · ');
  }
  const body = h('div.cards');
  let prompt = '';
  let footer = null;
  const w = run.weapon;
  if (step.type === 'pick') {
    prompt = '挑一样学走（点牌即学会）';
    for (const id of step.options) body.append(itemCard(app, id, w, { onPick: () => act({ type: 'pick', id }) }));
  } else if (step.type === 'fallback') {
    prompt = `${step.pool === 'technique' ? '秘技' : '心法'}已经全部学完，改为养伤`;
    body.append(healCard(app, run, '养伤', step.heal, { onPick: () => act({ type: 'take' }) }));
  } else if (step.type === 'rest') {
    prompt = '歇一歇再走';
    body.append(healCard(app, run, '歇脚', step.heal, { onPick: () => act({ type: 'take' }) }));
  } else if (step.type === 'either') {
    prompt = '养伤，或者学一门心法（二选一）';
    body.append(healCard(app, run, '养伤', step.heal, { onPick: () => act({ type: 'either_heal' }) }));
    if (step.options.length === 0) body.append(healCard(app, run, '心法已学完', step.fallback_heal, { onPick: () => act({ type: 'either_pick', id: '' }) }));
    for (const id of step.options) body.append(itemCard(app, id, w, { onPick: () => act({ type: 'either_pick', id }) }));
  } else if (step.type === 'shop') {
    prompt = '买得起的可以点；不买也行';
    step.items.forEach((item, i) => {
      const price = `${item.price}`;
      const poor = run.silver < item.price;
      const buy = () => act({ type: 'buy', index: i });
      if (item.kind === 'potion') body.append(healCard(app, run, '汤药', item.heal, { price, onPick: buy, off: item.bought || poor, stamp: item.bought ? '已买' : '' }));
      else if (item.id === '') body.append(h('div.card.off', h('div.name', item.kind === 'technique' ? '秘技' : '心法'), h('div.line', '这一类已经全部学会。')));
      else body.append(itemCard(app, item.id, w, { price, onPick: buy, off: item.bought || poor, stamp: item.bought ? '已买' : '', offWhy: poor && !item.bought ? '银两不够' : '' }));
    });
    footer = h('button.btn.seal', { onclick: () => act({ type: 'leave' }) }, '离开');
  } else if (step.type === 'study') {
    prompt = step.done ? '已经研习过了' : `花 ${step.price} 银两学一门心法；不学也行`;
    if (!step.done && step.options.length === 0) body.append(h('div.sub', '心法已经全部学完。'));
    for (const id of step.options) {
      const poor = run.silver < step.price;
      body.append(itemCard(app, id, w, { price: `${step.price}`, onPick: () => act({ type: 'study', id }), off: step.done || poor, stamp: step.done && id === step.chosen ? '已学会' : '', offWhy: poor && !step.done ? '银两不够' : '' }));
    }
    footer = h('button.btn.seal', { onclick: () => act({ type: 'leave' }) }, '离开');
  }
  page.append(h('div.inner',
    statusBar(app, run, step.title ?? titles[step.type] ?? '路上'),
    spoilLine ? h('div.sub', spoilLine) : null,
    h('div.row.center', h('h2', prompt)),
    body,
    footer ? h('div.row.center', footer) : null,
  ));
  return page;
}

// ---------- 结局 ----------

export function endPage(app, run) {
  const res = run.result;
  const won = res.outcome === 'VICTORY';
  const w = Content.nameOf(res.weapon);
  const img = portrait(app.stage, 'PLAYER', res.weapon, won ? { w: 300, h: 340, turn: 30, zoom: 1.0, lift: 0.5, pitch: 10 } : { w: 300, h: 340, state: 'kneel', turn: 30, zoom: 1.25, lift: 0.34, pitch: 12 });
  const names = (ids) => (ids.length ? ids.map((id) => Content.nameOf(id)).join('、') : '无');
  const stats = [['兵器', w], ['胜场', run.map ? `${res.battles_won}` : `${res.battles_won} / ${RunLogic.stageCount()}`], ['回合', res.rounds], ['剩余体力', res.hp], ['造成伤害', res.dealt], ['承受伤害', res.taken], ['银两', res.silver], ['种子', res.seed]];
  return h('div.page.fade-in',
    h('div.inner',
      h('div.end-box',
        h('img', { src: img, alt: '', draggable: false, style: { height: 'min(42vh, 340px)' } }),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '520px' } },
          h('div.end-word' + (won ? '.win' : ''), won ? '问锋得胜' : '负伤退场'),
          h('div', won
            ? `你带着一把${w}${run.map ? '一路打上山' : '走完六战'}，在群山试剑台上赢下了最后一场。`
            : `这一趟止步于第 ${res.stage} ${run.map ? '站' : '战'}「${Content.encounter(res.node).name}」。养好伤，换个走法再来。`),
          pathTrail(app, run),
          h('div.stat-grid', stats.map(([k, v]) => [h('b', k), h('span', String(v))])),
          h('div.faint', `学会的秘技：${names(res.techniques)}`),
          h('div.faint', `学会的心法：${names(res.passives)}`),
        ),
      ),
      h('div.row.center',
        h('button.btn.seal', { onclick: () => app.startRun(res.weapon) }, '再来一局'),
        h('button.btn', { onclick: () => app.showWeapons() }, '更换兵器'),
        h('button.btn.plain', { onclick: () => app.showTitle() }, '回到标题'),
      ),
    ),
  );
}

// ---------- 设置 ----------

export function settingsBody(app) {
  const s = app.settings;
  const toggle = (key, label, def = true) => {
    const sw = h('div.switch' + ((s[key] ?? def) ? '.on' : ''), {
      onclick: () => {
        s[key] = !(s[key] ?? def);
        sw.classList.toggle('on', s[key]);
        app.saveSettings();
      },
    });
    return h('div.set-row', label, sw);
  };
  return h('div',
    h('div.set-row', '音量', h('input', { type: 'range', min: 0, max: 100, value: Math.round((s.volume ?? 0.8) * 100), oninput: (e) => { s.volume = e.target.value / 100; app.saveSettings(); }, onchange: () => app.sound('select') })),
    toggle('muted', '静音', false),
    toggle('shake', '镜头震动'),
    toggle('flash', '受击闪光'),
    toggle('show_reach', '一直画出对手够得着哪', false),
    h('div.set-row', '演出速度',
      h('div.row',
        ...[[1, '×1'], [2, '×2']].map(([v, t]) => h('button.btn.small', { style: (s.speed ?? 1) === v ? { background: 'var(--ink)', color: 'var(--paper-light)' } : {}, onclick: () => { s.speed = v; app.saveSettings(); app.openSettings(); } }, t)),
      )),
    h('div.set-row', '人物造型',
      h('div.row',
        ...[['beast', '兽人'], ['human', '古装']].map(([v, t]) => h('button.btn.small', { style: (s.cast ?? 'beast') === v ? { background: 'var(--ink)', color: 'var(--paper-light)' } : {}, onclick: () => app.setCast(v) }, t)),
      )),
    h('div.faint', '对手这一回合的打算不显示。想看它走得到哪、够得着哪：光标停在它身上，手机上长按。'),
  );
}
