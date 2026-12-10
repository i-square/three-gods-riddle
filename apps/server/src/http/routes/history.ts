import type { GameDetail } from '@three-gods/shared'
import { Hono } from 'hono'
import { authenticate } from '../../auth/guards'
import {
  findGame,
  listGamesForUser,
  listMoves,
  playerStats,
  toMoveWithReading,
  toPublicMove,
} from '../../db/games'
import { badRequest, notFound } from '../../errors'
import type { AppDeps } from '../deps'
import { toHistoryItem } from '../presenters'
import { positiveIntParam, queryInt } from '../support'

export function createHistoryRoutes(deps: AppDeps): Hono {
  const app = new Hono()
  const auth = { db: deps.db, secretKey: deps.config.SECRET_KEY }

  app.get('/', async (c) => {
    const user = await authenticate(c, auth)
    const limit = queryInt(c, 'limit', 50, 200)
    const offset = queryInt(c, 'offset', 0, 1_000_000)
    if (Number.isNaN(limit) || Number.isNaN(offset)) {
      throw badRequest('分页参数不合法')
    }
    return c.json({
      items: listGamesForUser(deps.db, user.id, limit, offset).map(toHistoryItem),
      stats: playerStats(deps.db, user.id),
    })
  })

  app.get('/:id', async (c) => {
    const user = await authenticate(c, auth)
    const id = positiveIntParam(c, 'id')
    if (Number.isNaN(id)) {
      throw badRequest('对局编号不合法')
    }
    const game = findGame(deps.db, id)
    if (!game || (game.userId !== user.id && !user.isAdmin)) {
      throw notFound('对局不存在', 'game_not_found')
    }

    const moves = listMoves(deps.db, game.id)
    const base = {
      id: game.id,
      maxQuestions: game.maxQuestions,
      questionsUsed: moves.filter((move) => move.consumed).length,
      hintsUsed: game.hintsUsed,
      createdAt: game.createdAt,
      finishedAt: game.finishedAt,
    }
    // 进行中的对局不公开真相——哪怕是管理员，也不能替玩家看底牌
    const detail: GameDetail =
      game.status === 'active'
        ? { ...base, status: 'active', moves: moves.map(toPublicMove) }
        : {
            ...base,
            status: game.status,
            identities: game.identities,
            language: game.language,
            verdict: game.verdict,
            moves: moves.map(toMoveWithReading),
          }
    return c.json(detail)
  })

  return app
}
