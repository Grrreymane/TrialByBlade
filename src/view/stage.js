// 台子：渲染器、镜头、灯、画质。棋盘放在 this.board 里（竖屏时整块转 90°，长边朝上）；场景的摆设跟着镜头，不跟棋盘。
import { THREE, TIME, CLOUD, AIR, ART_SELF, setLevel } from './mat.js';
import { bakeSurfaces } from './bake.js';
import { Sky } from './sky.js';
import { Post } from './post.js';


export const QUALITY = {
  high: { name: '高', dpr: 2, shadow: 4096, msaa: 4, ao: true, post: true, dust: 1, level: 2, rich: 1 },
  mid: { name: '中', dpr: 1.5, shadow: 2048, msaa: 4, ao: false, post: true, dust: 0.6, level: 1, rich: 0.75 },
  low: { name: '低', dpr: 1.1, shadow: 1024, msaa: 0, ao: false, post: false, dust: 0.3, level: 0, rich: 0.5 },
};

const HX = 6.93, HZ = 4; // 棋盘半长、半宽
const FOV = 24; // 下棋时的镜头：很长，几乎不变形。过场另给
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Stage {
  constructor(host, quality = 'mid') {
    this.host = host;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: quality !== 'high', powerPreference: 'high-performance', alpha: false }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    r.domElement.className = 'gl';
    host.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    // 点灯永远是这两盏（加上特效那盏一共三盏），谁要用谁来领：灯的数目一变，所有材质都得重新编译，会卡一下
    this.lamps = [0, 1].map(() => new THREE.PointLight(0xffa04e, 0, 7.5, 1.6));
    this.scene.add(this.sun, this.sun.target, ...this.lamps);
    this.bake = bakeSurfaces(r, 512, quality === 'high' ? 4 : quality === 'mid' ? 2 : 1);
    this.sky = new Sky(r, this.scene);
    this.board = new THREE.Group();
    this.scene.add(this.board);
    this.post = new Post(r);
    this.time = 0;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches; // 系统里设了“减少动态效果”：镜头不飞
    this.scale = 1; // 时间快慢
    this.hold = 0; // 顿帧
    this.trauma = 0;
    this.ripple = { x: 0.5, y: 0.5, r: 0, k: 0 }; // 空气震开的那一圈
    this.dash = { at: new THREE.Vector3(), k: 0, want: 0 }; // 冲刺时四周拉出的线
    this.focus = { on: 0, want: 0, at: new THREE.Vector3(), to: new THREE.Vector3(), zoom: 1.3 };
    this.fit = { dist: 30, target: new THREE.Vector3() };
    this.pitch = 50;
    this.updates = new Set();
    this.setQuality(quality);
  }

  setQuality(name) {
    this.quality = name;
    this.q = QUALITY[name];
    setLevel(this.q.level);
    const m = this.sun.shadow;
    if (m.mapSize.x !== this.q.shadow) {
      m.mapSize.set(this.q.shadow, this.q.shadow);
      m.map?.dispose();
      m.map = null;
    }
    this.resize();
  }

  /**
   * 场地的光。sun 颜色、power 多亮、from 从哪来；sky 天（见 sky.js）；bounce 地面反上来的颜色；fill 四周的光多亮；
   * fog、near、far 雾；sunFog 朝太阳那边的雾；mist 贴地的薄雾；rim 轮廓光；key 专门照人的灯；pen 影子的边；cloud、leaf 云影和树影；其余是调色。
   */
  setMood(m, name = 'x') {
    this.mood = m;
    this.sun.color.set(m.sun);
    this.sun.intensity = m.power;
    this.sun.position.set(...m.from).multiplyScalar(1.6);
    this.sky.set(name, m);
    this.scene.environmentIntensity = m.fill;
    this.scene.fog = new THREE.Fog(m.fog, 1, 100);
    AIR.sunDir.value.set(...m.from).normalize();
    AIR.look.value.set(...(m.sky?.at ?? m.from)).normalize();
    AIR.sunFog.value.set(...new THREE.Color(m.sunFog?.[0] ?? m.sun).toArray(), m.sunFog?.[1] ?? 0);
    AIR.rim.value.set(m.rim?.[0] ?? 0x8899bb).multiplyScalar(m.rim?.[1] ?? 1);
    AIR.key.value.set(m.key?.[0] ?? 0xffffff).multiplyScalar(m.key?.[1] ?? 0.4);
    AIR.pen.value.setRGB(...(m.pen ?? [0.14, 0.03, -0.05]));
    AIR.mist.value.set(...(m.mist ?? [1, 0]));
    CLOUD.power.value = m.cloud ?? 0;
    CLOUD.leaf.value = m.leaf ?? 0;
    const u = this.post.u;
    u.uLow.value.set(...(m.low ?? [1, 1, 1]));
    u.uHigh.value.set(...(m.high ?? [1, 1, 1]));
    u.uBloom.value = m.bloom ?? 0.35;
    u.uVig.value = m.vig ?? 0.34;
    u.uSat.value = m.sat ?? 1.04;
    u.uContrast.value = m.contrast ?? 1.05;
    u.uExposure.value = m.exposure ?? 1;
    AIR.far.value.set(m.farTint ?? 0xffffff);
    AIR.beam.value = m.beam ?? 1;
    AIR.dust.value.set(m.dustTint ?? 0xffffff);
    AIR.grade.value.set(m.contrast ?? 1.05, m.sat ?? 1.04, m.exposure ?? 1);
    ART_SELF.value = m.self ?? 0.2;
    this.resize();
  }

  /** 领一盏灯挂到 parent 上。 */
  light(i, parent, at, { color = 0xffa04e, power = 16, far = 7.5 } = {}) {
    const l = this.lamps[i];
    parent.add(l);
    l.position.set(...at);
    l.color.set(color);
    l.intensity = power;
    l.distance = far;
    return l;
  }
  /** 灯都还回来、灭掉。 */
  unlight() { for (const l of this.lamps) { this.scene.add(l); l.intensity = 0; } }

  get portrait() { return this.w / this.h < 0.95; }

  resize() {
    const w = (this.w = this.host.clientWidth || 1280), h = (this.h = this.host.clientHeight || 720);
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.dpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.board.rotation.y = this.portrait ? Math.PI / 2 : 0;
    this.board.updateMatrixWorld(true);
    if (this.q.post) this.post.resize(Math.round(w * dpr), Math.round(h * dpr), this.q);
    else this.post.free();
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.frameBoard();
    this.onLayout?.();
  }

  /** 棋盘在画面里的半宽、半深（竖屏时对调）。 */
  get half() { return this.portrait ? [HZ, HX] : [HX, HZ]; }

  /** 找一个镜头位置：整块棋盘（连同人的头顶）正好放进界面留出来的那块地方。 */
  frameBoard() {
    const cam = this.camera;
    cam.fov = FOV;
    const [hx, hz] = this.half;
    this.pitch = this.portrait ? 54 : 51;
    const I = this.w / this.h < 0.95 ? { top: 74, bottom: 118, left: 6, right: 6 } : this.h < 480 ? { top: 52, bottom: 8, left: 56, right: 84 } : { top: 82, bottom: 96, left: 14, right: 14 };
    const safe = { x0: (I.left / this.w) * 2 - 1, x1: 1 - (I.right / this.w) * 2, y0: (I.bottom / this.h) * 2 - 1, y1: 1 - (I.top / this.h) * 2 };
    const pts = [];
    for (const [cx, cz] of this.cells ?? [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
      const x = this.portrait ? cz : cx, z = this.portrait ? -cx : cz;
      pts.push([x - 0.8, 0, z], [x + 0.8, 0, z], [x, 0, z + 0.85], [x, 2.1, z - 0.1]);
    }
    let dist = 30;
    const t = new THREE.Vector3(0, 0, 0);
    const v = new THREE.Vector3();
    for (let k = 0; k < 24; k++) {
      this.place(t, dist);
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of pts) {
        v.set(...p).project(cam);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      const s = Math.max((x1 - x0) / (safe.x1 - safe.x0), (y1 - y0) / (safe.y1 - safe.y0));
      const unit = Math.tan((cam.fov * Math.PI) / 360) * dist; // 画面上 1 个 NDC 有多少米
      t.x += ((x0 + x1) / 2 - (safe.x0 + safe.x1) / 2) * unit * cam.aspect * 0.9;
      t.z -= (((y0 + y1) / 2 - (safe.y0 + safe.y1) / 2) * unit * 0.9) / Math.sin((this.pitch * Math.PI) / 180);
      dist *= 1 + (s - 1) * 0.8;
    }
    this.fit = { dist, target: t.clone() };
    this.place(t, dist);
    // 太阳的影子范围盖住看得见的地方
    const c = this.sun.shadow.camera;
    const R = Math.max(hx, hz) + 3.2;
    c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 1; c.far = 70;
    c.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.4;
    this.jump = true;
  }

  place(target, dist, roll = 0, pitch = this.pitch, yaw = 0) {
    const a = (pitch * Math.PI) / 180, b = (yaw * Math.PI) / 180;
    this.camera.position.set(target.x + Math.sin(b) * Math.cos(a) * dist, target.y + Math.sin(a) * dist, target.z + Math.cos(b) * Math.cos(a) * dist);
    this.camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    this.camera.lookAt(target);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  shake(k) { this.trauma = Math.min(1, this.trauma + k); }
  /** 顿一下：sec 秒里时间几乎不走。 */
  freeze(sec) { this.hold = Math.max(this.hold, sec); }
  /** 镜头推近到 at（世界坐标）。 */
  push(at, zoom = 1.3) { this.focus.to.copy(at); this.focus.zoom = zoom; if (this.focus.on < 0.05) this.focus.at.copy(at); this.focus.want = 1; }
  pull() { this.focus.want = 0; }

  /** 空气震开一圈。at：棋盘坐标。 */
  wave(at, k = 1) {
    const p = this.toScreen(this.board.localToWorld(_v.set(at.x, at.y ?? 0.6, at.z)), {});
    Object.assign(this.ripple, { x: p.x / this.w, y: 1 - p.y / this.h, r: 0.015, k });
  }
  /** 冲起来：四周朝着 at（世界坐标）拉线。k 0 就停。 */
  rush(k, at) { this.dash.want = this.still ? 0 : k; if (at) this.dash.at.copy(at); }

  /**
   * 特写：{target, dist, pitch, yaw, fov, rate 多快到位, sway 慢慢晃几度}；给 null 就收回来（rate 多快收）。
   * 盖在平时的机位上面，人和规则都不受影响。
   */
  act(shot, rate = 5) { this.shot = this.still ? null : shot; this.easeOut = rate; }
  /** 开场：从 from 那个机位落到棋盘上方，sec 秒。 */
  fly(from, sec = 1.4) { if (!this.still) this.entry = { from: { fov: FOV, yaw: 0, ...from }, sec, t: 0 }; }
  /** 玩家等不及：马上落定。 */
  land() { if (this.entry) this.entry.t = Math.max(this.entry.t, this.entry.sec - 0.12); }
  /** 不飞了，或者飞完了。 */
  settle() { if (!this.entry) return; this.entry = null; this.onLand?.(); }
  /** 现在是不是在演镜头：1 是，牌子和格子上的标记都收起来；落定前最后一小段慢慢放回来。 */
  get cinema() { return this.shot ? 1 : this.entry ? Math.min(1, (1 - this.entry.t / this.entry.sec) * 3.5) : 0; }
  /** 还有几秒落定。 */
  get flying() { return this.entry ? this.entry.sec - this.entry.t : 0; }

  toScreen(v, out = {}) {
    const p = _v.copy(v).project(this.camera);
    out.x = (p.x * 0.5 + 0.5) * this.w;
    out.y = (0.5 - p.y * 0.5) * this.h;
    return out;
  }

  /** 屏幕上一点落在地面的哪里（棋盘自己的坐标）。 */
  ground(px, py, y = 0) {
    _v.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    const k = (y - this.camera.position.y) / _v.y;
    _v.multiplyScalar(k).add(this.camera.position);
    return this.board.worldToLocal(_v.clone());
  }

  tick(real) {
    real = Math.min(Math.max(real, 0), 0.05); // 浏览器报的时刻偶尔比上一次还早：当作没过去
    let dt = real * this.scale;
    if (this.hold > 0) { this.hold -= real; dt = real * 0.02; }
    this.time += dt;
    TIME.value = this.time;
    this.dt = dt;
    for (const f of this.updates) f(dt, real);
    const F = this.focus;
    F.on = damp(F.on, F.want, F.want ? 5.5 : 3.6, real);
    F.at.lerp(F.to, 1 - Math.exp(-7 * real));
    const z = 1 + (F.zoom - 1) * F.on;
    // 平时框住整块棋盘；过场（首页、客栈、奇遇）用 cine 给的机位，两者之间滑过去
    const G = this.shot ?? this.cine ?? { target: this.fit.target, dist: this.fit.dist, pitch: this.pitch, yaw: 0, fov: FOV };
    const K = this.cur ?? (this.cur = { target: G.target.clone(), dist: G.dist, pitch: G.pitch, yaw: G.yaw ?? 0, fov: G.fov ?? FOV });
    const g = this.jump ? 1 : 1 - Math.exp(-real * (this.shot?.rate ?? this.easeOut ?? 5));
    this.jump = false;
    K.target.lerp(G.target, g);
    K.dist += (G.dist - K.dist) * g;
    K.pitch += (G.pitch - K.pitch) * g;
    K.yaw += ((G.yaw ?? 0) - K.yaw) * g;
    K.fov += ((G.fov ?? FOV) - K.fov) * g;
    if (!this.shot && this.easeOut !== 5 && Math.abs(K.dist - G.dist) < 0.05) this.easeOut = 5;
    let { dist, pitch, yaw, fov } = K;
    const T = _t.copy(K.target);
    if (this.entry) {
      const E = this.entry, u = Math.min(1, (E.t += real) / E.sec), e = u * u * u * (u * (u * 6 - 15) + 10), mix = (a, b) => a + (b - a) * e;
      dist = mix(E.from.dist, dist); pitch = mix(E.from.pitch, pitch); yaw = mix(E.from.yaw, yaw); fov = mix(E.from.fov, fov);
      T.lerpVectors(E.from.target, T, e);
      if (u >= 1) this.settle();
    }
    if (G.sway) { yaw += Math.sin(this.time * 0.23) * G.sway; pitch += Math.sin(this.time * 0.17 + 1) * G.sway * 0.25; }
    this.camera.fov = fov;
    if (this.scene.fog && this.mood) {
      this.scene.fog.near = dist + (this.mood.near ?? 6);
      this.scene.fog.far = dist + (this.mood.far ?? 40);
    }
    const t = T.lerp(F.at, F.on * 0.62);
    this.trauma = Math.max(0, this.trauma - real * 2.1);
    const k = this.trauma * this.trauma;
    const n = this.shakeT = (this.shakeT ?? 0) + real * 38;
    t.x += (Math.sin(n * 1.1) + Math.sin(n * 2.3)) * 0.14 * k;
    t.z += (Math.cos(n * 1.4) + Math.sin(n * 1.9)) * 0.14 * k;
    this.place(t, dist / z, Math.sin(n * 0.9) * 0.012 * k, pitch, yaw);
    if (this.q.post) {
      const u = this.post.u, R = this.ripple, D = this.dash;
      R.r += real * 1.5;
      R.k = R.k > 0.01 ? R.k * Math.exp(-real * 5) : 0;
      u.uWave.value.set(R.x, R.y, R.r, R.k);
      D.k = damp(D.k, D.want, D.want > D.k ? 14 : 7, real);
      const p = this.toScreen(D.at, _o);
      u.uRush.value.set(p.x / this.w, 1 - p.y / this.h, D.k < 0.01 ? 0 : D.k);
      u.uShift.value = k * 1.1 + D.k * 0.25;
    }
    return dt;
  }

  /** 开场前把要用的材质一起编译：驱动能并着编，第一帧就不用一份份等。最多等六秒，等不到就照常开始。 */
  async prepare() {
    const r = this.renderer;
    if (this.q.post) this.post.compile();
    r.setRenderTarget(this.q.post ? this.post.main : null); // 画到哪里，编出来的不一样
    const done = r.extensions.has('KHR_parallel_shader_compile') ? r.compileAsync(this.scene, this.camera) : r.compile(this.scene, this.camera);
    r.setRenderTarget(null);
    await Promise.race([done, new Promise((ok) => setTimeout(ok, 6000))]);
    this.bake?.();
    this.bake = null;
  }

  render() {
    this.sky.mesh.position.copy(this.camera.position);
    if (this.q.post) this.post.render(this.scene, this.camera, this.time);
    else this.renderer.render(this.scene, this.camera);
  }
}
const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _o = {};
