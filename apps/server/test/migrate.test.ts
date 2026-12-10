import { rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '../src/db/database'
import { applyMigrations } from '../src/db/migrate'
import { findGame, listGamesForUser, listMoves } from '../src/db/games'
import { findUser } from '../src/db/users'
import { createSilentLogger } from '../src/logging'

/** 复刻 1.x（SQLModel）建出来的两张表。 */
const LEGACY_DDL = `
  CREATE TABLE user (
    id VARCHAR NOT NULL PRIMARY KEY,
    hashed_password VARCHAR NOT NULL,
    is_admin BOOLEAN NOT NULL,
    must_change_password BOOLEAN NOT NULL,
    tutorial_completed BOOLEAN NOT NULL,
    is_disabled BOOLEAN NOT NULL,
    created_at DATETIME NOT NULL
  );
  CREATE TABLE gamesession (
    session_id INTEGER NOT NULL PRIMARY KEY,
    user_id VARCHAR NOT NULL,
    god_identities VARCHAR NOT NULL,
    language_map VARCHAR NOT NULL,
    current_question_count INTEGER NOT NULL,
    move_history VARCHAR NOT NULL,
    user_guesses VARCHAR,
    is_completed BOOLEAN NOT NULL,
    is_win BOOLEAN NOT NULL,
    created_at DATETIME NOT NULL,
    FOREIGN KEY(user_id) REFERENCES user (id)
  );
`

interface LegacyGame {
  id: number
  userId: string
  identities: string
  language: string
  history: string
  guesses: string | null
  completed: number
  win: number
  createdAt: string
}

function legacyDatabase(games: LegacyGame[] = []) {
  const db = openDatabase(':memory:')
  db.exec(LEGACY_DDL)
  db.exec(`
    INSERT INTO user VALUES
      ('root', '$2b$12$root', 1, 0, 1, 0, '2026-06-25 10:53:28.702941'),
      ('zzzztest', '$2b$12$zz', 0, 0, 0, 0, '2026-06-25 11:44:20.827334'),
      ('Emergency_Rose', '$2b$12$er', 0, 0, 0, 1, '2026-08-28 11:54:03.729552')
  `)
  const insert = db.prepare(`INSERT INTO gamesession VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  for (const game of games) {
    const moves = JSON.parse(game.history) as unknown[]
    insert.run(
      game.id,
      game.userId,
      game.identities,
      game.language,
      moves.length,
      game.history,
      game.guesses,
      game.completed,
      game.win,
      game.createdAt,
    )
  }
  return db
}

describe('旧库迁移', () => {
  it('全新数据库：建表并可重复执行', () => {
    const db = openDatabase(':memory:')
    const logger = createSilentLogger()
    applyMigrations(db, logger)
    applyMigrations(db, logger)
    const tables = (
      db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all() as {
        name: string
      }[]
    ).map((row) => row.name)
    // sqlite_sequence 是 AUTOINCREMENT 的附属表
    expect(tables).toEqual([
      '_migrations',
      'games',
      'moves',
      'settings',
      'sqlite_sequence',
      'users',
    ])
    expect(logger.lines.filter((line) => line.includes('migration applied'))).toHaveLength(2)
    db.close()
  })

  it('导入 1.x 的用户与对局，保留主键与 bcrypt 哈希，然后删除旧表', () => {
    const games: LegacyGame[] = [
      {
        id: 7,
        userId: 'zzzztest',
        identities: JSON.stringify(['False', 'True', 'Random']),
        language: JSON.stringify({ Yes: 'Da', No: 'Ja' }),
        history: JSON.stringify([
          {
            round: 1,
            god_index: 0,
            question: '如果我问你「B 是真实神吗」，你会回答Ja吗',
            answer: 'Da',
            is_masked: false,
          },
          { round: 2, god_index: 1, question: '你是谁', answer: 'Unknown', is_masked: true },
        ]),
        guesses: JSON.stringify(['True', 'False', 'Random']),
        completed: 1,
        win: 0,
        createdAt: '2026-06-25 11:50:02.123456',
      },
      {
        id: 9,
        userId: 'Emergency_Rose',
        identities: JSON.stringify(['Random', 'False', 'True']),
        language: JSON.stringify({ Yes: 'Ja', No: 'Da' }),
        history: '[]',
        guesses: null,
        completed: 0,
        win: 0,
        createdAt: '2026-08-28 11:54:10.000001',
      },
      {
        // 旧数据损坏：身份不是合法排列 → 丢弃这一局
        id: 11,
        userId: 'zzzztest',
        identities: JSON.stringify(['True', 'True', 'False']),
        language: JSON.stringify({ Yes: 'Ja', No: 'Da' }),
        history: '[]',
        guesses: null,
        completed: 0,
        win: 0,
        createdAt: '2026-08-28 12:00:00.000000',
      },
    ]
    const db = legacyDatabase(games)
    applyMigrations(db, createSilentLogger())

    const root = findUser(db, 'root')
    expect(root).toMatchObject({
      id: 'root',
      isAdmin: true,
      mustChangePassword: false,
      passwordHash: '$2b$12$root',
    })
    expect(root?.createdAt).toBe('2026-06-25T10:53:28.702Z')
    expect(findUser(db, 'Emergency_Rose')).toMatchObject({ isDisabled: true })
    expect(findUser(db, 'emergency_rose')?.id).toBe('Emergency_Rose')

    const all = listGamesForUser(db, 'zzzztest', 50, 0)
    expect(all.map((game) => game.id)).toEqual([7]) // 第 11 局被丢弃

    const finished = findGame(db, 7)
    expect(finished).toMatchObject({
      userId: 'zzzztest',
      status: 'lost',
      maxQuestions: 3,
      identities: { A: 'False', B: 'True', C: 'Random' },
      language: { yes: 'da', no: 'ja' },
      verdict: { A: 'True', B: 'False', C: 'Random' },
      createdAt: '2026-06-25T11:50:02.123Z',
    })
    expect(listMoves(db, 7)).toEqual([
      expect.objectContaining({ seq: 1, god: 'A', answer: 'da', consumed: true, reading: null }),
      expect.objectContaining({
        seq: 2,
        god: 'B',
        answer: 'silence',
        reason: 'unparseable',
        consumed: false,
      }),
    ])
    expect(all[0]?.questionsUsed).toBe(1)

    const open = findGame(db, 9)
    expect(open).toMatchObject({ status: 'abandoned', verdict: null, finishedAt: null })

    const tables = (
      db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]
    ).map((row) => row.name)
    expect(tables).not.toContain('user')
    expect(tables).not.toContain('gamesession')

    // 再跑一遍迁移不会重复导入，也不会报错
    applyMigrations(db, createSilentLogger())
    expect(listGamesForUser(db, 'zzzztest', 50, 0)).toHaveLength(1)
    db.close()
  })

  it('旧表存在但为空时也能干净地完成', () => {
    const db = legacyDatabase()
    applyMigrations(db, createSilentLogger())
    expect((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n).toBe(3)
    expect((db.prepare('SELECT COUNT(*) AS n FROM games').get() as { n: number }).n).toBe(0)
    db.close()
  })

  it('文件库：迁移结果落盘，重新打开后依然生效', () => {
    const file = `${tmpdir()}/three-gods-migrate-${process.pid}-${Date.now()}.db`
    const legacy = new DatabaseSync(file)
    legacy.exec(LEGACY_DDL)
    legacy
      .prepare(
        `INSERT INTO user VALUES ('legacy', '$2b$12$x', 0, 0, 0, 0, '2026-07-01 08:00:00.000000')`,
      )
      .run()
    legacy.close()

    const first = openDatabase(file)
    applyMigrations(first, createSilentLogger())
    first.close()
    const second = openDatabase(file)
    applyMigrations(second, createSilentLogger())
    expect(findUser(second, 'legacy')).toMatchObject({ createdAt: '2026-07-01T08:00:00.000Z' })
    second.close()
    rmSync(file, { force: true })
    for (const suffix of ['-wal', '-shm']) {
      rmSync(file + suffix, { force: true })
    }
  })
})
