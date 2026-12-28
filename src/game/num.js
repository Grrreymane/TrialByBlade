// 数字写短一点：一万以上写成“1.2万”。牌子上、大字里都用它。
export function short(n) {
  if (n < 1e4) return String(Math.round(n));
  const [k, u] = n < 1e8 ? [1e4, '万'] : [1e8, '亿'];
  const x = n / k;
  return (x < 10 ? Math.floor(x * 10) / 10 : Math.floor(x)) + u;
}
