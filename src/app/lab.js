// 看人物：lab.html?who=lou,qiang&a=300&zoom=1&guard=1&clip=slash&t=0　　看现画的纹理：lab.html?surf=shade 或 surf=tone
import { THREE } from '../view/mat.js';
import { Stage } from '../view/stage.js';
import { artReady } from '../view/beast_art.js';
import { make, LOOKS } from '../view/cast.js';
import { Animator } from '../view/animator.js';
import { CLIPS, sampleClip } from '../view/poses.js';
import { matte, solid } from '../view/mat.js';
import { bakeSurfaces, SURF } from '../view/bake.js';
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);

/** 纹理一层层摊开：四列两行，每层铺 1.35 遍，看得见接缝。 */
function surfaces(tone) {
  const r = new THREE.WebGLRenderer();
  r.setSize(1600, 800);
  document.getElementById('app').append(r.domElement);
  bakeSurfaces(r);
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
  stage.setMood({ sun: 0xffe9cf, power: 3.0, from: [-9, 13, 8], sky: 0xdfe6f2, ground: 0x8d7d74, fill: 1.9, fog: 0xa3928b, back: 0xa3928b, near: 60, far: 90, vig: 0.1, contrast: 1, sat: 1 });
  await artReady;
  stage.scene.add(solid(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), matte(0xa3928b), { cast: false }));
  const who = (q.get('who') ?? Object.keys(LOOKS).slice(3).join(',')).split(',');
  const cols = num('cols', Math.min(6, who.length));
  const gap = num('gap', 2.2), row = num('row', 2.6);
  const rows = Math.ceil(who.length / cols);
  who.forEach((k, i) => {
    const f = make(k);
    f.root.position.set(((i % cols) - (Math.min(cols, who.length) - 1) / 2) * gap, 0, (Math.floor(i / cols) - (rows - 1) / 2) * row);
    f.root.rotation.y = (num('a', 300) * Math.PI) / 180;
    stage.scene.add(f.root);
    const an = new Animator(f);
    if (q.get('guard')) an.guard(0);
    an.update(0.3);
    if (q.get('clip')) f.setPose(sampleClip(f.style, CLIPS[f.style][q.get('clip')], num('t', 0), {}), 0);
  });
  stage.pitch = num('pitch', 40);
  stage.place(new THREE.Vector3(0, num('y', 0.9), 0), num('dist', 26) / num('zoom', 1));
  stage.sun.shadow.camera.left = -9; stage.sun.shadow.camera.right = 9; stage.sun.shadow.camera.top = 9; stage.sun.shadow.camera.bottom = -9;
  stage.sun.shadow.camera.updateProjectionMatrix();
  stage.render();
  window.__ready = true;
}

if (q.has('surf')) surfaces(q.get('surf') === 'tone');
else await people();
