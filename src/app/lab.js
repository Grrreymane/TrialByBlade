// 看人物：lab.html?who=lou,qiang&a=300&zoom=1&guard=1&clip=slash&t=0（加 place=yard 就站到那个场地里）　　看现画的纹理：lab.html?surf=shade 或 surf=tone
import { THREE } from '../view/mat.js';
import { Stage } from '../view/stage.js';
import { make, LOOKS } from '../view/cast.js';
import { Animator } from '../view/animator.js';
import { CLIPS, sampleClip } from '../view/poses.js';
import { matte, solid } from '../view/mat.js';
import { bakeSurfaces, SURF } from '../view/bake.js';
import { SCENES, buildScene } from '../view/scenes.js';
import { buildGround } from '../view/ground.js';
import { board } from '../game/hex.js';
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);

/** 纹理一层层摊开：四列两行，每层铺 1.35 遍，看得见接缝。 */
function surfaces(tone) {
  const r = new THREE.WebGLRenderer();
  r.setSize(1600, 800);
  document.getElementById('app').append(r.domElement);
  bakeSurfaces(r)();
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { t: SURF },
    vertexShader: 'out vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp sampler2DArray; in vec2 v; out vec4 o; uniform sampler2DArray t;
      void main() {
        vec2 g = vec2(v.x, 1.0 - v.y) * vec2(4.0, 2.0);
        vec4 s = texture(t, vec3(fract(g) * 1.35, floor(g.x) + 4.0 * floor(g.y)));
        vec3 n = normalize(vec3(s.xy * 2.0 - 1.0, 1.0));
        o = vec4(${tone ? 'vec3(s.a)' : 'vec3(0.62, 0.56, 0.52) * s.a * 2.0 * (0.25 + 1.1 * max(dot(n, normalize(vec3(-0.5, 0.6, 0.55))), 0.0))'}, 1.0);
      }`,
  });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  o.frustumCulled = false;
  const s = new THREE.Scene();
  s.add(o);
  r.render(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  window.__ready = true;
}

async function people() {
  const stage = new Stage(document.getElementById('app'), 'high');
  const place = q.get('place');
  if (place) {
    const env = buildScene(place, stage), B = board(8, 5);
    env.layout([7.5, 4.2]);
    stage.scene.add(env.group, buildGround(B, new Array(B.n).fill(0), env.pal, 21).group);
  } else {
    const flat = 0xa3928b; // art=1：照设计稿打光：灰底，光从左上前方来，不加别的颜色
    const art = q.get('art') && { sun: 0xfff1f0, power: 3.2, from: [-5, 8, 7], fill: 0.86, bounce: 0x9a8a82, front: [0xffffff, 0], sky: { top: flat, mid: flat, glow: flat, at: [0, 3, -14], disk: 0, cloud: [0, 0, 0, 0], lit: flat, dark: flat }, fog: flat, sunFog: [flat, 0], rim: [0xffffff, 0.1], pen: [0, 0, 0], contrast: 1.06, sat: 1.16, bloom: 0, exposure: 1, key: [0xffffff, 0.2], low: [1, 1, 1], high: [1, 1, 1] };
    stage.setMood({ ...SCENES.yard.mood, near: 60, far: 90, cloud: 0, leaf: 0, vig: 0.1, ...art }, 'yard');
    if (!art) stage.scene.add(solid(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), matte(0xa3928b), { cast: false }));
  }
  const who = (q.get('who') ?? Object.keys(LOOKS).slice(3).join(',')).split(',');
  const cols = num('cols', Math.min(6, who.length));
  const gap = num('gap', 2.2), row = num('row', 2.6);
  const rows = Math.ceil(who.length / cols);
  who.forEach((k, i) => {
    const f = make(k);
    const r = Math.floor(i / cols), n = Math.min(cols, who.length - r * cols); // 每一排各自居中，后排的从前排的空当里露出来
    f.root.position.set(((i % cols) - (n - 1) / 2) * gap, 0, (r - (rows - 1) / 2) * row);
    f.root.rotation.y = (num('a', 300) * Math.PI) / 180;
    stage.scene.add(f.root);
    if (q.get('rest')) return; // rest=1：不摆姿势，捏的时候什么样就什么样
    const an = new Animator(f);
    if (q.get('guard')) an.guard(0);
    an.update(0.3);
    if (q.get('clip')) f.setPose(sampleClip(f.style, CLIPS[f.style][q.get('clip')], num('t', 0), {}), 0);
  });
  stage.pitch = num('pitch', 40);
  stage.camera.fov = num('fov', 24);
  stage.place(new THREE.Vector3(num('x', 0), num('y', 0.9), 0), num('dist', 26) / num('zoom', 1));
  stage.scene.fog.near = num('dist', 26) + 8;
  stage.scene.fog.far = num('dist', 26) + 66;
  stage.sun.shadow.camera.left = -9; stage.sun.shadow.camera.right = 9; stage.sun.shadow.camera.top = 9; stage.sun.shadow.camera.bottom = -9;
  stage.sun.shadow.camera.updateProjectionMatrix();
  await stage.prepare();
  stage.render();
  window.__ready = true;
}

if (q.has('surf')) surfaces(q.get('surf') === 'tone');
else await people();
window.__lab = { make, LOOKS, CLIPS, sampleClip }; // 给检查姿势的脚本用
