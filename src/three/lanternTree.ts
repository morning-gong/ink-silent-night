import * as THREE from 'three'
import { NOISE_GLSL } from './glsl/noise'

export interface LanternTreeOptions {
  height: number
  radius: number
}

export interface LanternTreeController {
  readonly group: THREE.Group
  readonly tierCount: number
  /** 返回给定归一化高度 t ∈ [0, 1] 对应的宫灯外缘半径，供挂饰与降临历精准对齐 */
  outerRadiusAt: (t: number) => number
  update: (params: {
    time: number
    dt: number
    intro: number
    morph: number
    treeWeight: number
    nightWeight: number
    tornado: number
  }) => void
  dispose: () => void
}

const TAU = Math.PI * 2
const TIER_COUNT = 9
const PLEATS_PER_TIER = [18, 16, 16, 14, 14, 12, 12, 10, 10] as const

/** 统一的树冠包络半径曲线：略带微凹的东方宝塔/折扇轮廓 */
export function lanternOuterRadius(t: number, maxRadius: number): number {
  const clamped = Math.max(0, Math.min(1, t))
  return maxRadius * Math.pow(1 - clamped * 0.96, 0.92)
}

const TIER_VERTEX = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uIntro;
uniform float uDissolve;
uniform float uSwirl;
uniform float uTierNorm;
uniform float uTierIndex;

attribute float aPleat;

varying vec2 vUv;
varying float vPleat;
varying vec3 vWorldPos;
varying vec3 vNormalWorld;
varying float vTierNorm;
varying float vLocalRadius;

void main() {
  vUv = uv;
  vPleat = aPleat;
  vTierNorm = uTierNorm;

  vec3 pos = position;
  vec3 norm = normal;

  // 开场「折扇舒展」：自下而上逐层旋展落定
  float tierStart = uTierNorm * 0.44;
  float openT = clamp((uIntro - tierStart) / 0.48, 0.0, 1.0);
  float openEase = 1.0 - pow(1.0 - openT, 3.0);

  // 散墨/换形时的轻柔上浮与微旋
  float lift = uDissolve * (0.14 + uTierNorm * 0.24);

  // 静止微风呼吸 + 走马宫灯龙卷风旋转
  float dir = mod(uTierIndex, 2.0) < 0.5 ? 1.0 : -1.0;
  float gentleSway = sin(uTime * 0.55 + uTierNorm * 4.2) * (0.025 + uTierNorm * 0.03);
  float introSpin = (1.0 - openEase) * 1.15 * dir;
  float swirlSpin = uSwirl * (uTime * (1.8 + uTierNorm * 2.4) * dir + uTierNorm * 2.1);
  float rotY = gentleSway + introSpin + swirlSpin;

  float c = cos(rotY);
  float s = sin(rotY);
  mat2 rotMat = mat2(c, -s, s, c);

  // 龙卷风时每层微微舒张并拉高间距，如旋转的走马宫灯
  float radialScale = mix(0.22, 1.0, openEase) * (1.0 + uSwirl * (0.10 - uTierNorm * 0.08));
  pos.xz = rotMat * (pos.xz * radialScale);
  pos.y *= mix(0.45, 1.0, openEase);
  pos.y += (1.0 - openEase) * 0.36 + lift + uSwirl * (uTierNorm * 0.28 + sin(uTime * 2.2 + uTierIndex) * 0.03);

  norm.xz = rotMat * norm.xz;

  vec4 world = modelMatrix * vec4(pos, 1.0);
  vWorldPos = world.xyz;
  vNormalWorld = normalize(mat3(modelMatrix) * norm);
  vLocalRadius = length(position.xz);

  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const TIER_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uNight;
uniform float uVisibility;
uniform float uDissolve;
uniform float uIntro;
uniform float uTierNorm;
uniform float uPleats;

varying vec2 vUv;
varying float vPleat;
varying vec3 vWorldPos;
varying vec3 vNormalWorld;
varying float vTierNorm;
varying float vLocalRadius;

${NOISE_GLSL}

void main() {
  // 开场逐层显形
  float tierStart = uTierNorm * 0.44;
  float openAlpha = smoothstep(0.0, 0.25, clamp((uIntro - tierStart) / 0.48, 0.0, 1.0));
  float vis = uVisibility * openAlpha;
  if (vis < 0.005) discard;

  // 墨韵消融转场：散墨时纸面沿着宣纸纤维自然化开，边缘带一缕金墨边
  float nDissolve = noise3(vec3(vWorldPos.xz * 2.8, vWorldPos.y * 2.2 + uTierNorm * 3.1));
  float dissolveThreshold = uDissolve * 1.18;
  float dissolveMask = smoothstep(dissolveThreshold - 0.14, dissolveThreshold + 0.04, nDissolve * 0.72 + (1.0 - vUv.y) * 0.28);
  if (uDissolve > 0.002 && dissolveMask < 0.01) discard;
  float dissolveEdge = uDissolve > 0.002
    ? smoothstep(0.0, 0.22, dissolveMask) * (1.0 - smoothstep(0.22, 0.55, dissolveMask))
    : 0.0;

  vec3 N = normalize(vNormalWorld);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);

  // 宣纸细纤维肌理（细腻干净，绝不产生脏斑）
  float fiberA = noise3(vec3(vUv.x * uPleats * 3.2, vUv.y * 28.0, uTierNorm * 5.0));
  float fiberB = noise3(vec3(vUv.x * uPleats * 8.5 + 4.1, vUv.y * 12.0, uTierNorm * 7.3));
  float paperGrain = (fiberA * 0.6 + fiberB * 0.4 - 0.5) * 0.075;

  // 折扇阳面 / 阴面光照（顶侧柔光 + 环境补光，让每一道折痕立体利落）
  vec3 keyDir = normalize(vec3(0.42, 0.84, 0.56));
  vec3 fillDir = normalize(vec3(-0.65, 0.32, 0.48));
  float ndl = max(dot(N, keyDir), 0.0);
  float fill = max(dot(N, fillDir), 0.0);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);

  // 折痕位置：vPleat = 0 为谷底，1 为峰脊
  float ridge = smoothstep(0.15, 0.92, vPleat);
  float valley = 1.0 - ridge;
  // 折脊的极细高光线
  float creaseLine = smoothstep(0.92, 0.995, vPleat) + smoothstep(0.08, 0.005, vPleat) * 0.6;

  // ====== 镂空窗棂 / 剪纸花纹（位于每片扇面中段，精致克制） ======
  float cellU = fract(vUv.x * uPleats) * 2.0 - 1.0;
  float cellV = (vUv.y - 0.34) / 0.22;
  // 秀气细长的宫灯菱格窗棂
  float diamond = abs(cellU) * 1.75 + abs(cellV) * 1.18;
  float windowHole = smoothstep(0.42, 0.34, diamond);
  float windowRim = smoothstep(0.50, 0.42, diamond) * (1.0 - windowHole);
  // 扇面上段极小星孔
  float dotDist = length(vec2(cellU * 1.55, (vUv.y - 0.68) * 5.8));
  float pinHole = smoothstep(0.20, 0.13, dotDist);
  float pinRim = smoothstep(0.29, 0.20, dotDist) * (1.0 - pinHole);
  float cutout = max(windowHole, pinHole);
  float cutoutRim = max(windowRim, pinRim);

  // ====== 精细描金细边（下摆纤细金箔沿 + 极细内线） ======
  float hemGold = smoothstep(0.044, 0.015, vUv.y);
  float hemInnerLine = smoothstep(0.0085, 0.0, abs(vUv.y - 0.072)) * 0.55;
  float goldMask = clamp(hemGold + hemInnerLine + cutoutRim * 0.72, 0.0, 1.0);

  // ====== 白天配色：极简东方文创（通透宣纸米白 × 宋画松青渐层 × 纤细描金） ======
  vec3 dayXuanPaper = vec3(0.955, 0.928, 0.865);     // 素雅暖白宣纸
  vec3 dayPaleJade = vec3(0.735, 0.805, 0.755);      // 霜青淡翠
  vec3 dayMidCeladon = vec3(0.365, 0.495, 0.435);    // 宋画松烟青
  vec3 dayDeepPine = vec3(0.165, 0.275, 0.238);      // 沉稳黛松绿
  vec3 dayCrevice = vec3(0.105, 0.175, 0.155);       // 折谷细墨青

  // 层内与层间双渐层：上段与高层如霜雪宣纸轻盈留白，中下段晕染为清雅松青
  float washV = smoothstep(0.95, 0.08, vUv.y);
  float tierDepth = mix(1.0, 0.52, uTierNorm);
  vec3 dayBase = mix(dayXuanPaper, dayPaleJade, smoothstep(0.08, 0.55, washV));
  dayBase = mix(dayBase, dayMidCeladon, smoothstep(0.26, 0.92, washV) * tierDepth * 0.92);
  dayBase = mix(dayBase, dayDeepPine, smoothstep(0.55, 1.0, washV) * (0.42 + valley * 0.48) * tierDepth);
  // 折脊承接天光呈清亮宣纸白，让每一道折扇棱角立体通透
  dayBase = mix(dayBase, dayXuanPaper, ridge * (0.28 + uTierNorm * 0.24) * (0.45 + vUv.y * 0.55));

  // 背面（层檐内侧）呈清爽的黛松投影，明确区分九层叠落空间感
  if (!gl_FrontFacing) {
    dayBase = mix(dayDeepPine, dayCrevice, 0.48);
  }

  float dayShade = 0.76 + ndl * 0.30 + fill * 0.10 - valley * 0.15;
  vec3 dayColor = dayBase * dayShade + paperGrain;
  // 折痕细骨线
  dayColor = mix(dayColor, dayCrevice, creaseLine * 0.16);
  // 极轻的墨青勾边
  dayColor = mix(dayColor, dayCrevice, rim * 0.18);
  // 白天镂空窗格：通透内敛的深青竹影，像精致激光纸雕镂空
  vec3 dayWindowInside = mix(vec3(0.14, 0.22, 0.20), vec3(0.28, 0.37, 0.33), smoothstep(0.42, 0.0, diamond));
  dayColor = mix(dayColor, dayWindowInside, cutout * 0.90);

  // 白天哑光古金细边
  vec3 dayGold = mix(vec3(0.72, 0.55, 0.24), vec3(0.92, 0.79, 0.46), 0.35 + ndl * 0.55 + rim * 0.22);
  dayColor = mix(dayColor, dayGold, goldMask * 0.92);

  // ====== 夜晚配色：立式透光宫灯（深黛松靛外檐 × 内芯琥珀透光 × 烛亮镂空窗棂） ======
  float flicker = 0.94 + 0.06 * sin(uTime * 3.1 + uTierNorm * 5.0) * cos(uTime * 1.9 - vUv.x * 6.0);
  // 真实宫灯次表面透光：中心与内折谷透出浓醇琥珀烛光，外檐保持深邃松靛墨青，拉开明暗层次！
  float innerGlow = pow(clamp(1.0 - smoothstep(0.05, 1.15, vLocalRadius), 0.0, 1.0), 1.25);
  float underEaveGlow = smoothstep(0.0, 0.65, vUv.y) * 0.45 + (1.0 - vUv.y) * 0.22;
  float sss = clamp((innerGlow * 0.72 + underEaveGlow * 0.38) * (0.65 + 0.48 * valley) * flicker, 0.0, 1.0);

  vec3 nightDeepIndigo = vec3(0.082, 0.152, 0.215);  // 深夜松靛外檐
  vec3 nightTealPaper = vec3(0.165, 0.285, 0.335);   // 折脊冷月青
  vec3 nightWarmAmber = vec3(0.86, 0.48, 0.17);      // 宣纸透暖琥珀
  vec3 nightCandleCore = vec3(1.0, 0.80, 0.44);      // 宫灯内芯暖金

  vec3 nightPaperLit = mix(nightDeepIndigo, nightTealPaper, ridge * 0.62 + ndl * 0.28);
  nightPaperLit = mix(nightPaperLit, nightWarmAmber, smoothstep(0.18, 0.82, sss) * 0.82);
  nightPaperLit = mix(nightPaperLit, nightCandleCore, pow(sss, 2.4) * 0.55);

  // 层檐底面（内侧）直接承接内灯暖琥珀反射，形成绝美的一圈圈暖光层叠！
  if (!gl_FrontFacing) {
    nightPaperLit = mix(nightWarmAmber, nightCandleCore, 0.55 * flicker);
  }
  vec3 nightColor = nightPaperLit + paperGrain * 0.35;
  // 冷月银霜边缘轮廓光
  nightColor += vec3(0.45, 0.62, 0.78) * rim * 0.24;
  nightColor = mix(nightColor, nightDeepIndigo * 0.55, creaseLine * 0.28);

  // 夜晚镂空窗棂：温暖璀璨的烛光窗口！
  vec3 nightWindowLight = mix(vec3(0.98, 0.68, 0.26), vec3(1.0, 0.94, 0.76), smoothstep(0.38, 0.0, diamond)) * flicker;
  nightColor = mix(nightColor, nightWindowLight, cutout * 0.98);

  // 夜晚精致流金描边
  vec3 nightGold = mix(vec3(0.84, 0.62, 0.25), vec3(1.0, 0.91, 0.64), 0.45 + rim * 0.45 + ndl * 0.22);
  nightColor = mix(nightColor, nightGold, goldMask * 0.95);

  // 昼夜混合
  vec3 finalCol = mix(dayColor, nightColor, uNight);

  // 消融边缘泛起金墨余韵
  vec3 edgeCol = mix(vec3(0.24, 0.34, 0.30), vec3(0.98, 0.84, 0.52), uNight * 0.75 + 0.25);
  finalCol = mix(finalCol, edgeCol, dissolveEdge * 0.85);

  // 镂空处保留极轻微透光感而非完全黑洞，边缘柔滑抗锯齿
  float baseAlpha = mix(0.97, 0.92, cutout * (1.0 - uNight) * 0.35);
  float alpha = baseAlpha * vis * mix(1.0, dissolveMask, step(0.002, uDissolve));
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 1.0));
}
`

const CORE_VERTEX = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormalView = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`

const CORE_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uNight;
uniform float uVisibility;

varying vec2 vUv;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  float glowStrength = uNight * uVisibility;
  if (glowStrength < 0.01) discard;

  float facing = pow(max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0), 1.35);
  float vertical = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
  float flicker = 0.92 + 0.08 * sin(uTime * 3.4 + vUv.y * 5.0);

  vec3 col = mix(vec3(1.0, 0.68, 0.26), vec3(1.0, 0.93, 0.70), facing * 0.75);
  float alpha = facing * vertical * flicker * glowStrength * 0.72;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
}
`

/**
 * 构建单层折扇宫灯树冠的自定义 BufferGeometry。
 * radialSegs 按折扇褶数细分，确保每道折脊与折谷锐利清晰。
 */
function createPleatedTierGeometry(
  bottomRadius: number,
  topRadius: number,
  tierHeight: number,
  pleats: number,
  phaseOffset: number,
): THREE.BufferGeometry {
  const segsPerPleat = 6
  const radialSegs = pleats * segsPerPleat
  const heightSegs = 12

  const vertCount = (radialSegs + 1) * (heightSegs + 1)
  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const pleatAttr = new Float32Array(vertCount)

  let ptr = 0
  let uvPtr = 0
  let pPtr = 0

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs // 0 = 外侧下摆, 1 = 顶部领口
    // 轻微内凹的东方檐角曲线
    const curve = Math.pow(1 - v, 1.18)
    const baseR = topRadius + (bottomRadius - topRadius) * curve
    // 下摆越靠近外沿，折扇褶皱越深；领口收敛圆润
    const pleatDepth = (0.055 + bottomRadius * 0.082) * Math.pow(1 - v, 0.85)
    // 莲瓣/云肩下摆起伏
    const scallopAmp = (0.022 + bottomRadius * 0.028) * Math.pow(1 - v, 1.8)

    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs
      const angle = u * TAU + phaseOffset

      // 三角波折扇 + 极轻平滑，既有折纸硬挺感又有宣纸柔润感
      const rawTri = 1 - Math.abs(((u * pleats) % 1) * 2 - 1) // 0=谷, 1=脊
      const smoothTri = rawTri * rawTri * (3 - 2 * rawTri)
      const pleatVal = rawTri * 0.62 + smoothTri * 0.38

      const r = baseR + (pleatVal - 0.5) * 2 * pleatDepth
      // 下摆呈微微外翘的云弧
      const eaveLift = Math.pow(1 - v, 2.6) * 0.028 * pleatVal
      const y = v * tierHeight - scallopAmp * pleatVal + eaveLift

      positions[ptr++] = Math.cos(angle) * r
      positions[ptr++] = y
      positions[ptr++] = Math.sin(angle) * r

      uvs[uvPtr++] = u
      uvs[uvPtr++] = v
      pleatAttr[pPtr++] = pleatVal
    }
  }

  const indices: number[] = []
  const rowStride = radialSegs + 1
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * rowStride + ix
      const b = a + 1
      const c = a + rowStride
      const d = c + 1
      indices.push(a, c, b)
      indices.push(b, c, d)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setAttribute('aPleat', new THREE.BufferAttribute(pleatAttr, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 构建 3D 螺旋流金丝带灯串与暖光灯珠。
 */
function createSilkGarland(height: number, maxRadius: number): {
  group: THREE.Group
  cordMaterial: THREE.MeshBasicMaterial
  bulbMaterial: THREE.MeshBasicMaterial
  bulbMesh: THREE.InstancedMesh
  baseTransforms: Array<{ pos: THREE.Vector3; scale: number; phase: number }>
  dispose: () => void
} {
  const group = new THREE.Group()
  group.name = 'lantern-garland'

  const turns = 3.55
  const curvePoints: THREE.Vector3[] = []
  const samples = 140
  for (let i = 0; i <= samples; i++) {
    const u = i / samples
    const t = 0.07 + u * 0.85
    const angle = u * TAU * turns + 0.5
    const r = lanternOuterRadius(t, maxRadius) * 1.035 + Math.sin(angle * 3.0) * 0.014
    const y = 0.14 + t * (height - 0.14) - Math.sin(u * Math.PI * 16) * 0.012
    curvePoints.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r))
  }

  const curve = new THREE.CatmullRomCurve3(curvePoints)
  const tubeGeo = new THREE.TubeGeometry(curve, 160, 0.0085, 6, false)
  const cordMaterial = new THREE.MeshBasicMaterial({
    color: 0xc59f4c,
    transparent: true,
    opacity: 0.78,
  })
  const cordMesh = new THREE.Mesh(tubeGeo, cordMaterial)
  cordMesh.renderOrder = 3
  group.add(cordMesh)

  const bulbCount = 58
  const bulbGeo = new THREE.OctahedronGeometry(0.022, 1)
  const bulbMaterial = new THREE.MeshBasicMaterial({
    color: 0xf7e3ac,
    transparent: true,
    opacity: 0.92,
  })
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMaterial, bulbCount)
  bulbMesh.renderOrder = 4

  const dummy = new THREE.Object3D()
  const baseTransforms: Array<{ pos: THREE.Vector3; scale: number; phase: number }> = []
  for (let i = 0; i < bulbCount; i++) {
    const u = (i + 0.5) / bulbCount
    const pt = curve.getPointAt(u)
    const isMajor = i % 5 === 0
    const scale = isMajor ? 1.38 : 0.82
    dummy.position.copy(pt)
    dummy.scale.setScalar(scale)
    dummy.updateMatrix()
    bulbMesh.setMatrixAt(i, dummy.matrix)
    baseTransforms.push({ pos: pt.clone(), scale, phase: i * 1.37 })
  }
  bulbMesh.instanceMatrix.needsUpdate = true
  group.add(bulbMesh)

  return {
    group,
    cordMaterial,
    bulbMaterial,
    bulbMesh,
    baseTransforms,
    dispose: () => {
      tubeGeo.dispose()
      cordMaterial.dispose()
      bulbGeo.dispose()
      bulbMaterial.dispose()
    },
  }
}

export function buildLanternTree(options: LanternTreeOptions): LanternTreeController {
  const { height, radius } = options
  const group = new THREE.Group()
  group.name = 'xuan-lantern-tree'

  const tierMeshes: THREE.Mesh[] = []
  const tierUniformsList: Array<Record<string, THREE.IUniform>> = []
  const disposables: Array<() => void> = []

  // 1. 宣纸八角描金底座 + 深墨木骨主杆
  const structureGroup = new THREE.Group()
  structureGroup.name = 'lantern-structure'

  const plinthDayColor = new THREE.Color('#273330')
  const plinthNightColor = new THREE.Color('#141f31')
  const trimDayColor = new THREE.Color('#bfa054')
  const trimNightColor = new THREE.Color('#f4d892')

  const plinthMat = new THREE.MeshBasicMaterial({
    color: plinthDayColor.clone(),
    transparent: true,
    opacity: 0.96,
  })
  const trimMat = new THREE.MeshBasicMaterial({
    color: trimDayColor.clone(),
    transparent: true,
    opacity: 0.94,
  })

  const baseLowerGeo = new THREE.CylinderGeometry(0.40, 0.47, 0.065, 8)
  const baseLower = new THREE.Mesh(baseLowerGeo, plinthMat)
  baseLower.position.y = 0.036
  baseLower.renderOrder = 2

  const baseUpperGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.055, 8)
  const baseUpper = new THREE.Mesh(baseUpperGeo, plinthMat)
  baseUpper.position.y = 0.094
  baseUpper.renderOrder = 2

  const baseRingGeo = new THREE.TorusGeometry(0.415, 0.008, 6, 8)
  const baseRing = new THREE.Mesh(baseRingGeo, trimMat)
  baseRing.rotation.x = Math.PI / 2
  baseRing.rotation.z = Math.PI / 8
  baseRing.position.y = 0.070
  baseRing.renderOrder = 3

  const mastGeo = new THREE.CylinderGeometry(0.020, 0.046, height - 0.16, 10)
  const mast = new THREE.Mesh(mastGeo, plinthMat)
  mast.position.y = 0.1 + (height - 0.16) * 0.5
  mast.renderOrder = 1

  // 树顶承星金托（无缝衔接顶部折扇与折纸星）
  const finialGeo = new THREE.CylinderGeometry(0.022, 0.036, 0.12, 8)
  const finial = new THREE.Mesh(finialGeo, trimMat)
  finial.position.y = height - 0.01
  finial.renderOrder = 3

  structureGroup.add(baseLower, baseUpper, baseRing, mast, finial)
  group.add(structureGroup)
  disposables.push(() => {
    baseLowerGeo.dispose()
    baseUpperGeo.dispose()
    baseRingGeo.dispose()
    mastGeo.dispose()
    finialGeo.dispose()
    plinthMat.dispose()
    trimMat.dispose()
  })

  // 2. 内部暖烛光芯（夜间透光宫灯的核心灯柱）
  const coreGeo = new THREE.CylinderGeometry(0.06, 0.34, height * 0.82, 20, 8, true)
  const coreUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uVisibility: { value: 1 },
  }
  const coreMat = new THREE.ShaderMaterial({
    uniforms: coreUniforms,
    vertexShader: CORE_VERTEX,
    fragmentShader: CORE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  const coreMesh = new THREE.Mesh(coreGeo, coreMat)
  coreMesh.position.y = 0.24 + height * 0.41
  coreMesh.renderOrder = 1
  group.add(coreMesh)
  disposables.push(() => {
    coreGeo.dispose()
    coreMat.dispose()
  })

  // 3. 九层错落折扇宣纸枝冠
  const canopyBaseY = 0.18
  const canopySpan = height - 0.16

  for (let i = 0; i < TIER_COUNT; i++) {
    const tierNorm = i / (TIER_COUNT - 1)
    const tBot = (i / TIER_COUNT) * 0.88
    const tTop = Math.min(1.0, tBot + 0.205 - tierNorm * 0.045)

    const yBot = canopyBaseY + tBot * canopySpan
    const tierH = Math.max(0.24, (tTop - tBot) * canopySpan)

    const bottomR = lanternOuterRadius(tBot, radius)
    const topR = i === TIER_COUNT - 1
      ? 0.024
      : Math.max(0.045, lanternOuterRadius(tTop, radius) * 0.62)

    const pleats = PLEATS_PER_TIER[i]
    // 黄金角错落相位，让每层折扇瓣错落生姿
    const phase = i * 0.6180339887 * TAU / pleats * 3.0

    const geo = createPleatedTierGeometry(bottomR, topR, tierH, pleats, phase)
    const uniforms: Record<string, THREE.IUniform> = {
      uTime: { value: 0 },
      uNight: { value: 0 },
      uVisibility: { value: 1 },
      uDissolve: { value: 0 },
      uIntro: { value: 0 },
      uSwirl: { value: 0 },
      uTierNorm: { value: tierNorm },
      uTierIndex: { value: i },
      uPleats: { value: pleats },
    }
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: TIER_VERTEX,
      fragmentShader: TIER_FRAGMENT,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    })

    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.y = yBot
    mesh.renderOrder = 2
    group.add(mesh)

    tierMeshes.push(mesh)
    tierUniformsList.push(uniforms)
    disposables.push(() => {
      geo.dispose()
      mat.dispose()
    })
  }

  // 4. 3D 螺旋流金丝带灯串
  const garland = createSilkGarland(height, radius)
  group.add(garland.group)
  disposables.push(() => garland.dispose())

  const cordDay = new THREE.Color('#c29c49')
  const cordNight = new THREE.Color('#f7db92')
  const bulbDay = new THREE.Color('#f6e2ab')
  const bulbNight = new THREE.Color('#fff1c7')
  const tmpColor = new THREE.Color()
  const dummy = new THREE.Object3D()

  return {
    group,
    tierCount: TIER_COUNT,
    outerRadiusAt: (t: number) => lanternOuterRadius(t, radius),
    update: ({ time, intro, morph, treeWeight, nightWeight, tornado }) => {
      // 当 morph 趋近 1（散墨西湖）或切换到姜饼人/雪花雨时，宫灯树平滑消融退场
      const dissolve = THREE.MathUtils.clamp((morph - 0.02) / 0.42, 0, 1)
      const visibility = treeWeight * (1 - THREE.MathUtils.smoothstep(morph, 0.28, 0.56))
      const visible = visibility > 0.008 && intro > 0.01

      group.visible = visible
      if (!visible) return

      // 折扇片层更新
      for (const uniforms of tierUniformsList) {
        uniforms.uTime.value = time
        uniforms.uNight.value = nightWeight
        uniforms.uVisibility.value = visibility
        uniforms.uDissolve.value = dissolve
        uniforms.uIntro.value = intro
        uniforms.uSwirl.value = tornado
      }

      // 木骨底座同步
      const structVis = visibility * THREE.MathUtils.smoothstep(intro, 0.05, 0.42) * (1 - dissolve)
      structureGroup.visible = structVis > 0.01
      plinthMat.color.copy(plinthDayColor).lerp(plinthNightColor, nightWeight)
      plinthMat.opacity = 0.96 * structVis
      trimMat.color.copy(trimDayColor).lerp(trimNightColor, nightWeight)
      trimMat.opacity = 0.94 * structVis

      // 内芯暖烛柱
      coreUniforms.uTime.value = time
      coreUniforms.uNight.value = nightWeight
      coreUniforms.uVisibility.value = structVis * THREE.MathUtils.smoothstep(intro, 0.35, 0.85)
      coreMesh.visible = coreUniforms.uVisibility.value * nightWeight > 0.01

      // 3D 金丝灯串
      const garlandVis =
        visibility *
        THREE.MathUtils.smoothstep(intro, 0.52, 0.94) *
        (1 - THREE.MathUtils.smoothstep(morph, 0.04, 0.34))
      garland.group.visible = garlandVis > 0.01
      if (garland.group.visible) {
        garland.group.rotation.y =
          Math.sin(time * 0.42) * 0.03 + tornado * time * 2.1
        garland.group.scale.setScalar(1 + tornado * 0.04)

        tmpColor.copy(cordDay).lerp(cordNight, nightWeight)
        garland.cordMaterial.color.copy(tmpColor)
        garland.cordMaterial.opacity = (0.64 + nightWeight * 0.26) * garlandVis

        tmpColor.copy(bulbDay).lerp(bulbNight, nightWeight)
        garland.bulbMaterial.color.copy(tmpColor)
        garland.bulbMaterial.opacity = (0.86 + nightWeight * 0.14) * garlandVis

        for (let i = 0; i < garland.baseTransforms.length; i++) {
          const item = garland.baseTransforms[i]
          const twinkle = 0.82 + 0.32 * Math.sin(time * 2.4 + item.phase)
          dummy.position.copy(item.pos)
          dummy.scale.setScalar(item.scale * (1 + nightWeight * 0.18) * twinkle)
          dummy.updateMatrix()
          garland.bulbMesh.setMatrixAt(i, dummy.matrix)
        }
        garland.bulbMesh.instanceMatrix.needsUpdate = true
      }
    },
    dispose: () => {
      for (const fn of disposables) fn()
    },
  }
}
