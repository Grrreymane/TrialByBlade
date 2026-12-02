// 人物的小像：用同一套三维人物，摆个架势，拍成一张透明底的图，给选兵器、看对手、结局这些页面用。
import * as THREE from 'three';
import { makeFigure, Cast } from './cast.js';
import { yawOf } from './stage.js';
import { CLIPS, GUARD, sampleClip, fullPose, yieldClip } from './poses.js';
import { RES, PX } from './toon.js';

const cache = new Map();
let rig = null;

function setup() {
  const scene = new THREE.Scene();
  // 主光从左上前方来，侧面和底面自然暗下去，脸上的面才分得开
  scene.add(new THREE.HemisphereLight(0xfff6e4, 0x7a7064, 1.0));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(-6, 7, 5);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(20, 1, 0.5, 60);
  return { scene, camera };
}

/**
 * opts: {w, h（像素）, turn（人物朝镜头再偏多少度）, clip + t（某个动作的某一刻）, state: 'stance'|'guard'|'kneel',
 *        zoom（1 = 全身刚好放下）, lift（镜头看的高度，占身高的比例）, pitch（俯角，度）}
 * 返回 PNG 的 dataURL；同样的参数只拍一次。
 */
export function portrait(stage, template, weapon, opts = {}) {
  const key = JSON.stringify([Cast.mode, template, weapon, opts]);
  if (cache.has(key)) return cache.get(key);
  rig ??= setup();
  const { scene, camera } = rig;
  const w = opts.w ?? 240;
  const h = opts.h ?? 300;
  const fig = makeFigure(template, weapon);
  const style = fig.style;
  let pose;
  if (opts.clip) pose = sampleClip(style, CLIPS[style][opts.clip], opts.t ?? 0, {});
  else if (opts.state === 'guard') pose = fullPose(style, GUARD[style]);
  else if (opts.state === 'kneel') pose = sampleClip(style, yieldClip(style), 0.6, {});
  else pose = fullPose(style);
  fig.setPose(pose, 0);
  fig.root.rotation.y = yawOf(270 + (opts.turn ?? 28));
  scene.add(fig.root);
  const tall = (fig.tall ?? 1.78) * fig.size;
  const pitch = ((opts.pitch ?? 12) * Math.PI) / 180;
  const zoom = opts.zoom ?? 1;
  camera.aspect = w / h;
  const dist = ((tall * 1.22) / zoom / 2 / Math.tan((camera.fov * Math.PI) / 360)) * Math.max(1, (h / w) * 0.72);
  const look = new THREE.Vector3(opts.shift ?? 0, tall * (opts.lift ?? 0.5), 0);
  camera.position.set(look.x, look.y + Math.sin(pitch) * dist, Math.cos(pitch) * dist);
  camera.lookAt(look);
  camera.updateProjectionMatrix();

  const r = stage.renderer;
  const rt = new THREE.WebGLRenderTarget(w * 2, h * 2, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const prevRes = RES.value.clone();
  const prevPx = PX.value;
  const prevColor = new THREE.Color();
  r.getClearColor(prevColor);
  const prevAlpha = r.getClearAlpha();
  RES.value.set(w * 2, h * 2);
  PX.value = 2.6;
  r.setRenderTarget(rt);
  r.setClearColor(0x000000, 0);
  r.clear();
  r.render(scene, camera);
  const px = new Uint8Array(w * 2 * h * 2 * 4);
  r.readRenderTargetPixels(rt, 0, 0, w * 2, h * 2, px);
  r.setRenderTarget(null);
  r.setClearColor(prevColor, prevAlpha);
  RES.value.copy(prevRes);
  PX.value = prevPx;
  rt.dispose();
  scene.remove(fig.root);

  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w * 2, h * 2);
  // 读出来的像素上下颠倒，逐行翻回来
  const row = w * 2 * 4;
  for (let y = 0; y < h * 2; y++) img.data.set(px.subarray((h * 2 - 1 - y) * row, (h * 2 - y) * row), y * row);
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
