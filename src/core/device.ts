/**
 * 设备与宿主环境判定。
 *
 * 只做纯字符串 / 数值判断与安全动态读取，方便逻辑测试。
 * 这些判断决定两件影响手机与微信体验的事：
 *   1. 是否在页面打开时预取约 37 MB 的手势模型（移动端 / 内置浏览器 / 微信小程序绝不预取）；
 *   2. 是否处于微信 <web-view> 或其他内置浏览器中，需要提示用户降级或用系统浏览器打开。
 */

export type InAppBrowser = '微信' | 'QQ' | '微博' | '支付宝' | '钉钉' | null

/** 手机 / 平板，包括伪装成桌面 Safari 的 iPadOS */
export function isMobileDevice(userAgent: string, maxTouchPoints = 0): boolean {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return true
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1
}

/** 识别常见内置浏览器；它们的 WebView 往往拿不到摄像头权限 */
export function inAppBrowserName(userAgent: string): InAppBrowser {
  if (/MicroMessenger/i.test(userAgent)) return '微信'
  if (/\bQQ\//i.test(userAgent) || /QQBrowser/i.test(userAgent)) return 'QQ'
  if (/Weibo/i.test(userAgent)) return '微博'
  if (/AlipayClient/i.test(userAgent)) return '支付宝'
  if (/DingTalk/i.test(userAgent)) return '钉钉'
  return null
}

/**
 * 判断是否运行在微信小程序 <web-view> 中：
 * - `wxEnv === 'miniprogram'`（对应动态读取 `window.__wxjs_environment`）
 * - 或 UA 中包含 `miniProgram`
 */
export function isWeChatMiniProgram(userAgent: string, wxEnv?: string): boolean {
  if (wxEnv === 'miniprogram') return true
  return /miniProgram/i.test(userAgent)
}

/** 动态读取微信客户端注入的 `window.__wxjs_environment`（禁止启动期单次缓存） */
export function readWeChatMiniProgramEnv(): string | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const env = (window as { __wxjs_environment?: unknown }).__wxjs_environment
    return typeof env === 'string' ? env : undefined
  } catch {
    return undefined
  }
}

export interface NetworkHints {
  online: boolean
  saveData?: boolean
  /** navigator.connection.effectiveType，如 '4g' / '3g' / '2g' */
  effectiveType?: string
  /** navigator.deviceMemory（GB） */
  deviceMemory?: number
  /** navigator.hardwareConcurrency */
  hardwareConcurrency?: number
}

export interface HostEnvironment {
  isMobile: boolean
  inAppBrowser: InAppBrowser
  isMiniProgram: boolean
  canPreloadModel: boolean
}

/**
 * 只有桌面、普通浏览器、在线、非省流、网络与内存都够好时才在空闲时预取手势模型。
 * 微信小程序、内置浏览器、手机 / 平板、省流模式、3G 以下、低内存或双核设备一律按需加载：
 * 绝不在后台偷跑 37 MB 流量。
 */
export function shouldPreloadHandModel(
  userAgent: string,
  hints: NetworkHints,
  maxTouchPoints = 0,
  wxEnv?: string,
): boolean {
  if (!hints.online || hints.saveData) return false
  if (isWeChatMiniProgram(userAgent, wxEnv)) return false
  if (inAppBrowserName(userAgent) !== null) return false
  if (isMobileDevice(userAgent, maxTouchPoints)) return false
  if (hints.effectiveType && hints.effectiveType !== '4g') return false
  if (typeof hints.deviceMemory === 'number' && hints.deviceMemory < 4) return false
  if (typeof hints.hardwareConcurrency === 'number' && hints.hardwareConcurrency <= 2) return false
  return true
}

export function resolveHostEnvironment(
  userAgent: string,
  hints: NetworkHints,
  maxTouchPoints = 0,
  wxEnv?: string,
): HostEnvironment {
  const isMobile = isMobileDevice(userAgent, maxTouchPoints)
  const inAppBrowser = inAppBrowserName(userAgent)
  const isMiniProgram = isWeChatMiniProgram(userAgent, wxEnv)
  const canPreloadModel = shouldPreloadHandModel(userAgent, hints, maxTouchPoints, wxEnv)
  return {
    isMobile,
    inAppBrowser,
    isMiniProgram,
    canPreloadModel,
  }
}

export function readNavigatorNetworkHints(): NetworkHints {
  if (typeof navigator === 'undefined') {
    return { online: false }
  }
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
    deviceMemory?: number
  }
  return {
    online: nav.onLine !== false,
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
  }
}

/** 动态读取当前浏览器 / 微信宿主环境 */
export function getHostEnvironment(hints: NetworkHints = readNavigatorNetworkHints()): HostEnvironment {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0
  return resolveHostEnvironment(userAgent, hints, maxTouchPoints, readWeChatMiniProgramEnv())
}

/**
 * 监听 `WeixinJSBridgeReady` 事件，兼容微信异步注入 `__wxjs_environment` 的时序，
 * 在就绪后立即回传刷新后的 `HostEnvironment`。
 */
export function subscribeHostEnvironmentChange(
  onChange: (env: HostEnvironment) => void,
  hints?: NetworkHints,
): () => void {
  if (typeof document === 'undefined') return () => {}
  const handler = () => {
    onChange(getHostEnvironment(hints))
  }
  document.addEventListener('WeixinJSBridgeReady', handler)
  return () => {
    document.removeEventListener('WeixinJSBridgeReady', handler)
  }
}

/** 首次开启摄像头时的模型体积提示（模型 + wasm 合计约 37 MB） */
export const MODEL_DOWNLOAD_HINT =
  '首次开启摄像头需加载约 37 MB 手势模型（仅一次，之后会走浏览器缓存）。'
