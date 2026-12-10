import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { useUiStore } from '@/state/uiStore'
import { isSoftwareRenderer } from './quality'
import { useSceneStore, type RenderTier } from './sceneStore'

/**
 * 运行时画质自适应（只在用户选择 auto 时生效）。
 *
 * 每 2.5 秒统计一次帧率：
 * - 连续两段低于 40 fps → 降一档（full → balanced → minimal）；
 * - 连续三段高于 56 fps 且当前是 balanced → 升到 full。
 *
 * 用连续多段做迟滞，避免帧率抖动时画面反复切换。forced high/low 完全不做调整，
 * 方便截图与弱机手动锁定。
 */
const WINDOW_SECONDS = 2.5
const SLOW_FPS = 40
const FAST_FPS = 56
const DOWN_AFTER = 2
const UP_AFTER = 3

interface WindowStats {
  time: number
  frames: number
  slow: number
  fast: number
}

function demote(tier: RenderTier): RenderTier | null {
  if (tier === 'full') {
    return 'balanced'
  }
  if (tier === 'balanced') {
    return 'minimal'
  }
  return null
}

export function AdaptiveQuality() {
  const quality = useUiStore((state) => state.quality)
  const software = useMemo(() => isSoftwareRenderer(), [])
  const stats = useRef<WindowStats>({ time: 0, frames: 0, slow: 0, fast: 0 })

  // 切回 auto 时重新从 balanced 起步；软件渲染直接锁在 minimal。
  useEffect(() => {
    if (quality !== 'auto') {
      return
    }
    stats.current = { time: 0, frames: 0, slow: 0, fast: 0 }
    useSceneStore.getState().setRenderTier(software ? 'minimal' : 'balanced')
  }, [quality, software])

  useFrame((_, delta) => {
    if (quality !== 'auto' || software) {
      return
    }
    const window = stats.current
    window.time += Math.min(delta, 0.1)
    window.frames += 1
    if (window.time < WINDOW_SECONDS) {
      return
    }
    const fps = window.frames / window.time
    window.time = 0
    window.frames = 0
    if (fps < SLOW_FPS) {
      window.slow += 1
      window.fast = 0
    } else if (fps > FAST_FPS) {
      window.fast += 1
      window.slow = 0
    } else {
      window.slow = 0
      window.fast = 0
    }

    const scene = useSceneStore.getState()
    if (window.slow >= DOWN_AFTER) {
      window.slow = 0
      const next = demote(scene.renderTier)
      if (next) {
        scene.setRenderTier(next)
      }
    } else if (window.fast >= UP_AFTER && scene.renderTier === 'balanced') {
      window.fast = 0
      scene.setRenderTier('full')
    }
  })

  return null
}
