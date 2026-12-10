import { createWorld, otherWord, respond, type Prop } from '@three-gods/oracle'
import type {
  AskRequest,
  AskResponse,
  GameView,
  GodId,
  HintResponse,
  MaxQuestions,
  SilenceReason,
  VerdictRequest,
  VerdictResponse,
  Word,
} from '@three-gods/shared'
import {
  abandonActiveGames,
  findActiveGame,
  findGame,
  findMoveByAskId,
  finishGame,
  insertGame,
  insertMove,
  listMoves,
  questionsUsed,
  setHintsUsed,
  toPublicMove,
  type GameRecord,
  type RolesMap,
} from '../db/games'
import { transaction, type DB } from '../db/database'
import { conflict, notFound } from '../errors'
import type { QuestionParser } from '../llm/parser'

/**
 * 对局用例：开局、提问、判决、提示。
 *
 * 真相（谁是随机之神、Ja 的含义）只存在于这个模块与数据库里，
 * 接口返回的 GameView 永远不包含它们——直到玩家提交判决。
 */

export interface GameServiceDeps {
  db: DB
  parser: QuestionParser
  rng?: () => number
}

/** 一次提问经过"解析 + 应答"之后的三种结果。 */
type Resolved =
  | { kind: 'answer'; word: Word; reading: Prop }
  | { kind: 'silence'; reason: SilenceReason; reading: Prop | null }
  /** 语言服务不可用：不落库、不计次数，玩家可以原样重试。 */
  | { kind: 'unavailable' }

export class GameService {
  readonly #db: DB
  readonly #parser: QuestionParser
  readonly #rng: () => number
  /** 进行中的提问：同一局同时只允许一个问题在飞。 */
  readonly #inFlight = new Set<number>()

  constructor(deps: GameServiceDeps) {
    this.#db = deps.db
    this.#parser = deps.parser
    this.#rng = deps.rng ?? Math.random
  }

  view(game: GameRecord): GameView {
    const moves = listMoves(this.#db, game.id)
    return {
      id: game.id,
      status: 'active',
      maxQuestions: game.maxQuestions,
      questionsUsed: moves.filter((move) => move.consumed).length,
      hintsUsed: game.hintsUsed,
      moves: moves.map(toPublicMove),
      createdAt: game.createdAt,
    }
  }

  active(userId: string): GameView | null {
    const game = findActiveGame(this.#db, userId)
    return game ? this.view(game) : null
  }

  /** 同一用户同时只有一局进行中：开新局会放弃旧的。 */
  start(userId: string, maxQuestions: MaxQuestions): GameView {
    return transaction(this.#db, () => {
      abandonActiveGames(this.#db, userId)
      const world = createWorld(this.#rng)
      const game = insertGame(this.#db, {
        userId,
        identities: { ...world.roles },
        language: { yes: world.yesWord, no: otherWord(world.yesWord) },
        maxQuestions,
      })
      return this.view(game)
    })
  }

  async ask(userId: string, gameId: number, request: AskRequest): Promise<AskResponse> {
    const admitted = transaction(this.#db, () => {
      const game = this.#ownActiveGame(userId, gameId)

      // 幂等：同一 askId 的重试直接回放已有结果，绝不重复消耗提问次数
      const replay = findMoveByAskId(this.#db, request.askId)
      if (replay) {
        if (replay.gameId !== game.id) {
          throw conflict('重复的请求标识', 'ask_in_flight')
        }
        return { kind: 'replay' as const, move: replay, used: questionsUsed(this.#db, game.id) }
      }

      if (questionsUsed(this.#db, game.id) >= game.maxQuestions) {
        throw conflict('提问次数已用完，请作出判决', 'questions_exhausted')
      }
      if (this.#inFlight.has(game.id)) {
        throw conflict('神明还在回答上一个问题', 'ask_in_flight')
      }
      this.#inFlight.add(game.id)
      return { kind: 'admitted' as const, game }
    })
    if (admitted.kind === 'replay') {
      return { move: toPublicMove(admitted.move), questionsUsed: admitted.used }
    }
    const game = admitted.game

    try {
      const resolved = await this.#resolve(game, request.god, request.question)
      return transaction(this.#db, () => {
        this.#ownActiveGame(userId, game.id) // 提问期间对局可能已经结束
        const seq = listMoves(this.#db, game.id).length + 1
        if (resolved.kind === 'unavailable') {
          return {
            move: {
              seq,
              god: request.god,
              question: request.question,
              answer: 'silence',
              reason: 'unavailable',
              consumed: false,
            },
            questionsUsed: questionsUsed(this.#db, game.id),
          }
        }
        const move = insertMove(this.#db, {
          id: request.askId,
          gameId: game.id,
          seq,
          god: request.god,
          question: request.question,
          answer: resolved.kind === 'answer' ? resolved.word : 'silence',
          reason: resolved.kind === 'answer' ? null : resolved.reason,
          reading: resolved.reading,
          consumed: resolved.kind === 'answer',
        })
        return { move: toPublicMove(move), questionsUsed: questionsUsed(this.#db, game.id) }
      })
    } finally {
      this.#inFlight.delete(game.id)
    }
  }

  /** 提交判决。重复提交同一判决会返回原结果（幂等），方便客户端在网络抖动后重试。 */
  submitVerdict(userId: string, gameId: number, request: VerdictRequest): VerdictResponse {
    return transaction(this.#db, () => {
      const game = findGame(this.#db, gameId)
      if (!game || game.userId !== userId) {
        throw notFound('对局不存在', 'game_not_found')
      }
      if (game.status === 'active') {
        const won = sameRoles(game.identities, request.verdict)
        finishGame(this.#db, game.id, won ? 'won' : 'lost', request.verdict)
        return this.#verdictResponse(findGame(this.#db, game.id) ?? game)
      }
      if (game.verdict && sameRoles(game.verdict, request.verdict)) {
        return this.#verdictResponse(game)
      }
      throw conflict('这局已经结束了', 'game_finished')
    })
  }

  /** 提示逐级解锁，不能跳级；用了几级会记在战绩里。 */
  takeHint(userId: string, gameId: number, level: number): HintResponse {
    return transaction(this.#db, () => {
      const game = this.#ownActiveGame(userId, gameId)
      if (level > game.hintsUsed + 1) {
        throw conflict('提示需要逐级解锁', 'hint_locked')
      }
      setHintsUsed(this.#db, game.id, level)
      return { level, hintsUsed: Math.max(game.hintsUsed, level) }
    })
  }

  /** 解析问题并算出神的应答。这里会访问语言服务，所以必须在事务之外。 */
  async #resolve(game: GameRecord, god: GodId, question: string): Promise<Resolved> {
    const parsed = await this.#parser.parse(question)
    if (!parsed.ok) {
      return parsed.reason === 'unavailable'
        ? { kind: 'unavailable' }
        : { kind: 'silence', reason: 'unparseable', reading: null }
    }
    if (parsed.prop === null) {
      return { kind: 'silence', reason: 'not_yes_no', reading: null }
    }
    const outcome = respond(
      parsed.prop,
      { roles: game.identities, yesWord: game.language.yes },
      god,
      this.#rng,
    )
    return outcome.kind === 'answer'
      ? { kind: 'answer', word: outcome.word, reading: parsed.prop }
      : { kind: 'silence', reason: outcome.reason, reading: parsed.prop }
  }

  #ownActiveGame(userId: string, gameId: number): GameRecord {
    const game = findGame(this.#db, gameId)
    if (!game || game.userId !== userId) {
      throw notFound('对局不存在', 'game_not_found')
    }
    if (game.status !== 'active') {
      throw conflict('这局已经结束了', 'game_finished')
    }
    return game
  }

  #verdictResponse(game: GameRecord): VerdictResponse {
    const verdict = game.verdict
    if (!verdict) {
      throw new Error(`对局 ${game.id} 已结束但没有记录判决`)
    }
    return {
      won: game.status === 'won',
      identities: game.identities,
      language: game.language,
      verdict,
      questionsUsed: questionsUsed(this.#db, game.id),
    }
  }
}

function sameRoles(actual: RolesMap, guessed: RolesMap): boolean {
  return actual.A === guessed.A && actual.B === guessed.B && actual.C === guessed.C
}
