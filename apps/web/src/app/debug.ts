import { useAuthStore } from '@/state/authStore'
import { useGameStore } from '@/state/gameStore'
import { useToastStore } from '@/state/toastStore'
import { useUiStore } from '@/state/uiStore'
import { useSceneStore } from '@/three/sceneStore'

/**
 * 开发与自动化验收用的桥：把几个 store 暴露到 `window.__threegods`，
 * 这样无头浏览器脚本可以直接把界面拨到任意状态去截图，而不必一路点过来。
 * 只存在于开发构建，生产包里这段代码会被整段摇掉。
 */
export function installDebugBridge(): void {
  if (!import.meta.env.DEV) {
    return
  }
  ;(window as unknown as Record<string, unknown>).__threegods = {
    auth: useAuthStore,
    game: useGameStore,
    scene: useSceneStore,
    ui: useUiStore,
    toast: useToastStore,
  }
}
