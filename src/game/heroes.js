// 三个主角：都是画一笔，画法不同。每人两式绝学，头一式生来就会，第二式在江湖谱上换来（出发前挑一式带着）。
export const HEROES = {
  tiger: {
    name: '白虎', weapon: '剑', line: '穿身而过，一路斩过去', qi: 3, hp: 7,
    ults: [
      { name: '十步杀一人', text: (lv) => `这一笔多 ${4 + lv} 气` },
      { name: '剑气纵横', text: (lv) => `这一笔每斩 2 个就震一圈，多 ${lv} 气` },
    ],
  },
  wolf: {
    name: '灰狼', weapon: '枪', line: '一枪扎两格，扎不倒就顶开', qi: 3, hp: 9,
    ults: [
      { name: '横扫千军', text: (lv) => `这一笔每一枪连两旁一起扫，多 ${1 + lv} 气` },
      { name: '枪出如龙', text: (lv) => `这一笔一枪扎穿四格，多 ${1 + lv} 气` },
    ],
  },
  fox: {
    name: '赤狐', weapon: '弓', line: '先挪两步，再画箭的路', qi: 5, hp: 8,
    ults: [
      { name: '万箭齐发', text: (lv) => `箭收尾时分成 ${4 + lv} 支，多 ${1 + lv} 气` },
      { name: '追魂箭', text: (lv) => `这一箭急弯也拐得过去，多 ${2 + lv} 气` },
    ],
  },
};
export const ultOf = (hero, skill = 0) => HEROES[hero].ults[skill] ?? HEROES[hero].ults[0];
