interface EnvelopeProps {
  disabled: boolean
  open: boolean
  onOpen: () => void
}

/**
 * 右下角水墨信封：点击或按 P 抽取当前三维画面，打开正反双面圣诞贺卡工坊。
 */
export default function Envelope({ disabled, open, onOpen }: EnvelopeProps) {
  return (
    <button
      type="button"
      className="corner-ornament envelope-btn"
      onClick={onOpen}
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-keyshortcuts="P"
      aria-label="打开圣诞贺卡工坊（快捷键 P）"
      title="题字寄情 · 制作圣诞贺卡（P）"
    >
      <svg className="ornament-svg" viewBox="0 0 48 48" aria-hidden>
        <rect
          x="7"
          y="12"
          width="34"
          height="24"
          rx="2.5"
          fill="var(--glass-bg)"
          stroke="currentColor"
          strokeWidth="1.9"
        />
        <path
          d="M8 14 L24 26 L40 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M8 34 L18 24 M40 34 L30 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          opacity="0.45"
        />
        {/* 朱砂小火漆印 */}
        <circle cx="24" cy="26" r="4.2" fill="var(--cinnabar)" />
        <circle cx="24" cy="26" r="2.1" fill="none" stroke="var(--gold-glow)" strokeWidth="0.9" opacity="0.8" />
      </svg>
      <span className="corner-label">贺卡</span>
    </button>
  )
}
