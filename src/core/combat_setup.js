// 生成一场战斗的初始快照。每场开始时气力与所有临时战斗状态都重置。照搬 combat_setup.gd。
import { Geom } from './geom.js';
import { Content } from './content.js';

function basicFrom(src) {
  return {
    damage: src.damage,
    min_range: src.min_range,
    max_range: src.max_range,
    angle: src.angle,
    max_targets: src.max_targets ?? 1,
  };
}

function fresh(actor) {
  actor.qi = Content.config().combat.qi_start;
  actor.bow_recovery = 0;
  actor.bow_focus = false;
  actor.last_action = '';
  actor.alive = true;
  return actor;
}

export const CombatSetup = {
  /** loadout: {techniques: [...], qinggong: '', passives: [...]} */
  playerActor(weaponId, hp, maxHp, loadout) {
    const w = Content.weapon(weaponId);
    return fresh({
      id: 'player', order: 0, team: 0, template: 'PLAYER', name: '你', kind: 'player',
      weapon: weaponId, pos: [0.0, 0.0], facing: 90,
      hp, max_hp: maxHp, move: w.move, basic: basicFrom(w),
      techniques: (loadout.techniques ?? []).filter((t) => t !== ''),
      qinggong: loadout.qinggong ?? '',
      passives: (loadout.passives ?? []).filter((p) => p !== ''),
      behavior: {},
    });
  },

  enemyActor(templateId, index, hpKey = 'hp', stage = '') {
    const e = Content.enemy(templateId);
    const w = Content.weapon(e.weapon);
    const isMaster = e.kind === 'master';
    const hp = isMaster ? e[hpKey] : e.hp;
    const actor = fresh({
      id: `e${index}`, order: index, team: 1, template: templateId, name: e.name, kind: e.kind,
      weapon: e.weapon, pos: [0.0, 0.0], facing: 270,
      hp, max_hp: hp, move: e.move, basic: basicFrom(isMaster ? w : e),
      techniques: (e.techniques ?? []).slice(), qinggong: '', passives: [],
      behavior: structuredClone(e.behavior),
    });
    // 档位（数据里配了才有；没配的敌人和以前一模一样）：
    //   atk / def  出手的倍率、挨打的系数；level  打法的档（1 直追、2 抢位、3 读招）；sharp  抢位的成数（0～1）。
    // 同一个人在不同的场合可以不一样：掌门问艺 / 决战（hp_trial / hp_final 之外，还认 atk_trial、def_final、level_trial……），
    // 小兵在后半程（遭遇里写 stage: 'late'，认 sharp_late 这样的写法）。
    if (stage === '' && isMaster && hpKey.startsWith('hp_')) stage = hpKey.slice(3);
    const pick = (key) => (stage && e[`${key}_${stage}`] !== undefined ? e[`${key}_${stage}`] : e[key]);
    if (pick('atk') !== undefined) actor.atk = pick('atk');
    if (pick('def') !== undefined) actor.def = pick('def');
    if (pick('level') !== undefined) actor.behavior.level = pick('level');
    if (pick('sharp') !== undefined) actor.behavior.sharp = pick('sharp');
    return actor;
  },

  /** 按遭遇数据建立第 1 回合快照。 */
  build(nodeId, weaponId, hp, maxHp, loadout) {
    const enc = Content.encounter(nodeId);
    const sp = Content.spawnPoints(nodeId, weaponId);
    const actors = [];
    const p = CombatSetup.playerActor(weaponId, hp, maxHp, loadout);
    p.pos = sp.player;
    p.facing = Geom.facingTo(p.pos, [0.0, 0.0], 90);
    actors.push(p);
    const ids = Content.encounterEnemyIds(nodeId, weaponId);
    ids.forEach((id, i) => {
      const e = CombatSetup.enemyActor(id, i + 1, enc.master_hp ?? 'hp', enc.stage ?? '');
      e.pos = sp.enemies[i];
      e.facing = Geom.facingTo(e.pos, [0.0, 0.0], 270);
      actors.push(e);
    });
    return {
      round: 1,
      node: nodeId,
      arena: { radius: enc.radius, obstacles: [], theme: enc.theme },
      actors,
    };
  },

  /** 调试与测试用：自定义场地和角色。 */
  custom(radius, actors, obstacles = [], theme = 'court') {
    return { round: 1, node: 'CUSTOM', arena: { radius, obstacles, theme }, actors };
  },
};
