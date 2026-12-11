import { Sparkles, Stars } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  TetrahedronGeometry,
} from 'three'
import { createEclipseMaterial, createSkyMaterial } from './shaders/surfaces'

/**
 * 神殿之外的天地：星穹、星云、悬在半空的日蚀、飘浮的碎石与尘埃，以及甬道两侧的火盆。
 * 这些东西不参与玩法，却决定了"身在何处"的感受。
 */

const SHARD_COUNT = 20

function Sky() {
  const sky = useMemo(() => createSkyMaterial(), [])
  const eclipse = useMemo(() => createEclipseMaterial('#ffd9a0'), [])
  const geometry = useMemo(() => new SphereGeometry(320, 48, 32), [])
  useEffect(
    () => () => {
      sky.dispose()
      eclipse.dispose()
      geometry.dispose()
    },
    [sky, eclipse, geometry],
  )
  useFrame((state) => {
    sky.uniforms.uTime.value = state.clock.elapsedTime
    eclipse.uniforms.uTime.value = state.clock.elapsedTime
  })
  return (
    <>
      <mesh geometry={geometry} material={sky} />
      <mesh position={[0, 31, -120]} material={eclipse}>
        <planeGeometry args={[54, 54]} />
      </mesh>
      <Stars radius={260} depth={140} count={1600} factor={7} saturation={0.35} fade speed={0.5} />
    </>
  )
}

/** 远处缓缓翻转的碎石：一个 InstancedMesh，每帧只更新 34 个矩阵。 */
function Shards() {
  const ref = useRef<InstancedMesh>(null)
  const assets = useMemo(() => {
    const seeds = Array.from({ length: SHARD_COUNT }, (_, index) => {
      const angle = (index / SHARD_COUNT) * Math.PI * 2
      const radius = 26 + ((index * 37) % 23)
      return {
        position: [
          Math.cos(angle) * radius,
          9 + ((index * 53) % 21),
          Math.sin(angle) * radius - 22,
        ] as const,
        rotation: [index * 0.7, index * 1.3, index * 0.4] as const,
        size: 0.35 + ((index * 29) % 10) / 9,
        speed: 0.04 + ((index * 13) % 7) / 90,
      }
    })
    const geometry = new TetrahedronGeometry(1, 0)
    const material = new MeshStandardMaterial({
      color: '#1b2132',
      roughness: 0.7,
      metalness: 0.3,
      flatShading: true,
    })
    return { seeds, geometry, material }
  }, [])
  useEffect(
    () => () => {
      assets.geometry.dispose()
      assets.material.dispose()
    },
    [assets],
  )

  const dummy = useMemo(() => new Object3D(), [])
  useFrame((state) => {
    const mesh = ref.current
    if (!mesh) {
      return
    }
    const t = state.clock.elapsedTime
    assets.seeds.forEach((seed, index) => {
      dummy.position.set(...seed.position)
      dummy.position.y += Math.sin(t * seed.speed * 6 + index) * 0.8
      dummy.rotation.set(
        seed.rotation[0] + t * seed.speed,
        seed.rotation[1] + t * seed.speed * 0.7,
        seed.rotation[2],
      )
      dummy.scale.setScalar(seed.size)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={ref}
      args={[assets.geometry, assets.material, SHARD_COUNT]}
      frustumCulled={false}
    />
  )
}

function Brazier({
  position,
  lit,
}: {
  position: readonly [number, number, number]
  /** 只有靠前的两座火盆带实时光；其余靠自发光与粒子表达火焰。 */
  lit: boolean
}) {
  const flame = useRef<Group>(null)
  const assets = useMemo(() => {
    const ember = new MeshBasicMaterial({
      color: new Color('#ff9a3d').multiplyScalar(1.5),
      toneMapped: false,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
    return { ember, geometry: new SphereGeometry(0.2, 16, 12) }
  }, [])
  useEffect(
    () => () => {
      assets.ember.dispose()
      assets.geometry.dispose()
    },
    [assets],
  )

  useFrame((state) => {
    const t = state.clock.elapsedTime + position[0] * 3 + position[2]
    if (flame.current) {
      const flicker = 1 + Math.sin(t * 9.3) * 0.08 + Math.sin(t * 23.7) * 0.05
      flame.current.scale.set(flicker, 1 + Math.sin(t * 7.1) * 0.16, flicker)
      flame.current.position.y = 1.72 + Math.sin(t * 5.3) * 0.02
    }
  })

  return (
    <group position={position}>
      <mesh position={[0, 0.75, 0]}>
        <cylinderGeometry args={[0.11, 0.2, 1.5, 10]} />
        <meshStandardMaterial color="#171c29" roughness={0.6} metalness={0.5} />
      </mesh>
      <mesh position={[0, 1.56, 0]}>
        <sphereGeometry args={[0.42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color="#2a2417"
          roughness={0.4}
          metalness={0.9}
          envMapIntensity={1.2}
          side={DoubleSide}
        />
      </mesh>
      <group ref={flame} position={[0, 1.72, 0]}>
        <mesh geometry={assets.geometry} material={assets.ember} scale={[1.5, 0.7, 1.5]} />
      </group>
      <Sparkles
        position={[0, 2.3, 0]}
        count={12}
        scale={[0.9, 1.9, 0.9]}
        size={3.4}
        speed={0.5}
        opacity={0.85}
        color="#ffc070"
        noise={1.2}
      />
      {lit ? (
        <pointLight position={[0, 2.1, 0]} color="#ff9d4a" intensity={9} distance={9} decay={2} />
      ) : null}
    </group>
  )
}

const BRAZIERS: ReadonlyArray<readonly [number, number, number]> = [
  [-3.4, 0, 1.9],
  [3.4, 0, 1.9],
  [-3.4, 0, 4.6],
  [3.4, 0, 4.6],
  [-3.4, 0, 7.3],
  [3.4, 0, 7.3],
]

export function Atmosphere() {
  return (
    <>
      <Sky />
      <Shards />
      {BRAZIERS.map((position, index) => (
        <Brazier key={position.join(',')} position={position} lit={index < 2} />
      ))}
      <Sparkles
        position={[0, 7.5, -4]}
        count={320}
        scale={[38, 17, 30]}
        size={2.6}
        speed={0.2}
        opacity={0.5}
        color="#ffe2ad"
        noise={0.8}
      />
      <Sparkles
        position={[0, 12, -22]}
        count={180}
        scale={[70, 30, 40]}
        size={2.2}
        speed={0.1}
        opacity={0.36}
        color="#9fc6ff"
        noise={0.5}
      />
    </>
  )
}
