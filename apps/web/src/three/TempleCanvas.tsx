import { Canvas, useThree } from '@react-three/fiber'
import { Component, Suspense, lazy, useEffect, useRef, type ErrorInfo, type ReactNode } from 'react'
import { AdaptiveQuality } from './AdaptiveQuality'
import { Effects } from './Effects'
import { useRenderProfile } from './quality'

/** 场景体量大，单独成块按需加载。 */
const Scene = lazy(() => import('./Scene').then((module) => ({ default: module.Scene })))

interface CanvasBoundaryProps {
  children: ReactNode
  onFailure: () => void
}

/** WebGL 上下文丢失、显卡驱动重置等都会让整棵渲染树抛错；这里兜住并退回平面模式。 */
class CanvasBoundary extends Component<CanvasBoundaryProps, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('3D 渲染失败，已退回平面模式', error, info.componentStack)
    this.props.onFailure()
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

/** 上下文丢失后等这么久：恢复得了就继续，恢复不了就退回平面模式。 */
const CONTEXT_LOSS_GRACE_MS = 4000

interface ContextLossGuardProps {
  onLost: () => void
}

/**
 * 显卡驱动重置、内存吃紧时，浏览器会把 WebGL 上下文收走；three 会尝试重建，
 * 但万一一去不回，画面就永远停在最后一帧或一片漆黑。这里宽限几秒：恢复不了就退回平面模式，
 * 至少游戏还能继续玩。
 */
function ContextLossGuard({ onLost }: ContextLossGuardProps) {
  const gl = useThree((state) => state.gl)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    const canvas = gl.domElement
    const handleLost = (event: Event) => {
      // 阻止默认行为，浏览器才会尝试恢复
      event.preventDefault()
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        console.error('3D 上下文丢失且迟迟未恢复，已退回平面模式')
        onLost()
      }, CONTEXT_LOSS_GRACE_MS)
    }
    const handleRestored = () => {
      window.clearTimeout(timer.current)
      timer.current = undefined
    }
    canvas.addEventListener('webglcontextlost', handleLost)
    canvas.addEventListener('webglcontextrestored', handleRestored)
    return () => {
      window.clearTimeout(timer.current)
      canvas.removeEventListener('webglcontextlost', handleLost)
      canvas.removeEventListener('webglcontextrestored', handleRestored)
    }
  }, [gl, onLost])

  return null
}

interface TempleCanvasProps {
  onFailure: () => void
}

export function TempleCanvas({ onFailure }: TempleCanvasProps) {
  const profile = useRenderProfile()

  return (
    <CanvasBoundary onFailure={onFailure}>
      <Canvas
        aria-hidden="true"
        className="!absolute !inset-0"
        dpr={profile.dpr}
        // 站位由 CameraRig 在第一帧接管；这里只需要一组合法的初始值
        camera={{ fov: 46, near: 0.1, far: 600, position: [0, 9.5, 22] }}
        gl={{
          // 抗锯齿交给后期里的 SMAA：比浏览器默认的 MSAA 更干净，还能顺带柔化发光体的边缘
          antialias: false,
          alpha: false,
          stencil: false,
          depth: true,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
        }}
        onCreated={({ gl }) => {
          gl.setClearColor('#04050a', 1)
        }}
      >
        <ContextLossGuard onLost={onFailure} />
        <AdaptiveQuality />
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
        {profile.effects ? (
          <Suspense fallback={null}>
            <Effects cinematic={profile.cinematic} />
          </Suspense>
        ) : null}
      </Canvas>
    </CanvasBoundary>
  )
}
