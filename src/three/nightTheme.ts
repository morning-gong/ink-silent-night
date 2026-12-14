import * as THREE from 'three'

export interface ThemeUniformTargets {
  renderer?: THREE.WebGLRenderer
  paperNightUniform?: { value: number }
  mountainUniforms?: {
    uInkSoft?: { value: THREE.Color }
    uPaper?: { value: THREE.Color }
  }
  groundUniforms?: {
    uInk?: { value: THREE.Color }
    uWarm?: { value: THREE.Color }
  }
  mistUniforms?: {
    uInk?: { value: THREE.Color }
    uWarm?: { value: THREE.Color }
  }
  snowUniforms?: {
    uSnow?: { value: THREE.Color }
    uNight?: { value: number }
  }
  inkUniforms?: {
    uInk?: { value: THREE.Color }
    uWarm?: { value: THREE.Color }
    uRed?: { value: THREE.Color }
    uGold?: { value: THREE.Color }
    uPaper?: { value: THREE.Color }
    uGinger?: { value: THREE.Color }
    uNight?: { value: number }
  }
  goldUniforms?: {
    uGold?: { value: THREE.Color }
    uGlow?: { value: THREE.Color }
    uInk?: { value: THREE.Color }
    uNight?: { value: number }
  }
  decorUniforms?: {
    uInk?: { value: THREE.Color }
    uRed?: { value: THREE.Color }
    uGold?: { value: THREE.Color }
    uGlow?: { value: THREE.Color }
    uPaper?: { value: THREE.Color }
    uNight?: { value: number }
  }
}

const DAY_PAPER = new THREE.Color('#f4efe4')
const NIGHT_PAPER = new THREE.Color('#0f1726')

const DAY_MOUNTAIN_INK = new THREE.Color('#6c665a')
const NIGHT_MOUNTAIN_INK = new THREE.Color('#5a7299')

const DAY_GROUND_INK = new THREE.Color('#26231e')
const NIGHT_GROUND_INK = new THREE.Color('#6b82a6')
const DAY_GROUND_WARM = new THREE.Color('#7a6a52')
const NIGHT_GROUND_WARM = new THREE.Color('#30415e')

const DAY_MIST_INK = new THREE.Color('#5b554a')
const NIGHT_MIST_INK = new THREE.Color('#405578')
const DAY_MIST_WARM = new THREE.Color('#8a7a63')
const NIGHT_MIST_WARM = new THREE.Color('#5c7296')

// 雪点：昼为淡墨雪，夜为银白雪
const DAY_SNOW = new THREE.Color('#5c5a55')
const NIGHT_SNOW = new THREE.Color('#e3ecf7')

// 树体主墨与挂饰色彩
const DAY_TREE_INK = new THREE.Color('#120f0b')
const NIGHT_TREE_INK = new THREE.Color('#c8d5e8')
const DAY_TREE_WARM = new THREE.Color('#6b563d')
const NIGHT_TREE_WARM = new THREE.Color('#9db1cc')

const DAY_RED = new THREE.Color('#a33b2e')
const NIGHT_RED = new THREE.Color('#d15b4c')

const DAY_GOLD = new THREE.Color('#a9853c')
const NIGHT_GOLD = new THREE.Color('#f0d494')

const DAY_GLOW = new THREE.Color('#e6c98f')
const NIGHT_GLOW = new THREE.Color('#ffefc2')

const DAY_INK_PAPER = new THREE.Color('#f4eddd')
const NIGHT_INK_PAPER = new THREE.Color('#eef2f7')

const DAY_GINGER = new THREE.Color('#cf9433')
const NIGHT_GINGER = new THREE.Color('#e0a643')

const scratchColor = new THREE.Color()

/**
 * 平滑插值日 / 夜主题色彩与亮度权重（nightWeight ∈ [0, 1]）。
 * 覆盖 WebGL 清屏纸色、远山、地面墨痕、墨气、雪点、树体与暖金灯串。
 */
export function lerpNightTheme(nightWeight: number, targets: ThemeUniformTargets): void {
  const t = THREE.MathUtils.clamp(nightWeight, 0, 1)

  if (targets.paperNightUniform) {
    targets.paperNightUniform.value = t
  }

  if (targets.renderer) {
    scratchColor.copy(DAY_PAPER).lerp(NIGHT_PAPER, t)
    targets.renderer.setClearColor(scratchColor, 1)
  }

  if (targets.mountainUniforms) {
    targets.mountainUniforms.uInkSoft?.value.copy(DAY_MOUNTAIN_INK).lerp(NIGHT_MOUNTAIN_INK, t)
    targets.mountainUniforms.uPaper?.value.copy(DAY_PAPER).lerp(NIGHT_PAPER, t)
  }

  if (targets.groundUniforms) {
    targets.groundUniforms.uInk?.value.copy(DAY_GROUND_INK).lerp(NIGHT_GROUND_INK, t)
    targets.groundUniforms.uWarm?.value.copy(DAY_GROUND_WARM).lerp(NIGHT_GROUND_WARM, t)
  }

  if (targets.mistUniforms) {
    targets.mistUniforms.uInk?.value.copy(DAY_MIST_INK).lerp(NIGHT_MIST_INK, t)
    targets.mistUniforms.uWarm?.value.copy(DAY_MIST_WARM).lerp(NIGHT_MIST_WARM, t)
  }

  if (targets.snowUniforms) {
    targets.snowUniforms.uSnow?.value.copy(DAY_SNOW).lerp(NIGHT_SNOW, t)
    if (targets.snowUniforms.uNight) targets.snowUniforms.uNight.value = t
  }

  if (targets.inkUniforms) {
    targets.inkUniforms.uInk?.value.copy(DAY_TREE_INK).lerp(NIGHT_TREE_INK, t)
    targets.inkUniforms.uWarm?.value.copy(DAY_TREE_WARM).lerp(NIGHT_TREE_WARM, t)
    targets.inkUniforms.uRed?.value.copy(DAY_RED).lerp(NIGHT_RED, t)
    targets.inkUniforms.uGold?.value.copy(DAY_GOLD).lerp(NIGHT_GOLD, t)
    targets.inkUniforms.uPaper?.value.copy(DAY_INK_PAPER).lerp(NIGHT_INK_PAPER, t)
    targets.inkUniforms.uGinger?.value.copy(DAY_GINGER).lerp(NIGHT_GINGER, t)
    if (targets.inkUniforms.uNight) targets.inkUniforms.uNight.value = t
  }

  if (targets.goldUniforms) {
    targets.goldUniforms.uGold?.value.copy(DAY_GOLD).lerp(NIGHT_GOLD, t)
    targets.goldUniforms.uGlow?.value.copy(DAY_GLOW).lerp(NIGHT_GLOW, t)
    targets.goldUniforms.uInk?.value.copy(DAY_TREE_INK).lerp(NIGHT_TREE_INK, t)
    if (targets.goldUniforms.uNight) targets.goldUniforms.uNight.value = t
  }

  if (targets.decorUniforms) {
    targets.decorUniforms.uInk?.value.copy(DAY_TREE_INK).lerp(NIGHT_TREE_INK, t)
    targets.decorUniforms.uRed?.value.copy(DAY_RED).lerp(NIGHT_RED, t)
    targets.decorUniforms.uGold?.value.copy(DAY_GOLD).lerp(NIGHT_GOLD, t)
    targets.decorUniforms.uGlow?.value.copy(DAY_GLOW).lerp(NIGHT_GLOW, t)
    targets.decorUniforms.uPaper?.value.copy(DAY_INK_PAPER).lerp(NIGHT_INK_PAPER, t)
    if (targets.decorUniforms.uNight) targets.decorUniforms.uNight.value = t
  }
}
