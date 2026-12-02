// 四种场景的入口。每个场景返回 {group, platform, fade, mood, update(dt, t)}。
import { FADE, FADE_CENTER } from './toon.js';
import { buildCourt } from './scene_court.js';
import { buildBamboo } from './scene_bamboo.js';
import { buildBridge } from './scene_bridge.js';
import { buildSummit } from './scene_summit.js';

const BUILDERS = { court: buildCourt, bamboo: buildBamboo, bridge: buildBridge, summit: buildSummit };

export function buildScene(theme, radius, stage) {
  const build = BUILDERS[theme] ?? BUILDERS.court;
  const scene = build(radius);
  FADE.value.set(scene.fade[0], scene.fade[1]);
  FADE_CENTER.value.set(0, scene.fadeNorth ? -scene.fadeNorth : 0);
  stage.setMood(scene.mood);
  return scene;
}
