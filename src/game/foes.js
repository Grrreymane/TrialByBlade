// 敌人的数据。体力写在头上，个体各不相同（plan.hp 里按权重抽，big 是再乘几倍）。
// threat：它发怒以后，你停在哪些格子会挨打——
//   ring 四周一圈；star2 六个方向各两格；shot 六条直线两格以外（会被别人挡住）；front 正面三格。
// calm 从不发怒；keep 喜欢离你远；shield 正面砍不进去；armor 每一下少受几点；wind 先举锤、下一回合砸四周；
// lob 隔一回合扔一颗；boom 倒下时炸；blink 一闪就到你身边；ward 给同伴套护体；thing 是摆着的东西、不算人。
export const FOES = {
  cao: { name: '草人', atk: 0, threat: '', calm: true, still: true },
  tan: { name: '酒坛', atk: 0, threat: '', calm: true, still: true, boom: 2, thing: true },
  lou: { name: '刀客', atk: 1, threat: 'ring' },
  qiang: { name: '枪手', atk: 1, threat: 'star2' },
  gong: { name: '弓手', atk: 1, threat: 'shot', keep: true },
  dun: { name: '盾卫', atk: 1, threat: 'front', shield: true },
  huo: { name: '火药郎', atk: 1, threat: '', boom: 2, lob: true, keep: true },
  chui: { name: '力士', atk: 2, threat: '', wind: true, big: 2 },
  ci: { name: '刺客', atk: 1, threat: 'ring', blink: true },
  yi: { name: '郎中', atk: 0, threat: '', ward: true, keep: true, calm: true },
  jia: { name: '铁甲', atk: 1, threat: 'ring', armor: 2 },
  // 头目：强敌战里要斩的那一个
  tou: { name: '头目', atk: 2, threat: 'ring', chief: true },
  // 三位掌门
  zhou: { name: '周定岳', atk: 2, threat: '', chief: true, boss: 'lines' },
  lu: { name: '陆听弦', atk: 1, threat: '', chief: true, boss: 'rain', keep: true },
  liu: { name: '柳疏风', atk: 2, threat: '', chief: true, boss: 'dash' },
};
