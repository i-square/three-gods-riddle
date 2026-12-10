import type { Logger } from '../logging'
import { transaction, type DB, type Row } from './database'

/**
 * 数据库迁移：顺序执行、只前进不后退，已应用的记录在 `_migrations` 表里。
 * 每个迁移都必须自行判断前置条件（例如旧表是否存在），从而可以安全重跑。
 */

export interface Migration {
  readonly id: number
  readonly name: string
  up(db: DB): void
}

function tableExists(db: DB, name: string): boolean {
  return (
    db
      .prepare(`SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(name) !== undefined
  )
}

/** 当前版本的数据模型。 */
const createSchema: Migration = {
  id: 1,
  name: 'create-schema',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id                   TEXT PRIMARY KEY,
        password_hash        TEXT NOT NULL,
        is_admin             INTEGER NOT NULL DEFAULT 0,
        must_change_password INTEGER NOT NULL DEFAULT 0,
        is_disabled          INTEGER NOT NULL DEFAULT 0,
        created_at           TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS games (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       TEXT NOT NULL REFERENCES users(id),
        status        TEXT NOT NULL CHECK (status IN ('active', 'won', 'lost', 'abandoned')),
        identities    TEXT NOT NULL,
        language      TEXT NOT NULL,
        max_questions INTEGER NOT NULL,
        hints_used    INTEGER NOT NULL DEFAULT 0,
        verdict       TEXT,
        created_at    TEXT NOT NULL,
        finished_at   TEXT
      );
      CREATE INDEX IF NOT EXISTS games_user_idx ON games(user_id, id DESC);

      CREATE TABLE IF NOT EXISTS moves (
        id         TEXT PRIMARY KEY,
        game_id    INTEGER NOT NULL REFERENCES games(id),
        seq        INTEGER NOT NULL,
        god        TEXT NOT NULL,
        question   TEXT NOT NULL,
        answer     TEXT NOT NULL CHECK (answer IN ('ja', 'da', 'silence')),
        reason     TEXT,
        reading    TEXT,
        consumed   INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (game_id, seq)
      );
      CREATE INDEX IF NOT EXISTS moves_game_idx ON moves(game_id, seq);

      CREATE TABLE IF NOT EXISTS settings (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `)
  },
}

const LEGACY_ROLES = ['True', 'False', 'Random']
const LEGACY_GODS = ['A', 'B', 'C'] as const
type LegacyRole = (typeof LEGACY_ROLES)[number]
type LegacyGodId = (typeof LEGACY_GODS)[number]
type LegacyWord = 'ja' | 'da'

interface LegacyWorld {
  identities: Record<LegacyGodId, LegacyRole>
  language: { yes: LegacyWord; no: LegacyWord }
}

function parseJson(raw: unknown): unknown {
  if (typeof raw !== 'string' || !raw.trim()) {
    return null
  }
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

function isRolePermutation(value: unknown): value is LegacyRole[] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    new Set(value).size === 3 &&
    value.every((role) => LEGACY_ROLES.includes(role as LegacyRole))
  )
}

function isWord(value: unknown): value is LegacyWord {
  return value === 'ja' || value === 'da' || value === 'Ja' || value === 'Da'
}

/** 从 1.x 的记录还原一局的真相；数据不自洽时返回 null。 */
function legacyWorld(session: Row): LegacyWorld | null {
  const roles = parseJson(session.god_identities)
  if (!isRolePermutation(roles)) {
    return null
  }
  const map = parseJson(session.language_map)
  const yes = typeof map === 'object' && map !== null ? (map as { Yes?: unknown }).Yes : undefined
  const no = typeof map === 'object' && map !== null ? (map as { No?: unknown }).No : undefined
  if (!isWord(yes) || !isWord(no) || yes.toLowerCase() === no.toLowerCase()) {
    return null
  }
  const [a, b, c] = roles
  if (!a || !b || !c) {
    return null
  }
  return {
    identities: { A: a, B: b, C: c },
    language: { yes: yes.toLowerCase() as LegacyWord, no: no.toLowerCase() as LegacyWord },
  }
}

function toVerdict(guesses: LegacyRole[]): string {
  const [a, b, c] = guesses
  return JSON.stringify({ A: a, B: b, C: c })
}

/** 旧版写入的是 Python 的 "YYYY-MM-DD HH:MM:SS.ffffff"（UTC，但没有时区标记）。 */
function toIso(raw: string, context: string): string {
  const normalized = raw.trim().replace(' ', 'T')
  const explicit = normalized.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(normalized)
  const date = new Date(explicit ? normalized : `${normalized.slice(0, 23)}Z`)
  if (Number.isNaN(date.getTime())) {
    throw new Error(`导入失败：${context} 的时间戳无法解析 "${raw}"`)
  }
  return date.toISOString()
}

function flag(value: unknown): number {
  return Number(value) ? 1 : 0
}

/**
 * 导入 1.x（Python 版）留在同一个库文件里的 user / gamesession 两张表。
 * 旧表不存在时什么都不做；导入完成后删除旧表。
 */
const importLegacy: Migration = {
  id: 2,
  name: 'import-legacy-python-tables',
  up(db) {
    if (!tableExists(db, 'user') || !tableExists(db, 'gamesession')) {
      return
    }
    const users: Row[] = db.prepare('SELECT * FROM user').all()
    const sessions: Row[] = db.prepare('SELECT * FROM gamesession').all()

    {
      const insertUser = db.prepare(
        `INSERT OR IGNORE INTO users (id, password_hash, is_admin, must_change_password, is_disabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      for (const user of users) {
        const id = String(user.id)
        insertUser.run(
          id,
          String(user.hashed_password),
          flag(user.is_admin),
          flag(user.must_change_password),
          flag(user.is_disabled),
          toIso(String(user.created_at), `user ${id}`),
        )
      }

      const insertGame = db.prepare(
        `INSERT INTO games (id, user_id, status, identities, language, max_questions, hints_used, verdict, created_at, finished_at)
         VALUES (?, ?, ?, ?, ?, 3, 0, ?, ?, ?)`,
      )
      const insertMove = db.prepare(
        `INSERT INTO moves (id, game_id, seq, god, question, answer, reason, reading, consumed, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      )

      for (const session of sessions) {
        const id = Number(session.session_id)
        const createdAt = toIso(String(session.created_at), `game ${id}`)
        const world = legacyWorld(session)
        if (!world) {
          // 旧数据损坏到无法还原真相：宁可丢弃这一局，也不写入一份可能自相矛盾的对局
          continue
        }
        const completed = flag(session.is_completed) === 1
        const status = completed ? (flag(session.is_win) ? 'won' : 'lost') : 'abandoned'
        const guesses = parseJson(session.user_guesses)
        const verdict = isRolePermutation(guesses) ? toVerdict(guesses) : null

        insertGame.run(
          id,
          String(session.user_id),
          status,
          JSON.stringify(world.identities),
          JSON.stringify(world.language),
          verdict,
          createdAt,
          completed ? createdAt : null,
        )

        const history = parseJson(session.move_history)
        if (!Array.isArray(history)) {
          continue
        }
        history.forEach((entry, index) => {
          if (typeof entry !== 'object' || entry === null) {
            return
          }
          const move = entry as Record<string, unknown>
          const answer = String(move.answer ?? '').toLowerCase()
          const spoken = answer === 'ja' || answer === 'da'
          const godIndex = Number(move.god_index)
          insertMove.run(
            `legacy-${id}-${index + 1}`,
            id,
            index + 1,
            LEGACY_GODS[godIndex] ?? 'A',
            String(move.question ?? ''),
            spoken ? answer : 'silence',
            spoken ? null : 'unparseable',
            flag(move.is_masked) ? 0 : 1,
            createdAt,
          )
        })
      }

      db.exec('DROP TABLE gamesession; DROP TABLE user;')
    }
  },
}

export const MIGRATIONS: readonly Migration[] = [createSchema, importLegacy]

export function applyMigrations(db: DB, logger: Logger): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id         INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `)
  const applied = new Set(
    (db.prepare('SELECT id FROM _migrations').all() as Row[]).map((row) => Number(row.id)),
  )
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) {
      continue
    }
    const startedAt = performance.now()
    // SQLite 的 DDL 同样支持事务，所以建表与导入都在事务里执行：要么全部生效，要么全不生效
    transaction(db, () => migration.up(db))
    db.prepare('INSERT INTO _migrations (id, name, applied_at) VALUES (?, ?, ?)').run(
      migration.id,
      migration.name,
      new Date().toISOString(),
    )
    logger.info('migration applied', {
      id: migration.id,
      name: migration.name,
      ms: Math.round(performance.now() - startedAt),
    })
  }
}
