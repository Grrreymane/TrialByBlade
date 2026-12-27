// 后期：环境光遮蔽（高画质）、泛光、远近虚化、调色。一共就一个场景缓冲加几张小图，不用 EffectComposer。
import { THREE } from './mat.js';

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform float uCut;
vec3 pick(vec2 o) {
  vec3 c = min(texture2D(tMap, vUv + o * uTexel).rgb, vec3(12.0));
  if (uCut > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uCut, uCut + 0.6, l); }
  return c;
}
void main() {
  vec3 c = pick(vec2(0.0)) * 4.0;
  c += pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0));
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform sampler2D tAdd; uniform vec2 uTexel; uniform float uAdd;
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(tMap, vUv + uTexel * vec2(-2.0, 0.0)).rgb + texture2D(tMap, vUv + uTexel * vec2(2.0, 0.0)).rgb;
  c += texture2D(tMap, vUv + uTexel * vec2(0.0, -2.0)).rgb + texture2D(tMap, vUv + uTexel * vec2(0.0, 2.0)).rgb;
  c += 2.0 * (texture2D(tMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tMap, vUv + uTexel * vec2(1.0, 1.0)).rgb);
  c += 2.0 * (texture2D(tMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tMap, vUv + uTexel * vec2(1.0, -1.0)).rgb);
  gl_FragColor = vec4(c / 12.0 + texture2D(tAdd, vUv).rgb * uAdd, 1.0);
}`;

const AO = /* glsl */ `
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uProj; uniform mat4 uProjInv; uniform vec2 uSize;
vec3 viewAt(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float rnd(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec3 P = viewAt(vUv);
  vec2 px = 1.0 / uSize;
  vec3 dx1 = viewAt(vUv + vec2(px.x, 0.0)) - P, dx2 = P - viewAt(vUv - vec2(px.x, 0.0));
  vec3 dy1 = viewAt(vUv + vec2(0.0, px.y)) - P, dy2 = P - viewAt(vUv - vec2(0.0, px.y));
  vec3 N = normalize(cross(abs(dx1.z) < abs(dx2.z) ? dx1 : dx2, abs(dy1.z) < abs(dy2.z) ? dy1 : dy2));
  float R = 0.55;
  float rad = R * uProj[1][1] * 0.5 / -P.z;
  float a0 = rnd(gl_FragCoord.xy) * 6.2832;
  float occ = 0.0;
  for (int i = 0; i < 12; i++) {
    float k = (float(i) + 0.5) / 12.0;
    float a = a0 + float(i) * 2.39996;
    vec2 uv = vUv + vec2(cos(a) * uSize.y / uSize.x, sin(a)) * rad * sqrt(k);
    vec3 D = viewAt(uv) - P;
    float l2 = dot(D, D);
    float nd = dot(D, N) - 0.035;
    occ += max(nd, 0.0) / (sqrt(l2) + 0.02) * (1.0 - smoothstep(0.0, R * R * 2.2, l2));
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - occ / 12.0 * 2.6, 0.0, 1.0)), 1.0);
}`;

const SOFT = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;
void main() {
  float s = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) s += texture2D(tMap, vUv + (vec2(float(x), float(y)) + 0.5) * uTexel).r;
  gl_FragColor = vec4(vec3(s / 16.0), 1.0);
}`;

const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tMap; uniform sampler2D tBloom; uniform sampler2D tSoft; uniform sampler2D tAo;
uniform float uBloom; uniform float uAo; uniform float uTilt; uniform vec2 uBand; uniform float uVig; uniform float uTime; uniform float uDrain; uniform float uGrain;
uniform vec3 uLow; uniform vec3 uHigh; uniform float uSat; uniform float uContrast; uniform float uExposure; uniform vec4 uFlash; uniform vec3 uInk;
uniform vec2 uPx; uniform vec4 uWave; uniform float uShift; uniform vec3 uRush;
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
float grey(vec2 o) { return dot(min(texture2D(tMap, vUv + o * uPx).rgb, vec3(1.5)), vec3(0.3, 0.6, 0.1)); }
// 只压高光：0.76 以下原样，往上慢慢收，过亮的地方往白里去
vec3 neutral(vec3 color) {
  float s = 0.76;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < s) return color;
  float d = 1.0 - s;
  float p = 1.0 - d * d / (peak + d - s);
  color *= p / peak;
  return mix(color, vec3(p), 1.0 - 1.0 / (0.15 * (peak - p) + 1.0));
}
void main() {
  float asp = uPx.y / uPx.x;
  vec2 uv = vUv;
  float shift = uShift;
  if (uWave.w > 0.004) {
    // 空气震开一圈：圈上的画面往外折一下
    vec2 d = (vUv - uWave.xy) * vec2(asp, 1.0);
    float l = length(d) + 1e-4, b = exp(-pow((l - uWave.z) / 0.05, 2.0)) * uWave.w;
    uv -= d / l / vec2(asp, 1.0) * b * 0.034;
    shift += b * 0.9;
  }
  vec3 c = texture2D(tMap, uv).rgb;
  if (shift > 0.01) {
    vec2 o = (vUv - 0.5) * shift * 0.011;
    c = vec3(texture2D(tMap, uv + o).r, c.g, texture2D(tMap, uv - o).b);
  }
  if (uRush.z > 0.01) {
    // 冲起来的时候，四周朝着人拉出一道道
    vec2 d = uRush.xy - vUv;
    float k = uRush.z * smoothstep(0.24, 0.95, length(d * vec2(asp, 1.0))) * 0.011, j = h(gl_FragCoord.xy);
    for (int i = 0; i < 6; i++) c += texture2D(tMap, uv + d * (float(i) + j) * k).rgb;
    c /= 7.0;
  }
  if (uAo > 0.0) c *= mix(vec3(1.0), mix(vec3(0.16, 0.12, 0.16), vec3(1.0), texture2D(tAo, vUv).r), uAo);
  float t = smoothstep(0.0, 1.0, max(uBand.x - vUv.y, vUv.y - uBand.y) / 0.2) * uTilt;
  if (t > 0.0) c = mix(c, texture2D(tSoft, vUv).rgb, t);
  c += texture2D(tBloom, vUv).rgb * uBloom;
  c = neutral(c * uExposure);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  c = mix(vec3(0.42), c, uContrast);
  c *= mix(uLow, uHigh, smoothstep(0.05, 0.75, l));
  vec2 q = vUv - 0.5;
  c *= 1.0 - uVig * smoothstep(0.18, 0.78, dot(q, q) * 2.0);
  if (uDrain > 0.0) {
    // 褪成水墨：四五层墨色、勾边、纸纹，只留朱砂那种红
    float g = dot(c, vec3(0.3, 0.6, 0.1));
    vec2 px = gl_FragCoord.xy;
    float paper = n(px * 0.35) * 0.5 + n(px * 0.9) * 0.3 + n(px * vec2(0.05, 0.4)) * 0.2;
    float t = smoothstep(0.02, 0.5, g + (n(px * 0.02) - 0.5) * 0.05);
    t = mix(t, floor(t * 4.0 + 0.5) / 4.0, 0.6);
    float gx = grey(vec2(1.5, 0.0)) - grey(vec2(-1.5, 0.0)), gy = grey(vec2(0.0, 1.5)) - grey(vec2(0.0, -1.5));
    t *= 1.0 - 0.85 * smoothstep(0.16, 0.6, sqrt(gx * gx + gy * gy) / (g + 0.2));
    t = t * (0.93 + 0.07 * paper) * (1.0 - 0.75 * smoothstep(0.3, 0.85, dot(q, q) * 2.0 + (n(px * 0.012) - 0.5) * 0.35));
    vec3 ink = mix(uInk, vec3(0.93, 0.89, 0.8), t);
    float red = smoothstep(0.25, 0.13, max(c.g, c.b) / (c.r + 0.001)) * smoothstep(0.1, 0.3, c.r);
    ink = mix(ink, vec3(0.86, 0.09, 0.03) * (0.55 + g), red);
    c = mix(c, ink, uDrain);
  }
  c = mix(c, uFlash.rgb, uFlash.a);
  c = max(c, 0.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * uGrain;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    const mk = (frag, u) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, toneMapped: false });
    const v2 = () => new THREE.Vector2();
    this.down = mk(DOWN, { tMap: null, uTexel: v2(), uCut: 0 });
    this.up = mk(UP, { tMap: null, tAdd: null, uTexel: v2(), uAdd: 1 });
    this.ao = mk(AO, { tDepth: null, uProj: new THREE.Matrix4(), uProjInv: new THREE.Matrix4(), uSize: v2() });
    this.soft = mk(SOFT, { tMap: null, uTexel: v2() });
    this.final = mk(FINAL, {
      tMap: null, tBloom: null, tSoft: null, tAo: null, uBloom: 0.5, uAo: 0, uTilt: 0, uBand: new THREE.Vector2(0.18, 0.8), uVig: 0.3, uTime: 0, uDrain: 0, uGrain: 0.018,
      uLow: new THREE.Vector3(1, 1, 1), uHigh: new THREE.Vector3(1, 1, 1), uSat: 1.04, uContrast: 1.05, uExposure: 1, uFlash: new THREE.Vector4(1, 1, 1, 0), uInk: new THREE.Vector3(0.035, 0.03, 0.036),
      uPx: v2(), uWave: new THREE.Vector4(0.5, 0.5, 0, 0), uShift: 0, uRush: new THREE.Vector3(0.5, 0.5, 0),
    });
    this.u = this.final.uniforms;
    this.rts = [];
  }

  resize(w, h, q) {
    this.free();
    const rt = (ww, hh, o = {}) => {
      const t = new THREE.WebGLRenderTarget(Math.max(1, Math.round(ww)), Math.max(1, Math.round(hh)), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
      this.rts.push(t);
      return t;
    };
    this.q = q;
    this.main = rt(w, h, { depthBuffer: true, samples: q.msaa });
    this.u.uPx.value.set(1 / this.main.width, 1 / this.main.height);
    if (q.ao) {
      this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      this.aoA = rt(w / 2, h / 2, { type: THREE.UnsignedByteType });
      this.aoB = rt(w / 2, h / 2, { type: THREE.UnsignedByteType });
    }
    this.half = rt(w / 2, h / 2);
    this.quart = rt(w / 4, h / 4);
    this.quartB = rt(w / 4, h / 4);
    this.chain = [];
    for (let k = 4; k <= 32; k *= 2) this.chain.push([rt(w / k, h / k), rt(w / k, h / k)]);
  }

  free() {
    for (const t of this.rts) { t.depthTexture?.dispose(); t.dispose(); }
    this.rts = [];
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }

  render(scene, camera, time) {
    const { r, u, q } = this;
    r.setRenderTarget(this.main);
    r.clear();
    r.render(scene, camera);
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    if (q.ao) {
      const a = this.ao.uniforms;
      a.tDepth.value = this.main.depthTexture;
      a.uProj.value.copy(camera.projectionMatrix);
      a.uProjInv.value.copy(camera.projectionMatrixInverse);
      a.uSize.value.set(this.aoA.width, this.aoA.height);
      this.pass(this.ao, this.aoA);
      this.soft.uniforms.tMap.value = this.aoA.texture;
      this.soft.uniforms.uTexel.value.set(1 / this.aoA.width, 1 / this.aoA.height);
      this.pass(this.soft, this.aoB);
    }
    const shrink = (from, to, cut = 0) => {
      const d = this.down.uniforms;
      d.tMap.value = from.texture;
      d.uTexel.value.set(1 / from.width, 1 / from.height);
      d.uCut.value = cut;
      this.pass(this.down, to);
    };
    shrink(this.main, this.half);
    shrink(this.half, this.quart);
    // 泛光：只取亮的地方，一路缩小再一路放大叠回来
    shrink(this.half, this.chain[0][0], 0.85);
    for (let i = 1; i < this.chain.length; i++) shrink(this.chain[i - 1][0], this.chain[i][0]);
    let from = this.chain[this.chain.length - 1][0];
    const p = this.up.uniforms;
    for (let i = this.chain.length - 2; i >= 0; i--) {
      p.tMap.value = from.texture;
      p.tAdd.value = this.chain[i][0].texture;
      p.uTexel.value.set(1 / from.width, 1 / from.height);
      p.uAdd.value = 0.8;
      this.pass(this.up, this.chain[i][1]);
      from = this.chain[i][1];
    }
    // 虚化用的那张：再糊一点
    p.tMap.value = this.quart.texture;
    p.tAdd.value = this.quart.texture;
    p.uTexel.value.set(1 / this.quart.width, 1 / this.quart.height);
    p.uAdd.value = 0;
    this.pass(this.up, this.quartB);
    r.shadowMap.autoUpdate = auto;
    u.tMap.value = this.main.texture;
    u.tBloom.value = from.texture;
    u.tSoft.value = this.quartB.texture;
    u.tAo.value = q.ao ? this.aoB.texture : null;
    u.uAo.value = q.ao ? 0.75 : 0;
    u.uTime.value = time % 10;
    this.pass(this.final, null);
  }
}
