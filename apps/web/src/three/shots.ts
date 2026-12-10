import { Vector3 } from 'three'
import { HEAD_WORLD_Y } from './palette'

/**
 * 镜头的几个机位。每个机位只描述"看哪里、从哪个方向看、画面里至少要装下多大的范围"，
 * 实际站多远由画幅比例现场算出——所以同一个机位在宽屏、竖屏手机上都能把该装下的东西装进画面。
 *
 * 每个函数都把结果写进调用方给的 `out` 里而不是新建对象：它们每帧都会被调用。
 */
export interface Pose {
  fov: number
  position: Vector3
  lookAt: Vector3
}

interface Framing {
  fov: number
  /** 注视点。 */
  lookAt: Vector3
  /** 从注视点指向镜头的单位方向。 */
  back: Vector3
  /** 画面在这段距离上至少要罩住的高度与宽度。 */
  fitHeight: number
  fitWidth: number
}

const GOD_PLANE_Z = -3.4
/** 全景里三位神（连同各自的挂点）横向铺开的范围。 */
const WIDE_WIDTH = 16.8

const direction = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).normalize()
const back = direction(0, -0.22, 1)
const backLow = direction(0, -0.1, 1)
const backHigh = direction(0, 0.08, 1)
const wideLookAt = new Vector3(0, 4.85, GOD_PLANE_Z)
const introLookAt = new Vector3(0, 7.4, GOD_PLANE_Z)
const revealLookAt = new Vector3(0, 4.9, GOD_PLANE_Z)

/** 画面在这段距离上实际罩住的高度：装不下要求的宽度时，按比例加大。 */
function heightFor({ fitHeight, fitWidth }: Framing, aspect: number): number {
  return Math.max(fitHeight, fitWidth / Math.max(aspect, 0.2))
}

/** 算出某个取景在给定画幅下的站位。 */
function place(framing: Framing, aspect: number, extraFov: number, out: Pose): Pose {
  const fov = framing.fov + extraFov
  const distance = heightFor(framing, aspect) / (2 * Math.tan((fov * Math.PI) / 360))
  out.fov = fov
  out.position.copy(framing.lookAt).addScaledVector(framing.back, distance)
  out.lookAt.copy(framing.lookAt)
  return out
}

/** 全景：三位神并排，光环顶上留出神谕词的位置。 */
export function frameWide(aspect: number, extraFov: number, out: Pose): Pose {
  return place(
    { fov: 42, lookAt: wideLookAt, back, fitHeight: 10.4, fitWidth: WIDE_WIDTH },
    aspect,
    extraFov,
    out,
  )
}

/**
 * 特写一位神：镜头略低于视线、稍稍仰视。
 * 站得比全景远、视角却更窄——背后的大门与日蚀被长焦推近，压在祂身后。
 */
export function frameFocus(godX: number, aspect: number, extraFov: number, out: Pose): Pose {
  const framing: Framing = {
    fov: 32,
    lookAt: new Vector3(),
    back: backLow,
    fitHeight: 7.2,
    fitWidth: 6.6,
  }
  // 面具落在画面上方约三分之一处：光环的顶端刚好贴着顶栏，胸前交叠的双臂刚好露在操作条之上。
  // 所以注视点要比面具略低。
  const headAt = 0.37
  framing.lookAt.set(
    godX * 0.16,
    HEAD_WORLD_Y - (headAt - 0.5) * heightFor(framing, aspect),
    GOD_PLANE_Z,
  )
  return place(framing, aspect, extraFov, out)
}

/** 开场：从殿门上方的高处望向三位神。 */
export function frameIntro(aspect: number, extraFov: number, out: Pose): Pose {
  return place(
    { fov: 46, lookAt: introLookAt, back: backHigh, fitHeight: 21, fitWidth: WIDE_WIDTH },
    aspect,
    extraFov,
    out,
  )
}

/** 揭晓：绕着三位神缓缓环视（减少动效时停在正前方）。 */
export function frameReveal(
  time: number,
  aspect: number,
  extraFov: number,
  reduced: boolean,
  out: Pose,
): Pose {
  const framing: Framing = { fov: 42, lookAt: revealLookAt, back, fitHeight: 10.8, fitWidth: 17.6 }
  const fov = framing.fov + extraFov
  const radius = heightFor(framing, aspect) / (2 * Math.tan((fov * Math.PI) / 360))
  const angle = reduced ? 0 : Math.sin(time * 0.16) * 0.3
  out.fov = fov
  out.position.set(Math.sin(angle) * radius, 4.5, GOD_PLANE_Z + Math.cos(angle) * radius)
  out.lookAt.copy(framing.lookAt)
  return out
}
