import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  RingGeometry,
  type Group,
  type Mesh,
  type PointLight,
  type SpotLight,
} from 'three'
import type { GodId } from '@three-gods/shared'
import { audio } from '@/audio/engine'
import { useGameStore } from '@/state/gameStore'
import { fx } from './fx'
import { getFigure } from './godFigure'
import {
  GOD_COLORS,
  GOD_POSITIONS,
  HALO_HEIGHT,
  HALO_RADIUS,
  HEAD_HEIGHT,
  PEDESTAL_HEIGHT,
  ROLE_COLORS,
} from './palette'
import { useSceneStore } from './sceneStore'
import { createSigilMaterial } from './shaders/sigil'
import { createFresnelMaterial, createShaftMaterial } from './shaders/surfaces'

/**
 * 一位神。
 *
 * 神像本身的几何见 godFigure.ts；这里负责把它立在基座上，点亮光环与法阵，
 * 并且挂上"苏醒 / 沉思 / 开口 / 揭晓"的逐帧过渡。组件挂载后不再重渲染——
 * 所有状态都只是往 uniform 与灯光里写数值。
 */

interface GodProps {
  id: GodId
}

interface Animation {
  awake: number
  charge: number
  speak: number
  dim: number
  hover: number
  ripple: number
  lastSpeak: number
  silence: boolean
}

const GOD_INDEX: Record<GodId, number> = { A: 0, B: 1, C: 2 }

/** 面具是一张单位球凿出来的，按这个比例压成脸。 */
const MASK_PROPORTIONS: readonly [number, number, number] = [0.36, 0.5, 0.38]
/** 面具中心前后方向的位置：略略探出兜帽的开口。 */
const MASK_Z = 0.42
/** 手杖顶端那颗光珠的高度。 */
const STAFF_TOP = 5.49
/** 眼缝在面具（单位球）上的位置。 */
const EYE_POSITION: readonly [number, number, number] = [0.37, 0.14, 0.84]

const WHITE = new Color('#ffffff')

export function God({ id }: GodProps) {
  const index = GOD_INDEX[id]
  const accent = GOD_COLORS[id]
  const shape = getFigure()
  const { materials: stone } = shape

  const assets = useMemo(() => {
    const variant = index + 1
    return {
      geometries: { burst: new RingGeometry(0.47, 0.5, 72) },
      materials: {
        halo: createSigilMaterial({ color: accent, variant, detail: true }),
        floorSigil: createSigilMaterial({ color: accent, variant, detail: false }),
        emblem: createSigilMaterial({ color: accent, variant, detail: true, side: DoubleSide }),
        aura: createFresnelMaterial(accent),
        shaft: createShaftMaterial(accent),
        eyes: new MeshBasicMaterial({
          color: new Color(accent).multiplyScalar(1.3),
          toneMapped: false,
        }),
        ring: new MeshBasicMaterial({ color: new Color(accent), toneMapped: false }),
        orb: new MeshBasicMaterial({
          color: new Color(accent).multiplyScalar(1.4),
          toneMapped: false,
        }),
        burst: new MeshBasicMaterial({
          color: new Color(accent).multiplyScalar(2.2),
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      },
      light: new Color(accent),
    }
  }, [accent, index])

  useEffect(
    () => () => {
      Object.values(assets.geometries).forEach((geometry) => geometry.dispose())
      Object.values(assets.materials).forEach((material) => material.dispose())
    },
    [assets],
  )

  const figure = useRef<Group>(null)
  const haloGroup = useRef<Group>(null)
  const haloRing = useRef<Mesh>(null)
  const floorSigil = useRef<Mesh>(null)
  const burst = useRef<Mesh>(null)
  const lamp = useRef<PointLight>(null)
  const gaze = useRef<SpotLight>(null)
  const anim = useRef<Animation>({
    awake: 0,
    charge: 0,
    speak: 0,
    dim: 0,
    hover: 0,
    ripple: 0,
    lastSpeak: 0,
    silence: false,
  })
  const color = useMemo(() => new Color(accent), [accent])
  const targetColor = useMemo(() => new Color(accent), [accent])

  // 从上方打下来的那束光要照在头部：target 不在场景图里，位置得手动更新
  useEffect(() => {
    const light = gaze.current
    if (light) {
      light.target.position.set(0, PEDESTAL_HEIGHT + HEAD_HEIGHT - 0.4, 0)
      light.target.updateMatrixWorld()
    }
  }, [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const scene = useSceneStore.getState()
    const a = anim.current
    const t = state.clock.elapsedTime
    const { materials } = assets
    const damp = (current: number, goal: number, lambda: number): number =>
      current + (goal - current) * (1 - Math.exp(-lambda * dt))

    const focused = scene.focus === id
    a.awake = damp(a.awake, focused || scene.charge === id ? 1 : 0, 2.6)
    a.charge = damp(a.charge, scene.charge === id ? 1 : 0, 1.8)
    a.dim = damp(a.dim, scene.focus !== null && !focused ? 1 : 0, 2.2)
    a.hover = damp(a.hover, scene.hovered === id ? 1 : 0, 9)

    if (scene.speak && scene.speak.seq !== a.lastSpeak) {
      a.lastSpeak = scene.speak.seq
      if (scene.speak.god === id) {
        a.speak = 1
        a.silence = scene.speak.word === 'silence'
        a.ripple = 0.03
        if (!a.silence) {
          fx.flash = 1
        }
      }
    }
    a.speak = Math.max(0, a.speak - dt * 0.5)
    if (a.ripple > 0) {
      a.ripple += dt * 1.05
      if (a.ripple > 1.5) {
        a.ripple = 0
      }
    }

    // 身份揭晓后过渡到身份色；随机之神的颜色缓缓流转
    const role = scene.truth?.[id]
    if (role === 'Random') {
      targetColor.setHSL((t * 0.045 + index * 0.33) % 1, 0.72, 0.68)
    } else {
      targetColor.set(role ? ROLE_COLORS[role] : accent)
    }
    color.lerp(targetColor, 1 - Math.exp(-2.4 * dt))

    const presence = 1 - a.dim * 0.55
    const flare = a.speak * (a.silence ? 0 : 1)

    // 沉默时目光暗下去；开口时眼里先亮起来
    materials.eyes.color
      .copy(color)
      .multiplyScalar(
        a.silence ? 1.1 * (1 - a.speak * 0.8) : 1.3 + a.awake * 1.3 + a.charge * 1.8 + flare * 3.4,
      )
    materials.orb.color.copy(color).multiplyScalar(1.3 + a.awake * 1.6 + flare * 3)
    materials.ring.color.copy(color).multiplyScalar(0.85 + a.awake * 0.9 + flare * 2.2)

    const spin = 0.06 + a.awake * 0.14 + a.charge * 0.5 + flare * 1.4
    const halo = materials.halo.uniforms
    halo.uTime.value = t
    halo.uColor.value.copy(color)
    halo.uIntensity.value = Math.max(
      0.06,
      (0.4 + a.awake * 0.38 + a.charge * 0.2 + a.hover * 0.12 + flare * 0.7) * presence,
    )
    halo.uCharge.value = a.charge
    if (haloGroup.current) {
      haloGroup.current.rotation.z += spin * dt
    }
    if (haloRing.current) {
      haloRing.current.rotation.z -= spin * 0.6 * dt
      haloRing.current.scale.setScalar(1 + flare * 0.06)
    }

    const floor = materials.floorSigil.uniforms
    floor.uTime.value = t
    floor.uColor.value.copy(color)
    floor.uIntensity.value = Math.max(
      0.05,
      (0.26 + a.awake * 0.6 + a.charge * 0.3 + flare * 0.9) * (1 - a.dim * 0.45),
    )
    floor.uCharge.value = a.charge
    floor.uRipple.value = a.ripple
    if (floorSigil.current) {
      floorSigil.current.rotation.z -= spin * 0.32 * dt
    }

    const emblem = materials.emblem.uniforms
    emblem.uTime.value = t
    emblem.uColor.value.copy(color)
    emblem.uIntensity.value = 0.34 + a.awake * 0.5 + flare * 1

    materials.aura.uniforms.uColor.value.copy(color)
    materials.aura.uniforms.uIntensity.value =
      (0.2 + a.awake * 0.6 + a.charge * 0.35 + flare * 0.7) * presence

    materials.shaft.uniforms.uTime.value = t
    materials.shaft.uniforms.uColor.value.copy(color).lerp(WHITE, 0.35)
    materials.shaft.uniforms.uIntensity.value =
      (0.07 + a.awake * 0.16 + a.charge * 0.16 + flare * 0.4) * (1 - a.dim * 0.7)

    if (lamp.current) {
      lamp.current.intensity = 5 + a.awake * 8 + a.charge * 5 + flare * 12
      lamp.current.color.copy(color)
    }
    if (gaze.current) {
      gaze.current.intensity = 120 + a.awake * 60 + flare * 40
    }

    if (figure.current) {
      figure.current.position.y = PEDESTAL_HEIGHT + Math.sin(t * 0.55 + index * 2.1) * 0.045
      figure.current.position.z = 0.22 * a.awake
      figure.current.rotation.x = -0.03 * a.awake
    }

    if (burst.current) {
      const visible = a.speak > 0 && !a.silence
      burst.current.visible = visible
      if (visible) {
        burst.current.scale.setScalar(0.4 + (1 - a.speak) * 4.5)
        materials.burst.opacity = a.speak ** 1.7
      }
    }
  })

  const canAddress = (): boolean => {
    const phase = useGameStore.getState().phase
    return phase === 'deliberate' || phase === 'compose'
  }

  const [staffX, , staffZ] = shape.staffBase

  return (
    <group position={GOD_POSITIONS[id]}>
      {/* 拾取范围：一根看不见的圆柱，罩住整尊神像，方便点击 */}
      <mesh
        position={[0, 3.8, 0]}
        visible={false}
        onPointerOver={(event) => {
          event.stopPropagation()
          useSceneStore.getState().setHovered(id)
          if (canAddress()) {
            document.body.style.cursor = 'pointer'
            audio.hover(id)
          }
        }}
        onPointerOut={() => {
          useSceneStore.getState().setHovered(null)
          document.body.style.cursor = ''
        }}
        onClick={(event) => {
          event.stopPropagation()
          if (canAddress()) {
            useGameStore.getState().focusGod(id)
          }
        }}
      >
        <cylinderGeometry args={[1.95, 2.15, 8, 12]} />
        <meshBasicMaterial visible={false} />
      </mesh>

      {/* 光柱 */}
      <mesh position={[0, 10.2, 0.2]} material={assets.materials.shaft}>
        <cylinderGeometry args={[0.9, 3.1, 18, 48, 1, true]} />
      </mesh>

      {/* 基座 */}
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[2.05, 2.25, 0.32, 8]} />
        <meshStandardMaterial color="#141926" roughness={0.78} metalness={0.22} flatShading />
      </mesh>
      <mesh position={[0, 0.46, 0]}>
        <cylinderGeometry args={[1.8, 1.98, 0.28, 8]} />
        <meshStandardMaterial color="#171c2b" roughness={0.7} metalness={0.28} flatShading />
      </mesh>
      <mesh
        position={[0, PEDESTAL_HEIGHT + 0.005, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        material={assets.materials.ring}
      >
        <torusGeometry args={[1.74, 0.011, 8, 96]} />
      </mesh>

      <group ref={figure} position={[0, PEDESTAL_HEIGHT, 0]}>
        {/* 披风与长袍。长袍外面套一层只画背面的壳，轮廓边缘就透出一圈光 */}
        <mesh geometry={shape.cape} material={stone.cape} />
        {shape.capeTrims.map((trim, side) => (
          <mesh key={side} geometry={trim} material={stone.gold} />
        ))}
        <mesh geometry={shape.robe} material={stone.robe} />
        <mesh geometry={shape.robe} scale={[1.04, 1.004, 1.04]} material={assets.materials.aura} />

        {/* 兜帽与它开口处的包边 */}
        <mesh geometry={shape.hood} material={stone.cape} />
        <mesh geometry={shape.hoodTrim} material={stone.gold} />

        {/* 交叠在胸前的双臂 */}
        {shape.arms.map((arm, order) => (
          <group key={order}>
            <group position={arm.position} quaternion={arm.quaternion}>
              <mesh geometry={arm.geometry} material={stone.robe} />
              <mesh
                position={[0, -0.25 * arm.length, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                geometry={shape.upperBand}
                material={stone.gold}
              />
              <mesh
                position={[0, 0.3 * arm.length, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                geometry={shape.wristBand}
                material={stone.gold}
              />
            </group>
            <mesh position={arm.from} geometry={shape.shoulder} material={stone.robe} />
            <mesh position={arm.to} geometry={shape.fist} material={stone.robe} />
          </group>
        ))}

        {/* 领环与手杖 */}
        <mesh
          position={[0, 4.72, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          geometry={shape.collar}
          material={stone.gold}
        />
        <mesh position={[staffX, 2.7, staffZ]} geometry={shape.staff} material={stone.gold} />
        <mesh position={[staffX, 5.4, staffZ]} geometry={shape.staffCap} material={stone.gold} />
        <mesh position={[staffX, STAFF_TOP, staffZ]} material={assets.materials.orb}>
          <sphereGeometry args={[0.078, 20, 14]} />
        </mesh>

        {/* 面具：藏在兜帽的阴影里，只有双眼与额间的印记是亮的 */}
        <group position={[0, HEAD_HEIGHT, MASK_Z]} rotation={[0.1, 0, 0]} scale={MASK_PROPORTIONS}>
          <mesh geometry={shape.mask} material={stone.mask} />
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              geometry={shape.eye}
              position={[side * EYE_POSITION[0], EYE_POSITION[1], EYE_POSITION[2]]}
              rotation={[0, side * 0.46, side * -0.14]}
              scale={[0.26, 0.042, 0.03]}
              material={assets.materials.eyes}
            />
          ))}
          <mesh position={[0, 0.5, 0.9]} rotation={[-0.56, 0, Math.PI / 4]} material={stone.mark}>
            <planeGeometry args={[0.13, 0.13]} />
          </mesh>
        </group>

        {/* 腹部的纹章 */}
        <mesh position={[0, 2.72, 0.9]} rotation={[-0.3, 0, 0]} material={assets.materials.emblem}>
          <planeGeometry args={[0.56, 0.56]} />
        </mesh>

        {/* 开口时扩散的冲击环 */}
        <mesh
          ref={burst}
          position={[0, 3.6, 1.2]}
          visible={false}
          geometry={assets.geometries.burst}
          material={assets.materials.burst}
        />
      </group>

      {/* 光环：符文平面 + 一圈细环，悬在面具身后 */}
      <group position={[0, PEDESTAL_HEIGHT + HALO_HEIGHT, -0.62]}>
        <group ref={haloGroup}>
          <mesh position={[0, 0, -0.01]} material={assets.materials.halo}>
            <planeGeometry args={[HALO_RADIUS * 2, HALO_RADIUS * 2]} />
          </mesh>
        </group>
        <mesh ref={haloRing} rotation={[-0.1, 0, 0]} material={assets.materials.ring}>
          <torusGeometry args={[HALO_RADIUS + 0.03, 0.012, 8, 128]} />
        </mesh>
      </group>

      {/* 脚下法阵 */}
      <mesh
        ref={floorSigil}
        position={[0, -GOD_POSITIONS[id][1] + 0.012, 0.3]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={assets.materials.floorSigil}
      >
        <planeGeometry args={[7.2, 7.2]} />
      </mesh>

      {/* 面前一盏神色的灯：从下方托起面具与衣褶 */}
      <pointLight
        ref={lamp}
        position={[0, PEDESTAL_HEIGHT + 4.7, 2.1]}
        color={assets.light}
        intensity={5}
        distance={16}
        decay={2}
      />
      {/* 从上方落下的一束冷光：对应画面里的光柱 */}
      <spotLight
        ref={gaze}
        position={[0, PEDESTAL_HEIGHT + 10.5, 2.4]}
        angle={0.36}
        penumbra={1}
        intensity={120}
        distance={26}
        decay={2}
        color="#dfe8ff"
      />
    </group>
  )
}
