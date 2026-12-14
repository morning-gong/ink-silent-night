import { NOISE_GLSL } from './noise'

/** 散墨成月时明月在 NDC 空间中的圆心位置（画面上方正中，避开右上礼签与雪球） */
export const MOON_NDC = { x: 0.0, y: 0.62 } as const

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
varying float vMoon;
varying float vMoonRim;

${NOISE_GLSL}

void main() {
  float r = aSeed.x;
  float p = clamp((uProgress - r * 0.3) / 0.7, 0.0, 1.0);
  p = p * p * (3.0 - 2.0 * p);

  float isStar = aRole < 0.5 ? 1.0 : 0.0;
  float isMote = (aRole > 0.5 && aRole < 1.5) ? 1.0 : 0.0;
  float isHalo = aRole > 1.5 ? 1.0 : 0.0;

  vec3 pos = position;
  pos.x += sin(uTime * 0.31 + r * 6.28) * 0.05;
  pos.y += cos(uTime * 0.24 + r * 4.19) * 0.05;
  pos += vec3(
    noise3(position * 1.3 + uTime * 0.1),
    noise3(position * 1.3 + 5.0 + uTime * 0.1),
    noise3(position * 1.3 + 9.0 + uTime * 0.1)
  ) * 0.06;

  vec3 scattered = pos * 1.6 + vec3(
    sin(r * 12.0) * 1.8,
    0.5 + cos(r * 7.0) * 1.2,
    cos(r * 9.0) * 1.8
  );
  // 飘散金点向外散开，树顶星辰与星晕则直接重排为高空明月
  pos = mix(pos, scattered, p * isMote);

  // 与树同步的龙卷风：金点跟着枝梢一起被卷起来
  float swirl = uSwirl * (1.0 - p);
  if (swirl > 0.001) {
    float hh = clamp(position.y / 3.2, 0.0, 1.0);
    float ang = swirl * (uTime * (1.6 + hh * 3.6) + hh * 7.0 + r * 6.2831);
    float sc = cos(ang);
    float ss = sin(ang);
    pos.xz = mat2(sc, -ss, ss, sc) * pos.xz;
    pos.xz *= 1.0 + swirl * (0.18 - hh * 0.22);
    pos.y += swirl * sin(uTime * 1.2 + hh * 9.0 + r * 6.2831) * 0.07;
  }

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  float dist = max(-mv.z, 0.1);
  float starOrHalo = 1.0 - isMote;

  // 散墨成月：树顶星与晕在 p → 1 时收拢重排到 NDC 天空正上方成一轮明月
  float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
  float moonShift = 0.004 * sin(uTime * 0.45 + r * 6.2831);
  vec2 moonNdc = vec2(${MOON_NDC.x.toFixed(2)}, ${MOON_NDC.y.toFixed(2)})
    + vec2((aMoon.x + moonShift) / max(aspect, 0.3), aMoon.y + moonShift * 0.6);
  float moonBlend = p * starOrHalo;
  gl_Position.xy = mix(gl_Position.xy, moonNdc * gl_Position.w, moonBlend);
  gl_Position.z *= 1.0 - moonBlend;

  float basePoint = aSize * uSize * uProj / dist;
  float moonPoint = mix(basePoint, max(basePoint * 1.25, aSize * 340.0), moonBlend * (1.0 - isHalo * 0.35));
  gl_PointSize = clamp(moonPoint, 1.5, 136.0);

  // 开场「初雪成树」点亮星辰与金珠
  float introStar = smoothstep(0.56, 0.90, uIntro);
  float introMote = smoothstep(0.64, 0.96, uIntro);
  float introVis = mix(introStar, introMote, isMote);

  float twinkle = 0.58 + 0.42 * sin(uTime * 1.3 + r * 12.0);
  float haloFade = mix(1.0, mix(0.18, 0.32, moonBlend), smoothstep(0.09, 0.25, aSize));

  float moteAlpha = (1.0 - p) * uTreeWeight;
  float starMoonAlpha = mix(uTreeWeight, 0.96, moonBlend);
  float roleAlpha = mix(starMoonAlpha, moteAlpha, isMote);

  vAlpha = roleAlpha * twinkle * uOpacity * haloFade * introVis;
  vAlpha *= mix(1.0, 1.22, uNight * isMote);
  vSeed = r;
  vMoon = moonBlend;
  vMoonRim = aMoon.z;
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
varying float vMoon;
varying float vMoonRim;

void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float d = length(p);
  float core = smoothstep(0.62, 0.0, d);
  float halo = exp(-d * d * 2.8) * 0.58;
  float a = (core * 0.88 + halo) * vAlpha;
  if (a < 0.004) discard;

  vec3 starCol = mix(uGold, uGlow, core * 0.65);

  // 散墨明月：日间带有冷墨月边与淡金清辉（在米白宣纸上同样清晰），夜间转为皎洁银金月华
  vec3 dayMoon = mix(mix(vec3(0.32, 0.30, 0.27), uGold, 0.55 + 0.35 * vMoonRim), uGlow, core * 0.52);
  vec3 nightMoon = mix(vec3(0.86, 0.89, 0.95), uGlow, 0.35 + core * 0.45);
  vec3 moonCol = mix(dayMoon, nightMoon, uNight);

  vec3 col = mix(starCol, moonCol, vMoon);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`
