// 天：一个大圆壳，颜色在着色器里画（渐变、日晕或月亮、云、星）。同一片天再缩成一圈小图，当作四周照过来的光和反光。
import { THREE, TIME } from './mat.js';

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uLow; uniform vec3 uGlow; uniform vec3 uSunDir; uniform vec3 uLit; uniform vec3 uDark; uniform vec3 uFloor;
uniform vec4 uCloud; // x 多少 y 软硬 z 大小 w 多亮
uniform float uTime; uniform float uDisk; uniform float uStars; uniform float uMoon; uniform float uEnv; uniform vec3 uFront;
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 c = mix(uLow, uMid, smoothstep(-0.02, 0.16, y));
  c = mix(c, uTop, smoothstep(0.1, 0.85, y));
  float s = max(dot(d, uSunDir), 0.0);
  c += uGlow * (pow(s, 5.0) * 0.2 + pow(s, 40.0) * 0.45);
  if (uStars > 0.0 && y > 0.0) {
    vec2 p = d.xz / (1.0 + y) * 60.0;
    vec2 i = floor(p), f = fract(p) - 0.5;
    float r = h(i);
    float tw = 0.6 + 0.4 * sin(uTime * (1.0 + r * 3.0) + r * 40.0);
    c += vec3(0.8, 0.88, 1.0) * uStars * tw * step(0.86, r) * smoothstep(0.12, 0.0, length(f - (vec2(h(i + 5.0), h(i + 9.0)) - 0.5) * 0.6)) * smoothstep(0.0, 0.3, y);
  }
  float body = smoothstep(0.99925, 0.99955, s);
  if (uMoon > 0.0) {
    // 月亮：几块灰斑
    vec3 u = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0))), v = cross(u, uSunDir);
    vec2 m = vec2(dot(d, u), dot(d, v)) * 34.0;
    body = smoothstep(0.99915, 0.99935, s);
    c = mix(c, uGlow * (1.5 + 0.5 * fbm(m * 2.0 + 4.0)) * uMoon, body);
  } else c += uGlow * body * uDisk;
  if (uCloud.x > 0.0) {
    vec2 p = d.xz / (max(y, 0.0) + 0.16) * uCloud.z + uTime * vec2(0.006, 0.002);
    vec2 w = p + vec2(fbm(p * 1.3), fbm(p * 1.3 + 9.0)) * 0.9;
    float k = fbm(w);
    float a = smoothstep(1.0 - uCloud.x, 1.0 - uCloud.x + uCloud.y, k) * smoothstep(0.0, 0.14, y);
    float lit = clamp((k - fbm(w + uSunDir.xz * 0.35)) * 3.2 + 0.55, 0.0, 1.0);
    // 亮暗分三层，像一笔笔铺上去的
    lit = mix(lit, floor(lit * 3.0 + 0.5) / 3.0, 0.55);
    c = mix(c, mix(uDark, uLit, lit) * uCloud.w + uGlow * pow(s, 12.0) * 0.4, a * 0.92);
  }
  if (uEnv > 0.5) {
    // 当光用的时候：脚下是被照亮的地；镜头这一侧补一片柔光，背着光的那面才不死黑
    c = mix(c, uFloor, smoothstep(0.03, -0.12, y));
    c += uFront * smoothstep(0.1, 0.9, dot(d, normalize(vec3(-0.35, 0.3, 1.0))));
  }
  else c = mix(c, uLow, smoothstep(0.0, -0.05, y));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const col = (h) => new THREE.Color(h);
export class Sky {
  constructor(renderer, scene) {
    this.r = renderer;
    this.scene = scene;
    const v = (x) => ({ value: x });
    this.u = {
      uTop: v(col(0)), uMid: v(col(0)), uLow: v(col(0)), uGlow: v(col(0)), uSunDir: v(new THREE.Vector3(0, 1, 0)), uLit: v(col(0)), uDark: v(col(0)), uFloor: v(col(0)),
      uCloud: v(new THREE.Vector4()), uTime: TIME, uDisk: v(0), uStars: v(0), uMoon: v(0), uEnv: v(0), uFront: v(col(0)),
    };
    const mk = (env) => new THREE.ShaderMaterial({
      uniforms: { ...this.u, uEnv: v(env) }, side: THREE.BackSide, depthWrite: false, depthTest: !env, fog: false, toneMapped: false,
      vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: FRAG,
    });
    const geo = new THREE.IcosahedronGeometry(1, 4);
    this.mesh = new THREE.Mesh(geo, mk(0));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 900; // 最后画，被挡住的地方不用算
    scene.add(this.mesh);
    this.envScene = new THREE.Scene();
    const inner = new THREE.Mesh(geo, mk(1));
    inner.frustumCulled = false;
    this.envScene.add(inner);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.made = new Map();
  }

  /** 换一片天。同一个场地只算一次。 */
  set(name, m) {
    const u = this.u, S = m.sky ?? {};
    u.uTop.value.set(S.top ?? m.top);
    u.uMid.value.set(S.mid ?? m.fog);
    u.uLow.value.set(m.fog);
    u.uGlow.value.set(S.glow ?? m.sun);
    u.uLit.value.set(S.lit ?? 0xffffff);
    u.uDark.value.set(S.dark ?? 0x9aa6b8);
    u.uFloor.value.set(m.bounce ?? 0x6b5d54).multiplyScalar(m.bounceK ?? 1);
    u.uFront.value.set(m.front?.[0] ?? 0xffffff).multiplyScalar(m.front?.[1] ?? 0);
    u.uCloud.value.set(...(S.cloud ?? [0, 0.2, 1, 1]));
    u.uSunDir.value.set(...(S.at ?? m.from)).normalize();
    u.uDisk.value = S.disk ?? 0;
    u.uStars.value = S.stars ?? 0;
    u.uMoon.value = S.moon ?? 0;
    if (!this.made.has(name)) {
      const was = this.r.getRenderTarget(), auto = this.r.shadowMap.autoUpdate;
      this.r.shadowMap.autoUpdate = false;
      this.made.set(name, this.pmrem.fromScene(this.envScene, 0.02, 0.1, 10, { size: 128 }).texture);
      this.r.shadowMap.autoUpdate = auto;
      this.r.setRenderTarget(was);
    }
    this.scene.environment = this.made.get(name);
  }
}
