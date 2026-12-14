import * as THREE from 'three'

export type GiftActionKind = 'tornado' | 'ginger' | 'snow' | 'eve'

export interface InkGiftBox {
  readonly kind: GiftActionKind
  readonly label: string
  readonly group: THREE.Group
  readonly lidPivot: THREE.Group
  open: boolean
  openProgress: number
  readonly basePosition: THREE.Vector3
  readonly hitCenter: THREE.Vector3
  readonly hitRadius: number
}

export interface InkGiftCollection {
  readonly group: THREE.Group
  readonly boxes: InkGiftBox[]
  setOpen: (kind: GiftActionKind, open: boolean) => void
  setAllClosed: () => void
  setThemeWeight: (night: number) => void
  setVisibility: (visibility: number) => void
  setEveVisible: (visible: boolean) => void
  isEveVisible: () => boolean
  triggerBurst: (kind: GiftActionKind) => void
  update: (dt: number) => void
  dispose: () => void
}

interface GiftSpec {
  kind: GiftActionKind
  label: string
  x: number
  z: number
  width: number
  height: number
  depth: number
  rotation: number
  dayPaper: string
  dayInk: string
  nightPaper: string
  nightInk: string
  dayRibbon: number
  nightRibbon: number
  seal: boolean
  snowCap: boolean
  seed: number
}

const GIFT_SPECS: GiftSpec[] = [
  {
    kind: 'tornado',
    label: '龙卷风',
    x: -1.04,
    z: 0.92,
    width: 0.42,
    height: 0.28,
    depth: 0.38,
    rotation: 0.26,
    dayPaper: '#ede4d1',
    dayInk: '#2f2922',
    nightPaper: '#1c283d',
    nightInk: '#7089ad',
    dayRibbon: 0xa33b2e, // 朱砂红带
    nightRibbon: 0xd15b4c,
    seal: false,
    snowCap: true,
    seed: 101,
  },
  {
    kind: 'ginger',
    label: '姜饼人',
    x: 0.12,
    z: 1.18,
    width: 0.36,
    height: 0.24,
    depth: 0.34,
    rotation: -0.14,
    dayPaper: '#f2e8d4',
    dayInk: '#463829',
    nightPaper: '#202b40',
    nightInk: '#9ab0cf',
    dayRibbon: 0xa8873f, // 淡金带
    nightRibbon: 0xe6c98f,
    seal: true, // 朱印贴
    snowCap: true,
    seed: 202,
  },
  {
    kind: 'snow',
    label: '雪花雨',
    x: 1.1,
    z: 0.86,
    width: 0.4,
    height: 0.26,
    depth: 0.36,
    rotation: -0.34,
    dayPaper: '#e7e2d5',
    dayInk: '#36443a',
    nightPaper: '#192536',
    nightInk: '#8ea89a',
    dayRibbon: 0x4c6152, // 松烟青墨带
    nightRibbon: 0x799c85,
    seal: false,
    snowCap: true,
    seed: 303,
  },
  {
    kind: 'eve',
    label: '平安夜礼',
    x: -0.46,
    z: 1.32,
    width: 0.32,
    height: 0.22,
    depth: 0.3,
    rotation: 0.12,
    dayPaper: '#f5ebd6',
    dayInk: '#7d6334',
    nightPaper: '#232d45',
    nightInk: '#e6c98f',
    dayRibbon: 0xc29843, // 金墨双色
    nightRibbon: 0xffdf9a,
    seal: true,
    snowCap: true,
    seed: 404,
  },
]

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * 程序化生成盒面水墨肌理贴图（纸面底色 + 浓淡墨晕 + 飞白干笔擦痕）。
 * 在无 DOM 的 Node 逻辑测试环境自动降级为 DataTexture。
 */
function createInkWashBoxTexture(paperHex: string, inkHex: string, seed: number): THREE.Texture {
  const size = 256
  const rand = mulberry32(seed)

  if (typeof document === 'undefined') {
    const cPaper = new THREE.Color(paperHex)
    const cInk = new THREE.Color(inkHex)
    const data = new Uint8Array(size * size * 4)
    for (let i = 0; i < size * size; i++) {
      const k = 0.15 + rand() * 0.25
      const r = THREE.MathUtils.lerp(cPaper.r, cInk.r, k)
      const g = THREE.MathUtils.lerp(cPaper.g, cInk.g, k)
      const b = THREE.MathUtils.lerp(cPaper.b, cInk.b, k)
      data[i * 4] = Math.round(r * 255)
      data[i * 4 + 1] = Math.round(g * 255)
      data[i * 4 + 2] = Math.round(b * 255)
      data[i * 4 + 3] = 255
    }
    const tex = new THREE.DataTexture(data, size, size)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  const cInk = new THREE.Color(inkHex)
  const inkRgb = `${Math.round(cInk.r * 255)}, ${Math.round(cInk.g * 255)}, ${Math.round(cInk.b * 255)}`

  ctx.fillStyle = paperHex
  ctx.fillRect(0, 0, size, size)

  // 浓淡墨晕
  for (let i = 0; i < 16; i++) {
    const x = rand() * size
    const y = rand() * size
    const r = 24 + rand() * 90
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, `rgba(${inkRgb}, ${(0.12 + rand() * 0.22).toFixed(3)})`)
    grad.addColorStop(0.65, `rgba(${inkRgb}, ${(0.05 + rand() * 0.1).toFixed(3)})`)
    grad.addColorStop(1, `rgba(${inkRgb}, 0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 干笔飞白擦痕（水平与斜向扫笔）
  for (let i = 0; i < 28; i++) {
    const x0 = rand() * size * 0.7
    const y0 = rand() * size
    const len = 36 + rand() * 140
    const ang = (rand() - 0.5) * 0.38
    ctx.strokeStyle = `rgba(${inkRgb}, ${(0.08 + rand() * 0.22).toFixed(3)})`
    ctx.lineWidth = 0.8 + rand() * 2.6
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len)
    ctx.stroke()

    // 飞白留隙（亮纸划痕）
    if (rand() > 0.45) {
      ctx.strokeStyle = paperHex
      ctx.globalAlpha = 0.38
      ctx.lineWidth = 0.7 + rand() * 1.1
      ctx.beginPath()
      ctx.moveTo(x0 + 4, y0 + 1.5)
      ctx.lineTo(x0 + Math.cos(ang) * len * 0.85, y0 + Math.sin(ang) * len * 0.85 + 1.5)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }

  // 纸边积墨框感
  const border = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.22,
    size * 0.5,
    size * 0.5,
    size * 0.72,
  )
  border.addColorStop(0, `rgba(${inkRgb}, 0)`)
  border.addColorStop(1, `rgba(${inkRgb}, 0.16)`)
  ctx.fillStyle = border
  ctx.fillRect(0, 0, size, size)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

const BOX_VERTEX = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vNormal = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const BOX_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uDayMap;
uniform sampler2D uNightMap;
uniform float uNight;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
  vec4 dayCol = texture2D(uDayMap, vUv);
  vec4 nightCol = texture2D(uNightMap, vUv);
  vec3 col = mix(dayCol.rgb, nightCol.rgb, clamp(uNight, 0.0, 1.0));
  // 侧面与顶面微微区分受光浓淡，保留水墨立体感
  float shade = 0.90 + 0.10 * max(0.0, vNormal.y) + 0.04 * abs(vNormal.z);
  gl_FragColor = vec4(col * shade, uOpacity);
}
`

function createInkBoxMaterial(dayTex: THREE.Texture, nightTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDayMap: { value: dayTex },
      uNightMap: { value: nightTex },
      uNight: { value: 0 },
      uOpacity: { value: 0.94 },
    },
    vertexShader: BOX_VERTEX,
    fragmentShader: BOX_FRAGMENT,
    transparent: true,
  })
}

/**
 * 构建带有机微抖动的双层粗细墨线边缘。
 */
function buildDoubleInkEdges(
  boxGeometry: THREE.BoxGeometry,
  seed: number,
  edgeMaterials: THREE.LineBasicMaterial[],
): THREE.Group {
  const edgeGroup = new THREE.Group()
  const baseEdges = new THREE.EdgesGeometry(boxGeometry)

  const innerMat = new THREE.LineBasicMaterial({
    color: 0x1a1611,
    transparent: true,
    opacity: 0.78,
  })
  const innerLine = new THREE.LineSegments(baseEdges, innerMat)
  edgeGroup.add(innerLine)
  edgeMaterials.push(innerMat)

  // 外扩微抖动副墨线：营造毛笔双勾粗细变化
  const outerGeo = baseEdges.clone()
  const pos = outerGeo.getAttribute('position') as THREE.BufferAttribute
  const rand = mulberry32(seed + 77)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 1.024 + (rand() - 0.5) * 0.005
    const y = pos.getY(i) * 1.024 + (rand() - 0.5) * 0.005
    const z = pos.getZ(i) * 1.024 + (rand() - 0.5) * 0.005
    pos.setXYZ(i, x, y, z)
  }
  pos.needsUpdate = true

  const outerMat = new THREE.LineBasicMaterial({
    color: 0x2c261f,
    transparent: true,
    opacity: 0.36,
  })
  const outerLine = new THREE.LineSegments(outerGeo, outerMat)
  edgeGroup.add(outerLine)
  edgeMaterials.push(outerMat)

  return edgeGroup
}

/**
 * 顶部一笔写意蝴蝶结（TubeGeometry 曲线丝带 + 结心）。
 */
function buildCalligraphicBow(
  width: number,
  depth: number,
  ribbonMat: THREE.MeshBasicMaterial,
): THREE.Group {
  const bow = new THREE.Group()
  const span = Math.min(width, depth) * 0.34
  const lift = span * 0.72

  const makeLoop = (dir: -1 | 1) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(dir * span * 0.55, lift, span * 0.24),
      new THREE.Vector3(dir * span * 1.05, lift * 0.45, 0),
      new THREE.Vector3(dir * span * 0.52, lift * 0.14, -span * 0.22),
      new THREE.Vector3(0, 0, 0),
    ])
    const geo = new THREE.TubeGeometry(curve, 18, span * 0.11, 6, false)
    return new THREE.Mesh(geo, ribbonMat)
  }

  bow.add(makeLoop(-1), makeLoop(1))

  // 飘带两尾
  for (const dir of [-1, 1] as const) {
    const tail = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(dir * span * 0.32, 0.012, span * 0.42),
      new THREE.Vector3(dir * span * 0.58, -0.006, span * 0.78),
    ])
    const tailGeo = new THREE.TubeGeometry(tail, 10, span * 0.07, 5, false)
    bow.add(new THREE.Mesh(tailGeo, ribbonMat))
  }

  const knot = new THREE.Mesh(
    new THREE.SphereGeometry(span * 0.16, 10, 8),
    ribbonMat,
  )
  knot.scale.set(1.1, 0.78, 1.0)
  bow.add(knot)
  return bow
}

interface BurstState {
  points: THREE.Points
  velocities: Float32Array
  basePositions: Float32Array
  age: number
  duration: number
  active: boolean
  material: THREE.PointsMaterial
}

function createBurstParticles(ribbonColor: number, seed: number): BurstState {
  const count = 28
  const positions = new Float32Array(count * 3)
  const basePositions = new Float32Array(count * 3)
  const velocities = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const rand = mulberry32(seed + 999)

  const goldCol = new THREE.Color(0xe6c98f)
  const inkCol = new THREE.Color(0x28231d)
  const accentCol = new THREE.Color(ribbonColor)

  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.35
    const speed = 0.45 + rand() * 0.95
    const up = 0.9 + rand() * 1.15
    velocities[i * 3] = Math.cos(ang) * speed
    velocities[i * 3 + 1] = up
    velocities[i * 3 + 2] = Math.sin(ang) * speed

    const roll = rand()
    const col = roll < 0.52 ? goldCol : roll < 0.8 ? accentCol : inkCol
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const material = new THREE.PointsMaterial({
    size: 0.055,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })

  const points = new THREE.Points(geometry, material)
  points.visible = false
  points.frustumCulled = false
  points.renderOrder = 7

  return {
    points,
    velocities,
    basePositions,
    age: 0,
    duration: 0.9,
    active: false,
    material,
  }
}

export function buildInkGiftBoxes(): InkGiftCollection {
  const group = new THREE.Group()
  group.name = 'ink-gift-boxes'

  const boxes: InkGiftBox[] = []
  const boxMaterials: THREE.ShaderMaterial[] = []
  const edgeMaterials: Array<{ mat: THREE.LineBasicMaterial; isOuter: boolean }> = []
  const ribbonEntries: Array<{ mat: THREE.MeshBasicMaterial; day: THREE.Color; night: THREE.Color }> = []
  const sealMaterials: THREE.MeshBasicMaterial[] = []
  const snowCapMaterials: THREE.MeshBasicMaterial[] = []
  const textures: THREE.Texture[] = []
  const bursts = new Map<GiftActionKind, BurstState>()

  let eveVisible = false
  let currentVisibility = 1

  for (const spec of GIFT_SPECS) {
    const giftGroup = new THREE.Group()
    giftGroup.name = `ink-gift-${spec.kind}`
    const basePosition = new THREE.Vector3(spec.x, 0.004, spec.z)
    giftGroup.position.copy(basePosition)
    giftGroup.rotation.y = spec.rotation

    if (spec.kind === 'eve') {
      giftGroup.visible = false
    }

    const dayTex = createInkWashBoxTexture(spec.dayPaper, spec.dayInk, spec.seed)
    const nightTex = createInkWashBoxTexture(spec.nightPaper, spec.nightInk, spec.seed + 11)
    textures.push(dayTex, nightTex)

    const bodyMat = createInkBoxMaterial(dayTex, nightTex)
    const lidMat = createInkBoxMaterial(dayTex, nightTex)
    boxMaterials.push(bodyMat, lidMat)

    // 盒身中心置于 y = height / 2（底面贴地）
    const bodyHolder = new THREE.Group()
    bodyHolder.position.y = spec.height * 0.5
    giftGroup.add(bodyHolder)

    const bodyGeo = new THREE.BoxGeometry(spec.width, spec.height * 0.88, spec.depth)
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat)
    bodyMesh.position.y = -spec.height * 0.06
    bodyHolder.add(bodyMesh)

    const collectedBodyEdges: THREE.LineBasicMaterial[] = []
    const bodyEdges = buildDoubleInkEdges(bodyGeo, spec.seed, collectedBodyEdges)
    bodyEdges.position.y = -spec.height * 0.06
    bodyHolder.add(bodyEdges)
    collectedBodyEdges.forEach((mat, idx) => edgeMaterials.push({ mat, isOuter: idx % 2 === 1 }))

    // 丝带材质
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: spec.dayRibbon,
      transparent: true,
      opacity: 0.92,
    })
    ribbonEntries.push({
      mat: ribbonMat,
      day: new THREE.Color(spec.dayRibbon),
      night: new THREE.Color(spec.nightRibbon),
    })

    const ribbonA = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.13, spec.height * 0.89, spec.depth * 1.015),
      ribbonMat,
    )
    ribbonA.position.y = -spec.height * 0.06
    const ribbonB = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 1.015, spec.height * 0.89, spec.depth * 0.13),
      ribbonMat,
    )
    ribbonB.position.y = -spec.height * 0.06
    bodyHolder.add(ribbonA, ribbonB)

    if (spec.seal) {
      const sealMat = new THREE.MeshBasicMaterial({
        color: 0xa33b2e,
        transparent: true,
        opacity: 0.92,
      })
      sealMaterials.push(sealMat)
      const seal = new THREE.Mesh(
        new THREE.PlaneGeometry(spec.width * 0.2, spec.width * 0.2),
        sealMat,
      )
      seal.position.set(spec.width * 0.24, -spec.height * 0.04, spec.depth * 0.5 + 0.003)
      bodyHolder.add(seal)
    }

    // 盒盖铰链枢轴（位于后上缘，向后上方弹开 ~55°）
    const lidPivot = new THREE.Group()
    lidPivot.position.set(0, spec.height * 0.88, -spec.depth * 0.52)
    giftGroup.add(lidPivot)

    const lidOffset = new THREE.Group()
    lidOffset.position.set(0, 0, spec.depth * 0.52)
    lidPivot.add(lidOffset)

    const lidHeight = spec.height * 0.18
    const lidGeo = new THREE.BoxGeometry(spec.width * 1.05, lidHeight, spec.depth * 1.05)
    const lidMesh = new THREE.Mesh(lidGeo, lidMat)
    lidMesh.position.y = lidHeight * 0.5
    lidOffset.add(lidMesh)

    const collectedLidEdges: THREE.LineBasicMaterial[] = []
    const lidEdges = buildDoubleInkEdges(lidGeo, spec.seed + 33, collectedLidEdges)
    lidEdges.position.y = lidHeight * 0.5
    lidOffset.add(lidEdges)
    collectedLidEdges.forEach((mat, idx) => edgeMaterials.push({ mat, isOuter: idx % 2 === 1 }))

    // 盒盖丝带与写意蝴蝶结
    const lidRibbonA = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.14, lidHeight * 1.06, spec.depth * 1.06),
      ribbonMat,
    )
    lidRibbonA.position.y = lidHeight * 0.5
    const lidRibbonB = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 1.06, lidHeight * 1.06, spec.depth * 0.14),
      ribbonMat,
    )
    lidRibbonB.position.y = lidHeight * 0.5
    lidOffset.add(lidRibbonA, lidRibbonB)

    const bow = buildCalligraphicBow(spec.width, spec.depth, ribbonMat)
    bow.position.y = lidHeight + 0.004
    lidOffset.add(bow)

    if (spec.snowCap) {
      const snowMat = new THREE.MeshBasicMaterial({
        color: 0xf4eee0,
        transparent: true,
        opacity: 0.52,
      })
      snowCapMaterials.push(snowMat)
      const snowCap = new THREE.Mesh(
        new THREE.PlaneGeometry(spec.width * 0.88, spec.depth * 0.78),
        snowMat,
      )
      snowCap.rotation.x = -Math.PI / 2
      snowCap.position.y = lidHeight + 0.002
      lidOffset.add(snowCap)
    }

    // 盒口墨金脉冲粒子
    const burst = createBurstParticles(spec.dayRibbon, spec.seed)
    burst.points.position.set(0, spec.height * 0.86, 0)
    giftGroup.add(burst.points)
    bursts.set(spec.kind, burst)

    // 全部礼盒网格与线条置入 renderOrder >= 6，避免被树身粒子遮挡
    giftGroup.traverse((child) => {
      if (child.renderOrder < 6) child.renderOrder = 6
    })

    group.add(giftGroup)

    const hitRadius = Math.max(spec.width, spec.height, spec.depth) * 0.75
    boxes.push({
      kind: spec.kind,
      label: spec.label,
      group: giftGroup,
      lidPivot,
      open: false,
      openProgress: 0,
      basePosition,
      hitCenter: new THREE.Vector3(spec.x, spec.height * 0.5, spec.z),
      hitRadius,
    })
  }

  const dayEdgeInner = new THREE.Color(0x1a1611)
  const nightEdgeInner = new THREE.Color(0xd2def0)
  const dayEdgeOuter = new THREE.Color(0x2c261f)
  const nightEdgeOuter = new THREE.Color(0x9fb6d6)
  const daySnowCap = new THREE.Color(0xf4eee0)
  const nightSnowCap = new THREE.Color(0xdfe8f5)
  const daySeal = new THREE.Color(0xa33b2e)
  const nightSeal = new THREE.Color(0xd15b4c)

  const triggerBurst = (kind: GiftActionKind) => {
    const burst = bursts.get(kind)
    if (!burst) return
    burst.age = 0
    burst.active = true
    burst.points.visible = true
    const pos = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute
    pos.array.fill(0)
    pos.needsUpdate = true
  }

  const setOpen = (kind: GiftActionKind, open: boolean) => {
    for (const box of boxes) {
      if (box.kind !== kind) continue
      if (open && !box.open) {
        triggerBurst(kind)
      }
      box.open = open
    }
  }

  const setAllClosed = () => {
    for (const box of boxes) {
      box.open = false
    }
  }

  const setThemeWeight = (night: number) => {
    const t = THREE.MathUtils.clamp(night, 0, 1)
    for (const mat of boxMaterials) {
      mat.uniforms.uNight.value = t
    }
    for (const { mat, isOuter } of edgeMaterials) {
      if (isOuter) mat.color.copy(dayEdgeOuter).lerp(nightEdgeOuter, t)
      else mat.color.copy(dayEdgeInner).lerp(nightEdgeInner, t)
    }
    for (const entry of ribbonEntries) {
      entry.mat.color.copy(entry.day).lerp(entry.night, t)
    }
    for (const mat of sealMaterials) {
      mat.color.copy(daySeal).lerp(nightSeal, t)
    }
    for (const mat of snowCapMaterials) {
      mat.color.copy(daySnowCap).lerp(nightSnowCap, t)
    }
  }

  const setVisibility = (visibility: number) => {
    currentVisibility = THREE.MathUtils.clamp(visibility, 0, 1)
    group.visible = currentVisibility > 0.002
    for (const box of boxes) {
      const visible = box.kind === 'eve' ? eveVisible && currentVisibility > 0.002 : currentVisibility > 0.002
      box.group.visible = visible
      box.group.scale.setScalar(currentVisibility)
      box.group.position.y = box.basePosition.y - (1 - currentVisibility) * 0.16
    }
  }

  const setEveVisible = (visible: boolean) => {
    eveVisible = visible
    const eveBox = boxes.find((b) => b.kind === 'eve')
    if (eveBox) {
      eveBox.group.visible = eveVisible && currentVisibility > 0.002
    }
  }

  const update = (dt: number) => {
    const step = Math.min(dt, 0.05)
    // 盒盖约 0.45s 弹开至 ~55°（0.96 rad）
    const speed = 1 / 0.45
    for (const box of boxes) {
      const target = box.open ? 1 : 0
      if (Math.abs(target - box.openProgress) > 0.001) {
        const dir = target > box.openProgress ? 1 : -1
        box.openProgress = THREE.MathUtils.clamp(box.openProgress + dir * step * speed, 0, 1)
      } else {
        box.openProgress = target
      }
      const eased = 1 - Math.pow(1 - box.openProgress, 3)
      box.lidPivot.rotation.x = -eased * 0.96

      const burst = bursts.get(box.kind)
      if (burst && burst.active) {
        burst.age += step
        const k = burst.age / burst.duration
        if (k >= 1) {
          burst.active = false
          burst.points.visible = false
        } else {
          const pos = burst.points.geometry.getAttribute('position') as THREE.BufferAttribute
          const arr = pos.array as Float32Array
          const count = pos.count
          for (let i = 0; i < count; i++) {
            const i3 = i * 3
            const drag = 1 - k * 0.45
            arr[i3] = burst.velocities[i3] * burst.age * drag
            arr[i3 + 1] = burst.velocities[i3 + 1] * burst.age - 0.65 * burst.age * burst.age
            arr[i3 + 2] = burst.velocities[i3 + 2] * burst.age * drag
          }
          pos.needsUpdate = true
          burst.material.opacity = (1 - k) * (1 - k) * 0.95
        }
      }
    }
  }

  const dispose = () => {
    group.traverse((child) => {
      const obj = child as THREE.Mesh & { material?: THREE.Material | THREE.Material[] }
      obj.geometry?.dispose()
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose())
      else obj.material?.dispose()
    })
    for (const tex of textures) tex.dispose()
  }

  return {
    group,
    boxes,
    setOpen,
    setAllClosed,
    setThemeWeight,
    setVisibility,
    setEveVisible,
    isEveVisible: () => eveVisible,
    triggerBurst,
    update,
    dispose,
  }
}
