import { useEffect, useState } from 'react'

interface BellProps {
  audioEnabled: boolean
  bellSwingAt: number
  onToggle: () => void
}

/**
 * 左下角水墨铃铛：点击开关 WebAudio 古筝编钟圣诞乐声（默认关闭）；
 * 每次场景交互触发轻摇动画。
 */
export default function Bell({ audioEnabled, bellSwingAt, onToggle }: BellProps) {
  const [swinging, setSwinging] = useState(false)

  useEffect(() => {
    if (!bellSwingAt) return
    setSwinging(true)
    const timer = window.setTimeout(() => setSwinging(false), 950)
    return () => window.clearTimeout(timer)
  }, [bellSwingAt])

  return (
    <button
      type="button"
      className={`corner-ornament bell-btn ${audioEnabled ? 'on' : ''} ${swinging ? 'swinging' : ''}`}
      onClick={onToggle}
      aria-pressed={audioEnabled}
      aria-label={audioEnabled ? '关闭圣诞音乐与音效' : '开启圣诞音乐与音效'}
      title={audioEnabled ? '点击静音圣诞乐声' : '点击聆听《平安夜》与《铃儿响叮当》'}
    >
      <svg className="ornament-svg" viewBox="0 0 48 48" aria-hidden>
        {/* 红绳与松枝微饰 */}
        <path
          d="M24 4 L24 10"
          stroke="var(--cinnabar)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M17 11 C20 8, 28 8, 31 11"
          fill="none"
          stroke="var(--pine)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* 墨韵铃身 */}
        <path
          d="M24 11 C17 11, 14 17, 13 25 C12.4 29.5, 10.5 32.5, 9 34 L39 34 C37.5 32.5, 35.6 29.5, 35 25 C34 17, 31 11, 24 11 Z"
          fill="var(--glass-bg)"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        {/* 飞白高光与铃舌 */}
        <path
          d="M18 18 C17 21, 16.5 25, 15.5 29"
          fill="none"
          stroke="var(--gold)"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.72"
        />
        <circle
          cx="24"
          cy="37.2"
          r="2.8"
          fill={audioEnabled ? 'var(--cinnabar)' : 'var(--gold)'}
        />
        {/* 开启时的声波纹 */}
        {audioEnabled && (
          <g className="bell-waves" fill="none" stroke="var(--gold)" strokeWidth="1.5" strokeLinecap="round">
            <path d="M8 21 C6 24, 6 28, 8 31" />
            <path d="M40 21 C42 24, 42 28, 40 31" />
          </g>
        )}
      </svg>
      <span className="corner-label">{audioEnabled ? '乐声开' : '铃声'}</span>
    </button>
  )
}
