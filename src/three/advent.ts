import * as THREE from 'three'
import { ADVENT_MOTIFS, type AdventMotif } from '../core/advent'
import { NOISE_GLSL } from './glsl/noise'

export interface AdventPickTarget {
  day: number
  motif: AdventMotif
  worldPos: THREE.Vector3
  unlocked: boolean
}

export interface AdventOrnamentsController {
  readonly points: THREE.Points
  readonly group: THREE.Group
  setProjectionScale: (proj: number) => void
  update: (
    dt: number,
    morph: number,
    treeWeight: number,
    unlockedCount: number,
    todayDay: number | null,
    collectedDays: readonly number[],
    nightWeight: number,
    time?: number,
    intro?: number,
    tornado?: number,
  ) => void
  getPickTargets: () => AdventPickTarget[]
  wobble: (day: number) => void
  dispose: () => void
}

const ADVENT_VERTEX = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uProgress;
uniform float uProj;
uniform float uSwirl;
uniform float uIntro;
uniform float uTreeWeight;

attribute vec3 aScatter;
attribute vec4 aSeed;
attribute float aMotif;
attribute float aState;
attribute float aWobble;

varying float vMotif;
varying float vState;
varying float vWobble;
varying float vAlpha;
varying float vSeed;

${NOISE_GLSL}

void main() {
  float r = aSeed.x;
  float p = clamp((uProgress - r * 0.30) / 0.70, 0.0, 1.0);
  p = p * p * (3.0 - 2.0 * p);

  vec3 pos = mix(position, aScatter, p);
  float arc = sin(3.14159265 * p);
  vec3 n = vec3(
    noise3(position * 0.9 + aSeed.yzw * 9.0 + uTime * 0.06),
    noise3(position * 0.9 + aSeed.zwy * 9.0 + 13.1 + uTime * 0.06),
    noise3(position * 0.9 + aSeed.wyz * 9.0 + 27.3 + uTime * 0.06)
  ) - 0.5;
  pos += n * arc * (0.28 + r * 0.45);

  // 与树同步的静止墨流，挂饰贴枝轻晃
  float calm = 1.0 - p;
  float hNorm = clamp(position.y / 3.2, 0.0, 1.0);
  float flow = uTime * 0.34;
  float phase = position.y * 1.55 + position.x * 0.45 + position.z * 0.35 + aSeed.x * 0.2;
  float wander = sin(flow + phase) * 0.58 + sin(flow * 0.63 + phase * 1.9 + 1.7) * 0.28;
  float amp = (0.034 + hNorm * hNorm * 0.082) * calm;
  pos.x += wander * amp;
  pos.z += cos(flow * 0.82 + phase * 1.27) * amp * 0.88;
  pos.y += sin(flow * 0.71 + phase * 0.86) * amp * 0.46;
  pos.y += sin(flow * 0.5 - hNorm * 1.25) * 0.03 * calm * (0.45 + hNorm);

  float twist = sin(flow * 0.31) * 0.026 * calm;
  float twistC = cos(twist);
  float twistS = sin(twist);
  pos.xz = mat2(twistC, -twistS, twistS, twistC) * pos.xz;

  // 点击轻晃动画
  if (aWobble > 0.001) {
    pos.x += sin(aWobble * 22.0) * 0.06 * aWobble * calm;
    pos.y += abs(sin(aWobble * 14.0)) * 0.04 * aWobble * calm;
  }

  // 一指龙卷风同步
  float swirl = uSwirl * (1.0 - p);
  if (swirl > 0.001) {
    float hh = clamp(position.y / 3.2, 0.0, 1.0);
    float ang = swirl * (uTime * (1.6 + hh * 3.6) + hh * 7.0 + aSeed.y * 6.2831);
    float sc = cos(ang);
    float ss = sin(ang);
    pos.xz = mat2(sc, -ss, ss, sc) * pos.xz;
    pos.xz *= 1.0 + swirl * (0.18 - hh * 0.22);
    pos.y += swirl * sin(uTime * 1.2 + hh * 9.0 + aSeed.z * 6.2831) * 0.07;
  }

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  float dist = max(-mv.z, 0.1);
  // 今日挂饰呼吸光环尺寸略大
  float todayBoost = aState > 2.5 ? (1.22 + 0.12 * sin(uTime * 2.4)) : 1.0;
  float sizeWorld = 0.22 * todayBoost * (1.0 + aWobble * 0.18);
  gl_PointSize = clamp(sizeWorld * uProj / dist, 14.0, 88.0);

  float introVis = smoothstep(0.68, 0.99, uIntro);
  float stateAlpha = aState < 0.5 ? 0.22 : aState < 1.5 ? 0.88 : 0.96;

  vMotif = aMotif;
  vState = aState;
  vWobble = aWobble;
  vAlpha = stateAlpha * uTreeWeight * (1.0 - p * 0.88) * introVis;
  vSeed = r;
}
`

const ADVENT_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uNight;
uniform vec3 uInk;
uniform vec3 uGold;
uniform vec3 uGlow;
uniform vec3 uRed;
uniform vec3 uPaper;

varying float vMotif;
varying float vState;
varying float vWobble;
varying float vAlpha;
varying float vSeed;

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  if (vAlpha < 0.01) discard;
  vec2 uv = (gl_PointCoord - 0.5) * 2.0;
  // gl_PointCoord y 向下为正，翻转为向上为正，配合轻晃旋转
  uv.y = -uv.y;
  float wobAng = sin(vWobble * 20.0) * 0.24 * vWobble;
  float c = cos(wobAng);
  float s = sin(wobAng);
  vec2 p = mat2(c, -s, s, c) * uv;

  // 顶部细挂绳
  float stringMask = smoothstep(0.055, 0.015, abs(p.x)) * smoothstep(0.32, 0.48, p.y) * smoothstep(0.95, 0.72, p.y);

  // 6 种写意造型（0 铃铛 / 1 拐杖糖 / 2 松果 / 3 袜子 / 4 天使 / 5 驯鹿）
  float d = 1.0;
  float accent = 0.0;

  if (vMotif < 0.5) {
    // 0: 铃铛 (bell)
    float bellTop = length(p - vec2(0.0, 0.16)) - 0.26;
    float bellBody = sdBox(p - vec2(0.0, -0.04), vec2(0.26 - p.y * 0.28, 0.24));
    float clapper = length(p - vec2(0.0, -0.34)) - 0.09;
    d = min(min(bellTop, bellBody), clapper);
    accent = smoothstep(0.14, 0.0, clapper);
  } else if (vMotif < 1.5) {
    // 1: 拐杖糖 (cane)
    float stem = sdSegment(p, vec2(-0.08, -0.38), vec2(-0.08, 0.16)) - 0.11;
    float hook = abs(length(p - vec2(0.10, 0.16)) - 0.18) - 0.10;
    if (p.y < 0.16) hook = 1.0;
    d = min(stem, hook);
    float stripe = step(0.0, sin((p.x + p.y) * 22.0));
    accent = stripe * smoothstep(0.05, -0.02, d);
  } else if (vMotif < 2.5) {
    // 2: 松果 (pinecone)
    float scale1 = length((p - vec2(0.0, -0.04)) * vec2(1.25, 0.85)) - 0.34;
    float ribs = sin(p.y * 20.0 + abs(p.x) * 8.0) * 0.035;
    d = scale1 + ribs;
    accent = smoothstep(0.1, 0.4, p.y) * 0.5;
  } else if (vMotif < 3.5) {
    // 3: 袜子 (stocking)
    float leg = sdSegment(p, vec2(-0.05, 0.28), vec2(-0.05, -0.14)) - 0.14;
    float foot = sdSegment(p, vec2(-0.05, -0.18), vec2(0.22, -0.26)) - 0.13;
    d = min(leg, foot);
    accent = smoothstep(0.14, 0.24, p.y); // 袜口白边/金边
  } else if (vMotif < 4.5) {
    // 4: 天使 (angel)
    float head = length(p - vec2(0.0, 0.26)) - 0.12;
    float robe = sdBox(p - vec2(0.0, -0.12), vec2(0.22 - p.y * 0.32, 0.24));
    float wingL = sdSegment(p, vec2(-0.05, 0.06), vec2(-0.36, 0.20)) - 0.08;
    float wingR = sdSegment(p, vec2(0.05, 0.06), vec2(0.36, 0.20)) - 0.08;
    d = min(min(head, robe), min(wingL, wingR));
    accent = smoothstep(0.18, 0.38, length(p - vec2(0.0, 0.26)));
  } else {
    // 5: 驯鹿 (reindeer)
    float head = length((p - vec2(0.0, -0.08)) * vec2(1.15, 0.92)) - 0.22;
    float antlerL = min(
      sdSegment(p, vec2(-0.10, 0.10), vec2(-0.28, 0.42)) - 0.045,
      sdSegment(p, vec2(-0.19, 0.26), vec2(-0.08, 0.38)) - 0.035
    );
    float antlerR = min(
      sdSegment(p, vec2(0.10, 0.10), vec2(0.28, 0.42)) - 0.045,
      sdSegment(p, vec2(0.19, 0.26), vec2(0.08, 0.38)) - 0.035
    );
    d = min(head, min(antlerL, antlerR));
    accent = smoothstep(0.10, 0.0, length(p - vec2(0.0, -0.16))); // 小红鼻
  }

  float body = smoothstep(0.05, -0.04, d);
  float rim = smoothstep(0.08, 0.01, abs(d)) * 0.85;

  // 状态着色
  // vState: 0=锁定(极淡), 1=已解锁(朱/墨/金), 2=已收集(暖金流光), 3=今日(金色呼吸光环)
  vec3 baseCol = mix(uInk, uGold, 0.35 + accent * 0.45);
  if (vMotif > 0.5 && vMotif < 1.5) {
    // 拐杖糖：纸白与朱砂红交替
    baseCol = mix(uPaper, uRed, accent);
  } else if (vMotif > 2.5 && vMotif < 3.5) {
    // 袜子：朱砂红与纸白袜口
    baseCol = mix(uRed, uPaper, accent);
  } else if (vMotif > 3.5 && vMotif < 4.5) {
    // 天使：纸白与淡金
    baseCol = mix(uPaper, uGlow, 0.35 + accent * 0.4);
  } else if (vMotif > 4.5) {
    // 驯鹿：暖褐金与朱红鼻
    baseCol = mix(mix(uInk, uGold, 0.55), uRed, accent);
  }

  vec3 col = mix(baseCol, uInk, rim * 0.42);
  float alpha = max(body * 0.92, max(rim * 0.7, stringMask * 0.55));

  if (vState < 0.5) {
    // 未解锁：极淡隐约轮廓
    col = mix(uInk, uPaper, 0.35 * (1.0 - uNight));
    alpha = max(rim * 0.55, body * 0.24);
  } else if (vState > 1.5 && vState < 2.5) {
    // 已收集：暖金流光点缀
    float shimmer = 0.5 + 0.5 * sin(uTime * 2.2 + vSeed * 12.0);
    col = mix(col, uGlow, 0.28 + shimmer * 0.22);
    float aura = exp(-dot(p, p) * 3.8) * 0.38;
    alpha = max(alpha, aura);
  } else if (vState > 2.5) {
    // 今日挂饰：柔和金色呼吸光环
    float pulse = 0.65 + 0.35 * sin(uTime * 2.6);
    float ringDist = abs(length(p) - 0.62);
    float ring = smoothstep(0.12, 0.0, ringDist) * pulse;
    float halo = exp(-dot(p, p) * 2.6) * 0.42 * pulse;
    col = mix(col, uGlow, max(ring, halo * 0.7));
    alpha = max(alpha, max(ring * 0.85, halo));
  }

  float finalAlpha = alpha * vAlpha;
  if (finalAlpha < 0.008) discard;
  gl_FragColor = vec4(col, clamp(finalAlpha, 0.0, 1.0));
}
`

export function buildAdventOrnaments(height: number, radius: number): AdventOrnamentsController {
  const count = 24
  const BASE_Y = 0.1
  const GOLDEN_ANGLE = 2.399963229728653

  const positions = new Float32Array(count * 3)
  const scatter = new Float32Array(count * 3)
  const seeds = new Float32Array(count * 4)
  const motifs = new Float32Array(count)
  const states = new Float32Array(count)
  const wobbles = new Float32Array(count)

  const worldPositions: THREE.Vector3[] = []
  const motifNames: AdventMotif[] = []

  const radiusAt = (t: number) => radius * Math.pow(Math.max(0, 1 - t), 0.86)

  for (let i = 0; i < count; i++) {
    const u = i / (count - 1)
    const t = 0.12 + u * 0.76
    const angle = i * GOLDEN_ANGLE + 0.45
    const r = radiusAt(t) * 1.03
    const x = Math.cos(angle) * r
    const y = BASE_Y + t * (height - BASE_Y)
    const z = Math.sin(angle) * r

    const i3 = i * 3
    positions[i3] = x
    positions[i3 + 1] = y
    positions[i3 + 2] = z
    worldPositions.push(new THREE.Vector3(x, y, z))

    // 散墨目标：随枝梢一起向外向上飘散
    scatter[i3] = x * 2.4 + Math.cos(angle + 0.6) * 1.5
    scatter[i3 + 1] = y + 0.85 + (i % 4) * 0.35
    scatter[i3 + 2] = z * 2.4 + Math.sin(angle + 0.6) * 1.5

    const s4 = i * 4
    seeds[s4] = (i + 0.37) / count
    seeds[s4 + 1] = ((i * 7) % 23) / 23
    seeds[s4 + 2] = ((i * 11) % 29) / 29
    seeds[s4 + 3] = ((i * 13) % 31) / 31

    const motifIdx = i % ADVENT_MOTIFS.length
    motifs[i] = motifIdx
    motifNames.push(ADVENT_MOTIFS[motifIdx])
    states[i] = 1
    wobbles[i] = 0
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  geometry.setAttribute('aMotif', new THREE.BufferAttribute(motifs, 1))
  const stateAttr = new THREE.BufferAttribute(states, 1)
  const wobbleAttr = new THREE.BufferAttribute(wobbles, 1)
  geometry.setAttribute('aState', stateAttr)
  geometry.setAttribute('aWobble', wobbleAttr)
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height * 0.55, 0), 9)

  const uniforms = {
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uProj: { value: 900 },
    uSwirl: { value: 0 },
    uIntro: { value: 1 },
    uTreeWeight: { value: 1 },
    uNight: { value: 0 },
    uInk: { value: new THREE.Color('#1d1914') },
    uGold: { value: new THREE.Color('#b69142') },
    uGlow: { value: new THREE.Color('#f2d694') },
    uRed: { value: new THREE.Color('#a33b2e') },
    uPaper: { value: new THREE.Color('#f4efe4') },
  }

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ADVENT_VERTEX,
    fragmentShader: ADVENT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  })

  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 5
  points.name = 'advent-ornaments'

  const group = new THREE.Group()
  group.name = 'advent-ornaments-group'
  group.add(points)

  let lastUnlockedCount = 1
  const dayInk = new THREE.Color('#1d1914')
  const nightInk = new THREE.Color('#d2dceb')
  const dayGold = new THREE.Color('#b69142')
  const nightGold = new THREE.Color('#f0d494')
  const dayGlow = new THREE.Color('#f2d694')
  const nightGlow = new THREE.Color('#fff0c4')
  const dayRed = new THREE.Color('#a33b2e')
  const nightRed = new THREE.Color('#d15b4c')
  const dayPaper = new THREE.Color('#f4efe4')
  const nightPaper = new THREE.Color('#eef2f7')

  const wobble = (day: number) => {
    const idx = day - 1
    if (idx < 0 || idx >= count) return
    wobbles[idx] = 1
    wobbleAttr.needsUpdate = true
  }

  const update = (
    dt: number,
    morph: number,
    treeWeight: number,
    unlockedCount: number,
    todayDay: number | null,
    collectedDays: readonly number[],
    nightWeight: number,
    time = 0,
    intro = 1,
    tornado = 0,
  ) => {
    lastUnlockedCount = unlockedCount
    uniforms.uProgress.value = morph
    uniforms.uTreeWeight.value = treeWeight
    uniforms.uNight.value = THREE.MathUtils.clamp(nightWeight, 0, 1)
    uniforms.uTime.value = time || uniforms.uTime.value + Math.min(dt, 0.05)
    uniforms.uIntro.value = intro
    uniforms.uSwirl.value = tornado

    const t = uniforms.uNight.value
    uniforms.uInk.value.copy(dayInk).lerp(nightInk, t)
    uniforms.uGold.value.copy(dayGold).lerp(nightGold, t)
    uniforms.uGlow.value.copy(dayGlow).lerp(nightGlow, t)
    uniforms.uRed.value.copy(dayRed).lerp(nightRed, t)
    uniforms.uPaper.value.copy(dayPaper).lerp(nightPaper, t)

    const collectedSet = new Set(collectedDays)
    let stateChanged = false
    for (let i = 0; i < count; i++) {
      const day = i + 1
      let nextState = 0
      if (day <= unlockedCount) {
        if (todayDay !== null && day === todayDay) nextState = 3
        else if (collectedSet.has(day)) nextState = 2
        else nextState = 1
      }
      if (states[i] !== nextState) {
        states[i] = nextState
        stateChanged = true
      }
    }
    if (stateChanged) stateAttr.needsUpdate = true

    let wobbleChanged = false
    const decay = Math.min(1, Math.max(0, dt)) * 1.35
    for (let i = 0; i < count; i++) {
      if (wobbles[i] > 0) {
        wobbles[i] = Math.max(0, wobbles[i] - decay)
        wobbleChanged = true
      }
    }
    if (wobbleChanged) wobbleAttr.needsUpdate = true
  }

  const getPickTargets = (): AdventPickTarget[] => {
    return worldPositions.map((worldPos, i) => ({
      day: i + 1,
      motif: motifNames[i],
      worldPos,
      unlocked: i + 1 <= lastUnlockedCount,
    }))
  }

  return {
    points,
    group,
    setProjectionScale: (proj: number) => {
      uniforms.uProj.value = proj
    },
    update,
    getPickTargets,
    wobble,
    dispose: () => {
      geometry.dispose()
      material.dispose()
    },
  }
}
