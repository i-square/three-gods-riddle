import type { GodId, RolesMap, Word } from '@three-gods/shared'
import { create } from 'zustand'

/**
 * 游戏状态与 3D 场景之间的桥。
 *
 * 场景里的组件只在挂载时渲染一次；之后每一帧直接读取这里的数值去驱动 uniform，
 * 不经过 React 重渲染。这样"神明苏醒 / 沉思 / 开口"这些连续过渡才能保持流畅。
 */

export type SceneMode = 'idle' | 'intro' | 'play' | 'reveal'

export interface SpeakEvent {
  /** 递增序号：即使同一句话被重放，场景也能再次触发动画。 */
  seq: number
  god: GodId
  word: Word | 'silence'
}

interface SceneState {
  mode: SceneMode
  focus: GodId | null
  hovered: GodId | null
  /** 正在沉思的神。 */
  charge: GodId | null
  speak: SpeakEvent | null
  /** 终局后公开的真实身份；为 null 时尚未揭晓。 */
  truth: RolesMap | null
  /** 没有 WebGL、以平面模式呈现时为真：名牌得不到 3D 投影，得自己定位。 */
  flat: boolean
  setMode(mode: SceneMode): void
  setFocus(god: GodId | null): void
  setHovered(god: GodId | null): void
  setCharge(god: GodId | null): void
  emitSpeak(god: GodId, word: Word | 'silence'): void
  setTruth(truth: RolesMap | null): void
  setFlat(flat: boolean): void
}

let speakSeq = 0

export const useSceneStore = create<SceneState>()((set) => ({
  mode: 'idle',
  focus: null,
  hovered: null,
  charge: null,
  speak: null,
  truth: null,
  flat: false,

  setMode: (mode) => set({ mode }),
  setFocus: (focus) => set({ focus }),
  setHovered: (hovered) => set({ hovered }),
  setCharge: (charge) => set({ charge }),
  emitSpeak: (god, word) => set({ speak: { seq: (speakSeq += 1), god, word } }),
  setTruth: (truth) => set({ truth }),
  setFlat: (flat) => set({ flat }),
}))
