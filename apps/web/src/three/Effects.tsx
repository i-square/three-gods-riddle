import {
  Bloom,
  DepthOfField,
  EffectComposer,
  Noise,
  SMAA,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Vector3 } from 'three'
import {
  BlendFunction,
  ToneMappingMode,
  type BloomEffect,
  type DepthOfFieldEffect,
} from 'postprocessing'
import { fx } from './fx'
import { GOD_POSITIONS, HEAD_WORLD_Y } from './palette'
import { useSceneStore } from './sceneStore'

/**
 * 后期：景深 → 泛光 → 抗锯齿 → 颗粒与暗角 → 色调映射。
 *
 * - 景深把焦点之外的大门与日蚀虚化，画面像用长焦镜头拍的；
 * - 泛光是在 HDR 空间里计算的（色调映射排在最后）——亮的才发光，而不是白的发光。
 */
const BLOOM_BASE = 0.78
/** 焦点前后这段距离内保持清晰。 */
const FOCUS_RANGE = 5
const BOKEH = 2.6

export function Effects() {
  const bloom = useRef<BloomEffect>(null)
  const lens = useRef<DepthOfFieldEffect>(null)
  // 焦点：被走近的那位神的面具；没有特写时是中间那位
  const focusPoint = useMemo(() => new Vector3(0, HEAD_WORLD_Y, -3.4), [])

  useEffect(() => {
    if (lens.current) {
      lens.current.target = focusPoint
    }
  }, [focusPoint])

  useFrame((_, delta) => {
    fx.flash = Math.max(0, fx.flash - Math.min(delta, 0.05) * 2.2)
    if (bloom.current) {
      bloom.current.intensity = BLOOM_BASE + fx.flash * 1.2
    }
    const focus = useSceneStore.getState().focus
    focusPoint.set(focus ? GOD_POSITIONS[focus][0] : 0, HEAD_WORLD_Y, -3.4)
  })

  return (
    <EffectComposer multisampling={0} enableNormalPass={false} stencilBuffer={false}>
      <DepthOfField
        ref={lens}
        focusDistance={13}
        focusRange={FOCUS_RANGE}
        bokehScale={BOKEH}
        height={480}
      />
      <Bloom
        ref={bloom}
        mipmapBlur
        intensity={BLOOM_BASE}
        luminanceThreshold={1}
        luminanceSmoothing={0.3}
        radius={0.74}
        levels={8}
      />
      <SMAA />
      <Noise premultiply blendFunction={BlendFunction.SCREEN} opacity={0.035} />
      <Vignette eskil={false} offset={0.2} darkness={0.82} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
