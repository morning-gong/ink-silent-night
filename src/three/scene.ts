import * as THREE from 'three'
import type { Form } from '../core/types'
import type { Landmark } from '../gesture/classify'
import { attachLandscapeTargets, preloadLandscapeTargets } from './inkLandscape'
import { CameraRig } from './cameraRig'
import { PARTICLE_BUDGET, pickInitialQuality, type Quality } from './quality'
import {
  DECOR_FRAGMENT,
  DECOR_VERTEX,
  GOLD_FRAGMENT,
  GOLD_VERTEX,
  GROUND_FRAGMENT,
  GROUND_VERTEX,
  INK_FRAGMENT,
  INK_VERTEX,
  MIST_FRAGMENT,
  MIST_VERTEX,
  MOON_NDC,
  MOUNTAIN_FRAGMENT,
  MOUNTAIN_VERTEX,
  SNOW_FRAGMENT,
  SNOW_VERTEX,
} from './glsl'
import { buildGold, buildInkTree } from './tree'
import { buildLanternTree, type LanternTreeController } from './lanternTree'
import { buildStarMoon, type StarMoonController } from './starMoon'
import { buildDecor } from './decor'
import { buildInkGiftBoxes, type GiftActionKind, type InkGiftCollection } from './giftBox'
import { buildAdventOrnaments, type AdventOrnamentsController } from './advent'
import { lerpNightTheme } from './nightTheme'
import { createPaperBackdrop, type PaperBackdrop } from './paper'
import { pickSceneTarget, type PickResult } from './picking'
import type { InkHandHud } from './inkHand'

export type { Quality } from './quality'
export type { Form } from '../core/types'
export type { GiftActionKind } from './giftBox'
export type { PickResult } from './picking'

export interface SceneStatus {
  fps: number
  morph: number
  morphTarget: 0 | 1
  pending: boolean
  quality: Quality
  form: Form
  tornado: boolean
}

const FORM_VALUE: Record<Form, number> = { tree: 0, ginger: 1, snow: 2 }

const TREE_HEIGHT = 3.2
const TREE_RADIUS = 1.22
const STAR_POS = new THREE.Vector3(0, TREE_HEIGHT + 0.2, 0)
const INTRO_DURATION_S = 2.0

interface FireworksState {
  points: THREE.Points
  velocities: Float32Array
  seeds: Float32Array
  age: number
  duration: number
  active: boolean
  material: THREE.PointsMaterial
}

function createEveFireworks(): FireworksState {
  const count = 160
  const positions = new Float32Array(count * 3)
  const velocities = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const seeds = new Float32Array(count)

  const gold = new THREE.Color('#ffdf9a')
  const cinnabar = new THREE.Color('#d15b4c')
  const silver = new THREE.Color('#eef4ff')

  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(2 * Math.random() - 1)
    const speed = 1.4 + Math.random() * 2.8
    velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed
    velocities[i * 3 + 1] = Math.abs(Math.cos(phi)) * speed * 1.15 + 0.85
    velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed
    seeds[i] = Math.random()

    const roll = Math.random()
    const col = roll < 0.58 ? gold : roll < 0.85 ? silver : cinnabar
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const material = new THREE.PointsMaterial({
    size: 0.085,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })

  const points = new THREE.Points(geometry, material)
  points.visible = false
  points.frustumCulled = false
  points.renderOrder = 8
  points.position.set(-0.46, 0.3, 1.32)

  return {
    points,
    velocities,
    seeds,
    age: 0,
    duration: 2.4,
    active: false,
    material,
  }
}

export class InkScene {
  readonly renderer: THREE.WebGLRenderer

  private readonly host: HTMLElement
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly clock = new THREE.Clock()
  private readonly lookAt = new THREE.Vector3(0, 1.12, 0)
  private readonly cameraRig = new CameraRig()

  private tree: THREE.Points | null = null
  private lanternTree: LanternTreeController | null = null
  private starMoon: StarMoonController | null = null
  private gold: THREE.Points | null = null
  private decor: THREE.Points | null = null
  private snow: THREE.Points | null = null
  private giftCollection: InkGiftCollection | null = null
  private advent: AdventOrnamentsController | null = null
  private fireworks: FireworksState | null = null
  private ground: THREE.Mesh | null = null
  private mountains: THREE.Mesh | null = null
  private mist: THREE.Mesh | null = null
  private paperBackdrop: PaperBackdrop | null = null

  private inkHand: InkHandHud | null = null
  private inkHandLoading = false
  private latestLandmarks: Landmark[] | null = null
  private latestHoldProgress = 0

  private readonly environmentOpacity = { value: 1 }
  private landscapeTime = 0
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  private inkUniforms: Record<string, THREE.IUniform> = {}
  private goldUniforms: Record<string, THREE.IUniform> = {}
  private decorUniforms: Record<string, THREE.IUniform> = {}

  private time = 0
  private intro = 0
  private introDone = false
  private introNotified = false

  private nightWeight = 0
  private nightTarget: 0 | 1 = 0

  private adventUnlockedCount = 1
  private adventTodayDay: number | null = 1
  private adventCollectedDays: number[] = []
  private eveCloseTimer = 0

  private morph = 0
  private morphTarget: 0 | 1 = 0
  private morphFrom = 0
  private morphStartedAt = 0
  private morphDuration = 1.6
  private form: Form = 'tree'
  private formFrom: Form = 'tree'
  private formTo: Form = 'tree'
  private formMix = 1
  private formStartedAt = 0
  private formDuration = 1.4
  private pendingForm: Form | null = null
  private tornado = 0
  private tornadoTarget = 0
  private snowFall = 0
  private quality: Quality = 'high'
  private autoQuality = true
  private pixelRatio = 1

  private rafId = 0
  private disposed = false
  private resizeObserver: ResizeObserver | null = null

  private fps = 60
  private fpsFrames = 0
  private fpsTime = 0
  private lowFpsSeconds = 0
  private lastStatusAt = 0

  private readonly pointers = new Map<number, { x: number; y: number }>()
  private lastPointer: { x: number; y: number } | null = null
  private pinchDistance = 0
  private dragging = false

  // 严格点击拾取状态：仅单指轻触/点击（<= 6px、<= 350ms、未取消、未曾多指）才触发 pick
  private gestureDownAt = 0
  private gestureStart = { x: 0, y: 0 }
  private gestureMaxDist = 0
  private gestureMaxPointers = 0
  private gestureCanceled = false

  onStatus: ((status: SceneStatus) => void) | null = null
  /** 渲染上下文不可恢复时的回调，用于切换到静态水墨卷轴 */
  onFatal: ((message: string) => void) | null = null
  /** 开场「初雪成树」完成或跳过时触发 */
  onIntroDone: (() => void) | null = null
  /** 三维射线拾取命中（树顶星/明月、水墨礼盒、降临历挂饰）时触发 */
  onPick: ((result: PickResult) => void) | null = null

  constructor(host: HTMLElement) {
    this.host = host

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`当前浏览器无法创建 WebGL 上下文。${detail}`, { cause: error })
    }

    this.renderer = renderer
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
    this.renderer.setPixelRatio(this.pixelRatio)
    this.renderer.setSize(
      host.clientWidth || window.innerWidth,
      host.clientHeight || window.innerHeight,
      false,
    )
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.setClearColor(0xf4efe4, 1)
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.renderer.domElement.setAttribute('aria-hidden', 'true')
    host.appendChild(this.renderer.domElement)

    this.quality = pickInitialQuality()
    if (this.quality === 'low') {
      this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25)
      this.renderer.setPixelRatio(this.pixelRatio)
    }

    const aspect = this.aspect()
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.1, 200)
    this.cameraRig.setAspect(aspect)

    if (this.reducedMotion.matches) {
      this.intro = 1
      this.introDone = true
    }

    this.buildEnvironment()
    this.buildTree()
    this.applyThemeUniforms()
    this.bindInput()
    this.bindResize()
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost)
    this.cameraRig.update(1, this.camera, this.lookAt)

    // 异步预取西湖散墨点云，就绪后自动回填，避免 base64 内联撑大主包
    void preloadLandscapeTargets().then((samples) => {
      if (this.disposed || !samples || !this.tree) return
      attachLandscapeTargets(this.tree.geometry)
    })
  }

  /* ---------------------------------------------------------------- 构建 */

  private buildEnvironment(): void {
    this.paperBackdrop = createPaperBackdrop(1024)
    this.scene.add(this.paperBackdrop.mesh)

    const mountainGeometry = new THREE.PlaneGeometry(90, 36)
    const mountainMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uEnvironment: this.environmentOpacity,
        uInkSoft: { value: new THREE.Color('#6c665a') },
        uPaper: { value: new THREE.Color('#f4efe4') },
      },
      vertexShader: MOUNTAIN_VERTEX,
      fragmentShader: MOUNTAIN_FRAGMENT,
      transparent: true,
      depthWrite: false,
    })
    const mountains = new THREE.Mesh(mountainGeometry, mountainMaterial)
    mountains.position.set(0, 11, -22)
    mountains.renderOrder = -3
    this.scene.add(mountains)
    this.mountains = mountains

    const groundGeometry = new THREE.PlaneGeometry(70, 70)
    const groundMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uEnvironment: this.environmentOpacity,
        uInk: { value: new THREE.Color('#26231e') },
        uWarm: { value: new THREE.Color('#7a6a52') },
      },
      vertexShader: GROUND_VERTEX,
      fragmentShader: GROUND_FRAGMENT,
      transparent: true,
      depthWrite: false,
    })
    const ground = new THREE.Mesh(groundGeometry, groundMaterial)
    ground.rotation.x = -Math.PI / 2
    ground.position.y = 0.002
    ground.renderOrder = -2
    this.scene.add(ground)
    this.ground = ground

    this.buildMist()

    this.giftCollection = buildInkGiftBoxes()
    this.scene.add(this.giftCollection.group)

    this.fireworks = createEveFireworks()
    this.scene.add(this.fireworks.points)

    this.buildSnow()
  }

  /** 树后的一层淡墨墨气：把树、山与纸面连成一幅湿墨画 */
  private buildMist(): void {
    const geometry = new THREE.PlaneGeometry(10.5, 7.6)
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uEnvironment: this.environmentOpacity,
        uInk: { value: new THREE.Color('#5b554a') },
        uWarm: { value: new THREE.Color('#8a7a63') },
      },
      vertexShader: MIST_VERTEX,
      fragmentShader: MIST_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    })
    const mist = new THREE.Mesh(geometry, material)
    mist.position.set(0, 2.15, -4.2)
    mist.renderOrder = -1
    this.scene.add(mist)
    this.mist = mist
  }

  private buildTree(): void {
    if (this.tree) {
      this.scene.remove(this.tree)
      this.tree.geometry.dispose()
      ;(this.tree.material as THREE.Material).dispose()
      this.tree = null
    }
    if (this.lanternTree) {
      this.scene.remove(this.lanternTree.group)
      this.lanternTree.dispose()
      this.lanternTree = null
    }
    if (this.starMoon) {
      this.scene.remove(this.starMoon.group)
      this.starMoon.dispose()
      this.starMoon = null
    }
    if (this.gold) {
      this.scene.remove(this.gold)
      this.gold.geometry.dispose()
      ;(this.gold.material as THREE.Material).dispose()
      this.gold = null
    }
    if (this.decor) {
      this.scene.remove(this.decor)
      this.decor.geometry.dispose()
      ;(this.decor.material as THREE.Material).dispose()
      this.decor = null
    }
    if (this.advent) {
      this.scene.remove(this.advent.group)
      this.advent.dispose()
      this.advent = null
    }

    const count = PARTICLE_BUDGET[this.quality]
    const { geometry } = buildInkTree({
      count,
      height: TREE_HEIGHT,
      radius: TREE_RADIUS,
    })

    attachLandscapeTargets(geometry)
    this.inkUniforms = {
      uLandscapeTime: { value: this.landscapeTime },
      uLandscapeView: { value: new THREE.Vector3(0, 0, 1) },
      uTime: { value: this.time },
      uProgress: { value: this.morph },
      uProj: { value: this.projectionScale() },
      uSize: { value: 1.1 },
      uOpacity: { value: 0.9 * Math.min(1, 13000 / count) },
      uFormFrom: { value: FORM_VALUE[this.formFrom] },
      uFormTo: { value: FORM_VALUE[this.formTo] },
      uFormMix: { value: this.formMix },
      uSwirl: { value: this.tornado },
      uSnowFall: { value: this.snowFall },
      uIntro: { value: this.intro },
      uNight: { value: this.nightWeight },
      uInk: { value: new THREE.Color('#120f0b') },
      uWarm: { value: new THREE.Color('#6b563d') },
      uRed: { value: new THREE.Color('#a33b2e') },
      uGold: { value: new THREE.Color('#a9853c') },
      uPaper: { value: new THREE.Color('#f4eddd') },
      uGinger: { value: new THREE.Color('#cf9433') },
    }

    const material = new THREE.ShaderMaterial({
      uniforms: this.inkUniforms,
      vertexShader: INK_VERTEX,
      fragmentShader: INK_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    })

    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    points.renderOrder = 2
    points.visible = false
    this.scene.add(points)
    this.tree = points

    // 宣纸叠层折扇宫灯圣诞树（替代旧版脏墨粒子树本体）
    this.lanternTree = buildLanternTree({
      height: TREE_HEIGHT,
      radius: TREE_RADIUS,
    })
    this.scene.add(this.lanternTree.group)

    // 3D 立体描金折纸星 + 散墨清月
    this.starMoon = buildStarMoon({ starPos: STAR_POS })
    this.scene.add(this.starMoon.group)

    const goldBuild = buildGold(TREE_HEIGHT, TREE_RADIUS)
    this.goldUniforms = {
      uTime: { value: this.time },
      uProgress: { value: this.morph },
      uProj: { value: this.projectionScale() },
      uSize: { value: 1 },
      uOpacity: { value: 0.95 },
      uTreeWeight: { value: 1 },
      uSwirl: { value: this.tornado },
      uIntro: { value: this.intro },
      uNight: { value: this.nightWeight },
      uGold: { value: new THREE.Color('#a9853c') },
      uGlow: { value: new THREE.Color('#e6c98f') },
      uInk: { value: new THREE.Color('#120f0b') },
    }
    const goldMaterial = new THREE.ShaderMaterial({
      uniforms: this.goldUniforms,
      vertexShader: GOLD_VERTEX,
      fragmentShader: GOLD_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    })
    const gold = new THREE.Points(goldBuild.geometry, goldMaterial)
    gold.frustumCulled = false
    gold.renderOrder = 3
    this.scene.add(gold)
    this.gold = gold

    const decorBuild = buildDecor(TREE_HEIGHT, TREE_RADIUS)
    this.decorUniforms = {
      uTime: { value: this.time },
      uProgress: { value: this.morph },
      uProj: { value: this.projectionScale() },
      uSize: { value: 1 },
      uOpacity: { value: 0.96 },
      uSwirl: { value: this.tornado },
      uIntro: { value: this.intro },
      uNight: { value: this.nightWeight },
      uInk: { value: new THREE.Color('#120f0b') },
      uRed: { value: new THREE.Color('#a33b2e') },
      uGold: { value: new THREE.Color('#a9853c') },
      uGlow: { value: new THREE.Color('#e6c98f') },
      uPaper: { value: new THREE.Color('#f4eddd') },
    }
    const decorMaterial = new THREE.ShaderMaterial({
      uniforms: this.decorUniforms,
      vertexShader: DECOR_VERTEX,
      fragmentShader: DECOR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    })
    const decor = new THREE.Points(decorBuild.geometry, decorMaterial)
    decor.frustumCulled = false
    decor.renderOrder = 4
    this.scene.add(decor)
    this.decor = decor

    this.advent = buildAdventOrnaments(TREE_HEIGHT, TREE_RADIUS)
    this.advent.setProjectionScale(this.projectionScale())
    this.scene.add(this.advent.group)
  }

  private buildSnow(): void {
    const count = 520
    const positions = new Float32Array(count * 3)
    const speeds = new Float32Array(count)
    const seeds = new Float32Array(count)
    const sizes = new Float32Array(count)

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18
      positions[i * 3 + 1] = Math.random() * 9
      positions[i * 3 + 2] = -6 + Math.random() * 10
      speeds[i] = Math.random()
      seeds[i] = Math.random()
      sizes[i] = 0.018 + Math.random() * 0.03
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProj: { value: this.projectionScale() },
        uSize: { value: 1 },
        uOpacity: { value: 0.55 },
        uAmount: { value: 0 },
        uNight: { value: this.nightWeight },
        uSnow: { value: new THREE.Color('#5c5a55') },
      },
      vertexShader: SNOW_VERTEX,
      fragmentShader: SNOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
    })

    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    points.renderOrder = 5
    this.scene.add(points)
    this.snow = points
  }

  private applyThemeUniforms(): void {
    const mountainMat = this.mountains?.material as THREE.ShaderMaterial | undefined
    const groundMat = this.ground?.material as THREE.ShaderMaterial | undefined
    const mistMat = this.mist?.material as THREE.ShaderMaterial | undefined
    const snowMat = this.snow?.material as THREE.ShaderMaterial | undefined

    lerpNightTheme(this.nightWeight, {
      renderer: this.renderer,
      paperNightUniform: this.paperBackdrop?.uNight,
      mountainUniforms: mountainMat?.uniforms as {
        uInkSoft?: { value: THREE.Color }
        uPaper?: { value: THREE.Color }
      },
      groundUniforms: groundMat?.uniforms as {
        uInk?: { value: THREE.Color }
        uWarm?: { value: THREE.Color }
      },
      mistUniforms: mistMat?.uniforms as {
        uInk?: { value: THREE.Color }
        uWarm?: { value: THREE.Color }
      },
      snowUniforms: snowMat?.uniforms as {
        uSnow?: { value: THREE.Color }
        uNight?: { value: number }
      },
      inkUniforms: this.inkUniforms,
      goldUniforms: this.goldUniforms,
      decorUniforms: this.decorUniforms,
    })

    this.giftCollection?.setThemeWeight(this.nightWeight)
    this.inkHand?.setThemeWeight(this.nightWeight)
  }

  /* ---------------------------------------------------------------- 输入 */

  private bindInput(): void {
    const el = this.renderer.domElement

    el.addEventListener('pointerdown', this.handlePointerDown)
    el.addEventListener('pointermove', this.handlePointerMove)
    el.addEventListener('pointerup', this.handlePointerUp)
    el.addEventListener('pointercancel', this.handlePointerCancel)
    el.addEventListener('pointerleave', this.handlePointerCancel)
    el.addEventListener('wheel', this.handleWheel, { passive: false })
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.skipIntro()
    this.dragging = true
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    this.lastPointer = { x: event.clientX, y: event.clientY }
    this.pinchDistance = 0

    if (this.pointers.size === 1) {
      this.gestureDownAt = performance.now()
      this.gestureStart = { x: event.clientX, y: event.clientY }
      this.gestureMaxDist = 0
      this.gestureMaxPointers = 1
      this.gestureCanceled = false
    } else {
      this.gestureMaxPointers = Math.max(this.gestureMaxPointers, this.pointers.size)
    }

    try {
      this.renderer.domElement.setPointerCapture?.(event.pointerId)
    } catch {
      // 合成 PointerEvent 或已失活指针会抛出 NotFoundError，静默忽略
    }
  }

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (this.pointers.size >= 2) {
      this.gestureMaxPointers = Math.max(this.gestureMaxPointers, this.pointers.size)
      const [a, b] = [...this.pointers.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      if (this.pinchDistance > 0) {
        this.cameraRig.pinchBy(distance / this.pinchDistance)
      }
      this.pinchDistance = distance
      return
    }

    const moveDist = Math.hypot(
      event.clientX - this.gestureStart.x,
      event.clientY - this.gestureStart.y,
    )
    if (moveDist > this.gestureMaxDist) this.gestureMaxDist = moveDist

    if (!this.dragging || !this.lastPointer) return
    const dx = event.clientX - this.lastPointer.x
    const dy = event.clientY - this.lastPointer.y
    this.lastPointer = { x: event.clientX, y: event.clientY }
    this.orbit(-dx * 0.006, -dy * 0.004)
  }

  private handlePointerCancel = (event: PointerEvent): void => {
    this.gestureCanceled = true
    this.pointers.delete(event.pointerId)
    if (this.pointers.size === 0) {
      this.dragging = false
      this.lastPointer = null
      this.pinchDistance = 0
    }
  }

  private handlePointerUp = (event: PointerEvent): void => {
    const moveDist = Math.hypot(
      event.clientX - this.gestureStart.x,
      event.clientY - this.gestureStart.y,
    )
    if (moveDist > this.gestureMaxDist) this.gestureMaxDist = moveDist

    const elapsed = performance.now() - this.gestureDownAt
    const eligiblePick =
      event.isPrimary !== false &&
      !this.gestureCanceled &&
      this.gestureMaxPointers === 1 &&
      this.gestureMaxDist <= 6 &&
      elapsed <= 350 &&
      (event.pointerType !== 'mouse' || event.button === 0)

    this.pointers.delete(event.pointerId)
    if (this.pointers.size === 0) {
      this.dragging = false
      this.lastPointer = null
      this.pinchDistance = 0
    }

    if (eligiblePick) {
      this.performPick(event)
    }
  }

  private performPick(event: PointerEvent): void {
    const el = this.renderer.domElement
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -(((event.clientY - rect.top) / rect.height) * 2 - 1),
    )

    const gifts = (this.giftCollection?.boxes ?? []).map((box) => ({
      kind: box.kind,
      center: box.hitCenter,
      radius: box.hitRadius,
      visible: box.group.visible,
    }))
    const advents = (this.advent?.getPickTargets() ?? []).map((item) => ({
      day: item.day,
      worldPos: item.worldPos,
    }))

    const result = pickSceneTarget(
      ndc,
      this.camera,
      {
        morph: this.morph,
        form: this.formTo,
        starWorldPos: STAR_POS,
        moonNdc: MOON_NDC,
        gifts,
        advents,
      },
      {
        width: rect.width,
        height: rect.height,
        isTouch: event.pointerType !== 'mouse',
      },
    )

    if (!result) return
    if (result.type === 'advent' && result.day <= this.adventUnlockedCount) {
      this.advent?.wobble(result.day)
    }
    this.onPick?.(result)
  }

  private handleWheel = (event: WheelEvent): void => {
    event.preventDefault()
    this.skipIntro()
    this.cameraRig.wheelBy(event.deltaY)
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault()
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.rafId = 0
    this.onFatal?.('WebGL 渲染上下文已丢失。当前设备可能显存不足，或浏览器强制回收了 GPU 资源。')
  }

  private bindResize(): void {
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.host)
    window.addEventListener('orientationchange', this.resize)
  }

  private resize = (): void => {
    if (this.disposed) return
    const width = this.host.clientWidth || window.innerWidth
    const height = this.host.clientHeight || window.innerHeight
    this.renderer.setSize(width, height, false)
    const aspect = this.aspect()
    this.camera.aspect = aspect
    this.cameraRig.setAspect(aspect)
    this.camera.updateProjectionMatrix()
    this.updateProjectionUniforms()
  }

  private aspect(): number {
    const width = this.host.clientWidth || window.innerWidth
    const height = this.host.clientHeight || window.innerHeight
    return width / Math.max(1, height)
  }

  private projectionScale(): number {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    return size.y / (2 * Math.tan((this.camera.fov * Math.PI) / 360))
  }

  private updateProjectionUniforms(): void {
    const scale = this.projectionScale()
    if (this.inkUniforms.uProj) this.inkUniforms.uProj.value = scale
    if (this.goldUniforms.uProj) this.goldUniforms.uProj.value = scale
    if (this.decorUniforms.uProj) this.decorUniforms.uProj.value = scale
    this.advent?.setProjectionScale(scale)
    const snowMaterial = this.snow?.material as THREE.ShaderMaterial | undefined
    if (snowMaterial?.uniforms.uProj) snowMaterial.uniforms.uProj.value = scale
  }

  /* ---------------------------------------------------------------- 相机 */

  orbit(deltaTheta: number, deltaPhi: number): void {
    this.cameraRig.orbit(deltaTheta, deltaPhi)
  }

  setView(index: number): void {
    this.skipIntro()
    this.cameraRig.setView(index)
  }

  resetCamera(): void {
    this.skipIntro()
    this.cameraRig.reset()
  }

  /* ---------------------------------------------------------------- 开场与主题 */

  skipIntro(): void {
    this.intro = 1
    this.introDone = true
    if (this.inkUniforms.uIntro) this.inkUniforms.uIntro.value = 1
    if (this.goldUniforms.uIntro) this.goldUniforms.uIntro.value = 1
    if (this.decorUniforms.uIntro) this.decorUniforms.uIntro.value = 1
    if (!this.introNotified) {
      this.introNotified = true
      this.onIntroDone?.()
    }
  }

  setThemeWeight(target: 0 | 1): void {
    this.nightTarget = target
    if (this.reducedMotion.matches) {
      this.nightWeight = target
      this.applyThemeUniforms()
    }
  }

  /* ---------------------------------------------------------------- 降临历与礼盒 */

  setAdventState(
    unlockedCount: number,
    todayDay: number | null,
    collectedDays: number[],
    isChristmasEve?: boolean,
  ): void {
    this.adventUnlockedCount = unlockedCount
    this.adventTodayDay = todayDay
    this.adventCollectedDays = [...collectedDays]
    if (isChristmasEve !== undefined) {
      this.giftCollection?.setEveVisible(isChristmasEve)
    }
  }

  wobbleAdvent(day: number): void {
    this.advent?.wobble(day)
  }

  triggerGiftOpen(kind: GiftActionKind | null): void {
    this.skipIntro()
    if (!this.giftCollection) return
    if (kind === null) {
      this.giftCollection.setAllClosed()
      return
    }
    if (kind === 'eve') {
      this.giftCollection.setEveVisible(true)
      this.giftCollection.setOpen('eve', true)
      this.triggerEveFireworks()
      window.clearTimeout(this.eveCloseTimer)
      this.eveCloseTimer = window.setTimeout(() => {
        if (!this.disposed) this.giftCollection?.setOpen('eve', false)
      }, 2400)
      return
    }
    for (const box of this.giftCollection.boxes) {
      if (box.kind === 'eve') continue
      this.giftCollection.setOpen(box.kind, box.kind === kind)
    }
  }

  triggerEveFireworks(): void {
    if (!this.fireworks) return
    this.fireworks.age = 0
    this.fireworks.active = true
    this.fireworks.points.visible = true
    const pos = this.fireworks.points.geometry.getAttribute('position') as THREE.BufferAttribute
    pos.array.fill(0)
    pos.needsUpdate = true
  }

  private syncGiftLids(): void {
    if (!this.giftCollection) return
    const activeKind: GiftActionKind | null =
      this.tornadoTarget === 1
        ? 'tornado'
        : this.pendingForm === 'ginger' || (this.pendingForm === null && this.formTo === 'ginger')
          ? 'ginger'
          : this.pendingForm === 'snow' || (this.pendingForm === null && this.formTo === 'snow')
            ? 'snow'
            : null

    for (const box of this.giftCollection.boxes) {
      if (box.kind === 'eve') continue
      this.giftCollection.setOpen(box.kind, box.kind === activeKind)
    }
  }

  /* ---------------------------------------------------------------- 金墨手影 */

  updateHandLandmarks(landmarks: Landmark[] | null, holdProgress: number): void {
    this.latestLandmarks = landmarks
    this.latestHoldProgress = holdProgress

    if (this.inkHand) {
      this.inkHand.setLandmarks(landmarks, holdProgress)
      return
    }

    if (landmarks && landmarks.length >= 21 && !this.inkHandLoading) {
      this.inkHandLoading = true
      void import('./inkHand')
        .then(({ InkHandHud }) => {
          if (this.disposed) return
          const hud = new InkHandHud()
          hud.setThemeWeight(this.nightWeight)
          hud.setLandmarks(this.latestLandmarks, this.latestHoldProgress)
          this.inkHand = hud
        })
        .catch(() => {
          // 懒加载失败不影响主三维场景
        })
        .finally(() => {
          this.inkHandLoading = false
        })
    }
  }

  /* ---------------------------------------------------------------- 状态 */

  setMorphTarget(value: 0 | 1): void {
    this.skipIntro()
    if (value === 0 && this.pendingForm) {
      const next = this.pendingForm
      this.pendingForm = null
      this.beginForm(next)
      this.syncGiftLids()
      return
    }
    if (this.morphTarget === value) return
    this.morphFrom = this.morph
    this.morphTarget = value
    this.morphStartedAt = performance.now()
    this.morphDuration = value === 1 ? 1.9 : 1.5
  }

  setForm(form: Form): void {
    if (this.disposed) return
    this.skipIntro()
    const settled =
      this.pendingForm === null &&
      this.formTo === form &&
      this.formMix >= 0.999 &&
      this.morphTarget === 0
    if (settled) {
      this.syncGiftLids()
      return
    }
    this.pendingForm = form
    this.syncGiftLids()
    this.setMorphTarget(1)
  }

  setTornado(enabled: boolean): void {
    this.skipIntro()
    this.tornadoTarget = enabled ? 1 : 0
    if (enabled && (this.formTo !== 'tree' || this.pendingForm !== null)) {
      this.setForm('tree')
    }
    this.syncGiftLids()
  }

  getForm(): Form {
    return this.pendingForm ?? this.formTo
  }

  getMorphTarget(): 0 | 1 {
    return this.morphTarget
  }

  hasPendingForm(): boolean {
    return this.pendingForm !== null
  }

  zoomBy(ratio: number): void {
    this.cameraRig.zoomBy(ratio)
  }

  isTornado(): boolean {
    return this.tornadoTarget === 1
  }

  private beginForm(next: Form): void {
    this.formFrom = this.formTo
    this.formTo = next
    this.form = next
    this.formMix = 0
    this.formStartedAt = performance.now()
    this.formDuration = next === 'tree' ? 1.1 : 1.5
    this.syncGiftLids()
    this.setMorphTarget(0)
  }

  resetForm(): void {
    this.skipIntro()
    this.pendingForm = null
    this.form = 'tree'
    this.formFrom = 'tree'
    this.formTo = 'tree'
    this.formMix = 1
    this.tornado = 0
    this.tornadoTarget = 0
    this.snowFall = 0
    this.syncGiftLids()
    this.setMorphTarget(0)
  }

  getMorph(): number {
    return this.morph
  }

  isAssembled(): boolean {
    return this.morphTarget === 0
  }

  setQuality(quality: Quality): void {
    if (this.quality === quality) return
    this.quality = quality
    this.autoQuality = false
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1.25 : 2)
    this.renderer.setPixelRatio(this.pixelRatio)
    this.buildTree()
    this.applyThemeUniforms()
    this.updateProjectionUniforms()
  }

  getQuality(): Quality {
    return this.quality
  }

  setAutoQuality(enabled: boolean): void {
    this.autoQuality = enabled
  }

  resizeNow(): void {
    this.resize()
  }

  /**
   * 以指定像素尺寸重新取景并渲染一帧，复制到 2D Canvas 后立刻还原。
   * 截帧期间临时隐藏金墨手影与蜡烛，避免烤进圣诞贺卡 PNG。
   */
  captureFrame(width: number, height: number): HTMLCanvasElement {
    if (this.disposed) throw new Error('三维场景已释放，无法取景')

    const output = document.createElement('canvas')
    output.width = width
    output.height = height
    const ctx = output.getContext('2d')
    if (!ctx) throw new Error('无法创建 2D 画布，无法取景')

    const previousSize = this.renderer.getSize(new THREE.Vector2())
    const previousRatio = this.renderer.getPixelRatio()

    this.inkHand?.setVisible(false)
    try {
      this.renderer.setPixelRatio(1)
      this.renderer.setSize(width, height, false)
      const capAspect = width / height
      this.camera.aspect = capAspect
      this.cameraRig.setAspect(capAspect)
      this.starMoon?.setAspect(capAspect)
      this.camera.updateProjectionMatrix()
      this.cameraRig.update(0, this.camera, this.lookAt)
      this.updateProjectionUniforms()
      this.renderer.render(this.scene, this.camera)
      ctx.drawImage(this.renderer.domElement, 0, 0, width, height)
    } finally {
      this.inkHand?.setVisible(true)
      this.renderer.setPixelRatio(previousRatio)
      this.renderer.setSize(previousSize.x, previousSize.y, false)
      const restoreAspect = this.aspect()
      this.camera.aspect = restoreAspect
      this.cameraRig.setAspect(restoreAspect)
      this.starMoon?.setAspect(restoreAspect)
      this.camera.updateProjectionMatrix()
      this.cameraRig.update(0, this.camera, this.lookAt)
      this.updateProjectionUniforms()
      this.renderer.render(this.scene, this.camera)
    }

    return output
  }

  /* ---------------------------------------------------------------- 循环 */

  start(): void {
    if (this.rafId !== 0) return
    this.clock.start()
    const tick = (): void => {
      if (this.disposed) return
      this.rafId = requestAnimationFrame(tick)
      this.frame()
    }
    this.rafId = requestAnimationFrame(tick)
  }

  private frame(): void {
    const rawDt = this.clock.getDelta()
    const dt = Math.min(rawDt, 0.05)
    this.time += dt

    // 开场「初雪成树」推进
    if (!this.introDone) {
      this.intro = Math.min(1, this.intro + dt / INTRO_DURATION_S)
      if (this.intro >= 1) {
        this.intro = 1
        this.introDone = true
      }
    }
    if (this.introDone && !this.introNotified) {
      this.introNotified = true
      this.onIntroDone?.()
    }

    // 昼夜主题平滑过渡
    if (Math.abs(this.nightWeight - this.nightTarget) > 0.001) {
      const step = Math.min(1, dt * 2.8)
      this.nightWeight += (this.nightTarget - this.nightWeight) * step
      if (Math.abs(this.nightWeight - this.nightTarget) <= 0.002) {
        this.nightWeight = this.nightTarget
      }
      this.applyThemeUniforms()
    }

    const elapsed = (performance.now() - this.morphStartedAt) / 1000
    const progress = Math.min(1, Math.max(0, elapsed / this.morphDuration))
    const eased = 1 - Math.pow(1 - progress, 3)
    this.morph = this.morphFrom + (this.morphTarget - this.morphFrom) * eased
    if (progress >= 1) this.morph = this.morphTarget

    if (this.pendingForm && this.morph >= 0.9) {
      const next = this.pendingForm
      this.pendingForm = null
      this.beginForm(next)
    }

    if (this.formMix < 1) {
      const t = Math.min(1, (performance.now() - this.formStartedAt) / 1000 / this.formDuration)
      this.formMix = 1 - Math.pow(1 - t, 3)
      if (t >= 1) {
        this.formMix = 1
        this.formFrom = this.formTo
      }
    }

    const smoothing = Math.min(1, rawDt * 2.4)
    this.tornado += (this.tornadoTarget - this.tornado) * smoothing
    const snowTarget = this.formTo === 'snow' && this.formMix > 0.5 && this.morph < 0.55 ? 1 : 0
    this.snowFall += (snowTarget - this.snowFall) * Math.min(1, rawDt * 1.8)

    const fromTree = this.formFrom === 'tree' ? 1 : 0
    const toTree = this.formTo === 'tree' ? 1 : 0
    const treeWeight = fromTree + (toTree - fromTree) * this.formMix

    if (this.inkUniforms.uTime) this.inkUniforms.uTime.value = this.time
    if (this.inkUniforms.uProgress) this.inkUniforms.uProgress.value = this.morph
    if (this.inkUniforms.uFormFrom) this.inkUniforms.uFormFrom.value = FORM_VALUE[this.formFrom]
    if (this.inkUniforms.uFormTo) this.inkUniforms.uFormTo.value = FORM_VALUE[this.formTo]
    if (this.inkUniforms.uFormMix) this.inkUniforms.uFormMix.value = this.formMix
    if (this.inkUniforms.uSwirl) this.inkUniforms.uSwirl.value = this.tornado
    if (this.inkUniforms.uSnowFall) this.inkUniforms.uSnowFall.value = this.snowFall
    if (this.inkUniforms.uIntro) this.inkUniforms.uIntro.value = this.intro

    // 树形静止时彻底隐藏旧版墨粒子，仅在散墨成西湖山水或切姜饼人/雪花雨时平滑接管
    const particleReveal = Math.max(
      1 - treeWeight,
      THREE.MathUtils.smoothstep(this.morph, 0.05, 0.34),
    )
    const particleCount = PARTICLE_BUDGET[this.quality]
    if (this.inkUniforms.uOpacity) {
      this.inkUniforms.uOpacity.value = 0.9 * Math.min(1, 13000 / particleCount) * particleReveal
    }
    if (this.tree) {
      this.tree.visible = particleReveal > 0.005
    }

    this.lanternTree?.update({
      time: this.time,
      dt,
      intro: this.intro,
      morph: this.morph,
      treeWeight,
      nightWeight: this.nightWeight,
      tornado: this.tornado,
    })

    this.starMoon?.update({
      time: this.time,
      intro: this.intro,
      morph: this.morph,
      treeWeight,
      nightWeight: this.nightWeight,
      tornado: this.tornado,
      aspect: this.aspect(),
    })

    if (this.goldUniforms.uTime) this.goldUniforms.uTime.value = this.time
    if (this.goldUniforms.uProgress) this.goldUniforms.uProgress.value = this.morph
    if (this.goldUniforms.uSwirl) this.goldUniforms.uSwirl.value = this.tornado
    if (this.goldUniforms.uIntro) this.goldUniforms.uIntro.value = this.intro
    if (this.goldUniforms.uTreeWeight) this.goldUniforms.uTreeWeight.value = treeWeight
    if (this.goldUniforms.uOpacity) {
      this.goldUniforms.uOpacity.value = 0.95 * (1 + 0.18 * this.nightWeight)
    }

    if (this.decorUniforms.uTime) this.decorUniforms.uTime.value = this.time
    if (this.decorUniforms.uProgress) this.decorUniforms.uProgress.value = this.morph
    if (this.decorUniforms.uSwirl) this.decorUniforms.uSwirl.value = this.tornado
    if (this.decorUniforms.uIntro) this.decorUniforms.uIntro.value = this.intro
    if (this.decorUniforms.uOpacity) {
      this.decorUniforms.uOpacity.value = 0.96 * treeWeight * (1 - this.morph)
    }

    this.advent?.update(
      dt,
      this.morph,
      treeWeight,
      this.adventUnlockedCount,
      this.adventTodayDay,
      this.adventCollectedDays,
      this.nightWeight,
      this.time,
      this.intro,
      this.tornado,
    )

    const snowMaterial = this.snow?.material as THREE.ShaderMaterial | undefined
    if (snowMaterial?.uniforms.uTime) snowMaterial.uniforms.uTime.value = this.time
    if (snowMaterial?.uniforms.uAmount) snowMaterial.uniforms.uAmount.value = this.snowFall

    const mountainMaterial = this.mountains?.material as THREE.ShaderMaterial | undefined
    if (mountainMaterial?.uniforms.uTime) mountainMaterial.uniforms.uTime.value = this.time
    const groundMaterial = this.ground?.material as THREE.ShaderMaterial | undefined
    if (groundMaterial?.uniforms.uTime) groundMaterial.uniforms.uTime.value = this.time
    const mistMaterial = this.mist?.material as THREE.ShaderMaterial | undefined
    if (mistMaterial?.uniforms.uTime) mistMaterial.uniforms.uTime.value = this.time

    const remaining = 1 - THREE.MathUtils.smoothstep(this.morph, 0.1, 0.96)
    const introEnv = THREE.MathUtils.smoothstep(this.intro, 0.2, 0.92)
    this.environmentOpacity.value = remaining * introEnv

    if (snowMaterial?.uniforms.uOpacity) {
      const snowForm = this.formTo === 'snow' ? this.snowFall : 0
      const introSnow = this.intro < 0.7 ? 0.25 : 1.0
      snowMaterial.uniforms.uOpacity.value = 0.55 * Math.max(remaining, snowForm) * introSnow
    }
    if (this.ground) this.ground.visible = remaining > 0
    if (this.mountains) this.mountains.visible = remaining > 0
    if (this.mist) this.mist.visible = remaining > 0

    const introGifts = THREE.MathUtils.smoothstep(this.intro, 0.68, 1.0)
    if (this.giftCollection) {
      this.giftCollection.setVisibility(remaining * introGifts)
      this.giftCollection.update(dt)
    }

    if (this.fireworks && this.fireworks.active) {
      this.fireworks.age += dt
      const k = this.fireworks.age / this.fireworks.duration
      if (k >= 1) {
        this.fireworks.active = false
        this.fireworks.points.visible = false
      } else {
        const pos = this.fireworks.points.geometry.getAttribute('position') as THREE.BufferAttribute
        const arr = pos.array as Float32Array
        for (let i = 0; i < pos.count; i++) {
          const i3 = i * 3
          const drag = Math.exp(-this.fireworks.age * 0.75)
          arr[i3] = this.fireworks.velocities[i3] * this.fireworks.age * drag
          arr[i3 + 1] =
            this.fireworks.velocities[i3 + 1] * this.fireworks.age -
            0.85 * this.fireworks.age * this.fireworks.age
          arr[i3 + 2] = this.fireworks.velocities[i3 + 2] * this.fireworks.age * drag
        }
        pos.needsUpdate = true
        this.fireworks.material.opacity = (1 - k) * (1 - k) * 0.95
      }
    }

    if (this.morph === 0) this.landscapeTime = 0
    else if (!this.reducedMotion.matches) this.landscapeTime += Math.min(rawDt, 0.35)
    this.inkUniforms.uLandscapeTime.value = this.landscapeTime
    this.inkUniforms.uLandscapeView.value.set(
      Math.sin(this.cameraRig.currentTheta) * 0.16,
      Math.cos(this.cameraRig.currentPhi) * 0.11,
      9.8 / Math.max(1, this.cameraRig.currentRadius),
    )

    this.cameraRig.update(dt, this.camera, this.lookAt)
    this.renderer.render(this.scene, this.camera)
    this.inkHand?.render(this.renderer, this.aspect(), dt)

    this.measure(rawDt)
  }

  private measure(dt: number): void {
    this.fpsFrames++
    this.fpsTime += dt
    if (this.fpsTime < 0.5) return

    const instant = this.fpsFrames / this.fpsTime
    this.fps = this.fps === 0 ? instant : this.fps * 0.6 + instant * 0.4
    this.fpsFrames = 0
    this.fpsTime = 0

    if (this.autoQuality && this.time > 3) {
      if (this.fps < 22) this.lowFpsSeconds += 0.5
      else this.lowFpsSeconds = Math.max(0, this.lowFpsSeconds - 0.25)

      if (this.lowFpsSeconds >= 3) {
        this.lowFpsSeconds = 0
        if (this.quality === 'high') {
          this.quality = 'mid'
          this.buildTree()
          this.applyThemeUniforms()
          this.updateProjectionUniforms()
        } else if (this.quality === 'mid') {
          this.quality = 'low'
          this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25)
          this.renderer.setPixelRatio(this.pixelRatio)
          this.buildTree()
          this.applyThemeUniforms()
          this.updateProjectionUniforms()
        } else if (this.pixelRatio > 1.1) {
          this.pixelRatio = 1
          this.renderer.setPixelRatio(1)
        }
      }
    }

    const now = performance.now()
    if (now - this.lastStatusAt > 400) {
      this.lastStatusAt = now
      this.onStatus?.({
        fps: Math.round(this.fps),
        morph: this.morph,
        morphTarget: this.morphTarget,
        pending: this.pendingForm !== null,
        quality: this.quality,
        form: this.pendingForm ?? this.formTo,
        tornado: this.tornadoTarget === 1,
      })
    }
  }

  /* ---------------------------------------------------------------- 释放 */

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.rafId = 0
    window.clearTimeout(this.eveCloseTimer)

    const el = this.renderer.domElement
    el.removeEventListener('pointerdown', this.handlePointerDown)
    el.removeEventListener('pointermove', this.handlePointerMove)
    el.removeEventListener('pointerup', this.handlePointerUp)
    el.removeEventListener('pointercancel', this.handlePointerCancel)
    el.removeEventListener('pointerleave', this.handlePointerCancel)
    el.removeEventListener('wheel', this.handleWheel)
    el.removeEventListener('webglcontextlost', this.handleContextLost)
    window.removeEventListener('orientationchange', this.resize)
    this.resizeObserver?.disconnect()
    this.resizeObserver = null

    for (const object of [this.tree, this.gold, this.decor, this.snow]) {
      if (!object) continue
      this.scene.remove(object)
      object.geometry.dispose()
      ;(object.material as THREE.Material).dispose()
    }
    if (this.lanternTree) {
      this.scene.remove(this.lanternTree.group)
      this.lanternTree.dispose()
      this.lanternTree = null
    }
    if (this.starMoon) {
      this.scene.remove(this.starMoon.group)
      this.starMoon.dispose()
      this.starMoon = null
    }
    if (this.advent) {
      this.scene.remove(this.advent.group)
      this.advent.dispose()
      this.advent = null
    }
    if (this.giftCollection) {
      this.scene.remove(this.giftCollection.group)
      this.giftCollection.dispose()
      this.giftCollection = null
    }
    if (this.fireworks) {
      this.scene.remove(this.fireworks.points)
      this.fireworks.points.geometry.dispose()
      this.fireworks.material.dispose()
      this.fireworks = null
    }
    for (const mesh of [this.ground, this.mountains, this.mist]) {
      if (!mesh) continue
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
    this.mist = null

    if (this.paperBackdrop) {
      this.scene.remove(this.paperBackdrop.mesh)
      this.paperBackdrop.dispose()
      this.paperBackdrop = null
    }

    this.inkHand?.dispose()
    this.inkHand = null

    this.renderer.dispose()
    this.renderer.forceContextLoss()
    el.remove()
  }
}

export { TREE_HEIGHT, TREE_RADIUS }
export { VIEWS } from './cameraRig'
