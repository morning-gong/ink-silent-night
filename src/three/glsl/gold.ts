import { NOISE_GLSL } from './noise'

/** 散墨成月时明月在 NDC 空间中的圆心位置（画面上方正中，避开右上礼签与雪球） */
export const MOON_NDC = { x: 0.0, y: 0.62 } as const

/**
 * 环树浮金萤火微粒着色器：
 * 树顶星与散墨明月已升级为独立的 3D 折纸描金星与清月模块（starMoon.ts），
 * 此处仅渲染环绕宫灯树缓缓升腾的细碎暖金尘粒，保持画面清透克制。
 */
export const GOLD_VERTEX = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uProgress;
uniform float uProj;
uniform float uSize;
uniform float uOpacity;
uniform float uTreeWeight;
uniform float uSwirl;
uniform float uIntro;
uniform float uNight;

attribute vec4 aSeed;
attribute float aSize;
attribute float aRole;
attribute vec3 aMoon;

varying float vAlpha;
varying float vSeed;

${NOISE_GLSL}

void main() {
  float isMote = (aRole > 0.5 && aRole < 1.5) ? 1.0 : 0.0;
  // 非萤火尘粒（旧版散点星与旧版星晕）由 starMoon.ts 取代，此处移出视口
  if (isMote < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vSeed = 0.0;
    return;
  }

  float r = aSeed.x;
  float p = clamp((uProgress - r * 0.3) / 0.7, 0.0, 1.0);
  p = p * p * (3.0 - 2.0 * p);

  // 微微外推，让金尘环绕在折扇宫灯外侧轻盈上升
  vec3 pos = position;
  pos.xz *= 1.12;
  float rise = fract(uTime * (0.045 + r * 0.03) + aSeed.y);
  pos.y = mix(0.22, 3.35, rise);
  pos.x += sin(uTime * 0.45 + r * 6.2831 + rise * 3.0) * 0.09;
  pos.z += cos(uTime * 0.38 + aSeed.z * 6.2831 + rise * 2.6) * 0.09;

  vec3 scattered = pos * 1.55 + vec3(
    sin(r * 12.0) * 1.8,
    0.5 + cos(r * 7.0) * 1.2,
    cos(r * 9.0) * 1.8
  );
  pos = mix(pos, scattered, p);

  float swirl = uSwirl * (1.0 - p);
  if (swirl > 0.001) {
    float hh = clamp(pos.y / 3.2, 0.0, 1.0);
    float ang = swirl * (uTime * (1.6 + hh * 3.2) + hh * 6.0 + r * 6.2831);
    float sc = cos(ang);
    float ss = sin(ang);
    pos.xz = mat2(sc, -ss, ss, sc) * pos.xz;
  }

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  float dist = max(-mv.z, 0.1);
  float basePoint = aSize * 0.62 * uSize * uProj / dist;
  gl_PointSize = clamp(basePoint, 1.5, 18.0);

  float introVis = smoothstep(0.58, 0.96, uIntro);
  float heightFade = smoothstep(0.0, 0.14, rise) * smoothstep(1.0, 0.80, rise);
  float twinkle = 0.50 + 0.50 * sin(uTime * 2.1 + r * 14.0);
  float moteAlpha = (1.0 - p) * uTreeWeight * heightFade;

  vAlpha = moteAlpha * twinkle * uOpacity * introVis * mix(0.42, 0.95, uNight);
  vSeed = r;
}
`

export const GOLD_FRAGMENT = /* glsl */ `
precision highp float;

uniform vec3 uGold;
uniform vec3 uGlow;
uniform vec3 uInk;
uniform float uNight;

varying float vAlpha;
varying float vSeed;

void main() {
  if (vAlpha < 0.004) discard;
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float d = length(p);
  if (d > 1.0) discard;

  float core = smoothstep(0.48, 0.0, d);
  float halo = exp(-d * d * 4.5) * 0.55;
  float a = (core * 0.9 + halo) * vAlpha;
  if (a < 0.004) discard;

  vec3 col = mix(uGold, uGlow, core * 0.72 + uNight * 0.18);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`
