import * as THREE from 'three'
import { HAND_CONNECTIONS, type Landmark } from '../gesture/classify'

const JOINT_VERTEX = /* glsl */ `
precision highp float;
attribute float aSize;
varying float vSize;
void main() {
  vSize = aSize;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize;
}
`

const JOINT_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 uGold;
uniform vec3 uGlow;
uniform float uAlpha;
varying float vSize;

void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float d = length(p);
  float core = smoothstep(0.62, 0.0, d);
  float halo = exp(-d * d * 2.8) * 0.55;
  float a = (core * 0.92 + halo) * uAlpha;
  if (a < 0.01) discard;
  vec3 col = mix(uGold, uGlow, core * 0.72);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`

const FLAME_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uHold;
uniform float uAlpha;
uniform vec3 uGold;
uniform vec3 uGlow;
uniform vec3 uCinnabar;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - vec2(0.5, 0.22)) * vec2(2.4, 1.35);
  float sway = sin(uTime * 7.5) * 0.06 * max(0.0, p.y);
  p.x += sway;
  float stretch = 1.0 + uHold * 1.15;
  vec2 q = vec2(p.x * (1.25 - uHold * 0.2), p.y / stretch);
  float d = length(q);
  float core = smoothstep(0.58, 0.0, d);
  float outer = exp(-d * d * 2.4) * (0.45 + 0.55 * uHold);
  float a = (core * 0.95 + outer) * uAlpha;
  if (a < 0.01) discard;
  vec3 col = mix(uCinnabar, uGold, smoothstep(0.7, 0.2, d));
  col = mix(col, uGlow, core * (0.65 + 0.35 * uHold));
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`

const FLAME_VERTEX = /* glsl */ `
precision highp float;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const TIPS = new Set([4, 8, 12, 16, 20])

/**
 * 相机相对 / 屏幕对齐的前景金墨手影与小蜡烛 HUD。
 * 无论用户拖拽或切换正/侧/俯视，手影与蜡烛始终正对镜头留在视口前方，
 * 并在 captureFrame() 截帧期间可一键隐藏，绝不烤入圣诞贺卡 PNG。
 */
export class InkHandHud {
  private readonly hudScene = new THREE.Scene()
  private readonly hudCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  private readonly root = new THREE.Group()

  private readonly linePositions = new Float32Array(HAND_CONNECTIONS.length * 2 * 3)
  private readonly lineAttr: THREE.BufferAttribute
  private readonly lineMat: THREE.LineBasicMaterial

  private readonly jointPositions = new Float32Array(21 * 3)
  private readonly jointAttr: THREE.BufferAttribute
  private readonly jointMat: THREE.ShaderMaterial

  private readonly candleGroup = new THREE.Group()
  private readonly candleBodyMat: THREE.MeshBasicMaterial
  private readonly candleEdgeMat: THREE.LineBasicMaterial
  private readonly flameMesh: THREE.Mesh
  private readonly flameMat: THREE.ShaderMaterial

  private landmarks: Landmark[] | null = null
  private holdProgress = 0
  private activeAlpha = 0
  private time = 0
  private forceHidden = false
  private nightWeight = 0

  constructor() {
    this.hudCamera.position.z = 2

    // 骨骼线
    const lineGeo = new THREE.BufferGeometry()
    this.lineAttr = new THREE.BufferAttribute(this.linePositions, 3)
    lineGeo.setAttribute('position', this.lineAttr)
    this.lineMat = new THREE.LineBasicMaterial({
      color: 0xd4ad5a,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
    })
    const lines = new THREE.LineSegments(lineGeo, this.lineMat)
    lines.frustumCulled = false
    this.root.add(lines)

    // 21 关节点
    const jointGeo = new THREE.BufferGeometry()
    this.jointAttr = new THREE.BufferAttribute(this.jointPositions, 3)
    jointGeo.setAttribute('position', this.jointAttr)
    const jointSizes = new Float32Array(21)
    for (let i = 0; i < 21; i++) {
      jointSizes[i] = TIPS.has(i) ? 14 : i === 0 ? 12 : 9
    }
    jointGeo.setAttribute('aSize', new THREE.BufferAttribute(jointSizes, 1))
    this.jointMat = new THREE.ShaderMaterial({
      uniforms: {
        uGold: { value: new THREE.Color('#b8913f') },
        uGlow: { value: new THREE.Color('#ffebb5') },
        uAlpha: { value: 0 },
      },
      vertexShader: JOINT_VERTEX,
      fragmentShader: JOINT_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
    const joints = new THREE.Points(jointGeo, this.jointMat)
    joints.frustumCulled = false
    this.root.add(joints)

    // 手侧小蜡烛：烛身 + 墨线边 + 随 holdProgress 升腾的金色火苗
    const bodyGeo = new THREE.PlaneGeometry(0.052, 0.14)
    this.candleBodyMat = new THREE.MeshBasicMaterial({
      color: 0xf4eee0,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
    })
    const body = new THREE.Mesh(bodyGeo, this.candleBodyMat)
    body.position.y = 0.07
    this.candleGroup.add(body)

    const bodyEdges = new THREE.EdgesGeometry(bodyGeo)
    this.candleEdgeMat = new THREE.LineBasicMaterial({
      color: 0x3b3329,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
    })
    const edgeLine = new THREE.LineSegments(bodyEdges, this.candleEdgeMat)
    edgeLine.position.y = 0.07
    this.candleGroup.add(edgeLine)

    this.flameMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHold: { value: 0 },
        uAlpha: { value: 0 },
        uGold: { value: new THREE.Color('#e6c98f') },
        uGlow: { value: new THREE.Color('#fff4cf') },
        uCinnabar: { value: new THREE.Color('#c95446') },
      },
      vertexShader: FLAME_VERTEX,
      fragmentShader: FLAME_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
    const flameGeo = new THREE.PlaneGeometry(0.14, 0.24)
    this.flameMesh = new THREE.Mesh(flameGeo, this.flameMat)
    this.flameMesh.position.y = 0.22
    this.candleGroup.add(this.flameMesh)

    this.root.add(this.candleGroup)
    this.hudScene.add(this.root)
  }

  setThemeWeight(night: number): void {
    this.nightWeight = THREE.MathUtils.clamp(night, 0, 1)
    const dayGold = new THREE.Color('#a88338')
    const nightGold = new THREE.Color('#f0d494')
    const dayBody = new THREE.Color('#f4eee0')
    const nightBody = new THREE.Color('#dce5f2')
    const dayEdge = new THREE.Color('#3b3329')
    const nightEdge = new THREE.Color('#8da2c2')

    this.lineMat.color.copy(dayGold).lerp(nightGold, this.nightWeight)
    this.jointMat.uniforms.uGold.value.copy(dayGold).lerp(nightGold, this.nightWeight)
    this.candleBodyMat.color.copy(dayBody).lerp(nightBody, this.nightWeight)
    this.candleEdgeMat.color.copy(dayEdge).lerp(nightEdge, this.nightWeight)
  }

  setLandmarks(landmarks: Landmark[] | null, holdProgress: number): void {
    this.landmarks = landmarks && landmarks.length >= 21 ? landmarks : null
    this.holdProgress = THREE.MathUtils.clamp(holdProgress || 0, 0, 1)
  }

  /** 截帧期间隐藏手影与蜡烛，防止烤进圣诞贺卡 PNG */
  setVisible(visible: boolean): void {
    this.forceHidden = !visible
  }

  render(renderer: THREE.WebGLRenderer, aspect: number, dt: number): void {
    if (this.forceHidden) return

    const targetAlpha = this.landmarks ? 1 : 0
    const rate = Math.min(1, Math.max(0.05, dt) * 12)
    this.activeAlpha += (targetAlpha - this.activeAlpha) * rate
    if (this.activeAlpha < 0.01 && !this.landmarks) return

    this.time += Math.min(dt, 0.05)

    const safeAspect = Math.max(0.35, aspect || 1)
    this.hudCamera.left = -safeAspect
    this.hudCamera.right = safeAspect
    this.hudCamera.top = 1
    this.hudCamera.bottom = -1
    this.hudCamera.updateProjectionMatrix()

    if (this.landmarks) {
      const lm = this.landmarks
      const spanX = safeAspect * 0.84
      const spanY = 0.84
      const toX = (p: Landmark) => ((1 - p.x) * 2 - 1) * spanX
      const toY = (p: Landmark) => (1 - p.y * 2) * spanY

      for (let i = 0; i < 21; i++) {
        this.jointPositions[i * 3] = toX(lm[i])
        this.jointPositions[i * 3 + 1] = toY(lm[i])
        this.jointPositions[i * 3 + 2] = 0
      }
      this.jointAttr.needsUpdate = true

      for (let i = 0; i < HAND_CONNECTIONS.length; i++) {
        const [a, b] = HAND_CONNECTIONS[i]
        const base = i * 6
        this.linePositions[base] = this.jointPositions[a * 3]
        this.linePositions[base + 1] = this.jointPositions[a * 3 + 1]
        this.linePositions[base + 2] = 0
        this.linePositions[base + 3] = this.jointPositions[b * 3]
        this.linePositions[base + 4] = this.jointPositions[b * 3 + 1]
        this.linePositions[base + 5] = 0
      }
      this.lineAttr.needsUpdate = true

      // 将小蜡烛摆在手腕/掌侧旁（若靠近左边缘则切到右侧，保持始终留在画面内）
      const wristX = this.jointPositions[0]
      const wristY = this.jointPositions[1]
      const candleX = wristX > -safeAspect + 0.28 ? wristX - 0.16 : wristX + 0.16
      const candleY = THREE.MathUtils.clamp(wristY - 0.06, -0.86, 0.55)
      this.candleGroup.position.set(candleX, candleY, 0)
    }

    const alpha = this.activeAlpha
    this.lineMat.opacity = 0.58 * alpha
    this.jointMat.uniforms.uAlpha.value = 0.92 * alpha
    this.candleBodyMat.opacity = 0.88 * alpha
    this.candleEdgeMat.opacity = 0.72 * alpha

    // 蜡烛火苗随 holdProgress 升高变亮
    this.flameMat.uniforms.uTime.value = this.time
    this.flameMat.uniforms.uHold.value = this.holdProgress
    this.flameMat.uniforms.uAlpha.value = alpha * (0.45 + 0.55 * this.holdProgress)
    const flameScale = 0.75 + this.holdProgress * 0.75
    this.flameMesh.scale.set(0.85 + this.holdProgress * 0.35, flameScale, 1)
    this.flameMesh.position.y = 0.17 + flameScale * 0.045

    const prevAutoClear = renderer.autoClear
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.hudScene, this.hudCamera)
    renderer.autoClear = prevAutoClear
  }

  dispose(): void {
    this.hudScene.traverse((child) => {
      const obj = child as THREE.Mesh & { material?: THREE.Material | THREE.Material[] }
      obj.geometry?.dispose()
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose())
      else obj.material?.dispose()
    })
  }
}
