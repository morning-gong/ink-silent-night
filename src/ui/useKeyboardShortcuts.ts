import { useEffect, type RefObject } from 'react'
import type { Experience } from '../core/experience'

interface KeyboardShortcutOptions {
  drawerOpen: boolean
  guideOpen: boolean
  greetingOpen: boolean
  sceneError: boolean
  experienceRef: RefObject<Experience | null>
  onCloseDrawer: () => void
  onCloseGuide: () => void
  onToggleGuide: () => void
  openGreeting: () => void
}

/**
 * 主界面快捷键（与旧版 100% 兼容）：
 * - 1/2/3：正视 / 侧视 / 俯视（即使礼签抽屉收起时也照常可用）
 * - T/S/N/0：龙卷风 / 姜饼人 / 雪花雨 / 归树
 * - Space：散墨 / 凝形
 * - R/G/C/F：旋转模式 / 手势开关 / 摄像头 / 全屏
 * - H / ?：打开或关闭立体贺卡指南
 * - P：打开圣诞贺卡
 * - Esc：依次关闭贺卡 / 指南 / 礼签抽屉
 */
export function useKeyboardShortcuts({
  drawerOpen,
  guideOpen,
  greetingOpen,
  sceneError,
  experienceRef,
  onCloseDrawer,
  onCloseGuide,
  onToggleGuide,
  openGreeting,
}: KeyboardShortcutOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return
      }

      if (event.key === 'Escape') {
        if (guideOpen) {
          event.preventDefault()
          onCloseGuide()
          return
        }
        if (greetingOpen) {
          // Greeting 自己处理 Esc 与焦点回归
          return
        }
        if (drawerOpen) {
          event.preventDefault()
          onCloseDrawer()
          return
        }
      }

      if (greetingOpen) return

      if (event.key.toLowerCase() === 'h' || event.key === '?') {
        event.preventDefault()
        onToggleGuide()
        return
      }

      if (guideOpen) return
      if (sceneError) return

      const experience = experienceRef.current
      if (!experience) return

      switch (event.key.toLowerCase()) {
        case '1':
          experience.setView(0)
          break
        case '2':
          experience.setView(1)
          break
        case '3':
          experience.setView(2)
          break
        case 't':
          experience.toggleForm('tornado')
          break
        case 's':
          experience.toggleForm('ginger')
          break
        case 'n':
          experience.toggleForm('snow')
          break
        case '0':
          experience.returnToTree()
          break
        case ' ':
          event.preventDefault()
          experience.toggleMorph()
          break
        case 'r':
          experience.toggleRotateMode()
          break
        case 'g':
          experience.toggleGestureEnabled()
          break
        case 'c':
          void experience.toggleCamera()
          break
        case 'f':
          void experience.toggleFullscreen()
          break
        case 'p':
          void openGreeting()
          break
        default:
          break
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    drawerOpen,
    guideOpen,
    greetingOpen,
    sceneError,
    experienceRef,
    onCloseDrawer,
    onCloseGuide,
    onToggleGuide,
    openGreeting,
  ])
}
