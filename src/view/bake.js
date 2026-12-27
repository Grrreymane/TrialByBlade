// 表面的纹理：开场时在显卡上现画一套（石、木、布、铁、毛、岩、雪、泥），能无缝平铺，不用下载。
// 一层一种材料，都装在一张贴图数组里：rg 凹凸的朝向，b 粗糙度的深浅，a 颜色的深浅（0.5 是不变）。
// 最后一层是现成的噪声（r 一层，g 两层叠起来），云影、树影、青苔这些要用噪声的地方取它，比当场算省得多。
import * as THREE from 'three';

export const LAYER = { stone: 0, wood: 1, cloth: 2, metal: 3, fur: 4, rock: 5, snow: 6, soil: 7, noise: 8 };
/** 噪声那一层，一整张有几格。 */
export const NOISE_CELLS = 32;
const COUNT = 9;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uLayer;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p) { return vec2(h1(p + 3.7), h1(p.yx + 17.3)); }
// 有周期的噪声：per 是一整张图里有几格，边上接得起来
float vn(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(mod(i, per)), h1(mod(i + vec2(1.0, 0.0), per)), f.x), mix(h1(mod(i + vec2(0.0, 1.0), per)), h1(mod(i + vec2(1.0, 1.0), per)), f.x), f.y);
}
float fbm(vec2 u, float per) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * vn(u * per + float(i) * 7.0, vec2(per)); per *= 2.0; a *= 0.5; }
  return s / 0.97;
}
// 泰森多边形：x 到边的距离，y 这一块的随机数，zw 离块心的位置
vec4 cells(vec2 u, float per) {
  vec2 p = u * per, i = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  vec2 off = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 k = mod(i + g, vec2(per));
    vec2 r = g + 0.12 + 0.76 * h2(k) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h1(k + 91.0); off = -r; } else if (d < d2) d2 = d;
  }
  return vec4(sqrt(d2) - sqrt(d1), id, off);
}
// 笔触：顺着一个方向拉长的噪声。矩阵取整数，每个格点先折回同一张图里再取随机数，拉歪了边上照样接得起来
float stroke(vec2 u, mat2 m) {
  mat2 inv = inverse(m);
  vec2 p = m * u, i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 r;
  for (int k = 0; k < 4; k++) {
    vec2 c = i + vec2(float(k & 1), float(k >> 1));
    r[k] = h1(floor(m * (fract(inv * c + 1e-3) - 1e-3) + 0.5) + 200.0);
  }
  return mix(mix(r.x, r.y, f.x), mix(r.z, r.w, f.x), f.y);
}
float strokes(vec2 u) {
  return stroke(u, mat2(3.0, -14.0, 1.0, 22.0)) * 0.42 + stroke(u, mat2(5.0, 9.0, -2.0, 26.0)) * 0.36 + stroke(u, mat2(9.0, -31.0, 4.0, 47.0)) * 0.22;
}
// 返回 x 高低，y 颜色深浅，z 粗糙
vec3 surf(vec2 u) {
  if (uLayer < 0.5) { // 石：大块凿平的斜面，偶尔一道裂缝，砂眼
    vec2 w = u + (vec2(fbm(u, 4.0), fbm(u + 0.37, 4.0)) - 0.5) * 0.09;
    vec4 c = cells(w, 5.0);
    vec2 t1 = h2(vec2(c.y * 91.0, 3.0)) - 0.5;
    float planes = dot(c.zw, t1);
    float und = fbm(u, 3.0);
    vec4 k = cells(u + (vec2(fbm(u + 0.7, 6.0), fbm(u + 0.13, 6.0)) - 0.5) * 0.3, 2.0);
    float on = smoothstep(0.56, 0.66, vn(u * 3.0 + 1.5, vec2(3.0)));
    float crack = (1.0 - smoothstep(0.0, 0.02, k.x)) * on;
    vec4 pit = cells(u, 40.0);
    float hole = (1.0 - smoothstep(0.05, 0.26, length(pit.zw))) * step(0.84, pit.y);
    float grain = vn(u * 170.0, vec2(170.0)) * 0.6 + vn(u * 311.0, vec2(311.0)) * 0.4;
    float brush = strokes(u) - 0.5;
    float h = und * 0.55 + planes * 0.5 + brush * 0.16 - crack * 0.34 - hole * 0.12 + grain * 0.04;
    float tone = 0.5 + (und - 0.5) * 0.34 + (c.y - 0.5) * 0.16 + brush * 0.36 + (grain - 0.5) * 0.13 - crack * 0.26 - hole * 0.13;
    return vec3(h, tone, 0.5 + (und - 0.5) * 0.7 + brush * 0.4 + (grain - 0.5) * 0.3 + crack * 0.3);
  }
  if (uLayer < 1.5) { // 木：顺着 y 的木纹
    float warp = fbm(vec2(u.x, u.y), 3.0) - 0.5;
    float ring = u.x * 9.0 + warp * 1.6 + vn(vec2(u.x * 9.0, u.y * 2.0), vec2(9.0, 2.0)) * 0.9;
    float line = abs(fract(ring) - 0.5) * 2.0;
    float fine = vn(vec2(u.x * 128.0, u.y * 6.0), vec2(128.0, 6.0)), fib = vn(vec2(u.x * 256.0, u.y * 14.0), vec2(256.0, 14.0));
    float gap = 1.0 - smoothstep(0.0, 0.1, line);
    float h = fine * 0.12 + fib * 0.07 - gap * 0.16 + fbm(u, 4.0) * 0.25;
    return vec3(h, 0.5 + (fine - 0.5) * 0.3 + (fib - 0.5) * 0.2 - gap * 0.24 + warp * 0.4, 0.5 + (fine - 0.5) * 0.5 + gap * 0.3);
  }
  if (uLayer < 2.5) { // 布：经纬，加几道软褶
    vec2 q = u * 84.0 * 3.14159265 * 2.0;
    float over = step(0.0, sin(q.x) * sin(q.y));
    float weave = mix(abs(sin(q.x)), abs(sin(q.y)), over);
    float fold = fbm(u, 4.0);
    return vec3(fold * 0.9 + weave * 0.018, 0.5 + (strokes(u) - 0.5) * 0.34 + (fold - 0.5) * 0.3 + (weave - 0.6) * 0.1, 0.6 + (weave - 0.5) * 0.2);
  }
  if (uLayer < 3.5) { // 铁：拉丝、磕碰、手摸出来的亮斑
    float dent = fbm(u, 7.0), hair = vn(vec2(u.x * 6.0, u.y * 220.0), vec2(6.0, 220.0));
    float scr = smoothstep(0.86, 1.0, stroke(u, mat2(4.0, -60.0, 3.0, 90.0))) + smoothstep(0.9, 1.0, stroke(u, mat2(7.0, 70.0, -5.0, 88.0)));
    return vec3(dent * 0.35 + hair * 0.02 - scr * 0.03, 0.5 + (dent - 0.5) * 0.5 + (hair - 0.5) * 0.14 + scr * 0.1, 0.5 + (dent - 0.5) * 1.3 + (hair - 0.5) * 0.25 + scr * 0.25);
  }
  if (uLayer < 4.5) { // 毛和皮：一撮一撮的笔触
    float s = strokes(u), t = stroke(u, mat2(13.0, -52.0, 6.0, 71.0));
    return vec3(s * 0.5 + t * 0.14, 0.5 + (s - 0.5) * 0.52 + (t - 0.5) * 0.2, 0.7);
  }
  if (uLayer < 5.5) { // 岩、树皮：大块的断面
    vec2 w = u + (vec2(fbm(u, 4.0), fbm(u + 0.4, 4.0)) - 0.5) * 0.12;
    vec4 a = cells(w, 6.0), b = cells(w + 0.3, 15.0);
    vec2 ta = h2(vec2(a.y * 77.0, 5.0)) - 0.5, tb = h2(vec2(b.y * 39.0, 6.0)) - 0.5;
    float lay = vn(vec2(u.x * 3.0, u.y * 26.0), vec2(3.0, 26.0));
    float h = dot(a.zw, ta) * 1.3 + dot(b.zw, tb) * 0.55 + fbm(u, 5.0) * 0.8 + lay * 0.16;
    return vec3(h, 0.5 + (a.y - 0.5) * 0.22 + (b.y - 0.5) * 0.12 + (fbm(u, 6.0) - 0.5) * 0.4 + (lay - 0.5) * 0.18, 0.6 + (b.y - 0.5) * 0.3);
  }
  if (uLayer < 6.5) { // 雪：软软的起伏，细碎的颗粒
    float d = fbm(u, 3.0), g = vn(u * 256.0, vec2(256.0));
    return vec3(d * 1.1 + g * 0.05, 0.5 + (d - 0.5) * 0.3 + (g - 0.5) * 0.06, 0.55 + (g - 0.5) * 0.8);
  }
  // 泥、青苔：疙疙瘩瘩
  float d = fbm(u, 8.0);
  vec4 c = cells(u + (vec2(fbm(u, 9.0), fbm(u + 0.4, 9.0)) - 0.5) * 0.08, 24.0);
  float lump = 1.0 - smoothstep(0.0, 0.9, length(c.zw));
  return vec3(d * 0.8 + lump * 0.3, 0.5 + (d - 0.5) * 0.7 + (c.y - 0.5) * 0.25 + (lump - 0.5) * 0.2, 0.75);
}
// 先只算高低、深浅、粗糙：高低拆成两截存，够细
void main() {
  if (uLayer > 7.5) {
    float a = vn(vUv * 32.0, vec2(32.0)), b = vn(vUv * 32.0 + 11.0, vec2(32.0)), c = vn(vUv * 64.0 + 5.0, vec2(64.0));
    gl_FragColor = vec4(a, b * 0.6 + c * 0.4, b, c);
    return;
  }
  vec3 s = surf(vUv);
  float k = clamp((s.x + 2.0) / 6.0, 0.0, 1.0) * 65535.0, hi = floor(k / 256.0);
  gl_FragColor = vec4(hi / 255.0, floor(k - hi * 256.0) / 255.0, clamp(s.z, 0.0, 1.0), clamp(s.y, 0.0, 1.0));
}`;
// 再由高低差得出朝向：左右上下各取一格，不用把花样重算四遍
const TURN = /* glsl */ `
precision highp float;
uniform sampler2D uRaw; uniform float uLayer; uniform int uSize;
vec4 raw(ivec2 d) { return texelFetch(uRaw, (ivec2(gl_FragCoord.xy) + d) & (uSize - 1), 0); }
float high(ivec2 d) { vec4 r = raw(d); return (r.r * 65280.0 + r.g * 255.0) / 65535.0 * 6.0; }
void main() {
  vec4 r = raw(ivec2(0));
  if (uLayer > 7.5) { gl_FragColor = r; return; }
  vec2 n = -vec2(high(ivec2(1, 0)) - high(ivec2(-1, 0)), high(ivec2(0, 1)) - high(ivec2(0, -1))) * float(uSize) * 0.0275;
  gl_FragColor = vec4(n / sqrt(1.0 + dot(n, n)) * 0.5 + 0.5, r.b, r.a);
}`;

/** 全场共用的那一张。没画之前是空的，材质编译时已经能引用。 */
export const SURF = { value: null };

/**
 * 备好画具，返回一个“画”的函数：程序先交给驱动去编，不等它，第一帧之前再真正画。
 * size：一层多大（2 的整数次方）。anisotropy：斜着看的时候有多清楚。
 */
export function bakeSurfaces(renderer, size = 512, anisotropy = 2) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, COUNT, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy });
  const raw = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
  const uLayer = { value: 0 };
  const draw = pass(FRAG, { uLayer }), turn = pass(TURN, { uLayer, uRaw: { value: raw.texture }, uSize: { value: size } });
  const quads = [draw, turn].map((m) => {
    const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    q.frustumCulled = false;
    s.add(q);
    return s;
  });
  const into = (fn) => {
    const was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    fn();
    renderer.setRenderTarget(was);
    renderer.shadowMap.autoUpdate = auto;
  };
  into(() => { renderer.setRenderTarget(raw); for (const q of quads) renderer.compile(q, cam); });
  SURF.value?.dispose?.();
  SURF.value = rt.texture;
  return () => into(() => {
    for (let i = 0; i < COUNT; i++) {
      uLayer.value = i;
      renderer.setRenderTarget(raw);
      renderer.render(quads[0], cam);
      rt.texture.mipmapsAutoUpdate = i === COUNT - 1; // 最后一层画完再算小图，算一次就够
      renderer.setRenderTarget(rt, i);
      renderer.render(quads[1], cam);
    }
    for (const x of [draw, turn, raw, ...quads.map((q) => q.children[0].geometry)]) x.dispose();
  });
}
