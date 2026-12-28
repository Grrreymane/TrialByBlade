// 战斗里的界面：上面一行（体力、目标），下面一条（气、三个键）。能用图就不用字。
import { h, clear, svg } from './dom.js';
import { icon } from './icons.js';
import { ARTS, SCHOOLS } from '../game/arts.js';
import { HEROES } from '../game/heroes.js';
import { power, ultCost } from '../game/battle.js';
import { short } from '../game/num.js';
import { BOUNTY, SCENES } from '../game/plans.js';
import { FOES } from '../game/foes.js';

const WEAPON = { tiger: 'sword', wolf: 'spear', fox: 'bow' };
/** 赏格、场面各用哪个图标。 */
export const BOUNTY_ICON = { lian: 'lian', kuai: 'kuai', wu: 'shield' };
export const SCENE_ICON = { jiu: 'jiu', qi: 'flag', zei: 'zei', gu: 'gu', wei: 'wei', leng: 'leng', ta: 'ta' };
export const NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十'];
/** 连斩的叫法，越连越响。 */
export const SHOUTS = [[18, '天下无敌'], [15, '一剑倾城'], [12, '横扫千军'], [9, '势如破竹'], [7, '摧枯拉朽']];
export const shoutOf = (n) => SHOUTS.find(([k]) => n >= k)?.[1] ?? `${NUM[n] ?? n}连斩`;

/** 功力涨到起手的几倍，烫成什么颜色（0～6）。 */
export const heatOf = (pow, from) => (pow > from ? Math.min(6, 1 + Math.floor(Math.log2(pow / from) * 1.15)) : 0);
/** 头目还要破几次：破掉的灭了。 */
const lives = (f) => h('span.pips', Array.from({ length: f.total ?? f.lives }, (_, i) => h(i < f.lives ? 'u.on' : 'u')));

/** 一枚心法印：一个字，门派的颜色，右下角几点是几重。 */
export function seal(id, lv = 1, cls = '') {
  const a = ARTS[id];
  return h('span.seal.s-' + a.school, { class: cls, title: a.name }, h('b', a.char), h('i', Array.from({ length: a.lv.length }, (_, k) => h(k < lv ? 'u.on' : 'u'))));
}

export class Hud {
  constructor(root, act) {
    this.act = act;
    this.root = root;
    this.hearts = h('div.hearts');
    this.goal = h('div.goal');
    this.edgeNum = h('b.num');
    this.edge = h('div.edge', { title: '功力' }, h('span.wp'), this.edgeNum);
    this.qi = h('div.qi');
    this.ultRing = svg('<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19.500" class="bg"/><circle cx="22" cy="22" r="19.500" class="fg" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 22 22)"/></svg>', 'ring');
    this.ult = h('button.key.ult', { onclick: () => act.ult(), 'aria-label': '绝学' }, this.ultRing, h('b.ch', '绝'));
    this.guard = h('button.key', { onclick: () => act.guard(), 'aria-label': '守一回合' }, icon('shield'), h('em', '守'));
    this.undo = h('button.key', { onclick: () => act.undo(), 'aria-label': '悔棋' }, icon('undo'), h('em', '悔'));
    this.arts = h('div.arts');
    this.combo = h('div.combo');
    this.big = h('div.shout');
    this.tag = h('div.tag');
    this.tip = h('div.foe-tip');
    this.say = h('div.say');
    this.fast = h('div.fast', icon('fast'));
    this.bounty = h('div.bounty');
    this.foeBar = h('div.rival', h('span.nm'), h('span.pips'), h('b.num'));
    this.scene = h('div.banner');
    this.name = h('div.namecard');
    this.see = h('button.read', { onclick: () => act.read() }, '看破', icon('qi'));
    this.el = h('div.hud',
      h('div.top', this.hearts, this.goal, h('button.key.small', { onclick: () => act.menu(), 'aria-label': '菜单' }, icon('menu'))),
      this.bounty, this.foeBar, this.combo, this.big, this.scene, this.name, this.tag, this.see, this.tip, this.say, this.fast,
      h('div.low', this.arts, h('div.bar', this.edge, this.qi, h('div.keys', this.ult, this.guard, this.undo))),
    );
  }
  show(on) {
    this.el.classList.toggle('off', !on);
    if (on && !this.el.isConnected) this.root.append(this.el);
  }

  /** 换了一场：武器图标、心法印。 */
  setup(s, arts, boss) {
    const wp = this.edge.querySelector('.wp');
    clear(wp).append(icon(WEAPON[s.hero.kind]));
    clear(this.arts);
    for (const id in arts) this.arts.append(h('button', { onclick: (e) => this.act.art(id, e.currentTarget) }, seal(id, arts[id])));
    this.boss = boss;
    this.goalOf = s.plan.goal === 'chief' ? 0 : s.plan.target;
    this.last = {};
    clear(this.bounty);
    this.chips = (s.plan.bounty ?? []).map(([k, n]) => {
      const el = h('span', { title: BOUNTY[k].name(n) }, icon(BOUNTY_ICON[k]), h('b', BOUNTY[k].name(n)));
      this.bounty.append(el);
      return { k, n, el };
    });
    this.scene.classList.remove('on');
    this.name.classList.remove('on');
    this.see.classList.remove('on');
    this.foeBar.classList.remove('on');
    this.combo.className = 'combo';
    this.big.className = 'shout';
    this.point(null);
    this.sync(s, {});
  }

  /** o: {c 正在画的这一笔, after 这一笔打完是什么局面, undo 还能悔几次, ult 这一笔用不用绝学, play 正在演} */
  sync(s, { c = null, after = null, undo = 0, ult = false, play = false } = {}) {
    const H = s.hero;
    // 体力：满的、空的、外面套的格挡
    const hp = `${H.hp}/${H.max}/${H.full}/${H.guard}`;
    if (this.last.hp !== hp) {
      const drop = this.last.hpv > H.hp;
      this.last.hp = hp;
      this.last.hpv = H.hp;
      clear(this.hearts);
      const room = innerWidth < 600 ? 9 : 14; // 手机上一行排得下几颗
      if (Math.max(H.max, H.full ?? 0) > room) this.hearts.append(icon('heart', 'on'), h('b.num', `${H.hp}/${H.max}`));
      else {
        for (let i = 0; i < H.max; i++) this.hearts.append(icon('heart', i < H.hp ? 'on' : 'off'));
        for (let i = H.max; i < (H.full ?? H.max); i++) this.hearts.append(icon('heart', 'lost')); // 被“伤身”扣掉的
      }
      if (H.guard > 2) this.hearts.append(icon('shield', 'gd'), h('b.num.gd', H.guard));
      else for (let i = 0; i < H.guard; i++) this.hearts.append(icon('shield', 'gd'));
      this.hearts.classList.toggle('dying', H.hp <= 1);
      if (drop) this.kick(this.hearts);
    }
    this.progress(s, after);
    for (const { k, n, el } of this.chips ?? []) {
      const ok = k === 'lian' && BOUNTY[k].ok(s, n), bad = !ok && BOUNTY[k].bad(s, n), will = !ok && !!after && BOUNTY[k].ok(after, n);
      if (will && !el.classList.contains('will')) this.kick(el);
      el.classList.toggle('will', will);
      if (ok && !el.classList.contains('ok')) this.kick(el);
      el.classList.toggle('ok', ok);
      el.classList.toggle('bad', bad);
    }
    const cur = c ?? { qi: H.qi, pow: play ? this.last.edge ?? power(s) : power(s) };
    if (this.last.edge !== cur.pow) {
      if (this.last.edge !== undefined && cur.pow > this.last.edge) this.kick(this.edge);
      this.last.edge = cur.pow;
      this.edgeNum.textContent = short(cur.pow);
      this.edge.dataset.hot = heatOf(cur.pow, c ? c.start : H.edge);
    }
    const spent = c ? c.path.length - 1 : 0;
    const max = Math.max(H.qi, cur.qi);
    const q = `${cur.qi}|${max}|${ult}|${spent}`;
    if (this.last.q !== q) {
      this.last.q = q;
      clear(this.qi);
      for (let i = 0; i < Math.min(12, max); i++) this.qi.append(icon('qi', i < cur.qi ? 'on' : 'off'));
      if (max > 12) this.qi.append(h('b', `+${max - 12}`));
      this.qi.classList.toggle('out', cur.qi === 0);
    }
    const cost = ultCost(s), full = H.ult >= cost;
    this.ultRing.querySelector('.fg').setAttribute('stroke-dasharray', `${(Math.min(H.ult, cost) / cost) * 100} 100`);
    this.ult.classList.toggle('full', full && !play);
    this.ult.classList.toggle('armed', ult);
    this.ult.disabled = !full || play;
    this.guard.disabled = play || (c && c.path.length > 1);
    this.undo.disabled = play || undo <= 0;
    this.undo.dataset.n = undo || '';
    this.el.classList.toggle('play', play);
  }

  /** 场上除了要斩的那个，还有个对头：名字、还要破几次、眼下的功力。 */
  other(s) {
    const f = s.foes.find((x) => FOES[x.type].chief && !x.main);
    this.foeBar.classList.toggle('on', !!f);
    const key = f ? `${f.hp}/${f.lives}` : '';
    if (this.last.rival === key || !f) { this.last.rival = key; return; }
    this.last.rival = key;
    this.foeBar.querySelector('.nm').textContent = FOES[f.type].name;
    this.foeBar.querySelector('.pips').replaceWith(lives(f));
    this.foeBar.querySelector('.num').textContent = short(f.hp);
  }
  /** 头目当场被破了一次：灭一颗，说一声还差几次。 */
  broke(type, left) {
    const bar = this.bossBar?.isConnected && FOES[type].name === this.bossBar.querySelector('.nm').textContent ? this.bossBar : this.foeBar;
    bar.querySelectorAll('.pips u').forEach((u, i) => u.classList.toggle('on', i < left));
    this.kick(bar);
    if (left) this.tell(`${FOES[type].name}还要破 ${left} 次`, 1.8);
  }
  /** 上面当中那一条：还差几个，或者头目还剩多少。after：正在画的这一笔打完会到哪。 */
  progress(s, after = null) {
    const p = s.plan;
    this.other(s);
    this.kills = s.kills;
    if (p.goal === 'chief') {
      const f = s.foes.find((x) => x.main), g = after ? after.foes.find((x) => x.main) : f;
      const down = !!f && (!g || g.lives < f.lives); // 这一笔会破他一次
      const key = f ? `${f.hp}/${f.lives}/${down ? 0 : g.hp}` : '0';
      if (this.last.goal === key) return;
      const broke = this.last.lives > (f?.lives ?? 0);
      this.last.goal = key;
      this.last.lives = f?.lives ?? 0;
      if (!this.bossBar) this.bossBar = h('div.boss', h('span.nm'), h('span.pips'), h('div.tube', h('i.ghost'), h('i.fill')), h('b.num'));
      this.bossBar.querySelector('.nm').textContent = this.boss?.name ?? '头目';
      this.bossBar.querySelector('.pips').replaceWith(lives(f ?? { lives: 0, total: 3 }));
      const wide = (hp) => `${f ? (hp / f.max) * 100 : 0}%`;
      this.bossBar.querySelector('.ghost').style.width = wide(f?.hp ?? 0);
      this.bossBar.querySelector('.fill').style.width = wide(down ? 0 : g?.hp ?? 0);
      const num = this.bossBar.querySelector('.num');
      num.textContent = down ? '破' : short(g?.hp ?? 0);
      num.classList.toggle('next', !!after && (down || g?.hp < f?.hp));
      if (this.goal.firstChild !== this.bossBar) { clear(this.goal).append(this.bossBar); }
      if (broke) this.kick(this.bossBar);
      return;
    }
    this.tally(Math.min(p.target, s.kills), Math.min(p.target, after?.kills ?? s.kills), p.target);
  }
  /** 斩了 n 个，这一笔打完是 m 个，要斩 all 个。斩得够就写“胜”。 */
  tally(n, m, all) {
    const key = `${n}/${m}/${all}`;
    if (this.last.goal === key) return;
    const up = this.last.goal !== undefined && this.last.n !== n, win = m >= all && !this.killBar?.classList.contains('win');
    this.last.goal = key;
    this.last.n = n;
    if (!this.killBar) this.killBar = h('div.kills', icon('skull'), h('div.tube', h('i.next'), h('i.fill')), h('b.num'));
    this.killBar.querySelector('.fill').style.width = `${(n / all) * 100}%`;
    this.killBar.querySelector('.next').style.width = `${(m / all) * 100}%`;
    const num = clear(this.killBar.querySelector('.num'));
    if (m >= all) num.append('胜');
    else num.append(String(m), h('small', '/' + all));
    num.classList.toggle('next', m > n);
    this.killBar.classList.toggle('win', m >= all);
    if (this.goal.firstChild !== this.killBar) clear(this.goal).append(this.killBar);
    if (up || win) this.kick(this.killBar);
  }
  kick(el) { el.classList.remove('kick'); void el.offsetWidth; el.classList.add('kick'); }

  /** 正在冲：右上角的大数是功力，一下一下往上翻；底下是连了几个。n 是 0 就收起来，pow 是下一笔的起手。 */
  count(n, pow = 0, from = 1) {
    if (n < 1) {
      this.combo.className = 'combo';
      if (pow) { this.last.edge = pow; this.edgeNum.textContent = short(pow); this.edge.dataset.hot = 0; } // 收笔：功力散了，又是起手的数
      return;
    }
    clear(this.combo).append(h('b', short(pow)), h('i', `${NUM[n] ?? n}连`));
    this.combo.className = 'combo on h' + heatOf(pow, from);
    this.kick(this.combo);
    this.last.edge = pow;
    this.edgeNum.textContent = short(pow);
    this.edge.dataset.hot = heatOf(pow, from);
    if (this.killBar?.isConnected && this.goalOf) this.tally(Math.min(this.goalOf, this.kills + n), Math.min(this.goalOf, this.kills + n), this.goalOf); // 斩一个，上面跟着涨一格
  }
  shout(n, pow) {
    const text = shoutOf(n);
    clear(this.big).append(...[...text].map((ch, i) => h('span', { style: { animationDelay: `${i * 45}ms` } }, ch)));
    this.big.append(h('sub', h('b', short(pow)), n >= 7 ? `${NUM[n] ?? n}连斩` : ''));
    this.combo.className = 'combo'; // 右上角的数搬到当中来
    this.big.className = 'shout';
    void this.big.offsetWidth;
    this.big.className = `shout on t${n >= 10 ? 3 : n >= 7 ? 2 : 1}`;
    clearTimeout(this.bigT);
    this.bigT = setTimeout(() => this.hush(), 1500);
  }
  hush() { this.big.className = 'shout'; }

  /** 笔尖旁边的牌：眼下的功力，再斩几个就震，停在这会掉几点。 */
  point(at, { pow = 0, from = 1, n = 0, every = 5, left = 5, loss = 0, maybe = 0 } = {}) {
    if (!at || !pow) { this.tag.classList.remove('on'); return; }
    const key = `${pow}|${n}|${left}|${loss}|${maybe}`;
    if (this.last.tag !== key) {
      const up = pow > (this.last.tagPow ?? 0);
      this.last.tag = key;
      this.last.tagPow = pow;
      clear(this.tag);
      const num = h('b.n.h' + heatOf(pow, from), short(pow), h('u', Array.from({ length: every }, (_, i) => h(i < every - left ? 's.on' : 's'))));
      this.tag.append(num);
      if (up) this.kick(num);
      if (loss) this.tag.append(h('b.loss', icon('heart'), `−${loss}`));
      if (maybe) this.tag.append(h('b.maybe', icon('heart'), `−${maybe}？`));
    }
    this.tag.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
    this.tag.classList.add('on');
  }
  /** 敌人的说明牌。him、me：他和你在屏幕上站的地方 {x, top, foot}。头上、脚下、右边、左边，挑一处不挡着你的。 */
  foe(f, extra = [], him = null, me = null) {
    if (!f) { this.tip.classList.remove('on'); return; }
    const d = FOES[f.type];
    clear(this.tip).append(h('b', d.name), h('p', FOE_LINE[f.type]), ...extra.map((x) => h('p.x', x)));
    const W = this.root.clientWidth, H = this.root.clientHeight, w = this.tip.offsetWidth, t = this.tip.offsetHeight;
    const wide = (p) => (p.foot - p.top) * 0.3; // 人有多宽
    const fit = (v, max) => Math.max(8, Math.min(max - 8, v));
    const mid = fit((him.top + him.foot) / 2 - t / 2, H - t);
    const over = (x, y, p) => Math.max(0, Math.min(x + w, p.x + wide(p)) - Math.max(x, p.x - wide(p))) * Math.max(0, Math.min(y + t, p.foot) - Math.max(y, p.top));
    let best = null;
    for (const [i, [x, y]] of [[him.x - w / 2, him.top - t - 10], [him.x - w / 2, him.foot + 12], [him.x + wide(him) + 16, mid], [him.x - wide(him) - 16 - w, mid]].entries()) {
      const px = fit(x, W - w), py = fit(y, H - t);
      const cost = over(px, py, me) * 9 + over(px, py, him) + (py < 54 || py + t > H - 90 ? 900 : 0) + i; // 上下两条也尽量别压
      if (!best || cost < best.cost) best = { px, py, cost };
    }
    this.tip.style.transform = `translate(${Math.round(best.px)}px, ${Math.round(best.py)}px)`;
    this.tip.classList.add('on');
  }
  /** 开打时报一声这是什么场面。 */
  banner(id, sec = 2.6) {
    const S = SCENES[id];
    if (!S) return;
    clear(this.scene).append(icon(SCENE_ICON[id]), h('b', S.name), h('p', S.line));
    this.scene.classList.add('on');
    clearTimeout(this.sceneT);
    this.sceneT = setTimeout(() => this.scene.classList.remove('on'), sec * 1000);
  }
  /** 对头进场：名字一个字一个字砸在屏幕上。 */
  card(name, title, sec = 2.2) {
    this.hush();
    clear(this.name).append(h('b', [...name].map((ch, i) => h('span', { style: { animationDelay: `${i * 90}ms` } }, ch))), h('p', title));
    this.name.classList.remove('on');
    void this.name.offsetWidth;
    this.name.classList.add('on');
    clearTimeout(this.nameT);
    this.nameT = setTimeout(() => this.name.classList.remove('on'), sec * 1000);
  }
  /** 看破那个键：挂在头目身边 at（没有就收起来）。 */
  reading(at) {
    this.see.classList.toggle('on', !!at);
    if (at) this.see.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
  }

  /** 屏幕中间一句短话。 */
  tell(text, sec = 1.4) {
    this.say.textContent = text;
    this.say.classList.add('on');
    clearTimeout(this.sayT);
    this.sayT = setTimeout(() => this.say.classList.remove('on'), sec * 1000);
  }
}

/** 每种敌人一句话。 */
export const FOE_LINE = {
  cao: '不会还手', tan: '碰倒就炸，四周一圈', lou: '打身边一圈', qiang: '枪能扎两格远', gong: '隔着两格以上，直线射来，会被人挡住',
  dun: '从正面斩，你的功力只算一半', huo: '隔一回合扔一颗火药，倒下也炸', chui: '你靠近两格就举锤，下回合砸四周一圈', ci: '盯上你以后，你停在哪都躲不掉。这一笔先斩了他',
  yi: '给同伴套护体，白挡一下', jia: '震不倒，炸不动，只能亲手斩', gu: '他在，每回合多两个人发怒。斩了他，全场泄气', zei: '躲着你，到时候就溜。斩了他，银子归你',
  tu: '直劈，或者横扫一圈', ye: '六道飞刀，一虚一实', shan: '直冲到底，或者跳起来砸在你头上', zhou: '六道枪线，躲开那三道', lu: '两片箭雨，都落在你最想停的地方', liu: '画两条剑路，只走一条',
};
export { HEROES, SCHOOLS };
