import { CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import { Component, Suspense, lazy, useEffect, type ErrorInfo, type ReactNode } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import i18n from '@/i18n'
import { useTranslation } from 'react-i18next'
import { audio } from '@/audio/engine'
import { Button } from '@/components/ui/Button'
import { useToastStore } from '@/state/toastStore'
import { useAuthStore } from '@/state/authStore'
import { useUiStore } from '@/state/uiStore'
import { useSceneStore } from '@/three/sceneStore'
import { Backdrop } from './Backdrop'
import { installDebugBridge } from './debug'
import { ChangePasswordGate } from '@/features/auth/ChangePasswordForm'
import { LoginPage } from '@/features/auth/LoginPage'
import { TopBar } from '@/features/temple/TopBar'
import { SidePanels } from '@/features/temple/SidePanels'

const HistoryPage = lazy(() =>
  import('@/features/history/HistoryPage').then((m) => ({ default: m.HistoryPage })),
)
const ReplayPage = lazy(() =>
  import('@/features/history/ReplayPage').then((m) => ({ default: m.ReplayPage })),
)
const LearnPage = lazy(() =>
  import('@/features/learn/LearnPage').then((m) => ({ default: m.LearnPage })),
)
const AdminPage = lazy(() =>
  import('@/features/admin/AdminPage').then((m) => ({ default: m.AdminPage })),
)
const TemplePage = lazy(() =>
  import('@/features/temple/TemplePage').then((m) => ({ default: m.TemplePage })),
)

/** 顶层错误边界：任何一处渲染崩溃都不该留下一片空白。 */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('界面渲染失败', error, info.componentStack)
  }

  override render(): ReactNode {
    if (!this.state.failed) {
      return this.props.children
    }
    return (
      <div className="grid min-h-full place-items-center p-6">
        <div className="panel panel-ornate max-w-md p-8 text-center">
          <p className="title-display mb-3 text-2xl">{i18n.t('common.renderError')}</p>
          <p className="mb-6 text-bone-dim">{i18n.t('common.renderErrorBody')}</p>
          <Button variant="primary" onClick={() => window.location.reload()}>
            {i18n.t('common.reload')}
          </Button>
        </div>
      </div>
    )
  }
}

/** 浏览器只允许在用户交互之后出声：第一次点击或按键时解锁音频，并始终跟随静音开关。 */
function AudioUnlock() {
  const sound = useUiStore((state) => state.sound)
  useEffect(() => {
    audio.setEnabled(sound)
  }, [sound])
  useEffect(() => {
    const unlock = (): void => audio.unlock()
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])
  return null
}

function Toasts() {
  const { t } = useTranslation()
  const toasts = useToastStore((state) => state.toasts)
  const dismiss = useToastStore((state) => state.dismiss)
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-16 z-[70] flex flex-col items-center gap-2 px-4"
      aria-live="polite"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          role="status"
          className="panel animate-fade-up pointer-events-auto flex max-w-xl items-start gap-3 px-4 py-3 text-sm"
        >
          {item.tone === 'error' ? (
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-false" aria-hidden="true" />
          ) : item.tone === 'success' ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-god-b" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden="true" />
          )}
          <span className="text-bone">{item.message}</span>
          <button
            type="button"
            className="icon-btn -my-2 -mr-2 shrink-0"
            onClick={() => dismiss(item.id)}
            aria-label={t('common.close')}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}

/** 登录后的外壳：顶栏、侧面板与当前页面。神殿背景在整个会话里始终存在。 */
function Shell() {
  const location = useLocation()
  useEffect(() => {
    // 离开神殿页面时收起镜头特写，避免背景里一直怼着一位神
    if (location.pathname !== '/') {
      useSceneStore.getState().setFocus(null)
      useUiStore.getState().closePanel()
    }
  }, [location.pathname])
  return (
    <>
      <TopBar />
      <SidePanels />
      <Suspense fallback={<PageSplash />}>
        <Outlet />
      </Suspense>
    </>
  )
}

function PageSplash() {
  return (
    <div className="grid h-full place-items-center" aria-busy="true">
      <div className="sigil-ring size-12 text-gold">
        <span className="size-2 rotate-45 bg-gold" />
      </div>
    </div>
  )
}

function RequireAuth() {
  const ready = useAuthStore((state) => state.ready)
  const user = useAuthStore((state) => state.user)
  const location = useLocation()
  useEffect(() => {
    void useAuthStore.getState().hydrate()
  }, [])
  if (!ready) {
    return <PageSplash />
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  if (user.mustChangePassword) {
    return <ChangePasswordGate />
  }
  return <Outlet />
}

installDebugBridge()

export function App() {
  return (
    <ErrorBoundary>
      <Backdrop />
      <AudioUnlock />
      <Toasts />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<Shell />}>
            <Route index element={<TemplePage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="history/:id" element={<ReplayPage />} />
            <Route path="learn" element={<LearnPage />} />
            <Route path="admin" element={<AdminPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ErrorBoundary>
  )
}
