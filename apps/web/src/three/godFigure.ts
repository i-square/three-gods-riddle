import {
  BufferAttribute,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  LatheGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three'
import { MATERIAL_GOLD } from './palette'

/**
 * 神像的几何与不随状态变化的材质。
 *
 * 全部是程序化几何：带竖向衣褶的长袍与披风、罩住头部的兜帽、交叠在胸前的双臂、一张凿出来的石面具。
 * 三尊神像共用这一份（只是各自点亮的颜色不同），所以整个应用只创建一次、不随组件卸载而销毁。
 */

type Profile = ReadonlyArray<readonly [number, number]>
type Point3 = readonly [number, number, number]

/** 兜帽与披风在正面留出的开口（弧度）。 */
const HOOD_OPENING = 1.9
const CAPE_OPENING = 2.3

/** 长袍：下摆宽、腰身收、肩部再放开。 */
const ROBE: Profile = [
  [1.3, 0.0],
  [1.28, 0.25],
  [1.16, 1.1],
  [1.02, 2.0],
  [0.9, 2.7],
  [0.86, 3.1],
  [0.96, 3.65],
  [1.08, 4.15],
  [1.06, 4.36],
  [0.8, 4.56],
  [0.46, 4.7],
  [0.0, 4.74],
]
/** 披风：从肩头一路铺展到脚边，比长袍更宽，罩住后背与两侧。 */
const CAPE: Profile = [
  [1.82, 0.02],
  [1.8, 0.3],
  [1.7, 1.3],
  [1.56, 2.4],
  [1.4, 3.3],
  [1.26, 4.0],
  [1.18, 4.4],
  [1.08, 4.62],
]
/** 兜帽：披在肩上，向上收拢成一个尖。 */
const HOOD: Profile = [
  [1.02, 4.42],
  [1.1, 4.78],
  [1.1, 5.18],
  [1.0, 5.66],
  [0.8, 6.12],
  [0.5, 6.5],
  [0.16, 6.72],
  [0.0, 6.76],
]

/**
 * 双臂都落在长袍表面之外，肘部向前弯出：
 * 左臂垂在身侧、手握住法杖；右臂横过胸前，手停在心口。
 * 每段袖子都是一根从肩到肘、再从肘到手的圆柱，肘与手各有一颗球把接缝盖住，
 * 这样手臂不会像旧版那样一半埋进袍子里、只剩拳头悬在外面。
 */
interface ArmPose {
  shoulder: Point3
  elbow: Point3
  hand: Point3
}

const LEFT_ARM: ArmPose = {
  shoulder: [-0.95, 4.38, 0.52],
  elbow: [-0.92, 3.78, 1.02],
  hand: [-0.9, 3.45, 0.86],
}
const RIGHT_ARM: ArmPose = {
  shoulder: [0.95, 4.38, 0.52],
  elbow: [0.7, 3.82, 1.14],
  hand: [-0.12, 3.52, 1.18],
}
const STAFF_BASE: Point3 = [LEFT_ARM.hand[0], 0.05, LEFT_ARM.hand[2]]
const CAPE_PLEATS = 26

/** 取出几何体上的顶点属性；类型上它可能不存在，取不到就是写错了代码。 */
function attributeOf(geometry: BufferGeometry, name: 'position' | 'normal'): BufferAttribute {
  const attribute = geometry.attributes[name]
  if (!(attribute instanceof BufferAttribute)) {
    throw new Error(`几何体缺少 ${name} 属性`)
  }
  return attribute
}

/** 轮廓最高点的高度：褶皱从上往下逐渐加深，以它为基准。 */
function topOf(profile: Profile): number {
  return profile[profile.length - 1]?.[1] ?? 0
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))
/** 以原点为中心、宽度为 `width` 的一处隆起（高斯）。 */
const bump = (distance: number, width: number): number => Math.exp(-((distance / width) ** 2))

interface PleatOptions {
  segments: number
  pleats: number
  /** 褶皱深度（相对半径的比例）随高度的变化。 */
  depth: (height: number) => number
  /** 只绕行一部分圆周时给出这两项；缺省为完整的一圈。 */
  phiStart?: number
  phiLength?: number
}

/** 某个角度、某个高度上半径被褶皱放大的比例。 */
function pleatScale(
  angle: number,
  height: number,
  pleats: number,
  depth: (height: number) => number,
): number {
  const wave = 0.5 + 0.5 * Math.cos(angle * pleats)
  return 1 + depth(height) * Math.pow(wave, 1.8)
}

/**
 * 带竖向褶皱的车削面。
 * 车削面本身是严格旋转对称的，看上去像花瓶；沿圆周做一圈余弦起伏，立刻就有了垂坠的衣褶。
 */
function pleatedLathe(profile: Profile, options: PleatOptions): LatheGeometry {
  const full = options.phiStart === undefined
  const geometry = new LatheGeometry(
    profile.map(([radius, height]) => new Vector2(radius, height)),
    options.segments,
    options.phiStart ?? 0,
    options.phiLength ?? Math.PI * 2,
  )
  const position = attributeOf(geometry, 'position')
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    const scale = pleatScale(Math.atan2(z, x), y, options.pleats, options.depth)
    position.setXYZ(i, x * scale, y, z * scale)
  }
  geometry.computeVertexNormals()
  if (full) {
    weldSeam(geometry, profile.length, options.segments)
  }
  return geometry
}

/**
 * 整圈的车削面在接缝处有两列重合的顶点，各自只累计到一侧面的法线，会留下一条可见的明暗缝。
 * 把两列的法线取平均再写回去。
 */
function weldSeam(geometry: BufferGeometry, rows: number, segments: number): void {
  const normal = attributeOf(geometry, 'normal')
  const averaged = new Vector3()
  for (let row = 0; row < rows; row += 1) {
    const first = row
    const last = segments * rows + row
    averaged
      .set(
        normal.getX(first) + normal.getX(last),
        normal.getY(first) + normal.getY(last),
        normal.getZ(first) + normal.getZ(last),
      )
      .normalize()
    normal.setXYZ(first, averaged.x, averaged.y, averaged.z)
    normal.setXYZ(last, averaged.x, averaged.y, averaged.z)
  }
  normal.needsUpdate = true
}

/** 车削面上一点的位置：角度 0 朝向正面（+Z）。 */
function onLathe(radius: number, height: number, angle: number): Vector3 {
  return new Vector3(radius * Math.sin(angle), height, radius * Math.cos(angle))
}

/** 兜帽开口的包边：从左侧的衣领起，沿开口翻过头顶，再沿右侧下来，是一整根。 */
function createHoodTrim(): TubeGeometry {
  const half = HOOD_OPENING / 2
  const up = [...HOOD].reverse().map(([radius, height]) => onLathe(radius, height, -half))
  const down = HOOD.map(([radius, height]) => onLathe(radius, height, half))
  return tubeAlong(up.concat(down), 0.014, 96)
}

/** 沿车削面的某条边生成一根细管，给它包一道边。 */
function tubeAlong(points: Vector3[], radius: number, segments: number): TubeGeometry {
  return new TubeGeometry(new CatmullRomCurve3(points), segments, radius, 8, false)
}

/** 一截圆柱形的肢体：从 `from`（较粗）伸向 `to`（较细）。 */
interface Limb {
  geometry: CylinderGeometry
  from: Vector3
  to: Vector3
  /** 圆柱摆在两端点的中点，并转到从 from 指向 to 的方向。 */
  position: Vector3
  quaternion: Quaternion
  /** 两端点之间的距离。 */
  length: number
}

function limb(from: Point3, to: Point3, radiusFrom: number, radiusTo: number): Limb {
  const start = new Vector3(...from)
  const end = new Vector3(...to)
  const span = end.clone().sub(start)
  const length = span.length()
  return {
    geometry: new CylinderGeometry(radiusTo, radiusFrom, length, 16, 1),
    from: start,
    to: end,
    position: start.clone().add(end).multiplyScalar(0.5),
    quaternion: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), span.normalize()),
    length,
  }
}

/**
 * 石面具：从单位球凿出来。
 * 下颌收窄成鹅蛋形，正面隆起一道鼻梁，鼻梁两侧按出两个浅浅的眼窝——
 * 没有起伏的面具像个蛋，有了这几处才像一张脸。
 */
function sculptMask(): SphereGeometry {
  const geometry = new SphereGeometry(1, 88, 64)
  const position = attributeOf(geometry, 'position')
  for (let i = 0; i < position.count; i += 1) {
    let x = position.getX(i)
    const y = position.getY(i)
    let z = position.getZ(i)
    // 下颌收窄
    x *= 1 + 0.24 * Math.min(0, y)
    if (z > 0) {
      const front = z
      // 鼻梁：从眉心到鼻尖的一道窄脊
      const ridge = bump(x, 0.1) * clamp01((y + 0.5) / 0.25) * (1 - clamp01((y - 0.12) / 0.2))
      const sockets =
        bump(Math.hypot(x - 0.37, y - 0.14), 0.2) + bump(Math.hypot(x + 0.37, y - 0.14), 0.2)
      // 嘴唇下方浅浅的凹陷，让下巴翘起来
      const chin = bump(Math.hypot(x, y + 0.78), 0.28)
      z += front * (0.2 * ridge - 0.1 * sockets - 0.05 * chin)
    }
    position.setXYZ(i, x, y, z)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** 一条完整的手臂：两段袖子、三个关节位。 */
export interface Arm {
  upper: Limb
  fore: Limb
  pose: ArmPose
}

export interface Figure {
  robe: BufferGeometry
  cape: BufferGeometry
  /** 披风左右两条前缘上的包边。 */
  capeTrims: readonly [BufferGeometry, BufferGeometry]
  hood: BufferGeometry
  /** 沿兜帽开口绕一圈、翻过头顶的包边。 */
  hoodTrim: BufferGeometry
  /** 单位球：使用时按 (0.36, 0.5, 0.38) 压成一张脸。 */
  mask: SphereGeometry
  /** 一个单位球，压扁后用作发光的眼缝。 */
  eye: SphereGeometry
  shoulder: SphereGeometry
  elbow: SphereGeometry
  fist: SphereGeometry
  collar: TorusGeometry
  upperBand: TorusGeometry
  wristBand: TorusGeometry
  staff: CylinderGeometry
  staffCap: CylinderGeometry
  arms: readonly [Arm, Arm]
  staffBase: Point3
  materials: {
    robe: MeshStandardMaterial
    cape: MeshStandardMaterial
    gold: MeshStandardMaterial
    mask: MeshStandardMaterial
    /** 额间的印记。 */
    mark: MeshBasicMaterial
  }
}

function makeArm(pose: ArmPose): Arm {
  return {
    pose,
    upper: limb(pose.shoulder, pose.elbow, 0.25, 0.19),
    fore: limb(pose.elbow, pose.hand, 0.19, 0.15),
  }
}

let cached: Figure | null = null

export function getFigure(): Figure {
  if (cached) {
    return cached
  }
  const capeDepth = (y: number): number => 0.025 + 0.045 * (1 - y / topOf(CAPE))
  const capeScale =
    (angle: number) =>
    (y: number): number =>
      pleatScale(angle, y, CAPE_PLEATS, capeDepth)
  const halfCape = CAPE_OPENING / 2

  cached = {
    robe: pleatedLathe(ROBE, {
      segments: 168,
      pleats: 21,
      depth: (y) => 0.015 + 0.055 * (1 - y / topOf(ROBE)),
    }),
    cape: pleatedLathe(CAPE, {
      segments: 156,
      pleats: CAPE_PLEATS,
      depth: capeDepth,
      phiStart: halfCape,
      phiLength: Math.PI * 2 - CAPE_OPENING,
    }),
    capeTrims: [
      tubeAlong(
        CAPE.map(([r, y]) => onLathe(r * capeScale(halfCape)(y), y, halfCape)),
        0.013,
        48,
      ),
      tubeAlong(
        CAPE.map(([r, y]) => onLathe(r * capeScale(-halfCape)(y), y, -halfCape)),
        0.013,
        48,
      ),
    ],
    hood: new LatheGeometry(
      HOOD.map(([radius, height]) => new Vector2(radius, height)),
      96,
      HOOD_OPENING / 2,
      Math.PI * 2 - HOOD_OPENING,
    ),
    hoodTrim: createHoodTrim(),
    mask: sculptMask(),
    eye: new SphereGeometry(1, 24, 12),
    shoulder: new SphereGeometry(0.24, 24, 16),
    elbow: new SphereGeometry(0.185, 20, 14),
    fist: new SphereGeometry(0.16, 20, 14),
    collar: new TorusGeometry(0.45, 0.045, 12, 64),
    upperBand: new TorusGeometry(0.2, 0.028, 10, 40),
    wristBand: new TorusGeometry(0.16, 0.026, 10, 40),
    staff: new CylinderGeometry(0.032, 0.04, 5.3, 14),
    staffCap: new CylinderGeometry(0.075, 0.05, 0.1, 14),
    arms: [makeArm(LEFT_ARM), makeArm(RIGHT_ARM)],
    staffBase: STAFF_BASE,
    materials: {
      robe: new MeshStandardMaterial({
        color: '#26314a',
        roughness: 0.52,
        metalness: 0.34,
        envMapIntensity: 1.5,
      }),
      cape: new MeshStandardMaterial({
        color: '#1e2740',
        roughness: 0.76,
        metalness: 0.16,
        envMapIntensity: 1.2,
        side: DoubleSide,
      }),
      gold: new MeshStandardMaterial({
        color: MATERIAL_GOLD,
        roughness: 0.26,
        metalness: 1,
        envMapIntensity: 1.7,
      }),
      mask: new MeshStandardMaterial({
        color: '#a9a191',
        roughness: 0.62,
        metalness: 0.02,
        envMapIntensity: 0.7,
      }),
      mark: new MeshBasicMaterial({ color: '#f2d79a', toneMapped: false }),
    },
  }
  return cached
}
