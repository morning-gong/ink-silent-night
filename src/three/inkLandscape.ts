import * as THREE from 'three'
import landscapePointsUrl from './art/landscape-points.bin?url'

let cachedSamples: Uint16Array | null = null
let loadingPromise: Promise<Uint16Array | null> | null = null

/**
 * 异步预取西湖散墨山水点云坐标（288 KB 二进制资产），
 * 避免 ?inline base64 撑大主 JS 入口块，同时在首帧前尽快就绪。
 */
export function preloadLandscapeTargets(): Promise<Uint16Array | null> {
  if (cachedSamples) return Promise.resolve(cachedSamples)
  if (loadingPromise) return loadingPromise

  loadingPromise = (async () => {
    try {
      const response = await fetch(landscapePointsUrl)
      if (!response.ok) return null
      const buffer = await response.arrayBuffer()
      cachedSamples = new Uint16Array(buffer)
      return cachedSamples
    } catch {
      return null
    } finally {
      loadingPromise = null
    }
  })()

  return loadingPromise
}

export function hasLandscapeTargets(): boolean {
  return cachedSamples !== null
}

export function attachLandscapeTargets(geometry: THREE.BufferGeometry): boolean {
  const count = geometry.getAttribute('position').count
  const needed = count * 8

  if (cachedSamples && cachedSamples.length >= needed) {
    const buffer = new THREE.InterleavedBuffer(cachedSamples.subarray(0, needed), 8)
    geometry.setAttribute('aScroll', new THREE.InterleavedBufferAttribute(buffer, 4, 0, true))
    geometry.setAttribute('aLake', new THREE.InterleavedBufferAttribute(buffer, 4, 4, true))
    return true
  }

  // 若点云尚未 fetch 完毕，先挂零化占位缓冲以保证首帧着色器属性有效；完成后会回填真实目标
  const fallback = new Uint16Array(needed)
  const buffer = new THREE.InterleavedBuffer(fallback, 8)
  geometry.setAttribute('aScroll', new THREE.InterleavedBufferAttribute(buffer, 4, 0, true))
  geometry.setAttribute('aLake', new THREE.InterleavedBufferAttribute(buffer, 4, 4, true))
  return false
}
