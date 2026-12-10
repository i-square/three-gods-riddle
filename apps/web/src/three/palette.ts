import type { GodId, Role } from '@three-gods/shared'

/** 场景的几何与配色常量。所有长度单位约为"米"。 */

export const DAIS_HEIGHT = 0.54
export const DAIS_FRONT = -1.4
export const DAIS_BACK = -6.6
export const DAIS_WIDTH = 18

/** 三位神站立的位置（基座底面中心）。从左到右：A、B、C。 */
export const GOD_POSITIONS: Record<GodId, readonly [number, number, number]> = {
  A: [-4.6, DAIS_HEIGHT, -3.4],
  B: [0, DAIS_HEIGHT, -3.4],
  C: [4.6, DAIS_HEIGHT, -3.4],
}

// ─── 神像的度量（相对基座顶面） ─────────────────────────────────────────────
// 镜头构图与 HUD 的挂点都由这几个数推出来，改动神像比例时只需要改这里。

/** 基座顶面：神像从这里站起。 */
export const PEDESTAL_HEIGHT = 0.6
/** 面具中心的高度。 */
export const HEAD_HEIGHT = 5.5
/** 光环中心的高度与半径。 */
export const HALO_HEIGHT = 5.65
export const HALO_RADIUS = 1.95
/** 名牌挂在面具的右上方，不挡脸。 */
export const LABEL_OFFSET: readonly [number, number] = [1.5, 1.45]
/** 神明开口时浮现的那个词停在面具的左上方，与名牌对称。 */
export const WORD_OFFSET: readonly [number, number] = [-1.6, 1.25]

/** 面具中心在世界坐标里的高度。 */
export const HEAD_WORLD_Y = DAIS_HEIGHT + PEDESTAL_HEIGHT + HEAD_HEIGHT

/** 三位神各自的标识色：只是"名字"，不透露身份。 */
export const GOD_COLORS: Record<GodId, string> = {
  A: '#7cc9ff',
  B: '#7deec3',
  C: '#d2a4ff',
}

/** 没有 3D 时，三位神在平面背景上的水平位置（与 .backdrop-flat 里的三团光对齐）。 */
export const FLAT_POSITIONS: Record<GodId, string> = { A: '21%', B: '50%', C: '79%' }

/** 揭晓时才使用的身份色。 */
export const ROLE_COLORS: Record<Role, string> = {
  True: '#ffe6a3',
  False: '#ff4f66',
  Random: '#b48cff',
}

export const STONE = {
  floor: '#0a0d15',
  dais: '#121622',
  column: '#10141f',
  trim: '#2a3145',
} as const

export const MATERIAL_GOLD = '#c9a458'
