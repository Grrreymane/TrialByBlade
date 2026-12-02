// 打斗的特效：剑光、枪影、飞箭、命中的火星和墨点、脚下的尘土、蓄势的气圈。
import * as THREE from 'three';
import { buildArrow } from './figure.js';
import { arrowTone } from './cast.js';
import { softTexture } from './scenery_kit.js';
import { markMaterial, sectorFill, sectorOutline, ringGeo, mark, pathGeo } from './markers.js';

let _star = null;
function starTexture() {
  if (_star) return _star;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.translate(64, 64);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 60);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  // 八角的芒
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = i % 2 ? 14 : i % 4 === 0 ? 62 : 40;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  _star = new THREE.CanvasTexture(c);
  _star.userData.shared = true;
  return _star;
}

let _blot = null;
function blotTexture() {
  if (_blot) return _blot;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.translate(64, 64);
  ctx.fillStyle = '#fff';
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const r = 26 + rnd() * 14 + (rnd() < 0.2 ? 18 : 0);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.fill();
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 40 + rnd() * 20;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 1.5 + rnd() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  _blot = new THREE.CanvasTexture(c);
  _blot.userData.shared = true;
  return _blot;
}

/** 兵器划过留下的一道光：每帧记下兵器根部和尖端的位置，连成一条带子，新的亮、旧的淡。 */
class Trail {
  constructor(color) {
    this.N = 22;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.N * 2 * 3);
    this.alpha = new Float32Array(this.N * 2);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const side = new Float32Array(this.N * 2);
    for (let i = 0; i < this.N; i++) side[i * 2 + 1] = 1;
    this.geo.setAttribute('side', new THREE.BufferAttribute(side, 1));
    const idx = [];
    for (let i = 0; i < this.N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uFade: { value: 1 } },
      vertexShader: 'attribute float alpha; attribute float side; varying float vA; varying float vS; void main(){ vA = alpha; vS = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uFade; varying float vA; varying float vS; void main(){ float edge = smoothstep(0.0, 0.35, vS) ; gl_FragColor = vec4(uColor, vA * uFade * mix(0.25, 1.0, edge)); }',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.count = 0;
    this.life = 0;
  }

  push(base, tip) {
    // 往后挪一格，把最新的放在最前
    this.pos.copyWithin(6, 0, (this.N - 1) * 6);
    this.pos.set([base.x, base.y, base.z, tip.x, tip.y, tip.z], 0);
    this.count = Math.min(this.N, this.count + 1);
    for (let i = 0; i < this.N; i++) {
      const a = i < this.count ? (1 - i / this.count) ** 1.5 * 0.85 : 0;
      this.alpha[i * 2] = a;
      this.alpha[i * 2 + 1] = a;
    }
    // 还没填满的格子叠在最后一个有效点上，免得拉出一条线
    for (let i = this.count; i < this.N; i++) this.pos.copyWithin(i * 6, (this.count - 1) * 6, this.count * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
    this.mat.uniforms.uFade.value = 1;
    this.life = 0.16;
  }
}

export class Fx {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    this.ground = new THREE.Group();
    this.group.add(this.ground);
    this.items = []; // {update(dt) -> 还活着吗, dispose()}
    this.trails = new Map();
    this.shake = true;
    this.flash = true;
  }

  _add(obj, update, parent = this.group) {
    parent.add(obj);
    this.items.push({ obj, update, parent });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (!it.update(dt)) {
        it.parent.remove(it.obj);
        it.obj.traverse?.((o) => {
          if (o.geometry && o.userData.own) o.geometry.dispose();
          if (o.material && o.userData.own) o.material.dispose();
        });
        this.items.splice(i, 1);
      }
    }
    for (const t of this.trails.values()) {
      if (t.life > 0) {
        t.life -= dt;
        t.mat.uniforms.uFade.value = Math.max(0, t.life / 0.16);
        if (t.life <= 0) t.count = 0;
      }
    }
  }

  clear() {
    for (const it of this.items) it.parent.remove(it.obj);
    this.items.length = 0;
    for (const t of this.trails.values()) {
      t.count = 0;
      t.mat.uniforms.uFade.value = 0;
    }
  }

  /** 这一帧兵器的位置（挥动期间每帧调用）。 */
  trail(id, base, tip, color) {
    let t = this.trails.get(id);
    if (!t) {
      t = new Trail(color);
      this.trails.set(id, t);
      this.group.add(t.mesh);
    }
    t.push(base, tip);
  }

  sprite(tex, color, opacity = 1, additive = false) {
    const m = new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, depthTest: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const s = new THREE.Sprite(m);
    s.userData.own = true;
    s.renderOrder = 9;
    return s;
  }

  /** 命中：一朵芒、几点飞溅、地上一滩墨。blocked 时是金色的火星。 */
  hit(at, dir, { strong = 1, blocked = false, color = 0xb5382c } = {}) {
    const star = this.sprite(starTexture(), blocked ? 0xffe9a8 : 0xffffff, 1, true);
    star.position.copy(at);
    star.material.rotation = Math.random() * 3;
    let t = 0;
    const size = (blocked ? 0.9 : 1.25) * (0.8 + strong * 0.5);
    this._add(star, (dt) => {
      t += dt;
      const u = t / 0.2;
      star.scale.setScalar(size * (0.5 + u * 1.3));
      star.material.opacity = Math.max(0, 1 - u * u);
      return u < 1;
    });
    const n = blocked ? 6 : 9;
    for (let i = 0; i < n; i++) {
      const p = this.sprite(softTexture(), blocked ? 0xffd77a : color, 1);
      p.position.copy(at);
      const a = Math.random() * Math.PI * 2;
      const sp = 2.2 + Math.random() * 3.2;
      const v = new THREE.Vector3(dir.x * 2.6 + Math.cos(a) * sp, 1.5 + Math.random() * 3, dir.z * 2.6 + Math.sin(a) * sp);
      const s0 = 0.1 + Math.random() * 0.12;
      let life = 0;
      const dur = 0.35 + Math.random() * 0.25;
      this._add(p, (dt) => {
        life += dt;
        v.y -= 13 * dt;
        p.position.addScaledVector(v, dt);
        if (p.position.y < 0.03) {
          p.position.y = 0.03;
          v.set(0, 0, 0);
        }
        p.scale.setScalar(s0 * (1 - (life / dur) * 0.6));
        p.material.opacity = 1 - (life / dur) ** 2;
        return life < dur;
      });
    }
    if (!blocked) {
      // 地上的一滩墨迹，过几秒才淡掉
      const blot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blotTexture(), color, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      blot.userData.own = true;
      blot.rotation.x = -Math.PI / 2;
      blot.rotation.z = Math.random() * 6;
      blot.position.set(at.x + dir.x * 0.5, 0.02, at.z + dir.z * 0.5);
      const s = 0.5 + strong * 0.45;
      let life = 0;
      this._add(blot, (dt) => {
        life += dt;
        blot.scale.setScalar(s * Math.min(1, 0.4 + life * 6));
        blot.material.opacity = 0.45 * Math.max(0, 1 - Math.max(0, life - 2.5) / 2.5);
        return life < 5;
      }, this.ground);
    }
    if (this.shake) this.stage.shake(blocked ? 3 : 4 + strong * 7);
  }

  /** 脚下的尘土。 */
  dust(at, amount = 1, color = 0xcdbf9a) {
    const n = Math.round(3 + amount * 3);
    for (let i = 0; i < n; i++) {
      const p = this.sprite(softTexture(), color, 0.6);
      p.position.set(at.x + (Math.random() - 0.5) * 0.4, 0.12, at.z + (Math.random() - 0.5) * 0.4);
      const v = new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 1.2);
      const s0 = 0.3 + Math.random() * 0.3;
      let life = 0;
      const dur = 0.45 + Math.random() * 0.25;
      this._add(p, (dt) => {
        life += dt;
        p.position.addScaledVector(v, dt);
        p.scale.setScalar(s0 * (1 + (life / dur) * 1.6));
        p.material.opacity = 0.55 * (1 - life / dur);
        return life < dur;
      });
    }
  }

  /** 招式实际打到的范围在地上闪一下。holder 的位置和朝向由调用方给。 */
  sectorFlash(pos, yaw, profile, color, dur = 0.3) {
    const g = new THREE.Group();
    g.position.set(pos.x, 0, pos.z);
    g.rotation.y = yaw;
    const fillM = markMaterial(color, 0.5, { grad: 0.7, order: 4 });
    const lineM = markMaterial(0xffffff, 0.9, { order: 5 });
    const fill = mark(sectorFill(profile.min_range, profile.max_range, profile.angle), fillM, 0.035);
    const line = mark(sectorOutline(profile.min_range, profile.max_range, profile.angle, 0.06), lineM, 0.04);
    fill.userData.own = line.userData.own = true;
    g.add(fill, line);
    let t = 0;
    this._add(g, (dt) => {
      t += dt;
      const u = t / dur;
      fillM.uniforms.uOpacity.value = 0.5 * (1 - u) ** 1.5;
      lineM.uniforms.uOpacity.value = 0.9 * (1 - u);
      return u < 1;
    }, this.ground);
  }

  /** 直刺的一道影：从 from 沿 dir 射出 len 米，一闪而过。 */
  streak(from, dir, len, color = 0xffffff, width = 0.16, height = 1.35) {
    const a = new THREE.Vector3(from.x, 0, from.z);
    const b = new THREE.Vector3(from.x + dir.x * len, 0, from.z + dir.z * len);
    const m = new THREE.Mesh(pathGeo(a, b, width), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    m.userData.own = true;
    m.position.y = height;
    m.renderOrder = 8;
    let t = 0;
    this._add(m, (dt) => {
      t += dt;
      const u = t / 0.18;
      m.material.opacity = 0.9 * (1 - u);
      m.scale.set(1, 1, 1);
      return u < 1;
    });
  }

  /** 一支飞箭：from → to（世界坐标），到了之后调 onArrive。 */
  arrow(from, to, speed = 34, onArrive = null) {
    const g = buildArrow(undefined, arrowTone());
    g.scale.setScalar(1.35);
    const dir = new THREE.Vector3().subVectors(to, from);
    const dist = dir.length() || 1e-6;
    dir.multiplyScalar(1 / dist);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    g.position.copy(from);
    const tail = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
    tail.userData.own = true;
    tail.position.x = -0.9;
    tail.scale.x = 1.8;
    tail.rotation.x = Math.PI / 2;
    g.add(tail);
    let gone = 0;
    let done = false;
    this._add(g, (dt) => {
      if (done) return false;
      gone += speed * dt;
      if (gone >= dist) {
        done = true;
        if (onArrive) onArrive();
        return false;
      }
      g.position.copy(from).addScaledVector(dir, gone);
      return true;
    });
    return dist / speed;
  }

  /** 蓄势：地上一圈气往脚下收。 */
  charge(pos, dur, color = 0xb07c1e) {
    const m = markMaterial(color, 0.0, { order: 4 });
    const ring = mark(ringGeo(1, 0.07), m, 0.035);
    ring.userData.own = true;
    ring.position.set(pos.x, 0.035, pos.z);
    let t = 0;
    this._add(ring, (dt) => {
      t += dt;
      const u = Math.min(1, t / dur);
      const cyc = (u * 2.5) % 1;
      ring.scale.setScalar(1.7 - cyc * 1.25);
      m.uniforms.uOpacity.value = 0.75 * Math.sin(cyc * Math.PI) * (0.4 + u * 0.6);
      return t < dur;
    }, this.ground);
    // 几点往上飘的光
    for (let i = 0; i < 6; i++) {
      const p = this.sprite(softTexture(), 0xffe6a0, 0, true);
      const a = Math.random() * Math.PI * 2;
      const d = 0.3 + Math.random() * 0.5;
      p.position.set(pos.x + Math.cos(a) * d, 0.1, pos.z + Math.sin(a) * d);
      p.scale.setScalar(0.1 + Math.random() * 0.08);
      const delay = Math.random() * dur * 0.6;
      let life = -delay;
      this._add(p, (dt) => {
        life += dt;
        if (life < 0) return true;
        p.position.y += dt * 2.2;
        p.material.opacity = 0.9 * Math.sin(Math.min(1, life / 0.5) * Math.PI);
        return life < 0.5;
      });
    }
  }

  /** 踏风步的一道风痕。 */
  wind(from, to) {
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * 0.22;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * off;
      const nz = (dx / len) * off;
      const a = new THREE.Vector3(from.x + nx, 0, from.z + nz);
      const b = new THREE.Vector3(to.x + nx, 0, to.z + nz);
      const m = new THREE.Mesh(pathGeo(a, b, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      m.userData.own = true;
      m.position.y = 0.5 + i * 0.45;
      m.renderOrder = 8;
      let t = -0.05 * i;
      this._add(m, (dt) => {
        t += dt;
        const u = t / 0.5;
        m.material.opacity = u < 0 ? 0 : 0.7 * Math.sin(Math.min(1, u) * Math.PI);
        return u < 1;
      });
    }
  }

  /** 防御时身前的一道弧光。 */
  guardFlash(pos, yaw) {
    const m = markMaterial(0xb07c1e, 0.8, { order: 4 });
    const arc = mark(sectorOutline(0, 0.75, 150, 0.07), m, 0.04);
    arc.userData.own = true;
    arc.position.set(pos.x, 0.04, pos.z);
    arc.rotation.y = yaw;
    let t = 0;
    this._add(arc, (dt) => {
      t += dt;
      arc.scale.setScalar(1 + t * 0.6);
      m.uniforms.uOpacity.value = 0.8 * Math.max(0, 1 - t / 0.5);
      return t < 0.5;
    }, this.ground);
  }
}
