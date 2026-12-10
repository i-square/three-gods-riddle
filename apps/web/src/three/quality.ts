import { useMemo } from 'react'
import { useUiStore } from '@/state/uiStore'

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

/**
 * 是否应当退回轻量渲染：用户选了低画质，或者这台机器只有软件渲染。
 * 轻量模式下关闭后期特效与镜面反射——画面朴素一些，但保证流畅、功能不减。
 */
export function useLiteQuality(): boolean {
  const quality = useUiStore((state) => state.quality)
  const software = useMemo(() => isSoftwareRenderer(), [])
  return quality === 'low' || (quality === 'auto' && software)
}
