import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Vector3, type PerspectiveCamera } from 'three'
import { GOD_POSITIONS } from './palette'
import { useSceneStore, type SceneMode } from './sceneStore'
import { frameFocus, frameIntro, frameReveal, frameWide, type Pose } from './shots'
import { prefersReducedMotion } from './webgl'

/**
 * 镜头调度。每一帧根据场景状态算出"此刻该在哪里、看着哪里、视角多宽"，再用指数阻尼平滑逼近——
 * 所以无论是走近一位神、拉开揭晓全局，还是随鼠标轻微视差，都是同一种连续的运动。
 */

/** 镜头逼近目标位的速度：越小越从容。 */
const APPROACH = { reveal: 0.7, intro: 0.8, focus: 2.2, wide: 1.8 } as const
/** 竖屏时额外放宽的视角：站得远，透视也要更夸张一点才不显得扁。 */
const PORTRAIT_EXTRA_FOV = 8

export function CameraRig() {
  const pose = useMemo<Pose & { started: boolean }>(() => {
    const out = { fov: 46, position: new Vector3(), lookAt: new Vector3(), started: false }
    frameIntro(16 / 9, 0, out)
    return out
  }, [])
  const goal = useMemo<Pose>(
    () => ({ fov: 46, position: new Vector3(), lookAt: new Vector3() }),
    [],
  )
  const lastMode = useRef<SceneMode | null>(null)
  const shake = useRef({ amount: 0, speak: 0 })
  const reduced = useMemo(() => prefersReducedMotion(), [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const scene = useSceneStore.getState()
    const camera = state.camera as PerspectiveCamera
    const aspect = state.size.width / Math.max(1, state.size.height)
    const t = state.clock.elapsedTime
    const extraFov = aspect < 0.9 ? PORTRAIT_EXTRA_FOV : 0

    // 第一次出帧、以及每次开场：先站到高处，再缓缓落到该在的位置（偏好减少动效时不做这段飞行）
    const enteringIntro = scene.mode === 'intro' && lastMode.current !== 'intro' && !reduced
    if (!pose.started || enteringIntro) {
      frameIntro(aspect, extraFov, pose)
    }
    pose.started = true
    lastMode.current = scene.mode

    let speed: number
    if (scene.mode === 'reveal') {
      frameReveal(t, aspect, extraFov, reduced, goal)
      speed = APPROACH.reveal
    } else if (scene.focus) {
      frameFocus(GOD_POSITIONS[scene.focus][0], aspect, extraFov, goal)
      speed = APPROACH.focus
    } else {
      frameWide(aspect, extraFov, goal)
      speed = scene.mode === 'intro' ? APPROACH.intro : APPROACH.wide
    }

    // 鼠标视差：镜头与注视点朝相反方向微微移动，幅度随距离放大
    if (!reduced) {
      const reach = pose.position.distanceTo(pose.lookAt) / 13
      goal.position.x += state.pointer.x * 0.45 * reach
      goal.position.y += state.pointer.y * 0.18 * reach
      goal.lookAt.x -= state.pointer.x * 0.25 * reach
    }

    const blend = 1 - Math.exp(-speed * (reduced ? 8 : 1) * dt)
    pose.position.lerp(goal.position, blend)
    pose.lookAt.lerp(goal.lookAt, blend)
    pose.fov += (goal.fov - pose.fov) * blend
    if (Math.abs(camera.fov - pose.fov) > 0.01) {
      camera.fov = pose.fov
      camera.updateProjectionMatrix()
    }

    // 神明开口时的轻微震屏
    if (scene.speak && scene.speak.seq !== shake.current.speak) {
      shake.current.speak = scene.speak.seq
      shake.current.amount = reduced ? 0 : scene.speak.word === 'silence' ? 0.01 : 0.03
    }
    shake.current.amount *= Math.exp(-5.5 * dt)

    camera.position.set(
      pose.position.x + (Math.random() - 0.5) * shake.current.amount,
      pose.position.y + (Math.random() - 0.5) * shake.current.amount,
      pose.position.z,
    )
    camera.lookAt(pose.lookAt)
  })

  return null
}
