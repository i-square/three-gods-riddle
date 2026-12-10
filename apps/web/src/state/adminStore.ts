import type {
  AdminGame,
  AdminStats,
  AdminUser,
  LlmConfigUpdate,
  LlmConfigView,
  LlmTestResponse,
} from '@three-gods/shared'
import { create } from 'zustand'
import { api } from '@/lib/api'
import { describeError } from '@/lib/errors'

interface AdminState {
  stats: AdminStats | null
  users: AdminUser[] | null
  games: AdminGame[] | null
  totalGames: number
  llm: LlmConfigView | null
  /** 最近一次连通性测试的结果；没测过为 null。 */
  test: LlmTestResponse | null
  loading: boolean
  testing: boolean
  /** 最近一次失败的原因（已翻译）；没有失败过为 null。 */
  error: string | null

  load(): Promise<void>
  loadLlm(): Promise<void>
  /** 成功返回更新后的配置；失败返回 null 并记录原因。 */
  updateLlm(patch: LlmConfigUpdate): Promise<LlmConfigView | null>
  /** 成功返回 true；失败返回 false 并记录原因。 */
  setDisabled(id: string, isDisabled: boolean): Promise<boolean>
  runTest(): Promise<void>
}

/** 管理后台的数据。只有管理员会用到，所以进入后台页面时才发起请求。 */
export const useAdminStore = create<AdminState>()((set, get) => ({
  stats: null,
  users: null,
  games: null,
  totalGames: 0,
  llm: null,
  test: null,
  loading: false,
  testing: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null })
    try {
      const [stats, users, games] = await Promise.all([
        api.admin.stats(),
        api.admin.users(),
        api.admin.games(),
      ])
      set({ stats, users, games: games.items, totalGames: games.total })
    } catch (failure) {
      set({ error: describeError(failure) })
    } finally {
      set({ loading: false })
    }
  },

  loadLlm: async () => {
    set({ error: null })
    try {
      set({ llm: await api.admin.llm() })
    } catch (failure) {
      set({ error: describeError(failure) })
    }
  },

  updateLlm: async (patch) => {
    set({ error: null })
    try {
      const llm = await api.admin.updateLlm(patch)
      set({ llm })
      return llm
    } catch (failure) {
      set({ error: describeError(failure) })
      return null
    }
  },

  setDisabled: async (id, isDisabled) => {
    set({ error: null })
    try {
      await api.admin.setDisabled(id, isDisabled)
      set((state) => ({
        users:
          state.users?.map((user) => (user.id === id ? { ...user, isDisabled } : user)) ?? null,
      }))
      return true
    } catch (failure) {
      set({ error: describeError(failure) })
      return false
    }
  },

  runTest: async () => {
    set({ testing: true, error: null })
    try {
      set({ test: await api.admin.testLlm() })
    } catch (failure) {
      set({
        test: {
          ok: false,
          latencyMs: 0,
          model: get().llm?.model ?? '',
          mock: get().llm?.mock ?? false,
          sample: null,
          error: describeError(failure),
        },
      })
    } finally {
      set({ testing: false })
    }
  },
}))
