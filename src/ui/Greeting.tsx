import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Experience } from '../core/experience'
import type { UiState } from '../core/types'
import { postMiniProgramMessage } from '../core/wechat'
import {
  GREETING_SHEET_HEIGHT,
  POSTCARD_HEIGHT,
  POSTCARD_WIDTH,
  composeGreetingBack,
  composeGreetingFront,
  composeGreetingSheet,
  coupletAt,
  getGreetingCouplets,
  greetingFilename,
  shareGreetingPng,
} from '../share/greeting'

type GreetingSide = 'front' | 'back' | 'sheet'

interface GreetingProps {
  open: boolean
  ui: UiState
  experienceRef: RefObject<Experience | null>
  onClose: () => void
}

function canvasToPng(canvas: HTMLCanvasElement): string | null {
  try {
    return canvas.toDataURL('image/png')
  } catch (error) {
    console.error('[ink-silent-night] greeting PNG encode failed', error)
    return null
  }
}

/**
 * 圣诞贺卡工坊（React.lazy 按需加载）：
 * - 支持正面（1800×1200）、背面（1800×1200）与正反合卷（1800×2440）切换预览；
 * - 收件人「致 ______」使用 `--font-serif` 系统宋体，联语使用 `--font-calligraphy` 书法子集；
 * - 预览区使用真实 `<img src={dataUrl} />` 以支持 iOS 微信长按保存，并支持 Web Share 与火漆盖印动画。
 */
export default function Greeting({
  open,
  ui,
  experienceRef,
  onClose,
}: GreetingProps) {
  const dialogRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const sceneFrameRef = useRef<HTMLCanvasElement | null>(null)

  const unlockedDays = useMemo(
    () => Array.from({ length: Math.min(24, Math.max(0, ui.advent.unlockedCount)) }, (_, i) => i + 1),
    [ui.advent.unlockedCount],
  )
  const couplets = useMemo(() => getGreetingCouplets(unlockedDays), [unlockedDays])

  const initialCoupletIndex = useMemo(() => {
    if (ui.advent.activeDay) {
      const found = couplets.findIndex((c) => c.day === ui.advent.activeDay)
      if (found >= 0) return found
    }
    return 0
  }, [couplets, ui.advent.activeDay])

  const [side, setSide] = useState<GreetingSide>('front')
  const [recipient, setRecipient] = useState('')
  const [coupletIndex, setCoupletIndex] = useState(initialCoupletIndex)
  const [captureVersion, setCaptureVersion] = useState(0)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [rendering, setRendering] = useState(false)
  const [sealing, setSealing] = useState(false)
  const [shareNote, setShareNote] = useState<string | null>(null)

  const currentCouplet = coupletAt(coupletIndex, couplets)
  const effectiveDate = experienceRef.current?.getEffectiveDate() ?? new Date()
  const filename = greetingFilename(effectiveDate)
  const collectedSet = useMemo(() => new Set(ui.advent.collectedDays), [ui.advent.collectedDays])

  useEffect(() => {
    setCoupletIndex(initialCoupletIndex)
  }, [initialCoupletIndex])

  useEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()

    // 打开时立即抽取一次当前三维帧
    const frame = experienceRef.current?.captureGreetingFrame(true) ?? null
    sceneFrameRef.current = frame
    setCaptureVersion((v) => v + 1)

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = [
        ...dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
  }, [open, onClose, experienceRef])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setRendering(true)

    const renderPreview = async () => {
      try {
        const theme = ui.resolvedTheme
        const frame = sceneFrameRef.current
        const date = experienceRef.current?.getEffectiveDate() ?? new Date()

        let canvas: HTMLCanvasElement
        if (side === 'front') {
          canvas = await composeGreetingFront({
            sceneCanvas: frame,
            theme,
            date,
          })
        } else if (side === 'back') {
          canvas = await composeGreetingBack({
            theme,
            recipient,
            couplet: currentCouplet,
            unlockedDays,
            date,
          })
        } else {
          canvas = await composeGreetingSheet({
            sceneCanvas: frame,
            theme,
            recipient,
            couplet: currentCouplet,
            unlockedDays,
            date,
          })
        }

        if (cancelled) return
        const url = canvasToPng(canvas)
        if (url) setPreviewUrl(url)
      } catch (error) {
        if (!cancelled) {
          console.error('[ink-silent-night] compose greeting failed', error)
          setShareNote('贺卡绘制遇到问题，请点击「重取画面」再试。')
        }
      } finally {
        if (!cancelled) setRendering(false)
      }
    }

    void renderPreview()
    return () => {
      cancelled = true
    }
  }, [
    open,
    side,
    recipient,
    currentCouplet,
    unlockedDays,
    ui.resolvedTheme,
    captureVersion,
    experienceRef,
  ])

  const handleRecapture = useCallback(() => {
    const frame = experienceRef.current?.captureGreetingFrame(true) ?? null
    sceneFrameRef.current = frame
    setCaptureVersion((v) => v + 1)
    setShareNote('已按当前三维视角重新取景。')
  }, [experienceRef])

  const triggerWaxSealStamp = useCallback(() => {
    setSealing(false)
    requestAnimationFrame(() => setSealing(true))
    experienceRef.current?.playSfx('seal')
    postMiniProgramMessage({
      type: 'ink-greeting',
      unlockedDays: ui.advent.collectedDays,
      couplet: {
        title: currentCouplet.title,
        first: currentCouplet.first,
        second: currentCouplet.second,
      },
    })
  }, [experienceRef, ui.advent.collectedDays, currentCouplet])

  const handleSealAndSave = useCallback(async () => {
    triggerWaxSealStamp()
    if (!previewUrl) return

    const res = await shareGreetingPng(previewUrl, filename, '墨境·圣诞贺卡')
    if (res.shared) {
      setShareNote('已调用系统分享面板送出贺卡。')
      return
    }
    if (res.aborted) {
      setShareNote('已盖印封缄，可长按图片或点「存为 PNG」保存。')
      return
    }
    // 浏览器不支持文件分享（如微信 WebView / 桌面浏览器）：自动触发下载并提示长按保存
    try {
      const link = document.createElement('a')
      link.href = previewUrl
      link.download = filename
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch {
      // 忽略程序化点击下载失败
    }
    setShareNote(
      ui.inAppBrowser || ui.isMiniProgram
        ? '已盖印封缄 · 若浏览器拦截自动下载，请直接长按上方贺卡图片保存到相册。'
        : '已盖印封缄并开始下载 PNG；移动端亦可直接长按贺卡图片保存。',
    )
  }, [triggerWaxSealStamp, previewUrl, filename, ui.inAppBrowser, ui.isMiniProgram])

  if (!open) return null

  const imgWidth = POSTCARD_WIDTH
  const imgHeight = side === 'sheet' ? GREETING_SHEET_HEIGHT : POSTCARD_HEIGHT

  return (
    <div
      className="greeting-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        className="greeting-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="greeting-title"
      >
        <header className="greeting-head">
          <div className="greeting-heading">
            <div className="greeting-kicker">落款成卷 · GREETING CARD</div>
            <h2 id="greeting-title">圣诞贺卡</h2>
            <p className="greeting-couplet-preview">
              {currentCouplet.first} · {currentCouplet.second}
              <span>{currentCouplet.title}</span>
            </p>
          </div>

          <div className="greeting-tabs" role="tablist" aria-label="贺卡版面">
            <button
              type="button"
              role="tab"
              aria-selected={side === 'front'}
              className={`ink-btn ${side === 'front' ? 'on' : ''}`}
              onClick={() => setSide('front')}
            >
              正面画框
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={side === 'back'}
              className={`ink-btn ${side === 'back' ? 'on' : ''}`}
              onClick={() => setSide('back')}
            >
              背面寄语
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={side === 'sheet'}
              className={`ink-btn ${side === 'sheet' ? 'on' : ''}`}
              onClick={() => setSide('sheet')}
            >
              正反合卷
            </button>
          </div>

          <button
            ref={closeRef}
            type="button"
            className="drawer-close"
            onClick={onClose}
            aria-label="关闭圣诞贺卡"
          >
            ×
          </button>
        </header>

        <div className="greeting-body">
          {/* 预览图区：始终渲染真实 <img>，确保 iOS 微信 WKWebView 支持长按图片保存 */}
          <figure className="greeting-figure">
            <div className="greeting-image-wrap">
              {previewUrl ? (
                <img
                  className="greeting-image"
                  src={previewUrl}
                  alt={`圣诞贺卡${side === 'front' ? '正面' : side === 'back' ? '背面' : '正反合卷'}：${currentCouplet.first}，${currentCouplet.second}`}
                  width={imgWidth}
                  height={imgHeight}
                  decoding="async"
                />
              ) : (
                <div className="greeting-placeholder" aria-busy="true">
                  正在研墨裱框…
                </div>
              )}

              {sealing && (
                <div
                  className="wax-seal-stamp"
                  aria-hidden
                  onAnimationEnd={() => setSealing(false)}
                >
                  <span>墨</span>
                </div>
              )}
            </div>

            <figcaption className="greeting-caption">
              <span>
                {imgWidth} × {imgHeight} · PNG {rendering ? '（更新中…）' : ''}
              </span>
              <span>长按图片可保存到相册 · 本机离线合成</span>
            </figcaption>
          </figure>

          {/* 右侧/下方寄语编辑区 */}
          <div className="greeting-editor">
            <label className="greeting-field">
              <span className="greeting-field-label">收件人题款</span>
              <div className="greeting-recipient-row">
                <span className="greeting-zhi" aria-hidden>
                  致
                </span>
                <input
                  type="text"
                  className="greeting-recipient-input"
                  value={recipient}
                  maxLength={18}
                  placeholder="挚友（宋体输入）"
                  onChange={(event) => setRecipient(event.target.value)}
                  aria-label="收件人姓名"
                />
              </div>
            </label>

            <div className="greeting-field">
              <div className="greeting-field-head">
                <span className="greeting-field-label">
                  联语选用（经典 4 联 + 已解锁 {unlockedDays.length} 联）
                </span>
              </div>
              <div className="greeting-couplet-list" role="listbox" aria-label="联语选择">
                {couplets.map((item, idx) => {
                  const selected = idx === coupletIndex
                  const isCollected = item.day !== undefined && collectedSet.has(item.day)
                  return (
                    <button
                      key={`${item.title}-${item.day ?? 'classic'}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`greeting-couplet-item ${selected ? 'on' : ''}`}
                      onClick={() => setCoupletIndex(idx)}
                    >
                      <span className="couplet-item-title">
                        {item.day ? `12/${item.day} · ${item.title}` : `经典 · ${item.title}`}
                        {isCollected && <em>已赏</em>}
                      </span>
                      <span className="couplet-item-lines">
                        {item.first} · {item.second}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {shareNote && (
              <p className="greeting-share-note" role="status">
                {shareNote}
              </p>
            )}
          </div>
        </div>

        <footer className="greeting-actions">
          <button
            type="button"
            className="ink-btn"
            onClick={handleRecapture}
            title="按当前三维镜头重新取景"
          >
            重取画面
          </button>
          <button
            type="button"
            className="ink-btn"
            onClick={() => setCoupletIndex((i) => (i + 1) % couplets.length)}
          >
            换一题
          </button>
          {previewUrl && (
            <a
              className="ink-btn greeting-download"
              href={previewUrl}
              download={filename}
              onClick={triggerWaxSealStamp}
            >
              存为 PNG
            </a>
          )}
          <button
            type="button"
            className="ink-btn primary greeting-seal-btn"
            disabled={!previewUrl || rendering}
            onClick={() => void handleSealAndSave()}
          >
            封缄保存
          </button>
          <button type="button" className="ink-btn" onClick={onClose}>
            收卷
          </button>
        </footer>
      </section>
    </div>
  )
}
