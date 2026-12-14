import * as THREE from 'three'

export interface ViewPose {
  theta: number
  phi: number
  radius: number
}

export const DEFAULT_POSE: ViewPose = {
  theta: 0.24,
  phi: 1.33,
  radius: 9.8,
}

export const VIEWS: ViewPose[] = [
  { theta: 0, phi: 1.33, radius: 9.8 }, // 0: 正视图
  { theta: Math.PI / 2, phi: 1.3, radius: 9.8 }, // 1: 侧视图
  { theta: 0.36, phi: 0.42, radius: 10.6 }, // 2: 俯视图
]

const MIN_RADIUS = 4.2
const MAX_RADIUS = 14.0

/**
 * 窄屏竖屏（aspect < 0.72）自适应拉远倍率，确保两侧水墨礼盒与树身完整入镜。
 */
export function portraitRadiusScale(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0 || aspect >= 0.72) return 1.0
  return THREE.MathUtils.clamp(0.72 / aspect, 1.0, 1.34)
}

/**
 * 球面轨道相机：同时保存当前值与目标值，每帧按指数缓动逼近目标，
 * 再把相机摆到以注视点为心的球面上。输入（拖拽 / 捏合 / 滚轮 / 手势）
 * 只改目标值，缓动与摆位都收在这里。
 */
export class CameraRig {
  private theta = DEFAULT_POSE.theta
  private phi = DEFAULT_POSE.phi
  private radius = DEFAULT_POSE.radius
  private targetTheta = DEFAULT_POSE.theta
  private targetPhi = DEFAULT_POSE.phi
  private targetRadius = DEFAULT_POSE.radius
  private aspect = 1.6

  /** 当前（已缓动）方位角，供山水视差等效果读取 */
  get currentTheta(): number {
    return this.theta
  }

  get currentPhi(): number {
    return this.phi
  }

  get currentRadius(): number {
    return this.radius * portraitRadiusScale(this.aspect)
  }

  setAspect(aspect: number): void {
    if (Number.isFinite(aspect) && aspect > 0) {
      this.aspect = aspect
    }
  }

  orbit(deltaTheta: number, deltaPhi: number): void {
    this.targetTheta += deltaTheta
    this.targetPhi = THREE.MathUtils.clamp(this.targetPhi + deltaPhi, 0.22, 1.6)
  }

  setView(index: number): void {
    const view = VIEWS[index] ?? VIEWS[0]
    this.targetTheta = view.theta
    this.targetPhi = view.phi
    this.targetRadius = view.radius
  }

  reset(): void {
    this.targetTheta = DEFAULT_POSE.theta
    this.targetPhi = DEFAULT_POSE.phi
    this.targetRadius = DEFAULT_POSE.radius
  }

  /** 按比例推拉目标半径，范围与滚轮 / 捏合一致（4.2–14） */
  zoomBy(ratio: number): void {
    if (!Number.isFinite(ratio) || ratio <= 0) return
    this.targetRadius = THREE.MathUtils.clamp(this.targetRadius * ratio, MIN_RADIUS, MAX_RADIUS)
  }

  /** 捏合推拉：两指距离变化率先夹到 0.85–1.15，避免跳变 */
  pinchBy(distanceRatio: number): void {
    this.zoomBy(1 / Math.max(0.85, Math.min(1.15, distanceRatio)))
  }

  /** 滚轮推拉：一格约 ±8% */
  wheelBy(deltaY: number): void {
    this.zoomBy(1 + Math.sign(deltaY) * 0.08)
  }

  /** 推进一帧缓动，并把相机摆到球面上看向注视点 */
  update(dt: number, camera: THREE.PerspectiveCamera, lookAt: THREE.Vector3): void {
    const k = 1 - Math.exp(-dt * 4.2)
    this.theta += (this.targetTheta - this.theta) * k
    this.phi += (this.targetPhi - this.phi) * k
    this.radius += (this.targetRadius - this.radius) * k

    const effectiveRadius = this.radius * portraitRadiusScale(camera.aspect || this.aspect)
    const sinPhi = Math.sin(this.phi)
    camera.position.set(
      lookAt.x + effectiveRadius * sinPhi * Math.sin(this.theta),
      lookAt.y + effectiveRadius * Math.cos(this.phi),
      lookAt.z + effectiveRadius * sinPhi * Math.cos(this.theta),
    )
    camera.lookAt(lookAt)
  }
}
