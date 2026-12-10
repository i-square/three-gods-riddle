import {
  AskSchema,
  HintRequestSchema,
  StartGameSchema,
  VerdictRequestSchema,
} from '@three-gods/shared'
import { Hono } from 'hono'
import { requireReadyUser } from '../../auth/guards'
import { ApiError, badRequest, readJsonBody, validate } from '../../errors'
import type { AppDeps } from '../deps'

/** 三位神必须各分到一个不同的身份。 */
export function isRolePermutation(verdict: Record<string, string>): boolean {
  return new Set(Object.values(verdict)).size === 3
}

export function createGameRoutes(deps: AppDeps): Hono {
  const app = new Hono()
  const auth = { db: deps.db, secretKey: deps.config.SECRET_KEY }
  const { games } = deps

  const gameId = (id: string): number => {
    const value = /^\d{1,9}$/.test(id) ? Number(id) : Number.NaN
    if (Number.isNaN(value)) {
      throw badRequest('对局编号不合法')
    }
    return value
  }

  app.get('/active', async (c) => {
    const user = await requireReadyUser(c, auth)
    return c.json(games.active(user.id))
  })

  app.post('/start', async (c) => {
    const user = await requireReadyUser(c, auth)
    const body = validate(StartGameSchema, await readJsonBody(c.req.raw))
    return c.json(games.start(user.id, body.maxQuestions), 201)
  })

  app.post('/:id/ask', async (c) => {
    const user = await requireReadyUser(c, auth)
    const id = gameId(c.req.param('id'))
    const body = validate(AskSchema, await readJsonBody(c.req.raw))
    deps.logger.info('question asked', {
      game: id,
      god: body.god,
      user: user.id,
      question: body.question,
    })
    return c.json(await games.ask(user.id, id, body))
  })

  app.post('/:id/verdict', async (c) => {
    const user = await requireReadyUser(c, auth)
    const id = gameId(c.req.param('id'))
    const body = validate(VerdictRequestSchema, await readJsonBody(c.req.raw))
    if (!isRolePermutation(body.verdict)) {
      throw new ApiError(400, 'verdict_invalid', '三位神必须分别对应不同的身份')
    }
    const response = games.submitVerdict(user.id, id, body)
    deps.logger.info('verdict submitted', {
      game: id,
      user: user.id,
      won: response.won,
      questionsUsed: response.questionsUsed,
    })
    return c.json(response)
  })

  app.post('/:id/hint', async (c) => {
    const user = await requireReadyUser(c, auth)
    const id = gameId(c.req.param('id'))
    const body = validate(HintRequestSchema, await readJsonBody(c.req.raw))
    return c.json(games.takeHint(user.id, id, body.level))
  })

  return app
}
