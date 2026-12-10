import { useMemo } from 'react'
import { useUiStore } from '@/state/uiStore'
import { useSceneStore } from './sceneStore'

let cachedSoftware: boolean | null = null

/** 渲染器字符串里出现 SwiftShader / llvmpipe 之类，说明没有可用的硬件加速。 */
export function isSoftwareRenderer(): boolean {
  if (cachedSoftware !== null) {
    return cachedSoftware
  }
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    if (!context) {
      return true
    }
    const debug = context.getExtension('WEBGL_debug_renderer_info')
    const renderer = String(debug ? context.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '')
    cachedSoftware = /swiftshader|llvmpipe|softpipe|software|mesa offscreen/i.test(renderer)
  } catch {
    cachedSoftware = true
  }
  return cachedSoftware
}

/** 当前应采用的渲染档位：后期是否开启、是否用电影感（景深）后期、DPR 上限。 */
export interface RenderProfile {
  effects: boolean
  cinematic: boolean
  dpr: number | [number, number]
}

/**
 * 根据用户的画质选择与运行时自适应档位，给出实际渲染参数。
 * auto 模式下默认 balanced；帧率稳定后再升到 full，掉帧则降级，见 AdaptiveQuality。
 */
export function useRenderProfile(): RenderProfile {
  const quality = useUiStore((state) => state.quality)
  const tier = useSceneStore((state) => state.renderTier)
  const software = useMemo(() => isSoftwareRenderer(), [])

  return useMemo<RenderProfile>(() => {
    if (quality === 'low' || (quality === 'auto' && software)) {
      return { effects: false, cinematic: false, dpr: 1 }
    }
    if (quality === 'high' || tier === 'full') {
      return { effects: true, cinematic: true, dpr: [1, 1.5] }
    }
    if (tier === 'balanced') {
      return { effects: true, cinematic: false, dpr: [1, 1.25] }
    }
    return { effects: false, cinematic: false, dpr: 1 }
  }, [quality, software, tier])
}
