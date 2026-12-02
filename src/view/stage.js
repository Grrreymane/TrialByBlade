// 舞台：渲染器、相机、灯光，以及“规则坐标 ↔ 画面”的换算。
//
// 规则坐标 [x, y]（米，0 度朝 +x，正角度朝 +y）映射到三维 (x, 0, -y)：
// 相机在 +z 一侧俯看，于是 +x 在画面右边、+y 在画面远处，角度在画面上是逆时针——和纸上画图一致。
import { setArtLight } from './beast_art.js';
import * as THREE from 'three';
import { PAPER, TIME, RES, PX } from './toon.js';

export const toWorld = (p, h = 0) => new THREE.Vector3(p[0], h, -p[1]);
export const toRule = (v) => [v.x, -v.z];
/** 规则朝向（度）对应的绕 Y 轴旋转。模型默认朝 +X。 */
export const yawOf = (deg) => (deg * Math.PI) / 180;

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(PAPER, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(22, 1, 1, 200);
    this.pitch = (44 * Math.PI) / 180;
    this.radius = 6;
    /** 镜头对准的圆：圆心（世界 x、z）和半径。goal 是要去的，cur 是现在的。 */
    this.cur = { x: 0, z: 0, r: 6 };
    this.goal = { x: 0, z: 0, r: 6 };
    /** 画面上留给场地的区域（占整个画布的比例），界面压住的地方不算。 */
    this.viewFrac = { x: 0.02, y: 0.2, w: 0.96, h: 0.62 };
    this.updaters = new Set();
    this._last = 0;
    this._raf = 0;
    this._shake = 0;
    this._lights();
    this.world = new THREE.Group(); // 场景、人物、标记都挂在这里
    this.scene.add(this.world);
    this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._ray = new THREE.Raycaster();
    this.resize();
  }

  _lights() {
    this.hemi = new THREE.HemisphereLight(0xfff6e4, 0x8a7f6c, 1.25);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
    this.sun.position.set(-7, 14, 8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -13; c.right = 13; c.top = 13; c.bottom = -13; c.near = 1; c.far = 40;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 5;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  /** 每种场景的光色不一样（竹林偏青、山顶偏冷）。 */
  setMood(m = {}) {
    setArtLight(m);
    this.hemi.color.set(m.sky ?? 0xfff6e4);
    this.hemi.groundColor.set(m.ground ?? 0x8a7f6c);
    this.hemi.intensity = m.ambient ?? 1.25;
    this.sun.color.set(m.sun ?? 0xfff1d6);
    this.sun.intensity = m.sunPower ?? 2.1;
    const d = m.sunFrom ?? [-7, 14, 8];
    this.sun.position.set(d[0], d[1], d[2]);
  }

  resize() {
    const w = this.canvas.clientWidth || this.canvas.width || 1280;
    const h = this.canvas.clientHeight || this.canvas.height || 720;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    const dpr = this.renderer.getPixelRatio();
    RES.value.set(w * dpr, h * dpr);
    // 画面小的时候（手机竖屏）线也细一点，不然人物糊成一团
    PX.value = dpr * Math.min(1.25, Math.max(0.75, Math.min(w, h) / 760));
    this.camera.aspect = w / h;
    this.fit();
  }

  /** 让镜头去对准圆心 (x, z)、半径 r 的一块地方。now：不做过渡，直接到位。 */
  frameTo(x, z, r, now = false) {
    this.goal = { x, z, r };
    if (now) {
      this.cur = { x, z, r };
      this.fit(r);
    }
  }

  /** 灯光的影子要盖住多大一片（场地越大越要放开）。 */
  setShadowRange(e) {
    const c = this.sun.shadow.camera;
    c.left = -e; c.right = e; c.top = e; c.bottom = -e;
    c.far = 40 + e;
    c.updateProjectionMatrix();
  }

  /** 把圆心在 cur、半径 radius 的圆（连同站在边上的人）放进 viewFrac 这块区域的正中。 */
  fit(radius = this.cur.r) {
    this.radius = radius;
    this.cur.r = radius;
    const cx = this.cur.x;
    const cz = this.cur.z;
    const center = new THREE.Vector3(cx, 0, cz);
    const cam = this.camera;
    cam.clearViewOffset();
    const dir = new THREE.Vector3(0, Math.sin(this.pitch), Math.cos(this.pitch));
    const pts = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, 0, cz + Math.sin(a) * radius));
      pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, 2.3, cz + Math.sin(a) * radius));
    }
    const box = () => {
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of pts) {
        const q = p.clone().project(cam);
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
      }
      return { x0, x1, y0, y1 };
    };
    const f = this.viewFrac;
    let dist = 30;
    for (let i = 0; i < 8; i++) {
      cam.position.copy(dir).multiplyScalar(dist).add(center);
      cam.lookAt(center);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      const b = box();
      const scale = Math.max((b.x1 - b.x0) / (2 * f.w), (b.y1 - b.y0) / (2 * f.h));
      dist *= scale;
    }
    cam.position.copy(dir).multiplyScalar(dist).add(center);
    cam.lookAt(center);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    // 镜头平移：让圆场的中心落在留出来的那块区域的中心
    const b = box();
    const mx = (b.x0 + b.x1) / 2;
    const my = (b.y0 + b.y1) / 2;
    const tx = (f.x + f.w / 2) * 2 - 1;
    const ty = 1 - (f.y + f.h / 2) * 2;
    this._offset = { x: ((mx - tx) * this.width) / 2, y: (-(my - ty) * this.height) / 2 };
    this._applyOffset(0, 0);
    this.distance = dist;
  }

  _applyOffset(sx, sy) {
    this.camera.setViewOffset(this.width, this.height, this._offset.x + sx, this._offset.y + sy, this.width, this.height);
  }

  /** 画面上的点（CSS 像素，相对画布左上角）→ 规则坐标。 */
  screenToRule(x, y) {
    const ndc = new THREE.Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2);
    this._ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this._ray.ray.intersectPlane(this._plane, hit)) return [0, 0];
    return toRule(hit);
  }

  /** 规则坐标（可带高度）→ 画面上的点（CSS 像素）。 */
  ruleToScreen(p, height = 0) {
    return this.worldToScreen(toWorld(p, height));
  }

  worldToScreen(v) {
    const q = v.clone().project(this.camera);
    return { x: ((q.x + 1) / 2) * this.width, y: ((1 - q.y) / 2) * this.height };
  }

  shake(amount = 6) {
    this._shake = Math.max(this._shake, amount);
  }

  onUpdate(fn) {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  frame(now) {
    const dt = Math.min(0.05, this._last ? (now - this._last) / 1000 : 0.016);
    this._last = now;
    TIME.value += dt;
    // 镜头向目标靠过去
    const g = this.goal;
    const c = this.cur;
    if (Math.abs(g.x - c.x) + Math.abs(g.z - c.z) + Math.abs(g.r - c.r) > 0.004) {
      const k = 1 - Math.exp(-dt * 4.5);
      c.x += (g.x - c.x) * k;
      c.z += (g.z - c.z) * k;
      this.fit(c.r + (g.r - c.r) * k);
    }
    for (const fn of this.updaters) fn(dt, TIME.value);
    if (this._shake > 0.05) {
      this._applyOffset((Math.random() - 0.5) * this._shake, (Math.random() - 0.5) * this._shake);
      this._shake *= Math.pow(0.0015, dt);
    } else if (this._shake !== 0) {
      this._shake = 0;
      this._applyOffset(0, 0);
    }
    this.renderer.render(this.scene, this.camera);
  }

  start() {
    const loop = (now) => {
      this.frame(now);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this._raf);
  }
}
