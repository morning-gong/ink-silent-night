import * as THREE from 'three'

/**
 * 圣诞装饰：朱果、金珠灯串、雪团、朱金小彩带、小蜡烛与树下的墨色礼物盒。
 *
 * 朱果 / 灯串 / 雪团 / 彩带 / 蜡烛共用一次 Points 绘制：
 *   aKind = 0 朱果（朱砂红 + 墨边 + 一点金）
 *   aKind = 1 金珠灯串（暖金、缓慢呼吸）
 *   aKind = 2 雪团（纸白、落在枝梢）
 *   aKind = 3 朱金彩带（斜向短带，带金边）
 *   aKind = 4 小蜡烛（纸白烛身 + 暖金火苗）
 *
 * 它们与树共享聚散进度和静止墨流：散墨时一起飘开，凝形时回到枝头。
 */

export const DECOR_KIND = {
  bauble: 0,
  bead: 1,
  snow: 2,
  ribbon: 3,
  candle: 4,
} as const

const TAU = Math.PI * 2
const BASE_Y = 0.1
const TREE_H = 3.2

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return function random() {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface DecorGeometry {
  geometry: THREE.BufferGeometry
  count: number
  counts: Record<keyof typeof DECOR_KIND, number>
}

export function buildDecor(height: number, radius: number): DecorGeometry {
  const rand = mulberry32(20251224)
  const counts = {
    bauble: 40,
    bead: 210,
    snow: 56,
    ribbon: 34,
    candle: 7,
  }
  const count = Object.values(counts).reduce((sum, value) => sum + value, 0)

  const positions = new Float32Array(count * 3)
  const scatter = new Float32Array(count * 3)
  const seeds = new Float32Array(count * 4)
  const sizes = new Float32Array(count)
  const kinds = new Float32Array(count)

  // 对齐宣纸折扇宫灯树外缘包络，让所有挂饰优雅悬于折扇檐角外侧
  const radiusAt = (t: number) => radius * Math.pow(Math.max(0, 1 - t * 0.96), 0.92)

  let index = 0
  const push = (
    x: number,
    y: number,
    z: number,
    size: number,
    kind: number,
    scatterBoost = 1,
  ) => {
    const i3 = index * 3
    positions[i3] = x
    positions[i3 + 1] = y
    positions[i3 + 2] = z

    // 散墨目标：从树心向外推开，同时向上飘
    const angle = Math.atan2(z, x)
    const distance = (1.25 + rand() * 2.5) * scatterBoost
    scatter[i3] = Math.cos(angle) * (Math.hypot(x, z) + distance)
    scatter[i3 + 1] = y + 0.35 + rand() * 1.5
    scatter[i3 + 2] = Math.sin(angle) * (Math.hypot(x, z) + distance)

    const s4 = index * 4
    seeds[s4] = rand()
    seeds[s4 + 1] = rand()
    seeds[s4 + 2] = rand()
    seeds[s4 + 3] = rand()

    sizes[index] = size
    kinds[index] = kind
    index++
  }

  // 朱砂漆珠：沿 9 层折扇檐角错落悬垂
  for (let i = 0; i < counts.bauble; i++) {
    const tier = i % 8
    const t = 0.08 + (tier / 8) * 0.78 + rand() * 0.03
    const angle = i * 2.39996 + rand() * 0.16
    const rr = radiusAt(t) * (1.03 + rand() * 0.04)
    const y = BASE_Y + t * (height - BASE_Y) + 0.03
    const big = i % 6 === 0
    push(
      Math.cos(angle) * rr,
      y,
      Math.sin(angle) * rr,
      big ? 0.095 + rand() * 0.025 : 0.062 + rand() * 0.028,
      DECOR_KIND.bauble,
    )
  }

  // 暖金串灯微光：紧贴 3D 流金丝带盘绕 3.55 圈
  for (let i = 0; i < counts.bead; i++) {
    const u = i / (counts.bead - 1)
    const t = 0.07 + u * 0.85
    const angle = u * TAU * 3.55 + 0.5
    const rr = radiusAt(t) * 1.048
    const y = 0.14 + t * (height - 0.14) - Math.sin(u * Math.PI * 16) * 0.012
    const big = i % 10 === 0
    push(
      Math.cos(angle) * rr,
      y,
      Math.sin(angle) * rr,
      big ? 0.056 + rand() * 0.014 : 0.024 + rand() * 0.014,
      DECOR_KIND.bead,
    )
  }

  // 微霜星点：点缀在折扇外沿的清透雪晶微闪
  for (let i = 0; i < counts.snow; i++) {
    const t = 0.09 + rand() * 0.82
    const angle = rand() * TAU
    const rr = radiusAt(t) * (1.03 + rand() * 0.05)
    const y = BASE_Y + t * (height - BASE_Y) + 0.04
    push(
      Math.cos(angle) * rr,
      y,
      Math.sin(angle) * rr,
      0.036 + rand() * 0.032,
      DECOR_KIND.snow,
    )
  }

  // 宫灯朱金流苏：垂挂在折扇檐尖之下
  for (let i = 0; i < counts.ribbon; i++) {
    const tier = i % 7
    const t = 0.06 + (tier / 7) * 0.72
    const angle = i * 2.39996 + 1.15
    const rr = radiusAt(t) * 1.055
    const y = BASE_Y + t * (height - BASE_Y) - 0.01
    push(
      Math.cos(angle) * rr,
      y,
      Math.sin(angle) * rr,
      0.092 + rand() * 0.032,
      DECOR_KIND.ribbon,
    )
  }

  // 枝头小蜡烛：沿中下层折扇外缘错落摆 7 支
  for (let i = 0; i < counts.candle; i++) {
    const t = 0.14 + (i / counts.candle) * 0.66
    const angle = i * 2.39996 + 0.9
    const rr = radiusAt(t) * 1.04
    push(
      Math.cos(angle) * rr,
      BASE_Y + t * (height - BASE_Y) + 0.06,
      Math.sin(angle) * rr,
      0.105 + rand() * 0.025,
      DECOR_KIND.candle,
      0.9,
    )
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
  geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1))
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height * 0.55, 0), 9)

  return { geometry, count, counts }
}

interface GiftSpec {
  x: number
  z: number
  width: number
  height: number
  depth: number
  rotation: number
  ink: number
  ribbon: number
  seal?: boolean
}

/** 树下的五只墨色礼物盒，用金 / 朱红细带与一点印章点题 */
export function buildGifts(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'ink-gifts'

  const specs: GiftSpec[] = [
    { x: -0.9, z: 0.52, width: 0.44, height: 0.27, depth: 0.38, rotation: 0.28, ink: 0x2b241b, ribbon: 0xa8873f },
    { x: 0.64, z: 0.7, width: 0.33, height: 0.21, depth: 0.31, rotation: -0.4, ink: 0x36291e, ribbon: 0xa33b2e, seal: true },
    { x: 0.02, z: 0.98, width: 0.22, height: 0.15, depth: 0.21, rotation: 0.55, ink: 0x241f18, ribbon: 0xb79a58 },
    { x: -1.28, z: 0.92, width: 0.27, height: 0.42, depth: 0.25, rotation: -0.18, ink: 0x30271d, ribbon: 0xa33b2e },
    { x: 1.03, z: 0.38, width: 0.5, height: 0.14, depth: 0.34, rotation: 0.72, ink: 0x211c16, ribbon: 0x7d6a3d },
  ]

  for (const spec of specs) {
    const gift = new THREE.Group()
    gift.position.set(spec.x, spec.height / 2 + 0.004, spec.z)
    gift.rotation.y = spec.rotation

    const boxGeometry = new THREE.BoxGeometry(spec.width, spec.height, spec.depth)
    const boxMaterial = new THREE.MeshBasicMaterial({
      color: spec.ink,
      transparent: true,
      opacity: 0.9,
    })
    const box = new THREE.Mesh(boxGeometry, boxMaterial)
    gift.add(box)

    // 盒沿的墨线，让方块不像塑料模型
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(boxGeometry),
      new THREE.LineBasicMaterial({ color: 0x0f0d0a, transparent: true, opacity: 0.55 }),
    )
    gift.add(edges)

    const ribbonMaterial = new THREE.MeshBasicMaterial({
      color: spec.ribbon,
      transparent: true,
      opacity: 0.92,
    })
    const ribbonA = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.13, spec.height * 1.012, spec.depth * 1.012),
      ribbonMaterial,
    )
    const ribbonB = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 1.012, spec.height * 1.012, spec.depth * 0.13),
      ribbonMaterial,
    )
    gift.add(ribbonA, ribbonB)

    // 盒盖：一层极薄的深墨，让礼物盒有厚薄
    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 1.04, spec.height * 0.18, spec.depth * 1.04),
      new THREE.MeshBasicMaterial({ color: 0x17130f, transparent: true, opacity: 0.95 }),
    )
    lid.position.y = spec.height * 0.5
    gift.add(lid)

    if (spec.seal) {
      const seal = new THREE.Mesh(
        new THREE.PlaneGeometry(spec.width * 0.2, spec.width * 0.2),
        new THREE.MeshBasicMaterial({ color: 0xa33b2e, transparent: true, opacity: 0.9 }),
      )
      seal.position.set(spec.width * 0.22, spec.height * 0.18, spec.depth / 2 + 0.002)
      gift.add(seal)
    }

    // 雪落在盒盖上
    const snowCap = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.width * 0.92, spec.depth * 0.82),
      new THREE.MeshBasicMaterial({ color: 0xf3ecdd, transparent: true, opacity: 0.55 }),
    )
    snowCap.rotation.x = -Math.PI / 2
    snowCap.position.y = spec.height * 0.59
    gift.add(snowCap)

    group.add(gift)
  }

  // 礼物盒在树脚前景，最后绘制，避免被水墨粒子盖住
  group.traverse((child) => {
    child.renderOrder = 6
  })

  return group
}
