import type { ResolvedTheme, ThemeOverride } from './types'

export interface ThemeContext {
  cameraLive: boolean
  isChristmasEve: boolean
  hour: number
}

/**
 * 根据覆写模式与实时上下文解析昼 / 夜主题：
 * - 手动指定 'day' / 'night' 时优先；
 * - 'auto' 下满足以下任一条件即切入夜墨主题：
 *   1. 摄像头处于实时手势识别中（cameraLive）
 *   2. 当日为 12 月 24 日平安夜（isChristmasEve）
 *   3. 本地时间为 18:00–05:59
 */
export function resolveTheme(override: ThemeOverride, ctx: ThemeContext): ResolvedTheme {
  if (override === 'day') return 'day'
  if (override === 'night') return 'night'
  if (ctx.cameraLive || ctx.isChristmasEve) return 'night'
  if (ctx.hour >= 18 || ctx.hour < 6) return 'night'
  return 'day'
}

export function parseThemeOverride(search: string): ThemeOverride | null {
  if (!search) return null
  const query = search.startsWith('?') ? search.slice(1) : search
  const raw = new URLSearchParams(query).get('theme')?.trim().toLowerCase()
  if (raw === 'day' || raw === 'night' || raw === 'auto') return raw
  return null
}

export const THEME_STORAGE_KEY = 'ink-silent-night:theme'

function getSafeLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function loadThemeOverride(
  storage?: Pick<Storage, 'getItem'> | null,
): ThemeOverride | null {
  try {
    const target = storage === undefined ? getSafeLocalStorage() : storage
    if (!target) return null
    const value = target.getItem(THEME_STORAGE_KEY)
    if (value === 'day' || value === 'night' || value === 'auto') return value
    return null
  } catch {
    return null
  }
}

export function saveThemeOverride(
  override: ThemeOverride,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const target = storage === undefined ? getSafeLocalStorage() : storage
    if (!target) return
    target.setItem(THEME_STORAGE_KEY, override)
  } catch {
    // 忽略无痕模式或禁存错误
  }
}
