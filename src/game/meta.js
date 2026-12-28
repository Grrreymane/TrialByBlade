// 局外：江湖谱。每一局不论输赢都攒名望，名望只换“机制”——新的人、新的门派、新的绝学、带上路的信物，不卖数值。

/** 信物：出发前带一件，这一局的规矩就变了。也是一得一失。mods 进战斗；hp 体力上限；silver 银子几倍；breath 打赢一场多回几点体力。 */
export const RELICS = {
  jian: { char: '剑', name: '断剑', gain: '起手功力翻倍', cost: '每一笔 气 −1', mods: { pow: 1, qi: -1 } },
  hu: { char: '酒', name: '酒葫芦', gain: '场上总有一颗大还丹', cost: '体力上限 −2', mods: { flask: 1 }, hp: -2 },
  yu: { char: '玉', name: '血玉', gain: '每斩 4 个就震一圈', cost: '每回合多 1 人发怒', mods: { quick: 1, mad: 1 } },
  zhang: { char: '账', name: '旧账本', gain: '银子翻倍', cost: '打赢了也不回体力', silver: 2, breath: -9 },
};

/** 江湖谱上能换的：kind 换来的是什么，price 几点名望。 */
export const LEDGER = [
  { id: 'wolf', kind: 'hero', price: 3 },
  { id: 'lei', kind: 'school', price: 4, line: '一震一片' },
  { id: 'fox', kind: 'hero', price: 5 },
  { id: 'yin', kind: 'school', price: 4, line: '让他们动不了' },
  { id: 'jian', kind: 'relic', price: 3 },
  { id: 'hu', kind: 'relic', price: 3 },
  { id: 'yu', kind: 'relic', price: 4 },
  { id: 'zhang', kind: 'relic', price: 4 },
  { id: 'tiger2', kind: 'ult', hero: 'tiger', price: 5 },
  { id: 'wolf2', kind: 'ult', hero: 'wolf', price: 5, need: 'wolf' },
  { id: 'fox2', kind: 'ult', hero: 'fox', price: 5, need: 'fox' },
];
export const FREE_SCHOOLS = ['huo', 'feng', 'shan'];

/** 新开一份：白虎，火、风、山三门。 */
export const newMeta = () => ({ fame: 0, got: [] });
export const has = (meta, id) => meta.got.includes(id);
export const heroOpen = (meta, id) => id === 'tiger' || has(meta, id);
export const schoolsOf = (meta) => [...FREE_SCHOOLS, ...['lei', 'yin'].filter((k) => has(meta, k))];
export const relicsOf = (meta) => Object.keys(RELICS).filter((k) => has(meta, k));
export const skillOpen = (meta, hero) => has(meta, hero + '2');

/** 现在换得了吗：没换过、前面的换了、名望够。 */
export function canGet(meta, id) {
  const it = LEDGER.find((x) => x.id === id);
  return !!it && !has(meta, id) && (!it.need || has(meta, it.need)) && meta.fame >= it.price;
}
export function get(meta, id) {
  if (!canGet(meta, id)) return false;
  meta.fame -= LEDGER.find((x) => x.id === id).price;
  meta.got.push(id);
  return true;
}
/** 还没换的里最便宜的那样要几点名望（全换完了是 0）。 */
export const cheapest = (meta) => Math.min(...LEDGER.filter((x) => !has(meta, x.id) && (!x.need || has(meta, x.need))).map((x) => x.price), Infinity);

/** 这一局挣了多少名望，一样一样列出来：[说法, 几点]。 */
export function fameOf(run) {
  const st = run.stats, out = [];
  const plain = (st.won ?? 0) - (st.elite ?? 0) - (st.boss ?? 0);
  if (plain) out.push([`打赢 ${plain} 场`, plain]);
  if (st.elite) out.push([`斩对头 ${st.elite} 个`, st.elite * 2]);
  if (st.boss) out.push([`胜掌门 ${st.boss} 位`, st.boss * 3]);
  if (run.result === 'win') out.push(['论剑夺魁', 5 + Math.max(0, run.heat)]);
  return out;
}
export const fameSum = (run) => fameOf(run).reduce((n, x) => n + x[1], 0);
