// 搭界面用的小工具：h('div.card', {onclick}, 子节点...)。
export function h(spec, props, ...kids) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props !== null && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { // 数字 0 也是内容
    kids.unshift(props);
    props = null;
  }
  for (const k in props ?? {}) {
    const v = props[k];
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  add(el, kids);
  return el;
}

export function add(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** 一段 SVG 文本变成节点。 */
export function svg(markup, cls = '') {
  const box = document.createElement('div');
  box.innerHTML = markup.trim();
  const el = box.firstChild;
  if (cls) el.setAttribute('class', cls);
  return el;
}
