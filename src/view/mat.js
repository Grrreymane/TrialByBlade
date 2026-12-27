// 材质和零件：低多边形、平面着色、真实的光影。每样东西是什么材料（石、木、布、铁……）记在顶点上，
// 反光、纹理都跟着材料走；四周的光来自天空（sky.js 画的那一圈），大片云影和树影压在太阳光上。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER, NOISE_CELLS, SURF } from './bake.js';

export { THREE, mergeGeometries, mergeVertices };

export const TIME = { value: 0 };
/** 云影：power 为 0 时没有。leaf：树叶的碎影有多重（林子里、大树下）。 */
export const CLOUD = { power: { value: 0 }, scale: { value: 0.05 }, speed: { value: new THREE.Vector2(0.5, 0.2) }, leaf: { value: 0 } };
/** 全场共用的光：rim 轮廓光的颜色，pen 影子边上透出来的暖色，sunDir 光从哪边来，look 天上看见太阳在哪边，sunFog 朝着太阳看过去雾是什么颜色（w 多重），mist 贴地的薄雾（多高、多浓），key 只照人的一盏灯：从镜头左上方来，逆着光也看得清脸；far 远山云海整个乘上的颜色（夜里压暗），beam 斜照下来的光柱几成，dust 烟尘乘上的颜色，grade 省画质时的调色（对比、浓淡、明暗）。 */
export const AIR = {
  rim: { value: new THREE.Color(0.5, 0.55, 0.65) }, pen: { value: new THREE.Color(0.14, 0.03, -0.05) },
  sunDir: { value: new THREE.Vector3(0, 1, 0) }, look: { value: new THREE.Vector3(0, 0, -1) }, sunFog: { value: new THREE.Vector4(1, 0.9, 0.7, 0) }, mist: { value: new THREE.Vector2(1, 0) },
  key: { value: new THREE.Color(0, 0, 0) }, far: { value: new THREE.Color(1, 1, 1) }, beam: { value: 1 }, dust: { value: new THREE.Color(1, 1, 1) }, grade: { value: new THREE.Vector3(1, 1, 1) },
};
/** 画质分几级：0 省、1 中、2 全开。换级时所有材质重新编译。 */
export const LEVEL = { value: 2 };
const ALL = new Set();
export function setLevel(n) {
  if (LEVEL.value === n) return;
  LEVEL.value = n;
  for (const m of ALL) m.needsUpdate = true;
}

/** 材料：[哪一层纹理, 一张多大（米）, 粗糙, 金属, 深浅和凹凸的力度]。 */
export const KIND = {
  stone: ['stone', 1.9, 0.84, 0, 0.8], rock: ['rock', 1.6, 0.9, 0, 0.85], brick: ['stone', 1.3, 0.88, 0, 0.9],
  wood: ['wood', 0.8, 0.66, 0, 0.85], lacquer: ['wood', 1.1, 0.3, 0, 0.35], bark: ['rock', 0.7, 0.95, 0, 1],
  cloth: ['cloth', 0.8, 0.94, 0, 0.8], leather: ['fur', 0.4, 0.55, 0, 0.6], fur: ['fur', 0.5, 0.92, 0, 0.8],
  steel: ['metal', 0.5, 0.36, 0.5, 0.5], iron: ['metal', 0.45, 0.5, 0.6, 0.9], gold: ['metal', 0.35, 0.3, 1, 0.55],
  leaf: ['fur', 0.6, 0.62, 0, 0.55], bamboo: ['wood', 0.7, 0.34, 0, 0.3], snow: ['snow', 1.8, 0.74, 0, 0.7], soil: ['soil', 1.0, 0.97, 0, 1], tile: ['stone', 1.0, 0.42, 0, 0.6],
  bone: ['fur', 0.5, 0.45, 0, 0.35], glaze: ['snow', 0.8, 0.16, 0, 0.3], plain: ['snow', 1, 0.85, 0, 0],
};
export const surfOf = (kind) => {
  const k = KIND[kind] ?? KIND.plain;
  return [LAYER[k[0]], Math.round(k[2] * 255), Math.round(k[3] * 255), Math.round(k[4] * 255)];
};

// ---------- 着色器里加的几段 ----------

// 噪声不当场算，取开场画好的那一层：ljNoise 一层，ljCloud 两层叠起来
const NOISE_GLSL = /* glsl */ `
precision highp sampler2DArray; uniform sampler2DArray tSurf;
float ljNoise(vec2 p) { return texture(tSurf, vec3(p / ${NOISE_CELLS}.0, ${LAYER.noise}.0)).r; }
float ljCloud(vec2 p) { return texture(tSurf, vec3(p / ${NOISE_CELLS}.0, ${LAYER.noise}.0)).g; }
vec4 ljNoises(vec2 p) { return texture(tSurf, vec3(p / ${NOISE_CELLS}.0, ${LAYER.noise}.0)); } // r、b 一层，g 两层叠起来，a 细一倍的一层`;
const PARS_GLSL = /* glsl */ `
uniform float uTime; uniform float uCloudPower; uniform float uCloudScale; uniform vec2 uCloudSpeed; uniform float uLeaf;
uniform vec3 uRim; uniform vec3 uPen; uniform vec3 uSunDir; uniform vec3 uLook; uniform vec4 uSunFog; uniform vec2 uMist; uniform vec3 uGrade;
varying vec3 vLjWorld;
${NOISE_GLSL}
// 太阳照到几成：影子、云影、树叶的碎影都算在里面；影子的边上透一点暖色
vec3 ljSun(float s, vec3 w) {
  if (uCloudPower > 0.0) {
    vec2 p = (w.xz + uTime * uCloudSpeed) * uCloudScale;
    s *= 1.0 - uCloudPower * smoothstep(0.4, 0.75, ljCloud(p));
  }
  #if LJ_LEVEL > 0
  if (uLeaf > 0.0) {
    // 顺着光线把点挪到地面上再取，立着的东西上影子才连得起来
    vec2 g = w.xz - uSunDir.xz / uSunDir.y * w.y;
    vec2 sway = vec2(sin(uTime * 0.7 + g.y * 0.35), cos(uTime * 0.53 + g.x * 0.3)) * 0.16 + vec2(sin(uTime * 1.9 + g.x), 0.0) * 0.03;
    float big = smoothstep(0.42, 0.62, ljNoise(g * 0.27 + 3.1));
    vec2 q = (g + sway) * 1.9;
    float l = smoothstep(0.36, 0.6, ljCloud(q));
    s *= 1.0 - uLeaf * big * (0.35 + 0.65 * l);
  }
  #endif
  return vec3(s) + uPen * (4.0 * s * (1.0 - s));
}`;
/** three 自带的那段灯光里，太阳换成上面的算法；thin：叶子薄，背着光也透亮。 */
const lights = (thin, low) => {
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const i = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 )');
  const re = /directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*? : 1\.0);/;
  let tail = src.slice(i);
  if (i < 0 || !re.test(tail)) throw new Error('three 的灯光代码变了，mat.js 要跟着改');
  tail = tail.replace(re, low
    ? 'ljLit = receiveShadow ? texture( directionalShadowMap[ i ], vec3( vDirectionalShadowCoord[ i ].xy, vDirectionalShadowCoord[ i ].z + directionalLightShadow.shadowBias ) ) : 1.0;'
    : 'ljLit = $1;');
  tail = tail.replace('RE_Direct( directLight,', `directLight.color *= ljSun( ljLit, vLjWorld );
		${thin ? 'reflectedLight.directDiffuse += directLight.color * saturate( dot( - geometryNormal, directLight.direction ) ) * uThin * BRDF_Lambert( material.diffuseColor );' : ''}
		RE_Direct( directLight,`);
  // 点灯照不到的地方（或者没点着的灯）直接跳过，不白算
  return src.slice(0, i).replaceAll('RE_Direct( directLight,', 'if ( directLight.visible ) RE_Direct( directLight,') + 'float ljLit = 1.0;\n' + tail;
};
/** 按顶点上（或整份材质）记的材料取纹理：颜色深浅、凹凸、糙不糙。uv 的切向从屏幕上的变化率推出来。 */
const SURFACE = /* glsl */ `
{
  vec4 k = LJ_SURF;
  float amt = k.w;
  if (amt > 0.004) {
    vec4 sx = texture( tSurf, vec3( LJ_UV, floor( k.x * 255.0 + 0.5 ) ) );
    diffuseColor.rgb *= 1.0 + ( sx.a - 0.5 ) * 1.5 * amt;
    k.y = clamp( k.y + ( sx.b - 0.5 ) * 0.42 * amt, 0.06, 1.0 );
    #if LJ_LEVEL > 0
      vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
      vec2 st0 = dFdx( LJ_UV ), st1 = dFdy( LJ_UV );
      vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 );
      vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
      float det = max( dot( T, T ), dot( B, B ) );
      vec2 nn = ( sx.xy * 2.0 - 1.0 ) * amt * LJ_BUMP;
      if ( det > 0.0 ) normal = normalize( ( T * nn.x + B * nn.y ) * inversesqrt( det ) + normal );
    #endif
  }
  roughnessFactor = k.y; metalnessFactor = LJ_LEVEL == 0 ? k.z * 0.4 : k.z; // 省画质没有反光，铁也按漫反射算
}`;
/** 省画质：不算反光，太阳、点灯和四周的光都只按漫反射算。 */
const CHEAP = /* glsl */ `
#if LJ_LEVEL == 0
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
void ljDirect( const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 c, const in PhysicalMaterial m, inout ReflectedLight r ) { r.directDiffuse += saturate( dot( n, l.direction ) ) * l.color * BRDF_Lambert( m.diffuseContribution ); }
void ljIndirect( const in vec3 e, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 c, const in PhysicalMaterial m, inout ReflectedLight r ) { r.indirectDiffuse += e * BRDF_Lambert( m.diffuseContribution ); }
#define RE_Direct ljDirect
#define RE_IndirectDiffuse ljIndirect
#endif`;
const FOG = /* glsl */ `
#ifdef USE_FOG
{
  float f = smoothstep( fogNear, fogFar, vFogDepth );
  vec3 v = normalize( vLjWorld - cameraPosition );
  vec3 fc = mix( fogColor, uSunFog.rgb, uSunFog.a * pow( max( dot( v, uLook ), 0.0 ), 5.0 ) );
  f = max( f, uMist.y * ( 1.0 - smoothstep( 0.0, uMist.x, vLjWorld.y ) ) * smoothstep( 5.0, 13.0, length( vLjWorld.xz ) ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fc, f );
}
#endif
#if LJ_LEVEL == 0
{
  // 省画质没有后期：对比、浓淡、明暗就在这里调掉
  vec3 g = gl_FragColor.rgb * uGrade.z;
  g = mix( vec3( dot( g, vec3( 0.2126, 0.7152, 0.0722 ) ) ), g, uGrade.y );
  gl_FragColor.rgb = max( mix( vec3( 0.42 ), g, uGrade.x ), 0.0 );
}
#endif`;

/**
 * 往一份内置材质（MeshStandardMaterial）里加上面这些。
 * sway：随风摆，越高摆得越大。surf：'attr' 材料记在顶点上；或 KIND 里的名字，整份材质一种；null 不取纹理。
 * uv：取纹理用哪个坐标。rim：要不要轮廓光。thin：叶子透光几成。flutter：叶尖抖多大。soft：明暗按顶点上给的方向算，正反面一样（树叶）。
 * extra：再改别的（要给个 key）。
 */
export function dress(m, { sway = 0, flutter = 0, extra = null, surf = null, uv = 'vSurfUv', bump = 1, rim = 0, thin = 0, soft = false } = {}) {
  const bend = !sway ? '' : /* glsl */ `{
    vec4 b0 = vec4(0.0, 0.0, 0.0, 1.0);
    #ifdef USE_INSTANCING
      b0 = instanceMatrix * b0;
    #endif
    b0 = modelMatrix * b0;
    float ph = b0.x * 0.9 + b0.z * 1.3;
    float am = uBend.x * max(transformed.y, 0.0) * max(transformed.y, 0.0);
    transformed.x += (sin(uTime * 1.3 + ph) * 0.7 + sin(uTime * 2.9 + ph * 2.1) * 0.3) * am;
    transformed.z += cos(uTime * 1.0 + ph * 1.7) * am * 0.6;
    transformed += vec3(sin(uTime * 3.7 + position.x * 9.0 + position.y * 5.0), sin(uTime * 4.9 + position.z * 11.0), cos(uTime * 4.1 + position.y * 8.0)) * uBend.y;
  }`;
  const one = surf && surf !== 'attr' ? surfOf(surf) : null;
  // 数值都走 uniform：只有写法不同的才各编一份着色器，数值不同的共用
  const mine = { uBend: { value: new THREE.Vector2(sway, flutter) }, uThin: { value: thin }, uKind: { value: new THREE.Vector4(...(one ?? [0, 0, 0, 0]).map((x) => x / 255)) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uTime: TIME, uCloudPower: CLOUD.power, uCloudScale: CLOUD.scale, uCloudSpeed: CLOUD.speed, uLeaf: CLOUD.leaf,
      uRim: AIR.rim, uPen: AIR.pen, uSunDir: AIR.sunDir, uLook: AIR.look, uSunFog: AIR.sunFog, uMist: AIR.mist, uGrade: AIR.grade, tSurf: SURF, ...mine,
    });
    const own = surf && uv === 'vSurfUv'; // 自己带 uv
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec2 uBend;\nvarying vec3 vLjWorld;
        ${surf === 'attr' ? 'attribute vec4 aSurf; flat varying vec4 vSurf;' : ''} ${own ? 'varying vec2 vSurfUv;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${bend}
        ${surf === 'attr' ? 'vSurf = aSurf;' : ''} ${own ? 'vSurfUv = uv;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 ljW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ljW = instanceMatrix * ljW;
        #endif
        vLjWorld = (modelMatrix * ljW).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        #define LJ_LEVEL ${LEVEL.value}
        ${PARS_GLSL}
        ${surf ? `#define LJ_UV ${uv}
          #define LJ_BUMP ${bump.toFixed(3)}
          #define LJ_SURF ${one ? 'uKind' : 'vSurf'}` : ''}
        uniform float uThin; uniform vec4 uKind;
        ${surf === 'attr' ? 'flat varying vec4 vSurf;' : ''} ${own ? 'varying vec2 vSurfUv;' : ''}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (surf ? SURFACE : ''))
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + CHEAP)
      .replace('#include <lights_fragment_begin>', lights(thin, LEVEL.value === 0))
      .replace('#include <lights_fragment_end>', LEVEL.value === 0 ? 'RE_IndirectDiffuse( irradiance + iblIrradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );' : '#include <lights_fragment_end>')
      .replace('#include <fog_fragment>', FOG);
    if (rim) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{
        float e = 1.0 - saturate( dot( normal, geometryViewDir ) );
        vec3 up = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
        outgoingLight += uRim * ( e * e * e * ( 0.45 + 0.55 * up.y ) ) * ( 0.14 + diffuseColor.rgb );
      }
      #include <opaque_fragment>`);
    if (soft) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
    extra?.(sh);
  };
  const key = [sway ? 'sway' : '', surf ? (one ? 'kind' : 'attr') : '', uv, bump, rim ? 'rim' : '', thin ? 'thin' : '', soft ? 'soft' : '', extra ? extra.key : ''].join('|');
  m.customProgramCacheKey = () => `lj|${LEVEL.value}|${key}`;
  ALL.add(m);
  m.addEventListener('dispose', () => ALL.delete(m));
  if (sway) {
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: TIME, uBend: mine.uBend });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uBend;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + bend);
    };
    depth.customProgramCacheKey = () => 'lj-depth';
    m.userData.depth = depth;
  }
  return m;
}

/** 人身上有几成照原画的颜色直接出来，不受光。 */
export const ART_SELF = { value: 0.2 };
/**
 * 人身上的材质：挨打闪白、倒下时一块块化掉（边上烧着），别的同 dress。每个人物一份，返回这一份的几个开关：
 * uFlash / uFlashAmt 闪什么颜色、多重；uGone 化掉几成；uEmber 边上烧的颜色。
 */
export function lively(m, { extra = null, ...o } = {}) {
  const u = { uFlash: { value: new THREE.Color(1, 1, 1) }, uFlashAmt: { value: 0 }, uGone: { value: 0 }, uEmber: { value: new THREE.Color(3, 1.1, 0.35) } };
  const more = (sh) => {
    Object.assign(sh.uniforms, u, { uSelf: ART_SELF, uKey: AIR.key });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn; uniform vec3 uFlash; uniform float uFlashAmt; uniform float uSelf; uniform vec3 uKey; uniform float uGone; uniform vec3 uEmber;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float ljEdge = 0.0;
        if (uGone > 0.0) {
          float g = ljNoise(vOwn.xy * 9.0 + vOwn.z * 5.0) * 0.62 + ljNoise(vOwn.zy * 23.0 - vOwn.x * 11.0) * 0.38;
          float k = uGone * 1.12;
          if (g < k) discard;
          ljEdge = 1.0 - smoothstep(k, k + 0.1, g);
        }`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * uKey * pow(saturate(dot(normal, vec3(-0.44, 0.52, 0.73)) * 0.8 + 0.2), 1.5);
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.1, uSelf * (1.0 - metalnessFactor));
        #include <opaque_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uFlash, uFlashAmt);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uEmber, ljEdge * ljEdge);`);
    extra?.(sh, u);
  };
  more.key = 'lively' + (extra?.key ?? '');
  dress(m, { rim: 1, ...o, extra: more });
  return u;
}

const GLOW = Object.assign((sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;'); }, { key: 'glow' });
const cache = new Map();
/**
 * 同样的参数共用一份材质。opts: {vc 颜色和材料都记在顶点上（weld 出来的）, kind 整份一种材料, flat 默认平面着色, sway, thin, rim,
 * glow 自发光颜色, power, side, map, alpha, rough, metal}
 */
export function matte(color = 0xffffff, opts = {}) {
  const key = JSON.stringify([color, opts.vc, opts.kind, opts.flat, opts.sway, opts.glow, opts.power, opts.side, opts.map?.uuid, opts.alpha, opts.thin, opts.rim, opts.rough, opts.metal]);
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color, vertexColors: !!opts.vc, flatShading: opts.flat ?? true, side: opts.side ?? THREE.FrontSide, map: opts.map ?? null,
    roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0, transparent: opts.alpha !== undefined, opacity: opts.alpha ?? 1,
  });
  if (opts.glow !== undefined) {
    m.emissive = new THREE.Color(opts.glow);
    m.emissiveIntensity = opts.power ?? 1;
  }
  // 发光的东西：亮度跟着顶点颜色走，一块窗纸上才有深浅
  dress(m, { sway: opts.sway ?? 0, surf: opts.vc ? 'attr' : opts.kind ?? null, thin: opts.thin ?? 0, rim: opts.rim ?? 0, extra: opts.vc && opts.glow !== undefined ? GLOW : null });
  m.userData.shared = true;
  cache.set(key, m);
  return m;
}

export function solid(geo, mat, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  if (mat.userData?.depth) m.customDepthMaterial = mat.userData.depth;
  if (opts.at) m.position.set(...opts.at);
  if (opts.rot) m.rotation.set(...opts.rot);
  return m;
}

/** 这一堆不要了：摘下来，几何、贴图、只归它用的材质都从显存里放掉。共用的材质和贴图（userData.shared）留着。 */
export function free(root) {
  root.removeFromParent();
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (!o.isSprite) o.geometry?.dispose();
    const m = o.material;
    if (!m || m.userData.shared) return;
    for (const t of [m.map, m.emissiveMap]) if (t && !t.userData.shared) t.dispose();
    m.userData.depth?.dispose();
    m.dispose();
  });
}

/** 一批同样的东西一次画完。transforms: Matrix4[]，tints: Color[]（可省）。 */
export function many(geo, mat, transforms, opts = {}) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, transforms.length));
  m.count = transforms.length;
  transforms.forEach((t, i) => m.setMatrixAt(i, t));
  if (opts.tints) {
    opts.tints.forEach((c, i) => m.setColorAt(i, c));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  m.frustumCulled = false;
  if (mat.userData?.depth) m.customDepthMaterial = mat.userData.depth;
  return m;
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
export function at(x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx, tiltX = 0, tiltZ = 0) {
  _e.set(tiltX, yaw, tiltZ, 'YXZ');
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 一个颜色上下浮动一点（明暗、冷暖、浓淡）。 */
export function jitter(rng, hex, light = 0.05, hue = 0.012, sat = 0.04) {
  const c = new THREE.Color(hex);
  const h = {};
  c.getHSL(h, THREE.SRGBColorSpace);
  return c.setHSL((h.h + (rng() - 0.5) * hue * 2 + 1) % 1, clamp01(h.s + (rng() - 0.5) * sat * 2), clamp01(h.l + (rng() - 0.5) * light * 2), THREE.SRGBColorSpace);
}
export const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** 平滑的二维值噪声（0～1）。 */
export function noise2(seed) {
  const rng = mulberry(seed);
  const N = 128;
  const g = Float32Array.from({ length: N * N }, () => rng());
  const v = (i, j) => g[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = x - x0, ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx) * (1 - sy) + (v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx) * sy;
  };
}

// ---------- 造型 ----------

/** 圆角的方块：棱上有一圈小倒角，受光才有那道亮边。 */
export function block(w, h, d, r = 0.04) {
  if (r <= 0.012) return new THREE.BoxGeometry(w, h, d); // 细条条的，倒角看不见，省面
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 3, h / 3, d / 3));
  g.userData.worn = true; // 棱角磨得发亮
  return g;
}

/** 棱角分明的石头。 */
export function boulder(rng, sx = 1, sy = 0.7, sz = 1) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)}|${p.getY(i).toFixed(3)}|${p.getZ(i).toFixed(3)}`;
    if (!seen.has(k)) seen.set(k, 0.78 + rng() * 0.36);
    const s = seen.get(k);
    let y = p.getY(i) * s;
    if (y < -0.2) y = -0.2 + (y + 0.2) * 0.25;
    p.setXYZ(i, p.getX(i) * s * sx, (y + 0.2) * sy, p.getZ(i) * s * sz);
  }
  g.computeVertexNormals();
  return g;
}

const AXES = [[1, 2], [0, 2], [0, 1]];
let seq = 0;
/** 每个三角形照它朝哪边平铺纹理；木纹顺着最长的那一边。每件东西错开一点，不会两块一模一样。 */
export function lay(g, size) {
  const p = g.attributes.position.array, n = p.length / 3, uv = new Float32Array(n * 2);
  g.computeBoundingBox();
  const e = g.boundingBox.getSize(new THREE.Vector3()).toArray();
  const long = e.indexOf(Math.max(...e));
  const ou = (++seq * 0.618) % 1, ov = (seq * 0.755) % 1;
  for (let i = 0; i < n; i += 3) {
    const a = i * 3, b = a + 3, c = a + 6;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const N = [Math.abs(uy * vz - uz * vy), Math.abs(uz * vx - ux * vz), Math.abs(ux * vy - uy * vx)];
    const [s, t] = AXES[N.indexOf(Math.max(...N))];
    const V = s === long ? s : t, U = s === long ? t : s;
    for (let k = 0; k < 3; k++) { uv[(i + k) * 2] = p[a + k * 3 + U] / size + ou; uv[(i + k) * 2 + 1] = p[a + k * 3 + V] / size + ov; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
/** 每个顶点都记上同一种材料。 */
export function mark(g, kind) {
  const n = g.attributes.position.count, a = new Uint8Array(n * 4), k = surfOf(kind);
  for (let i = 0; i < n; i++) a.set(k, i * 4);
  g.setAttribute('aSurf', new THREE.BufferAttribute(a, 4, true));
  return g;
}

/** 给一个几何体涂上单一颜色、定下材料（合并成一块时用）。 */
export function paint(geo, color, kind = 'plain') {
  const worn = geo.userData.worn;
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const p = g.attributes.position.array, n = p.length / 3;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    let k = 1;
    if (worn) {
      // 倒角上的小三角：不正对着哪一边的就是棱
      const o = i * 3;
      const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2], vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
      const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
      if (Math.max(nx, ny, nz) < 0.94 * Math.hypot(nx, ny, nz)) k = 1.16;
    }
    for (let q = i; q < i + 3; q++) { a[q * 3] = c.r * k; a[q * 3 + 1] = c.g * k; a[q * 3 + 2] = c.b * k; }
  }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  lay(g, (KIND[kind] ?? KIND.plain)[1]);
  mark(g, kind);
  g.computeVertexNormals();
  return g;
}

/**
 * 把几块涂好色的零件并成一块。parts: [geo, color, {at, rot, scale, kind}]。
 * kind：没单说的零件是什么材料。sink：贴着地的那一截压暗到几成（离地半米以内慢慢过渡），像真的立在地上。
 */
export function weld(parts, { kind = 'stone', sink = 1, y0 = 0 } = {}) {
  const gs = parts.map(([geo, color, t = {}]) => {
    let src = geo;
    if (t.scale) { const w = geo.userData.worn; src = geo.clone().scale(...(Array.isArray(t.scale) ? t.scale : [t.scale, t.scale, t.scale])); src.userData.worn = w; }
    const g = paint(src, color, t.kind ?? kind);
    if (t.rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...t.rot)));
    if (t.at) g.translate(...t.at);
    return g;
  });
  const g = mergeGeometries(gs);
  if (sink < 1) {
    const p = g.attributes.position, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const u = clamp01((p.getY(i) - y0) / 0.5), k = sink + (1 - sink) * u * u * (3 - 2 * u);
      c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    }
  }
  g.computeVertexNormals();
  return g;
}
