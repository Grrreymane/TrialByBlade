// 敌人的数据。功力写在头上，个体各不相同（四档，见 plans.js 的 LADDER；tier 是这种人只在哪几档里出）。
// threat：它发怒以后，你停在哪些格子会挨打——
//   ring 四周一圈；star2 六个方向各两格；shot 六条直线两格以外（会被别人挡住）；front 正面三格；hunt 你在哪都到得了。
// calm 从不发怒；keep 喜欢离你远；shield 从正面斩，你的功力只算一半；firm 不吃余波（震、雷、炸都不管用），只能亲手斩；
// wind 先举锤、下一回合砸四周；lob 隔一回合扔一颗；boom 倒下时炸；ward 给同伴套护体；thing 是摆着的东西、不算人。
// guest 场面里专门来的人（不占场上的名额）：drum 鼓手，在一天就多几个人发怒；flee 飞贼，躲着你，过几回合就溜。
// chief 头目：有破绽，不会被顶开，两招虚实（boss 是哪一套，见 battle.js 的 bossAct）。
export const FOES = {
  cao: { name: '草人', atk: 0, threat: '', calm: true, still: true },
  tan: { name: '火药坛', atk: 0, threat: '', calm: true, still: true, boom: true, thing: true },
  lou: { name: '刀客', atk: 1, threat: 'ring' },
  qiang: { name: '枪手', atk: 1, threat: 'star2' },
  gong: { name: '弓手', atk: 1, threat: 'shot', keep: true, tier: [0, 2] },
  dun: { name: '盾卫', atk: 1, threat: 'front', shield: true, tier: [0, 1] },
  huo: { name: '火药郎', atk: 1, threat: '', boom: true, lob: true, keep: true, tier: [0, 1] },
  chui: { name: '力士', atk: 2, threat: '', wind: true, tier: [2, 3] },
  ci: { name: '刺客', atk: 1, threat: 'hunt', hunt: true, tier: [0, 1] },
  yi: { name: '郎中', atk: 0, threat: '', ward: true, keep: true, calm: true, tier: [0, 1] },
  jia: { name: '铁甲', atk: 1, threat: 'ring', firm: true, tier: [1, 2] },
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
