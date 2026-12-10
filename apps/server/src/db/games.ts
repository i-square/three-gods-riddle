import type {
  GameStatus,
  GodId,
  MaxQuestions,
  Move,
  MoveWithReading,
  PlayerStats,
  Role,
  SilenceReason,
  Word,
} from '@three-gods/shared'
import { assertProp, type Prop } from '@three-gods/oracle'
import { flag, integer, parseJson, text, textOrNull, type DB, type Row } from './database'

export type RolesMap = Record<GodId, Role>
export type Language = { yes: Word; no: Word }

export interface GameRecord {
  id: number
  userId: string
  status: GameStatus
  identities: RolesMap
  language: Language
  maxQuestions: MaxQuestions
  hintsUsed: number
  verdict: RolesMap | null
  createdAt: string
  finishedAt: string | null
}

export interface MoveRecord {
  id: string
  gameId: number
  seq: number
  god: GodId
  question: string
  answer: Word | 'silence'
  reason: SilenceReason | null
  reading: Prop | null
  consumed: boolean
  createdAt: string
}

export interface HistoryRecord {
  id: number
  userId: string
  status: GameStatus
  maxQuestions: MaxQuestions
  questionsUsed: number
  hintsUsed: number
  createdAt: string
  finishedAt: string | null
}

const GAME_COLUMNS =
  'id, user_id, status, identities, language, max_questions, hints_used, verdict, created_at, finished_at'
const HISTORY_SELECT = `
  SELECT g.id, g.user_id, g.status, g.max_questions, g.hints_used, g.created_at, g.finished_at,
         COALESCE(m.used, 0) AS questions_used
  FROM games g
  LEFT JOIN (SELECT game_id, SUM(consumed) AS used FROM moves GROUP BY game_id) m ON m.game_id = g.id`

function toGame(row: Row): GameRecord {
  return {
    id: integer(row, 'id'),
    userId: text(row, 'user_id'),
    status: text(row, 'status') as GameStatus,
    identities: parseJson<RolesMap>(text(row, 'identities')),
    language: parseJson<Language>(text(row, 'language')),
    maxQuestions: integer(row, 'max_questions') as MaxQuestions,
    hintsUsed: integer(row, 'hints_used'),
    verdict: textOrNull(row, 'verdict')
      ? parseJson<RolesMap>(textOrNull(row, 'verdict') ?? 'null')
      : null,
    createdAt: text(row, 'created_at'),
    finishedAt: textOrNull(row, 'finished_at'),
  }
}

function toMove(row: Row): MoveRecord {
  const reading = textOrNull(row, 'reading')
  const answer = text(row, 'answer')
  return {
    id: text(row, 'id'),
    gameId: integer(row, 'game_id'),
    seq: integer(row, 'seq'),
    god: text(row, 'god') as GodId,
    question: text(row, 'question'),
    answer: answer as MoveRecord['answer'],
    reason: textOrNull(row, 'reason') as SilenceReason | null,
    reading: reading === null ? null : assertProp(parseJson(reading)),
    consumed: flag(row, 'consumed'),
    createdAt: text(row, 'created_at'),
  }
}

function toHistory(row: Row): HistoryRecord {
  return {
    id: integer(row, 'id'),
    userId: text(row, 'user_id'),
    status: text(row, 'status') as GameStatus,
    maxQuestions: integer(row, 'max_questions') as MaxQuestions,
    questionsUsed: integer(row, 'questions_used'),
    hintsUsed: integer(row, 'hints_used'),
    createdAt: text(row, 'created_at'),
    finishedAt: textOrNull(row, 'finished_at'),
  }
}

export function toPublicMove(move: MoveRecord): Move {
  return {
    seq: move.seq,
    god: move.god,
    question: move.question,
    answer: move.answer,
    ...(move.reason ? { reason: move.reason } : {}),
    consumed: move.consumed,
  }
}

export function toMoveWithReading(move: MoveRecord): MoveWithReading {
  return { ...toPublicMove(move), reading: move.reading }
}

// ─── 对局 ───────────────────────────────────────────────────────────────────

export function insertGame(
  db: DB,
  input: {
    userId: string
    identities: RolesMap
    language: Language
    maxQuestions: MaxQuestions
  },
): GameRecord {
  db.prepare(
    `INSERT INTO games (user_id, status, identities, language, max_questions, hints_used, created_at)
     VALUES (?, 'active', ?, ?, ?, 0, ?)`,
  ).run(
    input.userId,
    JSON.stringify(input.identities),
    JSON.stringify(input.language),
    input.maxQuestions,
    new Date().toISOString(),
  )
  const id = integer(db.prepare('SELECT last_insert_rowid() AS id').get() as Row, 'id')
  return findGame(db, id) as GameRecord
}

export function findGame(db: DB, id: number): GameRecord | undefined {
  const row = db.prepare(`SELECT ${GAME_COLUMNS} FROM games WHERE id = ?`).get(id)
  return row ? toGame(row) : undefined
}

export function findActiveGame(db: DB, userId: string): GameRecord | undefined {
  const row = db
    .prepare(
      `SELECT ${GAME_COLUMNS} FROM games WHERE user_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1`,
    )
    .get(userId)
  return row ? toGame(row) : undefined
}

export function finishGame(
  db: DB,
  id: number,
  status: 'won' | 'lost',
  verdict: RolesMap | null,
): void {
  db.prepare(`UPDATE games SET status = ?, verdict = ?, finished_at = ? WHERE id = ?`).run(
    status,
    verdict ? JSON.stringify(verdict) : null,
    new Date().toISOString(),
    id,
  )
}

/** 把该用户除 `keepId` 之外的进行中对局标记为放弃。 */
export function abandonActiveGames(db: DB, userId: string, keepId?: number): void {
  db.prepare(
    `UPDATE games SET status = 'abandoned', finished_at = ?
     WHERE user_id = ? AND status = 'active' AND (? IS NULL OR id != ?)`,
  ).run(new Date().toISOString(), userId, keepId ?? null, keepId ?? null)
}

export function setHintsUsed(db: DB, id: number, level: number): void {
  db.prepare('UPDATE games SET hints_used = MAX(hints_used, ?) WHERE id = ?').run(level, id)
}

// ─── 提问 ───────────────────────────────────────────────────────────────────

/** `id` 是客户端提供的幂等键。 */
export function insertMove(db: DB, input: Omit<MoveRecord, 'createdAt'>): MoveRecord {
  db.prepare(
    `INSERT INTO moves (id, game_id, seq, god, question, answer, reason, reading, consumed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.gameId,
    input.seq,
    input.god,
    input.question,
    input.answer,
    input.reason,
    input.reading === null ? null : JSON.stringify(input.reading),
    input.consumed ? 1 : 0,
    new Date().toISOString(),
  )
  const row = db.prepare('SELECT * FROM moves WHERE id = ?').get(input.id)
  if (!row) {
    throw new Error('提问记录写入后读取失败')
  }
  return toMove(row)
}

export function listMoves(db: DB, gameId: number): MoveRecord[] {
  return db
    .prepare('SELECT * FROM moves WHERE game_id = ? ORDER BY seq ASC')
    .all(gameId)
    .map(toMove)
}

export function findMoveByAskId(db: DB, askId: string): MoveRecord | undefined {
  const row = db.prepare('SELECT * FROM moves WHERE id = ?').get(askId)
  return row ? toMove(row) : undefined
}

export function questionsUsed(db: DB, gameId: number): number {
  return integer(
    db
      .prepare('SELECT COALESCE(SUM(consumed), 0) AS n FROM moves WHERE game_id = ?')
      .get(gameId) as Row,
    'n',
  )
}

// ─── 历史 ───────────────────────────────────────────────────────────────────

export function listGamesForUser(
  db: DB,
  userId: string,
  limit: number,
  offset: number,
): HistoryRecord[] {
  return db
    .prepare(`${HISTORY_SELECT} WHERE g.user_id = ? ORDER BY g.id DESC LIMIT ? OFFSET ?`)
    .all(userId, limit, offset)
    .map(toHistory)
}

export function listRecentGames(db: DB, limit: number, offset: number): HistoryRecord[] {
  return db
    .prepare(`${HISTORY_SELECT} ORDER BY g.id DESC LIMIT ? OFFSET ?`)
    .all(limit, offset)
    .map(toHistory)
}

export function countRecentGames(db: DB): number {
  return integer(db.prepare('SELECT COUNT(*) AS n FROM games').get() as Row, 'n')
}

export function listMovesForGames(db: DB, gameIds: number[]): Map<number, MoveRecord[]> {
  const grouped = new Map<number, MoveRecord[]>()
  if (gameIds.length === 0) {
    return grouped
  }
  const placeholders = gameIds.map(() => '?').join(', ')
  const rows = db
    .prepare(`SELECT * FROM moves WHERE game_id IN (${placeholders}) ORDER BY seq ASC`)
    .all(...gameIds)
  for (const row of rows) {
    const move = toMove(row)
    const bucket = grouped.get(move.gameId)
    if (bucket) {
      bucket.push(move)
    } else {
      grouped.set(move.gameId, [move])
    }
  }
  return grouped
}

export function playerStats(db: DB, userId: string): PlayerStats {
  const finished = db
    .prepare(
      `SELECT status FROM games WHERE user_id = ? AND status IN ('won', 'lost') ORDER BY id ASC`,
    )
    .all(userId)
    .map((row) => text(row, 'status'))

  const counts = db
    .prepare(
      `SELECT status, COUNT(*) AS n FROM games WHERE user_id = ? AND status != 'active' GROUP BY status`,
    )
    .all(userId)
  const byStatus = { won: 0, lost: 0, abandoned: 0 }
  for (const row of counts) {
    const status = text(row, 'status') as keyof typeof byStatus
    if (status in byStatus) {
      byStatus[status] = integer(row, 'n')
    }
  }
  const flawlessWins = integer(
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM games WHERE user_id = ? AND status = 'won' AND hints_used = 0`,
      )
      .get(userId) as Row,
    'n',
  )

  let currentStreak = 0
  for (let i = finished.length - 1; i >= 0 && finished[i] === 'won'; i -= 1) {
    currentStreak += 1
  }
  let bestStreak = 0
  let running = 0
  for (const status of finished) {
    running = status === 'won' ? running + 1 : 0
    bestStreak = Math.max(bestStreak, running)
  }

  const games = byStatus.won + byStatus.lost
  return {
    games,
    wins: byStatus.won,
    losses: byStatus.lost,
    abandoned: byStatus.abandoned,
    winRate: games === 0 ? 0 : byStatus.won / games,
    currentStreak,
    bestStreak,
    flawlessWins,
  }
}
