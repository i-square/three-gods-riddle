import { AdditiveBlending, BackSide, Color, FrontSide, ShaderMaterial } from 'three'

/** 其余几个小着色器：轮廓辉光、光柱、天穹、日蚀。各自都只是一段片元着色器的事。 */

const VIEW_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`

// ─── 轮廓辉光 ───────────────────────────────────────────────────────────────
// 套在长袍外面、略大一圈的壳，只渲染背面：于是只有轮廓边缘会透出一圈光。

export const FRESNEL_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uPower;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec2 vUv;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), uPower);
    // 越靠近头顶越亮，像有光从上方落下
    float lift = 0.35 + 0.65 * vUv.y;
    float a = f * uIntensity * lift;
    gl_FragColor = vec4(uColor * a, a);
  }
`

/** 带类型的 uniform 集合：省得每次读取都要处理"可能不存在"。 */
interface Typed<T extends Record<string, unknown>> {
  uniforms: { [K in keyof T]: { value: T[K] } }
}

export type FresnelMaterial = ShaderMaterial &
  Typed<{ uColor: Color; uIntensity: number; uPower: number }>

export function createFresnelMaterial(color: string, power = 2.6): FresnelMaterial {
  return new ShaderMaterial({
    vertexShader: VIEW_VERTEX,
    fragmentShader: FRESNEL_FRAGMENT,
    uniforms: {
      uColor: { value: new Color(color) },
      uIntensity: { value: 0.3 },
      uPower: { value: power },
    },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: AdditiveBlending,
    side: BackSide,
  }) as FresnelMaterial
}

// ─── 光柱 ───────────────────────────────────────────────────────────────────
// 一个开口的圆锥，正对着视线的地方更亮、轮廓边缘淡出，看起来像一束有体积的光。

export const SHAFT_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec2 vUv;
  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    float along = smoothstep(0.0, 0.22, vUv.y) * (0.18 + 0.82 * vUv.y);
    float drift = 0.86 + 0.14 * sin(uTime * 0.6 + vUv.x * 25.13);
    float a = pow(facing, 1.7) * along * uIntensity * drift;
    gl_FragColor = vec4(uColor * a, a);
  }
`

export type ShaftMaterial = ShaderMaterial &
  Typed<{ uColor: Color; uIntensity: number; uTime: number }>

export function createShaftMaterial(color: string): ShaftMaterial {
  return new ShaderMaterial({
    vertexShader: VIEW_VERTEX,
    fragmentShader: SHAFT_FRAGMENT,
    uniforms: {
      uColor: { value: new Color(color) },
      uIntensity: { value: 0.1 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: AdditiveBlending,
    side: FrontSide,
  }) as ShaftMaterial
}

// ─── 天穹 ───────────────────────────────────────────────────────────────────
// 内翻的球面：由天顶到地平线的渐变，叠一层缓慢漂移的分形噪声当星云。

export const SKY_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uNadir;
  uniform vec3 uTintA;
  uniform vec3 uTintB;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec2 vUv;

  float hash(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
  }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z
    );
  }
  // 三层已足够表现星云的团块；星空背景铺满全屏，少了这一层迭代能省下可观的填充率。
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.1;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vNormal);
    float h = d.y;
    vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.8, h));
    col = mix(uNadir, col, smoothstep(-0.55, 0.04, h));

    vec3 drift = vec3(0.0, uTime * 0.006, 0.0);
    float n1 = fbm(d * 3.2 + drift);
    float n2 = fbm(d * 6.4 - drift * 0.6);
    float nebula = smoothstep(0.50, 0.92, n1) * smoothstep(0.30, 0.85, n2);
    col += mix(uTintA, uTintB, n2) * nebula * 0.30 * smoothstep(-0.12, 0.55, h);
    gl_FragColor = vec4(col, 1.0);
  }
`

export type SkyMaterial = ShaderMaterial &
  Typed<{
    uZenith: Color
    uHorizon: Color
    uNadir: Color
    uTintA: Color
    uTintB: Color
    uTime: number
  }>

export function createSkyMaterial(): SkyMaterial {
  const material = new ShaderMaterial({
    vertexShader: VIEW_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms: {
      uZenith: { value: new Color('#010207') },
      uHorizon: { value: new Color('#0a1226') },
      uNadir: { value: new Color('#03040a') },
      uTintA: { value: new Color('#1f6a86') },
      uTintB: { value: new Color('#5a3f9e') },
      uTime: { value: 0 },
    },
    side: BackSide,
    depthWrite: false,
    fog: false,
  })
  return material as SkyMaterial
}

// ─── 日蚀 ───────────────────────────────────────────────────────────────────
// 悬在神殿上方的一轮黑日：中心是不透光的圆盘，边缘一圈极细的亮边向外散出光晕。

export const ECLIPSE_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float disc = 1.0 - smoothstep(0.795, 0.815, r);
    float rim = exp(-abs(r - 0.82) * 42.0);
    float halo = exp(-max(r - 0.82, 0.0) * 5.0) * step(0.82, r);
    float shimmer = 0.8 + 0.2 * sin(atan(p.y, p.x) * 3.0 + uTime * 0.25);
    vec3 color = uColor * (rim * 2.6 * shimmer + halo * 0.55);
    float alpha = max(disc, clamp(rim + halo, 0.0, 1.0));
    gl_FragColor = vec4(color, alpha);
  }
`

export type EclipseMaterial = ShaderMaterial & Typed<{ uColor: Color; uTime: number }>

export function createEclipseMaterial(color: string): EclipseMaterial {
  const material = new ShaderMaterial({
    vertexShader: VIEW_VERTEX,
    fragmentShader: ECLIPSE_FRAGMENT,
    uniforms: { uColor: { value: new Color(color) }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    fog: false,
  })
  return material as EclipseMaterial
}
