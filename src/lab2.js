import { THREE } from './view2/mat.js';
import { Stage } from './view2/stage.js';
import { buildGround, Marks } from './view2/ground.js';
import { artReady } from './view2/beast_art.js';
import { make } from './view2/cast.js';
import { Animator } from './view2/animator.js';
import { board } from './game/hex.js';
import { planFor, START } from './game/plans.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const stage = new Stage(document.getElementById('app'), q.get('q') ?? 'high');
stage.setMood({ sun: 0xffe9cf, power: num('sun', 3.0), from: [-9, 13, 8], sky: 0xdfe6f2, ground: 0x8d7d74, fill: num('fill', 1.9), fog: 0xb9aaa2, back: 0xb9aaa2, near: 6, far: 40, cloud: 0.16, vig: 0.22, contrast: 1.0, sat: 1.0 });
await artReady;
const B = board(8, 5);
const p = planFor('battle', 0, 2, 0, { rng: 12345 });
const pal = { stone: [0xa3928b, 0xa08f89, 0xa7968e], outer: [0x95857f, 0x8f807a, 0x998a83, 0x92847c], soil: 0x75675f, moss: [0x84875a, 0x8c8c5e, 0x7c8054], mossy: 0.4 };
const g = buildGround(B, p.terr, pal, 7);
stage.board.add(g.group);
const marks = new Marks(g.polys);
stage.board.add(marks.mesh);
marks.set(START, { line: 0x74d4d2, la: 0.9, width: 0.05 });
for (const c of [18, 19, 25]) marks.set(c, { fill: 0xb5412f, fa: 0.34, hatch: 1, line: 0xb5412f, la: 0.5 });
for (const c of [10, 11, 12]) marks.set(c, { fill: 0x7fd6cf, fa: 0.32, line: 0xa9efe8, la: 0.9 });
marks.update(10, 0);
const who = [['tiger', START, 0], ['wolf', 20, 180], ['fox', 14, 200], ['wolf', 26, 150], ['fox', 5, 220], ['tiger', 29, 170]];
for (const [k, c, a] of who) {
  const f = make(k);
  f.root.position.set(B.x[c], 0, B.z[c]);
  f.root.rotation.y = (a * Math.PI) / 180;
  stage.board.add(f.root);
  const an = new Animator(f);
  an.update(0.016);
}
if (q.has('focus')) { const c = num('focus', 16); stage.push(new THREE.Vector3(B.x[c], 0.8, B.z[c]), num('zoom', 2)); stage.focus.on = 1; stage.fit.target.lerp(stage.focus.to, 1); }
const t0 = performance.now();
stage.tick(0.016);
stage.render();
window.__ms = performance.now() - t0;
window.__ready = true;
console.log('ms', window.__ms);
