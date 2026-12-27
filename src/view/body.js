// 人物的身子和兵器：tools/sculpt 在 Blender 里捏好的网格（cast/），一片一片的平面，颜色和材料记在顶点上。
// 身体是一个蒙皮的网格，绑在 figure.js 的关节上；兵器单独一件，挂在手里。
import { THREE, lively, surfOf } from './mat.js';
import { RIG } from './poses.js';
import CAST from './cast/cast.json';
import BIN from './cast/cast.bin';

const srgb = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// ---------- 网格 ----------

const STEPS = 8191; // 位置存成这么多档，四周有多空旷存成 63 档（tools/sculpt/export.py）

/** 按颜色的名字认材料（名字后头的 2、3 是同一种料子的深浅）；没写的是毛。 */
const STUFF = {};
for (const [kind, names] of Object.entries({
  cloth: 'cloth hollow trim sash pants wrap band scarf cape hat mask sack patch linen red',
  leather: 'leather grip', wood: 'wood shaft keg cane qin drum', leaf: 'straw leaf paper cord',
  steel: 'steel silver', iron: 'iron', gold: 'gold bead gourd', bone: 'claw horn shell beak skin',
  glaze: 'nose line iris white fire',
})) for (const n of names.split(' ')) for (const k of ['', '2', '3']) STUFF[n + k] = kind;
/** 布和毛上只留一点点纹理：一片片的平面要干净。 */
const GRAIN = { fur: 0.1, cloth: 0.12, leather: 0.2, bone: 0.1, wood: 0.3, leaf: 0.2, steel: 0.16, iron: 0.4, gold: 0.2, glaze: 0 };

/** 场上的光和调色会把深色的布越染越艳：先收一点浓淡、提一点亮，画出来才和设计稿一样素。[浓淡留几成, 亮度乘几]。 */
const CALM = { cloth: [0.62, 1.2], leather: [0.7, 1.15], fur: [0.68, 1.02], wood: [0.8, 1.1] };
/** 越暗的布和皮在场上越会发黑发艳：再素一点、再亮一点。l 是这个颜色有多亮。 */
const murky = (l) => Math.min(1, Math.max(0, (0.11 - l) / 0.06));

const joined = (at, n, w) => {
  // 低字节一面、高字节一面，存的是和前一个的差
  const m = n * w, out = new Int32Array(m);
  for (let k = 0; k < w; k++) {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const j = k * n + i;
      v += ((BIN[at + j] | (BIN[at + m + j] << 8)) << 16) >> 16;
      out[i * w + k] = v & 65535;
    }
  }
  return out;
};
const shapes = new Map();
const other = (b) => (/[RL]$/.test(b) ? b.slice(0, -1) + (b.endsWith('R') ? 'L' : 'R') : b);
/** 每个顶点上揉圆了的朝向：同一个位置上的几份（颜色不同、左右两半）算在一起。片还是一片一片的，只是相邻两片的明暗不差那么多（见 FACET）。 */
function soft(pos, idx) {
  const n = pos.length / 3, sum = new Map(), key = new Array(n), out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    key[i] = `${Math.round(pos[i * 3] * 1000)},${Math.round(pos[i * 3 + 1] * 1000)},${Math.round(pos[i * 3 + 2] * 1000)}`;
    if (!sum.has(key[i])) sum.set(key[i], [0, 0, 0]);
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    a.fromArray(pos, idx[i] * 3); b.fromArray(pos, idx[i + 1] * 3).sub(a); c.fromArray(pos, idx[i + 2] * 3).sub(a);
    b.cross(c);
    for (let k = 0; k < 3; k++) { const s = sum.get(key[idx[i + k]]); s[0] += b.x; s[1] += b.y; s[2] += b.z; }
  }
  for (let i = 0; i < n; i++) a.fromArray(sum.get(key[i])).normalize().toArray(out, i * 3);
  return out;
}
/** 一份网格（同样的配色共用）。colors：{颜色名: '十六进制'}。左右对称的零件只存了右边的，左边的在这里翻出来。 */
export function shape(name, colors) {
  const key = `${name}|${JSON.stringify(colors)}`;
  if (shapes.has(key)) return shapes.get(key);
  const d = CAST.mesh[name];
  const n = d.n, f = d.f * 3, v0 = d.mv ?? n, f0 = (d.mf ?? d.f) * 3; // v0、f0 往后是要翻一份的
  const N = n * 2 - v0, M = f * 2 - f0, g = new THREE.BufferGeometry();
  const from = (i) => (i < n ? i : i - n + v0);
  let at = d.at;
  const q = joined(at, n, 3), pos = new Float32Array(N * 3);
  at += n * 6;
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = (d.lo[k] + (q[from(i) * 3 + k] / STEPS) * (d.hi[k] - d.lo[k])) * (k === 2 && i >= n ? -1 : 1);
  const seam = (d.hi[2] - d.lo[2]) / STEPS; // 中线上的点收回正中，左右两半才接得上
  for (let i = 2; i < pos.length; i += 3) if (Math.abs(pos[i]) < seam) pos[i] = 0;
  const tone = d.pal.map((k) => {
    const c = parseInt(colors[k] ?? 'ff00ff', 16), rgb = [c >> 16, (c >> 8) & 255, c & 255].map((v) => srgb(v / 255));
    const l = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722, kind = STUFF[k] ?? 'fur', [keep, lift] = CALM[kind] ?? [1, 1], m = kind === 'cloth' || kind === 'leather' ? murky(l) : 0, own = kind === 'fur' && l > 0.4 ? 1.1 : keep;
    return rgb.map((v) => (l + (v - l) * own * (1 - 0.35 * m)) * lift * (1 + 0.35 * m) * (1.04 - 0.42 * l)); // 浅的毛和领子收暗一点，太阳底下不发白
  });
  const stuff = d.pal.map((k) => { const s = STUFF[k] ?? 'fur', o = surfOf(s); return [o[0], o[1], o[2], Math.round(o[3] * GRAIN[s])]; });
  const col = new Float32Array(N * 3), surf = new Uint8Array(N * 4), open = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const j = from(i), k = BIN[at + j];
    col.set(tone[k], i * 3);
    surf.set(stuff[k], i * 4);
    open[i] = Math.round((BIN[at + n + j] * 255) / 63);
  }
  at += n * 2;
  if (d.bones) {
    const bi = new Uint8Array(N * 4), bw = new Uint8Array(N * 4), swap = d.bones.map((b) => d.bones.indexOf(other(b)));
    for (let k = 0; k < 4; k++) for (let i = 0; i < N; i++) {
      const b = BIN[at + k * n + from(i)];
      bi[i * 4 + k] = i < n ? b : swap[b];
      bw[i * 4 + k] = BIN[at + (4 + k) * n + from(i)];
    }
    at += n * 8;
    g.setAttribute('skinIndex', new THREE.BufferAttribute(bi, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(bw, 4, true));
  }
  const src = joined(at, f, 1), idx = new Uint16Array(M);
  idx.set(src);
  for (let i = f0, o = f; i < f; i += 3, o += 3) for (let k = 0; k < 3; k++) idx[o + k] = src[i + 2 - k] - v0 + n; // 翻过去以后绕的方向也要反过来
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4, true));
  g.setAttribute('aOpen', new THREE.BufferAttribute(open, 1, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setAttribute('normal', new THREE.BufferAttribute(soft(pos, idx), 3));
  g.computeBoundingSphere();
  shapes.set(key, g);
  return g;
}

// ---------- 材质 ----------

/** 角落里暗一点（aOpen 是四周有多空旷）；每一片的深浅差一点点，像一笔笔刷上去的；棱两边的明暗收一收，像原画那样柔。 */
const FACET = Object.assign((sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aOpen; varying float vOpen; varying vec3 vSoft;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOpen = aOpen;').replace('#include <normal_vertex>', '#include <normal_vertex>\nvSoft = transformedNormal;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vOpen; varying vec3 vSoft;')
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(mix(normal, normalize(vSoft), 0.24)); nonPerturbedNormal = normal;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 fn = normalize(cross(dFdx(vOwn), dFdy(vOwn)));
        float h = fract(sin(dot(floor(fn * 41.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        diffuseColor.rgb *= (0.955 + 0.09 * h) * mix(vec3(0.42, 0.36, 0.40), vec3(1.0), smoothstep(0.05, 0.92, vOpen));
      }`);
}, { key: 'facet' });
export function bodyMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true });
  m.userData.art = lively(m, { surf: 'attr', uv: '(vOwn.zy * 2.0 + vOwn.xx)', bump: 0.6, extra: FACET });
  return m;
}

// ---------- 兵器 ----------

const STRING = 0.006; // 弓弦的粗细（米）
const CORD = new THREE.BoxGeometry(1, STRING, STRING);

/**
 * 兵器挂到手上。本地 +X 朝尖端，刃宽沿 Z，原点在握着的地方；弓：箭往 +X 飞，弓臂沿 ±Y，弦在 -X 一侧。
 * userData：tip / base 刃从哪到哪（画剑光用）；brace 弓把到弦多远，setPull(拉开多少, 有没有箭)，只有弓用得着。k：整个放大多少。
 */
function takeArms(fig, pal, kind, k = 1) {
  const d = CAST.mesh[kind], g = new THREE.Group();
  g.userData = { tip: (d?.tip ?? 0.3) * k, base: (d?.base ?? 0.05) * k, brace: d?.brace ?? 0.2, setPull() {} };
  if (d) {
    const m = bodyMaterial();
    fig._mats.set('arms', m);
    const mesh = new THREE.Mesh(shape(kind, pal), m);
    mesh.scale.setScalar(k);
    mesh.castShadow = true;
    g.add(mesh);
    if (d.tassel) {
      // 红缨：总往下垂，跟着动向晃（figure.js 的 _dangle 认 joints.tassel）
      const t = (fig.joints.tassel = new THREE.Group());
      t.position.fromArray(d.tassel);
      const cloth = new THREE.Mesh(shape('tassel', pal), m);
      cloth.castShadow = true;
      t.add(cloth);
      g.add(t);
    }
    if (d.brace) string(fig, g, d, pal);
  }
  fig.weapon = g;
  fig.bothHands = fig.style === 'spear';
  fig.joints[fig.style === 'bow' ? 'handL' : 'handR'].add(g);
}

/** 弓弦：一根细线（离得远也至少有一个像素）加两段细条（离得近时看得出粗细），和搭在上面的箭。 */
function string(fig, g, d, pal) {
  const nx = -d.brace, ny = d.nock, tone = new THREE.Color(`#${pal.cord ?? 'e8dcc8'}`);
  const own = () => ({ uFlash: { value: new THREE.Color() }, uFlashAmt: { value: 0 }, uGone: { value: 0 }, thin: true });
  const lineMat = new THREE.LineBasicMaterial({ color: tone }), cordMat = new THREE.MeshBasicMaterial({ color: tone });
  lineMat.userData.art = own();
  cordMat.userData.art = own();
  fig._mats.set('line', lineMat);
  fig._mats.set('cord', cordMat);
  const geo = new THREE.BufferGeometry();
  geo.userData.own = true; // 每张弓拉得不一样，各有一份
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const line = new THREE.Line(geo, lineMat);
  line.frustumCulled = false;
  g.add(line);
  const cords = [1, -1].map((side) => {
    const c = new THREE.Mesh(CORD, cordMat);
    c.userData.cast = false;
    c.userData.side = side;
    g.add(c);
    return c;
  });
  const arrow = fig._arrow();
  arrow.visible = false;
  g.add(arrow);
  g.userData.setPull = (pull, nocked) => {
    const p = geo.attributes.position;
    p.setXYZ(0, nx, -ny, 0);
    p.setXYZ(1, nx - pull, 0, 0);
    p.setXYZ(2, nx, ny, 0);
    p.needsUpdate = true;
    for (const c of cords) {
      // 从弓梢 (nx, ±ny) 到勾弦的地方 (nx - pull, 0)
      const sy = c.userData.side * ny;
      c.position.set(nx - pull / 2, sy / 2, 0);
      c.rotation.z = Math.atan2(sy, pull);
      c.scale.x = Math.hypot(pull, ny);
    }
    arrow.visible = !!nocked;
    arrow.position.set(nx - pull, 0, 0);
  };
  g.userData.setPull(0, false);
}

// ---------- 骨架 ----------

/** 站直时量出来的骨架尺寸（米），左右取平均。 */
function dimsOf(J) {
  const len = (a, b) => V(J[a]).distanceTo(V(J[b])), avg = (a, b) => (a + b) / 2;
  const thigh = avg(len('hipR', 'kneeR'), len('hipL', 'kneeL')), shin = avg(len('kneeR', 'ankleR'), len('kneeL', 'ankleL')), ankle = avg(J.ankleR[1], J.ankleL[1]);
  return {
    ...RIG, thigh, shin, ankle,
    hip: ankle + ((thigh + shin) * (RIG.hip - RIG.ankle)) / (RIG.thigh + RIG.shin), // 站直时胯有多高：腿伸到和人站直时一样的程度
    upper: avg(len('shoulderR', 'elbowR'), len('shoulderL', 'elbowL')),
    fore: avg(len('elbowR', 'wristR'), len('elbowL', 'wristL')),
  };
}

/** 站直的样子：网格就是在这个姿势下做的，绑骨头也在这个姿势下绑。 */
function restPose(J) {
  return {
    raw: true, spin: 0, rise: 0, fall: 0, hips: J.body, lean: 0, turn: 0, roll: 0, twist: 0, bend: 0, head: [0, 0],
    rh: J.wristR, lh: J.wristL, rElbow: J.elbowR, lElbow: J.elbowL, rf: J.ankleR, lf: J.ankleL, rKnee: J.kneeR, lKnee: J.kneeL,
    rfYaw: 0, lfYaw: 0, wdir: [1, 0, 0], wroll: 0, grip: 0.5, draw: 0, nock: false, keepHands: true,
  };
}

const binds = new Map();

/** 这副身子使什么兵器的架势：sword / spear / bow。 */
export const styleOf = (body) => CAST.rig[body].style;

/** 给一个 Figure 搭上身子：关节、蒙皮的网格、兵器。 */
export function buildBody(fig) {
  const L = fig.look, R = CAST.rig[L.body], J = R.rest, j = fig.joints, D = (fig.dims = dimsOf(J));
  const pal = { ...CAST.pal[L.body], ...L.pal };
  fig.tall = R.height;
  fig.face = R.face ?? 0.13; // 脸在脖子关节上面多高
  fig.tones = ['cloth', 'sash', 'fur'].map((k) => parseInt(pal[k], 16)); // 倒下时碎成什么颜色
  const material = bodyMaterial();
  fig._mats.set('body', material);
  const group = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const lift = RIG.waist - RIG.hip, body = (j.body = group(fig.rig));
  const hipZ = Math.abs(J.hipR[2] - J.hipL[2]) / 2;
  for (const side of ['R', 'L']) {
    const hip = (j['hip' + side] = group(body, 0, 0, side === 'R' ? hipZ : -hipZ)), knee = (j['knee' + side] = group(hip, 0, -D.thigh, 0));
    j['foot' + side] = group(knee, 0, -D.shin, 0);
  }
  const torso = (j.torso = group(body, 0, lift, 0));
  j.head = group(torso, J.neck[0] - J.body[0], J.neck[1] - J.body[1] - lift, J.neck[2] - J.body[2]);
  const sx = (J.shoulderR[0] + J.shoulderL[0]) / 2 - J.body[0], sy = (J.shoulderR[1] + J.shoulderL[1]) / 2 - J.body[1] - lift, sz = Math.abs(J.shoulderR[2] - J.shoulderL[2]) / 2;
  for (const side of ['R', 'L']) {
    const shoulder = (j['shoulder' + side] = group(torso, sx, sy, side === 'R' ? sz : -sz)), elbow = (j['elbow' + side] = group(shoulder, 0, -D.upper, 0));
    // hand 只管带着兵器；拳头跟 palm：它顺着小臂、绕小臂拧，拧的角度由 fore1–3 一段一段分摊在小臂上（figure.js 的 arm）
    for (const k of ['hand', 'fore1', 'fore2', 'fore3', 'palm', 'halfPalm']) j[k + side] = group(elbow, 0, -D.fore, 0);
  }
  // 每个关节再配一个“转一半”的节点：关节那一圈顶点跟它，弯起来不会瘪
  fig.halfJoints = [];
  const halfway = (name, of) => fig.halfJoints.push({ node: (j[name] = group(of.parent, of.position.x, of.position.y, of.position.z)), of });
  for (const side of ['R', 'L']) for (const k of ['Shoulder', 'Elbow', 'Hip', 'Knee', 'Foot']) halfway('half' + k + side, j[k.toLowerCase() + side]);
  halfway('halfHead', j.head);
  j.tail = group(body, J.tail[0] - J.body[0], J.tail[1] - J.body[1], J.tail[2] - J.body[2]);
  // 多出来的几根骨头：衣摆、腰带头、尾巴的后两节、耳朵……[挂在谁下面, 相对它在哪]
  for (const [k, [up, at]] of Object.entries(R.extra ?? {})) j[k] = group(j[up], ...at);
  takeArms(fig, pal, L.arms ?? R.arms, L.armk ?? R.armk);

  // 站直，量每根骨头相对身架的位置；同一种身子、同一种拿法只算一次
  const bones = CAST.mesh[L.body].bones, key = `${L.body}|${fig.style}`;
  if (!binds.has(key)) binds.set(key, bind(fig, R, J, bones));
  const b = binds.get(key);
  Object.assign(fig, { handBind: b.handBind, palm: b.palm, halfBind: b.halfBind, foreTwist: R.foreTwist ?? [0.3, 0.55, 0.8] });
  fig._palmTwist = { R: 0, L: 0 };
  fig._palmFlip = { R: false, L: false };
  // 拿剑的人空着的左手：摆在身侧哪里、手肘朝哪边拐（相对胸口、相对肩膀）
  // left：左手有东西要扶着（盾），就一直放在那里
  fig.armRest = { L: R.left ? V(R.left).sub(V(J.body)).setY(R.left[1] - J.body[1] - lift) : new THREE.Vector3(0.18, 0.18, -0.42).multiplyScalar(D.upper / 0.375), keep: R.left ? 1 : 0.7 };
  fig.armPole = { L: new THREE.Vector3(-0.09, -0.38, R.left ? -0.3 : -0.12) };

  const mesh = new THREE.SkinnedMesh(shape(L.body, pal), material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // 包围球是站直时算的，动作一大就不准
  fig.rig.add(mesh);
  mesh.bind(new THREE.Skeleton(bones.map((n) => j[n]), b.inverses.map((m) => m.clone())), new THREE.Matrix4());
  fig.skin = mesh;
}

function bind(fig, R, J, bones) {
  const j = fig.joints, rodY = fig.style === 'bow', hold = rodY ? 'L' : 'R', diag = ((R.gripDiag ?? 10) * Math.PI) / 180, reach = R.gripReach;
  // 手心的空当朝前、往指尖那边斜 diag 度（tools/sculpt/body.py 的 fist）。剑、枪的长轴顺着这个空当；弓把穿过手心，弓臂一前一后
  const handBind = { R: new THREE.Quaternion(), L: new THREE.Quaternion() };
  const a = new THREE.Vector3(Math.cos(diag), -Math.sin(diag), 0), b = new THREE.Vector3(Math.sin(diag), Math.cos(diag), 0);
  handBind[hold].setFromRotationMatrix(rodY ? new THREE.Matrix4().makeBasis(b, a, new THREE.Vector3().crossVectors(b, a)) : new THREE.Matrix4().makeBasis(a, b, new THREE.Vector3().crossVectors(a, b)));
  // 绑定时手的朝向（小臂的坐标里）：长轴顺着小臂往下，握向是 a 去掉顺着小臂的那一点。存它的逆，以后“现在的朝向 × 这个”就是手转了多少
  const grasp = (tip) => {
    const h = new THREE.Vector3(0, -1, 0), g = tip.clone().addScaledVector(h, -tip.dot(h)).normalize();
    return { reach, tip, bindInv: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(h, g, new THREE.Vector3().crossVectors(h, g))).invert() };
  };
  const palm = { hold, diag, rodY, reach, tip: a, [hold]: grasp(a) };
  if (fig.style !== 'sword') palm[hold === 'R' ? 'L' : 'R'] = grasp(new THREE.Vector3(a.x, a.y, -a.z)); // 枪是两只手，弓是左手握弓、右手勾弦
  Object.assign(fig, { handBind, palm, foreTwist: [0, 0, 0] });
  fig._palmTwist = { R: 0, L: 0 };
  fig._palmFlip = { R: false, L: false };
  fig.setPose(restPose(J), 0);
  for (const k of ['tail', ...Object.keys(R.extra ?? {})]) j[k].rotation.set(0, 0, 0); // 会飘的骨头：绑的时候不能正好飘着
  const halfBind = fig.halfJoints.map((h) => { h.node.quaternion.copy(h.of.quaternion); return h.of.quaternion.clone(); });
  fig.root.updateMatrixWorld(true);
  const rigInv = new THREE.Matrix4().copy(fig.rig.matrixWorld).invert();
  const inverses = bones.map((name) => new THREE.Matrix4().multiplyMatrices(rigInv, j[name].matrixWorld).invert());
  return { inverses, handBind, palm, halfBind };
}
