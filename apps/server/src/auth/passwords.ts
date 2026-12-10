import bcrypt from 'bcryptjs'

/**
 * 口令散列。沿用 bcrypt 是为了兼容 1.x（Python 版）留在库里的 `$2b$` 哈希——
 * 老用户无需重置密码即可直接登录。
 */
const ROUNDS = 10

/** 用户不存在时也做一次同代价的校验，避免用响应时间探测用户名是否存在。 */
let dummyHashPromise: Promise<string> | null = null

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS)
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash)
}

export async function burnPasswordCheck(plain: string): Promise<void> {
  dummyHashPromise ??= hashPassword('timing-equalizer')
  await verifyPassword(plain, await dummyHashPromise)
}
