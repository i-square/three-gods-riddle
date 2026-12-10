import type { ErrorCode } from '@three-gods/shared'
import type { z } from 'zod'

/** 带有稳定错误码的 HTTP 错误；统一由 app.onError 序列化成 `{ error, details }`。 */
export class ApiError extends Error {
  readonly status: number
  readonly code: ErrorCode
  readonly details: unknown

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export const badRequest = (message: string, details?: unknown): ApiError =>
  new ApiError(400, 'bad_request', message, details)

export const unauthorized = (message = '请先登录'): ApiError =>
  new ApiError(401, 'unauthorized', message)

export const forbidden = (message: string, code: ErrorCode = 'forbidden'): ApiError =>
  new ApiError(403, code, message)

export const notFound = (message: string, code: ErrorCode = 'not_found'): ApiError =>
  new ApiError(404, code, message)

export const conflict = (message: string, code: ErrorCode = 'conflict'): ApiError =>
  new ApiError(409, code, message)

export const tooManyRequests = (message = '请求太频繁，请稍后再试'): ApiError =>
  new ApiError(429, 'rate_limited', message)

/** 用 zod schema 校验入参，失败时抛出 400。 */
export function validate<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data) as z.ZodSafeParseResult<z.output<T>>
  if (result.success) {
    return result.data
  }
  const first = result.error.issues[0]
  throw badRequest(first?.message ?? '请求参数不合法', {
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  })
}

/** 读取 JSON 请求体；空体视为 `{}`，非法 JSON 抛 400。 */
export async function readJsonBody(request: Request): Promise<unknown> {
  const text = await request.text()
  if (!text.trim()) {
    return {}
  }
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw badRequest('请求体不是合法的 JSON')
  }
}
