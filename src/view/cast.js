// 谁长什么样：哪副身子（cast/ 里捏好的，tools/sculpt 做的）、多大，要换的颜色、兵器、架势。
import { Figure } from './figure.js';

export const LOOKS = {
  // 三个主角：白虎、灰狼、赤狐
  tiger: { body: 'tiger', scale: 1.28 },
  wolf: { body: 'wolf', scale: 1.24 },
  fox: { body: 'fox', scale: 1.3 },

  // 刀客 猴（三种毛色衣色）、枪手 斗笠黄犬、弓手 兔、盾卫 龟、火药郎 鼠、力士 熊、刺客 黑猫、郎中 羊、铁甲 牛
  lou: { body: 'lou', scale: 1.13 },
  lou1: { body: 'lou', scale: 1.13, pal: { cloth: 'a5804c', cloth2: '927040', sash: '4f5a5e', sash2: '434d52', band: '486a74', band2: '3e5c66', fur: '5f4634', fur2: '503a2b' } },
  lou2: { body: 'lou', scale: 1.13, pal: { cloth: '737a8c', cloth2: '656b7c', sash: '8a6a3a', sash2: '7a5c32', band: 'c79a4a', band2: 'b0873e', fur: '94694a', fur2: '7f583d' } },
  qiang: { body: 'qiang', scale: 1.1 },
  gong: { body: 'gong', scale: 1.14 },
  dun: { body: 'dun', scale: 1.16 },
  huo: { body: 'huo', scale: 1.16 },
  chui: { body: 'chui', scale: 1.14 },
  ci: { body: 'ci', scale: 1.12 },
  yi: { body: 'yi', scale: 1.1 },
  jia: { body: 'jia', scale: 1.12 },
  // 飞贼 黄鼠狼、鼓手 獾
  zei: { body: 'zei', scale: 1.14 },
  gu: { body: 'gu', scale: 1.16 },
  // 对头：屠三刀 野猪、夜无声 黑豹、铁山 犀牛
  tu: { body: 'tu', scale: 1.2 },
  ye: { body: 'ye', scale: 1.2 },
  shan: { body: 'shan', scale: 1.22 },
  // 掌门：周定岳 狮、陆听弦 鹿、柳疏风 鹤
  zhou: { body: 'zhou', scale: 1.28 },
  lu: { body: 'lu', scale: 1.26 },
  liu: { body: 'liu', scale: 1.24 },

  // 路上遇见的人：掌柜、庙祝、老乞丐、庄家
  shopman: { body: 'shopman', scale: 1.16 },
  monk: { body: 'yi', scale: 1.1, pal: { cloth: 'b98a4c', cloth2: 'a4783f', trim: '7c3a2e', sash: '6b4a36', sash2: '5a3d2c', fur: 'd8cfc2', horn: '8a7a68', horn2: '6c5e50' } },
  beggar: { body: 'lou', scale: 1.08, style: 'bow', arms: 'staff', pal: { cloth: '8a7d66', cloth2: '776b56', trim: '6d5f4a', sash: '5d5244', sash2: '4f463a', fur: '9a938a', fur2: '857e76', face: 'd8b49a', face2: 'c49f86', band: '7a6a52', band2: '695b46', pants: '62584a', pants2: '534a3e', gourd: 'c9913f', cord: 'c8b48c', red: 'a8402f', wood: '6e5138', grip: '5a4636' } },
  dealer: { body: 'ci', scale: 1.12, arms: 'none', pal: { cloth: '8f3440', cloth2: '7a2c36', trim: 'd0a552', sash: 'c79a45', sash2: 'ae863a', scarf: 'c79a45', scarf2: 'ae863a', fur: 'd8b48c', fur2: '8a5a3c', ear: 'd99c8c', iris: '6fae6a', pants: '3d3438', pants2: '332b2f', wrap: '6b4a44', wrap2: '5c3f3a', leather: '4a3a38' } },
};
export const make = (look) => new Figure(typeof look === 'string' ? LOOKS[look] : look);
