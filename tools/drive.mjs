// 用无头浏览器真的把游戏点一遍：鼠标（或手指）点牌、点落点、点朝向，和玩家的操作路径一样。
// 用法：node tools/drive.mjs <脚本> [--size=1600x900] [--touch] [--weapon=W_SWORD] [--seed=7] [--out=/tmp/drive] [--policy=left|right|fights|calm]
//   tour  每种页面各截一张图（标题、选兵器、路上、战斗的几个时刻、战后）
//   full  打完整一局，汇报结果
//   peek  进到第 --battle=N 场战斗（默认第 1 场），细看第 --foe=N 个对手（默认第 1 个），把“看对手”的几种情况各截一张图，并检查：
//         对手这一回合的打算哪里都没有画、界面拿不到；悬停 / 长按能看到它走得到哪、够得着哪；长按不会误落子
import { mkdirSync } from 'node:fs';
import { serve, launch } from './shot.mjs';

const args = Object.fromEntries(process.argv.slice(3).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']));
const script = process.argv[2] ?? 'tour';
const [W, H] = (args.size ?? '1600x900').split('x').map(Number);
const touch = !!args.touch;
const out = args.out ?? '/tmp/drive';
const weapon = args.weapon ?? 'W_SWORD';
mkdirSync(out, { recursive: true });

const server = await serve();
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => {
  if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL/.test(m.text()))) problems.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => problems.push('[pageerror] ' + e.message));

const shot = async (name) => {
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('  图', `${out}/${name}.png`);
};
const wait = (ms) => page.waitForTimeout(ms);
const tap = async (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
const clickText = async (text) => {
  const el = page.locator(`text=${text}`).first();
  await el.waitFor({ timeout: 8000 });
  await el.scrollIntoViewIfNeeded(); // 小屏幕上要先滚到看得见（玩家也得滚）
  const box = await el.boundingBox();
  await tap(box.x + box.width / 2, box.y + box.height / 2);
};
const phase = () => page.evaluate(() => globalThis.__app.run?.phase ?? '');

await page.goto(`http://127.0.0.1:${server.address().port}/dev.html?fresh=1${args.cast ? '&cast=' + args.cast : ''}`);
await page.waitForFunction(() => globalThis.__app && globalThis.__app.stage, null, { timeout: 20000 });
await wait(1200);
if (script === 'tour') await shot('01-title');
await clickText('启程');
await wait(700);
if (script === 'tour') await shot('02-weapons');

// 选兵器：点对应的牌（用固定种子开局，结果可复现）
await page.evaluate(([w, seed]) => globalThis.__app.startRun(w, seed), [weapon, Number(args.seed ?? 7)]);
await wait(600);

let battles = 0;
let rounds = 0;
// 战后各页点牌有没有生效（以前不查：牌在一屏以外时点空了，买东西那一步就悄悄跳过去了，照样算走完）
let took = 0;
let missed = 0;
const stamp = () =>
  page.evaluate(() => {
    const r = globalThis.__app.run;
    return JSON.stringify([r.silver, r.hp, r.learned, r.steps.length, r.phase]);
  });
let shotCombat = script === 'tour';

/** 在画布上把规则坐标换成页面上的点。 */
const toScreen = (p) => page.evaluate((pp) => {
  const a = globalThis.__app;
  const r = a.canvas.getBoundingClientRect();
  const s = a.view.ruleToScreen(pp);
  return { x: r.left + s.x, y: r.top + s.y };
}, p);

/** 等镜头停稳（回合开始、换牌时镜头会缓缓挪一下；没停稳就点，点到的地面位置会偏十几厘米）。 */
async function settle(p) {
  let last = await toScreen(p);
  for (let i = 0; i < 25; i++) {
    await wait(80);
    const now = await toScreen(p);
    if (Math.hypot(now.x - last.x, now.y - last.y) < 0.35) return now;
    last = now;
  }
  return last;
}

/**
 * 朝向要点在哪：沿着想要的方向找一处空地——不压在任何对手身上（点在对手身上会被当成“先打他”，朝向跟着转过去），
 * 也不压在界面上，离落点也别太近（太近算“没指方向”）。玩家瞄“它要去的地方”时也是这么点的。
 */
async function aimPoint(cmd) {
  const rad = (cmd.facing_degrees * Math.PI) / 180;
  let first = null;
  for (const d of [1.6, 2.4, 1.1, 3.2, 2.0, 4.0, 2.8, 5.0, 0.8, 6.5, 3.6, 1.35, 0.6, 8.0]) {
    const s = await toScreen([cmd.destination[0] + Math.cos(rad) * d, cmd.destination[1] + Math.sin(rad) * d]);
    first ??= s;
    // 空地：这一点和它周围 5 个像素点下去，都不算点在哪个对手身上（问的是战斗界面自己的判断）
    const clear = await page.evaluate(([x, y, finger]) => {
      const a = globalThis.__app;
      const r = a.canvas.getBoundingClientRect();
      if (document.elementFromPoint(x, y) !== a.canvas) return false;
      return [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([ox, oy]) => a.hud.foeAt(x - r.left + ox, y - r.top + oy, finger) === '');
    }, [s.x, s.y, touch]);
    if (clear) return s;
  }
  return first;
}

/** 点出去的指令和自动玩家想下的是不是同一条（落点差 8 厘米以内、朝向差 3° 以内）。不一样的记下来，最后汇报。 */
const strayed = [];
let compared = 0;
async function compareSent(cmd, round, hasAttack) {
  const sent = await page.evaluate(() => {
    const rp = globalThis.__app.run.replay;
    const rounds = rp[rp.length - 1].rounds;
    return rounds[rounds.length - 1]?.player ?? null;
  });
  compared += 1;
  if (!sent) return strayed.push(`第 ${battles} 战第 ${round} 回合：没有提交上去`);
  const why = [];
  if (sent.kind !== cmd.kind || (sent.technique_id ?? '') !== (cmd.technique_id ?? '')) why.push(`行动 ${sent.kind}/${sent.technique_id} ≠ ${cmd.kind}/${cmd.technique_id}`);
  else if (cmd.kind !== 'DEFEND') {
    const dd = Math.hypot(sent.destination[0] - cmd.destination[0], sent.destination[1] - cmd.destination[1]);
    if (dd > 0.08) why.push(`落点差 ${dd.toFixed(2)} 米`);
    const df = Math.abs(((sent.facing_degrees - cmd.facing_degrees + 540) % 360) - 180);
    if (hasAttack && df > 3) why.push(`朝向差 ${df.toFixed(1)}°`);
  }
  if (why.length) strayed.push(`第 ${battles} 战第 ${round} 回合：${why.join('，')}`);
}

async function playRound() {
  const info = await page.evaluate(() => {
    const a = globalThis.__app;
    const snap = a.run.combat.snapshot;
    const cmd = globalThis.__bot.choose(snap, a.run.combat.locked);
    const me = globalThis.__rules.playerOf(snap);
    const order = ['MOVE_ATTACK:'].concat(me.techniques.map((t) => 'TECHNIQUE:' + t), me.qinggong ? ['TECHNIQUE:' + me.qinggong] : [], ['DEFEND:']);
    const index = order.indexOf(cmd.kind + ':' + (cmd.technique_id ?? ''));
    const hasAttack = globalThis.__rules.attackProfile(me, cmd.kind, cmd.technique_id ?? '').max_range !== undefined;
    const moves = globalThis.__rules.moveLimit(me, cmd.kind, cmd.technique_id ?? '') > 1e-6;
    return { cmd, index, hasAttack, moves, me: me.pos, round: snap.round };
  });
  const { cmd, index } = info;
  // 点指令牌
  const card = page.locator('.cmd').nth(index);
  const box = await card.boundingBox();
  await tap(box.x + box.width / 2, box.y + box.height / 2);
  await wait(60);
  if (cmd.kind !== 'DEFEND') {
    if (info.moves) {
      const d = await settle(cmd.destination);
      if (!touch) await page.mouse.move(d.x, d.y, { steps: 3 });
      if (shotCombat && info.hasAttack) {
        await wait(250);
        await shot('04-combat-dest');
      }
      await tap(d.x, d.y);
      await wait(60);
    }
    if (info.hasAttack) {
      await settle(cmd.destination);
      const aim = await aimPoint(cmd);
      if (!touch) await page.mouse.move(aim.x, aim.y, { steps: 3 });
      if (shotCombat) {
        await wait(250);
        await shot('05-combat-facing');
      }
      await tap(aim.x, aim.y);
    }
  }
  await wait(40);
  await compareSent(cmd, info.round, info.hasAttack);
  if (shotCombat) {
    // 演出中途抓两张
    await wait(900);
    await shot('06-combat-play-a');
    await wait(700);
    await shot('07-combat-play-b');
    shotCombat = false;
  }
  rounds += 1;
  // 等这一回合演完（场地上点一下可以快进）
  for (let i = 0; i < 200; i++) {
    const st = await page.evaluate(() => {
      const a = globalThis.__app;
      if (!a.hud) return 'gone';
      if (a.hud.over) return 'over';
      return a.hud.busy ? 'busy' : 'ready';
    });
    if (st !== 'busy') return st;
    if (i > 2) await page.evaluate(() => globalThis.__app.view?.skip());
    await wait(150);
  }
  throw new Error('一回合迟迟演不完');
}

// ---------- peek：看对手 ----------

const checks = [];
const check = (ok, what) => {
  checks.push({ ok: !!ok, what });
  console.log(ok ? '  通过' : '  没通过', what);
};
let cdp = null;
/** 手指按住不放 / 松开（走真的触摸事件）。 */
const fingerDown = async (x, y) => {
  cdp ??= await ctx.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
};
const fingerUp = async () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

/** 画面上现在的情况：有没有情报卡、地上画了几样东西、卡片有没有压着人或者指令牌。 */
const look = (id) => page.evaluate((fid) => {
  const a = globalThis.__app;
  const card = document.querySelector('.foe-card');
  const shown = !!card && card.style.display !== 'none';
  const cr = card.getBoundingClientRect();
  const cv = a.canvas.getBoundingClientRect();
  const head = a.view.headScreen(fid);
  const feet = a.view.feetScreen(fid);
  const inside = (p) => p.x + cv.left > cr.left && p.x + cv.left < cr.right && p.y + cv.top > cr.top && p.y + cv.top < cr.bottom;
  const bottom = document.querySelector('.hud-bottom').getBoundingClientRect();
  const top = document.querySelector('.hud-top').getBoundingClientRect();
  return {
    shown,
    text: shown ? card.innerText.replace(/\s+/g, ' ') : '',
    marks: a.view.reachRoot.children.length,
    coversFoe: shown && (inside(head) || inside(feet) || inside({ x: (head.x + feet.x) / 2, y: (head.y + feet.y) / 2 })),
    offScreen: shown && (cr.left < 0 || cr.top < 0 || cr.right > innerWidth || cr.bottom > innerHeight),
    overHud: shown && cr.bottom > bottom.top + 1,
    step: a.hud.step, kind: a.hud.kind, round: a.run.combat.snapshot.round,
    pin: a.hud.pinId, hover: a.hud.hoverId,
  };
}, id);

async function peek() {
  await wait(900);
  const all = await page.evaluate(() => globalThis.__rules.living(globalThis.__app.run.combat.snapshot, 1).map((f) => f.id));
  // --foe=2：细看第二个对手（默认第一个）
  const foes = [all[Math.min(all.length, Number(args.foe ?? 1)) - 1]];
  const at = async (id) => {
    const p = await page.evaluate((fid) => {
      const a = globalThis.__app;
      const r = a.canvas.getBoundingClientRect();
      const h = a.view.headScreen(fid);
      const f = a.view.feetScreen(fid);
      return { x: r.left + (h.x + f.x) / 2, y: r.top + h.y * 0.45 + f.y * 0.55 };
    }, id);
    return p;
  };
  // 1. 回合开始：对手的打算哪里都没有，界面也拿不到
  const start = await page.evaluate(() => {
    const a = globalThis.__app;
    return {
      labels: document.querySelectorAll('.intent, .pre').length,
      marks: a.view.reachRoot.children.length,
      hudLocked: 'locked' in a.hud || 'locked' in a.hud.session,
      viewIntents: typeof a.view.showIntents,
      planned: Object.keys(a.run.combat.locked).length,
    };
  });
  check(start.planned > 0, `规则层这一回合确实已经替对手定好了指令（${start.planned} 个）`);
  check(start.labels === 0, '画面上没有“意图”标签，也没有试算的伤害数字');
  check(start.marks === 0, '回合开始时地上没有画任何对手的东西');
  check(!start.hudLocked && start.viewIntents === 'undefined', '战斗界面和画面层都拿不到对手定下的指令');
  await shot('p1-start');

  // 2. 看第一个对手：鼠标停上去 / 手指按住（先等镜头停稳：回合刚开始镜头还在挪，人物在屏幕上的位置会变）
  const posOf = (id) => page.evaluate((fid) => globalThis.__rules.findActor(globalThis.__app.run.combat.snapshot, fid).pos, id);
  await settle(await posOf(foes[0]));
  const a1 = await at(foes[0]);
  if (touch) await fingerDown(a1.x, a1.y);
  else await page.mouse.move(a1.x, a1.y, { steps: 4 });
  await wait(touch ? 750 : 450);
  let s = await look(foes[0]);
  check(s.shown, `看对手：情报卡出来了（${s.text.slice(0, 60)}…）`);
  check(!/null|undefined|NaN/.test(s.text), '情报卡里没有漏出来的空值（null / undefined / NaN）');
  check(s.marks > 0, `看对手：地上画了它的圈（${s.marks} 样）`);
  check(!s.coversFoe, '情报卡没有压着正在看的那个对手');
  check(!s.offScreen && !s.overHud, '情报卡整张在画面里，没有压到指令牌');
  await shot('p2-look');

  // 3. 挪开去选落点：卡片收起，圈留着；长按松手不算落子
  if (touch) {
    await fingerUp();
    await wait(200);
    s = await look(foes[0]);
    check(s.step === 'DEST' && s.round === 1, '长按松手：没有落子，回合也没有走');
    check(!s.shown && s.marks > 0, '长按松手后：情报卡收起，圈留在地上');
    await shot('p3-released');
  } else {
    const me = await page.evaluate(() => globalThis.__rules.playerOf(globalThis.__app.run.combat.snapshot).pos);
    const foe = await page.evaluate((fid) => globalThis.__rules.findActor(globalThis.__app.run.combat.snapshot, fid).pos, foes[0]);
    const d = Math.hypot(foe[0] - me[0], foe[1] - me[1]);
    const dest = await toScreen([me[0] + ((foe[0] - me[0]) / d) * 1.6, me[1] + ((foe[1] - me[1]) / d) * 1.6]);
    await page.mouse.move(dest.x, dest.y, { steps: 4 });
    await wait(350);
    s = await look(foes[0]);
    check(!s.shown, '光标挪开：情报卡收起');
    check(s.marks > 0, '光标挪开：看过的对手，圈留在地上');
    await shot('p3-dest');
  }

  // 4. 打一回合，再看：有“上一回合干了什么”
  await playRound();
  await wait(500);
  await settle(await posOf(foes[0]));
  const b1 = await at(foes[0]);
  s = await look(foes[0]);
  check(s.round === 2, '打完一回合，到了第 2 回合');
  if (touch) await fingerDown(b1.x, b1.y);
  else await page.mouse.move(b1.x, b1.y, { steps: 4 });
  await wait(touch ? 750 : 450);
  s = await look(foes[0]);
  check(s.shown && /上回合/.test(s.text), `第 2 回合看对手：写着它上一回合干了什么（${(s.text.match(/上回合：[^ ]+( [^ ]+)*?米?出招|上回合：[^ ]+/) ?? [''])[0]}）`);
  check(!/null|undefined|NaN/.test(s.text), `第 2 回合：情报卡里没有漏出来的空值（${s.text}）`);
  check(!s.coversFoe && !s.offScreen && !s.overHud, '第 2 回合：情报卡的位置也没问题');
  await shot('p4-round2');
  if (touch) await fingerUp();

  // 5. 眼睛：所有对手的圈一直画着
  const eye = page.locator('.hud-tools .icon-btn').nth(1);
  const eb = await eye.boundingBox();
  if (touch) await tap(eb.x + eb.width / 2, eb.y + eb.height / 2);
  else {
    await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2, { steps: 3 });
    await page.mouse.click(eb.x + eb.width / 2, eb.y + eb.height / 2);
    await page.mouse.move(eb.x - 300, eb.y + 260, { steps: 3 });
  }
  await wait(2600);
  s = await look(foes[0]);
  const alive = await page.evaluate(() => globalThis.__rules.living(globalThis.__app.run.combat.snapshot, 1).length);
  check(s.marks >= alive, `打开眼睛：${alive} 个对手的圈都画着（地上 ${s.marks} 样）`);
  await shot('p5-all');
  const bad = checks.filter((c) => !c.ok);
  console.log(bad.length ? `看对手：${bad.length} 项没通过` : `看对手：${checks.length} 项都通过`);
}

let guard = 0;
let nodes = 0;
const policy = args.policy ?? 'left';
while (guard++ < 600) {
  const ph = await phase();
  if (ph === 'ROUTE_CHOICE') {
    const stage = await page.evaluate(() => globalThis.__app.run.stage);
    if (script === 'tour' && stage === 0) await shot('03-hub');
    if (script === 'tour' && stage === 1) await shot('09-hub-2');
    // 走哪边：和 tests/bot.js 的 pickNode 同一套（--policy=left|right|fights|calm）。先点图上的节点，再点预览牌上的“出发”。
    const target = await page.evaluate((policy) => {
      const a = globalThis.__app;
      return globalThis.__bot.pickNode(a.run, globalThis.__runLogic.routeOptions(a.run), policy);
    }, policy);
    const node = page.locator(`.map-node[data-node="${target}"]`);
    if (!(await node.count())) throw new Error(`图上找不到节点 ${target}`);
    await node.evaluate((el) => el.scrollIntoView({ block: 'center' })); // 手机上图比一屏高，贴底的预览牌还会挡住最下面一截
    await wait(120);
    let box = await node.boundingBox();
    await tap(box.x + box.width / 2, box.y + box.height / 2);
    await wait(380);
    if (script === 'tour' && stage === 0) await shot('03b-hub-picked');
    const shown = await page.evaluate(() => document.querySelector('.map-node.sel')?.dataset.node ?? '');
    if (shown !== target) throw new Error(`点的是节点 ${target}，选中的却是「${shown}」`);
    const go = page.locator('.node-card .go');
    if (!(await go.count())) throw new Error(`点了节点 ${target}，预览牌上没有“出发”`);
    await go.scrollIntoViewIfNeeded();
    box = await go.boundingBox();
    await tap(box.x + box.width / 2, box.y + box.height / 2);
    const peeking = script === 'peek' && battles + 1 === Number(args.battle ?? 1);
    await wait(peeking ? 500 : 900);
    const now = await phase();
    if (now === 'ROUTE_CHOICE') throw new Error('点了“出发”，还停在路线图上');
    const at = await page.evaluate(() => globalThis.__app.run.at);
    if (at !== target) throw new Error(`要去 ${target}，实际到了 ${at}`);
    nodes += 1;
    if (now !== 'PLANNING') continue; // 歇脚、商铺、研习：下一轮循环按“战后各页”的办法点
    battles += 1;
    if (peeking) await shot('p0-enter'); // 头一回进战斗的那句提示还在
    if (script === 'tour' && battles <= 2) {
      await wait(600);
      await shot(battles === 1 ? '04-combat-start' : '10-combat-2');
    }
    if (script === 'tour' && battles === 3) break;
    if (script === 'peek' && battles === Number(args.battle ?? 1)) {
      await peek();
      break;
    }
  } else if (ph === 'PLANNING') {
    const st = await playRound();
    if (st === 'over') {
      if (script === 'tour' && battles === 1) {
        await wait(500);
        await shot('08-combat-won');
      }
      await wait(1900);
    }
  } else if (ph === 'REWARD_PENDING' || ph === 'SHOP') {
    await wait(350);
    const type = await page.evaluate(() => globalThis.__runLogic.currentStep(globalThis.__app.run).type);
    if (script === 'tour') await shot(`step-${type}`);
    const live = page.locator('.card:not(.off):not(.done)');
    if (await live.count()) {
      await live.first().scrollIntoViewIfNeeded();
      const before = await stamp();
      const box = await live.first().boundingBox();
      await tap(box.x + box.width / 2, box.y + 40);
      await wait(300);
      if ((await stamp()) === before) missed += 1;
      else took += 1;
      // 商店、研习买完之后还在这一页：点离开
      const still = await page.evaluate(() => globalThis.__runLogic.currentStep(globalThis.__app.run).type);
      if ((still === 'shop' || still === 'study') && (await page.locator('text=离开').count())) await clickText('离开');
    } else await clickText('离开');
    await wait(300);
  } else if (ph === 'RUN_END') {
    await wait(500);
    if (script !== 'tour') await shot('end');
    break;
  } else await wait(200);
}

const result = await page.evaluate(() => {
  const r = globalThis.__app.run;
  return r ? { phase: r.phase, stage: r.stage, hp: r.hp, path: r.path, result: r.result?.outcome ?? '', rounds: r.stats.rounds } : null;
});
console.log(JSON.stringify({ script, weapon, policy, size: `${W}x${H}`, touch, nodes, battles, rounds, cards: { took, missed }, result }));
console.log(strayed.length
  ? `点出去的指令和自动玩家想下的不一样：${strayed.length} / ${compared} 回合\n  ` + strayed.slice(0, 8).join('\n  ')
  : `点出去的指令和自动玩家想下的一样：${compared} / ${compared} 回合。`);
if (missed) console.log(`战后各页有 ${missed} 次点牌没有生效（银两不够买不了也算在里面）。`);
if (problems.length) console.log('页面报了问题：\n' + [...new Set(problems)].slice(0, 20).join('\n'));
else console.log('页面没有报错。');
await browser.close();
server.close();
