import { AdditiveBlending, Color, DoubleSide, ShaderMaterial, type Side } from 'three'

/**
 * 符文环：光环、地面法阵与胸前的纹章共用这一个着色器。
 * 图形完全在片元着色器里用极坐标画出来，所以不需要任何贴图，也不会有分辨率问题。
 * 层次由外向内是：边缘双线 → 刻度 → 一圈断断续续、像文字的符文带 → 几段转动的虚线弧 → 内圈辐条与游走的光点。
 */

export const SIGIL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const SIGIL_FRAGMENT = /* glsl */ `
  precision highp float;

  uniform vec3 uColor;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uCharge;
  uniform float uRipple;
  uniform float uVariant;
  uniform float uDetail;
  varying vec2 vUv;

  const float TAU = 6.28318530718;

  float ring(float r, float radius, float width) {
    return 1.0 - smoothstep(0.0, width, abs(r - radius));
  }

  // 沿圆周等分的短刻度；phase 用于让整圈旋转
  float ticks(float angle, float count, float duty, float phase) {
    float a = fract((angle / TAU) * count + phase);
    return smoothstep(0.0, 0.05, a) * (1.0 - smoothstep(duty, duty + 0.05, a));
  }

  // 落在 band_low 与 band_high 之间的环带内
  float band(float r, float low, float high) {
    return step(low, r) * step(r, high);
  }

  float hash(float n) {
    return fract(sin(n * 127.1) * 43758.5453);
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float angle = atan(p.y, p.x);
    float t = uTime;
    float seed = uVariant * 0.37;
    float g = 0.0;

    // 最外缘：一粗一细两道线
    g += ring(r, 0.975, 0.007) * 1.5;
    g += ring(r, 0.938, 0.004) * 0.75;

    // 刻度圈：72 根短刻度缓缓正转，每 6 根夹一根长刻度
    float outer = ticks(angle, 72.0, 0.42, t * 0.0035 + seed);
    float major = ticks(angle, 12.0, 0.5, t * 0.0035 + seed);
    g += outer * band(r, 0.948, 0.962) * 0.6;
    g += major * band(r, 0.945, 0.968) * 0.45;

    // 符文带：每一格里是几段断续的短线，读起来像一圈文字；整体缓慢倒转
    float runePhase = seed * 3.0 - t * 0.010;
    float cells = 28.0;
    float cell = floor((angle / TAU) * cells + runePhase);
    float glyph = ticks(angle, cells, 0.56, runePhase) * band(r, 0.815, 0.912);
    float strokes = step(0.42, hash(cell * 7.3 + floor(r * 24.0 + hash(cell) * 5.0)));
    float lit = step(0.16, hash(cell + seed * 11.0));
    g += glyph * strokes * lit * 0.8;
    g += ring(r, 0.812, 0.004) * 0.8;
    g += ring(r, 0.915, 0.004) * 0.8;

    // 中段：两组转速不同的虚线弧
    g += ticks(angle, 3.0, 0.58, t * 0.020 + seed) * ring(r, 0.766, 0.006) * 0.9;
    g += ticks(angle, 5.0, 0.40, seed - t * 0.016) * ring(r, 0.742, 0.005) * 0.6;
    g += ring(r, 0.722, 0.004) * 0.7;

    if (uDetail > 0.5) {
      // 内圈：长短不一、隔根出现的辐条
      float slot = floor((angle / TAU) * 24.0);
      float spoke = ticks(angle, 24.0, 0.012, seed);
      float shown = step(0.35, hash(slot * 3.1 + seed));
      float reach = 0.30 + 0.34 * hash(slot + seed);
      g += spoke * shown * band(r, 0.30, reach) * 0.5;
      g += ring(r, 0.30, 0.006) * 0.8;
      g += ring(r, 0.215, 0.004) * 0.5;
      float core = 1.0 - smoothstep(0.0, 0.24, r);
      g += core * core * 0.20;

      // 三颗沿轨道游走的光点
      for (int i = 0; i < 3; i++) {
        float a = t * 0.32 + float(i) * TAU / 3.0 + seed;
        vec2 d = p - 0.505 * vec2(cos(a), sin(a));
        g += exp(-dot(d, d) * 700.0) * 1.4;
      }
    } else {
      float slot = floor((angle / TAU) * 18.0);
      float shown = step(0.4, hash(slot + seed));
      g += ticks(angle, 18.0, 0.014, seed) * shown * band(r, 0.20, 0.30 + 0.30 * hash(slot + seed)) * 0.45;
      g += ring(r, 0.50, 0.005) * 0.5;
    }

    // 沉思：一圈光从外缘向中心汇聚
    if (uCharge > 0.001) {
      float c = fract(t * 0.5 + seed);
      g += ring(r, mix(0.95, 0.08, c), 0.025) * uCharge * 1.5;
      g *= 1.0 + uCharge * 0.35;
    }
    // 开口：一圈冲击波向外扩散
    if (uRipple > 0.0) {
      g += ring(r, uRipple, 0.05 + uRipple * 0.10) * max(0.0, 1.0 - uRipple) * 3.2;
    }

    g *= 1.0 - smoothstep(0.985, 1.0, r);
    vec3 color = uColor * g * uIntensity * 1.25;
    gl_FragColor = vec4(color, clamp(g * uIntensity, 0.0, 1.0));
  }
`

export interface SigilMaterial extends ShaderMaterial {
  uniforms: {
    uColor: { value: Color }
    uTime: { value: number }
    uIntensity: { value: number }
    uCharge: { value: number }
    uRipple: { value: number }
    uVariant: { value: number }
    uDetail: { value: number }
  }
}

export function createSigilMaterial(options: {
  color: string
  variant: number
  detail?: boolean
  side?: Side
}): SigilMaterial {
  const material = new ShaderMaterial({
    vertexShader: SIGIL_VERTEX,
    fragmentShader: SIGIL_FRAGMENT,
    uniforms: {
      uColor: { value: new Color(options.color) },
      uTime: { value: Math.random() * 100 },
      uIntensity: { value: 1 },
      uCharge: { value: 0 },
      uRipple: { value: 0 },
      uVariant: { value: options.variant },
      uDetail: { value: options.detail ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: AdditiveBlending,
    side: options.side ?? DoubleSide,
  })
  return material as SigilMaterial
}
