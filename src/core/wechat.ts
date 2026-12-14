import { isWeChatMiniProgram, readWeChatMiniProgramEnv } from './device'

export interface WeChatMiniProgramBridge {
  postMessage?: (options: { data: unknown }) => void
  getEnv?: (callback: (res: { miniprogram?: boolean }) => void) => void
  navigateBack?: (options?: { delta?: number }) => void
}

export interface WeChatGlobal {
  miniProgram?: WeChatMiniProgramBridge
}

declare global {
  interface Window {
    __wxjs_environment?: string
    wx?: WeChatGlobal
  }
}

export type WeChatMiniProgramMessage =
  | {
      type: 'ink-greeting'
      unlockedDays: number[]
      couplet: { title: string; first: string; second: string }
    }
  | {
      type: 'ink-advent'
      day: number
      unlockedCount: number
      collectedDays: number[]
    }

export function getMiniProgramBridge(): WeChatMiniProgramBridge | null {
  if (typeof window === 'undefined') return null
  try {
    return window.wx?.miniProgram ?? null
  } catch {
    return null
  }
}

export function isMiniProgramEnv(): boolean {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  return isWeChatMiniProgram(userAgent, readWeChatMiniProgramEnv())
}

export function detectMiniProgramAsync(timeoutMs = 300): Promise<boolean> {
  if (isMiniProgramEnv()) return Promise.resolve(true)
  const bridge = getMiniProgramBridge()
  if (!bridge?.getEnv) return Promise.resolve(false)

  return new Promise((resolve) => {
    let settled = false
    const finish = (value: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    const timer = setTimeout(() => finish(isMiniProgramEnv()), timeoutMs)
    try {
      bridge.getEnv?.((res) => finish(Boolean(res?.miniprogram) || isMiniProgramEnv()))
    } catch {
      finish(false)
    }
  })
}

/**
 * 向微信小程序宿主发送轻量业务消息（贺卡生成 / 降临历点亮）。
 * 缺失 `wx.miniProgram` 时静默 no-op，绝不阻断 Web / H5 体验。
 */
export function postMiniProgramMessage(payload: WeChatMiniProgramMessage): boolean {
  const bridge = getMiniProgramBridge()
  if (!bridge?.postMessage) return false
  if (!isMiniProgramEnv()) return false
  try {
    bridge.postMessage({ data: payload })
    return true
  } catch {
    return false
  }
}
