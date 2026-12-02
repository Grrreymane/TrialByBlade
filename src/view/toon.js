// 水墨淡彩的画法：三阶卡通着色、墨线勾边、四周晕进纸里。
// 所有场景和人物的材质都从这里出，颜色和笔触才统一。
import * as THREE from 'three';

export const PAPER = 0xebe3cf;
export const INK = 0x26221e;

export const COLORS = {
  paper: PAPER,
  ink: INK,
  cinnabar: 0xb5382c,
  indigo: 0x2f4d75,
  gold: 0xb07c1e,
  jade: 0x4b7b63,
  skin: 0xe9c9a4,
  hair: 0x1f1b19,
};

// 明暗分成三阶：暗部、过渡、亮部。
const gradData = new Uint8Array([120, 120, 120, 255, 196, 196, 196, 255, 255, 255, 255, 255]);
const GRADIENT = new THREE.DataTexture(gradData, 3, 1, THREE.RGBAFormat);
GRADIENT.minFilter = GRADIENT.magFilter = THREE.NearestFilter;
GRADIENT.needsUpdate = true;

/** 晕染的范围（米，离场地中心）：x 开始褪色，y 完全是纸。所有材质共用这一个 uniform。 */
export const FADE = { value: new THREE.Vector2(9.5, 14.5) };
/** 晕染的圆心（世界 x、z）。背景在北边的场景把它往北挪一点。 */
export const FADE_CENTER = { value: new THREE.Vector2(0, 0) };
const PAPER_UNIFORM = { value: new THREE.Color(PAPER) };
export const TIME = { value: 0 };

const NOISE_GLSL = `
float wmHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wmNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wmHash(i), wmHash(i + vec2(1.0, 0.0)), f.x), mix(wmHash(i + vec2(0.0, 1.0)), wmHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
uniform vec2 uWmCenter;
float wmPaperFade(vec3 w, vec2 fade) {
  float n = wmNoise(w.xz * 0.55) * 1.7 + wmNoise(w.xz * 1.9) * 0.6;
  return smoothstep(fade.x, fade.y, length(w.xz - uWmCenter) + n - 1.0);
}`;

const WORLD_POS_VERTEX = `
  vec4 wmWorld = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wmWorld = instanceMatrix * wmWorld;
  #endif
  vWmWorld = (modelMatrix * wmWorld).xyz;`;

/** 随风摆的顶点位移。sway > 0：杆状的东西（竹子、芦苇、树冠），越高摆得越大；sway < 0：旗子、帘子，离杆越远飘得越大。 */
function swayGLSL(sway) {
  if (!sway) return '';
  if (sway > 0) {
    return `{
      vec4 swBase = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        swBase = instanceMatrix * swBase;
      #endif
      float swPhase = swBase.x * 0.9 + swBase.z * 1.3;
      float swAmt = ${sway.toFixed(4)} * transformed.y * transformed.y;
      transformed.x += sin(uWmTime * 1.1 + swPhase) * swAmt;
      transformed.z += cos(uWmTime * 0.8 + swPhase * 1.7) * swAmt * 0.6;
    }`;
  }
  return `{
    float swD = abs(transformed.x);
    transformed.z += sin(uWmTime * 3.1 - swD * 4.0 + transformed.y * 1.3) * ${(-sway).toFixed(4)} * swD;
    transformed.y += cos(uWmTime * 2.3 - swD * 3.0) * ${(-sway * 0.3).toFixed(4)} * swD;
  }`;
}

/** 给任意内置材质加上“四周晕进纸里”。sway 见 swayGLSL。 */
export function paperFade(material, sway = 0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWmFade = FADE;
    shader.uniforms.uWmCenter = FADE_CENTER;
    shader.uniforms.uWmPaper = PAPER_UNIFORM;
    shader.uniforms.uWmTime = TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWmWorld;\nuniform float uWmTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + swayGLSL(sway))
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + WORLD_POS_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWmWorld;\nuniform vec2 uWmFade;\nuniform vec3 uWmPaper;\n' + NOISE_GLSL)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, uWmPaper, wmPaperFade(vWmWorld, uWmFade));');
  };
  material.customProgramCacheKey = () => 'wm-fade-' + sway;
  return material;
}

const toonCache = new Map();

function makeToon(color, opts = {}) {
  const m = new THREE.MeshToonMaterial({
    color,
    gradientMap: GRADIENT,
    side: opts.side ?? THREE.FrontSide,
    map: opts.map ?? null,
  });
  if (opts.emissive) m.emissive = new THREE.Color(opts.emissive);
  paperFade(m, opts.sway ?? 0);
  return m;
}

/** 卡通着色的材质。同一种颜色共用一个，省得每个零件各建一份。opts.own 时单独建一份（人物要闪白、要淡出）。 */
export function toon(color, opts = {}) {
  // 带贴图的材质跟着场景走（场景拆掉时一起释放），不进共用的缓存
  if (opts.own || opts.map) return makeToon(color, opts);
  const key = `${color}|${opts.side ?? 0}|${opts.sway ?? 0}|${opts.emissive ?? 0}|${opts.map ? opts.map.uuid : ''}`;
  if (!toonCache.has(key)) toonCache.set(key, makeToon(color, opts));
  return toonCache.get(key);
}

const outlineCache = new Map();

/** 画布的像素尺寸（设备像素）。墨线按屏幕上的粗细来画，镜头拉远拉近都是同样粗的一笔。 */
export const RES = { value: new THREE.Vector2(1280, 720) };
export const PX = { value: 1 };

function makeOutline(thickness, sway, color) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uT: { value: thickness },
      uPx: PX,
      uRes: RES,
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 1 },
      uWmFade: FADE,
      uWmCenter: FADE_CENTER,
      uWmPaper: PAPER_UNIFORM,
      uWmTime: TIME,
    },
    vertexShader: `
      uniform float uT;
      uniform float uPx;
      uniform vec2 uRes;
      uniform float uWmTime;
      varying vec3 vWmWorld;
      void main() {
        vec3 transformed = position;
        ${swayGLSL(sway)}
        vec4 wmWorld = vec4(transformed, 1.0);
        vec3 wmNormal = normal;
        #ifdef USE_INSTANCING
          wmWorld = instanceMatrix * wmWorld;
          wmNormal = mat3(instanceMatrix) * wmNormal;
        #endif
        wmWorld = modelMatrix * wmWorld;
        wmNormal = normalize(mat3(modelMatrix) * wmNormal);
        vWmWorld = wmWorld.xyz;
        vec4 clip = projectionMatrix * viewMatrix * wmWorld;
        vec4 clipN = projectionMatrix * viewMatrix * vec4(wmNormal, 0.0);
        vec2 dir = clipN.xy * uRes;
        float len = length(dir);
        if (len > 1e-5) clip.xy += (dir / len) / uRes * 2.0 * uT * uPx * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform vec2 uWmFade;
      uniform vec3 uWmPaper;
      varying vec3 vWmWorld;
      ${NOISE_GLSL}
      void main() {
        vec3 c = mix(uColor, uWmPaper, wmPaperFade(vWmWorld, uWmFade));
        gl_FragColor = vec4(c, uOpacity);
        #include <colorspace_fragment>
      }`,
  });
}

/** 墨线：把同一个形状往外撑一圈、只画背面。thickness 是屏幕上的像素。 */
export function outlineMaterial(thickness = 1.6, sway = 0, color = INK, own = false) {
  if (own) return makeOutline(thickness, sway, color);
  const key = `${thickness}|${sway}|${color}`;
  if (!outlineCache.has(key)) outlineCache.set(key, makeOutline(thickness, sway, color));
  return outlineCache.get(key);
}

/**
 * 一个零件：卡通着色的网格，外加一圈墨线。
 * opts: {outline: 像素（0 不勾边）, cast, receive, sway, lineMat: 自备的墨线材质}
 */
export function part(geometry, color, opts = {}) {
  const material = typeof color === 'number' ? toon(color, { sway: opts.sway, side: opts.side }) : color;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? false;
  const t = opts.outline ?? 1.6;
  if (t > 0) {
    const line = new THREE.Mesh(geometry, opts.lineMat ?? outlineMaterial(t, opts.sway ?? 0));
    line.name = 'outline';
    mesh.add(line);
  }
  return mesh;
}

/** 不受光照的纯色（地面标记、特效）。 */
export function flat(color, opacity = 1, opts = {}) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1 || !!opts.transparent,
    opacity,
    depthWrite: false,
    side: opts.side ?? THREE.DoubleSide,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

/** 确定的伪随机（场景摆放用，同一个场景每次都长得一样）。 */
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 拆掉一棵节点树：释放几何体、贴图和不共用的材质。 */
export function disposeTree(root) {
  const shared = new Set([...toonCache.values(), ...outlineCache.values()]);
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (shared.has(m)) continue;
      if (m.map && !m.map.userData.shared) m.map.dispose();
      m.dispose();
    }
  });
  root.removeFromParent();
}
