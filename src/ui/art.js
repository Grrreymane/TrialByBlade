// 牌面上的图：招式的形状（俯视的扇形，按米数等比例画）、心法的纹样、各种小图标。全是 SVG。
import { Content } from '../core/content.js';
import { num } from './texts.js';

const INK = '#26221e';
const CINNABAR = '#b5382c';
const INDIGO = '#2f4d75';
const GOLD = '#b07c1e';
const JADE = '#4b7b63';

const rad = (d) => (d * Math.PI) / 180;

/** 一把兵器所有出手方式里最远够到哪（同一把兵器的牌用同一个比例尺，形状才能互相比）。 */
export function longestReach(weaponId) {
  let m = Content.weapon(weaponId).max_range;
  // 连二重、三重一起算：同一把兵器的图用同一把尺子，升重够得更远的看得出来
  for (const id of Content.weaponTechniqueIds(weaponId)) {
    for (const v of [id, ...Content.nextLevels(id), ...Content.nextLevels(`${id}+2`)]) {
      const a = Content.technique(v).attack;
      if (a && typeof a === 'object') m = Math.max(m, a.max_range);
    }
  }
  return m;
}

/**
 * 招式的俯视图：人在下方朝上，扇形是打得到的地方，中间空着的是贴身盲区，虚线圈是能走多远。
 * o: {profile: {min_range, max_range, angle, max_targets} | null, move, reach, w, h, tone, moveTone, rooted}
 */
export function shapeArt(o) {
  const w = o.w ?? 120;
  const h = o.h ?? 84;
  const tone = o.tone ?? INDIGO;
  const p = o.profile;
  const pad = Math.max(5, h * 0.08);
  const wide = p && p.angle > 150;
  const reach = Math.max(o.reach ?? 0, p ? p.max_range : 0, 1.5);
  // 比例尺：纵向放得下最远的距离，横向放得下扇形的宽
  const forward = wide ? reach * 1.25 : reach;
  let ppm = (h - pad * 2 - 4) / forward;
  if (p) {
    const half = Math.min(90, p.angle / 2);
    const lateral = Math.sin(rad(half)) * p.max_range;
    ppm = Math.min(ppm, (w / 2 - pad) / Math.max(lateral, 0.6));
  }
  if (o.move) ppm = Math.min(ppm, (w / 2 - pad) / o.move, (h - pad * 2) / (o.move * (p ? 1.2 : 2)));
  const cx = w / 2;
  const cy = p ? (wide ? h * 0.62 : h - pad - 3) : h / 2;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="art">`];
  // 每一米一圈淡淡的刻度
  for (let m = 1; m <= Math.ceil(reach); m++) {
    out.push(`<circle cx="${cx}" cy="${cy}" r="${(m * ppm).toFixed(1)}" fill="none" stroke="${INK}" stroke-opacity="0.09" stroke-width="0.8"/>`);
  }
  if (o.move) {
    const mc = o.moveTone ?? INDIGO;
    out.push(`<circle cx="${cx}" cy="${cy}" r="${(o.move * ppm).toFixed(1)}" fill="${mc}" fill-opacity="0.07" stroke="${mc}" stroke-opacity="0.75" stroke-width="1.3" stroke-dasharray="4 3"/>`);
  }
  if (p) {
    const half = Math.min(179.9, p.angle / 2);
    const pt = (r, a) => `${(cx + Math.sin(rad(a)) * r * ppm).toFixed(1)} ${(cy - Math.cos(rad(a)) * r * ppm).toFixed(1)}`;
    const large = p.angle > 180 ? 1 : 0;
    let d;
    if (p.angle >= 359) {
      d = `M ${pt(p.max_range, 0)} A ${p.max_range * ppm} ${p.max_range * ppm} 0 1 1 ${pt(p.max_range, 180)} A ${p.max_range * ppm} ${p.max_range * ppm} 0 1 1 ${pt(p.max_range, 0)} Z`;
    } else if (p.min_range > 0.05) {
      d = `M ${pt(p.min_range, -half)} L ${pt(p.max_range, -half)} A ${p.max_range * ppm} ${p.max_range * ppm} 0 ${large} 1 ${pt(p.max_range, half)} L ${pt(p.min_range, half)} A ${p.min_range * ppm} ${p.min_range * ppm} 0 ${large} 0 ${pt(p.min_range, -half)} Z`;
    } else {
      d = `M ${cx} ${cy} L ${pt(p.max_range, -half)} A ${p.max_range * ppm} ${p.max_range * ppm} 0 ${large} 1 ${pt(p.max_range, half)} Z`;
    }
    out.push(`<path d="${d}" fill="${tone}" fill-opacity="0.26" stroke="${tone}" stroke-width="1.6" stroke-linejoin="round"/>`);
    // 打几个人：单体一个点，多人几个点
    const mt = p.max_targets ?? 1;
    const dots = mt === 1 ? [0] : mt === 2 ? [-0.45, 0.45] : [-0.6, 0, 0.6];
    for (const k of dots) {
      const r = p.min_range + (p.max_range - p.min_range) * (mt === 1 ? 0.72 : 0.7 - Math.abs(k) * 0.1);
      out.push(`<circle cx="${pt(r, k * half).split(' ')[0]}" cy="${pt(r, k * half).split(' ')[1]}" r="${Math.max(2, h * 0.032)}" fill="${tone}"/>`);
    }
  }
  // 自己：一个墨点，带个朝前的小尖
  const s = Math.max(2.6, h * 0.045);
  out.push(`<path d="M ${cx} ${cy - s * 1.9} L ${cx + s} ${cy - s * 0.3} L ${cx - s} ${cy - s * 0.3} Z" fill="${INK}"/>`);
  out.push(`<circle cx="${cx}" cy="${cy}" r="${s}" fill="${INK}"/>`);
  if (o.rooted) {
    // 原地：脚下一道横线
    out.push(`<path d="M ${cx - s * 2.6} ${cy + s * 1.7} H ${cx + s * 2.6}" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`);
  }
  out.push('</svg>');
  return out.join('');
}

/** “看对手”的示意：一个人，里面一圈实线（走得到），外面一圈虚线（够得着）。 */
export function reachArt(w = 96, h = 68) {
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) / 2 - 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="art">
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.55).toFixed(1)}" fill="${CINNABAR}" fill-opacity="0.08" stroke="${CINNABAR}" stroke-width="1.6"/>
    <circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="${CINNABAR}" stroke-width="1.6" stroke-dasharray="5 4"/>
    <circle cx="${cx}" cy="${cy}" r="3.2" fill="${INK}"/>
  </svg>`;
}

/** 一个招式（秘技或轻功）的图。 */
export function techniqueArt(id, weaponId, w, h) {
  const t = Content.technique(id);
  const atk = t.attack && typeof t.attack === 'object' ? t.attack : null;
  if (!atk && !(t.move_max > 0)) {
    // 不出手的：按它干什么配一个图标
    const g = t.effect === 'FOCUS' ? 'focus' : t.effect === 'EVADE' ? 'wind' : t.effect === 'COUNTER' ? 'break' : t.effect === 'HEAL' ? 'heal'
      : t.buff?.atk ? 'store' : t.buff?.def ? 'guard' : t.buff?.move ? 'roam' : 'breath';
    return emblem(g, '', w, h, t.effect === 'HEAL' ? JADE : GOLD);
  }
  // 不伤人、只给对手上状态的（定身、封技、削气）用靛青，和伤人的朱红分开
  const tone = t.slot === 'qinggong' ? JADE : atk && !(atk.damage > 0) ? INDIGO : CINNABAR;
  return shapeArt({ profile: atk, move: t.move_max > 0 ? t.move_max : 0, reach: atk ? Math.max(atk.max_range, t.weapon ? longestReach(t.weapon) : 0) : t.move_max, w, h, tone, rooted: !(t.move_max > 0) });
}

/** 兵器基本出手的图（带移动范围）。 */
export function weaponArt(weaponId, w, h, withMove = true) {
  const wp = Content.weapon(weaponId);
  return shapeArt({ profile: wp, move: withMove ? wp.move : 0, reach: longestReach(weaponId), w, h, tone: INDIGO });
}

const GLYPH = {
  // 48×48 的线稿，stroke=currentColor
  sword: '<path d="M10 38 L34 14 L39 9 L38 15 L14 39 Z" fill="currentColor" fill-opacity="0.18"/><path d="M10 38 L34 14 L39 9 L38 15 L14 39 M8 30 L18 40 M6 42 L12 36"/>',
  spear: '<path d="M6 42 L36 12"/><path d="M36 12 L44 4 L41 15 L33 15 Z" fill="currentColor" fill-opacity="0.25"/><path d="M30 14 L34 18" stroke-width="5" stroke="#b5382c"/>',
  bow: '<path d="M14 6 C36 12 36 36 14 42"/><path d="M14 6 L14 42" stroke-width="1.2"/><path d="M6 24 H40 M40 24 L34 20 M40 24 L34 28"/>',
  defend: '<path d="M24 6 L40 12 V24 C40 33 33 40 24 43 C15 40 8 33 8 24 V12 Z" fill="currentColor" fill-opacity="0.14"/><path d="M24 6 L40 12 V24 C40 33 33 40 24 43 C15 40 8 33 8 24 V12 Z M24 6 V43"/>',
  heal: '<path d="M19 6 H29 V12 C38 16 40 26 36 34 C33 41 15 41 12 34 C8 26 10 16 19 12 Z" fill="currentColor" fill-opacity="0.16"/><path d="M19 6 H29 V12 C38 16 40 26 36 34 C33 41 15 41 12 34 C8 26 10 16 19 12 Z M17 22 H31"/>',
  wind: '<path d="M6 16 H28 C34 16 34 8 28 9 M6 24 H38 C44 24 44 33 37 32 M6 32 H24 C29 32 29 39 24 38"/>',
  coin: '<circle cx="24" cy="24" r="16" fill="currentColor" fill-opacity="0.16"/><circle cx="24" cy="24" r="16"/><rect x="19" y="19" width="10" height="10"/>',
  breath: '<path d="M24 40 C10 38 8 20 20 14 C30 9 40 18 35 27 C31 34 20 32 21 25 C22 20 28 20 28 24"/>',
  focus: '<circle cx="24" cy="24" r="15"/><circle cx="24" cy="24" r="7"/><circle cx="24" cy="24" r="2" fill="currentColor"/><path d="M24 4 V12 M24 36 V44 M4 24 H12 M36 24 H44"/>',
  roam: '<path d="M8 38 C14 22 26 30 30 16" stroke-dasharray="4 4"/><path d="M30 16 L24 19 M30 16 L32 23"/><circle cx="8" cy="38" r="3" fill="currentColor"/>',
  still: '<path d="M6 38 L18 16 L26 28 L32 20 L42 38 Z" fill="currentColor" fill-opacity="0.16"/><path d="M6 38 L18 16 L26 28 L32 20 L42 38 Z"/>',
  store: '<path d="M10 10 L22 14 V24 C22 30 17 34 10 36" /><path d="M26 36 L40 12 L42 8 L41 14 L30 38 Z" fill="currentColor" fill-opacity="0.2"/><path d="M26 36 L40 12"/>',
  break: '<path d="M24 6 L40 12 V24 C40 33 33 40 24 43 C15 40 8 33 8 24 V12 Z" fill="currentColor" fill-opacity="0.12"/><path d="M24 6 L40 12 V24 C40 33 33 40 24 43 C15 40 8 33 8 24 V12 Z M26 6 L20 20 L28 24 L22 43"/>',
  guard: '<path d="M24 6 L40 12 V24 C40 33 33 40 24 43 C15 40 8 33 8 24 V12 Z" fill="currentColor" fill-opacity="0.14"/><path d="M24 6 L40 12 V24 C40 33 33 40 24 43 C15 40 8 33 8 24 V12 Z"/><path d="M24 32 C16 26 17 18 24 22 C31 18 32 26 24 32 Z" fill="currentColor"/>',
  // 路线图上的节点
  clash: '<path d="M9 9 L30 30 M9 9 L9 15 M9 9 L15 9" /><path d="M39 9 L18 30 M39 9 L39 15 M39 9 L33 9"/><path d="M26 34 L34 26 M13 26 L21 34 M32 32 L38 38 M16 32 L10 38" stroke-width="3.4"/>',
  elite: '<path d="M12 20 C8 13 8 8 10 4 C14 8 16 10 19 13 C22 11 26 11 29 13 C32 10 34 8 38 4 C40 8 40 13 36 20 C38 29 34 38 24 43 C14 38 10 29 12 20 Z" fill="currentColor" fill-opacity="0.16"/><path d="M12 20 C8 13 8 8 10 4 C14 8 16 10 19 13 C22 11 26 11 29 13 C32 10 34 8 38 4 C40 8 40 13 36 20 C38 29 34 38 24 43 C14 38 10 29 12 20 Z M16 23 L22 26 M32 23 L26 26 M19 34 L22 32 L24 34 L26 32 L29 34"/>',
  fire: '<path d="M24 6 C31 14 35 19 32 27 C30 33 18 33 16 27 C14 22 18 19 19 14 C21 17 24 16 24 6 Z" fill="currentColor" fill-opacity="0.2"/><path d="M24 6 C31 14 35 19 32 27 C30 33 18 33 16 27 C14 22 18 19 19 14 C21 17 24 16 24 6 Z M9 42 L39 35 M9 35 L39 42"/>',
  menu: '<path d="M8 14 H40 M8 24 H40 M8 34 H40"/>',
  back: '<path d="M30 8 L14 24 L30 40"/>',
  fast: '<path d="M8 10 L24 24 L8 38 Z M24 10 L40 24 L24 38 Z" fill="currentColor" fill-opacity="0.2"/><path d="M8 10 L24 24 L8 38 Z M24 10 L40 24 L24 38 Z"/>',
  eye: '<path d="M4 24 C12 10 36 10 44 24 C36 38 12 38 4 24 Z"/><circle cx="24" cy="24" r="6" fill="currentColor"/>',
  scroll: '<path d="M12 8 H36 V40 H12 Z M17 16 H31 M17 23 H31 M17 30 H26"/>',
  help: '<circle cx="24" cy="24" r="17"/><path d="M18 19 C18 11 31 11 30 20 C29 25 24 25 24 30 M24 36 V37"/>',
  sound: '<path d="M8 19 H16 L26 10 V38 L16 29 H8 Z" fill="currentColor" fill-opacity="0.18"/><path d="M8 19 H16 L26 10 V38 L16 29 H8 Z M32 17 C36 21 36 27 32 31 M36 12 C43 19 43 29 36 36"/>',
};

/** 一个图标里面的线稿（48×48），给要自己拼图的地方用。 */
export const glyph = (name) => GLYPH[name] ?? '';

export function icon(name, size = 22, color = 'currentColor') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}" class="icon" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="color:${color}">${GLYPH[name] ?? ''}</svg>`;
}

export const WEAPON_GLYPH = { W_SWORD: 'sword', W_SPEAR: 'spear', W_BOW: 'bow' };

/** 一个大图标配一个大字（心法、药、防御这类没有“形状”的牌）。 */
export function emblem(glyph, text, w = 120, h = 84, color = GOLD) {
  const s = Math.min(w, h) * 0.62;
  const gx = text ? w * 0.3 : w / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="art">
    <circle cx="${gx}" cy="${h / 2}" r="${s * 0.62}" fill="${color}" fill-opacity="0.1"/>
    <g transform="translate(${gx - s / 2} ${h / 2 - s / 2}) scale(${s / 48})" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="color:${color}">${GLYPH[glyph] ?? ''}</g>
    ${text ? `<text x="${w * 0.7}" y="${h / 2}" text-anchor="middle" dominant-baseline="central" font-family="LjTitle, KaiTi, serif" font-size="${h * 0.36}" fill="${color}">${text}</text>` : ''}
  </svg>`;
}

/** 心法的图：纹样加上它的关键数字（数字从数据里读）。 */
export function passiveArt(id, w, h) {
  const p = Content.passive(id);
  const key = { ROAM: 'roam', STILL: 'still', STORE: 'store', BREATH: 'breath', BREAK: 'break', GUARD: 'guard' }[p.type] ?? 'breath';
  const text = p.mult !== undefined ? `×${num(p.mult)}` : p.bonus !== undefined ? `+${num(p.bonus)}` : '';
  return emblem(key, text, w, h, p.type === 'GUARD' || p.type === 'BREATH' ? JADE : GOLD);
}

export function artFor(id, weaponId, w, h) {
  return Content.isPassive(id) ? passiveArt(id, w, h) : techniqueArt(id, weaponId, w, h);
}

export const defendArt = (w, h) => emblem('defend', '', w, h, GOLD);
export const healArt = (w, h, amount) => emblem('heal', amount ? `+${amount}` : '', w, h, JADE);

/** 气力的圆点：有几点、最多几点。 */
export function qiDots(qi, max, size = 12) {
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${max * size} ${size}" width="${max * size}" height="${size}" class="qi">`;
  for (let i = 0; i < max; i++) {
    out += `<circle cx="${i * size + size / 2}" cy="${size / 2}" r="${size * 0.36}" fill="${i < qi ? GOLD : 'none'}" stroke="${GOLD}" stroke-width="1.4" ${i < qi ? '' : 'stroke-opacity="0.5"'}/>`;
  }
  return out + '</svg>';
}
