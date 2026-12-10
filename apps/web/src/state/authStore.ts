import type { User } from '@three-gods/shared'
import { create } from 'zustand'
import { api, type Credentials } from '@/lib/api'
import { clearToken, getToken, onSessionExpired, setToken } from './session'

interface AuthState {
  user: User | null
  /** 是否已完成首次会话恢复；在此之前不渲染任何需要登录的界面。 */
  ready: boolean
  hydrate(): Promise<void>
  signIn(credentials: Credentials): Promise<User>
  signUp(credentials: Credentials): Promise<User>
  signOut(): void
  acceptUser(user: User): void
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  ready: false,

  hydrate: async () => {
    if (!getToken()) {
      set({ user: null, ready: true })
      return
    }
    try {
      set({ user: await api.me(), ready: true })
    } catch {
      set({ user: null, ready: true })
    }
  },

  signIn: async (credentials) => {
    const { token, user } = await api.login(credentials)
    setToken(token)
    set({ user })
    return user
  },

  signUp: async (credentials) => {
    const { token, user } = await api.register(credentials)
    setToken(token)
    set({ user })
    return user
  },

  signOut: () => {
    clearToken()
    set({ user: null })
  },

  acceptUser: (user) => set({ user }),
}))

onSessionExpired(() => useAuthStore.setState({ user: null }))
