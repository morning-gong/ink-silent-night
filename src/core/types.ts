import type { HandPose } from '../gesture/classify'
import type { InAppBrowser } from './device'

export type CameraState = 'idle' | 'requesting' | 'live' | 'off' | 'error'

/** 墨形：树、姜饼人挂饰、雪花雨。龙卷风不改变墨形，只是把树卷起来 */
export type Form = 'tree' | 'ginger' | 'snow'

/** 粒子质量档位 */
export type Quality = 'high' | 'mid' | 'low'

export type ThemeOverride = 'auto' | 'day' | 'night'
export type ResolvedTheme = 'day' | 'night'

export type ToastTone = 'ink' | 'cinnabar'

export interface ToastState {
  message: string
  tone: ToastTone
  key: number
}

export interface AdventUiState {
  month: number
  day: number
  unlockedCount: number
  todayDay: number | null
  isChristmasEve: boolean
  showCountdown: boolean
  daysUntilEve: number
  statusText: string
  collectedDays: number[]
  activeDay: number | null
}

/** 高频状态（每帧 / 手势帧更新，仅订阅方局部刷新） */
export interface HighFreqState {
  morph: number
  holdProgress: number
  fps: number
}

export const INITIAL_HIGH_FREQ: HighFreqState = {
  morph: 0,
  holdProgress: 0,
  fps: 60,
}

/** 低频 UI 状态（仅在交互、状态跃迁、主题变化时更新） */
export interface UiState {
  ready: boolean
  introDone: boolean
  /** WebGL / 渲染器初始化失败时的降级原因；null 表示三维场景可用 */
  sceneError: string | null
  camera: CameraState
  cameraError: string | null
  /** 摄像头 / 模型加载过程中的临时状态文案 */
  cameraStatus: string | null
  /** 摄像头开启后的 3 秒入镜校准状态 */
  calibrating: boolean
  /** 手势模型是否已经载入（移动端按需加载，首屏为 false） */
  modelReady: boolean
  /** 微信 / QQ 等内置浏览器名称，null 表示普通浏览器 */
  inAppBrowser: InAppBrowser
  /** 是否处于微信小程序 web-view 环境 */
  isMiniProgram: boolean
  gesture: HandPose
  gestureLabel: string
  quality: Quality
  rotateMode: boolean
  gestureEnabled: boolean
  debug: boolean
  previewHidden: boolean
  view: number
  /** 当前墨形：树 / 姜饼人 / 雪花雨 */
  form: Form
  /** 树是否在龙卷风里转 */
  tornado: boolean
  /** 目标形态：0 = 凝形，1 = 散墨；用于按钮文案即时反馈 */
  morphTarget: 0 | 1
  /** 是否正处于「先散墨、再换形」的过渡中 */
  pending: boolean
  /** 最近一次手势动作的文案，如「散墨」「凝形」「龙卷风」 */
  actionLabel: string | null
  /** 动作触发时刻，用作动画重播的 key */
  actionAt: number
  /** 空闲墨戏是否正在演示 */
  demo: boolean
  /** 用户是否允许空闲墨戏 */
  demoEnabled: boolean
  themeOverride: ThemeOverride
  resolvedTheme: ResolvedTheme
  audioEnabled: boolean
  advent: AdventUiState
  toast: ToastState | null
  bellSwingAt: number
  fullscreen: boolean
}

export const INITIAL_UI: UiState = {
  ready: false,
  introDone: false,
  sceneError: null,
  camera: 'idle',
  cameraError: null,
  cameraStatus: null,
  calibrating: false,
  modelReady: false,
  inAppBrowser: null,
  isMiniProgram: false,
  gesture: 'unknown',
  gestureLabel: '待识别',
  quality: 'high',
  rotateMode: false,
  gestureEnabled: true,
  debug: false,
  previewHidden: false,
  view: 0,
  form: 'tree',
  tornado: false,
  morphTarget: 0,
  pending: false,
  actionLabel: null,
  actionAt: 0,
  demo: false,
  demoEnabled: true,
  themeOverride: 'auto',
  resolvedTheme: 'day',
  audioEnabled: false,
  advent: {
    month: 12,
    day: 1,
    unlockedCount: 1,
    todayDay: 1,
    isChristmasEve: false,
    showCountdown: true,
    daysUntilEve: 23,
    statusText: '距平安夜还有 23 天',
    collectedDays: [],
    activeDay: null,
  },
  toast: null,
  bellSwingAt: 0,
  fullscreen: false,
}
