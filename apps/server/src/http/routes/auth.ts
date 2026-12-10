import {
  CredentialsSchema,
  PasswordChangeSchema,
  type AuthResponse,
  type User,
} from '@three-gods/shared'
import { Hono, type Context } from 'hono'
import { authenticate } from '../../auth/guards'
import { burnPasswordCheck, hashPassword, verifyPassword } from '../../auth/passwords'
import { issueToken } from '../../auth/tokens'
import { findUser, insertUser, updatePassword, type UserRecord } from '../../db/users'
import {
  ApiError,
  conflict,
  forbidden,
  readJsonBody,
  tooManyRequests,
  validate,
} from '../../errors'
import type { AppDeps } from '../deps'
import { SlidingWindowLimiter, clientIp } from '../support'

export const RESERVED_USERNAMES = new Set(['root'])

/** 形如 "604800s" 的有效期 → 秒数。只接受已经归一化的写法，宁可启动失败也不发短命的令牌。 */
export function expiresInSeconds(jwtExpires: string): number {
  if (!/^\d+s$/.test(jwtExpires)) {
    throw new Error(`非法的 JWT_EXPIRES: "${jwtExpires}"（配置层应已归一化为 <秒数>s）`)
  }
  const seconds = Number(jwtExpires.slice(0, -1))
  if (seconds <= 0) {
    throw new Error(`非法的 JWT_EXPIRES: "${jwtExpires}"`)
  }
  return seconds
}

export function toPublicUser(user: UserRecord): User {
  return {
    id: user.id,
    isAdmin: user.isAdmin,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
  }
}

/** 登录 / 注册接口每个 IP 每 5 分钟最多 20 次。 */
const LOGIN_RATE = { limit: 20, windowMs: 5 * 60_000 }

export function createAuthRoutes(deps: AppDeps): Hono {
  const app = new Hono()
  const limiter = new SlidingWindowLimiter(LOGIN_RATE.limit, LOGIN_RATE.windowMs)
  const auth = { db: deps.db, secretKey: deps.config.SECRET_KEY }
  const lifetime = expiresInSeconds(deps.config.JWT_EXPIRES)

  const throttled = (c: Context): void => {
    if (!limiter.allow(clientIp(c))) {
      throw tooManyRequests('尝试次数过多，请稍后再试')
    }
  }

  const signIn = async (c: Context, user: UserRecord): Promise<Response> => {
    const token = await issueToken(user.id, deps.config.SECRET_KEY, lifetime)
    return c.json<AuthResponse>({ token, user: toPublicUser(user) })
  }

  app.post('/register', async (c) => {
    throttled(c)
    const body = validate(CredentialsSchema, await readJsonBody(c.req.raw))
    if (!deps.config.REGISTRATION_OPEN) {
      throw forbidden('当前未开放注册', 'registration_closed')
    }
    if (RESERVED_USERNAMES.has(body.username.toLowerCase())) {
      throw conflict('该用户名为保留用户名', 'username_reserved')
    }
    if (findUser(deps.db, body.username)) {
      throw conflict('该用户名已被注册', 'username_taken')
    }
    const user = insertUser(deps.db, {
      id: body.username,
      passwordHash: await hashPassword(body.password),
      isAdmin: false,
      mustChangePassword: false,
      isDisabled: false,
    })
    deps.logger.info('user registered', { user: user.id })
    return signIn(c, user)
  })

  app.post('/login', async (c) => {
    throttled(c)
    const body = validate(CredentialsSchema, await readJsonBody(c.req.raw))
    const user = findUser(deps.db, body.username)
    if (!user) {
      await burnPasswordCheck(body.password)
      throw new ApiError(401, 'invalid_credentials', '用户名或密码错误')
    }
    if (!(await verifyPassword(body.password, user.passwordHash))) {
      throw new ApiError(401, 'invalid_credentials', '用户名或密码错误')
    }
    if (user.isDisabled) {
      throw forbidden('该账号已被停用', 'account_disabled')
    }
    return signIn(c, user)
  })

  app.get('/me', async (c) => c.json(toPublicUser(await authenticate(c, auth))))

  app.post('/password', async (c) => {
    const user = await authenticate(c, auth)
    const body = validate(PasswordChangeSchema, await readJsonBody(c.req.raw))
    if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
      throw new ApiError(400, 'wrong_password', '当前密码不正确')
    }
    if (body.currentPassword === body.newPassword) {
      throw new ApiError(400, 'password_reused', '新密码不能与当前密码相同')
    }
    updatePassword(deps.db, user.id, await hashPassword(body.newPassword), false)
    const fresh = findUser(deps.db, user.id)
    if (!fresh) {
      throw new Error('用户更新后读取失败')
    }
    return c.json(toPublicUser(fresh))
  })

  return app
}
