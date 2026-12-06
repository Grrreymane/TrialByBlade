// 战斗界面：指令牌、自己的状态、对手头上的标注，以及“选牌 → 点落点 → 点朝向”的操作。
// 每种行动的最后一下点击就是执行，没有另外的确认。
//
// 对手这一回合打算干什么，界面上不显示，这一层也拿不到（session 不给）。玩家能看的是局面：
// 每个人站在哪、体力气力和状态、对手这一回合最多走得到哪 / 够得着哪（insight.js，从规则算出来的）、它上一回合干了什么。
import { h, clear, add } from './dom.js';
import { icon, weaponArt, techniqueArt, defendArt, qiDots, shapeArt, reachArt } from './art.js';
import { num, weaponStats, tipOf, punch, statusChips, LEVELS, levelOf, tierNotes } from './texts.js';
import { Content } from '../core/content.js';
import { Geom } from '../core/geom.js';
import { Rules, MOVE_ATTACK, DEFEND, TECHNIQUE, CONTINUE, VICTORY } from '../core/rules.js';
import { portrait } from '../view/portraits.js';
import { Insight } from './insight.js';

const DEST = 'DEST';
const FACING = 'FACING';
const NONE = 'NONE';
/** “点在对手身上”最少让出多少像素（人物在屏幕上很小时也至少这么宽）：鼠标、手指各一个。 */
const PICK_MIN_MOUSE_PX = 12;
const PICK_MIN_FINGER_PX = 22;
/** 手指按住对手多久算“细看它”（毫秒）；按住期间手指挪动超过这么多像素就不算。 */
const HOLD_MS = 420;
const HOLD_SLOP_PX = 14;
const FOE_TONE = '#b5382c';
/** 主要用手指的设备（手机、平板）：说明文字里说“长按”，不说“光标”。 */
const fingerFirst = () => !!globalThis.matchMedia?.('(pointer: coarse)').matches;
/** 对手小像的拍法：和自己那张一样，只是脸朝另一边。 */
const FOE_FACE = { w: 124, h: 140, zoom: 2.3, lift: 0.8, turn: -24, pitch: 6 };
/** 定朝向时光标离落点太近（比如原地双击），方向没有意义：改成自动朝向最近的对手。 */
const FACING_DEADZONE_M = 0.25;

/** 看破的三种。 */
export const CRIT_WORD = { intercept: '截击', behind: '背击', interrupt: '打断' };

/** 把回合事件写成可读的战斗记录。 */
export function logLines(events, names) {
  const out = [];
  const nm = (id) => names[id] ?? id;
  for (const e of events) {
    if (e.t === 'ROUND') out.push(`— 第 ${e.round} 回合 —`);
    else if (e.t === 'ACTION') {
      const dist = Geom.dist(e.from, e.to);
      if (e.kind === DEFEND) out.push(`${nm(e.actor)} 防御。`);
      else if (e.kind === TECHNIQUE) out.push(`${nm(e.actor)} 用「${Content.nameOf(e.technique)}」（气 -${e.cost}）${dist > 0.05 ? `，移动 ${dist.toFixed(1)} 米` : ''}。`);
      else out.push(`${nm(e.actor)} ${dist > 0.05 ? `移动 ${dist.toFixed(1)} 米后` : '原地'}出招。`);
    } else if (e.t === 'FALLBACK') out.push(`${nm(e.actor)} 的行动不合法，改为防御。`);
    else if (e.t === 'ATTACK') {
      if (e.held) out.push(`${nm(e.actor)} 没有合法目标，未放箭（不整弦）。`);
      else if (e.targets.length === 0 && (e.technique || e.shot_fired)) out.push(`${nm(e.actor)} 的${e.technique ? '秘技' : '箭'}落空${e.shot_fired ? '（射空也算放箭）' : ''}。`);
    } else if (e.t === 'DAMAGE') {
      const note = [];
      const critMult = e.crit ? Content.config().combat.crit.mult : 1;
      const atk = e.atk_mult / critMult;
      if (e.flat !== 0) note.push(`加值 +${e.flat}`);
      if (e.crit) note.push(`看破 ×${critMult}`);
      if (Math.abs(atk - 1) > 1e-6) note.push(`破守 ×${atk.toFixed(2)}`);
      if (e.pierce) note.push('破防');
      else if (e.def_mult !== 1) note.push(`减伤 ×${e.def_mult.toFixed(2)}`);
      const head = e.crit ? `看破·${CRIT_WORD[e.crit] ?? ''}！` : '';
      const which = e.hit_index !== undefined ? `第 ${e.hit_index + 1} 下` : '';
      out.push(`${head}${nm(e.source)} ${which}命中 ${nm(e.target)}：${e.amount}${note.length ? `（基础 ${e.base}，${note.join('，')}）` : ''}。`);
    } else if (e.t === 'DOWN') out.push(`${nm(e.actor)} 认输退场。`);
    else if (e.t === 'FIRST') out.push(`${e.actors.map(nm).join('、')} 的秘技先手${e.struck.length ? `，${e.struck.map(nm).join('、')} 来不及动` : ''}。`);
    else if (e.t === 'EVADE') out.push(`${nm(e.actor)} 化解了 ${nm(e.source)} 这一下。`);
    else if (e.t === 'STATUS') out.push(`${nm(e.actor)} ${{ atk: '攻↑', def: '守↑', move: '身法↑', root: '被定身', silence: '被封技' }[e.key]} ${e.rounds} 回合。`);
    else if (e.t === 'HEAL') out.push(`${nm(e.actor)} 回体力 ${e.to - e.from}。`);
    else if (e.t === 'DISPEL') out.push(`${nm(e.actor)} 的强化被清掉了。`);
    else if (e.t === 'BOW') {
      if (e.focus_cast) out.push(`${nm(e.actor)} 凝弦：下一箭基础伤害 +${Content.config().combat.bow_focus_bonus}。`);
      if (e.focus_used) out.push(`${nm(e.actor)} 的凝弦已用掉。`);
      if (e.shot_fired) out.push(`${nm(e.actor)} 放箭，下一回合整弦。`);
    } else if (e.t === 'QI' && e.actor === 'player') {
      const parts = [`行动 +${e.base}`];
      if (e.hit > 0) parts.push(`受击 +${e.hit}`);
      if (e.bonus > 0) parts.push(`心法 +${e.bonus}`);
      out.push(`你的气力：${e.from} → ${e.to}（${e.paid > 0 ? `支付 ${e.paid}，` : ''}${parts.join('，')}）。`);
    }
  }
  return out;
}

export class CombatHud {
  /** app: {toast(text), sound(name), openMenu(), showSheet(node), tip}；session: {title, subtitle, snapshot(), submit(cmd)} */
  constructor(app, session, view, settings, onFinished) {
    this.app = app;
    this.session = session;
    this.view = view;
    this.settings = settings;
    this.onFinished = onFinished;
    this.kind = '';
    this.tid = '';
    this.step = NONE;
    this.dest = [0, 0];
    this.facing = 0;
    this.preferred = '';
    this.hover = [0, 0];
    this.mouse = { x: -999, y: -999 };
    this.hoverId = '';
    this.hoverLegal = '';
    this.busy = false;
    this.over = false;
    this.log = [];
    this.names = {};
    this.hpShown = {};
    this.tags = new Map();
    this.buttons = [];
    /** 细看哪个对手：鼠标停着的（hoverId），或手指正按着的（pinId，松手就清掉）。 */
    this.pinId = '';
    this.byMouse = true;
    /** 这一回合看过哪些对手：它们的圈留在地上。 */
    this.seen = new Set();
    /** 手里这一手按大家现在站的位置够得着谁。 */
    this.inRange = new Set();
    this.shownKey = '';
    /** 每个对手上一回合干了什么：{from, to, kind, technique}。 */
    this.lastActs = {};
    this._build();
    this._bind();
    view.onHp = (id, hp) => {
      this.hpShown[id] = hp;
      this._refreshStatus();
    };
    view.onFloat = (id, amount, blocked, crit) => this._float(id, amount, blocked, crit);
    view.onCrit = (id, kind) => this._crit(id, kind);
    view.onSound = (name) => app.sound(name);
    this._off = view.stage.onUpdate(() => this._place());
    this.beginRound();
  }

  destroy() {
    this._off();
    this._unbind();
    clearTimeout(this._holdTimer);
    this.el.remove();
    this.view.onHp = this.view.onFloat = this.view.onSound = this.view.onCrit = null;
  }

  // ---------- 搭界面 ----------

  _tool(name, title, fn) {
    const b = h('div.icon-btn', { html: icon(name, 24), title, onclick: fn });
    return b;
  }

  _build() {
    const s = this.session;
    this.roundEl = h('small', '');
    this.titleEl = h('div.battle-title', s.title, this.roundEl);
    this.speedBtn = this._tool('fast', '演出速度', () => this._toggleSpeed());
    this.reachBtn = this._tool('eye', '对手够得着哪：一直全画 / 看谁画谁', () => this._toggleReach());
    this.tagLayer = h('div.tags');
    this.hpBar = h('i');
    this.hpGhost = h('i.ghost');
    this.hpText = h('b', '');
    this.qiEl = h('div');
    this.sealsEl = h('div.seals');
    this.hintEl = h('div.hint');
    this.cmdsEl = h('div.cmds');
    this.foeCard = h('div.foe-card', { style: { display: 'none' } });
    const me = Rules.playerOf(s.snapshot());
    const face = portrait(this.view.stage, 'PLAYER', me.weapon, { w: 124, h: 140, zoom: 2.3, lift: 0.8, turn: 24, pitch: 6 });
    this.topEl = h('div.hud-top',
      this.titleEl,
      h('div.hud-tools',
        this.speedBtn, this.reachBtn,
        this._tool('scroll', '战斗记录', () => this._showLog()),
        this._tool('help', '招式说明', () => this._showHelp()),
        this._tool('menu', '菜单', () => this.app.openMenu()),
      ),
    );
    this.bottomEl = h('div.hud-bottom',
      h('div.me-panel',
        h('div.face', h('img', { src: face, alt: '', draggable: false })),
        h('div.col',
          h('div.hpline', h('div.bar', this.hpGhost, this.hpBar), this.hpText),
          this.qiEl,
          this.sealsEl,
        ),
      ),
      h('div.cmd-wrap', this.hintEl, this.cmdsEl),
    );
    this.el = h('div.hud', this.tagLayer, this.foeCard, this.topEl, this.bottomEl);
    this.app.root.append(this.el);
    this._syncTools();
  }

  _syncTools() {
    this.speedBtn.classList.toggle('on', (this.settings.speed ?? 1) > 1.5);
    this.reachBtn.classList.toggle('on', !!this.settings.show_reach);
  }

  // ---------- 回合 ----------

  get snapshot() {
    return this._snapshot;
  }

  beginRound() {
    const s = this.session;
    this._snapshot = s.snapshot();
    this.me = Rules.playerOf(this._snapshot);
    this.names = {};
    const seen = {};
    for (const a of this._snapshot.actors) seen[a.name] = (seen[a.name] ?? 0) + 1;
    const used = {};
    for (const a of this._snapshot.actors) {
      if (seen[a.name] > 1) {
        used[a.name] = (used[a.name] ?? 0) + 1;
        this.names[a.id] = a.name + '甲乙丙丁'[used[a.name] - 1];
      } else this.names[a.id] = a.name;
    }
    this.busy = false;
    this.el.classList.remove('busy');
    this.hpShown = {};
    for (const a of this._snapshot.actors) this.hpShown[a.id] = a.hp;
    if (this.preferred && !Rules.findActor(this._snapshot, this.preferred).alive) this.preferred = '';
    if (this.pinId && !Rules.findActor(this._snapshot, this.pinId).alive) this.pinId = '';
    this.roundEl.textContent = `回合 ${this._snapshot.round}`;
    this._buildTags();
    this.kind = '';
    this.tid = '';
    this.step = NONE;
    this._rebuildActions();
    // 默认手里拿着“出招”：进回合就能直接点落点。整弦时出不了招，就什么都不拿。
    if (this._probe(MOVE_ATTACK, '') === '') this.select(MOVE_ATTACK, '', true);
    else {
      this._syncButtons();
      this._updateFromMouse();    // 人都挪过位置了：光标底下现在是谁，重新认一次
      this._refreshPreview();
    }
    this._refreshStatus();
    // 新的一回合：上一回合看过谁不算数，地上的圈和情报卡重新来
    this.seen = new Set();
    this.shownKey = '';
    this._refreshInspect();
    this.view.frameRound(this._snapshot);
    if (!this.settings.told_hidden) {
      // 头一回进战斗说一次：对手的打算是看不到的，能看的是它走得到哪、够得着哪
      this.settings.told_hidden = true;
      this.app.saveSettings();
      this.app.toast(fingerFirst() ? '对手的打算看不到：长按它，看它够得着哪' : '对手的打算看不到：光标停在它身上，看它够得着哪', 5200);
    }
  }

  _probe(kind, tid) {
    const cmd = Rules.command(this._snapshot.round, 'player', kind, this.me.pos, this.me.facing, tid);
    return Rules.checkCommand(this._snapshot, this.me, cmd);
  }

  _rebuildActions() {
    clear(this.cmdsEl);
    this.buttons = [];
    const me = this.me;
    // 牌上直接写这一下打多少（攻的强化、凝弦都算进去）；不打人的写它是哪一类
    const hurts = (base, shot, n = 1) => `伤 ${Rules.damageAmount(base, shot && me.bow_focus ? Content.config().combat.bow_focus_bonus : 0, Rules.attackMult(me, ''), 1)}${n > 1 ? `×${n}` : ''}`;
    const add = (key, name, cost, kind, tid, art, tip, mark = '') => {
      const why = this._probe(kind, tid);
      const lv = tid ? Content.levelOf(tid) : 1;
      const el = h('div.cmd', { onclick: () => this.select(kind, tid) },
        h('span.key', key),
        cost > 0 ? h('span.cost', Array.from({ length: cost }, () => h('i'))) : null,
        h('div.pic', { html: art }),
        h('div.nm' + ([...name].length >= 4 ? '.long' : ''), name),
        // 太长的（连击“伤 14×2”）在窄屏上省掉“伤”字
        mark ? h('span.mark' + ([...mark].length > 5 ? '.long' : ''), mark.startsWith('伤 ') ? [h('span.w', '伤 '), mark.slice(2)] : mark) : null,
        lv > 1 ? h('span.lv', lv === 2 ? '二重' : '三重') : null,
      );
      if (why !== '') el.classList.add('off');
      this.app.tip.bind(el, () => (why !== '' ? `现在不能用：${Rules.reasonText(why)}\n` : '') + tip);
      this.cmdsEl.append(el);
      this.buttons.push({ el, kind, tid, why });
    };
    add('A', '出招', 0, MOVE_ATTACK, '', weaponArt(me.weapon, 88, 52),
      `出招\n点落点，再点朝向 · 不耗气\n移动 ${num(Rules.moveOf(me))} 米 · ${weaponStats(me.basic)}${Rules.isBow(me) ? '\n实际放箭后，下一回合要整弦' : ''}`, hurts(me.basic.damage, Rules.isBow(me)));
    me.techniques.forEach((id, i) => {
      const t = Content.technique(id);
      const how = t.attack && typeof t.attack === 'object' ? '原地发动：选牌，再点朝向' : '一按就执行';
      const hit = t.attack && typeof t.attack === 'object' && t.attack.damage > 0;
      add(String(i + 1), t.name, t.cost, TECHNIQUE, id, techniqueArt(id, me.weapon, 88, 52), `${tipOf(id)}\n${how}${hit || t.inflict ? '\n先手：按对手现在站的位置算，它来不及走开' : ''}`,
        hit ? hurts(t.attack.damage, (t.tags ?? []).includes('BOW_SHOT'), t.hits ?? 1) : punch(id));
    });
    if (me.qinggong) {
      const t = Content.technique(me.qinggong);
      add('4', t.name, t.cost, TECHNIQUE, me.qinggong, techniqueArt(me.qinggong, me.weapon, 88, 52), `${tipOf(me.qinggong)}\n选牌，再点落点`);
    }
    add('F', '防御', 0, DEFEND, '', defendArt(88, 52), '防御\n一按就执行 · 原地不动，这一回合受到的伤害减半 · 回气 +' + Content.config().combat.qi_gain_defend);
  }

  _needsDest() {
    return Rules.moveLimit(this.me, this.kind, this.tid) > Geom.eps;
  }

  _needsFacing() {
    return Rules.attackProfile(this.me, this.kind, this.tid).max_range !== undefined;
  }

  select(kind, tid, silent = false) {
    if (this.busy || this.over) return;
    const why = this._probe(kind, tid);
    if (why !== '') {
      this.app.toast(Rules.reasonText(why));
      this.app.sound('deny');
      return;
    }
    this.kind = kind;
    this.tid = tid;
    this.dest = [this.me.pos[0], this.me.pos[1]];
    this.facing = this.me.facing;
    if (this._needsDest()) this.step = DEST;
    else if (this._needsFacing()) this.step = FACING;
    else {
      this.step = NONE;
      this._syncButtons();
      // 不用选落点、也不用瞄准（防御、凝弦）：决定已经做完，直接执行
      this._commit();
      return;
    }
    this._syncButtons();
    this.view.frameRound(this._snapshot, false, Rules.moveLimit(this.me, kind, tid));
    if (!silent) this.app.sound('select');
    this._updateFromMouse();
    this._refreshPreview();
  }

  _syncButtons() {
    for (const b of this.buttons) b.el.classList.toggle('on', b.kind === this.kind && b.tid === this.tid);
    this._refreshHint();
  }

  _refreshHint() {
    clear(this.hintEl);
    let text = '';
    if (this.busy) text = '……';
    else if (this.over) text = '';
    else if (this.kind === '') text = Rules.isRecovering(this.me) ? '整弦中：这一回合不能放箭，选防御、凝弦或轻功' : '选一张牌';
    else if (this.step === DEST) text = this._needsFacing() ? '点落点' : '点落点（点下去就走）';
    else if (this.step === FACING) text = '点朝向（点在对手身上就先打他）';
    this.hintEl.style.display = text ? '' : 'none';
    this.hintEl.append(text);
    const canBack = !this.busy && !this.over && ((this.step === FACING && this._needsDest()) || (this.kind !== '' && this.kind !== MOVE_ATTACK && this._probe(MOVE_ATTACK, '') === ''));
    if (canBack) this.hintEl.append(h('span.back', { onclick: () => this.back() }, '返回'));
  }

  // ---------- 输入 ----------

  _bind() {
    const c = this.view.stage.canvas;
    this._onMove = (e) => {
      const r = c.getBoundingClientRect();
      this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
      this.byMouse = e.pointerType === 'mouse';
      if (this._downAt && Math.hypot(e.clientX - this._downAt.x, e.clientY - this._downAt.y) > HOLD_SLOP_PX) clearTimeout(this._holdTimer);
      this._updateFromMouse();
      this._refreshPreview();
      this._refreshInspect();
    };
    this._onDown = (e) => {
      this._downAt = { x: e.clientX, y: e.clientY };
      this._held = false;
      clearTimeout(this._holdTimer);
      if (e.pointerType !== 'mouse') {
        // 手指：按住一个对手不动，就是细看它——按着的时候看情报，松手就收起（和长按看牌面说明一样），这一下不算点击
        this.pinId = '';
        this._holdTimer = setTimeout(() => {
          const id = this.busy || this.over ? '' : this._foeUnderCursor();
          if (!id) return;
          this._held = true;
          this.pinId = id;
          this.app.sound('select');
          this._refreshInspect();
        }, HOLD_MS);
      }
      this._onMove(e);
    };
    this._onUp = (e) => {
      if (e.button === 2) return;
      clearTimeout(this._holdTimer);
      this._downAt = null;
      this._onMove(e);
      if (this.view.playing) {
        this.view.skip();
        return;
      }
      if (this._held) {
        // 长按看完松手：情报卡收起，不落子；它的圈这一回合留在地上
        this._held = false;
        this.pinId = '';
        this.hoverId = '';
        this._refreshPreview();
        this._refreshInspect();
        return;
      }
      this._groundClick();
      if (e.pointerType !== 'mouse') {
        // 手指抬起后没有“悬停”：把光标挪走，免得预览停在手指最后的位置上造成误会
        this.hoverId = '';
      }
    };
    this._onCancel = () => {
      clearTimeout(this._holdTimer);
      this._downAt = null;
      this._held = false;
      this.pinId = '';
      this._refreshInspect();
    };
    this._onLeave = (e) => {
      if (e.pointerType !== 'mouse') return;
      this.hoverId = '';
      this._refreshInspect();
    };
    this._onMenu = (e) => {
      e.preventDefault();
      this.back();
    };
    this._onKey = (e) => {
      if (e.repeat || this.app.modalOpen()) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        if (!this.back()) this.app.openMenu();
      } else if (k === ' ') {
        e.preventDefault();
        this.view.skip();
      } else if (k === 'tab') {
        e.preventDefault();
        this._cycleTarget();
      } else if (k === 'a') this.select(MOVE_ATTACK, '');
      else if (k === 'f') this.select(DEFEND, '');
      else if ('123'.includes(k)) {
        const id = this.me.techniques[Number(k) - 1];
        if (id) this.select(TECHNIQUE, id);
      } else if (k === '4' && this.me.qinggong) this.select(TECHNIQUE, this.me.qinggong);
    };
    c.addEventListener('pointermove', this._onMove);
    c.addEventListener('pointerdown', this._onDown);
    c.addEventListener('pointerup', this._onUp);
    c.addEventListener('pointercancel', this._onCancel);
    c.addEventListener('pointerleave', this._onLeave);
    c.addEventListener('contextmenu', this._onMenu);
    window.addEventListener('keydown', this._onKey);
  }

  _unbind() {
    const c = this.view.stage.canvas;
    c.removeEventListener('pointermove', this._onMove);
    c.removeEventListener('pointerdown', this._onDown);
    c.removeEventListener('pointerup', this._onUp);
    c.removeEventListener('pointercancel', this._onCancel);
    c.removeEventListener('pointerleave', this._onLeave);
    c.removeEventListener('contextmenu', this._onMenu);
    window.removeEventListener('keydown', this._onKey);
  }

  _updateFromMouse() {
    this.hover = this.view.screenToRule(this.mouse.x, this.mouse.y);
    if (this.busy || this.over || !this.me) return;
    this.hoverId = this._foeUnderCursor();
    if (this.step === DEST) {
      const limit = Rules.moveLimit(this.me, this.kind, this.tid);
      this.dest = Geom.clampMove(this.me.pos, this.hover, limit, this._snapshot.arena.radius ?? 0, Content.actorRadius());
      this.facing = this._autoFacing();
      this.hoverLegal = Rules.checkCommand(this._snapshot, this.me, this._command());
    } else if (this.step === FACING) {
      const aim = this._aimPoint();
      this.facing = Geom.dist(this.dest, aim) < FACING_DEADZONE_M ? this._autoFacing() : Geom.facingTo(this.dest, aim, this.facing);
      this.hoverLegal = '';
    }
  }

  /**
   * 画布上这个位置算点在哪个对手身上（没有就是 ''）：指在它身上才算——`CombatView.bodyPick`，从脚到头那一条，
   * 左右让出的宽度跟着人物在屏幕上的大小走，手指比鼠标多让一点。
   * 它脚边的空地不算：打算藏起来以后，瞄它旁边“它要去的地方”是常事，不能被吸到它身上去。
   * 巡检脚本找“点下去不会碰到人的空地”时也问这个函数。
   */
  foeAt(x, y, finger) {
    let best = '';
    let bestD = 1;
    for (const foe of Rules.living(this._snapshot, 1)) {
      const d = this.view.bodyPick(foe.id, x, y, finger ? PICK_MIN_FINGER_PX : PICK_MIN_MOUSE_PX);
      if (d < bestD) {
        bestD = d;
        best = foe.id;
      }
    }
    return best;
  }

  _foeUnderCursor() {
    return this.foeAt(this.mouse.x, this.mouse.y, !this.byMouse);
  }

  /** 定朝向时光标该对准的点：指在对手身上就对准它脚下（它现在站的地方）。只是帮玩家对准，不改规则。 */
  _aimPoint() {
    if (this.hoverId === '') return this.hover;
    return Rules.findActor(this._snapshot, this.hoverId).pos;
  }

  /** 选落点时先替玩家朝向一个合理的方向，方便看范围；真正的朝向在下一步确定。 */
  _autoFacing() {
    const profile = Rules.attackProfile(this.me, this.kind, this.tid);
    if (profile.max_range === undefined) return Geom.facingTo(this.me.pos, this.dest, this.me.facing);
    let best = null;
    let bestD = Infinity;
    for (const foe of Rules.living(this._snapshot, 1)) {
      const p = foe.pos;
      let d = Geom.dist(this.dest, p);
      if (foe.id === this.preferred) d -= 1000;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best ? Geom.facingTo(this.dest, best, this.me.facing) : this.me.facing;
  }

  _groundClick() {
    if (this.busy || this.over) return;
    if (this.step === DEST) {
      if (this.hoverLegal !== '') {
        this.app.toast(Rules.reasonText(this.hoverLegal));
        this.app.sound('deny');
        return;
      }
      if (!this._needsFacing()) {
        this._commit();
        return;
      }
      this.step = FACING;
      this.app.sound('click');
      this._updateFromMouse();
      this._refreshHint();
      this._refreshPreview();
    } else if (this.step === FACING) {
      // 朝向点在谁身上，就优先打谁
      this.preferred = this.hoverId;
      this._commit();
    } else {
      this.app.toast(this.kind === '' ? Rules.reasonText(this._probe(MOVE_ATTACK, '')) || '先选一张牌' : '先选一张牌');
      this.app.sound('deny');
    }
  }

  /** 右键 / Esc / “返回”：退回上一步。已经没得退时返回 false。 */
  back() {
    if (this.busy || this.over) return false;
    if (this.step === FACING && this._needsDest()) {
      this.step = DEST;
      this.app.sound('click');
      this._updateFromMouse();
      this._refreshHint();
      this._refreshPreview();
      return true;
    }
    if (this.kind !== '' && this.kind !== MOVE_ATTACK && this._probe(MOVE_ATTACK, '') === '') {
      this.select(MOVE_ATTACK, '');
      return true;
    }
    return false;
  }

  _cycleTarget() {
    const foes = Rules.living(this._snapshot, 1);
    if (!foes.length) return;
    const ids = [''].concat(foes.map((f) => f.id));
    this.preferred = ids[(ids.indexOf(this.preferred) + 1) % ids.length];
    this._updateFromMouse();
    this._refreshPreview();
  }

  _command() {
    if (this.kind === '') return {};
    const dest = this.kind === DEFEND ? this.me.pos : this.dest;
    const facing = this.kind === DEFEND ? this.me.facing : this.facing;
    return Rules.command(this._snapshot.round, 'player', this.kind, dest, facing, this.tid, this.preferred);
  }

  // ---------- 预览：画在场地上 ----------

  _refreshPreview() {
    if (this.busy || this.over) return;
    if (this.kind === '') {
      this.inRange = new Set();
      this.view.showPreview(null);
      this._refreshTagState();
      return;
    }
    const cmd = this._command();
    const legal = Rules.checkCommand(this._snapshot, this.me, cmd);
    const profile = Rules.attackProfile(this.me, this.kind, this.tid);
    // 这一手按对手现在站的位置够得着谁。对手这一回合会不会动、往哪动，这里不知道
    const inRange = legal === '' ? Insight.coveredNow(this._snapshot, this.me, profile, this.dest, this.facing, this.preferred) : [];
    this.inRange = new Set(inRange);
    const hits = inRange.map((id) => Rules.findActor(this._snapshot, id).pos);
    this.view.showPreview({
      start: this.me.pos, moveLimit: Rules.moveLimit(this.me, this.kind, this.tid), dest: this.dest, facing: this.facing,
      profile, legal: legal === '', hits, step: this.step,
    });
    this._refreshTagState();
  }

  // ---------- 提交与演出 ----------

  async _commit() {
    if (this.busy || this.over || this.kind === '') return;
    const before = this._snapshot;
    const res = this.session.submit(this._command());
    if (!res.ok) {
      this.app.toast(Rules.reasonText(res.error) || res.error);
      this.app.sound('deny');
      return;
    }
    this.app.sound('confirm');
    this.busy = true;
    this.el.classList.add('busy');
    for (const e of res.events) {
      if (e.t === 'ACTION' && e.actor !== 'player') this.lastActs[e.actor] = { from: e.from, to: e.to, kind: e.kind, technique: e.technique };
    }
    this.pinId = '';
    this._refreshInspect();     // busy 了：地上的圈和情报卡都收起来
    this._refreshTagState(true);
    this._refreshHint();
    for (const b of this.buttons) b.el.classList.remove('on');
    this.log.push(...logLines(res.events, this.names));
    const endState = this.session.snapshot();
    await this.view.playRound(res.events, endState, this.settings.speed ?? 1);
    if (!this.el.isConnected) return;
    for (const a of endState.actors) this.hpShown[a.id] = a.hp;
    if (res.outcome === CONTINUE) {
      this.beginRound();
      return;
    }
    this.over = true;
    this.busy = false;
    this._snapshot = endState;
    this.me = Rules.playerOf(endState);
    this._refreshStatus();
    this._buildTags();
    this._refreshHint();
    const won = res.outcome === VICTORY;
    this.el.append(h('div.banner' + (won ? '' : '.lose'), won ? '胜' : '负伤退场'));
    this.app.sound(won ? 'win' : 'lose');
    setTimeout(() => this.el.isConnected && this.onFinished(res.outcome), 1500);
  }

  _toggleSpeed() {
    this.settings.speed = (this.settings.speed ?? 1) < 1.5 ? 2 : 1;
    this.app.saveSettings();
    this.app.toast(`演出速度 ×${this.settings.speed}`);
    this._syncTools();
  }

  _toggleReach() {
    this.settings.show_reach = !this.settings.show_reach;
    this.app.saveSettings();
    this.app.toast(this.settings.show_reach ? '每个对手够得着哪：一直画着' : '对手够得着哪：看谁画谁');
    this._syncTools();
    this._refreshInspect();
  }

  _showLog() {
    const box = h('div.log', this.log.length ? this.log.join('\n') : '还没有记录。');
    this.app.showSheet('战斗记录', box);
    requestAnimationFrame(() => box.parentElement && (box.parentElement.scrollTop = box.parentElement.scrollHeight));
  }

  _showHelp() {
    const me = this.me;
    const item = (art, text) => h('div.help-item', h('div.pic', { html: art }), h('div.txt', { html: text.replace(/^(.*)\n/, '<b>$1</b>\n') }));
    const rows = [
      item(weaponArt(me.weapon, 96, 68), `出招\n走到落点再出手，不耗气，气 +${Content.config().combat.qi_gain_move_attack}\n移动 ${num(me.move)} 米 · ${weaponStats(me.basic)}`),
      ...me.techniques.map((id) => item(techniqueArt(id, me.weapon, 96, 68), tipOf(id))),
      me.qinggong ? item(techniqueArt(me.qinggong, me.weapon, 96, 68), tipOf(me.qinggong)) : null,
      item(defendArt(96, 68), `防御\n原地不动，这一回合受到的伤害减半，气 +${Content.config().combat.qi_gain_defend}`),
      ...me.passives.map((id) => h('div.help-item', h('div.txt', { html: tipOf(id).replace(/^(.*)\n/, '<b>$1</b>\n') }))),
      h('div.help-item',
        h('div.pic', { html: reachArt(96, 68) }),
        h('div.txt', { html: `<b>看对手</b>\n${fingerFirst() ? '长按它。' : '光标停在它身上。'}\n实线圈：它这一回合最多走到哪。虚线圈：它走到头再出手，最远够得着哪。\n右上角的眼睛：所有对手的圈一直画着。\n名字旁边的小印是它的打法：${[1, 2, 3].map((k) => LEVELS[k].name).join('、')}。` })),
      ...[1, 2, 3].map((k) => h('div.help-item', h('div.txt', { html: `<b style="color:${LEVELS[k].color}">${LEVELS[k].name}</b>\n${LEVELS[k].desc}` }))),
      h('div.help-item', h('div.txt', { html: `<b>看破</b>\n普通出招打中这三种人，伤害 ×${Content.config().combat.crit.mult}：在躲的（往旁边闪、往后退）、背对你的、在运功的（强化、疗伤、凝弦）。对手打你也一样。秘技不算。` })),
      h('div.help-item', h('div.txt', { html: '<b>秘技先手</b>\n要打人、要给人上状态的秘技，按对方这一回合开始时站的位置算——走开躲不掉，你的和对手的都一样。防它要靠距离（别停在它的秘技够得着的地方）、化解、封技、削气。普通出招没有先手。' })),
      h('div.help-item', h('div.txt', { html: '<b>偶尔 / 时常 / 多半</b>\n小印上带这几个字的对手，只有那么多回合会抢位（或读招），其余回合只是直追。' })),
      h('div.faint', '一回合只做一件事：要么走位再出招，要么原地放秘技，要么用轻功换位置，要么防御。\n所有人同时行动，按最后站的位置结算。对手这一回合打算干什么，是看不到的。'),
    ];
    this.app.showSheet('招式说明', h('div', rows), true);
  }

  // ---------- 状态与标注 ----------

  _refreshStatus() {
    const me = this.me;
    const hp = this.hpShown.player ?? me.hp;
    const pct = `${Math.max(0, (hp / me.max_hp) * 100)}%`;
    this.hpBar.style.width = pct;
    this.hpGhost.style.width = pct;
    this.hpText.textContent = `${hp} / ${me.max_hp}`;
    this.qiEl.innerHTML = qiDots(me.qi, Content.config().combat.qi_max, 17);
    this.qiEl.title = `气力 ${me.qi}`;
    clear(this.sealsEl);
    const chip = (text, color, tip) => {
      const c = h('span.seal-chip', { style: { color } }, text);
      this.app.tip.bind(c, () => tip);
      this.sealsEl.append(c);
    };
    if (Rules.isRecovering(me)) chip('整弦', 'var(--cinnabar)', '整弦\n上一回合放过箭，这一回合不能再放。');
    if (me.bow_focus) chip('凝弦', 'var(--gold)', `凝弦\n下一箭基础伤害 +${Content.config().combat.bow_focus_bonus}。`);
    for (const c of statusChips(me)) chip(c.text, c.color, c.tip);
    for (const id of me.passives) chip(Content.nameOf(id), 'var(--ink-soft)', tipOf(id));
    for (const [id, t] of this.tags) {
      const a = Rules.findActor(this._snapshot, id);
      const v = this.hpShown[id] ?? a.hp;
      t.bar.style.width = `${Math.max(0, (v / a.max_hp) * 100)}%`;
      t.num.textContent = v;
      if (v <= 0) t.el.style.display = 'none';
    }
  }

  _buildTags() {
    clear(this.tagLayer);
    this.tags.clear();
    this.noteEls = [];
    for (const a of this._snapshot.actors) {
      if (!a.alive) continue;
      const bar = h('i');
      const numEl = h('span.hpn', a.hp);
      const el = h('div.tag' + (a.team === 0 ? '.me' : '.foe'), h('div.hpb', bar), a.team === 0 ? null : h('span.nm', this.names[a.id]));
      el.append(numEl);
      bar.style.width = `${(a.hp / a.max_hp) * 100}%`;
      this.tagLayer.append(el);
      this.tags.set(a.id, { el, bar, num: numEl });
      if (a.team === 1 && !this.over) {
        // 头顶只标谁都看得见的状态，不标打算
        const notes = [];
        if (Rules.isRecovering(a)) notes.push('整弦');
        if (a.bow_focus) notes.push('凝弦');
        for (const c of statusChips(a)) notes.push(c.text);
        if (notes.length) {
          const it = h('div.foe-note', notes.join(' · '));
          this.tagLayer.append(it);
          this.noteEls.push({ id: a.id, el: it });
        }
      }
    }
    this._place();
  }

  _refreshTagState(hideNotes = false) {
    for (const it of this.noteEls ?? []) it.el.style.display = hideNotes ? 'none' : '';
    for (const [id, t] of this.tags) {
      t.el.classList.toggle('target', id === this.preferred || (this.step === FACING && id === this.hoverId));
      // “范围内”：按它现在站的位置，这一手够得着它。演出开始就摘掉
      t.el.classList.toggle('inrange', !hideNotes && !this.busy && !this.over && (this.inRange?.has(id) ?? false));
    }
    this._place();
  }

  // ---------- 细看对手：它走得到哪、够得着哪、上一回合干了什么 ----------

  /** 现在细看的是谁：手指正按着的优先，其次是鼠标停着的。演出中和打完以后不看。 */
  _inspectId() {
    if (this.busy || this.over) return '';
    if (this.pinId) return this.pinId;
    return this.byMouse ? this.hoverId : '';
  }

  /**
   * 地上的圈和情报卡跟着“正在看谁”走。看过的对手，它的圈这一回合留在地上（淡一些），好接着选落点；
   * 右上角的眼睛打开时，所有对手的圈一直画着。每帧都会来问一次，只有情况变了才重画。
   */
  _refreshInspect() {
    const id = this._inspectId();
    const idle = this.busy || this.over;
    const key = `${this._snapshot.round}|${id}|${this.settings.show_reach ? 1 : 0}|${idle ? 1 : 0}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    this._syncTools();    // 眼睛也可能是在设置里拨的
    if (id) this.seen.add(id);
    const list = [];
    if (!idle) {
      for (const foe of Rules.living(this._snapshot, 1)) {
        const mine = foe.id === id;
        if (!mine && !this.settings.show_reach && !this.seen.has(foe.id)) continue;
        const r = Insight.reachOf(this._snapshot, foe);
        list.push({ pos: foe.pos, move: r.move, reach: r.reach, strong: mine });
      }
    }
    this.view.showReach(list);
    this._renderFoeCard(id);
  }

  /** 对手的情报卡：只有谁都看得见的东西——体力、气力、状态、会哪几手、上一回合干了什么。它这一回合的打算不在里面。 */
  _renderFoeCard(id) {
    const card = this.foeCard;
    clear(card);
    if (!id) {
      card.style.display = 'none';
      return;
    }
    const a = Rules.findActor(this._snapshot, id);
    const tpl = Content.enemy(a.template);
    const hp = this.hpShown[id] ?? a.hp;
    const usable = new Set(Insight.options(this._snapshot, a).map((o) => o.tid));
    const reach = Insight.reachOf(this._snapshot, a);
    // 打法的档（直追 / 抢位 / 读招）是这个人的脾气，不是它这一回合的打算；攻、守的档位也是台面上的东西
    const lv = levelOf({ level: a.behavior?.level ?? 1, sharp: a.behavior?.sharp ?? 1 });
    const power = a.atk ?? 1;
    const chips = [h('span.seal-chip', { style: { color: lv.color } }, lv.name)];
    for (const note of tierNotes(power, a.def ?? 1)) chips.push(h('span.seal-chip', { style: { color: 'var(--ink-soft)' } }, note));
    if (Rules.isRecovering(a)) chips.push(h('span.seal-chip', { style: { color: 'var(--cinnabar)' } }, '整弦'));
    if (a.bow_focus) chips.push(h('span.seal-chip', { style: { color: 'var(--gold)' } }, '凝弦'));
    for (const c of statusChips(a)) chips.push(h('span.seal-chip', { style: { color: c.color } }, c.text));
    // 这个人所有出手方式用同一个比例尺画，形状才能互相比
    const attackOf = (tid) => {
      const atk = Content.technique(tid).attack;
      return atk && typeof atk === 'object' ? atk : null;
    };
    const far = Math.max(a.basic.max_range, ...a.techniques.map((tid) => attackOf(tid)?.max_range ?? 0));
    // 气耗的点：它现在的气够到第几个，就亮到第几个——差几点气一眼看得出
    // 牌上写的伤害是“这一下打在没防御的人身上掉多少”：凝弦以后放的箭把加成算进去，它自己的“攻”档也乘进去（和结算同一个取整）
    const focus = a.bow_focus ? Content.config().combat.bow_focus_bonus : 0;
    const tile = (tid, name, cost, art, atk, shot, note) => h('div.fc-move' + (usable.has(tid) ? '' : '.off'),
      cost > 0 ? h('span.cost', Array.from({ length: cost }, (_, i) => h(i < a.qi ? 'i' : 'i.lack'))) : null,
      h('div.pic', { html: art }),
      h('div.nm' + ([...name].length >= 4 ? '.long' : ''), name),
      atk
        ? h('div.st', h('b', `伤 ${Rules.damageAmount(atk.damage, shot ? focus : 0, power, 1)}`), h('span', `${num(atk.min_range)}–${num(atk.max_range)} 米`))
        : h('div.st', h('em', note)),
    );
    const tiles = [tile('', '出招', 0, shapeArt({ profile: a.basic, move: a.move, reach: far, w: 84, h: 56, tone: FOE_TONE, moveTone: FOE_TONE }), a.basic, Rules.isBow(a))];
    for (const tid of a.techniques) {
      const t = Content.technique(tid);
      const atk = attackOf(tid);
      const art = atk ? shapeArt({ profile: atk, move: 0, reach: far, w: 84, h: 56, tone: FOE_TONE, rooted: true }) : techniqueArt(tid, a.weapon, 84, 56);
      // 不伤人的（定身、封技、强化……）牌上写它是哪一类，不写“伤 0”
      tiles.push(tile(tid, t.name, t.cost, art, atk && atk.damage > 0 ? atk : null, (t.tags ?? []).includes('BOW_SHOT'), punch(tid) || (t.desc ?? '').replace(/。$/, '')));
    }
    const last = this.lastActs[id];
    let lastText = '';
    if (last) {
      const d = Geom.dist(last.from, last.to);
      lastText = last.kind === DEFEND ? '防御' : last.kind === TECHNIQUE ? Content.nameOf(last.technique) : d > 0.05 ? `走 ${num(d)} 米出招` : '原地出招';
    }
    const ring = (dash) => `<svg viewBox="0 0 20 20" width="15" height="15"><circle cx="10" cy="10" r="7.5" fill="none" stroke="${FOE_TONE}" stroke-width="2.2"${dash ? ' stroke-dasharray="4 3"' : ''}/></svg>`;
    const canAct = reach.move > Geom.eps || reach.reach > Geom.eps;
    add(card, [
      h('div.fc-head',
        h('div.face', h('img', { src: portrait(this.view.stage, a.template, a.weapon, FOE_FACE), alt: '', draggable: false })),
        h('div.col',
          h('div.nm', this.names[id] ?? a.name, tpl.school ? h('small', tpl.school) : null, chips),
          h('div.hpline', h('div.bar', h('i', { style: { width: `${Math.max(0, (hp / a.max_hp) * 100)}%` } })), h('b', `${hp} / ${a.max_hp}`)),
          h('div.qirow',
            h('div.qi', { html: qiDots(a.qi, Content.config().combat.qi_max, 13) }),
            // 手机上卡片要矮：两个圈的图例缩成两个小圈加数字，挤在气力这一行（宽屏上是下面那一行带字的）
            h('div.fc-mini', canAct ? { html: `${ring(false)}${num(reach.move)}<i></i>${ring(true)}${num(reach.reach)} 米` } : '动不了'),
          ),
        ),
      ),
      // 出手方式的小牌在左，两个圈的图例和上一回合在右；牌多得放不下时图例自己换到下一行
      h('div.fc-body',
        tiles,
        h('div.fc-info',
          h('div.fc-legend',
            canAct
              ? [h('span', { html: `${ring(false)}走得到 ${num(reach.move)} 米` }), h('span', { html: `${ring(true)}够得着 ${num(reach.reach)} 米` })]
              : h('span', '这一回合动不了，也出不了手'),
          ),
          lastText ? h('div.fc-last', `上回合：${lastText}`) : null,
          h('div.fc-blurb', `${lv.name}：${lv.desc}${tpl.blurb ? '\n' + tpl.blurb : ''}`),
        ),
      ),
    ]);
    card.style.display = '';
    this._dockFoeCard(id);
  }

  /**
   * 情报卡不压着正在看的那个人。
   * 宽屏：放在它对面那一侧。
   * 窄屏（手机竖着拿）：手指正按在它身上，手掌挡着下半屏，所以卡片尽量放在最上面（盖住标题那一条，反正按着的时候用不上）；
   * 它站得太靠上、卡片会压到它时，才放到指令牌上方。
   */
  _dockFoeCard(id) {
    const card = this.foeCard;
    const box = this.el.getBoundingClientRect();
    const head = this.view.headScreen(id, 2.25);   // 头顶（连耳朵）
    const feet = this.view.feetScreen(id);
    card.style.top = card.style.bottom = '';
    card.classList.remove('left');
    if (box.width <= 760) {
      const tall = card.offsetHeight;
      const hudTop = this.bottomEl.getBoundingClientRect().top - box.top;
      const fitsAbove = head.y > 6 + tall + 2;
      const fitsBelow = feet.y + 34 < hudTop - 6 - tall;
      if (fitsAbove || !fitsBelow) card.style.top = 'max(6px, env(safe-area-inset-top))';
      else {
        card.style.top = 'auto';
        card.style.bottom = `${box.height - hudTop + 6}px`;
      }
    } else if (feet.x > box.width / 2) card.classList.add('left');
  }

  /** 每帧把标注摆到人物在画面上的位置。 */
  _place() {
    if (this._snapshot) this._refreshInspect();
    for (const [id, t] of this.tags) {
      const p = this.view.feetScreen(id);
      t.el.style.left = `${p.x}px`;
      t.el.style.top = `${p.y + 9}px`;
    }
    for (const it of this.noteEls ?? []) {
      const p = this.view.headScreen(it.id);
      it.el.style.left = `${p.x}px`;
      it.el.style.top = `${p.y - 2}px`;
    }
  }

  /**
   * 看破：被打的人头边盖一个大印——你看破了对手写“看破”，你被看破写“被看破”，下面一行小字是哪一种。
   * 印盖在头的一侧（靠屏幕中间那边），不挡往上飘的伤害数字；贴边时往里收。
   */
  _crit(id, kind) {
    const head = this.view.headScreen(id, 2.3);
    const W = this.tagLayer.clientWidth;
    const H = this.tagLayer.clientHeight;
    const narrow = W < 760 || H < 500;
    const off = narrow ? 62 : 92;
    const x = Math.min(W - off * 0.85, Math.max(off * 0.85, head.x + (head.x > W / 2 ? -off : off)));
    const y = Math.min(H - 150, Math.max(narrow ? 58 : 84, head.y));
    const taken = id === 'player';
    const el = h('div.crit-tag' + (taken ? '.taken' : ''), h('b', taken ? '被看破' : '看破'), h('small', CRIT_WORD[kind] ?? ''));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.tagLayer.append(el);
    setTimeout(() => el.remove(), 1400);
  }

  _float(id, amount, blocked, crit = false) {
    const p = this.view.headScreen(id, 1.9);
    const el = h('div.float' + (id === 'player' ? '' : '.foe') + (blocked ? '.block' : '') + (crit ? '.crit' : ''), `-${amount}`);
    el.style.left = `${p.x + (Math.random() - 0.5) * 30}px`;
    el.style.top = `${p.y}px`;
    this.tagLayer.append(el);
    setTimeout(() => el.remove(), 1000);
  }
}
