// 谁长什么样：哪副身子（cast/ 里捏好的，tools/sculpt 做的）、多大，要换的颜色、兵器、架势。
import { Figure } from './figure.js';

export const LOOKS = {
  // 三个主角：白虎、灰狼、赤狐
  tiger: { body: 'tiger', scale: 1.28 },
  wolf: { body: 'wolf', scale: 1.24 },
  fox: { body: 'fox', scale: 1.3 },

  // 刀客 猴（三种毛色衣色）、枪手 斗笠黄犬、弓手 兔、盾卫 龟、火药郎 鼠、力士 熊、刺客 黑猫、郎中 羊、铁甲 牛
  lou: { body: 'lou', scale: 1.13 },
  lou1: { body: 'lou', scale: 1.13, pal: { cloth: '887253', cloth2: '796548', sash: '4b5254', sash2: '404649', band: '495e64', band2: '3f5258', fur: '584537', fur2: '4a392d' } },
  lou2: { body: 'lou', scale: 1.13, pal: { cloth: '676b75', cloth2: '61646e', sash: '735f41', sash2: '665339', band: 'ab8a51', band2: '91774a', fur: '88674f', fur2: '755742' } },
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
  monk: { body: 'yi', scale: 1.1, pal: { cloth: '8d724e', cloth2: '876c4a', trim: '693f37', sash: '5b4639', sash2: '4c3a2f', fur: 'd0c3b5', horn: '7d7267', horn2: '61584f' } },
  beggar: { body: 'lou', scale: 1.08, style: 'bow', arms: 'staff', pal: { cloth: '797163', cloth2: '686154', trim: '61584b', sash: '524b42', sash2: '464038', fur: '948e87', fur2: '807a74', face: 'ceac94', face2: 'ba9a84', band: '6a6051', band2: '5b5346', pants: '544d44', pants2: '474139', gourd: 'a8824b', cord: 'baa887', red: '89483d', wood: '624d3a', grip: '514236' } },
  dealer: { body: 'ci', scale: 1.12, arms: 'none', pal: { cloth: '753e45', cloth2: '64353b', trim: 'b7975a', sash: 'a8894e', sash2: '8f7646', scarf: '957a47', scarf2: '8e7648', fur: 'cdac89', fur2: '7e5942', ear: 'ce9789', iris: '6fae6a', pants: '3b3538', pants2: '3c3538', wrap: '5f4a46', wrap2: '513f3c', leather: '443836' } },
};
export const make = (look) => new Figure(typeof look === 'string' ? LOOKS[look] : look);
