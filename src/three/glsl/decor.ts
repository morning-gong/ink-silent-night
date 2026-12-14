import { NOISE_GLSL } from './noise'

export const DECOR_VERTEX = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uProgress;
uniform float uProj;
uniform float uSize;
uniform float uOpacity;
uniform float uSwirl;
uniform float uIntro;
uniform float uNight;

attribute vec3 aScatter;
attribute vec4 aSeed;
attribute float aSize;
attribute float aKind;

varying float vKind;
varying float vAlpha;
varying float vSeed;
varying float vSpin;

${NOISE_GLSL}

void main() {
  float r = aSeed.x;
  float p = clamp((uProgress - r * 0.30) / 0.70, 0.0, 1.0);
  p = p * p * (3.0 - 2.0 * p);

  vec3 pos = mix(position, aScatter, p);
  float arc = sin(3.14159265 * p);
  vec3 n = vec3(
    noise3(position * 0.9 + aSeed.yzw * 9.0 + uTime * 0.06),
    noise3(position * 0.9 + aSeed.zwy * 9.0 + 13.1 + uTime * 0.06),
    noise3(position * 0.9 + aSeed.wyz * 9.0 + 27.3 + uTime * 0.06)
  ) - 0.5;
  pos += n * arc * (0.25 + r * 0.5);

  // 与宣纸折扇宫灯树同步的克制轻晃，紧贴檐角不穿模
  float calm = 1.0 - p;
  float hNorm = clamp((position.y - 0.18) / 3.02, 0.0, 1.0);
  float gentleRot = sin(uTime * 0.55 + hNorm * 4.2) * (0.025 + hNorm * 0.03) * calm;
  float rc = cos(gentleRot);
  float rs = sin(gentleRot);
  pos.xz = mat2(rc, -rs, rs, rc) * pos.xz;

  // 挂坠轻摆（流苏与朱砂漆珠微动）
  float swing = aKind > 2.5 && aKind < 3.5 ? 0.010 : aKind < 0.5 ? 0.006 : 0.002;
  pos.x += sin(uTime * 1.1 + aSeed.w * 6.2831) * swing * calm;

  // 一指龙卷风：与宫灯树一起旋成走马灯旋风
  float swirl = uSwirl * (1.0 - p);
  if (swirl > 0.001) {
    float hh = clamp(position.y / 3.2, 0.0, 1.0);
    float ang = swirl * (uTime * (1.8 + hh * 2.8) + hh * 4.5 + aSeed.y * 3.1415);
    float sc = cos(ang);
    float ss = sin(ang);
    pos.xz = mat2(sc, -ss, ss, sc) * pos.xz;
    pos.xz *= 1.0 + swirl * (0.10 - hh * 0.08);
    pos.y += swirl * (hh * 0.24 + sin(uTime * 1.6 + hh * 6.0) * 0.04);
  }

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  float dist = max(-mv.z, 0.1);
  float pulse = 1.0;
  float scaleMul = 1.0;
  if (aKind < 0.5) {
    // 朱砂漆珠：小巧精致
    scaleMul = 0.72;
  } else if (aKind < 1.5) {
    // 细碎暖金微光：贴合 3D 丝带灯串呼吸闪烁
    pulse = 1.0 + 0.18 * sin(uTime * 2.2 + aSeed.w * 6.2831);
    scaleMul = 0.62;
  } else if (aKind < 2.5) {
    // 檐角微霜星点：干净清透
    scaleMul = 0.45;
  } else if (aKind < 3.5) {
    // 宫灯朱金流苏：垂挂在折扇檐尖
    scaleMul = 0.92;
  } else {
    // 枝头小蜡烛
    pulse = 1.0 + 0.06 * sin(uTime * 5.2 + aSeed.w * 16.0);
    scaleMul = 0.86;
  }
  gl_PointSize = clamp(aSize * scaleMul * uSize * pulse * uProj / dist, 1.5, 96.0);

  vKind = aKind;
  vSeed = r;
  vSpin = sin(uTime * 1.2 + aSeed.z * 6.2831) * 0.12;

  float twinkle = 0.56 + 0.44 * sin(uTime * 2.1 + r * 12.0);
  float kindAlpha = 1.0;
  if (aKind < 0.5) kindAlpha = 0.92;
  else if (aKind < 1.5) kindAlpha = mix(0.32, 0.92, uNight) * (0.55 + 0.45 * twinkle);
  else if (aKind < 2.5) kindAlpha = mix(0.45, 0.72, uNight);
  else if (aKind < 3.5) kindAlpha = 0.88;
  else kindAlpha = mix(0.62, 1.0, uNight) * (0.82 + 0.18 * sin(uTime * 3.8 + aSeed.w * 9.0));

  float introVis = smoothstep(0.60, 0.96, uIntro);
  vAlpha = uOpacity * (1.0 - p * 0.88) * kindAlpha * introVis;
}
`

export const DECOR_FRAGMENT = /* glsl */ `
precision highp float;

uniform vec3 uInk;
uniform vec3 uRed;
uniform vec3 uGold;
uniform vec3 uGlow;
uniform vec3 uPaper;
uniform float uNight;

varying float vKind;
varying float vAlpha;
varying float vSeed;
varying float vSpin;

void main() {
  if (vAlpha < 0.008) discard;
  vec2 uv = (gl_PointCoord - 0.5) * 2.0;
  uv.y = -uv.y; // y 向上为正
  float d = length(uv);

  if (vKind < 0.5) {
    // 朱砂漆珠：清透圆润朱砂釉面 + 精致金帽 + 柔亮高光（彻底去掉脏黑粗边）
    float body = smoothstep(0.76, 0.64, d);
    float rim = smoothstep(0.80, 0.72, d) * (1.0 - body);
    if (body < 0.01 && rim < 0.01 && uv.y < 0.55) discard;

    // 立体球面明暗 + 陶瓷漆釉高光
    float shade = 0.68 + 0.32 * clamp(dot(normalize(vec3(uv, sqrt(max(0.0, 0.6 - dot(uv, uv))))), normalize(vec3(-0.35, 0.55, 0.75))), 0.0, 1.0);
    vec3 deepCinnabar = uRed * 0.68;
    vec3 col = mix(deepCinnabar, uRed * 1.15, shade);
    float spec = smoothstep(0.32, 0.0, length(uv - vec2(-0.22, 0.24)));
    col = mix(col, uGlow, spec * 0.62);

    // 顶部细金珠帽与极细金挂绳
    float cap = smoothstep(0.18, 0.06, length(vec2(uv.x * 1.1, uv.y - 0.74)));
    float thread = smoothstep(0.035, 0.01, abs(uv.x)) * smoothstep(0.68, 0.96, uv.y) * 0.65;
    col = mix(col, uGold, max(cap, rim * 0.75));
    col = mix(col, uGlow, cap * 0.35);

    float a = clamp(max(max(body * 0.96, rim * 0.65), max(cap * 0.95, thread)), 0.0, 1.0) * vAlpha;
    if (a < 0.008) discard;
    gl_FragColor = vec4(col, a);
  } else if (vKind < 1.5) {
    // 暖金串灯星点：清透柔光
    if (d > 1.0) discard;
    float core = smoothstep(0.45, 0.0, d);
    float halo = exp(-d * d * 4.2) * 0.62;
    vec3 col = mix(uGold, uGlow, core * 0.78);
    gl_FragColor = vec4(col, clamp((core * 0.92 + halo) * vAlpha, 0.0, 1.0));
  } else if (vKind < 2.5) {
    // 檐角微霜星点：极干净的六瓣/菱形雪晶微闪
    if (d > 1.0) discard;
    float star = max(
      exp(-abs(uv.x) * 8.5) * exp(-abs(uv.y) * 2.4),
      exp(-abs(uv.y) * 8.5) * exp(-abs(uv.x) * 2.4)
    );
    float core = smoothstep(0.42, 0.0, d);
    vec3 col = mix(uPaper, vec3(0.95, 0.98, 1.0), uNight * 0.65);
    float a = clamp((core * 0.65 + star * 0.65) * vAlpha, 0.0, 1.0);
    if (a < 0.008) discard;
    gl_FragColor = vec4(col, a);
  } else if (vKind < 3.5) {
    // 宫灯朱金小流苏：顶绳 + 金结 + 垂直朱砂流苏穗
    float c = cos(vSpin);
    float s = sin(vSpin);
    vec2 q = mat2(c, -s, s, c) * (uv - vec2(0.0, 0.82)) + vec2(0.0, 0.82);

    float thread = smoothstep(0.04, 0.012, abs(q.x)) * smoothstep(0.42, 0.95, q.y);
    float knot = smoothstep(0.16, 0.06, length(q - vec2(0.0, 0.36)));
    // 流苏穗（上窄下微散，带细丝纹理）
    float halfW = mix(0.11, 0.21, clamp((0.28 - q.y) / 1.1, 0.0, 1.0));
    float bodyY = smoothstep(0.30, 0.22, q.y) * smoothstep(-0.84, -0.68, q.y);
    float bodyX = smoothstep(halfW + 0.03, halfW - 0.03, abs(q.x));
    float strands = 0.82 + 0.18 * sin(q.x * 54.0);
    float tassel = bodyY * bodyX * strands;

    vec3 col = mix(uRed * 0.82, uRed * 1.12, smoothstep(-0.8, 0.25, q.y));
    col = mix(col, uGold, max(knot, thread * 0.85));
    col = mix(col, uGlow, knot * 0.45);
    float a = clamp(max(max(tassel * 0.92, knot * 0.98), thread * 0.72), 0.0, 1.0) * vAlpha;
    if (a < 0.008) discard;
    gl_FragColor = vec4(col, a);
  } else {
    // 精致小蜡烛：象牙烛身 + 暖金泪滴火苗 + 柔光晕
    float body = smoothstep(0.16, 0.08, abs(uv.x)) * smoothstep(-0.78, -0.66, uv.y) * smoothstep(0.24, 0.14, uv.y);
    float flame = smoothstep(0.28, 0.02, length((uv - vec2(0.0, 0.48)) * vec2(1.85, 1.0)));
    float halo = exp(-length(uv - vec2(0.0, 0.46)) * 3.8) * (0.48 + uNight * 0.38);
    float wick = smoothstep(0.028, 0.006, abs(uv.x)) * smoothstep(0.26, 0.16, abs(uv.y - 0.26));

    vec3 col = mix(uPaper, uGold, 0.12);
    col = mix(col, uGold, flame * 0.65);
    col = mix(col, uGlow, flame * flame * 0.75);
    col = mix(col, uInk, wick * 0.75);
    float a = clamp(max(body * 0.92, max(flame, halo * 0.72)), 0.0, 1.0) * vAlpha;
    if (a < 0.008) discard;
    gl_FragColor = vec4(col, a);
  }
}
`
