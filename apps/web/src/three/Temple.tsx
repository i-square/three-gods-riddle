import { useMemo } from 'react'
import { CanvasTexture, Color, RepeatWrapping } from 'three'
import { DAIS_BACK, DAIS_FRONT, DAIS_HEIGHT, DAIS_WIDTH, MATERIAL_GOLD, STONE } from './palette'

/**
 * 神殿的建筑：地坪、台基与台阶、两列廊柱、尽头的巨门。
 * 全部是基本几何体，靠雾、灯条和一条通向神像的光路撑起纵深。
 */

/** 程序生成的石纹：只是一张带噪点的灰度图，同时用作粗糙度与凹凸贴图。 */
function createStoneTexture(): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = '#8c8c8c'
    context.fillRect(0, 0, size, size)
    for (let i = 0; i < 420; i += 1) {
      const x = Math.random() * size
      const y = Math.random() * size
      const radius = 6 + Math.random() * 34
      const shade = 90 + Math.floor(Math.random() * 90)
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius)
      gradient.addColorStop(0, `rgba(${shade},${shade},${shade},0.5)`)
      gradient.addColorStop(1, `rgba(${shade},${shade},${shade},0)`)
      context.fillStyle = gradient
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(34, 34)
  return texture
}

const COLUMN_HEIGHT = 22
const COLUMN_Z = [6, 1, -4, -9, -14]
const COLUMN_X = 8.8
const GATE_Z = -18.5

function Column({ x, z }: { x: number; z: number }) {
  const inward = x < 0 ? 1 : -1
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.3, 0]}>
        <boxGeometry args={[2.3, 0.6, 2.3]} />
        <meshStandardMaterial color={STONE.column} roughness={0.82} metalness={0.16} />
      </mesh>
      <mesh position={[0, COLUMN_HEIGHT / 2 + 0.6, 0]}>
        <cylinderGeometry args={[0.72, 0.82, COLUMN_HEIGHT, 28]} />
        <meshStandardMaterial color={STONE.column} roughness={0.8} metalness={0.18} />
      </mesh>
      <mesh position={[0, COLUMN_HEIGHT + 0.95, 0]}>
        <boxGeometry args={[2.3, 0.7, 2.3]} />
        <meshStandardMaterial color={STONE.trim} roughness={0.7} metalness={0.3} />
      </mesh>
      {/* 朝向中央的灯条：一列竖直的光，把视线引向纵深 */}
      <mesh
        position={[inward * 0.83, COLUMN_HEIGHT / 2 + 0.9, 0]}
        rotation={[0, (inward * Math.PI) / 2, 0]}
      >
        <planeGeometry args={[0.05, 17]} />
        <meshBasicMaterial color={new Color('#e6c681').multiplyScalar(0.75)} toneMapped={false} />
      </mesh>
    </group>
  )
}

export function Temple() {
  const stone = useMemo(() => createStoneTexture(), [])
  const goldTrim = useMemo(() => new Color('#e9c982').multiplyScalar(0.9), [])

  const daisDepth = DAIS_FRONT - DAIS_BACK
  const steps = [1, 2, 3]

  return (
    <group>
      {/* 地坪 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[240, 240]} />
        <meshStandardMaterial
          color={STONE.floor}
          roughness={0.34}
          metalness={0.62}
          roughnessMap={stone}
          bumpMap={stone}
          bumpScale={0.6}
          envMapIntensity={0.75}
        />
      </mesh>

      {/* 通向神像的光路 */}
      {[-2.4, 0, 2.4].map((x) => (
        <mesh key={x} position={[x, 0.008, 5.4]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[x === 0 ? 0.035 : 0.018, 11.6]} />
          <meshBasicMaterial
            color={goldTrim}
            toneMapped={false}
            transparent
            opacity={x === 0 ? 0.75 : 0.4}
          />
        </mesh>
      ))}

      {/* 台基与三级台阶 */}
      <mesh position={[0, DAIS_HEIGHT / 2, (DAIS_FRONT + DAIS_BACK) / 2]}>
        <boxGeometry args={[DAIS_WIDTH, DAIS_HEIGHT, daisDepth]} />
        <meshStandardMaterial
          color={STONE.dais}
          roughness={0.5}
          metalness={0.42}
          envMapIntensity={0.6}
        />
      </mesh>
      <mesh position={[0, DAIS_HEIGHT + 0.004, DAIS_FRONT - 0.012]}>
        <boxGeometry args={[DAIS_WIDTH, 0.008, 0.024]} />
        <meshBasicMaterial color={goldTrim} toneMapped={false} />
      </mesh>
      {steps.map((step) => (
        <group key={step}>
          <mesh position={[0, (0.18 * step) / 2, DAIS_FRONT + (3 - step) * 0.5 + 0.25]}>
            <boxGeometry args={[DAIS_WIDTH, 0.18 * step, 0.5]} />
            <meshStandardMaterial color={STONE.dais} roughness={0.5} metalness={0.42} />
          </mesh>
          <mesh position={[0, 0.18 * step + 0.004, DAIS_FRONT + (4 - step) * 0.5 - 0.012]}>
            <boxGeometry args={[DAIS_WIDTH, 0.006, 0.02]} />
            <meshBasicMaterial color={goldTrim} toneMapped={false} transparent opacity={0.7} />
          </mesh>
        </group>
      ))}

      {/* 廊柱 */}
      {COLUMN_Z.map((z) => [
        <Column key={`l${z}`} x={-COLUMN_X} z={z} />,
        <Column key={`r${z}`} x={COLUMN_X} z={z} />,
      ])}

      {/* 尽头的巨门：门楣、门柱与一道鎏金的拱 */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 7.8, 12, GATE_Z]}>
          <boxGeometry args={[2.8, 24, 2.8]} />
          <meshStandardMaterial color={STONE.column} roughness={0.78} metalness={0.2} />
        </mesh>
      ))}
      <mesh position={[0, 25.2, GATE_Z]}>
        <boxGeometry args={[18.4, 2.4, 2.8]} />
        <meshStandardMaterial color={STONE.trim} roughness={0.7} metalness={0.32} />
      </mesh>
      <mesh position={[0, 12.6, GATE_Z]}>
        <torusGeometry args={[6.4, 0.5, 16, 84]} />
        <meshStandardMaterial color={STONE.trim} roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[0, 12.6, GATE_Z + 0.52]}>
        <torusGeometry args={[6.4, 0.03, 8, 128]} />
        <meshBasicMaterial
          color={new Color(MATERIAL_GOLD).multiplyScalar(0.7)}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}
