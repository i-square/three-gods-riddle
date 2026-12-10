import { flag, integer, text, type DB, type Row } from './database'

export interface UserRecord {
  id: string
  passwordHash: string
  isAdmin: boolean
  mustChangePassword: boolean
  isDisabled: boolean
  createdAt: string
}

export interface UserGameStats {
  games: number
  wins: number
  losses: number
}

const COLUMNS = 'id, password_hash, is_admin, must_change_password, is_disabled, created_at'

function toUser(row: Row): UserRecord {
  return {
    id: text(row, 'id'),
    passwordHash: text(row, 'password_hash'),
    isAdmin: flag(row, 'is_admin'),
    mustChangePassword: flag(row, 'must_change_password'),
    isDisabled: flag(row, 'is_disabled'),
    createdAt: text(row, 'created_at'),
  }
}

/** 用户名不区分大小写：注册时据此查重，登录时据此定位；库里保留注册时的大小写。 */
export function findUser(db: DB, id: string): UserRecord | undefined {
  const row = db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ? COLLATE NOCASE`).get(id)
  return row ? toUser(row) : undefined
}

export function insertUser(
  db: DB,
  input: Omit<UserRecord, 'createdAt'> & { createdAt?: string },
): UserRecord {
  db.prepare(
    `INSERT INTO users (id, password_hash, is_admin, must_change_password, is_disabled, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.passwordHash,
    input.isAdmin ? 1 : 0,
    input.mustChangePassword ? 1 : 0,
    input.isDisabled ? 1 : 0,
    input.createdAt ?? new Date().toISOString(),
  )
  const row = db.prepare(`SELECT ${COLUMNS} FROM users WHERE id = ?`).get(input.id)
  if (!row) {
    throw new Error('用户写入后读取失败')
  }
  return toUser(row)
}

export function updatePassword(
  db: DB,
  id: string,
  passwordHash: string,
  mustChangePassword: boolean,
): void {
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?').run(
    passwordHash,
    mustChangePassword ? 1 : 0,
    id,
  )
}

/** 返回是否找到了用户。 */
export function setUserDisabled(db: DB, id: string, disabled: boolean): boolean {
  return (
    Number(
      db.prepare('UPDATE users SET is_disabled = ? WHERE id = ?').run(disabled ? 1 : 0, id).changes,
    ) > 0
  )
}

export function listUsers(db: DB, limit: number, offset: number): UserRecord[] {
  const rows = db
    .prepare(`SELECT ${COLUMNS} FROM users ORDER BY created_at ASC, id ASC LIMIT ? OFFSET ?`)
    .all(limit, offset)
  return rows.map(toUser)
}

export function countUsers(db: DB): number {
  return integer(db.prepare('SELECT COUNT(*) AS n FROM users').get() as Row, 'n')
}

/** 每个用户的"完成局"统计（已提交判决的对局才计入）。 */
export function userGameStats(db: DB): Map<string, UserGameStats> {
  const rows = db
    .prepare(
      `SELECT user_id,
              SUM(status IN ('won', 'lost')) AS games,
              SUM(status = 'won')            AS wins,
              SUM(status = 'lost')           AS losses
       FROM games GROUP BY user_id`,
    )
    .all()
  return new Map(
    rows.map((row) => [
      text(row, 'user_id'),
      { games: integer(row, 'games'), wins: integer(row, 'wins'), losses: integer(row, 'losses') },
    ]),
  )
}
