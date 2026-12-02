// 检查蒙皮：各种姿势下，模型有没有被“捏扁”。
//
// 蒙皮的毛病在站直的时候看不出来——站直就是绑定时的样子，谁也没动。要摆起姿势来：关节转得多了，一圈顶点如果是两根骨头各带一半，
// 这一圈就往里缩（转 90° 缩到七成，转 180° 缩成一个点，像拧糖纸）。这里把老虎摆进正面图的站姿、站架、防御、奔跑、认输和每一招的各个时刻，
// 逐个三角形比“现在的面积 / 绑定时的面积”，按部件报最小值；同时报握兵器的手绕小臂拧了多少度（带“反”的是换成了反握）、
// 手握着的方向和兵器还差多少度（手腕最多弯 35°，兵器比这更顺着小臂时就差出来了：剑柄会斜着穿过手心的空当）。
//
// 怎么算不过：光着的胳膊（小臂 + 手，armR / armL）上有三角形小于绑定时的 0.25 倍——那是一圈顶点塌下去了（拧糖纸、骨头缩了）。
// 这个数分不出“轻微变细”：手腕往一边弯到头（50°）时弯的那一侧本来就收到 0.4 上下，小臂拧一百四五十度时每一段被扭得斜过去、面积也只剩 0.28，
// 这两样都不是塌。胳膊好不好看，还是要看图。
// 衣服（上衣 jacket、裤子连腿脚 legs）只报数、不判：肥大的袖子和裤腿在关节里侧本来就要叠在一起（半径 65 像素的袖筒弯 90°，
// 里侧 65 像素之内的那几圈一定互相穿过去），那里的面被压扁是褶子，不是毛病；它们好不好要看图（外轮廓有没有缩、有没有戳出来的角）。
//
// 枪（狼）、弓（狐狸）另外报：两只手各自拧了多少、握偏多少，以及“手心离它该握的那根东西多远”（毫米）——
// 枪：两只手的手心离枪杆的轴线；弓：左手手心离弓把，右手（拉弦的时候）离搭箭的那一点。手心够不着的姿势这里就不是 0。
//
// 用法：node tools/skin_check.mjs [--weapon=W_SWORD|W_SPEAR|W_BOW]   （先 node tools/build.mjs --dev；默认剑 = 老虎）
//       node tools/skin_check.mjs --selftest  先验这个脚本自己：把右手那根骨头缩到三成再量，应该报不过
import { serve, launch } from './shot.mjs';

const weapon = (process.argv.find((a) => a.startsWith('--weapon=')) ?? '--weapon=W_SWORD').slice(9);
const W = `cast=beast&who=PLAYER&w=${weapon}`;
const BEAST = { W_SWORD: 'B_TIGER', W_SPEAR: 'B_WOLF', W_BOW: 'B_FOX' }[weapon];
const CLIPS = { W_SWORD: ['slash', 'thrust', 'heavy', 'sweep', 'guardcut'], W_SPEAR: ['thrust', 'pierce', 'glide', 'sweep', 'butt'], W_BOW: ['shoot', 'power', 'fan', 'snap', 'focus'] }[weapon];
const urls = [
  ['正面图的站姿', `lab.html?view=beasts&who=${BEAST}&pose=art`],
  ['站架 / 防御 / 奔跑 ×2 / 认输 ×2', `lab.html?view=states&${W}`],
  ...CLIPS.map((c) => [`招式 ${c}（9 个时刻）`, `lab.html?view=clip&${W}&clip=${c}&n=9`]),
];
const LIMIT = 0.25;
const BARE = ['armR', 'armL'];
const selftest = process.argv.includes('--selftest');
const server = await serve();
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 900, height: 600 } });
let bad = 0;
let worst = 0;      // 手心离它握的东西最远的一次（毫米）
let folds = 0;      // 肘窝里叠在一起的面（带 ~ 的；不算不过）
for (const [label, u] of urls) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/${u}`);
  await page.waitForTimeout(2500);
  const res = await page.evaluate(([selftest, bare]) => {
    const out = [];
    if (selftest) for (const f of globalThis.labFigures ?? []) f.joints.palmR?.scale.set(0.3, 0.3, 0.3);
    for (const f of globalThis.labFigures ?? []) {
      const o = f.skin;
      if (!o) continue;
      f.root.updateMatrixWorld(true);
      o.skeleton.update();
      const g = o.geometry;
      const pos = g.attributes.position;
      const idx = g.index.array;
      const n = pos.count;
      const P = new Float32Array(n * 3);
      const v = pos.array[0] * 0 === 0 ? new (Object.getPrototypeOf(o.position).constructor)() : null;
      for (let i = 0; i < n; i++) {
        o.getVertexPosition(i, v);
        P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
      }
      const area = (A, a, b, c) => {
        const ux = A[b * 3] - A[a * 3], uy = A[b * 3 + 1] - A[a * 3 + 1], uz = A[b * 3 + 2] - A[a * 3 + 2];
        const vx = A[c * 3] - A[a * 3], vy = A[c * 3 + 1] - A[a * 3 + 1], vz = A[c * 3 + 2] - A[a * 3 + 2];
        return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      };
      const parts = {};
      // 手肘那一圈（跟“肘转一半”的顶点）：光着的胳膊（狼、狐狸）手肘露在外面，弯到一百二三十度时肘窝里侧的面本来就要叠到一起，
      // 那是胳膊弯起来的褶子，不是哪一圈塌了——这些面另外数（creased），不算进“不过”里。老虎的手肘在袖子里，没有这样的面。
      const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      const elbow = (i) => /^halfElbow/.test(o.userData.bones[si.getX(i)]) || (sw.getY(i) > 0.01 && /^halfElbow/.test(o.userData.bones[si.getY(i)]));
      for (const p of o.userData.parts) {
        let lo = 9, hi = 0, low = 0, creased = 0;
        for (let t = p.start; t < p.start + p.count; t += 3) {
          const a0 = area(pos.array, idx[t], idx[t + 1], idx[t + 2]);
          if (a0 < 2e-6) continue;       // 两平方毫米以下的小面不算
          const r = area(P, idx[t], idx[t + 1], idx[t + 2]) / a0;
          const fold = bare.includes(p.name) && (elbow(idx[t]) || elbow(idx[t + 1]) || elbow(idx[t + 2]));      // 衣服照旧整件报数
          if (fold) {
            if (r < 0.25) creased++;
            continue;
          }
          if (r < lo) lo = r;
          if (r > hi) hi = r;
          if (r < 0.25) low++;
        }
        parts[p.name] = [lo, hi, low, creased];
      }
      const tw = f._palmTwist ? Math.round((f._palmTwist[f.palm.hold] * 180) / Math.PI) : null;
      // 每只握东西的手：拧了多少、握偏多少、手心离那根东西多远
      const V3 = Object.getPrototypeOf(o.position).constructor;
      const hands = {};
      const wm = f.weapon.matrixWorld.elements;
      const wo = new V3(wm[12], wm[13], wm[14]);
      const wx = new V3(wm[0], wm[1], wm[2]).normalize();
      const scale = Math.hypot(f.root.matrixWorld.elements[0], f.root.matrixWorld.elements[1], f.root.matrixWorld.elements[2]) || 1;
      for (const side of ['R', 'L']) {
        const P = f.palm[side];
        if (!P) continue;
        const c = f.joints['palm' + side].localToWorld(new V3(0, -P.reach, 0));
        let dist = null;
        if (f.style === 'bow') {
          // 左手：离弓把（兵器的原点）；右手：离搭箭的那一点（弦的中点，setPull 摆的箭尾）——只在拉弦的时候量
          if (side === 'L') dist = c.distanceTo(wo);
          else if (f._pullAt) dist = c.distanceTo(f.weapon.localToWorld(new V3(f._pullAt, 0, 0)));
        } else {
          const d = c.clone().sub(wo);
          dist = d.addScaledVector(wx, -d.dot(wx)).length();
        }
        hands[side] = {
          twist: Math.round((f._palmTwist[side] * 180) / Math.PI), flip: f._palmFlip[side], off: Math.round((f._gripOff[side] * 180) / Math.PI),
          dist: dist === null ? null : Math.round((dist / scale) * 1000),
        };
      }
      out.push({ parts, hands, twist: tw, flip: f._palmFlip ? f._palmFlip[f.palm.hold] : null, off: f._gripOff ? Math.round((f._gripOff[f.palm.hold] * 180) / Math.PI) : null });
    }
    return out;
  }, [selftest, BARE]);
  console.log(`== ${label}`);
  const names = Object.keys(res[0]?.parts ?? {});
  console.log('   拧(度)     ' + res.map((r) => `${r.twist}${r.flip ? '反' : ''}`.padStart(9)).join(''));
  console.log('   握偏(度)   ' + res.map((r) => `${r.off}`.padStart(9)).join(''));      // 手握着的方向和兵器还差多少（0 = 剑柄正好顺着手心的空当）
  if (weapon !== 'W_SWORD') {
    for (const side of ['R', 'L']) {
      if (!res[0]?.hands[side]) continue;
      const name = side === 'R' ? '右手' : '左手';
      console.log(`   ${name}拧     ` + res.map((r) => `${r.hands[side].twist}${r.hands[side].flip ? '反' : ''}`.padStart(9)).join(''));
      console.log(`   ${name}握偏   ` + res.map((r) => `${r.hands[side].off}`.padStart(9)).join(''));
      console.log(`   ${name}离(毫米)` + res.map((r) => `${r.hands[side].dist ?? '-'}`.padStart(9)).join(''));
      res.forEach((r, i) => {
        if (u.includes('view=states') && i === 0) return;      // 这一页的第一个人物没摆姿势（站直，手不在兵器上）
        if (r.hands[side].dist !== null && r.hands[side].dist > worst) worst = r.hands[side].dist;
      });
    }
  }
  for (const k of names) {
    const judged = BARE.includes(k);
    console.log('   ' + k.padEnd(10) + res.map((r) => `${r.parts[k][0].toFixed(2)}${judged && r.parts[k][2] ? '!' : r.parts[k][3] ? '~' : ' '}`.padStart(9)).join(''));
    if (judged) for (const r of res) bad += r.parts[k][2];
    if (judged) for (const r of res) folds += r.parts[k][3];
  }
  await page.close();
}
await browser.close();
server.close();
console.log(bad ? `胳膊上有 ${bad} 个三角形被捏到绑定时面积的 ${LIMIT} 以下。` : `胳膊上没有三角形被捏到绑定时面积的 ${LIMIT} 以下。`);
if (folds) console.log(`另有 ${folds} 个肘窝里的面（带 ~ 的时刻）叠到了绑定时面积的 ${LIMIT} 以下：手肘弯得深时的褶子。`);
if (weapon !== 'W_SWORD') console.log(`手心离它握的东西最远的一次：${worst} 毫米。`);
process.exit(bad ? 1 : 0);
