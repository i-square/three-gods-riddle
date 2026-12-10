/** 提问的幂等键：同一次提问若因网络抖动重发，后端据此回放结果而不重复扣次数。 */
export function newAskId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
