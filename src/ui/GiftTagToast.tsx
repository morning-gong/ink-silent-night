import type { ToastState } from '../core/types'

interface GiftTagToastProps {
  toast: ToastState | null
  onDismiss: () => void
}

/**
 * 飘过式礼签题字：统一反馈容器，替代旧版 toast / action-flash / gesture-badge。
 * 普通反馈使用宣纸水墨签（data-tone="ink"）；受限与错误提示使用朱砂签（data-tone="cinnabar"）。
 */
export default function GiftTagToast({ toast, onDismiss }: GiftTagToastProps) {
  if (!toast) return null

  return (
    <aside
      key={toast.key}
      className="gift-tag-toast"
      data-tone={toast.tone}
      role={toast.tone === 'cinnabar' ? 'alert' : 'status'}
      aria-live={toast.tone === 'cinnabar' ? 'assertive' : 'polite'}
    >
      <span className="gift-tag-toast-cord" aria-hidden />
      <div className="gift-tag-toast-body">
        <span className="gift-tag-toast-seal" aria-hidden>
          {toast.tone === 'cinnabar' ? '警' : '笺'}
        </span>
        <p className="gift-tag-toast-text">{toast.message}</p>
        <button
          type="button"
          className="gift-tag-toast-close"
          onClick={onDismiss}
          aria-label="关闭提示"
        >
          ×
        </button>
      </div>
    </aside>
  )
}
