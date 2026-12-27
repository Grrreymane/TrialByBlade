// 心法：“一字诀”。同一个再拿一次就升一重，最多三重。分五门，同门凑够重数，门派再送一份。
// 每一重给 battle.js 认得的那些 mods（见 begin / cut / fell / finish）。text(第几重) 是牌面上那一句。
export const SCHOOLS = {
  feng: { name: '风', at: [3, 6], gift: [{ qi: 1 }, { qi: 1, opening: 2 }], text: ['每回合多 1 气', '再多 1 气，开场再多 2 气'] },
  huo: { name: '火', at: [3, 6], gift: [{ edge: 2 }, { edge: 4 }], text: ['每一下多 2 点', '每一下再多 4 点'] },
  shan: { name: '山', at: [3, 6], gift: [{ guard: 2 }, { wall: 1 }], text: ['每场开始多两层格挡', '每回合没有格挡就补一层'] },
  lei: { name: '雷', at: [3, 6], gift: [{ quake: 2 }, { quake: 5 }], text: ['余波伤害 +2', '余波伤害再 +5'] },
  yin: { name: '阴', at: [3, 6], gift: [{ calm: 1 }, { press: 1, poison: 2 }], text: ['每回合少一个人发怒', '定住的人挨打翻倍，毒再重 2 点'] },
};

const A = (char, name, school, tier, lv, text) => ({ char, name, school, tier, lv, text });
export const ARTS = {
  // 风：走得更远
  ta: A('踏', '踏雪无痕', 'feng', 2, [{ qi: 1 }, { qi: 2 }], (l) => `每回合多 ${l} 气`),
  jie: A('借', '借力而行', 'feng', 2, [{ borrow: 1 }, { borrow: 2 }], (l) => `一笔里每斩倒 ${4 - l} 个，多回 1 气`),
  shun: A('顺', '顺势', 'feng', 1, [{ glide: 1 }, { glide: 2 }, { glide: 3 }], (l) => `每笔头 ${l} 次直行不耗气`),
  ji: A('疾', '疾风式', 'feng', 1, [{ opening: 2 }, { opening: 4 }, { opening: 6 }], (l) => `每场第一笔多 ${l * 2} 气`),
  xuan: A('旋', '回旋步', 'feng', 2, [{ loop: 2 }, { loop: 4 }, { loop: 9 }], (l) => (l < 3 ? `每笔头 ${l * 2} 个拐弯斩倒的，大小都不花气` : '拐弯斩倒的，大小都不花气')),
  jue: A('绝', '千里不留行', 'feng', 3, [{ thousand: 1 }], () => '一笔斩倒 8 个，敌人吓得一回合不敢动'),
  // 火：打得更重
  lie: A('烈', '烈火刀意', 'huo', 1, [{ edge: 1 }, { edge: 2 }, { edge: 4 }], (l) => `每一下 +${[1, 2, 4][l - 1]}`),
  qi: A('起', '起手式', 'huo', 1, [{ first: 3 }, { first: 6 }, { first: 10 }], (l) => `每笔第一下 +${[3, 6, 10][l - 1]}`),
  zhi: A('直', '直捣黄龙', 'huo', 1, [{ straight: 2 }, { straight: 3 }, { straight: 5 }], (l) => `一路直行，每多一步 +${[2, 3, 5][l - 1]}`),
  die: A('叠', '三叠浪', 'huo', 2, [{ sting: 1 }, { sting: 2 }, { sting: 4 }], (l) => `每第三下，势再涨 ${[1, 2, 4][l - 1]}`),
  bei: A('背', '攻其不备', 'huo', 2, [{ back: 1 }, { back: 2 }], (l) => `从背后来，伤害 ×${l + 1}`),
  gu: A('孤', '孤注一掷', 'huo', 2, [{ last: 1 }, { last: 2 }, { last: 3 }], (l) => `体力剩 ${l} 点以下，伤害翻倍`),
  gun: A('滚', '滚雪', 'huo', 3, [{ snow: 1 }], () => '每打一下，势多涨 1'),
  // 山：站得更稳
  tie: A('铁', '铁布衫', 'shan', 1, [{ guard: 1 }, { guard: 2 }, { guard: 4 }], (l) => `每场开始 ${[1, 2, 4][l - 1]} 层格挡`),
  jingang: A('骨', '金刚体', 'shan', 1, [{ hp: 1 }, { hp: 2 }, { hp: 3 }], () => '体力上限 +1，回 1 点'),
  cang: A('藏', '藏锋', 'shan', 1, [{ store: 1 }, { store: 2 }, { store: 3 }], (l) => `收笔剩下的气，每点存 ${l + 1} 势`),
  ding: A('定', '不动如山', 'shan', 1, [{ still: 3 }, { still: 6 }, { still: 10 }], (l) => `原地守一回合，多存 ${[3, 6, 10][l - 1]} 势`),
  qiao: A('鞘', '归鞘', 'shan', 2, [{ scabbard: 1 }, { scabbard: 2 }, { scabbard: 3 }], (l) => `一笔斩倒 ${6 - l} 个，得一层格挡`),
  huan: A('还', '借力打力', 'shan', 2, [{ riposte: 1 }, { riposte: 3 }, { riposte: 6 }], (l) => `挡下来就还一下，${[1, 3, 6][l - 1] * 2} 点加剑锋`),
  yinxue: A('饮', '饮血', 'shan', 2, [{ drink: 1 }, { drink: 2 }, { drink: 3 }], (l) => `一笔斩倒 ${8 - l} 个回 1 体力，每场一次`),
  ying: A('影', '移形换影', 'shan', 3, [{ decoy: 1 }], () => '起点留个残影，够得着它的敌人先打它'),
  // 雷：一打一片
  jianqi: A('气', '剑气', 'lei', 1, [{ wave: 2 }, { wave: 5 }, { wave: 10 }], (l) => `斩倒时飞出一道剑气，${[2, 5, 10][l - 1]} 点`),
  shou: A('收', '收剑式', 'lei', 1, [{ sheath: 2 }, { sheath: 5 }, { sheath: 10 }], (l) => `停下时四周各挨 ${[2, 5, 10][l - 1]} 点`),
  zhen: A('震', '震山', 'lei', 1, [{ push: 1 }, { push: 1, bump: 2 }, { push: 1, bump: 5 }], (l) => `停下时推开四周，撞上东西 ${[1, 3, 6][l - 1]} 点起`),
  yujin: A('溅', '余劲', 'lei', 2, [{ spill: 1 }, { spill: 2 }], (l) => (l < 2 ? '多出来的伤害，一半溅给旁边一个' : '多出来的伤害，一半溅给旁边全部')),
  jinglei: A('雷', '惊雷', 'lei', 2, [{ thunder: 1 }, { thunder: 2 }, { thunder: 4 }], (l) => `每斩倒 5 个，雷劈体力最高的，${2 + [1, 2, 4][l - 1] * 3} 点`),
  bao: A('爆', '爆劲', 'lei', 2, [{ burst: 1 }, { burst: 2 }, { burst: 3 }], (l) => `每笔斩倒的第 ${5 - l} 个会炸开，${3 + l * 2} 点`),
  sui: A('随', '随影剑', 'lei', 3, [{ shadow: 1 }], () => '残影跟着再走一遍，左右两旁也挨一下，伤害减半'),
  wan: A('万', '万剑归宗', 'lei', 3, [{ myriad: 1 }], () => '收笔时势满 10，全场各挨三分之一'),
  // 阴：让他们动不了
  du: A('毒', '淬毒', 'yin', 1, [{ poison: 1 }, { poison: 2 }, { poison: 4 }], (l) => `打中没倒的，每回合掉 ${[1, 2, 4][l - 1]} 点`),
  xue: A('穴', '点穴', 'yin', 1, [{ numb: 1 }, { numb: 2 }, { numb: 4 }], (l) => `每笔头 ${[1, 2, 4][l - 1]} 下，没倒的定住一回合`),
  tou: A('偷', '妙手空空', 'yin', 1, [{ coin: 1 }, { coin: 2 }, { coin: 3 }], (l) => `一笔每斩倒 5 个，多摸 ${l * 2} 两银子`),
  xu: A('虚', '趁虚而入', 'yin', 2, [{ press: 1 }, { press: 2 }], (l) => `打定住的人，伤害 ×${l + 1}`),
  zhang: A('瘴', '瘴气', 'yin', 2, [{ miasma: 1, poison: 1 }, { miasma: 2, poison: 1 }], (l) => `中毒的倒下时，毒传给四周${l > 1 ? '，再重 1 点' : ''}`),
  she: A('摄', '摄魂', 'yin', 3, [{ calm: 1 }], () => '每回合少一个人发怒'),
};

/** 出师三式从这里挑：一学会，画线的想法就变了。 */
export const SIGN = ['jie', 'xuan', 'zhi', 'bei', 'gun', 'qiao', 'ying', 'jianqi', 'shou', 'zhen', 'bao', 'sui'];

/** 学会的心法（{id: 重数}）合起来的 mods，和每一门凑了几重。 */
export function compile(owned) {
  const mods = {};
  const put = (o) => {
    for (const k in o) mods[k] = (mods[k] ?? 0) + o[k];
  };
  const count = {};
  for (const id in owned) {
    const a = ARTS[id];
    if (!a || !owned[id]) continue;
    const { hp, ...rest } = a.lv[Math.min(owned[id], a.lv.length) - 1]; // hp 是体力上限，学到的时候就加上了，不进战斗
    put(rest);
    count[a.school] = (count[a.school] ?? 0) + owned[id];
  }
  for (const k in SCHOOLS) SCHOOLS[k].at.forEach((n, i) => { if ((count[k] ?? 0) >= n) put(SCHOOLS[k].gift[i]); });
  return { mods, count };
}
