import * as THREE from 'three'
import type { Form } from '../core/types'
import { MOON_NDC } from './glsl/gold'
import type { GiftActionKind } from './giftBox'

export type PickResult =
  | { type: 'star' }
  | { type: 'gift'; kind: GiftActionKind }
  | { type: 'advent'; day: number }
  | null

export interface PickGiftTarget {
  kind: GiftActionKind
  center: THREE.Vector3
  radius: number
  visible: boolean
}

export interface PickAdventTarget {
  day: number
  worldPos: THREE.Vector3
}

export interface PickTargets {
  morph: number
  form: Form
  starWorldPos: THREE.Vector3
  moonNdc?: { x: number; y: number }
  gifts: readonly PickGiftTarget[]
  advents: readonly PickAdventTarget[]
}

export interface PickViewport {
  width: number
  height: number
  isTouch: boolean
}

const raycaster = new THREE.Raycaster()
const projVec = new THREE.Vector3()
const sphere = new THREE.Sphere()
const rayHitPoint = new THREE.Vector3()

function toScreenPx(
  ndcX: number,
  ndcY: number,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (-ndcY * 0.5 + 0.5) * height,
  }
}

export function pickSceneTarget(
  ndc: THREE.Vector2,
  camera: THREE.Camera,
  targets: PickTargets,
  viewport: PickViewport,
): PickResult {
  const width = Math.max(1, viewport.width)
  const height = Math.max(1, viewport.height)
  const generous = viewport.isTouch || width < 768

  // 触屏 / 窄屏下热区直径 >= 56px（半径 >= 28px）
  const starHitRadiusPx = generous ? 34 : 26
  const giftHitRadiusPx = generous ? 36 : 30
  const adventHitRadiusPx = generous ? 28 : 22

  const clickPx = toScreenPx(ndc.x, ndc.y, width, height)

  camera.updateMatrixWorld()
  raycaster.setFromCamera(ndc, camera)

  // 1. 树顶星 / 散墨明月（morph = 0 与 morph = 1 均可拾取）
  if (targets.morph >= 0.45 || targets.form === 'tree') {
    const moon = targets.moonNdc ?? MOON_NDC
    projVec.copy(targets.starWorldPos).project(camera)
    const starVisibleInFront = projVec.z >= -1 && projVec.z <= 1

    const p = THREE.MathUtils.smoothstep(targets.morph, 0, 1)
    const starNdcX = starVisibleInFront ? projVec.x : moon.x
    const starNdcY = starVisibleInFront ? projVec.y : moon.y
    const effNdcX = THREE.MathUtils.lerp(starNdcX, moon.x, p)
    const effNdcY = THREE.MathUtils.lerp(starNdcY, moon.y, p)

    const starPx = toScreenPx(effNdcX, effNdcY, width, height)
    const starDistPx = Math.hypot(clickPx.x - starPx.x, clickPx.y - starPx.y)
    if (starDistPx <= starHitRadiusPx) {
      return { type: 'star' }
    }
  }

  // 2. 水墨礼盒（仅在 morph < 0.5 时可拾取）
  if (targets.morph < 0.5) {
    let bestGift: { kind: GiftActionKind; depth: number; pxDist: number } | null = null

    for (const gift of targets.gifts) {
      if (!gift.visible) continue
      projVec.copy(gift.center).project(camera)
      if (projVec.z < -1 || projVec.z > 1) continue

      const giftPx = toScreenPx(projVec.x, projVec.y, width, height)
      const pxDist = Math.hypot(clickPx.x - giftPx.x, clickPx.y - giftPx.y)

      sphere.center.copy(gift.center)
      sphere.radius = gift.radius * (generous ? 1.35 : 1.1)
      const rayHit = raycaster.ray.intersectSphere(sphere, rayHitPoint) !== null

      if (rayHit || pxDist <= giftHitRadiusPx) {
        const depth = camera.position.distanceTo(gift.center)
        if (!bestGift || depth < bestGift.depth - 0.15 || (Math.abs(depth - bestGift.depth) <= 0.15 && pxDist < bestGift.pxDist)) {
          bestGift = { kind: gift.kind, depth, pxDist }
        }
      }
    }

    if (bestGift) {
      return { type: 'gift', kind: bestGift.kind }
    }
  }

  // 3. 降临历挂饰（仅在 morph < 0.3 且 form === 'tree' 时可拾取，前景枝面优先）
  if (targets.morph < 0.3 && targets.form === 'tree') {
    let bestAdvent: { day: number; depth: number; pxDist: number } | null = null

    for (const item of targets.advents) {
      projVec.copy(item.worldPos).project(camera)
      if (projVec.z < -1 || projVec.z > 1) continue

      const itemPx = toScreenPx(projVec.x, projVec.y, width, height)
      const pxDist = Math.hypot(clickPx.x - itemPx.x, clickPx.y - itemPx.y)
      if (pxDist <= adventHitRadiusPx) {
        const depth = camera.position.distanceTo(item.worldPos)
        // 优先命中距相机最近的前景挂饰
        if (!bestAdvent || depth < bestAdvent.depth - 0.05 || (Math.abs(depth - bestAdvent.depth) <= 0.05 && pxDist < bestAdvent.pxDist)) {
          bestAdvent = { day: item.day, depth, pxDist }
        }
      }
    }

    if (bestAdvent) {
      return { type: 'advent', day: bestAdvent.day }
    }
  }

  return null
}
