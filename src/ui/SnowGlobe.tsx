import type { RefObject } from 'react'
import { useHighFreqSelector } from '../core/store'
import type { Experience } from '../core/experience'
import type { UiState } from '../core/types'
import { CAMERA_LABEL } from './labels'

interface SnowGlobeProps {
  ui: UiState
  sceneReady: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  overlayRef: RefObject<HTMLCanvasElement | null>
  invoke: (action: (experience: Experience) => void) => void
}

/**
 * 右侧雪球摄像头控件：
 * - 未开启时呈一枚精致的雪球图标按钮（>= 44×44px）；
 * - 点击开启后若处微信/受限环境，立即快失败并弹出朱砂礼签；
 * - 若成功开启，进入 3 秒入镜校准预览（提示「举起手，掌心朝向屏幕」），随后淡出缩回角落状态球。
 */
export default function SnowGlobe({
  ui,
  sceneReady,
  videoRef,
  overlayRef,
  invoke,
}: SnowGlobeProps) {
  const holdProgress = useHighFreqSelector((s) => s.holdProgress)
  const holdPercent = Math.round(holdProgress * 100)
  const isLive = ui.camera === 'live'
  const showCalibrating = isLive && ui.calibrating

  return (
    <div
      className={`snow-globe-shell ${showCalibrating ? 'calibrating' : ''} ${isLive ? 'live' : ''}`}
      data-camera={ui.camera}
    >
      {/* 摄像头校准预览窗（开启后 3 秒或检测到手即自动缩回） */}
      <div className={`snow-globe-preview ${showCalibrating ? 'open' : ''}`} aria-hidden={!showCalibrating}>
        <div className="snow-globe-video-frame">
          <video ref={videoRef} autoPlay playsInline muted />
          <canvas
            ref={overlayRef}
            className="snow-globe-landmarks"
            hidden={!(ui.debug && isLive)}
          />
          <div className="snow-globe-calibration-tip">
            <span>举起手，掌心朝向屏幕</span>
          </div>
        </div>
      </div>

      <div className="snow-globe-controls">
        <button
          type="button"
          className={`snow-globe-btn ${isLive ? 'live' : ''} ${ui.camera === 'error' ? 'error' : ''}`}
          onClick={() => invoke((exp) => void exp.toggleCamera())}
          disabled={!sceneReady || ui.camera === 'requesting'}
          aria-pressed={isLive}
          aria-busy={ui.camera === 'requesting'}
          aria-label={
            isLive
              ? `关闭手势摄像头（当前：${ui.gestureLabel}）`
              : ui.camera === 'requesting'
                ? '正在启动手势摄像头'
                : '开启雪球手势摄像头（快捷键 C）'
          }
          title={
            isLive
              ? '点击关闭摄像头（C）'
              : '雪球手势 · 点击开启隔空手势（C）'
          }
        >
          {/* 外圈保持进度环 */}
          <svg className="snow-globe-ring" viewBox="0 0 52 52" aria-hidden>
            <circle className="ring-track" cx="26" cy="26" r="23" pathLength={100} />
            <circle
              className="ring-fill"
              cx="26"
              cy="26"
              r="23"
              pathLength={100}
              strokeDasharray={`${isLive ? holdPercent : 0} 100`}
            />
          </svg>

          {/* 玻璃雪球内置迷你水墨雪树 */}
          <svg className="snow-globe-icon" viewBox="0 0 36 36" aria-hidden>
            <circle cx="18" cy="16" r="11.5" fill="var(--glass-bg)" stroke="currentColor" strokeWidth="1.5" />
            <path d="M18 8.5 L23 19 L13 19 Z" fill="var(--pine)" opacity="0.88" />
            <circle cx="18" cy="8" r="1.2" fill="var(--gold)" />
            <circle cx="13.5" cy="12" r="0.8" fill="currentColor" opacity="0.45" />
            <circle cx="22.5" cy="13.5" r="0.9" fill="currentColor" opacity="0.45" />
            <path d="M11.5 27.5 L24.5 27.5 L23 30.5 L13 30.5 Z" fill="currentColor" opacity="0.82" />
          </svg>

          <span className={`snow-globe-dot ${ui.camera}`} aria-hidden />
        </button>

        {isLive && (
          <div className="snow-globe-status-pill" aria-live="polite">
            <span>{ui.gesture === 'unknown' ? CAMERA_LABEL.live : ui.gestureLabel}</span>
            <button
              type="button"
              className={`snow-globe-debug-btn ${ui.debug ? 'on' : ''}`}
              onClick={() => invoke((exp) => exp.toggleDebug())}
              title={ui.debug ? '隐藏调试骨骼' : '显示调试骨骼'}
            >
              {ui.debug ? '隐骨' : '骨骼'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
