import * as THREE from 'three'
import { MOON_NDC } from './glsl/gold'
import { NOISE_GLSL } from './glsl/noise'

export interface StarMoonOptions {
  starPos: THREE.Vector3
}

export interface StarMoonController {
  readonly group: THREE.Group
  setAspect: (aspect: number) => void
  update: (params: {
    time: number
    intro: number
    morph: number
    treeWeight: number
    nightWeight: number
    tornado: number
    aspect: number
  }) => void
  dispose: () => void
}

const TAU = Math.PI * 2

/**
 * 构建立体折纸五芒星（双面棱锥折面，平直法线，棱脊清晰利落）。
 */
function createOrigamiStarGeometry(
  outerRadius: number,
  innerRadius: number,
  depth: number,
  points = 5,
): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const ridgeWeights: number[] = []

  const step = Math.PI / points
  const ring: Array<[number, number]> = []
  for (let i = 0; i < points * 2; i++) {
    const angle = i * step + Math.PI / 2
    const r = i % 2 === 0 ? outerRadius : innerRadius
    ring.push([Math.cos(angle) * r, Math.sin(angle) * r])
  }

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    wa: number,
    wb: number,
    wc: number,
  ) => {
    const vA = new THREE.Vector3(a[0], a[1], a[2])
    const vB = new THREE.Vector3(b[0], b[1], b[2])
    const vC = new THREE.Vector3(c[0], c[1], c[2])
    const ab = new THREE.Vector3().subVectors(vB, vA)
    const ac = new THREE.Vector3().subVectors(vC, vA)
    const n = new THREE.Vector3().crossVectors(ab, ac).normalize()

    positions.push(...a, ...b, ...c)
    normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z)
    ridgeWeights.push(wa, wb, wc)
  }

  const frontApex: [number, number, number] = [0, 0, depth]
  const backApex: [number, number, number] = [0, 0, -depth]

  for (let i = 0; i < ring.length; i++) {
    const cur = ring[i]
    const nxt = ring[(i + 1) % ring.length]
    const isOuterCur = i % 2 === 0 ? 1 : 0.35
    const isOuterNxt = (i + 1) % 2 === 0 ? 1 : 0.35

    // 正面折面
    pushTri(frontApex, [cur[0], cur[1], 0], [nxt[0], nxt[1], 0], 1.0, isOuterCur, isOuterNxt)
    // 背面折面（反向绕序确保外法线朝外）
    pushTri(backApex, [nxt[0], nxt[1], 0], [cur[0], cur[1], 0], 1.0, isOuterNxt, isOuterCur)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('aRidge', new THREE.Float32BufferAttribute(ridgeWeights, 1))
  return geometry
}

const STAR_VERTEX = /* glsl */ `
precision highp float;
attribute float aRidge;

varying vec3 vNormalWorld;
varying vec3 vWorldPos;
varying float vRidge;

void main() {
  vRidge = aRidge;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vNormalWorld = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const STAR_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uNight;
uniform float uOpacity;

varying vec3 vNormalWorld;
varying vec3 vWorldPos;
varying float vRidge;

void main() {
  if (uOpacity < 0.01) discard;

  vec3 N = normalize(vNormalWorld);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L1 = normalize(vec3(0.45, 0.80, 0.65));
  vec3 L2 = normalize(vec3(-0.60, 0.25, 0.55));
  vec3 H1 = normalize(L1 + V);

  float diff = max(dot(N, L1), 0.0) * 0.72 + max(dot(N, L2), 0.0) * 0.32;
  float spec = pow(max(dot(N, H1), 0.0), 22.0);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  float shimmer = 0.94 + 0.06 * sin(uTime * 2.6);

  // 白天：温润古金折纸（带清晰折面明暗与古铜细棱，在宣纸上利落高雅）
  vec3 dayDark = vec3(0.56, 0.39, 0.14);
  vec3 dayMid = vec3(0.84, 0.65, 0.28);
  vec3 dayBright = vec3(0.99, 0.92, 0.68);
  vec3 dayCol = mix(dayDark, dayMid, 0.35 + diff * 0.65);
  dayCol = mix(dayCol, dayBright, spec * 0.85 + vRidge * 0.18);
  // 极细古铜描边勾出折纸星轮廓
  dayCol = mix(dayCol, vec3(0.32, 0.22, 0.09), rim * 0.32);

  // 夜晚：璀璨暖金宫灯星
  vec3 nightMid = vec3(0.95, 0.76, 0.35);
  vec3 nightHot = vec3(1.0, 0.96, 0.80);
  vec3 nightCol = mix(nightMid, nightHot, 0.32 + diff * 0.48 + spec * 0.65 + vRidge * 0.22) * shimmer;
  nightCol += vec3(1.0, 0.88, 0.55) * rim * 0.35;

  vec3 col = mix(dayCol, nightCol, uNight);
  gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
}
`

const STAR_HALO_VERTEX = /* glsl */ `
precision highp float;
varying vec2 vUv;

void main() {
  vUv = uv;
  // 始终面向相机的纯净光晕广告牌
  vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mvCenter.xy += position.xy;
  gl_Position = projectionMatrix * mvCenter;
}
`

const STAR_HALO_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uNight;
uniform float uOpacity;

varying vec2 vUv;

void main() {
  if (uOpacity < 0.01) discard;
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  // 极其柔和干净的星光晕 + 细微十字星芒
  float radial = exp(-r * r * 5.2);
  float crossRay = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.6)
                 + exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.6);
  float pulse = 0.90 + 0.10 * sin(uTime * 2.2);

  float dayStrength = (radial * 0.28 + crossRay * 0.14) * pulse;
  float nightStrength = (radial * 0.68 + crossRay * 0.38) * pulse;
  float a = mix(dayStrength, nightStrength, uNight) * uOpacity;
  if (a < 0.004) discard;

  vec3 dayCol = vec3(0.92, 0.78, 0.44);
  vec3 nightCol = mix(vec3(1.0, 0.82, 0.42), vec3(1.0, 0.96, 0.82), radial);
  vec3 col = mix(dayCol, nightCol, uNight);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`

const MOON_VERTEX = /* glsl */ `
precision highp float;

uniform float uAspect;
uniform float uScale;

varying vec2 vUv;

void main() {
  vUv = uv;
  vec2 ndcOffset = vec2(position.x * uScale / max(uAspect, 0.35), position.y * uScale);
  vec2 ndc = vec2(${MOON_NDC.x.toFixed(2)}, ${MOON_NDC.y.toFixed(2)}) + ndcOffset;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`

const MOON_FRAGMENT = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uNight;
uniform float uOpacity;

varying vec2 vUv;

${NOISE_GLSL}

void main() {
  if (uOpacity < 0.005) discard;
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  // 清亮干净的满月圆盘（半径 0.34）+ 柔润月华外晕
  float moonR = 0.34;
  float disc = smoothstep(moonR + 0.018, moonR - 0.012, r);
  float edgeRim = smoothstep(moonR + 0.025, moonR, r) * (1.0 - smoothstep(moonR - 0.005, moonR - 0.04, r));
  float innerGlow = exp(-r * r * 6.5);
  float outerHalo = exp(-r * r * 2.8) * 0.45;

  // 极其细微的月面水墨云纹与桂影
  float cloud = noise3(vec3(p * 3.4 + vec2(uTime * 0.04, 0.0), 1.7));
  float mistBand = smoothstep(0.28, -0.05, p.y + (cloud - 0.5) * 0.24) * smoothstep(-0.48, -0.10, p.y);

  // 白天宣纸上的水墨素月：温润月白圆盘 + 极雅致淡金细圈 + 轻云晕染（彻底干净不脏）
  vec3 dayDisc = mix(vec3(0.99, 0.975, 0.935), vec3(0.93, 0.87, 0.72), smoothstep(0.0, moonR, r) * 0.55);
  dayDisc = mix(dayDisc, vec3(0.86, 0.82, 0.74), mistBand * 0.22);
  vec3 dayRing = vec3(0.68, 0.57, 0.36);
  vec3 dayHalo = vec3(0.85, 0.78, 0.62);
  vec3 dayCol = mix(dayHalo, dayDisc, disc);
  dayCol = mix(dayCol, dayRing, edgeRim * 0.72);
  float dayAlpha = clamp(disc * 0.94 + edgeRim * 0.58 + outerHalo * 0.48, 0.0, 1.0);

  // 夜晚墨蓝夜空上的皎洁明月：莹润银金月面 + 柔光月华
  vec3 nightDisc = mix(vec3(1.0, 0.985, 0.94), vec3(0.96, 0.88, 0.68), smoothstep(0.0, moonR, r) * 0.42);
  nightDisc = mix(nightDisc, vec3(0.82, 0.86, 0.94), mistBand * 0.16);
  vec3 nightHalo = mix(vec3(0.76, 0.84, 0.95), vec3(1.0, 0.90, 0.64), innerGlow);
  vec3 nightCol = mix(nightHalo, nightDisc, disc);
  float nightAlpha = clamp(disc * 0.98 + innerGlow * 0.48 + outerHalo * 0.62, 0.0, 1.0);

  vec3 col = mix(dayCol, nightCol, uNight);
  float alpha = mix(dayAlpha, nightAlpha, uNight) * uOpacity;
  if (alpha < 0.005) discard;

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`

export function buildStarMoon(options: StarMoonOptions): StarMoonController {
  const { starPos } = options
  const group = new THREE.Group()
  group.name = 'star-moon-system'

  const starGroup = new THREE.Group()
  starGroup.position.copy(starPos)
  group.add(starGroup)

  // 主立体折纸五芒星（始终清晰呈现五芒折纸造型，绝不转成扁片）
  const primaryGeo = createOrigamiStarGeometry(0.22, 0.092, 0.082, 5)
  const starUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uOpacity: { value: 1 },
  }
  const starMat = new THREE.ShaderMaterial({
    uniforms: starUniforms,
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: true,
  })
  const primaryStar = new THREE.Mesh(primaryGeo, starMat)
  primaryStar.renderOrder = 5
  starGroup.add(primaryStar)

  // 错位副芒星（旋转 36° 营造十芒星华层次，且与主星同向摆动保证轮廓饱满）
  const secondaryGeo = createOrigamiStarGeometry(0.145, 0.052, 0.042, 5)
  const secondaryStar = new THREE.Mesh(secondaryGeo, starMat)
  secondaryStar.rotation.z = Math.PI / 5
  secondaryStar.renderOrder = 5
  starGroup.add(secondaryStar)

  // 精致的细金星环（东方窗棂圆环托住立体星）
  const ringGeo = new THREE.TorusGeometry(0.17, 0.0058, 8, 44)
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xd8b45c,
    transparent: true,
    opacity: 0.78,
  })
  const ringMesh = new THREE.Mesh(ringGeo, ringMat)
  ringMesh.renderOrder = 4
  starGroup.add(ringMesh)

  // 柔净星光晕广告牌
  const haloGeo = new THREE.PlaneGeometry(0.95, 0.95)
  const haloUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uOpacity: { value: 1 },
  }
  const haloMat = new THREE.ShaderMaterial({
    uniforms: haloUniforms,
    vertexShader: STAR_HALO_VERTEX,
    fragmentShader: STAR_HALO_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  })
  const haloMesh = new THREE.Mesh(haloGeo, haloMat)
  haloMesh.renderOrder = 4
  starGroup.add(haloMesh)

  // 散墨清月（NDC 空间渲染，散墨后高悬西湖山水之上）
  const moonGeo = new THREE.PlaneGeometry(2, 2)
  const moonUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uOpacity: { value: 0 },
    uAspect: { value: 16 / 9 },
    uScale: { value: 0.24 },
  }
  const moonMat = new THREE.ShaderMaterial({
    uniforms: moonUniforms,
    vertexShader: MOON_VERTEX,
    fragmentShader: MOON_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  const moonMesh = new THREE.Mesh(moonGeo, moonMat)
  moonMesh.frustumCulled = false
  moonMesh.renderOrder = 5
  group.add(moonMesh)

  const ringDay = new THREE.Color('#c79f48')
  const ringNight = new THREE.Color('#fce29f')

  return {
    group,
    setAspect: (aspect: number) => {
      moonUniforms.uAspect.value = aspect
      moonUniforms.uScale.value = aspect < 1 ? 0.21 : 0.24
    },
    update: ({ time, intro, morph, treeWeight, nightWeight, tornado, aspect }) => {
      // 树顶星显示权重：开场 0.56~0.92 亮起，散墨时 0.05~0.48 渐隐飞升
      const introStar = THREE.MathUtils.smoothstep(intro, 0.54, 0.92)
      const starFade = 1 - THREE.MathUtils.smoothstep(morph, 0.04, 0.46)
      const starOpacity = introStar * starFade * treeWeight

      starGroup.visible = starOpacity > 0.008
      if (starGroup.visible) {
        const floatY = Math.sin(time * 1.1) * 0.02 + morph * 0.42
        starGroup.position.set(starPos.x, starPos.y + floatY, starPos.z)
        const scale = THREE.MathUtils.lerp(0.25, 1.0, introStar) * (1 - morph * 0.35)
        starGroup.scale.setScalar(Math.max(0.01, scale))

        // 平时以 ±22° 轻盈折面摆动，让五芒星轮廓在任意时刻都饱满利落；龙卷风时高速自旋
        const swayYaw = Math.sin(time * 0.72) * 0.38
        const swirlSpin = tornado * time * 3.4
        primaryStar.rotation.y = swayYaw + swirlSpin
        secondaryStar.rotation.y = swayYaw * 0.65 - swirlSpin * 0.7
        ringMesh.rotation.y = time * 0.55 + swirlSpin * 0.5
        ringMesh.rotation.x = Math.sin(time * 0.6) * 0.16

        starUniforms.uTime.value = time
        starUniforms.uNight.value = nightWeight
        starUniforms.uOpacity.value = starOpacity

        haloUniforms.uTime.value = time
        haloUniforms.uNight.value = nightWeight
        haloUniforms.uOpacity.value = starOpacity

        ringMat.color.copy(ringDay).lerp(ringNight, nightWeight)
        ringMat.opacity = (0.72 + nightWeight * 0.22) * starOpacity
      }

      // 散墨清月显示权重：morph 从 0.40 过渡到 0.92 优雅浮现
      const moonOpacity = THREE.MathUtils.smoothstep(morph, 0.40, 0.92)
      moonMesh.visible = moonOpacity > 0.005
      if (moonMesh.visible) {
        moonUniforms.uTime.value = time
        moonUniforms.uNight.value = nightWeight
        moonUniforms.uOpacity.value = moonOpacity
        moonUniforms.uAspect.value = aspect
        moonUniforms.uScale.value = aspect < 1 ? 0.21 : 0.24
      }
    },
    dispose: () => {
      primaryGeo.dispose()
      secondaryGeo.dispose()
      starMat.dispose()
      ringGeo.dispose()
      ringMat.dispose()
      haloGeo.dispose()
      haloMat.dispose()
      moonGeo.dispose()
      moonMat.dispose()
    },
  }
}
