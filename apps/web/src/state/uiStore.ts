import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

/** 叠在神殿之上的侧面板；同一时间只开一个。 */
export type Panel = 'none' | 'notes' | 'rules' | 'account' | 'hint' | 'log'

export type Quality = 'auto' | 'high' | 'low'

interface UiState {
  panel: Panel
  sound: boolean
  quality: Quality
  rulesSeen: boolean
  openPanel(panel: Panel): void
  closePanel(): void
  togglePanel(panel: Panel): void
  setSound(on: boolean): void
  setQuality(quality: Quality): void
  markRulesSeen(): void
}

/** 允许用 `?quality=high|low|auto` 强制指定画质，方便在弱显卡或远程桌面上手动降级。 */
function initialQuality(): Quality {
  const override = new URLSearchParams(window.location.search).get('quality')
  return override === 'high' || override === 'low' || override === 'auto' ? override : 'auto'
}

export const useUiStore = create<UiState>()(
  persist(
    (set, get) => ({
      panel: 'none',
      sound: true,
      quality: initialQuality(),
      rulesSeen: false,

      openPanel: (panel) => set({ panel }),
      closePanel: () => set({ panel: 'none' }),
      togglePanel: (panel) => set({ panel: get().panel === panel ? 'none' : panel }),
      setSound: (sound) => set({ sound }),
      setQuality: (quality) => set({ quality }),
      markRulesSeen: () => set({ rulesSeen: true }),
    }),
    {
      name: 'three-gods:ui',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        sound: state.sound,
        quality: state.quality,
        rulesSeen: state.rulesSeen,
      }),
    },
  ),
)

export const isPanelOpen = (panel: Panel): boolean => useUiStore.getState().panel === panel
