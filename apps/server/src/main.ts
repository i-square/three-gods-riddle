import { serve } from '@hono/node-server'
import { loadConfig, loadDotEnv } from './config'
import { applyMigrations } from './db/migrate'
import { openDatabase } from './db/database'
import { GameService } from './game/service'
import { createApp } from './http/app'
import { createLogger } from './logging'
import { bootstrapRoot, createCompleter, createRuntimeParser, describeLlmSetup } from './runtime'
import { envBaseline } from './llm/settings'

async function main(): Promise<void> {
  const envFile = loadDotEnv()
  const config = loadConfig()
  const logger = createLogger(config.LOG_LEVEL)
  if (envFile) {
    logger.debug('loaded env file', { file: envFile })
  }

  const db = openDatabase(config.DATABASE_PATH)
  applyMigrations(db, logger)
  bootstrapRoot(db, config, logger)

  const llmBaseline = envBaseline(config)
  const completer = createCompleter(db, llmBaseline)
  const parser = createRuntimeParser(db, llmBaseline, completer)
  const app = createApp({
    config,
    db,
    logger,
    parser,
    games: new GameService({ db, parser }),
    completer,
    llmBaseline,
    staticDir: config.STATIC_DIR,
  })

  const server = serve({ fetch: app.fetch, hostname: config.HOST, port: config.PORT }, (info) => {
    logger.info('three-gods listening', {
      env: config.ENVIRONMENT,
      port: info.port,
      address: info.address,
      llm: describeLlmSetup(db, llmBaseline),
    })
  })

  const shutdown = (signal: string) => {
    logger.info('shutting down', { signal })
    server.close(() => {
      try {
        db.close()
      } finally {
        process.exit(0)
      }
    })
    // 兜底：5 秒内没关完就强制退出，避免被编排系统 SIGKILL
    setTimeout(() => process.exit(0), 5000).unref()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

main().catch((error: unknown) => {
  process.stderr.write(`启动失败：${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
})
