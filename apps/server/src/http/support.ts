import type { Context } from 'hono'

/** 简易滑动窗口限流（单进程内存实现，足够这个小服务的规模）。 */
export class SlidingWindowLimiter {
  readonly #hits = new Map<string, number[]>()
  readonly #limit: number
  readonly #windowMs: number

  constructor(limit: number, windowMs: number) {
    this.#limit = limit
    this.#windowMs = windowMs
  }

  allow(key: string): boolean {
    const now = Date.now()
    const recent = (this.#hits.get(key) ?? []).filter((time) => now - time < this.#windowMs)
    if (recent.length >= this.#limit) {
      this.#hits.set(key, recent)
      return false
    }
    recent.push(now)
    this.#hits.set(key, recent)
    return true
  }
}

/** 取客户端 IP；前面有反向代理时以 X-Forwarded-For 的第一段为准。 */
export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown'
  }
  const env = c.env as
    | { remoteAddr?: { address?: string }; incoming?: { socket?: { remoteAddress?: string } } }
    | undefined
  return env?.remoteAddr?.address ?? env?.incoming?.socket?.remoteAddress ?? 'unknown'
}

/** 解析路径里的正整数参数。 */
export function positiveIntParam(c: Context, name: string): number {
  const raw = c.req.param(name) ?? ''
  if (!/^\d{1,9}$/.test(raw)) {
    return Number.NaN
  }
  return Number(raw)
}

export function queryInt(c: Context, name: string, fallback: number, max: number): number {
  const raw = c.req.query(name)
  if (raw === undefined || raw === '') {
    return fallback
  }
  if (!/^\d{1,7}$/.test(raw)) {
    return Number.NaN
  }
  return Math.min(Number(raw), max)
}
