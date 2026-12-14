import * as THREE from 'three'

/**
 * 程序化日间宣纸纹理：米白底 + 极淡的晕染 + 纸纤维 + 细颗粒。
 */
export function createPaperTexture(size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 2D 画布，无法生成宣纸纹理')

  const base = ctx.createLinearGradient(0, 0, size, size)
  base.addColorStop(0, '#fbf8f0')
  base.addColorStop(0.5, '#f4efe4')
  base.addColorStop(1, '#ede5d4')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)

  // 大块水渍
  for (let i = 0; i < 46; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const r = 40 + Math.random() * 220
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r)
    const warm = Math.random() > 0.5
    grad.addColorStop(0, warm ? 'rgba(156, 132, 94, 0.045)' : 'rgba(120, 118, 108, 0.035)')
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 纸纤维
  ctx.lineWidth = 1
  for (let i = 0; i < 1500; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const len = 4 + Math.random() * 26
    const ang = Math.random() * Math.PI * 2
    ctx.strokeStyle = `rgba(94, 80, 56, ${0.015 + Math.random() * 0.03})`
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    ctx.stroke()
  }

  // 细颗粒
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    ctx.fillStyle = `rgba(76, 64, 44, ${0.02 + Math.random() * 0.05})`
    ctx.fillRect(x, y, 1, 1)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.needsUpdate = true
  return texture
}

/**
 * 程序化夜间宣纸纹理：深夜墨蓝（#0f1726）+ 远天冷墨晕 + 银蓝纸纤维。
 */
export function createNightPaperTexture(size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建 2D 画布，无法生成夜墨宣纸纹理')

  const base = ctx.createRadialGradient(
    size * 0.5,
    size * 0.42,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.78,
  )
  base.addColorStop(0, '#162238')
  base.addColorStop(0.55, '#0f1726')
  base.addColorStop(1, '#090e18')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)

  // 夜空淡墨晕
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const r = 50 + Math.random() * 230
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r)
    const cool = Math.random() > 0.35
    grad.addColorStop(0, cool ? 'rgba(64, 92, 138, 0.07)' : 'rgba(20, 28, 46, 0.12)')
    grad.addColorStop(1, 'rgba(15, 23, 38, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 银蓝纤维
  ctx.lineWidth = 1
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const len = 4 + Math.random() * 22
    const ang = Math.random() * Math.PI * 2
    ctx.strokeStyle = `rgba(176, 198, 232, ${0.018 + Math.random() * 0.032})`
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    ctx.stroke()
  }

  // 微弱星尘纸粒
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    ctx.fillStyle = `rgba(210, 224, 245, ${0.015 + Math.random() * 0.035})`
    ctx.fillRect(x, y, 1, 1)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.needsUpdate = true
  return texture
}

export interface PaperBackdrop {
  mesh: THREE.Mesh
  uNight: { value: number }
  dispose: () => void
}

const BACKDROP_VERTEX = /* glsl */ `
precision highp float;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`

const BACKDROP_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uDayTex;
uniform sampler2D uNightTex;
uniform float uNight;
varying vec2 vUv;

void main() {
  vec4 dayCol = texture2D(uDayTex, vUv);
  vec4 nightCol = texture2D(uNightTex, vUv);
  gl_FragColor = mix(dayCol, nightCol, clamp(uNight, 0.0, 1.0));
}
`

/**
 * WebGL 内部双色宣纸背景面：在昼（#f4efe4）与深夜墨蓝（#0f1726）之间平滑插值，
 * 确保主画面与 captureFrame() 截取圣诞贺卡时都能真实呈现夜间宣纸纹理。
 */
export function createPaperBackdrop(size = 1024): PaperBackdrop {
  const dayTex = createPaperTexture(size)
  const nightTex = createNightPaperTexture(size)
  const uNight = { value: 0 }

  const geometry = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uDayTex: { value: dayTex },
      uNightTex: { value: nightTex },
      uNight,
    },
    vertexShader: BACKDROP_VERTEX,
    fragmentShader: BACKDROP_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })

  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -100
  mesh.name = 'paper-backdrop'

  return {
    mesh,
    uNight,
    dispose: () => {
      geometry.dispose()
      material.dispose()
      dayTex.dispose()
      nightTex.dispose()
    },
  }
}
