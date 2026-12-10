import { Environment, Lightformer } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import { GOD_IDS } from '@three-gods/oracle'
import { getAnchor } from './anchors'
import { Atmosphere } from './Atmosphere'
import { CameraRig } from './CameraRig'
import { God } from './God'
import { GOD_POSITIONS, HEAD_WORLD_Y, LABEL_OFFSET, WORD_OFFSET } from './palette'
import { Temple } from './Temple'

/** 神殿全景。挂载一次，之后全靠各部件在自己的 useFrame 里更新。 */
export function Scene() {
  return (
    <>
      <color attach="background" args={['#04050a']} />
      <fogExp2 attach="fog" args={['#05070f', 0.021]} />

      <ambientLight intensity={0.4} color="#243050" />
      <hemisphereLight args={['#2a3860', '#04050a', 0.5]} />
      {/* 月光：正面偏上，勾出神像的体积 */}
      <directionalLight position={[7, 20, 14]} intensity={2.6} color="#c9d9ff" />
      {/* 逆光：来自巨门方向，在轮廓上镶一道冷边 */}
      <directionalLight position={[0, 12, -20]} intensity={3.4} color="#8ecfff" />

      {/* 程序生成的环境光照：让大理石与鎏金有东西可反射，不需要任何外部贴图 */}
      <Environment resolution={64} frames={1}>
        <Lightformer
          form="rect"
          intensity={3}
          color="#c4d7ff"
          position={[0, 10, 0]}
          rotation-x={Math.PI / 2}
          scale={[18, 18, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.2}
          color="#ffd9a0"
          position={[-10, 4, -4]}
          rotation-y={Math.PI / 2}
          scale={[12, 16, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.8}
          color="#9fc0ff"
          position={[10, 4, -4]}
          rotation-y={-Math.PI / 2}
          scale={[12, 16, 1]}
        />
        <Lightformer
          form="ring"
          intensity={2.2}
          color="#a9cdff"
          position={[0, 16, -30]}
          scale={14}
        />
      </Environment>

      <CameraRig />
      <Temple />
      <Atmosphere />
      {GOD_IDS.map((id) => (
        <God key={id} id={id} />
      ))}
      <GodAnchors />
    </>
  )
}

const projected = new Vector3()

/**
 * 把神像上的两个挂点实时投影到屏幕上，写给 HUD 里对应的锚点元素（见 anchors.ts）：
 * 名牌挂在面具右上方，神明开口时浮现的词停在左上方——两边都不挡脸。
 */
function GodAnchors() {
  useFrame((state) => {
    const { width, height } = state.size
    const { camera } = state
    for (const id of GOD_IDS) {
      const element = getAnchor(id)
      if (!element) {
        continue
      }
      const [x, , z] = GOD_POSITIONS[id]

      projected.set(x + LABEL_OFFSET[0], HEAD_WORLD_Y + LABEL_OFFSET[1], z).project(camera)
      const labelX = (projected.x * 0.5 + 0.5) * width
      const labelY = (-projected.y * 0.5 + 0.5) * height
      const inFront = projected.z < 1

      projected.set(x + WORD_OFFSET[0], HEAD_WORLD_Y + WORD_OFFSET[1], z).project(camera)

      element.style.setProperty('--label-x', `${labelX.toFixed(1)}px`)
      element.style.setProperty('--label-y', `${labelY.toFixed(1)}px`)
      element.style.setProperty('--word-x', `${((projected.x * 0.5 + 0.5) * width).toFixed(1)}px`)
      element.style.setProperty('--word-y', `${((-projected.y * 0.5 + 0.5) * height).toFixed(1)}px`)

      const onScreen = labelX > -80 && labelX < width + 80 && labelY > 0 && labelY < height + 40
      element.dataset.visible = inFront && onScreen ? 'true' : 'false'
    }
  })
  return null
}
