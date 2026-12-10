import type { HistoryItem, PlayerStats } from '@three-gods/shared'
import { create } from 'zustand'
import { api } from '@/lib/api'
import { describeError } from '@/lib/errors'

interface HistoryState {
  items: HistoryItem[]
  stats: PlayerStats | null
  /** 是否已经成功拉取过一次。 */
  loaded: boolean
  loading: boolean
  error: string | null
  load(): Promise<void>
}

/** 当前玩家的参询录与战绩。前庭的战绩行和参询录页共用同一份数据。 */
export const useHistoryStore = create<HistoryState>()((set) => ({
  items: [],
  stats: null,
  loaded: false,
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null })
    try {
      const { items, stats } = await api.history()
      set({ items, stats, loaded: true })
    } catch (failure) {
      set({ error: describeError(failure) })
    } finally {
      set({ loading: false })
    }
  },
}))
