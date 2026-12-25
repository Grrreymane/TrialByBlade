// 架势和招式动作。
//
// 一个架势写的是“手在哪、脚在哪、兵器指哪、身子怎么倾”（身架坐标：前 +X、上 +Y、右 +Z，单位米、度）：
//   spin  整个人绕竖轴转（旋身的招式用）      rise 腾空高度      fall 整个人向后仰倒的角度
//   hips  胯相对站直时的偏移 [前, 上, 右]     lean 身子前倾      turn 身子左转（正）/右转（负）   roll 侧倾
//   twist 腰以上再拧多少                      bend 弯腰          head [左右转, 低头]
//   rh/lh 右手、左手的位置                    wdir 兵器指向      wroll 兵器绕自身转
//   grip  枪：前手离后手多远（沿枪杆）        draw 弓：拉开几成  nock 弓：弦上有没有箭
//   rf/lf 右脚、左脚的位置 [前, 抬高, 右]     rfYaw/lfYaw 脚尖朝向
//
// 招式是一串关键架势：t 是相对“打中那一刻”的秒数（负的是起手，正的是收势），
// 没写到的项沿用本门兵器的站架。ease: 'out' 先快后慢，'in' 先慢后快，'io' 两头慢，'snap' 一下到位。

// 身架尺寸（米）
export const RIG = {
  hip: 0.9, hipHalf: 0.1, thigh: 0.42, shin: 0.42, ankle: 0.07,
  waist: 0.96, shoulderY: 0.4, shoulderHalf: 0.205, upper: 0.27, fore: 0.27,
  neck: 0.47,
};

export const BASE = {
  spin: 0, rise: 0, fall: 0,
  hips: [0, 0, 0], lean: 0, turn: 0, roll: 0, twist: 0, bend: 0, head: [0, 0],
  rh: [0.1, 0.9, 0.3], lh: [0.1, 0.9, -0.3], wdir: [1, 0, 0], wroll: 0, grip: 0.5, draw: 0, nock: false,
  rf: [0, 0, 0.12], lf: [0, 0, -0.12], rfYaw: 0, lfYaw: 0,
};

/** 三种兵器的站架。 */
export const STANCE = {
  // 剑：右脚在前，身子侧过来，剑尖斜指前方，左手捏剑指收在身后
  sword: {
    hips: [0, -0.08, 0], turn: 26, lean: 4, head: [-22, 2],
    rf: [0.21, 0, 0.1], lf: [-0.2, 0, -0.15], rfYaw: 4, lfYaw: 52,
    rh: [0.36, 1.0, 0.2], wdir: [0.86, 0.48, -0.16],
    lh: [-0.12, 1.02, -0.34],
  },
  // 枪：左脚在前，后手贴在右胯，枪尖平指前方
  spear: {
    hips: [0, -0.13, 0], turn: -34, lean: 5, head: [30, 2],
    lf: [0.26, 0, -0.1], rf: [-0.24, 0, 0.16], lfYaw: -6, rfYaw: -55,
    rh: [-0.08, 0.93, 0.24], wdir: [1, 0.1, -0.2], grip: 0.44,
  },
  // 弓：左肩对着前方，弓垂在身前，右手虚搭
  bow: {
    hips: [0, -0.05, 0], turn: -52, lean: 2, head: [46, 0],
    lf: [0.2, 0, -0.05], rf: [-0.2, 0, 0.12], lfYaw: -14, rfYaw: -62,
    lh: [0.4, 0.98, -0.02], wdir: [0.93, -0.3, 0.08], wroll: -14,
    rh: [0.02, 0.96, 0.2],
  },
};

/** 奔跑时手和兵器的样子（脚和身子的起伏由步态另算）。 */
export const RUN = {
  sword: { hips: [0, -0.12, 0], lean: 24, turn: 10, head: [-8, -14], rh: [-0.22, 0.86, 0.3], wdir: [-0.82, -0.22, 0.3], lh: [0.2, 0.98, -0.26] },
  spear: { hips: [0, -0.14, 0], lean: 22, turn: -18, head: [16, -14], rh: [-0.2, 0.86, 0.27], wdir: [1, -0.04, -0.1], grip: 0.5 },
  bow: { hips: [0, -0.12, 0], lean: 22, turn: -12, head: [10, -14], lh: [0.2, 0.96, -0.28], wdir: [0.75, -0.25, -0.5], wroll: -40, rh: [-0.22, 0.9, 0.28] },
};

/** 防御：兵器横在身前，身子压低。 */
export const GUARD = {
  sword: {
    hips: [-0.06, -0.16, 0], turn: 18, lean: 2, head: [-16, 6],
    rf: [0.2, 0, 0.12], lf: [-0.26, 0, -0.16], lfYaw: 55,
    rh: [0.3, 1.02, 0.1], wdir: [0.1, 0.96, -0.3], wroll: 80,
    lh: [0.3, 1.22, -0.1],
  },
  spear: {
    hips: [-0.06, -0.2, 0], turn: -20, lean: 3, head: [18, 6],
    lf: [0.28, 0, -0.12], rf: [-0.28, 0, 0.16], rfYaw: -55,
    rh: [0.22, 0.86, 0.3], wdir: [0.1, 0.9, -0.45], grip: 0.5,
  },
  bow: {
    hips: [-0.08, -0.2, 0], turn: -40, lean: 6, head: [36, 8],
    lf: [0.2, 0, -0.06], rf: [-0.26, 0, 0.14], rfYaw: -62,
    lh: [0.36, 1.1, -0.02], wdir: [0.7, 0.1, 0.1], wroll: 62,
    rh: [0.14, 1.0, 0.18],
  },
};

/** 认输：单膝点地，兵器拄在身前。 */
const KNEEL = {
  sword: {
    hips: [-0.18, -0.44, 0], lean: 12, turn: 8, bend: 14, head: [-6, 26],
    rf: [0.1, 0, 0.14], lf: [-0.56, 0.03, -0.12], lfYaw: 10,
    rh: [0.34, 0.66, 0.22], wdir: [0.16, -0.98, 0.04],
    lh: [0.06, 0.6, -0.18],
  },
  spear: {
    hips: [-0.18, -0.44, 0], lean: 10, turn: -8, bend: 12, head: [6, 26],
    lf: [0.1, 0, -0.14], rf: [-0.56, 0.03, 0.12], rfYaw: -10,
    rh: [0.3, 0.52, 0.2], wdir: [0.1, 0.99, -0.06], grip: 0.36,
  },
  bow: {
    hips: [-0.18, -0.44, 0], lean: 12, turn: -10, bend: 14, head: [8, 26],
    lf: [0.1, 0, -0.14], rf: [-0.56, 0.03, 0.12], rfYaw: -10,
    lh: [0.3, 0.42, -0.16], wdir: [0.3, 0.05, -0.95], wroll: 80,
    rh: [0.1, 0.56, 0.2],
  },
};

/** 没发怒的人：松松地站着，兵器垂下来。 */
export const RELAX = {
  sword: { turn: 8, head: [-6, 2], rf: [0.07, 0, 0.13], lf: [-0.06, 0, -0.13], rfYaw: -10, lfYaw: 16, rh: [0.1, 0.8, 0.36], wdir: [0.62, -0.72, 0.2], lh: [0.02, 0.82, -0.36] },
  spear: { turn: -12, head: [10, 2], lf: [0.09, 0, -0.12], rf: [-0.07, 0, 0.14], lfYaw: 6, rfYaw: -20, rh: [0.2, 0.92, 0.24], wdir: [0.06, 0.99, -0.06], grip: 0.36 },
  bow: { turn: -16, head: [14, 2], lf: [0.08, 0, -0.1], rf: [-0.06, 0, 0.13], rfYaw: -18, lh: [0.16, 0.84, -0.26], wdir: [0.72, -0.6, -0.1], wroll: -14, rh: [0.08, 0.84, 0.3] },
};

/** 收招的样子：斩完一路，背对着他们停住。 */
export const FINISH = {
  sword: { hips: [0.06, -0.34, 0], lean: 14, turn: 34, twist: -14, bend: 6, head: [-26, 12], rf: [0.46, 0, 0.12], lf: [-0.46, 0, -0.16], lfYaw: 40, rh: [0.18, 0.86, 0.72], wdir: [-0.35, -0.12, 0.93], lh: [0.36, 0.86, -0.2] },
  spear: { hips: [0.1, -0.32, 0], lean: 12, turn: -30, bend: 4, head: [26, 10], lf: [0.5, 0, -0.12], rf: [-0.46, 0, 0.18], rfYaw: -50, rh: [-0.1, 0.82, 0.3], wdir: [0.94, 0.28, -0.18], grip: 0.5 },
  bow: { hips: [0, -0.06, 0], lean: 0, turn: -30, head: [-40, 10], lf: [0.16, 0, -0.08], rf: [-0.16, 0, 0.12], rfYaw: -50, lh: [0.24, 0.86, -0.24], wdir: [0.6, -0.74, 0.1], wroll: -10, rh: [0.3, 1.3, 0.16] },
};
/** 归鞘那一下：站起来，兵器一振。 */
export const SHEATH = {
  sword: { hips: [0, -0.02, 0], turn: 14, lean: 0, head: [-14, 4], rf: [0.1, 0, 0.12], lf: [-0.1, 0, -0.14], lfYaw: 24, rh: [0.16, 0.86, 0.34], wdir: [0.5, -0.84, 0.16], lh: [0.02, 0.86, -0.32] },
  spear: { hips: [0, -0.02, 0], turn: -14, head: [12, 4], lf: [0.1, 0, -0.12], rf: [-0.1, 0, 0.14], rfYaw: -24, rh: [0.2, 0.92, 0.24], wdir: [0.05, 0.99, -0.05], grip: 0.36 },
  bow: { turn: -20, head: [16, 4], lf: [0.1, 0, -0.1], rf: [-0.08, 0, 0.13], rfYaw: -20, lh: [0.18, 0.86, -0.24], wdir: [0.72, -0.6, 0], wroll: -14, rh: [0.08, 0.84, 0.3] },
};
/** 挨了一刀、还没倒的那半拍：身子僵住。 */
export const STRUCK = {
  sword: { hips: [-0.04, -0.05, 0], lean: -6, turn: 6, bend: -10, head: [0, -14], rh: [0.12, 0.98, 0.44], wdir: [0.5, 0.3, 0.8], lh: [0.06, 1.0, -0.44] },
  spear: { hips: [-0.04, -0.05, 0], lean: -6, turn: -14, bend: -10, head: [10, -14], rh: [0.06, 0.98, 0.3], wdir: [0.7, 0.66, 0.2], grip: 0.4 },
  bow: { hips: [-0.04, -0.05, 0], lean: -6, turn: -20, bend: -10, head: [16, -14], lh: [0.2, 1.0, -0.36], wdir: [0.4, 0.3, -0.8], rh: [0.06, 1.0, 0.36] },
};
/** 倒下：往后仰，手脚摊开。 */
export const DOWN = {
  sword: { hips: [-0.2, -0.5, 0], lean: -58, bend: -8, head: [0, -20], rf: [0.4, 0.12, 0.2], lf: [0.3, 0.2, -0.24], rh: [-0.3, 0.6, 0.62], wdir: [-0.6, 0.1, 0.7], lh: [-0.3, 0.6, -0.62] },
  spear: { hips: [-0.2, -0.5, 0], lean: -58, bend: -8, head: [0, -20], rf: [0.3, 0.2, 0.24], lf: [0.4, 0.12, -0.2], rh: [-0.3, 0.6, 0.4], wdir: [-0.2, 0.2, 0.9], grip: 0.3 },
  bow: { hips: [-0.2, -0.5, 0], lean: -58, bend: -8, head: [0, -20], rf: [0.3, 0.2, 0.24], lf: [0.4, 0.12, -0.2], lh: [-0.3, 0.6, -0.56], wdir: [-0.4, 0.2, -0.8], rh: [-0.3, 0.6, 0.56] },
};
/** 力士举锤。 */
export const WINDUP = {
  sword: { hips: [-0.08, -0.1, 0], turn: -10, twist: -26, lean: -6, rf: [0.24, 0, 0.18], lf: [-0.24, 0, -0.2], rh: [-0.06, 1.62, 0.26], wdir: [-0.25, 0.95, 0.1], lh: [0.1, 1.5, -0.1], head: [16, -10] },
};
const k = (t, p = {}, ease = 'io') => ({ t, p, ease });

export const CLIPS = {
  sword: {
    // 斜劈：举过右肩，劈向左下
    slash: {
      trail: [-0.1, 0.1],
      keys: [
        k(-0.24),
        k(-0.08, { hips: [-0.06, -0.06, 0], turn: 10, twist: -30, lean: -2, rh: [0.02, 1.5, 0.3], wdir: [-0.5, 0.78, 0.36], lh: [0.3, 1.12, -0.16], head: [0, 0] }, 'out'),
        k(0.0, { hips: [0.12, -0.16, 0], turn: 20, twist: 28, lean: 14, rf: [0.38, 0, 0.1], rh: [0.52, 1.02, 0.0], wdir: [0.95, -0.08, -0.3], lh: [-0.24, 1.1, -0.4], head: [-30, 4] }, 'in'),
        k(0.09, { hips: [0.14, -0.18, 0], turn: 22, twist: 40, lean: 16, rf: [0.38, 0, 0.1], rh: [0.36, 0.78, -0.24], wdir: [0.58, -0.48, -0.66], lh: [-0.26, 1.12, -0.42], head: [-40, 6] }, 'out'),
        k(0.2, { hips: [0.14, -0.18, 0], turn: 22, twist: 40, lean: 16, rf: [0.38, 0, 0.1], rh: [0.34, 0.76, -0.26], wdir: [0.55, -0.5, -0.67], lh: [-0.26, 1.12, -0.42], head: [-40, 6] }),
        k(0.44),
      ],
    },
    // 点雪刺：收剑于胁，一步弓步直刺
    thrust: {
      trail: [-0.08, 0.06], streak: true,
      keys: [
        k(-0.56),
        k(-0.14, { hips: [-0.14, -0.2, 0], turn: 34, lean: -2, rh: [-0.06, 1.14, 0.26], wdir: [1, 0.03, -0.06], lh: [0.42, 1.2, -0.08], head: [-30, 0] }, 'out'),
        k(0.0, { hips: [0.32, -0.26, 0], turn: 46, lean: 20, rf: [0.66, 0, 0.08], lf: [-0.42, 0, -0.15], rh: [0.86, 1.04, 0.04], wdir: [1, 0.0, 0.0], lh: [-0.34, 1.14, -0.34], head: [-42, -8] }, 'in'),
        k(0.2, { hips: [0.32, -0.26, 0], turn: 46, lean: 20, rf: [0.66, 0, 0.08], lf: [-0.42, 0, -0.15], rh: [0.86, 1.04, 0.04], wdir: [1, 0.0, 0.0], lh: [-0.34, 1.14, -0.34], head: [-42, -8] }),
        k(0.5),
      ],
    },
    // 掠燕斩：从左腰横扫到右
    heavy: {
      trail: [-0.12, 0.12],
      keys: [
        k(-0.6),
        k(-0.16, { hips: [-0.06, -0.2, 0], turn: 30, twist: 52, lean: 6, rh: [0.06, 1.12, -0.36], wdir: [-0.4, 0.22, -0.9], lh: [0.1, 0.96, -0.3], head: [-70, 0] }, 'out'),
        k(-0.04, { hips: [0.06, -0.2, 0], turn: 20, twist: 16, lean: 10, rf: [0.34, 0, 0.1], rh: [0.5, 1.14, -0.24], wdir: [0.72, 0.06, -0.69], lh: [-0.1, 1.0, -0.36], head: [-30, 0] }, 'in'),
        k(0.03, { hips: [0.16, -0.22, 0], turn: 4, twist: -32, lean: 12, rf: [0.4, 0, 0.1], rh: [0.52, 1.1, 0.22], wdir: [0.78, 0.0, 0.62], lh: [-0.28, 1.04, -0.36], head: [14, 2] }, 'lin'),
        k(0.12, { hips: [0.16, -0.22, 0], turn: -4, twist: -54, lean: 12, rf: [0.4, 0, 0.1], rh: [0.22, 1.04, 0.47], wdir: [0.16, 0.04, 0.98], lh: [-0.3, 1.04, -0.3], head: [40, 2] }, 'out'),
        k(0.24, { hips: [0.16, -0.22, 0], turn: -4, twist: -56, lean: 12, rf: [0.4, 0, 0.1], rh: [0.2, 1.04, 0.47], wdir: [0.12, 0.04, 0.99], lh: [-0.3, 1.04, -0.3], head: [42, 2] }),
        k(0.54),
      ],
    },
    // 回风剑：旋身一圈，剑平扫
    sweep: {
      trail: [-0.14, 0.2],
      keys: [
        k(-0.6),
        k(-0.18, { hips: [0, -0.24, 0], turn: 30, twist: 46, rh: [0.16, 1.0, -0.36], wdir: [0.05, 0.02, -1], lh: [0.0, 1.0, -0.3], head: [-60, 4] }, 'out'),
        k(0.0, { spin: -200, hips: [0, -0.2, 0], turn: 0, twist: -20, rh: [0.5, 1.06, 0.16], wdir: [0.92, -0.02, 0.38], lh: [-0.36, 1.1, -0.2], rf: [0.24, 0.02, 0.12], lf: [-0.2, 0.0, -0.14], head: [10, 0] }, 'in'),
        k(0.18, { spin: -360, hips: [0, -0.2, 0], turn: 0, twist: -34, rh: [0.44, 1.04, 0.3], wdir: [0.76, -0.04, 0.65], lh: [-0.36, 1.1, -0.2], head: [20, 0] }, 'out'),
        k(0.3, { spin: -360, hips: [0, -0.2, 0], turn: 0, twist: -36, rh: [0.44, 1.04, 0.3], wdir: [0.74, -0.04, 0.67], lh: [-0.36, 1.1, -0.2], head: [20, 0] }),
        k(0.56, { spin: -360 }),
      ],
    },
    // 护身剑：竖剑封住身前，顺势短削
    guardcut: {
      trail: [-0.06, 0.08],
      keys: [
        k(-0.56),
        k(-0.3, GUARD.sword, 'out'),
        k(-0.08, GUARD.sword),
        k(0.0, { hips: [0.06, -0.18, 0], turn: 20, twist: 14, lean: 8, rh: [0.5, 1.0, 0.06], wdir: [0.92, -0.2, -0.3], lh: [0.1, 1.16, -0.28], head: [-26, 4] }, 'in'),
        k(0.12, GUARD.sword, 'out'),
        k(0.3, GUARD.sword),
        k(0.52),
      ],
    },
  },

  spear: {
    // 扎：后手一送
    thrust: {
      trail: [-0.06, 0.05], streak: true,
      keys: [
        k(-0.24),
        k(-0.08, { hips: [-0.12, -0.16, 0], turn: -44, rh: [-0.3, 0.98, 0.26], wdir: [1, 0.06, -0.16], grip: 0.6, head: [40, 0] }, 'out'),
        k(0.0, { hips: [0.24, -0.22, 0], turn: -20, lean: 14, lf: [0.56, 0, -0.08], rh: [0.26, 1.04, 0.12], wdir: [1, 0.0, -0.04], grip: 0.3, head: [16, -6] }, 'in'),
        k(0.16, { hips: [0.24, -0.22, 0], turn: -20, lean: 14, lf: [0.56, 0, -0.08], rh: [0.26, 1.04, 0.12], wdir: [1, 0.0, -0.04], grip: 0.3, head: [16, -6] }),
        k(0.42),
      ],
    },
    // 破阵刺：沉身蓄力，整个人扑出去
    pierce: {
      trail: [-0.06, 0.05], streak: true,
      keys: [
        k(-0.62),
        k(-0.14, { hips: [-0.2, -0.28, 0], turn: -52, lean: 4, rh: [-0.36, 0.92, 0.28], wdir: [1, 0.04, -0.18], grip: 0.62, rf: [-0.32, 0, 0.16], head: [48, 0] }, 'out'),
        k(0.0, { hips: [0.4, -0.3, 0], turn: -14, lean: 24, lf: [0.74, 0, -0.06], rf: [-0.34, 0, 0.16], rh: [0.44, 1.0, 0.1], wdir: [1, 0.0, -0.02], grip: 0.3, head: [10, -14] }, 'in'),
        k(0.24, { hips: [0.4, -0.3, 0], turn: -14, lean: 24, lf: [0.74, 0, -0.06], rf: [-0.34, 0, 0.16], rh: [0.44, 1.0, 0.1], wdir: [1, 0.0, -0.02], grip: 0.3, head: [10, -14] }),
        k(0.56),
      ],
    },
    // 游龙刺：枪尖抖一个圈再直送到底
    glide: {
      trail: [-0.06, 0.05], streak: true, spiral: true,
      keys: [
        k(-0.62),
        k(-0.4, { hips: [-0.14, -0.2, 0], turn: -46, rh: [-0.28, 0.98, 0.26], wdir: [1, 0.2, -0.06], grip: 0.56, head: [42, 0] }, 'out'),
        k(-0.28, { hips: [-0.16, -0.22, 0], turn: -48, rh: [-0.3, 0.98, 0.26], wdir: [1, -0.04, -0.32], grip: 0.56, head: [42, 0] }, 'lin'),
        k(-0.16, { hips: [-0.18, -0.24, 0], turn: -50, rh: [-0.32, 0.98, 0.26], wdir: [1, 0.16, -0.06], grip: 0.58, head: [44, 0] }, 'lin'),
        k(0.0, { hips: [0.36, -0.28, 0], turn: -12, lean: 22, lf: [0.7, 0, -0.06], rf: [-0.34, 0, 0.16], rh: [0.46, 1.0, 0.1], wdir: [1, 0.0, -0.02], grip: 0.26, head: [8, -12] }, 'in'),
        k(0.24, { hips: [0.36, -0.28, 0], turn: -12, lean: 22, lf: [0.7, 0, -0.06], rf: [-0.34, 0, 0.16], rh: [0.46, 1.0, 0.1], wdir: [1, 0.0, -0.02], grip: 0.26, head: [8, -12] }),
        k(0.56),
      ],
    },
    // 横江扫：握住枪尾，从左抡到右
    sweep: {
      trail: [-0.14, 0.14],
      keys: [
        k(-0.6),
        k(-0.18, { hips: [-0.04, -0.22, 0], turn: 10, twist: 44, rh: [0.0, 1.02, 0.1], wdir: [0.16, 0.08, -0.98], grip: 0.36, head: [-50, 0] }, 'out'),
        k(-0.04, { hips: [0.04, -0.24, 0], turn: 0, twist: 14, rh: [0.14, 1.02, 0.12], wdir: [0.8, 0.02, -0.6], grip: 0.36, head: [-20, 0] }, 'in'),
        k(0.04, { hips: [0.1, -0.24, 0], turn: -10, twist: -18, rh: [0.16, 1.02, 0.14], wdir: [0.82, 0.0, 0.57], grip: 0.36, head: [10, 0] }, 'lin'),
        k(0.14, { hips: [0.1, -0.24, 0], turn: -20, twist: -44, rh: [0.1, 1.02, 0.18], wdir: [0.2, 0.02, 0.98], grip: 0.36, head: [40, 0] }, 'out'),
        k(0.28, { hips: [0.1, -0.24, 0], turn: -20, twist: -46, rh: [0.1, 1.02, 0.18], wdir: [0.16, 0.02, 0.99], grip: 0.36, head: [40, 0] }),
        k(0.56),
      ],
    },
    // 枪尾击：枪身一翻，枪尾砸向身前
    butt: {
      keys: [
        k(-0.5),
        k(-0.12, { hips: [-0.08, -0.14, 0], turn: -30, rh: [0.0, 1.18, 0.26], wdir: [0.5, 0.86, -0.1], grip: 0.4, head: [28, 0] }, 'out'),
        k(0.0, { hips: [0.18, -0.2, 0], turn: 4, twist: 20, lean: 12, rf: [0.2, 0, 0.14], lf: [0.1, 0, -0.16], rh: [0.46, 1.0, 0.1], wdir: [-0.86, 0.5, -0.1], grip: 0.4, head: [-6, 0] }, 'in'),
        k(0.16, { hips: [0.18, -0.2, 0], turn: 4, twist: 20, lean: 12, rf: [0.2, 0, 0.14], lf: [0.1, 0, -0.16], rh: [0.46, 1.0, 0.1], wdir: [-0.86, 0.5, -0.1], grip: 0.4, head: [-6, 0] }),
        k(0.46),
      ],
    },
  },

  bow: {
    // 开弓放箭
    shoot: {
      keys: [
        k(-0.24),
        k(-0.14, { turn: -74, hips: [0, -0.06, 0], head: [70, 0], lh: [0.7, 1.33, -0.04], wdir: [1, 0.02, 0], wroll: 0, draw: 0.2, nock: true }, 'out'),
        k(-0.02, { turn: -78, hips: [0, -0.08, 0], head: [74, 0], lh: [0.7, 1.33, -0.04], wdir: [1, 0.02, 0], wroll: 0, draw: 1, nock: true }, 'out'),
        k(0.0, { turn: -78, hips: [0, -0.08, 0], head: [74, 0], lh: [0.72, 1.33, -0.04], wdir: [1, 0.02, 0], wroll: 0, draw: 0, nock: false, rh: [-0.34, 1.36, 0.06] }, 'snap'),
        k(0.2, { turn: -78, hips: [0, -0.08, 0], head: [74, 0], lh: [0.72, 1.3, -0.04], wdir: [1, -0.06, 0], wroll: 0, rh: [-0.4, 1.3, 0.1] }),
        k(0.44),
      ],
    },
    // 破风箭：压低身子，把弓拉满
    power: {
      charge: true,
      keys: [
        k(-0.62),
        k(-0.42, { turn: -76, hips: [-0.04, -0.14, 0], head: [72, -6], lh: [0.6, 1.5, -0.04], wdir: [0.9, 0.44, 0], wroll: 0, draw: 0.1, nock: true }, 'out'),
        k(-0.06, { turn: -80, hips: [-0.08, -0.24, 0], lf: [0.3, 0, -0.05], rf: [-0.3, 0, 0.12], head: [76, 0], lh: [0.7, 1.16, -0.04], wdir: [1, 0.03, 0], wroll: 0, draw: 1.12, nock: true }, 'io'),
        k(0.0, { turn: -80, hips: [-0.08, -0.24, 0], lf: [0.3, 0, -0.05], rf: [-0.3, 0, 0.12], head: [76, 0], lh: [0.73, 1.16, -0.04], wdir: [1, 0.03, 0], wroll: 0, draw: 0, nock: false, rh: [-0.42, 1.2, 0.06] }, 'snap'),
        k(0.26, { turn: -80, hips: [-0.1, -0.24, 0], lf: [0.3, 0, -0.05], rf: [-0.3, 0, 0.12], head: [76, 0], lh: [0.72, 1.14, -0.04], wdir: [1, -0.08, 0], wroll: 0, rh: [-0.46, 1.14, 0.1] }),
        k(0.56),
      ],
    },
    // 散羽箭：弓横过来，一把撒出去
    fan: {
      keys: [
        k(-0.6),
        k(-0.36, { turn: -60, hips: [0, -0.14, 0], head: [56, 0], lh: [0.62, 1.14, -0.06], wdir: [1, 0.06, 0], wroll: -78, draw: 0.2, nock: true }, 'out'),
        k(-0.04, { turn: -64, hips: [-0.04, -0.18, 0], head: [60, 0], lh: [0.64, 1.14, -0.06], wdir: [1, 0.06, 0], wroll: -78, draw: 0.9, nock: true }, 'io'),
        k(0.0, { turn: -64, hips: [-0.04, -0.18, 0], head: [60, 0], lh: [0.66, 1.14, -0.06], wdir: [1, 0.06, 0], wroll: -78, draw: 0, nock: false, rh: [-0.3, 1.14, 0.2] }, 'snap'),
        k(0.22, { turn: -64, hips: [-0.04, -0.18, 0], head: [60, 0], lh: [0.66, 1.12, -0.06], wdir: [1, 0.0, 0], wroll: -78, rh: [-0.34, 1.1, 0.24] }),
        k(0.52),
      ],
    },
    // 掠影箭：来不及举弓，贴身一箭
    snap: {
      keys: [
        k(-0.5),
        k(-0.2, { turn: -40, hips: [-0.1, -0.2, 0], head: [36, 0], lh: [0.5, 1.02, -0.1], wdir: [1, 0.04, 0.02], wroll: -50, draw: 0.2, nock: true }, 'out'),
        k(-0.03, { turn: -46, hips: [-0.14, -0.22, 0], head: [42, 0], lh: [0.52, 1.02, -0.1], wdir: [1, 0.04, 0.02], wroll: -50, draw: 0.62, nock: true }, 'out'),
        k(0.0, { turn: -46, hips: [-0.16, -0.22, 0], head: [42, 0], lh: [0.54, 1.02, -0.1], wdir: [1, 0.04, 0.02], wroll: -50, draw: 0, nock: false, rh: [-0.1, 1.0, 0.3] }, 'snap'),
        k(0.2, { turn: -46, hips: [-0.18, -0.2, 0], head: [42, 0], lh: [0.52, 1.0, -0.1], wdir: [1, 0.0, 0.02], wroll: -50, rh: [-0.14, 0.98, 0.32] }),
        k(0.48),
      ],
    },
    // 凝弦式：引弓不发，凝神
    focus: {
      charge: true,
      keys: [
        k(-0.6),
        k(-0.2, { turn: -74, hips: [0, -0.1, 0], head: [70, 4], lh: [0.62, 1.2, -0.04], wdir: [0.96, -0.26, 0], wroll: 0, draw: 0.25, nock: true }, 'out'),
        k(0.0, { turn: -76, hips: [0, -0.12, 0], head: [72, 4], lh: [0.64, 1.2, -0.04], wdir: [0.96, -0.26, 0], wroll: 0, draw: 0.66, nock: true }, 'io'),
        k(0.36, { turn: -76, hips: [0, -0.12, 0], head: [72, 4], lh: [0.64, 1.2, -0.04], wdir: [0.96, -0.26, 0], wroll: 0, draw: 0.6, nock: true }),
        k(0.6),
      ],
    },
  },
};

/** 认输的动作：踉跄后退，单膝点地。对三种兵器都一样的节奏。 */
export function yieldClip(style) {
  const kneel = KNEEL[style];
  return {
    hold: true,
    keys: [
      k(0),
      k(0.16, { hips: [-0.26, -0.06, 0], lean: -14, bend: -10, head: [0, -16], rf: [0.0, 0, 0.14], lf: [-0.44, 0, -0.16] }, 'out'),
      k(0.5, kneel, 'io'),
      k(0.6, kneel),
    ],
  };
}

/** 招式 → 动作。没列出来的招式用兵器的基本动作。 */
export const TECHNIQUE_CLIP = {
  T_SW_POINT: 'thrust', T_SW_DASH: 'heavy', T_SW_SWEEP: 'sweep', T_SW_GUARD: 'guardcut',
  T_SP_BUTT: 'butt', T_SP_THRUST: 'pierce', T_SP_SWEEP: 'sweep', T_SP_GLIDE: 'glide',
  T_BOW_POWER: 'power', T_BOW_FAN: 'fan', T_BOW_STEP: 'snap', T_BOW_FOCUS: 'focus',
};
export const BASIC_CLIP = { sword: 'slash', spear: 'thrust', bow: 'shoot' };

const EASE = {
  lin: (u) => u,
  in: (u) => u * u * u,
  out: (u) => 1 - (1 - u) ** 3,
  io: (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2),
  snap: () => 1,
};

export function mixPose(a, b, u, out = {}) {
  for (const key in BASE) {
    const x = a[key];
    const y = b[key];
    if (typeof x === 'number') out[key] = x + (y - x) * u;
    else if (typeof x === 'boolean') out[key] = u < 0.5 ? x : y;
    else {
      const o = out[key] ?? (out[key] = [0, 0, 0]);
      for (let i = 0; i < x.length; i++) o[i] = x[i] + (y[i] - x[i]) * u;
      o.length = x.length;
    }
  }
  return out;
}

export function fullPose(style, partial = {}) {
  return { ...BASE, ...STANCE[style], ...partial };
}

/** 把一个动作在时刻 t 的架势算出来（t 相对打中那一刻，秒）。 */
export function sampleClip(style, clip, t, out) {
  const keys = clip._full ?? (clip._full = clip.keys.map((key) => ({ t: key.t, ease: key.ease, pose: fullPose(style, key.p) })));
  if (t <= keys[0].t) return mixPose(keys[0].pose, keys[0].pose, 0, out);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i].t) {
      const u = (t - keys[i - 1].t) / (keys[i].t - keys[i - 1].t);
      return mixPose(keys[i - 1].pose, keys[i].pose, (EASE[keys[i].ease] ?? EASE.io)(u), out);
    }
  }
  const last = keys[keys.length - 1].pose;
  return mixPose(last, last, 0, out);
}

export const clipStart = (clip) => clip.keys[0].t;
export const clipEnd = (clip) => clip.keys[clip.keys.length - 1].t;
