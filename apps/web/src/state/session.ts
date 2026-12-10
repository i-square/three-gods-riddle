import { readJson, removeKey, writeJson } from '@/lib/storage'

/**
 * 登录令牌的存放处。
 * 单独成模块而不是放进 store：API 客户端要在不依赖 React 的情况下读写它，
 * 同时任何一处收到 401 都能让界面立刻回到登录页。
 */

const KEY = 'three-gods:session'
const listeners = new Set<() => void>()

function readToken(): string | null {
  const saved = readJson<{ token: string } | null>(KEY, null)
  return typeof saved?.token === 'string' && saved.token ? saved.token : null
}

let current: string | null = readToken()

export function getToken(): string | null {
  return current
}

export function setToken(token: string): void {
  current = token
  writeJson(KEY, { token })
}

export function clearToken(): void {
  current = null
  removeKey(KEY)
}

/** 令牌失效：清掉本地会话并通知所有订阅者。 */
export function expireSession(): void {
  if (current === null) {
    return
  }
  clearToken()
  listeners.forEach((listener) => listener())
}

export function onSessionExpired(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
