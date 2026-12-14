import { InkScene, type Form, type GiftActionKind, type PickResult, type Quality } from '../three/scene'
import type { HandTracker } from '../gesture/HandTracker'
import { GestureMachine, poseLabel, type GestureAction } from '../gesture/stateMachine'
import { drawHandOverlay, type HandObservation, type Landmark } from '../gesture/classify'
import type { CarolAudio, SfxKind } from '../audio/carol'
import {
  MODEL_DOWNLOAD_HINT,
  getHostEnvironment,
  subscribeHostEnvironmentChange,
  type HostEnvironment,
} from './device'
import { detectMiniProgramAsync, postMiniProgramMessage } from './wechat'
import {
  getAdventItem,
  loadCollectedDays,
  parseDateOverride,
  resolveAdventState,
  saveCollectedDays,
} from './advent'
import {
  loadThemeOverride,
  parseThemeOverride,
  resolveTheme,
  saveThemeOverride,
} from './theme'
import { highFreqStore, uiStore } from './store'
import { IDLE_DEMO_STEP_MS, demoStepAt, shouldStartDemo, type DemoStep } from './idle'
import { WakeLockGuard } from './wakeLock'
import type { AdventUiState, ResolvedTheme, ThemeOverride, ToastTone, UiState } from './types'

type HandTrackerModule = typeof import('../gesture/HandTracker')
type CarolModule = typeof import('../audio/carol')

export interface ExperienceOptions {
  host: HTMLElement
  video: HTMLVideoElement | null
  overlay: HTMLCanvasElement | null
  onPatch?: (patch: Partial<UiState>) => void
}

const QUALITY_ORDER: Quality[] = ['high', 'mid', 'low']
const CALIBRATION_DURATION_MS = 3000
const DEFAULT_TOAST_MS = 3200
const CINNABAR_TOAST_MS = 7000
const GREETING_CAPTURE_WIDTH = 1576
const GREETING_CAPTURE_HEIGHT = 904

function toAdventUiState(
  summary: ReturnType<typeof resolveAdventState>,
): AdventUiState {
  return {
    month: summary.month,
    day: summary.day,
    unlockedCount: summary.unlockedCount,
    todayDay: summary.todayDay,
    isChristmasEve: summary.isChristmasEve,
    showCountdown: summary.showCountdown,
    daysUntilEve: summary.daysUntilEve,
    statusText: summary.statusText,
    collectedDays: summary.collectedDays,
    activeDay: summary.activeDay,
  }
}

/**
 * 经验编排层：串联三维水墨场景、手势识别、WebAudio 圣诞乐声、
 * 降临历与昼夜主题，并向 `highFreqStore` / `uiStore` 发布状态。
 */
export class Experience {
  readonly scene: InkScene

  private tracker: HandTracker | null = null
  private trackerModule: HandTrackerModule | null = null
  private trackerLoading: Promise<HandTracker> | null = null

  private carol: CarolAudio | null = null
  private carolModule: CarolModule | null = null
  private carolLoading: Promise<CarolAudio> | null = null

  private readonly machine = new GestureMachine()
  private readonly video: HTMLVideoElement | null
  private readonly overlay: HTMLCanvasElement | null
  private readonly onPatch?: (patch: Partial<UiState>) => void

  private cameraLive = false
  private cameraRequesting = false
  private calibrating = false
  private calibrationTimer = 0
  private debug = false
  private previewHidden = false
  private disposed = false
  private lastGestureUi = 0
  private lastLandmarks: Landmark[] | null = null
  private toastTimer = 0
  private toastSeq = 0
  private preloadTimer = 0
  private readyTimer = 0
  private lastActivityAt = performance.now()
  private idleTimer = 0
  private idlePaused = false
  private demoActive = false
  private demoEnabled = true
  private demoIndex = 0
  private demoNextAt = 0
  private actionTimer = 0
  private themeTickCounter = 0

  private hostEnv: HostEnvironment
  private unsubscribeHostEnv: (() => void) | null = null

  private readonly effectiveDate: Date
  private collectedDays: number[]
  private activeAdventDay: number | null = null
  private adventState: AdventUiState
  private themeOverride: ThemeOverride
  private resolvedTheme: ResolvedTheme = 'day'
  private audioEnabled = false

  private readonly wakeLock = new WakeLockGuard()
  private modelHintShown = false
  private modelReady = false
  private greetingFrame: HTMLCanvasElement | null = null

  constructor(options: ExperienceOptions) {
    this.video = options.video
    this.overlay = options.overlay
    this.onPatch = options.onPatch

    uiStore.reset()
    highFreqStore.reset()

    const search = typeof window !== 'undefined' ? window.location.search : ''
    this.effectiveDate = parseDateOverride(search) ?? new Date()
    this.collectedDays = loadCollectedDays()
    this.adventState = toAdventUiState(
      resolveAdventState(this.effectiveDate, this.collectedDays, this.activeAdventDay),
    )

    const urlTheme = parseThemeOverride(search)
    this.themeOverride = urlTheme ?? loadThemeOverride() ?? 'auto'
    this.hostEnv = getHostEnvironment()

    this.scene = new InkScene(options.host)

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    this.demoEnabled = !reducedMotion

    this.scene.setAdventState(
      this.adventState.unlockedCount,
      this.adventState.todayDay,
      this.adventState.collectedDays,
      this.adventState.isChristmasEve,
    )

    this.scene.onIntroDone = () => {
      if (this.disposed) return
      this.patchUi({ introDone: true })
    }

    this.scene.onPick = (result) => {
      if (this.disposed) return
      this.handleScenePick(result)
    }

    this.scene.onStatus = (status) => {
      if (this.disposed) return
      highFreqStore.patch({
        fps: status.fps,
        morph: status.morph,
      })
      this.patchUi({
        morphTarget: status.morphTarget,
        pending: status.pending,
        quality: status.quality,
        form: status.form,
        tornado: status.tornado,
      })
    }

    this.scene.onFatal = (message) => {
      if (this.disposed) return
      this.cameraLive = false
      this.calibrating = false
      window.clearTimeout(this.calibrationTimer)
      this.tracker?.stop()
      this.releaseWakeLock()
      highFreqStore.patch({ holdProgress: 0 })
      this.patchUi({
        ready: true,
        sceneError: message,
        camera: 'off',
        cameraError: null,
        cameraStatus: null,
        calibrating: false,
        gesture: 'unknown',
        gestureLabel: '待识别',
      })
      this.syncResolvedTheme()
    }

    this.resolvedTheme = this.computeResolvedTheme()
    this.applyDomAndSceneTheme(this.resolvedTheme)

    this.patchUi({
      quality: this.scene.getQuality(),
      demoEnabled: this.demoEnabled,
      morphTarget: this.scene.getMorphTarget(),
      pending: this.scene.hasPendingForm(),
      inAppBrowser: this.hostEnv.inAppBrowser,
      isMiniProgram: this.hostEnv.isMiniProgram,
      cameraStatus: null,
      modelReady: false,
      themeOverride: this.themeOverride,
      resolvedTheme: this.resolvedTheme,
      audioEnabled: false,
      advent: this.adventState,
    })
  }

  private patchUi(patch: Partial<UiState>): void {
    uiStore.patch(patch)
    this.onPatch?.(patch)
  }

  start(): void {
    this.scene.start()
    requestAnimationFrame(() => {
      this.readyTimer = window.setTimeout(() => {
        if (!this.disposed) this.patchUi({ ready: true })
      }, 260)
    })

    // 动态监听微信客户端异步注入 `__wxjs_environment`
    this.unsubscribeHostEnv = subscribeHostEnvironmentChange((env) => {
      if (this.disposed) return
      this.hostEnv = env
      this.patchUi({
        inAppBrowser: env.inAppBrowser,
        isMiniProgram: env.isMiniProgram,
      })
    })
    void detectMiniProgramAsync().then((detected) => {
      if (this.disposed || !detected) return
      this.hostEnv = getHostEnvironment()
      if (!this.hostEnv.isMiniProgram) {
        this.hostEnv = { ...this.hostEnv, isMiniProgram: true, canPreloadModel: false }
      }
      this.patchUi({
        inAppBrowser: this.hostEnv.inAppBrowser,
        isMiniProgram: true,
      })
    })

    // 仅在普通桌面浏览器且网络/内存条件充足时才预取 37 MB 手势模型
    this.preloadTimer = window.setTimeout(() => {
      if (this.disposed) return
      this.hostEnv = getHostEnvironment()
      if (this.hostEnv.canPreloadModel) {
        void this.ensureTracker()
          .then((tracker) => tracker.preload())
          .catch(() => {
            // 预取失败不阻断交互，用户点击摄像头时会再试
          })
      }
    }, 3200)

    document.addEventListener('fullscreenchange', this.handleFullscreenChange)
    window.addEventListener('pointerdown', this.handleActivity, { passive: true })
    window.addEventListener('keydown', this.handleActivity)
    window.addEventListener('wheel', this.handleActivity, { passive: true })
    window.addEventListener('touchstart', this.handleActivity, { passive: true })
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
    this.lastActivityAt = performance.now()
    this.idleTimer = window.setInterval(this.tickIdle, 1000)
  }

  /* --------------------------------------------------------------- 主题同步 */

  private computeResolvedTheme(): ResolvedTheme {
    return resolveTheme(this.themeOverride, {
      cameraLive: this.cameraLive,
      isChristmasEve: this.adventState.isChristmasEve,
      hour: new Date().getHours(),
    })
  }

  private applyDomAndSceneTheme(theme: ResolvedTheme): void {
    const nightWeight: 0 | 1 = theme === 'night' ? 1 : 0
    this.scene.setThemeWeight(nightWeight)

    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme)
      const metaTheme = document.querySelector('meta[name="theme-color"]')
      if (metaTheme) {
        metaTheme.setAttribute('content', theme === 'night' ? '#0e1522' : '#f4efe4')
      }
    }
  }

  private syncResolvedTheme(): void {
    const next = this.computeResolvedTheme()
    if (next !== this.resolvedTheme) {
      this.resolvedTheme = next
      this.applyDomAndSceneTheme(next)
      this.patchUi({ resolvedTheme: next })
    }
  }

  setThemeOverride(override: ThemeOverride): void {
    this.themeOverride = override
    saveThemeOverride(override)
    const next = this.computeResolvedTheme()
    this.resolvedTheme = next
    this.applyDomAndSceneTheme(next)
    this.patchUi({
      themeOverride: override,
      resolvedTheme: next,
    })
    const label =
      override === 'auto'
        ? `主题：自动（当前${next === 'night' ? '夜墨' : '昼宣'}）`
        : override === 'night'
          ? '主题：夜墨平安夜'
          : '主题：白昼宣纸'
    this.showToast(label, 'ink', DEFAULT_TOAST_MS)
  }

  /* --------------------------------------------------------------- 音频联动 */

  private async ensureCarol(): Promise<CarolAudio> {
    if (this.carol) return this.carol
    if (this.carolLoading) return this.carolLoading

    this.carolLoading = (async () => {
      const module = await import('../audio/carol')
      this.carolModule = module
      const instance = new module.CarolAudio()
      if (this.disposed) {
        instance.dispose()
        throw new Error('组件已卸载')
      }
      this.carol = instance
      return instance
    })()

    try {
      return await this.carolLoading
    } finally {
      this.carolLoading = null
    }
  }

  async toggleAudio(): Promise<void> {
    if (this.disposed) return
    const nextWanted = !this.audioEnabled
    const hasAudioContext =
      typeof window !== 'undefined' &&
      (typeof window.AudioContext !== 'undefined' ||
        typeof (window as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined')

    if (nextWanted && !hasAudioContext) {
      this.audioEnabled = false
      this.patchUi({ audioEnabled: false })
      this.showToast(
        '当前环境不支持 WebAudio 乐声合成，可继续静赏水墨画面。',
        'cinnabar',
        CINNABAR_TOAST_MS,
      )
      return
    }

    try {
      const carol = await this.ensureCarol()
      const enabled = await carol.setEnabled(nextWanted)
      if (this.disposed) return

      this.audioEnabled = enabled
      this.patchUi({
        audioEnabled: enabled,
        bellSwingAt: Date.now(),
      })

      if (nextWanted && !enabled) {
        this.showToast(
          '浏览器暂未允许自动播放音频，请再轻触一次铃铛开启圣诞乐声。',
          'cinnabar',
          CINNABAR_TOAST_MS,
        )
        return
      }
      this.showToast(
        enabled ? '铃声已起 · 平安夜与铃儿响叮当' : '铃声已收',
        'ink',
        DEFAULT_TOAST_MS,
      )
    } catch {
      this.audioEnabled = false
      this.patchUi({ audioEnabled: false })
      this.showToast(
        '当前环境不支持 WebAudio 乐声合成，可继续静赏水墨画面。',
        'cinnabar',
        CINNABAR_TOAST_MS,
      )
    }
  }

  playSfx(kind: SfxKind): void {
    if (this.disposed) return
    this.patchUi({ bellSwingAt: Date.now() })
    if (this.audioEnabled && this.carol) {
      this.carol.playSfx(kind)
    }
  }

  /* --------------------------------------------------------------- 三维拾取 & 降临历 */

  private handleScenePick(result: PickResult): void {
    if (!result) return
    this.noteActivity()

    if (result.type === 'star') {
      const nextTarget: 0 | 1 = this.scene.isAssembled() ? 1 : 0
      this.toggleMorph()
      this.playSfx(nextTarget === 1 ? 'scatter' : 'star')
      this.showToast(
        nextTarget === 1 ? '散墨 · 一夜雪满西湖' : '凝形 · 归于一树',
        'ink',
        DEFAULT_TOAST_MS,
      )
      return
    }

    if (result.type === 'gift') {
      this.handleGiftPick(result.kind)
      return
    }

    if (result.type === 'advent') {
      this.openAdventDay(result.day)
    }
  }

  private handleGiftPick(kind: GiftActionKind): void {
    if (kind === 'eve') {
      this.scene.triggerGiftOpen('eve')
      this.playSfx('gift')
      this.showToast('平安夜特别礼盒 · 星雪烟花盛放', 'ink', DEFAULT_TOAST_MS)
      return
    }

    const alreadyActive =
      kind === 'tornado' ? this.scene.isTornado() : this.scene.getForm() === kind
    this.toggleForm(kind)
    this.playSfx('gift')
    if (alreadyActive) {
      this.showToast('合上礼盒 · 墨归松树', 'ink', DEFAULT_TOAST_MS)
    } else {
      const name = kind === 'tornado' ? '龙卷风' : kind === 'ginger' ? '姜饼人' : '雪花雨'
      this.showToast(`拆礼盒 · ${name}`, 'ink', DEFAULT_TOAST_MS)
    }
  }

  openAdventDay(day: number): void {
    if (!Number.isInteger(day) || day < 1 || day > 24) return
    this.noteActivity()

    if (day > this.adventState.unlockedCount) {
      this.showToast(`第 ${day} 日挂饰将于 12 月 ${day} 日解锁`, 'ink', DEFAULT_TOAST_MS)
      return
    }

    this.scene.wobbleAdvent(day)
    if (!this.collectedDays.includes(day)) {
      this.collectedDays = [...this.collectedDays, day].sort((a, b) => a - b)
      saveCollectedDays(this.collectedDays)
    }
    this.activeAdventDay = day
    this.adventState = toAdventUiState(
      resolveAdventState(this.effectiveDate, this.collectedDays, day),
    )
    this.scene.setAdventState(
      this.adventState.unlockedCount,
      this.adventState.todayDay,
      this.adventState.collectedDays,
      this.adventState.isChristmasEve,
    )
    this.patchUi({ advent: this.adventState })
    this.playSfx('advent')

    postMiniProgramMessage({
      type: 'ink-advent',
      day,
      unlockedCount: this.adventState.unlockedCount,
      collectedDays: this.adventState.collectedDays,
    })

    const item = getAdventItem(day)
    if (item) {
      this.showToast(
        `十二月${day}日「${item.title}」· ${item.first}，${item.second}`,
        'ink',
        4200,
      )
    }
  }

  /* --------------------------------------------------------------- 手势识别 */

  private async ensureTracker(): Promise<HandTracker> {
    if (this.tracker) return this.tracker
    if (this.trackerLoading) return this.trackerLoading

    this.trackerLoading = (async () => {
      const module = await import('../gesture/HandTracker')
      this.trackerModule = module
      const tracker = new module.HandTracker()
      if (this.disposed) {
        tracker.dispose()
        throw new Error('组件已卸载')
      }
      tracker.onFrame = (observation, raw) => this.handleHand(observation, raw)
      tracker.onStatus = (text) => {
        this.patchUi({ cameraStatus: text })
        if (text.includes('就绪')) {
          this.modelReady = true
          this.patchUi({ modelReady: true })
        }
        if (text.includes('失败')) {
          this.showToast(text, 'cinnabar', CINNABAR_TOAST_MS)
        }
      }
      this.tracker = tracker
      return tracker
    })()

    try {
      return await this.trackerLoading
    } finally {
      this.trackerLoading = null
    }
  }

  private endCalibration(): void {
    if (!this.calibrating) return
    this.calibrating = false
    window.clearTimeout(this.calibrationTimer)
    this.calibrationTimer = 0
    this.patchUi({ calibrating: false })
  }

  private handleHand(observation: HandObservation | null, raw: Landmark[] | null): void {
    const now = performance.now()
    const result = this.machine.update(observation, now, {
      morph: this.scene.getMorph(),
      target: this.scene.getMorphTarget(),
      pending: this.scene.hasPendingForm(),
    })

    if (raw && raw.length >= 21 && this.calibrating) {
      this.endCalibration()
    }

    this.scene.updateHandLandmarks(raw, result.holdProgress)

    switch (result.action.type) {
      case 'morph':
        this.applyMorph(result.action.value)
        this.playSfx(result.action.value === 1 ? 'scatter' : 'star')
        this.showToast(
          result.action.value === 1 ? '散墨 · 一夜雪满西湖' : '凝形 · 归于一树',
          'ink',
          DEFAULT_TOAST_MS,
        )
        break
      case 'form':
        this.applyForm(result.action.form)
        this.playSfx('gift')
        this.showToast(
          `墨形 · ${result.action.form === 'tornado' ? '龙卷风' : result.action.form === 'ginger' ? '姜饼人' : '雪花雨'}`,
          'ink',
          DEFAULT_TOAST_MS,
        )
        break
      case 'viewShift': {
        const axis = result.action.axis
        const dir = result.action.direction
        const view = axis === 'x' ? (dir > 0 ? 1 : 0) : dir < 0 ? 2 : 0
        this.scene.setView(view)
        this.patchUi({ view })
        this.playSfx('advent')
        this.showToast(
          `视角 · ${view === 0 ? '正视图' : view === 1 ? '侧视图' : '俯视图'}`,
          'ink',
          DEFAULT_TOAST_MS,
        )
        break
      }
      case 'zoom':
        if (result.action.ratio !== 1) {
          this.scene.zoomBy(Math.min(1.06, Math.max(0.94, result.action.ratio)))
        }
        break
      case 'rotate':
        this.scene.orbit(result.action.dTheta, result.action.dPhi)
        break
      default:
        break
    }

    if (result.action.type !== 'none') {
      this.noteActivity()
      const label = this.describeAction(result.action)
      if (label) this.flashAction(label, now)
    }

    if (this.debug && this.overlay) {
      this.lastLandmarks = raw
      this.drawOverlay(raw)
    }

    highFreqStore.patch({ holdProgress: result.holdProgress })

    if (now - this.lastGestureUi > 120) {
      this.lastGestureUi = now
      this.patchUi({
        gesture: result.pose,
        gestureLabel: poseLabel(result.pose),
      })
    }
  }

  private describeAction(action: GestureAction): string | null {
    switch (action.type) {
      case 'morph':
        return action.value === 1 ? '散墨' : '凝形'
      case 'form':
        return action.form === 'tornado' ? '龙卷风' : action.form === 'ginger' ? '姜饼人' : '雪花雨'
      case 'viewShift':
        return '切视角'
      case 'zoom':
        return action.entered ? '捏合 · 推拉' : null
      default:
        return null
    }
  }

  private flashAction(label: string, at: number): void {
    this.patchUi({ actionLabel: label, actionAt: at })
    window.clearTimeout(this.actionTimer)
    this.actionTimer = window.setTimeout(() => {
      if (!this.disposed) this.patchUi({ actionLabel: null })
    }, 1500)
  }

  /* --------------------------------------------------------------- 空闲墨戏 */

  private handleActivity = (): void => {
    this.noteActivity()
  }

  private handleVisibilityChange = (): void => {
    const hidden = document.visibilityState === 'hidden'
    this.carol?.handleVisibilityChange(hidden)
    if (!hidden) {
      this.lastActivityAt = performance.now()
      this.syncResolvedTheme()
      if (this.cameraLive) void this.requestWakeLock()
    } else {
      this.wakeLock.forget()
    }
  }

  private noteActivity(): void {
    this.lastActivityAt = performance.now()
    if (this.demoActive) this.stopDemo()
  }

  private tickIdle = (): void => {
    if (this.disposed) return
    const now = performance.now()
    this.themeTickCounter += 1
    if (this.themeTickCounter >= 30) {
      this.themeTickCounter = 0
      this.syncResolvedTheme()
    }
    if (document.visibilityState === 'hidden') {
      if (this.demoActive) this.stopDemo()
      return
    }
    if (this.demoActive) {
      if (now >= this.demoNextAt) this.advanceDemo(now)
      return
    }
    const shouldStart = shouldStartDemo(now, this.lastActivityAt, {
      visible: true,
      cameraLive: this.cameraLive,
      paused: this.idlePaused,
      demoEnabled: this.demoEnabled,
    })
    if (shouldStart) this.startDemo(now)
  }

  private startDemo(now: number): void {
    this.demoActive = true
    this.demoIndex = 0
    this.patchUi({ demo: true })
    this.showToast('墨戏 · 空闲自动演示中，任何操作即停', 'ink', DEFAULT_TOAST_MS)
    this.runDemoStep(demoStepAt(this.demoIndex))
    this.demoIndex += 1
    this.demoNextAt = now + IDLE_DEMO_STEP_MS
  }

  private advanceDemo(now: number): void {
    this.runDemoStep(demoStepAt(this.demoIndex))
    this.demoIndex += 1
    this.demoNextAt = now + IDLE_DEMO_STEP_MS
  }

  private runDemoStep(step: DemoStep): void {
    switch (step.kind) {
      case 'morph':
        this.applyMorph(step.value)
        break
      case 'form':
        if (step.form === 'tree') this.returnToTree()
        else this.setForm(step.form)
        break
      case 'tornado':
        if (step.on) this.setForm('tornado')
        else this.returnToTree()
        break
    }
  }

  private stopDemo(): void {
    if (!this.demoActive) return
    this.demoActive = false
    this.demoIndex = 0
    this.patchUi({ demo: false })
    this.scene.setMorphTarget(0)
    this.patchUi({ morphTarget: 0, pending: this.scene.hasPendingForm() })
  }

  toggleDemoEnabled(): void {
    this.demoEnabled = !this.demoEnabled
    this.lastActivityAt = performance.now()
    if (!this.demoEnabled) this.stopDemo()
    this.patchUi({ demoEnabled: this.demoEnabled })
    this.showToast(
      this.demoEnabled ? '墨戏已开启 · 空闲 30 秒后自动演示' : '墨戏已关闭',
      'ink',
      DEFAULT_TOAST_MS,
    )
  }

  toggleDemo(): void {
    this.toggleDemoEnabled()
  }

  setIdlePaused(paused: boolean): void {
    this.idlePaused = paused
    if (paused) this.stopDemo()
  }

  private drawOverlay(raw: Landmark[] | null): void {
    const canvas = this.overlay
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const width = Math.max(1, Math.round(rect.width))
    const height = Math.max(1, Math.round(rect.height))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    drawHandOverlay(canvas, raw, {
      width: this.video?.videoWidth || width,
      height: this.video?.videoHeight || height,
    })
  }

  /* --------------------------------------------------------------- 摄像头（含微信 Fast-Fail） */

  private failCameraFast(message: string): void {
    this.cameraLive = false
    this.cameraRequesting = false
    this.calibrating = false
    window.clearTimeout(this.calibrationTimer)
    this.calibrationTimer = 0
    highFreqStore.patch({ holdProgress: 0 })
    this.patchUi({
      camera: 'error',
      cameraError: message,
      cameraStatus: null,
      calibrating: false,
      gesture: 'unknown',
      gestureLabel: '待识别',
    })
    this.showToast(message, 'cinnabar', CINNABAR_TOAST_MS)
  }

  async toggleCamera(): Promise<void> {
    if (this.cameraRequesting) return
    if (this.cameraLive) {
      this.stopCamera()
      return
    }

    // 微信 <web-view> / 不安全上下文 / 缺失 getUserMedia：Fast-Fail 优先拦截，
    // 绝不弹出 37 MB 模型下载提示或调用 ensureTracker()
    const env = getHostEnvironment()
    this.hostEnv = env
    this.patchUi({
      inAppBrowser: env.inAppBrowser,
      isMiniProgram: env.isMiniProgram,
    })

    const isSecure = typeof window === 'undefined' ? false : window.isSecureContext
    const hasGetUserMedia =
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'

    if (env.isMiniProgram || !isSecure || !hasGetUserMedia) {
      let message: string
      if (env.isMiniProgram || env.inAppBrowser === '微信') {
        message =
          '微信 / 小程序内暂不支持摄像头手势，可直接用触屏点星星散墨、拆水墨礼盒、点亮降临历或制作贺卡；如需隔空手势，可点右上角「…」在系统浏览器中打开。'
      } else if (!isSecure) {
        message =
          '摄像头需在 HTTPS 或 localhost 安全环境启用；当前可直接触屏点星星散墨、拆水墨礼盒、点亮降临历或制作贺卡。'
      } else if (env.inAppBrowser) {
        message =
          `${env.inAppBrowser}内置浏览器暂不支持摄像头手势，可直接触屏点星星散墨、拆水墨礼盒或制作贺卡；也可在系统浏览器中打开。`
      } else {
        message =
          '当前浏览器未提供摄像头接口；可直接触屏点星星散墨、拆水墨礼盒、点亮降临历或制作贺卡。'
      }
      this.failCameraFast(message)
      return
    }

    if (!this.video) {
      this.failCameraFast('视频元素尚未就绪，请刷新页面后重试；或直接触屏游玩。')
      return
    }

    this.cameraRequesting = true
    this.patchUi({
      camera: 'requesting',
      cameraError: null,
      cameraStatus: '正在启动摄像头与手势模型…',
      calibrating: false,
    })
    if (!this.modelReady && !this.modelHintShown) {
      this.modelHintShown = true
      this.showToast(MODEL_DOWNLOAD_HINT, 'ink', 4500)
    }

    try {
      const tracker = await this.ensureTracker()
      await tracker.start(this.video)
      if (this.disposed) return

      this.cameraLive = true
      this.calibrating = true
      this.machine.reset()
      this.stopDemo()
      void this.requestWakeLock()

      window.clearTimeout(this.calibrationTimer)
      this.calibrationTimer = window.setTimeout(() => {
        if (!this.disposed) this.endCalibration()
      }, CALIBRATION_DURATION_MS)

      this.patchUi({
        camera: 'live',
        cameraError: null,
        cameraStatus: null,
        calibrating: true,
        modelReady: true,
        gesture: 'unknown',
        gestureLabel: '待识别',
      })
      this.syncResolvedTheme()
      this.showToast(
        '雪球已开启 · 举起手掌心朝向屏幕，张掌散墨、握拳凝形',
        'ink',
        4200,
      )
      if (this.debug) this.drawOverlay(null)
    } catch (error) {
      if (this.disposed) return
      const describe = this.trackerModule?.describeCameraError
      const baseMessage =
        error instanceof Error && error.message === 'media-devices-unavailable'
          ? '当前浏览器未提供摄像头接口，可直接触屏点星星散墨、拆水墨礼盒或制作贺卡。'
          : describe
            ? describe(error)
            : `摄像头启动失败：${error instanceof Error ? error.message : '未知错误'}`
      const message = this.hostEnv.inAppBrowser
        ? `${this.hostEnv.inAppBrowser}内暂不支持摄像头手势，可直接触屏点星星散墨、拆水墨礼盒或制作贺卡；也可点右上角「…」在系统浏览器中打开。`
        : `${baseMessage} 可直接触屏点星星散墨、拆水墨礼盒或制作贺卡。`
      this.tracker?.stop()
      this.releaseWakeLock()
      this.failCameraFast(message)
    } finally {
      this.cameraRequesting = false
    }
  }

  private stopCamera(): void {
    this.cameraLive = false
    this.calibrating = false
    window.clearTimeout(this.calibrationTimer)
    this.calibrationTimer = 0
    this.tracker?.stop()
    this.releaseWakeLock()
    this.lastLandmarks = null
    this.scene.updateHandLandmarks(null, 0)
    if (this.overlay) {
      const ctx = this.overlay.getContext('2d')
      ctx?.clearRect(0, 0, this.overlay.width, this.overlay.height)
    }
    highFreqStore.patch({ holdProgress: 0 })
    this.patchUi({
      camera: 'off',
      cameraError: null,
      cameraStatus: null,
      calibrating: false,
      gesture: 'unknown',
      gestureLabel: '待识别',
    })
    this.syncResolvedTheme()
  }

  private async requestWakeLock(): Promise<void> {
    if (this.disposed || !this.cameraLive) return
    await this.wakeLock.request()
  }

  private releaseWakeLock(): void {
    this.wakeLock.release()
  }

  /* --------------------------------------------------------------- 场景控制 */

  toggleRotateMode(): void {
    const next = !this.machine.rotateMode
    this.machine.setRotateMode(next)
    this.patchUi({ rotateMode: next })
  }

  toggleRotate(): void {
    this.toggleRotateMode()
  }

  toggleGestureEnabled(): void {
    const next = !this.machine.enabled
    this.machine.setEnabled(next)
    this.patchUi({ gestureEnabled: next })
  }

  toggleGestures(): void {
    this.toggleGestureEnabled()
  }

  setQuality(quality: Quality): void {
    this.scene.setQuality(quality)
    this.patchUi({ quality: this.scene.getQuality() })
  }

  cycleQuality(): void {
    const current = this.scene.getQuality()
    const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(current) + 1) % QUALITY_ORDER.length]
    this.setQuality(next)
  }

  setView(index: number): void {
    this.scene.setView(index)
    this.patchUi({ view: index })
  }

  resetCamera(): void {
    this.scene.resetCamera()
    this.patchUi({ view: 0 })
  }

  setForm(kind: Form | 'tornado'): void {
    this.machine.reset()
    if (kind === 'tornado') {
      this.scene.setForm('tree')
      this.scene.setTornado(true)
      this.patchUi({
        form: 'tree',
        tornado: true,
        morphTarget: this.scene.getMorphTarget(),
        pending: this.scene.hasPendingForm(),
      })
    } else if (kind === 'tree') {
      this.scene.setTornado(false)
      this.scene.setForm('tree')
      this.patchUi({
        form: 'tree',
        tornado: false,
        morphTarget: this.scene.getMorphTarget(),
        pending: this.scene.hasPendingForm(),
      })
    } else {
      this.scene.setTornado(false)
      this.scene.setForm(kind)
      this.patchUi({
        form: kind,
        tornado: false,
        morphTarget: this.scene.getMorphTarget(),
        pending: this.scene.hasPendingForm(),
      })
    }
  }

  setTornado(enabled: boolean): void {
    this.machine.reset()
    this.scene.setTornado(enabled)
    this.patchUi({
      form: this.scene.getForm(),
      tornado: this.scene.isTornado(),
      morphTarget: this.scene.getMorphTarget(),
      pending: this.scene.hasPendingForm(),
    })
  }

  toggleForm(kind: 'tornado' | 'ginger' | 'snow'): void {
    const active = kind === 'tornado' ? this.scene.isTornado() : this.scene.getForm() === kind
    if (active) this.returnToTree()
    else this.setForm(kind)
  }

  resetForm(): void {
    this.machine.reset()
    this.scene.resetForm()
    this.patchUi({
      form: 'tree',
      tornado: false,
      morphTarget: 0,
      pending: false,
    })
  }

  returnToTree(): void {
    this.machine.reset()
    this.scene.setTornado(false)
    this.scene.setForm('tree')
    this.patchUi({
      form: 'tree',
      tornado: false,
      morphTarget: this.scene.getMorphTarget(),
      pending: this.scene.hasPendingForm(),
    })
  }

  reset(): void {
    this.machine.reset()
    this.scene.resetForm()
    this.scene.resetCamera()
    highFreqStore.patch({ morph: 0, holdProgress: 0 })
    this.patchUi({
      view: 0,
      morphTarget: 0,
      pending: false,
      form: 'tree',
      tornado: false,
      gesture: 'unknown',
      gestureLabel: '待识别',
      actionLabel: null,
    })
  }

  private applyForm(kind: 'tornado' | 'ginger' | 'snow'): void {
    if (kind === 'tornado') {
      this.scene.setForm('tree')
      this.scene.setTornado(true)
      this.patchUi({ form: 'tree', tornado: true })
      return
    }
    this.scene.setTornado(false)
    this.scene.setForm(kind)
    this.patchUi({ form: kind, tornado: false })
  }

  toggleMorph(): void {
    this.machine.reset()
    this.applyMorph(this.scene.isAssembled() ? 1 : 0)
  }

  disperse(): void {
    this.machine.reset()
    this.applyMorph(1)
  }

  assemble(): void {
    this.machine.reset()
    this.applyMorph(0)
  }

  private applyMorph(value: 0 | 1): void {
    this.scene.setMorphTarget(value)
    this.patchUi({
      morphTarget: this.scene.getMorphTarget(),
      pending: this.scene.hasPendingForm(),
    })
  }

  toggleDebug(): void {
    this.debug = !this.debug
    this.patchUi({ debug: this.debug })
    if (!this.debug && this.overlay) {
      const ctx = this.overlay.getContext('2d')
      ctx?.clearRect(0, 0, this.overlay.width, this.overlay.height)
    }
  }

  togglePreviewHidden(): void {
    this.previewHidden = !this.previewHidden
    this.patchUi({ previewHidden: this.previewHidden })
  }

  togglePreview(): void {
    this.togglePreviewHidden()
  }

  skipIntro(): void {
    this.scene.skipIntro()
    this.patchUi({ introDone: true })
  }

  /* --------------------------------------------------------------- 圣诞贺卡取景 */

  getEffectiveDate(): Date {
    return this.effectiveDate
  }

  captureGreetingFrame(recapture = true): HTMLCanvasElement | null {
    if (!recapture && this.greetingFrame) return this.greetingFrame
    try {
      this.greetingFrame = this.scene.captureFrame(
        GREETING_CAPTURE_WIDTH,
        GREETING_CAPTURE_HEIGHT,
      )
      return this.greetingFrame
    } catch (error) {
      console.error('[ink-silent-night] greeting capture failed', error)
      this.showToast('贺卡取景失败，请稍后再试。', 'cinnabar', CINNABAR_TOAST_MS)
      return null
    }
  }

  /* --------------------------------------------------------------- 全屏 & 礼签通知 */

  async toggleFullscreen(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      this.showToast(
        '当前浏览器暂不支持全屏模式，可在礼签中隐藏提示或直接观赏。',
        'ink',
        DEFAULT_TOAST_MS,
      )
    }
  }

  private handleFullscreenChange = (): void => {
    this.patchUi({ fullscreen: Boolean(document.fullscreenElement) })
    window.setTimeout(() => this.scene.resizeNow(), 120)
  }

  showToast(
    message: string,
    tone: ToastTone = 'ink',
    durationMs = tone === 'cinnabar' ? CINNABAR_TOAST_MS : DEFAULT_TOAST_MS,
  ): void {
    this.toastSeq += 1
    this.patchUi({
      toast: { message, tone, key: this.toastSeq },
    })
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      if (!this.disposed) this.patchUi({ toast: null })
    }, durationMs)
  }

  dismissToast(): void {
    window.clearTimeout(this.toastTimer)
    this.toastTimer = 0
    this.patchUi({ toast: null })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    window.clearTimeout(this.toastTimer)
    window.clearTimeout(this.preloadTimer)
    window.clearTimeout(this.readyTimer)
    window.clearTimeout(this.actionTimer)
    window.clearTimeout(this.calibrationTimer)
    window.clearInterval(this.idleTimer)
    this.idleTimer = 0
    this.unsubscribeHostEnv?.()
    this.unsubscribeHostEnv = null
    this.releaseWakeLock()
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange)
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    window.removeEventListener('pointerdown', this.handleActivity)
    window.removeEventListener('keydown', this.handleActivity)
    window.removeEventListener('wheel', this.handleActivity)
    window.removeEventListener('touchstart', this.handleActivity)

    if (this.tracker) {
      this.tracker.onFrame = null
      this.tracker.onStatus = null
      this.tracker.dispose()
      this.tracker = null
    }
    if (this.carol) {
      this.carol.dispose()
      this.carol = null
    }
    this.scene.onIntroDone = null
    this.scene.onPick = null
    this.scene.onStatus = null
    this.scene.onFatal = null
    this.scene.dispose()
    this.greetingFrame = null
  }
}
