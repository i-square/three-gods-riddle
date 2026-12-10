import type {
  AuthResponse,
  GameDetail,
  GameView,
  HistoryResponse,
  RolesMap,
  VerdictResponse,
} from '@three-gods/shared'
import { hashPassword } from '../src/auth/passwords'
import { loadConfig } from '../src/config'
import { openDatabase, type DB } from '../src/db/database'
import { findGame } from '../src/db/games'
import { applyMigrations } from '../src/db/migrate'
import { GameService } from '../src/game/service'
import { createApp } from '../src/http/app'
import type { AppDeps } from '../src/http/deps'
import {
  MockQuestionParser,
  ScriptedQuestionParser,
  type ParseOutcome,
  type QuestionParser,
} from '../src/llm/parser'
import { envBaseline } from '../src/llm/settings'
import { createSilentLogger } from '../src/logging'

/** 测试夹具：内存数据库 + 可切换的解析器 + 静默日志。 */

export const TEST_PASSWORD = 'correct-horse-9'

export type Roles = RolesMap

export interface Harness {
  app: ReturnType<typeof createApp>
  db: DB
  deps: AppDeps
  /** 让解析器按剧本依次返回结果。 */
  scriptParser(outcomes: ParseOutcome[]): void
  useMockParser(): void
  setParser(parser: QuestionParser): void
  /** 直接在库里建一个用户，绕过注册接口（省去每次 bcrypt 的耗时）。 */
  seedUser(
    username: string,
    flags?: { isAdmin?: boolean; mustChangePassword?: boolean; isDisabled?: boolean },
  ): Promise<void>
  login(
    username: string,
    password?: string,
  ): Promise<{ status: number; body: AuthResponse & { error?: string } }>
  register(
    username: string,
    password?: string,
  ): Promise<{ status: number; body: AuthResponse & { error?: string } }>
  startGame(
    token: string,
    maxQuestions?: 3 | 5,
  ): Promise<{ status: number; body: GameView & { error?: string } }>
  ask(
    token: string,
    gameId: number,
    god: 'A' | 'B' | 'C',
    question: string,
    askId?: string,
  ): Promise<{
    status: number
    body: { move: GameView['moves'][number]; questionsUsed: number; error?: string }
  }>
  submit(
    token: string,
    gameId: number,
    verdict: Roles,
  ): Promise<{ status: number; body: VerdictResponse & { error?: string } }>
  truth(gameId: number): { identities: Roles; language: { yes: 'ja' | 'da'; no: 'ja' | 'da' } }
  detail(
    token: string,
    gameId: number,
  ): Promise<{ status: number; body: GameDetail & { error?: string } }>
  history(token: string): Promise<{ status: number; body: HistoryResponse }>
  close(): void
}

export async function createHarness(
  options: { staticDir?: string | null; registrationOpen?: boolean } = {},
): Promise<Harness> {
  const db = openDatabase(':memory:')
  const logger = createSilentLogger()
  applyMigrations(db, logger)
  const config = loadConfig({
    SECRET_KEY: 'test-secret-key-that-is-long-enough-0123456789',
    JWT_EXPIRES: '1h',
    REGISTRATION_OPEN: options.registrationOpen === false ? 'false' : 'true',
    MOCK_LLM: 'true',
  })

  let current: QuestionParser = new MockQuestionParser()
  const parser: QuestionParser = { parse: (question) => current.parse(question) }
  const deps: AppDeps = {
    config,
    db,
    logger,
    parser,
    games: new GameService({ db, parser }),
    completer: {
      complete: async () => {
        throw new Error('测试里不应访问真实语言服务')
      },
    },
    llmBaseline: envBaseline(config),
    staticDir: options.staticDir === undefined ? null : options.staticDir,
  }
  const app = createApp(deps)

  const call = async <T>(
    route: string,
    init: { method?: string; token?: string; body?: unknown } = {},
  ) => {
    const response = await app.request(route, {
      method: init.method ?? 'GET',
      headers: {
        'content-type': 'application/json',
        ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
    return { status: response.status, body: (await response.json()) as T }
  }
  let askCounter = 0

  const harness: Harness = {
    app,
    db,
    deps,
    scriptParser(outcomes) {
      current = new ScriptedQuestionParser(outcomes)
    },
    useMockParser() {
      current = new MockQuestionParser()
    },
    setParser(parser) {
      current = parser
    },
    async seedUser(username, flags = {}) {
      deps.db
        .prepare(
          `INSERT INTO users (id, password_hash, is_admin, must_change_password, is_disabled, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          username,
          await hashPassword(TEST_PASSWORD),
          flags.isAdmin ? 1 : 0,
          flags.mustChangePassword ? 1 : 0,
          flags.isDisabled ? 1 : 0,
          new Date().toISOString(),
        )
    },
    login: (username, password = TEST_PASSWORD) =>
      call<AuthResponse>('/api/auth/login', { method: 'POST', body: { username, password } }),
    register: (username, password = TEST_PASSWORD) =>
      call<AuthResponse>('/api/auth/register', { method: 'POST', body: { username, password } }),
    startGame: (token, maxQuestions = 3) =>
      call<GameView>('/api/game/start', { method: 'POST', token, body: { maxQuestions } }),
    ask: (
      token,
      gameId,
      god,
      question,
      askId = `ask-${String(++askCounter).padStart(6, '0')}-0000`,
    ) =>
      call<{ move: GameView['moves'][number]; questionsUsed: number }>(`/api/game/${gameId}/ask`, {
        method: 'POST',
        token,
        body: { god, question, askId },
      }),
    submit: (token, gameId, verdict) =>
      call<VerdictResponse>(`/api/game/${gameId}/verdict`, {
        method: 'POST',
        token,
        body: { verdict },
      }),
    truth(gameId) {
      const game = findGame(db, gameId)
      if (!game) {
        throw new Error(`对局 ${gameId} 不存在`)
      }
      return { identities: game.identities, language: game.language }
    },
    detail: (token, gameId) => call<GameDetail>(`/api/history/${gameId}`, { token }),
    history: (token) => call<HistoryResponse>('/api/history', { token }),
    close() {
      db.close()
    },
  }
  return harness
}
