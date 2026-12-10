import { randomBytes } from 'node:crypto'
import { hashSync } from 'bcryptjs'
import { loadConfig } from './config'
import { openDatabase } from './db/database'
import { applyMigrations } from './db/migrate'
import { findUser, insertUser, updatePassword } from './db/users'
import { createSilentLogger } from './logging'

/**
 * 运维命令行。构建产物：`node apps/server/dist/cli.cjs <command> [...flags]`
 *
 *   reset-root [--password <pw>] [--db <path>]
 *       重置 root 的密码并要求下次登录时修改。省略 --password 时生成随机密码并打印。
 */

interface Options {
  password?: string
  db?: string
}

function parseOptions(args: string[]): Options {
  const options: Options = {}
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    const value = args[i + 1]
    if (
      (arg === '--password' || arg === '--db') &&
      value !== undefined &&
      !value.startsWith('--')
    ) {
      options[arg === '--password' ? 'password' : 'db'] = value
      i += 1
    } else {
      throw new Error(`无法识别的参数：${arg}`)
    }
  }
  return options
}

function resetRoot(options: Options): void {
  if (options.password !== undefined && options.password.length < 8) {
    throw new Error('密码至少 8 位')
  }
  const db = openDatabase(options.db ?? loadConfig().DATABASE_PATH)
  try {
    applyMigrations(db, createSilentLogger())
    const password = options.password ?? randomBytes(12).toString('base64url')
    if (findUser(db, 'root')) {
      updatePassword(db, 'root', hashSync(password, 10), true)
    } else {
      insertUser(db, {
        id: 'root',
        passwordHash: hashSync(password, 10),
        isAdmin: true,
        mustChangePassword: true,
        isDisabled: false,
      })
    }
    process.stdout.write(`root 密码已重置：${password}\n首次登录时需要修改密码。\n`)
  } finally {
    db.close()
  }
}

function main(): void {
  const [command, ...rest] = process.argv.slice(2)
  switch (command) {
    case 'reset-root':
      resetRoot(parseOptions(rest))
      break
    default:
      process.stdout.write(
        '用法：cli.cjs <command>\n\n  reset-root [--password <pw>] [--db <path>]   重置 root 密码\n',
      )
      process.exitCode = command === undefined || command === '--help' || command === 'help' ? 0 : 1
  }
}

main()
