// 论剑：从首页到打完一局，谁先谁后都在这里排。
import css from '../ui/style.css';
import { h, clear } from '../ui/dom.js';
import { Stage, QUALITY } from '../view/stage.js';
import { BattleView } from '../view/battle_view.js';
import { Vignette } from '../view/vignette.js';
import { Hud } from '../ui/hud.js';
import * as Page from '../ui/pages.js';
import { Sound } from '../audio/sound.js';
import { Fight } from './fight.js';
import { Guide, guideBattle } from './guide.js';
import { Pace } from './pace.js';
import * as Store from './store.js';
import * as Run from '../game/run.js';
import * as Meta from '../game/meta.js';
import { short } from '../game/num.js';
import { HEROES } from '../game/heroes.js';
import { ARTS, SCHOOLS, turnOf } from '../game/arts.js';
import { FOES } from '../game/foes.js';
import { BOSS, HEAT, RIVAL } from '../game/plans.js';

const SCENE = ['yard', 'bamboo', 'snow'];
const PLAY_URL = 'https://grrreymane.github.io/TrialByBlade/'; // 战绩里带的试玩地址
const HERO_IDS = ['tiger', 'wolf', 'fox'];
const DAILY_KIT = { schools: Object.keys(SCHOOLS), skill: 0, relic: '' }; // 每日：所有人带的都一样，五门都出
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const seedOf = (text) => [...text].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);

export class App {
  constructor(root) {
    this.root = root;
    this.store = Store.load();
    this.sound = new Sound();
    this.hero = Meta.heroOpen(this.store.meta, this.store.last) ? this.store.last : 'tiger';
    this.heat = Math.min(this.store.heat, this.store.lastHeat ?? 0);
  }

  /** 存着的那一局是旧规则的：接不上了，丢掉。 */
  stale() { if (this.store.run && this.store.run.v !== Run.SAVE_VERSION) { this.store.run = null; this.save(); } }

  async boot() {
    this.stale();
    document.head.append(h('style', css));
    const phone = matchMedia('(pointer: coarse)').matches;
    this.auto = this.store.set.quality === 'auto';
    const q = this.auto ? this.store.fit?.q ?? (phone ? 'mid' : 'high') : this.store.set.quality;
    this.pace = new Pace(this.store.fit?.cap);
    const hold = h('div.boot', h('b', '论剑'));
    this.root.append(hold);
    this.stage = new Stage(this.root, q);
    this.touch = h('div.touch');
    this.ui = h('div.ui');
    this.layer = h('div.layer');
    this.over = h('div.layer.top-layer');
    this.root.append(this.touch, this.ui);
    await Promise.all(['40px LjTitle', '20px LjBody'].map((f) => document.fonts.load(f, '论剑').catch(() => {})));
    const act = { ult: () => this.fight.ult(), guard: () => this.fight.guard(), undo: () => this.fight.undo(), read: () => this.fight.read(), menu: () => this.pause(), art: (id, el) => this.artInfo(id, el) };
    this.hud = new Hud(this.ui, act);
    this.ui.append(this.hud.el, this.layer, this.over);
    this.hud.show(false);
    this.view = new BattleView(this.stage, this.sound, {
      count: (n, pow, from) => this.hud.count(n, pow, from), shout: (n, pow) => this.hud.shout(n, pow),
      broke: (t, left) => this.hud.broke(t, left),
      hurt: (left) => { this.hud.sync({ ...this.fight.s, hero: { ...this.fight.s.hero, hp: left, guard: 0 } }, { play: true }); this.flash(); },
      guard: () => this.hud.kick(this.hud.hearts), heal: () => this.hud.kick(this.hud.hearts), tell: (t) => this.hud.tell(t, 2),
      enter: (t) => { const v = RIVAL.find((x) => x.type === t); if (v) this.hud.card(v.name, v.title); },
      left: () => this.hud.tell('他跑了，下回还会来', 2), slain: (t) => this.hud.card(FOES[t].name, '授首', 1.8),
    });
    this.view.speed = this.store.set.speed;
    this.vig = new Vignette(this.view);
    this.fight = new Fight({ view: this.view, hud: this.hud, stage: this.stage, sound: this.sound, el: this.touch });
    this.sound.d.vol = { sfx: this.store.set.sfx, music: this.store.set.music };
    this.touch.addEventListener('pointerdown', (e) => this.tapStage(e));
    // 手机浏览器要等玩家碰一下才让出声，而且各家认的事件不一样：几种都听着，响了为止
    const kinds = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
    const wake = () => { this.sound.wake(); if (this.sound.d.ctx?.state === 'running') kinds.forEach((k) => window.removeEventListener(k, wake, true)); };
    kinds.forEach((k) => window.addEventListener(k, wake, true));
    // 显存被系统收走：局面每回合都存着，重新打开接着打
    this.stage.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 600); });
    this.ui.addEventListener('click', (e) => { if (e.target.closest('button:not(.key)')) this.sound.tap(); }, true);
    let rs = 0;
    window.addEventListener('resize', () => { cancelAnimationFrame(rs); rs = requestAnimationFrame(() => this.resized()); });
    this.home();
    this.stage.tick(0.016);
    await this.view.fx.warm(async () => { await this.stage.prepare(); this.stage.render(); });
    this.stage.render();
    hold.classList.add('gone');
    setTimeout(() => hold.remove(), 700);
  }
  save() { Store.save(this.store); }
  get wide() { return !this.stage.portrait; }
  resized() {
    this.stage.resize();
    this.vig.relayout();
    if (this.page === 'map') this.map();
    else if (this.fight.mode === 'plan') this.fight.drop();
  }

  /** 帧数够不上就自动换一档画质，记在这台设备上，下次直接用。 */
  watch(real) {
    if (!this.auto || document.hidden) return;
    const q = this.pace.step(real, this.stage.quality);
    if (!q) return;
    this.stage.setQuality(q);
    this.store.fit = { q, cap: this.pace.cap };
    this.save();
  }

  // ---------- 换页 ----------

  show(page, el, music = 'calm') {
    this.page = page;
    clear(this.over);
    clear(this.layer);
    if (el) this.layer.append(el);
    this.sound.m.play(music);
  }
  swap(el) { clear(this.layer); this.layer.append(el); }
  /** 切场景时墨色一盖。一个接一个，不会丢。 */
  veil(fn) {
    this.veiling = (this.veiling ?? 0) + 1;
    this.veilQ = (this.veilQ ?? Promise.resolve()).then(async () => {
      const v = h('div.veil');
      this.ui.append(v);
      await new Promise((r) => setTimeout(r, 240));
      fn();
      this.stage.jump = true;
      await new Promise((r) => setTimeout(r, 90));
      v.classList.add('off');
      this.veiling--;
      setTimeout(() => v.remove(), 420);
    });
    return this.veilQ;
  }
  flash() {
    const f = h('div.redflash');
    this.ui.append(f);
    setTimeout(() => f.remove(), 420);
  }

  home() {
    if (this.run?.phase === 'end') this.fame(this.run);
    this.closeAll();
    this.fight.stop();
    this.run = null;
    const go = () => { this.vig.title(this.hero, HERO_IDS.filter((k) => !Meta.heroOpen(this.store.meta, k))); this.show('title', Page.titlePage(this)); };
    if (this.page) this.veil(go);
    else go();
  }
  tapStage(e) {
    if (this.page !== 'title') return;
    const r = this.touch.getBoundingClientRect();
    let best = null, bd = 120;
    for (const [k, a] of Object.entries(this.vig.heroes)) {
      const p = this.stage.toScreen(this.view.world(a.pos, a.tall * 0.55));
      const d = Math.hypot(p.x - (e.clientX - r.left), (p.y - (e.clientY - r.top)) * 0.6);
      if (d < bd) { bd = d; best = k; }
    }
    if (best && best !== this.hero) this.pickHero(best);
  }
  pickHero(k) {
    this.hero = k;
    if (Meta.heroOpen(this.store.meta, k)) { this.store.last = k; this.save(); }
    this.sound.wake();
    this.sound.swing();
    this.vig.choose(k);
    this.swap(Page.titlePage(this));
  }
  setHeat(n) {
    this.heat = Math.max(-1, Math.min(this.store.heat, n));
    this.store.lastHeat = this.heat;
    this.save();
    this.swap(Page.titlePage(this));
  }

  // ---------- 一局 ----------

  /** 从江湖谱带上路的：学得到哪几门、用第几式绝学、带哪件信物。 */
  kit() {
    const { meta, kit } = this.store;
    return { schools: Meta.schoolsOf(meta), skill: Meta.skillOpen(meta, this.hero) ? kit.skill[this.hero] ?? 0 : 0, relic: Meta.has(meta, kit.relic) ? kit.relic : '' };
  }
  newGame() {
    if (!Meta.heroOpen(this.store.meta, this.hero)) { this.ledger(); return; }
    const seed = (Math.random() * 4294967295) >>> 0;
    this.begin(Run.newRun(this.hero, seed, this.heat, '', this.kit()));
  }
  /** 江湖谱：拿名望换机制。 */
  ledger() { this.modal(Page.ledgerPage(this)); }
  redeem(id) {
    if (!Meta.get(this.store.meta, id)) { this.sound.no(); return; }
    const it = Meta.LEDGER.find((x) => x.id === id);
    if (it.kind === 'relic') this.store.kit.relic = id; // 刚换来的先带上
    if (it.kind === 'ult') this.store.kit.skill[it.hero] = 1;
    this.sound.learn();
    this.save();
    if (it.kind === 'hero' && this.page === 'title') { this.vig.heroes[id].fig.setFlash(0); this.view.fx.ring(this.vig.heroes[id].pos, { color: 0xffcf5c, r: 2, sec: 0.6 }); this.pickHero(id); if (this.over.firstChild) this.ledger(); return; }
    if (this.page === 'title') this.swap(Page.titlePage(this));
    if (this.page === 'end') this.swap(Page.endPage(this, this.run));
    this.ledger();
  }
  setRelic(id) { this.store.kit.relic = this.store.kit.relic === id ? '' : id; this.save(); if (this.page === 'title') this.swap(Page.titlePage(this)); this.ledger(); }
  setSkill(hero, n) { this.store.kit.skill[hero] = n; this.save(); if (this.page === 'title') this.swap(Page.titlePage(this)); this.ledger(); }
  daily() { const d = today(); this.modal(Page.dailyPage(this, d, HERO_IDS[seedOf('论剑' + d) % 3])); }
  playDaily() {
    const d = today(), seed = seedOf('论剑' + d);
    this.close();
    this.begin(Run.newRun(HERO_IDS[seed % 3], seed, 0, d, DAILY_KIT));
  }
  begin(run) {
    this.run = run;
    this.fresh = true;
    if (!this.store.guide) {
      // 第一次玩：直接上手，不先看地图
      this.store.guide = true;
      this.keep();
      this.teach();
      return;
    }
    this.keep();
    this.setting();
  }
  /** 出师：三招里带走一招。 */
  setting() {
    this.see(this.run.offer.picks);
    this.veil(() => { this.vig.finale('yard', this.run.hero, true); this.vig.kind = ''; this.show('reward', Page.startPage(this)); });
  }
  setOut(id) { if (Run.setOut(this.run, id)) { this.sound.learn(); this.keep(); this.map(true); } }
  /** 学之前先问一声：这一重会不会正好凑三、凑五。返回学完以后要喊的那一下。 */
  turning(id) {
    const k = turnOf(this.run.arts, id);
    return () => { if (k === 'flip' || k === 'free') { this.sound.broke(); this.ui.append(Page.turnPage(ARTS[id].school, k)); } };
  }
  keep() { this.store.run = this.run && this.run.phase !== 'end' ? this.run : null; this.save(); }
  resume() {
    this.run = this.store.run;
    if (!this.run) return;
    const p = this.run.phase;
    if (p === 'battle') this.battle();
    else if (p === 'start') this.setting();
    else if (p === 'map') this.map(true);
    else this.place(p);
  }
  teach() {
    const run = this.run;
    const s = guideBattle(run.hero, run.seed);
    this.veil(() => {
      this.vig.clear();
      this.show('battle', null, 'fight');
      this.guide = new Guide(this);
      this.fight.start(s, { scene: 'yard', seed: 7, arts: {}, undo: 9, guide: this.guide, onEnd: (r) => { this.guide.end(); this.guide = null; if (r.over === 'win') this.setting(); else this.teach(); } });
    });
  }

  map(first = false) {
    const go = () => {
      this.fight.stop();
      if (this.vig.kind !== 'map' || this.vigScene !== this.run.ch) { this.vig.floor(SCENE[this.run.ch]); this.vig.kind = 'map'; this.vigScene = this.run.ch; }
      this.show('map', Page.mapPage(this));
      this.vig.kind = 'map';
    };
    if (first || this.page === 'battle' || this.page === 'side') this.veil(go);
    else go();
  }
  enter(id) {
    if (this.veiling || !Run.enter(this.run, id)) return;
    this.sound.walk();
    this.keep();
    if (this.run.phase === 'battle') this.battle();
    else this.place(this.run.phase);
  }
  battle() {
    const run = this.run;
    const n = Run.node(run, run.at);
    this.veil(() => {
      this.vig.clear();
      this.vig.kind = '';
      this.show('battle', null, n.kind === 'boss' ? 'boss' : 'fight');
      this.beforeEnd = null;
      this.fight.start(run.battle, {
        scene: SCENE[run.ch], seed: (n.seed % 9973) + 1, arts: run.arts, boss: n.kind === 'boss' ? BOSS[run.ch] : n.kind === 'elite' ? RIVAL[run.ch] : null, undo: run.undo,
        onUndo: (left) => { run.undo = left; this.keep(); },
        onTurn: (s) => { run.battle = s; this.keep(); },
        onEnd: (s) => this.settle(s),
        isNew: (t) => !this.store.met[t], met: (t) => { this.store.met[t] = 1; this.save(); },
      });
      if (n.kind !== 'battle') { const v = (n.kind === 'boss' ? BOSS : RIVAL)[run.ch]; this.hud.card(v.name, v.title, 2.6); }
    });
  }
  settle(s) {
    const run = this.run;
    if (s.over === 'lose') {
      this.canRescue = run.undo > 0 && this.fight.past.length > 0;
      const keep = JSON.stringify(run);
      Run.settle(run, s);
      this.beforeEnd = this.canRescue ? keep : null;
      this.finish();
      return;
    }
    Run.settle(run, s);
    if (run.phase === 'end') { this.canRescue = false; this.finish(); return; }
    this.keep();
    this.reward();
  }
  reward() {
    this.hud.show(false);
    this.see(this.run.offer.picks);
    this.show('reward', Page.rewardPage(this));
    this.sound.coin();
  }
  see(ids) { for (const id of ids) this.store.seen[id] = 1; this.save(); }
  pick(id) { const cry = this.turning(id); if (Run.pick(this.run, id)) { this.sound.learn(); cry(); this.after(); } }
  skip() { if (Run.skip(this.run)) { this.sound.coin(); this.after(); } }
  reroll() { if (Run.reroll(this.run)) { this.sound.page(); this.see(this.run.offer.picks); this.keep(); this.swap(Page.rewardPage(this)); } else this.sound.no(); }
  after() { this.keep(); this.page = 'battle'; this.map(); }

  /** 商铺、客栈、奇遇、领奖（存档接着打时）。 */
  place(p) {
    if (p === 'reward') { this.veil(() => { this.vig.finale(SCENE[this.run.ch], this.run.hero, true); this.vig.kind = ''; this.reward(); }); return; }
    if (p === 'end') { this.home(); return; }
    this.veil(() => {
      this.vig.scene(p === 'event' ? this.run.offer.id : p, SCENE[this.run.ch], this.run.hero);
      this.vigScene = -1;
      if (p === 'shop') this.see(this.run.offer.arts.map((x) => x.id));
      this.show('side', this.sidePage());
    });
  }
  sidePage() { return { shop: Page.shopPage, rest: Page.restPage, event: Page.eventPage }[this.run.phase](this); }
  buy(what) {
    const id = this.run.offer.arts[what]?.id, cry = id ? this.turning(id) : () => {};
    if (!Run.buy(this.run, what)) { this.sound.no(); return; }
    this.sound.coin();
    cry();
    this.keep();
    this.swap(this.sidePage());
  }
  rest(what) {
    const cry = what === 'heal' ? () => {} : this.turning(what);
    if (!Run.rest(this.run, what)) return;
    cry();
    if (what === 'heal') { this.sound.heal(); this.view.fx.chips(this.vig.me.pos, { n: 12, color: [0x9fe07a, 0xd8ffb0], speed: 1.2, up: 3, s: 0.05 }); } else this.sound.learn();
    this.keep();
    setTimeout(() => this.map(), 420);
  }
  choose(i) {
    if (!Run.choose(this.run, i)) return;
    if (this.run.offer.result.art) { this.see([this.run.offer.result.art]); this.sound.learn(); } else this.sound.page();
    this.keep();
    this.swap(this.sidePage());
  }
  leave() { Run.forward(this.run); this.keep(); this.map(); }

  finish() {
    const r = this.run;
    const win = r.result === 'win';
    this.store.run = null;
    if (!this.canRescue) this.fame(r);
    if (win) {
      this.store.wins[r.hero] = (this.store.wins[r.hero] ?? 0) + 1;
      if (r.heat >= this.store.heat && this.store.heat < HEAT.length - 1) { this.store.heat = r.heat + 1; r.unlock = this.store.heat; }
    }
    if (r.daily) {
      const old = this.store.daily[r.daily];
      const score = r.stats.kills;
      if (!old || score > old) this.store.daily = { [r.daily]: score };
    }
    this.save();
    const go = () => { this.vig.finale(SCENE[r.ch], r.hero, win); this.hud.show(false); this.show('end', Page.endPage(this, r)); };
    if (this.canRescue) { this.hud.show(false); this.show('end', Page.endPage(this, r)); } else this.veil(go);
  }
  /** 这一局挣的名望记到谱上（还能悔棋的时候先不算，免得算两遍）。 */
  fame(r) {
    if (r.fame !== undefined) return;
    r.fame = Meta.fameSum(r);
    this.store.meta.fame += r.fame;
    this.save();
  }
  /** 输了还有一次悔棋：回到倒下前那一手。 */
  rescue() {
    if (!this.beforeEnd) return;
    this.run = JSON.parse(this.beforeEnd);
    this.canRescue = false;
    this.show('battle', null, Run.node(this.run, this.run.at).kind === 'boss' ? 'boss' : 'fight');
    this.hud.show(true);
    const run = this.run;
    Object.assign(this.fight.opts, { onUndo: (left) => { run.undo = left; }, onTurn: (s) => { run.battle = s; this.keep(); } });
    this.fight.rescue();
    run.battle = this.fight.s;
    this.keep();
  }
  again() { const r = this.run; this.fame(r); this.hero = r.hero; if (r.daily) this.begin(Run.newRun(r.hero, r.seed, 0, r.daily, DAILY_KIT)); else this.newGame(); }

  // ---------- 盖在上面的 ----------

  modal(el) { clear(this.over); this.over.append(el); el.addEventListener('click', (e) => { if (e.target === el) this.close(); }); }
  close() { clear(this.over); this.wiping = false; }
  closeAll() { clear(this.over); this.guide?.end(); this.guide = null; this.wiping = false; }
  pause() { if (this.page !== 'battle' && this.page !== 'map') return; this.modal(Page.pausePage(this)); }
  settings() { this.modal(Page.settingsPage(this)); }
  codex(tab) { this.modal(Page.codexPage(this, tab)); }
  artInfo(id) { const el = h('div.modal', h('div.box', Page.artSheet(this, id))); const old = this.over.firstChild; if (old) { el.addEventListener('click', () => { clear(this.over); this.over.append(old); }); clear(this.over); this.over.append(el); } else { this.modal(el); el.firstChild.addEventListener('click', () => this.close()); } }
  setVol(k, v) { this.store.set[k] = v; this.sound.wake(); this.sound.d.volume(k, v); this.save(); }
  setOpt(k, v) {
    this.store.set[k] = v;
    if (k === 'speed') this.view.speed = v;
    if (k === 'quality') {
      this.auto = v === 'auto';
      if (this.auto) { delete this.store.fit; this.pace = new Pace(); }
      const q = this.auto ? (matchMedia('(pointer: coarse)').matches ? 'mid' : 'high') : v;
      if (QUALITY[q] && q !== this.stage.quality) this.stage.setQuality(q);
    }
    this.save();
    this.settings();
  }
  replayGuide() { this.close(); this.store.guide = false; this.save(); if (this.page === 'title') this.newGame(); else this.home(); }
  wipe() {
    if (!this.wiping) { this.wiping = true; this.settings(); return; }
    this.wiping = false;
    this.store = Store.wipe();
    this.hero = 'tiger';
    this.heat = 0;
    this.close();
    this.home();
  }
  giveUp() {
    if (!this.wiping) { this.wiping = true; this.pause(); return; }
    this.closeAll();
    this.fight.stop();
    const r = this.run;
    r.hp = 0;
    r.phase = 'end';
    r.result = 'lose';
    this.canRescue = false;
    this.finish();
  }
  share(r) {
    const line = `《论剑》${r.daily ? `每日 ${r.daily.slice(5)}` : r.heat > 0 ? `${r.heat} 重天` : r.heat < 0 ? '入门' : ''}\n${HEROES[r.hero].name} · ${r.result === 'win' ? '通关' : `止步${Page.CHAPTERS[r.ch][1]}`}\n斩 ${r.stats.kills}　一笔最多 ${r.stats.best}　功力最高 ${short(r.stats.peak)}\n${Object.keys(r.arts).map((id) => ARTS[id].char).join('')}\n${PLAY_URL}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) navigator.share({ text: line }).catch(() => this.modal(Page.sharePage(this, line)));
    else this.modal(Page.sharePage(this, line));
  }
  async copy(text, el) {
    try { await navigator.clipboard.writeText(text); el.textContent = '复制好了'; } catch {
      // 剪贴板不让用：选中那段字，让玩家自己复制
      const p = this.over.querySelector('pre');
      const r = document.createRange();
      r.selectNodeContents(p);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    }
  }
}

if (typeof document !== 'undefined' && document.getElementById('app') && !window.__noboot) {
  const app = (window.__app = new App(document.getElementById('app')));
  const manual = new URLSearchParams(location.search).has('manual');
  try { await app.boot(); } catch (e) {
    document.getElementById('app').append(h('div.boot', h('b', '论剑'), h('p', '这个浏览器打不开 3D 画面，换一个试试')));
    throw e;
  }
  let last = 0;
  const frame = (t) => {
    const real = (t - (last || t)) / 1000;
    last = t;
    requestAnimationFrame(frame); // 先约好下一帧：这一帧里就算出了错，画面也不会从此停住
    if (!document.hidden) { app.stage.tick(real); app.stage.render(); app.watch(real); }
  };
  if (!manual) requestAnimationFrame(frame);
  // 检查用：时间由脚本一帧帧推
  window.__step = async (sec, draw = true) => {
    for (let i = 0, n = Math.round(sec * 60); i < n; i++) { app.stage.tick(1 / 60); await new Promise((r) => { const m = new MessageChannel(); m.port1.onmessage = () => r(); m.port2.postMessage(0); }); }
    if (draw) app.stage.render();
  };
  if (manual) window.__best = (await import('../game/search.js')).best;
  window.__ready = true;
}
