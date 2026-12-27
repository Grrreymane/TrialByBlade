// 战斗里的界面：上面一行（体力、目标），下面一条（剑锋、气、三个键）。能用图就不用字。
import { h, clear, svg } from './dom.js';
import { icon } from './icons.js';
import { ARTS, SCHOOLS } from '../game/arts.js';
import { HEROES } from '../game/heroes.js';
import { ULT_COST } from '../game/battle.js';
import { BOUNTY, SCENES } from '../game/plans.js';
import { FOES } from '../game/foes.js';

const WEAPON = { tiger: 'sword', wolf: 'spear', fox: 'bow' };
/** 赏格、场面各用哪个图标。 */
export const BOUNTY_ICON = { lian: 'lian', kuai: 'kuai', wu: 'shield' };
export const SCENE_ICON = { jiu: 'jiu', qi: 'flag', zei: 'zei', gu: 'gu', wei: 'wei', leng: 'leng', ta: 'ta' };
export const NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十'];
/** 连斩的叫法，越连越响。 */
export const SHOUTS = [[16, '天下无敌'], [13, '千里不留行'], [11, '十步杀一人'], [9, '势如破竹'], [7, '摧枯拉朽']];
export const shoutOf = (n) => SHOUTS.find(([k]) => n >= k)?.[1] ?? `${NUM[n] ?? n}连斩`;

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
    this.edge = h('div.edge', { title: '下一刀多重' }, h('span.wp'), this.edgeNum);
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
    this.foeBar = h('div.rival', h('span.nm'), h('div.tube', h('i.ghost'), h('i.fill')), h('b.num'));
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
    this.count(0);
    this.big.className = 'shout';
    this.point(null);
    this.sync(s, {});
  }

  /** o: {c 正在画的这一笔, undo 还能悔几次, ult 这一笔用不用绝学, play 正在演} */
  sync(s, { c = null, undo = 0, ult = false, play = false } = {}) {
    const H = s.hero;
    // 体力：满的、空的、外面套的格挡
    const hp = `${H.hp}/${H.max}/${H.guard}`;
    if (this.last.hp !== hp) {
      const drop = this.last.hpv > H.hp;
      this.last.hp = hp;
      this.last.hpv = H.hp;
      clear(this.hearts);
      for (let i = 0; i < H.max; i++) this.hearts.append(icon('heart', i < H.hp ? 'on' : 'off'));
      for (let i = 0; i < H.guard; i++) this.hearts.append(icon('shield', 'gd'));
      this.hearts.classList.toggle('dying', H.hp <= 1);
      if (drop) this.kick(this.hearts);
    }
    this.progress(s);
    for (const { k, n, el } of this.chips ?? []) {
      const ok = k === 'lian' && BOUNTY[k].ok(s, n), bad = !ok && BOUNTY[k].bad(s, n);
      if (ok && !el.classList.contains('ok')) this.kick(el);
      el.classList.toggle('ok', ok);
      el.classList.toggle('bad', bad);
    }
    const cur = c ?? { qi: H.qi, shi: H.shi };
    const edge = H.edge + cur.shi + (s.mods.edge ?? 0);
    if (this.last.edge !== edge) {
      if (this.last.edge !== undefined && edge > this.last.edge) this.kick(this.edge);
      this.last.edge = edge;
      this.edgeNum.textContent = edge;
      this.edge.dataset.hot = Math.min(6, Math.floor(cur.shi / 1.5));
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
    const full = H.ult >= ULT_COST;
    this.ultRing.querySelector('.fg').setAttribute('stroke-dasharray', `${(Math.min(H.ult, ULT_COST) / ULT_COST) * 100} 100`);
    this.ult.classList.toggle('full', full && !play);
    this.ult.classList.toggle('armed', ult);
    this.ult.disabled = !full || play;
    this.guard.disabled = play || (c && c.path.length > 1);
    this.undo.disabled = play || undo <= 0;
    this.undo.dataset.n = undo || '';
    this.el.classList.toggle('play', play);
  }

  /** 第二条血：场上除了要斩的那个，还有个对头。 */
  other(s) {
    const f = s.foes.find((x) => FOES[x.type].chief && !x.main);
    this.foeBar.classList.toggle('on', !!f);
    const key = f ? `${f.hp}/${f.max}` : '';
    if (this.last.rival === key || !f) { this.last.rival = key; return; }
    this.last.rival = key;
    this.foeBar.querySelector('.nm').textContent = FOES[f.type].name;
    for (const c of ['.fill', '.ghost']) this.foeBar.querySelector(c).style.width = `${(f.hp / f.max) * 100}%`;
    this.foeBar.querySelector('.num').textContent = f.hp;
  }
  progress(s) {
    const p = s.plan;
    this.other(s);
    if (p.goal === 'chief') {
      const f = s.foes.find((x) => x.main);
      const key = f ? `${f.hp}` : '0';
      if (this.last.goal === key) return;
      this.last.goal = key;
      const max = f?.max ?? this.last.max ?? 1;
      this.last.max = max;
      const name = this.boss?.name ?? '头目';
      if (!this.bossBar) {
        this.bossBar = h('div.boss', h('span.nm'), h('div.tube', h('i.ghost'), h('i.fill')), h('b.num'));
      }
      this.bossBar.querySelector('.nm').textContent = name;
      this.bossBar.querySelector('.fill').style.width = this.bossBar.querySelector('.ghost').style.width = `${((f?.hp ?? 0) / max) * 100}%`;
      this.bossBar.querySelector('.num').textContent = f?.hp ?? 0;
      if (this.goal.firstChild !== this.bossBar) { clear(this.goal).append(this.bossBar); }
      return;
    }
    const n = Math.min(p.target, s.kills);
    const key = `${n}/${p.target}`;
    if (this.last.goal === key) return;
    const up = this.last.goal !== undefined;
    this.last.goal = key;
    if (!this.killBar) this.killBar = h('div.kills', icon('skull'), h('div.tube', h('i.fill')), h('b.num'));
    this.killBar.querySelector('.fill').style.width = `${(n / p.target) * 100}%`;
    clear(this.killBar.querySelector('.num')).append(String(n), h('small', '/' + p.target));
    if (this.goal.firstChild !== this.killBar) clear(this.goal).append(this.killBar);
    if (up) this.kick(this.killBar);
  }
  kick(el) { el.classList.remove('kick'); void el.offsetWidth; el.classList.add('kick'); }

  /** 正在冲：右上角的大数一下一下往上跳。 */
  count(n) {
    if (n < 2) { this.combo.className = 'combo'; return; }
    clear(this.combo).append(h('b', NUM[n] ?? String(n)), h('i', '连'));
    this.combo.className = 'combo on h' + Math.min(4, Math.floor(n / 2.5));
    this.kick(this.combo);
  }
  shout(n) {
    this.count(0);
    const text = shoutOf(n);
    clear(this.big).append(...[...text].map((ch, i) => h('span', { style: { animationDelay: `${i * 45}ms` } }, ch)));
    if (n >= 7) this.big.append(h('sub', `${NUM[n] ?? n}连斩`));
    this.big.className = 'shout';
    void this.big.offsetWidth;
    this.big.className = `shout on t${n >= 9 ? 3 : n >= 5 ? 2 : 1}`;
    clearTimeout(this.bigT);
    this.bigT = setTimeout(() => this.hush(), 1500);
  }
  hush() { this.big.className = 'shout'; }

  /** 笔尖旁边的小牌：连了几个；停在这会掉几点。 */
  point(at, { n = 0, loss = 0, maybe = 0, note = '' } = {}) {
    if (!at || (!n && !loss && !maybe && !note)) { this.tag.classList.remove('on'); return; }
    const key = `${n}|${loss}|${maybe}|${note}`;
    if (this.last.tag !== key) {
      this.last.tag = key;
      clear(this.tag);
      if (n) this.tag.append(h('b.n.h' + Math.min(4, Math.floor(n / 2.5)), String(n), h('i', '连')));
      if (loss) this.tag.append(h('b.loss', icon('heart'), `−${loss}`));
      if (maybe) this.tag.append(h('b.maybe', icon('heart'), `−${maybe}？`));
      if (note) this.tag.append(h('b.note', note));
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
  cao: '不会还手', tan: '碰倒就炸，四周一圈', lou: '打身边一圈', qiang: '枪能扎两格远。从枪尖前面穿过去也要挨一下', gong: '隔着两格以上，直线射来，会被人挡住',
  dun: '正面是盾：绕到背后，或者势到 3 一刀劈开', huo: '隔一回合扔一颗火药，倒下也炸', chui: '你靠近两格就举锤，下回合砸四周一圈', ci: '盯上你以后，你停在哪都躲不掉。这一笔先斩了他',
  yi: '给同伴套护体，挡一下', jia: '每一下少受 2 点', gu: '他在，每回合多两个人发怒。斩了他，全场泄气', zei: '躲着你，到时候就溜。斩了他，银子归你',
  tu: '直劈，或者横扫一圈。两招只有一招是真的', ye: '六道飞刀，一虚一实', shan: '直冲到底，或者跳起来砸在你头上', zhou: '六道枪线，一半是虚的', lu: '两片箭雨，都落在你最想停的地方', liu: '画两条剑路，只走一条',
};
export { HEROES, SCHOOLS };
