// 全部内容数据。和 Godot 版共用同一批 JSON。
import config from '../data/config.json' with { type: 'json' };
import weapons from '../data/weapons.json' with { type: 'json' };
import techniques from '../data/techniques.json' with { type: 'json' };
import passives from '../data/passives.json' with { type: 'json' };
import enemies from '../data/enemies.json' with { type: 'json' };
import encounters from '../data/encounters.json' with { type: 'json' };
import route from '../data/route.json' with { type: 'json' };

export const DATA = { config, weapons, techniques, passives, enemies, encounters, route };
