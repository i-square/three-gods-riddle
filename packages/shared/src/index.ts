import { GOD_IDS, ROLES, isProp, type Prop } from '@three-gods/oracle'
import { z } from 'zod'

/**
 * 前后端共享的接口契约：所有请求 / 响应载荷在这里用 zod 定义一次，
 * 服务端用它校验入参，客户端用它收窄响应——单一事实来源。
 */

// ─── 基础枚举 ───────────────────────────────────────────────────────────────

export const GodIdSchema = z.enum(GOD_IDS)
export type GodId = z.infer<typeof GodIdSchema>

export const RoleSchema = z.enum(ROLES)
export type Role = z.infer<typeof RoleSchema>

export const WordSchema = z.enum(['ja', 'da'])
export type Word = z.infer<typeof WordSchema>

/** 神保持沉默的原因。 */
export const SilenceReasonSchema = z.enum([
  'not_yes_no', // 不是有确定答案的是非问题
  'undetermined', // 在任何可能局面下都没有确定答案
  'unparseable', // 解析器无法把问题翻译成命题
  'unavailable', // 语言服务暂时不可用
])
export type SilenceReason = z.infer<typeof SilenceReasonSchema>

export const GameStatusSchema = z.enum(['active', 'won', 'lost', 'abandoned'])
export type GameStatus = z.infer<typeof GameStatusSchema>

/** 可选的提问次数：3 问是谜题的原版规则，5 问是更宽松的见习模式。 */
export const MAX_QUESTIONS_OPTIONS = [3, 5] as const
export type MaxQuestions = (typeof MAX_QUESTIONS_OPTIONS)[number]
export const MaxQuestionsSchema = z.literal(MAX_QUESTIONS_OPTIONS)

export const HINT_LEVELS = 3

export const RolesMapSchema = z.object({ A: RoleSchema, B: RoleSchema, C: RoleSchema })
export type RolesMap = z.infer<typeof RolesMapSchema>

export const LanguageSchema = z.object({ yes: WordSchema, no: WordSchema })
export type Language = z.infer<typeof LanguageSchema>

// ─── 账号 ───────────────────────────────────────────────────────────────────

export const USERNAME_PATTERN = /^[^\s/\\?#]{2,32}$/
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 72

export const CredentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(USERNAME_PATTERN, '用户名须为 2–32 个字符，且不含空白与 / \\ ? #'),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, '密码至少 8 位')
    .max(PASSWORD_MAX_LENGTH, '密码过长'),
})
export type Credentials = z.infer<typeof CredentialsSchema>

export const PasswordChangeSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码').max(PASSWORD_MAX_LENGTH),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH, '密码至少 8 位').max(PASSWORD_MAX_LENGTH),
})

export const UserSchema = z.object({
  id: z.string(),
  isAdmin: z.boolean(),
  mustChangePassword: z.boolean(),
  createdAt: z.string(),
})
export type User = z.infer<typeof UserSchema>

export const AuthResponseSchema = z.object({ token: z.string(), user: UserSchema })
export type AuthResponse = z.infer<typeof AuthResponseSchema>

// ─── 对局 ───────────────────────────────────────────────────────────────────

export const QUESTION_MAX_LENGTH = 300

export const MoveSchema = z.object({
  seq: z.number().int(),
  god: GodIdSchema,
  question: z.string(),
  answer: z.union([WordSchema, z.literal('silence')]),
  reason: SilenceReasonSchema.optional(),
  consumed: z.boolean(),
})
export type Move = z.infer<typeof MoveSchema>

/** 终局后才公开的解析结果：神明对问题的形式化理解。 */
export const ReadingSchema = z.custom<Prop | null>((value) => value === null || isProp(value), {
  error: 'invalid proposition',
})

export const MoveWithReadingSchema = MoveSchema.extend({ reading: ReadingSchema })
export type MoveWithReading = z.infer<typeof MoveWithReadingSchema>

export const GameViewSchema = z.object({
  id: z.number().int(),
  status: z.literal('active'),
  maxQuestions: MaxQuestionsSchema,
  questionsUsed: z.number().int(),
  hintsUsed: z.number().int(),
  moves: z.array(MoveSchema),
  createdAt: z.string(),
})
export type GameView = z.infer<typeof GameViewSchema>

export const StartGameSchema = z.object({ maxQuestions: MaxQuestionsSchema.default(3) })
export type StartGameRequest = z.input<typeof StartGameSchema>

export const AskSchema = z.object({
  god: GodIdSchema,
  question: z.string().trim().min(1, '请输入问题').max(QUESTION_MAX_LENGTH, '问题太长了'),
  /** 客户端生成的幂等键：网络重试不会重复消耗提问次数。 */
  askId: z.string().min(8).max(64),
})
export type AskRequest = z.infer<typeof AskSchema>

export const AskResponseSchema = z.object({ move: MoveSchema, questionsUsed: z.number().int() })
export type AskResponse = z.infer<typeof AskResponseSchema>

export const VerdictRequestSchema = z.object({ verdict: RolesMapSchema })
export type VerdictRequest = z.infer<typeof VerdictRequestSchema>

export const VerdictResponseSchema = z.object({
  won: z.boolean(),
  identities: RolesMapSchema,
  language: LanguageSchema,
  verdict: RolesMapSchema,
  questionsUsed: z.number().int(),
})
export type VerdictResponse = z.infer<typeof VerdictResponseSchema>

export const HintRequestSchema = z.object({ level: z.number().int().min(1).max(HINT_LEVELS) })
export type HintRequest = z.infer<typeof HintRequestSchema>

export const HintResponseSchema = z.object({ level: z.number().int(), hintsUsed: z.number().int() })
export type HintResponse = z.infer<typeof HintResponseSchema>

// ─── 历史 ───────────────────────────────────────────────────────────────────

export const HistoryItemSchema = z.object({
  id: z.number().int(),
  status: GameStatusSchema,
  maxQuestions: MaxQuestionsSchema,
  questionsUsed: z.number().int(),
  hintsUsed: z.number().int(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
})
export type HistoryItem = z.infer<typeof HistoryItemSchema>

export const PlayerStatsSchema = z.object({
  games: z.number().int(),
  wins: z.number().int(),
  losses: z.number().int(),
  abandoned: z.number().int(),
  /** 0–1。 */
  winRate: z.number(),
  currentStreak: z.number().int(),
  bestStreak: z.number().int(),
  /** 未使用任何提示的胜场。 */
  flawlessWins: z.number().int(),
})
export type PlayerStats = z.infer<typeof PlayerStatsSchema>

export const HistoryResponseSchema = z.object({
  items: z.array(HistoryItemSchema),
  stats: PlayerStatsSchema,
})
export type HistoryResponse = z.infer<typeof HistoryResponseSchema>

/** 对局详情：进行中的对局不公开真相；已结束的对局公开并附带每问的解析。 */
export const GameDetailSchema = z.intersection(
  HistoryItemSchema,
  z.discriminatedUnion('status', [
    z.object({ status: z.literal('active'), moves: z.array(MoveSchema) }),
    z.object({
      status: z.enum(['won', 'lost', 'abandoned']),
      identities: RolesMapSchema,
      language: LanguageSchema,
      verdict: RolesMapSchema.nullable(),
      moves: z.array(MoveWithReadingSchema),
    }),
  ]),
)
export type GameDetail = z.infer<typeof GameDetailSchema>
/** 已结束的对局详情：真相与每一问的解析都是公开的。 */
export type FinishedGameDetail = Extract<GameDetail, { identities: RolesMap }>

// ─── 管理后台 ───────────────────────────────────────────────────────────────

export const AdminStatsSchema = z.object({
  users: z.number().int(),
  games: z.number().int(),
  activeGames: z.number().int(),
  completedGames: z.number().int(),
  wins: z.number().int(),
  losses: z.number().int(),
  abandoned: z.number().int(),
  winRate: z.number(),
})
export type AdminStats = z.infer<typeof AdminStatsSchema>

export const AdminUserSchema = z.object({
  id: z.string(),
  isAdmin: z.boolean(),
  isDisabled: z.boolean(),
  createdAt: z.string(),
  games: z.number().int(),
  wins: z.number().int(),
  losses: z.number().int(),
  winRate: z.number(),
})
export type AdminUser = z.infer<typeof AdminUserSchema>

export const AdminUserUpdateSchema = z.object({ isDisabled: z.boolean() })

export const AdminGameSchema = HistoryItemSchema.extend({ userId: z.string() })
export type AdminGame = z.infer<typeof AdminGameSchema>

export const LlmSourceSchema = z.enum(['env', 'override'])
export type LlmSource = z.infer<typeof LlmSourceSchema>

export const LlmConfigViewSchema = z.object({
  mock: z.boolean(),
  baseUrl: z.string(),
  model: z.string(),
  temperature: z.number(),
  maxTokens: z.number(),
  timeoutMs: z.number(),
  hasApiKey: z.boolean(),
  /** 只透露末 4 位。 */
  apiKeyHint: z.string(),
  sources: z.object({
    mock: LlmSourceSchema,
    baseUrl: LlmSourceSchema,
    model: LlmSourceSchema,
    apiKey: LlmSourceSchema,
    temperature: LlmSourceSchema,
    maxTokens: LlmSourceSchema,
    timeoutMs: LlmSourceSchema,
  }),
})
export type LlmConfigView = z.infer<typeof LlmConfigViewSchema>

/**
 * 运行时覆盖的更新载荷：省略或留空表示不改动；传 null 表示清除该字段的覆盖、回落到环境变量。
 * API key 是例外——它永远不能被"清空成空串"，只能用 `clearApiKey` 显式清除。
 */
export const LlmConfigUpdateSchema = z
  .object({
    mock: z.boolean().nullable(),
    baseUrl: z.url().nullable(),
    apiKey: z.string().trim().min(1).optional(),
    clearApiKey: z.literal(true).optional(),
    model: z.string().trim().min(1).nullable(),
    temperature: z.number().min(0).max(2).nullable(),
    maxTokens: z.number().int().min(128).max(32768).nullable(),
    timeoutMs: z.number().int().min(1000).max(120000).nullable(),
  })
  .partial()
export type LlmConfigUpdate = z.infer<typeof LlmConfigUpdateSchema>

export const LlmTestResponseSchema = z.object({
  ok: z.boolean(),
  latencyMs: z.number().int(),
  model: z.string(),
  mock: z.boolean(),
  /** 试解析一句样例问题得到的形式化理解。 */
  sample: ReadingSchema,
  error: z.string().nullable(),
})
export type LlmTestResponse = z.infer<typeof LlmTestResponseSchema>

// ─── 系统 ───────────────────────────────────────────────────────────────────

export const HealthSchema = z.object({ status: z.literal('ok'), time: z.string() })
export type Health = z.infer<typeof HealthSchema>

export const ReadySchema = z.object({
  status: z.enum(['ready', 'degraded', 'not_ready']),
  time: z.string(),
  checks: z.record(
    z.string(),
    z.object({ status: z.enum(['ok', 'warning', 'error']), detail: z.string() }),
  ),
})
export type Ready = z.infer<typeof ReadySchema>

/**
 * 稳定的错误码。服务端的说明文字只有中文，客户端据此错误码映射成当前语言的提示。
 * 新增错误码时在这里登记，前后端都会得到类型检查。
 */
export const ERROR_CODES = [
  'bad_request',
  'invalid_credentials',
  'username_taken',
  'username_reserved',
  'wrong_password',
  'password_reused',
  'account_disabled',
  'password_change_required',
  'registration_closed',
  'rate_limited',
  'game_not_found',
  'game_finished',
  'questions_exhausted',
  'ask_in_flight',
  'hint_locked',
  'verdict_invalid',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
  'internal',
] as const
export type ErrorCode = (typeof ERROR_CODES)[number]
export const ErrorCodeSchema = z.enum(ERROR_CODES)

export const ApiErrorSchema = z.object({
  error: z.string(),
  code: ErrorCodeSchema,
  details: z.unknown().optional(),
})
export type ApiErrorBody = z.infer<typeof ApiErrorSchema>
