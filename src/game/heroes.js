// 三个主角：都是画一笔，画法不同。
export const HEROES = {
  tiger: { name: '白虎', weapon: '剑', line: '穿身而过，一刀比一刀重', qi: 3, hp: 5, ult: '十步杀一人', ultText: (lv) => `这一笔多 ${4 + lv} 气` },
  wolf: { name: '灰狼', weapon: '枪', line: '直线冲锋，一枪扎两个，扎不倒就顶开', qi: 3, hp: 5, ult: '横扫千军', ultText: (lv) => `这一笔每一枪连两旁一起扫，多 ${1 + lv} 气` },
  fox: { name: '赤狐', weapon: '弓', line: '先挪两步，再画箭的路', qi: 4, hp: 4, ult: '万箭齐发', ultText: (lv) => `箭收尾时分成 ${4 + lv} 支，多 ${1 + lv} 气` },
};
