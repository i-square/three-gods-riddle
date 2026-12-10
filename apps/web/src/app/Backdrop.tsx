import { Suspense, lazy, useEffect, useState } from 'react'
import { detectWebGL } from '@/three/webgl'
import { cx } from '@/lib/cx'
import { useSceneStore } from '@/three/sceneStore'

const TempleCanvas = lazy(() =>
  import('@/three/TempleCanvas').then((module) => ({ default: module.TempleCanvas })),
)

/**
 * 神殿背景：能跑 WebGL 就渲染 3D 场景，否则退回一张静态的 CSS 背景。
 * 平面模式只是少了氛围，游戏本身的功能一样不少。
 */
export function Backdrop() {
  const [failed, setFailed] = useState(() => !detectWebGL())

  useEffect(() => {
    useSceneStore.getState().setFlat(failed)
  }, [failed])
  return (
    <div
      className={cx('fixed inset-0 z-0', failed ? 'backdrop-flat' : 'bg-ink-950')}
      aria-hidden="true"
    >
      {failed ? null : (
        <Suspense fallback={<div className="backdrop-flat absolute inset-0" />}>
          <TempleCanvas onFailure={() => setFailed(true)} />
        </Suspense>
      )}
      <div className="scrim scrim-top" />
      <div className="scrim scrim-bottom" />
    </div>
  )
}
