import { jwtVerify, SignJWT } from 'jose'

/** 无状态登录令牌（HS256）。每次请求都会回库读取用户状态，所以停用账号立即生效。 */

function key(secret: string): Uint8Array {
  return new TextEncoder().encode(secret)
}

export async function issueToken(
  userId: string,
  secret: string,
  expiresInSeconds: number,
): Promise<string> {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${expiresInSeconds}s`)
    .sign(key(secret))
}

/** 校验失败一律返回 null，不区分"过期"与"伪造"，避免给攻击者额外信息。 */
export async function verifyToken(token: string, secret: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ['HS256'] })
    return typeof payload.sub === 'string' && payload.sub !== '' ? payload.sub : null
  } catch {
    return null
  }
}
