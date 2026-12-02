// 美术实验页：只给开发时看人物、动作和场景用，不进正式版本。
// lab.html?view=figures                      所有角色站一排
// lab.html?view=clip&who=PLAYER&w=W_SWORD&clip=slash   一个动作按时间摆开
// lab.html?view=states&w=W_SWORD             站架 / 奔跑 / 防御 / 认输
// 通用：pitch 俯角、r 取景半径、orbit 绕场地转多少度、face 人物朝向
import * as THREE from 'three';
import { Stage, toWorld, yawOf } from './view/stage.js';
import { Figure } from './view/figure.js';
import { Cast, makeFigure } from './view/cast.js';
import { BEASTS } from './view/beast.js';
import { artReady, sheetPose, restPose, artInfo } from './view/beast_art.js';
import { Animator } from './view/animator.js';
import { CLIPS, sampleClip, clipStart, clipEnd, fullPose, RUN, GUARD, yieldClip } from './view/poses.js';
import { toon } from './view/toon.js';
import { buildScene } from './view/scenery.js';
import { portrait } from './view/portraits.js';
import { CombatView } from './view/combat_view.js';
import { DATA } from './data.js';
import { Content } from './core/content.js';
import { Rules } from './core/rules.js';
import { CombatSetup } from './core/combat_setup.js';
import { EnemyAI } from './ai/enemy_ai.js';
import { Bot } from '../tests/bot.js';
import { Insight } from './ui/insight.js';

await artReady;
const q = new URLSearchParams(location.search);
const canvas = document.createElement('canvas');
canvas.style.cssText = 'width:100%;height:100%;display:block';
document.getElementById('app').appendChild(canvas);
const stage = new Stage(canvas);
globalThis.stage = stage;

const view = q.get('view') ?? 'figures';
const face = Number(q.get('face') ?? 270);
const num = (k, d) => Number(q.get(k) ?? d);

function plainGround(r = 8) {
  const g = new THREE.Mesh(new THREE.CircleGeometry(r * 3, 48), toon(0xd9cfb6));
  g.rotation.x = -Math.PI / 2;
  g.receiveShadow = true;
  g.userData.ground = true;
  stage.world.add(g);
}

function place(fig, i, n, gap = 1.5) {
  fig.root.position.copy(toWorld([(i - (n - 1) / 2) * gap, 0]));
  fig.root.rotation.y = yawOf(face);
  stage.world.add(fig.root);
}

if (view !== 'scene' && view !== 'fight') plainGround();
const ROSTER = [['PLAYER', 'W_SWORD'], ['E_SWORD', 'W_SWORD'], ['E_SPEAR', 'W_SPEAR'], ['E_GUARD', 'W_SWORD'], ['E_BOW', 'W_BOW'], ['M_SWORD', 'W_SWORD'], ['M_SPEAR', 'W_SPEAR'], ['M_BOW', 'W_BOW']];

Cast.mode = q.get('cast') === 'beast' ? 'beast' : 'human';
const make = (who, w) => {
  const f = Cast.mode === 'beast' ? makeFigure(who, w) : new Figure(who, w);
  (globalThis.labFigures ??= []).push(f); // 调试用：在页面里直接看这个人物的骨架（tools/skin_check.mjs）
  return f;
};
if (view === 'heads') {
  // lab.html?view=heads[&turn=25]：三张脸的特写（用拍小像的办法），和设计稿的脸并排比
  Cast.mode = 'beast';
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;inset:0;display:flex;background:#968c86;align-items:center;justify-content:center;gap:0';
  for (const [w, turn] of [['W_SWORD', num('turn', 14)], ['W_SPEAR', num('turn2', 48)], ['W_BOW', num('turn2', 48)]]) {
    const img = document.createElement('img');
    img.src = portrait(stage, 'PLAYER', w, { w: 380, h: 420, zoom: num('zoom', 2.7), lift: num('lift', 0.87), turn, pitch: num('hp', 2), state: 'sheet' + w });
    img.style.cssText = 'width:380px;height:420px';
    box.appendChild(img);
  }
  document.getElementById('app').appendChild(box);
} else if (view === 'beasts') {
  // lab.html?view=beasts[&who=B_TIGER,B_WOLF,B_FOX][&pose=art|rest|sheet|stance|guard][&flash=0.6][&fade=0.5][&arms=0]
  // pose=art：正面设计稿的站姿；pose=rest：站直（背面图、侧面图的站法）——和设计稿并排对比用。pose=sheet：第三版时手调的近似站法，留着备查
  const SHEET = {
    tiger: { hips: [0, -0.04, 0], turn: 0, lean: 3, head: [0, 2], rf: [0.04, 0, 0.3], lf: [-0.02, 0, -0.3], rfYaw: -18, lfYaw: 18, rh: [0.16, 0.66, 0.56], wdir: [0.62, -0.55, 0.56], wroll: 70, lh: [0.12, 0.66, -0.56] },
    wolf: { hips: [0, -0.02, 0], turn: 0, lean: 2, head: [-8, 0], rf: [0.02, 0, 0.24], lf: [0, 0, -0.24], rfYaw: -15, lfYaw: 15, rh: [0.22, 0.84, 0.3], wdir: [0.02, 0.95, -0.3], grip: 0.5 },
    fox: { hips: [0, -0.02, 0], turn: 0, lean: 2, head: [-6, 0], rf: [0.02, 0, 0.2], lf: [0, 0, -0.2], rfYaw: -15, lfYaw: 15, lh: [0.3, 0.86, -0.14], wdir: [0.35, -0.9, 0.2], wroll: 0, rh: [0.24, 0.9, 0.2] },
  };
  const list = (q.get('who') ?? 'B_TIGER,B_WOLF,B_FOX').split(',');
  const shown = [];
  // 每个角色脚下那一点、和它正上方一米处，在屏幕上的位置（tools/compare_beasts.mjs 用它把截图和设计稿对齐）
  window.__labAnchors = () =>
    shown.map(([sp, f]) => {
      f.root.updateWorldMatrix(true, false);
      const at = (y) => stage.worldToScreen(new THREE.Vector3(0, y, 0).applyMatrix4(f.root.matrixWorld));
      return { species: sp, foot: at(0), up: at(1) };
    });
  // 每根骨头在这个角色自己的坐标里的位置（米）：核对“摆出来的姿势”和量出来的关节对不对得上
  window.__labJoints = () =>
    shown.map(([sp, f]) => {
      f.root.updateWorldMatrix(true, true);
      const inv = new THREE.Matrix4().copy(f.rig.matrixWorld).invert();
      const out = { species: sp };
      for (const [name, j] of Object.entries(f.joints)) {
        if (j && j.isObject3D) out[name] = new THREE.Vector3().setFromMatrixPosition(j.matrixWorld).applyMatrix4(inv).toArray().map((v) => Math.round(v * 1000) / 1000);
      }
      return out;
    });
  list.forEach((k, i) => {
    const sp = BEASTS[k].beast;
    const w = { tiger: 'W_SWORD', wolf: 'W_SPEAR', fox: 'W_BOW' }[sp];
    const f = new Figure('PLAYER', w, BEASTS[k]);
    shown.push([sp, f]);
    (globalThis.labFigures ??= []).push(f); // 调试用：在页面里直接看这个人物的骨架
    place(f, i, list.length, num('gap', 1.9));
    const mode = q.get('pose') ?? 'stance';
    // &flash=0.6 / &fade=0.5：看受击闪白、淡出时各份材质（包括兵器、弓弦）是不是都跟着变
    if (q.get('flash')) f.setFlash(num('flash', 0.6), 0xffffff);
    if (q.get('fade')) f.setOpacity(num('fade', 0.5));
    // &arms=0：不要兵器（侧面图上没画兵器）
    if (q.get('arms') === '0' && f.weapon) f.weapon.visible = false;
    if (mode === 'art') f.setPose(sheetPose(sp), 0);
    else if (mode === 'rest' && artInfo(sp).rest) f.setPose(restPose(sp), 0);
    else if (mode === 'sheet' && sp !== 'fox') f.setPose(fullPose(f.style, SHEET[sp]), 0);
    else if (mode === 'sheet') f.setPose(fullPose(f.style, { turn: -30, head: [26, 0] }), 0);
    else {
      const a = new Animator(f);
      if (mode === 'guard') a.guard(0);
      stage.onUpdate((dt) => a.update(dt));
    }
  });
} else if (view === 'figures') {
  ROSTER.forEach(([t, w], i) => {
    const f = new Figure(t, w);
    place(f, i, ROSTER.length, num('gap', 1.5));
    const a = new Animator(f);
    stage.onUpdate((dt) => a.update(dt));
  });
} else if (view === 'clip') {
  const who = q.get('who') ?? 'PLAYER';
  const w = q.get('w') ?? 'W_SWORD';
  const probe = make(who, w);
  const clip = CLIPS[probe.style][q.get('clip') ?? 'slash'];
  const n = num('n', 7);
  const t0 = num('t0', clipStart(clip));
  const t1 = num('t1', clipEnd(clip));
  for (let i = 0; i < n; i++) {
    const f = i === 0 ? probe : make(who, w);
    place(f, i, n, num('gap', 1.7));
    f.setPose(sampleClip(f.style, clip, t0 + ((t1 - t0) * i) / (n - 1), {}), 0);
  }
} else if (view === 'states') {
  const who = q.get('who') ?? 'PLAYER';
  const w = q.get('w') ?? 'W_SWORD';
  const mk = () => make(who, w);
  const style = mk().style;
  const yc = yieldClip(style);
  const poses = [fullPose(style), fullPose(style, GUARD[style]), null, null, sampleClip(style, yc, 0.16, {}), sampleClip(style, yc, 0.6, {})];
  poses.forEach((p, i) => {
    const f = mk();
    place(f, i, poses.length, num('gap', 1.7));
    if (p) f.setPose(p, 0);
    else {
      const a = new Animator(f);
      a.run(0);
      a.advance(i === 2 ? 0.3 : 0.95);
      a.update(0.2);
    }
  });
}
if (view === 'scene') {
  const r = num('radius', 6.5);
  const sc = buildScene(q.get('theme') ?? 'court', r, stage);
  stage.world.add(sc.group);
  stage.onUpdate((dt, t) => sc.update(dt, t));
  const cast = [['PLAYER', q.get('w') ?? 'W_SWORD', [0, -0.62 * r], 90], ['E_SWORD', 'W_SWORD', [-0.34 * r, 0.4 * r], 280], ['E_SPEAR', 'W_SPEAR', [0.34 * r, 0.4 * r], 250], ['M_SWORD', 'W_SWORD', [0.1 * r, 0.05 * r], 265]];
  if (q.get('cast') !== '0') for (const [t, w, pos, f] of cast) {
    const fig = new Figure(t, w);
    fig.root.position.copy(toWorld(pos));
    fig.root.rotation.y = yawOf(f);
    stage.world.add(fig.root);
    const a = new Animator(fig);
    stage.onUpdate((dt) => a.update(dt));
  }
}
if (view === 'fight') {
  // lab.html?view=fight&node=N03&w=W_SWORD&rounds=1&freeze=0.66[&tech=T_SW_SWEEP]
  Content.load(DATA);
  const w = q.get('w') ?? 'W_SWORD';
  const techs = (q.get('tech') ?? Content.weapon(w).start_technique).split(',');
  let snap = CombatSetup.build(q.get('node') ?? 'N03', w, 100, 100, { techniques: techs, qinggong: 'Q_WINDSTEP', passives: [] });
  if (q.get('mix')) {
    // 照设计稿第二张图摆：持剑的玩家对一个枪手、一个弓手，石板院子
    const me = CombatSetup.playerActor(w, 100, 100, { techniques: techs, qinggong: 'Q_WINDSTEP', passives: [] });
    me.pos = [-2.6, -2.4];
    me.facing = 35;
    const e1 = CombatSetup.enemyActor('E_SPEAR', 1);
    e1.pos = [0.8, 0.4];
    e1.facing = 215;
    const e2 = CombatSetup.enemyActor('E_BOW', 2);
    e2.pos = [3.6, 3.2];
    e2.facing = 215;
    snap = CombatSetup.custom(6.5, [me, e1, e2], [], 'court');
  }
  let locked = EnemyAI.planAll(snap);
  const cv = new CombatView(stage);
  globalThis.cv = cv;
  cv.build(snap);
  const play = (visible) => {
    const cmd = Bot.choose(snap, locked);
    const res = Rules.resolveRound(snap, cmd, locked, {});
    const before = snap;
    if (res.outcome === 'CONTINUE') {
      snap = Rules.nextRound(res.state);
      locked = EnemyAI.planAll(snap);
    } else snap = res.state;
    return { res, before };
  };
  for (let i = 0; i < num('rounds', 0); i++) play();
  cv.sync(snap);
  if (q.get('freeze') !== null) {
    Rules.playerOf(snap).qi = 9;
    const lockedNow = locked;
    const me = Rules.playerOf(snap);
    let cmd = Bot.choose(snap, lockedNow);
    if (q.get('force')) {
      const foe = Rules.living(snap, 1)[0];
      const face = Math.round((Math.atan2(foe.pos[1] - me.pos[1], foe.pos[0] - me.pos[0]) * 180) / Math.PI);
      cmd = Rules.command(snap.round, 'player', 'TECHNIQUE', me.pos, face, q.get('force'));
    }
    const res = Rules.resolveRound(snap, cmd, lockedNow, {});
    if (!res.ok) console.error('指令不合法', res.error);
    cv.playRound(res.events, res.state, 1);
    const steps = Math.round(num('freeze', 0.6) * 120);
    for (let i = 0; i < steps; i++) cv.update(1 / 120);
    cv.timeScale = 0;
  } else {
    // &reach=1：把每个对手走得到 / 够得着的圈都画出来（第一个画得重一些，就像正在看它）
    if (q.get('reach')) cv.showReach(Rules.living(snap, 1).map((f, i) => ({ pos: f.pos, ...Insight.reachOf(snap, f), strong: i === 0 })));
    const me = Rules.playerOf(snap);
    cv.showPreview({ start: me.pos, moveLimit: 3, dest: [me.pos[0] + 1.2, me.pos[1] + 1.6], facing: 70, profile: me.basic, legal: true, hits: [], step: 'FACING' });
  }
}
// 检查模型本身用的两种看法：
//   &wire=1  在模型上叠一层线框（每条三角形的边）；&wire=2 只看线框（面涂成纸色，看得清线怎么走）
//   &inside=1 把所有“背面”涂成红色——正常的封闭模型从外面一点红都看不到；看到红色就是破面（有洞、面翻了、或者能看进模型里面）
if (q.get('wire') || q.get('inside')) {
  const meshes = [];
  stage.world.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position && !o.userData.overlay) meshes.push(o); });
  for (const o of meshes) {
    // 只看线框时地面不画（它自己那一圈放射线会和脚的线搅在一起）
    if (o.userData.ground) {
      if (q.get('wire') === '2') o.visible = false;
      continue;
    }
    if (o.isSkinnedMesh) {
      // 蒙皮的网格：叠上去的那一层也得是蒙皮的、绑同一副骨架，不然它停在站直的样子不跟着动
      const add = (mat) => {
        const m = new THREE.SkinnedMesh(o.geometry, mat);
        m.userData.overlay = true;
        m.frustumCulled = false;
        o.parent.add(m);
        m.bind(o.skeleton, o.bindMatrix);
      };
      if (q.get('wire')) {
        add(new THREE.MeshBasicMaterial({ color: 0x1a1a1a, wireframe: true, transparent: true, opacity: 0.85 }));
        if (q.get('wire') === '2') o.material = new THREE.MeshBasicMaterial({ color: 0xe9e2cf, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      }
      if (q.get('inside')) add(new THREE.MeshBasicMaterial({ color: 0xff2020, side: THREE.BackSide }));
      continue;
    }
    if (q.get('wire')) {
      const lines = new THREE.LineSegments(new THREE.WireframeGeometry(o.geometry), new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.85 }));
      lines.userData.overlay = true;
      o.add(lines);
      if (q.get('wire') === '2') o.material = new THREE.MeshBasicMaterial({ color: 0xe9e2cf, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    }
    if (q.get('inside')) {
      const back = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ color: 0xff2020, side: THREE.BackSide }));
      back.userData.overlay = true;
      o.add(back);
    }
  }
}
stage.world.rotation.y = (num('orbit', 0) * Math.PI) / 180;
if (view !== 'scene' && view !== 'fight') stage.viewFrac = { x: 0.02, y: 0.1, w: 0.96, h: 0.8 };
stage.pitch = (num('pitch', view === 'scene' || view === 'fight' ? 44 : 50) * Math.PI) / 180;
// &fov=5：换成长焦镜头（镜头自动退远），透视小得多，和设计稿那种接近正视的画法才对得上
if (q.get('fov')) {
  stage.camera.fov = num('fov', 22);
  stage.camera.updateProjectionMatrix();
}
if (view !== 'fight') stage.frameTo(0, num('cz', 0), num('r', view === 'scene' ? num('radius', 6.5) : 5.6), true);
stage.start();
