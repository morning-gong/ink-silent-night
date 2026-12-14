import { useEffect, useRef } from 'react'
import type { Experience } from '../core/experience'
import type { Quality, ThemeOverride, UiState } from '../core/types'
import { QUALITY_LABEL, THEME_LABEL, VIEW_SHORT_LABEL } from './labels'

interface GiftTagProps {
  open: boolean
  ui: UiState
  sceneReady: boolean
  sceneAvailable: boolean
  onToggleOpen: () => void
  onClose: () => void
  onOpenGuide: () => void
  onOpenGreeting: () => void
  invoke: (action: (experience: Experience) => void) => void
}

const VIEW_KEYS = ['1', '2', '3'] as const
const QUALITIES: readonly Quality[] = ['high', 'mid', 'low']
const THEMES: readonly ThemeOverride[] = ['auto', 'day', 'night']

function ViewThumbnail({ index }: { index: number }) {
  if (index === 0) {
    // 正视：正面树冠三角
    return (
      <svg className="view-thumb" viewBox="0 0 28 28" aria-hidden>
        <path d="M14 4 L22 21 L6 21 Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="14" y1="21" x2="14" y2="25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="14" cy="4" r="1.4" fill="var(--gold)" />
      </svg>
    )
  }
  if (index === 1) {
    // 侧视：侧锋枝影
    return (
      <svg className="view-thumb" viewBox="0 0 28 28" aria-hidden>
        <path d="M15 4 C19 10, 21 15, 22 21 L10 21 C12 15, 13 10, 15 4 Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M6 22 Q14 20 23 22" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
      </svg>
    )
  }
  // 俯视：同心年轮螺旋
  return (
    <svg className="view-thumb" viewBox="0 0 28 28" aria-hidden>
      <circle cx="14" cy="14" r="9" fill="none" stroke="currentColor" strokeWidth="1.3" opacity="0.65" />
      <circle cx="14" cy="14" r="5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="14" cy="14" r="1.7" fill="var(--gold)" />
    </svg>
  )
}

/**
 * 右上「致你」水墨礼签设置抽屉：
 * 收起态为垂挂朱砂红绳的水墨礼签（>= 44x44px，支持点击或向下轻拉展开）；
 * 展开态收拢三视图、墨形、主题、画质、降临历进度与指南入口。
 */
export default function GiftTag({
  open,
  ui,
  sceneReady,
  sceneAvailable,
  onToggleOpen,
  onClose,
  onOpenGuide,
  onOpenGreeting,
  invoke,
}: GiftTagProps) {
  const dragStartY = useRef<number | null>(null)
  const pulledOpen = useRef(false)
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (open) {
      closeBtnRef.current?.focus()
    }
  }, [open])

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    dragStartY.current = event.clientY
    pulledOpen.current = false
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (dragStartY.current === null || open || pulledOpen.current) return
    if (event.clientY - dragStartY.current >= 18) {
      pulledOpen.current = true
      dragStartY.current = null
      onToggleOpen()
    }
  }

  const handlePointerEnd = () => {
    dragStartY.current = null
  }

  const handleTriggerClick = () => {
    if (pulledOpen.current) {
      pulledOpen.current = false
      return
    }
    onToggleOpen()
  }

  const todayItem = ui.advent.todayDay

  return (
    <>
      <button
        type="button"
        className={`gift-tag-trigger ${open ? 'open' : ''}`}
        onClick={handleTriggerClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        aria-expanded={open}
        aria-controls="gift-tag-drawer"
        aria-label={open ? '收起致你设置抽屉' : '打开致你设置抽屉（视角、墨形与主题）'}
        title="致你 · 礼签设置（点击或下拉展开）"
      >
        <span className="gift-tag-cord" aria-hidden />
        <span className="gift-tag-card">
          <span className="gift-tag-hole" aria-hidden />
          <span className="gift-tag-calligraphy">致你</span>
        </span>
      </button>

      {open && (
        <div
          className="gift-drawer-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose()
          }}
        >
          <aside
            id="gift-tag-drawer"
            className="gift-drawer"
            role="dialog"
            aria-modal="false"
            aria-labelledby="gift-drawer-title"
          >
            <header className="gift-drawer-head">
              <div>
                <div className="gift-drawer-kicker">墨韵礼签 · SETTINGS</div>
                <h2 id="gift-drawer-title">致你</h2>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                className="drawer-close"
                onClick={onClose}
                aria-label="收起礼签抽屉"
              >
                ×
              </button>
            </header>

            <div className="gift-drawer-body">
              {/* 1. 视角（正视 / 侧视 / 俯视） */}
              <section className="drawer-section" aria-label="视角切换">
                <div className="drawer-section-head">
                  <h3>视角</h3>
                  <span>快捷键 1 / 2 / 3</span>
                </div>
                <div className="drawer-view-grid" role="group" aria-label="三视图">
                  {VIEW_SHORT_LABEL.map((label, index) => (
                    <button
                      key={label}
                      type="button"
                      className={`drawer-tile view-btn ${ui.view === index ? 'on' : ''}`}
                      data-view={index}
                      aria-pressed={ui.view === index}
                      disabled={!sceneReady}
                      onClick={() => invoke((exp) => exp.setView(index))}
                    >
                      <ViewThumbnail index={index} />
                      <span>{label}</span>
                      <kbd>{VIEW_KEYS[index]}</kbd>
                    </button>
                  ))}
                </div>
              </section>

              {/* 2. 墨形与聚散 */}
              <section className="drawer-section" aria-label="墨形切换">
                <div className="drawer-section-head">
                  <h3>墨形</h3>
                  <button
                    type="button"
                    className="ink-btn primary compact"
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.toggleMorph())}
                  >
                    {ui.morphTarget === 1 ? '凝形 · 归树' : '散墨 · 成烟'}
                  </button>
                </div>
                <div className="drawer-chip-grid form-group" role="group" aria-label="墨形选择">
                  <button
                    type="button"
                    className={`ink-btn ${ui.form === 'tree' && !ui.tornado ? 'on' : ''}`}
                    data-form="tree"
                    aria-pressed={ui.form === 'tree' && !ui.tornado}
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.returnToTree())}
                  >
                    树形 <kbd>0</kbd>
                  </button>
                  <button
                    type="button"
                    className={`ink-btn ${ui.tornado ? 'on' : ''}`}
                    data-form="tornado"
                    aria-pressed={ui.tornado}
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.toggleForm('tornado'))}
                  >
                    龙卷风 <kbd>T</kbd>
                  </button>
                  <button
                    type="button"
                    className={`ink-btn ${ui.form === 'ginger' ? 'on' : ''}`}
                    data-form="ginger"
                    aria-pressed={ui.form === 'ginger'}
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.toggleForm('ginger'))}
                  >
                    姜饼人 <kbd>S</kbd>
                  </button>
                  <button
                    type="button"
                    className={`ink-btn ${ui.form === 'snow' ? 'on' : ''}`}
                    data-form="snow"
                    aria-pressed={ui.form === 'snow'}
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.toggleForm('snow'))}
                  >
                    雪花雨 <kbd>N</kbd>
                  </button>
                </div>
              </section>

              {/* 3. 主题与画质 */}
              <section className="drawer-section" aria-label="主题与画质">
                <div className="drawer-section-head">
                  <h3>墨色主题</h3>
                  <span>当前：{ui.resolvedTheme === 'night' ? '夜墨' : '昼宣'}</span>
                </div>
                <div className="drawer-segmented" role="group" aria-label="主题模式">
                  {THEMES.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`ink-btn ${ui.themeOverride === mode ? 'on' : ''}`}
                      data-theme-override={mode}
                      aria-pressed={ui.themeOverride === mode}
                      onClick={() => invoke((exp) => exp.setThemeOverride(mode))}
                    >
                      {THEME_LABEL[mode]}
                    </button>
                  ))}
                </div>

                <div className="drawer-section-head drawer-subhead">
                  <h3>粒子画质</h3>
                  <span>低帧率自动调优</span>
                </div>
                <div className="drawer-segmented" role="group" aria-label="画质档位">
                  {QUALITIES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={`ink-btn ${ui.quality === q ? 'on' : ''}`}
                      data-quality-option={q}
                      aria-pressed={ui.quality === q}
                      disabled={!sceneReady}
                      onClick={() => invoke((exp) => exp.setQuality(q))}
                    >
                      {QUALITY_LABEL[q]}
                    </button>
                  ))}
                </div>
              </section>

              {/* 4. 交互开关 */}
              <section className="drawer-section" aria-label="互动设置">
                <div className="drawer-section-head">
                  <h3>互动与视角</h3>
                </div>
                <div className="drawer-chip-grid">
                  <button
                    type="button"
                    className={`ink-btn ${ui.rotateMode ? 'on' : ''}`}
                    aria-pressed={ui.rotateMode}
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.toggleRotateMode())}
                  >
                    旋转模式 <kbd>R</kbd>
                  </button>
                  <button
                    type="button"
                    className={`ink-btn ${ui.gestureEnabled ? 'on' : ''}`}
                    aria-pressed={ui.gestureEnabled}
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.toggleGestureEnabled())}
                  >
                    手势 {ui.gestureEnabled ? '开' : '关'} <kbd>G</kbd>
                  </button>
                  <button
                    type="button"
                    className={`ink-btn ${ui.demoEnabled ? 'on' : ''}`}
                    aria-pressed={ui.demoEnabled}
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.toggleDemoEnabled())}
                  >
                    墨戏 {ui.demoEnabled ? '开' : '关'}
                  </button>
                  <button
                    type="button"
                    className={`ink-btn ${ui.previewHidden ? 'on' : ''}`}
                    aria-pressed={ui.previewHidden}
                    onClick={() => invoke((exp) => exp.togglePreviewHidden())}
                  >
                    {ui.previewHidden ? '显示提示' : '隐藏提示'}
                  </button>
                  <button
                    type="button"
                    className={`ink-btn ${ui.fullscreen ? 'on' : ''}`}
                    disabled={!sceneAvailable}
                    onClick={() => invoke((exp) => void exp.toggleFullscreen())}
                  >
                    {ui.fullscreen ? '退出全屏' : '全屏'} <kbd>F</kbd>
                  </button>
                  <button
                    type="button"
                    className="ink-btn"
                    disabled={!sceneReady}
                    onClick={() => invoke((exp) => exp.reset())}
                  >
                    重置视角
                  </button>
                </div>
              </section>

              {/* 5. 降临历与工具入口 */}
              <section className="drawer-section" aria-label="降临历与贺卡">
                <div className="drawer-section-head">
                  <h3>降临历赏联</h3>
                  <span className="advent-count">
                    已赏 {ui.advent.collectedDays.length} / 24 联
                  </span>
                </div>
                <div className="drawer-chip-grid">
                  {todayItem !== null && (
                    <button
                      type="button"
                      className="ink-btn primary"
                      disabled={!sceneReady}
                      onClick={() => invoke((exp) => exp.openAdventDay(todayItem))}
                    >
                      点亮今日（12/{todayItem}）
                    </button>
                  )}
                  <button
                    type="button"
                    className="ink-btn"
                    onClick={() => {
                      onClose()
                      onOpenGuide()
                    }}
                  >
                    手势指南 <kbd>H</kbd>
                  </button>
                  <button
                    type="button"
                    className="ink-btn"
                    disabled={!sceneReady}
                    onClick={() => {
                      onClose()
                      onOpenGreeting()
                    }}
                  >
                    圣诞贺卡 <kbd>P</kbd>
                  </button>
                </div>
              </section>
            </div>

            <footer className="gift-drawer-foot">
              <p>
                隐私说明：摄像头手势推理与圣诞贺卡合成均在您的本机浏览器内完成，视频帧绝不上传服务器。
              </p>
            </footer>
          </aside>
        </div>
      )}
    </>
  )
}
