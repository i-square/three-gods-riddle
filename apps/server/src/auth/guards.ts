import type { Context } from 'hono'
import { forbidden, unauthorized } from '../errors'
import type { DB } from '../db/database'
import { findUser, type UserRecord } from '../db/users'
import { verifyToken } from './tokens'

/**
 * 认证与授权。刻意做成普通函数而不是中间件：
 * 每个路由显式声明自己需要什么身份，读代码时一目了然。
 */

export interface AuthDeps {
  db: DB
  secretKey: string
}

export async function authenticate(c: Context, deps: AuthDeps): Promise<UserRecord> {
  const header = c.req.header('authorization') ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(header)
  if (!match?.[1]) {
    throw unauthorized('请先登录')
  }
  const userId = await verifyToken(match[1], deps.secretKey)
  if (!userId) {
    throw unauthorized('登录已过期，请重新登录')
  }
  const user = findUser(deps.db, userId)
  if (!user) {
    throw unauthorized('请先登录')
  }
  if (user.isDisabled) {
    throw forbidden('该账号已被停用', 'account_disabled')
  }
  return user
}

/** 需要已登录，且不处于"必须改密"状态。 */
export async function requireReadyUser(c: Context, deps: AuthDeps): Promise<UserRecord> {
  const user = await authenticate(c, deps)
  if (user.mustChangePassword) {
    throw forbidden('请先修改初始密码', 'password_change_required')
  }
  return user
}

export async function requireAdmin(c: Context, deps: AuthDeps): Promise<UserRecord> {
  const user = await requireReadyUser(c, deps)
  if (!user.isAdmin) {
    throw forbidden('需要管理员权限')
  }
  return user
}

export function bearerToken(c: Context): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(c.req.header('authorization') ?? '')
  return match?.[1] ?? null
}
