// 敌人的数据。体力写在头上，个体各不相同（plan.hp 里按权重抽，big 是再乘几倍）。
// threat：它发怒以后，你停在哪些格子会挨打——
//   ring 四周一圈；star2 六个方向各两格；shot 六条直线两格以外（会被别人挡住）；front 正面三格；hunt 你在哪都到得了。
// bar 枪横在身前两格，从枪尖前面穿过去也要挨一下；calm 从不发怒；keep 喜欢离你远；shield 正面砍不进去；armor 每一下少受几点；
// wind 先举锤、下一回合砸四周；lob 隔一回合扔一颗；boom 倒下时炸；ward 给同伴套护体；thing 是摆着的东西、不算人。
// guest 场面里专门来的人（不占场上的名额）：drum 鼓手，在一天就多几个人发怒；flee 飞贼，躲着你，过几回合就溜。
// chief 头目：有破绽，不会被顶开，两招虚实（boss 是哪一套，见 battle.js 的 bossAct）。
export const FOES = {
  cao: { name: '草人', atk: 0, threat: '', calm: true, still: true },
  tan: { name: '酒坛', atk: 0, threat: '', calm: true, still: true, boom: 3, thing: true },
  lou: { name: '刀客', atk: 1, threat: 'ring' },
  qiang: { name: '枪手', atk: 1, threat: 'star2', bar: true },
  gong: { name: '弓手', atk: 1, threat: 'shot', keep: true },
  dun: { name: '盾卫', atk: 1, threat: 'front', shield: true },
  huo: { name: '火药郎', atk: 1, threat: '', boom: 3, lob: true, keep: true },
  chui: { name: '力士', atk: 2, threat: '', wind: true, big: 2 },
  ci: { name: '刺客', atk: 1, threat: 'hunt', hunt: true },
  yi: { name: '郎中', atk: 0, threat: '', ward: true, keep: true, calm: true },
  jia: { name: '铁甲', atk: 1, threat: 'ring', armor: 2 },
  // 场面里专门来的
  gu: { name: '鼓手', atk: 0, threat: '', calm: true, still: true, drum: true, guest: true },
  zei: { name: '飞贼', atk: 0, threat: '', calm: true, flee: true, guest: true },
  // 每一章的对头：打不过就走，下回再来
  tu: { name: '屠三刀', atk: 2, threat: '', chief: true, boss: 'chop' },
  ye: { name: '夜无声', atk: 1, threat: '', chief: true, boss: 'knife' },
  shan: { name: '铁山', atk: 2, threat: '', chief: true, boss: 'ram' },
  // 三位掌门
  zhou: { name: '周定岳', atk: 2, threat: '', chief: true, boss: 'lines' },
  lu: { name: '陆听弦', atk: 1, threat: '', chief: true, boss: 'rain', keep: true },
  liu: { name: '柳疏风', atk: 2, threat: '', chief: true, boss: 'dash' },
};
