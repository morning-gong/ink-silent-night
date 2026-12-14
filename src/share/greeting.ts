/**
 * 圣诞贺卡合成与分享（纯 2D Canvas + Web Share API 渐进降级）。
 *
 * - 支持正面画框（1800 × 1200）、背面寄语联语与双印章（1800 × 1200）、
 *   以及正反合卷长图（1800 × 2440，含 40px 折痕留白）。
 * - 绘制前自动等待 `document.fonts.ready` 与 `MaShanZhengSubset` 书法字体就绪。
 * - 收件人姓名等用户自由输入使用系统宋体/衬线体（--font-serif），避免超出子集缺字；
 *   固定标题、致字、联语、中文日期与印章文字使用书法字体子集。
 */

import { ADVENT_ITEMS } from '../core/advent'
import { CLASSIC_COUPLETS } from '../core/fontChars'
import type { ResolvedTheme } from '../core/types'

export interface Couplet {
  readonly first: string
  readonly second: string
  readonly title: string
  readonly day?: number
}

export const COUPLETS: readonly Couplet[] = CLASSIC_COUPLETS

export const POSTCARD_WIDTH = 1800
export const POSTCARD_HEIGHT = 1200
export const GREETING_FOLD_GAP = 40
export const GREETING_SHEET_HEIGHT = POSTCARD_HEIGHT * 2 + GREETING_FOLD_GAP // 2440

export interface PostcardSceneRect {
  x: number
  y: number
  width: number
  height: number
}

export const POSTCARD_SCENE: PostcardSceneRect = {
  x: 84,
  y: 96,
  width: 1160,
  height: 990,
}

export const CALLIGRAPHY_FONT =
  '"MaShanZhengSubset", "STKaiti", "KaiTi", "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif'
export const SERIF_FONT =
  '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", "Times New Roman", serif'
export const SANS_FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif'

const DIGITS = '〇一二三四五六七八九'

export interface GreetingFrontOptions {
  sceneCanvas?: CanvasImageSource | null
  captureDataUrl?: string | null
  theme?: ResolvedTheme
  date?: Date
  title?: string
  tagline?: string
}

export interface GreetingBackOptions {
  theme?: ResolvedTheme
  recipient?: string
  couplet?: Couplet
  coupletIndex?: number
  unlockedDays?: readonly number[]
  blessing?: string
  date?: Date
}

export interface GreetingSheetOptions extends GreetingFrontOptions, GreetingBackOptions {
  frontCanvas?: HTMLCanvasElement | null
  backCanvas?: HTMLCanvasElement | null
}

export interface ShareGreetingResult {
  shared: boolean
  aborted?: boolean
  fallbackDownload: boolean
}

export function verticalGlyphs(text: string): string[] {
  return [...text]
}

export function normalizeCoupletIndex(index: number, length = COUPLETS.length): number {
  const safeLen = Math.max(1, length)
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0
  return ((safe % safeLen) + safeLen) % safeLen
}

export function getGreetingCouplets(unlockedDays?: readonly number[]): Couplet[] {
  const base: Couplet[] = CLASSIC_COUPLETS.map((c) => ({ ...c }))
  if (!unlockedDays || unlockedDays.length === 0) return base

  const seen = new Set(base.map((c) => `${c.first}|${c.second}`))
  const sorted = Array.from(new Set(unlockedDays))
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 24)
    .sort((a, b) => a - b)

  for (const day of sorted) {
    const item = ADVENT_ITEMS.find((entry) => entry.day === day)
    if (!item) continue
    const key = `${item.first}|${item.second}`
    if (seen.has(key)) continue
    seen.add(key)
    base.push({
      first: item.first,
      second: item.second,
      title: item.title,
      day: item.day,
    })
  }
  return base
}

export function coupletAt(index: number, list: readonly Couplet[] = COUPLETS): Couplet {
  const safeList = list.length > 0 ? list : COUPLETS
  return safeList[normalizeCoupletIndex(index, safeList.length)]
}

function chineseNumber(value: number): string {
  if (value < 0 || value > 99) return String(value)
  if (value < 10) return DIGITS[value]
  const tens = Math.floor(value / 10)
  const ones = value % 10
  return `${tens === 1 ? '' : DIGITS[tens]}十${ones === 0 ? '' : DIGITS[ones]}`
}

function chineseYear(year: number): string {
  return String(year)
    .split('')
    .map((digit) => DIGITS[Number(digit)] ?? digit)
    .join('')
}

/** 例：2026-12-24 → 二〇二六年十二月二十四日 */
export function chineseDate(date: Date = new Date()): string {
  return `${chineseYear(date.getFullYear())}年${chineseNumber(date.getMonth() + 1)}月${chineseNumber(date.getDate())}日`
}

function formatYyyymmdd(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}${month}${day}`
}

/** 例：2026-12-24 → ink-silent-night-20261224.png */
export function postcardFilename(date: Date = new Date()): string {
  return `ink-silent-night-${formatYyyymmdd(date)}.png`
}

/** 圣诞贺卡导出文件名（与 postcardFilename 保持一致） */
export function greetingFilename(date: Date = new Date()): string {
  return postcardFilename(date)
}

/* ------------------------------------------------------------------ 字体与资源 */

export async function ensureFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts) return
  try {
    await document.fonts.ready
    if (typeof document.fonts.load === 'function') {
      await Promise.allSettled([
        document.fonts.load('48px "MaShanZhengSubset"'),
        document.fonts.load('64px "MaShanZhengSubset"'),
      ])
    }
  } catch {
    // 无字体加载接口或超时时安全回退至系统楷体/宋体
  }
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('贺卡画面载入失败'))
    img.src = dataUrl
  })
}

async function resolveImageSource(
  sceneCanvas?: CanvasImageSource | null,
  captureDataUrl?: string | null,
): Promise<CanvasImageSource | null> {
  if (sceneCanvas) return sceneCanvas
  if (captureDataUrl) {
    try {
      return await loadImage(captureDataUrl)
    } catch {
      return null
    }
  }
  return null
}

function getSourceDimensions(source: CanvasImageSource): { width: number; height: number } {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return {
      width: source.naturalWidth || source.width || 0,
      height: source.naturalHeight || source.height || 0,
    }
  }
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return {
      width: source.videoWidth || source.width || 0,
      height: source.videoHeight || source.height || 0,
    }
  }
  const sized = source as { width?: number | { baseVal?: { value: number } }; height?: number | { baseVal?: { value: number } } }
  const w = typeof sized.width === 'number' ? sized.width : sized.width?.baseVal?.value ?? 0
  const h = typeof sized.height === 'number' ? sized.height : sized.height?.baseVal?.value ?? 0
  return { width: w, height: h }
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  const { width: sw, height: sh } = getSourceDimensions(source)
  if (sw <= 0 || sh <= 0) {
    ctx.drawImage(source, dx, dy, dw, dh)
    return
  }
  const srcRatio = sw / sh
  const dstRatio = dw / dh
  let sx = 0
  let sy = 0
  let cropW = sw
  let cropH = sh

  if (srcRatio > dstRatio) {
    cropW = sh * dstRatio
    sx = (sw - cropW) * 0.5
  } else if (srcRatio < dstRatio) {
    cropH = sw / dstRatio
    sy = (sh - cropH) * 0.5
  }
  ctx.drawImage(source, sx, sy, cropW, cropH, dx, dy, dw, dh)
}

/* ------------------------------------------------------------------ 纸张与装饰 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return function random() {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Palette {
  paperStart: string
  paperMid: string
  paperEnd: string
  washA: string
  washB: string
  fiberBase: [number, number, number]
  grainBase: [number, number, number]
  borderOuter: string
  borderInner: string
  cornerAccent: string
  cornerGold: string
  matFill: string
  matShadow: string
  matBorder: string
  inkPrimary: string
  inkSecondary: string
  inkMuted: string
  cinnabar: string
  gold: string
  foldBg: string
  foldLine: string
}

function getThemePalette(theme: ResolvedTheme): Palette {
  if (theme === 'night') {
    return {
      paperStart: '#152033',
      paperMid: '#0f1726',
      paperEnd: '#090e18',
      washA: 'rgba(230, 201, 143, 0.045)',
      washB: 'rgba(130, 158, 198, 0.055)',
      fiberBase: [207, 216, 227],
      grainBase: [230, 201, 143],
      borderOuter: 'rgba(230, 201, 143, 0.34)',
      borderInner: 'rgba(207, 216, 227, 0.16)',
      cornerAccent: 'rgba(201, 84, 70, 0.52)',
      cornerGold: 'rgba(230, 201, 143, 0.42)',
      matFill: '#172236',
      matShadow: 'rgba(0, 0, 0, 0.56)',
      matBorder: 'rgba(230, 201, 143, 0.28)',
      inkPrimary: '#eef2f7',
      inkSecondary: '#cfd8e3',
      inkMuted: 'rgba(207, 216, 227, 0.68)',
      cinnabar: '#c95446',
      gold: '#e6c98f',
      foldBg: '#0a101b',
      foldLine: 'rgba(230, 201, 143, 0.32)',
    }
  }
  return {
    paperStart: '#faf6ec',
    paperMid: '#f3eee2',
    paperEnd: '#eae2d0',
    washA: 'rgba(156, 132, 94, 0.05)',
    washB: 'rgba(120, 118, 108, 0.04)',
    fiberBase: [94, 80, 56],
    grainBase: [76, 64, 44],
    borderOuter: 'rgba(63, 51, 36, 0.32)',
    borderInner: 'rgba(63, 51, 36, 0.16)',
    cornerAccent: 'rgba(163, 59, 46, 0.38)',
    cornerGold: 'rgba(168, 135, 63, 0.34)',
    matFill: '#fbf7ee',
    matShadow: 'rgba(48, 37, 22, 0.24)',
    matBorder: 'rgba(60, 50, 38, 0.3)',
    inkPrimary: '#211e19',
    inkSecondary: '#3d3830',
    inkMuted: 'rgba(80, 71, 58, 0.72)',
    cinnabar: '#a33b2e',
    gold: '#a8873f',
    foldBg: '#ece4d3',
    foldLine: 'rgba(63, 51, 36, 0.26)',
  }
}

export function paintXuanPaper(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ResolvedTheme,
  rand: () => number,
): void {
  const palette = getThemePalette(theme)
  const base = ctx.createLinearGradient(0, 0, width, height)
  base.addColorStop(0, palette.paperStart)
  base.addColorStop(0.52, palette.paperMid)
  base.addColorStop(1, palette.paperEnd)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, width, height)

  // 水渍 / 墨晕
  for (let i = 0; i < 20; i++) {
    const x = rand() * width
    const y = rand() * height
    const radius = 80 + rand() * 380
    const warm = rand() > 0.45
    const wash = ctx.createRadialGradient(x, y, 0, x, y, radius)
    wash.addColorStop(0, warm ? palette.washA : palette.washB)
    wash.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = wash
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()
  }

  // 纸纤维
  const [fr, fg, fb] = palette.fiberBase
  ctx.lineWidth = 0.8
  for (let i = 0; i < 2000; i++) {
    const x = rand() * width
    const y = rand() * height
    const length = 12 + rand() * 74
    const angle = rand() * Math.PI * 2
    ctx.strokeStyle = `rgba(${fr}, ${fg}, ${fb}, ${0.012 + rand() * 0.03})`
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length)
    ctx.stroke()
  }

  // 细颗粒 / 夜墨金粉
  const [gr, gg, gb] = palette.grainBase
  for (let i = 0; i < 4600; i++) {
    const x = rand() * width
    const y = rand() * height
    ctx.fillStyle = `rgba(${gr}, ${gg}, ${gb}, ${0.01 + rand() * 0.036})`
    ctx.fillRect(x, y, 1, 1)
  }
}

function drawFrameBorders(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  inner: number,
  palette: Palette,
): void {
  ctx.save()
  ctx.strokeStyle = palette.borderOuter
  ctx.lineWidth = 1.5
  ctx.strokeRect(inner - 8, inner - 8, width - inner * 2 + 16, height - inner * 2 + 16)

  ctx.strokeStyle = palette.borderInner
  ctx.lineWidth = 0.9
  ctx.strokeRect(inner + 1, inner + 1, width - inner * 2 - 2, height - inner * 2 - 2)

  // 四角回纹引线与金点
  const corners: Array<[number, number, number, number]> = [
    [inner + 10, inner + 10, 1, 1],
    [width - inner - 10, inner + 10, -1, 1],
    [inner + 10, height - inner - 10, 1, -1],
    [width - inner - 10, height - inner - 10, -1, -1],
  ]

  for (const [x, y, sx, sy] of corners) {
    ctx.strokeStyle = palette.cornerAccent
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x + sx * 26, y)
    ctx.lineTo(x, y)
    ctx.lineTo(x, y + sy * 26)
    ctx.stroke()

    ctx.strokeStyle = palette.cornerGold
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + sx * 14, y + sy * 8)
    ctx.lineTo(x + sx * 8, y + sy * 8)
    ctx.lineTo(x + sx * 8, y + sy * 14)
    ctx.stroke()
  }
  ctx.restore()
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  tracking: number,
  color: string,
  align: 'left' | 'center' | 'right' = 'left',
  weight = 400,
  font = SERIF_FONT,
): void {
  ctx.save()
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${weight} ${size}px ${font}`
  const glyphs = verticalGlyphs(text)
  const widths = glyphs.map((glyph) => ctx.measureText(glyph).width)
  const total = widths.reduce((sum, w) => sum + w, 0) + tracking * Math.max(0, glyphs.length - 1)
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  glyphs.forEach((glyph, index) => {
    ctx.fillText(glyph, cursor + widths[index] / 2, y)
    cursor += widths[index] + tracking
  })
  ctx.restore()
}

/** 中式朱砂四字方印（「墨境圣诞」） */
export function drawCinnabarSquareSeal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  theme: ResolvedTheme,
  rand: () => number,
  chars: [string, string, string, string] = ['墨', '境', '圣', '诞'],
): void {
  const palette = getThemePalette(theme)
  ctx.save()
  ctx.translate(x + size / 2, y + size / 2)
  ctx.rotate(-0.045)
  ctx.globalAlpha = 0.92
  ctx.fillStyle = palette.cinnabar

  // 有机微颤方印外廓
  const half = size / 2
  const steps = 36
  ctx.beginPath()
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * 4
    const edge = Math.floor(t)
    const f = t - edge
    const jitter = (rand() - 0.5) * 2.2
    let px = 0
    let py = 0
    if (edge === 0) {
      px = -half + f * size
      py = -half + jitter
    } else if (edge === 1) {
      px = half + jitter
      py = -half + f * size
    } else if (edge === 2) {
      px = half - f * size
      py = half + jitter
    } else {
      px = -half + jitter
      py = half - f * size
    }
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()

  ctx.strokeStyle = 'rgba(248, 241, 228, 0.52)'
  ctx.lineWidth = 1.6
  ctx.strokeRect(-half + 7, -half + 7, size - 14, size - 14)

  // 2×2 传统竖排：右列 墨境，左列 圣诞
  ctx.fillStyle = '#f8f1e4'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const charSize = Math.round(size * 0.34)
  ctx.font = `500 ${charSize}px ${CALLIGRAPHY_FONT}`
  const offset = size * 0.19
  ctx.fillText(chars[0], offset, -offset + 1)
  ctx.fillText(chars[1], offset, offset + 1)
  ctx.fillText(chars[2], -offset, -offset + 1)
  ctx.fillText(chars[3], -offset, offset + 1)

  // 印泥微斑
  ctx.fillStyle = theme === 'night' ? 'rgba(15, 23, 38, 0.25)' : 'rgba(244, 239, 228, 0.3)'
  for (let i = 0; i < 20; i++) {
    ctx.fillRect(
      (rand() - 0.5) * size * 0.84,
      (rand() - 0.5) * size * 0.84,
      1 + rand() * 2.2,
      1 + rand() * 2.2,
    )
  }
  ctx.restore()
}

/** 西式深红火漆封蜡印（「墨」） */
export function drawCrimsonWaxSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rand: () => number,
  glyph = '墨',
): void {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(0.06)

  // 投影
  ctx.save()
  ctx.shadowColor = 'rgba(32, 10, 8, 0.38)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetX = 3
  ctx.shadowOffsetY = 7

  // 波浪火漆外缘
  const lobes = 44
  ctx.beginPath()
  for (let i = 0; i < lobes; i++) {
    const angle = (i / lobes) * Math.PI * 2
    const wave =
      Math.sin(angle * 7 + 0.4) * (radius * 0.045) +
      Math.cos(angle * 11 - 0.7) * (radius * 0.025) +
      (rand() - 0.5) * (radius * 0.025)
    const r = radius + wave
    const px = Math.cos(angle) * r
    const py = Math.sin(angle) * r
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()

  const outerGrad = ctx.createRadialGradient(
    -radius * 0.28,
    -radius * 0.28,
    radius * 0.1,
    0,
    0,
    radius * 1.05,
  )
  outerGrad.addColorStop(0, '#c84b3e')
  outerGrad.addColorStop(0.58, '#9b2c22')
  outerGrad.addColorStop(1, '#681913')
  ctx.fillStyle = outerGrad
  ctx.fill()
  ctx.restore()

  // 外圈凸起高光与暗边
  ctx.strokeStyle = 'rgba(255, 214, 198, 0.28)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, radius * 0.86, Math.PI * 0.9, Math.PI * 1.75)
  ctx.stroke()

  // 内凹压印圆盘
  const innerR = radius * 0.72
  const innerGrad = ctx.createRadialGradient(
    radius * 0.18,
    radius * 0.18,
    innerR * 0.1,
    0,
    0,
    innerR,
  )
  innerGrad.addColorStop(0, '#85221a')
  innerGrad.addColorStop(0.75, '#9d2d23')
  innerGrad.addColorStop(1, '#6f1912')
  ctx.fillStyle = innerGrad
  ctx.beginPath()
  ctx.arc(0, 0, innerR, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(246, 206, 178, 0.24)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(0, 0, innerR * 0.92, 0, Math.PI * 2)
  ctx.stroke()

  // 压印文字（轻浮雕阴影 + 暖金淡红高光）
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const fontSize = Math.round(radius * 0.9)
  ctx.font = `500 ${fontSize}px ${CALLIGRAPHY_FONT}`

  ctx.fillStyle = 'rgba(42, 6, 4, 0.55)'
  ctx.fillText(glyph, 1.5, 3)

  ctx.fillStyle = '#f3d8bc'
  ctx.fillText(glyph, 0, 1)

  ctx.restore()
}

function drawFallbackInkScene(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: ResolvedTheme,
): void {
  const palette = getThemePalette(theme)
  ctx.save()
  ctx.fillStyle = theme === 'night' ? '#0d1524' : '#f2ece0'
  ctx.fillRect(x, y, w, h)

  // 写意孤树剪影占位
  ctx.translate(x + w / 2, y + h * 0.82)
  ctx.fillStyle = theme === 'night' ? 'rgba(238, 242, 247, 0.18)' : 'rgba(33, 30, 25, 0.18)'
  ctx.beginPath()
  ctx.moveTo(0, -h * 0.62)
  ctx.lineTo(-h * 0.26, 0)
  ctx.lineTo(h * 0.26, 0)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = palette.gold
  ctx.beginPath()
  ctx.arc(0, -h * 0.65, 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/* ------------------------------------------------------------------ 三大异步合成器 */

/**
 * 合成圣诞贺卡正面（1800 × 1200）：
 * 裱框水墨三维画心 + 昼/夜宣纸纹理与角花 + 「墨境·圣诞」书法题字 + 日期与朱印。
 */
export async function composeGreetingFront(
  options: GreetingFrontOptions = {},
): Promise<HTMLCanvasElement> {
  if (typeof document === 'undefined') {
    throw new Error('需要浏览器 2D Canvas 环境才能合成贺卡正面')
  }
  await ensureFontsReady()

  const theme: ResolvedTheme = options.theme ?? 'day'
  const date = options.date ?? new Date()
  const title = options.title ?? '墨境·圣诞'
  const tagline = options.tagline ?? '一念成形，一念成烟。'
  const source = await resolveImageSource(options.sceneCanvas, options.captureDataUrl)

  const canvas = document.createElement('canvas')
  canvas.width = POSTCARD_WIDTH
  canvas.height = POSTCARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 2D 画布，贺卡正面生成失败')

  const palette = getThemePalette(theme)
  const rand = mulberry32(20261224)

  paintXuanPaper(ctx, POSTCARD_WIDTH, POSTCARD_HEIGHT, theme, rand)
  drawFrameBorders(ctx, POSTCARD_WIDTH, POSTCARD_HEIGHT, 48, palette)

  // 画心外框（上方留出充足裱框与底栏题字空间）
  const frame = { x: 112, y: 86, width: 1576, height: 904 }
  ctx.save()
  ctx.shadowColor = palette.matShadow
  ctx.shadowBlur = 28
  ctx.shadowOffsetY = 10
  ctx.fillStyle = palette.matFill
  ctx.fillRect(frame.x - 8, frame.y - 8, frame.width + 16, frame.height + 16)
  ctx.restore()

  if (source) {
    drawImageCover(ctx, source, frame.x, frame.y, frame.width, frame.height)
  } else {
    drawFallbackInkScene(ctx, frame.x, frame.y, frame.width, frame.height, theme)
  }

  ctx.save()
  ctx.strokeStyle = palette.matBorder
  ctx.lineWidth = 1.4
  ctx.strokeRect(frame.x + 0.5, frame.y + 0.5, frame.width - 1, frame.height - 1)
  ctx.restore()

  // 底部左：书法主标题 + 副题
  ctx.save()
  ctx.fillStyle = palette.inkPrimary
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = `400 62px ${CALLIGRAPHY_FONT}`
  ctx.fillText(title, 114, 1068)
  ctx.restore()

  drawTrackedText(
    ctx,
    'INK SILENT NIGHT · MERRY CHRISTMAS',
    116,
    1120,
    13,
    3.6,
    palette.inkMuted,
    'left',
    500,
    SANS_FONT,
  )

  // 底部中右：水墨短句 + 日期 + 小朱印
  ctx.save()
  ctx.fillStyle = palette.inkSecondary
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.font = `400 28px ${CALLIGRAPHY_FONT}`
  ctx.fillText(tagline, 1574, 1054)

  ctx.fillStyle = palette.inkMuted
  ctx.font = `400 22px ${CALLIGRAPHY_FONT}`
  ctx.fillText(chineseDate(date), 1574, 1102)
  ctx.restore()

  drawCinnabarSquareSeal(ctx, 1604, 1032, 84, theme, rand)

  return canvas
}

function wrapSerifLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4,
): string[] {
  const clean = text.trim()
  if (!clean) return []
  const lines: string[] = []
  let current = ''
  for (const ch of [...clean]) {
    if (ch === '\n') {
      lines.push(current)
      current = ''
      if (lines.length >= maxLines) break
      continue
    }
    const candidate = current + ch
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current)
      current = ch
      if (lines.length >= maxLines) break
    } else {
      current = candidate
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current)
  }
  return lines
}

/**
 * 合成圣诞贺卡背面（1800 × 1200）：
 * - 昼/夜宣纸纹理
 * - 左侧邮简区：「致」用书法体 + 收件人姓名用系统宋体/衬线体 + 祝福语 + 日期 + 西式「墨」字火漆印
 * - 右侧联语区：竖排所选联语（经典联语或已解锁降临历联语）+ 中式「墨境圣诞」朱砂方印
 */
export async function composeGreetingBack(
  options: GreetingBackOptions = {},
): Promise<HTMLCanvasElement> {
  if (typeof document === 'undefined') {
    throw new Error('需要浏览器 2D Canvas 环境才能合成贺卡背面')
  }
  await ensureFontsReady()

  const theme: ResolvedTheme = options.theme ?? 'day'
  const date = options.date ?? new Date()
  const recipientName = (options.recipient ?? '').trim() || '挚友'
  const availableCouplets = getGreetingCouplets(options.unlockedDays)
  const couplet =
    options.couplet ?? coupletAt(options.coupletIndex ?? 0, availableCouplets)
  const blessing =
    options.blessing ??
    '冬夜漫长，一树清墨为你点亮微光。愿新岁常安，万事顺意。'

  const canvas = document.createElement('canvas')
  canvas.width = POSTCARD_WIDTH
  canvas.height = POSTCARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 2D 画布，贺卡背面生成失败')

  const palette = getThemePalette(theme)
  const rand = mulberry32(20261225)

  paintXuanPaper(ctx, POSTCARD_WIDTH, POSTCARD_HEIGHT, theme, rand)
  drawFrameBorders(ctx, POSTCARD_WIDTH, POSTCARD_HEIGHT, 54, palette)

  // 中线分隔（左寄语、右题诗）
  ctx.save()
  const dividerGrad = ctx.createLinearGradient(0, 130, 0, 1070)
  dividerGrad.addColorStop(0, 'rgba(0,0,0,0)')
  dividerGrad.addColorStop(0.15, palette.borderOuter)
  dividerGrad.addColorStop(0.85, palette.borderOuter)
  dividerGrad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.strokeStyle = dividerGrad
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(900, 130)
  ctx.lineTo(900, 1070)
  ctx.stroke()
  ctx.restore()

  // ---------------- 左侧：邮简题款与收件人 ----------------
  drawTrackedText(
    ctx,
    'INK SILENT NIGHT · 平安夜邮简',
    132,
    158,
    15,
    3,
    palette.inkMuted,
    'left',
    500,
    SERIF_FONT,
  )

  // 「致」使用书法体，收件人姓名使用 --font-serif（系统宋体/衬线体，防止子集缺字）
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = palette.cinnabar
  ctx.font = `400 62px ${CALLIGRAPHY_FONT}`
  ctx.fillText('致', 132, 304)
  const zhiWidth = ctx.measureText('致').width

  const recipientX = 132 + zhiWidth + 22
  const maxRecipientWidth = 832 - recipientX
  let recipientSize = 46
  ctx.font = `600 ${recipientSize}px ${SERIF_FONT}`
  while (recipientSize > 26 && ctx.measureText(recipientName).width > maxRecipientWidth) {
    recipientSize -= 2
    ctx.font = `600 ${recipientSize}px ${SERIF_FONT}`
  }
  ctx.fillStyle = palette.inkPrimary
  ctx.fillText(recipientName, recipientX, 302)

  // 称呼下墨线
  const lineGrad = ctx.createLinearGradient(132, 0, 820, 0)
  lineGrad.addColorStop(0, palette.borderOuter)
  lineGrad.addColorStop(0.78, palette.borderInner)
  lineGrad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.strokeStyle = lineGrad
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(132, 336)
  ctx.lineTo(820, 336)
  ctx.stroke()
  ctx.restore()

  // 节日温情短笺（宋体排版）
  ctx.save()
  ctx.fillStyle = palette.inkSecondary
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.font = `400 28px ${SERIF_FONT}`
  const lines = wrapSerifLines(ctx, blessing, 680, 4)
  lines.forEach((line, idx) => {
    ctx.fillText(line, 134, 412 + idx * 52)
  })
  ctx.restore()

  // 左下日期与短句（全部落入书法子集）
  ctx.save()
  ctx.fillStyle = palette.inkMuted
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = `400 28px ${CALLIGRAPHY_FONT}`
  ctx.fillText(chineseDate(date), 132, 896)

  ctx.fillStyle = palette.inkSecondary
  ctx.font = `400 24px ${CALLIGRAPHY_FONT}`
  ctx.fillText('一念成形，一念成烟。', 132, 956)
  ctx.restore()

  // 西式深红火漆封蜡印（Stamped with 「墨」）
  drawCrimsonWaxSeal(ctx, 728, 916, 70, rand, '墨')

  // ---------------- 右侧：竖排联语与朱砂方印 ----------------
  ctx.save()
  ctx.fillStyle = palette.gold
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `400 30px ${CALLIGRAPHY_FONT}`
  ctx.fillText(`「${couplet.title}」`, 1410, 178)
  ctx.restore()

  const drawPoemColumn = (text: string, x: number): void => {
    const glyphs = verticalGlyphs(text)
    const count = Math.max(1, glyphs.length)
    const maxSpan = 520
    const leading = count <= 5 ? 88 : Math.min(82, Math.floor(maxSpan / (count - 1)))
    const size = count <= 5 ? 64 : Math.max(44, Math.round(leading * 0.78))
    const startY = 286

    ctx.save()
    ctx.fillStyle = palette.inkPrimary
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `400 ${size}px ${CALLIGRAPHY_FONT}`
    glyphs.forEach((glyph, idx) => {
      if (glyph === ' ') return
      ctx.fillText(glyph, x, startY + idx * leading)
    })
    ctx.restore()
  }

  // 传统竖排：右起上联、左承下联
  drawPoemColumn(couplet.first, 1495)
  drawPoemColumn(couplet.second, 1325)

  // 联语落款线
  ctx.save()
  ctx.fillStyle = palette.inkMuted
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `400 28px ${CALLIGRAPHY_FONT}`
  ctx.fillText('墨韵平安夜', 1410, 822)
  ctx.restore()

  // 中式朱砂方印（「墨境圣诞」）
  drawCinnabarSquareSeal(ctx, 1020, 868, 112, theme, rand, ['墨', '境', '圣', '诞'])

  return canvas
}

/**
 * 合成正反合卷圣诞贺卡（1800 × 2440）：
 * 上方 1800×1200 正面 + 40px 宣纸折痕分隔带 + 下方 1800×1200 背面。
 */
export async function composeGreetingSheet(
  options: GreetingSheetOptions = {},
): Promise<HTMLCanvasElement> {
  if (typeof document === 'undefined') {
    throw new Error('需要浏览器 2D Canvas 环境才能合成合卷贺卡')
  }
  await ensureFontsReady()

  const theme: ResolvedTheme = options.theme ?? 'day'
  const palette = getThemePalette(theme)

  const [frontCanvas, backCanvas] = await Promise.all([
    options.frontCanvas ? Promise.resolve(options.frontCanvas) : composeGreetingFront(options),
    options.backCanvas ? Promise.resolve(options.backCanvas) : composeGreetingBack(options),
  ])

  const sheet = document.createElement('canvas')
  sheet.width = POSTCARD_WIDTH
  sheet.height = GREETING_SHEET_HEIGHT
  const ctx = sheet.getContext('2d')
  if (!ctx) throw new Error('无法创建 2D 画布，合卷贺卡生成失败')

  // 上方正面 1800 × 1200
  ctx.drawImage(frontCanvas, 0, 0, POSTCARD_WIDTH, POSTCARD_HEIGHT)

  // 中间 40px 折痕留白带
  const foldTop = POSTCARD_HEIGHT
  ctx.fillStyle = palette.foldBg
  ctx.fillRect(0, foldTop, POSTCARD_WIDTH, GREETING_FOLD_GAP)

  // 柔和折痕阴影
  const topShadow = ctx.createLinearGradient(0, foldTop, 0, foldTop + 10)
  topShadow.addColorStop(0, 'rgba(0, 0, 0, 0.14)')
  topShadow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = topShadow
  ctx.fillRect(0, foldTop, POSTCARD_WIDTH, 10)

  const bottomShadow = ctx.createLinearGradient(0, foldTop + GREETING_FOLD_GAP - 10, 0, foldTop + GREETING_FOLD_GAP)
  bottomShadow.addColorStop(0, 'rgba(0, 0, 0, 0)')
  bottomShadow.addColorStop(1, 'rgba(0, 0, 0, 0.12)')
  ctx.fillStyle = bottomShadow
  ctx.fillRect(0, foldTop + GREETING_FOLD_GAP - 10, POSTCARD_WIDTH, 10)

  // 中央虚线折痕
  ctx.save()
  ctx.strokeStyle = palette.foldLine
  ctx.lineWidth = 1.4
  ctx.setLineDash([12, 10])
  ctx.beginPath()
  ctx.moveTo(56, foldTop + GREETING_FOLD_GAP / 2)
  ctx.lineTo(POSTCARD_WIDTH - 56, foldTop + GREETING_FOLD_GAP / 2)
  ctx.stroke()
  ctx.restore()

  // 下方背面 1800 × 1200
  ctx.drawImage(backCanvas, 0, POSTCARD_HEIGHT + GREETING_FOLD_GAP, POSTCARD_WIDTH, POSTCARD_HEIGHT)

  return sheet
}

/* ------------------------------------------------------------------ 分享与降级 */

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  if (comma === -1) {
    throw new Error('无效的图片 Data URL')
  }
  const header = dataUrl.slice(0, comma)
  const payload = dataUrl.slice(comma + 1)
  const mimeMatch = /^data:([^;]+)/i.exec(header)
  const mime = mimeMatch ? mimeMatch[1] : 'image/png'
  const isBase64 = /;base64$/i.test(header)

  if (!isBase64) {
    return new Blob([decodeURIComponent(payload)], { type: mime })
  }

  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

/**
 * 调用系统原生 Web Share API 分享 PNG；
 * 若当前环境（如微信 WebView、桌面浏览器）不支持文件分享或调用失败，
 * 返回 `{ shared: false, fallbackDownload: true }` 由 UI 降级下载或长按图片保存。
 */
export async function shareGreetingPng(
  dataUrl: string,
  filename: string = greetingFilename(),
  title = '墨境·圣诞贺卡',
): Promise<ShareGreetingResult> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return { shared: false, fallbackDownload: true }
  }

  try {
    const blob = dataUrlToBlob(dataUrl)
    const file = new File([blob], filename, { type: 'image/png' })

    if (typeof navigator.canShare === 'function') {
      const supported = navigator.canShare({ files: [file] })
      if (!supported) {
        return { shared: false, fallbackDownload: true }
      }
    }

    await navigator.share({
      files: [file],
      title,
    })
    return { shared: true, fallbackDownload: false }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return { shared: false, aborted: true, fallbackDownload: false }
    }
    if (error instanceof Error && error.name === 'AbortError') {
      return { shared: false, aborted: true, fallbackDownload: false }
    }
    return { shared: false, fallbackDownload: true }
  }
}
