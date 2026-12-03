// 兽人造型：照用户给的三张设计稿（正面、侧面、背面）把整个角色“立”起来（做法和数据见 tools/beast/、docs/DECISIONS.md）。
//
// 老虎是第六版（models.json 里 closed: true、有 skin）：身体是“一件一件”连起来的封闭网格——上衣（身子连着两只袖子）、裤子连腿脚、
// 两条胳膊（小臂连着拳头）、头（连着脖子）、尾巴、腰带的带子——整个是一个蒙皮的网格（见 bindSkin），只画正面。量法还是下面这一套。
// 狼和狐狸还是第五版，下面说的是第五版：
//
// 网格和贴图是离线算好的（tools/beast/export.py → beast_art/models.json + 每个物种一张贴图）：
//   · 身体（躯干、裤子、袖子、胳膊、腿）是“放样”的：沿着每根骨头一圈一圈搭，每一圈左右多宽取背面图的轮廓、前后多厚取侧面图的轮廓，
//     朝后的面贴背面图、朝两侧的贴侧面图、朝前的贴正面图。这些部件直接在骨头自己的坐标里。
//     （第四版只有正面图，每个部件是从正面“鼓”出来的一块，前后多厚是估的，从侧面看只有设计稿的六成厚。）
//     狼和狐狸的尾巴、空着的拳头也是这样放样的（老虎的尾巴又细又卷，是从侧面图取的一条）。
//   · 脚、喉咙、耳朵的侧面直接取自侧面图；狐狸背上的箭袋直接取自背面图。
//   · 头：正面图是 3/4 侧面，脸左右对称，每一对左右对应的点能算出前后位置；近侧半张脸按这些点插值成曲面，再镜像出另一半。
//     每个顶点带两套贴图坐标——A 取它自己在画里的位置，B 取它的镜像点在画里的位置；镜头和设计稿在同一侧时用 A，绕到另一侧时用 B。
//     “头转过去多少度”原来是估的，现在按侧面图校过（估大了脸就瘪）。后脑勺照背面图和侧面图放样。
//   · 骨架的尺寸（腿长、臂长、肩宽、肩高）取背面图 + 侧面图上站直的样子（models.json 里的 rest）。
//   · 兵器和握兵器的手沿用第四版：剑身、枪头、红缨直接取自正面图，剑柄、枪杆、弓臂是照正面图量出来搭的；握兵器的手是从正面图上
//     “鼓”出来的（握着兵器的样子只有正面图上有），它还在“正面图的站姿”下，这里摆成那个站姿再换算到手的骨头上。
// 贴图不受场景灯光影响（明暗是画里自带的），只跟着场景的整体光色偏一点。
import * as THREE from 'three';
import { paperFade } from './toon.js';
import { RIG } from './poses.js';
import MODELS from './beast_art/models.json';
import tigerArt from './beast_art/tiger.webp';
import wolfArt from './beast_art/wolf.webp';
import foxArt from './beast_art/fox.webp';

const IMAGES = { tiger: tigerArt, wolf: wolfArt, fox: foxArt };

/** 场景的整体光色（相对默认光）。Stage.setMood 时更新，所有贴原画的材质共用。 */
export const ART_LIGHT = { value: new THREE.Color(1, 1, 1) };

const textures = new Map();
const pending = [];
for (const [name, url] of Object.entries(IMAGES)) {
  if (!MODELS[name]) continue;
  pending.push(
    new Promise((resolve) => {
      const tex = new THREE.TextureLoader().load(url, resolve, undefined, resolve);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      tex.anisotropy = 4;
      textures.set(name, tex);
    }),
  );
}
/** 贴图解码完成。第一次画人物（包括拍小像）之前要等它。 */
export const artReady = Promise.all(pending);

export const hasArt = (species) => !!MODELS[species] && textures.has(species);
export const artInfo = (species) => MODELS[species];

function bytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const u16 = (b) => new Uint16Array(bytes(b).buffer);
const srgb = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const unpack = (b, lo, hi) => Float32Array.from(u16(b), (v, i) => lo[i % 3] + (v / 65535) * (hi[i % 3] - lo[i % 3]));
const unit = (b) => Float32Array.from(u16(b), (v) => v / 65535);

const headCache = new Map();
function headGeometry(species) {
  if (headCache.has(species)) return headCache.get(species);
  const d = MODELS[species].head;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(unpack(d.pos, d.lo, d.hi), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(unit(d.uvA), 2));
  g.setAttribute('uvB', new THREE.BufferAttribute(unit(d.uvB), 2));
  g.setAttribute('aux', new THREE.BufferAttribute(Float32Array.from(bytes(d.aux), (v) => v / 255), 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(bytes(d.col), (v) => srgb(v / 255)), 3));
  g.setIndex(new THREE.BufferAttribute(u16(d.idx), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  headCache.set(species, g);
  return g;
}

const MAP_CHUNK = /* glsl */ `
#ifdef USE_MAP
  vec3 wmA = texture2D( map, vMapUv ).rgb;
  vec3 wmB = texture2D( map, vWmUvB ).rgb;
  vec3 wmSh = mix( vec3( 1.0 ), uWmShade, vWmAux.z );
  vec3 wmCa = mix( wmB * wmSh, wmA, vWmAux.x );
  vec3 wmCb = mix( wmA * wmSh, wmB, vWmAux.y );
  vec3 wmC = mix( wmCb, wmCa, uWmSide );
  float wmL = dot( wmC, vec3( 0.2126, 0.7152, 0.0722 ) );
  diffuseColor.rgb *= mix( vec3( wmL ), wmC, uWmSat ) * uWmTint * uWmLight;
#endif
`;

/**
 * 贴原画的材质（每个人物一份，因为闪白、淡出、“镜头在哪一侧”都是各人各的）。
 * tint/sat：对手换毛色用（先按 sat 去掉一部分彩度，再乘上 tint）。
 */
export function artMaterial(species, { tint = 0xffffff, sat = 1 } = {}) {
  const d = MODELS[species];
  // 第六版的模型（models.json 里 closed: true）每个部件都是封闭的、面朝外，只画正面；
  // 以前的模型有不封口的片（脸的边缘、耳朵、浮雕），得两面都画——那样从外面能看到里面那层的背面，就是“破面”。
  const m = new THREE.MeshBasicMaterial({ map: textures.get(species), vertexColors: true, side: d.closed ? THREE.FrontSide : THREE.DoubleSide });
  const u = {
    uWmSide: { value: 1 },
    uWmShade: { value: new THREE.Vector3(...d.shade.map((v) => v ** 2.2)) },
    uWmTint: { value: Array.isArray(tint) ? new THREE.Color(...tint) : new THREE.Color(tint) },
    uWmSat: { value: sat },
    uWmLight: ART_LIGHT,
    uWmFlash: { value: new THREE.Color(0, 0, 0) },
    uWmFlashAmt: { value: 0 },
  };
  paperFade(m, 0);
  const fade = m.onBeforeCompile;
  m.onBeforeCompile = (shader) => {
    fade(shader);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uvB;\nattribute vec3 aux;\nvarying vec2 vWmUvB;\nvarying vec3 vWmAux;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWmUvB = uvB;\n  vWmAux = aux;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vWmUvB;\nvarying vec3 vWmAux;\nuniform float uWmSide;\nuniform vec3 uWmShade;\nuniform vec3 uWmTint;\nuniform float uWmSat;\nuniform vec3 uWmLight;\nuniform vec3 uWmFlash;\nuniform float uWmFlashAmt;',
      )
      .replace('#include <map_fragment>', MAP_CHUNK)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.rgb += uWmFlash * uWmFlashAmt;');
  };
  m.customProgramCacheKey = () => 'lj-art';
  // 闪白走自己的 uniform（Figure.setFlash 认 userData.art）
  m.userData.art = u;
  return m;
}

const eye = new THREE.Vector3();

/**
 * 一个头的网格，原点在脖子根，x 朝前、y 朝上、z 朝角色右手边。
 * 每次画之前看一眼镜头在脸的哪一侧，决定用哪套贴法；换边时很快地过渡一下，正对镜头时不来回跳。
 */
function headMesh(species, material) {
  const mesh = new THREE.Mesh(headGeometry(species), material);
  mesh.castShadow = true;
  const u = material.userData.art;
  let side = -1;
  let goal = 1;
  let last = 0;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    eye.setFromMatrixPosition(camera.matrixWorld);
    mesh.worldToLocal(eye);
    const lat = eye.z / (eye.length() || 1);
    if (lat > 0.1) goal = 1;
    else if (lat < -0.1) goal = 0;
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    if (side < 0 || dt > 0.3) side = goal;
    else side += Math.max(-dt / 0.12, Math.min(dt / 0.12, goal - side));
    u.uWmSide.value = side * side * (3 - 2 * side);
  };
  return mesh;
}

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/**
 * 设计稿上量出来的骨架尺寸（米）。腿、臂取左右两边的平均。
 * 第五版（有 rest）：取背面图 + 侧面图上站直的样子；第四版：取正面图的站姿（前后位置是估的）。
 */
function dimsOf(d) {
  const J = d.rest ?? d.joints;
  const len = (a, b) => V(J[a]).distanceTo(V(J[b]));
  const avg = (a, b) => (a + b) / 2;
  const thigh = avg(len('hipR', 'kneeR'), len('hipL', 'kneeL'));
  const shin = avg(len('kneeR', 'ankleR'), len('kneeL', 'ankleL'));
  const ankle = avg(J.ankleR[1], J.ankleL[1]);
  return {
    ...RIG,
    // 站直时胯的高度：腿伸到和人站直时一样的程度（设计稿里是扎着马步的，不能直接拿来当站高）
    hip: ankle + ((thigh + shin) * (RIG.hip - RIG.ankle)) / (RIG.thigh + RIG.shin),
    thigh,
    shin,
    ankle,
    upper: avg(len('shoulderR', 'elbowR'), len('shoulderL', 'elbowL')),
    fore: avg(len('elbowR', 'wristR'), len('elbowL', 'wristL')),
  };
}

/**
 * 摆正面图的站姿时胯放多高、两只脚踩在哪。骨架的尺寸取自背面图和侧面图（站直的样子）；正面图里两脚分得很开，人却没有矮下去——
 * 腿画得比那两张长，摆不成一模一样。取舍：胯放到“肩膀回到正面图里的高度”（上身、下摆的高度和正面图一致），
 * 哪只脚够不着原来的位置，就朝胯的正下方收到刚好够得着为止（老虎的右脚往里收了十几厘米；狼和狐狸都够得着，不用收）。
 * 以前是反过来的：脚踩在原位、把胯降下去，老虎就成了蹲着的，显得腿短。
 */
function sheetStance(d) {
  const J = d.joints;
  const R = d.rest;
  const D = dimsOf(d);
  const torsoF = (J.shoulderR[1] + J.shoulderL[1]) / 2 - J.body[1];
  const torsoR = (R.shoulderR[1] + R.shoulderL[1]) / 2 - R.body[1];
  const y = J.body[1] + torsoF - torsoR;
  const reach = D.thigh + D.shin - 0.004;
  const hipZ = Math.abs(R.hipR[2] - R.hipL[2]) / 2;
  const feet = {};
  for (const [name, ankle, s] of [['R', J.ankleR, 1], ['L', J.ankleL, -1]]) {
    const dx = ankle[0] - J.body[0];
    const dz = ankle[2] - (J.body[2] + s * hipZ);
    const dy = y - ankle[1];
    const far = Math.hypot(dx, dz);
    const can = Math.sqrt(Math.max(0, reach * reach - dy * dy));
    const k = far > can ? can / far : 1;
    feet[name] = [J.body[0] + dx * k, ankle[1], J.body[2] + s * hipZ + dz * k];
  }
  return { hips: [J.body[0], y, J.body[2]], feet };
}

/** 站直的样子（背面图、侧面图里的站法；和这两张图对比用）。兵器只是顺手拿着：剑垂在身侧，枪竖着，弓提在手里。 */
export function restPose(species) {
  const d = MODELS[species];
  const R = d.rest;
  const kind = d.arms.kind;
  const wdir = kind === 'spear' ? [0.04, 1, 0] : kind === 'bow' ? [1, -0.12, 0] : [0.3, -0.95, 0.06];
  return {
    raw: true, spin: 0, rise: 0, fall: 0, hips: R.body, lean: 0, turn: 0, roll: 0, twist: 0, bend: 0, head: [0, 0],
    rh: R.wristR, lh: R.wristL, rElbow: R.elbowR, lElbow: R.elbowL, rf: R.ankleR, lf: R.ankleL, rKnee: R.kneeR, lKnee: R.kneeL,
    rfYaw: d.sheet.restFeet.R, lfYaw: d.sheet.restFeet.L, wdir, wroll: 0, grip: d.arms.grip ?? 0.5, draw: 0, nock: false,
    // 蒙皮的角色（老虎）：握兵器的手也保持它在正面图里相对小臂的样子（兵器跟着手走）。蒙皮就是在这个站法下绑的，
    // 所以站直时拳头顺着小臂，摆回正面图的站姿时拳头也顺着小臂、剑的角度和画里一样。
    keepHands: !!d.skin,
  };
}

// 正面图的站姿里尾巴是甩在身侧的（侧面图、背面图里垂在身后，模型是照那两张做的）：摆这个站姿时把尾巴绕竖轴转过去多少度。
// [往外翘多少度, 绕竖轴甩过去多少度]：甩的角度正的是甩向角色右手边。老虎、狼的尾巴在正面图上甩在右手边，
// 狐狸的甩在左手边（它的尾巴本来就偏右后方，所以转得多）。翘的角度是照着正面图上尾巴露出来多少估的。
const SHEET_TAIL = { tiger: [-8, 100], wolf: [-18, 80], fox: [15, -100] };

/** 设计稿（正面图）里的站姿（坐标已经是这个角色自己的，setPose 认 raw）。 */
export function sheetPose(species) {
  const d = MODELS[species];
  const J = d.joints;
  const s = d.sheet;
  return {
    raw: true, spin: 0, rise: 0, fall: 0, hips: d.rest ? sheetStance(d).hips : J.body, lean: 0, turn: 0, roll: 0, twist: 0, bend: 0, head: s.head,
    rh: J.wristR, lh: J.wristL, rElbow: J.elbowR, lElbow: J.elbowL, rf: d.rest ? sheetStance(d).feet.R : J.ankleR, lf: d.rest ? sheetStance(d).feet.L : J.ankleL, rKnee: J.kneeR, lKnee: J.kneeL,
    rfYaw: s.feet.R, lfYaw: s.feet.L, wframe: d.arms.frame, wdir: d.arms.frame[0], wroll: 0, grip: d.arms.grip ?? 0.5, draw: 0, nock: false,
    tail: d.rest && SHEET_TAIL[species] ? [SHEET_TAIL[species][0], SHEET_TAIL[species][1], 0] : null,
  };
}

/** 设计稿里箭的颜色（和 cast.js 的 BEAST_ARROW 一样；这里不能反过来引用 cast.js）。 */
const ARROW = { shaft: 0x956f5a, head: 0xd0bcb4, fletch: 0xdbc1ac };

function packed(g, d) {
  const pos = unpack(d.pos, d.lo, d.hi);
  const n = pos.length / 3;
  const uv = unit(d.uv);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uvB', new THREE.BufferAttribute(uv, 2));
  const aux = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) aux[i * 3] = aux[i * 3 + 1] = 1;
  g.setAttribute('aux', new THREE.BufferAttribute(aux, 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(bytes(d.col), (v) => srgb(v / 255)), 3));
  g.setIndex(new THREE.BufferAttribute(u16(d.idx), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

const armsCache = new Map();
/** 打斗时后手离枪尾多远（米）。 */
const SPEAR_FIGHT_GRIP = 0.45;
/** 弦的粗细（米）：设计稿上约 2.6 个像素。 */
const STRING_WIDTH = 0.006;

/**
 * 照设计稿做的兵器（tools/beast/weapon.py）。和原来的兵器一个约定：
 *   剑、枪：本地 +X 指向剑尖 / 枪尖，刃宽沿 Z；弓：箭飞出去的方向是 +X，弓臂沿 ±Y，弦在 -X 一侧。
 * 不同的是原点：在握着它的手心（原来的在手腕），手心相对手腕的位置记在 userData.hold 里，摆姿势时要用（figure.js）。
 * 对手换色只换人，兵器不跟着变色，所以兵器单用一份不调色的材质。
 */
function buildArms(fig, species) {
  const a = MODELS[species].arms;
  if (!armsCache.has(species)) {
    armsCache.set(species, { main: packed(new THREE.BufferGeometry(), a), tassel: a.tassel ? packed(new THREE.BufferGeometry(), a.tassel) : null });
  }
  const geo = armsCache.get(species);
  const material = artMaterial(species);
  fig._mats.set('beastArms', material);
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(geo.main, material);
  mesh.castShadow = true;
  g.add(mesh);
  const at = new THREE.Vector3().fromArray(a.at);
  g.position.copy(at);
  g.userData.tip = a.tip;
  g.userData.base = a.base;
  g.userData.hold = { at };
  if (a.kind === 'spear') {
    g.userData.back = a.back;
    g.userData.hold.at2 = at.clone().sub(new THREE.Vector3().fromArray(a.gripOff));
    // 设计稿里是拄着枪站着，后手握在枪杆中段（离枪尾一米）。打起来要换成后手靠近枪尾的握法，
    // 不然枪尖只够到一米七上下，而规则里枪打得到三米二。slide：打斗的姿势里枪顺着杆往前送多少。
    g.userData.hold.slide = Math.max(0, a.back - SPEAR_FIGHT_GRIP);
    // 红缨：挂在枪头下面，总往下垂，跟着动向晃（figure.js 的 _dangle 认 joints.tassel）
    const tassel = (fig.joints.tassel = new THREE.Group());
    tassel.position.fromArray(a.tassel.at);
    const cloth = new THREE.Mesh(geo.tassel, material);
    cloth.castShadow = true;
    tassel.add(cloth);
    g.add(tassel);
  }
  if (a.kind === 'bow') {
    const [nx, ny] = a.nock;
    g.userData.hold.brace = -nx;
    // 弦：一根细线（离得远也至少有一个像素）加两段和设计稿一样粗的细条（离得近时看得出粗细）。
    // 这两份材质不贴原画，给它们配一份空的闪白开关，好和别的材质一起淡出（Figure.setFlash / setOpacity）。
    const tone = new THREE.Color().setRGB(a.string[0], a.string[1], a.string[2], THREE.SRGBColorSpace);
    const noFlash = () => ({ uWmFlash: { value: new THREE.Color() }, uWmFlashAmt: { value: 0 } });
    const lineMat = new THREE.LineBasicMaterial({ color: tone });
    const cordMat = new THREE.MeshBasicMaterial({ color: tone });
    lineMat.userData.art = noFlash();
    cordMat.userData.art = noFlash();
    fig._mats.set('beastStringLine', lineMat);
    fig._mats.set('beastString', cordMat);
    const stringGeo = new THREE.BufferGeometry();
    stringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const string = new THREE.Line(stringGeo, lineMat);
    string.frustumCulled = false;
    g.add(string);
    const cordGeo = new THREE.BoxGeometry(1, STRING_WIDTH, STRING_WIDTH);
    const cords = [1, -1].map((side) => {
      const cord = new THREE.Mesh(cordGeo, cordMat);
      cord.userData.cast = false;
      cord.userData.side = side;
      g.add(cord);
      return cord;
    });
    const arrow = fig._arrow(ARROW);
    arrow.visible = false;
    g.add(arrow);
    g.userData.setPull = (pull, nocked) => {
      const p = stringGeo.attributes.position;
      p.setXYZ(0, nx, -ny, 0);
      p.setXYZ(1, nx - pull, 0, 0);
      p.setXYZ(2, nx, ny, 0);
      p.needsUpdate = true;
      for (const cord of cords) {
        // 从弓梢 (nx, ±ny) 到勾弦的地方 (nx - pull, 0)
        const sy = cord.userData.side * ny;
        cord.position.set(nx - pull / 2, sy / 2, 0);
        cord.rotation.z = Math.atan2(sy, pull);
        cord.scale.x = Math.hypot(pull, ny);
      }
      arrow.visible = !!nocked;
      arrow.position.set(nx - pull, 0, 0);
    };
    g.userData.setPull(0, false);
  }
  fig.weapon = g;
  fig.bothHands = a.kind === 'spear';
  fig.joints[a.kind === 'bow' ? 'handL' : 'handR'].add(g);
}

const partCache = new Map();

/**
 * 蒙皮的身体（第六版）。models.json 里 skin 的顶点是“站直时”的身架坐标，每个顶点跟两根骨头（bi）、第二根占多少（bw）。
 * 这里把骨架摆成站直的样子，记下那时每根骨头（相对身架）的逆矩阵——以后骨头怎么动，顶点就按比重跟着哪两根动。
 * 同一个物种只算一次：几何体和逆矩阵大家共用，每个人物各有一个 SkinnedMesh 绑在自己的关节上。
 */
function bindSkin(fig, species, handRest) {
  const k = MODELS[species].skin;
  const pos = unpack(k.pos, k.lo, k.hi);
  const n = pos.length / 3;
  const uv = unit(k.uv);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uvB', new THREE.BufferAttribute(uv, 2));
  const aux = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const shade = bytes(k.shade);
  const bi = bytes(k.bi);
  const bw = bytes(k.bw);
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    aux[i * 3] = aux[i * 3 + 1] = 1;
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = srgb(shade[i] / 255);
    skinIndex[i * 4] = bi[i * 2];
    skinIndex[i * 4 + 1] = bi[i * 2 + 1];
    skinWeight[i * 4 + 1] = bw[i] / 255;
    skinWeight[i * 4] = 1 - bw[i] / 255;
  }
  g.setAttribute('aux', new THREE.BufferAttribute(aux, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  g.setIndex(new THREE.BufferAttribute(u16(k.idx), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  // 站直时兵器怎么拿。手心的空当（握着的东西从这里穿过去）在手的坐标里是朝前的、往指尖那边斜 gripDiag 度（tools/beast/hand.py）。
  //   · 剑、枪：兵器的长轴（+X，朝剑尖 / 枪尖）顺着这个空当。老虎是最早做的，那时候定的是“剑再往外偏 15°”（gripYaw），验收的就是这个样子，留着不动；
  //     后做的角色 gripYaw 是 0，杆子正好顺着空当穿过去。兵器绕自己的长轴怎么转（剑刃朝哪）取正面图里的样子。
  //   · 弓：穿过手心的是弓把，也就是弓臂的方向（兵器的 Y 轴）。弓是横着提在手里的：弓臂一前一后，弓背朝上（箭飞出去的方向 +X 朝着手肘），
  //     弦垂在拳头下面——反过来（弦在上面）的话弦正好从小臂中间穿过去。
  const kind = MODELS[species].arms.kind;
  const hold = kind === 'bow' ? 'L' : 'R';
  const rodY = kind === 'bow';
  const diag = ((k.gripDiag ?? 0) * Math.PI) / 180;
  const handBind = { R: handRest.R.clone(), L: handRest.L.clone() };
  if (rodY) {
    const a = new THREE.Vector3(Math.cos(diag), -Math.sin(diag), 0);
    const b0 = new THREE.Vector3(-Math.sin(diag), -Math.cos(diag), 0);
    const b = b0.multiplyScalar(-1);
    handBind[hold].setFromRotationMatrix(new THREE.Matrix4().makeBasis(b, a, new THREE.Vector3().crossVectors(b, a)));
  } else {
    const tip = new THREE.Vector3(1, 0, 0).applyQuaternion(handRest[hold]);
    const yaw = k.gripYaw ?? 15;
    const want = (hold === 'R' ? yaw : -yaw) * (Math.PI / 180);
    const twist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(tip.z, tip.x) - want);
    handBind[hold].premultiply(twist);
    // 手心的空当是斜的（gripDiag 度：握着的东西从掌根斜到食指）。站直时兵器就顺着这个空当：把它往指尖那边压到这个角度
    const t2 = new THREE.Vector3(1, 0, 0).applyQuaternion(handBind[hold]);
    const h = Math.hypot(t2.x, t2.z);
    const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(t2.z / h, 0, -t2.x / h), diag - Math.atan2(-t2.y, h));
    handBind[hold].premultiply(lean);
  }
  // 拳头握在哪：手心离手腕多远（顺着小臂量；gripReach：照手的网格给，没给就取正面图上握点离手腕多远）；
  // 以及绑定时穿过手心的那根轴在小臂的坐标里指向哪（以后兵器转到别处，拳头就绕小臂拧过去对上它）
  const at = fig.weapon.userData.hold.at.clone().applyQuaternion(handBind[hold]);
  const reach = k.gripReach ?? Math.max(0.06, -at.y);
  // 绑定时手的朝向（小臂的坐标里）：长轴顺着小臂往下，握向是 tip 去掉顺着小臂的那一点分量。存它的逆，以后“现在的朝向 × 这个”就是手相对绑定时转了多少
  const grasp = (tip) => {
    const h0 = new THREE.Vector3(0, -1, 0);
    const g0 = tip.clone().addScaledVector(h0, -tip.dot(h0)).normalize();
    return { reach, tip, bindInv: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(h0, g0, new THREE.Vector3().crossVectors(h0, g0))).invert() };
  };
  const tipHold = new THREE.Vector3(rodY ? 0 : 1, rodY ? 1 : 0, 0).applyQuaternion(handBind[hold]);
  // palm.hold：兵器挂在哪只手上；palm.R / palm.L：这只手握东西时怎么握（没有的就是一直空着的手）。
  // 枪是两只手握一根杆，弓是左手握弓把、右手勾弦——另一只手的握法是这只手的镜像（手本身就是镜像着做的）。
  // exact：站直时兵器的握点也正好放在手心的空当里（后做的角色；老虎站直时剑的位置是照正面图上握点离手腕多远摆的，留着不动）
  const palm = { hold, diag, rodY, reach, tip: tipHold, exact: k.gripReach != null, [hold]: grasp(tipHold) };
  if (kind !== 'sword') palm[hold === 'R' ? 'L' : 'R'] = grasp(new THREE.Vector3(tipHold.x, tipHold.y, -tipHold.z));
  // 站直，量每根骨头相对身架的位置
  fig.handRest = handRest;
  fig.handBind = handBind;
  fig.handKeep = MODELS[species].fist ?? '';
  fig.setPose(restPose(species), 0);
  // “转一半”的节点：绑定时和它的关节一个朝向；以后转到“绑定时的朝向”和“现在的朝向”正中间（figure.js 的 setPose）
  const halfBind = fig.halfJoints.map((h) => {
    h.node.quaternion.copy(h.of.quaternion);
    return h.of.quaternion.clone();
  });
  fig.root.updateMatrixWorld(true);
  const rigInv = new THREE.Matrix4().copy(fig.rig.matrixWorld).invert();
  const inverses = k.bones.map((name) => new THREE.Matrix4().multiplyMatrices(rigInv, fig.joints[name].matrixWorld).invert());
  return { geometry: g, bones: k.bones, inverses, handBind, palm, halfBind, foreTwist: k.foreTwist ?? null };
}

/**
 * 给一个 Figure 搭上设计稿的身体和头。骨架节点的名字和古装人物一样（setPose 通用），尺寸取自设计稿。
 * 部件的面片是在“设计稿站姿”下给出的：先把骨架摆成那个站姿，再把每个部件换算到它那根骨头自己的坐标里。
 */
export function buildArtBeast(fig) {
  const L = fig.look;
  const species = L.beast;
  const d = MODELS[species];
  const J = d.joints;
  const j = fig.joints;
  const D = (fig.dims = dimsOf(d));
  fig.tall = d.height; // 拍小像、摆标签用
  const material = artMaterial(species, L.art);
  fig._mats.set('beastArt', material);
  const group = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const lift = RIG.waist - RIG.hip;
  const body = (j.body = group(fig.rig));
  j.skirt = group(body);
  j.skirtF = group(j.skirt);
  j.skirtB = group(j.skirt);
  // 骨架各关节相对的位置：第五版取站直的那一套（背面图 + 侧面图），第四版取正面图的
  const S = d.rest ?? J;
  const hipZ = Math.abs(S.hipR[2] - S.hipL[2]) / 2;
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 1 : -1;
    const hip = (j['hip' + side] = group(body, 0, 0, s * hipZ));
    const knee = (j['knee' + side] = group(hip, 0, -D.thigh, 0));
    j['foot' + side] = group(knee, 0, -D.shin, 0);
  }
  const torso = (j.torso = group(body, 0, lift, 0));
  j.tail = group(body, S.tail[0] - S.body[0], S.tail[1] - S.body[1], S.tail[2] - S.body[2]);
  const head = (j.head = group(torso, S.neck[0] - S.body[0], S.neck[1] - S.body[1] - lift, S.neck[2] - S.body[2]));
  // 第六版（老虎）：头是 body 里挂在 head 骨头上的普通部件，没有单独的那张“脸”
  if (d.head) head.add(headMesh(species, material));
  // 肩膀：侧面图上胳膊是从身体中线靠后一点的地方垂下来的（挺着胸），所以肩关节带一个往后的偏移
  const sx = d.rest ? (S.shoulderR[0] + S.shoulderL[0]) / 2 - S.body[0] : 0;
  const sy = (S.shoulderR[1] + S.shoulderL[1]) / 2 - S.body[1] - lift;
  const sz = Math.abs(S.shoulderR[2] - S.shoulderL[2]) / 2;
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 1 : -1;
    const shoulder = (j['shoulder' + side] = group(torso, sx, sy, s * sz));
    const elbow = (j['elbow' + side] = group(shoulder, 0, -D.upper, 0));
    j['drape' + side] = group(elbow);
    j['hand' + side] = group(elbow, 0, -D.fore, 0);
    // 蒙皮的角色：拳头不跟 hand（那个节点跟着兵器转，和小臂可以成任何角度），跟 palm——它只顺着小臂、绕小臂拧；
    // 拧的角度由 fore1–3 一段一段分摊在小臂上（figure.js 的 arm）。这几个节点都在手腕的位置。
    if (d.skin) for (const k of ['fore1', 'fore2', 'fore3', 'palm', 'halfPalm']) j[k + side] = group(elbow, 0, -D.fore, 0);
  }
  // 蒙皮的角色：每个关节（肩、肘、胯、膝、踝）再配一个“转一半”的节点，挂在它的上一级、和它同一个位置。
  // 关节那一圈顶点整圈跟它（tools/beast/build_clean.py 的 _weights）：关节弯多少，这一圈就转一半，大小不变。
  if (d.skin) {
    fig.halfJoints = [];
    for (const side of ['R', 'L']) {
      for (const k of ['Shoulder', 'Elbow', 'Hip', 'Knee', 'Foot']) {
        const of = j[k.toLowerCase() + side];
        const node = (j['half' + k + side] = group(of.parent, of.position.x, of.position.y, of.position.z));
        fig.halfJoints.push({ node, of });
      }
    }
    // 脖子也一样：头接在上衣上，领口往上那一圈跟“头转一半”
    fig.halfJoints.push({ node: (j.halfHead = group(j.head.parent, j.head.position.x, j.head.position.y, j.head.position.z)), of: j.head });
  }
  // 兵器（照设计稿做的）
  buildArms(fig, species);

  // 摆成设计稿（正面图）的站姿，把还在那个站姿下的部件换算到各自的骨头上（同一个物种只算一次）。
  // 第五版里大部分部件（放样的身体、脚、尾巴、空着的拳头）本来就在骨头自己的坐标里，不用换；只有握兵器的手还要。
  let cached = partCache.get(species);
  if (!cached) {
    fig.setPose(sheetPose(species), 0);
    fig.root.updateMatrixWorld(true); // 从根上整个更新一遍：下面既要用骨头的矩阵，也要用骨头在身架里的位置，两者得是同一次更新出来的
    // 空着的那只手相对小臂的样子，以后一直保持
    const handRest = { R: j.handR.quaternion.clone(), L: j.handL.quaternion.clone() };
    // 照侧面图做的拳头本来就是顺着小臂的
    for (const side of d.fist ?? '') handRest[side].identity();
    // 它在设计稿里相对躯干的位置（设计稿的站姿里躯干没有转，直接减就行）
    const chest = new THREE.Vector3(J.body[0], J.body[1] + lift, J.body[2]);
    const armRest = { R: V(J.wristR).sub(chest), L: V(J.wristL).sub(chest) };
    // 以及那时候手肘朝哪边拐（相对肩膀）
    const armPole = { R: V(J.elbowR).sub(V(J.shoulderR)), L: V(J.elbowL).sub(V(J.shoulderL)) };
    const b = d.body ?? { pos: '', lo: [0, 0, 0], hi: [0, 0, 0], uv: '', idx: '', parts: [] };
    const pos = unpack(b.pos, b.lo, b.hi);
    const uv = unit(b.uv);
    const idx = u16(b.idx);
    const shade = b.shade ? bytes(b.shade) : null;
    const fromRig = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const parts = b.parts.map((p) => {
      const bone = j[p.bone];
      fromRig.copy(bone.matrixWorld).invert().multiply(fig.rig.matrixWorld);
      if (d.rest && p.space !== 'bone' && (p.bone === 'handR' || p.bone === 'handL')) {
        // 骨架的尺寸取自另外两张图，摆正面图的站姿时手腕不一定正好够到画里的位置：差的那一点先补上，手才不会和手腕错开
        const want = J['wrist' + p.bone.slice(-1)];
        at.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(new THREE.Matrix4().copy(fig.rig.matrixWorld).invert());
        fromRig.multiply(new THREE.Matrix4().makeTranslation(at.x - want[0], at.y - want[1], at.z - want[2]));
      }
      const slice = idx.subarray(p.start, p.start + p.count);
      let lo = Infinity;
      let hi = -1;
      for (const i of slice) {
        if (i < lo) lo = i;
        if (i > hi) hi = i;
      }
      const n = hi - lo + 1;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos.slice(lo * 3, (hi + 1) * 3), 3));
      const u = uv.slice(lo * 2, (hi + 1) * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
      g.setAttribute('uvB', new THREE.BufferAttribute(u, 2));
      const aux = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) aux[i * 3] = aux[i * 3 + 1] = 1;
      g.setAttribute('aux', new THREE.BufferAttribute(aux, 3));
      const col = new Float32Array(n * 3).fill(1);
      if (shade) for (let i = 0; i < n; i++) col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = srgb(shade[lo + i] / 255);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(Uint16Array.from(slice, (i) => i - lo), 1));
      if (p.space !== 'bone') g.applyMatrix4(fromRig);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return { bone: p.bone, geometry: g };
    });
    cached = { parts, handRest, armRest, armPole };
    if (d.skin) cached.skin = bindSkin(fig, species, handRest);
    partCache.set(species, cached);
  }
  fig.handRest = cached.handRest;
  fig.handBind = cached.skin?.handBind;
  fig.palm = cached.skin?.palm;
  fig.foreTwist = cached.skin?.foreTwist ?? null;
  fig.halfBind = cached.skin?.halfBind;
  fig._palmTwist = { R: 0, L: 0 };
  fig._palmFlip = { R: false, L: false };
  fig._gripOff = { R: 0, L: 0 };
  fig.handKeep = d.fist ?? '';
  fig.armRest = cached.armRest;
  fig.armPole = cached.armPole;
  for (const p of cached.parts) {
    const mesh = new THREE.Mesh(p.geometry, material);
    mesh.castShadow = true;
    j[p.bone].add(mesh);
  }
  if (cached.skin) {
    // 整个身体是一个蒙皮的网格，挂在身架上；骨头就是这个人物自己的那些关节
    const mesh = new THREE.SkinnedMesh(cached.skin.geometry, material);
    mesh.castShadow = true;
    mesh.frustumCulled = false; // 包围球是站直时算的，动作一大就不准；一场戏里就几个人，不裁了
    fig.rig.add(mesh);
    mesh.bind(new THREE.Skeleton(cached.skin.bones.map((n) => j[n]), cached.skin.inverses.map((m) => m.clone())), new THREE.Matrix4());
    mesh.userData.bones = cached.skin.bones; // 每根骨头的名字、每一件占哪一段三角形（检查蒙皮的脚本要用）
    mesh.userData.parts = d.skin.parts;
    fig.skin = mesh;
  }
  fig.root.traverse((o) => {
    if (o.isMesh) o.userData.cast = o.castShadow;
  });
}

/** 按场景的光算一个整体的偏色（相对默认光），让贴原画的角色和打光的场景不脱节。 */
export function setArtLight(mood = {}) {
  const mix = (m) => {
    const sky = new THREE.Color(m.sky ?? 0xfff6e4).multiplyScalar((m.ambient ?? 1.25) * 0.6);
    const ground = new THREE.Color(m.ground ?? 0x8a7f6c).multiplyScalar((m.ambient ?? 1.25) * 0.15);
    const sun = new THREE.Color(m.sun ?? 0xfff1d6).multiplyScalar((m.sunPower ?? 2.1) * 0.35);
    return sky.add(ground).add(sun);
  };
  const a = mix(mood);
  const b = mix({});
  const clamp = (v) => Math.max(0.62, Math.min(1.2, v));
  ART_LIGHT.value.setRGB(clamp(a.r / b.r), clamp(a.g / b.g), clamp(a.b / b.b));
}
