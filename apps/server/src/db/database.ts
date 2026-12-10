import { mkdirSync } from 'node:fs'
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite'
import path from 'node:path'

/**
 * 数据访问的底层设施。
 *
 * 选用 SQLite + 内置的 node:sqlite：单文件、零依赖、同步 API，
 * 对这种单机小服务来说是最省心的选择。WAL 模式让读写互不阻塞。
 */

export type DB = DatabaseSync
export type Row = Record<string, SQLOutputValue>

export function openDatabase(file: string): DB {
  mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `)
  return db
}

/**
 * 执行一个写事务。
 * 用 BEGIN IMMEDIATE 直接拿写锁，避免"先读后写"时升级锁失败。
 */
export function transaction<T>(db: DB, work: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function column(row: Row, key: string): SQLOutputValue {
  if (!Object.hasOwn(row, key)) {
    throw new Error(`查询结果缺少列 "${key}"`)
  }
  return row[key] as SQLOutputValue
}

export function text(row: Row, key: string): string {
  const value = column(row, key)
  if (typeof value !== 'string') {
    throw new Error(`列 "${key}" 应为文本，实际为 ${typeof value}`)
  }
  return value
}

export function textOrNull(row: Row, key: string): string | null {
  const value = column(row, key)
  if (value === null) {
    return null
  }
  if (typeof value !== 'string') {
    throw new Error(`列 "${key}" 应为文本，实际为 ${typeof value}`)
  }
  return value
}

export function integer(row: Row, key: string): number {
  const value = column(row, key)
  if (typeof value === 'bigint') {
    return Number(value)
  }
  if (typeof value !== 'number') {
    throw new Error(`列 "${key}" 应为整数，实际为 ${typeof value}`)
  }
  return value
}

export function flag(row: Row, key: string): boolean {
  return integer(row, key) !== 0
}

export function parseJson<T>(raw: string): T {
  return JSON.parse(raw) as T
}
