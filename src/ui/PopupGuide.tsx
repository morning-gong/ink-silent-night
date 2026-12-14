import { useEffect, useRef, useState } from 'react'

interface PopupGuideProps {
  open: boolean
  onClose: () => void
}

type GuideIllustrationId =
  | 'open'
  | 'fist'
  | 'pinch'
  | 'swipe'
  | 'one'
  | 'two'
  | 'three'
  | 'shortcuts'

interface GuidePage {
  id: GuideIllustrationId
  kicker: string
  title: string
  action: string
  summary: string
  detail: string
  tip: string
}

const GUIDE_PAGES: readonly GuidePage[] = [
  {
    id: 'open',
    kicker: '其一 · 手势一',
    title: '张开五指',
    action: '散墨成烟',
    summary: '五指自然张开、掌心朝向镜头，保持约 0.26 秒。',
    detail: '整棵水墨圣诞树散作漫天墨点，随视角缓缓铺展成一幅远山孤舟西湖山水；树顶星同时升华为一轮明月。',
    tip: '任何墨形或换形途中均可随时张掌散墨。',
  },
  {
    id: 'fist',
    kicker: '其二 · 手势二',
    title: '轻握成拳',
    action: '凝形归树',
    summary: '四指回收握拳，保持约 0.26 秒。',
    detail: '散开的山水墨韵重新聚拢成当前选中的墨形；若正在「先散墨、再换形」途中，会立即收拢成目标墨形。',
    tip: '手势偶发抖动时有宽限窗口，不必僵硬定格。',
  },
  {
    id: 'pinch',
    kicker: '其三 · 手势三',
    title: '拇指食指捏合',
    action: '推拉远近',
    summary: '拇指与食指指尖相捏，前后移动手掌或开合指距。',
    detail: '连续控制镜头推进与拉远（相当于滚轮 / 双指捏合缩放），细赏树梢金珠与降临历挂饰。',
    tip: '捏合期间会自动锁定，不会误触散墨或切视角。',
  },
  {
    id: 'swipe',
    kicker: '其四 · 手势四',
    title: '手掌轻滑',
    action: '切换视角',
    summary: '张掌左右或上下轻滑，迅速切换正视 / 侧视 / 俯视。',
    detail: '向右滑切入侧视，向左或向下回正视，向上滑切为俯视；若开启「旋转模式」，手掌移动改为连续环转镜头。',
    tip: '也可以随时用鼠标拖拽或单指触屏环转观赏。',
  },
  {
    id: 'one',
    kicker: '其五 · 手势五',
    title: '伸出一指',
    action: '卷起龙卷风',
    summary: '竖起食指，保持约 0.26 秒。',
    detail: '整棵墨树连同枝头金珠与降临历挂饰卷成一道旋转的墨雪漩涡；再次伸出一指（或按 0）即可归树。',
    tip: '也可直接点击树脚左侧朱砂丝带水墨礼盒。',
  },
  {
    id: 'two',
    kicker: '其六 · 手势六',
    title: '伸出二指',
    action: '凝成姜饼人',
    summary: '食指与中指并伸，保持约 0.26 秒。',
    detail: '墨色先散作烟岚，再凝成系着红绳、撒满白霜与糖豆的写意姜饼人挂饰，在雪风里轻轻摆荡。',
    tip: '也可点击树前中间的淡金丝带水墨礼盒。',
  },
  {
    id: 'three',
    kicker: '其七 · 手势七',
    title: '伸出三指',
    action: '落成雪花雨',
    summary: '食指、中指、无名指并伸，保持约 0.26 秒。',
    detail: '树身化为八十四片六角冰晶雪花，凝形片刻后随风纷纷飘落，与夜幕星光交织。',
    tip: '也可点击树前右侧的松烟青墨礼盒。',
  },
  {
    id: 'shortcuts',
    kicker: '其八 · 键盘与隐私',
    title: '全链路畅游与隐私说明',
    action: '触屏 / 键盘 / 降级',
    summary: '无需摄像头，触屏点击与键盘快捷键同样完整体验。',
    detail: '点树顶星散墨成月，点水墨礼盒切换墨形，点枝头 24 颗降临历挂饰赏当日联语，点右下信封制作双面圣诞贺卡。',
    tip: '摄像头视频帧仅在本机 MediaPipe WASM 内推理，绝不上传服务器。',
  },
]

function HandInkIllustration({ id }: { id: GuideIllustrationId }) {
  return (
    <svg className="popup-hand-svg" viewBox="0 0 180 150" aria-hidden>
      {/* 淡墨底晕 */}
      <circle cx="90" cy="76" r="54" fill="var(--ink-ghost)" />
      <circle cx="90" cy="76" r="42" fill="none" stroke="var(--line)" strokeDasharray="4 4" />

      {id === 'open' && (
        <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M68 118 C64 98, 60 88, 52 72" />
          <path d="M52 72 C46 60, 56 54, 62 66 L70 84" />
          <path d="M72 82 L68 38 C68 30, 77 30, 78 38 L82 76" />
          <path d="M84 74 L86 28 C86 20, 96 20, 96 28 L96 74" />
          <path d="M98 76 L106 34 C108 26, 117 28, 115 36 L108 79" />
          <path d="M110 82 L123 50 C126 43, 134 46, 131 54 L116 94 C112 108, 104 118, 96 122 L72 122 Z" />
          <path d="M40 36 L30 28 M140 36 L150 28 M90 14 L90 6" stroke="var(--cinnabar)" strokeWidth="1.8" />
        </g>
      )}

      {id === 'fist' && (
        <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M64 118 L60 82 C58 64, 68 56, 78 58 L106 58 C118 58, 124 68, 122 84 L114 118 Z" />
          <path d="M72 58 L72 78 M86 58 L86 78 M100 58 L100 78 M112 60 L112 78" />
          <path d="M62 84 C74 78, 92 78, 102 88" stroke="var(--cinnabar)" strokeWidth="2.2" />
          <circle cx="90" cy="40" r="5" fill="var(--gold)" stroke="none" opacity="0.85" />
        </g>
      )}

      {id === 'pinch' && (
        <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M64 120 L58 88 C56 76, 64 68, 72 70" />
          <path d="M60 84 C52 68, 60 52, 74 52" stroke="var(--cinnabar)" />
          <path d="M84 44 C76 44, 72 50, 74 54" stroke="var(--cinnabar)" />
          <circle cx="74" cy="53" r="4.5" fill="var(--gold)" stroke="none" />
          <path d="M84 44 C94 44, 96 58, 94 74 L112 74 C120 74, 124 84, 120 98 L112 120 Z" />
          <path d="M40 53 L56 53 M122 53 L138 53" stroke="var(--gold)" strokeWidth="1.8" />
        </g>
      )}

      {id === 'swipe' && (
        <g fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M74 116 L68 78 L72 40 C73 34, 80 34, 81 40 L84 70 L88 34 C89 28, 96 28, 97 34 L98 70 L105 38 C106 32, 113 34, 112 40 L108 74 L115 56 C117 50, 124 52, 122 58 L112 116 Z" />
          <path d="M32 72 L54 72 M40 65 L32 72 L40 79" stroke="var(--cinnabar)" strokeWidth="2" />
          <path d="M126 72 L148 72 M140 65 L148 72 L140 79" stroke="var(--cinnabar)" strokeWidth="2" />
        </g>
      )}

      {id === 'one' && (
        <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M72 118 L68 84 L74 28 C75 20, 86 20, 86 28 L88 74 L112 76 C120 78, 122 92, 114 118 Z" />
          <path d="M88 74 C98 72, 102 84, 94 90" />
          <path d="M68 92 C78 86, 92 86, 98 94" stroke="var(--cinnabar)" />
          <path d="M80 18 C72 12, 88 12, 80 6" stroke="var(--gold)" strokeWidth="1.6" />
        </g>
      )}

      {id === 'two' && (
        <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M68 118 L64 84 L68 30 C69 22, 79 22, 80 30 L84 74 L92 26 C94 18, 104 20, 102 28 L98 76 L114 82 C120 86, 120 98, 112 118 Z" />
          <path d="M66 90 C78 84, 92 86, 100 94" stroke="var(--cinnabar)" />
          <circle cx="88" cy="14" r="3" fill="var(--gold)" stroke="none" />
        </g>
      )}

      {id === 'three' && (
        <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M66 118 L62 84 L64 34 C65 26, 74 26, 75 34 L79 72 L85 24 C86 16, 96 16, 96 24 L96 72 L106 32 C108 24, 117 26, 115 34 L108 78 L118 88 C120 96, 118 106, 112 118 Z" />
          <path d="M64 90 C78 84, 94 86, 104 94" stroke="var(--cinnabar)" />
          <path d="M40 34 L46 34 M43 31 L43 37 M134 38 L140 38 M137 35 L137 41" stroke="var(--gold)" strokeWidth="1.6" />
        </g>
      )}

      {id === 'shortcuts' && (
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="34" y="34" width="112" height="78" rx="6" fill="var(--glass-bg)" />
          <rect x="46" y="48" width="20" height="18" rx="3" stroke="var(--cinnabar)" />
          <rect x="74" y="48" width="20" height="18" rx="3" />
          <rect x="102" y="48" width="32" height="18" rx="3" />
          <rect x="52" y="76" width="76" height="18" rx="3" stroke="var(--gold)" />
        </g>
      )}
    </svg>
  )
}

/**
 * 8 页立体翻页贺卡式操作指南（React.lazy 按需加载）：
 * 1–7 页对应七种手势及手绘水墨手型线稿；第 8 页为键盘快捷键、触屏与隐私降级说明。
 */
export default function PopupGuide({ open, onClose }: PopupGuideProps) {
  const [pageIndex, setPageIndex] = useState(0)
  const dialogRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        setPageIndex((i) => Math.min(GUIDE_PAGES.length - 1, i + 1))
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setPageIndex((i) => Math.max(0, i - 1))
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return

      const focusable = [
        ...dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      ]
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previousFocus.current?.focus()
    }
  }, [open, onClose])

  if (!open) return null

  const page = GUIDE_PAGES[pageIndex]
  const isLast = pageIndex === GUIDE_PAGES.length - 1

  return (
    <div
      className="guide-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        className="popup-guide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="popup-guide-title"
      >
        <header className="popup-guide-head">
          <div>
            <div className="popup-guide-kicker">立体折页 · POP-UP GUIDE</div>
            <h2 id="popup-guide-title">手势指南</h2>
          </div>
          <span className="popup-guide-counter">
            {pageIndex + 1} / {GUIDE_PAGES.length}
          </span>
          <button
            ref={closeRef}
            type="button"
            className="drawer-close"
            onClick={onClose}
            aria-label="关闭手势指南"
          >
            ×
          </button>
        </header>

        <div className="popup-card" key={page.id}>
          <div className="popup-card-art">
            <HandInkIllustration id={page.id} />
            <span className="popup-card-kicker">{page.kicker}</span>
          </div>

          <div className="popup-card-copy">
            <div className="popup-card-title-row">
              <h3>{page.title}</h3>
              <span className="popup-card-action">{page.action}</span>
            </div>
            <p className="popup-card-summary">{page.summary}</p>
            <p className="popup-card-detail">{page.detail}</p>

            {isLast ? (
              <dl className="popup-shortcuts">
                <div>
                  <dt><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></dt>
                  <dd>正视 / 侧视 / 俯视</dd>
                </div>
                <div>
                  <dt><kbd>T</kbd> <kbd>S</kbd> <kbd>N</kbd> <kbd>0</kbd></dt>
                  <dd>龙卷风 / 姜饼人 / 雪花雨 / 归树</dd>
                </div>
                <div>
                  <dt><kbd>Space</kbd></dt>
                  <dd>散墨 / 凝形</dd>
                </div>
                <div>
                  <dt><kbd>R</kbd> <kbd>G</kbd> <kbd>C</kbd> <kbd>F</kbd></dt>
                  <dd>旋转 / 手势 / 摄像头 / 全屏</dd>
                </div>
                <div>
                  <dt><kbd>H</kbd> / <kbd>P</kbd></dt>
                  <dd>指南 / 圣诞贺卡</dd>
                </div>
                <div>
                  <dt>空闲墨戏</dt>
                  <dd>30 秒无操作自动演示，触碰即停</dd>
                </div>
              </dl>
            ) : null}

            <p className="popup-card-tip">{page.tip}</p>
          </div>
        </div>

        <footer className="popup-guide-foot">
          <button
            type="button"
            className="ink-btn"
            disabled={pageIndex === 0}
            onClick={() => setPageIndex((i) => Math.max(0, i - 1))}
          >
            上一页
          </button>

          <div className="popup-dots" role="tablist" aria-label="指南页码">
            {GUIDE_PAGES.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={idx === pageIndex}
                aria-label={`第 ${idx + 1} 页：${item.title}`}
                className={`popup-dot ${idx === pageIndex ? 'on' : ''}`}
                onClick={() => setPageIndex(idx)}
              />
            ))}
          </div>

          {isLast ? (
            <button type="button" className="ink-btn primary" onClick={onClose}>
              收卷
            </button>
          ) : (
            <button
              type="button"
              className="ink-btn primary"
              onClick={() => setPageIndex((i) => Math.min(GUIDE_PAGES.length - 1, i + 1))}
            >
              下一页
            </button>
          )}
        </footer>
      </section>
    </div>
  )
}
