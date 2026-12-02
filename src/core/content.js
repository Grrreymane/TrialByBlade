// 内容数据库：持有 data/*.json 并校验。规则层只从这里读数值。照搬 content.gd。
import { Geom } from './geom.js';

const FILES = ['config', 'weapons', 'techniques', 'passives', 'enemies', 'encounters', 'route'];

let _data = {};

export const Content = {
  errors: [],

  /** data: {config, weapons, techniques, passives, enemies, encounters, route}。返回是否通过校验。 */
  load(data) {
    _data = {};
    Content.errors = [];
    for (const f of FILES) {
      if (!data[f] || typeof data[f] !== 'object') {
        Content.errors.push(`缺少数据 ${f}`);
        _data[f] = {};
        continue;
      }
      _data[f] = data[f];
    }
    if (Content.errors.length === 0) validate();
    if (Content.errors.length === 0) {
      const g = _data.config.geometry;
      Geom.eps = g.eps;
      Geom.quantum = g.position_quantum;
    }
    return Content.errors.length === 0;
  },

  config: () => _data.config,
  weapons: () => _data.weapons,
  weapon: (id) => _data.weapons[id] || {},
  techniques: () => _data.techniques,
  technique: (id) => _data.techniques[id] || {},
  passives: () => _data.passives,
  passive: (id) => _data.passives[id] || {},
  enemies: () => _data.enemies,
  enemy: (id) => _data.enemies[id] || {},
  /**
   * 敌人的档位：{level, atk, def}。level 打法（1 直追、2 抢位、3 读招），atk 出手的倍率，def 挨打的系数；没配的都是 1。
   * stage：掌门两次出场可以不一样——'trial'（问艺）/ 'final'（决战），对应数据里的 level_trial、atk_final……
   */
  enemyTier(id, stage = '') {
    const e = _data.enemies[id] || {};
    const pick = (key) => (stage && e[`${key}_${stage}`] !== undefined ? e[`${key}_${stage}`] : e[key]);
    const level = pick('level') ?? 1;
    // sharp：第 2、3 档的成数（几成回合会抢位 / 读招，其余回合只是直追；没配就是 1）
    return { level, atk: pick('atk') ?? 1, def: pick('def') ?? 1, sharp: level >= 2 ? pick('sharp') ?? 1 : 1 };
  },
  encounters: () => _data.encounters,
  encounter: (id) => _data.encounters[id] || {},
  route: () => _data.route,
  actorRadius: () => _data.config.geometry.actor_radius,

  /** 某把兵器的全部秘技 id（按 id 排序，不含轻功）。 */
  weaponTechniqueIds(weaponId) {
    const out = [];
    for (const id in _data.techniques) {
      const t = _data.techniques[id];
      if (t.slot === 'technique' && t.weapon === weaponId) out.push(id);
    }
    return out.sort();
  },

  /** 不挑兵器的通用秘技（weapon 是空的那些）。 */
  commonTechniqueIds() {
    return Object.keys(_data.techniques).filter((id) => _data.techniques[id].slot === 'technique' && _data.techniques[id].weapon === '').sort();
  },

  /** 用这把兵器的人学得到的全部秘技：兵器秘技加通用秘技。 */
  learnableTechniqueIds(weaponId) {
    return Content.weaponTechniqueIds(weaponId).concat(Content.commonTechniqueIds());
  },

  passiveIds: () => Object.keys(_data.passives).sort(),

  weaponIds() {
    return Object.keys(_data.weapons).sort((a, b) => _data.weapons[a].order - _data.weapons[b].order);
  },

  /** 名称查询：秘技、轻功、心法、兵器、敌人通用。 */
  nameOf(id) {
    for (const k of ['techniques', 'passives', 'weapons', 'enemies']) {
      if (_data[k][id]) return _data[k][id].name;
    }
    return id;
  },

  isTechnique: (id) => Object.prototype.hasOwnProperty.call(_data.techniques, id),
  isPassive: (id) => Object.prototype.hasOwnProperty.call(_data.passives, id),

  /** 遭遇里实际出场的敌人模板（高手按兵器映射）。 */
  encounterEnemyIds(nodeId, playerWeapon) {
    const enc = Content.encounter(nodeId);
    if (enc.master !== undefined) {
      const key = enc.master === 'SAME' ? 'master_same' : 'master_final';
      return [_data.route[key][playerWeapon]];
    }
    return enc.enemies.slice();
  },

  /** 出生点（已量化）：{player: [x,y], enemies: [[x,y], ...]}。 */
  spawnPoints(nodeId, playerWeapon) {
    const enc = Content.encounter(nodeId);
    const sp = _data.config.spawn;
    const r = enc.radius;
    const ids = Content.encounterEnemyIds(nodeId, playerWeapon);
    const raw = enc.master !== undefined ? [sp.master] : sp[`enemy_${ids.length}`];
    return {
      player: Geom.quantizePos([sp.player[0] * r, sp.player[1] * r]),
      enemies: raw.map((f) => Geom.quantizePos([f[0] * r, f[1] * r])),
    };
  },
};

function need(d, keys, where) {
  let ok = true;
  for (const k of keys) {
    if (!(k in d)) {
      Content.errors.push(`${where} 缺少字段 ${k}`);
      ok = false;
    }
  }
  return ok;
}

function validate() {
  const E = Content.errors;
  const cfg = _data.config;
  need(cfg, ['rules_version', 'content_version', 'save_version', 'geometry', 'combat', 'player', 'ai', 'spawn', 'rewards', 'shop', 'presentation'], 'config');
  if (E.length) return;
  const { weapons, techniques: techs, passives: pas, enemies: ens, encounters: encs, route: rt } = _data;

  for (const id in techs) {
    const t = techs[id];
    if (!need(t, ['name', 'slot', 'weapon', 'cost', 'move_max', 'attack', 'effect', 'tags', 'desc'], '秘技 ' + id)) continue;
    if (!['technique', 'qinggong'].includes(t.slot)) E.push(`秘技 ${id} 的 slot 无效`);
    if (!['NONE', 'GUARD', 'FOCUS', 'EVADE', 'COUNTER', 'BUFF', 'HEAL'].includes(t.effect)) E.push(`秘技 ${id} 的 effect 无效`);
    if (t.weapon !== '' && !weapons[t.weapon]) E.push(`秘技 ${id} 引用了未知兵器 ${t.weapon}`);
    if (t.attack !== null) need(t.attack, ['damage', 'min_range', 'max_range', 'angle', 'max_targets'], `秘技 ${id} 的 attack`);
    if (t.effect === 'GUARD' && !('damage_taken_mult' in t)) E.push(`秘技 ${id} 缺少 damage_taken_mult`);
    // 一回合只做一件事：秘技原地发动（不能移动）；轻功只移动（不能出手）。
    if (t.slot === 'technique' && t.move_max !== 0) E.push(`秘技 ${id} 的 move_max 必须是 0：秘技一律原地发动`);
    if (t.slot === 'qinggong' && (t.attack !== null || t.move_max <= 0)) E.push(`轻功 ${id} 必须只移动、不出手`);
  }

  for (const id in weapons) {
    const w = weapons[id];
    if (!need(w, ['name', 'order', 'damage', 'min_range', 'max_range', 'angle', 'move', 'max_targets', 'is_bow', 'start_technique'], '兵器 ' + id)) continue;
    if ((w.start_technique ?? '') !== '' && (!techs[w.start_technique] || techs[w.start_technique].weapon !== id)) E.push(`兵器 ${id} 的起始秘技无效`);
    let count = 0;
    for (const tid in techs) if (techs[tid].slot === 'technique' && techs[tid].weapon === id) count++;
    if (count !== 4) E.push(`兵器 ${id} 应有 4 个秘技，实际 ${count}`);
  }

  for (const id in pas) {
    const p = pas[id];
    if (need(p, ['name', 'type', 'desc'], '心法 ' + id)) {
      if (!['ROAM', 'STILL', 'STORE', 'BREATH', 'BREAK', 'GUARD'].includes(p.type)) E.push(`心法 ${id} 的 type 无效`);
    }
  }

  if (!techs[cfg.player.default_qinggong]) E.push('默认轻功不存在');

  for (const id in ens) {
    const e = ens[id];
    if (!need(e, ['name', 'kind', 'weapon', 'move', 'behavior'], '敌人 ' + id)) continue;
    if (!weapons[e.weapon]) E.push(`敌人 ${id} 引用了未知兵器`);
    const beh = e.behavior;
    if (!['APPROACH', 'GUARD_ALTERNATE', 'BOW', 'CYCLE'].includes(beh.type || '')) E.push(`敌人 ${id} 的行为类型无效`);
    for (const key of ['level', 'level_trial', 'level_final']) {
      if (e[key] !== undefined && ![1, 2, 3].includes(e[key])) E.push(`敌人 ${id} 的 ${key} 只能是 1、2、3`);
    }
    for (const key of ['sharp', 'sharp_trial', 'sharp_final', 'sharp_late']) {
      if (e[key] !== undefined && !(e[key] > 0 && e[key] <= 1)) E.push(`敌人 ${id} 的 ${key} 要在 0 到 1 之间`);
    }
    for (const key of ['atk', 'atk_trial', 'atk_final', 'def', 'def_trial', 'def_final']) {
      if (e[key] !== undefined && !(e[key] > 0)) E.push(`敌人 ${id} 的 ${key} 要大于 0`);
    }
    if (e.kind === 'master') {
      need(e, ['hp_trial', 'hp_final', 'techniques', 'school'], '高手 ' + id);
      for (const step of beh.cycle || []) {
        if (step === 'MOVE_ATTACK' || step === 'DEFEND') continue;
        if (!techs[step] || techs[step].weapon !== e.weapon) E.push(`高手 ${id} 的循环引用了无效秘技 ${step}`);
        else if (!(e.techniques || []).includes(step)) E.push(`高手 ${id} 的循环秘技 ${step} 不在其秘技表里`);
      }
    } else {
      need(e, ['hp', 'damage', 'min_range', 'max_range', 'angle'], '敌人 ' + id);
    }
  }

  // 路线有两种写法：新的路线图（map），或者 0.2.0 那种固定的六站（stages，只有对照测试用的旧数据还这么写）
  if (!need(rt, rt.map ? ['map', 'master_same', 'master_final'] : ['stages', 'after_stage_steps', 'master_same', 'master_final'], 'route')) return;
  for (const key of ['master_same', 'master_final']) {
    for (const wid in weapons) {
      if (!rt[key][wid] || !ens[rt[key][wid]]) E.push(`route.${key} 缺少兵器 ${wid} 的映射`);
    }
  }
  if (E.length) return;

  const minD = cfg.spawn.min_distance;
  const radius = cfg.geometry.actor_radius;
  for (const stage of rt.stages ?? []) for (const nid of stage) if (!encs[nid]) E.push(`路线引用了未知遭遇 ${nid}`);
  if (rt.map) {
    const m = rt.map;
    if (need(m, ['layers', 'flex_width', 'lean', 'fallback_lean', 'calm_kinds', 'elite_chance', 'elite_from_layer', 'shop_from_layer', 'mid_from_layer', 'late_from_layer', 'battles_per_path', 'max_fight_run', 'max_calm_run', 'extra_edge_chance', 'attempts', 'pools', 'kinds'], 'route.map')) {
      for (const key of ['start', 'early', 'mid', 'late', 'elite_early', 'elite_late', 'trial', 'final']) {
        if (!(m.pools[key] ?? []).length) E.push(`route.map.pools.${key} 是空的`);
        for (const nid of m.pools[key] ?? []) if (!encs[nid]) E.push(`route.map.pools.${key} 引用了未知遭遇 ${nid}`);
      }
      for (const key of ['rest', 'rest_final', 'shop', 'study']) if (!m.kinds[key]?.steps?.length) E.push(`route.map.kinds.${key} 没有写它给什么`);
      const last = m.layers[m.layers.length - 1] ?? {};
      if (last.kind !== 'final') E.push('route.map.layers 的最后一层应该是决战（final）');
      for (const nid of m.pools.final ?? []) if (encs[nid] && !encs[nid].final) E.push(`route.map.pools.final 里的 ${nid} 没有标 final`);
    }
  }
  for (const nid in encs) {
    const enc = encs[nid];
    if (!need(enc, ['name', 'theme', 'radius', 'silver', 'heal', 'steps', 'reward_text'], '遭遇 ' + nid)) continue;
    if (enc.master === undefined) {
      for (const eid of enc.enemies || []) if (!ens[eid]) E.push(`遭遇 ${nid} 引用了未知敌人 ${eid}`);
      const n = (enc.enemies || []).length;
      if (n < 1 || n > 3) {
        E.push(`遭遇 ${nid} 的敌人数量应为 1–3`);
        continue;
      }
    }
    for (const wid in weapons) {
      const sp = Content.spawnPoints(nid, wid);
      for (const p of [sp.player, ...sp.enemies]) {
        if (!Geom.insideArena(p, enc.radius, radius)) E.push(`遭遇 ${nid} 的出生点 ${p} 越界`);
      }
      for (const p of sp.enemies) {
        if (Geom.dist(p, sp.player) < minD) E.push(`遭遇 ${nid} 的敌人出生点离玩家不足 ${minD.toFixed(1)} 米`);
      }
    }
  }
}
