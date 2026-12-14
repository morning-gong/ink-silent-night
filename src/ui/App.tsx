import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Experience } from '../core/experience'
import { highFreqStore, uiStore, useHighFreqSelector, useUiState } from '../core/store'
import Bell from './Bell'
import Envelope from './Envelope'
import GiftTag from './GiftTag'
import GiftTagToast from './GiftTagToast'
import InkFallback from './InkFallback'
import Masthead from './Masthead'
import SnowGlobe from './SnowGlobe'
import { useKeyboardShortcuts } from './useKeyboardShortcuts'

const PopupGuide = lazy(() => import('./PopupGuide'))
const Greeting = lazy(() => import('./Greeting'))

const HINT_STORAGE_KEY = 'ink-silent-night:hinted'

type FirstHintStep = 'star' | 'gift' | 'done'

function readInitialHintStep(): FirstHintStep {
  try {
    if (typeof localStorage === 'undefined') return 'done'
    return localStorage.getItem(HINT_STORAGE_KEY) === '1' ? 'done' : 'star'
  } catch {
    return 'star'
  }
}

function persistHintDone(): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(HINT_STORAGE_KEY, '1')
  } catch {
    // 忽略无痕模式或存储受限
  }
}

export default function App() {
  const stageRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const experienceRef = useRef<Experience | null>(null)

  const ui = useUiState()
  const dispersed = useHighFreqSelector((s) => s.morph > 0.96)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [greetingOpen, setGreetingOpen] = useState(false)
  const [hintStep, setHintStep] = useState<FirstHintStep>(readInitialHintStep)

  const invoke = useCallback((action: (experience: Experience) => void) => {
    const experience = experienceRef.current
    if (experience) action(experience)
  }, [])

  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  const toggleDrawer = useCallback(() => setDrawerOpen((o) => !o), [])
  const closeGuide = useCallback(() => setGuideOpen(false), [])
  const toggleGuide = useCallback(() => setGuideOpen((o) => !o), [])
  const openGuide = useCallback(() => setGuideOpen(true), [])
  const openGreeting = useCallback(() => {
    if (experienceRef.current) setGreetingOpen(true)
  }, [])
  const closeGreeting = useCallback(() => setGreetingOpen(false), [])

  // 高频 morph 数值直接同步到 .stage[data-morph]，避免每帧触发全 React 树重渲染
  useEffect(() => {
    const syncMorphAttr = (morph: number) => {
      stageRef.current?.setAttribute('data-morph', morph.toFixed(3))
    }
    syncMorphAttr(highFreqStore.getSnapshot().morph)
    return highFreqStore.subscribe(() => {
      syncMorphAttr(highFreqStore.getSnapshot().morph)
    })
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let experience: Experience | null = null
    try {
      experience = new Experience({
        host,
        video: videoRef.current,
        overlay: overlayRef.current,
      })
      experienceRef.current = experience
      experience.start()
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : '三维渲染器初始化失败，原因未知。'
      console.error('[ink-silent-night] scene init failed', error)
      uiStore.patch({ ready: true, introDone: true, sceneError: message })
    }

    return () => {
      experience?.dispose()
      experienceRef.current = null
    }
  }, [])

  // 指南 / 贺卡 / 抽屉打开时暂停空闲墨戏
  useEffect(() => {
    experienceRef.current?.setIdlePaused(guideOpen || greetingOpen || drawerOpen)
  }, [guideOpen, greetingOpen, drawerOpen])

  // 首次轻提示自动演进：星 -> 礼盒 -> 完成
  useEffect(() => {
    if (hintStep === 'star' && ui.morphTarget === 1) {
      setHintStep('gift')
    } else if (hintStep === 'gift' && (ui.form !== 'tree' || ui.tornado)) {
      setHintStep('done')
      persistHintDone()
    }
  }, [hintStep, ui.morphTarget, ui.form, ui.tornado])

  const advanceHintFromStar = useCallback(() => {
    setHintStep('gift')
    invoke((exp) => exp.toggleMorph())
  }, [invoke])

  const dismissGiftHint = useCallback(() => {
    setHintStep('done')
    persistHintDone()
  }, [])

  useKeyboardShortcuts({
    drawerOpen,
    guideOpen,
    greetingOpen,
    sceneError: ui.sceneError !== null,
    experienceRef,
    onCloseDrawer: closeDrawer,
    onCloseGuide: closeGuide,
    onToggleGuide: toggleGuide,
    openGreeting,
  })

  const sceneAvailable = ui.sceneError === null
  const sceneReady = ui.ready && sceneAvailable
  const showHints = sceneReady && ui.introDone && !ui.previewHidden && !ui.fullscreen

  return (
    <div
      ref={stageRef}
      className={`stage ${ui.fullscreen ? 'immersive' : ''} ${ui.previewHidden ? 'hints-hidden' : ''}`}
      data-theme={ui.resolvedTheme}
      data-scene={sceneAvailable ? 'webgl' : 'fallback'}
      data-morph="0.000"
      data-dispersed={dispersed ? '1' : '0'}
      data-morph-target={ui.morphTarget}
      data-camera={ui.camera}
      data-morph-pending={ui.pending ? '1' : '0'}
      data-quality={ui.quality}
      data-form={ui.form}
      data-tornado={ui.tornado ? '1' : '0'}
      data-demo={ui.demo ? 'on' : 'off'}
      data-demo-enabled={ui.demoEnabled ? '1' : '0'}
      data-model-ready={ui.modelReady ? '1' : '0'}
      data-in-app={ui.inAppBrowser ?? 'none'}
      data-miniprogram={ui.isMiniProgram ? '1' : '0'}
      data-intro-done={ui.introDone ? '1' : '0'}
      data-audio={ui.audioEnabled ? 'on' : 'off'}
    >
      <div
        className="canvas-host"
        ref={hostRef}
        role="img"
        aria-label="三维水墨圣诞树：粒子聚成松树，树顶星辰、水墨礼盒与二十四日降临历挂饰环绕"
      />

      {ui.sceneError && (
        <InkFallback
          reason={ui.sceneError}
          theme={ui.resolvedTheme}
          onRetry={() => window.location.reload()}
        />
      )}

      <div className="grain" aria-hidden />
      <div className="vignette" aria-hidden />

      {/* 首次访问非阻塞轻提示 */}
      {showHints && hintStep === 'star' && (
        <button
          type="button"
          className="first-hint first-hint-star"
          onClick={advanceHintFromStar}
        >
          <span>★ 点星星，看墨雪散开</span>
        </button>
      )}
      {showHints && hintStep === 'gift' && (
        <button
          type="button"
          className="first-hint first-hint-gift"
          onClick={dismissGiftHint}
        >
          <span>✦ 拆开树下礼盒看看</span>
        </button>
      )}

      {/* 右上「致你」水墨礼签设置抽屉 */}
      <GiftTag
        open={drawerOpen}
        ui={ui}
        sceneReady={sceneReady}
        sceneAvailable={sceneAvailable}
        onToggleOpen={toggleDrawer}
        onClose={closeDrawer}
        onOpenGuide={openGuide}
        onOpenGreeting={openGreeting}
        invoke={invoke}
      />

      {/* 右侧雪球摄像头控件 */}
      {sceneAvailable && (
        <SnowGlobe
          ui={ui}
          sceneReady={sceneReady}
          videoRef={videoRef}
          overlayRef={overlayRef}
          invoke={invoke}
        />
      )}

      {/* 飘过式礼签通知 */}
      <GiftTagToast
        toast={ui.toast}
        onDismiss={() => invoke((exp) => exp.dismissToast())}
      />

      {/* 底部居中横排标题 */}
      <Masthead
        introDone={ui.introDone}
        dispersed={dispersed}
        demo={ui.demo}
        statusText={ui.advent.statusText}
        hidden={ui.previewHidden || ui.fullscreen}
      />

      {/* 左下水墨铃铛（音乐开关） */}
      <Bell
        audioEnabled={ui.audioEnabled}
        bellSwingAt={ui.bellSwingAt}
        onToggle={() => invoke((exp) => void exp.toggleAudio())}
      />

      {/* 右下水墨信封（圣诞贺卡工坊） */}
      <Envelope
        disabled={!sceneReady}
        open={greetingOpen}
        onOpen={openGreeting}
      />

      {/* 读屏与键盘/自动化无障碍三维场景触发器 */}
      <div className="sr-only" role="region" aria-label="三维场景快捷无障碍操作">
        <button
          type="button"
          disabled={!sceneReady}
          onClick={() => invoke((exp) => exp.toggleMorph())}
        >
          {ui.morphTarget === 1 ? '凝形' : '散墨'}
        </button>
        <button
          type="button"
          disabled={!sceneReady}
          onClick={() => invoke((exp) => exp.toggleForm('tornado'))}
        >
          龙卷风
        </button>
        <button
          type="button"
          disabled={!sceneReady}
          onClick={() => invoke((exp) => exp.toggleForm('ginger'))}
        >
          姜饼人
        </button>
        <button
          type="button"
          disabled={!sceneReady}
          onClick={() => invoke((exp) => exp.toggleForm('snow'))}
        >
          雪花雨
        </button>
        <button
          type="button"
          disabled={!sceneReady}
          onClick={() => invoke((exp) => exp.returnToTree())}
        >
          归树
        </button>
        {ui.advent.todayDay !== null && (
          <button
            type="button"
            disabled={!sceneReady}
            onClick={() => invoke((exp) => exp.openAdventDay(ui.advent.todayDay!))}
          >
            今日降临历挂饰
          </button>
        )}
      </div>

      {/* 初次加载遮罩 */}
      <div className={`loading ${ui.ready ? 'hidden' : ''}`} aria-live="polite">
        <div className="inner">
          <div className="ink-drop" />
          <div className="label">研墨中</div>
        </div>
      </div>

      {/* 按需懒加载弹窗：立体贺卡指南 & 圣诞贺卡工坊 */}
      {guideOpen && (
        <Suspense fallback={null}>
          <PopupGuide open onClose={closeGuide} />
        </Suspense>
      )}
      {greetingOpen && (
        <Suspense fallback={null}>
          <Greeting
            open
            ui={ui}
            experienceRef={experienceRef}
            onClose={closeGreeting}
          />
        </Suspense>
      )}
    </div>
  )
}
