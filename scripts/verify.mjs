/**
 * 端到端无头浏览器回归与多视口截图验证（v3《墨韵平安夜》）：
 *   1. 构建产物与包体门禁（package.json name、index.html title、woff2 ~20KB、JS chunk <= 550kB）
 *   2. 桌面端（1440×900）：?theme=day 居中下移标题、礼签抽屉 + 1/2/3 快捷键、
 *      散墨/凝形、龙卷风/姜饼人/雪花雨/归树、?theme=night 与 ?date=2026-12-24 平安夜、
 *      铃铛音效开关、PopupGuide (H) 8 页翻页、圣诞贺卡 (P) 收件人/联语/合卷/火漆盖印
 *   3. 移动端（390×844 竖屏 + 844×390 横屏）& 微信小程序 <web-view> 模拟：
 *      安全区与零横向溢出、>=44px 触控热区、雪球快失败朱砂礼签降级
 *   4. WebGL 不可用降级（InkFallback）
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const shotsDir = path.join(root, 'shots')
const artifactsDir = path.join(root, 'artifacts')
const distDir = path.join(root, 'dist')
const PORT = Number(process.env.INK_PORT || 5199)
const externalUrl = process.env.INK_URL
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean)

const chromePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate))
if (!chromePath) {
  throw new Error('未找到 Chrome / Edge。可通过 CHROME_PATH 环境变量指定浏览器路径。')
}

await rm(shotsDir, { recursive: true, force: true })
await rm(artifactsDir, { recursive: true, force: true })
await mkdir(shotsDir, { recursive: true })
await mkdir(artifactsDir, { recursive: true })

const checks = []
const consoleErrors = []
const pageErrors = []
const failedRequests = []

const startedAt = Date.now()
const ts = () => `${((Date.now() - startedAt) / 1000).toFixed(1)}s`

function record(name, ok, details = '') {
  checks.push({ name, ok, details })
  const mark = ok ? '✓' : '✗'
  console.log(`  [${ts()}] ${mark} ${name}${details ? ` — ${details}` : ''}`)
}

function check(name, fn) {
  try {
    const details = fn()
    record(name, true, typeof details === 'string' ? details : '')
  } catch (error) {
    record(name, false, error?.message || String(error))
  }
}

async function nextFrames(page, count = 2) {
  await page.evaluate(
    (frames) =>
      new Promise((resolve) => {
        let seen = 0
        const tick = () => {
          seen += 1
          if (seen >= frames) resolve()
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
    count,
  )
}

async function waitForReady(page, timeout = 30000) {
  await page.waitForSelector('.canvas-host canvas', { timeout })
  await page.waitForFunction(() => document.querySelector('.loading')?.classList.contains('hidden'), { timeout })
  try {
    await page.waitForFunction(
      () => document.querySelector('.stage')?.getAttribute('data-intro-done') === '1',
      { timeout: 3500, polling: 100 },
    )
  } catch {
    // 软渲染帧率较低时，轻触画布边缘触发 skipIntro()，避免阻塞后续回归
    await page.mouse.click(24, 24)
    await page.waitForFunction(
      () => document.querySelector('.stage')?.getAttribute('data-intro-done') === '1',
      { timeout: 10000, polling: 100 },
    )
  }
  await nextFrames(page, 2)
  await wait(1200)
}

async function disableIdleDemo(page) {
  const alreadyOff = await page.evaluate(
    () => document.querySelector('.stage')?.getAttribute('data-demo-enabled') === '0',
  )
  if (alreadyOff) return
  await page.click('button.gift-tag-trigger')
  await page.waitForSelector('aside#gift-tag-drawer', { timeout: 5000 })
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('aside#gift-tag-drawer button')].find((b) =>
      (b.textContent || '').includes('墨戏'),
    )
    btn?.click()
  })
  await wait(150)
  await page.click('aside#gift-tag-drawer button.drawer-close')
  await page.waitForFunction(() => !document.querySelector('aside#gift-tag-drawer'), { timeout: 5000 })
}

async function screenshot(page, name) {
  const file = path.join(shotsDir, `${name}.png`)
  const buffer = await page.screenshot({ type: 'png' })
  await writeFile(file, buffer)
  const base64 = Buffer.from(buffer).toString('base64')
  const stats = await page.evaluate(async (payload) => {
    const image = new Image()
    image.src = `data:image/png;base64,${payload}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 60
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data

    let sum = 0
    let dark = 0
    let strong = 0
    let red = 0
    let count = 0
    const lums = []
    const inkPoints = []
    const x0 = Math.floor(canvas.width * 0.2)
    const x1 = Math.ceil(canvas.width * 0.8)
    const y0 = Math.floor(canvas.height * 0.08)
    const y1 = Math.ceil(canvas.height * 0.78)
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const index = (y * canvas.width + x) * 4
        const r = data[index]
        const g = data[index + 1]
        const b = data[index + 2]
        const lum = r * 0.299 + g * 0.587 + b * 0.114
        lums.push(Math.round(lum))
        sum += lum
        if (lum < 126) dark++
        if (lum < 80) strong++
        if (r - Math.max(g, b) > 14 && r > 80) red++
        if (lum < 172) inkPoints.push([x / canvas.width, y / canvas.height])
        count++
      }
    }
    let spanY = 0
    let landscapeSpanY = 0
    const landscapePoints = inkPoints.filter(([, py]) => py >= 0.24 && py <= 0.78)
    if (inkPoints.length > 0) {
      const minY = Math.min(...inkPoints.map((point) => point[1]))
      const maxY = Math.max(...inkPoints.map((point) => point[1]))
      spanY = maxY - minY
    }
    if (landscapePoints.length > 0) {
      const minY = Math.min(...landscapePoints.map((point) => point[1]))
      const maxY = Math.max(...landscapePoints.map((point) => point[1]))
      landscapeSpanY = maxY - minY
    }
    return {
      width: image.width,
      height: image.height,
      mean: sum / count,
      darkRatio: dark / count,
      strongRatio: strong / count,
      redRatio: red / count,
      inkSpanY: spanY,
      landscapeSpanY,
      lums,
    }
  }, base64)
  return { ...stats, file }
}

function imageDelta(a, b) {
  assert.equal(a.lums.length, b.lums.length, '截图尺寸不一致')
  let total = 0
  for (let i = 0; i < a.lums.length; i++) total += Math.abs(a.lums[i] - b.lums[i])
  return total / a.lums.length
}

function attachListeners(targetPage, errorList, consoleList, reqFailList) {
  const telemetryPattern = /odml\.pa\.googleapis\.com|google-analytics\.com|googletagmanager\.com/
  targetPage.on('pageerror', (error) => errorList.push(error.message))
  targetPage.on('console', (message) => {
    if (message.type() !== 'error') return
    if (telemetryPattern.test(message.location()?.url || '')) return
    consoleList.push(message.text())
  })
  targetPage.on('requestfailed', (request) => {
    if (telemetryPattern.test(request.url())) return
    reqFailList.push(`${request.url()} ${request.failure()?.errorText || ''}`)
  })
}

let previewServer = null
let browser = null

try {
  /* ========================================================================
   * 1. Build & Bundle Gate
   * ====================================================================== */
  console.log('\n[1. build & bundle gate]')
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
  check('package.json name 为 ink-silent-night', () => assert.equal(pkg.name, 'ink-silent-night'))

  const srcHtml = await readFile(path.join(root, 'index.html'), 'utf8')
  const distHtml = await readFile(path.join(distDir, 'index.html'), 'utf8')
  check('index.html 与 dist/index.html 标题正确', () => {
    assert.ok(srcHtml.includes('墨境·圣诞 · 墨韵平安夜 | Ink Silent Night'))
    assert.ok(distHtml.includes('墨境·圣诞 · 墨韵平安夜 | Ink Silent Night'))
  })

  const assetsDir = path.join(distDir, 'assets')
  const assetFiles = await readdir(assetsDir)
  const woff2Files = assetFiles.filter((f) => f.endsWith('.woff2'))
  const jsFiles = assetFiles.filter((f) => f.endsWith('.js'))
  const chunkSizes = {}
  for (const file of jsFiles) {
    const info = await stat(path.join(assetsDir, file))
    chunkSizes[file] = info.size
  }

  let woff2Size = 0
  if (woff2Files.length > 0) {
    woff2Size = (await stat(path.join(assetsDir, woff2Files[0]))).size
  }
  check('dist/assets/*.woff2 存在且体积约 20 KB (8000..28672 B)', () => {
    assert.ok(woff2Files.length >= 1, '缺少 .woff2 字体产物')
    assert.ok(woff2Size >= 8000 && woff2Size <= 28672, `size=${woff2Size}`)
    return `${woff2Files[0]} (${woff2Size} B)`
  })

  check('所有 dist/assets/*.js chunk 严格 <= 550 KiB', () => {
    const limit = 550 * 1024
    const oversized = Object.entries(chunkSizes).filter(([, size]) => size > limit)
    assert.deepEqual(oversized, [], `超限 chunk: ${JSON.stringify(oversized)}`)
    const maxEntry = Object.entries(chunkSizes).sort((a, b) => b[1] - a[1])[0]
    return `max=${maxEntry[0]} (${(maxEntry[1] / 1024).toFixed(2)} KiB)`
  })

  /* ========================================================================
   * Launch Preview & Browser
   * ====================================================================== */
  let url = externalUrl
  if (!url) {
    const { preview } = await import('vite')
    previewServer = await preview({
      preview: {
        host: '127.0.0.1',
        port: PORT,
        strictPort: true,
      },
    })
    url = `http://127.0.0.1:${PORT}/`
  }
  console.log(`\n[verify] URL ${url}`)

  browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      ...(process.env.CI || process.env.FORCE_SWIFTSHADER ? ['--use-angle=swiftshader'] : []),
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--hide-scrollbars',
      '--window-size=1440,900',
    ],
  })

  /* ========================================================================
   * 2. Desktop (1440x900)
   * ====================================================================== */
  console.log('\n[2. desktop 1440x900 ?theme=day]')
  const page = await browser.newPage()
  page.setDefaultTimeout(20000)
  attachListeners(page, pageErrors, consoleErrors, failedRequests)

  await page.goto(`${url}?theme=day`, { waitUntil: 'load', timeout: 60000 })
  await waitForReady(page)
  await disableIdleDemo(page)

  const docState = await page.evaluate(() => {
    const stage = document.querySelector('.stage')
    const titleEl = document.querySelector('.masthead .title')
    const rect = titleEl?.getBoundingClientRect()
    return {
      title: document.title,
      scene: stage?.getAttribute('data-scene'),
      theme: stage?.getAttribute('data-theme'),
      introDone: stage?.getAttribute('data-intro-done'),
      viewBtnsOutsideDrawer: document.querySelectorAll('button.drawer-tile.view-btn').length,
      titleText: titleEl?.textContent?.trim(),
      rect: rect
        ? {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            centerX: rect.left + rect.width / 2,
          }
        : null,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
    }
  })

  check('桌面首屏场景为 webgl 且主题为 day', () => {
    assert.equal(docState.scene, 'webgl')
    assert.equal(docState.theme, 'day')
    assert.equal(docState.introDone, '1')
  })

  check('居中下移标题位于视口下半部且水平居中', () => {
    assert.ok(docState.rect, '未找到 .masthead .title')
    const dx = Math.abs(docState.rect.centerX - docState.innerWidth / 2)
    assert.ok(dx <= 24, `centerX 偏移 ${dx.toFixed(1)}px`)
    assert.ok(
      docState.rect.top > docState.innerHeight * 0.62,
      `title top=${docState.rect.top.toFixed(1)} <= ${(docState.innerHeight * 0.62).toFixed(1)}`,
    )
    return `centerX=${docState.rect.centerX.toFixed(0)} top=${docState.rect.top.toFixed(0)}`
  })

  check('抽屉未展开时三视图按钮不可见', () => {
    assert.equal(docState.viewBtnsOutsideDrawer, 0)
  })

  const dayShot = await screenshot(page, 'desktop-day')
  check('桌面昼景画面存在可见水墨树迹', () => {
    assert.ok(dayShot.darkRatio > 0.02, `darkRatio=${dayShot.darkRatio.toFixed(3)}`)
    assert.ok(dayShot.mean > 145, `mean=${dayShot.mean.toFixed(1)}`)
    return `mean=${dayShot.mean.toFixed(1)} dark=${dayShot.darkRatio.toFixed(3)}`
  })

  console.log('\n[2a. GiftTag drawer & 1/2/3 view keys]')
  await page.click('button.gift-tag-trigger')
  await page.waitForSelector('aside#gift-tag-drawer', { timeout: 5000 })
  await wait(350)

  const drawerViews = await page.evaluate(() =>
    [0, 1, 2].map((v) => {
      const btn = document.querySelector(`aside#gift-tag-drawer button.drawer-tile.view-btn[data-view="${v}"]`)
      return {
        exists: Boolean(btn),
        pressed: btn?.getAttribute('aria-pressed'),
      }
    }),
  )
  check('礼签抽屉内包含正视/侧视/俯视三视图按钮', () => {
    for (const item of drawerViews) assert.equal(item.exists, true)
  })

  await page.click('aside#gift-tag-drawer button.view-btn[data-view="1"]')
  await wait(1500)
  const sidePressed = await page.evaluate(() =>
    document.querySelector('aside#gift-tag-drawer button.view-btn[data-view="1"]')?.getAttribute('aria-pressed'),
  )
  check('抽屉内点击侧视按钮可切换视图', () => assert.equal(sidePressed, 'true'))

  await screenshot(page, 'desktop-drawer')

  await page.click('aside#gift-tag-drawer button.view-btn[data-view="0"]')
  await wait(1500)
  await page.click('aside#gift-tag-drawer button.drawer-close')
  await page.waitForFunction(() => !document.querySelector('aside#gift-tag-drawer'), { timeout: 5000 })
  await wait(300)

  const keyFront = await screenshot(page, '_tmp-front')
  await page.keyboard.press('2')
  await wait(1200)
  const keySide = await screenshot(page, '_tmp-side')
  await page.keyboard.press('3')
  await wait(1200)
  const keyTop = await screenshot(page, '_tmp-top')
  await page.keyboard.press('1')
  await wait(1200)
  const keyBackFront = await screenshot(page, '_tmp-front2')
  for (const tmp of ['_tmp-front.png', '_tmp-side.png', '_tmp-top.png', '_tmp-front2.png']) {
    await rm(path.join(shotsDir, tmp), { force: true })
  }
  const d12 = imageDelta(keyFront, keySide)
  const d23 = imageDelta(keySide, keyTop)
  const d31 = imageDelta(keyTop, keyBackFront)
  check('抽屉关闭时键盘 1 / 2 / 3 快捷键照常切换视角', () => {
    assert.ok(d12 > 2.5 && d23 > 2.5 && d31 > 2.5, `Δ12=${d12.toFixed(2)} Δ23=${d23.toFixed(2)} Δ31=${d31.toFixed(2)}`)
    return `Δ=${d12.toFixed(1)}/${d23.toFixed(1)}/${d31.toFixed(1)}`
  })

  console.log('\n[2b. scatter/gather & ink gift forms]')
  await page.keyboard.press(' ')
  await page.waitForFunction(
    () =>
      document.querySelector('.stage')?.getAttribute('data-morph-target') === '1' &&
      Number(document.querySelector('.stage')?.getAttribute('data-morph') || 0) > 0.98,
    { timeout: 15000, polling: 100 },
  )
  await wait(400)
  const dispersedShot = await screenshot(page, 'desktop-dispersed')
  const scatterDelta = imageDelta(dayShot, dispersedShot)
  check('Space 散墨成山水画卷', () => {
    assert.ok(scatterDelta > 3, `Δ=${scatterDelta.toFixed(2)}`)
    assert.ok(
      dispersedShot.landscapeSpanY < dayShot.inkSpanY * 0.88 && dispersedShot.mean > dayShot.mean,
      `spanY ${dayShot.inkSpanY.toFixed(3)} -> landscape ${dispersedShot.landscapeSpanY.toFixed(3)}, mean ${dayShot.mean.toFixed(1)} -> ${dispersedShot.mean.toFixed(1)}`,
    )
    return `Δ=${scatterDelta.toFixed(1)} spanY=${dispersedShot.landscapeSpanY.toFixed(3)}`
  })

  await page.keyboard.press(' ')
  await page.waitForFunction(
    () =>
      document.querySelector('.stage')?.getAttribute('data-morph-target') === '0' &&
      Number(document.querySelector('.stage')?.getAttribute('data-morph') || 1) < 0.02,
    { timeout: 15000, polling: 100 },
  )
  await wait(400)

  await page.keyboard.press('t')
  await wait(1600)
  const tornadoAttr = await page.evaluate(() => document.querySelector('.stage')?.getAttribute('data-tornado'))
  check('T 键开启龙卷风', () => assert.equal(tornadoAttr, '1'))

  await page.keyboard.press('s')
  await page.waitForFunction(
    () =>
      document.querySelector('.stage')?.getAttribute('data-form') === 'ginger' &&
      Number(document.querySelector('.stage')?.getAttribute('data-morph') ?? 1) < 0.06,
    { timeout: 35000, polling: 120 },
  )
  await nextFrames(page, 3)
  const gingerShot = await screenshot(page, 'desktop-ginger')
  check('S 键切姜饼人并出现朱砂像素', () => {
    assert.ok(gingerShot.redRatio > 0.0015, `redRatio=${gingerShot.redRatio.toFixed(4)}`)
  })

  await page.keyboard.press('n')
  await page.waitForFunction(
    () =>
      document.querySelector('.stage')?.getAttribute('data-form') === 'snow' &&
      Number(document.querySelector('.stage')?.getAttribute('data-morph') ?? 1) < 0.1,
    { timeout: 35000, polling: 120 },
  )
  await wait(800)

  await page.keyboard.press('0')
  await page.waitForFunction(
    () =>
      document.querySelector('.stage')?.getAttribute('data-form') === 'tree' &&
      document.querySelector('.stage')?.getAttribute('data-tornado') === '0' &&
      Number(document.querySelector('.stage')?.getAttribute('data-morph') ?? 1) < 0.06,
    { timeout: 35000, polling: 120 },
  )
  check('N 键雪花雨与 0 键归树正常', () => true)

  console.log('\n[2c. Bell, PopupGuide (H) & Greeting Card (P)]')
  await page.click('button.bell-btn')
  await wait(300)
  const bellOn = await page.evaluate(() => ({
    pressed: document.querySelector('button.bell-btn')?.getAttribute('aria-pressed'),
    audio: document.querySelector('.stage')?.getAttribute('data-audio'),
  }))
  check('铃铛开关切换音频状态', () => {
    assert.equal(bellOn.pressed, 'true')
    assert.equal(bellOn.audio, 'on')
  })
  await page.click('button.bell-btn')
  await wait(200)

  await page.keyboard.press('h')
  await page.waitForSelector('.popup-guide[role="dialog"]', { timeout: 5000 })
  await wait(300)
  const pageCounters = []
  for (let i = 0; i < 8; i++) {
    const counter = await page.evaluate(
      () => document.querySelector('.popup-guide-counter')?.textContent?.trim() || '',
    )
    pageCounters.push(counter)
    if (i === 0) await screenshot(page, 'desktop-guide')
    if (i < 7) {
      await page.evaluate(() => {
        const nextBtn = [...document.querySelectorAll('.popup-guide button')].find(
          (b) => (b.textContent || '').trim() === '下一页',
        )
        nextBtn?.click()
      })
      await wait(120)
    }
  }
  check('立体手势指南 H 键打开并可翻阅 1/8..8/8 页', () => {
    assert.deepEqual(pageCounters, ['1 / 8', '2 / 8', '3 / 8', '4 / 8', '5 / 8', '6 / 8', '7 / 8', '8 / 8'])
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.popup-guide'), { timeout: 5000 })

  await page.keyboard.press('p')
  await page.waitForSelector('img.greeting-image', { timeout: 15000 })
  await page.waitForFunction(
    () => {
      const img = document.querySelector('img.greeting-image')
      return Boolean(img && img.complete && img.naturalWidth === 1800)
    },
    { timeout: 15000, polling: 100 },
  )

  await page.type('input.greeting-recipient-input', '故人')
  await page.evaluate(() => {
    const items = [...document.querySelectorAll('button.greeting-couplet-item')]
    items[1]?.click()
  })
  await page.evaluate(() => {
    const backTab = [...document.querySelectorAll('.greeting-tabs [role="tab"]')].find((b) =>
      (b.textContent || '').includes('背面寄语'),
    )
    backTab?.click()
  })
  await wait(450)
  await page.waitForFunction(
    () => {
      const img = document.querySelector('img.greeting-image')
      return Boolean(img && img.complete && img.naturalWidth === 1800 && img.naturalHeight === 1200)
    },
    { timeout: 15000, polling: 100 },
  )
  await screenshot(page, 'desktop-greeting')

  await page.evaluate(() => {
    const sheetTab = [...document.querySelectorAll('.greeting-tabs [role="tab"]')].find((b) =>
      (b.textContent || '').includes('正反合卷'),
    )
    sheetTab?.click()
  })
  await page.waitForFunction(
    () => {
      const img = document.querySelector('img.greeting-image')
      const btn = document.querySelector('button.greeting-seal-btn')
      return Boolean(img && img.complete && img.naturalWidth === 1800 && img.naturalHeight === 2440 && btn && !btn.disabled)
    },
    { timeout: 15000, polling: 100 },
  )
  await page.click('button.greeting-seal-btn')
  await page.waitForSelector('.wax-seal-stamp', { timeout: 4000 })

  const greetingVerify = await page.evaluate(() => {
    const img = document.querySelector('img.greeting-image')
    const dl = document.querySelector('a.greeting-download')
    const sealStamp = document.querySelector('.wax-seal-stamp')
    return {
      width: img?.naturalWidth || 0,
      height: img?.naturalHeight || 0,
      download: dl?.getAttribute('download') || '',
      hrefLength: dl?.getAttribute('href')?.length || 0,
      isPngHref: (dl?.getAttribute('href') || '').startsWith('data:image/png;base64,'),
      hasWaxSeal: Boolean(sealStamp),
    }
  })
  check('圣诞贺卡支持收件人、联语、合卷 1800×2440 与封缄导出', () => {
    assert.equal(greetingVerify.width, 1800)
    assert.equal(greetingVerify.height, 2440)
    assert.ok(/^ink-silent-night-\d{8}\.png$/.test(greetingVerify.download), greetingVerify.download)
    assert.equal(greetingVerify.isPngHref, true)
    assert.ok(greetingVerify.hrefLength > 50000, `hrefLength=${greetingVerify.hrefLength}`)
    assert.equal(greetingVerify.hasWaxSeal, true)
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.greeting-panel'), { timeout: 5000 })

  console.log('\n[2d. Night theme & Christmas Eve (?date=2026-12-24)]')
  const nightPage = await browser.newPage()
  nightPage.setDefaultTimeout(20000)
  attachListeners(nightPage, pageErrors, consoleErrors, failedRequests)
  await nightPage.goto(`${url}?theme=night`, { waitUntil: 'load', timeout: 60000 })
  await waitForReady(nightPage)
  await disableIdleDemo(nightPage)
  const nightTheme = await nightPage.evaluate(() => document.querySelector('.stage')?.getAttribute('data-theme'))
  const nightShot = await screenshot(nightPage, 'desktop-night')
  check('?theme=night 切换为夜墨主题且背景亮度明显下降', () => {
    assert.equal(nightTheme, 'night')
    assert.ok(nightShot.mean < dayShot.mean * 0.45, `day=${dayShot.mean.toFixed(1)} night=${nightShot.mean.toFixed(1)}`)
    return `dayMean=${dayShot.mean.toFixed(1)} nightMean=${nightShot.mean.toFixed(1)}`
  })

  await nightPage.goto(`${url}?date=2026-12-24`, { waitUntil: 'load', timeout: 60000 })
  await waitForReady(nightPage)
  await disableIdleDemo(nightPage)
  const eveState = await nightPage.evaluate(() => ({
    theme: document.querySelector('.stage')?.getAttribute('data-theme'),
    subtitle: document.querySelector('.masthead .subtitle')?.textContent?.trim() || '',
    hasTodayBtn: [...document.querySelectorAll('.sr-only button')].some((b) =>
      (b.textContent || '').includes('今日降临历挂饰'),
    ),
  }))
  await screenshot(nightPage, 'desktop-eve')
  check('?date=2026-12-24 平安夜自动切夜景并展示平安夜文案', () => {
    assert.equal(eveState.theme, 'night')
    assert.ok(eveState.subtitle.includes('今夜平安夜'), eveState.subtitle)
    assert.equal(eveState.hasTodayBtn, true)
  })
  await nightPage.close()

  /* ========================================================================
   * 3. Mobile (390x844 & 844x390) + WeChat <web-view> Simulation
   * ====================================================================== */
  console.log('\n[3. mobile & WeChat <web-view> simulation]')
  const wxPage = await browser.newPage()
  wxPage.setDefaultTimeout(20000)
  attachListeners(wxPage, pageErrors, consoleErrors, failedRequests)
  await wxPage.setUserAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.48(0x18003030) NetType/WIFI Language/zh_CN miniProgram/wx123456',
  )
  await wxPage.evaluateOnNewDocument(() => {
    window.__wxjs_environment = 'miniprogram'
    if (navigator.mediaDevices) {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        configurable: true,
        value: () => Promise.reject(new DOMException('Permission denied in WeChat', 'NotAllowedError')),
      })
    } else {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: () => Promise.reject(new DOMException('Permission denied in WeChat', 'NotAllowedError')),
        },
      })
    }
  })
  await wxPage.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await wxPage.goto(`${url}?theme=day`, { waitUntil: 'load', timeout: 60000 })
  await waitForReady(wxPage)

  const mobileLayout = await wxPage.evaluate(() => {
    const stage = document.querySelector('.stage')
    const boxOf = (selector) => {
      const el = document.querySelector(selector)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
    }
    return {
      miniprogram: stage?.getAttribute('data-miniprogram'),
      scene: stage?.getAttribute('data-scene'),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      title: boxOf('.masthead .title'),
      bell: boxOf('button.bell-btn'),
      envelope: boxOf('button.envelope-btn'),
      giftTag: boxOf('button.gift-tag-trigger'),
      snowGlobe: boxOf('button.snow-globe-btn'),
    }
  })

  check('微信 <web-view> 竖屏 390×844 无横向溢出且识别为小程序', () => {
    assert.equal(mobileLayout.miniprogram, '1')
    assert.equal(mobileLayout.scene, 'webgl')
    assert.ok(mobileLayout.scrollWidth <= mobileLayout.innerWidth + 1, `${mobileLayout.scrollWidth} > ${mobileLayout.innerWidth}`)
  })

  check('移动端触控热区 >= 44px 且底部标题/铃铛/信封不重叠不裁切', () => {
    for (const [name, box] of [
      ['bell', mobileLayout.bell],
      ['envelope', mobileLayout.envelope],
      ['giftTag', mobileLayout.giftTag],
      ['snowGlobe', mobileLayout.snowGlobe],
    ]) {
      assert.ok(box, `missing ${name}`)
      assert.ok(box.width >= 44 && box.height >= 44, `${name} ${box.width}x${box.height}`)
      assert.ok(box.left >= 0 && box.right <= mobileLayout.innerWidth + 1, `${name} x out of bounds`)
      assert.ok(box.top >= 0 && box.bottom <= mobileLayout.innerHeight + 1, `${name} y out of bounds`)
    }
    assert.ok(mobileLayout.title, 'missing title')
    assert.ok(mobileLayout.title.left > mobileLayout.bell.right - 2, 'title overlaps bell')
    assert.ok(mobileLayout.title.right < mobileLayout.envelope.left + 2, 'title overlaps envelope')
  })

  await screenshot(wxPage, 'mobile-portrait-day')

  await wxPage.click('button.snow-globe-btn')
  await wxPage.waitForSelector('aside.gift-tag-toast[data-tone="cinnabar"]', { timeout: 5000 })
  await wait(350)
  const wechatDegrade = await wxPage.evaluate(() => ({
    tone: document.querySelector('aside.gift-tag-toast')?.getAttribute('data-tone'),
    text: document.querySelector('.gift-tag-toast-text')?.textContent?.trim() || '',
    scene: document.querySelector('.stage')?.getAttribute('data-scene'),
  }))
  await screenshot(wxPage, 'mobile-wechat-degrade')
  check('微信内点雪球立即弹出朱砂礼签降级提示且 WebGL 保持运行', () => {
    assert.equal(wechatDegrade.tone, 'cinnabar')
    assert.ok(wechatDegrade.text.includes('微信') || wechatDegrade.text.includes('小程序'), wechatDegrade.text)
    assert.equal(wechatDegrade.scene, 'webgl')
  })

  await wxPage.goto(`${url}?theme=night`, { waitUntil: 'load', timeout: 60000 })
  await waitForReady(wxPage)
  await screenshot(wxPage, 'mobile-night')

  await wxPage.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await wxPage.goto(`${url}?theme=day`, { waitUntil: 'load', timeout: 60000 })
  await waitForReady(wxPage)
  const landscapeOverflow = await wxPage.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  await screenshot(wxPage, 'mobile-landscape')
  check('横屏 844×390 无横向溢出', () => {
    assert.ok(landscapeOverflow.scrollWidth <= landscapeOverflow.innerWidth + 1)
  })
  await wxPage.close()

  /* ========================================================================
   * 4. WebGL Unavailable Fallback Check
   * ====================================================================== */
  console.log('\n[4. WebGL fallback]')
  const noGlPage = await browser.newPage()
  noGlPage.setDefaultTimeout(15000)
  const noGlErrors = []
  noGlPage.on('pageerror', (error) => noGlErrors.push(error.message))
  await noGlPage.evaluateOnNewDocument(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function patched(type, ...args) {
      if (typeof type === 'string' && type.startsWith('webgl')) return null
      return original.call(this, type, ...args)
    }
  })
  await noGlPage.goto(`${url}?theme=day`, { waitUntil: 'load', timeout: 60000 })
  await noGlPage.waitForSelector('.scene-fallback .fallback-note', { timeout: 15000 })
  await wait(400)
  const noGl = await noGlPage.evaluate(() => ({
    scene: document.querySelector('.stage')?.getAttribute('data-scene'),
    fallbackVisible: Boolean(document.querySelector('.scene-fallback')),
    loadingHidden: document.querySelector('.loading')?.classList.contains('hidden'),
  }))
  await screenshot(noGlPage, 'webgl-fallback')
  check('无 WebGL 时渲染静态水墨画卷且无未捕获异常', () => {
    assert.equal(noGl.scene, 'fallback')
    assert.equal(noGl.fallbackVisible, true)
    assert.equal(noGl.loadingHidden, true)
    assert.deepEqual(noGlErrors, [])
  })
  await noGlPage.close()

  /* ========================================================================
   * 5. Final Error Gate
   * ====================================================================== */
  check('全流程无未捕获 pageerror', () => assert.deepEqual(pageErrors, []))
  const unexpectedErrors = consoleErrors.filter(
    (text) => !text.includes('DevTools') && !text.includes('favicon'),
  )
  check('全流程无 console.error', () => assert.deepEqual(unexpectedErrors, []))
  const realFailedRequests = failedRequests.filter((item) => !item.includes('favicon'))
  check('无本地资源请求失败', () => assert.deepEqual(realFailedRequests, []))

  const report = {
    url,
    chrome: chromePath,
    bundle: {
      packageName: pkg.name,
      woff2Files,
      woff2Size,
      chunkSizes,
    },
    checks,
    pageErrors,
    consoleErrors,
    failedRequests,
    timestamp: new Date().toISOString(),
  }
  await writeFile(path.join(artifactsDir, 'verify-report.json'), JSON.stringify(report, null, 2), 'utf8')

  const failed = checks.filter((item) => !item.ok)
  console.log(`\n[verify] ${checks.length - failed.length}/${checks.length} 项通过`)
  console.log(`[verify] 截图目录：${path.relative(root, shotsDir)}/`)
  if (failed.length > 0) {
    console.error(`\n[verify] 失败项：\n${failed.map((item) => ` - ${item.name}: ${item.details}`).join('\n')}`)
    process.exitCode = 1
  }
} finally {
  if (browser) await browser.close().catch(() => {})
  if (previewServer) {
    await new Promise((resolve) => {
      previewServer.httpServer.close(() => resolve())
      setTimeout(resolve, 3000)
    }).catch(() => {})
  }
}
