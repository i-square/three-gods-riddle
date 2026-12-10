import {
  Bloom,
  DepthOfField,
  EffectComposer,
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
 * 后期：景深（仅电影感档位）→ 泛光 → 抗锯齿 → 暗角 → 色调映射。
 *
 * - 景深把焦点之外的大门与日蚀虚化，画面像用长焦镜头拍的；
 * - 泛光是在 HDR 空间里计算的（色调映射排在最后）——亮的才发光，而不是白的发光。
 *
 * 颗粒与多余的全屏通道在自适应降级时被拿掉：它们对氛围有帮助，但每多一个全屏
 * pass 就多一次带宽开销，弱显卡上得不偿失。
 */
const BLOOM_BASE = 0.82
/** 焦点前后这段距离内保持清晰。 */
const FOCUS_RANGE = 5.5
const BOKEH = 2.2

interface EffectsProps {
  /** 电影感档位：开启景深。 */
  cinematic: boolean
}

export function Effects({ cinematic }: EffectsProps) {
  const bloom = useRef<BloomEffect>(null)
  const lens = useRef<DepthOfFieldEffect>(null)
  // 焦点：被走近的那位神的面具；没有特写时是中间那位
  const focusPoint = useMemo(() => new Vector3(0, HEAD_WORLD_Y, -3.4), [])

  useEffect(() => {
    if (lens.current) {
      lens.current.target = focusPoint
    }
  }, [focusPoint, cinematic])

  useFrame((_, delta) => {
    fx.flash = Math.max(0, fx.flash - Math.min(delta, 0.05) * 2.2)
    if (bloom.current) {
      bloom.current.intensity = BLOOM_BASE + fx.flash * 1.2
    }
    const focus = useSceneStore.getState().focus
    focusPoint.set(focus ? GOD_POSITIONS[focus][0] : 0, HEAD_WORLD_Y, -3.4)
  })

  return (
    <EffectComposer
      multisampling={0}
      enableNormalPass={false}
      stencilBuffer={false}
      // 后期链整体按比例渲染再放大：景深/泛光/抗锯齿都是全屏通道，
      // 这是比堆叠更多特效更划算的一刀。
      resolutionScale={cinematic ? 0.9 : 0.8}
    >
      {cinematic ? (
        <DepthOfField
          ref={lens}
          focusDistance={13}
          focusRange={FOCUS_RANGE}
          bokehScale={BOKEH}
          height={360}
        />
      ) : null}
      <Bloom
        ref={bloom}
        mipmapBlur
        intensity={BLOOM_BASE}
        luminanceThreshold={1}
        luminanceSmoothing={0.3}
        radius={0.62}
        levels={6}
      />
      <SMAA />
      <Vignette eskil={false} offset={0.2} darkness={0.8} blendFunction={BlendFunction.NORMAL} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
