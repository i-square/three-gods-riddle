import {
  AdminGameSchema,
  AdminStatsSchema,
  AdminUserSchema,
  AdminUserUpdateSchema,
  AskResponseSchema,
  AuthResponseSchema,
  GameDetailSchema,
  GameViewSchema,
  HistoryResponseSchema,
  HintResponseSchema,
  LlmConfigUpdateSchema,
  LlmConfigViewSchema,
  LlmTestResponseSchema,
  UserSchema,
  VerdictResponseSchema,
  ErrorCodeSchema,
  type AdminGame,
  type ErrorCode,
  type AdminStats,
  type AdminUser,
  type AskRequest,
  type AskResponse,
  type AuthResponse,
  type GameDetail,
  type GameView,
  type HistoryResponse,
  type HintResponse,
  type LlmConfigUpdate,
  type LlmConfigView,
  type LlmTestResponse,
  type MaxQuestions,
  type RolesMap,
  type User,
  type VerdictResponse,
} from '@three-gods/shared'
import { z } from 'zod'
import { expireSession, getToken } from '../state/session'

/** 接口返回的错误：`status` 是 HTTP 状态码，`message` 是可直接展示给用户的说明。 */
export class ApiError extends Error {
  readonly status: number
  /** 后端给出的稳定错误码；网络层失败或非 JSON 响应时为 undefined。 */
  readonly code: ErrorCode | undefined
  readonly details: unknown

  constructor(status: number, message: string, code?: ErrorCode, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

const ErrorSchema = z.object({
  error: z.string(),
  code: ErrorCodeSchema.optional(),
  details: z.unknown().optional(),
})

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH'
  body?: unknown
  anonymous?: boolean
}

/**
 * 调用后端接口并用契约 schema 校验响应。
 * 校验不是多余的：前后端各自发版时一旦契约漂移，这里会立刻抛出明确的错误，
 * 而不是让一段形状不对的数据悄悄流进界面。
 */
async function request<T>(
  schema: z.ZodType<T>,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  const token = options.anonymous ? null : getToken()
  if (token) {
    headers.authorization = `Bearer ${token}`
  }
  let body: string | undefined
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(options.body)
  }

  let response: Response
  try {
    response = await fetch(`/api${path}`, { method: options.method ?? 'GET', headers, body })
  } catch {
    throw new ApiError(0, 'network')
  }
  if (response.status === 401 && !options.anonymous) {
    // 令牌过期或被撤销：清掉本地会话，界面会自动回到登录页
    expireSession()
  }

  if (!response.ok) {
    const text = await response.text()
    let message = `HTTP ${response.status}`
    let code: ErrorCode | undefined = 'internal'
    try {
      const parsed = ErrorSchema.parse(JSON.parse(text))
      message = parsed.error
      code = parsed.code
    } catch {
      // 非 JSON 错误体，沿用默认说明
    }
    throw new ApiError(response.status, message, code)
  }
  const json: unknown = await response.json()
  const result = schema.safeParse(json)
  if (!result.success) {
    throw new ApiError(response.status, '响应与接口契约不符', 'internal', result.error.issues)
  }
  return result.data
}

export interface Credentials {
  username: string
  password: string
}

export const api = {
  register: (credentials: Credentials): Promise<AuthResponse> =>
    request(AuthResponseSchema, '/auth/register', {
      method: 'POST',
      body: credentials,
      anonymous: true,
    }),
  login: (credentials: Credentials): Promise<AuthResponse> =>
    request(AuthResponseSchema, '/auth/login', {
      method: 'POST',
      body: credentials,
      anonymous: true,
    }),
  me: (): Promise<User> => request(UserSchema, '/auth/me'),
  changePassword: (currentPassword: string, newPassword: string): Promise<User> =>
    request(UserSchema, '/auth/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    }),

  activeGame: (): Promise<GameView | null> => request(GameViewSchema.nullable(), '/game/active'),
  startGame: (maxQuestions: MaxQuestions): Promise<GameView> =>
    request(GameViewSchema, '/game/start', { method: 'POST', body: { maxQuestions } }),
  ask: (gameId: number, body: AskRequest): Promise<AskResponse> =>
    request(AskResponseSchema, `/game/${gameId}/ask`, { method: 'POST', body }),
  verdict: (gameId: number, verdict: RolesMap): Promise<VerdictResponse> =>
    request(VerdictResponseSchema, `/game/${gameId}/verdict`, {
      method: 'POST',
      body: { verdict },
    }),
  hint: (gameId: number, level: number): Promise<HintResponse> =>
    request(HintResponseSchema, `/game/${gameId}/hint`, { method: 'POST', body: { level } }),

  history: (): Promise<HistoryResponse> => request(HistoryResponseSchema, '/history'),
  gameDetail: (gameId: number): Promise<GameDetail> =>
    request(GameDetailSchema, `/history/${gameId}`),

  admin: {
    stats: (): Promise<AdminStats> => request(AdminStatsSchema, '/admin/stats'),
    users: (): Promise<AdminUser[]> => request(AdminUserSchema.array(), '/admin/users'),
    games: (): Promise<{ total: number; items: AdminGame[] }> =>
      request(z.object({ total: z.number(), items: AdminGameSchema.array() }), '/admin/games'),
    setDisabled: (id: string, isDisabled: boolean): Promise<{ id: string; isDisabled: boolean }> =>
      request(
        z.object({ id: z.string(), isDisabled: z.boolean() }),
        `/admin/users/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: AdminUserUpdateSchema.parse({ isDisabled }) },
      ),
    llm: (): Promise<LlmConfigView> => request(LlmConfigViewSchema, '/admin/llm'),
    updateLlm: (patch: LlmConfigUpdate): Promise<LlmConfigView> =>
      request(LlmConfigViewSchema, '/admin/llm', {
        method: 'PUT',
        body: LlmConfigUpdateSchema.parse(patch),
      }),
    testLlm: (): Promise<LlmTestResponse> =>
      request(LlmTestResponseSchema, '/admin/llm/test', { method: 'POST' }),
  },
}
