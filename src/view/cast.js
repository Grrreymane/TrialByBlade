// 人物造型：古装（human）或兽人（beast，按用户给的设计稿）。所有要造人物的地方都从这里拿。
import { Figure } from './figure.js';
import { beastLookFor } from './beast.js';

export const Cast = { mode: 'human' };

export function makeFigure(template, weapon) {
  return new Figure(template, weapon, Cast.mode === 'beast' ? beastLookFor(template, weapon) : null);
}

/** 设计稿里箭的颜色（箭袋里那几支：浅色的羽、棕色的杆）。兽人造型射出去的箭也用这一套。 */
export const BEAST_ARROW = { shaft: 0x956f5a, head: 0xd0bcb4, fletch: 0xdbc1ac };
export const arrowTone = () => (Cast.mode === 'beast' ? BEAST_ARROW : null);
