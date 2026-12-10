import { buildParseMessages, mockParse, readParserReply } from '@three-gods/oracle'
import {
  AdminUserUpdateSchema,
  LlmConfigUpdateSchema,
  type AdminStats,
  type AdminUser,
  type LlmTestResponse,
} from '@three-gods/shared'
import { Hono, type Context } from 'hono'
import { requireAdmin } from '../../auth/guards'
import { integer, text, type DB, type Row } from '../../db/database'
import { countRecentGames, listRecentGames } from '../../db/games'
import {
  countUsers,
  listUsers,
  setUserDisabled,
  userGameStats,
  type UserGameStats,
  type UserRecord,
} from '../../db/users'
import { badRequest, conflict, notFound, readJsonBody, validate } from '../../errors'
import {
  applyLlmOverride,
  isLlmConfigured,
  resolveLlmConfig,
  toLlmConfigView,
} from '../../llm/settings'
import type { AppDeps } from '../deps'
import { toAdminGame } from '../presenters'
import { queryInt } from '../support'

const SAMPLE_QUESTION = '如果我问你「B 是随机之神吗」，你会回答 Ja 吗？'

export function globalStats(db: DB): AdminStats {
  const rows = db.prepare('SELECT status, COUNT(*) AS n FROM games GROUP BY status').all() as Row[]
  const byStatus = new Map(rows.map((row) => [text(row, 'status'), integer(row, 'n')]))
  const wins = byStatus.get('won') ?? 0
  const losses = byStatus.get('lost') ?? 0
  const completed = wins + losses
  return {
    users: countUsers(db),
    games: completed,
    activeGames: byStatus.get('active') ?? 0,
    completedGames: completed,
    wins,
    losses,
    abandoned: byStatus.get('abandoned') ?? 0,
    winRate: completed === 0 ? 0 : wins / completed,
  }
}

export function toAdminUser(user: UserRecord, stats: Map<string, UserGameStats>): AdminUser {
  const record = stats.get(user.id) ?? { games: 0, wins: 0, losses: 0 }
  return {
    id: user.id,
    isAdmin: user.isAdmin,
    isDisabled: user.isDisabled,
    createdAt: user.createdAt,
    games: record.games,
    wins: record.wins,
    losses: record.losses,
    winRate: record.games === 0 ? 0 : record.wins / record.games,
  }
}

function page(c: Context, defaultLimit: number): { limit: number; offset: number } {
  const limit = queryInt(c, 'limit', defaultLimit, 500)
  const offset = queryInt(c, 'offset', 0, 1_000_000)
  if (Number.isNaN(limit) || Number.isNaN(offset)) {
    throw badRequest('分页参数不合法')
  }
  return { limit, offset }
}

export function createAdminRoutes(deps: AppDeps): Hono {
  const app = new Hono()
  const auth = { db: deps.db, secretKey: deps.config.SECRET_KEY }

  const llmView = () => {
    const resolved = resolveLlmConfig(deps.db, deps.llmBaseline)
    return toLlmConfigView(resolved.current, resolved.sources)
  }

  app.get('/stats', async (c) => {
    await requireAdmin(c, auth)
    return c.json(globalStats(deps.db))
  })

  app.get('/users', async (c) => {
    await requireAdmin(c, auth)
    const { limit, offset } = page(c, 200)
    const stats = userGameStats(deps.db)
    return c.json(listUsers(deps.db, limit, offset).map((user) => toAdminUser(user, stats)))
  })

  app.patch('/users/:id', async (c) => {
    const admin = await requireAdmin(c, auth)
    const id = c.req.param('id')
    const target = id.toLowerCase()
    if (target === 'root') {
      throw conflict('不能停用 root 账号')
    }
    if (target === admin.id.toLowerCase()) {
      throw conflict('不能停用自己')
    }
    const body = validate(AdminUserUpdateSchema, await readJsonBody(c.req.raw))
    if (!setUserDisabled(deps.db, id, body.isDisabled)) {
      throw notFound('用户不存在', 'not_found')
    }
    deps.logger.info('user updated', { target: id, isDisabled: body.isDisabled, by: admin.id })
    return c.json({ id, isDisabled: body.isDisabled })
  })

  app.get('/games', async (c) => {
    await requireAdmin(c, auth)
    const { limit, offset } = page(c, 50)
    return c.json({
      total: countRecentGames(deps.db),
      items: listRecentGames(deps.db, limit, offset).map(toAdminGame),
    })
  })

  app.get('/llm', async (c) => {
    await requireAdmin(c, auth)
    return c.json(llmView())
  })

  app.put('/llm', async (c) => {
    const admin = await requireAdmin(c, auth)
    const body = validate(LlmConfigUpdateSchema, await readJsonBody(c.req.raw))
    applyLlmOverride(deps.db, deps.llmBaseline, body)
    deps.logger.info('llm config updated', { by: admin.id, fields: Object.keys(body) })
    return c.json(llmView())
  })

  /** 用当前配置真实地解析一句样例问题，方便管理员确认网关、密钥、模型都通。 */
  app.post('/llm/test', async (c) => {
    await requireAdmin(c, auth)
    const { current } = resolveLlmConfig(deps.db, deps.llmBaseline)
    if (current.mock) {
      return c.json<LlmTestResponse>({
        ok: true,
        latencyMs: 0,
        model: 'shadow-parser',
        mock: true,
        sample: mockParse(SAMPLE_QUESTION),
        error: null,
      })
    }

    const startedAt = performance.now()
    const reply = (patch: Partial<LlmTestResponse>): LlmTestResponse => ({
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
      model: current.model,
      mock: false,
      sample: null,
      error: null,
      ...patch,
    })
    if (!isLlmConfigured(current)) {
      return c.json(reply({ error: '语言服务尚未配置完整（需要 base URL、API key 与模型名）' }))
    }

    try {
      const result = await deps.completer.complete({
        model: current.model,
        messages: buildParseMessages(SAMPLE_QUESTION),
        temperature: current.temperature,
        maxTokens: current.maxTokens,
        jsonMode: true,
        timeoutMs: current.timeoutMs,
      })
      const parsed = readParserReply(result.content)
      return c.json(
        parsed.ok
          ? reply({ ok: true, sample: parsed.prop })
          : reply({ error: `模型输出无法解析：${parsed.detail}` }),
      )
    } catch (error) {
      return c.json(reply({ error: error instanceof Error ? error.message : String(error) }))
    }
  })

  return app
}
