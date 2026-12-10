import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { Hono } from 'hono'
import { ApiError } from '../errors'
import type { AppDeps } from './deps'
import { createAdminRoutes } from './routes/admin'
import { createAuthRoutes } from './routes/auth'
import { createGameRoutes } from './routes/game'
import { createHistoryRoutes } from './routes/history'
import { createSystemRoutes } from './routes/system'
import { createStaticHandler, STATIC_HEADERS } from './static'

/**
 * HTTP 应用的组装点：API 路由 + 统一错误处理 + 静态资源托管。
 * 所有依赖通过 `AppDeps` 注入，测试里不需要起进程就能调用 `app.request()`。
 */
export function createApp(deps: AppDeps): Hono {
  const app = new Hono()

  app.use('*', async (c, next) => {
    const startedAt = performance.now()
    await next()
    if (!c.req.path.startsWith('/api/')) {
      return
    }
    const { status } = c.res
    const line = {
      method: c.req.method,
      path: c.req.path,
      status,
      ms: Math.round(performance.now() - startedAt),
    }
    if (status >= 500) {
      deps.logger.error('http', line)
    } else if (status >= 400) {
      deps.logger.warn('http', line)
    } else {
      deps.logger.debug('http', line)
    }
  })

  app.use('*', async (c, next) => {
    await next()
    for (const [name, value] of Object.entries(STATIC_HEADERS)) {
      if (!c.res.headers.has(name)) {
        c.res.headers.set(name, value)
      }
    }
  })

  app.route('/api/auth', createAuthRoutes(deps))
  app.route('/api/game', createGameRoutes(deps))
  app.route('/api/history', createHistoryRoutes(deps))
  app.route('/api/admin', createAdminRoutes(deps))
  app.route('/api', createSystemRoutes(deps))

  app.notFound((c) =>
    c.req.path.startsWith('/api/')
      ? c.json({ error: '接口不存在', code: 'not_found' }, 404)
      : c.text('Not Found', 404),
  )

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      if (error.status >= 500) {
        deps.logger.error('request failed', {
          path: c.req.path,
          code: error.code,
          error: error.message,
        })
      }
      return c.json(
        {
          error: error.message,
          code: error.code,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
        error.status as ContentfulStatusCode,
      )
    }
    if (error instanceof SyntaxError && /JSON|unexpected/i.test(error.message)) {
      return c.json({ error: '请求体不是合法的 JSON', code: 'bad_request' }, 400)
    }
    deps.logger.error('unhandled error', {
      path: c.req.path,
      method: c.req.method,
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
    })
    return c.json({ error: '服务器开小差了，请稍后再试', code: 'internal' }, 500)
  })

  if (deps.staticDir !== null) {
    app.get('*', createStaticHandler(deps.staticDir))
  }
  return app
}
