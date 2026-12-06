// 技能图鉴：游戏里一共有哪些学得到的东西——每种兵器的秘技、轻功、心法，每样一张带图的牌。
// 局内打开时，标出这一局已经学会的、这把兵器学不到的。内容全部从 data/ 里读，加了新秘技这里自己会多出来。
import { h } from './dom.js';
import { icon, artFor, WEAPON_GLYPH } from './art.js';
import { describe, tipOf, upgradePath, LEVEL_WORD } from './texts.js';
import { Content } from '../core/content.js';

/** 图鉴里的全部条目，分好组：[{key, title, glyph, weapon, ids}]。 */
export function codexGroups() {
  const groups = [];
  for (const w of Content.weaponIds()) {
    const ids = Content.weaponTechniqueIds(w);
    groups.push({ key: w, title: `${Content.nameOf(w)} · 秘技`, glyph: WEAPON_GLYPH[w], weapon: w, ids });
  }
  groups.push({ key: 'common', title: '通用 · 秘技', glyph: 'eye', weapon: '', ids: Content.commonTechniqueIds() });
  const qing = Object.keys(Content.techniques()).filter((id) => Content.technique(id).slot === 'qinggong').sort();
  groups.push({ key: 'qinggong', title: '轻功', glyph: 'wind', weapon: '', ids: qing });
  groups.push({ key: 'passive', title: '心法', glyph: 'breath', weapon: '', ids: Content.passiveIds() });
  return groups;
}

/** 图鉴的内容（放在弹出的那张纸里）。run：正在进行的一局，没有就是 null。 */
export function codexBody(app, run) {
  const groups = codexGroups();
  // 学会的按一重记：升了重的也算学会了这一招
  const learned = new Set(run ? [...run.learned.techniques.map(Content.baseOf), ...run.learned.passives, ...(run.learned.qinggong ?? [])] : []);
  const levelOf = (id) => Content.levelOf(run?.learned.techniques.find((x) => Content.baseOf(x) === id) ?? id);
  const count = (pred) => groups.filter(pred).reduce((n, g) => n + g.ids.length, 0);
  const nTech = count((g) => g.weapon !== '' || g.key === 'common');
  const nCommon = count((g) => g.key === 'common');
  const nQing = count((g) => g.key === 'qinggong');
  const nPas = count((g) => g.key === 'passive');
  const perWeapon = groups.find((g) => g.weapon !== '')?.ids.length ?? 0;
  const nUp = groups.flatMap((g) => g.ids).filter((id) => !Content.isPassive(id) && Content.nextLevels(id).length).length;

  const tally = h('div.codex-tally',
    h('span.big', `${nTech + nQing + nPas}`), h('span', '种'),
    h('span.chip.t', `秘技 ${nTech}`), h('span.faint', `每种兵器 ${perWeapon} 张，通用 ${nCommon} 张`),
    h('span.chip.q', `轻功 ${nQing}`),
    h('span.chip.p', `心法 ${nPas}`),
    h('span.faint', `其中 ${nUp} 招能升到三重，每招三重有两条路`),
  );
  let mine = null;
  if (run) {
    const reach = groups.filter((g) => g.weapon === '' || g.weapon === run.weapon).flatMap((g) => g.ids);
    const got = reach.filter((id) => learned.has(id)).length;
    mine = h('div.codex-mine', { html: icon(WEAPON_GLYPH[run.weapon], 20) },
      h('span', `用${Content.nameOf(run.weapon)}学得到 ${reach.length} 种，已学会 ${got} 种`),
      h('div.bar.jade', h('i', { style: { width: `${(got / Math.max(1, reach.length)) * 100}%` } })),
    );
  }

  const sections = groups.map((g) => {
    const other = !!run && g.weapon !== '' && g.weapon !== run.weapon;
    const cards = g.ids.map((id) => {
      const d = describe(id);
      const has = learned.has(id);
      const lv = has ? levelOf(id) : 1;
      const ways = Content.isPassive(id) ? [] : Content.nextLevels(`${id}+2`);
      const cost = Content.isPassive(id) ? 0 : Content.technique(id).cost ?? 0;
      const origin = Content.isPassive(id) ? '自拟（GDD；原作没有被动）' : Content.technique(id).origin ?? '';
      const el = h('div.codex-card' + (has ? '.has' : '') + (other ? '.other' : ''),
        h('div.pic', { html: artFor(id, g.weapon || run?.weapon || Content.weaponIds()[0], 150, 86) }),
        h('div.nm', d.name),
        h('div.ln', d.desc),
        ways.length ? h('div.ways', ways.map((w) => h('span', Content.nameOf(w)))) : null,
        cost > 0 ? h('span.cost', { title: `气耗 ${cost}` }, Array.from({ length: cost }, () => h('i'))) : null,
        has ? h('span.stamp', lv > 1 ? `已学·${LEVEL_WORD[lv]}` : '已学会') : null,
        origin ? h('div.org' + (origin.startsWith('原作') ? '.orig' : ''), origin) : null,
      );
      app.tip.bind(el, () => [tipOf(id), ...upgradePath(id)].join('\n'));
      return el;
    });
    return h('div.codex-group' + (other ? '.other' : ''),
      h('div.codex-head', h('i', { html: icon(g.glyph, 20) }), h('b', g.title), h('span.faint', `${g.ids.length}`),
        other ? h('span.faint', '（这一局学不到）') : null),
      h('div.codex-cards', cards),
    );
  });

  return h('div.codex',
    tally,
    mine,
    sections,
    h('div.codex-how',
      h('span', { html: icon('clash', 17) }, '打赢了挑'),
      h('span', { html: icon('scroll', 17) }, '研习'),
      h('span', { html: icon('coin', 17) }, '商铺里买'),
      h('span.faint', '开局不带秘技；兵器秘技只学得到手里这把的，通用秘技都能学；秘技栏 3 个、心法栏 2 个，学多了要挑着带。同一招再学一次就升一重（研习也能升），第三重两条路选一条。'),
    ),
  );
}
