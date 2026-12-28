// 心法：“一字诀”，一得一失。得什么写在每一张上，失什么看它是哪一门：同一门的，每学一重付一样的代价。
// 同门凑够三重是小成，送一样跟代价连着的好处；凑够五重是大成，代价全免。同一个再拿一次就升一重，最多三重。
// 每一重给 battle.js 认得的那些 mods（见 power / edgeOn / cut / tremble / finish）。text(第几重) 是牌面上“得”的那一句。
export const FLIP = 3, FREE = 5; // 凑几重小成、凑几重大成

const pct = (x) => `${Math.round(x * 100)}%`;
/** price 每一重的代价（hp 是体力上限），cost(几重) 牌面上“失”的那一句；flip 凑三送的，turn 那一句。 */
export const SCHOOLS = {
  huo: { name: '火', word: '伤身', price: { hp: -1 }, cost: (n) => `体力上限 −${n}`, flip: { scar: 0.2 }, turn: '体力每空一格，功力 +20%' },
  feng: { name: '风', word: '底子薄', price: { pow: -0.12 }, cost: (n) => `功力 −${pct(0.12 * n)}`, flip: { stride: 0.5 }, turn: '踩空地也长功力，一步长半个起手' },
  shan: { name: '山', word: '吸得少', price: { soak: -0.06 }, cost: (n) => `吸功 −${pct(0.06 * n)}`, flip: { fort: 0.5 }, turn: '每有一层格挡，功力 +50%' },
  lei: { name: '雷', word: '招人恨', price: { mad: 1 }, cost: (n) => `每回合多 ${n} 人发怒`, flip: { mob: 0.15 }, turn: '每有一个发怒的，功力 +15%' },
  yin: { name: '阴', word: '拖绝学', price: { slow: 3 }, cost: (n) => `绝学多斩 ${3 * n} 个才满`, flip: { brim: 0.5 }, turn: '绝学满着的时候，吸功 +50%' },
};

const A = (char, name, school, tier, lv, text) => ({ char, name, school, tier, lv, text });
const at = (list) => (l) => list[l - 1];
export const ARTS = {
  // 火：打得更重
  lie: A('烈', '烈火刀意', 'huo', 1, [{ pow: 0.3 }, { pow: 0.6 }, { pow: 1.2 }], at(['功力 +30%', '功力 +60%', '功力 +120%'])),
  qi: A('破', '力破千钧', 'huo', 1, [{ first: 1 }, { first: 2 }, { first: 3 }], (l) => `头一刀，功力按 ×${l + 1} 算`),
  zhi: A('直', '直捣黄龙', 'huo', 1, [{ straight: 0.1 }, { straight: 0.15 }, { straight: 0.25 }], at(['直着走，每步功力 +10%', '直着走，每步功力 +15%', '直着走，每步功力 +25%'])),
  die: A('叠', '三叠浪', 'huo', 2, [{ third: 1 }, { third: 2 }, { third: 3 }], (l) => `每斩第三个，吸功 ×${l + 1}`),
  bei: A('背', '攻其不备', 'huo', 2, [{ back: 1 }, { back: 2 }], (l) => `从背后斩，功力按 ×${l + 1} 算`),
  gu: A('孤', '孤注一掷', 'huo', 2, [{ last: 2 }, { last: 3 }, { last: 4 }], (l) => `体力剩 ${l + 1} 点以下，功力 ×2`),
  gun: A('滚', '滚雪', 'huo', 3, [{ soak: 0.4 }], () => '吸功 +40%'),
  // 风：走得更远
  ta: A('踏', '踏雪无痕', 'feng', 2, [{ qi: 1 }, { qi: 2 }], (l) => `每一笔多 ${l} 点气`),
  jie: A('借', '借力而行', 'feng', 2, [{ borrow: 1 }, { borrow: 2 }], (l) => `每斩 ${5 - l} 个，回 1 点气`),
  shun: A('顺', '顺势', 'feng', 1, [{ glide: 2 }, { glide: 4 }, { glide: 99 }], at(['直着走，头两步空地不花气', '直着走，头四步空地不花气', '直着走，空地都不花气'])),
  ji: A('疾', '疾风式', 'feng', 1, [{ opening: 1 }, { opening: 2 }, { opening: 4 }], (l) => `每场头一笔，功力 ×${[2, 3, 5][l - 1]}`),
  xuan: A('旋', '回旋步', 'feng', 2, [{ loop: 0.3 }, { loop: 0.6 }, { loop: 1 }], at(['拐弯斩倒的，吸功 +30%', '拐弯斩倒的，吸功 +60%', '拐弯斩倒的，吸功 +100%'])),
  mian: A('绵', '气息绵长', 'feng', 1, [{ spare: 0.25 }, { spare: 0.4 }, { spare: 0.6 }], (l) => `每剩一点气没用，下一笔功力 +${[25, 40, 60][l - 1]}%`),
  jue: A('绝', '千里不留行', 'feng', 3, [{ thousand: 1 }], () => '一笔斩 8 个，全场吓得一回合不敢动'),
  // 山：站得更稳
  tie: A('铁', '铁布衫', 'shan', 1, [{ guard: 2 }, { guard: 4 }, { guard: 6 }], (l) => `每场开始，${l * 2} 层格挡`),
  jingang: A('骨', '金刚体', 'shan', 1, [{ hp: 2 }, { hp: 4 }, { hp: 6 }], () => '体力上限 +2'),
  ding: A('定', '不动如山', 'shan', 1, [{ still: 0.4 }, { still: 0.7 }, { still: 1.1 }], (l) => `上一回合没掉体力，功力 +${[40, 70, 110][l - 1]}%`),
  qiao: A('鞘', '归鞘', 'shan', 2, [{ scabbard: 1 }, { scabbard: 2 }, { scabbard: 3 }], (l) => `一笔斩 ${8 - l} 个，得一层格挡`),
  huan: A('还', '借力打力', 'shan', 2, [{ riposte: 3 }, { riposte: 6 }, { riposte: 12 }], (l) => `挡下一击就还手，功力按 ×${[3, 6, 12][l - 1]} 算`),
  yinxue: A('饮', '饮血', 'shan', 2, [{ drink: 1 }, { drink: 2 }, { drink: 3 }], (l) => `一笔斩 ${10 - l} 个，回 1 点体力，每场两次`),
  ying: A('影', '移形换影', 'shan', 3, [{ decoy: 1 }], () => '起点留个残影，够得着它的先打它'),
  // 雷：一打一片
  jilei: A('急', '急雷', 'lei', 2, [{ quick: 1 }, { quick: 2 }], (l) => `每斩 ${5 - l} 个就震一圈`),
  jianqi: A('气', '剑气', 'lei', 1, [{ wave: 0.5 }, { wave: 0.8 }, { wave: 1.2 }], at(['斩倒时飞出剑气，5 成功力', '斩倒时飞出剑气，8 成功力', '斩倒时飞出剑气，12 成功力'])),
  shou: A('收', '收剑式', 'lei', 1, [{ sheath: 0.5 }, { sheath: 0.8 }, { sheath: 1.2 }], at(['停下时，四周各挨 5 成功力', '停下时，四周各挨 8 成功力', '停下时，四周各挨 12 成功力'])),
  zhen: A('震', '震山', 'lei', 1, [{ push: 1 }], () => '停下时，四周的人推开一格'),
  xiao: A('霄', '雷动九霄', 'lei', 2, [{ reach: 1 }, { reach: 2 }], (l) => (l < 2 ? '每一震，圈都大一圈' : '每一震，圈都大两圈')),
  jinglei: A('雷', '惊雷', 'lei', 2, [{ thunder: 1 }, { thunder: 1.5 }, { thunder: 2.5 }], (l) => `每震一次，雷劈功力最高的，按 ×${[1, 1.5, 2.5][l - 1]} 算`),
  sui: A('随', '随影剑', 'lei', 3, [{ shadow: 0.5 }], () => '残影再走一遍，左右两旁各挨一半功力'),
  wan: A('万', '万剑归宗', 'lei', 3, [{ myriad: 0.15 }], () => '收笔时，全场各挨一成半功力'),
  // 阴：让他们动不了
  du: A('毒', '淬毒', 'yin', 1, [{ poison: 0.2 }, { poison: 0.4 }, { poison: 0.8 }], (l) => `斩不倒的中毒，每回合掉 ${[2, 4, 8][l - 1]} 成功力`),
  xue: A('穴', '点穴', 'yin', 1, [{ numb: 1 }, { numb: 2 }, { numb: 99 }], at(['每一笔，头一个斩不倒的定住两回合', '每一笔，头两个斩不倒的定住两回合', '斩不倒的，都定住两回合'])),
  tou: A('偷', '妙手空空', 'yin', 1, [{ coin: 1 }, { coin: 2 }, { coin: 3 }], (l) => `一笔每斩 5 个，摸 ${l * 2} 两银子`),
  xu: A('虚', '趁虚而入', 'yin', 2, [{ press: 1 }, { press: 2 }], (l) => `斩定住的、中毒的，功力按 ×${l + 1} 算`),
  zhang: A('瘴', '瘴气', 'yin', 2, [{ miasma: 0.5, poison: 0.1 }, { miasma: 1, poison: 0.2 }], (l) => `中毒的倒下，毒传给四周${l > 1 ? '' : '，减半'}`),
  hua: A('化', '化功大法', 'yin', 2, [{ drain: 0.35 }, { drain: 0.6 }, { drain: 1 }], (l) => `每劈一个斩不倒的，下一笔功力 +${[35, 60, 100][l - 1]}%`),
  she: A('摄', '摄魂', 'yin', 3, [{ mad: -3 }], () => '每回合少三个人发怒'),
};

/**
 * 相配的：一个给另一个铺路，放在一起比各自加起来强。牌面上摆出身上已有的那几个，点开印能看全。
 * 例：先下毒、点穴，“趁虚而入”才有得乘；气省得下来，“气息绵长”才有得攒；不挨打，“不动如山”才一直在。
 */
const MATES = [
  ['qi', 'ji'], ['zhi', 'shun'], ['die', 'gun'], ['die', 'xuan'], ['gun', 'xuan'], ['bei', 'xue'], ['gu', 'tie'],
  ['lie', 'shou'], ['lie', 'sui'], ['lie', 'wan'],
  ['mian', 'ta'], ['mian', 'jie'], ['mian', 'shun'], ['jie', 'jue'], ['jie', 'yinxue'], ['jie', 'qiao'], ['jie', 'tou'],
  ['ding', 'tie'], ['ding', 'qiao'], ['ding', 'ying'], ['ding', 'she'], ['ding', 'zhen'], ['huan', 'tie'], ['huan', 'qiao'], ['yinxue', 'jingang'],
  ['jilei', 'xiao'], ['jilei', 'jinglei'], ['jilei', 'jianqi'], ['xiao', 'jinglei'],
  ['du', 'xu'], ['du', 'zhang'], ['du', 'hua'], ['xue', 'xu'], ['xue', 'hua'],
];
export const matesOf = (id) => MATES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));

/** 出师三式从这里挑：一学会，画线的想法就变了。 */
export const SIGN = ['jie', 'xuan', 'shun', 'zhi', 'die', 'bei', 'gun', 'qiao', 'ding', 'ying', 'jianqi', 'shou', 'jilei', 'xiao', 'xue', 'hua', 'du'];

/**
 * 学会的心法（{id: 重数}）合起来的：mods 进战斗的，count 每一门凑了几重，
 * hp 体力上限一共加减多少，lost 其中被“伤身”扣掉的（火门凑三要数它）。
 */
export function compile(owned) {
  const mods = {}, count = {};
  let hp = 0, lost = 0;
  const put = (o, k = 1) => { for (const x in o) if (x === 'hp') hp += o[x] * k; else mods[x] = (mods[x] ?? 0) + o[x] * k; };
  for (const id in owned) {
    const a = ARTS[id];
    if (!a || !owned[id]) continue;
    put(a.lv[Math.min(owned[id], a.lv.length) - 1]);
    count[a.school] = (count[a.school] ?? 0) + owned[id];
  }
  for (const k in count) {
    const S = SCHOOLS[k], n = count[k];
    if (n >= FLIP) put(S.flip);
    if (n < FREE) { put(S.price, n); lost += -(S.price.hp ?? 0) * n; }
  }
  for (const k of ['pow', 'soak']) if (mods[k]) mods[k] = Math.round(mods[k] * 100) / 100;
  return { mods, count, hp, lost };
}
/** 再学一重 id，这一门会怎样：'flip' 正好凑三，'free' 正好凑五（代价全免），'open' 早免了，'' 照付。 */
export function turnOf(owned, id) {
  const { count } = compile(owned);
  const n = (count[ARTS[id].school] ?? 0) + 1;
  return n > FREE ? 'open' : n === FREE ? 'free' : n === FLIP ? 'flip' : '';
}
