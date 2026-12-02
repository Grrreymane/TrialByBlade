// 论剑（Trial by Blade，原名无名流）· 浏览器版的入口：一局游戏的流程、存档、页面切换。
import { artReady } from './view/beast_art.js';
import css from './ui/style.css';
import { DATA } from './data.js';
import { Content } from './core/content.js';
import { Rules } from './core/rules.js';
import { RunLogic, ROUTE, PLANNING, REWARD, SHOP, END } from './run/run_logic.js';
import { Stage, toWorld, yawOf } from './view/stage.js';
import { CombatView } from './view/combat_view.js';
import { buildScene } from './view/scenery.js';
import { makeFigure, Cast } from './view/cast.js';
import { Animator } from './view/animator.js';
import { disposeTree } from './view/toon.js';
import { Sfx } from './audio/sfx.js';
import { h, clear } from './ui/dom.js';
import { CombatHud } from './ui/hud.js';
import { titlePage, weaponsPage, hubPage, stepPage, endPage, settingsBody } from './ui/pages.js';
import { codexBody } from './ui/codex.js';

// 存档的键名沿用旧名（改了的话，已有的存档就找不到了）
const SAVE_KEY = 'wumingliu-web.save.v1';
const SETTINGS_KEY = 'wumingliu-web.settings.v1';

/** 悬停提示。鼠标悬停就出；手指长按出，松开收（长按不算点击）。 */
class Tip {
  constructor(root) {
    this.el = h('div.tip', { style: { display: 'none' } });
    root.append(this.el);
    this.timer = 0;
  }

  bind(el, textFn) {
    el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.show(textFn(), e.clientX, e.clientY));
    el.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && this.move(e.clientX, e.clientY));
    el.addEventListener('pointerleave', () => this.hide());
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      clearTimeout(this.timer);
      el._held = false;
      this.timer = setTimeout(() => {
        el._held = true;
        const r = el.getBoundingClientRect();
        this.show(textFn(), r.left + r.width / 2, r.top - 8, true);
      }, 420);
    });
    const end = () => {
      clearTimeout(this.timer);
      this.hide();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => {
      if (el._held) {
        e.stopImmediatePropagation();
        el._held = false;
      }
    }, true);
  }

  show(text, x, y, above = false) {
    const [head, ...rest] = String(text).split('\n');
    this.el.innerHTML = '';
    this.el.append(h('b', head), rest.length ? '\n' + rest.join('\n') : '');
    this.el.style.display = '';
    this.above = above;
    this.move(x, y);
  }

  move(x, y) {
    const r = this.el.getBoundingClientRect();
    let left = this.above ? x - r.width / 2 : x + 16;
    let top = this.above ? y - r.height : y + 18;
    left = Math.max(6, Math.min(left, innerWidth - r.width - 6));
    if (top + r.height > innerHeight - 6) top = y - r.height - 12;
    this.el.style.left = `${left}px`;
    this.el.style.top = `${Math.max(6, top)}px`;
  }

  hide() {
    this.el.style.display = 'none';
  }
}

class App {
  constructor() {
    this.root = document.getElementById('app');
    document.head.append(h('style', css));
    this.canvas = h('canvas.stage');
    this.root.append(this.canvas);
    this.layer = h('div.layer');
    this.root.append(this.layer);
    this.root.append(h('div.vignette'));
    this.tip = new Tip(this.root);
    this.sfx = new Sfx();
    this.settings = this._load(SETTINGS_KEY) ?? {};
    this.run = null;
    this.view = null;
    this.hud = null;
    this.backdrop = null;
    this.sheet = null;
    const unlock = () => this.sfx.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.sheet && (e.stopImmediatePropagation(), this.closeSheet()), true);
    window.addEventListener('resize', () => this._layout());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stage?.stop();
      else if (this._live) this.stage?.start();
    });
  }

  async boot() {
    if (!Content.load(DATA)) {
      this.layer.append(h('div.page', h('div.inner', h('h2', '内容数据有误，无法启动'), h('div.log', Content.errors.join('\n')))));
      return;
    }
    // 牌匾、旗子上的字要用到标题字体：等它装好（等不到就用系统的楷体）
    try {
      await Promise.race([
        Promise.all([document.fonts.load('20px WmTitle', '论剑'), document.fonts.load('20px WmBody', '论剑')]),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    } catch { /* 字体装不上不影响玩 */ }
    // 兽人造型的头贴的是设计稿原画：等贴图解码完再画第一帧
    await Promise.race([artReady, new Promise((r) => setTimeout(r, 4000))]);
    this.stage = new Stage(this.canvas);
    this._applySettings();
    const q = new URLSearchParams(location.search);
    if (q.get('fresh') === '1') localStorage.removeItem(SAVE_KEY);
    if (q.get('cast')) Cast.mode = this.settings.cast = q.get('cast') === 'beast' ? 'beast' : 'human';
    this.showTitle();
    globalThis.__app = this;
  }

  // ---------- 存档与设置 ----------

  _load(key) {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  }

  _store(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      if (!this._warned) this.toast('这个浏览器不让存档：关掉页面后进度不会保留');
      this._warned = true;
      return false;
    }
  }

  hasSave() {
    const s = this._load(SAVE_KEY);
    const cfg = Content.config();
    return !!(s && s.run && s.run.phase !== END && s.run.save_version === cfg.save_version && s.run.rules_version === cfg.rules_version && s.run.content_version === cfg.content_version);
  }

  save() {
    if (!this.run) return;
    if (this.run.phase === END) localStorage.removeItem(SAVE_KEY);
    else this._store(SAVE_KEY, { run: this.run });
  }

  saveSettings() {
    this._store(SETTINGS_KEY, this.settings);
    this._applySettings();
  }

  _applySettings() {
    const s = this.settings;
    this.sfx.volume = s.volume ?? 0.8;
    this.sfx.muted = !!s.muted;
    // 默认用用户设计稿里的三个角色；设置里可以换回古装人物
    Cast.mode = s.cast === 'human' ? 'human' : 'beast';
    if (this.view) {
      this.view.fx.shake = s.shake ?? true;
      this.view.fx.flash = s.flash ?? true;
    }
  }

  sound(name) {
    this.sfx.play(name);
  }

  // ---------- 页面 ----------

  _clearScene() {
    if (this.hud) this.hud.destroy();
    this.hud = null;
    if (this.view) this.view.dispose();
    this.view = null;
    if (this.backdrop) {
      this.backdrop.off();
      disposeTree(this.backdrop.group);
      this.backdrop = null;
    }
    this.stage.world.rotation.y = 0;
  }

  /** 换一页。live：这一页要不要三维画面在后面动。 */
  _page(node, live = false) {
    this.closeSheet();
    this.tip.hide();
    clear(this.layer);
    if (!live) {
      this._clearScene();
      this.layer.append(h('div.veil'));
    }
    if (node) this.layer.append(node);
    this._live = live;
    if (live) this.stage.start();
    else this.stage.stop();
  }

  showTitle() {
    this._page(null, true);
    this._clearScene();
    // 标题后面是一片竹林，一个人在场子里站着
    const scene = buildScene('bamboo', 6, this.stage);
    const group = scene.group;
    const fig = makeFigure('PLAYER', 'W_SWORD');
    fig.root.position.copy(toWorld([2.6, 1.2]));
    fig.root.rotation.y = yawOf(215);
    group.add(fig.root);
    const anim = new Animator(fig);
    this.stage.world.add(group);
    const off = this.stage.onUpdate((dt, t) => {
      scene.update(dt, t);
      anim.update(dt);
      this.stage.world.rotation.y = Math.sin(t * 0.07) * 0.22;
    });
    this.backdrop = { group, off };
    this.stage.setShadowRange(15);
    this.stage.frameTo(0, 0, 6.35, true);
    this._layout();
    this.layer.append(h('div.veil.thin'), titlePage(this));
  }

  showWeapons() {
    this.sound('click');
    this._page(weaponsPage(this));
  }

  startRun(weaponId, seed) {
    this.sound('confirm');
    const s = seed ?? Math.floor(Math.random() * 2147483646) + 1;
    this.run = RunLogic.newRun(s, weaponId);
    this.save();
    this.go();
  }

  continueRun() {
    const s = this._load(SAVE_KEY);
    if (!s || !s.run) return this.showTitle();
    this.sound('confirm');
    this.run = s.run;
    this.go();
  }

  /** 按这一局现在走到哪一步，显示对应的页面。 */
  go() {
    const run = this.run;
    if (!run) return this.showTitle();
    if (run.phase === ROUTE) this._page(hubPage(this, run));
    else if (run.phase === PLANNING) this._enterCombat();
    else if (run.phase === REWARD || run.phase === SHOP) this._page(stepPage(this, run));
    else if (run.phase === END) {
      this._page(endPage(this, run));
      localStorage.removeItem(SAVE_KEY);
    }
  }

  depart(nodeId) {
    const err = RunLogic.enterNode(this.run, nodeId);
    if (err) {
      this.toast(err);
      return;
    }
    this.sound('confirm');
    this.save();
    this.go();
  }

  _enterCombat() {
    const run = this.run;
    this._page(null, true);
    this._clearScene();
    const enc = Content.encounter(run.node);
    const session = {
      title: `第 ${(run.map ? run.stats.battles_won : run.stage) + 1} 战 · ${enc.name}`,
      subtitle: enc.label ?? '',
      snapshot: () => run.combat.snapshot,
      // 对手这一回合已经定下的指令（run.combat.locked）不交给界面：打算是藏着的
      submit: (cmd) => {
        const res = RunLogic.submit(run, cmd);
        if (res.ok) this.save();
        return res;
      },
    };
    this.view = new CombatView(this.stage);
    this.view.build(run.combat.snapshot);
    this._applySettings();
    this.hud = new CombatHud(this, session, this.view, this.settings, () => this.go());
    // 界面是挂在 root 上的：挪到页面层里，换页时一起清掉
    this.layer.append(this.hud.el);
    this._layout();
  }

  /** 场地在画面里占哪一块：让开上面的标题条和下面的指令牌，再给远处的背景留些天。 */
  _layout() {
    if (!this.stage) return;
    const W = this.root.clientWidth;
    const H = this.root.clientHeight;
    let frac = { x: 0.02, y: 0.2, w: 0.96, h: 0.62 };
    if (this.hud) {
      const top = this.hud.el.querySelector('.hud-top').getBoundingClientRect().bottom;
      const bottom = this.hud.el.querySelector('.hud-bottom').getBoundingClientRect().top;
      const avail = bottom - top - 14;
      const hh = Math.min(avail, H * 0.64);
      frac = { x: 0.01, y: (bottom - 8 - hh) / H, w: 0.98, h: hh / H };
    } else if (this.backdrop) frac = W < H ? { x: 0, y: 0.34, w: 1, h: 0.5 } : { x: 0.1, y: 0.3, w: 0.8, h: 0.62 };
    this.stage.viewFrac = frac;
    this.stage.resize();
  }

  // ---------- 浮层 ----------

  modalOpen() {
    return !!this.sheet;
  }

  closeSheet() {
    if (this.sheet) this.sheet.remove();
    this.sheet = null;
  }

  showSheet(title, body, wide = false, buttons = null) {
    this.closeSheet();
    this.tip.hide();
    const box = h('div.sheet' + (wide ? '.wide' : ''),
      h('div.row.between', h('h3', title), h('button.btn.plain.small', { onclick: () => this.closeSheet() }, '关闭')),
      body,
      buttons,
    );
    this.sheet = h('div.overlay', { onclick: (e) => e.target === this.sheet && this.closeSheet() }, box);
    this.root.append(this.sheet);
  }

  openSettings() {
    this.showSheet('设置', settingsBody(this));
    if (this.hud) this.hud._syncTools();
  }

  /** 换人物造型：当前页面（或这场战斗）按新造型重画一遍。演出进行中就等下一回合。 */
  setCast(mode) {
    this.settings.cast = mode;
    this.saveSettings();
    if (this.hud && this.hud.busy) {
      this.toast('这一回合演完后生效');
      this._castPending = true;
    } else if (this.run) this.go();
    else this.showTitle();
    this.openSettings();
  }

  /** 技能图鉴：一共有哪些学得到的秘技、轻功、心法。局内打开会标出已经学会的。 */
  openCodex() {
    this.sound('click');
    const inRun = !!this.run && this.run.phase !== END;
    this.showSheet('技能图鉴', codexBody(this, inRun ? this.run : null), true);
  }

  openMenu() {
    this.sound('click');
    const inRun = !!this.run && this.run.phase !== END;
    this.showSheet('菜单', h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
      h('button.btn', { onclick: () => this.closeSheet() }, '继续'),
      h('button.btn', { onclick: () => this.openCodex() }, '技能图鉴'),
      h('button.btn', { onclick: () => this.openSettings() }, '设置'),
      inRun ? h('button.btn', { onclick: () => { this.save(); this.run = null; this.showTitle(); } }, '回到标题（进度会保留）') : null,
      inRun ? h('button.btn.plain', { onclick: () => this._confirmAbandon() }, '放弃这一局') : null,
    ));
  }

  _confirmAbandon() {
    this.showSheet('放弃这一局？', h('div.sub', '这一局的进度会被清掉，不能恢复。'), false,
      h('div.row.center',
        h('button.btn.seal', { style: { fontSize: '19px' }, onclick: () => { localStorage.removeItem(SAVE_KEY); this.run = null; this.showTitle(); } }, '放弃'),
        h('button.btn', { onclick: () => this.closeSheet() }, '再想想'),
      ));
  }

  /** 屏幕下方闪一句话。ms：停留多久（要读一会儿的话给长一点）。 */
  toast(text, ms = 2200) {
    if (!text) return;
    this.root.querySelectorAll('.toast').forEach((n) => n.remove());
    const el = h('div.toast', text);
    el.style.animationDuration = `${ms}ms`;
    this.root.append(el);
    setTimeout(() => el.remove(), ms + 100);
  }
}

const app = new App();
app.boot();
